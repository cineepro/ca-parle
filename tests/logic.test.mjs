import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
    OFFERS, checkAmount, statusFor, commissionFor, commissionStatusFor, validateClient,
    verifyFedapaySignature, mapFedapayStatus, generateCode, minFirstPayment,
} from '../src/logic.js';

const goodClient = {
    businessName: 'Chez Maman', contactName: 'Awa Dossou', email: 'Awa@Mail.com', phone: '0197000000',
    npi: '1234567890', ifu: '', city: 'Cotonou', products: 'Pâtisseries et jus naturels',
};

test('commissions : tableau officiel', () => {
    assert.deepEqual(commissionFor('M', false), { amount: 17000, rate: 20 });
    assert.deepEqual(commissionFor('M', true), { amount: 8500, rate: 10 });
    assert.deepEqual(commissionFor('MH', false), { amount: 3750, rate: 15 });
    assert.deepEqual(commissionFor('MH', true), { amount: 2500, rate: 10 });
    assert.deepEqual(commissionFor('N', false), { amount: 30000, rate: 20 });
    assert.deepEqual(commissionFor('N', true), { amount: 15000, rate: 10 });
    assert.deepEqual(commissionFor('R', false), { amount: 1500, rate: 30 });
    assert.deepEqual(commissionFor('R', true), { amount: 500, rate: 10 });
    assert.equal(OFFERS.N.price, 150000);
});

test('1er versement : jamais sous la moitié, jamais au-dessus du prix', () => {
    assert.equal(minFirstPayment(85000), 42500);
    assert.ok(checkAmount({ price: 85000, paid: 0, amount: 42499 }).error);
    assert.ok(checkAmount({ price: 85000, paid: 0, amount: 42500 }).ok);
    assert.ok(checkAmount({ price: 85000, paid: 0, amount: 85000 }).ok);
    assert.ok(checkAmount({ price: 85000, paid: 0, amount: 85001 }).error);
    assert.ok(checkAmount({ price: 85000, paid: 0, amount: 1000.5 }).error);
    assert.ok(checkAmount({ price: 85000, paid: 0, amount: -5 }).error);
});

test('versements suivants : solde, minimum 1000, paiement ouvert réservé', () => {
    assert.ok(checkAmount({ price: 85000, paid: 42500, amount: 42500 }).ok);
    assert.ok(checkAmount({ price: 85000, paid: 42500, amount: 500 }).error);
    assert.ok(checkAmount({ price: 85000, paid: 84500, amount: 500 }).ok); // le solde est plus petit que 1000
    assert.ok(checkAmount({ price: 85000, paid: 85000, amount: 1000 }).error);
    assert.ok(checkAmount({ price: 85000, paid: 42500, reserved: 42500, amount: 1000 }).error);
    assert.ok(checkAmount({ price: 85000, paid: 42500, reserved: 10000, amount: 32500 }).ok);
});

test('statut : brouillon → en_attente → complete', () => {
    assert.equal(statusFor({ price: 85000, paid: 0 }), 'brouillon');
    assert.equal(statusFor({ price: 85000, paid: 42499 }), 'brouillon');
    assert.equal(statusFor({ price: 85000, paid: 42500 }), 'en_attente');
    assert.equal(statusFor({ price: 85000, paid: 85000 }), 'complete');
    assert.equal(statusFor({ price: 85000, paid: 85000, current: 'annulee' }), 'annulee');
});

test('commission : acquise seulement quand la souscription est soldée, "payee" jamais écrasée', () => {
    assert.equal(commissionStatusFor({ amount: 17000, status: 'en_attente' }), 'en_attente');
    assert.equal(commissionStatusFor({ amount: 17000, status: 'complete' }), 'acquise');
    assert.equal(commissionStatusFor({ amount: 17000, status: 'complete', current: 'payee' }), 'payee');
    assert.equal(commissionStatusFor({ amount: 0, status: 'complete' }), 'aucune');
    assert.equal(commissionStatusFor({ amount: 17000, status: 'annulee' }), 'aucune');
});

test('formulaire client : champs requis, e-mail en minuscules, NPI chiffres, IFU facultatif', () => {
    const ok = validateClient(goodClient);
    assert.equal(ok.client.email, 'awa@mail.com');
    assert.ok(validateClient({ ...goodClient, npi: 'abc' }).error);
    assert.ok(validateClient({ ...goodClient, npi: '' }).error);
    assert.ok(validateClient({ ...goodClient, ifu: '12' }).error);
    assert.ok(validateClient({ ...goodClient, ifu: '1234567890123' }).client);
    assert.ok(validateClient({ ...goodClient, email: 'pasunmail' }).error);
    assert.ok(validateClient({ ...goodClient, products: 'court' }).error);
});

test('signature FedaPay : valide, falsifiée, périmée', () => {
    const secret = 'wh_test';
    const raw = '{"name":"transaction.approved","entity":{"id":1}}';
    const t = String(Math.floor(Date.now() / 1000));
    const s = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
    assert.equal(verifyFedapaySignature(raw, `t=${t},s=${s}`, secret), true);
    assert.equal(verifyFedapaySignature(raw + ' ', `t=${t},s=${s}`, secret), false);
    assert.equal(verifyFedapaySignature(raw, `t=${t},s=${s}`, 'autre'), false);
    assert.equal(verifyFedapaySignature(raw, `t=${Number(t) - 3600},s=${s}`, secret), false);
    assert.equal(verifyFedapaySignature(raw, '', secret), false);
});

test('statuts FedaPay et codes', () => {
    assert.equal(mapFedapayStatus('approved'), 'approved');
    assert.equal(mapFedapayStatus('transferred'), 'approved');
    assert.equal(mapFedapayStatus('declined'), 'declined');
    assert.equal(mapFedapayStatus('pending'), 'pending');
    assert.equal(mapFedapayStatus('refunded'), 'refunded');
    assert.match(generateCode(8), /^[A-HJ-NP-Z2-9]{8}$/);
});