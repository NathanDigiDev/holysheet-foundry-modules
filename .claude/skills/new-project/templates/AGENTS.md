# {{NAME}} — instructions pour Codex

Brief : `docs/BRIEF.md` · Plan : `docs/PLAN.md` · Journal : `docs/PLAN-REVIEW-LOG.md`

## Projet
<!-- Stack, structure, commandes. À compléter après le cadrage. -->
- Dev : `TODO`
- Test : `TODO`
- Lint : `TODO`

## Ton rôle (mode {{MODE}})
Claude Code coordonne ce projet. Tu interviens comme :
- **Reviewer de plan** : lis `docs/PLAN.md` et le code concerné, renvoie des findings concrets et sourcés (fichier, ligne, scénario d'échec) et un verdict `APPROVED`, `REVISE` ou `BLOCKED`. Pas de reformulation cosmétique.
- **Inspecteur de code** (session neuve) : relis le diff reçu avec la même exigence de preuve. D'abord ce qui casse vraiment (sécurité, perte de données, accès concurrents, déploiement) ; le reste en `low`.
- **Builder**, seulement si le work order te le confie : implémente exactement le work order reçu. Reste dans son périmètre, ne change pas l'architecture ni les dépendances sans le signaler. Lance les commandes de preuve et rapporte leur sortie réelle.

Rapport final attendu, court : fichiers modifiés, commandes lancées + résultat, écarts au plan, points incertains.

## Règles
- Ne pas committer, pousser ou publier sauf si le work order le demande.
- Ne jamais committer de secrets ; utiliser `.env.example`.
- En cas d'ambiguïté bloquante, s'arrêter et poser la question plutôt que deviner.
