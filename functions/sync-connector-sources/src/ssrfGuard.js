// functions/sync-connector-sources/src/ssrfGuard.js — Vanessa
//
// Ce robot visite des sites choisis par un modérateur (connector_sources),
// mais suit aussi des liens TROUVÉS sur ces sites (page de liste, flux RSS).
// Sans garde-fou, une page compromise ou piégée pourrait faire demander au
// serveur de Vanessa une adresse interne (ex. métadonnées du cloud,
// 169.254.169.254, un service privé du réseau) — une attaque SSRF
// (Server-Side Request Forgery). Ce module vérifie, avant chaque requête
// sortante, que la cible est bien une adresse publique sur Internet.
//
// Limite assumée : la vérification se fait juste avant l'appel fetch(), pas
// au niveau du socket lui-même. Un attaquant qui contrôlerait un serveur DNS
// pourrait théoriquement faire pointer le même nom vers une IP publique au
// moment de la vérification puis vers une IP privée au moment de la
// connexion réelle ("DNS rebinding"). Se protéger de ce cas précis
// demanderait de remplacer le client HTTP par un agent personnalisé — hors
// de portée ici vu le modèle de menace (sites choisis par un modérateur de
// confiance), mais à garder en tête si le besoin de sécurité augmente.
import { lookup } from 'node:dns/promises';

/** Plages d'adresses IPv4 qui ne doivent jamais être contactées par ce robot. */
function isPrivateIPv4(ip) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true; // forme invalide → prudence : on refuse
    const [a, b] = parts;
    if (a === 0) return true; // "ce réseau"
    if (a === 10) return true; // privé
    if (a === 127) return true; // boucle locale
    if (a === 169 && b === 254) return true; // lien-local (métadonnées cloud : AWS/GCP/Azure/Appwrite y répondent souvent)
    if (a === 172 && b >= 16 && b <= 31) return true; // privé
    if (a === 192 && b === 168) return true; // privé
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / réservé
    return false;
}

/** Équivalent IPv6 : boucle locale, lien-local, adresses uniques locales (fc00::/7), toute adresse mappée IPv4. */
function isPrivateIPv6(ip) {
    const norm = ip.toLowerCase();
    if (norm === '::1' || norm === '::') return true;
    if (norm.startsWith('fe80:')) return true; // lien-local
    if (norm.startsWith('fc') || norm.startsWith('fd')) return true; // adresses locales uniques (fc00::/7)
    if (norm.startsWith('::ffff:')) return isPrivateIPv4(norm.replace('::ffff:', '')); // IPv4 mappée en IPv6
    return false;
}

/**
 * Vérifie qu'une URL est sûre à demander : schéma http(s) uniquement, et
 * toutes les adresses IP vers lesquelles son nom d'hôte résout sont des
 * adresses publiques (aucune ne pointe vers le réseau interne).
 * Renvoie { ok: true } ou { ok: false, reason }.
 */
export async function assertPublicHttpUrl(rawUrl) {
    let url;
    try {
        url = new URL(rawUrl);
    } catch {
        return { ok: false, reason: 'URL invalide.' };
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return { ok: false, reason: `Schéma non autorisé : ${url.protocol}` };
    }

    let addresses;
    try {
        addresses = await lookup(url.hostname, { all: true, verbatim: true });
    } catch (e) {
        return { ok: false, reason: `Résolution DNS impossible : ${e.message}` };
    }
    if (!addresses.length) return { ok: false, reason: 'Aucune adresse trouvée pour ce nom.' };

    for (const { address, family } of addresses) {
        const blocked = family === 6 ? isPrivateIPv6(address) : isPrivateIPv4(address);
        if (blocked) return { ok: false, reason: `Adresse interne/privée refusée (${address}).` };
    }
    return { ok: true };
}

/** Vrai si `link` pointe vers le même nom d'hôte que `baseUrl` (comparaison insensible à la casse). */
export function isSameHost(link, baseUrl) {
    try {
        return new URL(link).hostname.toLowerCase() === new URL(baseUrl).hostname.toLowerCase();
    } catch {
        return false;
    }
}

/**
 * Garde-fou complet pour un lien DÉCOUVERT sur une page (liste, flux) plutôt
 * que configuré directement par un modérateur : il doit en plus rester sur
 * le même site que la source suivie — c'est le cas qui a motivé ce module,
 * puisqu'un lien externe injecté dans la page pourrait sinon pointer
 * n'importe où.
 */
export async function assertSafeDiscoveredLink(link, baseUrl) {
    if (!isSameHost(link, baseUrl)) {
        return { ok: false, reason: `Lien hors du site suivi (${baseUrl}) — ignoré par précaution.` };
    }
    return assertPublicHttpUrl(link);
}
