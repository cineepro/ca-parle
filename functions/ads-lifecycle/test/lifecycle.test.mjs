// node --test test/lifecycle.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { lifecycleStep } from '../src/logic.js';

const c = (o = {}) => ({ approved: true, status: 'planifiee', startsAt: '2026-12-27T23:00:00.000Z', endsAt: '2027-01-26T22:59:59.000Z', ...o });
const at = (s) => new Date(s);

test('avant le début : rien', () => assert.equal(lifecycleStep(c(), at('2026-12-20T00:00:00Z')), null));
test('au début : activation', () => assert.equal(lifecycleStep(c(), at('2026-12-28T06:00:00Z')), 'activate'));
test('en cours et déjà active : rien', () => assert.equal(lifecycleStep(c({ status: 'active' }), at('2027-01-10T00:00:00Z')), null));
test('fin dans 5 jours ou moins : alerte une seule fois', () => {
    assert.equal(lifecycleStep(c({ status: 'active' }), at('2027-01-22T00:00:00Z')), 'warn');
    assert.equal(lifecycleStep(c({ status: 'active', endWarnedAt: '2027-01-22T06:00:00Z' }), at('2027-01-23T00:00:00Z')), null);
});
test('après la fin : expiration, même depuis « active » ou « pause »', () => {
    assert.equal(lifecycleStep(c({ status: 'active' }), at('2027-01-27T06:00:00Z')), 'expire');
    assert.equal(lifecycleStep(c({ status: 'pause' }), at('2027-01-27T06:00:00Z')), 'expire');
});
test('brouillon, annulée, non approuvée, déjà expirée, dates cassées : on n’y touche pas', () => {
    for (const o of [{ status: 'brouillon' }, { status: 'annulee' }, { approved: false }, { status: 'expiree' }, { endsAt: 'x' }]) assert.equal(lifecycleStep(c(o), at('2027-02-01T00:00:00Z')), null);
});
test('en pause pendant la campagne : ni activation ni alerte', () => assert.equal(lifecycleStep(c({ status: 'pause' }), at('2027-01-10T00:00:00Z')), null));
