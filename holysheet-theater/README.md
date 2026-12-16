# holysheet-theater

Module FoundryVTT **v14** de la suite HolySheet : des personnages en gros plan posés sur la carte, avec une roue d'expressions, et la météo native pilotée depuis la barre d'outils.

Développement et cadrage : dépôt dédié `HalTorns/holysheet-theater` (brief, prompt maître des expressions).

## Utilisation

1. **Sidebar droite → onglet Théâtre** (MJ, sous Acteurs), trois sous-onglets Acteurs / Éléments / Groupes : « Ajouter » → « Acteur », choisir un acteur, puis « Importer des images » en sélectionnant toutes les images d'un coup (ou en les glissant sur la fenêtre). Les fichiers nommés d'après une expression (`neutral`, `neutre`, `smiling`, `souriant`…) se rangent seuls ; les autres vont dans la réserve, d'où on les glisse dans les bonnes cases (ou clic sur l'image puis clic sur la case). Seule Neutre est obligatoire.
2. **Glisser** un personnage de l'onglet Théâtre sur la carte : il apparaît en Neutre, centré sous la souris. Pour le déplacer ou le redimensionner : **barre de gauche → Théâtre**, puis glisser le personnage, ou tirer la poignée en bas à droite (proportions conservées). Seuls les personnages du module bougent dans ce mode, pas les décors.
3. **Troupes** : sous-onglet Acteurs, « + » à côté de Troupes, un nom, puis cocher les personnages. Glisser l'en-tête de la troupe sur la carte pose tous ses membres côte à côte, centrés sur la souris. On peut déplier une troupe pour voir (et glisser) ses membres un par un.
4. **Survol** : le nom du personnage s'affiche au-dessus de lui.
5. **Clic droit** sur un personnage : roue d'expressions. Le MJ change tout le monde (et peut retirer le personnage au centre de la roue) ; un joueur ne change que les personnages dont il possède l'acteur.
6. **Éléments de scène** (0.3.0) : « Ajouter » → « Élément de scène ». Un nom, la variante de base **Normal**, puis « Ajouter une variante » autant que voulu (porte ouverte, coffre vide…). « Importer des images » en lot : une image dont le nom correspond à une variante (`ouvert.png` ou `coffre-ouvert.png` → « Ouvert ») y est rangée seule, les autres vont dans la réserve, d'où on les attribue. Option : cocher les joueurs autorisés à changer la variante (sinon MJ seul). Glisser l'élément sur la carte le pose en Normal ; **clic droit** = liste des variantes (avec aperçu, défilante). Pas de nom au survol pour un élément.
7. **Groupes de scène** : sous-onglet Groupes, « + », un nom, puis cocher acteurs et éléments. Glisser le groupe pose tout côte à côte.
8. **Devant / derrière** : barre de gauche → Théâtre (mode édition, MJ), **clic droit** sur un acteur ou un élément : Premier plan, Avancer d'un cran, Reculer d'un cran, Arrière-plan. Dans ce mode, la roue et les variantes ne s'ouvrent pas.
9. **Barre de gauche → Effets de scène** (MJ) : météo native de Foundry (pluie, orage, neige, brouillard…), « Aucune météo » pour arrêter. La barre reste sur cette catégorie après le choix.

Chaque scène garde ses propres personnages (ce sont des tuiles de la scène).

Expressions : Neutre, Souriant, Triste, Énervé, Choqué, Effrayé, Pensif, Endormi.

Réglages du module : hauteur par défaut d'un personnage (4 cases) et d'un élément de scène (2 cases).

## Installation

Dans Foundry (Add-on Modules → Install Module), coller l'URL du manifeste :
```
https://github.com/NathanDigiDev/holysheet-foundry-modules/releases/latest/download/holysheet-theater-module.json
```
