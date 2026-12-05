// functions/ads-reminders/src/main.js — Vanessa
// Déclencheur : PLANIFIÉ (cron), toutes les 30 minutes, ex. « */30 * * * * ».
//
// Envoie les rappels de l'offre Premium (N) aux personnes qui ont DIT OUI (voir send-message/src/adReminders.js).
//   - 2 rappels au maximum par personne et par campagne (le 1er ~24 h après le « oui », le 2e 4 jours plus tard) ;
//   - 1 rappel par jour au maximum par personne (toutes campagnes confondues) ;
//   - jamais entre 20h et 8h (heure du Bénin) : un rappel dû la nuit part le matin ;
//   - jamais après la fin du contrat, ni si la personne s'est désinscrite, ni si elle est bannie ;
//   - le rappel est écrit au moment de l'envoi à partir de l'échange récent : aucun texte n'est stocké ;
//   - e-mail seulement si AD_REMINDER_EMAIL=on (à activer après avoir testé la page de désabonnement).
import { Client, Databases, Messaging, Query, ID, Permission, Role } from 'node-appwrite';
import { Resend } from 'resend';
import {
    decide, planNext, nextMorningIso, isQuietHour, finalizeReminder, buildReminderUserMessage, buildEmail, unsubscribeLink, startOfBeninDayIso, REMINDER_SYSTEM_PROMPT,
} from './logic.js';

const CLAUDE_MODEL = process.env.VANESSA_MODEL || 'claude-haiku-4-5-20251001';
const SOFT_TIME_BUDGET_MS = 40_000;   // doit rester nettement sous le timeout réglé côté Appwrite
const BATCH = 40;

async function writeReminder({ system, userMessage, apiKey }) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: CLAUDE_MODEL, system, max_tokens: 800, messages: [{ role: 'user', content: userMessage }] }),
    });
    if (!r.ok) throw new Error(`Claude ${r.status} : ${(await r.text()).slice(0, 200)}`);
    const data = await r.json();
    return data.content?.find((b) => b.type === 'text')?.text?.trim() || '';
}

export default async ({ res, log, error }) => {
    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);
    const databases = new Databases(client);
    const messaging = new Messaging(client);
    const E = process.env;
    const need = ['DATABASE_ID', 'COLLECTION_AD_CAMPAIGNS', 'COLLECTION_AD_INTERACTIONS', 'COLLECTION_USERS', 'COLLECTION_CONVERSATIONS', 'COLLECTION_MESSAGES', 'COLLECTION_NOTIFICATIONS', 'VANESSA_USER_ID', 'ANTHROPIC_API_KEY'];
    const missing = need.filter((k) => !E[k]);
    if (missing.length) return res.json({ success: false, error: `Variables manquantes : ${missing.join(', ')}` });
    const emailOn = String(E.AD_REMINDER_EMAIL || 'off').toLowerCase() === 'on' && E.RESEND_API_KEY && E.FROM_EMAIL && E.APP_URL && E.UNSUB_SECRET;
    const resend = emailOn ? new Resend(E.RESEND_API_KEY) : null;

    const now = new Date();
    // Heures calmes (20h–8h, heure du Bénin) : rien à faire, et surtout aucun accès base inutile.
    if (isQuietHour(now)) { log('🌙 Heures calmes : aucun rappel.'); return res.json({ success: true, quiet: true }); }
    const stats = { checked: 0, sent: 0, emails: 0, ended: 0, waiting: 0, failed: 0 };
    const campaigns = new Map();
    const startedAt = Date.now();

    try {
        const due = await databases.listDocuments(E.DATABASE_ID, E.COLLECTION_AD_INTERACTIONS, [
            Query.equal('status', 'consenti'), Query.lessThanEqual('nextReminderAt', now.toISOString()), Query.orderAsc('nextReminderAt'), Query.limit(BATCH),
        ]);

        for (const row of due.documents) {
            if (Date.now() - startedAt > SOFT_TIME_BUDGET_MS) { log('⏱ Budget de temps atteint — le reste au prochain passage.'); break; }
            stats.checked++;
            try {
                if (!campaigns.has(row.campaignId)) campaigns.set(row.campaignId, await databases.getDocument(E.DATABASE_ID, E.COLLECTION_AD_CAMPAIGNS, row.campaignId).catch(() => null));
                const campaign = campaigns.get(row.campaignId);
                const user = await databases.getDocument(E.DATABASE_ID, E.COLLECTION_USERS, row.userId).catch(() => null);
                const today = await databases.listDocuments(E.DATABASE_ID, E.COLLECTION_AD_INTERACTIONS, [Query.equal('userId', row.userId), Query.greaterThanEqual('lastReminderAt', startOfBeninDayIso(now)), Query.limit(1)]);

                const d = decide({ row, campaign, user, sentToday: today.documents.length > 0, now });
                if (d.action === 'wait') {
                    // Un rappel a déjà été reçu aujourd'hui : on repousse à demain 8h pour ne pas encombrer les passages suivants.
                    await databases.updateDocument(E.DATABASE_ID, E.COLLECTION_AD_INTERACTIONS, row.$id, { nextReminderAt: nextMorningIso(now) });
                    stats.waiting++;
                    continue;
                }
                if (d.action === 'end') {
                    await databases.updateDocument(E.DATABASE_ID, E.COLLECTION_AD_INTERACTIONS, row.$id, { status: d.status, nextReminderAt: '' });
                    stats.ended++;
                    continue;
                }

                // Conversation de la personne avec Vanessa (celle où elle a réagi à la pub)
                const conversation = await databases.getDocument(E.DATABASE_ID, E.COLLECTION_CONVERSATIONS, row.conversationId).catch(() => null);
                if (!conversation || !conversation.participantIds?.includes(row.userId)) {
                    await databases.updateDocument(E.DATABASE_ID, E.COLLECTION_AD_INTERACTIONS, row.$id, { status: 'termine', nextReminderAt: '' });
                    stats.ended++;
                    continue;
                }
                const recent = await databases.listDocuments(E.DATABASE_ID, E.COLLECTION_MESSAGES, [Query.equal('conversationId', conversation.$id), Query.orderDesc('createdAt'), Query.limit(12)]);

                const written = await writeReminder({
                    system: REMINDER_SYSTEM_PROMPT, apiKey: E.ANTHROPIC_API_KEY,
                    userMessage: buildReminderUserMessage({ campaign, messages: recent.documents, vanessaId: E.VANESSA_USER_ID, reminderNumber: (row.remindersSent || 0) + 1 }),
                });
                const text = finalizeReminder({ text: written, campaign });
                if (!text) { stats.failed++; continue; }

                // 1. Message de Vanessa dans la discussion (+ notification, comme les relances habituelles)
                const permissions = [...conversation.participantIds.map((id) => Permission.read(Role.user(id))), Permission.update(Role.user(E.VANESSA_USER_ID))];
                await databases.createDocument(E.DATABASE_ID, E.COLLECTION_MESSAGES, ID.unique(), {
                    conversationId: conversation.$id, senderId: E.VANESSA_USER_ID, content: text, type: 'text',
                    audioFileId: '', audioDuration: 0, imageFileId: '', readBy: [E.VANESSA_USER_ID], createdAt: now.toISOString(),
                }, permissions);
                await databases.updateDocument(E.DATABASE_ID, E.COLLECTION_CONVERSATIONS, conversation.$id, {
                    lastMessage: text.slice(0, 200), lastMessageAt: now.toISOString(), lastMessageSenderId: E.VANESSA_USER_ID,
                });
                await databases.createDocument(E.DATABASE_ID, E.COLLECTION_NOTIFICATIONS, ID.unique(), {
                    userId: row.userId, title: '🔔 Vanessa te rappelle une offre', message: `Publicité · ${campaign.clientName}`.slice(0, 60),
                    url: `/messages/${conversation.$id}`, read: false, createdAt: now.toISOString(),
                });
                await messaging.createPush(ID.unique(), '🔔 Vanessa te rappelle une offre', `Publicité · ${campaign.clientName}`.slice(0, 60), [], [row.userId], [], { url: `/messages/${conversation.$id}` })
                    .catch((e) => log(`⚠️ Push échoué (non bloquant) : ${e.message}`));

                // 2. E-mail (si activé et si l'adresse est connue) — échec non bloquant : le rappel dans la discussion est déjà parti
                if (resend && user.email) {
                    try {
                        const mail = buildEmail({ reminderText: text, campaign, link: unsubscribeLink(E.APP_URL, E.UNSUB_SECRET, row.userId) });
                        const link = unsubscribeLink(E.APP_URL, E.UNSUB_SECRET, row.userId);
                        await resend.emails.send({
                            from: E.FROM_EMAIL, to: user.email, subject: mail.subject, html: mail.html, text: mail.text,
                            headers: { 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
                        });
                        stats.emails++;
                    } catch (mailErr) { log(`⚠️ E-mail non envoyé (le rappel dans la discussion est parti) : ${mailErr.message}`); }
                }

                // 3. Suite : 2e rappel dans 4 jours, ou fin
                const sentAfter = (row.remindersSent || 0) + 1;
                const next = planNext({ remindersSentAfter: sentAfter, now, campaignEndsAt: campaign.endsAt });
                await databases.updateDocument(E.DATABASE_ID, E.COLLECTION_AD_INTERACTIONS, row.$id, {
                    remindersSent: sentAfter, lastReminderAt: now.toISOString(), nextReminderAt: next, status: next ? 'consenti' : 'termine',
                });
                stats.sent++;
                log(`🔔 Rappel ${sentAfter}/2 envoyé (campagne ${campaign.$id})`);
            } catch (rowErr) {
                stats.failed++;
                error(`Rappel ${row.$id} : ${rowErr.message}`);
            }
        }
        log(`ads-reminders : ${stats.sent} envoyé(s), ${stats.emails} e-mail(s), ${stats.ended} clos, ${stats.waiting} en attente, ${stats.failed} échec(s).`);
        return res.json({ success: true, ...stats });
    } catch (e) {
        error(`ads-reminders : ${e.message}`);
        return res.json({ success: false, error: e.message });
    }
};
