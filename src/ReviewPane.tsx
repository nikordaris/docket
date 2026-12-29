// Review: the item doc (`DocPane.tsx`), which says what Claude built, the decisions behind it and the
// evidence. Once you approve the plan, Claude builds it and keeps this doc. When it stops, the doc
// waits for you like the plan did: comment on it or edit it to say how the work should be, then
// "No, keep building" sends your comments and edits, and Claude changes the code to match the doc.
// "Accept" accepts the work as the doc says it is (`lib/flow.ts`, `awaitingReview`), and tells the
// session, whose docket skill publishes it by default (`src-tauri/src/events.rs`).

import { api, ITEM_DOC, type AgentState, type Flow } from "./lib/api";
import { DocPane } from "./DocPane";
import { DecisionButton, yourComments } from "./DecisionButton";
import { atWork, awaitingReview, briefSubmitted, docThreads, queued } from "./lib/flow";

export function ReviewPane(props: { slug: string; flow: Flow; status: AgentState["status"] | null; onChanged: () => void }) {
  const { slug, flow, status } = props;
  const working = flow.mode !== null && status === "working";
  // Stopped on a dialog in its session (a tool use to allow): still at work, not done.
  const onDialog = flow.mode !== null && status === "blocked";
  const building = working && !flow.accepted;
  const waiting = awaitingReview(flow, status);
  // Once accepted, Publish sends the work.accepted event again: Docket doesn't know whether
  // publishing worked (a push can fail), so you can ask again. You can still ask for changes.
  const decide = waiting || (flow.accepted && flow.mode !== null && flow.doc !== null && !atWork(status));
  const unsent = queued(flow);
  const sends = [unsent > 0 && yourComments(unsent), flow.docEdited && "your edits to the doc"].filter(Boolean).join(" and ");
  const state = onDialog
    ? flow.accepted
      ? "Claude is publishing the work, and waits on a dialog in its session: answer it in the Claude panel."
      : "Claude is building the plan, and waits on a dialog in its session: answer it in the Claude panel. Review what it built once it stops."
    : building
    ? "Claude is building the plan. This doc says what it built, and why, as it goes."
    : flow.accepted
      ? working
        ? "You accepted the work. Claude is publishing it: by default, opening or updating its pull request."
        : "You accepted the work as this doc says it is. Docket can't tell whether Claude published it: check the chat, and press Publish to have Claude try."
      : waiting
        ? "Claude has stopped: review what it built. Comment on the doc or edit it to say how the work should be, or accept it."
        : flow.mode !== null
          ? "Claude builds the plan here once it starts."
          : null;

  return (
    <div className="plan-pane">
      {state && (
        <div className="plan-bar">
          <span className="muted">
            {working && <span className="dot busy pulse" />} {state}
          </span>
          {decide && (
            <DecisionButton
              choices={[
                {
                  label: flow.accepted ? "Publish" : "Accept",
                  detail: flow.accepted
                    ? "Have Claude publish the work: push it, and open its pull request or update the one already open."
                    : "Accept the work as this doc says it is, and have Claude publish it: push it, and open or update its pull request.",
                  run: () => api.acceptWork(slug),
                },
              ]}
              keep={{
                label: "No, keep building",
                detail: `Sends ${sends}; Claude changes the code to match the doc.`,
                why: "Comment on the doc or edit it first, to say what to change.",
                enabled: unsent > 0 || flow.docEdited,
                run: () => api.keepBuilding(slug),
              }}
              more="Other ways to finish the review"
              onDone={props.onChanged}
            />
          )}
        </div>
      )}
      <DocPane
        key={slug}
        slug={slug}
        text={flow.doc}
        empty={
          briefSubmitted(flow)
            ? "Review: what Claude built, the decisions behind it and the evidence for each criterion, as it works."
            : "Review: what Claude built and why, shared by you and Claude. Submit the brief to start, or write it yourself."
        }
        seen={flow.seen}
        authors={flow.authors}
        threads={docThreads(flow, ITEM_DOC)}
        queued={unsent}
        sentBy={decide ? "No, keep building sends them" : "No, keep building sends them once Claude stops"}
      />
    </div>
  );
}
