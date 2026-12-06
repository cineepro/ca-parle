// functions/send-message/src/lexicon.js — Vanessa
// Le lexique (expressions que Vanessa doit réutiliser) peut maintenant compter des centaines d'entrées.
// À chaque message on en tire un échantillon : le prompt reste léger et Vanessa varie ses expressions d'un message à l'autre.
export const LEXICON_FETCH_LIMIT = 200;   // entrées actives lues en base
export const LEXICON_PER_MESSAGE = 30;    // entrées données à Vanessa à chaque message

/** Échantillon aléatoire (mélange de Fisher-Yates) de `max` entrées, sans doublon de contenu. */
export function pickLexicon(docs, max = LEXICON_PER_MESSAGE, rng = Math.random) {
    const seen = new Set();
    const unique = (docs || []).filter((d) => {
        const key = String(d?.content ?? '').trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    if (unique.length <= max) return unique;
    const a = unique.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, max);
}
