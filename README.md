# Carnet

Application web installable (PWA) pour apprendre du vocabulaire sur le long terme.

## Comment ça apprend

- **Dans une session** : un mot réussi du premier coup est terminé. Un mot raté revient 3 cartes plus loin, puis 6 cartes plus loin. Il faut le réussir **2 fois** pour qu'il sorte de la session.
- **Liste des ratés** : chaque mot raté y entre tout de suite. On peut la réviser à part (« Revoir les ratés »). Un mot en sort quand on le réussit du premier coup **2 jours différents**, sans le rater entre-temps.
- **Long terme : algorithme FSRS** (le même que celui d'Anki, via la bibliothèque [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs), incluse dans `js/vendor/`). Pour chaque mot, il calcule une *stabilité* (combien de temps le souvenir tient) et une *difficulté*, à partir de tout ton historique avec ce mot. Il le refait passer le jour où la probabilité de t'en souvenir descend sous la **rétention visée** (90 % par défaut, réglable de 80 à 95 %). Un mot facile s'espace vite (3 j, 2 semaines, 2 mois…), un mot difficile revient plus souvent.
- Un raté revient **dès le lendemain**, quoi que propose FSRS. En mode écrit, une réponse juste mais avec une faute d'accent ou d'article compte comme « difficile », donc le mot s'espace un peu moins.
- Dans la liste des mots, le pourcentage est la mémoire estimée aujourd'hui, et les points montrent la stabilité. Un mot est « acquis » à partir de 3 semaines de stabilité.
- « Apprendre » prend d'abord les mots à réviser aujourd'hui (les ratés en premier), puis complète avec des nouveaux mots.
- Les mots étudiés avec l'ancienne version (boîtes de Leitner) sont convertis automatiquement, sans perdre leur progression.

## Fonctions

- Deux modes : **retourner** la carte (Raté / Je savais) ou **écrire** la réponse. Le mode écrit accepte les fautes d'accents ou d'article, et plusieurs réponses séparées par `/`, `,` ou `;`.
- **Tu as le dernier mot** : après une réponse écrite comptée fausse, « J'avais bon » (touche J) la compte comme juste, si c'était une faute de frappe. « Accepter aussi … pour ce mot » ajoute ta réponse aux réponses acceptées, si c'est un synonyme.
- **Corriger ma réponse** (ou Ctrl/Cmd+Z) annule la dernière réponse, dans les deux modes, par exemple après un mauvais bouton. Elle est retirée de l'historique et de FSRS, et tu peux répondre à nouveau.
- Sens : mot → traduction, traduction → mot, ou mélangé.
- Prononciation (synthèse vocale du navigateur), raccourcis clavier (espace, 1, 2, entrée).
- Import d'une liste copiée depuis Quizlet (tabulation), Excel ou texte (`mot - traduction`).
- Hors ligne, données stockées sur l'appareil, export/import d'une sauvegarde JSON.

## Lancer

Aucune installation : ce sont des fichiers statiques.

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000. Pour l'avoir sur ton téléphone, publie le dépôt avec GitHub Pages (Settings → Pages → branche), ouvre l'adresse sur le téléphone et choisis « Ajouter à l'écran d'accueil ».

## Design

Pas de kit d'interface généré : la carte reprend une fiche bristol (ligne rouge, lignes bleues). Couleurs adaptées de [Radix Colors](https://github.com/radix-ui/colors) (sand, tomato, grass). Polices [Geist](https://github.com/vercel/geist-font) et [Instrument Serif](https://github.com/Instrument/instrument-serif), sous licence OFL, incluses dans `fonts/`.
