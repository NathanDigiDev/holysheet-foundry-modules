---
name: new-project
description: "Démarre un nouveau projet en mode Claudex : crée le dossier et le repo GitHub, propose un boilerplate, recueille le prompt de présentation, mène un interrogatoire de cadrage, puis lance Claudex allégé (Claude planifie et code, Codex relit le plan et inspecte le code). Utiliser pour : nouveau projet, new project, init projet, /new-project."
---

# New Project — mode Claudex

Claude cadre, planifie, arbitre et **code**. Codex apporte un regard indépendant : relecture du plan, puis une inspection du code par lot. Objectif : attraper les vrais défauts (sécurité, données, déploiement) sans payer une boucle complète à chaque tâche. Les règles détaillées sont dans le bloc Claudex de `templates/CLAUDE.md`.

Scripts : `SKILL_DIR/scripts/project.sh` (SKILL_DIR = dossier de ce fichier). Toujours l'appeler avec un chemin absolu.
Racine des projets : `$PROJECTS_ROOT` sinon `/c/Users/KévinGuillas/OneDrive - IP TEK/Documents/ChatGPT/Dev`.

Converser en français. Poser les questions par lots (AskUserQuestion, max 4 par appel), avec une option recommandée en premier.

## Étape 1 — Identité du projet

Si l'utilisateur ne l'a pas déjà donné, demander en un seul lot :
- **Nom** du projet (dériver un slug kebab-case ; le confirmer seulement s'il diffère sensiblement).
- **Repo GitHub** : privé (recommandé) / public / pas de repo.
- **Mode de travail** : Claudex (recommandé : Claude code, Codex relit et inspecte) / Claude seul / Codex seul.

Puis : `bash SKILL_DIR/scripts/project.sh init <slug>` → crée le dossier, `git init`, refuse si le dossier existe déjà et n'est pas vide (dans ce cas demander : reprendre ce dossier ou choisir un autre nom).

## Étape 2 — Boilerplate

Demander s'il faut un boilerplate. Proposer selon le contexte (voir [boilerplates.md](references/boilerplates.md)) : aucun, Vite + React + TS, Next.js, API Node/TS (Hono), Python (uv), ou « autre / repo template GitHub ». Exécuter la commande correspondante **dans le dossier du projet** (mode non interactif). Ne pas encore installer de dépendances lourdes si le cadrage peut changer le choix — dans le doute, différer le boilerplate après l'étape 4 et le dire.

## Étape 3 — Prompt de présentation

Demander à l'utilisateur son **prompt de présentation** : texte libre décrivant le projet (quoi, pour qui, pourquoi). Ne pas proposer d'options, simplement attendre sa réponse en texte libre. L'enregistrer tel quel dans `docs/BRIEF.md` section « Présentation (verbatim) ».

## Étape 4 — Interrogatoire de cadrage

Suivre [cadrage.md](references/cadrage.md). Principes :
- Ne poser que les questions dont la réponse change le résultat ; déduire le reste du prompt et l'annoncer comme hypothèse.
- 2 à 3 lots maximum, chaque question avec une recommandation et l'impact d'une mauvaise supposition.
- Proposer « accepter toutes les recommandations restantes ».

Écrire `docs/BRIEF.md` (présentation verbatim, objectifs, utilisateurs, périmètre MVP, hors-périmètre, contraintes, stack retenue, critères d'acceptation observables, hypothèses, questions ouvertes).

## Étape 5 — Environnement Claudex

`bash SKILL_DIR/scripts/project.sh templates <slug> <mode>` (mode = `claudex` | `claude` | `codex`) copie et personnalise `CLAUDE.md`, `AGENTS.md`, `.gitignore` (sans écraser un fichier existant ; s'il existe, fusionner à la main la section Claudex). Compléter ensuite dans `CLAUDE.md` et `AGENTS.md` la section « Projet » (stack, commandes build/test/lint) à partir du BRIEF et du boilerplate.

## Étape 6 — Publication

`bash SKILL_DIR/scripts/project.sh publish <slug> <private|public|none>` → commit initial et, si demandé, `gh repo create` + push. Si `gh` est absent ou non authentifié, le script s'arrête proprement : expliquer à l'utilisateur la commande à lancer lui-même (`gh auth login`), ne jamais saisir de token à sa place.

## Étape 7 — Lancer la boucle

En mode `claudex` : invoquer le skill `claudex-loop:claudex-loop` avec `builder=claude rounds=3 MAX_INSPECTION_ROUNDS=1 plan=docs/PLAN.md log=docs/PLAN-REVIEW-LOG.md` en partant de `docs/BRIEF.md` (le recon et les exigences sont déjà faits : ne pas re-poser les questions déjà tranchées). Claude écrit le plan, Codex le relit, Claude construit, Codex inspecte une fois par lot. `builder=codex` seulement si l'utilisateur le demande. Ensuite, suivre les règles du bloc Claudex de `CLAUDE.md` : pas de boucle pour les petites tâches, test réel dès qu'un lot tourne.
En mode `claude` ou `codex` : proposer simplement la première tâche du plan.

Demander confirmation avant de lancer le build (le cadrage n'autorise que la planification). Terminer par un récapitulatif : chemin, URL du repo, mode, fichiers créés, prochaine étape.
