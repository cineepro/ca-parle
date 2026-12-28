// scripts/syncPersona.mjs — Vanessa
// Recopie les fichiers partagés de functions/_shared/ (personnalité de Vanessa, règle des dates de campagne) dans src/ de chaque Function qui en a besoin.
//   node scripts/syncPersona.mjs           → met les copies à jour
//   node scripts/syncPersona.mjs --check   → ne modifie rien ; code de sortie 1 si une copie est périmée (pour un test / une vérification avant déploiement)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Fichiers partagés : chaque Function Appwrite se déploie seule et ne peut pas importer le code d'une autre.
export const SHARED = [
    { source: path.join(root, 'functions/_shared/vanessaPersona.js'), out: 'persona.js', targets: ['send-message', 'vanessa-daily-post', 'vanessa-checkin', 'manage-campaigns', 'ads-reminders'] },
    { source: path.join(root, 'functions/_shared/campaignDates.js'), out: 'campaignDates.js', targets: ['manage-campaigns', 'manage-subscriptions'] },
    { source: path.join(root, 'functions/_shared/frenchDateParser.js'), out: 'frenchDateParser.js', targets: ['manage-notes', 'send-message', 'notebook-reminders'] },
    { source: path.join(root, 'functions/_shared/notebookWrites.js'), out: 'notebookWrites.js', targets: ['manage-notes', 'send-message', 'notebook-reminders'] },
];
export const SOURCE = SHARED[0].source;     // (conservés pour les tests existants)
export const TARGETS = SHARED[0].targets;
const HEADER = (src) => `// ⚠️ FICHIER GÉNÉRÉ — NE PAS MODIFIER ICI.\n// Source : functions/_shared/${path.basename(src)} — puis \`node scripts/syncPersona.mjs\`.\n\n`;

export const expectedCopy = (shared = SHARED[0]) => HEADER(shared.source) + fs.readFileSync(shared.source, 'utf-8');
export const targetPath = (fn, out = 'persona.js') => path.join(root, 'functions', fn, 'src', out);

/** Copies manquantes ou périmées : liste de « fonction/src/fichier ». */
export function stale() {
    const bad = [];
    for (const shared of SHARED) {
        const want = expectedCopy(shared);
        for (const fn of shared.targets) {
            try { if (fs.readFileSync(targetPath(fn, shared.out), 'utf-8') !== want) bad.push(`${fn}/src/${shared.out}`); } catch { bad.push(`${fn}/src/${shared.out}`); }
        }
    }
    return bad;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const check = process.argv.includes('--check');
    const bad = stale();
    if (check) {
        if (bad.length) { console.error(`Copies périmées : ${bad.join(', ')} — lance « node scripts/syncPersona.mjs ».`); process.exit(1); }
        console.log('Persona à jour partout.'); // (et les règles de dates de campagne)
    } else {
        for (const shared of SHARED) {
            const want = expectedCopy(shared);
            for (const fn of shared.targets) {
                const file = targetPath(fn, shared.out);
                let current = null; try { current = fs.readFileSync(file, 'utf-8'); } catch { /* nouvelle copie */ }
                if (current !== want) { fs.writeFileSync(file, want); console.log(`＋ ${fn}/src/${shared.out}`); }
            }
        }
        if (!bad.length) console.log('Rien à faire : toutes les copies sont à jour.');
    }
}
