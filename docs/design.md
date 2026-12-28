# Docket design spec

Copied from the Docket design spec Claude Doc on 2026-12-15.

## Thesis

Docket gets the human out of the chat and into the workflow: people align with agents on documents, the way they would align with engineers on a spec, and the agents do the work. It serves engineers who are taking on more of a product manager's job, and it bridges what a PM needs (intent, acceptance criteria, evidence) with what an engineer needs (branches, PRs, CI). The docket list is the shell, AI does the work behind each item, and the human spends attention only on decisions and verification. Docket is a personal list of work items, not a collaborative app. Collaboration happens in external products, which Docket reaches through MCP connectors and polls for data through sources.

## Core model

The app has one orchestrator AI, and the human talks to it about the app, every docket list and every item on them. Each item has its own worker AI, which plans the item's work and runs agents to do it. An item is an entry in the docket list. Inside an item, the plan's criteria are handed to worker tasks: each worker task is run by one agent session, using one of the docket's agents, and is responsible for one or more of the item's criteria. Agents run in parallel, each scoped to what its agent declaration allows.

- **Docket list as shell.** A queue filled by source plugins. Every item carries an attention status.
- **One orchestrator for the app.** The front-line AI and the app-wide chat. It sees the app's settings and every docket. Through the Docket MCP server it knows which docket is active and which item is selected, so it has that context when acting for the human. It drives the app: app settings, creating a docket, creating a plugin. It does no item work itself: it talks to the selected item's worker, and the worker runs agents to get the work done.
- **Worker per item.** Plans the item's work and runs agents to do it. It turns the brief into a worker plan, starts an agent for each worker task, fetches from and sends commands to their sessions, and draws dependency chains and summaries of what each agent is doing. It has no terminal: it researches and works through the Docket MCP server. It is stateless: it can be restarted from the item doc plus worker task states.
- **Attention status** is derived from the doc and agent events, not set by hand: running, needs you, blocked externally, ready to verify, done.
- **One flow for every item.** Every item starts with a brief. Execution produces a plan with criteria and concludes with evidence for each one. A criterion can be software behavior or a question answered with gathered evidence. Items differ only in what the agents can do, which each agent's permissions define.
- **Items nest and wait.** An item can spawn child items, and can pause and resume on a schedule or a signal, for example to check a metric after shipping.

## Docs and the submit flow

Four kinds of doc, all versioned. An item's own three are its progress: Brief → Plan → Review.

- **Plan.** Written by the worker after researching the brief: the approach, the acceptance criteria and the decisions behind them, in Markdown, with the worker plan's tasks under it. The human edits it and comments on it, and the worker refines it with them, handing comments to its planning agent when they need more research. Submitting it is approval (see Worker plan).
- **Item doc.** Shared by the human and the item's worker once the plan runs: the active work state, and what the human reviews. Status, acceptance criteria, agent outputs, decisions, open questions, evidence, and a stated next action. It is free-form Markdown for people and AI to read; the app does not parse it. What the app needs as data, such as status, criteria and evidence, the AI reports through the Docket MCP server. The AI changes the doc only through MCP tools, and every change, by either side, is a version.
- **Brief.** The doc the human writes to start an item's work with its worker, holding intent and context. Submitting it starts the work, and the human then talks the item over with the worker in its chat. The human does not instruct agents directly: the worker gives each agent its instructions, based on the item doc and how it plans out the worker tasks. To iterate, edit the brief and submit again.
- **Agent memory doc.** Written by an agent. The human can only comment. Comments queue and are delivered at the agent's next checkpoint, each marked pending or delivered. The raw log is kept separately.

How changes work:

- Changes are bundled. Each side edits a draft and submits it as one change, authored by a human or an AI. Reverting restores an old version as a new change.
- Progress, not stages. The item moves Brief → Plan → Review, and Review opens once the approved plan runs. The brief and the plan can always be opened, edited and submitted again: work can be messy, with many iterations and returns to earlier ideas, and version history covers that.
- **Submit is approval.** It shows the changes since the last submit and any open threads. Resolved threads count as accepted; submitting with open threads needs confirmation. Approval authorizes the stated next action within the permissions of the agents it uses. Closing an item is proposed as a next action and approved the same way.
- Concurrent edits to the item doc are resolved at submit with a three-way merge and a visible notice.

## Agents and permissions

- **Agents are declared config, per docket:** a prompt saying what the agent is for, and what it may do: tools, filesystem scope, network, secrets, and what outputs are allowed (for example, open a PR but not merge). The harness enforces it, and an agent cannot widen its own declaration. Agents are per docket because what an agent may do depends on what the docket's work needs.
- Docket ships default agents (planning research, building in a sandbox) and the user defines their own as files.
- **The worker's config says which agents it may start, and how.** Starting an agent is the authorization moment. Each agent has its own start policy, so how much a human is in the loop is set per agent rather than built into the flow. For now there are two: on its own, or only after human confirmation. By default low-risk agents start on their own and anything touching production or external systems needs confirmation. Later, as trust grows, more of the flow runs on its own and humans audit a sample of what agents did; that is a new policy, not a new model.
- The worker and the orchestrator are held to declared limits too. The worker has no terminal; it researches and acts through the Docket MCP server.
- Risky actions such as merging or publishing need their own explicit action, even after a doc approval, and even for an agent allowed to do them.

## Worker plan

Submitting an item's brief to its worker produces the plan doc and a worker plan, shown under it as a graph of worker tasks and how they depend on each other.

- Each node is a worker task: it shows the agent that runs it, its instructions, and the criteria it is responsible for.
- The graph shows how the worker tasks map to the plan the human had in mind, so the human can check that the worker understood the brief before any agent starts.
- The human can comment on the plan, edit it and the tasks, and resubmit, and approval follows the same submit flow as the item doc. Agents that change anything start only as tasks of the approved plan.
- For now the full map is always shown. Once there is confidence in how workers run agents, the detail can be hidden behind a summary.

* Each worker task is shown on the item with its status.
* Each item lists its running sessions as a tree: the worker at the root, the agent sessions it runs under it, each with its status.
* All chat happens in one Claude panel, with a breadcrumb in its header: Docket (the orchestrator) › the selected item's worker › an agent session. Selecting an item switches the panel to its worker; the breadcrumb goes back to the orchestrator, and picking a session in the item's tree shows it there.
* The human types to two sessions: the orchestrator, about the app and across dockets, and an item's worker, about that item. Working on an item happens in its worker's chat, which the app leads to when an item is selected. That keeps each session's history about its own scope: the orchestrator's isn't filled with one item's back-and-forth.
* The orchestrator can still pass a message to an item's worker when the human asks, so one chat can manage many items at once. The worker passes messages to its agents the same way. The human stays in the worker's chat and opens an agent's session only when they choose to.
* An agent session shown in the panel is read-only, using the terminal observer that Herdr and herdr-core provide, which streams the terminal and cannot type, resize or take over. The human types into it only to answer a dialog.

## Agents, PRs and review

- Docket does not know about PR slices. To satisfy a criterion, an agent may fan one plan out into a stack of PRs, review each, and restack them (`gh stack` does this). That is the agent's own decision and stays inside its session.
- Docket tracks criteria. Each criterion has one status and one evidence link that cover the whole body of work, so "merged" means the agent's entire stack merged.
- The worker asks the agent for evidence and status. The agent answers from what it knows about its PR stack.
- Docket does not inspect code. It links to the PRs the agent reports, and code feedback goes through PR comments. A GitHub pending review serves as the queue of comments until submitted.
- Docket comments ask whether it is the right thing; PR comments ask whether the code is right. Both reach the same agent.
- The agent receives PR comments by webhook or polling and replies under a clearly labeled identity.
- The agent writes PR descriptions from the criteria it is satisfying.

## Verification

The bridge between PM and engineer work is one chain: acceptance criterion, agent output, evidence.

- Criteria are first-class objects written so a person can check them. Each has a status: unchecked, agent-verified, human-verified or failed. Each criterion is assigned to a worker task, and one worker task can cover several criteria.
- Evidence is screenshots, recordings and test output. The worker asks each agent for its criteria's evidence and status, and the agent answers from what it knows of its PRs. Docket shows one status and one evidence link per criterion.
- The human tests the integrated result in a preview environment.
- The default view speaks behavior ("4 of 6 criteria verified, 1 failed") with one-click paths to the PR, CI run, test or recording.
- Two gates: the code is approved on GitHub, and behavior is approved in Docket.
- After shipping, an item can wait and reopen with fresh evidence, such as whether a metric moved.

Agents report criteria and evidence through the Docket MCP server over sockets, not by editing files directly. The same server gives the orchestrator the active docket, the selected item, and the app's settings and actions:

- The server defines tools each agent calls to publish criteria and evidence. Docket records every call and shows the results in the item view.
- A criterion is a structured object: an id, a status, a markdown description of the criterion, and links to its evidence docs.
- Evidence is markdown the agent builds. Links inside it appear through the markdown evidence view.

Existing spec-driven development tools (GitHub Spec Kit, AWS Kiro, OpenSpec, BMAD) are built around writing specs for code, and their verification is limited. Spec Kit's converge step has an agent reread the code against the spec, Kiro derives property-based tests from its requirements inside the IDE, and OpenSpec checks structure without running scenarios. One vendor comparison says only its own product runs executable scenarios and a browser-driving QA agent. That comparison does not describe any of the tools handling non-software work or keeping per-criterion status and evidence for a worker to rely on, which is the gap Docket targets. This rests on one vendor-written comparison, not on each tool's own docs.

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

- Docket stores a mapping from each worker task to its Herdr session and machine, and subscribes to Herdr's state events (blocked, done) to update attention status.
- The worker starts agents through Docket, which checks each start against the docket's rules and spawns the session through Herdr's socket API. Placement is a Docket decision: the Mac mini, a VPS or a sandbox.
- Docket is built as its own client on herdr-core, not as a layout inside the Herdr desktop app. Herdr plugins add actions, hooks and terminal panes, which do not cover Docket's non-terminal surfaces.
- Risk: multi-machine connectivity is where Herdr says it will focus, and it may become the paid layer. The core is Apache-2.0 today.
- Hedge: a thin adapter on the documented API, Docket state kept in its own files, a pinned core version, and a check that the remote features Docket needs live in herdr-core.

## Open questions

- [x] In what consistent format does an agent report status and evidence per criterion, so the worker can rely on it?
- [x] Which agents may the worker start on its own? Those its docket's worker config marks as automatic.
- [x] What can Herdr or Claude expose as a read-only view of an agent session?
- [x] How does the criteria-to-evidence chain differ from existing spec-driven development tools? Not yet researched.
- [x] Is there a docket-level chat? No: one orchestrator for the whole app. It knows the active docket and selected item, drives the app, and passes a message to an item's worker when asked. The human chats about an item with that item's worker, which plans the item and runs its agents.
- [ ] Exact Docket MCP tool names and criterion fields (#66).

## Sources

- [Herdr persistence and remote access docs](https://herdr.dev/docs/persistence-remote/): read-only terminal observer and writable attach
- [herdr-core API schema](https://github.com/herdrdev/herdr-core/blob/master/schema/README.md): observe viewer, events, status
- [Best spec-driven development tools (CodeMySpec)](https://codemyspec.com/blog/best-spec-driven-development-tools): comparison of Spec Kit, Kiro, OpenSpec, BMAD, Tessl
