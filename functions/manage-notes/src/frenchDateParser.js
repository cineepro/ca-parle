// ⚠️ FICHIER GÉNÉRÉ — NE PAS MODIFIER ICI.
// Source : functions/_shared/frenchDateParser.js — puis `node scripts/syncPersona.mjs`.

// functions/_shared/frenchDateParser.js — Vanessa
// Recopié dans manage-notes et send-message par `node scripts/syncPersona.mjs`.
//
// Détecte une date/heure écrite en français courant dans le texte d'une note, pour proposer
// un rappel SANS appeler Claude (règles + regex uniquement — aucun coût de token, aucune latence
// d'appel modèle). Ce n'est pas un parseur exhaustif : il couvre les tournures les plus
// fréquentes (demain, jeudi, dans 3 jours, à 15h, le 12/01...). Quand rien n'est reconnu avec
// assez de certitude, on renvoie null plutôt que de deviner — mieux vaut qu'une personne pose
// elle-même la date que de lui fixer un rappel au mauvais moment.
//
// Toutes les dates sont calculées et renvoyées en heure du Bénin (UTC+1, pas d'heure d'été —
// même convention que functions/_shared/campaignDates.js).

const BENIN_OFFSET_MS = 3600000;

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'aout', 'septembre', 'octobre', 'novembre', 'décembre', 'decembre'];
const MOIS_NUM = { janvier: 1, février: 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, août: 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, décembre: 12, decembre: 12 };

/** "maintenant", en heure du Bénin, sous forme de pièces { y, m, d, h, min }. */
function beninNow(now = new Date()) {
    const b = new Date(now.getTime() + BENIN_OFFSET_MS);
    return { y: b.getUTCFullYear(), m: b.getUTCMonth() + 1, d: b.getUTCDate(), h: b.getUTCHours(), min: b.getUTCMinutes(), dow: b.getUTCDay() };
}

/** Construit l'ISO UTC correspondant à une heure "locale Bénin" donnée en pièces. */
function toIso({ y, m, d, h = 8, min = 0 }) {
    const utcMs = Date.UTC(y, m - 1, d, h, min, 0) - BENIN_OFFSET_MS;
    return new Date(utcMs).toISOString();
}

function addDays({ y, m, d }, n) {
    const t = Date.UTC(y, m - 1, d) + n * 86400000;
    const dt = new Date(t);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/** Cherche une heure du type "15h", "15h30", "9h", "midi", "minuit" — renvoie { h, min } ou null. */
function findTime(text) {
    const midi = /\bmidi\b/i.test(text);
    const minuit = /\bminuit\b/i.test(text);
    if (midi) return { h: 12, min: 0 };
    if (minuit) return { h: 0, min: 0 };
    const m = text.match(/\b(\d{1,2})\s*[h:]\s*(\d{2})?\b/i);
    if (m) {
        const h = Number(m[1]);
        const min = m[2] ? Number(m[2]) : 0;
        if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return { h, min };
    }
    const soir = /\b(ce\s+)?soir\b/i.test(text);
    const matin = /\b(ce\s+)?matin\b/i.test(text);
    if (soir) return { h: 19, min: 0 };
    if (matin) return { h: 8, min: 0 };
    return null;
}

/**
 * Détecte une date/heure dans `text`. Renvoie { iso, matchedText } ou null.
 * `now` est injectable pour les tests.
 */
export function detectDateFr(text, now = new Date()) {
    if (!text || typeof text !== 'string') return null;
    const t = text.toLowerCase();
    const base = beninNow(now);
    const time = findTime(t);

    // "dans X jour(s)/semaine(s)/heure(s)/minute(s)"
    let m = t.match(/\bdans\s+(\d{1,3})\s*(jour|jours|semaine|semaines|heure|heures|minute|minutes)\b/);
    if (m) {
        const n = Number(m[1]);
        const unit = m[2];
        if (unit.startsWith('heure') || unit.startsWith('minute')) {
            const ms = unit.startsWith('heure') ? n * 3600000 : n * 60000;
            return { iso: new Date(now.getTime() + ms).toISOString(), matchedText: m[0] };
        }
        const days = unit.startsWith('semaine') ? n * 7 : n;
        const d = addDays(base, days);
        return { iso: toIso({ ...d, ...(time || { h: 8, min: 0 }) }), matchedText: m[0] };
    }

    // "après-demain"
    if (/\baprès[\s-]demain\b/.test(t)) {
        const d = addDays(base, 2);
        return { iso: toIso({ ...d, ...(time || { h: 8, min: 0 }) }), matchedText: 'après-demain' };
    }
    // "demain"
    if (/\bdemain\b/.test(t)) {
        const d = addDays(base, 1);
        return { iso: toIso({ ...d, ...(time || { h: 8, min: 0 }) }), matchedText: 'demain' };
    }
    // "aujourd'hui", "ce soir", "ce matin" seuls (sans jour nommé)
    if (/\baujourd.?hui\b/.test(t) || (time && /\b(ce\s+soir|ce\s+matin)\b/.test(t))) {
        return { iso: toIso({ ...base, ...(time || { h: base.h + 1, min: 0 }) }), matchedText: t.match(/aujourd.?hui|ce\s+soir|ce\s+matin/)[0] };
    }

    // Jour de la semaine ("jeudi", "jeudi prochain") → le PROCHAIN jour portant ce nom (demain si c'est aujourd'hui).
    for (let i = 0; i < JOURS.length; i += 1) {
        const re = new RegExp(`\\b${JOURS[i]}\\b`);
        if (re.test(t)) {
            let delta = (i - base.dow + 7) % 7;
            if (delta === 0) delta = 7; // "jeudi" dit un jeudi, pas aujourd'hui si on est déjà jeudi
            const prochain = /\bprochain\b/.test(t);
            const d = addDays(base, delta + (prochain && delta <= 7 ? 0 : 0));
            return { iso: toIso({ ...d, ...(time || { h: 8, min: 0 }) }), matchedText: JOURS[i] };
        }
    }

    // Date explicite "12/01", "12/01/2027", "12-01-2027"
    m = t.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
    if (m) {
        const d = Number(m[1]);
        const mo = Number(m[2]);
        let y = m[3] ? Number(m[3]) : base.y;
        if (y < 100) y += 2000;
        if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
            let candidate = { y, m: mo, d };
            // Sans année précisée et date déjà passée cette année : on suppose l'année prochaine.
            if (!m[3] && Date.UTC(y, mo - 1, d) < Date.UTC(base.y, base.m - 1, base.d)) candidate = { y: y + 1, m: mo, d };
            return { iso: toIso({ ...candidate, ...(time || { h: 8, min: 0 }) }), matchedText: m[0] };
        }
    }

    // Date explicite "12 janvier", "3 mars 2027"
    m = t.match(new RegExp(`\\b(\\d{1,2})\\s+(${MOIS.join('|')})(?:\\s+(\\d{4}))?\\b`));
    if (m) {
        const d = Number(m[1]);
        const mo = MOIS_NUM[m[2]];
        let y = m[3] ? Number(m[3]) : base.y;
        if (d >= 1 && d <= 31) {
            let candidate = { y, m: mo, d };
            if (!m[3] && Date.UTC(y, mo - 1, d) < Date.UTC(base.y, base.m - 1, base.d)) candidate = { y: y + 1, m: mo, d };
            return { iso: toIso({ ...candidate, ...(time || { h: 8, min: 0 }) }), matchedText: m[0] };
        }
    }

    // Une heure seule, sans jour nommé, n'est pas assez fiable (pourrait porter sur n'importe quel jour) :
    // on ne propose rien plutôt que de deviner "aujourd'hui" à tort pour un évènement lointain.
    return null;
}
