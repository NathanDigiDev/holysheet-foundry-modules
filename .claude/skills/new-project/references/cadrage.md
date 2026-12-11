# Interrogatoire de cadrage

Partir du prompt de présentation. Pour chaque thème : si la réponse est déductible, l'écrire comme hypothèse ; sinon poser la question avec une recommandation.

## Lot 1 — Produit (le « quoi »)
- Problème résolu et utilisateur cible principal.
- Le **MVP** : les 3 à 5 fonctionnalités sans lesquelles le projet n'a pas de valeur.
- Ce qui est explicitement **hors périmètre** pour la v1.
- Critère de succès observable (« je saurai que c'est réussi quand… »).

## Lot 2 — Technique (le « comment »)
- Type d'app web : site vitrine/contenu, SPA, app full-stack (SSR), API seule, extension navigateur…
- Rendu : statique, SPA, SSR/hybride ; SEO nécessaire ?
- Stack imposée ou libre (recommander selon le boilerplate choisi) ; front et API dans le même repo ou séparés.
- Données : persistance ? (SQLite / Postgres / fichiers / aucune), ORM (Drizzle / Prisma), auth ? multi-utilisateur ?
- Intégrations externes (APIs, LLM, paiement) et secrets nécessaires.
- Cibles : desktop / mobile (responsive), navigateurs à supporter, accessibilité.
- Hébergement / déploiement visé (local, Docker, Vercel, Netlify, Cloudflare, VPS…).

## Lot 3 — Contraintes et façon de travailler
- Échéance ou niveau d'ambition (prototype jetable / produit durable).
- Qualité attendue : tests (unitaires, e2e), CI GitHub Actions, lint strict.
- Préférences UI/design, langue de l'interface.
- Budget tokens : rounds de relecture du plan (défaut 3), Claude builder (défaut) ou Codex builder si les tokens Claude manquent.

## Sortie
`docs/BRIEF.md` :

```markdown
# <Nom> — Brief
## Présentation (verbatim)
## Objectif et critère de succès
## Utilisateurs
## Périmètre MVP
## Hors périmètre
## Stack et architecture
## Données, intégrations, secrets
## Contraintes (délai, qualité, déploiement)
## Critères d'acceptation (observables, vérifiables par commande)
## Hypothèses (déduites, non confirmées)
## Questions ouvertes
```
