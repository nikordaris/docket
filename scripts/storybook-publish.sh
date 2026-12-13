#!/usr/bin/env bash
# Publishes to the `storybook` branch, which GitHub Pages serves (https://nikordaris.github.io/docket/).
#
# Usage: storybook-publish.sh --root <dir>       replace the site root (main's Storybooks and
#                                                shot baseline), keeping every pr-*/ directory
#        storybook-publish.sh --pr <N> <dir>     replace pr-<N>/ with <dir>
#        storybook-publish.sh --remove-pr <N>    delete pr-<N>/
#
# The branch is always a single orphan commit: each publish fetches the current tip, changes
# one part of it, and force-pushes a fresh commit, so the branch never accumulates history.
# The push uses a lease on the fetched tip and retries if another run published first.
# Needs GH_TOKEN (contents: write) and GITHUB_REPOSITORY, unless STORYBOOK_REMOTE is set.
set -euo pipefail

BRANCH=storybook
mode="${1:-}"
case "$mode" in
  --root) src="${2:?usage}"; target="" ;;
  --pr) pr="${2:?usage}"; src="${3:?usage}"; target="pr-$pr" ;;
  --remove-pr) pr="${2:?usage}"; src=""; target="pr-$pr" ;;
  *)
    echo "usage: $(basename "$0") --root <dir> | --pr <N> <dir> | --remove-pr <N>" >&2
    exit 1
    ;;
esac
[ -z "$src" ] || src="$(cd "$src" && pwd)"

# STORYBOOK_REMOTE overrides the destination (e.g. a local bare repo for testing).
remote="${STORYBOOK_REMOTE:-https://x-access-token:${GH_TOKEN:?GH_TOKEN is required}@github.com/${GITHUB_REPOSITORY:?}.git}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

for attempt in 1 2 3; do
  rm -rf "$work" && mkdir -p "$work" && cd "$work"
  git init -q
  git config user.name 'github-actions[bot]'
  git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
  lease=""
  if git fetch -q --depth=1 "$remote" "$BRANCH" 2>/dev/null; then
    lease="$(git rev-parse FETCH_HEAD)"
    git checkout -q FETCH_HEAD -- .
  fi

  case "$mode" in
    --root)
      find . -mindepth 1 -maxdepth 1 ! -name .git ! -name 'pr-*' -exec rm -rf {} +
      cp -R "$src/." .
      ;;
    --pr)
      rm -rf "$target" && mkdir -p "$target"
      cp -R "$src/." "$target/"
      ;;
    --remove-pr)
      if [ ! -e "$target" ]; then
        echo "$target is not published; nothing to remove"
        exit 0
      fi
      rm -rf "$target"
      ;;
  esac

  # Pages would run Jekyll over the site (and skip `_`-prefixed files) without this; robots.txt
  # keeps previews out of search engines (their screenshots are public so PR comments can embed them).
  touch .nojekyll
  printf 'User-agent: *\nDisallow: /\n' >robots.txt

  git checkout -q --orphan publish
  git add -A
  git commit -qm "Storybook: ${mode#--} ${target:-root} from ${GITHUB_SHA:-local}"
  if git push -q --force-with-lease="$BRANCH:$lease" "$remote" "publish:$BRANCH"; then
    echo "${mode#--} ${target:-root}: pushed to $BRANCH"
    exit 0
  fi
  echo "push rejected (attempt $attempt); another publish landed first, retrying" >&2
  sleep $((attempt * 5))
done
echo "could not publish to $BRANCH after 3 attempts" >&2
exit 1
