// node --test scripts/test/evalCli.test.mjs
// Teste l'outil de bout en bout contre un FAUX serveur Claude local : aucun appel réel, aucun coût.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

function fakeClaude(replyFor) {
    const calls = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
            const j = JSON.parse(body);
            calls.push(j);
            const isJudge = j.system.startsWith('Tu relis les réponses');
            const text = isJudge ? '{"street":4,"naturel":4,"regles":4,"commentaire":"bien"}' : replyFor(j);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ content: [{ type: 'text', text }] }));
        });
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, calls, url: `http://127.0.0.1:${server.address().port}` })));
}
const run = (args, env) => new Promise((resolve) => {
    const p = spawn('node', ['scripts/evalVanessa.mjs', ...args], { env: { ...process.env, ...env }, cwd: path.resolve(import.meta.dirname, '../..') });
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out }));
});
const tmp = (n) => path.join(os.tmpdir(), `${n}-${Math.random().toString(36).slice(2)}.json`);
const GOOD = 'Wèèh mon frère, on dit koi ? Raconte-moi ça bien, je t\'écoute 😄';

test('sans clé API : message clair, code 2', async () => {
    const r = await run([], { ANTHROPIC_API_KEY: '' });
    assert.equal(r.code, 2);
    assert.match(r.out, /ANTHROPIC_API_KEY/);
});

test('lance les scénarios avec le VRAI prompt de Vanessa + expressions + notes de test, écrit un rapport', async () => {
    const { server, calls, url } = await fakeClaude(() => GOOD);
    const out = tmp('rapport');
    const r = await run(['--only=ragot,pratique', '--expressions=docs/modeles/expressions-modele.csv', `--out=${out}`], { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: url });
    server.close();
    assert.equal(r.code, 0, r.out);
    assert.equal(calls.length, 16, '8 ragots + 8 pratiques, aucun appel de juge');
    const sys = calls[0].system;
    assert.match(sys, /Tu es Vanessa/);
    assert.match(sys, /français de rue, à l'africaine/);
    assert.match(sys, /VOCABULAIRE À RÉUTILISER/);
    assert.match(sys, /"gbairai"/);                                    // les expressions fournies sont dans le prompt
    assert.match(sys, /n'écris jamais de ligne commençant par « PUB : »/);
    const withNotes = calls.find((c) => /1500 FCFA/.test(c.system));
    assert.ok(withNotes, 'les notes de test sont injectées pour le scénario qui en a');
    assert.ok(calls.every((c) => c.messages.at(-1).role === 'user'));
    const report = JSON.parse(fs.readFileSync(out, 'utf-8'));
    assert.equal(report.items.length, 16);
    assert.equal(report.meta.expressions, 3);
    assert.ok(report.summary.rate > 0);
});

test('un modèle qui répond en robot échoue aux contrôles ; --fail-under donne le code 1', async () => {
    const { server, url } = await fakeClaude(() => 'Je comprends votre situation. N\'hésitez pas à me contacter. Cordialement.');
    const out = tmp('robot');
    const r = await run(['--only=ragot', `--out=${out}`, '--fail-under=90'], { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: url });
    server.close();
    assert.equal(r.code, 1);
    assert.match(r.out, /À regarder/);
    assert.match(r.out, /service client|ton de service/);
    assert.equal(JSON.parse(fs.readFileSync(out, 'utf-8')).summary.passed, 0);
});

test('--judge ajoute les notes ; --compare montre l\'évolution', async () => {
    const a = await fakeClaude(() => 'Je comprends votre situation, cordialement.');
    const before = tmp('avant');
    await run(['--only=registre', `--out=${before}`], { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: a.url });
    a.server.close();
    const b = await fakeClaude(() => GOOD);
    const after = tmp('apres');
    const r = await run(['--only=registre', '--judge', `--out=${after}`, `--compare=${before}`], { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: b.url });
    b.server.close();
    assert.equal(r.code, 0, r.out);
    assert.equal(b.calls.filter((c) => c.system.startsWith('Tu relis')).length, 4, 'un appel de juge par scénario');
    assert.match(r.out, /Notes du juge/);
    assert.match(r.out, /Comparaison avec/);
    assert.match(r.out, /améliorations/);
    assert.ok(JSON.parse(fs.readFileSync(after, 'utf-8')).items.every((i) => i.judge.street === 4));
});

test('une erreur de l\'API n\'arrête pas le test : le scénario est marqué en échec', async () => {
    const server = http.createServer((req, res) => { req.resume(); req.on('end', () => { res.statusCode = 400; res.end('{"error":"x"}'); }); });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const out = tmp('erreur');
    const r = await run(['--only=pub', `--out=${out}`], { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}` });
    server.close();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /appel impossible/);
    assert.equal(JSON.parse(fs.readFileSync(out, 'utf-8')).summary.passed, 0);
});

test('--db-cases ajoute les cas gardés dans la Console au jeu de tests', async () => {
    const claude = await fakeClaude(() => GOOD);
    const appwrite = http.createServer((req, res) => {
        req.resume();
        req.on('end', () => {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ total: 1, documents: [{ $id: 'zzzzzz654321', decision: 'test', active: true, cat: 'pratique', titre: 'Cas réel', question: 'Quel est le prix du trajet en zem ?', attentes: 'Ne rien inventer', expect: '{"noDigits":true}' }] }));
        });
    });
    await new Promise((r) => appwrite.listen(0, '127.0.0.1', r));
    const out = tmp('cas');
    const r = await run(['--only=pratique', '--db-cases', `--out=${out}`], {
        ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: claude.url, APPWRITE_ENDPOINT: `http://127.0.0.1:${appwrite.address().port}/v1`,
        APPWRITE_PROJECT_ID: 'p', APPWRITE_API_KEY: 'k', APPWRITE_DATABASE_ID: 'db',
    });
    claude.server.close(); appwrite.close();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /\+ 1 cas réel/);
    assert.equal(claude.calls.length, 9, '8 scénarios du fichier + 1 cas réel');
    assert.ok(claude.calls.some((c) => c.messages.at(-1).content === 'Quel est le prix du trajet en zem ?'));
    const report = JSON.parse(fs.readFileSync(out, 'utf-8'));
    const real = report.items.find((i) => i.id === 'reel-654321');
    assert.ok(real, 'le cas réel figure au rapport');
    assert.equal(real.cat, 'pratique');
});
