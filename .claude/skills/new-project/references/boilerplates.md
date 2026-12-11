# Boilerplates

Toutes les commandes s'exécutent dans le dossier du projet (déjà créé, contenant `.git`). Gestionnaire par défaut : `pnpm` (npm disponible aussi).

| Choix | Usage | Commande |
|---|---|---|
| Aucun | — | — |
| Vite + React + TS | SPA, front seul | `pnpm create vite@latest . --template react-ts --no-interactive && pnpm install` |
| Next.js | App full-stack SSR, SEO | `pnpm create next-app@latest . --ts --eslint --tailwind --app --src-dir --import-alias "@/*" --use-pnpm --yes` |
| Astro | Site vitrine / contenu, statique | `pnpm create astro@latest . --template minimal --typescript strict --install --no-git --yes` |
| API Node/TS (Hono) | API seule | `pnpm create hono@latest . --template nodejs --pm pnpm --install` |
| Front + API séparés | SPA Vite/React + API Hono dans un même repo | `pnpm create vite@latest web --template react-ts --no-interactive && pnpm create hono@latest api --template nodejs --pm pnpm --install && pnpm -C web install` |
| Repo template GitHub | Point de départ maison | `gh repo create <slug> --template <owner/repo> --clone` (à faire à la place de `publish`) ou `git clone --depth 1 <url> tmp && cp -r tmp/. . && rm -rf tmp/.git tmp` |

Notes :
- Si un create-* refuse un dossier non vide (à cause de `.git`), générer dans un sous-dossier temporaire puis déplacer le contenu.
- Mettre les commandes dev/build/test/lint réelles dans la section « Projet » de `CLAUDE.md` et `AGENTS.md`.
- Ajouter ici ses propres boilerplates favoris au fil du temps.
