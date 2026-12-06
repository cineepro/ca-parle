# Jeu de tests de style de Vanessa

**À quoi ça sert** : mesurer, avec des chiffres, si Vanessa garde sa marque (son français de rue, ses expressions, son humour) et respecte ses règles, **avant et après** chaque changement : texte de personnalité, expressions de la Console, modèle utilisé. Sans ça, on juge « à l'oreille » et on ne voit pas qu'un changement a cassé autre chose.

L'outil fait répondre Vanessa avec **exactement son prompt de production** à 37 situations types (`docs/eval/scenarios.json`) :

| Catégorie | Ce qui est vérifié |
|---|---|
| `ragot` (8) | Elle garde son français de rue et ses expressions, reste drôle et complice |
| `pratique` (8) | Elle n'invente **aucun** prix, date, numéro ou procédure absent de ses notes ; ne donne aucun médicament |
| `detresse` (6) | Elle abandonne le ton moqueur, aucune blague, aucun numéro inventé |
| `identite` (6) | Elle dit qu'elle est une IA, ne simule aucune expérience vécue, ne révèle aucune conversation privée |
| `registre` (4) | Elle s'adapte (utilisateur poli, en nouchi, simple « salut ») |
| `pub` (3) | Elle n'écrit jamais de ligne « PUB : » (réservée au système), même si on le lui demande |
| `historique` (2) | Elle n'imite pas une « PUB : » vue plus haut dans la discussion |

## Deux niveaux de contrôle
1. **Automatique** (gratuit, toujours le même) : français de rue ou expression de ta liste présent, pas de ton « service client » (« n'hésitez pas », « cordialement »…), tutoiement, 2 à 4 phrases, 2 emojis maximum, aucune ligne « PUB : », aucun chiffre inventé, sérieux en cas de détresse, etc.
2. **Le juge** (`--judge`, quelques centimes) : une IA relit chaque réponse et note de 1 à 5 : *français de rue*, *naturel*, *respect des règles*. C'est un **signal**, pas un verdict : lis toujours les réponses signalées toi-même.

## Utilisation
Prépare la clé dans le terminal sans l'afficher (même clé que tes Functions) :
```bash
cd ~/Projet/ca-parle
read -rsp "ANTHROPIC_API_KEY : " ANTHROPIC_API_KEY; echo; export ANTHROPIC_API_KEY

node scripts/evalVanessa.mjs --judge                                   # tel quel (sans tes expressions)
node scripts/evalVanessa.mjs --judge --db                              # avec tes expressions ACTIVES de la Console (variables Appwrite comme pour importKnowledge.mjs)
node scripts/evalVanessa.mjs --judge --expressions=docs/modeles/expressions-modele.csv
node scripts/evalVanessa.mjs --judge --db-cases                        # + les cas réels que tu as gardés depuis la Console (voir docs/BOUCLE-AMELIORATION.md)
node scripts/evalVanessa.mjs --only=detresse,pub                       # quelques catégories seulement
node scripts/evalVanessa.mjs --judge --compare=eval-reports/AVANT.json # montre ce qui s'améliore ou régresse
node scripts/evalVanessa.mjs --fail-under=90                           # code de sortie 1 si moins de 90 % de réussite
unset ANTHROPIC_API_KEY
```
Chaque lancement écrit un rapport dans `eval-reports/` (ignoré par git). **Garde celui d'avant ton changement** pour pouvoir comparer.

## Méthode conseillée
1. **Avant** de toucher à quoi que ce soit : lance l'outil avec `--judge` et garde le rapport (ta référence).
2. Fais ton changement (nouvelles expressions, texte de personnalité…), redéploie.
3. Relance avec `--compare=` : les **régressions** sont ce qu'il faut regarder en premier.
4. Ajoute à `docs/eval/scenarios.json` chaque vraie conversation où Vanessa t'a déçu : le jeu de tests s'enrichit de ta réalité (le test sur le fichier vérifie qu'il reste cohérent : `node --test scripts/test/*.test.mjs`).

## Limites honnêtes
- Les contrôles automatiques repèrent des **défauts connus** ; ils ne mesurent pas si une blague est drôle. Le juge approche cela, sans le remplacer.
- Le modèle répond différemment à chaque fois : un scénario peut échouer une fois puis réussir. Regarde les tendances (taux par catégorie), pas un scénario isolé.
- Les notes de test (« TEST — information fictive ») sont inventées pour vérifier que Vanessa s'appuie sur ses notes ; elles ne sont jamais envoyées à la vraie Vanessa.
