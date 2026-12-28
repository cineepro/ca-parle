// functions/manage-notes/src/main.js — Vanessa
// Cahier de notes personnel. Chaque utilisateur ne voit et ne modifie QUE ses propres notes.
//   { action: 'list' }
//   { action: 'create', title?, content?, items?, rappelAt?, recurrence?, status? }
//   { action: 'update', id, title?, content?, items?, rappelAt?, recurrence?, status? }
//   { action: 'complete', id, done? }   — marque fait/à refaire ; reprogramme si récurrence
//   { action: 'delete', id }
//   { action: 'detect_date', text }    — reconnaît une date en français dans `text`, SANS rien écrire
//                                         (aucun appel à Claude : règles + regex, coût zéro)
//
// Passe par une Function (clé serveur) plutôt que par le SDK du navigateur : l'identité
// vient de l'en-tête x-appwrite-user-id (non falsifiable), et les permissions de chaque
// note sont posées ici, sans dépendre d'un réglage de collection côté Appwrite.
//
// Toute note créée ou changée par VANESSA (depuis une conversation, via send-message) passe
// PAR CE MÊME CODE (notebookWrites.js, partagé) — la personne peut donc toujours la retrouver,
// la modifier ou la supprimer depuis « Mon cahier », exactement comme une note qu'elle a tapée
// elle-même. Aucune différence de traitement selon qui a écrit quoi.
import { Client, Databases } from 'node-appwrite';
import { listNotes, createNote, updateNote, completeNote, deleteNote, suggestReminder } from './notebookWrites.js';

export default async ({ req, res, error }) => {
    const callerId = req.headers['x-appwrite-user-id'];
    if (!callerId) return res.json({ success: false, error: 'Authentification requise.' }, 401);

    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);
    const databases = new Databases(client);
    const DATABASE_ID = process.env.DATABASE_ID;
    const COLLECTION_USER_NOTES = process.env.COLLECTION_USER_NOTES;

    if (!COLLECTION_USER_NOTES) {
        return res.json({ success: false, error: 'COLLECTION_USER_NOTES non configurée.' });
    }

    try {
        const body = req.bodyJson ?? JSON.parse(req.body || '{}');
        const { action, id } = body;
        const ctx = { databases, DATABASE_ID, COLLECTION_USER_NOTES, callerId };

        switch (action) {
            case 'list':
                return res.json({ success: true, notes: await listNotes(ctx) });

            case 'create':
                return res.json({ success: true, note: await createNote({ ...ctx, body }) });

            case 'update':
                return res.json({ success: true, note: await updateNote({ ...ctx, id, body }) });

            case 'complete':
                return res.json({ success: true, note: await completeNote({ ...ctx, id, done: body.done !== false }) });

            case 'delete':
                await deleteNote({ ...ctx, id });
                return res.json({ success: true });

            case 'detect_date': {
                const suggestion = suggestReminder(String(body.text || ''));
                return res.json({ success: true, suggestion });
            }

            default:
                return res.json({ success: false, error: `Action inconnue : ${action}` });
        }
    } catch (err) {
        error(err.message);
        // 200 volontaire : un statut non-2xx masque le message côté Appwrite.
        return res.json({ success: false, error: err.message });
    }
};
