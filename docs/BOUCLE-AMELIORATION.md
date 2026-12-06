# Boucle d'amélioration à partir des 👍 👎

Avant : les avis 👍/👎 étaient enregistrés et on pouvait les relire. **Maintenant** ils servent à *mesurer* et à *ne plus refaire les mêmes erreurs*.

## Le parcours
1. Console → **Avis sur les réponses de Vanessa**, onglet **« À revoir »** (réponses 👎) : tu vois la réponse et la question qui la précède.
2. Pour chaque réponse :
   - **« Garder comme test »** : tu précises le type de situation, ce que Vanessa aurait dû faire et les contrôles automatiques à appliquer. La question est **réécrite sans numéro ni e-mail** (et **tu retires toi-même les noms**) ; seule la question est gardée — jamais l'identité de la personne ni sa conversation.
   - **« Écarter »** : tu l'as vue, rien à garder ; elle ne réapparaît plus.
3. Le jeu de tests de style les reprend avec `node scripts/evalVanessa.mjs --judge --db-cases` : **chaque vraie déception devient un test permanent**.
4. En haut de l'écran : **satisfaction sur 7 et 30 jours** (part de 👍 parmi les avis) et nombre de tests gardés, pour voir si Vanessa progresse.

## Mise en service (dans cet ordre)
1. Appliquer le patch, puis créer la collection (clé API temporaire, même procédure que pour les autres scripts) :
   `node scripts/setupFeedbackLoop.mjs`
2. Sur la Function **`list-message-feedback`** (Appwrite), ajouter la variable `COLLECTION_FEEDBACK_REVIEWS=feedback_reviews`.
   (Sans elle, l'écran marche comme avant : liste seule, sans boutons ni statistiques de tests.)
3. `git push` : `list-message-feedback`, `rate-vanessa-message` et le site se redéploient.

## Ce qui a aussi été corrigé
- `rate-vanessa-message` annonçait vérifier que la personne participe à la conversation, mais ne le faisait pas (la clé serveur contourne les permissions). Elle le vérifie maintenant : seul un participant peut noter un message.
- La page **Confidentialité** (article 5 ter, version 2.2) dit désormais que l'équipe peut lire une réponse notée et la question qui la précède, sans le nom, et que les exemples de test sont réécrits. **À faire relire par un juriste béninois.**

## Bonnes pratiques
- Traite les 👎 par petits paquets (une dizaine) : choisis ceux qui montrent un **vrai défaut de Vanessa**, pas une simple opinion.
- Sois précis dans « ce que Vanessa aurait dû faire » : c'est ce que lit le juge.
- Après chaque changement (expressions, texte de personnalité), relance le jeu de tests et compare avec le rapport d'avant (`--compare=`).
