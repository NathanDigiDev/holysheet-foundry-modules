# {{NAME}}

Brief : `docs/BRIEF.md` · Plan : `docs/PLAN.md` · Journal de review : `docs/PLAN-REVIEW-LOG.md`

## Projet
<!-- Stack, structure, commandes. À compléter après le cadrage. -->
- Dev : `TODO`
- Test : `TODO`
- Lint : `TODO`

## Mode de travail : {{MODE}}

<!-- claudex:start -->
Claudex allégé : Claude cadre, planifie et **code** ; Codex apporte un **regard indépendant**. But : attraper les vrais défauts sans payer une boucle complète à chaque tâche.

| Rôle | Qui | Outil |
|---|---|---|
| Cadrage, plan, code, commandes de preuve | Claude | session courante |
| Relecture du plan | Codex | `claudex-loop` (lecture seule) |
| Inspection du code (session neuve) | Codex | `claudex-loop` |
| Second avis ponctuel / déblocage | selon `claudex-route` | `claudex-route` |

Codex ne code que sur demande explicite (`builder=codex`, ex. tokens Claude épuisés) : son bac à sable est souvent sans réseau, Claude finit par installer et tester à sa place.

Quand lancer la boucle :
- **Oui** : nouveau projet, ou lot qui touche authentification, données, argent, accès concurrents ou déploiement.
- **Non** : petite fonctionnalité, changement de périmètre, correctif, doc, config. Fait directement, preuves vertes, commit.

Règles :
- Relecture du plan : 3 rounds max. Un changement demandé par l'utilisateur après approbation ne relance pas tout : seul le passage modifié est relu, et seulement s'il touche une zone sensible.
- Inspection du code : **une seule** par lot. Corriger les constats high et medium ; les low sont notés dans le journal, sans nouveau round.
- Si Codex et Claude divergent, Claude tranche et note la décision dans le journal.
- Journal court : verdict, constats retenus, décisions, ce qui n'a pas été vérifié. Les réponses complètes restent hors du dépôt.
- **Test réel tôt** : dès qu'un lot tourne, le lancer pour de vrai (navigateur, jeu, Docker, vraie connexion). Les vrais bugs restants sortent là, pas en relecture.
- Chaque tâche finit par les commandes de preuve vertes avant commit.
<!-- claudex:end -->

## Conventions
- Commits petits et descriptifs ; une fonctionnalité du plan = une branche/PR quand le projet grossit.
- Ne jamais committer de secrets : `.env` est ignoré, documenter les variables dans `.env.example`.
