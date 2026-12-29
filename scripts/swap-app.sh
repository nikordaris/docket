#!/bin/bash
# Replaces an installed app with a new one: scripts/swap-app.sh <new.app> <dest.app>
#
# The slow copy goes next to <dest.app> first, so the swap itself is two renames. If the second
# fails, the old app goes back. A running app keeps working: its files are open.
set -euo pipefail

new="$1"
dest="$2"
dir="$(dirname "$dest")"
staged="$dir/.$(basename "$dest").new"
old="$dir/.$(basename "$dest").old"

mkdir -p "$dir"
# An earlier swap was cut off between its renames: the old app is the only one there is.
if [ ! -e "$dest" ] && [ -e "$old" ]; then mv "$old" "$dest"; fi
rm -rf "$staged" "$old"
cp -R "$new" "$staged"
if [ -e "$dest" ]; then mv "$dest" "$old"; fi
if ! mv "$staged" "$dest"; then
  if [ -e "$old" ]; then mv "$old" "$dest"; fi
  rm -rf "$staged"
  echo "couldn't put the new app at $dest; the old one is still there" >&2
  exit 1
fi
rm -rf "$old"
