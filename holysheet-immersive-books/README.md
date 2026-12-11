# Holysheet Immersive Books (V2)

Module FoundryVTT v14 qui transforme **n'importe quel objet** en écrit : un livre à feuilleter, ou une simple note s'il n'a qu'une page. Le joueur l'ouvre depuis son inventaire, et au lieu de la fiche habituelle il voit un lecteur sans cadre qu'il peut redimensionner sans déformer l'écrit.

Fonctionne avec tous les systèmes. Testé en priorité avec HolySheet.

## Installation

Depuis l'écran Setup de Foundry, avec ce manifest :

```text
https://github.com/NathanDigiDev/holysheet-foundry-modules/releases/latest/download/holysheet-immersive-books-module.json
```

> **Version 2 : changement complet.** La V1 transformait des Journaux en livres. La V2 transforme des **objets**. Les livres V1 ne sont pas convertis.

## Côté MJ

1. **Créer un écrit** dans l'onglet Objets, ou **Rendre lisible** (icône livre) dans l'en-tête de n'importe quelle fiche d'objet.
2. L'assistant tient en 2 écrans :
   - **Nom et format** : le nom de l'écrit, et son format : Libre (suit la 1re image), Grimoire 2:3, Carnet de poche 3:4, Atlas 4:3, Codex carré 1:1.
   - **Pages** : glisse toutes les images d'un coup (jpg, png, webp, avif, gif) ou un PDF. Elles sont rangées par nom de fichier (`01`, `02`… `10`), puis réordonnables par glisser-déposer. Une seule page fait une note. À partir de 2 pages, la 1re est la couverture et la dernière la 4e de couverture (désactivable).
3. **Terminer** : l'objet devient lisible. Si son icône était celle par défaut, elle est remplacée par la couverture.

Depuis le lecteur, le MJ a deux boutons de plus : **Configurer** (rouvre l'assistant) et **Fiche classique** (poids, prix, description…). « Retirer le mode lecture » est en bas de l'assistant.

Les images sont envoyées dans `worlds/<monde>/holysheet-books/<idObjet>/`. Un PDF est découpé en une image WebP par page, avec le pdf.js fourni par Foundry.

## Côté joueur

- Clic gauche sur l'objet : le lecteur s'ouvre.
- Au survol : déplacer (barre du titre), fermer, flèches, compteur, poignée de redimensionnement dans le coin bas droit. Chaque joueur retrouve la taille qu'il a choisie.
- Le livre se déplace en le saisissant directement. Flèches du clavier, Page préc./suiv., Début/Fin.
- Écran étroit (moins de 900 px) : un livre passe en page simple.
- Seuls les propriétaires de l'objet (et le MJ) voient le contenu.

## API

```js
const api = game.modules.get("holysheet-immersive-books").api;
api.open(item);            // ouvre le lecteur
api.configure(item);       // ouvre l'assistant (MJ)
api.createWritten();       // crée un objet et ouvre l'assistant
api.isReadable(item);
api.openClassicSheet(item);
```

## Comment ça marche

Le module enregistre une feuille d'objet (`ReadableItemSheet`) pour tous les types d'objets, sans en faire la feuille par défaut. Rendre un objet lisible écrit `flags.core.sheetClass` sur cet objet : Foundry ouvre alors le lecteur partout où le système ouvre la fiche. Les données de l'écrit sont dans `flags.holysheet-immersive-books.readable`.

## Développement

```bash
npm test        # logique pure (scripts/model.mjs)
npm run check   # syntaxe des scripts + JSON
```

## Limites connues

- Retirer une page ou le mode lecture ne supprime pas les fichiers du serveur (Foundry n'offre pas de suppression de fichier côté client).
- Si pdf.js n'est pas trouvé dans Foundry, le module le charge depuis jsDelivr.
