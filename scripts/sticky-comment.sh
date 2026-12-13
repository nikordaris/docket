#!/usr/bin/env bash
# Creates or updates a PR's sticky comment: the one whose body starts with `<!-- <marker> -->`.
# Usage: sticky-comment.sh <pr-number> <marker> <body-file>. Needs GH_TOKEN and GITHUB_REPOSITORY.
set -euo pipefail

pr="$1" marker="$2" body="$3"
id="$(gh api "repos/$GITHUB_REPOSITORY/issues/$pr/comments" --paginate \
  --jq ".[] | select(.body | startswith(\"<!-- $marker -->\")) | .id" | head -n 1)"
if [ -n "$id" ]; then
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$id" -F body=@"$body" >/dev/null
else
  gh pr comment "$pr" --body-file "$body"
fi
