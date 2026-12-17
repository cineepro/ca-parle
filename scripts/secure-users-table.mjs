// scripts/secure-users-table.mjs — Ça Parle
// Ferme la faille « chacun peut modifier sa propre ligne users » (isModerator, balance, isBanned…).
//   - la table users n'applique plus les droits propres à chaque ligne (documentSecurity = false) ;
//   - la table ne garde que « read(users) » : plus personne ne peut créer ni modifier une ligne depuis le navigateur.
// À lancer APRÈS avoir déployé la nouvelle version de l'application ET de la function manage-profile
// (la création de profil et le changement de téléphone passent alors par la function).
// Les anciens droits sont sauvegardés dans permissions-users-avant.json (ne pas l'ajouter à git).
// Sans option : affiche. Avec --apply : applique. --restore : remet les anciens droits (retour arrière).
//
//   APPWRITE_API_KEY=... node scripts/secure-users-table.mjs [--apply | --restore]
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const ENDPOINT = (process.env.VITE_APPWRITE_ENDPOINT || 'https://fra.cloud.appwrite.io/v1').replace(/\/$/, '')
const PROJECT = process.env.VITE_APPWRITE_PROJECT_ID || '6aa82753000207bcf985'
const DB = process.env.VITE_APPWRITE_DATABASE_ID || '687f47880032f0fd275f'
const TABLE = process.env.USERS_TABLE_ID || '69d456ee0037ec28f8ef'
const KEY = process.env.APPWRITE_API_KEY
const BACKUP = 'permissions-users-avant.json'
const APPLY = process.argv.includes('--apply')
const RESTORE = process.argv.includes('--restore')
if (!KEY) {
  console.error('APPWRITE_API_KEY manquante.')
  process.exit(1)
}

async function api(method, path, body) {
  const r = await fetch(ENDPOINT + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Appwrite-Project': PROJECT, 'X-Appwrite-Key': KEY },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  const data = text ? JSON.parse(text) : {}
  if (!r.ok) throw Object.assign(new Error(data.message || `HTTP ${r.status}`), { status: r.status })
  return data
}
const noScope = (e) => /missing scope/i.test(e.message)

async function read() {
  for (const mode of ['tables', 'legacy']) {
    try {
      const path = mode === 'tables' ? `/tablesdb/${DB}/tables/${TABLE}` : `/databases/${DB}/collections/${TABLE}`
      const t = await api('GET', path)
      return { mode, path, t }
    } catch (e) {
      if (!noScope(e)) throw e
    }
  }
  throw new Error('la clé API n’a ni les droits « tables » ni « collections ».')
}

const { mode, path, t } = await read()
const current = t.$permissions || []
const rowSecurity = mode === 'tables' ? t.rowSecurity : t.documentSecurity
console.log(`users : droits actuels ${JSON.stringify(current)} · droits par ligne : ${rowSecurity ? 'oui' : 'non'}`)

let target
if (RESTORE) {
  if (!existsSync(BACKUP)) throw new Error(`${BACKUP} introuvable : impossible de restaurer.`)
  target = JSON.parse(readFileSync(BACKUP, 'utf8'))
} else {
  target = { permissions: ['read("users")'], rowSecurity: false }
}
console.log(`users : droits visés   ${JSON.stringify(target.permissions)} · droits par ligne : ${target.rowSecurity ? 'oui' : 'non'}`)

if (!APPLY && !RESTORE) {
  console.log('\nRien n’a été modifié. Relancez avec --apply pour appliquer.')
  process.exit(0)
}
if (!RESTORE) writeFileSync(BACKUP, JSON.stringify({ permissions: current, rowSecurity: Boolean(rowSecurity) }, null, 2))
const body =
  mode === 'tables'
    ? { name: t.name, permissions: target.permissions, rowSecurity: target.rowSecurity, enabled: t.enabled }
    : { name: t.name, permissions: target.permissions, documentSecurity: target.rowSecurity, enabled: t.enabled }
await api('PUT', path, body)
console.log(RESTORE ? '\nAnciens droits remis.' : `\nFait. Anciens droits sauvegardés dans ${BACKUP} (ne pas l’ajouter à git).`)
