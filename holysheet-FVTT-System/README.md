# HolySheet

Prototype de systeme Foundry VTT v14 pour un jeu D100 roll-under simple, generique et customisable.

## Prototype 1

- Manifest `system.json` compatible Foundry VTT v14.
- Types d'Actors `character` et `npc`.
- Type d'Item generique `equipment`.
- Parametres monde internes pour modules de fiche, aptitudes, competences communes, categories, monnaies et etats custom.
- Feuilles Actor et Item basiques.
- Jets `1d100` roll-under depuis les aptitudes et competences.


## Version 0.3.0 — ergonomie et lisibilite

Mise a jour sans changement de donnees : une campagne 0.2.x s'ouvre telle quelle.

- **Mode lecture par defaut** : valeurs affichees en clair, clic sur une aptitude ou
  une competence = jet. Le bouton **Modifier** (cadenas) passe la fiche en edition.
  PV actuels, jauges, etats, quantites et monnaies restent modifiables en jeu.
- **Jets** : fenetre de jet avec modificateur ponctuel. Maj+clic = jet direct,
  clic droit = bonus permanent (affiche en badge sur la fiche).
- **Carte de chat** lisible : resultat en grand, couleur selon reussite, critique ou echec.
- **Configuration du monde** sortie des fiches : *Parametres du jeu > Configuration
  HolySheet* (ou menu de l'en-tete d'une fiche pour le MJ). Memes reglages qu'avant.
- Bio et Histoire en texte riche ; onglets avec libelles ; inventaire allege.
- Technique : DialogV2, actions ApplicationV2, plus aucun texte en dur (fr/en),
  CSS sur les jetons `--hs-*`, compteur `schemaVersion` pour les futures migrations.

Avant la mise a jour d'une campagne en cours : **sauvegarder le dossier du monde**.

## Installation

Install from the Foundry setup screen using this system manifest URL:

```text
https://github.com/NathanDigiDev/holysheet-foundry-modules/releases/latest/download/holysheet-system.json
```

## Installation locale

Place ce dossier dans le repertoire `Data/systems/holysheet` de Foundry VTT, puis active le systeme lors de la creation d'un monde.

## Bugs

Please report issues on GitHub:

```text
https://github.com/NathanDigiDev/holysheet-foundry-modules/issues
```

## License

MIT.
