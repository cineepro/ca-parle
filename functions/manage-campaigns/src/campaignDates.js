// ⚠️ FICHIER GÉNÉRÉ — NE PAS MODIFIER ICI.
// Source : functions/_shared/campaignDates.js — puis `node scripts/syncPersona.mjs`.

// functions/_shared/campaignDates.js — Vanessa
//
// RÈGLE DE LA DATE DE DÉMARRAGE d'une campagne publicitaire. Source unique, recopiée dans manage-subscriptions et manage-campaigns
// par `node scripts/syncPersona.mjs` (même mécanisme que la personnalité de Vanessa).
//
//  1. Campagne de lancement de Vanessa 2 : TOUTE souscription créée jusqu'à la date limite (LAUNCH.deadline) démarre le même jour
//     (LAUNCH.startDate), quelle que soit la date de souscription ou de paiement. Le jour de souscription ne compte pas.
//  2. Ensuite, fonctionnement normal : le client choisit sa date de démarrage ; si elle est trop proche (moins de `minLeadDays` jours
//     après la souscription : il faut le temps de régler, valider et préparer la campagne), elle est avancée au premier jour possible ;
//     sans choix, on prend ce premier jour possible.
//  3. Aucune campagne ne démarre avant le lancement de Vanessa 2 (LAUNCH.startDate).
//
// Pour une autre campagne de lancement un jour : changer LAUNCH ici, puis `node scripts/syncPersona.mjs`.

export const LAUNCH = {
    startDate: '2026-12-28',                    // jour de démarrage (heure du Bénin)
    deadline: '2026-12-20T23:59:00+01:00',      // dernière minute pour souscrire à la campagne de lancement
    minLeadDays: 3,                             // délai minimal entre la souscription et le démarrage (hors campagne de lancement)
    maxAheadDays: 120,                          // on ne programme pas plus loin
};

const BENIN_OFFSET_MS = 3600000;                // UTC+1, pas d'heure d'été
const dayOfInstant = (iso) => new Date(Date.parse(iso) + BENIN_OFFSET_MS).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const isDay = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const t = Date.parse(`${s}T00:00:00Z`);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;   // refuse aussi 2027-02-30
};
export const formatDay = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

/** La souscription a-t-elle été créée pendant la campagne de lancement ? */
export const isLaunchWindow = (createdAt, launch = LAUNCH) => Date.parse(createdAt) <= Date.parse(launch.deadline);

/**
 * Date de démarrage effective (jour béninois « AAAA-MM-JJ »).
 * Retourne { startDate, reason } — reason : 'lancement' | 'choisie' | 'defaut' | 'ajustee'.
 */
export function resolveStartDate({ desired = '', createdAt, launch = LAUNCH } = {}) {
    const created = createdAt || new Date().toISOString();
    if (isLaunchWindow(created, launch)) return { startDate: launch.startDate, reason: 'lancement' };
    const earliest = addDays(dayOfInstant(created), launch.minLeadDays);
    let startDate = isDay(desired) ? desired : earliest;
    let reason = isDay(desired) ? 'choisie' : 'defaut';
    if (startDate < earliest) { startDate = earliest; reason = 'ajustee'; }
    if (startDate < launch.startDate) { startDate = launch.startDate; reason = 'ajustee'; }
    return { startDate, reason };
}

/** Contrôle de la date souhaitée saisie par le client. Retourne un message d'erreur, ou null si elle est acceptable (ou facultative). */
export function validateDesiredStart(desired, { createdAt, launch = LAUNCH } = {}) {
    if (desired === undefined || desired === null || desired === '') return null;
    if (!isDay(desired)) return 'Date de début invalide.';
    if (isLaunchWindow(createdAt || new Date().toISOString(), launch)) return null; // ignorée : la campagne de lancement démarre à date fixe
    const created = createdAt || new Date().toISOString();
    const earliest = addDays(dayOfInstant(created), launch.minLeadDays);
    if (desired < earliest) return `La date de début doit être au plus tôt le ${formatDay(earliest)}.`;
    if (desired > addDays(dayOfInstant(created), launch.maxAheadDays)) return 'Cette date de début est trop lointaine.';
    return null;
}
