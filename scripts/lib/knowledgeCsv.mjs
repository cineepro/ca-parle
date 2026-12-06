// scripts/lib/knowledgeCsv.mjs — Vanessa
// Lecture et contrôle d'un fichier CSV de connaissances (lexique béninois, culture, démarches…) AVANT toute écriture en base.
// Pur (aucun accès réseau) : testé dans scripts/test/knowledgeCsv.test.mjs.

export const MAX_CHARS_DEFAULT = 1000;
// Ces catégories ne s'importent PAS en masse : la publicité passe par les campagnes (Console), et les numéros d'urgence doivent être vérifiés un par un.
export const PROTECTED_CATEGORIES = ['publicite', 'ressources_urgence'];
const CATEGORY_RE = /^[a-z][a-z0-9_]{1,29}$/;

/** Lecture CSV (RFC 4180) : guillemets, guillemets doublés, retours à la ligne dans un champ, BOM, séparateur « ; » « , » ou tabulation détecté. */
export function parseCsv(text) {
    let src = String(text ?? '').replace(/^\uFEFF/, '');
    const firstLine = src.split(/\r?\n/, 1)[0] || '';
    const outside = firstLine.replace(/"[^"]*"/g, '');
    const delim = [';', '\t', ','].map((d) => [d, outside.split(d).length - 1]).sort((a, b) => b[1] - a[1])[0];
    const sep = delim[1] > 0 ? delim[0] : ';';
    const rows = [];
    let row = [], field = '', inQ = false, line = 1, rowLine = 1;
    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (inQ) {
            if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
            else { field += c; if (c === '\n') line++; }
        } else if (c === '"') inQ = true;
        else if (c === sep) { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && src[i + 1] === '\n') i++;
            row.push(field); field = '';
            if (row.some((f) => f.trim() !== '')) rows.push({ line: rowLine, cells: row });
            row = []; line++; rowLine = line;
        } else field += c;
    }
    row.push(field);
    if (row.some((f) => f.trim() !== '')) rows.push({ line: rowLine, cells: row });
    return { delimiter: sep, rows };
}

export const normalizeKey = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * Transforme les lignes du CSV en notes prêtes à importer.
 * Colonnes reconnues (ordre libre, accents/majuscules ignorés) : categorie, contenu, expression, sens, exemple, source.
 *  - lexique : « expression » (+ « sens », « exemple ») suffit ; le contenu est composé automatiquement.
 *  - autres catégories : « contenu » obligatoire.
 * Retourne { notes: [{ line, category, content }], errors: [{ line, message }], duplicates: [{ line, message }] }
 */
export function buildNotes(parsed, { maxChars = MAX_CHARS_DEFAULT, existingByCategory = {} } = {}) {
    const [head, ...body] = parsed.rows;
    const out = { notes: [], errors: [], duplicates: [] };
    if (!head) { out.errors.push({ line: 0, message: 'Fichier vide.' }); return out; }
    const col = {};
    head.cells.forEach((h, i) => { col[normalizeKey(h).replace(/ /g, '')] = i; });
    if (col.categorie === undefined) { out.errors.push({ line: head.line, message: 'Colonne « categorie » absente de la première ligne.' }); return out; }
    if (col.contenu === undefined && col.expression === undefined) { out.errors.push({ line: head.line, message: 'Il faut une colonne « contenu » (ou « expression » pour le lexique).' }); return out; }
    const get = (r, name) => (col[name] === undefined ? '' : clean(r.cells[col[name]]));
    const seen = new Map(); // catégorie → Set(clés)

    for (const r of body) {
        const category = get(r, 'categorie').toLowerCase();
        if (!CATEGORY_RE.test(category)) { out.errors.push({ line: r.line, message: `Catégorie invalide : « ${category || '(vide)'} » (lettres minuscules, chiffres et _, 2 à 30 caractères).` }); continue; }
        if (PROTECTED_CATEGORIES.includes(category)) { out.errors.push({ line: r.line, message: `La catégorie « ${category} » ne s'importe pas en masse (utilise la Console).` }); continue; }

        let content = get(r, 'contenu');
        if (!content && category === 'lexique') {
            const expr = get(r, 'expression'), sens = get(r, 'sens'), ex = get(r, 'exemple');
            if (!expr) { out.errors.push({ line: r.line, message: 'Lexique : la colonne « expression » est vide.' }); continue; }
            if (!sens) { out.errors.push({ line: r.line, message: `Lexique : le « sens » de « ${expr} » est vide (Vanessa ne doit pas deviner).` }); continue; }
            content = `"${expr}" : ${sens}${ex ? ` — Exemple : "${ex}"` : ''}`; // même format que l'onglet « Expressions » de la Console
        }
        if (!content) { out.errors.push({ line: r.line, message: 'Contenu vide.' }); continue; }
        if (content.length > maxChars) { out.errors.push({ line: r.line, message: `Contenu trop long (${content.length} caractères, maximum ${maxChars}).` }); continue; }

        const key = normalizeKey(content);
        if (!seen.has(category)) seen.set(category, new Set(existingByCategory[category] || []));
        if (seen.get(category).has(key)) { out.duplicates.push({ line: r.line, message: `Déjà présent (dans la base ou plus haut dans le fichier) : « ${content.slice(0, 60)}${content.length > 60 ? '…' : ''} »` }); continue; }
        seen.get(category).add(key);
        out.notes.push({ line: r.line, category, content });
    }
    return out;
}
