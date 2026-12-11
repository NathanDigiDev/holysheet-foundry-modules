#!/usr/bin/env bash
# Helper du skill new-project.
#   project.sh init <slug>
#   project.sh templates <slug> <claudex|claude|codex>
#   project.sh publish <slug> <private|public|none>
set -euo pipefail

ROOT="${PROJECTS_ROOT:-/c/Users/KévinGuillas/OneDrive - IP TEK/Documents/ChatGPT/Dev}"
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TPL="$SKILL_DIR/templates"

die() { echo "ERREUR: $*" >&2; exit 1; }

cmd="${1:-}"; slug="${2:-}"
[[ -n "$cmd" && -n "$slug" ]] || die "usage: project.sh <init|templates|publish> <slug> [arg]"
[[ "$slug" =~ ^[a-z0-9][a-z0-9._-]*$ ]] || die "slug invalide: $slug (kebab-case attendu)"
dir="$ROOT/$slug"

case "$cmd" in
  init)
    if [[ -e "$dir" ]] && [[ -n "$(ls -A "$dir" 2>/dev/null)" ]]; then
      die "$dir existe déjà et n'est pas vide"
    fi
    mkdir -p "$dir/docs"
    git -C "$dir" init -q -b main
    echo "OK dossier: $dir"
    ;;

  templates)
    mode="${3:-claudex}"
    [[ "$mode" =~ ^(claudex|claude|codex)$ ]] || die "mode invalide: $mode"
    [[ -d "$dir" ]] || die "$dir n'existe pas (lancer init d'abord)"
    name="$slug"
    copy() { # src dst
      if [[ -e "$dir/$2" ]]; then
        echo "EXISTE (à fusionner à la main): $2"
      else
        sed -e "s/{{NAME}}/$name/g" -e "s/{{MODE}}/$mode/g" "$TPL/$1" > "$dir/$2"
        echo "OK $2"
      fi
    }
    copy CLAUDE.md CLAUDE.md
    copy AGENTS.md AGENTS.md
    if [[ -e "$dir/.gitignore" ]]; then
      # Ajoute seulement les lignes manquantes
      while IFS= read -r line; do
        grep -qxF -- "$line" "$dir/.gitignore" || echo "$line" >> "$dir/.gitignore"
      done < "$TPL/gitignore"
      echo "OK .gitignore (complété)"
    else
      cp "$TPL/gitignore" "$dir/.gitignore"; echo "OK .gitignore"
    fi
    # Mode non-claudex : retirer le bloc Claudex de CLAUDE.md
    if [[ "$mode" != "claudex" ]]; then
      sed -i '/<!-- claudex:start -->/,/<!-- claudex:end -->/d' "$dir/CLAUDE.md"
    fi
    ;;

  publish)
    vis="${3:-private}"
    [[ "$vis" =~ ^(private|public|none)$ ]] || die "visibilité invalide: $vis"
    [[ -d "$dir/.git" ]] || die "$dir n'est pas un repo git"
    cd "$dir"
    git add -A
    if git rev-parse -q --verify HEAD >/dev/null; then
      git diff --cached --quiet || git commit -qm "chore: mise à jour du scaffold"
    else
      git commit -qm "chore: initialisation du projet $slug"
    fi
    echo "OK commit: $(git log --oneline -1)"
    [[ "$vis" == "none" ]] && { echo "Pas de repo GitHub demandé."; exit 0; }
    command -v gh >/dev/null || die "gh (GitHub CLI) non installé — installer gh puis relancer: project.sh publish $slug $vis"
    gh auth status >/dev/null 2>&1 || die "gh non authentifié — l'utilisateur doit lancer: gh auth login"
    if git remote get-url origin >/dev/null 2>&1; then
      git push -u origin main
    else
      gh repo create "$slug" "--$vis" --source . --remote origin --push
    fi
    echo "OK repo: $(gh repo view --json url -q .url)"
    ;;

  *) die "commande inconnue: $cmd" ;;
esac
