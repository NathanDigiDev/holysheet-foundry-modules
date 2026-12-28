# holysheet-campagne

Module FoundryVTT **v14** de la suite HolySheet : le MJ importe dans son monde les fiches préparées dans l'application Windows HolySheet Campagne. Demande le système HolySheet.

Développement : dépôt privé `HalTorns/holysheet-campagne`, avec l'application. Ne pas modifier le module ici.

## Utilisation

1. Dans l'application, cocher « À synchroniser avec Foundry » en bas des fiches voulues.
2. Dans Foundry (MJ), ouvrir les paramètres du module et cliquer sur « Importer ». La première fois, recopier le code affiché par le bouton « Foundry » de l'application.
3. Cocher les éléments, puis les importer.

La liaison directe demande que l'application soit ouverte sur le même PC que le navigateur. Sinon, utiliser « Exporter un fichier » dans l'application.

| Fiche | Dans Foundry |
| --- | --- |
| Personnage, Personnage avancé | Acteur PNJ |
| Objet | Objet |
| Lieu, Élément d'histoire, Quête | Journal |

Un élément déjà importé est mis à jour, après copie de la version actuelle sous le nom « …_old ». Les blocs dont le titre contient « MJ » et la liste des liens deviennent des blocs secrets.

## Installation

Dans Foundry (Add-on Modules → Install Module), coller l'URL du manifeste :
```
https://github.com/NathanDigiDev/holysheet-foundry-modules/releases/latest/download/holysheet-campagne-module.json
```
