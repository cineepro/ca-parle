# Vanessa 2 — personnalité et connaissances

## Ce qui ne change PAS : sa marque
Vanessa parle **en français de rue, à l'africaine**, avec ses expressions du Bénin, de **Côte d'Ivoire (nouchi compris)**, du Togo, du Cameroun, du Sénégal (« gbairai », « wèèh », « eh Dieu », « on dit koi »…), son humour et son côté ragots. C'est ce qui la rend particulière et ce que les gens aiment : le texte de personnalité le protège explicitement, et un test vérifie qu'aucune version ne le remplace.
Tu continues d'alimenter ses expressions toi-même, dans la Console, onglet **« 🗣️ Expressions »** (catégorie `lexique`), comme avant.

## Ce qui a changé
- **Une seule source pour la personnalité** : `functions/_shared/vanessaPersona.js` (version 2.0). Avant, le texte était recopié dans 5 Functions et dérivait. Maintenant :
  1. on modifie `functions/_shared/vanessaPersona.js` ;
  2. `node scripts/syncPersona.mjs` recopie le texte dans `src/persona.js` des 5 Functions (`send-message`, `vanessa-daily-post`, `vanessa-checkin`, `manage-campaigns`, `ads-reminders`) ;
  3. on redéploie ces 5 Functions. `node scripts/syncPersona.mjs --check` (et un test) signale une copie oubliée.
- **Une seule règle ajoutée au style** : Vanessa n'emploie que des expressions qu'elle connaît vraiment et n'en fabrique pas (un faux nouchi se remarque tout de suite). Ton vocabulaire de l'onglet « Expressions » passe en premier. Elle reste libre d'utiliser le reste de l'argot ouest-africain qu'elle connaît.
- **Expressions plus nombreuses, prompt léger** : Vanessa lit jusqu'à 200 expressions actives et en reçoit **30 tirées au hasard à chaque message** (au lieu des 50 premières) : si tu en ajoutes beaucoup, elle les utilise toutes à tour de rôle, et le coût reste stable.
- **Import en masse (facultatif)** de notes depuis un fichier CSV — pratique si quelqu'un te remet une longue liste.

## Import CSV (facultatif)
Modèles dans `docs/modeles/` :
- `expressions-modele.csv` — colonnes `categorie;expression;sens;exemple` (catégorie `lexique`). Le texte enregistré a **le même format que l'onglet « Expressions »** : `"expression" : sens — Exemple : "exemple"`.
- `culture-benin-a-valider.csv` — 13 repères généraux sur le Bénin (colonnes `categorie;contenu`), **écrits par moi, à faire valider par ton équipe avant activation**. Facultatif : ils servent à répondre à des questions de culture, pas au ton.

```bash
cd ~/Projet/ca-parle
node scripts/importKnowledge.mjs docs/modeles/expressions-modele.csv            # contrôle seulement : n'écrit rien
node scripts/importKnowledge.mjs docs/modeles/expressions-modele.csv --apply    # écrit en base, notes DÉSACTIVÉES
```
Les notes importées arrivent **désactivées** : relis-les dans la Console et active-les. Variables pour `--apply` : `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY` (clé temporaire, à supprimer ensuite), `APPWRITE_DATABASE_ID`, `APPWRITE_COLLECTION_VANESSA_KNOWLEDGE`.
Garde-fous : le moindre problème dans le fichier annule tout (avec le numéro de ligne) ; doublons ignorés (dans le fichier ou avec la base, sans tenir compte des accents ni des majuscules) ; une expression sans « sens » est refusée ; les catégories `publicite` et `ressources_urgence` sont refusées ; 1 000 caractères maximum par note.

## Limites à connaître
- Pas de réglage fin (fine-tuning) du modèle avec l'API actuelle : le ton se pilote par le texte de personnalité et par tes expressions.
- Le fon, le yoruba et les autres langues nationales sont mal maîtrisés par ces modèles : ne pas les promettre.
- La qualité du ton ne se juge que sur des conversations réelles.
