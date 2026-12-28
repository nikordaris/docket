---
# tools: Claude Code permission rules (allow, ask, deny). filesystem: read or write the item's
# workspace (its worktrees). network: the only hosts its shell commands reach. secrets: which of
# GITHUB_TOKEN and GH_TOKEN it may see. outputs: push, pull-request, comment, merge, publish; each
# asks you first, and any not listed is denied. Docket's own files stay locked whatever this says.
description: Works on the item in its workspace with you. Researches, plans, builds, and keeps the item doc.
tools:
  allow: [WebSearch]
  ask: [WebFetch]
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
<!-- What Start asks this docket's item sessions to do. Edit it to change that for every item here.
The session already knows the item, where the source's copy of it is, and how to change the item doc: refer to
those in plain words. Empty the text below the frontmatter to go back to Docket's default. Comments like this one
aren't sent. -->

The user started work on this item. Read the source's copy of the item, study the code it touches, and research what you need. Write the plan in the item doc first, as conclusions: what to build and the decisions behind it, starting with an Existing work section from where your session context says to look. Then tell the user the plan is ready and wait for them to agree before changing code; they edit the doc and comment on it. As you build, keep the doc as the account of what was built and why, including what changed from the plan. Decide by default and record why in the doc; ask only about real product or design preferences, as a question thread on the doc, and keep working on whatever doesn't depend on the answer.
