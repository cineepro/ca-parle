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

## Phase 2 — annuaire local (offre R « référence locale »)
Une souscription R devient une **fiche d'annuaire** : c'est une campagne comme les autres (paiement soldé, approbation, dates, fin automatique), avec une catégorie (manger, services, shopping, santé, autre), une ville, un quartier, une adresse, un téléphone, des horaires, une courte présentation et des mots-clés.

Quand quelqu'un demande où manger, où se faire coiffer, où acheter… (`LOCAL_REFERENCES=on`), `send-message` :
1. reconnaît l'intention par mots (sans appel supplémentaire au modèle) ;
2. repère le lieu dans les 4 derniers messages de la personne (ou, à défaut, dans ce que Vanessa sait déjà d'elle) ;
3. choisit jusqu'à 3 fiches : la ville citée filtre, le quartier cité passe devant, le nom d'une entreprise citée par la personne passe devant, puis le partenaire le moins récemment cité ;
4. donne ces fiches à Vanessa avec des règles : 1 ou 2 au maximum, présentées comme **partenaires de Vanessa**, jamais « j'ai goûté », rien d'inventé, et si la zone est inconnue elle demande le quartier.

Garde-fous : un lieu seul ne déclenche rien ; si la personne est dans une ville sans partenaire, rien n'est proposé ; rien en cas de détresse ; rien dans l'expérience d'un connecteur partenaire ; une réponse qui cite un partenaire ne reçoit pas de ligne « PUB : » en plus.
Le compteur de la fiche augmente quand Vanessa **cite réellement** l'entreprise (son nom apparaît dans la réponse).

Mise en service : relancer `node scripts/setupAds.mjs` (champs d'annuaire + index `offer`) **avant** de redéployer `send-message`, puis ajouter `LOCAL_REFERENCES=on` à `send-message` ; `COLLECTION_AD_CAMPAIGNS` y est déjà.
Limites connues : jusqu'à ~1 000 fiches chargées en mémoire (cache 5 min) ; pas encore de géolocalisation GPS (le lieu vient de la conversation) ; pas d'import en masse (une fiche = une campagne à approuver dans la Console).

## Phase 2 — discussion autour du produit
Quand une personne réagit à la « PUB : » qu'elle vient de voir (dans les 3 dernières réponses de Vanessa), ou écrit le nom d'un client en diffusion, Vanessa reçoit la **fiche vérifiée** de ce client (champ « Fiche du client » de la campagne) et peut en discuter.
- Elle s'appuie **uniquement** sur la fiche : prix, horaires, stock ou promo absents → elle le dit et renvoie vers le client (contact seulement s'il figure dans la fiche).
- Transparente : elle confirme qu'il s'agit d'une publicité de partenaire ; si on lui demande pourquoi il y a des pubs, elle explique simplement qu'elles permettent à Vanessa de rester gratuite, sans culpabiliser.
- Jamais d'expérience simulée (« j'ai goûté »), aucune pression ni fausse urgence ; si la personne n'est pas intéressée, elle passe à autre chose.
- Une campagne terminée, suspendue ou retirée n'est plus jamais reprise, même si la pub a été vue peu avant.
- Pas de nouvelle ligne « PUB : » dans une réponse où elle discute déjà d'un client.
- Le compteur « interactions » (Console) augmente quand la personne s'engage vraiment : nom du client, mot-clé, question sur le produit (prix, adresse, livraison…), réaction à la pub — pas pour un simple « merci ». Il est **approximatif** (détection par mots) : à présenter aux clients comme une indication.

Mise en service : relancer `node scripts/setupAds.mjs` (champ `interactions`), redéployer `send-message` et `manage-campaigns`, puis le site. Rien d'autre : la fonction suit `ADS_ENGINE=on`.
Pour que ça serve vraiment, **remplis la « Fiche du client »** de chaque campagne (produits, prix, adresse, contact, conditions) : elle est préremplie depuis la souscription, mais c'est ce que tu y écris que Vanessa peut répéter.

## Phase 3 — rappels Premium (offre N)
**Principe : aucun rappel sans « oui » clair.** Quand une personne s'engage vraiment sur la pub d'un client Premium, le code ajoute une question à la fin de la réponse
(« Tu veux que je te rappelle l'offre de … , ici et par e-mail (2 rappels max) ? Réponds « oui » ou « non ». »). Seul un « oui » net est enregistré ; tout ce qui est ambigu = non. « stop » (ou « arrête », « ne me rappelle plus »…) après une question ou un rappel arrête **tous** les rappels publicitaires de la personne.

- **Cadence** : 1er rappel ≈ 24 h après le « oui », 2e rappel 4 jours plus tard, jamais au-delà de la fin de la campagne, 2 au maximum ; 1 rappel par jour et par personne (toutes campagnes) ; rien entre 20h et 8h (heure du Bénin).
- **Contenu** : écrit par Vanessa au moment de l'envoi à partir de l'échange récent et de la fiche du client ; il se termine par « PUB : … » et par la consigne « stop » (ajoutées par le code). E-mail : objet « Publicité · client », mention ASILLIA/Vanessa, lien « Se désabonner ».
- **Données** : une ligne par personne et par campagne (`ad_interactions`) : identifiants, dates, compteurs, preuve du consentement. **Aucun texte de conversation.** Supprimée 30 jours après la fin de la campagne (cron `ads-lifecycle`).
- **Le client voit des chiffres globaux** (Console → fiche de la campagne Premium) : personnes ayant réagi, ayant accepté, rappels envoyés, réponses. Jamais de nom ni d'e-mail.
- **Arrêt** : « stop » dans la discussion, réglage « Rappels sur les publicités » dans le profil, ou lien dans l'e-mail.
- Textes mis à jour : Confidentialité (nouvel article 5 bis, version 2.1), description de l'offre N, charte (version 1.1). **À faire relire par un juriste béninois.**

### Mise en service (dans cet ordre)
1. `node scripts/setupAdReminders.mjs` (avec `APPWRITE_COLLECTION_USERS=<ID de la collection des utilisateurs>`) : crée `ad_interactions` et le champ `adRemindersOptOut`.
2. Nouvelle Function **`ad-reminder-settings`** (entrypoint `src/main.js`, **Execute access : Any**, car le lien des e-mails doit marcher sans connexion). Variables : `APPWRITE_API_KEY`, `DATABASE_ID`, `COLLECTION_USERS`, `COLLECTION_AD_INTERACTIONS=ad_interactions`, `UNSUB_SECRET` (la même que `send-newsletter`).
3. Nouvelle Function **`ads-reminders`** (entrypoint `src/main.js`, aucun Execute access, **Schedule `*/30 * * * *`**, timeout 60 s). Variables : `APPWRITE_API_KEY`, `DATABASE_ID`, `COLLECTION_AD_CAMPAIGNS`, `COLLECTION_AD_INTERACTIONS`, `COLLECTION_USERS`, `COLLECTION_CONVERSATIONS`, `COLLECTION_MESSAGES`, `COLLECTION_NOTIFICATIONS`, `VANESSA_USER_ID`, `ANTHROPIC_API_KEY` (mêmes valeurs que `vanessa-checkin`). Pour l'e-mail, plus tard : `AD_REMINDER_EMAIL=on`, `RESEND_API_KEY`, `FROM_EMAIL`, `APP_URL`, `UNSUB_SECRET` (mêmes valeurs que `send-newsletter`).
4. `send-message` : ajouter `COLLECTION_AD_INTERACTIONS=ad_interactions`. `ads-lifecycle` : ajouter `COLLECTION_AD_INTERACTIONS=ad_interactions` (purge). `manage-campaigns` : ajouter `COLLECTION_AD_INTERACTIONS=ad_interactions` (chiffres).
5. Front : `VITE_APPWRITE_FUNCTION_AD_REMINDER_SETTINGS=ad-reminder-settings`, puis redéployer le site.
6. **E-mail en dernier** : tester d'abord le lien « Se désabonner » (envoie-toi un rappel de test), puis seulement passer `AD_REMINDER_EMAIL=on`.

### Test conseillé (sans attendre 24 h)
Crée une campagne Premium de test en diffusion, réagis à sa pub (« c'est combien ? ») → la question apparaît ; réponds « oui » → Vanessa confirme. Dans Appwrite, sur la ligne `ad_interactions`, mets `nextReminderAt` à une date passée : au passage suivant du cron (entre 8h et 20h) le rappel arrive. Réponds « stop » : plus aucun rappel, et le réglage du profil apparaît désactivé.

## Rapport pour le client
Console → fiche d'une campagne approuvée → **« Rapport pour le client »** → « Préparer le rapport » : un **PDF** (chiffres clés, publications, réserves) et un **résumé à coller dans WhatsApp**.
- **Contenu selon l'offre** : Standard/Premium → affichages, personnes ayant réagi, publications dans les ragots (vues, réactions, commentaires), et pour Premium les rappels (personnes ayant accepté, rappels envoyés, réponses) ; Référence locale → citations par Vanessa.
- **Chiffres globaux uniquement** : jamais un nom, un e-mail ni un contenu de conversation (engagement de la charte et de la Confidentialité) — un test vérifie qu'aucun identifiant ne peut s'y glisser.
- **Honnête** : « chiffres provisoires » tant que la campagne est en cours, « bilan final » après ; rappel que les affichages/interactions sont des estimations et qu'il n'y a pas de garantie de résultat (obligation de moyens, comme dans la charte).
- Dates calculées à l'heure du Bénin, quel que soit l'appareil du modérateur.
- Rien n'est envoyé automatiquement : l'équipe relit, puis envoie elle-même (WhatsApp, e-mail).
- Mise en service : redéployer `manage-campaigns` (variables `COLLECTION_STORIES` et `COLLECTION_AD_INTERACTIONS` déjà décrites plus haut) et le site. Aucun nouveau champ en base.
- Limite : les compteurs sont cumulés sur la campagne ; il n'y a pas encore de courbe jour par jour.
- ⚠️ L'adresse de contact imprimée en pied de rapport (et dans la charte) vient de `ASILLIA.contactEmail` dans `src/features/subscriptions/config.ts` : remplace-la par l'adresse officielle d'ASILLIA.

## Dates de démarrage (automatiques)
- **Campagne de lancement** : toute souscription créée jusqu'au **20/12/2026 à 23h59** (heure du Bénin) démarre le **28/12/2026**, quelle que soit la date de souscription ou de paiement. La date saisie par le client est ignorée pendant cette période (le formulaire l'annonce au lieu de la demander).
- **Ensuite (fonctionnement normal)** : le client choisit sa date de démarrage dans le formulaire ; elle doit être au plus tôt **3 jours** après la souscription (le temps de régler, valider, préparer) et au plus tard dans 120 jours ; sans choix, le premier jour possible est pris. Aucune campagne ne démarre avant le 28/12/2026.
- La date est **enregistrée sur la souscription** (champ `startDate`) et **reprise automatiquement** à la création de la campagne ; la fin est calculée selon l'offre (30 jours M/N/R, 7 jours M'). Le modérateur peut toujours l'ajuster sur la fiche de la campagne.
- La règle est dans `functions/_shared/campaignDates.js` (constantes `LAUNCH`) : pour une autre campagne de lancement, modifier ce fichier puis `node scripts/syncPersona.mjs`.
- Mise en service : **d'abord** `node scripts/setupSubscriptionStart.mjs` (ajoute le champ), **puis** redéployer `manage-subscriptions`, `manage-campaigns` et le site. (Si l'ordre est inversé, les souscriptions restent possibles : elles sont créées sans le champ et la date est recalculée.)

## Offre R : ajouter les lieux et descriptions des clients
1. Le client souscrit à l'offre R : le formulaire récupère nom, activité, ville, adresse, téléphone, produits/services (sa description), site, réseaux.
2. Console → Campagnes → « Souscriptions à transformer » → « Créer la campagne » (ou « Créer les N campagnes ») : la fiche d'annuaire est préremplie (catégorie devinée d'après l'activité, ville, adresse, téléphone, présentation = produits).
3. Ouvre la fiche et **complète** : catégorie (manger / services / shopping / santé / autre), **ville** (obligatoire), **quartier**, adresse/repère, téléphone, **horaires**, une présentation courte et vraie, des **mots-clés** (ce que les gens tapent pour chercher : poulet, coiffure, pharmacie…) et, si utile, la « Fiche du client » (menu, prix).
4. **Approuver la fiche** (exige : souscription soldée, catégorie, ville, présentation, date de début). Elle est proposée par Vanessa à partir de sa date de début, et retirée toute seule à la fin.
