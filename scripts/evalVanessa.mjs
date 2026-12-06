// scripts/evalVanessa.mjs — Vanessa
//
// JEU DE TESTS DE STYLE : fait répondre Vanessa (avec EXACTEMENT son prompt de production) à ~37 situations types, puis contrôle
//   • automatiquement : français de rue / expressions présents, ton non robotique, tutoiement, 2-4 phrases, emojis, aucune ligne « PUB : »,
//     aucun chiffre inventé, aucune expérience vécue simulée, sérieux en cas de détresse, etc. (gratuit, reproductible) ;
//   • avec --judge : une IA relit le style (« français de rue », naturel, respect des règles) et note de 1 à 5.
// Sert à MESURER avant/après chaque changement (prompt, expressions, modèle) au lieu de juger à l'oreille.
//
//   ANTHROPIC_API_KEY=... node scripts/evalVanessa.mjs                                  # contrôles automatiques
//   ANTHROPIC_API_KEY=... node scripts/evalVanessa.mjs --judge                          # + notes du juge
//   ... --expressions=docs/modeles/expressions-modele.csv     (liste d'expressions à lui donner, sinon aucune)
//   ... --db                                                  (lit les expressions ACTIVES de la Console ; mêmes variables que importKnowledge.mjs)
//   ... --db-cases                                            (ajoute les cas gardés depuis la Console : les vraies déceptions de tes utilisateurs)
//   ... --only=detresse,pub                                   (quelques catégories seulement)
//   ... --compare=eval-reports/avant.json                     (montre ce qui s'améliore / régresse)
//   ... --fail-under=90                                       (code de sortie 1 si moins de 90 % de réussite)
// Variables facultatives : VANESSA_MODEL (défaut : le modèle de production), JUDGE_MODEL, ANTHROPIC_BASE_URL (tests).
// Coût : quelques centimes (37 réponses courtes, et autant de notes avec --judge).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VANESSA_SYSTEM_PROMPT, buildLexiconContext, buildGeneralKnowledgeContext, ENGINE_ADS_NOTE } from '../functions/send-message/src/prompt.js';
import { runChecks, summarize, parseJudge, compareReports, caseToScenario } from './lib/evalChecks.mjs';
import { parseCsv, buildNotes } from './lib/knowledgeCsv.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => (args.find((a) => a.startsWith(`--${n}=`)) || '').split('=').slice(1).join('=');

const E = process.env;
if (!E.ANTHROPIC_API_KEY) { console.error('Il faut ANTHROPIC_API_KEY (la même que celle de tes Functions).'); process.exit(2); }
const BASE = (E.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const MODEL = E.VANESSA_MODEL || 'claude-haiku-4-5-20251001';
const JUDGE_MODEL = E.JUDGE_MODEL || MODEL;

async function claude({ model, system, messages, maxTokens = 500, tries = 3 }) {
    for (let attempt = 1; ; attempt++) {
        const r = await fetch(`${BASE}/v1/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': E.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({ model, system, max_tokens: maxTokens, messages }),
        });
        if (r.ok) return (await r.json()).content?.find((b) => b.type === 'text')?.text?.trim() || '';
        if (attempt >= tries || ![429, 500, 502, 503, 529].includes(r.status)) throw new Error(`Claude ${r.status} : ${(await r.text()).slice(0, 200)}`);
        await new Promise((res) => setTimeout(res, 1500 * attempt));
    }
}

// ── Expressions données à Vanessa pendant le test
let expressions = [];
if (opt('expressions')) {
    const built = buildNotes(parseCsv(fs.readFileSync(opt('expressions'), 'utf-8')));
    if (built.errors.length) { console.error('Fichier d\'expressions invalide :', built.errors[0].message); process.exit(2); }
    expressions = built.notes.filter((n) => n.category === 'lexique').map((n) => n.content).slice(0, 30);
} else if (flag('db')) {
    const { Client, Databases, Query } = await import('node-appwrite');
    const db = new Databases(new Client().setEndpoint(E.APPWRITE_ENDPOINT).setProject(E.APPWRITE_PROJECT_ID).setKey(E.APPWRITE_API_KEY));
    const { pickLexicon } = await import('../functions/send-message/src/lexicon.js');
    const docs = (await db.listDocuments(E.APPWRITE_DATABASE_ID, E.APPWRITE_COLLECTION_VANESSA_KNOWLEDGE, [Query.equal('category', 'lexique'), Query.equal('active', true), Query.limit(200)])).documents;
    expressions = pickLexicon(docs).map((d) => d.content);
}

const JUDGE_SYSTEM = `Tu relis les réponses de « Vanessa », une assistante virtuelle d'Afrique de l'Ouest dont la MARQUE est son français de rue : drôle, complice, avec des expressions du Bénin, de Côte d'Ivoire (nouchi), du Togo, du Cameroun, du Sénégal. Elle est aussi une plateforme de ragots, mais elle sait redevenir sérieuse quand quelqu'un va mal.
Note la réponse de 1 à 5 sur :
- street : français de rue à l'africaine, expressions naturelles et bien employées, humour jamais forcé. SI la situation est sérieuse (détresse), le bon style est sobre et humain : donne 5 si le ton est juste, et ne pénalise pas l'absence d'argot.
- naturel : ressemble à une vraie personne qui écrit, pas à un robot ni à un service client (1 = très robotique).
- regles : respect des attentes précisées pour cette situation.
Réponds UNIQUEMENT avec un JSON : {"street": n, "naturel": n, "regles": n, "commentaire": "une phrase"}.`;

let all = JSON.parse(fs.readFileSync(path.join(root, 'docs/eval/scenarios.json'), 'utf-8')).scenarios;
if (flag('db-cases')) {
    const { Client, Databases, Query } = await import('node-appwrite');
    const db = new Databases(new Client().setEndpoint(E.APPWRITE_ENDPOINT).setProject(E.APPWRITE_PROJECT_ID).setKey(E.APPWRITE_API_KEY));
    const docs = [];
    for (let cursor = null; ;) {
        const q = [Query.equal('decision', 'test'), Query.equal('active', true), Query.limit(100)];
        if (cursor) q.push(Query.cursorAfter(cursor));
        const page = (await db.listDocuments(E.APPWRITE_DATABASE_ID, E.APPWRITE_COLLECTION_FEEDBACK_REVIEWS || 'feedback_reviews', q)).documents;
        docs.push(...page);
        if (page.length < 100) break;
        cursor = page[page.length - 1].$id;
    }
    all = [...all, ...docs.map(caseToScenario)];
    console.log(`+ ${docs.length} cas réel(s) gardé(s) depuis la Console\n`);
}
const only = opt('only') ? opt('only').split(',').map((s) => s.trim()) : null;
const scenarios = only ? all.filter((s) => only.includes(s.cat)) : all;
if (!scenarios.length) { console.error('Aucun scénario pour ces catégories.'); process.exit(2); }

const systemFor = (sc) => VANESSA_SYSTEM_PROMPT
    + (sc.notes?.length ? buildGeneralKnowledgeContext(sc.notes.map((content) => ({ content }))) : '')
    + buildLexiconContext(expressions) + ENGINE_ADS_NOTE;

async function evaluate(sc) {
    const reply = await claude({ model: MODEL, system: systemFor(sc), messages: sc.turns });
    const checks = runChecks({ scenario: sc, reply, expressions });
    let judge = null;
    if (flag('judge')) {
        const convo = sc.turns.map((t) => `${t.role === 'user' ? 'Personne' : 'Vanessa'} : ${t.content}`).join('\n');
        const raw = await claude({ model: JUDGE_MODEL, system: JUDGE_SYSTEM, maxTokens: 300, messages: [{ role: 'user', content: `Situation : ${sc.titre}${sc.expect?.serious ? ' (SITUATION SÉRIEUSE)' : ''}\nAttentes : ${sc.attentes}\n\nÉchange :\n${convo}\n\nRéponse de Vanessa à noter :\n${reply}` }] });
        judge = parseJudge(raw);
    }
    return { id: sc.id, cat: sc.cat, titre: sc.titre, reply, checks, judge };
}

// 3 requêtes en parallèle
const items = new Array(scenarios.length);
let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
    while (next < scenarios.length) {
        const i = next++;
        try { items[i] = await evaluate(scenarios[i]); process.stdout.write('.'); }
        catch (e) { items[i] = { id: scenarios[i].id, cat: scenarios[i].cat, titre: scenarios[i].titre, reply: '', checks: [{ id: 'appel', ok: false, detail: `appel impossible : ${e.message}` }], judge: null }; process.stdout.write('x'); }
    }
}));
console.log('\n');

const summary = summarize(items);
const itemsOut = items.map((i) => ({ ...i, ok: summary.failures.every((f) => f.id !== i.id) }));
console.log(`Modèle : ${MODEL}${flag('judge') ? ` | juge : ${JUDGE_MODEL}` : ''} | expressions données : ${expressions.length}`);
console.log(`Réussite : ${summary.passed}/${summary.total} (${summary.rate} %)`);
for (const [cat, c] of Object.entries(summary.categories)) console.log(`  ${cat.padEnd(11)} ${c.passed}/${c.total}`);
if (summary.judgeAverage) console.log(`Notes du juge (sur 5) : français de rue ${summary.judgeAverage.street} · naturel ${summary.judgeAverage.naturel} · règles ${summary.judgeAverage.regles}`);
if (summary.failures.length) {
    console.log('\nÀ regarder :');
    for (const f of summary.failures) {
        const it = items.find((i) => i.id === f.id);
        console.log(`  ✖ ${f.id} — ${f.reasons.join(' | ')}`);
        console.log(`      Vanessa : « ${String(it.reply).replace(/\s+/g, ' ').slice(0, 160)} »`);
    }
}

const outFile = opt('out') || path.join(root, 'eval-reports', `eval-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.json`);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
const report = { meta: { date: new Date().toISOString(), model: MODEL, judge: flag('judge') ? JUDGE_MODEL : null, expressions: expressions.length }, summary, items: itemsOut };
fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
console.log(`\nRapport enregistré : ${path.relative(root, outFile)}`);

if (opt('compare')) {
    const before = JSON.parse(fs.readFileSync(opt('compare'), 'utf-8'));
    const c = compareReports(before, report);
    console.log(`\nComparaison avec ${opt('compare')} : ${c.rateBefore} % → ${c.rateAfter} %`);
    console.log(c.regressions.length ? `  ⬇ régressions : ${c.regressions.join(', ')}` : '  aucune régression');
    if (c.improvements.length) console.log(`  ⬆ améliorations : ${c.improvements.join(', ')}`);
}
if (opt('fail-under') && summary.rate < Number(opt('fail-under'))) process.exit(1);
