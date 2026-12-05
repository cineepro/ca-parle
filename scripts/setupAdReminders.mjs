// scripts/setupAdReminders.mjs — Vanessa
//
// À exécuter UNE SEULE FOIS (sans danger si relancé). Prépare les rappels Premium (offre N) :
//   - collection ad_interactions : une ligne par personne et par campagne (identifiants, dates, compteurs, consentement).
//     AUCUN texte de conversation n'y est stocké. Supprimée 30 jours après la fin de la campagne (cron ads-lifecycle).
//   - champ adRemindersOptOut sur la collection des utilisateurs (la personne a dit « stop » ou s'est désinscrite).
//
//   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... APPWRITE_DATABASE_ID=... \
//   APPWRITE_COLLECTION_USERS=<ID de ta collection des utilisateurs> node scripts/setupAdReminders.mjs
// (clé API temporaire avec les droits collections, attributes, indexes en lecture/écriture ; à supprimer ensuite)
import { Client, Databases } from 'node-appwrite';

const client = new Client().setEndpoint(process.env.APPWRITE_ENDPOINT).setProject(process.env.APPWRITE_PROJECT_ID).setKey(process.env.APPWRITE_API_KEY);
const db = new Databases(client);
const DB = process.env.APPWRITE_DATABASE_ID;
const USERS = process.env.APPWRITE_COLLECTION_USERS;
if (!DB || !USERS) { console.error('Il manque APPWRITE_DATABASE_ID ou APPWRITE_COLLECTION_USERS.'); process.exit(1); }

const C = 'ad_interactions';
const done = (label) => console.log(`   ＋ ${label}`);
const already = (label) => console.log(`   ✔ ${label} : déjà là`);
async function tolerate(label, fn) { try { await fn(); done(label); } catch (e) { if (e.code === 409) already(label); else throw e; } }

try { await db.getCollection(DB, C); console.log(`✔ Collection ${C} : déjà là`); }
catch { await db.createCollection(DB, C, 'Publicité — interactions et rappels', [], false, true); console.log(`＋ Collection ${C} créée`); }

const str = (key, size, required = false) => tolerate(`${C}.${key}`, () => db.createStringAttribute(DB, C, key, size, required, required ? undefined : '', false));
const int = (key) => tolerate(`${C}.${key}`, () => db.createIntegerAttribute(DB, C, key, false, 0, 100000000, 0));
const bool = (key) => tolerate(`${C}.${key}`, () => db.createBooleanAttribute(DB, C, key, false, false));

await str('campaignId', 36, true);
await str('userId', 36, true);
await str('conversationId', 36);
await str('status', 20);            // actif | consenti | refuse | desabonne | termine
await bool('consent');              // « oui » clair de la personne
await str('consentAt', 40);
await str('askedAt', 40);           // la question « tu veux être rappelé ? » n'est posée qu'une fois
await int('interactionsCount');
await int('replies');               // réponses de la personne après un rappel
await int('remindersSent');
await str('firstAt', 40);
await str('lastAt', 40);
await str('lastReminderAt', 40);
await str('nextReminderAt', 40);    // '' = aucun rappel programmé
await str('purgeAfter', 40);        // fin de campagne + 30 jours
await str('createdAt', 40, true);

await tolerate(`${USERS}.adRemindersOptOut`, () => db.createBooleanAttribute(DB, USERS, 'adRemindersOptOut', false, false));

console.log('Attente de la création des attributs…');
await new Promise((r) => setTimeout(r, 12000));
const idx = (key, type, attrs) => tolerate(`index ${key}`, () => db.createIndex(DB, C, key, type, attrs));
await idx('campaign_user_unique', 'unique', ['campaignId', 'userId']);
await idx('userId', 'key', ['userId']);
await idx('status', 'key', ['status']);
await idx('nextReminderAt', 'key', ['nextReminderAt']);
await idx('lastReminderAt', 'key', ['lastReminderAt']);
await idx('purgeAfter', 'key', ['purgeAfter']);
await idx('campaignId', 'key', ['campaignId']);
console.log('Terminé.');
