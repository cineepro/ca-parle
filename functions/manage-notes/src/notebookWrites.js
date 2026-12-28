// ⚠️ FICHIER GÉNÉRÉ — NE PAS MODIFIER ICI.
// Source : functions/_shared/notebookWrites.js — puis `node scripts/syncPersona.mjs`.

// functions/_shared/notebookWrites.js — Vanessa
// Recopié dans manage-notes et send-message par `node scripts/syncPersona.mjs`.
//
// Logique commune de lecture/écriture d'une note du cahier personnel, partagée entre :
//  - manage-notes (ce que la PERSONNE fait depuis la page « Mon cahier ») ;
//  - send-message (ce que VANESSA fait pendant une discussion, via les outils Claude).
// Un seul endroit pour les règles (limites de taille, qui a le droit de lire/écrire quoi,
// champs valides) : la personne peut donc toujours modifier depuis la page une note que
// Vanessa a créée ou changée — même code, mêmes champs, aucune différence de traitement
// selon qui a écrit quoi.
import { ID, Permission, Role, Query } from 'node-appwrite';
import { detectDateFr } from './frenchDateParser.js';

export const MAX_TITLE_CHARS = 120;
export const MAX_CONTENT_CHARS = 5000;
export const MAX_NOTES_PER_USER = 300;
export const MAX_ITEMS = 20;
export const MAX_ITEM_CHARS = 200;
export const RECURRENCES = ['aucune', 'quotidien', 'hebdomadaire'];
export const STATUSES = ['ouvert', 'fait'];

const clean = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);

/** Checklist (« programme ») : tableau de { text, done }, stocké en JSON dans l'attribut `items` (string). */
export function parseItems(raw) {
    if (!raw) return [];
    try {
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr)) return [];
        return arr.slice(0, MAX_ITEMS).map((it) => ({ text: clean(it?.text, MAX_ITEM_CHARS), done: it?.done === true }));
    } catch { return []; }
}
export function serializeItems(items) {
    if (!Array.isArray(items) || items.length === 0) return '';
    return JSON.stringify(items.slice(0, MAX_ITEMS).map((it) => ({ text: clean(it?.text, MAX_ITEM_CHARS), done: it?.done === true })).filter((it) => it.text));
}

export function toPublicNote(d) {
    return {
        $id: d.$id,
        title: d.title || '',
        content: d.content || '',
        items: parseItems(d.items),
        rappelAt: d.rappelAt || null,
        recurrence: RECURRENCES.includes(d.recurrence) ? d.recurrence : 'aucune',
        status: STATUSES.includes(d.status) ? d.status : 'ouvert',
        createdAt: d.createdAt || d.$createdAt,
        updatedAt: d.updatedAt || d.$updatedAt,
    };
}

/**
 * Essaie de reconnaître une date/heure dans un texte pour PROPOSER un rappel — ne fixe
 * jamais un rappel sans confirmation explicite de la personne (ou de Vanessa, qui doit
 * toujours lui redire la date à voix haute avant de l'enregistrer : voir le prompt outil).
 */
export function suggestReminder(text, now = new Date()) {
    const r = detectDateFr(text, now);
    return r ? { rappelAt: r.iso, matchedText: r.matchedText } : null;
}

/** Lit une note et vérifie que `callerId` en est bien le propriétaire. Renvoie null sinon (jamais une erreur qui distinguerait « n'existe pas » de « pas à toi »). */
export async function getOwnedNote({ databases, DATABASE_ID, COLLECTION_USER_NOTES, id, callerId }) {
    if (!id) return null;
    try {
        const doc = await databases.getDocument(DATABASE_ID, COLLECTION_USER_NOTES, id);
        return doc.userId === callerId ? doc : null;
    } catch { return null; }
}

export async function listNotes({ databases, DATABASE_ID, COLLECTION_USER_NOTES, callerId, limit = MAX_NOTES_PER_USER }) {
    const result = await databases.listDocuments(DATABASE_ID, COLLECTION_USER_NOTES, [
        Query.equal('userId', callerId), Query.limit(limit),
    ]);
    return result.documents.map(toPublicNote).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

function validatePatch(body) {
    const patch = {};
    if (body.title !== undefined) patch.title = clean(body.title, MAX_TITLE_CHARS);
    if (body.content !== undefined) patch.content = clean(body.content, MAX_CONTENT_CHARS);
    if (body.items !== undefined) patch.items = serializeItems(body.items);
    if (body.rappelAt !== undefined) {
        if (body.rappelAt === null || body.rappelAt === '') patch.rappelAt = null;
        else {
            const t = Date.parse(body.rappelAt);
            if (!Number.isFinite(t)) throw new Error('Date de rappel invalide.');
            patch.rappelAt = new Date(t).toISOString();
        }
    }
    if (body.recurrence !== undefined) {
        if (!RECURRENCES.includes(body.recurrence)) throw new Error(`Récurrence inconnue : ${body.recurrence}`);
        patch.recurrence = body.recurrence;
    }
    if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) throw new Error(`Statut inconnu : ${body.status}`);
        patch.status = body.status;
    }
    return patch;
}

export async function createNote({ databases, DATABASE_ID, COLLECTION_USER_NOTES, callerId, body }) {
    const patch = validatePatch(body);
    if (!patch.content && !patch.title) throw new Error('La note est vide.');
    const existing = await databases.listDocuments(DATABASE_ID, COLLECTION_USER_NOTES, [Query.equal('userId', callerId), Query.limit(1)]);
    if (existing.total >= MAX_NOTES_PER_USER) throw new Error(`Tu as atteint la limite de ${MAX_NOTES_PER_USER} notes. Supprime-en pour en ajouter.`);
    const now = new Date().toISOString();
    const doc = await databases.createDocument(DATABASE_ID, COLLECTION_USER_NOTES, ID.unique(), {
        userId: callerId,
        title: patch.title || '',
        content: patch.content || '',
        items: patch.items || '',
        rappelAt: patch.rappelAt || null,
        recurrence: patch.recurrence || 'aucune',
        status: patch.status || 'ouvert',
        createdAt: now, updatedAt: now,
    }, [Permission.read(Role.user(callerId)), Permission.update(Role.user(callerId)), Permission.delete(Role.user(callerId))]);
    return toPublicNote(doc);
}

export async function updateNote({ databases, DATABASE_ID, COLLECTION_USER_NOTES, callerId, id, body }) {
    const note = await getOwnedNote({ databases, DATABASE_ID, COLLECTION_USER_NOTES, id, callerId });
    if (!note) throw new Error('Note introuvable.');
    const patch = validatePatch(body);
    patch.updatedAt = new Date().toISOString();
    const nextTitle = patch.title ?? note.title;
    const nextContent = patch.content ?? note.content;
    if (!nextTitle && !nextContent) throw new Error('La note ne peut pas être entièrement vide — supprime-la plutôt.');
    const doc = await databases.updateDocument(DATABASE_ID, COLLECTION_USER_NOTES, id, patch);
    return toPublicNote(doc);
}

/** Prochaine échéance d'une note récurrente, à partir de la dernière — utilisé ici et par la Function notebook-reminders. */
export function nextOccurrence(rappelAtIso, recurrence) {
    const stepMs = recurrence === 'quotidien' ? 86400000 : 604800000; // 'hebdomadaire' ou toute autre valeur : 7 jours
    return new Date(Date.parse(rappelAtIso) + stepMs).toISOString();
}

/** Marque une note faite / à refaire. Si une récurrence est réglée, programme directement la prochaine échéance plutôt que de clore la note pour de bon. */
export async function completeNote({ databases, DATABASE_ID, COLLECTION_USER_NOTES, callerId, id, done = true }) {
    const note = await getOwnedNote({ databases, DATABASE_ID, COLLECTION_USER_NOTES, id, callerId });
    if (!note) throw new Error('Note introuvable.');
    const patch = { updatedAt: new Date().toISOString() };
    if (done && note.recurrence && note.recurrence !== 'aucune' && note.rappelAt) {
        patch.rappelAt = nextOccurrence(note.rappelAt, note.recurrence);
        patch.status = 'ouvert'; // la récurrence reprogramme, ne clôt pas
    } else {
        patch.status = done ? 'fait' : 'ouvert';
    }
    const doc = await databases.updateDocument(DATABASE_ID, COLLECTION_USER_NOTES, id, patch);
    return toPublicNote(doc);
}

export async function deleteNote({ databases, DATABASE_ID, COLLECTION_USER_NOTES, callerId, id }) {
    const note = await getOwnedNote({ databases, DATABASE_ID, COLLECTION_USER_NOTES, id, callerId });
    if (!note) throw new Error('Note introuvable.');
    await databases.deleteDocument(DATABASE_ID, COLLECTION_USER_NOTES, id);
}
