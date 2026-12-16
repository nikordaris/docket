#!/usr/bin/env bash
# Prints this repository's `owner/name`: GITHUB_REPOSITORY in Actions, else parsed from the
# `origin` remote (https, ssh, or a proxy URL ending in /owner/name). Skills use it as
# `R=repos/$(bash scripts/repo.sh)`.
set -euo pipefail

if [ -n "${GITHUB_REPOSITORY:-}" ]; then
  echo "$GITHUB_REPOSITORY"
  exit 0
fi
url="$(git -C "$(dirname "$0")/.." remote get-url origin)"
repo="$(printf '%s' "$url" | sed -E 's#\.git$##; s#/+$##; s#^.*[:/]([^/:]+/[^/:]+)$#\1#')"
if [[ "$repo" != */* ]]; then
  echo "repo.sh: can't read owner/name from origin ($url)" >&2
  exit 1
fi
echo "$repo"
