// src/features/subscriptions/charter.ts — Vanessa
// Texte de la charte (contrat) entre ASILLIA et le client. Une seule source de vérité :
//   - sans données  → version « standard » lue sur la page de souscription (champs à compléter laissés en pointillés)
//   - avec données  → version complétée automatiquement, téléchargée en PDF après paiement
//
// ⚠️ Ce texte est un modèle rédigé d'après votre description. Faites-le relire par un juriste
// béninois avant de l'utiliser avec de vrais clients (clauses de remboursement, de juridiction, mandat du représentant).
import { ASILLIA, CAMPAIGN, REFUND_POLICY, formatDate, formatFcfa, getOffer, MIN_INSTALLMENT } from './config';
import type { SubscriptionView } from './subscriptionService';

export const CHARTER_VERSION = '1.1';

export interface CharterSection { title: string; paragraphs: string[]; }

const BLANK = '..............................';
const v = (value: string | undefined | null, placeholder = BLANK) => (value && value.trim() ? value.trim() : placeholder);

/** `sub` = données réelles du client ; `null` = version standard à lire avant de souscrire. */
export function buildCharter(sub: SubscriptionView | null): CharterSection[] {
    const offer = sub ? getOffer(sub.offer) : undefined;
    const c = sub?.client;
    const rep = sub?.representative;
    const minFirst = sub ? formatFcfa(sub.minFirstPayment) : 'la moitié du prix de l’offre';

    const offerBlock = offer
        ? [
            `Le Client souscrit à l’offre « ${offer.code} — ${offer.name} » au prix de ${formatFcfa(offer.price)} (durée : ${offer.period}). Elle comprend :`,
            ...offer.features.map((f) => `• ${f}`),
        ]
        : [
            'Le Client choisit l’une des offres suivantes, détaillées sur la page de souscription :',
            '• M — Standard mensuel : 85 000 FCFA, publicité dans les messages de Vanessa et publications dans l’Espace Ragots pendant un mois.',
            '• M’ — Standard hebdomadaire : 25 000 FCFA, même dispositif sur une semaine.',
            '• N — Premium mensuel : 150 000 FCFA, offre Standard plus le mécanisme de rappel (dans la discussion et par e-mail) pour les personnes qui ont interagi avec la publicité et accepté d’être rappelées.',
            '• R — Référence locale : 5 000 FCFA par mois, présentation de l’entreprise à Vanessa pour qu’elle la recommande selon le lieu.',
        ];

    return [
        {
            title: 'Entre les parties',
            paragraphs: [
                `${ASILLIA.name}, ${ASILLIA.legalLine}, représentée pour la signature de la présente charte par ${v(rep?.name, 'son représentant désigné')}${rep?.email ? ` (${rep.email})` : ''}, agissant en qualité de mandataire (article 13), ci-après « ASILLIA » ;`,
                `ET ${v(c?.businessName)}, activité : ${v(c?.activity, 'non précisée')}, établie à ${v(c?.city)}${c?.address ? `, ${c.address}` : ''}, NPI n° ${v(c?.npi)}, IFU n° ${v(c?.ifu, 'non communiqué')}, représentée par ${v(c?.contactName)}, joignable à ${v(c?.email)} / ${v(c?.phone)}, ci-après « le Client ».`,
            ],
        },
        {
            title: 'Article 1 — Objet',
            paragraphs: [
                'La présente charte définit les conditions dans lesquelles ASILLIA diffuse la publicité du Client et/ou présente son entreprise à travers Vanessa, assistante virtuelle à personnalité béninoise, ainsi que les droits et devoirs de chacune des parties.',
                'La souscription faite sur l’espace en ligne d’ASILLIA, accompagnée du paiement au moins partiel, vaut acceptation de la présente charte.',
            ],
        },
        {
            title: 'Article 2 — Présentation du service',
            paragraphs: [
                'Vanessa est une assistante virtuelle qui accompagne le quotidien des Béninois et s’exprime dans le langage familier. Sa version 2 la présente comme une personnalité béninoise.',
                'La publicité du Client peut être diffusée : (a) à la fin des messages de Vanessa, en pleine conversation ; (b) à travers des discussions que Vanessa tient avec les utilisateurs autour du produit ; (c) dans l’Espace Ragots, où Vanessa présente les produits de façon humoristique, adaptée à cet espace ; (d) sur « Vanessa Tourisme », site annexe destiné aux touristes, qui repose sur la même intelligence artificielle. Toutes les publicités souscrites y figurent également.',
            ],
        },
        {
            title: 'Article 3 — Offre souscrite',
            paragraphs: offerBlock,
        },
        {
            title: 'Article 4 — Campagne de lancement et durée',
            paragraphs: [
                `Pour la sortie de la version 2 de Vanessa, ASILLIA organise une campagne de communication qui débute la ${CAMPAIGN.startLabel} et dure ${CAMPAIGN.minDuration}. Plus de ${CAMPAIGN.posters} affiches sont déployées sur le terrain, relayées par les canaux suivants : ${CAMPAIGN.channels.join(' ; ')}.`,
                'Le Client qui souscrit avant le lancement bénéficie des avantages de son offre ainsi que de la communication autour de la campagne : Vanessa y est présentée comme une personne qui utilise des produits béninois, en précisant l’avantage de chacun, dont ceux du Client. Le message affiché compte davantage que le simple logo ; le logo du Client est néanmoins apposé sur les affiches et les publications en ligne de la campagne.',
                `Pour être inclus dans la campagne, le paiement intégral doit être reçu au plus tard le ${CAMPAIGN.deadlineLabel}. La durée de diffusion est celle de l’offre souscrite et court à partir du démarrage de la campagne.`,
            ],
        },
        {
            title: 'Article 5 — Prix et paiement échelonné',
            paragraphs: [
                `Le prix est celui de l’offre choisie, en francs CFA. Il peut être payé en une seule fois ou de façon échelonnée. Le premier versement ne peut pas être inférieur à la moitié du prix (${minFirst}). Le solde est ensuite payé en un ou plusieurs versements d’au moins ${formatFcfa(MIN_INSTALLMENT)} (ou du solde restant s’il est inférieur), au plus tard à la date limite fixée à l’article 4.`,
                'Les paiements se font exclusivement par dépôt via la plateforme FedaPay (mobile money, carte). Aucun retrait ni remboursement automatique n’est possible depuis l’espace de souscription.',
                'Tant que le prix n’est pas intégralement payé, la souscription reste « en attente » et indique le montant restant dû. Elle devient « complète » dès réception du dernier versement. À chaque versement, la présente charte est mise à jour automatiquement (montants, solde, date) et peut être téléchargée de nouveau ; la version la plus récente fait foi.',
            ],
        },
        {
            title: 'Article 6 — Obligations d’ASILLIA',
            paragraphs: [
                '• Diffuser la publicité du Client selon l’offre souscrite et pendant la durée prévue.',
                '• Présenter le produit du Client avec les informations fournies, sans en dénaturer le sens.',
                '• Pour l’offre Premium : assurer le mécanisme de rappel décrit à l’article 3, aux personnes qui ont accepté d’être rappelées (2 rappels au maximum par personne ; chacune peut l’arrêter à tout moment).',
                '• Fournir au Client un lien de suivi de sa souscription et répondre à ses demandes.',
                'ASILLIA est tenue à une obligation de moyens : elle s’engage à diffuser et à promouvoir, mais ne garantit ni le nombre de personnes atteintes, ni un volume de ventes, ni un résultat commercial particulier.',
            ],
        },
        {
            title: 'Article 7 — Obligations du Client',
            paragraphs: [
                '• Fournir des informations exactes et complètes sur son entreprise, son NPI et ses produits ou services, et signaler tout changement.',
                '• Disposer des droits sur le nom, les logos, images et textes qu’il transmet, et des autorisations nécessaires pour vendre ses produits.',
                '• Ne pas demander la promotion de produits illicites, dangereux, trompeurs ou contraires aux bonnes mœurs.',
                '• Honorer les commandes et réclamations de ses clients : il est seul responsable de la qualité, de la livraison et de la conformité de ses produits.',
                '• Régler le prix aux conditions de l’article 5.',
            ],
        },
        {
            title: 'Article 8 — Contenu, ton et validation',
            paragraphs: [
                'Vanessa reformule les informations du Client dans son propre style, familier et parfois humoristique, notamment dans l’Espace Ragots. Le Client accepte ce ton ; en contrepartie, ASILLIA s’interdit de dénigrer le Client ou ses produits et de leur attribuer des faits inexacts.',
                'ASILLIA peut refuser ou retirer un contenu illicite, trompeur, injurieux ou portant atteinte aux droits d’un tiers, après en avoir informé le Client. Le Client peut demander la correction d’une information inexacte la concernant.',
            ],
        },
        {
            title: 'Article 9 — Propriété intellectuelle',
            paragraphs: [
                'Le Client reste propriétaire de ses marques, logos et contenus et autorise ASILLIA à les reproduire pendant la durée de l’offre, et pour la campagne de lancement, sur les affiches, les réseaux sociaux, les canaux d’ambassadeurs, l’application Vanessa et Vanessa Tourisme.',
                'Le personnage de Vanessa, son image, sa personnalité et sa technologie restent la propriété d’ASILLIA ; le Client ne peut les utiliser sans son accord écrit.',
            ],
        },
        {
            title: 'Article 10 — Données personnelles et confidentialité',
            paragraphs: [
                'Les informations du Client (dont son NPI et, le cas échéant, son IFU) servent uniquement à l’identifier, établir la présente charte, suivre les paiements et exécuter l’offre. ASILLIA ne les publie pas et ne les communique qu’aux prestataires nécessaires (paiement) ou sur demande d’une autorité compétente, dans le respect de la réglementation béninoise applicable à la protection des données personnelles.',
                'Les informations relatives aux utilisateurs de Vanessa restent protégées : ASILLIA ne communique pas au Client l’identité des personnes ayant discuté de sa publicité, sauf accord de ces dernières.',
            ],
        },
        {
            title: 'Article 11 — Responsabilité',
            paragraphs: [
                'ASILLIA n’est pas responsable des retards ou interruptions dus à un cas de force majeure ou à un incident technique indépendant de sa volonté (réseau, électricité, services tiers). Dans ce cas, elle s’efforce de rétablir la diffusion rapidement et, si la durée s’en trouve réduite de façon significative, de la prolonger à due concurrence.',
                'La responsabilité d’ASILLIA, quelle qu’en soit la cause, est limitée au montant effectivement payé par le Client.',
            ],
        },
        {
            title: 'Article 12 — Annulation et remboursement',
            paragraphs: [REFUND_POLICY],
        },
        {
            title: 'Article 13 — Rôle du représentant d’ASILLIA',
            paragraphs: [
                'Le représentant d’ASILLIA est l’ambassadeur commercial qui a transmis le lien de souscription au Client. Il signe la présente charte au nom d’ASILLIA en vertu d’un mandat limité à cette signature : il n’a pas le pouvoir de modifier les prix, les conditions ou les durées, ni de promettre des résultats.',
                'La rémunération du représentant est un accord entre lui et ASILLIA ; elle n’entraîne aucun frais supplémentaire pour le Client.',
            ],
        },
        {
            title: 'Article 14 — Signature et prise d’effet',
            paragraphs: [
                `Après paiement, le Client télécharge la charte, la signe (signature manuscrite scannée ou électronique) et la renvoie par e-mail à ${ASILLIA.contactEmail}. Le représentant d’ASILLIA la signe à son tour et la renvoie. La charte prend pleinement effet à la réception, par ASILLIA, des exemplaires signés des deux parties.`,
                'Les e-mails échangés et l’historique des paiements enregistrés sur la plateforme FedaPay constituent des preuves de l’accord.',
            ],
        },
        {
            title: 'Article 15 — Droit applicable et litiges',
            paragraphs: [
                `La présente charte est soumise au droit béninois. Les parties cherchent d’abord une solution amiable. À défaut, le litige est porté devant les juridictions compétentes de ${ASILLIA.court}.`,
            ],
        },
    ];
}

export const charterRef = (sub: SubscriptionView) => `ASILLIA-${formatDate(sub.createdAt).replace(/\//g, '')}-${sub.id.slice(-6).toUpperCase()}`;