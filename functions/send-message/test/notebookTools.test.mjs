// node --experimental-test-module-mocks --test test/notebookTools.test.mjs
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const notes = new Map();
let seq = 0;
class FakeDatabases {
    async getDocument(db, col, id) { const d = notes.get(id); if (!d) throw new Error('not found'); return d; }
    async createDocument(db, col, id, data) { const key = id === 'unique()' ? `n${++seq}` : id; const d = { $id: key, ...data }; notes.set(key, d); return d; }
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
        ID: { unique: () => 'unique()' },
        Permission: { read: () => 'r', update: () => 'u', delete: () => 'd' },
        Role: { user: (id) => `user:${id}` },
        Query: new Proxy({}, { get: (_, method) => (attribute, values) => JSON.stringify({ method, attribute, values: [].concat(values ?? []) }) }),
    },
});
const { NOTEBOOK_TOOLS, runNotebookTools } = await import('../src/notebookTools.js');

const ctx = () => ({ databases: new FakeDatabases(), DATABASE_ID: 'db', COLLECTION_USER_NOTES: 'N', callerId: 'awa' });

test('3 outils déclarés, avec un schéma minimal cohérent', () => {
    assert.equal(NOTEBOOK_TOOLS.length, 3);
    assert.deepEqual(NOTEBOOK_TOOLS.map((t) => t.name), ['noter', 'modifier_note', 'terminer_note']);
    assert.ok(NOTEBOOK_TOOLS.every((t) => t.input_schema?.type === 'object'));
});

test('noter : sans date, crée une note simple', async () => {
    const [r] = await runNotebookTools([{ id: 't1', name: 'noter', input: { contenu: 'Acheter du riz' } }], ctx());
    assert.equal(r.is_error, false);
    const body = JSON.parse(r.content);
    assert.equal(body.ok, true);
    assert.equal(body.rappelAt, null);
});

test('noter : avec une phrase de date reconnue, programme le rappel', async () => {
    const [r] = await runNotebookTools([{ id: 't2', name: 'noter', input: { contenu: 'Payer la facture', rappel_texte: 'demain à 9h' } }], ctx());
    const body = JSON.parse(r.content);
    assert.equal(body.ok, true);
    assert.ok(body.rappelAt);
});

test('noter : phrase de date incompréhensible → erreur claire, rien n\'est créé', async () => {
    const before = notes.size;
    const [r] = await runNotebookTools([{ id: 't3', name: 'noter', input: { contenu: 'Truc', rappel_texte: 'blablabla' } }], ctx());
    assert.equal(r.is_error, true);
    assert.match(r.content, /n'ai pas compris/);
    assert.equal(notes.size, before);
});

test('modifier_note : "annule" retire le rappel existant', async () => {
    const [created] = await runNotebookTools([{ id: 't4', name: 'noter', input: { contenu: 'Avec rappel', rappel_texte: 'demain' } }], ctx());
    const id = JSON.parse(created.content).id;
    const [r] = await runNotebookTools([{ id: 't5', name: 'modifier_note', input: { id, rappel_texte: 'annule' } }], ctx());
    const body = JSON.parse(r.content);
    assert.equal(body.ok, true);
    assert.equal(body.rappelAt, null);
});

test('modifier_note : impossible sur la note de quelqu\'un d\'autre', async () => {
    const other = ctx(); other.callerId = 'kofi';
    const [created] = await runNotebookTools([{ id: 't6', name: 'noter', input: { contenu: 'Secret de Kofi' } }], other);
    const id = JSON.parse(created.content).id;
    const [r] = await runNotebookTools([{ id: 't7', name: 'modifier_note', input: { id, contenu: 'piraté' } }], ctx());
    assert.equal(r.is_error, true);
});

test('terminer_note : marque fait, puis rouvre avec fait:false', async () => {
    const [created] = await runNotebookTools([{ id: 't8', name: 'noter', input: { contenu: 'À faire' } }], ctx());
    const id = JSON.parse(created.content).id;
    const [done] = await runNotebookTools([{ id: 't9', name: 'terminer_note', input: { id } }], ctx());
    assert.equal(JSON.parse(done.content).status, 'fait');
    const [reopened] = await runNotebookTools([{ id: 't10', name: 'terminer_note', input: { id, fait: false } }], ctx());
    assert.equal(JSON.parse(reopened.content).status, 'ouvert');
});

test('plusieurs outils dans une même réponse : exécutés dans l\'ordre, un tool_result chacun', async () => {
    const results = await runNotebookTools([
        { id: 'a', name: 'noter', input: { contenu: 'Un' } },
        { id: 'b', name: 'noter', input: { contenu: 'Deux' } },
    ], ctx());
    assert.equal(results.length, 2);
    assert.equal(results[0].tool_use_id, 'a');
    assert.equal(results[1].tool_use_id, 'b');
});

test('outil inconnu (défensif) : tool_result en erreur plutôt qu\'une exception', async () => {
    const [r] = await runNotebookTools([{ id: 'z', name: 'supprimer_tout', input: {} }], ctx());
    assert.equal(r.is_error, true);
});
