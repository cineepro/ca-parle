// functions/manage-subscriptions/src/logic.js — Vanessa
// Règles pures (testables sans Appwrite ni FedaPay).
// ⚠️ Les prix et commissions ci-dessous sont la SEULE référence côté serveur :
// le navigateur ne peut jamais imposer un montant. Garder synchronisé avec
// src/features/subscriptions/config.ts (qui ne sert qu'à l'affichage).
import crypto from 'node:crypto';

export const OFFERS = {
    M: { label: 'M — Standard mensuel', price: 85000, commission: { first: 17000, renewal: 8500 } },
    MH: { label: "M' — Standard hebdomadaire", price: 25000, commission: { first: 3750, renewal: 2500 } },
    N: { label: 'N — Premium mensuel', price: 150000, commission: { first: 30000, renewal: 15000 } },
    R: { label: 'R — Référence locale (mensuel)', price: 5000, commission: { first: 1500, renewal: 500 } },
};

export const CHARTER_VERSION = '1.0';
export const MIN_FIRST_RATIO = 0.5;          // 1er versement : au moins la moitié
export const MIN_INSTALLMENT = 1000;          // versements suivants : 1 000 FCFA minimum (ou le solde s'il est plus petit)
export const PENDING_LOCK_MINUTES = 15;       // un paiement ouvert depuis moins de 15 min réserve son montant
export const MAX_DRAFTS_PER_EMAIL_PER_HOUR = 5;

// ---------- Nettoyage des champs ----------
export const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const longText = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
export const digits = (v) => String(v ?? '').replace(/[\s.\-]/g, '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// NPI (Bénin) et IFU : chiffres uniquement. On reste volontairement large (8 à 16 chiffres)
// pour ne bloquer aucun client ; resserrer ici si vous voulez une longueur exacte.
const ID_RE = /^\d{8,16}$/;

/** Valide et nettoie le formulaire client. Retourne { error } ou { client }. */
export function validateClient(input = {}) {
    const email = String(input.email ?? '').trim().toLowerCase();
    const npi = digits(input.npi);
    const ifu = digits(input.ifu);
    const client = {
        businessName: text(input.businessName, 120),
        contactName: text(input.contactName, 100),
        email,
        phone: text(input.phone, 30),
        npi,
        ifu,
        city: text(input.city, 100),
        address: text(input.address, 200),
        activity: text(input.activity, 100),
        products: longText(input.products, 2000),
        message: longText(input.message, 1000),
        website: text(input.website, 200),
        socials: text(input.socials, 300),
    };
    if (client.businessName.length < 2) return { error: 'Indique le nom de ton entreprise ou de ta marque.' };
    if (client.contactName.length < 2) return { error: 'Indique le nom de la personne qui représente l’entreprise.' };
    if (!EMAIL_RE.test(email) || email.length > 254) return { error: 'Adresse e-mail invalide.' };
    if (client.phone.replace(/\D/g, '').length < 8) return { error: 'Numéro de téléphone invalide.' };
    if (!ID_RE.test(npi)) return { error: 'Le NPI doit contenir uniquement des chiffres (8 à 16).' };
    if (ifu && !ID_RE.test(ifu)) return { error: 'L’IFU doit contenir uniquement des chiffres (8 à 16), ou rester vide.' };
    if (client.city.length < 2) return { error: 'Indique ta ville.' };
    if (client.products.length < 10) return { error: 'Décris les produits ou services à promouvoir (au moins une phrase).' };
    return { client };
}

// ---------- Montants ----------
export const minFirstPayment = (price) => Math.ceil(price * MIN_FIRST_RATIO);

/**
 * Contrôle d'un montant avant d'ouvrir un paiement.
 * paid : total déjà confirmé · reserved : paiements ouverts depuis peu (pas encore confirmés)
 */
export function checkAmount({ price, paid, reserved = 0, amount }) {
    if (!Number.isInteger(amount) || amount <= 0) return { error: 'Montant invalide.' };
    const remaining = price - paid;
    if (remaining <= 0) return { error: 'Cette souscription est déjà entièrement réglée.' };
    const available = remaining - reserved;
    if (available <= 0) {
        return { error: `Un paiement est déjà en cours d’ouverture. Termine-le, ou réessaie dans ${PENDING_LOCK_MINUTES} minutes.` };
    }
    if (amount > available) return { error: `Le montant dépasse ce qu’il reste à payer (${available} FCFA).` };
    if (paid === 0) {
        const min = minFirstPayment(price);
        if (amount < min) return { error: `Le premier versement doit être d’au moins la moitié du prix (${min} FCFA).` };
    } else {
        const min = Math.min(MIN_INSTALLMENT, available);
        if (amount < min) return { error: `Le montant minimum est de ${min} FCFA.` };
    }
    return { ok: true };
}

/** Statut d'une souscription d'après le total confirmé. */
export function statusFor({ price, paid, current }) {
    if (current === 'annulee') return 'annulee';
    if (paid >= price) return 'complete';
    if (paid >= minFirstPayment(price)) return 'en_attente';
    return 'brouillon';
}

// ---------- Commissions ----------
export function commissionFor(offerKey, isRenewal) {
    const o = OFFERS[offerKey];
    if (!o) return { amount: 0, rate: 0 };
    const amount = isRenewal ? o.commission.renewal : o.commission.first;
    return { amount, rate: Math.round((amount / o.price) * 1000) / 10 };
}

/** aucune | en_attente (souscription pas encore soldée) | acquise (soldée, à payer) | payee (posé à la main) */
export function commissionStatusFor({ amount, status, current }) {
    if (!amount || amount <= 0) return 'aucune';
    if (current === 'payee') return 'payee';
    if (status === 'annulee') return 'aucune';
    return status === 'complete' ? 'acquise' : 'en_attente';
}

// ---------- Codes et jetons ----------
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans O/0/I/1 : lisible à voix haute
export function generateCode(length = 8) {
    const bytes = crypto.randomBytes(length);
    let out = '';
    for (let i = 0; i < length; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    return out;
}
export const cleanCode = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
export const generateToken = () => crypto.randomBytes(24).toString('hex');
export function safeEqual(a, b) {
    const x = Buffer.from(String(a ?? ''));
    const y = Buffer.from(String(b ?? ''));
    return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

// ---------- FedaPay ----------
/** approved/transferred = encaissé. Tout le reste est mappé sur nos propres statuts. */
export function mapFedapayStatus(status) {
    switch (String(status || '').toLowerCase()) {
        case 'approved':
        case 'transferred':
            return 'approved';
        case 'declined':
            return 'declined';
        case 'canceled':
        case 'cancelled':
        case 'expired':
            return 'canceled';
        case 'refunded':
            return 'refunded';
        default:
            return 'pending';
    }
}

/**
 * En-tête X-FEDAPAY-SIGNATURE : "t=<timestamp>,s=<hmac>" ; HMAC-SHA256 de "<t>.<corps brut>"
 * avec la clé secrète du webhook. Tolérance de 10 min contre le rejeu.
 */
export function verifyFedapaySignature(rawBody, header, secret, nowMs = Date.now(), toleranceSec = 600) {
    if (!rawBody || !header || !secret) return false;
    const parts = Object.fromEntries(
        String(header).split(',').map((p) => {
            const i = p.indexOf('=');
            return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
        })
    );
    const t = parts.t;
    const s = parts.s;
    if (!t || !s) return false;
    const ts = Number(t);
    if (!Number.isFinite(ts)) return false;
    const tsMs = ts < 1e12 ? ts * 1000 : ts; // secondes ou millisecondes
    if (Math.abs(nowMs - tsMs) > toleranceSec * 1000) return false;
    const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
    return safeEqual(expected, s);
}

// ---------- Divers ----------
export const sumApproved = (payments) => payments.filter((p) => p.status === 'approved').reduce((n, p) => n + (p.amount || 0), 0);
export const escapeHtml = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function splitName(full) {
    const parts = text(full, 100).split(' ');
    const firstname = parts.shift() || 'Client';
    return { firstname, lastname: parts.join(' ') || firstname };
}