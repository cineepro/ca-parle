// functions/send-message/src/adReminders.js — Vanessa
// Offre N (Premium) — rappels : CE FICHIER couvre le côté « discussion » (consentement, enregistrement, arrêt).
// L'envoi des rappels est fait par la Function planifiée ads-reminders.
//
// Règles validées :
//  1. Rien n'est envoyé sans un « oui » CLAIR de la personne, demandé dans la discussion au moment où elle s'intéresse :
//     le code ajoute une question à la fin de la réponse ; la réponse est reconnue par des mots (jamais par interprétation).
//     Tout ce qui est ambigu = pas de consentement.
//  2. 2 rappels au maximum par personne et par campagne (le premier ~24 h après le « oui »).
//  3. « stop » (ou équivalent) en réponse à une question ou à un rappel arrête TOUS les rappels publicitaires de la personne.
//  4. Aucun texte de conversation n'est stocké : on garde seulement des identifiants, des dates et des compteurs.
//
// Sans dépendance (accès base passé en paramètre) : testable seul (node --test test/adReminders.test.mjs).
import { isServing } from './ads.js';

export const REMINDER_MAX = 2;
export const FIRST_DELAY_MS = 24 * 3600 * 1000;
export const PURGE_AFTER_END_DAYS = 30;
export const ASK_SUFFIX = 'Réponds « oui » ou « non ».';
export const STOP_HINT = 'Pour ne plus recevoir ces rappels, écris « stop ».';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const hasWord = (hay, needle) => !!needle && ` ${hay} `.includes(` ${needle} `);

// ───────── Textes ajoutés par le code ─────────
export const askLine = (clientName) => `Tu veux que je te rappelle l'offre de ${String(clientName || 'ce partenaire').replace(/\s+/g, ' ').trim()}, ici et par e-mail (${REMINDER_MAX} rappels max) ? ${ASK_SUFFIX}`;
export const isAsk = (content) => String(content ?? '').includes(ASK_SUFFIX);
export const isReminderMessage = (content) => String(content ?? '').includes(STOP_HINT);

/** Ajoute la question de consentement sous la réponse. Retourne null si le total dépasserait la taille d'un message. */
export function appendAsk(reply, clientName, maxChars = 2000) {
    const add = `\n\n${askLine(clientName)}`;
    return reply && reply.length + add.length <= maxChars ? reply + add : null;
}

// ───────── Lecture de la réponse de la personne ─────────
const YES_START = /^(oui|ouais|ouai|ok|okay|yes|yep|d accord|daccord|vas y|vasy|bien sur|avec plaisir|volontiers|je veux bien|carrement|absolument|c est bon)( |$)/;
const NEGATIONS = ['non', 'nan', 'nop', 'nope', 'pas', 'jamais', 'bof'];
const STOP_RE = /(^| )(stop|arrete|arretez|desabonne|desabonner|laisse moi tranquille|plus jamais)( |$)|ne me rappelle plus|ne veux plus|plus de rappel/;

/** 'yes' | 'no' | 'stop' | null (null = pas une réponse claire : on ne fait rien). */
export function parseConsentAnswer(text) {
    const t = norm(text);
    if (!t) return null;
    if (STOP_RE.test(t)) return 'stop';
    const toks = t.split(' ');
    if (toks.length > 8) return null;                         // une longue phrase n'est pas un « oui » clair
    if (toks.some((w) => NEGATIONS.includes(w))) return 'no'; // « oui mais pas par mail » → on ne prend aucun risque
    return YES_START.test(t) ? 'yes' : null;
}

/** Campagne Premium en diffusion dont le nom figure dans le texte (la question ou le rappel). */
export function campaignNamedIn(content, campaigns, now = new Date()) {
    const t = norm(content);
    return (campaigns || []).find((c) => c.offer === 'N' && isServing(c, now) && (() => { const n = norm(c.clientName); return n.length >= 3 && hasWord(t, n); })()) || null;
}

/**
 * La personne répond-elle à une question de consentement ou à un rappel ?
 *  - Seule la DERNIÈRE réponse de Vanessa compte.
 *  - yes / no : uniquement après une question (et si la campagne est toujours en diffusion).
 *  - stop : après une question OU un rappel, pour toutes les publicités.
 * Retourne { type, campaign } ou null.
 */
export function detectReminderEvent({ campaigns, history = [], vanessaId, lastUserText = '', now = new Date() }) {
    const last = [...history].reverse().find((m) => m.senderId === vanessaId && m.content);
    if (!last) return null;
    const ask = isAsk(last.content), reminder = isReminderMessage(last.content);
    if (!ask && !reminder) return null;
    const answer = parseConsentAnswer(lastUserText);
    if (!answer) return null;
    const campaign = campaignNamedIn(last.content, campaigns, now);
    if (answer === 'stop') return { type: 'stop', campaign };
    if (!ask || !campaign) return null;                       // « oui » à un rappel, ou campagne terminée : rien à enregistrer
    return { type: answer, campaign };
}

/** Consigne donnée à Vanessa pour accuser réception, selon la réponse. */
export function buildReminderAckContext(ev) {
    if (!ev) return '';
    const name = ev.campaign?.clientName ? String(ev.campaign.clientName).replace(/[<>]/g, '').slice(0, 120) : 'ce partenaire';
    const head = '\n\nRÉPONSE À TA QUESTION SUR LES RAPPELS : ';
    if (ev.type === 'yes') return `${head}la personne vient d'accepter que tu lui rappelles l'offre de ${name} (dans votre discussion et par e-mail, ${REMINDER_MAX} rappels maximum). Confirme-le chaleureusement en une ou deux phrases, sans en rajouter sur le produit, et dis-lui qu'elle peut écrire « stop » à tout moment. N'écris pas de ligne « PUB : ».\n`;
    if (ev.type === 'no') return `${head}la personne ne veut pas être rappelée. Prends-en acte simplement (« pas de souci »), ne réinsiste pas, et continue de l'aider sur ce qu'elle voulait. N'écris pas de ligne « PUB : ».\n`;
    return `${head}la personne demande d'arrêter les rappels publicitaires. Confirme que c'est fait et que tu ne lui rappelleras plus aucune publicité, en une phrase, sans te justifier ni plaider. N'écris pas de ligne « PUB : ».\n`;
}

// ───────── Accès base ─────────
const iso = (d) => d.toISOString();

export async function findInteraction({ databases, DATABASE_ID, COLLECTION_AD_INTERACTIONS, campaignId, userId }) {
    const { Query } = await import('node-appwrite');
    const res = await databases.listDocuments(DATABASE_ID, COLLECTION_AD_INTERACTIONS, [Query.equal('campaignId', campaignId), Query.equal('userId', userId), Query.limit(1)]);
    return res.documents[0] || null;
}

async function createInteraction(ctx, campaign, userId, conversationId, now, extra = {}) {
    const { ID } = await import('node-appwrite');
    return ctx.databases.createDocument(ctx.DATABASE_ID, ctx.COLLECTION_AD_INTERACTIONS, ID.unique(), {
        campaignId: campaign.$id, userId, conversationId: conversationId || '', status: 'actif', consent: false, consentAt: '', askedAt: '',
        interactionsCount: 0, replies: 0, remindersSent: 0, firstAt: iso(now), lastAt: iso(now), lastReminderAt: '', nextReminderAt: '',
        purgeAfter: iso(new Date(Date.parse(campaign.endsAt) + PURGE_AFTER_END_DAYS * 86400000)), createdAt: iso(now), ...extra,
    });
}

/** Une vraie réaction à la pub d'un client Premium : on compte, et on note si c'est une réponse à un rappel. */
export async function recordEngagement({ ctx, campaign, userId, conversationId, now = new Date() }) {
    const row = await findInteraction({ ...ctx, campaignId: campaign.$id, userId });
    if (!row) return createInteraction(ctx, campaign, userId, conversationId, now, { interactionsCount: 1 });
    const isReplyToReminder = !!row.lastReminderAt && row.lastReminderAt > (row.lastAt || '');
    return ctx.databases.updateDocument(ctx.DATABASE_ID, ctx.COLLECTION_AD_INTERACTIONS, row.$id, {
        interactionsCount: (row.interactionsCount || 0) + 1, lastAt: iso(now), conversationId: conversationId || row.conversationId,
        replies: (row.replies || 0) + (isReplyToReminder ? 1 : 0),
        purgeAfter: iso(new Date(Date.parse(campaign.endsAt) + PURGE_AFTER_END_DAYS * 86400000)),
    });
}

/** Faut-il poser la question de consentement maintenant ? */
export function shouldAsk(row, user) {
    return !!row && row.status === 'actif' && !row.consent && !row.askedAt && !!user && user.isBanned !== true && user.adRemindersOptOut !== true;
}

export async function markAsked({ ctx, row, now = new Date() }) {
    return ctx.databases.updateDocument(ctx.DATABASE_ID, ctx.COLLECTION_AD_INTERACTIONS, row.$id, { askedAt: iso(now) });
}

/** Applique la réponse de la personne. 'stop' coupe aussi TOUS les rappels futurs de cette personne. */
export async function applyReminderEvent({ ctx, ev, userId, conversationId, COLLECTION_USERS, now = new Date() }) {
    const { Query } = await import('node-appwrite');
    if (ev.type === 'stop') {
        if (COLLECTION_USERS) await ctx.databases.updateDocument(ctx.DATABASE_ID, COLLECTION_USERS, userId, { adRemindersOptOut: true });
        const rows = await ctx.databases.listDocuments(ctx.DATABASE_ID, ctx.COLLECTION_AD_INTERACTIONS, [Query.equal('userId', userId), Query.equal('status', 'consenti'), Query.limit(100)]);
        for (const r of rows.documents) await ctx.databases.updateDocument(ctx.DATABASE_ID, ctx.COLLECTION_AD_INTERACTIONS, r.$id, { status: 'desabonne', consent: false, nextReminderAt: '' });
        return;
    }
    const row = (await findInteraction({ ...ctx, campaignId: ev.campaign.$id, userId })) || (await createInteraction(ctx, ev.campaign, userId, conversationId, now, { interactionsCount: 1, askedAt: iso(now) }));
    if (ev.type === 'yes') {
        await ctx.databases.updateDocument(ctx.DATABASE_ID, ctx.COLLECTION_AD_INTERACTIONS, row.$id, {
            status: 'consenti', consent: true, consentAt: iso(now), nextReminderAt: iso(new Date(now.getTime() + FIRST_DELAY_MS)), conversationId: conversationId || row.conversationId,
        });
    } else {
        await ctx.databases.updateDocument(ctx.DATABASE_ID, ctx.COLLECTION_AD_INTERACTIONS, row.$id, { status: 'refuse', consent: false, nextReminderAt: '' });
    }
}
