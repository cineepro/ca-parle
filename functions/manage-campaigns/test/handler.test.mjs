// node --experimental-test-module-mocks --test test/handler.test.mjs
// Création d'une campagne depuis une souscription : dates automatiques. FAUSSE base, aucune écriture réelle.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const store = { users: [], subs: [], camps: [] };
const COL = { U: 'users', S: 'subs', C: 'camps' };
const q = new Proxy({}, { get: (_t, method) => (attribute, values) => ({ method, attribute, values: Array.isArray(values) ? values : [values] }) });
const fakeDb = {
    async getDocument(_d, c, id) { const d = store[COL[c]].find((x) => x.$id === id); if (!d) throw new Error('not found'); return d; },
    async listDocuments(_d, c, queries = []) {
        let docs = store[COL[c]].slice();
        for (const x of queries) if (x.method === 'equal') docs = docs.filter((d) => x.values.includes(d[x.attribute]));
        return { total: docs.length, documents: docs };
    },
    async createDocument(_d, c, id, data) { const d = { $id: `id${store[COL[c]].length + 1}`, ...data }; store[COL[c]].push(d); return d; },
    async updateDocument(_d, c, id, data) { const d = store[COL[c]].find((x) => x.$id === id); Object.assign(d, data); return d; },
};
mock.module('node-appwrite', { namedExports: { Client: class { setEndpoint() { return this; } setProject() { return this; } setKey() { return this; } }, Databases: class { constructor() { return fakeDb; } }, Query: q, ID: { unique: () => 'unique()' } } });
const { default: handler } = await import('../src/main.js');
Object.assign(process.env, { DATABASE_ID: 'db', COLLECTION_USERS: 'U', COLLECTION_AD_CAMPAIGNS: 'C', COLLECTION_SUB_SUBSCRIPTIONS: 'S' });
const call = async (body) => { let out; await handler({ req: { headers: { 'x-appwrite-user-id': 'mod' }, bodyJson: body }, res: { json: (o) => (out = o) }, log: () => {}, error: () => {} }); return out; };
const base = { businessName: 'Chez Mama', activity: 'Restaurant', products: 'Poulet braisé', city: 'Cotonou', status: 'complete' };
const reset = () => { store.users = [{ $id: 'mod', isModerator: true }]; store.camps = []; store.subs = []; };

test('souscription de la campagne de lancement : démarrage le 28/12, fin automatique selon l\'offre', async () => {
    reset();
    store.subs.push({ $id: 's1', offer: 'M', createdAt: '2026-12-07T10:00:00+01:00', startDate: '2026-12-28', ...base });
    store.subs.push({ $id: 's2', offer: 'MH', createdAt: '2026-12-07T10:00:00+01:00', startDate: '2026-12-28', ...base });
    const a = await call({ action: 'create_from_subscription', subscriptionId: 's1' });
    const b = await call({ action: 'create_from_subscription', subscriptionId: 's2' });
    assert.equal(a.success, true, JSON.stringify(a)); assert.equal(b.success, true);
    assert.equal(a.campaign.startsAt, '2026-12-27T23:00:00.000Z');   // 28/12 00h00 heure du Bénin
    assert.equal(a.campaign.endsAt, '2027-01-26T22:59:59.000Z');     // 30 jours
    assert.equal(b.campaign.endsAt, '2027-01-03T22:59:59.000Z');     // 7 jours
});
test('souscription normale (après la campagne) : la date choisie par le client est reprise automatiquement', async () => {
    reset();
    store.subs.push({ $id: 's3', offer: 'N', createdAt: '2027-01-10T10:00:00+01:00', startDate: '2027-02-15', ...base });
    const r = await call({ action: 'create_from_subscription', subscriptionId: 's3' });
    assert.equal(r.campaign.startsAt, '2027-02-14T23:00:00.000Z');
});
test('ancienne souscription sans date : même règle que pour une nouvelle', async () => {
    reset();
    store.subs.push({ $id: 's4', offer: 'M', createdAt: '2026-12-02T10:00:00+01:00', ...base });
    assert.equal((await call({ action: 'create_from_subscription', subscriptionId: 's4' })).campaign.startsAt, '2026-12-27T23:00:00.000Z');
});
test('le modérateur peut toujours forcer une autre date', async () => {
    reset();
    store.subs.push({ $id: 's5', offer: 'M', createdAt: '2026-12-02T10:00:00+01:00', startDate: '2026-12-28', ...base });
    assert.equal((await call({ action: 'create_from_subscription', subscriptionId: 's5', startDate: '2027-01-05' })).campaign.startsAt, '2027-01-04T23:00:00.000Z');
});
