#!/bin/bash
# Builds the checkout this script is in and puts the app at <dest.app>:
#
#   scripts/build-app.sh <dest.app>
#
# Run by scripts/install-app.sh and by the app's updater (src-tauri/src/update.rs), which always run
# the new commit's copy. An older app runs this script, so keep the argument and the `==> ` lines
# (the steps the app shows) working.
#
# The build records its commit and checkout, which is what turns the updater on.
set -euo pipefail

dest="$1"
cd "$(dirname "$0")/.."
# rustup from Homebrew is keg-only.
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
DOCKET_BUILD_COMMIT="$(git rev-parse HEAD)"
DOCKET_BUILD_CHECKOUT="$PWD"
export DOCKET_BUILD_COMMIT DOCKET_BUILD_CHECKOUT

echo "==> Installing packages"
npm ci --no-audit --no-fund
echo "==> Building the app"
npm run tauri build -- --bundles app
echo "==> Replacing the app"
bash scripts/swap-app.sh src-tauri/target/release/bundle/macos/Docket.app "$dest"
