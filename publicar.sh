#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
REMOTE_URL="$(git remote get-url origin)"
npm run build
touch dist/.nojekyll

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

cp -r dist/. "$TMP_DIR"/
cd "$TMP_DIR"
git init -b gh-pages >/dev/null
git add -A
git commit -m "Deploy ShiftLog to GitHub Pages ($(date '+%Y-%m-%d %H:%M'))" >/dev/null
git push --force "$REMOTE_URL" gh-pages

echo "OK: ShiftLog publicado en GitHub Pages (https://dano913.github.io/shiftlog/)"
