# Docket design spec

Copied from the Docket design spec Claude Doc on 2026-12-15.

## Thesis

Docket gets the human out of the chat and into the workflow: people align with agents on documents, the way they would align with engineers on a spec, and the agents do the work. It serves engineers who are taking on more of a product manager's job, and it bridges what a PM needs (intent, acceptance criteria, evidence) with what an engineer needs (branches, PRs, CI). The docket list is the shell, AI does the work behind each item, and the human spends attention only on decisions and verification. Docket is a personal list of work items, not a collaborative app. Collaboration happens in external products, which Docket reaches through MCP connectors and polls for data through plugins.

## Core model

The app has one orchestrator AI, and the human talks to it about the app, every docket list and every item on them. Each item has its own Claude Code session, which plans the item's work and builds it. An item is an entry in the docket list. Docket associates the session with the item and its source, and makes the item's docs, rather than the chat, the place where the human and the session meet. Docket uses Claude Code's own features (plan mode, permission modes, settings and hooks) instead of building its own constructs on top of them. The session runs the agent the item's workspace picks, scoped to what its declaration allows.

Three things are configured, all as files. A **workspace** is where work happens and by which rules: a folder, the agent that works there, and the **dockets** that bring work in. A docket is one queue in one workspace, filled by one plugin with some settings, such as a repo's pull requests waiting for review. **Agents** say what a session is for and may do, and **plugins** connect the services dockets read. Agents and plugins belong to the app, so workspaces share them.

- **Docket list as shell.** Every workspace as one list of the items its dockets bring in, each marked with the docket it came from, and with its own search and filters, including by docket. Every item carries an attention status.
- **One orchestrator for the app.** The front-line AI and the app-wide chat. It sees the app's settings and every docket. Through the Docket MCP server it knows which docket is active and which item is selected, so it has that context when acting for the human. It is the only session for the app itself, and it can run Docket from the chat without the UI, including from claude.ai or the Claude app while Docket is running: app settings, workspaces, dockets, agents, writing and enabling plugins, and every step of an item's flow and docs, approving each in the chat. Enabling a plugin always asks the human, since a plugin runs as their user with no sandbox. It does no item work itself: it talks to the selected item's session, which does the work.
- **Session per item.** A Claude Code session in the item's workspace. It starts in plan mode, researches the brief and presents a plan; once the human approves it, the same session builds it, in the permission mode the human chose. It can be restarted from the plan and the item doc.
- **Attention status** is derived from the doc, agent events and where the item's code stands (its branch and PRs), not set by hand: running, needs you, blocked externally, ready to verify, done.
- **One flow for every item.** Every item starts with a brief. Execution produces a plan with criteria and concludes with evidence for each one. A criterion can be software behavior or a question answered with gathered evidence. Items differ only in what the agents can do, which each agent's permissions define.
- **Items nest and wait.** An item can spawn child items, and can pause and resume on a schedule or a signal, for example to check a metric after shipping.

## Docs and the submit flow

Four kinds of doc, all versioned. An item's own three are its progress: Brief → Plan → Review.

- **Plan.** What the item's session presents in plan mode after researching the brief: the approach, the acceptance criteria and the decisions behind them, in Markdown. The human edits it and comments on it, and the session refines it with them. Submitting it is approval (see Plan approval).
- **Item doc.** Shared by the human and the item's session once the plan is approved: the active work state, and what the human reviews. Status, acceptance criteria, agent outputs, decisions, open questions, evidence, and a stated next action. It is free-form Markdown for people and AI to read; the app does not parse it. What the app needs as data, such as status, criteria and evidence, the AI reports through the Docket MCP server. The AI changes the doc only through MCP tools, and every change, by either side, is a version.
- **Brief.** The doc the human writes to start an item's work with its session, holding intent and context. Submitting it starts the session planning, and the human then works with it through the plan, the item doc and its chat. Until the plan is presented, the human can edit the brief and submit it again.
- **Agent memory doc.** Written by an agent. The human can only comment. Comments queue and are delivered at the agent's next checkpoint, each marked pending or delivered. The raw log is kept separately.

How changes work:

- Changes are bundled. Each side edits a draft and submits it as one change, authored by a human or an AI. Reverting restores an old version as a new change.
- One way through. The item moves Brief → Plan → Review, and where it is comes from its docs, not its session or its status: Plan once the session presents a plan, Review once the human approves it. Each step's doc is read-only once the next starts: the brief once there's a plan, the plan once it's approved. Every later round, however many, happens on Review against the item doc. The only way back is Start over.
- **Submit is approval.** It shows the changes since the last submit and any open threads. Resolved threads count as accepted; submitting with open threads needs confirmation. Approval authorizes the stated next action within the permissions of the agents it uses. Closing an item is proposed as a next action and approved the same way.
- Concurrent edits to the item doc are resolved at submit with a three-way merge and a visible notice.

## Agents and permissions

- **Agents are declared config:** a prompt saying what the agent is for, and what it may do: tools, filesystem scope, network, secrets, and what outputs are allowed (for example, open a PR but not merge). The harness enforces it, and an agent cannot widen its own declaration. An agent is a folder in Claude Code's own formats, so it copies to and from a Claude Code project unchanged, and it belongs to the app, so workspaces share it.
- **A workspace is a folder the user already has**, usually their checkout of a repo, and says what differs there: which agent works on its items (one agent and session across plan, build and review; a separate reviewer can follow), permission rules layered on the agent's, and instructions, rules and skills for every session there. They can refer to the repo's own rules. Docket's baseline applies whatever either says.
- Docket uses the user's own git to give each open item a worktree, so it needs no repo setting or clone, and their checkout stays as it is. A folder that isn't in git is worked in directly.
- Docket writes nothing into a repo or its worktrees. A teammate can't tell that Docket was used.
- Docket ships a default agent, which plans and builds in a sandbox, and the user defines their own as files.
- **Approving the plan is the authorization moment.** Until then the session is in Claude's plan mode and changes nothing. The human approves with Claude's own choices, which set the permission mode the session builds in. Within that mode, the agent's permission rules decide what still asks. Later, as trust grows, more of the flow runs on its own and humans audit a sample of what agents did; that is a new policy, not a new model.
- The orchestrator is held to declared limits too.
- Risky actions such as merging or publishing need their own explicit action, even after a doc approval, and even for an agent allowed to do them.

## Plan approval

Submitting an item's brief starts its session in Claude's plan mode. When Claude presents its plan, Docket saves it as the item's plan doc instead of asking in the terminal.

- The human comments on the plan and edits it, and the session revises it and presents it again.
- A split button approves it with Claude Code's own approval choices, in its words. The main button names the default and takes it in one click: auto-accept edits (the default), manually approve edits, or clear context and auto-accept edits. "No, keep planning" submits your comments on the plan, which say what to change, and the session revises it and presents it again.
- Approving tells the session, which leaves plan mode in the chosen permission mode and builds the plan, keeping the item doc as the record. Clearing context starts a new session in that mode, from the plan alone.
- Each submit moves the item tab on: submitting the brief shows the Plan step, approving the plan shows Review. The tracker says what Claude is doing on the current step (Planning, Building), with a busy dot.

## Review

Once the plan is approved, the Plan step is done and Review is current. Review is the item doc: what was built, the decisions and the evidence.

- While Claude builds, Review shows Building. When it stops, the doc waits for the human the way the plan did.
- The doc is now the desired state of the finished work. The human comments on it or edits it to say how the work should be.
- The same split button decides: Accept accepts the work as the doc says it is, and the session publishes it (by default it opens the item's pull request, or updates the one already open). "No, keep building" sends the comments and the edits, and the session changes the code to match the doc, updates the doc, and stops again.
- Each button that tells the session something sends an event, which a skill named `on-<event>` handles: the workspace's own, else the default Docket ships. A workspace's skill changes what that button does for its items, such as how it publishes. The events, tools and plugin contracts together are one documented interface, the [lifecycle interface](lifecycle.md): what Docket does in code, and what the user can change without touching it.

* Each item lists its running sessions in the Claude panel's Sessions switcher.
* The content panel has one strip of tabs, and every tab closes. Clicking an item opens it as a tab at the end of the strip, and several items can be open at once; workspaces, dockets' overviews and Settings open as tabs the same way. An item's header starts with where it came from (`GH:#1234`), a link to it at its source.
* All chat happens in one Claude panel, which follows the tab shown: an item's tab shows its session, anything else the orchestrator. A breadcrumb in its header goes back to the orchestrator.
* The human types to two sessions: the orchestrator, about the app and across dockets, and an item's session, about that item. That keeps each session's history about its own scope: the orchestrator's isn't filled with one item's back-and-forth.
* The orchestrator can still pass a message to an item's session when the human asks, so one chat can manage many items at once.

## Agents, PRs and review

- Docket does not know about PR slices. To satisfy a criterion, an agent may fan one plan out into a stack of PRs, review each, and restack them (`gh stack` does this). That is the agent's own decision and stays inside its session.
- Docket tracks criteria. Each criterion has one status and one evidence link that cover the whole body of work, so "merged" means the agent's entire stack merged.
- The item's session reports evidence and status from what it knows about its PR stack.
- Docket does not inspect code. It watches where the code stands: each item's branch (pushed or not, how far behind its base) and its PRs (review, CI, mergeability), and links to them. What needs the human (a failed check, a conflict, changes requested, accepted work that isn't pushed, a PR ready to merge) raises the item's attention status. Code feedback goes through PR comments. A GitHub pending review serves as the queue of comments until submitted.
- Docket comments ask whether it is the right thing; PR comments ask whether the code is right. Both reach the same agent.
- The agent receives PR comments by webhook or polling and replies under a clearly labeled identity.
- The agent writes PR descriptions from the criteria it is satisfying.

## Verification

The bridge between PM and engineer work is one chain: acceptance criterion, agent output, evidence.

- Criteria are first-class objects written so a person can check them. Each has a status: unchecked, agent-verified, human-verified or failed. Each criterion is in the plan.
- Evidence is screenshots, recordings and test output. The item's session reports each criterion's evidence and status from what it knows of its PRs. Docket shows one status and one evidence link per criterion.
- The human tests the integrated result in a preview environment.
- The default view speaks behavior ("4 of 6 criteria verified, 1 failed") with one-click paths to the PR, CI run, test or recording.
- Two gates: the code is approved on GitHub, and behavior is approved in Docket.
- After shipping, an item can wait and reopen with fresh evidence, such as whether a metric moved.

Agents report criteria and evidence through the Docket MCP server over sockets, not by editing files directly. The same server gives the orchestrator the active docket, the selected item, and the app's settings and actions:

- The server defines tools each agent calls to publish criteria and evidence. Docket records every call and shows the results in the item view.
- A criterion is a structured object: an id, a status, a markdown description of the criterion, and links to its evidence docs.
- Evidence is markdown the agent builds. Links inside it appear through the markdown evidence view.

Existing spec-driven development tools (GitHub Spec Kit, AWS Kiro, OpenSpec, BMAD) are built around writing specs for code, and their verification is limited. Spec Kit's converge step has an agent reread the code against the spec, Kiro derives property-based tests from its requirements inside the IDE, and OpenSpec checks structure without running scenarios. One vendor comparison says only its own product runs executable scenarios and a browser-driving QA agent. That comparison does not describe any of the tools handling non-software work or keeping per-criterion status and evidence for a session to rely on, which is the gap Docket targets. This rests on one vendor-written comparison, not on each tool's own docs.

## Knowledge layers and longevity

Each doc has one home, chosen by who needs it and how long it should live.

| Layer | Holds | Home | Lifespan |
| --- | --- | --- | --- |
| Product knowledge | What is true about the product: docs, ADRs, README | Repo or docs site | Permanent, changed through PRs |
| Work coordination | Intent and status of an item | Issue tracker | Until closed |
| Working memory | What was done, why, gotchas, discarded attempts | Local to the workspace | Compacted over time, never published |

- Test for any doc: would a teammate need it to understand the product or the change? If so it goes in the repo or ticket; if only the user and their agents need it, it stays local.
- Information moves only from local to remote, and only when it is true about the product. A product doc change ships in the same PR.
- Working memory is plain markdown that links to repos and tickets and does not copy product knowledge.
- Finished items compact into a short entry. Discarded attempts keep a one-line reason, since they are the most valuable memory.
- Item docs live in a git-backed folder in the workspace, which gives versions and diffs.

## Herdr as runtime

Herdr owns where and how agents run: machines, sessions, terminals and agent state. Docket owns what is being done and why.

- Docket stores a mapping from each item to its Herdr session and machine, and subscribes to Herdr's state events (blocked, done) to update attention status.
- Docket starts each item's session through Herdr's socket API, with the settings its agent and the item's permission mode give it. Placement is a Docket decision: the Mac mini, a VPS or a sandbox.
- Docket is built as its own client on herdr-core, not as a layout inside the Herdr desktop app. Herdr plugins add actions, hooks and terminal panes, which do not cover Docket's non-terminal surfaces.
- Risk: multi-machine connectivity is where Herdr says it will focus, and it may become the paid layer. The core is Apache-2.0 today.
- Hedge: a thin adapter on the documented API, Docket state kept in its own files, a pinned core version, and a check that the remote features Docket needs live in herdr-core.

## Open questions

- [x] In what consistent format does an agent report status and evidence per criterion, so Docket can rely on it?
- [x] What can Herdr or Claude expose as a read-only view of an agent session?
- [x] How does the criteria-to-evidence chain differ from existing spec-driven development tools? Not yet researched.
- [x] Is there a docket-level chat? No: one orchestrator for the whole app. It knows the active docket and selected item, drives the app, and passes a message to an item's session when asked. The human works on an item with that item's session, which plans and builds it.
- [ ] Exact Docket MCP tool names and criterion fields (#66).

## Sources

- [Herdr persistence and remote access docs](https://herdr.dev/docs/persistence-remote/): read-only terminal observer and writable attach
- [herdr-core API schema](https://github.com/herdrdev/herdr-core/blob/master/schema/README.md): observe viewer, events, status
- [Best spec-driven development tools (CodeMySpec)](https://codemyspec.com/blog/best-spec-driven-development-tools): comparison of Spec Kit, Kiro, OpenSpec, BMAD, Tessl
