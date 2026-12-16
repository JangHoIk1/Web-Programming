#!/bin/sh
# Publishes Wage Desk to GitHub Pages. Run from the site folder, once the public
# repository exists at github.com/JangHoIk1/wage-desk:
#   sh deploy.sh
# It needs no credentials of its own: git and gh here are already signed in to the
# user's GitHub connection.
set -eu
REPO="JangHoIk1/wage-desk"
URL="https://janghoik1.github.io/Web-Programming/wage-desk/"

if [ ! -d .git ]; then
  git init -q
  git symbolic-ref HEAD refs/heads/main
  git remote add origin "https://github.com/${REPO}.git"
fi

git add -A
git -c user.name="HoIk Jang" -c user.email="bluesky2915@gmail.com" \
  commit -q -m "Wage Desk: Korea's 2026 part-time pay rules as an open agentic website" || true

# The repository was created from the web UI, so its first commit may be on main already.
git pull --rebase --autostash origin main >/dev/null 2>&1 || true
git push -u origin main

# GitHub Pages from the repository root, with .nojekyll so .well-known/ is served.
gh api -X POST "repos/${REPO}/pages" \
  -f "source[branch]=main" -f "source[path]=/" >/dev/null 2>&1 \
  || gh api -X PUT "repos/${REPO}/pages" \
       -f "source[branch]=main" -f "source[path]=/" >/dev/null 2>&1 \
  || echo "Pages may already be enabled."

echo "Waiting for the first build…"
i=0
while [ $i -lt 40 ]; do
  status=$(gh api "repos/${REPO}/pages/builds/latest" --jq '.status' 2>/dev/null || echo "pending")
  echo "  build: ${status}"
  [ "$status" = "built" ] && break
  i=$((i + 1))
  sleep 15
done

echo "Checking the published files…"
for path in "" agent-manifest.json wage_desk.network.json links.json agent-mcp.json \
            wage-rules-2026.json .well-known/nsdeploy.json runtime/index.js; do
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 20 "${URL}${path}")
  echo "  ${code}  ${URL}${path}"
done

echo
echo "Network URL for the Devpost form: ${URL}wage_desk"
