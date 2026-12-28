// functions/send-message/src/notebookTools.js — Vanessa
//
// Donne à Vanessa la capacité d'ÉCRIRE dans le cahier personnel pendant une conversation
// (jusqu'ici elle ne pouvait que le LIRE — voir buildNotebookContext dans main.js). Activé
// UNIQUEMENT quand le mode « Mon cahier » est actif pour ce tour (effectiveConnectorId ===
// NOTEBOOK_CONNECTOR_ID) : dans tout le reste des conversations, aucun outil n'est déclaré et
// ça ne coûte donc RIEN en tokens sur la quasi-totalité des messages envoyés à Vanessa.
//
// Toute note créée ou modifiée ici passe par functions/_shared/notebookWrites.js — LE MÊME code
// que la Function manage-notes utilisée par la page « Mon cahier ». La personne peut donc
// toujours retrouver, corriger ou supprimer depuis cette page ce que Vanessa vient d'écrire :
// aucun champ ni aucune note « réservée à Vanessa ».
//
// Les dates sont résolues par functions/_shared/frenchDateParser.js (règles + regex), PAS par
// Claude : on demande au modèle la PHRASE dite par la personne ("jeudi à 15h"), jamais un calcul
// de date — un modèle de langage calcule mal les dates de tête, et ça éviterait un aller-retour
// inutile pour un calcul qu'une fonction déterministe fait correctement et sans frais.
import { createNote, updateNote, completeNote, suggestReminder } from './notebookWrites.js';

export const NOTEBOOK_TOOLS = [
    {
        name: 'noter',
        description: "Crée une nouvelle note dans le cahier personnel de cette personne (et seulement le sien). Utilise ça dès qu'elle te demande de noter, retenir ou lui rappeler quelque chose. Si elle a mentionné un moment (jour, heure), mets la PHRASE EXACTE qu'elle a utilisée dans rappel_texte (ex. \"jeudi à 15h\", \"demain\") — ne calcule JAMAIS toi-même une date ISO. Si la date n'a pas pu être comprise, dis-le simplement à la personne et redemande une formulation plus simple (ex. \"jeudi à 15h\" ou \"le 12/01\").",
        input_schema: {
            type: 'object',
            properties: {
                titre: { type: 'string', description: 'Titre court (facultatif).' },
                contenu: { type: 'string', description: 'Le texte de la note.' },
                rappel_texte: { type: 'string', description: "Phrase de la personne indiquant quand la rappeler (facultatif) — ex. \"vendredi à 9h\", \"dans 2 jours\". Laisser vide si aucun rappel demandé." },
                recurrence: { type: 'string', enum: ['aucune', 'quotidien', 'hebdomadaire'], description: "Si la personne dit que c'est régulier (\"tous les jours\", \"chaque semaine\")." },
            },
            required: ['contenu'],
        },
    },
    {
        name: 'modifier_note',
        description: "Modifie une note EXISTANTE du cahier. L'id vient du CAHIER DE NOTES affiché plus haut dans ce contexte (entre crochets après chaque note) — n'invente JAMAIS un id, et si tu ne vois pas de quelle note il s'agit, demande à la personne de préciser plutôt que de deviner.",
        input_schema: {
            type: 'object',
            properties: {
                id: { type: 'string', description: 'Identifiant exact de la note, copié du cahier.' },
                titre: { type: 'string' },
                contenu: { type: 'string' },
                rappel_texte: { type: 'string', description: 'Nouvelle phrase de rappel, ou "aucun" / "annule" pour retirer le rappel existant.' },
                recurrence: { type: 'string', enum: ['aucune', 'quotidien', 'hebdomadaire'] },
            },
            required: ['id'],
        },
    },
    {
        name: 'terminer_note',
        description: "Marque une note comme faite (ou la rouvre si la personne dit qu'elle n'est finalement pas terminée, ou qu'il faut la refaire). L'id vient du CAHIER DE NOTES affiché plus haut — n'invente jamais un id.",
        input_schema: {
            type: 'object',
            properties: {
                id: { type: 'string' },
                fait: { type: 'boolean', description: 'true pour marquer faite (par défaut), false pour rouvrir.' },
            },
            required: ['id'],
        },
    },
];

const NO_REMINDER_WORDS = /^(aucun|annule|annuler|supprime|retire|non|rien)e?s?$/i;

/** Exécute un appel d'outil et renvoie { content, is_error } au format attendu par l'API Claude (tool_result). */
async function runOne(name, input, ctx) {
    try {
        if (name === 'noter') {
            let rappelAt;
            if (input.rappel_texte && !NO_REMINDER_WORDS.test(input.rappel_texte.trim())) {
                const r = suggestReminder(input.rappel_texte);
                if (!r) return { content: `Je n'ai pas compris la date "${input.rappel_texte}" — redemande une formulation simple (ex. "jeudi à 15h", "demain", "le 12/01") avant de réessayer.`, is_error: true };
                rappelAt = r.rappelAt;
            }
            const note = await createNote({ ...ctx, body: { title: input.titre, content: input.contenu, rappelAt, recurrence: input.recurrence } });
            return { content: JSON.stringify({ ok: true, id: note.$id, rappelAt: note.rappelAt }) };
        }
        if (name === 'modifier_note') {
            const body = { title: input.titre, content: input.contenu, recurrence: input.recurrence };
            if (input.rappel_texte !== undefined) {
                if (NO_REMINDER_WORDS.test(String(input.rappel_texte).trim())) body.rappelAt = null;
                else {
                    const r = suggestReminder(input.rappel_texte);
                    if (!r) return { content: `Je n'ai pas compris la date "${input.rappel_texte}" — redemande une formulation simple avant de réessayer.`, is_error: true };
                    body.rappelAt = r.rappelAt;
                }
            }
            const note = await updateNote({ ...ctx, id: input.id, body });
            return { content: JSON.stringify({ ok: true, id: note.$id, rappelAt: note.rappelAt }) };
        }
        if (name === 'terminer_note') {
            const note = await completeNote({ ...ctx, id: input.id, done: input.fait !== false });
            return { content: JSON.stringify({ ok: true, id: note.$id, status: note.status, rappelAt: note.rappelAt }) };
        }
        return { content: `Outil inconnu : ${name}`, is_error: true };
    } catch (err) {
        return { content: err.message || 'Échec.', is_error: true };
    }
}

/** Exécute, dans l'ordre, tous les blocs tool_use d'une réponse Claude ; renvoie les tool_result correspondants. */
export async function runNotebookTools(toolUseBlocks, ctx) {
    const results = [];
    for (const block of toolUseBlocks) {
        const r = await runOne(block.name, block.input || {}, ctx);
        results.push({ type: 'tool_result', tool_use_id: block.id, content: r.content, is_error: r.is_error === true });
    }
    return results;
}
