// functions/ads-lifecycle/src/logic.js — logique pure du cycle de vie (testable seule)
export const DAY = 86400000;
export const WARN_DAYS = 5;

/** Que faire d'une campagne à l'instant `now` ? → 'expire' | 'activate' | 'warn' | null (pur, testé) */
export function lifecycleStep(c, now = new Date()) {
    if (c.approved !== true || c.status === 'annulee' || c.status === 'expiree' || c.status === 'brouillon') return null;
    const t = now.getTime(), start = Date.parse(c.startsAt), end = Date.parse(c.endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    if (t > end) return 'expire';
    if (c.status === 'pause') return null;
    if (t >= start && c.status !== 'active') return 'activate';
    if (t >= start && end - t <= WARN_DAYS * DAY && !c.endWarnedAt) return 'warn';
    return null;
}

