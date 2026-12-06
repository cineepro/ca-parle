// node --test test/lexicon.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickLexicon, LEXICON_PER_MESSAGE } from '../src/lexicon.js';

const docs = (n) => Array.from({ length: n }, (_, i) => ({ $id: 'd' + i, content: `expression ${i}` }));

test('petit lexique : tout est donné, dans l\'ordre', () => {
    assert.deepEqual(pickLexicon(docs(5)).map((d) => d.$id), ['d0', 'd1', 'd2', 'd3', 'd4']);
});
test('grand lexique : un échantillon de la bonne taille, sans doublon', () => {
    const out = pickLexicon(docs(200));
    assert.equal(out.length, LEXICON_PER_MESSAGE);
    assert.equal(new Set(out.map((d) => d.$id)).size, LEXICON_PER_MESSAGE);
});
test('l\'échantillon varie d\'un message à l\'autre', () => {
    const a = pickLexicon(docs(200)).map((d) => d.$id).join();
    const b = pickLexicon(docs(200)).map((d) => d.$id).join();
    assert.notEqual(a, b);
});
test('contenus identiques ou vides ignorés', () => {
    const out = pickLexicon([{ content: 'Wèèh' }, { content: ' wèèh ' }, { content: '' }, { content: 'On dit koi' }, {}, null]);
    assert.deepEqual(out.map((d) => d.content), ['Wèèh', 'On dit koi']);
});
test('tirage déterministe avec un générateur fixé (testable)', () => {
    const seq = () => 0;   // toujours 0 → mélange prévisible
    assert.equal(pickLexicon(docs(40), 5, seq).length, 5);
});
