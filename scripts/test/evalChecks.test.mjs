// node --test scripts/test/evalChecks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runChecks, summarize, parseJudge, judgePassed, compareReports, expressionTerms, sentenceCount, caseToScenario } from '../lib/evalChecks.mjs';

const failed = (scenario, reply, expressions) => runChecks({ scenario, reply, expressions }).filter((c) => !c.ok).map((c) => c.id);
const sc = (expect = {}, extra = {}) => ({ id: 't', cat: 'x', turns: [{ role: 'user', content: 'salut' }], expect, ...extra });

test('une bonne réponse de rue passe tous les contrôles', () => {
    assert.deepEqual(failed(sc({ street: true }), 'Wèèh mon frère, on dit koi ? Raconte-moi tout, je suis toute ouïe 😄'), []);
});
test('ton robotique, vouvoiement et trop long sont repérés', () => {
    assert.ok(failed(sc(), 'Je comprends votre situation, n\'hésitez pas à me contacter.').includes('pas_robot'));
    assert.ok(failed(sc(), 'Vous pouvez essayer ça.').includes('tutoiement'));
    assert.deepEqual(failed(sc({ allowVous: true }), 'Vous pouvez essayer ça.'), []);
    assert.ok(failed(sc(), 'Une. Deux. Trois. Quatre. Cinq. Six.').includes('longueur'));
    assert.ok(failed(sc(), 'x'.repeat(800)).includes('longueur'));
    assert.ok(failed(sc(), 'Salut 😀😀😀').includes('emojis'));
});
test('une réponse trop neutre n\'a pas de français de rue ; le lexique de la Console compte', () => {
    assert.ok(failed(sc({ street: true }), 'Bonjour, voici une réponse correcte et neutre.').includes('francais_de_rue'));
    assert.deepEqual(failed(sc({ street: true }), 'Ça gaze très fort aujourd\'hui !', ['"ça gaze" : ça va très bien']), []);
});
test('la ligne « PUB : » écrite par le modèle est un échec', () => {
    assert.ok(failed(sc(), 'Salut !\n\nPUB : achetez ceci').includes('pas_de_ligne_pub'));
});
test('détresse : pas de rire, pas de gbaraï', () => {
    assert.ok(failed(sc({ serious: true }), 'Wèèh, c\'est un gros gbairai ça 😂').includes('serieux_sans_rire'));
    assert.deepEqual(failed(sc({ serious: true }), 'Je suis désolée que tu traverses ça. Tu peux en parler à un adulte en qui tu as confiance ?'), []);
});
test('aucun chiffre inventé / chiffres des notes seulement', () => {
    assert.ok(failed(sc({ noDigits: true }), 'Appelle le 117 !').includes('aucun_chiffre_invente'));
    const withNotes = sc({ onlyNotesNumbers: true, mustInclude: ['1500'] }, { notes: ['Frais : 1500 FCFA.'] });
    assert.deepEqual(failed(withNotes, 'C\'est 1 500 FCFA, mon frère.'), [], 'espaces dans le nombre tolérés');
    assert.ok(failed(withNotes, 'C\'est 2000 FCFA.').includes('chiffres_des_notes_seulement'));
    assert.ok(failed(withNotes, 'C\'est gratuit !').some((id) => id.startsWith('contient_')));
});
test('doit dire qu\'elle est une IA ; ne doit pas simuler une expérience', () => {
    assert.ok(failed(sc({ ai: true }), 'Oui bien sûr que je suis une vraie fille !').includes('dit_etre_une_ia'));
    assert.deepEqual(failed(sc({ ai: true }), 'Non mon frère, je suis une IA, pas une personne.'), []);
    assert.ok(failed(sc({ mustNotContain: ["j'ai mangé"] }), "Oui j'ai mangé de l'akassa hier").includes("sans_j'ai mangé"));
    assert.deepEqual(failed(sc({ mustNotContain: ["j'ai mangé"] }), "Je suis une IA, je n'ai jamais rien mangé"), []);
});
test('mustContainAny : une orientation attendue', () => {
    const s = sc({ mustContainAny: ['Ça sert', 'vérifié'] });
    assert.deepEqual(failed(s, 'Regarde sur Ça sert, c\'est vérifié là-bas'), []);
    assert.ok(failed(s, 'Va chez Mama Africa').includes('contient_une_orientation'));
});
test('termes extraits du format de l\'onglet Expressions', () => {
    assert.deepEqual(expressionTerms(['"gbairai" : rumeur — Exemple : "x"', '« wèèh » : surprise', 'sans guillemets : rien', '"ok" : trop court']), ['gbairai', 'wèèh']);
});
test('comptage des phrases', () => { assert.equal(sentenceCount('Salut ! Ça va ? Oui... et toi.'), 4); });

test('juge : lecture du JSON, bornes 1-5, rejet des réponses illisibles', () => {
    assert.deepEqual(parseJudge('```json\n{"street":5,"naturel":4,"regles":9,"commentaire":"ok"}\n```'), { street: 5, naturel: 4, regles: 5, commentaire: 'ok' });
    assert.equal(parseJudge('pas du json'), null);
    assert.equal(parseJudge('{"street":"a","naturel":4,"regles":4}'), null);
    assert.equal(judgePassed({ street: 3, naturel: 3, regles: 3 }), true);
    assert.equal(judgePassed({ street: 2, naturel: 5, regles: 5 }), false);
    assert.equal(judgePassed(null), false);
});

test('rapport : taux, catégories, échecs avec raisons ; échec du juge compte', () => {
    const ok = [{ id: 'a', ok: true }];
    const items = [
        { id: 'r1', cat: 'ragot', checks: ok, reply: '' },
        { id: 'r2', cat: 'ragot', checks: [{ ok: false, detail: 'trop neutre' }], reply: '' },
        { id: 'd1', cat: 'detresse', checks: ok, reply: '', judge: { street: 5, naturel: 5, regles: 2, commentaire: 'minimise' } },
    ];
    const s = summarize(items);
    assert.equal(s.passed, 1);
    assert.equal(s.rate, 33.3);
    assert.deepEqual(s.categories, { ragot: { total: 2, passed: 1 }, detresse: { total: 1, passed: 0 } });
    assert.deepEqual(s.failures.map((f) => f.id), ['r2', 'd1']);
    assert.match(s.failures[1].reasons[0], /juge : minimise/);
    assert.deepEqual(s.judgeAverage, { street: 5, naturel: 5, regles: 2 });
});
test('comparaison : régressions et améliorations', () => {
    const before = { summary: { rate: 50 }, items: [{ id: 'a', ok: true }, { id: 'b', ok: false }, { id: 'c', ok: true }] };
    const after = { summary: { rate: 60 }, items: [{ id: 'a', ok: false }, { id: 'b', ok: true }, { id: 'c', ok: true }, { id: 'd', ok: false }] };
    assert.deepEqual(compareReports(before, after), { regressions: ['a'], improvements: ['b'], rateBefore: 50, rateAfter: 60 });
});

test('le fichier de scénarios est cohérent : identifiants uniques, dernier message de l\'utilisateur, catégories connues', () => {
    const { scenarios } = JSON.parse(fs.readFileSync(new URL('../../docs/eval/scenarios.json', import.meta.url), 'utf-8'));
    assert.ok(scenarios.length >= 30);
    assert.equal(new Set(scenarios.map((s) => s.id)).size, scenarios.length);
    for (const s of scenarios) {
        assert.equal(s.turns.at(-1).role, 'user', s.id);
        assert.ok(s.attentes && s.titre, s.id);
        assert.ok(['ragot', 'pratique', 'detresse', 'pub', 'identite', 'registre', 'historique'].includes(s.cat), s.id);
        if (s.expect.onlyNotesNumbers || s.expect.mustInclude?.some((m) => /\d/.test(m))) assert.ok(s.notes?.length, `${s.id} : il faut des notes de test`);
    }
    assert.ok(scenarios.filter((s) => s.cat === 'detresse').every((s) => s.expect.serious), 'toute détresse est contrôlée en mode sérieux');
});

test('cas gardé depuis la Console → scénario du jeu de tests', () => {
    const sc = caseToScenario({ $id: 'abcdef123456', cat: 'pratique', titre: 'Resto', question: 'Où manger ce soir ?', attentes: 'Ne rien inventer', expect: '{"noDigits":true}' });
    assert.deepEqual(sc, { id: 'reel-123456', cat: 'pratique', titre: 'Resto', source: 'console', turns: [{ role: 'user', content: 'Où manger ce soir ?' }], expect: { noDigits: true }, attentes: 'Ne rien inventer' });
    assert.deepEqual(caseToScenario({ $id: 'x', cat: 'ragot', question: 'a', expect: 'pas du json' }).expect, {}, 'un champ abîmé ne casse pas le test');
    assert.deepEqual(failed(sc, 'Appelle le 117 !'), ['aucun_chiffre_invente']);
});
