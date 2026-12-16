#!/usr/bin/env bash
# Creates the `status/*` signal labels the Board status workflow listens for (see "Issues and
# board" in CLAUDE.md). Safe to re-run: existing labels are left alone.
#
# Usage: bash scripts/setup-labels.sh      (needs gh auth with write access to the repo)
set -euo pipefail

repo="$(bash "$(dirname "$0")/repo.sh")"

label() {
  if gh api "repos/$repo/labels" -f name="$1" -f color="$2" -f description="$3" >/dev/null 2>&1; then
    echo "created $1"
  else
    echo "exists  $1"
  fi
}

label status/in-progress 0e8a16 'Signal: Board status workflow moves the card to In Progress'
label status/needs-review 0e8a16 'Signal: Board status workflow moves the card to Needs Review'
