// node --experimental-test-module-mocks --test test/handler.test.mjs
// Teste start_payment / admin_list avec une FAUSSE base et un FAUX FedaPay : aucun paiement ni écriture réels.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const store = { subs: [], pays: [], users: [], affs: [] };
const COL = { S: 'subs', P: 'pays', U: 'users', A: 'affs' };
let failUnknownStartDate = false;
const q = new Proxy({}, { get: (_t, method) => (attribute, values) => ({ method, attribute, values: Array.isArray(values) ? values : [values] }) });
const fakeDb = {
    async getDocument(_d, c, id) { const d = store[COL[c]].find((x) => x.$id === id); if (!d) throw new Error('not found'); return d; },
    async listDocuments(_d, c, queries = []) {
        let docs = store[COL[c]].slice();
        for (const x of queries) {
            if (x.method === 'equal') docs = docs.filter((d) => x.values.includes(d[x.attribute]));
            if (x.method === 'notEqual') docs = docs.filter((d) => !x.values.includes(d[x.attribute]));
        }
        return { total: docs.length, documents: docs };
    },
    async createDocument(_d, c, id, data) {
        if (COL[c] === 'subs' && failUnknownStartDate && 'startDate' in data) throw new Error('Invalid document structure: Unknown attribute: "startDate"');
        const d = { $id: id === 'unique()' ? `id${store[COL[c]].length + 1}` : id, ...data }; store[COL[c]].push(d); return d;
    },
    async updateDocument(_d, c, id, data) { const d = store[COL[c]].find((x) => x.$id === id); Object.assign(d, data); return d; },
};
mock.module('node-appwrite', { namedExports: { Client: class { setEndpoint() { return this; } setProject() { return this; } setKey() { return this; } }, Databases: class { constructor() { return fakeDb; } }, Query: q, ID: { unique: () => 'unique()' } } });
mock.module('resend', { namedExports: { Resend: class { emails = { send: async () => ({}) }; } } });
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
    const json = (o) => ({ ok: true, status: 200, text: async () => JSON.stringify(o) });
    if (/\/transactions\/\w+\/token/.test(url)) return json({ url: 'https://pay.test/xyz', token: 't' });
    if (/\/transactions$/.test(url)) return json({ 'v1/transaction': { id: 42, status: 'pending', amount: JSON.parse(init.body).amount } });
    return realFetch(url, init);
};
const { default: handler } = await import('../src/main.js');

Object.assign(process.env, {
    DATABASE_ID: 'db', COLLECTION_USERS: 'U', COLLECTION_SUB_AFFILIATES: 'A', COLLECTION_SUB_SUBSCRIPTIONS: 'S', COLLECTION_SUB_PAYMENTS: 'P',
    FEDAPAY_SECRET_KEY: 'sk', SITE_URL: 'https://site.test',
});
const call = async (body, userId) => {
    let out; const res = { json: (o) => (out = o) };
    await handler({ req: { headers: userId ? { 'x-appwrite-user-id': userId } : {}, bodyJson: body, body: JSON.stringify(body) }, res, log: () => {}, error: () => {} });
    return out;
};
const CLIENT = { businessName: 'Chez Mama', contactName: 'Mama Africa', email: 'mama@test.bj', phone: '0197000000', npi: '1234567890', city: 'Cotonou', products: 'Poulet braisé et attiéké, livraison' };
const pay = (extra = {}) => call({ action: 'start_payment', offer: 'M', amount: 42500, acceptCharter: true, client: CLIENT, ...extra });
const at = (iso) => mock.timers.enable({ apis: ['Date'], now: new Date(iso) });
const reset = () => { store.subs = []; store.pays = []; store.users = [{ $id: 'mod', isModerator: true }]; store.affs = []; failUnknownStartDate = false; mock.timers.reset(); };

test('campagne de lancement : souscrire aujourd\'hui démarre quand même le 28/12, même si le client demande une autre date', async () => {
    reset(); at('2026-12-08T10:00:00+01:00');
    const r = await pay({ startDate: '2027-02-01' });
    assert.equal(r.success, true, JSON.stringify(r));
    assert.equal(store.subs[0].startDate, '2026-12-28');
});
test('après la campagne : la date choisie est enregistrée', async () => {
    reset(); at('2027-01-10T10:00:00+01:00');
    assert.equal((await pay({ startDate: '2027-02-15' })).success, true);
    assert.equal(store.subs[0].startDate, '2027-02-15');
});
test('après la campagne : une date trop proche est refusée avec un message clair, et rien n\'est créé', async () => {
    reset(); at('2027-01-10T10:00:00+01:00');
    const r = await pay({ startDate: '2027-01-11' });
    assert.equal(r.success, false);
    assert.match(r.error, /au plus tôt le 13\/01\/2027/);
    assert.equal(store.subs.length, 0);
});
test('sans date choisie : premier jour possible', async () => {
    reset(); at('2027-01-10T10:00:00+01:00');
    await pay();
    assert.equal(store.subs[0].startDate, '2027-01-13');
});
test('base pas encore mise à jour (champ startDate absent) : le client peut quand même payer', async () => {
    reset(); at('2026-12-08T10:00:00+01:00'); failUnknownStartDate = true;
    const r = await pay();
    assert.equal(r.success, true, JSON.stringify(r));
    assert.ok(r.paymentUrl);
    assert.equal(store.subs.length, 1);
    assert.equal('startDate' in store.subs[0], false);
});
test('vue modérateur : date effective, y compris pour une ancienne souscription sans le champ', async () => {
    reset(); at('2026-12-08T10:00:00+01:00');
    store.subs.push({ $id: 'old', offer: 'M', price: 85000, paidAmount: 85000, status: 'complete', businessName: 'Ancien', createdAt: '2026-12-02T09:00:00+01:00' });
    store.subs.push({ $id: 'new', offer: 'MH', price: 25000, paidAmount: 0, status: 'en_attente', businessName: 'Nouveau', createdAt: '2026-12-07T09:00:00+01:00', startDate: '2026-12-28' });
    const r = await call({ action: 'admin_list' }, 'mod');
    assert.equal(r.success, true, JSON.stringify(r));
    assert.deepEqual(r.subscriptions.map((s) => [s.id, s.startDate]).sort(), [['new', '2026-12-28'], ['old', '2026-12-28']]);
});
