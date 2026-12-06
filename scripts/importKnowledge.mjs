// scripts/importKnowledge.mjs — Vanessa
//
// Import EN MASSE de connaissances depuis un fichier CSV (lexique béninois, repères culturels, démarches…).
//   1. Contrôle seulement (n'écrit rien) :   node scripts/importKnowledge.mjs mon-fichier.csv
//   2. Écrit en base, notes DÉSACTIVÉES :    node scripts/importKnowledge.mjs mon-fichier.csv --apply
//      → elles apparaissent dans la Console, onglet « À activer » ; Vanessa ne s'en sert qu'une fois activées une à une.
//   3. Écrit en base, notes déjà ACTIVES :   node scripts/importKnowledge.mjs mon-fichier.csv --apply --active   (à réserver à du contenu déjà relu)
//
// Le fichier doit avoir une première ligne d'en-têtes : categorie ; contenu  (ou, pour le lexique : categorie ; expression ; sens ; exemple).
// Modèles dans docs/modeles/. La moindre erreur dans le fichier annule tout : rien n'est écrit tant que le fichier n'est pas propre.
// Variables pour --apply (et pour détecter les doublons avec la base) :
//   APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY (droits documents lecture/écriture), APPWRITE_DATABASE_ID, APPWRITE_COLLECTION_VANESSA_KNOWLEDGE
import fs from 'node:fs';
import { parseCsv, buildNotes, normalizeKey, MAX_CHARS_DEFAULT } from './lib/knowledgeCsv.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const apply = args.includes('--apply');
const active = args.includes('--active');
const maxChars = Number((args.find((a) => a.startsWith('--max-chars=')) || '').split('=')[1]) || MAX_CHARS_DEFAULT;
if (!file) { console.error('Usage : node scripts/importKnowledge.mjs fichier.csv [--apply] [--active]'); process.exit(2); }

const E = process.env;
const haveDb = !!(E.APPWRITE_ENDPOINT && E.APPWRITE_PROJECT_ID && E.APPWRITE_API_KEY && E.APPWRITE_DATABASE_ID && E.APPWRITE_COLLECTION_VANESSA_KNOWLEDGE);
if (apply && !haveDb) { console.error('Pour --apply il faut APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID et APPWRITE_COLLECTION_VANESSA_KNOWLEDGE.'); process.exit(2); }

const parsed = parseCsv(fs.readFileSync(file, 'utf-8'));

let db = null, Query = null, ID = null;
const existing = {};
if (haveDb) {
    const sdk = await import('node-appwrite');
    ({ Query, ID } = sdk);
    db = new sdk.Databases(new sdk.Client().setEndpoint(E.APPWRITE_ENDPOINT).setProject(E.APPWRITE_PROJECT_ID).setKey(E.APPWRITE_API_KEY));
    // Doublons avec la base : on lit les notes déjà présentes dans les catégories du fichier (actives ou non).
    // (la colonne « categorie » n'est pas forcément la 1re : on relit aussi via buildNotes ci-dessous, ce n'est qu'une pré-lecture)
    const { rows } = parsed; const head = rows[0]?.cells.map((h) => normalizeKey(h).replace(/ /g, '')) || [];
    const ci = head.indexOf('categorie');
    const cats = ci < 0 ? [] : [...new Set(rows.slice(1).map((r) => String(r.cells[ci] ?? '').trim().toLowerCase()).filter(Boolean))];
    for (const cat of cats) {
        existing[cat] = [];
        let cursor = null;
        for (;;) {
            const q = [Query.equal('category', cat), Query.limit(100)];
            if (cursor) q.push(Query.cursorAfter(cursor));
            const page = (await db.listDocuments(E.APPWRITE_DATABASE_ID, E.APPWRITE_COLLECTION_VANESSA_KNOWLEDGE, q)).documents;
            existing[cat].push(...page.map((d) => normalizeKey(d.content)));
            if (page.length < 100) break;
            cursor = page[page.length - 1].$id;
        }
    }
} else console.log('ℹ️  Pas d\'accès à la base : contrôle du fichier seul (les doublons avec la base ne sont pas vérifiés).\n');

const result = buildNotes(parsed, { maxChars, existingByCategory: existing });
const byCat = result.notes.reduce((m, n) => ({ ...m, [n.category]: (m[n.category] || 0) + 1 }), {});

console.log(`Fichier : ${file} (séparateur « ${parsed.delimiter === '\t' ? 'tabulation' : parsed.delimiter} »)`);
console.log(`✔ ${result.notes.length} note(s) prête(s)${Object.keys(byCat).length ? ' — ' + Object.entries(byCat).map(([c, n]) => `${c} : ${n}`).join(', ') : ''}`);
if (result.duplicates.length) { console.log(`≈ ${result.duplicates.length} doublon(s) ignoré(s) :`); result.duplicates.slice(0, 20).forEach((d) => console.log(`   ligne ${d.line} — ${d.message}`)); }
if (result.errors.length) {
    console.log(`✖ ${result.errors.length} erreur(s) à corriger dans le fichier :`);
    result.errors.slice(0, 50).forEach((e) => console.log(`   ligne ${e.line} — ${e.message}`));
    console.log('\nRien n\'a été écrit. Corrige le fichier puis relance.');
    process.exit(1);
}
if (!apply) { console.log(`\nContrôle terminé : rien n'a été écrit. Pour importer${active ? '' : ' (notes désactivées, à activer dans la Console)'} : ajoute --apply.`); process.exit(0); }

let created = 0;
for (const n of result.notes) {
    await db.createDocument(E.APPWRITE_DATABASE_ID, E.APPWRITE_COLLECTION_VANESSA_KNOWLEDGE, ID.unique(), {
        category: n.category, content: n.content, connectorId: '', active, createdAt: new Date().toISOString(),
    });
    created++;
    if (created % 25 === 0) console.log(`   … ${created}/${result.notes.length}`);
    await new Promise((r) => setTimeout(r, 120)); // reste sous les limites de requêtes d'Appwrite
}
console.log(`\n✔ ${created} note(s) créée(s), ${active ? 'ACTIVES' : 'DÉSACTIVÉES : va dans la Console, onglet « À activer », relis et active celles que tu valides'}.`);
