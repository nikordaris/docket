---
# tools: Claude Code permission rules (allow, ask, deny). filesystem: read or write the item's
# workspace (its worktrees). network: the only hosts its shell commands reach. secrets: which of
# GITHUB_TOKEN and GH_TOKEN it may see. outputs: push, pull-request, comment, merge, publish; each
# asks you first, and any not listed is denied. Docket's own files stay locked whatever this says.
description: Builds the locked plan in the item's workspace and keeps the Artifact.
tools:
  deny: [WebSearch, WebFetch]
filesystem: write
network:
  - github.com
  - "*.github.com"
  - "*.githubusercontent.com"
  - registry.npmjs.org
  - "*.npmjs.org"
  - pypi.org
  - files.pythonhosted.org
  - crates.io
  - "*.crates.io"
  - static.rust-lang.org
  - proxy.golang.org
  - sum.golang.org
secrets: []
outputs: [push, pull-request, comment]
---
<!-- What Implement asks this docket's build sessions to do. Edit it to change that for every item here.
The session already knows the item, and where its document, the locked plan and the Artifact are: refer to
those in plain words. Empty the text below the frontmatter to go back to Docket's default. Comments like this one aren't
sent. -->

The user pressed Implement. The plan is locked; build it, picking up where its Existing work section says. Keep the Artifact as an account of what was built and why, with a "Changed from the plan" section, updating it as you make decisions. Decide by default and record why there; ask only about real product or design preferences, as a question thread on the Artifact, and keep building what doesn't depend on the answer.
