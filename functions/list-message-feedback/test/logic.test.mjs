// node --test test/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { redactPii, validateCase, canRate, satisfaction, daysAgoIso } from '../src/logic.js';

test('rédaction : numéros, e-mails et liens disparaissent ; les petits nombres restent', () => {
    assert.equal(redactPii('Appelle-moi au +229 97 00 00 00 ou kevin.k@mail.com'), 'Appelle-moi au [numéro] ou [e-mail]');
    assert.equal(redactPii('voir https://exemple.bj/page et www.site.com'), 'voir [lien] et [lien]');
    assert.equal(redactPii('0197000000'), '[numéro]');
    assert.equal(redactPii('J\'ai eu 04 en maths sur 20, le 12/03'), 'J\'ai eu 04 en maths sur 20, le 12/03');
    assert.equal(redactPii(null), '');
});
test('cas valide : nettoyé, rédigé, drapeaux limités à ceux connus', () => {
    const r = validateCase({ cat: 'pratique', question: '  Combien   coûte   ça ?  Mon num : 97 00 00 00 ', attentes: 'Ne rien inventer', expect: { noDigits: true, evil: true, street: false } });
    assert.deepEqual(r.value, { cat: 'pratique', titre: 'Combien coûte ça ? Mon num : [numéro]', question: 'Combien coûte ça ? Mon num : [numéro]', attentes: 'Ne rien inventer', expect: { noDigits: true } });
});
test('détresse : toujours en mode sérieux, même si non coché', () => {
    assert.equal(validateCase({ cat: 'detresse', question: 'Je vais mal', attentes: 'Ton posé' }).value.expect.serious, true);
});
test('refus clairs : question vide, attentes vides, catégorie inconnue', () => {
    assert.match(validateCase({ cat: 'ragot', question: '  ', attentes: 'x' }).error, /question/);
    assert.match(validateCase({ cat: 'ragot', question: 'x', attentes: ' ' }).error, /attentes/);
    assert.match(validateCase({ cat: 'pirate', question: 'x', attentes: 'y' }).error, /Catégorie/);
});
test('longueurs bornées', () => {
    const r = validateCase({ cat: 'ragot', question: 'a'.repeat(900), attentes: 'b'.repeat(900), titre: 'c'.repeat(300) });
    assert.equal(r.value.question.length, 500);
    assert.equal(r.value.attentes.length, 400);
    assert.equal(r.value.titre.length, 100);
});
test('notation : seul un participant (droit de lecture) peut noter', () => {
    const msg = { $permissions: ['read("user:alice")', 'read("user:vanessa")', 'update("user:vanessa")'] };
    assert.equal(canRate(msg, 'alice'), true);
    assert.equal(canRate(msg, 'bob'), false);
    assert.equal(canRate(msg, ''), false);
    assert.equal(canRate({}, 'alice'), false);
    assert.equal(canRate(null, 'alice'), false);
});
test('satisfaction : pourcentage, ou null sans avis', () => {
    assert.deepEqual(satisfaction(8, 2), { up: 8, down: 2, total: 10, rate: 80 });
    assert.equal(satisfaction(0, 0).rate, null);
});
test('date de début de fenêtre', () => { assert.equal(daysAgoIso(7, new Date('2026-12-14T00:00:00Z')), '2026-12-07T00:00:00.000Z'); });
