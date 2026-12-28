# Mon cahier v2 — rappels, écriture par Vanessa, pertinence, programmes

Refonte de « Mon cahier » (notes personnelles) : avant, une note n'avait qu'un titre et un contenu, et Vanessa ne
faisait que **lire** tout le cahier d'un coup quand le connecteur était actif. Cette version ajoute les 7 points
convenus, avec une contrainte qui a guidé chaque choix : **ne pas augmenter la consommation de tokens Claude**, et
garantir que **tout ce que Vanessa écrit reste modifiable par la personne** depuis la page « Mon cahier » — même
champs, même code, aucune note « spéciale ».

## Les 7 points, et comment chacun évite le coût Claude

1. **Rappels programmés** — `notebook-reminders` (nouvelle Function, cron) envoie le rappel à l'heure dite, sans
   appel à Claude : le texte du message est choisi parmi des modèles écrits à l'avance (`src/logic.js`), avec le
   ton rue/nouchi de Vanessa, tiré au sort de façon déterministe (même note → même modèle, pour rester simple à
   tester). Contrairement aux rappels Premium publicitaires (`ads-reminders`), **aucune suppression « heures
   calmes » 20h–8h** n'est appliquée ici : l'heure du rappel est celle que la personne (ou Vanessa en son nom) a
   choisie pour SA note, ce n'est pas une sollicitation de Vanessa sur son propre calendrier.
2. **Vanessa peut écrire, pas seulement lire** — en mode « Mon cahier » seulement, `send-message` donne à Claude
   trois outils (`noter`, `modifier_note`, `terminer_note` — function calling natif de l'API Messages). Borné à
   **un seul aller-retour** (pas de boucle agent) : Claude propose un appel d'outil, le serveur l'exécute, puis un
   unique second appel à Claude referme la réponse. Pas d'outil de suppression — volontaire : la personne supprime
   uniquement depuis la page, pour éviter une suppression accidentelle en discutant.
3. **Détection de date en français, sans Claude** — `functions/_shared/frenchDateParser.js` : règles + expressions
   régulières (« demain », « jeudi à 15h », « dans 3 jours », « le 12 janvier »...), aucun appel réseau, aucun
   token. Utilisé à la fois par l'action `detect_date` (page) et par les outils de Vanessa (elle transmet la
   **phrase brute** en français, ex. « jeudi à 15h » — jamais une date qu'elle calculerait elle-même, qui serait
   peu fiable).
4. **Pertinence plutôt que tout déverser** — en dessous de 15 notes, rien ne change (ordre par date, comme avant).
   Au-delà, `rankNotesByKeywords` (dans `send-message/src/main.js`) classe les notes par recoupement de mots avec
   le dernier message de la personne, **en local, sans appel à Claude** (volontairement pas de relecture via
   Qdrant ni via `selectRelevantKnowledge`, qui elle appelle Claude).
5. **Programmes / listes à cocher** — champ `items` (JSON : `[{text, done}]`), modifiable à la fois depuis la page
   (cases à cocher) et par Vanessa (elle les voit, les complète si on le lui demande).
6. **Marquer fait en discutant** — outil `terminer_note` ; si la note a une récurrence, elle est **reprogrammée**
   (prochaine échéance) plutôt que close.
7. **Polish de la page** — recherche (déjà là), + filtre Toutes/En cours/Faites, tri par rappel à venir en premier,
   réglage du rappel (phrase en français avec bouton « Détecter », ou champ date/heure direct), récurrence,
   éditeur de programme, bascule fait/à refaire.

## Ce qui a changé dans le code

- `functions/_shared/frenchDateParser.js` et `functions/_shared/notebookWrites.js` (nouveaux, partagés) :
  logique commune de lecture/écriture d'une note, recopiée par `scripts/syncPersona.mjs` dans `manage-notes`,
  `send-message` et `notebook-reminders`. **Un seul endroit** pour les règles (limites de taille, champs valides) :
  garantit que la page et Vanessa passent par exactement le même code.
- `functions/manage-notes/src/main.js` : actions `complete` et `detect_date` ajoutées ; `create`/`update` acceptent
  désormais `items`, `rappelAt`, `recurrence`, `status`.
- `functions/notebook-reminders/` (nouvelle Function, cron) : envoie le rappel dans la conversation
  utilisateur↔Vanessa (message + notification + push), comme `vanessa-checkin`/`ads-reminders`, mais sans aucun
  appel à Claude.
- `functions/send-message/src/notebookTools.js` (nouveau) : les 3 outils de Vanessa pour le cahier.
- `functions/send-message/src/main.js` : contexte du cahier enrichi (id, statut, rappel de chaque note dans le
  texte donné à Vanessa), classement par pertinence au-delà de 15 notes, et le point d'entrée du function calling
  (borné à un aller-retour).
- `src/features/notes/services/notesService.ts` et `src/pages/NotesPage.tsx` (front) : nouveaux champs exposés
  (rappel, récurrence, programme, statut), détection de date côté page, filtre et tri.

## Installation (une fois, côté Appwrite)

1. `scripts/setupNotebookV2.mjs` — ajoute les attributs `rappelAt`, `recurrence`, `status`, `items`,
   `lastReminderSentAt` + index à la collection de notes **existante** (elle ne la recrée pas) :
   ```
   APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... \
   APPWRITE_DATABASE_ID=... APPWRITE_COLLECTION_USER_NOTES=<id> \
   node scripts/setupNotebookV2.mjs
   ```
   (clé API temporaire, à supprimer ensuite — comme d'habitude.)
2. Créer la nouvelle Function **`notebook-reminders`** dans la Console Appwrite :
   - Racine : `functions/notebook-reminders`, point d'entrée `src/main.js`, runtime Node.
   - Exécution : **aucun accès** (cron seul), planification suggérée `*/15 * * * *`.
   - Variables : `DATABASE_ID`, `COLLECTION_USER_NOTES`, `COLLECTION_CONVERSATIONS`, `COLLECTION_MESSAGES`,
     `COLLECTION_NOTIFICATIONS`, `VANESSA_USER_ID`, `APPWRITE_API_KEY` (scopes documents.read/write + messaging
     si la notification push est utilisée).
3. Rien à changer sur le déploiement existant de `manage-notes` et `send-message` : le code est poussé par `git
   push` comme d'habitude (`npm install` se fait automatiquement au déploiement Appwrite).
4. Redéployer le site (front) pour avoir la page « Mon cahier » mise à jour.

## Tests

```
cd functions/_shared && node --test test/*.test.mjs                               # 28/28
cd functions/manage-notes && node --experimental-test-module-mocks --test test/main.test.mjs   # 16/16
cd functions/notebook-reminders && node --experimental-test-module-mocks --test test/*.test.mjs # 7+7
cd functions/send-message && node --experimental-test-module-mocks --test test/*.test.mjs       # tout, dont notebookTools.test.mjs 9/9
```
(`npm install` nécessaire dans chaque dossier de Function avant de lancer ses tests — `node_modules` n'est jamais commité.)

## Limites connues / choix volontaires

- Pas d'outil de suppression pour Vanessa : seule la page le permet.
- Pas de « heures calmes » sur les rappels du cahier (contrairement aux rappels publicitaires) : volontaire, voir
  point 1.
- Le classement par pertinence (point 4) ne se déclenche qu'au-delà de 15 notes — en dessous, comportement
  identique à l'ancienne version.
- La détection de date est volontairement « prudente » : si elle ne reconnaît rien, elle ne devine pas (renvoie
  `null`/erreur) plutôt que de risquer un mauvais rappel.
