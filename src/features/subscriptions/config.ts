// src/features/subscriptions/config.ts — Vanessa
// Contenu et chiffres AFFICHÉS sur l'espace de souscription.
// ⚠️ Les prix et commissions réellement appliqués sont ceux de
// functions/manage-subscriptions/src/logic.js : si tu en changes un ici, change-le là aussi.

export type OfferKey = 'M' | 'MH' | 'N' | 'R';

export interface Offer {
    key: OfferKey;
    /** Nom court tel que dit en commerce : M, M', N, R */
    code: string;
    name: string;
    period: string;
    price: number;
    summary: string;
    features: string[];
    highlight?: boolean;
    commission: { first: number; renewal: number };
}

export const OFFERS: Offer[] = [
    {
        key: 'M',
        code: 'M',
        name: 'Standard mensuel',
        period: '1 mois',
        price: 85000,
        summary: 'Votre publicité présente dans les conversations de Vanessa pendant tout un mois.',
        features: [
            'Votre publicité ajoutée à la fin des messages de Vanessa, en pleine conversation',
            'Des publications percutantes sur votre produit dans l’Espace Ragots',
            'Vanessa discute de votre produit avec toute personne qui en parle, l’explique et l’éclaircit',
            'Présence aussi sur Vanessa Tourisme (touristes en séjour au Bénin)',
        ],
        commission: { first: 17000, renewal: 8500 },
    },
    {
        key: 'MH',
        code: 'M\u2019',
        name: 'Standard hebdomadaire',
        period: '1 semaine',
        price: 25000,
        summary: 'Le même dispositif que M, sur une semaine : idéal pour tester ou lancer une promotion.',
        features: [
            'Même mécanisme que l’offre M (messages, Espace Ragots, discussions autour du produit)',
            'Durée d’une semaine',
            'Présence aussi sur Vanessa Tourisme',
        ],
        commission: { first: 3750, renewal: 2500 },
    },
    {
        key: 'N',
        code: 'N',
        name: 'Premium mensuel',
        period: '1 mois',
        price: 150000,
        summary: 'L’offre Standard, plus le rappel : Vanessa relance les personnes intéressées par votre publicité qui ont accepté d’être rappelées.',
        highlight: true,
        features: [
            'Tout ce que contient l’offre M',
            'Mécanisme de rappel : pour toute personne qui a interagi avec votre publicité et accepté d’être rappelée, Vanessa lui fait un rappel dans leur discussion (2 rappels au maximum)',
            'Rappel aussi par e-mail (adresse d’inscription) pour ces mêmes personnes, centré sur leur discussion à propos de votre publicité, pas une relance standard',
            'Existe uniquement en version mensuelle',
        ],
        commission: { first: 30000, renewal: 15000 },
    },
    {
        key: 'R',
        code: 'R',
        name: 'Référence locale',
        period: '1 mois',
        price: 5000,
        summary: 'Votre entreprise, restaurant ou petit coin connu de Vanessa, pour qu’elle vous recommande près de chez vous.',
        features: [
            'Vanessa apprend que vous existez : quand quelqu’un lui dit « je suis à Cotonou et j’ai faim », elle peut vous proposer selon le lieu',
            'Pensée pour les entrepreneurs béninois : restaurants, boutiques, services, petits coins',
            'Présence aussi sur Vanessa Tourisme',
        ],
        commission: { first: 1500, renewal: 500 },
    },
];

export const getOffer = (key: string) => OFFERS.find((o) => o.key === key);

/** Pourcentage de commission, arrondi à 0,1 près (ex. 17000 sur 85000 → 20). */
export const commissionRate = (offer: Offer, renewal: boolean) =>
    Math.round(((renewal ? offer.commission.renewal : offer.commission.first) / offer.price) * 1000) / 10;

// ───────── Campagne de lancement de Vanessa 2 ─────────
export const CAMPAIGN = {
    name: 'Lancement de Vanessa 2',
    /** Dimanche 20/12/2026 à 23 h 59 (heure du Bénin, UTC+1) : date limite de paiement complet. */
    deadline: new Date('2026-12-20T23:59:00+01:00'),
    deadlineLabel: 'dimanche 20 décembre 2026',
    startLabel: 'semaine du 28 décembre 2026',
    /** Jour de démarrage de TOUTES les souscriptions de la campagne de lancement (règle appliquée par le serveur : functions/_shared/campaignDates.js). */
    startDate: '2026-12-28',
    startDateLabel: 'lundi 28 décembre 2026',
    minDuration: 'au moins un mois',
    posters: 100,
    channels: [
        'L’Œil du campus',
        'UAC-Info',
        'Un influenceur TikTok affilié (plus de 280 000 abonnés)',
        'L’application Vanessa (plus de 6 000 utilisateurs actifs)',
        'Des groupes WhatsApp partenaires',
    ],
};

/** Sommes-nous encore dans la campagne de lancement ? (alors le démarrage est fixé au 28/12 et non choisi) */
export const isLaunchPeriod = (now = new Date()) => now.getTime() <= CAMPAIGN.deadline.getTime();

/** Délai minimal entre la souscription et le démarrage hors campagne de lancement (même valeur que le serveur). */
export const MIN_START_LEAD_DAYS = 3;
export const minStartDay = (now = new Date()) => new Date(now.getTime() + MIN_START_LEAD_DAYS * 86400000).toISOString().slice(0, 10);

/** « AAAA-MM-JJ » → « JJ/MM/AAAA » (sans passer par le fuseau de l'appareil). */
export const formatDay = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '');

export const daysUntilDeadline = (now = new Date()) =>
    Math.ceil((CAMPAIGN.deadline.getTime() - now.getTime()) / 86400000);

// ───────── ASILLIA (à compléter avec vos vraies mentions légales) ─────────
export const ASILLIA = {
    name: 'ASILLIA',
    // TODO : remplacez par vos informations officielles (elles apparaissent dans la charte).
    legalLine: 'société de droit béninois, éditrice de la plateforme Vanessa, dont le siège est à Cotonou (Bénin)',
    contactEmail: 'seriquicinee@gmail.com',
    court: 'Cotonou',
};

/** Texte de la clause de remboursement : à valider avec vous (c'est une décision commerciale). */
export const REFUND_POLICY =
    'Aucun remboursement n’est dû une fois la diffusion commencée. Avant le démarrage de la diffusion, le Client peut demander l’annulation par écrit à ASILLIA, qui étudie la demande et lui répond dans un délai de 7 jours.';

export const MIN_INSTALLMENT = 1000;

// ───────── Formats ─────────
export const formatFcfa = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
export const formatDate = (iso: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const p = (x: number) => String(x).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

// ───────── Le lien de souscription ─────────
export const subscribeLink = (code?: string) =>
    `${window.location.origin}/souscrire${code ? `/${code}` : ''}`;

// ───────── Mémoire du navigateur : retrouver sa souscription ─────────
const STORE_KEY = 'vanessa-subscriptions';
export interface SavedSubscription { id: string; token: string; businessName: string; }
export const savedSubscriptions = (): SavedSubscription[] => {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch { return []; }
};
export const saveSubscription = (s: SavedSubscription) => {
    try {
        const rest = savedSubscriptions().filter((x) => x.id !== s.id);
        localStorage.setItem(STORE_KEY, JSON.stringify([s, ...rest].slice(0, 10)));
    } catch { /* stockage indisponible : le lien reçu par e-mail reste valable */ }
};