// node --test test/ads.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { isServing, pickAd, appendAd, cleanAdLine, relevanceScore, AD_MARKER } from '../src/ads.js';

const NOW = new Date('2026-12-30T10:00:00Z');
const base = { approved: true, status: 'planifiee', offer: 'M', adLine: 'Chez Mama Africa, le poulet braisé est à -20 % ce mois !', startsAt: '2026-12-28T00:00:00Z', endsAt: '2027-01-27T23:59:59Z' };
const camp = (o = {}) => ({ $id: 'c' + Math.random().toString(36).slice(2, 6), clientName: 'X', ...base, ...o });
const V = 'vanessa';
const msg = (from, content) => ({ senderId: from, content });

test('diffusable : approuvée, dans la fenêtre de dates, offre publicitaire', () => {
    assert.equal(isServing(camp(), NOW), true);
    assert.equal(isServing(camp({ approved: false }), NOW), false, 'non approuvée');
    assert.equal(isServing(camp({ startsAt: '2027-01-05T00:00:00Z' }), NOW), false, 'pas encore commencée');
    assert.equal(isServing(camp({ endsAt: '2026-12-29T00:00:00Z' }), NOW), false, 'terminée');
    for (const status of ['pause', 'annulee', 'expiree', 'brouillon']) assert.equal(isServing(camp({ status }), NOW), false, status);
    assert.equal(isServing(camp({ offer: 'R' }), NOW), false, 'R = référence locale, pas de PUB');
    assert.equal(isServing(camp({ adLine: '   ' }), NOW), false, 'ligne vide');
    assert.equal(isServing(camp({ endsAt: 'n’importe quoi' }), NOW), false, 'date illisible');
});

test('la fin du contrat retire la pub même sans cron de nettoyage', () => {
    const c = camp({ status: 'active' });
    assert.equal(isServing(c, new Date('2027-01-27T23:59:00Z')), true);
    assert.equal(isServing(c, new Date('2027-01-28T00:00:01Z')), false);
});

test('aucune pub sur un sujet sensible, ni sans campagne', () => {
    assert.equal(pickAd({ campaigns: [camp()], now: NOW, vanessaId: V, sensitive: true }), null);
    assert.equal(pickAd({ campaigns: [], now: NOW, vanessaId: V }), null);
});

test('plafond de fréquence : pas de pub si une des 3 dernières réponses en avait une', () => {
    const c = camp();
    const withAd = [msg('u', 'a'), msg(V, 'r1'), msg('u', 'b'), msg(V, 'r2\n\nPUB : truc'), msg('u', 'c'), msg(V, 'r3')];
    assert.equal(pickAd({ campaigns: [c], now: NOW, history: withAd, vanessaId: V }), null);
    const old = [msg(V, 'x\n\nPUB : ancien'), msg('u', 'a'), msg(V, 'r1'), msg('u', 'b'), msg(V, 'r2'), msg('u', 'c'), msg(V, 'r3')];
    assert.equal(pickAd({ campaigns: [c], now: NOW, history: old, vanessaId: V }), c, 'assez loin : on peut ré-afficher');
    assert.equal(pickAd({ campaigns: [c], now: NOW, history: withAd, vanessaId: V, gap: 1 }), c, 'gap=1 : seule la dernière réponse compte');
});

test('équité : la campagne jamais / la moins récemment diffusée passe d’abord', () => {
    const a = camp({ lastShownAt: '2026-12-30T09:00:00Z' });
    const b = camp({ lastShownAt: '2026-12-30T08:00:00Z' });
    const jamais = camp();
    assert.equal(pickAd({ campaigns: [a, b, jamais], now: NOW, vanessaId: V }), jamais);
    assert.equal(pickAd({ campaigns: [a, b], now: NOW, vanessaId: V }), b);
});

test('pertinence : un mot-clé dans le message de la personne passe devant l’équité', () => {
    const resto = camp({ keywords: 'manger, restaurant, poulet', lastShownAt: '2026-12-30T09:59:00Z' });
    const autre = camp({ keywords: 'forfait, internet' });
    const pick = pickAd({ campaigns: [resto, autre], now: NOW, vanessaId: V, lastUserText: 'je veux manger du poulet ce soir' });
    assert.equal(pick, resto);
    assert.equal(relevanceScore(resto, 'MANGER'), 1, 'sans accents ni majuscules');
    assert.equal(relevanceScore(autre, 'bonjour'), 0);
});

test('on ne répète pas la même campagne à la même personne tant qu’une autre existe', () => {
    const a = camp({ adLine: 'Alpha Boutique : soldes sur toutes les robes !' });
    const b = camp({ adLine: 'Beta Garage : vidange offerte ce mois-ci.' });
    const h = [msg(V, 'ok\n\nPUB : Alpha Boutique : soldes sur toutes les robes !'), msg('u', '1'), msg(V, '2'), msg('u', '3'), msg(V, '4'), msg('u', '5'), msg(V, '6')];
    assert.equal(pickAd({ campaigns: [a, b], now: NOW, history: h, vanessaId: V }), b);
    assert.equal(pickAd({ campaigns: [a], now: NOW, history: h, vanessaId: V }), a, 'une seule campagne : on la ré-affiche plutôt que rien');
});

test('mention ajoutée par le code, sans doublon de préfixe, et jamais au-delà de 2000 caractères', () => {
    const c = camp({ adLine: 'PUB : Chez Mama Africa' });
    assert.equal(cleanAdLine(c.adLine), 'Chez Mama Africa');
    const out = appendAd('Salut ! 😄', c);
    assert.equal(out, 'Salut ! 😄\n\nPUB : Chez Mama Africa');
    assert.ok(AD_MARKER.test(out));
    assert.equal(appendAd('x'.repeat(1990), c), null, 'trop long : pas de pub plutôt qu’un message refusé');
    assert.equal(cleanAdLine('a\n\nb   c'), 'a b c', 'une seule ligne');
});

// ───────── maybeAttachAd : le point d'entrée utilisé par send-message ─────────
import { stripAdLines, maybeAttachAd, recordInteraction, _resetCacheForTests } from '../src/ads.js';

const fakeDb = (campaigns, { failList = false, failUpdate = false } = {}) => {
    const updates = [];
    return {
        updates,
        listDocuments: async () => { if (failList) throw new Error('db down'); return { documents: campaigns }; },
        getDocument: async (_d, _c, id) => ({ ...campaigns.find((c) => c.$id === id), impressions: 4 }),
        updateDocument: async (_d, _c, id, data) => { if (failUpdate) throw new Error('write fail'); updates.push({ id, data }); return {}; },
    };
};
const ctx = (over = {}) => ({ history: [], vanessaId: V, lastUserText: '', now: NOW, databases: fakeDb([camp({ $id: 'c1' })]), DATABASE_ID: 'db', COLLECTION_AD_CAMPAIGNS: 'ads', ...over });

test('stripAdLines retire les lignes PUB imitées ou inventées par le modèle', () => {
    assert.equal(stripAdLines('Salut !\n\nPUB : truc'), 'Salut !');
    assert.equal(stripAdLines('a\nPUB: x\nb'), 'a\nb');
    assert.equal(stripAdLines('Rien de spécial'), 'Rien de spécial');
    assert.equal(stripAdLines(null), '');
});

test('maybeAttachAd : ajoute la pub, compte l’affichage, retire la pub inventée par le modèle', async () => {
    _resetCacheForTests();
    const db = fakeDb([camp({ $id: 'c1' })]);
    const r = await maybeAttachAd(ctx({ reply: 'Coucou !\n\nPUB : pub inventée par le modèle', databases: db }));
    assert.equal(r.campaign.$id, 'c1');
    assert.equal((r.reply.match(/PUB :/g) || []).length, 1, 'une seule mention');
    assert.ok(r.reply.includes('Chez Mama Africa'));
    assert.ok(!r.reply.includes('inventée'));
    assert.equal(db.updates[0].data.impressions, 5);
});

test('maybeAttachAd : skip / sensible → réponse sans aucune pub (même inventée)', async () => {
    _resetCacheForTests();
    for (const o of [{ skip: true }, { sensitive: true }]) {
        const r = await maybeAttachAd(ctx({ reply: 'Ok\n\nPUB : inventée', ...o }));
        assert.equal(r.reply, 'Ok');
        assert.equal(r.campaign, null);
    }
});

test('maybeAttachAd : base en panne ou écriture du compteur en échec → la réponse part quand même', async () => {
    _resetCacheForTests();
    let r = await maybeAttachAd(ctx({ reply: 'Salut', databases: fakeDb([camp()], { failList: true }) }));
    assert.deepEqual([r.reply, r.campaign], ['Salut', null]);
    _resetCacheForTests();
    r = await maybeAttachAd(ctx({ reply: 'Salut', databases: fakeDb([camp({ $id: 'c9' })], { failUpdate: true }) }));
    assert.ok(r.reply.includes('PUB :'), 'le compteur est non bloquant');
});

test('maybeAttachAd : collection non configurée ou réponse vide → rien ne casse', async () => {
    _resetCacheForTests();
    assert.equal((await maybeAttachAd(ctx({ reply: 'Salut', COLLECTION_AD_CAMPAIGNS: undefined }))).reply, 'Salut');
    assert.equal((await maybeAttachAd(ctx({ reply: '' }))).reply, '');
});

test('recordInteraction : compteur +1, et jamais d\'erreur si l\'écriture échoue', async () => {
    const calls = [];
    const db = { getDocument: async () => ({ interactions: 7 }), updateDocument: async (_d, _c, id, data) => { calls.push([id, data]); } };
    await recordInteraction({ databases: db, DATABASE_ID: 'd', COLLECTION_AD_CAMPAIGNS: 'c', campaign: { $id: 'k' } });
    assert.deepEqual(calls, [['k', { interactions: 8 }]]);
    const broken = { getDocument: async () => { throw new Error('x'); }, updateDocument: async () => {} };
    await recordInteraction({ databases: broken, DATABASE_ID: 'd', COLLECTION_AD_CAMPAIGNS: 'c', campaign: { $id: 'k' } });
});
