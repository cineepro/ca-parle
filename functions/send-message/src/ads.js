// functions/send-message/src/ads.js — Vanessa
// Moteur publicitaire (phase 1) : choisit UNE campagne à afficher sous une réponse de Vanessa.
//
// Principes :
//  - La mention « PUB : … » est ajoutée PAR LE CODE, après la réponse du modèle (plus jamais par le modèle) :
//    elle ne peut donc ni être oubliée, ni déformée, ni dépasser le plafond de fréquence.
//  - Une campagne est diffusable UNIQUEMENT si : approuvée, non suspendue/annulée, et now ∈ [startsAt, endsAt].
//    La date de fin est vérifiée à CHAQUE message : même si le cron de nettoyage ne tourne pas, une campagne
//    expirée ne s'affiche plus.
//  - Aucune pub si la personne parle d'un sujet sensible (même détecteur que les ressources d'urgence).
//  - Plafond de fréquence SANS état : on regarde les dernières réponses de Vanessa dans l'historique.
//
// Fichier volontairement sans dépendance pour être testable seul (node --test test/ads.test.mjs).

export const AD_MARKER = /(^|\n)\s*PUB\s*:/i;
export const AD_OFFERS = ['M', 'MH', 'N']; // l'offre R (référence locale) n'affiche pas de « PUB : » : phase 2
export const AD_LINE_MAX = 300;

const DEFAULT_GAP = 3;          // une pub au plus toutes les 3 réponses de Vanessa, par conversation
const CACHE_MS = 60 * 1000;     // liste des campagnes gardée 60 s en mémoire (conteneur « chaud »)

/** Nettoie la ligne de pub : une seule ligne, sans préfixe « PUB : » déjà présent, bornée. */
export function cleanAdLine(v) {
    return String(v ?? '').replace(/\s+/g, ' ').replace(/^\s*PUB\s*:\s*/i, '').trim().slice(0, AD_LINE_MAX);
}

/** Une campagne peut-elle être diffusée à l'instant `now` ? */
export function isServing(c, now = new Date()) {
    if (!c || c.approved !== true) return false;
    if (c.status === 'pause' || c.status === 'annulee' || c.status === 'expiree' || c.status === 'brouillon') return false;
    if (!AD_OFFERS.includes(c.offer)) return false;
    if (!cleanAdLine(c.adLine)) return false;
    const t = now.getTime();
    const start = Date.parse(c.startsAt);
    const end = Date.parse(c.endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
    return start <= t && t <= end;
}

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (s) => new Set(norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4));

/** Nombre de mots-clés de la campagne présents dans le dernier message de la personne. */
export function relevanceScore(c, userText) {
    const kw = norm(c.keywords).split(/[,;\n]+/).map((k) => k.trim()).filter(Boolean);
    if (kw.length === 0) return 0;
    const text = norm(userText);
    const w = words(userText);
    let n = 0;
    for (const k of kw) if (k.includes(' ') ? text.includes(k) : w.has(k) || text.includes(k)) n++;
    return n;
}

/**
 * Choisit la campagne à afficher, ou null.
 *  - history : messages récents [{ senderId, content }] (ancien → récent)
 *  - gap : une pub au plus toutes les `gap` réponses de Vanessa
 * Ordre de choix : pertinence (mots-clés) > jamais diffusée / la moins récemment diffusée > hasard.
 */
export function pickAd({ campaigns, now = new Date(), history = [], vanessaId, lastUserText = '', sensitive = false, gap = DEFAULT_GAP, rng = Math.random }) {
    if (sensitive) return null;
    const eligible = (campaigns || []).filter((c) => isServing(c, now));
    if (eligible.length === 0) return null;

    const vanessaReplies = history.filter((m) => m.senderId === vanessaId && m.content);
    const recent = vanessaReplies.slice(-Math.max(1, gap));
    if (recent.some((m) => AD_MARKER.test(m.content))) return null; // plafond de fréquence

    // Éviter de répéter la même campagne à la même personne tant qu'une autre est disponible.
    const seenLines = vanessaReplies.slice(-10).map((m) => norm(m.content));
    const fresh = eligible.filter((c) => !seenLines.some((t) => t.includes(norm(cleanAdLine(c.adLine)).slice(0, 40))));
    const pool = fresh.length > 0 ? fresh : eligible;

    const scored = pool.map((c) => ({
        c, rel: relevanceScore(c, lastUserText), shown: Date.parse(c.lastShownAt) || 0, r: rng(),
    }));
    scored.sort((a, b) => (b.rel - a.rel) || (a.shown - b.shown) || (a.r - b.r));
    return scored[0].c;
}

/** Retire de `text` toute ligne « PUB : … » (celles que le modèle aurait imitées de l'historique, ou inventées). */
export function stripAdLines(text) {
    const t = String(text ?? '');
    if (!AD_MARKER.test(t)) return t;
    return t.split('\n').filter((l) => !/^\s*PUB\s*:/i.test(l)).join('\n').trimEnd();
}

/** Ajoute la ligne de pub sous la réponse. Retourne null si le total dépasserait la taille d'un message. */
export function appendAd(reply, campaign, maxChars = 2000) {
    const line = `\n\nPUB : ${cleanAdLine(campaign.adLine)}`;
    if (!reply || reply.length + line.length > maxChars) return null;
    return reply + line;
}

// ───────────── Accès base (avec petit cache mémoire) ─────────────
let cache = { at: 0, docs: [] };

export async function loadCampaigns({ databases, DATABASE_ID, COLLECTION_AD_CAMPAIGNS, now = new Date(), log = () => {} }) {
    if (!COLLECTION_AD_CAMPAIGNS) return [];
    if (Date.now() - cache.at < CACHE_MS) return cache.docs;
    try {
        const { Query } = await import('node-appwrite'); // import tardif : le reste du fichier se teste sans dépendance
        const res = await databases.listDocuments(DATABASE_ID, COLLECTION_AD_CAMPAIGNS, [
            Query.equal('offer', AD_OFFERS), // les fiches d'annuaire (offre R) ne sont pas des pubs
            Query.equal('approved', true),
            Query.greaterThanEqual('endsAt', now.toISOString()), // déjà expirées : jamais chargées
            Query.limit(100),
        ]);
        cache = { at: Date.now(), docs: res.documents };
        return cache.docs;
    } catch (err) {
        log(`⚠️ Campagnes illisibles (${err.message}) — aucune pub ce tour-ci.`);
        return [];
    }
}

/** Compteurs de diffusion : approximatifs (lecture puis écriture), suffisants pour l'équité et le rapport. Jamais bloquant. */
export async function recordImpression({ databases, DATABASE_ID, COLLECTION_AD_CAMPAIGNS, campaign, log = () => {} }) {
    try {
        const fresh = await databases.getDocument(DATABASE_ID, COLLECTION_AD_CAMPAIGNS, campaign.$id);
        const nowIso = new Date().toISOString();
        await databases.updateDocument(DATABASE_ID, COLLECTION_AD_CAMPAIGNS, campaign.$id, {
            impressions: (fresh.impressions || 0) + 1,
            lastShownAt: nowIso,
        });
        campaign.lastShownAt = nowIso; // l'équité joue aussi sur ce conteneur sans attendre la fin du cache
        campaign.impressions = (fresh.impressions || 0) + 1;
    } catch (err) {
        log(`⚠️ Compteur de diffusion non enregistré (sans effet sur la réponse) : ${err.message}`);
    }
}

/**
 * Point d'entrée unique pour send-message : prend la réponse du modèle, retourne la réponse FINALE (avec ou sans pub).
 *  - Toute ligne « PUB : » écrite par le modèle est retirée : seule la pub choisie par le moteur peut apparaître.
 *  - `skip` = pas de pub pour ce message (vocal, image, émission…) ; `sensitive` = sujet sensible.
 *  - Ne lève JAMAIS d'erreur : en cas de souci, la réponse part sans pub.
 * Retourne { reply, campaign } (campaign = null si aucune pub ajoutée).
 */
export async function maybeAttachAd({ reply, skip = false, sensitive = false, history, vanessaId, lastUserText = '', gap = DEFAULT_GAP, maxChars = 2000, databases, DATABASE_ID, COLLECTION_AD_CAMPAIGNS, now = new Date(), log = () => {} }) {
    const clean = stripAdLines(reply);
    if (!clean || skip || sensitive) return { reply: clean, campaign: null };
    try {
        const campaigns = await loadCampaigns({ databases, DATABASE_ID, COLLECTION_AD_CAMPAIGNS, now, log });
        const ad = pickAd({ campaigns, now, history, vanessaId, lastUserText, sensitive, gap });
        if (!ad) return { reply: clean, campaign: null };
        const withAd = appendAd(clean, ad, maxChars);
        if (!withAd) return { reply: clean, campaign: null };
        await recordImpression({ databases, DATABASE_ID, COLLECTION_AD_CAMPAIGNS, campaign: ad, log });
        return { reply: withAd, campaign: ad };
    } catch (err) {
        log(`⚠️ Moteur publicitaire en échec (la réponse part sans pub) : ${err.message}`);
        return { reply: clean, campaign: null };
    }
}

/** Compte une interaction (la personne s'est réellement engagée sur le client). Approximatif, jamais bloquant. */
export async function recordInteraction({ databases, DATABASE_ID, COLLECTION_AD_CAMPAIGNS, campaign, log = () => {} }) {
    try {
        const fresh = await databases.getDocument(DATABASE_ID, COLLECTION_AD_CAMPAIGNS, campaign.$id);
        await databases.updateDocument(DATABASE_ID, COLLECTION_AD_CAMPAIGNS, campaign.$id, { interactions: (fresh.interactions || 0) + 1 });
    } catch (err) {
        log(`⚠️ Interaction non enregistrée (sans effet sur la réponse) : ${err.message}`);
    }
}

export function _resetCacheForTests() { cache = { at: 0, docs: [] }; }
