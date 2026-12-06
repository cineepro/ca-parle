// scripts/syncPersona.mjs — Vanessa
// Recopie functions/_shared/vanessaPersona.js dans src/persona.js de chaque Function qui en a besoin.
//   node scripts/syncPersona.mjs           → met les copies à jour
//   node scripts/syncPersona.mjs --check   → ne modifie rien ; code de sortie 1 si une copie est périmée (pour un test / une vérification avant déploiement)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = path.join(root, 'functions/_shared/vanessaPersona.js');
export const TARGETS = ['send-message', 'vanessa-daily-post', 'vanessa-checkin', 'manage-campaigns', 'ads-reminders'];
const HEADER = '// ⚠️ FICHIER GÉNÉRÉ — NE PAS MODIFIER ICI.\n// Source : functions/_shared/vanessaPersona.js — puis `node scripts/syncPersona.mjs`.\n\n';

export const expectedCopy = () => HEADER + fs.readFileSync(SOURCE, 'utf-8');
export const targetPath = (fn) => path.join(root, 'functions', fn, 'src', 'persona.js');

export function stale() {
    const want = expectedCopy();
    return TARGETS.filter((fn) => { try { return fs.readFileSync(targetPath(fn), 'utf-8') !== want; } catch { return true; } });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const check = process.argv.includes('--check');
    const bad = stale();
    if (check) {
        if (bad.length) { console.error(`Persona périmée dans : ${bad.join(', ')} — lance « node scripts/syncPersona.mjs ».`); process.exit(1); }
        console.log('Persona à jour partout.');
    } else {
        for (const fn of bad) { fs.writeFileSync(targetPath(fn), expectedCopy()); console.log(`＋ ${fn}/src/persona.js`); }
        if (!bad.length) console.log('Rien à faire : toutes les copies sont à jour.');
    }
}
