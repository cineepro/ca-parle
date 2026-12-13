// scripts/setupSubscriptionStart.mjs — Vanessa
//
// À exécuter UNE SEULE FOIS, AVANT de redéployer manage-subscriptions (sans danger si relancé).
// Ajoute à la collection des souscriptions le champ « startDate » : le jour de démarrage de la campagne du client
// (28/12/2026 pour la campagne de lancement, ensuite la date que le client a choisie).
// (Si le champ manque, les souscriptions restent possibles — elles sont simplement créées sans cette date, et le serveur la recalcule à l'affichage.)
//
//   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... APPWRITE_DATABASE_ID=... \
//   [APPWRITE_COLLECTION_SUB_SUBSCRIPTIONS=sub_subscriptions] node scripts/setupSubscriptionStart.mjs
// (clé API temporaire avec les droits collections et attributes en lecture/écriture ; à supprimer ensuite)
import { Client, Databases } from 'node-appwrite';

const db = new Databases(new Client().setEndpoint(process.env.APPWRITE_ENDPOINT).setProject(process.env.APPWRITE_PROJECT_ID).setKey(process.env.APPWRITE_API_KEY));
const DB = process.env.APPWRITE_DATABASE_ID;
const C = process.env.APPWRITE_COLLECTION_SUB_SUBSCRIPTIONS || 'sub_subscriptions';
if (!DB) { console.error('Il manque APPWRITE_DATABASE_ID.'); process.exit(1); }
try {
    await db.createStringAttribute(DB, C, 'startDate', 10, false, '', false);
    console.log(`＋ ${C}.startDate`);
} catch (e) {
    if (e.code === 409) console.log(`✔ ${C}.startDate : déjà là`); else throw e;
}
console.log('Terminé.');
