// scripts/setupNotebookV2.mjs — Vanessa
//
// À exécuter UNE SEULE FOIS (sans danger si relancé). Ajoute à la collection EXISTANTE du
// cahier de notes personnel (COLLECTION_USER_NOTES) les champs nécessaires aux vrais rappels
// programmés, à la checklist (« programme ») et au statut fait/à faire — rien n'est recréé,
// les notes déjà écrites restent intactes (ces nouveaux champs seront simplement vides dessus).
//
//   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... APPWRITE_DATABASE_ID=... \
//   APPWRITE_COLLECTION_USER_NOTES=<ID de ta collection « user_notes » actuelle> node scripts/setupNotebookV2.mjs
// (clé API temporaire avec les droits attributes + indexes en lecture/écriture ; à supprimer ensuite)
import { Client, Databases } from 'node-appwrite';

const client = new Client().setEndpoint(process.env.APPWRITE_ENDPOINT).setProject(process.env.APPWRITE_PROJECT_ID).setKey(process.env.APPWRITE_API_KEY);
const db = new Databases(client);
const DB = process.env.APPWRITE_DATABASE_ID;
const NOTES = process.env.APPWRITE_COLLECTION_USER_NOTES;
if (!DB || !NOTES) { console.error('Il manque APPWRITE_DATABASE_ID ou APPWRITE_COLLECTION_USER_NOTES.'); process.exit(1); }

const done = (label) => console.log(`   ＋ ${label}`);
const already = (label) => console.log(`   ✔ ${label} : déjà là`);
async function tolerate(label, fn) { try { await fn(); done(label); } catch (e) { if (e.code === 409) already(label); else throw e; } }

try { await db.getCollection(DB, NOTES); console.log(`✔ Collection ${NOTES} : déjà là`); }
catch (e) {
    if (e.code === 404) {
        console.error(`La collection ${NOTES} n'existe pas dans la base ${DB} — ce script ajoute des champs à ton cahier EXISTANT, il ne le crée pas. Vérifie l'ID dans Appwrite → Functions → manage-notes → Variables → COLLECTION_USER_NOTES.`);
    } else {
        console.error(`Impossible de lire la collection ${NOTES} (code ${e.code ?? '?'}) : ${e.message}`);
        console.error(`Si c'est une erreur de droits (401/403), la clé API n'a probablement pas le scope "databases.read" — recrée-la en cochant Databases (lecture ET écriture).`);
    }
    process.exit(1);
}

const str = (key, size, required = false) => tolerate(`${NOTES}.${key}`, () => db.createStringAttribute(DB, NOTES, key, size, required, required ? undefined : '', false));

// rappelAt : ISO 8601 (UTC) ou '' = aucun rappel programmé.
await str('rappelAt', 40);
// recurrence : 'aucune' | 'quotidien' | 'hebdomadaire'.
await str('recurrence', 20);
// status : 'ouvert' | 'fait'.
await str('status', 20);
// items : checklist/« programme », stockée en JSON (voir notebookWrites.js) — '' = pas de checklist.
await str('items', 4000);
// Antidoublon d'envoi par la Function planifiée notebook-reminders (voir plus bas) : dernière fois
// qu'un rappel a VRAIMENT été envoyé pour cette note, pour ne jamais en envoyer deux fois d'affilée
// au même passage de cron si un envoi précédent a échoué à mi-chemin.
await str('lastReminderSentAt', 40);

console.log('Attente de la création des attributs…');
await new Promise((r) => setTimeout(r, 10000));

const idx = (key, type, attrs) => tolerate(`index ${key}`, () => db.createIndex(DB, NOTES, key, type, attrs));
// La Function planifiée cherche « tous les rappels dus, tous utilisateurs confondus » — un index
// sur rappelAt seul (pas besoin de filtrer par utilisateur à ce moment-là, c'est elle qui tourne
// pour tout le monde).
await idx('rappelAt', 'key', ['rappelAt']);
await idx('status', 'key', ['status']);

console.log('Terminé. Rien à changer côté Function manage-notes : elle utilise déjà COLLECTION_USER_NOTES.');
console.log('Pense à créer la Function planifiée « notebook-reminders » (voir functions/notebook-reminders/README.md) et son cron (ex. toutes les 15 minutes).');
