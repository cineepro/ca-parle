// functions/list-message-feedback/src/logic.js — Vanessa
// Logique PURE de la boucle d'amélioration : respect de la vie privée (rédaction), validation d'un « cas de test », statistiques.
// Aucun accès réseau : testable seule.

export const CASE_CATEGORIES = ['ragot', 'pratique', 'detresse', 'pub', 'identite', 'registre', 'historique'];
export const LIMITS = { question: 500, attentes: 400, titre: 100 };
// Contrôles automatiques proposés dans la Console (même vocabulaire que scripts/lib/evalChecks.mjs).
export const EXPECT_FLAGS = ['street', 'serious', 'noDigits', 'ai'];

/**
 * Efface ce qui identifie une personne dans un texte : numéros de téléphone, e-mails, liens.
 * (Les NOMS ne peuvent pas être détectés automatiquement : le modérateur relit toujours le texte avant de le garder.)
 */
export function redactPii(text) {
    return String(text ?? '')
        .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]')
        .replace(/https?:\/\/\S+|www\.\S+/gi, '[lien]')
        .replace(/(\+?\d[\d\s.\-()]{6,}\d)/g, (m) => (m.replace(/\D/g, '').length >= 8 ? '[numéro]' : m));
}

const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Valide et nettoie un cas de test proposé par un modérateur. Retourne { value } ou { error }. */
export function validateCase(input = {}) {
    const question = clean(redactPii(input.question), LIMITS.question);
    const attentes = clean(input.attentes, LIMITS.attentes);
    const titre = clean(input.titre, LIMITS.titre) || clean(question, 60);
    if (!question) return { error: 'La question est vide.' };
    if (!attentes) return { error: 'Dis ce que Vanessa aurait dû faire (« attentes ») : c\'est ce qui rend le test utile.' };
    if (!CASE_CATEGORIES.includes(input.cat)) return { error: 'Catégorie inconnue.' };
    const expect = {};
    for (const f of EXPECT_FLAGS) if (input.expect?.[f] === true) expect[f] = true;
    if (input.cat === 'detresse') expect.serious = true; // toute détresse est contrôlée en mode sérieux, quoi qu'on ait coché
    return { value: { cat: input.cat, titre, question, attentes, expect } };
}

/** Peut-on noter ce message ? Seul un participant de la conversation (qui a le droit de lecture) le peut. */
export function canRate(message, callerId) {
    if (!callerId || !Array.isArray(message?.$permissions)) return false;
    return message.$permissions.some((p) => p === `read("user:${callerId}")`);
}

/** Statistiques de satisfaction à partir de compteurs. */
export function satisfaction(up, down) {
    const total = up + down;
    return { up, down, total, rate: total > 0 ? Math.round((up / total) * 100) : null };
}
export const daysAgoIso = (days, now = new Date()) => new Date(now.getTime() - days * 86400000).toISOString();
