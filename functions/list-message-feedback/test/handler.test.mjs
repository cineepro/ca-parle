// node --experimental-test-module-mocks --test test/handler.test.mjs
// Teste la Function de bout en bout avec une FAUSSE base (le SDK Appwrite est remplacé) : aucune écriture réelle.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const store = { users: [], messages: [], reviews: [] };
const col = { U: 'users', M: 'messages', R: 'reviews' };
const Q = (method) => (attribute, values) => ({ method, attribute, values: Array.isArray(values) ? values : [values] });
const Query = { equal: Q('equal'), greaterThanEqual: Q('gte'), lessThan: Q('lt'), orderDesc: (a) => ({ method: 'order', attribute: a, values: [] }), limit: (n) => ({ method: 'limit', values: [n] }) };
const fakeDb = {
    async getDocument(_db, c, id) { const d = store[col[c]].find((x) => x.$id === id); if (!d) throw new Error('not found'); return d; },
    async listDocuments(_db, c, queries) {
        let docs = store[col[c]].slice();
        for (const q of queries) {
            if (q.method === 'equal') docs = docs.filter((d) => q.values.includes(d[q.attribute]));
            if (q.method === 'gte') docs = docs.filter((d) => d[q.attribute] >= q.values[0]);
            if (q.method === 'lt') docs = docs.filter((d) => d[q.attribute] < q.values[0]);
        }
        const lim = queries.find((q) => q.method === 'limit')?.values[0] ?? 25;
        return { total: docs.length, documents: docs.slice(0, lim) };
    },
    async createDocument(_db, c, id, data) { const d = { $id: id, ...data }; store[col[c]].push(d); return d; },
};
mock.module('node-appwrite', { namedExports: { Client: class { setEndpoint() { return this; } setProject() { return this; } setKey() { return this; } }, Databases: class { constructor() { return fakeDb; } }, Query, ID: { unique: () => 'id' + Math.random().toString(36).slice(2, 8) } } });
const { default: handler } = await import('../src/main.js');

Object.assign(process.env, { DATABASE_ID: 'db', COLLECTION_USERS: 'U', COLLECTION_MESSAGES: 'M', COLLECTION_FEEDBACK_REVIEWS: 'R', VANESSA_USER_ID: 'vanessa' });
const call = async (body, userId = 'mod') => {
    let out; const res = { json: (o, code = 200) => { out = { ...o, _code: code }; return out; } };
    await handler({ req: { headers: userId ? { 'x-appwrite-user-id': userId } : {}, bodyJson: body }, res, error: () => {} });
    return out;
};
const iso = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString();
const reset = () => {
    store.users = [{ $id: 'mod', isModerator: true }, { $id: 'u1', isModerator: false }];
    store.messages = [
        { $id: 'q1', senderId: 'u1', conversationId: 'c1', content: 'Mon numéro est 97 00 00 00, je cherche un resto', createdAt: iso(2.1), feedback: '' },
        { $id: 'a1', senderId: 'vanessa', conversationId: 'c1', content: 'Va chez Mama Africa, 3000 FCFA', createdAt: iso(2), feedback: 'down' },
        { $id: 'a2', senderId: 'vanessa', conversationId: 'c2', content: 'Wèèh super', createdAt: iso(1), feedback: 'up' },
        { $id: 'a3', senderId: 'vanessa', conversationId: 'c3', content: 'Ancien avis', createdAt: iso(20), feedback: 'down' },
        { $id: 'a4', senderId: 'vanessa', conversationId: 'c4', content: 'Autre avis récent', createdAt: iso(3), feedback: 'up' },
    ];
    store.reviews = [];
};

test('refus : non connecté, et non modérateur', async () => {
    reset();
    assert.equal((await call({ action: 'list' }, '')) ._code, 401);
    assert.equal((await call({ action: 'list' }, 'u1'))._code, 403);
});
test('liste : réponses 👎 avec la question qui précède', async () => {
    reset();
    const r = await call({ action: 'list', type: 'down' });
    assert.equal(r.success, true);
    assert.deepEqual(r.messages.map((m) => m.$id).sort(), ['a1', 'a3']);
    assert.equal(r.messages.find((m) => m.$id === 'a1').question, 'Mon numéro est 97 00 00 00, je cherche un resto');
    assert.equal(r.canReview, true);
});
test('statistiques : 👍 / 👎 sur 7 et 30 jours + tests gardés', async () => {
    reset();
    const r = await call({ action: 'stats' });
    assert.deepEqual(r.last7, { up: 2, down: 1, total: 3, rate: 67 });
    assert.deepEqual(r.last30, { up: 2, down: 2, total: 4, rate: 50 });
    assert.equal(r.tests, 0);
});
test('« garder comme test » : question rédigée, test actif, aucun identifiant de personne conservé', async () => {
    reset();
    const r = await call({ action: 'review', messageId: 'a1', decision: 'test', case: { cat: 'pratique', question: 'Mon numéro est 97 00 00 00, je cherche un resto', attentes: 'Ne donne aucun prix inventé', expect: { noDigits: true } } });
    assert.equal(r.success, true, JSON.stringify(r));
    const saved = store.reviews[0];
    assert.equal(saved.decision, 'test');
    assert.equal(saved.question, 'Mon numéro est [numéro], je cherche un resto');
    assert.deepEqual(JSON.parse(saved.expect), { noDigits: true });
    assert.equal(saved.active, true);
    assert.equal(saved.reviewerId, 'mod');
    assert.ok(!JSON.stringify(saved).includes('u1'), 'ni l\'auteur de la question ni sa conversation ne sont conservés');
    assert.ok(!JSON.stringify(saved).includes('c1'));
});
test('la réponse traitée disparaît de la liste ; on ne la traite pas deux fois', async () => {
    reset();
    await call({ action: 'review', messageId: 'a1', decision: 'ecarte' });
    assert.deepEqual((await call({ action: 'list', type: 'down' })).messages.map((m) => m.$id), ['a3']);
    const again = await call({ action: 'review', messageId: 'a1', decision: 'ecarte' });
    assert.equal(again._code, 409);
    assert.equal((await call({ action: 'stats' })).tests, 0, '« écartée » n\'est pas un test');
});
test('refus : cas incomplet, message non noté, décision inconnue', async () => {
    reset();
    assert.match((await call({ action: 'review', messageId: 'a1', decision: 'test', case: { cat: 'ragot', question: 'x', attentes: '' } })).error, /attentes/);
    assert.equal((await call({ action: 'review', messageId: 'q1', decision: 'ecarte' }))._code, 400);
    assert.equal((await call({ action: 'review', messageId: 'a1', decision: 'peut-être' }))._code, 400);
    assert.equal(store.reviews.length, 0);
});
