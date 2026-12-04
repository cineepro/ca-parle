# Moteur publicitaire (phase 1) — mise en service

Une **souscription payée** (M, M', N) devient une **campagne** : une ligne de pub, des dates, un statut. Vanessa l'affiche sous ses réponses
pendant la période, puis elle disparaît toute seule. Ajouter un client = créer une campagne ; le retirer = rien à faire (ou « annuler »).

## Ce que fait le code
- `send-message` ajoute lui-même `PUB : …` sous la réponse (le modèle ne s'en occupe plus) :
  une pub au plus toutes les **3 réponses** de Vanessa (`ADS_MIN_GAP_REPLIES`), jamais la même campagne deux fois de suite si une autre existe,
  rotation équitable entre clients, priorité à la campagne dont un mot-clé apparaît dans le message de la personne.
- Le modèle n'écrit **jamais** de pub : toute ligne « PUB : » qu'il inventerait ou imiterait est retirée, et l'historique qu'il relit n'en contient plus.
- **Connecteurs partenaires** : si un connecteur partenaire est actif et qu'il a ses propres notes « publicite », c'est son mécanisme historique qui s'applique (contrat du partenaire) et le moteur de campagnes s'efface pour ce message.
- **Aucune pub** : sujet sensible (même détecteur que les ressources d'urgence), échange vocal, analyse d'image, mode émission, ou si la réponse + la pub dépasseraient 2 000 caractères.
- La campagne n'est diffusée que si elle est **approuvée**, non suspendue, et `début ≤ maintenant ≤ fin`. La fin est vérifiée **à chaque message**.
- `ads-lifecycle` (cron quotidien) : passe les campagnes en « active » / « expiree » et signale celles qui finissent dans 5 jours (table `app_events`).
- `manage-campaigns` (modérateurs) : créer depuis une souscription, éditer, approuver, suspendre, annuler, prolonger.

## Installation (une fois)
1. `node scripts/setupAds.mjs` (mêmes variables que `setupSubscriptions.mjs`) → crée `ad_campaigns`.
2. Créer deux Functions Appwrite (runtime Node, point d'entrée `src/main.js`) :
   - `manage-campaigns` — Execute access : **Users**. Variables : `DATABASE_ID`, `COLLECTION_USERS`, `COLLECTION_AD_CAMPAIGNS=ad_campaigns`, `COLLECTION_SUB_SUBSCRIPTIONS=sub_subscriptions`, `APPWRITE_API_KEY` (scopes documents.read/write).
   - `ads-lifecycle` — Execute access : aucun. Planification : `0 6 * * *`. Variables : `DATABASE_ID`, `COLLECTION_AD_CAMPAIGNS`, `COLLECTION_APP_EVENTS`, `APPWRITE_API_KEY`.
3. Sur `send-message`, ajouter `COLLECTION_AD_CAMPAIGNS=ad_campaigns`, puis (plus tard, voir ci-dessous) `ADS_ENGINE=on`.

## Mise en route sans risque
1. Déployer avec `ADS_ENGINE` absent ou `off` : **rien ne change** (l'ancien mécanisme des notes « publicite » continue).
2. Créer une campagne de test (nom « TEST », ligne de pub neutre), l'approuver, puis passer `ADS_ENGINE=on` et discuter avec Vanessa avec un compte de test :
   la pub doit apparaître au plus toutes les 3 réponses, jamais en cas de sujet sensible.
3. Avec `ADS_ENGINE=on`, les anciennes notes « publicite » **générales** (sans connecteur) ne sont plus lues dans le chat. Reprends chacune comme une
   campagne, puis désactive la note. (`vanessa-daily-post` ignore désormais toutes les notes « publicite », quel que soit le réglage.)
4. Pour revenir en arrière : `ADS_ENGINE=off`.

## Limites connues de la phase 1
- Les compteurs d'affichages (`impressions`) sont **approximatifs** (lecture puis écriture, sans verrou) : suffisants pour l'équité et un ordre de grandeur, pas pour facturer.
- Un seul `PUB :` par réponse. Pas encore : discussion autour du produit (`factSheet`), rappels de l'offre N, publications drôles, offre R, rapport client.
- Lancer les tests : `cd functions/send-message && node --experimental-test-module-mocks --test test/*.test.mjs` (le drapeau est nécessaire pour `search` et `load`).
- Il existe un `functions/send-message/main.js` à la racine, différent de `src/main.js`. Seul `src/main.js` a été modifié : vérifier lequel est réellement déployé.

## Écran Console
Console → Communication → **Campagnes** (Function `manage-campaigns`, variable front `VITE_APPWRITE_FUNCTION_MANAGE_CAMPAIGNS=manage-campaigns`).
Parcours : souscription payée → « Souscriptions à transformer » → écrire la ligne de pub → **Approuver**. La campagne s'allume à sa date de début et s'éteint à sa date de fin.

## Phase 2 — publications sponsorisées (espace ragots)
Pour chaque campagne approuvée et en diffusion : Vanessa rédige un brouillon drôle à partir de la fiche du client, l'équipe relit/corrige, puis publie.
- Rien ne part sans validation humaine. Le brouillon n'utilise que les faits de la fiche (pas de prix ni promo inventés, jamais « j'ai goûté »).
- La publication est signalée **deux fois** : badge « Sponsorisé · client » sur l'histoire, et mention « Publication sponsorisée · client » ajoutée au texte par le code (elle suit les partages).
- Jamais épinglée, aucune notification envoyée à tous les utilisateurs.
- Quota par offre dans `functions/manage-campaigns/src/logic.js` → `POSTS_ALLOWED` (M : 4, M' : 1, N : 8 — **valeurs par défaut à fixer**), modifiable campagne par campagne ; 12 h minimum entre deux publications.
- À la fin du contrat (cron), à l'annulation ou au retrait d'une campagne, ses publications passent en « masquées ».

Mise en service : (1) relancer `node scripts/setupAds.mjs` (ajoute les champs de publication) ; (2) `node scripts/setupSponsoredStories.mjs` avec `APPWRITE_COLLECTION_STORIES` (ajoute `isSponsored`, `campaignId`, `sponsorName` aux histoires) ;
(3) variables : `manage-campaigns` → `ANTHROPIC_API_KEY`, `COLLECTION_STORIES`, `VANESSA_USER_ID` (et facultatif `VANESSA_MODEL`) ; `ads-lifecycle` → `COLLECTION_STORIES` ; (4) redéployer les deux Functions et le site.
