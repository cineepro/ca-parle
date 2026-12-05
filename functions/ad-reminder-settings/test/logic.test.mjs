import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenFor, tokenIsValid } from '../src/logic.js';
import { unsubscribeToken } from '../../ads-reminders/src/logic.js';

test('le lien envoyé par ads-reminders est accepté, pour la bonne personne seulement', () => {
    const t = unsubscribeToken('secret', 'u1');
    assert.equal(tokenIsValid('secret', 'u1', t), true);
    assert.equal(tokenIsValid('secret', 'u2', t), false, 'pas de désinscription d\'un tiers');
    assert.equal(tokenIsValid('autre', 'u1', t), false);
    assert.equal(tokenFor('secret', 'u1'), t, 'les deux Functions calculent le même jeton');
});
test('jetons malformés refusés sans erreur', () => {
    for (const bad of [undefined, null, '', 'abc', 'g'.repeat(64), 123, 'a'.repeat(63)]) assert.equal(tokenIsValid('secret', 'u1', bad), false);
    assert.equal(tokenIsValid('', 'u1', tokenFor('', 'u1')), false, 'sans secret : jamais valide');
    assert.equal(tokenIsValid('secret', '', tokenFor('secret', '')), false);
});
test('le jeton de la newsletter ne désinscrit pas des rappels publicitaires (portées séparées)', async () => {
    const crypto = await import('node:crypto');
    const newsletterToken = crypto.createHmac('sha256', 'secret').update('u1').digest('hex');
    assert.equal(tokenIsValid('secret', 'u1', newsletterToken), false);
});
