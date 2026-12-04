// functions/manage-campaigns/src/logic.js — Vanessa
// Logique PURE des campagnes publicitaires (aucun accès réseau : testable seule).

/** Durée d'une offre, en jours, À PARTIR DU DÉBUT DE LA CAMPAGNE (pas de la date de paiement). */
export const OFFER_DAYS = { M: 30, MH: 7, N: 30, R: 30 };
export const AD_OFFERS = ['M', 'MH', 'N']; // offres qui affichent « PUB : » dans le chat (R = référence locale, phase 2)
export const BENIN_UTC_OFFSET = '+01:00';  // Bénin : UTC+1, pas d'heure d'été
export const LIMITS = { adLine: 300, factSheet: 3000, keywords: 300, tone: 300, adminNote: 1000, clientName: 120 };

export const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const longText = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
export const cleanAdLine = (v) => text(v, LIMITS.adLine + 20).replace(/^PUB\s*:\s*/i, '').slice(0, LIMITS.adLine);

/** 'YYYY-MM-DD' (jour béninois) → { startsAt, endsAt } en ISO UTC. Le dernier jour est INCLUS jusqu'à 23:59:59. */
export function computeWindow(offer, startDate) {
    const days = OFFER_DAYS[offer];
    if (!days) return { error: 'Offre inconnue.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDate || ''))) return { error: 'Date de début invalide (format AAAA-MM-JJ).' };
    const start = new Date(`${startDate}T00:00:00${BENIN_UTC_OFFSET}`);
    if (Number.isNaN(start.getTime())) return { error: 'Date de début invalide.' };
    const end = new Date(start.getTime() + days * 86400000 - 1000);
    return { startsAt: start.toISOString(), endsAt: end.toISOString() };
}

/** Prolonge une campagne de `days` jours (renouvellement). Repart de la fin actuelle si elle n'est pas dépassée, sinon de maintenant. */
export function extendEnd(endsAt, days, now = new Date()) {
    const d = Math.floor(Number(days));
    if (!Number.isFinite(d) || d < 1 || d > 90) return { error: 'Durée de prolongation invalide (1 à 90 jours).' };
    const base = Math.max(Date.parse(endsAt) || 0, now.getTime());
    return { endsAt: new Date(base + d * 86400000).toISOString() };
}

/** Statut affiché dans la Console, calculé à partir des dates : la vérité, quoi qu'ait fait (ou pas) le cron. */
export function displayStatus(c, now = new Date()) {
    if (c.status === 'annulee') return 'annulee';
    if (c.approved !== true) return 'brouillon';
    const t = now.getTime();
    const end = Date.parse(c.endsAt);
    const start = Date.parse(c.startsAt);
    if (Number.isFinite(end) && t > end) return 'expiree';
    if (c.status === 'pause') return 'pause';
    if (Number.isFinite(start) && t < start) return 'planifiee';
    return 'active';
}

export const daysLeft = (c, now = new Date()) => {
    const end = Date.parse(c.endsAt);
    return Number.isFinite(end) ? Math.ceil((end - now.getTime()) / 86400000) : null;
};

/** Pré-remplit une campagne brouillon à partir d'une souscription déjà collectée. */
export function draftFromSubscription(sub) {
    const facts = [
        sub.activity && `Activité : ${sub.activity}`,
        sub.products && `Produits / services : ${sub.products}`,
        sub.message && `Message du client : ${sub.message}`,
        (sub.city || sub.address) && `Où : ${[sub.address, sub.city].filter(Boolean).join(', ')}`,
        sub.phone && `Téléphone : ${sub.phone}`,
        sub.website && `Site : ${sub.website}`,
        sub.socials && `Réseaux : ${sub.socials}`,
    ].filter(Boolean).join('\n');
    return {
        subscriptionId: sub.$id,
        offer: sub.offer,
        clientName: text(sub.businessName, LIMITS.clientName),
        factSheet: longText(facts, LIMITS.factSheet),
        keywords: text([sub.activity, sub.products].filter(Boolean).join(', ').toLowerCase(), LIMITS.keywords),
        adLine: '',
        tone: '',
    };
}

/** Champs modifiables depuis la Console, nettoyés. Ne renvoie que ce qui a été fourni. */
export function cleanEdits(body) {
    const out = {};
    if ('adLine' in body) out.adLine = cleanAdLine(body.adLine);
    if ('factSheet' in body) out.factSheet = longText(body.factSheet, LIMITS.factSheet);
    if ('keywords' in body) out.keywords = text(body.keywords, LIMITS.keywords).toLowerCase();
    if ('tone' in body) out.tone = text(body.tone, LIMITS.tone);
    if ('adminNote' in body) out.adminNote = longText(body.adminNote, LIMITS.adminNote);
    if ('clientName' in body) out.clientName = text(body.clientName, LIMITS.clientName);
    return out;
}

/** Une campagne peut-elle être approuvée ? (souscription soldée + ligne de pub écrite) */
export function approvalProblem(campaign, sub) {
    if (!AD_OFFERS.includes(campaign.offer)) return 'Cette offre n’affiche pas de « PUB : » dans le chat.';
    if (!cleanAdLine(campaign.adLine)) return 'Écris d’abord la ligne de pub.';
    if (!campaign.startsAt || !campaign.endsAt) return 'Choisis d’abord la date de début.';
    if (!sub || sub.status !== 'complete') return 'La souscription n’est pas entièrement payée.';
    return null;
}
