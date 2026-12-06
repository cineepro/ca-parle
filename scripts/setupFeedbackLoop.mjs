// scripts/setupFeedbackLoop.mjs — Vanessa
//
// À exécuter UNE SEULE FOIS (sans danger si relancé). Crée la collection de la boucle d'amélioration :
//   feedback_reviews : une ligne par réponse notée 👍/👎 que l'équipe a traitée.
//     decision « ecarte » → rien à garder ; decision « test » → la question RÉÉCRITE (sans identité) + ce qu'on attend de Vanessa,
//     utilisée par scripts/evalVanessa.mjs --db-cases. Aucun identifiant d'utilisateur ni de conversation n'est conservé.
//
//   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... APPWRITE_DATABASE_ID=... node scripts/setupFeedbackLoop.mjs
// (clé API temporaire avec les droits collections, attributes, indexes en lecture/écriture ; à supprimer ensuite)
import { Client, Databases } from 'node-appwrite';

const client = new Client().setEndpoint(process.env.APPWRITE_ENDPOINT).setProject(process.env.APPWRITE_PROJECT_ID).setKey(process.env.APPWRITE_API_KEY);
const db = new Databases(client);
const DB = process.env.APPWRITE_DATABASE_ID;
const C = 'feedback_reviews';
if (!DB) { console.error('Il manque APPWRITE_DATABASE_ID.'); process.exit(1); }

async function tolerate(label, fn) { try { await fn(); console.log(`   ＋ ${label}`); } catch (e) { if (e.code === 409) console.log(`   ✔ ${label} : déjà là`); else throw e; } }
try { await db.getCollection(DB, C); console.log(`✔ Collection ${C} : déjà là`); }
catch { await db.createCollection(DB, C, 'Avis traités — jeu de tests', [], false, true); console.log(`＋ Collection ${C} créée`); }

const str = (key, size, required = false) => tolerate(`${C}.${key}`, () => db.createStringAttribute(DB, C, key, size, required, required ? undefined : '', false));
await str('messageId', 36, true);      // la réponse de Vanessa traitée (une seule fois)
await str('decision', 10, true);       // test | ecarte
await str('cat', 20);
await str('titre', 100);
await str('question', 500);            // rédigée : sans numéro ni e-mail ; noms retirés par le modérateur
await str('attentes', 400);            // ce que Vanessa aurait dû faire
await str('expect', 300);              // contrôles automatiques (JSON)
await tolerate(`${C}.active`, () => db.createBooleanAttribute(DB, C, 'active', false, false));
await str('reviewerId', 36);
await str('createdAt', 40, true);

console.log('Attente de la création des attributs…');
await new Promise((r) => setTimeout(r, 10000));
await tolerate('index messageId_unique', () => db.createIndex(DB, C, 'messageId_unique', 'unique', ['messageId']));
await tolerate('index decision', () => db.createIndex(DB, C, 'decision', 'key', ['decision']));
await tolerate('index active', () => db.createIndex(DB, C, 'active', 'key', ['active']));
console.log('Terminé.');
