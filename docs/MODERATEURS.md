# Droits des modérateurs sur les souscriptions et les campagnes

Un **modérateur** est un utilisateur dont le document `users` a `isModerator = true` (posé directement dans Appwrite — aucune Function ne permet de s'attribuer ce droit). Un modérateur **banni** perd tous ces droits. Il n'y a **pas de niveaux** : tous les modérateurs ont les mêmes droits, y compris sur l'argent des commissions. Toutes les vérifications se font **côté serveur** (contourner l'écran ne sert à rien).

## Souscriptions (Console → Souscriptions)
**Ils peuvent :**
- voir toutes les souscriptions (les brouillons sur demande), avec les totaux : encaissé, reste à payer, commissions dues / en attente / payées ;
- ouvrir la fiche complète d'un client : contact, ville, **NPI et IFU**, produits, messages, paiements, représentant — la fiche est re-synchronisée avec FedaPay à l'ouverture ;
- récupérer le **lien de suivi** privé du client ;
- changer l'état de la **charte** (à signer / signée par le client / complète) ;
- noter une **note interne** (1 000 caractères) ;
- **annuler** ou **réactiver** une souscription (le statut réel est alors recalculé d'après les paiements confirmés) ;
- passer une **commission** de « acquise » à « payée » (et inversement), seulement si la souscription est soldée et qu'elle a une commission ;
- voir les **commerciaux** (leurs clients, leurs commissions) et marquer **payées toutes** les commissions acquises d'un commercial en une action.

**Ils ne peuvent pas :**
- modifier le prix, l'offre, les informations du client, ni le montant d'une commission ;
- marquer un paiement comme reçu : un paiement n'est « reçu » que si FedaPay le confirme (jamais sur la foi du navigateur ni d'un simple appel) ;
- rembourser ni retirer de l'argent (FedaPay n'est utilisé qu'en encaissement) ;
- supprimer une souscription (seulement l'annuler) ;
- s'attribuer le statut de modérateur.

Les actions « payer les commissions » ne déclenchent **aucun virement** : elles enregistrent seulement que tu les as payées.

## Campagnes (Console → Campagnes)
Créer une campagne depuis une souscription, modifier la ligne de pub / la fiche du client / les mots-clés / la date de début, **approuver** (exige une souscription soldée), suspendre, reprendre, retirer, annuler, **prolonger** (+7 / +30 jours), générer et **publier** une publication sponsorisée, préparer le **rapport** client. Modifier le texte d'une campagne déjà approuvée la remet en brouillon (nouvelle approbation).

## Avis sur les réponses de Vanessa
Relire les réponses 👍/👎 avec la question qui précède (sans nom), les écarter ou les garder comme tests.

## À garder en tête
- Les fiches contiennent des **données personnelles et fiscales** (NPI, IFU, téléphone) : n'accorde le statut de modérateur qu'à des personnes de confiance et retire-le quand elles partent.
- Les actions sensibles ne laissent pas de journal détaillé « qui a fait quoi » dans l'application (seuls les journaux d'exécution Appwrite le montrent). Si tu veux un historique des actions de modération, c'est une amélioration à prévoir.
