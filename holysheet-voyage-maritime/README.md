# HolySheet Voyage maritime

Module Foundry VTT v14 qui transforme une traversée en jeu de plateau, sur une scène Foundry classique : la carte est le fond de la scène, la grille hexagonale est celle de Foundry, et le navire est un token. La plupart des actions se jouent en RP ; le module ne gère que les dés, les pioches, le vent et la coque.

## Mise en place

1. Activez le module dans votre monde.
2. Créez une scène avec la carte fournie, sans marge : `modules/holysheet-voyage-maritime/assets/carte/mer-de-la-morsure.webp` (8192 × 4608). Grille « Hexagones, rangées impaires », taille 114 conseillée, assez opaque pour être bien visible.
3. Posez le token du navire et donnez-en la propriété aux joueurs. Images fournies dans `modules/holysheet-voyage-maritime/assets/tokens/` : `navire-equipage`, `navire-pirate`, `navire-marchand`, `navire-militaire` et `galere` (`.webp`), de profil (verrouillez la rotation de l’image). Les mêmes vus de dessus, proue vers le bas, finissent par `-dessus`, et sur jeton rond par `-dessus-rond` ; pour l’équipage : `navire-dessus` et `navire-dessus-rond`.
4. Dans la configuration de la scène, onglet Basiques, cochez **Voyage maritime**.

La même mécanique sert pour n'importe quelle scène à grille hexagonale : cochez simplement la case. Décocher met le voyage en pause sans perdre la partie ; « Nouveau voyage » (roue dentée du MJ) remet tout à zéro.

## Déroulement

- Les joueurs connectés jouent à tour de rôle. Le MJ donne le dé avant chaque lancer ; entre deux lancers, aucun joueur ne peut déplacer un token de la scène (le MJ reste libre).
- Le joueur lance 1D6, déplace le navire, puis clique sur « Valider ». Le module ne vérifie ni la distance ni la terre : le MJ arbitre.
- Un D100 caché décide : 1-10 navigation parfaite (le joueur rejoue), 11-90 carte Événement, 91-100 carte Danger des mers. La carte se retourne chez tout le monde avec son nom ; le MJ joue la scène avec son lexique.
- Vent dans le dos : lancer bonus. Vent violent, Courant traître, Rafale furieuse (2D6) : le vent tourne et impose sa direction pour la relance. Grosse tempête : pendant un tour complet, la flèche impose la direction et le vent change entre chaque joueur.
- « Sens du vent » : une flèche dans un rond montre où va le vent. Elle n’apparaît que lorsqu’une carte impose la direction.
- La barre de vie du navire est réglée à la main par le MJ.
- Pioches infinies : une carte revient quand son paquet est vide.

La barre est fixe, en haut au centre de l'écran, et n'apparaît que sur les scènes où « Voyage maritime » est coché. La vergue porte les PV du navire ; la voile, le joueur en cours et un seul gros bouton, celui de l'étape en cours ; les pavillons, les joueurs suivants dans l'ordre, à leur couleur Foundry (le MJ clique dessus pour donner la main).

Le bouton boussole affiche ou masque une boussole détachée, nord en haut, qui se déplace à la souris (double-clic pour la remettre à sa place). Chacun a sa propre disposition, mémorisée dans son navigateur.

Outils du MJ (roue dentée) : joueur suivant, donner la main, ordre de passage, actualiser l'équipage (joueur arrivé en cours de partie), lever le vent imposé, PV max, nouveau voyage.

## Compatibilité

Foundry VTT v14 (vérifié 14.371).
