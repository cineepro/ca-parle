// functions/ads-lifecycle/src/main.js — Vanessa
// Tâche planifiée (1 fois par jour, ex. cron « 0 6 * * * »). Ménage uniquement : la diffusion, elle, ne dépend JAMAIS de ce cron
// (send-message vérifie les dates à chaque message). Ici on :
//   1. passe en « expiree » les campagnes dont la date de fin est dépassée ;
//   2. passe en « active » celles qui viennent de commencer ;
//   3. journalise (app_events) les campagnes qui se terminent dans 5 jours ou moins, pour proposer le renouvellement.
import { Client, Databases, Query, ID } from 'node-appwrite';

import { lifecycleStep } from './logic.js';

const DAY = 86400000;

export default async ({ res, log, error }) => {
    const client = new Client()
        .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(process.env.APPWRITE_API_KEY);
    const databases = new Databases(client);
    const DB = process.env.DATABASE_ID;
    const CAMPAIGNS = process.env.COLLECTION_AD_CAMPAIGNS;
    const EVENTS = process.env.COLLECTION_APP_EVENTS;
    const INTERACTIONS = process.env.COLLECTION_AD_INTERACTIONS; // purge des données de rappel (facultatif)
    const STORIES = process.env.COLLECTION_STORIES; // pour masquer les publications sponsorisées d'une campagne terminée (facultatif)
    if (!DB || !CAMPAIGNS) return res.json({ success: false, error: 'Configuration incomplète.' });

    const now = new Date();
    const stats = { expired: 0, activated: 0, warned: 0, postsHidden: 0, purged: 0 };
    try {
        const docs = (await databases.listDocuments(DB, CAMPAIGNS, [Query.equal('approved', true), Query.notEqual('status', 'expiree'), Query.limit(200)])).documents;
        for (const c of docs) {
            const step = lifecycleStep(c, now);
            if (!step) continue;
            try {
                if (step === 'expire') {
                    await databases.updateDocument(DB, CAMPAIGNS, c.$id, { status: 'expiree', updatedAt: now.toISOString() });
                    stats.expired++;
                    log(`⏹️ Campagne ${c.$id} (${c.clientName}) terminée.`);
                    if (STORIES) {
                        // Fin de contrat : les publications sponsorisées disparaissent aussi du fil.
                        const posts = await databases.listDocuments(DB, STORIES, [Query.equal('campaignId', c.$id), Query.equal('moderationStatus', 'visible'), Query.limit(100)]);
                        for (const st of posts.documents) { await databases.updateDocument(DB, STORIES, st.$id, { moderationStatus: 'masque' }); stats.postsHidden++; }
                    }
                } else if (step === 'activate') {
                    await databases.updateDocument(DB, CAMPAIGNS, c.$id, { status: 'active', updatedAt: now.toISOString() });
                    stats.activated++;
                    log(`▶️ Campagne ${c.$id} (${c.clientName}) démarrée.`);
                } else if (step === 'warn') {
                    const left = Math.ceil((Date.parse(c.endsAt) - now.getTime()) / DAY);
                    await databases.updateDocument(DB, CAMPAIGNS, c.$id, { endWarnedAt: now.toISOString() });
                    if (EVENTS) await databases.createDocument(DB, EVENTS, ID.unique(), {
                        type: 'campaign_ending_soon', severity: 'info', source: 'ads-lifecycle',
                        message: `Campagne « ${c.clientName} » (offre ${c.offer}) : fin dans ${left} jour(s) — penser au renouvellement.`.slice(0, 300),
                        meta: JSON.stringify({ campaignId: c.$id, endsAt: c.endsAt }).slice(0, 900), createdAt: now.toISOString(),
                    });
                    stats.warned++;
                }
            } catch (e) { error(`Campagne ${c.$id} : ${e.message}`); }
        }
        // Données de rappel : supprimées 30 jours après la fin de la campagne (purgeAfter), sauf si la campagne a été prolongée entre-temps.
        if (INTERACTIONS) {
            const old = await databases.listDocuments(DB, INTERACTIONS, [Query.lessThanEqual('purgeAfter', now.toISOString()), Query.limit(100)]);
            for (const r of old.documents) {
                const camp = await databases.getDocument(DB, CAMPAIGNS, r.campaignId).catch(() => null);
                if (camp && Date.parse(camp.endsAt) + 30 * DAY > now.getTime()) {
                    await databases.updateDocument(DB, INTERACTIONS, r.$id, { purgeAfter: new Date(Date.parse(camp.endsAt) + 30 * DAY).toISOString() });
                    continue;
                }
                await databases.deleteDocument(DB, INTERACTIONS, r.$id);
                stats.purged++;
            }
        }
        log(`ads-lifecycle : ${stats.activated} démarrée(s), ${stats.expired} terminée(s), ${stats.warned} alerte(s) de fin proche, ${stats.postsHidden} publication(s) masquée(s), ${stats.purged} donnée(s) de rappel purgée(s).`);
        return res.json({ success: true, ...stats });
    } catch (e) {
        error(`ads-lifecycle : ${e.message}`);
        return res.json({ success: false, error: e.message });
    }
};
