// src/features/subscriptions/subscriptionService.ts — Vanessa
import { callFunction } from '@/api/functionsClient';
import { FUNCTIONS } from '@/api/constants';
import type { OfferKey } from './config';

export interface ClientForm {
    businessName: string;
    contactName: string;
    email: string;
    phone: string;
    npi: string;
    ifu: string;
    city: string;
    address: string;
    activity: string;
    products: string;
    message: string;
    website: string;
    socials: string;
}

export type SubscriptionStatus = 'brouillon' | 'en_attente' | 'complete' | 'annulee';
export type PaymentStatus = 'pending' | 'approved' | 'declined' | 'canceled' | 'refunded' | 'anomalie';
export type CommissionStatus = 'aucune' | 'en_attente' | 'acquise' | 'payee';

export interface Representative { name: string; email: string; }

export interface SubscriptionView {
    id: string;
    startDate?: string;
    offer: OfferKey;
    offerLabel: string;
    price: number;
    paidAmount: number;
    remaining: number;
    minFirstPayment: number;
    status: SubscriptionStatus;
    charterVersion: string;
    charterStatus: string;
    createdAt: string;
    completedAt: string;
    representative: Representative | null;
    client: ClientForm;
    payments: { id: string; amount: number; status: PaymentStatus; method: string; createdAt: string; approvedAt: string }[];
}

export interface AffiliateRow {
    id: string;
    businessName: string;
    city: string;
    offer: OfferKey;
    offerLabel: string;
    price: number;
    paidAmount: number;
    status: SubscriptionStatus;
    isRenewal: boolean;
    commissionRate: number;
    commissionAmount: number;
    commissionStatus: CommissionStatus;
    createdAt: string;
    completedAt: string;
}

export interface AffiliateReport {
    code: string;
    totals: {
        clients: number;
        complete: number;
        pending: number;
        commissionPending: number;
        commissionAcquired: number;
        commissionPaid: number;
    };
    subscriptions: AffiliateRow[];
    truncated?: boolean;
}

// ───────── Console (modérateurs) ─────────
export interface AdminRow {
    id: string; offer: OfferKey; offerLabel: string; price: number; paidAmount: number; status: SubscriptionStatus;
    businessName: string; contactName: string; email: string; phone: string; city: string;
    affiliateId: string; affiliateName: string; affiliateEmail: string; isRenewal: boolean;
    commissionAmount: number; commissionRate: number; commissionStatus: CommissionStatus;
    charterStatus: string; adminNote: string; createdAt: string; completedAt: string;
    /** Jour de démarrage de la campagne (AAAA-MM-JJ, heure du Bénin) : 28/12/2026 pour la campagne de lancement, sinon la date choisie par le client. */
    startDate: string;
}
export interface AdminTotals {
    count: number; complete: number; pending: number; collected: number; outstanding: number;
    commissionsDue: number; commissionsPending: number; commissionsPaid: number;
}
export interface AdminDetail extends SubscriptionView {
    adminNote: string; commissionStatus: CommissionStatus; commissionAmount: number; commissionRate: number;
    isRenewal: boolean; affiliateId: string; accessLink: string;
}
export interface AdminAffiliate {
    affiliateId: string; name: string; email: string; clients: number; complete: number; pending: number;
    commissionPending: number; commissionDue: number; commissionPaid: number;
}

const call = <T,>(payload: object) => callFunction<T>(FUNCTIONS.MANAGE_SUBSCRIPTIONS, payload);

export const subscriptionService = {
    representative: (code: string) =>
        call<{ representative: { name: string; email: string; code: string } }>({ action: 'affiliate_public', code }),

    startPayment: (p: { offer: OfferKey; amount: number; affiliateCode?: string; acceptCharter: boolean; client: ClientForm; startDate?: string }) =>
        call<{ subscriptionId: string; accessToken: string; paymentUrl: string }>({ action: 'start_payment', ...p }),

    get: (id: string, token: string) =>
        call<{ subscription: SubscriptionView }>({ action: 'get_subscription', id, token }),

    payBalance: (id: string, token: string, amount: number) =>
        call<{ paymentUrl: string }>({ action: 'pay_balance', id, token, amount }),

    affiliateReport: () => call<AffiliateReport>({ action: 'affiliate_report' }),

    // Console (réservé aux modérateurs, contrôlé côté serveur)
    adminList: (includeDrafts = false) =>
        call<{ subscriptions: AdminRow[]; totals: AdminTotals; truncated: boolean }>({ action: 'admin_list', includeDrafts }),
    adminGet: (id: string) => call<{ subscription: AdminDetail }>({ action: 'admin_get', id }),
    adminUpdate: (id: string, patch: { charterStatus?: string; commissionStatus?: 'acquise' | 'payee'; adminNote?: string }) =>
        call<object>({ action: 'admin_update', id, ...patch }),
    adminSetCancelled: (id: string, cancelled: boolean) => call<object>({ action: 'admin_set_cancelled', id, cancelled }),
    adminAffiliates: () => call<{ affiliates: AdminAffiliate[] }>({ action: 'admin_affiliates' }),
    adminPayCommissions: (affiliateId: string) =>
        call<{ count: number; total: number; more: boolean }>({ action: 'admin_pay_commissions', affiliateId }),
};