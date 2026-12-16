#!/usr/bin/env bash
# Sets an issue's Status on the project board (PROJECT_* in scripts/repo-config.sh), adding the
# issue to the board if it isn't there yet.
#
# Usage: board-status.sh <issue-number> <status>     e.g. board-status.sh 12 needs-review
#
# <status> matches a Status option by name, case-insensitively, with spaces as hyphens
# ("needs-review" -> "Needs Review"). Used by .github/workflows/board-status.yml, which runs it
# when a `status/<status>` label is added, and usable directly from a local session.
#
# Needs GH_TOKEN with the `project` scope: GITHUB_TOKEN can't write to a user-owned board, and
# cloud sessions can't reach the board at all (they add the label instead).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=repo-config.sh
. "$here/repo-config.sh"
if [ -z "${PROJECT_OWNER:-}" ] || [ -z "${PROJECT_NUMBER:-}" ]; then
  echo "No project board configured (PROJECT_OWNER / PROJECT_NUMBER in scripts/repo-config.sh)." >&2
  exit 1
fi
REPO="$(bash "$here/repo.sh")"
PROJECT="/${PROJECT_OWNER_TYPE:-users}/$PROJECT_OWNER/projectsV2/$PROJECT_NUMBER"
number="${1:?usage: board-status.sh <issue-number> <status>}"
want="${2:?usage: board-status.sh <issue-number> <status>}"

field="$(gh api "$PROJECT/fields" --jq '.[] | select(.name == "Status")')"
field_id="$(jq -r .id <<<"$field")"
option="$(jq -r --arg want "$want" \
  '.options[] | select((.name.raw // .name) | ascii_downcase | gsub(" "; "-") == $want) | .id' \
  <<<"$field")"
if [ -z "$option" ]; then
  echo "No Status option matches '$want'. Options: $(jq -r '[.options[] | (.name.raw // .name)] | join(", ")' <<<"$field")" >&2
  exit 1
fi

# Adding an issue that's already on the board fails ("Content already exists"), so add first
# and fall back to a lookup. The item list can lag a few seconds behind an add.
issue_id="$(gh api "repos/$REPO/issues/$number" --jq .id)"
item="$(gh api -X POST "$PROJECT/items" -f type=Issue -F id="$issue_id" --jq .id 2>/dev/null || true)"
# On failure gh prints GitHub's error JSON to stdout; only a numeric ID means the add worked.
[[ "$item" =~ ^[0-9]+$ ]] || item=""
for _ in 1 2 3 4 5 6; do
  [ -n "$item" ] && break
  item="$(gh api "$PROJECT/items?per_page=100" --paginate \
    --jq ".[] | select(.content.number == $number) | .id" | head -n 1)"
  [ -n "$item" ] || sleep 5
done
if [ -z "$item" ]; then
  echo "Issue #$number isn't on the board and couldn't be added." >&2
  exit 1
fi

printf '{"fields":[{"id":%s,"value":"%s"}]}' "$field_id" "$option" |
  gh api -X PATCH "$PROJECT/items/$item" --input - >/dev/null
echo "Issue #$number: Status -> $want"
