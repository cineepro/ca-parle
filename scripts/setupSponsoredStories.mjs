// scripts/setupSponsoredStories.mjs — Vanessa
//
// À exécuter UNE SEULE FOIS (sans danger si relancé). Ajoute à la collection des histoires les champs qui
// marquent une publication SPONSORISÉE et la relient à sa campagne :
//   isSponsored (booléen), campaignId (pour la masquer à la fin du contrat), sponsorName (affiché dans le badge).
//
//   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... APPWRITE_DATABASE_ID=... \
//   APPWRITE_COLLECTION_STORIES=<ID de ta collection des histoires> node scripts/setupSponsoredStories.mjs
// (clé API temporaire avec les droits collections, attributes, indexes en lecture/écriture ; à supprimer ensuite)
import { Client, Databases } from 'node-appwrite';

const client = new Client()
    .setEndpoint(process.env.APPWRITE_ENDPOINT)
    .setProject(process.env.APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);
const db = new Databases(client);
const DB = process.env.APPWRITE_DATABASE_ID;
const C = process.env.APPWRITE_COLLECTION_STORIES;
if (!DB || !C) { console.error('Il manque APPWRITE_DATABASE_ID ou APPWRITE_COLLECTION_STORIES.'); process.exit(1); }

async function attr(key, make) {
    try { await make(); console.log(`   ＋ ${C}.${key}`); } catch (e) {
        if (e.code === 409) console.log(`   ✔ ${C}.${key} : déjà là`); else throw e;
    }
}
await attr('isSponsored', () => db.createBooleanAttribute(DB, C, 'isSponsored', false, false));
await attr('campaignId', () => db.createStringAttribute(DB, C, 'campaignId', 36, false, ''));
await attr('sponsorName', () => db.createStringAttribute(DB, C, 'sponsorName', 120, false, ''));

console.log('Attente de la création des attributs…');
await new Promise((r) => setTimeout(r, 10000));
try { await db.createIndex(DB, C, 'campaignId', 'key', ['campaignId']); console.log('   ＋ index campaignId'); } catch (e) {
    if (e.code === 409) console.log('   ✔ index campaignId : déjà là'); else throw e;
}
console.log('Terminé.');
