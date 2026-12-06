// node --test functions/_shared/test/persona.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { PERSONA_IDENTITY, PERSONA_STYLE_BLOCK, PERSONA_COMPACT, PERSONA_STYLE_LINES, PERSONA_VERSION } from '../vanessaPersona.js';
import { stale, TARGETS } from '../../../scripts/syncPersona.mjs';

test('les copies de la persona dans chaque Function sont à jour', () => {
    assert.deepEqual(stale(), [], 'lance « node scripts/syncPersona.mjs »');
    assert.ok(TARGETS.length >= 5);
});
test('la persona garde ses règles de fond', () => {
    assert.match(PERSONA_IDENTITY, /Tu es une IA/);
    assert.match(PERSONA_IDENTITY, /ne prétends jamais être une personne/);
    assert.match(PERSONA_STYLE_BLOCK, /jamais comme si tu l'avais vécu/);
    assert.match(PERSONA_STYLE_BLOCK, /n'en fabrique pas/);
    assert.match(PERSONA_STYLE_BLOCK, /VOCABULAIRE fourni/);
    assert.equal(PERSONA_VERSION, '2.0');
});
test('le français de rue et les expressions ivoiriennes / nouchi — la marque de Vanessa — sont conservés', () => {
    assert.match(PERSONA_STYLE_BLOCK, /français de rue, à l'africaine/);
    assert.match(PERSONA_STYLE_BLOCK, /jamais en français littéraire ou soutenu/);
    assert.match(PERSONA_STYLE_BLOCK, /Côte d'Ivoire \(nouchi compris\)/);
    for (const mot of ['gbairai', 'wèèh', 'mon frère', 'eh Dieu', 'on dit koi', "c'est comment"]) assert.ok(PERSONA_STYLE_BLOCK.includes(mot), mot);
    assert.match(PERSONA_IDENTITY, /béninoise, camerounaise, ivoirienne/);
    assert.ok(!/passe d'abord|petites touches/.test(PERSONA_STYLE_BLOCK), 'les autres pays ne sont pas relégués');
});
test('la version compacte (publications, relances, rappels) garde le français de rue et le nouchi', () => {
    assert.match(PERSONA_COMPACT, /français de rue/);
    assert.match(PERSONA_COMPACT, /nouchi/);
});
test('version compacte : identité + style, courte', () => {
    assert.ok(PERSONA_COMPACT.startsWith(PERSONA_IDENTITY));
    assert.ok(PERSONA_COMPACT.length < 1800, `trop longue : ${PERSONA_COMPACT.length}`);
    assert.match(PERSONA_COMPACT, /Ça Parle/);
});
