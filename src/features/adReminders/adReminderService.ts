// src/features/adReminders/adReminderService.ts — Vanessa
// Réglage « Rappels sur les publicités » (Function ad-reminder-settings).
import { callFunction } from '@/api/functionsClient';
import { FUNCTIONS } from '@/api/constants';

export const adReminderService = {
    /** true = la personne a arrêté les rappels publicitaires. */
    async getOptOut(): Promise<boolean> {
        const r = await callFunction<{ optOut: boolean }>(FUNCTIONS.AD_REMINDER_SETTINGS, { action: 'get' });
        return r.optOut === true;
    },
    async setOptOut(optOut: boolean): Promise<boolean> {
        const r = await callFunction<{ optOut: boolean }>(FUNCTIONS.AD_REMINDER_SETTINGS, { action: 'set', optOut });
        return r.optOut === true;
    },
    /** Lien « Se désabonner » reçu par e-mail : public, protégé par un jeton signé. */
    async unsubscribe(userId: string, token: string): Promise<void> {
        await callFunction(FUNCTIONS.AD_REMINDER_SETTINGS, { action: 'unsubscribe', userId, token });
    },
};
