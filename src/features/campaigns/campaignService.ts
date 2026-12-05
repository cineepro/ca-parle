// src/features/campaigns/campaignService.ts — Vanessa
// Appels à la Function manage-campaigns (réservée aux modérateurs : refusée côté serveur pour tout autre compte).
import { callFunction } from '@/api/functionsClient';
import { FUNCTIONS } from '@/api/constants';

export type CampaignStatus = 'brouillon' | 'planifiee' | 'active' | 'pause' | 'annulee' | 'expiree';

export interface Campaign {
    id: string; subscriptionId: string; offer: string; clientName: string;
    adLine: string; factSheet: string; keywords: string; tone: string;
    startsAt: string; endsAt: string; approved: boolean; status: CampaignStatus; daysLeft: number | null;
    impressions: number; interactions: number; lastShownAt: string; adminNote: string; approvedAt: string; createdAt: string;
    postTitle: string; postContent: string; postsPublished: number; postsAllowed: number; lastPostAt: string;
    // Fiche d'annuaire (offre R)
    refCategory: string; refCity: string; refQuartier: string; refAddress: string; refPhone: string; refHours: string;
}
export interface CampaignTotals { active: number; planned: number; drafts: number; endingSoon: number; impressions: number; interactions: number }
export interface ClientReport {
    clientName: string; offer: string; offerLabel: string; startsAt: string; endsAt: string; startDay: string; endDay: string; generatedDay: string; status: CampaignStatus; provisional: boolean; statusLine: string;
    figures: { label: string; value: number | string }[];
    posts: { title: string; publishedAt: string; publishedDay: string; views: number; reactions: number; comments: number }[];
    notes: string[]; generatedAt: string;
}
export interface ReminderStats { people: number; consenting: number; reminders: number; replies: number }
export interface CampaignEdits { adLine?: string; factSheet?: string; keywords?: string; tone?: string; adminNote?: string; clientName?: string; startDate?: string; postTitle?: string; postContent?: string; postsAllowed?: number;
    refCategory?: string; refCity?: string; refQuartier?: string; refAddress?: string; refPhone?: string; refHours?: string }

const call = <T,>(payload: object) => callFunction<T>(FUNCTIONS.MANAGE_CAMPAIGNS, payload);

export const campaignService = {
    list: () => call<{ campaigns: Campaign[]; totals: CampaignTotals }>({ action: 'list' }),
    createFromSubscription: (subscriptionId: string, startDate?: string) =>
        call<{ campaign: Campaign }>({ action: 'create_from_subscription', subscriptionId, startDate }),
    update: (id: string, edits: CampaignEdits) => call<{ campaign: Campaign; backToDraft: boolean }>({ action: 'update', id, ...edits }),
    approve: (id: string) => call<{ campaign: Campaign }>({ action: 'approve', id }),
    unapprove: (id: string) => call<{ campaign: Campaign }>({ action: 'unapprove', id }),
    pause: (id: string) => call<{ campaign: Campaign }>({ action: 'pause', id }),
    resume: (id: string) => call<{ campaign: Campaign }>({ action: 'resume', id }),
    cancel: (id: string) => call<{ campaign: Campaign }>({ action: 'cancel', id }),
    report: (id: string) => call<{ report: ClientReport; text: string }>({ action: 'report', id }),
    reminderStats: (id: string) => call<{ stats: ReminderStats }>({ action: 'reminder_stats', id }),
    generatePost: (id: string, hint?: string) => call<{ campaign: Campaign }>({ action: 'generate_post', id, hint }),
    publishPost: (id: string) => call<{ campaign: Campaign; storyId: string }>({ action: 'publish_post', id }),
    extend: (id: string, days: number) => call<{ campaign: Campaign }>({ action: 'extend', id, days }),
};
