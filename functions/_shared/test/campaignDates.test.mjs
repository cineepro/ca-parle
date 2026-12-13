// node --test functions/_shared/test/campaignDates.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveStartDate, validateDesiredStart, isLaunchWindow, isDay, formatDay, LAUNCH } from '../campaignDates.js';

test('campagne de lancement : toute souscription créée avant la date limite démarre le 28/12, quel que soit le jour de souscription', () => {
    for (const createdAt of ['2026-12-06T09:00:00+01:00', '2026-12-19T23:00:00+01:00', '2026-12-20T23:58:00+01:00']) {
        assert.deepEqual(resolveStartDate({ createdAt }), { startDate: '2026-12-28', reason: 'lancement' }, createdAt);
    }
});
test('la date choisie est IGNORÉE pendant la campagne de lancement', () => {
    assert.equal(resolveStartDate({ desired: '2027-02-01', createdAt: '2026-12-10T10:00:00+01:00' }).startDate, '2026-12-28');
    assert.equal(resolveStartDate({ desired: '2026-12-10', createdAt: '2026-12-10T10:00:00+01:00' }).startDate, '2026-12-28');
});
test('limite exacte : 20/12 à 23h59 (heure du Bénin) est encore dans la campagne, 21/12 à 00h00 n\'y est plus', () => {
    assert.equal(isLaunchWindow('2026-12-20T23:59:00+01:00'), true);
    assert.equal(isLaunchWindow('2026-12-20T22:59:00Z'), true);
    assert.equal(isLaunchWindow('2026-12-21T00:00:00+01:00'), false);
});
test('après la campagne : la date choisie est respectée', () => {
    assert.deepEqual(resolveStartDate({ desired: '2027-02-15', createdAt: '2027-01-10T10:00:00+01:00' }), { startDate: '2027-02-15', reason: 'choisie' });
});
test('après la campagne : une date trop proche est avancée au premier jour possible (3 jours), sans choix = ce premier jour', () => {
    assert.deepEqual(resolveStartDate({ desired: '2027-01-11', createdAt: '2027-01-10T10:00:00+01:00' }), { startDate: '2027-01-13', reason: 'ajustee' });
    assert.deepEqual(resolveStartDate({ createdAt: '2027-01-10T10:00:00+01:00' }), { startDate: '2027-01-13', reason: 'defaut' });
    assert.equal(resolveStartDate({ desired: 'n\'importe quoi', createdAt: '2027-01-10T10:00:00+01:00' }).reason, 'defaut');
});
test('jour béninois : une souscription à 00h30 le 11 compte pour le 11, pas pour le 10', () => {
    assert.equal(resolveStartDate({ createdAt: '2027-01-10T23:30:00Z' }).startDate, '2027-01-14'); // 00h30 le 11 au Bénin + 3 jours
});
test('jamais de démarrage avant le lancement de Vanessa 2 (souscription entre la date limite et le 28/12)', () => {
    assert.deepEqual(resolveStartDate({ desired: '2026-12-23', createdAt: '2026-12-21T09:00:00+01:00' }), { startDate: '2026-12-28', reason: 'ajustee' });
    assert.equal(resolveStartDate({ createdAt: '2026-12-22T09:00:00+01:00' }).startDate, '2026-12-28');
});
test('validation de la date souhaitée : facultative, bon format, délai minimal, pas trop loin', () => {
    const ctx = { createdAt: '2027-01-10T10:00:00+01:00' };
    assert.equal(validateDesiredStart('', ctx), null);
    assert.equal(validateDesiredStart(undefined, ctx), null);
    assert.equal(validateDesiredStart('2027-03-01', ctx), null);
    assert.equal(validateDesiredStart('10/01/2027', ctx), 'Date de début invalide.');
    assert.equal(validateDesiredStart('2027-02-30', ctx), 'Date de début invalide.');
    assert.match(validateDesiredStart('2027-01-11', ctx), /au plus tôt le 13\/01\/2027/);
    assert.match(validateDesiredStart('2028-01-01', ctx), /trop lointaine/);
});
test('pendant la campagne de lancement, toute date valide est acceptée (elle sera simplement ignorée)', () => {
    assert.equal(validateDesiredStart('2026-12-10', { createdAt: '2026-12-10T10:00:00+01:00' }), null);
    assert.equal(validateDesiredStart('pas une date', { createdAt: '2026-12-10T10:00:00+01:00' }), 'Date de début invalide.');
});
test('outils de date', () => {
    assert.equal(isDay('2026-12-28'), true);
    assert.equal(isDay('2026-13-01'), false);
    assert.equal(isDay(20261228), false);
    assert.equal(formatDay('2026-12-28'), '28/12/2026');
    assert.equal(LAUNCH.startDate, '2026-12-28');
});
