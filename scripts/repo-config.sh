# shellcheck shell=bash
# Repo settings for the CI workflows and agent scripts. Sourced by scripts/*.sh and
# .github/workflows/*.yml; keep it to plain KEY=value lines.

# GitHub Projects (v2) board that `status/*` labels move cards on (.github/workflows/board-status.yml).
# PROJECT_OWNER_TYPE is `users` for a personal board or `orgs` for an organization's.
PROJECT_OWNER_TYPE=users
PROJECT_OWNER=nikordaris
PROJECT_NUMBER=5
