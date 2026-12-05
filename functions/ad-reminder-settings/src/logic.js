// functions/ad-reminder-settings/src/logic.js — vérification du lien de désabonnement (pur, testable)
import crypto from 'node:crypto';

export const tokenFor = (secret, userId) => crypto.createHmac('sha256', secret).update(`ads:${userId}`).digest('hex');

/** Comparaison en temps constant ; refuse tout ce qui n'est pas un jeton hexadécimal de la bonne longueur. */
export function tokenIsValid(secret, userId, token) {
    if (!secret || !userId || typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return false;
    return crypto.timingSafeEqual(Buffer.from(tokenFor(secret, userId)), Buffer.from(token));
}
