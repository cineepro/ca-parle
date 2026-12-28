// src/features/notes/services/notesService.ts — Vanessa
// Cahier de notes personnel. Tout passe par la Function `manage-notes`, qui ne
// donne accès qu'aux notes de la personne connectée.
//
// Les champs rappelAt/recurrence/items/status sont les mêmes que ceux que Vanessa
// utilise depuis la discussion (outils `noter`/`modifier_note`/`terminer_note`,
// voir functions/send-message/src/notebookTools.js) : une note que Vanessa crée ou
// change reste donc modifiable ici exactement comme une note tapée par la personne.
import { callFunction } from '@/api/functionsClient';
import { FUNCTIONS } from '@/api/constants';

export interface NoteItem {
    text: string;
    done: boolean;
}

export type NoteRecurrence = 'aucune' | 'quotidien' | 'hebdomadaire';
export type NoteStatus = 'ouvert' | 'fait';

export interface UserNote {
    $id: string;
    title: string;
    content: string;
    items: NoteItem[];
    rappelAt: string | null;
    recurrence: NoteRecurrence;
    status: NoteStatus;
    createdAt: string;
    updatedAt: string;
}

export interface NotePatch {
    title?: string;
    content?: string;
    items?: NoteItem[];
    rappelAt?: string | null;
    recurrence?: NoteRecurrence;
    status?: NoteStatus;
}

export interface DateSuggestion {
    rappelAt: string;
    matchedText: string;
}

export const NOTE_MAX_TITLE = 120;
export const NOTE_MAX_CONTENT = 5000;
export const NOTE_MAX_ITEMS = 20;
export const NOTE_MAX_ITEM_CHARS = 200;
export const NOTE_RECURRENCES: { value: NoteRecurrence; label: string }[] = [
    { value: 'aucune', label: 'Une seule fois' },
    { value: 'quotidien', label: 'Tous les jours' },
    { value: 'hebdomadaire', label: 'Toutes les semaines' },
];

export const notesService = {
    async list(): Promise<UserNote[]> {
        const result = await callFunction<{ notes: UserNote[] }>(FUNCTIONS.MANAGE_NOTES, { action: 'list' });
        return result.notes;
    },

    async create(patch: NotePatch): Promise<UserNote> {
        const result = await callFunction<{ note: UserNote }>(FUNCTIONS.MANAGE_NOTES, { action: 'create', ...patch });
        return result.note;
    },

    async update(id: string, patch: NotePatch): Promise<UserNote> {
        const result = await callFunction<{ note: UserNote }>(FUNCTIONS.MANAGE_NOTES, { action: 'update', id, ...patch });
        return result.note;
    },

    /** Marque une note faite (ou la rouvre avec done:false). Si une récurrence est réglée, le serveur reprogramme directement la prochaine échéance. */
    async complete(id: string, done = true): Promise<UserNote> {
        const result = await callFunction<{ note: UserNote }>(FUNCTIONS.MANAGE_NOTES, { action: 'complete', id, done });
        return result.note;
    },

    async remove(id: string): Promise<void> {
        await callFunction(FUNCTIONS.MANAGE_NOTES, { action: 'delete', id });
    },

    /** Reconnaît une date/heure en français dans `text` — aucune écriture, aucun appel à Claude (coût zéro). */
    async detectDate(text: string): Promise<DateSuggestion | null> {
        const result = await callFunction<{ suggestion: DateSuggestion | null }>(FUNCTIONS.MANAGE_NOTES, { action: 'detect_date', text });
        return result.suggestion;
    },
};
