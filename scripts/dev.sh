#!/bin/bash
# Runs Docket from this checkout, away from the installed app:
#
#   npm run dev        # scripts/dev.sh
#   npm run dev:stop   # scripts/dev.sh stop
#
# Data goes in .docket-dev/. Claude sessions run in an hc session named after the checkout's path, so
# two checkouts don't replace each other's orchestrator or share an item's session. The name is
# short because macOS limits a socket path, which holds it twice, to 104 bytes.
#
# When dev ends (not on a Rust rebuild, which `tauri dev` stays up for), its orchestrator ends
# too: it holds no work, and the next run starts it again. Item sessions keep
# running, since starting one again begins a new conversation. `stop` ends those as well.
#
# `hc` starts a core for any command, so the core is stopped whenever nothing is left in it.
set -uo pipefail

cd "$(dirname "$0")/.."
root="$(pwd -P)"
session="docket-dev-$(printf %s "$root" | shasum | cut -c1-6)"
export HC_SESSION="$session"

if [ "${1:-}" = stop ]; then
  hc server stop >/dev/null && echo "Stopped $session and its Claude sessions."
  exit
fi

finish() {
  trap - EXIT
  command -v hc >/dev/null || return
  hc kill dk-orchestrator >/dev/null 2>&1
  hc rm dk-orchestrator >/dev/null 2>&1
  local left
  left="$(hc ls --json 2>/dev/null)" || return
  if printf %s "$left" | grep -q '"terminals":\[\]'; then
    hc server stop >/dev/null 2>&1
  else
    echo
    echo "Item sessions still running in $session (npm run dev:stop ends them):"
    hc ls --table
  fi
}
trap finish EXIT
# Ctrl-C reaches `tauri dev` too: let it end first, then clean up.
trap : INT
trap 'exit 143' TERM
trap 'exit 129' HUP

echo "Claude sessions run in hc session $session"
# rustup from Homebrew is keg-only.
# The bundled plugins are compiled into the app (`include_str!`), so a change to them rebuilds it too.
DOCKET_HOME="$root/.docket-dev" DOCKET_HERDR_SESSION="$session" PATH="/opt/homebrew/opt/rustup/bin:$PATH" \
  tauri dev --additional-watch-folders "$root/source-plugins" "$@"
