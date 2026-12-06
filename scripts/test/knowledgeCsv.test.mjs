// node --test scripts/test/knowledgeCsv.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, buildNotes, normalizeKey } from '../lib/knowledgeCsv.mjs';

const build = (csv, opts) => buildNotes(parseCsv(csv), opts);

test('lecture CSV : séparateur ; , ou tabulation détecté, BOM ignoré', () => {
    assert.equal(parseCsv('\uFEFFa;b\n1;2').delimiter, ';');
    assert.equal(parseCsv('a,b\n1,2').delimiter, ',');
    assert.equal(parseCsv('a\tb\n1\t2').delimiter, '\t');
    assert.deepEqual(parseCsv('\uFEFFa;b\n1;2').rows[0].cells, ['a', 'b']);
});
test('lecture CSV : guillemets, guillemets doublés, séparateur et retour à la ligne dans un champ', () => {
    const p = parseCsv('categorie;contenu\nculture;"Le marché ; très grand\nsur deux lignes ""vraiment"""\n');
    assert.equal(p.rows.length, 2);
    assert.equal(p.rows[1].cells[1], 'Le marché ; très grand\nsur deux lignes "vraiment"');
});
test('numéros de ligne fidèles (pour retrouver l\'erreur dans le tableur)', () => {
    const p = parseCsv('categorie;contenu\nculture;a\n\nculture;b\n');
    assert.deepEqual(p.rows.map((r) => r.line), [1, 2, 4]);
});
test('lexique : contenu composé à partir de expression / sens / exemple', () => {
    const r = build('categorie;expression;sens;exemple\nlexique;On dit koi;Salutation décontractée;On dit koi, ça va ?\n');
    assert.equal(r.errors.length, 0);
    assert.equal(r.notes[0].content, '"On dit koi" : Salutation décontractée — Exemple : "On dit koi, ça va ?"');
    assert.equal(r.notes[0].category, 'lexique');
});
test('lexique sans sens : refusé (Vanessa ne doit pas deviner)', () => {
    const r = build('categorie;expression;sens\nlexique;Truc;\n');
    assert.match(r.errors[0].message, /sens/);
    assert.equal(r.notes.length, 0);
});
test('autres catégories : contenu obligatoire, longueur bornée', () => {
    const r = build(`categorie;contenu\nculture;\nculture;${'x'.repeat(1200)}\nculture;OK\n`);
    assert.equal(r.notes.length, 1);
    assert.equal(r.errors.length, 2);
    assert.match(r.errors[1].message, /trop long/);
});
test('catégories protégées et invalides refusées', () => {
    const r = build('categorie;contenu\npublicite;Achetez !\nressources_urgence;Appelez le 123\nMa Catégorie;x\n;y\n');
    assert.equal(r.notes.length, 0);
    assert.equal(r.errors.length, 4);
    assert.match(r.errors[0].message, /Console/);
});
test('doublons : dans le fichier et avec la base (sans tenir compte des accents/majuscules)', () => {
    const existing = { culture: [normalizeKey('Le marché Dantokpa')] };
    const r = build('categorie;contenu\nculture;LE MARCHE DANTOKPA\nculture;Autre info\nculture;autre  info !\n', { existingByCategory: existing });
    assert.deepEqual(r.notes.map((n) => n.content), ['Autre info']);
    assert.equal(r.duplicates.length, 2);
});
test('en-têtes : accents, majuscules et ordre libres ; colonne obligatoire absente = erreur claire', () => {
    const r = build('Contenu;Catégorie\nUne info;culture\n');
    assert.equal(r.notes[0].content, 'Une info');
    assert.match(build('contenu\nx\n').errors[0].message, /categorie/);
    assert.match(build('categorie\nx\n').errors[0].message, /contenu/);
    assert.match(build('').errors[0].message, /vide/);
});
