---
name: verify
description: Run Docket's CI checks (typecheck, JS and plugin tests, Rust tests, and Storybook when stories changed) and report each failure with file:line. Use before opening or updating a PR, or when asked whether the tree passes CI.
context: fork
agent: general-purpose
model: haiku
---

# Verify

Run the checks below now and report. Arguments, if any: `$ARGUMENTS`.

These are the same checks as `.github/workflows/ci.yml`, run from the repository root. Run
`npm ci` first only if `node_modules` is missing.

1. `npx tsc --noEmit`
2. `npm test`
3. `export PATH="/opt/homebrew/opt/rustup/bin:$PATH"; (cd src-tauri && cargo test --lib)`
4. Only if `git diff --name-only origin/main...HEAD` or `git status --short` shows a change under
   `src/`: `npm run build-storybook`.

Run every check even if an earlier one fails.

## Report

- One line per check: pass, fail, or skipped.
- For each failure, give the `file:line` and the error message. Group repeated errors.
- If a failure is in files this change doesn't touch, check the latest CI run on `main`
  (`gh run list --branch main --workflow CI -L 1`) and say whether it's probably pre-existing.

Don't fix anything. The caller decides what to do with the report.
