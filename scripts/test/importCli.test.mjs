// node --test scripts/test/importCli.test.mjs
// Teste le script d'import de bout en bout contre un FAUX serveur Appwrite local : ce qui part vers la base, sans toucher à la vraie.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

function fakeAppwrite(existing = []) {
    const writes = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
            res.setHeader('Content-Type', 'application/json');
            if (req.method === 'GET' && /\/documents/.test(req.url)) return res.end(JSON.stringify({ total: existing.length, documents: existing }));
            if (req.method === 'POST' && /\/documents/.test(req.url)) { const j = JSON.parse(body || '{}'); writes.push(j.data); return res.end(JSON.stringify({ $id: 'x' + writes.length, ...j.data })); }
            res.statusCode = 404; res.end('{}');
        });
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, writes, url: `http://127.0.0.1:${server.address().port}/v1` })));
}
const run = (args, env) => new Promise((resolve) => {
    const p = spawn('node', ['scripts/importKnowledge.mjs', ...args], { env: { ...process.env, ...env }, cwd: path.resolve(import.meta.dirname, '../..') });
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out }));
});
const tmpCsv = (txt) => { const f = path.join(os.tmpdir(), `k-${Math.random().toString(36).slice(2)}.csv`); fs.writeFileSync(f, txt); return f; };

test('--apply écrit les notes DÉSACTIVÉES, sans doublon avec la base, au bon format', async () => {
    const { server, writes, url } = await fakeAppwrite([{ $id: 'old', category: 'culture_benin', content: 'Déjà là' }]);
    const env = { APPWRITE_ENDPOINT: url, APPWRITE_PROJECT_ID: 'p', APPWRITE_API_KEY: 'k', APPWRITE_DATABASE_ID: 'db', APPWRITE_COLLECTION_VANESSA_KNOWLEDGE: 'kn' };
    const f = tmpCsv('categorie;contenu\nculture_benin;DEJA LA\nculture_benin;Nouvelle info\n');
    const r = await run([f, '--apply'], env);
    server.close();
    assert.equal(r.code, 0, r.out);
    assert.equal(writes.length, 1, 'le doublon avec la base n\'est pas recréé');
    assert.equal(writes[0].content, 'Nouvelle info');
    assert.equal(writes[0].category, 'culture_benin');
    assert.equal(writes[0].active, false, 'désactivée par défaut');
    assert.equal(writes[0].connectorId, '');
    assert.match(r.out, /DÉSACTIVÉES/);
});
test('--apply --active : notes actives', async () => {
    const { server, writes, url } = await fakeAppwrite([]);
    const env = { APPWRITE_ENDPOINT: url, APPWRITE_PROJECT_ID: 'p', APPWRITE_API_KEY: 'k', APPWRITE_DATABASE_ID: 'db', APPWRITE_COLLECTION_VANESSA_KNOWLEDGE: 'kn' };
    const r = await run([tmpCsv('categorie;contenu\nculture_benin;Info\n'), '--apply', '--active'], env);
    server.close();
    assert.equal(r.code, 0, r.out);
    assert.equal(writes[0].active, true);
});
test('une erreur dans le fichier : RIEN n\'est écrit, code de sortie 1', async () => {
    const { server, writes, url } = await fakeAppwrite([]);
    const env = { APPWRITE_ENDPOINT: url, APPWRITE_PROJECT_ID: 'p', APPWRITE_API_KEY: 'k', APPWRITE_DATABASE_ID: 'db', APPWRITE_COLLECTION_VANESSA_KNOWLEDGE: 'kn' };
    const r = await run([tmpCsv('categorie;contenu\nculture_benin;Bonne ligne\npublicite;Interdite\n'), '--apply'], env);
    server.close();
    assert.equal(r.code, 1);
    assert.equal(writes.length, 0);
    assert.match(r.out, /ligne 3/);
});
test('sans --apply : contrôle seulement, rien n\'est écrit', async () => {
    const { server, writes, url } = await fakeAppwrite([]);
    const env = { APPWRITE_ENDPOINT: url, APPWRITE_PROJECT_ID: 'p', APPWRITE_API_KEY: 'k', APPWRITE_DATABASE_ID: 'db', APPWRITE_COLLECTION_VANESSA_KNOWLEDGE: 'kn' };
    const r = await run([tmpCsv('categorie;contenu\nculture_benin;Info\n')], env);
    server.close();
    assert.equal(r.code, 0, r.out);
    assert.equal(writes.length, 0);
    assert.match(r.out, /rien n'a été écrit/);
});
