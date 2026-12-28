// functions/notebook-reminders/src/logic.js — Vanessa
//
// Construit le TEXTE du rappel à partir de GABARITS écrits une fois pour toutes, dans le
// style de Vanessa — AUCUN appel à l'API Claude ici, volontairement : un rappel personnel ne
// dit jamais rien qui ne soit pas déjà dans la note elle-même, ça n'a donc aucun intérêt de le
// faire réécrire par le modèle à chaque fois (ça coûterait des tokens pour zéro valeur
// ajoutée). Contrairement aux rappels Premium (offre publicitaire, voir ads-reminders), qui ont
// besoin de reformuler un contexte de conversation, celui-ci n'a qu'à annoncer ce que la
// personne a elle-même écrit.
const TEMPLATES_UNIQUE = [
    (t) => `Eh, p'tit rappel 📌 : ${t}`,
    (t) => `Wèèh, tu voulais pas oublier ça : ${t}`,
    (t) => `C'est l'heure ! Tu m'avais dit de te le rappeler : ${t}`,
    (t) => `Mon frère/ma sœur, c'est le moment pour : ${t} 👀`,
    (t) => `Rappel de ton cahier : ${t}`,
];
const TEMPLATES_RECURRENT = [
    (t) => `C'est reparti 🔁 : ${t}`,
    (t) => `Eh Dieu, encore ce rendez-vous régulier : ${t}`,
    (t) => `Comme d'habitude, p'tit rappel : ${t}`,
];

/** Choix stable (même note, même jour → même gabarit) plutôt qu'aléatoire : plus facile à tester, et ça n'a aucune importance pour la personne. */
function pickTemplate(list, seed) {
    let h = 0;
    for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return list[h % list.length];
}

/** Résumé court de la note pour le texte du rappel : le titre s'il y en a un, sinon le début du contenu. */
export function noteSummary(note) {
    if (note.title) return note.title;
    const content = String(note.content || '').trim().replace(/\s+/g, ' ');
    return content.length > 80 ? `${content.slice(0, 80)}…` : content;
}

export function buildReminderText(note) {
    const summary = noteSummary(note) || 'ta note';
    const recurrent = note.recurrence && note.recurrence !== 'aucune';
    const tpl = pickTemplate(recurrent ? TEMPLATES_RECURRENT : TEMPLATES_UNIQUE, note.$id);
    let text = tpl(summary);
    if (Array.isArray(note.itemsParsed) && note.itemsParsed.length > 0) {
        const open = note.itemsParsed.filter((it) => !it.done);
        if (open.length > 0) text += `\n${open.map((it) => `☐ ${it.text}`).join('\n')}`;
    }
    return text;
}

// Contrairement aux rappels publicitaires (jamais entre 20h et 8h, horaire choisi PAR Vanessa),
// un rappel du cahier part à l'heure que LA PERSONNE a elle-même choisie pour sa propre note —
// aucune heure calme n'est appliquée ici : si elle a réglé 22h, c'est qu'elle le veut à 22h.

/** Heure du Bénin (UTC+1, pas d'heure d'été — même convention que campaignDates.js). Sert à l'antidoublon journalier. */
const BENIN_OFFSET_MS = 3600000;
export function beninDayKey(iso) {
    return new Date(Date.parse(iso) + BENIN_OFFSET_MS).toISOString().slice(0, 10);
}
