// node --test test/adReminders.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseConsentAnswer, askLine, isAsk, appendAsk, detectReminderEvent, buildReminderAckContext, shouldAsk, recordEngagement, applyReminderEvent, markAsked, STOP_HINT, FIRST_DELAY_MS, REMINDER_MAX } from '../src/adReminders.js';

const NOW = new Date('2026-12-30T10:00:00Z');
const camp = (o = {}) => ({ $id: 'cN', offer: 'N', approved: true, status: 'active', clientName: 'Chez Mama Africa', adLine: 'Poulet -20 %', startsAt: '2026-12-27T23:00:00.000Z', endsAt: '2027-01-26T22:59:59.000Z', ...o });
const V = 'vanessa';

test('réponses claires reconnues par des mots', () => {
    for (const t of ['oui', 'Oui !', 'ouais', 'ok', 'D\'accord', 'vas-y', 'bien sûr', 'avec plaisir', 'oui je veux bien', 'Oui merci']) assert.equal(parseConsentAnswer(t), 'yes', t);
    for (const t of ['non', 'Non merci', 'pas du tout', 'nan', 'jamais', 'bof non']) assert.equal(parseConsentAnswer(t), 'no', t);
    for (const t of ['stop', 'STOP', 'arrête', 'ne me rappelle plus', 'laisse-moi tranquille', 'plus jamais ça']) assert.equal(parseConsentAnswer(t), 'stop', t);
});

test('ambigu = pas de consentement', () => {
    assert.equal(parseConsentAnswer('oui mais pas par mail'), 'no', 'une réserve vaut refus : aucun risque');
    assert.equal(parseConsentAnswer('peut-être'), null);
    assert.equal(parseConsentAnswer('c\'est combien le poulet ?'), null);
    assert.equal(parseConsentAnswer(''), null);
    assert.equal(parseConsentAnswer('oui je pense que je vais y aller demain avec mes amis du campus'), null, 'phrase trop longue');
    assert.equal(parseConsentAnswer('okay mais explique-moi d\'abord le prix s\'il te plaît vraiment'), null);
});

test('la question est ajoutée par le code, avec le nom du client et la limite de rappels', () => {
    const out = appendAsk('Le poulet est à 2500 F.', 'Chez Mama Africa');
    assert.ok(isAsk(out));
    assert.ok(out.includes(askLine('Chez Mama Africa')));
    assert.match(out, new RegExp(`${REMINDER_MAX} rappels max`));
    assert.equal(appendAsk('x'.repeat(1990), 'Chez Mama Africa'), null, 'trop long : pas de question plutôt qu\'un message refusé');
});

const withAsk = (name = 'Chez Mama Africa') => [{ senderId: 'u', content: 'c\'est combien ?' }, { senderId: V, content: appendAsk('2500 F.', name) }];

test('« oui » / « non » après la question → événement pour la bonne campagne', () => {
    const c = camp();
    assert.deepEqual(detectReminderEvent({ campaigns: [c], history: withAsk(), vanessaId: V, lastUserText: 'oui', now: NOW }), { type: 'yes', campaign: c });
    assert.equal(detectReminderEvent({ campaigns: [c], history: withAsk(), vanessaId: V, lastUserText: 'non merci', now: NOW }).type, 'no');
});

test('pas de question juste avant, ou réponse floue → rien', () => {
    const c = camp();
    assert.equal(detectReminderEvent({ campaigns: [c], history: [{ senderId: V, content: 'Salut' }], vanessaId: V, lastUserText: 'oui', now: NOW }), null);
    assert.equal(detectReminderEvent({ campaigns: [c], history: withAsk(), vanessaId: V, lastUserText: 'peut-être', now: NOW }), null);
});

test('campagne terminée ou autre offre : un « oui » ne crée aucun rappel', () => {
    assert.equal(detectReminderEvent({ campaigns: [camp({ endsAt: '2026-12-29T00:00:00Z' })], history: withAsk(), vanessaId: V, lastUserText: 'oui', now: NOW }), null);
    assert.equal(detectReminderEvent({ campaigns: [camp({ offer: 'M' })], history: withAsk(), vanessaId: V, lastUserText: 'oui', now: NOW }), null);
});

test('« stop » après un rappel ou une question arrête tout, même sans campagne identifiable', () => {
    const rappel = [{ senderId: V, content: `Coucou, pour l'offre de Chez Mama Africa…\n\nPUB : Poulet -20 %\n\n${STOP_HINT}` }];
    assert.equal(detectReminderEvent({ campaigns: [camp()], history: rappel, vanessaId: V, lastUserText: 'stop', now: NOW }).type, 'stop');
    assert.equal(detectReminderEvent({ campaigns: [], history: rappel, vanessaId: V, lastUserText: 'arrête', now: NOW }).type, 'stop');
    assert.equal(detectReminderEvent({ campaigns: [camp()], history: rappel, vanessaId: V, lastUserText: 'oui', now: NOW }), null, '« oui » à un rappel n\'est pas un consentement');
    assert.equal(detectReminderEvent({ campaigns: [camp()], history: [{ senderId: V, content: 'Salut' }], vanessaId: V, lastUserText: 'stop', now: NOW }), null, 'hors contexte : on n\'interprète pas');
});

test('consigne d\'accusé de réception : adaptée, et jamais de PUB', () => {
    const c = camp();
    assert.match(buildReminderAckContext({ type: 'yes', campaign: c }), /accepter.*Chez Mama Africa/s);
    assert.match(buildReminderAckContext({ type: 'no', campaign: c }), /ne réinsiste pas/);
    assert.match(buildReminderAckContext({ type: 'stop', campaign: null }), /plus aucune publicité/);
    assert.equal(buildReminderAckContext(null), '');
});

test('question seulement une fois, jamais aux comptes bannis ou désinscrits', () => {
    const row = { status: 'actif', consent: false, askedAt: '' };
    assert.equal(shouldAsk(row, {}), true);
    assert.equal(shouldAsk({ ...row, askedAt: '2026-12-30T00:00:00Z' }, {}), false);
    assert.equal(shouldAsk({ ...row, status: 'refuse' }, {}), false);
    assert.equal(shouldAsk({ ...row, status: 'consenti', consent: true }, {}), false);
    assert.equal(shouldAsk(row, { isBanned: true }), false);
    assert.equal(shouldAsk(row, { adRemindersOptOut: true }), false);
    assert.equal(shouldAsk(null, {}), false);
});

// ───────── Base simulée ─────────
function fakeCtx(rows = []) {
    const store = rows.map((r) => ({ ...r }));
    let n = 0;
    const log = [];
    const db = {
        listDocuments: async (_d, col, queries) => {
            // Query.equal(...) de node-appwrite sérialise en JSON : on filtre sur campaignId / userId / status
            const q = queries.map((x) => JSON.parse(x.toString()));
            const eq = (a) => q.filter((x) => x.method === 'equal' && x.attribute === a).map((x) => x.values[0]);
            let out = store.filter((r) => (eq('campaignId')[0] === undefined || r.campaignId === eq('campaignId')[0]) && (eq('userId')[0] === undefined || r.userId === eq('userId')[0]) && (eq('status')[0] === undefined || r.status === eq('status')[0]));
            return { documents: out.slice(0, 100) };
        },
        createDocument: async (_d, _c, id, data) => { const d = { $id: 'row' + ++n, ...data }; store.push(d); log.push(['create', d.$id]); return d; },
        updateDocument: async (_d, col, id, data) => { const r = store.find((x) => x.$id === id) || (col === 'users' ? (store.push({ $id: id }), store[store.length - 1]) : null); Object.assign(r, data); log.push(['update', col, id, data]); return r; },
    };
    return { ctx: { databases: db, DATABASE_ID: 'db', COLLECTION_AD_INTERACTIONS: 'ints' }, store, log };
}

test('première réaction : une ligne créée ; réactions suivantes : compteur ; réponse à un rappel comptée', async () => {
    const { ctx, store } = fakeCtx();
    const c = camp();
    await recordEngagement({ ctx, campaign: c, userId: 'u1', conversationId: 'conv1', now: NOW });
    assert.equal(store.length, 1);
    assert.equal(store[0].interactionsCount, 1);
    assert.equal(store[0].status, 'actif');
    assert.equal(store[0].purgeAfter, new Date(Date.parse(c.endsAt) + 30 * 86400000).toISOString());
    await recordEngagement({ ctx, campaign: c, userId: 'u1', conversationId: 'conv1', now: new Date(NOW.getTime() + 60000) });
    assert.equal(store.length, 1, 'pas de doublon');
    assert.equal(store[0].interactionsCount, 2);
    assert.equal(store[0].replies, 0);
    store[0].lastReminderAt = new Date(NOW.getTime() + 3600000).toISOString();   // un rappel est parti
    await recordEngagement({ ctx, campaign: c, userId: 'u1', conversationId: 'conv1', now: new Date(NOW.getTime() + 7200000) });
    assert.equal(store[0].replies, 1);
});

test('« oui » : consentement enregistré, premier rappel dans 24 h ; aucun texte de conversation stocké', async () => {
    const { ctx, store } = fakeCtx();
    const c = camp();
    await applyReminderEvent({ ctx, ev: { type: 'yes', campaign: c }, userId: 'u1', conversationId: 'conv1', now: NOW });
    const r = store[0];
    assert.equal(r.status, 'consenti');
    assert.equal(r.consent, true);
    assert.equal(r.nextReminderAt, new Date(NOW.getTime() + FIRST_DELAY_MS).toISOString());
    assert.deepEqual(Object.keys(r).filter((k) => /text|content|message|summary/i.test(k)), [], 'aucun champ de contenu');
});

test('« non » : aucun rappel programmé', async () => {
    const { ctx, store } = fakeCtx();
    await applyReminderEvent({ ctx, ev: { type: 'no', campaign: camp() }, userId: 'u1', conversationId: 'c', now: NOW });
    assert.equal(store[0].status, 'refuse');
    assert.equal(store[0].nextReminderAt, '');
    assert.equal(store[0].consent, false);
});

test('« stop » : désinscription globale + tous les rappels programmés annulés', async () => {
    const { ctx, store, log } = fakeCtx([
        { $id: 'a', campaignId: 'c1', userId: 'u1', status: 'consenti', consent: true, nextReminderAt: 'x' },
        { $id: 'b', campaignId: 'c2', userId: 'u1', status: 'consenti', consent: true, nextReminderAt: 'y' },
        { $id: 'z', campaignId: 'c1', userId: 'u2', status: 'consenti', consent: true, nextReminderAt: 'w' },
    ]);
    await applyReminderEvent({ ctx, ev: { type: 'stop', campaign: null }, userId: 'u1', conversationId: 'c', COLLECTION_USERS: 'users', now: NOW });
    assert.ok(log.some((l) => l[1] === 'users' && l[3].adRemindersOptOut === true));
    assert.deepEqual(store.filter((r) => r.userId === 'u1').map((r) => [r.status, r.nextReminderAt]), [['desabonne', ''], ['desabonne', '']]);
    assert.equal(store.find((r) => r.$id === 'z').status, 'consenti', 'les autres personnes ne sont pas touchées');
});

test('la question est marquée posée (pas deux fois)', async () => {
    const { ctx, store } = fakeCtx();
    const row = await recordEngagement({ ctx, campaign: camp(), userId: 'u1', conversationId: 'c', now: NOW });
    await markAsked({ ctx, row, now: NOW });
    assert.equal(shouldAsk(store[0], {}), false);
});
