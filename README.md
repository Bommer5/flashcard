# Carnet

Application web installable (PWA) pour apprendre du vocabulaire sur le long terme.

## Comment ça apprend

- **Dans une session** : un mot réussi du premier coup est terminé. Un mot raté revient 3 cartes plus loin, puis 6 cartes plus loin. Il faut le réussir **2 fois** pour qu'il sorte de la session.
- **Liste des ratés** : chaque mot raté y entre tout de suite. On peut la réviser à part (« Revoir les ratés »). Un mot en sort quand on le réussit du premier coup **2 sessions de suite**.
- **Long terme** (boîtes de Leitner) : un mot réussi revient dans 1, 2, 4, 7, 15, 30, 60 puis 120 jours. À partir de 15 jours, il est « acquis ». Un raté le renvoie au début (demain).
- « Apprendre » prend d'abord les mots à réviser aujourd'hui (les ratés en premier), puis complète avec des nouveaux mots.

## Fonctions

- Deux modes : **retourner** la carte (Raté / Je savais) ou **écrire** la réponse. Le mode écrit accepte les fautes d'accents ou d'article, propose « J'avais bon » pour une faute de frappe, et accepte plusieurs réponses séparées par `/`, `,` ou `;`.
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
