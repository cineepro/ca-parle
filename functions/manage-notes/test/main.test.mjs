// Simule la base : vérifie la propriété des notes et les nouveaux champs (rappel, récurrence, checklist). Lancer avec :
//   node --experimental-test-module-mocks --test test/main.test.mjs
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const notes = new Map();
let seq = 0;

class FakeDatabases {
    async getDocument(db, col, id) { const d = notes.get(id); if (!d) throw new Error('not found'); return d; }
    async createDocument(db, col, id, data) { const key = id === 'unique()' ? `n${++seq}` : id; const d = { $id: key, $createdAt: data.createdAt, $updatedAt: data.updatedAt, ...data }; notes.set(key, d); return d; }
    async updateDocument(db, col, id, data) { const d = notes.get(id); Object.assign(d, data); return d; }
    async deleteDocument(db, col, id) { notes.delete(id); }
    async listDocuments(db, col, queries) {
        let docs = [...notes.values()];
        for (const raw of queries) {
            const q = JSON.parse(raw);
            if (q.method === 'equal') docs = docs.filter((d) => q.values.includes(d[q.attribute]));
        }
        return { total: docs.length, documents: docs };
    }
}
mock.module('node-appwrite', {
    namedExports: {
        Client: class { setEndpoint() { return this; } setProject() { return this; } setKey() { return this; } },
        Databases: FakeDatabases,
        Query: new Proxy({}, { get: (_, method) => (attribute, values) => JSON.stringify({ method, attribute, values: [].concat(values ?? []) }) }),
        ID: { unique: () => 'unique()' },
        Permission: { read: () => 'r', update: () => 'u', delete: () => 'd' },
        Role: { user: (id) => `user:${id}` },
    },
});
process.env.DATABASE_ID = 'db';
process.env.COLLECTION_USER_NOTES = 'N';
const { default: handler } = await import('../src/main.js');

const call = async (userId, body) => {
    let out;
    await handler({
        req: { headers: userId ? { 'x-appwrite-user-id': userId } : {}, bodyJson: body },
        res: { json: (o, status) => { out = { ...o, _status: status }; return out; } },
        log: () => {}, error: () => {},
    });
    return out;
};

test('sans identité : refusé', async () => {
    const r = await call(null, { action: 'list' });
    assert.equal(r.success, false);
    assert.equal(r._status, 401);
});

test('création simple : titre + contenu, champs par défaut', async () => {
    const r = await call('awa', { action: 'create', title: 'Courses', content: 'Riz, tomates' });
    assert.equal(r.success, true);
    assert.equal(r.note.status, 'ouvert');
    assert.equal(r.note.recurrence, 'aucune');
    assert.equal(r.note.rappelAt, null);
    assert.deepEqual(r.note.items, []);
});

test('note vide refusée', async () => {
    const r = await call('awa', { action: 'create', title: '', content: '  ' });
    assert.equal(r.success, false);
});

test('création avec rappel, récurrence et checklist', async () => {
    const r = await call('awa', {
        action: 'create', title: 'Facture', content: 'Payer avant vendredi',
        rappelAt: '2026-12-25T08:00:00.000Z', recurrence: 'hebdomadaire',
        items: [{ text: 'Vérifier le montant' }, { text: 'Payer' }],
    });
    assert.equal(r.success, true);
    assert.equal(r.note.rappelAt, '2026-12-25T08:00:00.000Z');
    assert.equal(r.note.recurrence, 'hebdomadaire');
    assert.deepEqual(r.note.items, [{ text: 'Vérifier le montant', done: false }, { text: 'Payer', done: false }]);
});

test('date de rappel invalide refusée', async () => {
    const r = await call('awa', { action: 'create', content: 'x', rappelAt: 'pas-une-date' });
    assert.equal(r.success, false);
});

test('récurrence inconnue refusée', async () => {
    const r = await call('awa', { action: 'create', content: 'x', recurrence: 'mensuel' });
    assert.equal(r.success, false);
});

test('list ne renvoie que les notes du demandeur', async () => {
    await call('kofi', { action: 'create', title: 'Secret de Kofi', content: 'yyy' });
    const r = await call('awa', { action: 'list' });
    assert.ok(r.notes.every((n) => n.title !== 'Secret de Kofi'));
});

test('update : impossible sur la note de quelqu\'un d\'autre', async () => {
    const created = await call('kofi', { action: 'create', content: 'privé à Kofi' });
    const r = await call('awa', { action: 'update', id: created.note.$id, content: 'piraté' });
    assert.equal(r.success, false);
    assert.match(r.error, /introuvable/);
});

test('update : la personne peut changer une note, même si Vanessa l\'a créée (aucun champ réservé)', async () => {
    const created = await call('awa', { action: 'create', content: 'écrite par Vanessa', title: 'Auto' });
    const r = await call('awa', { action: 'update', id: created.note.$id, content: 'corrigée par la personne elle-même' });
    assert.equal(r.success, true);
    assert.equal(r.note.content, 'corrigée par la personne elle-même');
});

test('complete : marque fait, sans récurrence', async () => {
    const created = await call('awa', { action: 'create', content: 'à faire une fois' });
    const r = await call('awa', { action: 'complete', id: created.note.$id });
    assert.equal(r.success, true);
    assert.equal(r.note.status, 'fait');
});

test('complete : avec récurrence hebdomadaire, reprogramme au lieu de clore', async () => {
    const created = await call('awa', {
        action: 'create', content: 'sortir les poubelles', recurrence: 'hebdomadaire', rappelAt: '2026-12-21T07:00:00.000Z',
    });
    const r = await call('awa', { action: 'complete', id: created.note.$id });
    assert.equal(r.success, true);
    assert.equal(r.note.status, 'ouvert'); // reprogrammée, pas clôturée
    assert.equal(r.note.rappelAt, '2026-12-28T07:00:00.000Z'); // +7 jours
});

test('complete done:false : rouvre une note faite', async () => {
    const created = await call('awa', { action: 'create', content: 'relire le contrat' });
    await call('awa', { action: 'complete', id: created.note.$id });
    const r = await call('awa', { action: 'complete', id: created.note.$id, done: false });
    assert.equal(r.note.status, 'ouvert');
});

test('delete : impossible sur la note de quelqu\'un d\'autre', async () => {
    const created = await call('kofi', { action: 'create', content: 'à garder' });
    const r = await call('awa', { action: 'delete', id: created.note.$id });
    assert.equal(r.success, false);
    assert.ok(notes.has(created.note.$id));
});

test('detect_date : reconnaît une date sans toucher à la base', async () => {
    const r = await call('awa', { action: 'detect_date', text: 'rendez-vous demain à 15h' });
    assert.equal(r.success, true);
    assert.ok(r.suggestion.rappelAt);
});

test('detect_date : rien à signaler → suggestion null, pas une erreur', async () => {
    const r = await call('awa', { action: 'detect_date', text: 'acheter du pain' });
    assert.equal(r.success, true);
    assert.equal(r.suggestion, null);
});

test('action inconnue', async () => {
    const r = await call('awa', { action: 'voler_les_notes' });
    assert.equal(r.success, false);
});
