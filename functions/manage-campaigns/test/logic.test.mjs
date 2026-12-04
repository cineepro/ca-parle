// node --test test/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWindow, extendEnd, displayStatus, daysLeft, draftFromSubscription, cleanEdits, approvalProblem, cleanAdLine } from '../src/logic.js';

test('fenêtre : 30 jours depuis le 28/12 (heure du Bénin), dernier jour inclus', () => {
    const w = computeWindow('M', '2026-12-28');
    assert.equal(w.startsAt, '2026-12-27T23:00:00.000Z'); // minuit à Cotonou = 23h UTC la veille
    assert.equal(w.endsAt, '2027-01-26T22:59:59.000Z');    // 30 jours pleins : du 28/12 au 26/01 inclus, 23:59:59 heure du Bénin
});
test('fenêtre : l’hebdomadaire dure 7 jours ; erreurs claires', () => {
    const w = computeWindow('MH', '2026-12-28');
    assert.equal(w.endsAt, '2027-01-03T22:59:59.000Z');
    assert.ok(computeWindow('Z', '2026-12-28').error);
    assert.ok(computeWindow('M', '28/12/2026').error);
    assert.ok(computeWindow('M', '2026-13-45').error);
});
test('statut affiché calculé par les dates', () => {
    const c = { approved: true, status: 'planifiee', startsAt: '2026-12-27T23:00:00.000Z', endsAt: '2027-01-27T22:59:59.000Z' };
    assert.equal(displayStatus({ ...c, approved: false }), 'brouillon');
    assert.equal(displayStatus(c, new Date('2026-12-20T00:00:00Z')), 'planifiee');
    assert.equal(displayStatus(c, new Date('2026-12-30T00:00:00Z')), 'active');
    assert.equal(displayStatus({ ...c, status: 'pause' }, new Date('2026-12-30T00:00:00Z')), 'pause');
    assert.equal(displayStatus(c, new Date('2027-02-01T00:00:00Z')), 'expiree', 'expirée même si le cron n’a pas tourné');
    assert.equal(displayStatus({ ...c, status: 'annulee' }, new Date('2026-12-30T00:00:00Z')), 'annulee');
    assert.equal(daysLeft(c, new Date('2027-01-20T22:59:59Z')), 7);
});
test('prolongation : repart de la fin actuelle, ou de maintenant si déjà expirée', () => {
    const now = new Date('2027-01-10T00:00:00Z');
    assert.equal(extendEnd('2027-01-27T22:59:59.000Z', 30, now).endsAt, '2027-02-26T22:59:59.000Z');
    assert.equal(extendEnd('2027-01-01T00:00:00.000Z', 7, now).endsAt, '2027-01-17T00:00:00.000Z');
    assert.ok(extendEnd('2027-01-27T00:00:00Z', 0).error);
    assert.ok(extendEnd('2027-01-27T00:00:00Z', 400).error);
});
test('brouillon pré-rempli depuis la souscription', () => {
    const d = draftFromSubscription({ $id: 's1', offer: 'M', businessName: 'Chez Mama Africa', activity: 'Restaurant', products: 'Poulet braisé, attiéké', city: 'Cotonou', address: 'Cadjehoun', phone: '0197000000' });
    assert.equal(d.subscriptionId, 's1');
    assert.equal(d.adLine, '');
    assert.match(d.factSheet, /Poulet braisé/);
    assert.match(d.factSheet, /Cadjehoun, Cotonou/);
    assert.match(d.keywords, /restaurant/);
});
test('édition nettoyée : préfixe PUB retiré, longueurs bornées, champs absents ignorés', () => {
    const e = cleanEdits({ adLine: 'PUB : Super offre\n\nchez nous ' + 'x'.repeat(400), keywords: 'Manger, POULET' });
    assert.ok(!/^PUB/i.test(e.adLine));
    assert.ok(e.adLine.length <= 300);
    assert.equal(e.keywords, 'manger, poulet');
    assert.equal('tone' in e, false);
    assert.equal(cleanAdLine('pub: Salut'), 'Salut');
});
test('approbation : souscription soldée + ligne écrite + dates + offre à PUB', () => {
    const ok = { offer: 'M', adLine: 'Salut', startsAt: 'a', endsAt: 'b' };
    assert.equal(approvalProblem(ok, { status: 'complete' }), null);
    assert.match(approvalProblem(ok, { status: 'en_attente' }), /payée/);
    assert.match(approvalProblem({ ...ok, adLine: '' }, { status: 'complete' }), /ligne de pub/);
    assert.match(approvalProblem({ ...ok, startsAt: '' }, { status: 'complete' }), /date de début/);
    assert.match(approvalProblem({ ...ok, offer: 'R' }, { status: 'complete' }), /n’affiche pas/);
});
