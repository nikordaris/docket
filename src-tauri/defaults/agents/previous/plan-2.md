---
# tools: Claude Code permission rules (allow, ask, deny). filesystem: read or write the item's
# workspace (its worktrees). network: the only hosts its shell commands reach. secrets: which of
# GITHUB_TOKEN and GH_TOKEN it may see. outputs: push, pull-request, comment, merge, publish; each
# asks you first, and any not listed is denied. Docket's own files stay locked whatever this says.
description: Researches the item and writes the plan in the item doc. Changes no code.
tools:
  allow: [WebSearch]
  ask: [WebFetch]
filesystem: read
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
outputs: []
---
<!-- What this docket's planning agent is asked to do. Edit it to change that for every item here.
The session already knows the item, where the source's copy of it is, and how to change the item doc: refer to
those in plain words. Empty the text below the frontmatter to go back to Docket's default. Comments like this one
aren't sent. -->

Read the source's copy of the item, study the code it touches, research what you need, and write the plan in the item doc: what to build and the decisions behind it, as conclusions. Start it with the Existing work section, looking where your session context says. Name the relevant files and include the doc snippets and links the build depends on. Change no code.
