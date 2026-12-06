// functions/list-message-feedback/src/main.js — Vanessa
// Boucle d'amélioration à partir des 👍👎 (modérateurs uniquement) :
//   { action: 'list', type: 'down'|'up', limit? }  → réponses notées + la question qui les précède, SANS celles déjà traitées
//   { action: 'stats' }                            → satisfaction sur 7 et 30 jours + nombre de tests déjà gardés
//   { action: 'review', messageId, decision: 'ecarte' }
//   { action: 'review', messageId, decision: 'test', case: { cat, titre?, question, attentes, expect: { street, serious, noDigits, ai } } }
//        → « garder comme test » : la question est réécrite SANS numéro ni e-mail, puis ajoutée au jeu de tests de style
//          (scripts/evalVanessa.mjs --db-cases). Aucun identifiant d'utilisateur n'est conservé, seulement l'identifiant du message traité.
//
// Variables : DATABASE_ID, COLLECTION_USERS, COLLECTION_MESSAGES, VANESSA_USER_ID, APPWRITE_API_KEY,
//             COLLECTION_FEEDBACK_REVIEWS (facultative : sans elle, « list » marche comme avant et « review »/« stats » restent indisponibles pour les tests)
import { Client, Databases, Query, ID } from 'node-appwrite';
import { validateCase, satisfaction, daysAgoIso } from './logic.js';

const DEFAULT_LIMIT = 30;

export default async ({ req, res, error }) => {
    const callerId = req.headers['x-appwrite-user-id'];
    if (!callerId) return res.json({ success: false, error: 'Authentification requise.' }, 401);

    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);
    const databases = new Databases(client);
    const DATABASE_ID = process.env.DATABASE_ID;
    const COLLECTION_USERS = process.env.COLLECTION_USERS;
    const COLLECTION_MESSAGES = process.env.COLLECTION_MESSAGES;
    const COLLECTION_REVIEWS = process.env.COLLECTION_FEEDBACK_REVIEWS;
    const VANESSA_USER_ID = process.env.VANESSA_USER_ID;

    try {
        const callerUser = await databases.getDocument(DATABASE_ID, COLLECTION_USERS, callerId);
        if (!callerUser.isModerator) return res.json({ success: false, error: 'Action réservée aux modérateurs.' }, 403);

        const body = req.bodyJson ?? JSON.parse(req.body || '{}');
        const action = body.action || 'list';

        // ───── Satisfaction ─────
        if (action === 'stats') {
            const count = async (feedback, days) => (await databases.listDocuments(DATABASE_ID, COLLECTION_MESSAGES, [
                Query.equal('senderId', VANESSA_USER_ID), Query.equal('feedback', feedback), Query.greaterThanEqual('createdAt', daysAgoIso(days)), Query.limit(1),
            ])).total;
            const [up7, down7, up30, down30] = await Promise.all([count('up', 7), count('down', 7), count('up', 30), count('down', 30)]);
            let tests = null;
            if (COLLECTION_REVIEWS) tests = (await databases.listDocuments(DATABASE_ID, COLLECTION_REVIEWS, [Query.equal('decision', 'test'), Query.limit(1)])).total;
            return res.json({ success: true, last7: satisfaction(up7, down7), last30: satisfaction(up30, down30), tests });
        }

        // ───── Traiter une réponse notée ─────
        if (action === 'review') {
            if (!COLLECTION_REVIEWS) return res.json({ success: false, error: 'Boucle d\'amélioration non configurée (COLLECTION_FEEDBACK_REVIEWS).' }, 400);
            const { messageId, decision } = body;
            if (!messageId || !['test', 'ecarte'].includes(decision)) return res.json({ success: false, error: 'messageId et decision (« test » ou « ecarte ») requis.' }, 400);
            const message = await databases.getDocument(DATABASE_ID, COLLECTION_MESSAGES, messageId).catch(() => null);
            if (!message || message.senderId !== VANESSA_USER_ID || !message.feedback) return res.json({ success: false, error: 'Ce message n\'est pas une réponse notée de Vanessa.' }, 400);
            const already = await databases.listDocuments(DATABASE_ID, COLLECTION_REVIEWS, [Query.equal('messageId', messageId), Query.limit(1)]);
            if (already.total > 0) return res.json({ success: false, error: 'Cette réponse a déjà été traitée.' }, 409);

            const data = { messageId, decision, cat: '', titre: '', question: '', attentes: '', expect: '{}', active: false, reviewerId: callerId, createdAt: new Date().toISOString() };
            if (decision === 'test') {
                const v = validateCase(body.case);
                if (v.error) return res.json({ success: false, error: v.error }, 400);
                Object.assign(data, v.value, { expect: JSON.stringify(v.value.expect), active: true });
            }
            await databases.createDocument(DATABASE_ID, COLLECTION_REVIEWS, ID.unique(), data);
            return res.json({ success: true });
        }

        // ───── Liste (par défaut) ─────
        const type = body.type === 'up' ? 'up' : 'down'; // 👎 par défaut — c'est ce qu'on vient corriger en priorité
        const limit = Math.min(body.limit || DEFAULT_LIMIT, 50);
        const result = await databases.listDocuments(DATABASE_ID, COLLECTION_MESSAGES, [
            Query.equal('senderId', VANESSA_USER_ID),
            Query.equal('feedback', type),
            Query.orderDesc('createdAt'),
            Query.limit(limit),
        ]);

        // Déjà traitées (test gardé ou écartée) : on ne les remontre pas.
        let reviewed = new Set();
        if (COLLECTION_REVIEWS && result.documents.length > 0) {
            const r = await databases.listDocuments(DATABASE_ID, COLLECTION_REVIEWS, [Query.equal('messageId', result.documents.map((m) => m.$id)), Query.limit(100)]).catch(() => ({ documents: [] }));
            reviewed = new Set(r.documents.map((d) => d.messageId));
        }

        // Pour chaque réponse notée, va chercher le message juste avant elle dans la même conversation — la question qui l'a provoquée.
        const withContext = await Promise.all(result.documents.filter((m) => !reviewed.has(m.$id)).map(async (msg) => {
            try {
                const preceding = await databases.listDocuments(DATABASE_ID, COLLECTION_MESSAGES, [
                    Query.equal('conversationId', msg.conversationId),
                    Query.lessThan('createdAt', msg.createdAt),
                    Query.orderDesc('createdAt'),
                    Query.limit(1),
                ]);
                return { $id: msg.$id, conversationId: msg.conversationId, reply: msg.content, createdAt: msg.createdAt, question: preceding.documents[0]?.content || null };
            } catch {
                return { $id: msg.$id, conversationId: msg.conversationId, reply: msg.content, createdAt: msg.createdAt, question: null };
            }
        }));

        return res.json({ success: true, messages: withContext, canReview: !!COLLECTION_REVIEWS });
    } catch (err) {
        error(err.message);
        return res.json({ success: false, error: err.message }, 500);
    }
};
