// scripts/setupAds.mjs — Vanessa
//
// À exécuter UNE SEULE FOIS (sans danger si relancé : ce qui existe déjà est laissé tel quel).
// Crée la collection du moteur publicitaire :
//   ad_campaigns : une campagne = une souscription payée + le texte de pub + ses dates de diffusion
// AUCUNE permission de collection : tout passe par les Functions (manage-campaigns, send-message, ads-lifecycle) avec la clé API serveur.
//
//   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... APPWRITE_DATABASE_ID=... \
//   node scripts/setupAds.mjs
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
        await db.createCollection(DB, id, name, [], false, true);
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
const bool = (c, key) => attr(c, key, () => db.createBooleanAttribute(DB, c, key, false, false));
async function index(collection, key, type, attributes, orders) {
    try { await db.createIndex(DB, collection, key, type, attributes, orders); console.log(`   ＋ index ${key}`); } catch (e) {
        if (e.code === 409) console.log(`   ✔ index ${key} : déjà là`);
        else throw e;
    }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const C = 'ad_campaigns';
await ensureCollection(C, 'Publicité — campagnes');
await str(C, 'subscriptionId', 36, true);   // souscription payée à l'origine de la campagne (sub_subscriptions)
await str(C, 'offer', 4, true);             // M | MH | N  (R = référence locale : phase 2)
await str(C, 'clientName', 120);
await str(C, 'adLine', 300);                // la ligne affichée après « PUB : »
await str(C, 'factSheet', 3000);            // faits vérifiés sur le client (phase 2 : base de la discussion autour du produit)
await str(C, 'keywords', 300);              // mots-clés séparés par des virgules : la pub passe en priorité si la personne en parle
await str(C, 'tone', 300);                  // consignes de ton pour les publications drôles (phase 2)
await str(C, 'status', 20);                 // brouillon | planifiee | active | pause | annulee | expiree
await bool(C, 'approved');                  // validée par l'équipe : condition INDISPENSABLE à la diffusion
await str(C, 'approvedAt', 40);
await str(C, 'approvedBy', 36);
await str(C, 'startsAt', 40);               // ISO UTC
await str(C, 'endsAt', 40);                 // ISO UTC — vérifié à chaque message : une campagne finie ne s'affiche plus
await int(C, 'impressions');                // nombre d'affichages (approximatif)
await int(C, 'interactions');               // personnes qui ont réagi à la pub / parlé du client (approximatif)
await str(C, 'lastShownAt', 40);            // sert à l'équité entre clients
await str(C, 'endWarnedAt', 40);            // alerte « fin proche » déjà émise
await str(C, 'adminNote', 1000);
// Publications sponsorisées (phase 2) — relancer le script suffit pour ajouter ces champs à une collection existante
await str(C, 'postTitle', 120);             // brouillon de publication en cours
await str(C, 'postContent', 900);
await int(C, 'postsPublished');             // publications déjà parties
await int(C, 'postsAllowed', 100, 0);       // quota de l'offre (voir POSTS_ALLOWED dans manage-campaigns/src/logic.js)
await str(C, 'lastPostAt', 40);
// Annuaire local (offre R « référence locale ») — mêmes campagnes, champs en plus pour la fiche de l'entreprise
await str(C, 'refCategory', 20);            // manger | services | shopping | sante | autre
await str(C, 'refCity', 60);
await str(C, 'refQuartier', 80);
await str(C, 'refAddress', 200);
await str(C, 'refPhone', 40);
await str(C, 'refHours', 120);
await str(C, 'createdAt', 40, true);
await str(C, 'updatedAt', 40);

console.log('Attente de la création des attributs (Appwrite les prépare en arrière-plan)…');
await wait(10000);

await index(C, 'subscriptionId_unique', 'unique', ['subscriptionId']);
await index(C, 'approved', 'key', ['approved']);
await index(C, 'offer', 'key', ['offer']);   // nécessaire : les pubs (M, MH, N) et l'annuaire (R) sont chargés séparément
await index(C, 'endsAt', 'key', ['endsAt']);
await index(C, 'status', 'key', ['status']);
await index(C, 'createdAt', 'key', ['createdAt'], ['DESC']);
console.log('Terminé.');
