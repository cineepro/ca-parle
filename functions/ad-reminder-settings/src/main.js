// functions/ad-reminder-settings/src/main.js — Vanessa
// Réglage « Rappels sur les publicités » : arrêter (ou ré-autoriser) les rappels publicitaires de Premium.
//   { action: 'get' }                              → { optOut }                 (connecté)
//   { action: 'set', optOut: true|false }          → { optOut }                 (connecté)
//   { action: 'unsubscribe', userId, token }       → { success }                (public : lien « Se désabonner » des e-mails)
// Arrêter = adRemindersOptOut = true + tous les rappels programmés de la personne sont annulés.
// Ré-autoriser ne reprogramme rien : un nouveau « oui » est toujours nécessaire, campagne par campagne.
//
// Execute access : Any (le lien des e-mails doit marcher sans être connecté). Les actions get/set exigent une session.
import { Client, Databases, Query } from 'node-appwrite';
import { tokenIsValid } from './logic.js';

export default async ({ req, res, error }) => {
    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);
    const databases = new Databases(client);
    const DB = process.env.DATABASE_ID, USERS = process.env.COLLECTION_USERS, INTS = process.env.COLLECTION_AD_INTERACTIONS;

    const stopAll = async (userId) => {
        await databases.updateDocument(DB, USERS, userId, { adRemindersOptOut: true });
        const rows = await databases.listDocuments(DB, INTS, [Query.equal('userId', userId), Query.equal('status', 'consenti'), Query.limit(100)]);
        for (const r of rows.documents) await databases.updateDocument(DB, INTS, r.$id, { status: 'desabonne', consent: false, nextReminderAt: '' });
    };

    try {
        if (!DB || !USERS || !INTS) return res.json({ success: false, error: 'Configuration incomplète.' });
        const body = req.bodyJson ?? JSON.parse(req.body || '{}');

        if (body.action === 'unsubscribe') {
            if (!tokenIsValid(process.env.UNSUB_SECRET, body.userId, body.token)) return res.json({ success: false, error: 'Lien invalide ou expiré.' }, 400);
            await stopAll(body.userId);
            return res.json({ success: true });
        }

        const callerId = req.headers['x-appwrite-user-id'];
        if (!callerId) return res.json({ success: false, error: 'Connexion requise.' }, 401);
        if (body.action === 'get') {
            const u = await databases.getDocument(DB, USERS, callerId);
            return res.json({ success: true, optOut: u.adRemindersOptOut === true });
        }
        if (body.action === 'set') {
            if (body.optOut === true) await stopAll(callerId);
            else await databases.updateDocument(DB, USERS, callerId, { adRemindersOptOut: false });
            return res.json({ success: true, optOut: body.optOut === true });
        }
        return res.json({ success: false, error: 'Action inconnue.' }, 400);
    } catch (err) {
        error(`ad-reminder-settings : ${err.message}`);
        return res.json({ success: false, error: 'Erreur interne.' }, 500);
    }
};
