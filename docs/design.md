# Docket design spec

Copied from the Docket design spec Claude Doc on 2026-12-15.

## Thesis

Docket gets the human out of the chat and into the workflow: people align with agents on documents, the way they would align with engineers on a spec, and the agents do the work. It serves engineers who are taking on more of a product manager's job, and it bridges what a PM needs (intent, acceptance criteria, evidence) with what an engineer needs (branches, PRs, CI). The docket list is the shell, AI coordinates the work behind each item, and the human spends attention only on decisions and verification. Docket is a personal list of work items, not a collaborative app. Collaboration happens in external products, which Docket reaches through MCP connectors and polls for data through sources.

## Core model

Each docket list has one orchestrator AI, and the human talks to that orchestrator about the list and every item on it. Each item has its own coordinator AI, which plans and directs the item's work, and one worker, which does it. An item is an entry in the docket list. Inside an item, the plan's criteria are handed to worker tasks: the worker runs each worker task with one of the docket's agents, and each task is responsible for one or more of the item's criteria.

- **Docket list as shell.** A queue filled by source plugins. Every item carries an attention status.
- **Orchestrator per docket.** The front-line AI and the one place to chat. It routes the human's messages to the right item's coordinator or worker, and it does no item work itself. Through the Docket MCP server it knows which item is selected in the app, so it has that context when acting for the human. It also drives the app: app settings, creating a docket, creating a plugin. Each docket list has its own orchestrator session, so switching lists switches orchestrators and their contexts stay separate. Every orchestrator can reach the app-wide settings and actions.
- **Coordinator per item.** Plans and directs the item's work. It turns the brief into a worker plan, starts the item's worker, sends it commands, and draws dependency chains and summaries of what each worker task is doing. It has no terminal: it researches and works through the Docket MCP server. It is stateless: it can be restarted from the item doc plus worker task states.
- **Worker per item.** Does the item's work by starting the docket's agents, one per worker task, within the rules its docket sets for which agents it may start.
- **Attention status** is derived from the doc and worker events, not set by hand: running, needs you, blocked externally, ready to verify, done.
- **One flow for every item.** Every item starts with a brief. Execution produces a plan with criteria and concludes with evidence for each one. A criterion can be software behavior or a question answered with gathered evidence. Items differ only in what the agents can do, which each agent's permissions define.
- **Items nest and wait.** An item can spawn child items, and can pause and resume on a schedule or a signal, for example to check a metric after shipping.

## Docs and the submit flow

Three kinds of doc, all versioned.

- **Item doc.** Shared by the human and the item's coordinator. It starts as a plan, becomes the active work state, and is one doc throughout. It has structure the app can read: status, acceptance criteria, worker outputs, decisions, open questions, evidence, and a stated next action.
- **Brief.** The doc the human writes to start an item's work with its coordinator, holding intent and context. Submitting it replaces a chat command. The human does not instruct workers directly: the coordinator gives each worker its instructions, based on the item doc and how it plans out the workers. To iterate, edit the brief and submit again.
- **Worker memory doc.** Written by the worker. The human can only comment. Comments queue and are delivered at the worker's next checkpoint, each marked pending or delivered. The raw log is kept separately.

How changes work:

- Changes are bundled. Each side edits a draft and submits it as one change, authored by a human or an AI. Reverting restores an old version as a new change.
- No prescribed lifecycle stages. Work can be messy, with many iterations and returns to earlier ideas; version history covers that.
- **Submit is approval.** It shows the changes since the last submit and any open threads. Resolved threads count as accepted; submitting with open threads needs confirmation. Approval authorizes the stated next action within the permissions of the agents it uses. Closing an item is proposed as a next action and approved the same way.
- Concurrent edits to the item doc are resolved at submit with a three-way merge and a visible notice.

## Agents and permissions

- **Agents are declared config, per docket:** a prompt saying what the agent is for, and what it may do: tools, filesystem scope, network, secrets, and what outputs are allowed (for example, open a PR but not merge). The harness enforces it, and an agent cannot widen its own declaration. Agents are per docket because what an agent may do depends on what the docket's work needs.
- Docket ships default agents (planning research, building in a sandbox) and the user defines their own as files.
- **The worker's config says which agents it may start:** on its own, or only after human confirmation. Starting an agent is the authorization moment. By default low-risk agents start on their own; anything touching production or external systems needs human confirmation.
- The coordinator and the docket orchestrator are held to declared limits too. The coordinator has no terminal; it researches and acts through the Docket MCP server.
- Risky actions such as merging or publishing need their own explicit action, even after a doc approval, and even for an agent allowed to do them.

## Worker plan

Submitting an item's brief to its coordinator produces a worker plan, shown as a graph of worker tasks and how they depend on each other.

- Each node is a worker task: it shows the agent that runs it, its instructions, and the criteria it is responsible for.
- The graph shows how the workers map to the plan the human had in mind, so the human can check that the coordinator understood the brief before any worker starts.
- The human can edit the plan and resubmit, and approval follows the same submit flow as the item doc.
- For now the full map is always shown. Once there is confidence in worker orchestration, the detail can be hidden behind a summary.

* Each worker task is shown on the item with its status.
* Each worker has a session view where the human can attach to the Claude session and see what is going on. It is read-only, using the terminal observer that Herdr and herdr-core provide, which streams the terminal and cannot type, resize or take over.
* The human's only chat is with the docket orchestrator. It routes a message to the item's coordinator, or to a worker when the human asks.

## Workers, PRs and review

- Docket does not know about PR slices. To satisfy a criterion, a worker may fan one plan out into a stack of PRs, review each, and restack them (`gh stack` does this). That is the worker's own decision and stays inside its session.
- Docket tracks criteria. Each criterion has one status and one evidence link that cover the whole body of work, so "merged" means the worker's entire stack merged.
- The coordinator asks the worker for evidence and status. The worker answers from what it knows about its PR stack.
- Docket does not inspect code. It links to the PRs the worker reports, and code feedback goes through PR comments. A GitHub pending review serves as the queue of comments until submitted.
- Docket comments ask whether it is the right thing; PR comments ask whether the code is right. Both reach the same worker.
- The worker receives PR comments by webhook or polling and replies under a clearly labeled identity.
- The worker writes PR descriptions from the criteria it is satisfying.

## Verification

The bridge between PM and engineer work is one chain: acceptance criterion, worker output, evidence.

- Criteria are first-class objects written so a person can check them. Each has a status: unchecked, agent-verified, human-verified or failed. Each criterion is assigned to a worker task, and one worker task can cover several criteria.
- Evidence is screenshots, recordings and test output. The coordinator asks the worker for each criterion's evidence and status, and the worker answers from what it knows of its PRs. Docket shows one status and one evidence link per criterion.
- The human tests the integrated result in a preview environment.
- The default view speaks behavior ("4 of 6 criteria verified, 1 failed") with one-click paths to the PR, CI run, test or recording.
- Two gates: the code is approved on GitHub, and behavior is approved in Docket.
- After shipping, an item can wait and reopen with fresh evidence, such as whether a metric moved.

Workers report criteria and evidence through the Docket MCP server over sockets, not by editing files directly. The same server gives docket orchestrators the selected item and the app's settings and actions:

- The server defines tools each worker calls to publish criteria and evidence. Docket records every call and shows the results in the item view.
- A criterion is a structured object: an id, a status, a markdown description of the criterion, and links to its evidence docs.
- Evidence is markdown the worker builds. Links inside it appear through the markdown evidence view.

Existing spec-driven development tools (GitHub Spec Kit, AWS Kiro, OpenSpec, BMAD) are built around writing specs for code, and their verification is limited. Spec Kit's converge step has an agent reread the code against the spec, Kiro derives property-based tests from its requirements inside the IDE, and OpenSpec checks structure without running scenarios. One vendor comparison says only its own product runs executable scenarios and a browser-driving QA agent. That comparison does not describe any of the tools handling non-software work or keeping per-criterion status and evidence for a coordinator, which is the gap Docket targets. This rests on one vendor-written comparison, not on each tool's own docs.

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
- The worker spawns agents through Herdr's socket API, and Docket checks each start against the docket's rules. Placement is a Docket decision: the Mac mini, a VPS or a sandbox.
- Docket is built as its own client on herdr-core, not as a layout inside the Herdr desktop app. Herdr plugins add actions, hooks and terminal panes, which do not cover Docket's non-terminal surfaces.
- Risk: multi-machine connectivity is where Herdr says it will focus, and it may become the paid layer. The core is Apache-2.0 today.
- Hedge: a thin adapter on the documented API, Docket state kept in its own files, a pinned core version, and a check that the remote features Docket needs live in herdr-core.

## Open questions

- [x] In what consistent format does a worker report status and evidence per criterion, so the coordinator can rely on it?
- [x] Which agents may the worker start on its own? Those its docket's worker config marks as automatic.
- [x] What can Herdr or Claude expose as a read-only view of a worker session?
- [x] How does the criteria-to-evidence chain differ from existing spec-driven development tools? Not yet researched.
- [x] Is there a docket-level chat? Yes: the docket orchestrator, one per docket list. It routes chat and drives the app, and each item's coordinator does the item's planning and worker direction.
- [ ] Exact Docket MCP tool names and criterion fields (#66).

## Sources

- [Herdr persistence and remote access docs](https://herdr.dev/docs/persistence-remote/): read-only terminal observer and writable attach
- [herdr-core API schema](https://github.com/herdrdev/herdr-core/blob/master/schema/README.md): observe viewer, events, status
- [Best spec-driven development tools (CodeMySpec)](https://codemyspec.com/blog/best-spec-driven-development-tools): comparison of Spec Kit, Kiro, OpenSpec, BMAD, Tessl
