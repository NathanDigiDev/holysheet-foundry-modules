# Holysheet Player Journal (V2)

Module FoundryVTT v14 : un **journal de groupe façon RPG**, dans une fenêtre qu'on garde ouverte pendant la partie. Il remplace fonctionnellement l'ancien Quest System, sans l'écraser (nouvel ID).

Tout est **manuel** et écrit à plusieurs : joueurs comme MJ créent des quêtes, cochent les tâches et complètent le journal. Fonctionne avec n'importe quel système.

## Installation

Depuis l'écran de configuration de Foundry, **Installer un module** puis coller l'URL du manifeste :

```text
https://github.com/NathanDigiDev/holysheet-foundry-modules/releases/latest/download/holysheet-player-journal-module.json
```

## Utilisation

- **Bouton flottant** (icône de livre) : un clic ouvre ou ferme le journal. On le glisse où on veut, sa position est mémorisée.
- **Onglet Quêtes** : une quête = un titre, un statut (En cours, En attente, Terminée, Échouée), une description et une liste de tâches à cocher, chacune avec ses détails. Les quêtes terminées et échouées sont repliées en bas de la liste.
- **Onglet Journal** : des entrées libres rangées dans des catégories qu'on invente en tapant (PNJ, Lieux, Lore…).
- **Étoile** : suivre une quête dans le **tracker**, en haut à gauche à droite des boutons de Foundry. Il est translucide hors survol et se replie d'un clic. Il peut être coupé dans les réglages du module.
- **Visibilité** : par défaut, tous les joueurs voient et modifient. En **Privée**, seul le créateur voit, puis il coche les joueurs avec qui partager. Seul le créateur (et le MJ) change la visibilité.
- **Supprimer** : un joueur termine une quête ou archive une entrée. Seul le MJ supprime définitivement.
- **MJ** : même fenêtre, il voit tout, et « Voir comme » filtre ce que voit un joueur.

## Prérequis

Les joueurs ont besoin du droit natif **« Créer des journaux »**. À la première connexion, le module propose au MJ de l'activer pour le rôle Joueur.

## Fonctionnement technique

- Chaque quête ou entrée est un **JournalEntry natif** rangé dans le dossier « Player Journal », masqué de l'onglet Journal de Foundry. Les joueurs peuvent donc écrire **sans MJ connecté**.
- Les données du module sont dans `flags.holysheet-player-journal` : `kind`, `creator`, `visibility`, `status`, `description`, `tasks` (objet indexé par id, pour que deux joueurs cochent en même temps sans s'écraser), `category`, `content`, `archived`.
- La visibilité est traduite en propriété native (`ownership`). Si Foundry refuse ce changement à un joueur, le MJ l'applique dès qu'il se connecte.
- Quêtes suivies : flag `followed` de l'utilisateur. Position du bouton et tracker replié : réglages `client`.

## API

```js
const api = game.modules.get("holysheet-player-journal").api;
api.open();                         // ouvre la fenêtre
api.toggle();                       // ouvre ou ferme
await api.createQuest("Le médaillon perdu");
await api.createEntry("Aldric le forgeron", "PNJ");
api.quests();                       // quêtes visibles par l'utilisateur
```

## Développement

```bash
npm test        # logique pure (model.mjs)
npm run check   # syntaxe des scripts + JSON
```
