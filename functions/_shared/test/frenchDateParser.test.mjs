// node --test functions/_shared/test/frenchDateParser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDateFr } from '../frenchDateParser.js';

// Référence fixe pour des tests reproductibles : mercredi 2026-12-16 10:00 (heure du Bénin, UTC+1) → 09:00 UTC.
const NOW = new Date('2026-12-16T09:00:00.000Z');

test('rien à signaler dans un texte sans aucune date', () => {
    assert.equal(detectDateFr('acheter du riz et des tomates', NOW), null);
});

test('"demain" → le jour suivant, 8h par défaut', () => {
    const r = detectDateFr('rendez-vous demain', NOW);
    assert.ok(r);
    assert.equal(r.iso, '2026-12-17T07:00:00.000Z'); // 17/12 08:00 Bénin = 07:00 UTC
});

test('"demain à 15h" → le jour suivant à l\'heure précisée', () => {
    const r = detectDateFr('rendez-vous demain à 15h', NOW);
    assert.equal(r.iso, '2026-12-17T14:00:00.000Z');
});

test('"après-demain" → +2 jours', () => {
    const r = detectDateFr('après-demain faut pas oublier', NOW);
    assert.equal(r.iso.slice(0, 10), '2026-12-18');
});

test('jour de la semaine nommé → la prochaine occurrence (jamais aujourd\'hui)', () => {
    // NOW est un mercredi. "mercredi" doit donc pointer sur le mercredi SUIVANT (+7j), pas aujourd'hui.
    const r = detectDateFr('mercredi prochain faut payer', NOW);
    assert.equal(r.iso.slice(0, 10), '2026-12-23');
});

test('"vendredi à 9h" (NOW = mercredi) → ce vendredi, dans 2 jours', () => {
    const r = detectDateFr('vendredi à 9h rdv médecin', NOW);
    assert.equal(r.iso, '2026-12-18T08:00:00.000Z');
});

test('"dans 3 jours"', () => {
    const r = detectDateFr('relancer dans 3 jours', NOW);
    assert.equal(r.iso.slice(0, 10), '2026-12-19');
});

test('"dans 2 heures"', () => {
    const r = detectDateFr('rappelle-moi dans 2 heures', NOW);
    assert.equal(r.iso, new Date(NOW.getTime() + 2 * 3600000).toISOString());
});

test('date explicite jj/mm sans année, déjà passée cette année → année suivante', () => {
    // NOW = 16/12/2026. "01/01" est déjà passé cette année pour la logique de comparaison large ? Non : 01/01 < 16/12 donc → 2027.
    const r = detectDateFr('le 01/01 bonne année', NOW);
    assert.equal(r.iso.slice(0, 10), '2027-01-01');
});

test('date explicite jj/mm à venir cette année → année courante', () => {
    const r = detectDateFr('le 24/12 réveillon', NOW);
    assert.equal(r.iso.slice(0, 10), '2026-12-24');
});

test('date en toutes lettres "12 janvier"', () => {
    const r = detectDateFr('paiement le 12 janvier', NOW);
    assert.equal(r.iso.slice(0, 10), '2027-01-12');
});

test('"midi" et "minuit" sont reconnus comme heures', () => {
    assert.equal(detectDateFr('demain à midi', NOW).iso, '2026-12-17T11:00:00.000Z');
    assert.equal(detectDateFr('demain à minuit', NOW).iso, '2026-12-16T23:00:00.000Z');
});

test('une heure seule, sans jour nommé, n\'est pas assez fiable → null', () => {
    assert.equal(detectDateFr('on se voit à 15h', NOW), null);
});
