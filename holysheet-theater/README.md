# holysheet-theater

Module FoundryVTT **v14** de la suite HolySheet : des personnages en gros plan posés sur la carte, avec une roue d'expressions, et la météo native pilotée depuis la barre d'outils.

Développement et cadrage : dépôt dédié `HalTorns/holysheet-theater` (brief, prompt maître des expressions).

## Utilisation

1. **Sidebar droite → onglet Théâtre** (MJ, sous Acteurs) : « Ajouter », choisir un acteur, puis « Importer des images » en sélectionnant toutes les images d'un coup (ou en les glissant sur la fenêtre). Les fichiers nommés d'après une expression (`neutral`, `neutre`, `smiling`, `souriant`…) se rangent seuls ; les autres vont dans la réserve, d'où on les glisse dans les bonnes cases (ou clic sur l'image puis clic sur la case). Seule Neutre est obligatoire.
2. **Glisser** un personnage de l'onglet Théâtre sur la carte : il apparaît en Neutre, centré sous la souris. Pour le déplacer ou le redimensionner : **barre de gauche → Théâtre**, puis glisser le personnage, ou tirer la poignée en bas à droite (proportions conservées). Seuls les personnages du module bougent dans ce mode, pas les décors.
3. **Troupes** : dans l'onglet Théâtre, « Ajouter une troupe », un nom, puis cocher les personnages. Glisser l'en-tête de la troupe sur la carte pose tous ses membres côte à côte, centrés sur la souris. On peut déplier une troupe pour voir (et glisser) ses membres un par un.
4. **Survol** : le nom du personnage s'affiche au-dessus de lui.
5. **Clic droit** sur un personnage : roue d'expressions. Le MJ change tout le monde (et peut retirer le personnage au centre de la roue) ; un joueur ne change que les personnages dont il possède l'acteur.
6. **Barre de gauche → Effets de scène** (MJ) : météo native de Foundry (pluie, orage, neige, brouillard…), « Aucune météo » pour arrêter. La barre reste sur cette catégorie après le choix.

Chaque scène garde ses propres personnages (ce sont des tuiles de la scène).

Expressions : Neutre, Souriant, Triste, Énervé, Choqué, Effrayé, Pensif, Endormi.

Réglage du module : hauteur par défaut d'un personnage, en cases (4 par défaut).

## Installation

Dans Foundry (Add-on Modules → Install Module), coller l'URL du manifeste :

```
https://github.com/NathanDigiDev/holysheet-foundry-modules/releases/latest/download/holysheet-theater-module.json
```
