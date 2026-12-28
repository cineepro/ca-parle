// functions/notebook-reminders/src/main.js — Vanessa
// Déclencheur : PLANIFIÉ (cron), ex. "*/15 * * * *" pour toutes les 15 minutes.
//
// Envoie les rappels programmés du cahier personnel (« Mon cahier ») : pour chaque note dont
// `rappelAt` est passé et le statut encore « ouvert », Vanessa écrit le rappel DANS LA
// CONVERSATION (comme vanessa-checkin) et envoie une notification push — sans AUCUN appel à
// l'API Claude (voir logic.js : gabarits écrits à l'avance, coût de token nul).
//
//   - Note sans récurrence : après l'envoi, `rappelAt` est vidé (plus jamais reprogrammée
//     automatiquement ; la personne peut relire la note et en refixer un depuis « Mon cahier »
//     ou en discutant avec Vanessa).
//   - Note récurrente (quotidien/hebdomadaire) : `rappelAt` est avancé à la prochaine échéance,
//     le statut reste « ouvert » — la note se reprogramme toute seule.
//   - Antidoublon : si un rappel est déjà parti aujourd'hui (heure du Bénin) pour cette note
//     précise, on ne renvoie pas — utile si deux passages de cron se chevauchent.
import { Client, Databases, Messaging, Query, ID, Permission, Role } from 'node-appwrite';
import { buildReminderText, beninDayKey } from './logic.js';
import { parseItems, nextOccurrence } from './notebookWrites.js';

const SOFT_TIME_BUDGET_MS = 40_000;
const BATCH = 60;

async function sendPush(messaging, userId, title, body, url, log) {
    try {
        await messaging.createPush(ID.unique(), title, body, [], [userId], [], url ? { url } : undefined);
    } catch (err) {
        log(`⚠️ Push notification échouée (non bloquant) : ${err.message}`);
    }
}

export default async ({ res, log, error }) => {
    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);
    const databases = new Databases(client);
    const messaging = new Messaging(client);
    const E = process.env;
    const need = ['DATABASE_ID', 'COLLECTION_USER_NOTES', 'COLLECTION_CONVERSATIONS', 'COLLECTION_MESSAGES', 'COLLECTION_NOTIFICATIONS', 'VANESSA_USER_ID'];
    const missing = need.filter((k) => !E[k]);
    if (missing.length) return res.json({ success: false, error: `Variables manquantes : ${missing.join(', ')}` });

    const now = new Date();
    const stats = { checked: 0, sent: 0, reprogrammed: 0, skippedDuplicate: 0, failed: 0 };
    const startedAt = Date.now();

    try {
        const due = await databases.listDocuments(E.DATABASE_ID, E.COLLECTION_USER_NOTES, [
            Query.equal('status', 'ouvert'),
            Query.lessThanEqual('rappelAt', now.toISOString()),
            Query.notEqual('rappelAt', ''),
            Query.limit(BATCH),
        ]);

        for (const note of due.documents) {
            if (Date.now() - startedAt > SOFT_TIME_BUDGET_MS) {
                log(`⏱ Budget de temps atteint — ${due.documents.length - stats.checked} note(s) restante(s) reprise(s) au prochain passage.`);
                break;
            }
            stats.checked += 1;
            try {
                const today = beninDayKey(now.toISOString());
                if (note.lastReminderSentAt && beninDayKey(note.lastReminderSentAt) === today) {
                    stats.skippedDuplicate += 1;
                    continue;
                }

                const conv = await databases.listDocuments(E.DATABASE_ID, E.COLLECTION_CONVERSATIONS, [
                    Query.contains('participantIds', E.VANESSA_USER_ID),
                    Query.contains('participantIds', note.userId),
                    Query.limit(1),
                ]);
                const conversation = conv.documents[0];
                if (!conversation) {
                    // Personne n'a encore jamais discuté avec Vanessa : rien à écrire dans un fil qui n'existe pas.
                    // On reprogramme quand même (sinon elle resterait bloquée en boucle au prochain passage), sans
                    // rien envoyer — mieux vaut un rappel silencieux manqué qu'une Function qui boucle sans fin.
                    await databases.updateDocument(E.DATABASE_ID, E.COLLECTION_USER_NOTES, note.$id, { rappelAt: '' });
                    continue;
                }

                const text = buildReminderText({ ...note, itemsParsed: parseItems(note.items) });

                const permissions = [
                    ...conversation.participantIds.map((id) => Permission.read(Role.user(id))),
                    Permission.update(Role.user(E.VANESSA_USER_ID)),
                ];
                await databases.createDocument(E.DATABASE_ID, E.COLLECTION_MESSAGES, ID.unique(), {
                    conversationId: conversation.$id, senderId: E.VANESSA_USER_ID, content: text, type: 'text',
                    audioFileId: '', audioDuration: 0, imageFileId: '', readBy: [E.VANESSA_USER_ID],
                    createdAt: now.toISOString(),
                }, permissions);
                await databases.updateDocument(E.DATABASE_ID, E.COLLECTION_CONVERSATIONS, conversation.$id, {
                    lastMessage: text.length > 200 ? text.slice(0, 200) : text, lastMessageAt: now.toISOString(), lastMessageSenderId: E.VANESSA_USER_ID,
                });
                await databases.createDocument(E.DATABASE_ID, E.COLLECTION_NOTIFICATIONS, ID.unique(), {
                    userId: note.userId, title: '📒 Vanessa te fait un rappel', message: text.length > 60 ? `${text.slice(0, 60)}…` : text,
                    url: `/messages/${conversation.$id}`, read: false, createdAt: now.toISOString(),
                });
                await sendPush(messaging, note.userId, '📒 Vanessa te fait un rappel', text.length > 60 ? `${text.slice(0, 60)}…` : text, `/messages/${conversation.$id}`, log);

                const recurrent = note.recurrence && note.recurrence !== 'aucune';
                const patch = { lastReminderSentAt: now.toISOString() };
                if (recurrent) { patch.rappelAt = nextOccurrence(note.rappelAt, note.recurrence); stats.reprogrammed += 1; }
                else { patch.rappelAt = ''; }
                await databases.updateDocument(E.DATABASE_ID, E.COLLECTION_USER_NOTES, note.$id, patch);
                stats.sent += 1;
            } catch (noteErr) {
                stats.failed += 1;
                log(`Échec rappel note ${note.$id} : ${noteErr.message}`);
            }
        }
        return res.json({ success: true, ...stats });
    } catch (err) {
        error(err.message);
        return res.json({ success: false, error: err.message }, 500);
    }
};
