#!/bin/bash
# Builds Docket from the latest `main` and installs it: `npm run install-app`. After that the app
# updates itself (src-tauri/src/update.rs).
#
# It builds in its own checkout, never in the one you run it from, so your branches and edits don't
# matter. The clone is over https because an app opened from Finder may not have your ssh agent.
#
# To try it without touching the installed app, set where it clones from, where it builds and what
# it installs: DOCKET_INSTALL_REPO, DOCKET_INSTALL_CHECKOUT, DOCKET_INSTALL_APP.
set -euo pipefail

repo="${DOCKET_INSTALL_REPO:-https://github.com/nikordaris/docket.git}"
checkout="${DOCKET_INSTALL_CHECKOUT:-$HOME/Library/Application Support/dev.docket.app/source}"
app="${DOCKET_INSTALL_APP:-/Applications/Docket.app}"

if [ ! -d "$checkout/.git" ]; then
  mkdir -p "$(dirname "$checkout")"
  git clone --branch main "$repo" "$checkout"
fi
cd "$checkout"
git fetch origin main
git checkout --quiet --force --detach origin/main
bash scripts/build-app.sh "$app"
echo "Installed $app. If Docket is open, quit it and open it again."
