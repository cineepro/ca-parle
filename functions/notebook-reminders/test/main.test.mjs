// Simule la base + la messagerie : vérifie l'envoi, l'antidoublon et la reprogrammation. Lancer avec :
//   node --experimental-test-module-mocks --test test/main.test.mjs
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const tables = { N: new Map(), C: new Map(), M: new Map(), NOTIF: new Map() };
let seq = 0;

class FakeDatabases {
    async getDocument(db, col, id) { const d = tables[col].get(id); if (!d) throw new Error('not found'); return d; }
    async createDocument(db, col, id, data) { const key = id === 'unique()' ? `d${++seq}` : id; const d = { $id: key, ...data }; tables[col].set(key, d); return d; }
    async updateDocument(db, col, id, data) { const d = tables[col].get(id); Object.assign(d, data); return d; }
    async deleteDocument(db, col, id) { tables[col].delete(id); }
    async listDocuments(db, col, queries) {
        let docs = [...tables[col].values()];
        for (const raw of queries) {
            const q = JSON.parse(raw);
            if (q.method === 'equal') docs = docs.filter((d) => q.values.includes(d[q.attribute]));
            if (q.method === 'notEqual') docs = docs.filter((d) => !q.values.includes(d[q.attribute]));
            if (q.method === 'lessThanEqual') docs = docs.filter((d) => d[q.attribute] && d[q.attribute] <= q.values[0]);
            if (q.method === 'contains') docs = docs.filter((d) => (d[q.attribute] || []).includes(q.values[0]));
            if (q.method === 'limit') docs = docs.slice(0, q.values[0]);
        }
        return { total: docs.length, documents: docs };
    }
}
const pushes = [];
class FakeMessaging { async createPush(...args) { pushes.push(args); } }
mock.module('node-appwrite', {
    namedExports: {
        Client: class { setEndpoint() { return this; } setProject() { return this; } setKey() { return this; } },
        Databases: FakeDatabases,
        Messaging: FakeMessaging,
        Query: new Proxy({}, { get: (_, method) => (attribute, values) => JSON.stringify({ method, attribute, values: [].concat(values ?? []) }) }),
        ID: { unique: () => 'unique()' },
        Permission: { read: () => 'r', update: () => 'u' },
        Role: { user: (id) => `user:${id}` },
    },
});
Object.assign(process.env, {
    DATABASE_ID: 'db', COLLECTION_USER_NOTES: 'N', COLLECTION_CONVERSATIONS: 'C', COLLECTION_MESSAGES: 'M',
    COLLECTION_NOTIFICATIONS: 'NOTIF', VANESSA_USER_ID: 'vanessa',
});
const { default: handler } = await import('../src/main.js');
const run = async () => { let out; await handler({ res: { json: (o) => { out = o; return out; } }, log: () => {}, error: () => {} }); return out; };

tables.C.set('conv1', { $id: 'conv1', participantIds: ['vanessa', 'awa'] });

test('note due : message envoyé, push déclenché, rappelAt vidé (pas de récurrence)', async () => {
    tables.N.set('note1', { $id: 'note1', userId: 'awa', title: 'Payer la facture', content: '', items: '', status: 'ouvert', recurrence: 'aucune', rappelAt: '2026-01-01T00:00:00.000Z', lastReminderSentAt: '' });
    const r = await run();
    assert.equal(r.sent, 1);
    assert.equal(tables.N.get('note1').rappelAt, '');
    assert.ok([...tables.M.values()].some((m) => m.conversationId === 'conv1' && /Payer la facture/.test(m.content)));
    assert.equal(pushes.length, 1);
});

test('note récurrente : rappelAt avancé, statut reste ouvert', async () => {
    tables.N.set('note2', { $id: 'note2', userId: 'awa', title: 'Sortir les poubelles', content: '', items: '', status: 'ouvert', recurrence: 'hebdomadaire', rappelAt: '2026-01-01T07:00:00.000Z', lastReminderSentAt: '' });
    const r = await run();
    assert.equal(r.sent, 1);
    assert.equal(r.reprogrammed, 1);
    assert.equal(tables.N.get('note2').rappelAt, '2026-01-08T07:00:00.000Z');
    assert.equal(tables.N.get('note2').status, 'ouvert');
});

test('note future : ignorée', async () => {
    tables.N.clear();
    tables.N.set('future', { $id: 'future', userId: 'awa', title: 'Trop tôt', status: 'ouvert', recurrence: 'aucune', rappelAt: '2099-01-01T00:00:00.000Z', lastReminderSentAt: '' });
    const r = await run();
    assert.equal(r.sent, 0);
    assert.equal(r.checked, 0);
});

test('note sans rappel (rappelAt vide) : jamais reprise', async () => {
    tables.N.clear();
    tables.N.set('norap', { $id: 'norap', userId: 'awa', title: 'Pas de rappel', status: 'ouvert', recurrence: 'aucune', rappelAt: '', lastReminderSentAt: '' });
    const r = await run();
    assert.equal(r.checked, 0);
});

test('note déjà fermée (status fait) : ignorée même si rappelAt est passé', async () => {
    tables.N.clear();
    tables.N.set('done', { $id: 'done', userId: 'awa', title: 'Déjà fait', status: 'fait', recurrence: 'aucune', rappelAt: '2026-01-01T00:00:00.000Z', lastReminderSentAt: '' });
    const r = await run();
    assert.equal(r.checked, 0);
});

test('antidoublon : un rappel déjà envoyé aujourd\'hui n\'est pas renvoyé', async () => {
    tables.N.clear();
    const now = new Date().toISOString();
    tables.N.set('dup', { $id: 'dup', userId: 'awa', title: 'Déjà envoyé', status: 'ouvert', recurrence: 'aucune', rappelAt: '2026-01-01T00:00:00.000Z', lastReminderSentAt: now });
    const r = await run();
    assert.equal(r.skippedDuplicate, 1);
    assert.equal(r.sent, 0);
});

test('aucune conversation avec Vanessa : rappelAt vidé sans planter, rien envoyé', async () => {
    tables.N.clear();
    tables.N.set('noconv', { $id: 'noconv', userId: 'kofi', title: 'Jamais parlé à Vanessa', status: 'ouvert', recurrence: 'aucune', rappelAt: '2026-01-01T00:00:00.000Z', lastReminderSentAt: '' });
    const r = await run();
    assert.equal(r.sent, 0);
    assert.equal(tables.N.get('noconv').rappelAt, '');
});
