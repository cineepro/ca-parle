# Moteur publicitaire (phase 1) — mise en service

Une **souscription payée** (M, M', N) devient une **campagne** : une ligne de pub, des dates, un statut. Vanessa l'affiche sous ses réponses
pendant la période, puis elle disparaît toute seule. Ajouter un client = créer une campagne ; le retirer = rien à faire (ou « annuler »).

## Ce que fait le code
- `send-message` ajoute lui-même `PUB : …` sous la réponse (le modèle ne s'en occupe plus) :
  une pub au plus toutes les **3 réponses** de Vanessa (`ADS_MIN_GAP_REPLIES`), jamais la même campagne deux fois de suite si une autre existe,
  rotation équitable entre clients, priorité à la campagne dont un mot-clé apparaît dans le message de la personne.
- **Aucune pub** : sujet sensible (même détecteur que les ressources d'urgence), échange vocal, analyse d'image, mode émission, ou si la réponse + la pub dépasseraient 2 000 caractères.
- La campagne n'est diffusée que si elle est **approuvée**, non suspendue, et `début ≤ maintenant ≤ fin`. La fin est vérifiée **à chaque message**.
- `ads-lifecycle` (cron quotidien) : passe les campagnes en « active » / « expiree » et signale celles qui finissent dans 5 jours (table `app_events`).
- `manage-campaigns` (modérateurs) : créer depuis une souscription, éditer, approuver, suspendre, annuler, prolonger.

## Installation (une fois)
1. `node scripts/setupAds.mjs` (mêmes variables que `setupSubscriptions.mjs`) → crée `ad_campaigns`.
2. Créer deux Functions Appwrite (runtime Node, point d'entrée `src/main.js`) :
   - `manage-campaigns` — Execute access : **Users**. Variables : `DATABASE_ID`, `COLLECTION_USERS`, `COLLECTION_AD_CAMPAIGNS=ad_campaigns`, `COLLECTION_SUB_SUBSCRIPTIONS=sub_subscriptions`, `APPWRITE_API_KEY` (scopes databases.read/write).
   - `ads-lifecycle` — Execute access : aucun. Planification : `0 6 * * *`. Variables : `DATABASE_ID`, `COLLECTION_AD_CAMPAIGNS`, `COLLECTION_APP_EVENTS`, `APPWRITE_API_KEY`.
3. Sur `send-message`, ajouter `COLLECTION_AD_CAMPAIGNS=ad_campaigns`, puis (plus tard, voir ci-dessous) `ADS_ENGINE=on`.

## Mise en route sans risque
1. Déployer avec `ADS_ENGINE` absent ou `off` : **rien ne change** (l'ancien mécanisme des notes « publicite » continue).
2. Créer une campagne de test (nom « TEST », ligne de pub neutre), l'approuver, puis passer `ADS_ENGINE=on` et discuter avec Vanessa avec un compte de test :
   la pub doit apparaître au plus toutes les 3 réponses, jamais en cas de sujet sensible.
3. **Désactiver les anciennes notes « publicite »** de la base de connaissances (Console) pour éviter qu'elles ne soient lues par `vanessa-daily-post`,
   qui lit encore toutes les notes actives. Les reprendre comme campagnes.
4. Pour revenir en arrière : `ADS_ENGINE=off`.

## Limites connues de la phase 1
- Les compteurs d'affichages (`impressions`) sont **approximatifs** (lecture puis écriture, sans verrou) : suffisants pour l'équité et un ordre de grandeur, pas pour facturer.
- Un seul `PUB :` par réponse. Pas encore : discussion autour du produit (`factSheet`), rappels de l'offre N, publications drôles, offre R, rapport client.
- Les tests de `functions/send-message/test/{search,load}.test.mjs` demandent `npm install` dans la Function (dépendances Appwrite) ; `ads.test.mjs` n'en a pas besoin.
- Il existe un `functions/send-message/main.js` à la racine, différent de `src/main.js`. Seul `src/main.js` a été modifié : vérifier lequel est réellement déployé.
