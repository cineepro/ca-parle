// scripts/setupSubscriptions.mjs — Vanessa
//
// À exécuter UNE SEULE FOIS (sans danger si relancé : ce qui existe déjà est laissé tel quel).
// Crée les 3 collections de l'espace de souscription :
//   sub_affiliates     : un code commercial par utilisateur (id du document = id du compte)
//   sub_subscriptions  : une souscription = un client + une offre + ses commissions
//   sub_payments       : un versement FedaPay
// AUCUNE permission de collection : tout passe par la Function manage-subscriptions (clé API serveur).
//
//   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... APPWRITE_DATABASE_ID=... \
//   node scripts/setupSubscriptions.mjs
// (clé API avec le scope databases.write ; node-appwrite doit être installé : npm install node-appwrite --no-save)
import { Client, Databases } from 'node-appwrite';

const client = new Client()
    .setEndpoint(process.env.APPWRITE_ENDPOINT)
    .setProject(process.env.APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);
const db = new Databases(client);
const DB = process.env.APPWRITE_DATABASE_ID;

async function ensureCollection(id, name) {
    try {
        await db.getCollection(DB, id);
        console.log(`✔ Collection ${id} : déjà là`);
    } catch {
        await db.createCollection(DB, id, name, [], false, true); // aucune permission, sécurité par document désactivée
        console.log(`＋ Collection ${id} créée`);
    }
}
async function attr(collection, key, make) {
    try { await make(); console.log(`   ＋ ${collection}.${key}`); } catch (e) {
        if (e.code === 409) console.log(`   ✔ ${collection}.${key} : déjà là`);
        else throw e;
    }
}
const str = (c, key, size, required = false) =>
    attr(c, key, () => db.createStringAttribute(DB, c, key, size, required, required ? undefined : '', false));
const int = (c, key, max = 100000000, def = 0) =>
    attr(c, key, () => db.createIntegerAttribute(DB, c, key, false, 0, max, def));
const float = (c, key) => attr(c, key, () => db.createFloatAttribute(DB, c, key, false, 0, 100, 0));
const bool = (c, key) => attr(c, key, () => db.createBooleanAttribute(DB, c, key, false, false));
async function index(collection, key, type, attributes, orders) {
    try { await db.createIndex(DB, collection, key, type, attributes, orders); console.log(`   ＋ index ${key}`); } catch (e) {
        if (e.code === 409) console.log(`   ✔ index ${key} : déjà là`);
        else throw e;
    }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Commerciaux ──
await ensureCollection('sub_affiliates', 'Souscriptions — codes commerciaux');
await str('sub_affiliates', 'userId', 36, true);
await str('sub_affiliates', 'code', 12, true);
await str('sub_affiliates', 'createdAt', 40, true);

// ── Souscriptions ──
const S = 'sub_subscriptions';
await ensureCollection(S, 'Souscriptions — clients');
await str(S, 'offer', 4, true);                 // M | MH | N | R
await int(S, 'price');
await int(S, 'paidAmount');
await str(S, 'status', 20, true);               // brouillon | en_attente | complete | annulee
await str(S, 'accessToken', 64, true);          // jeton secret du lien de suivi du client
// Client
await str(S, 'businessName', 120, true);
await str(S, 'contactName', 100, true);
await str(S, 'email', 254, true);
await str(S, 'phone', 30, true);
await str(S, 'npi', 20, true);
await str(S, 'ifu', 20);
await str(S, 'city', 100, true);
await str(S, 'address', 200);
await str(S, 'activity', 100);
await str(S, 'products', 2000, true);
await str(S, 'message', 1000);
await str(S, 'website', 200);
await str(S, 'socials', 300);
// Représentant (commercial) — copié au moment de la souscription pour figurer dans la charte
await str(S, 'affiliateId', 36);
await str(S, 'affiliateName', 100);
await str(S, 'affiliateEmail', 254);
await str(S, 'affiliateCode', 12);
await bool(S, 'isRenewal');
await int(S, 'commissionAmount');
await float(S, 'commissionRate');
await str(S, 'commissionStatus', 20);           // aucune | en_attente | acquise | payee  (« payee » : posé depuis la Console de Vanessa)
// Charte
await str(S, 'charterVersion', 20);
await str(S, 'charterStatus', 20);              // a_signer | client_signee | complete (mis à jour depuis la Console de Vanessa)
await str(S, 'commissionPaidAt', 40);         // date à laquelle la commission a été payée (Console)
await str(S, 'adminNote', 1000);              // note interne de l'équipe (Console)
await str(S, 'acceptedAt', 40);
await str(S, 'createdAt', 40, true);
await str(S, 'updatedAt', 40);
await str(S, 'completedAt', 40);

// ── Paiements ──
const P = 'sub_payments';
await ensureCollection(P, 'Souscriptions — paiements FedaPay');
await str(P, 'subscriptionId', 36, true);
await int(P, 'amount');
await str(P, 'status', 20, true);               // pending | approved | declined | canceled | refunded | anomalie
await str(P, 'fedapayTransactionId', 40);
await str(P, 'fedapayReference', 60);
await str(P, 'method', 40);
await str(P, 'createdAt', 40, true);
await str(P, 'approvedAt', 40);

console.log('Attente de la création des attributs (Appwrite les prépare en arrière-plan)…');
await wait(10000);

await index('sub_affiliates', 'code_unique', 'unique', ['code']);
await index(S, 'affiliateId', 'key', ['affiliateId']);
await index(S, 'email', 'key', ['email']);
await index(S, 'status', 'key', ['status']);
await index(S, 'createdAt', 'key', ['createdAt'], ['DESC']);
await index(P, 'subscriptionId', 'key', ['subscriptionId']);
await index(P, 'fedapayTransactionId', 'key', ['fedapayTransactionId']);
await index(P, 'createdAt', 'key', ['createdAt']);

console.log('\n✅ Terminé. Notez les IDs : sub_affiliates, sub_subscriptions, sub_payments (variables de la Function).');