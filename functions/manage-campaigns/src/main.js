// functions/manage-campaigns/src/main.js — Vanessa
// Campagnes publicitaires : une souscription payée devient une campagne, qui s'allume et s'éteint toute seule.
// Réservé aux modérateurs (vérifié ici, jamais côté client). Appelée depuis la Console.
//
//   { action: 'list' }                                        → toutes les campagnes (statut calculé par les dates)
//   { action: 'get', id }
//   { action: 'create_from_subscription', subscriptionId, startDate? }   → brouillon pré-rempli ; dates automatiques d'après la souscription (startDate : AAAA-MM-JJ, heure du Bénin, pour forcer)
//   { action: 'update', id, adLine?, factSheet?, keywords?, tone?, adminNote?, clientName?, startDate? }
//   { action: 'approve', id }       → exige : souscription soldée, ligne de pub écrite, dates posées
//   { action: 'unapprove', id }     → retire la campagne de la diffusion (retour brouillon)
//   { action: 'pause', id } / { action: 'resume', id } / { action: 'cancel', id }
//   { action: 'extend', id, days }  → renouvellement (repart de la fin actuelle)
//   { action: 'generate_post', id, hint? }  → brouillon de publication drôle (espace ragots) écrit par Vanessa, à relire
//   { action: 'publish_post', id }  → publie le brouillon (badge « Sponsorisé », quota de l'offre, jamais épinglée, sans notification)
//   { action: 'report', id }  → rapport client (chiffres globaux : affichages, interactions, publications, rappels, citations)
//   { action: 'reminder_stats', id }  → offre N : personnes ayant réagi / accepté d'être rappelées / rappels envoyés / réponses (chiffres globaux)
//   { action: 'preview', id }       → la ligne exacte qui s'affichera, et si elle est diffusée maintenant
import { Client, Databases, Query, ID } from 'node-appwrite';
import { resolveStartDate } from './campaignDates.js';
import {
    computeWindow, extendEnd, displayStatus, daysLeft, draftFromSubscription, cleanEdits, approvalProblem, cleanAdLine, AD_OFFERS,
    publishProblem, finalPostContent, slugify, parsePostJson, buildPostUserMessage, postsAllowedOf, POST_SYSTEM_PROMPT, text, buildReport, reportText,
} from './logic.js';

const CLAUDE_MODEL = process.env.VANESSA_MODEL || 'claude-haiku-4-5-20251001';

/** Masque les publications sponsorisées d'une campagne (fin de contrat, annulation, retrait). Retourne le nombre masqué. */
async function hideSponsoredStories(databases, DB, STORIES, campaignId) {
    if (!STORIES) return 0;
    let n = 0;
    const list = await databases.listDocuments(DB, STORIES, [Query.equal('campaignId', campaignId), Query.equal('moderationStatus', 'visible'), Query.limit(100)]);
    for (const st of list.documents) { await databases.updateDocument(DB, STORIES, st.$id, { moderationStatus: 'masque' }); n++; }
    return n;
}

class UserError extends Error {}
const nowIso = () => new Date().toISOString();

export default async ({ req, res, log, error }) => {
    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);
    const databases = new Databases(client);
    const DB = process.env.DATABASE_ID;
    const USERS = process.env.COLLECTION_USERS;
    const CAMPAIGNS = process.env.COLLECTION_AD_CAMPAIGNS;
    const SUBS = process.env.COLLECTION_SUB_SUBSCRIPTIONS;
    const STORIES = process.env.COLLECTION_STORIES;      // publications sponsorisées (facultatif tant qu'on n'en publie pas)
    const VANESSA_ID = process.env.VANESSA_USER_ID;

    try {
        if (!DB || !USERS || !CAMPAIGNS || !SUBS) throw new UserError('Configuration incomplète (DATABASE_ID, COLLECTION_USERS, COLLECTION_AD_CAMPAIGNS, COLLECTION_SUB_SUBSCRIPTIONS).');
        const callerId = req.headers['x-appwrite-user-id'];
        if (!callerId) return res.json({ success: false, error: 'Connexion requise.' });
        const caller = await databases.getDocument(DB, USERS, callerId).catch(() => null);
        if (!caller || caller.isModerator !== true || caller.isBanned) return res.json({ success: false, error: 'Action réservée aux modérateurs.' });

        const body = req.bodyJson ?? JSON.parse(req.body || '{}');
        const { action } = body;
        const now = new Date();

        const row = (c) => ({
            id: c.$id, subscriptionId: c.subscriptionId, offer: c.offer, clientName: c.clientName || '',
            adLine: c.adLine || '', factSheet: c.factSheet || '', keywords: c.keywords || '', tone: c.tone || '',
            startsAt: c.startsAt || '', endsAt: c.endsAt || '', approved: c.approved === true, storedStatus: c.status,
            status: displayStatus(c, now), daysLeft: daysLeft(c, now),
            impressions: c.impressions || 0, interactions: c.interactions || 0, lastShownAt: c.lastShownAt || '',
            adminNote: c.adminNote || '', approvedAt: c.approvedAt || '', createdAt: c.createdAt,
            postTitle: c.postTitle || '', postContent: c.postContent || '', postsPublished: c.postsPublished || 0,
            postsAllowed: postsAllowedOf(c), lastPostAt: c.lastPostAt || '',
            refCategory: c.refCategory || '', refCity: c.refCity || '', refQuartier: c.refQuartier || '', refAddress: c.refAddress || '', refPhone: c.refPhone || '', refHours: c.refHours || '',
        });
        const load = async (id) => {
            const c = await databases.getDocument(DB, CAMPAIGNS, String(id || '')).catch(() => null);
            if (!c) throw new UserError('Campagne introuvable.');
            return c;
        };
        const save = (id, data) => databases.updateDocument(DB, CAMPAIGNS, id, { ...data, updatedAt: nowIso() });
        const startDateOf = (iso) => new Date(Date.parse(iso) + 3600000).toISOString().slice(0, 10); // jour béninois d'un instant UTC

        if (action === 'list') {
            const docs = (await databases.listDocuments(DB, CAMPAIGNS, [Query.orderDesc('createdAt'), Query.limit(200)])).documents;
            const rows = docs.map(row);
            return res.json({
                success: true, campaigns: rows,
                totals: {
                    active: rows.filter((r) => r.status === 'active').length,
                    planned: rows.filter((r) => r.status === 'planifiee').length,
                    drafts: rows.filter((r) => r.status === 'brouillon').length,
                    endingSoon: rows.filter((r) => r.status === 'active' && r.daysLeft !== null && r.daysLeft <= 5).length,
                    impressions: rows.reduce((n, r) => n + r.impressions, 0),
                    interactions: rows.reduce((n, r) => n + r.interactions, 0),
                },
            });
        }
        // Chiffres globaux des rappels d'une campagne Premium : jamais de nom, d'e-mail ni de contenu.
        const reminderStatsFor = async (c) => {
            const INTS = process.env.COLLECTION_AD_INTERACTIONS;
            if (!INTS) throw new UserError('Rappels non configurés (COLLECTION_AD_INTERACTIONS).');
            let people = 0, consenting = 0, reminders = 0, replies = 0, cursor = null;
            for (let page = 0; page < 20; page++) {          // jusqu'à 2 000 personnes
                const q = [Query.equal('campaignId', c.$id), Query.limit(100)];
                if (cursor) q.push(Query.cursorAfter(cursor));
                const rows = (await databases.listDocuments(DB, INTS, q)).documents;
                for (const r of rows) { people++; if (r.consentAt) consenting++; reminders += r.remindersSent || 0; replies += r.replies || 0; }
                if (rows.length < 100) break;
                cursor = rows[rows.length - 1].$id;
            }
            return { people, consenting, reminders, replies };
        };

        if (action === 'reminder_stats') {
            return res.json({ success: true, stats: await reminderStatsFor(await load(body.id)) });
        }

        // Rapport destiné au client (la Console en tire un PDF et un résumé WhatsApp) : relu par l'équipe avant envoi.
        if (action === 'report') {
            const c = await load(body.id);
            let posts = [];
            if (STORIES && AD_OFFERS.includes(c.offer)) {
                posts = (await databases.listDocuments(DB, STORIES, [Query.equal('campaignId', c.$id), Query.limit(50)]).catch(() => ({ documents: [] }))).documents
                    .filter((p) => p.moderationStatus !== 'supprime');
            }
            let reminders = null;
            if (c.offer === 'N' && process.env.COLLECTION_AD_INTERACTIONS) reminders = await reminderStatsFor(c).catch(() => null);
            const report = buildReport({ campaign: c, posts, reminders, now });
            return res.json({ success: true, report, text: reportText(report) });
        }

        if (action === 'get' || action === 'preview') {
            const c = await load(body.id);
            const r = row(c);
            if (action === 'get') return res.json({ success: true, campaign: r });
            const isRef = r.offer === 'R';
            return res.json({ success: true, line: r.adLine ? (isRef ? r.adLine : `PUB : ${cleanAdLine(r.adLine)}`) : '', servingNow: r.status === 'active' && (isRef || AD_OFFERS.includes(r.offer)), status: r.status });
        }

        if (action === 'create_from_subscription') {
            const sub = await databases.getDocument(DB, SUBS, String(body.subscriptionId || '')).catch(() => null);
            if (!sub || sub.status === 'brouillon' || sub.status === 'annulee') throw new UserError('Souscription introuvable, non confirmée ou annulée.');
            const existing = await databases.listDocuments(DB, CAMPAIGNS, [Query.equal('subscriptionId', sub.$id), Query.limit(1)]);
            if (existing.documents.length > 0) throw new UserError('Une campagne existe déjà pour cette souscription.');
            const data = { ...draftFromSubscription(sub), status: 'brouillon', approved: false, impressions: 0, createdAt: nowIso(), updatedAt: nowIso() };
            // Date de démarrage AUTOMATIQUE : celle de la souscription (28/12 pour la campagne de lancement, sinon la date choisie par le client).
            // Une date passée explicitement (modérateur) l'emporte. Les anciennes souscriptions sans date sont calculées avec la même règle.
            const startDate = body.startDate || sub.startDate || resolveStartDate({ createdAt: sub.createdAt }).startDate;
            const w = computeWindow(sub.offer, startDate);
            if (w.error) throw new UserError(w.error);
            Object.assign(data, w);
            const created = await databases.createDocument(DB, CAMPAIGNS, ID.unique(), data);
            log(`📣 Campagne ${created.$id} créée (brouillon) pour la souscription ${sub.$id}`);
            return res.json({ success: true, campaign: row(created) });
        }

        if (action === 'update') {
            const c = await load(body.id);
            const data = cleanEdits(body);
            if (body.startDate) {
                const w = computeWindow(c.offer, body.startDate);
                if (w.error) throw new UserError(w.error);
                Object.assign(data, w);
            }
            // Une campagne déjà approuvée dont le texte change doit être RE-validée : elle repasse en brouillon.
            const watched = ['adLine', 'factSheet', ...(c.offer === 'R' ? ['refCategory', 'refCity', 'refQuartier', 'refAddress', 'refPhone', 'refHours'] : [])];
            const textChanged = watched.some((k) => k in data && data[k] !== (c[k] || ''));
            if (c.approved === true && textChanged) { data.approved = false; data.status = 'brouillon'; }
            return res.json({ success: true, campaign: row(await save(c.$id, data)), backToDraft: data.approved === false });
        }

        if (action === 'approve') {
            const c = await load(body.id);
            const sub = await databases.getDocument(DB, SUBS, c.subscriptionId).catch(() => null);
            const problem = approvalProblem(c, sub);
            if (problem) throw new UserError(problem);
            const u = await save(c.$id, { approved: true, status: 'planifiee', approvedAt: nowIso(), approvedBy: callerId });
            log(`✅ Campagne ${c.$id} approuvée par ${callerId}`);
            return res.json({ success: true, campaign: row(u) });
        }
        if (action === 'unapprove') {
            const c = await load(body.id);
            const hidden = await hideSponsoredStories(databases, DB, STORIES, c.$id).catch((e) => { error(`Masquage des publications : ${e.message}`); return 0; });
            return res.json({ success: true, campaign: row(await save(c.$id, { approved: false, status: 'brouillon' })), hiddenPosts: hidden });
        }
        if (action === 'pause' || action === 'resume' || action === 'cancel') {
            const c = await load(body.id);
            const status = action === 'pause' ? 'pause' : action === 'cancel' ? 'annulee' : (c.approved === true ? 'planifiee' : 'brouillon');
            const hidden = action === 'cancel' ? await hideSponsoredStories(databases, DB, STORIES, c.$id).catch((e) => { error(`Masquage des publications : ${e.message}`); return 0; }) : 0;
            return res.json({ success: true, campaign: row(await save(c.$id, { status })), hiddenPosts: hidden });
        }

        if (action === 'extend') {
            const c = await load(body.id);
            if (!c.endsAt) throw new UserError('Pose d’abord la date de début.');
            const e = extendEnd(c.endsAt, body.days, now);
            if (e.error) throw new UserError(e.error);
            return res.json({ success: true, campaign: row(await save(c.$id, { endsAt: e.endsAt, endWarnedAt: '', status: c.approved === true ? 'planifiee' : c.status })) });
        }

        // ───── Publications sponsorisées (espace ragots) ─────
        if (action === 'generate_post') {
            const c = await load(body.id);
            if (!AD_OFFERS.includes(c.offer)) throw new UserError('Cette offre ne comprend pas de publication sponsorisée.');
            if (!c.factSheet && !c.adLine) throw new UserError('Remplis d’abord la ligne de pub ou la fiche du client : Vanessa n’invente rien.');
            const key = process.env.ANTHROPIC_API_KEY;
            if (!key) throw new UserError('ANTHROPIC_API_KEY manquante sur cette Function.');
            const r = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
                body: JSON.stringify({ model: CLAUDE_MODEL, system: POST_SYSTEM_PROMPT, max_tokens: 1200, messages: [{ role: 'user', content: buildPostUserMessage(c, body.hint) }] }),
            });
            if (!r.ok) { error(`Claude ${r.status} : ${(await r.text()).slice(0, 300)}`); throw new UserError('Le brouillon n’a pas pu être généré (service IA indisponible). Réessaie dans un instant.'); }
            const data = await r.json();
            const parsed = parsePostJson(data.content?.find((b) => b.type === 'text')?.text);
            if (!parsed) throw new UserError('La réponse de l’IA était illisible. Réessaie.');
            return res.json({ success: true, campaign: row(await save(c.$id, { postTitle: parsed.title, postContent: parsed.content })) });
        }

        if (action === 'publish_post') {
            const c = await load(body.id);
            const problem = publishProblem(c, now);
            if (problem) throw new UserError(problem);
            if (!STORIES || !VANESSA_ID) throw new UserError('Configuration incomplète (COLLECTION_STORIES, VANESSA_USER_ID).');
            const title = text(c.postTitle, 120);
            const story = await databases.createDocument(DB, STORIES, ID.unique(), {
                title, slug: slugify(title), content: finalPostContent(c),
                type: 'reaction', status: 'rumeur', categoryId: 'insolite',
                authorId: VANESSA_ID, authorName: 'Vanessa', isAnonymous: false,
                viewCount: 0, reactionsCount: 0, commentsCount: 0, trendingScore: 0,
                isPinned: false, moderationStatus: 'visible', referenceIds: [], createdAt: nowIso(),
                isSponsored: true, campaignId: c.$id, sponsorName: text(c.clientName, 120),
            });
            const u = await save(c.$id, { postsPublished: (c.postsPublished || 0) + 1, lastPostAt: nowIso(), postTitle: '', postContent: '' });
            log(`📰 Publication sponsorisée ${story.$id} (campagne ${c.$id}) par ${callerId}`);
            return res.json({ success: true, campaign: row(u), storyId: story.$id });
        }

        return res.json({ success: false, error: 'Action inconnue.' });
    } catch (err) {
        if (err instanceof UserError) return res.json({ success: false, error: err.message });
        error(`manage-campaigns : ${err.message}`);
        return res.json({ success: false, error: 'Erreur interne.' });
    }
};
