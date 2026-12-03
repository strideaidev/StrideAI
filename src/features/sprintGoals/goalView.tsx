// How a sprint goal is drawn, shared by the Goal tab, the dashboard widget and the draft card: a ring that fills as the
// linked items are done, the goal beside it, and a strip of how past sprints ended.
import * as React from "react";
import { GoalOutcome, GoalProgress, HistoryEntry, historyScore, SprintGoal } from "./goals";
import { gt } from "./text";

const number = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** The line under a goal: how much of the linked work is done, in the unit the ring uses. */
export function progressLine(progress: GoalProgress): string {
  if (!progress.items) return gt("noLinked");
  return progress.unit === "points"
    ? gt("progressPoints", { done: number(progress.done), total: number(progress.total) })
    : gt("progressItems", { done: progress.doneItems, total: progress.items });
}

const OUTCOME_TEXT = { achieved: "achieved", partly: "partly", missed: "missed" } as const;

export function outcomeLabel(outcome: GoalOutcome | undefined): string {
  return outcome ? gt(OUTCOME_TEXT[outcome]) : gt("unmarked");
}

/** A ring from 0 to 100 percent with the number in the middle. */
export function GoalRing({ percent, size = 72, label }: { percent: number; size?: number; label: string }): React.JSX.Element {
  const stroke = Math.max(5, Math.round(size / 9));
  const radius = (size - stroke) / 2;
  const around = 2 * Math.PI * radius;
  const share = Math.max(0, Math.min(100, percent));
  return (
    <svg className="goal-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle className="goal-ring-track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
      {/* A round end would draw a dot at 0%, so nothing done draws no arc at all. */}
      {share > 0 && (
        <circle
          className="goal-ring-done"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(share / 100) * around} ${around}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="goal-ring-text" fontSize={Math.round(size / 4)}>
        {share}%
      </text>
    </svg>
  );
}

/** The goal with its ring: what the tab shows on top and the widget shows whole. */
export function GoalCard({
  goal,
  progress,
  ring = 72,
}: {
  goal: Pick<SprintGoal, "text" | "outcome" | "note" | "sprintName">;
  progress: GoalProgress;
  ring?: number;
}): React.JSX.Element {
  const line = progressLine(progress);
  return (
    <div className="goal-card">
      <GoalRing percent={progress.percent} size={ring} label={`${progress.percent}% · ${line}`} />
      <div className="goal-card-body">
        <p className="goal-text">{goal.text}</p>
        <small className="goal-meta">
          {goal.sprintName}
          {" · "}
          {line}
        </small>
        {goal.outcome && (
          <span className={`goal-outcome goal-${goal.outcome}`}>
            {outcomeLabel(goal.outcome)}
            {goal.note ? `: ${goal.note}` : ""}
          </span>
        )}
      </div>
    </div>
  );
}

/** One square per past sprint, oldest first, colored by how its goal ended. */
export function GoalHistory({ history }: { history: HistoryEntry[] }): React.JSX.Element {
  if (!history.length) return <p className="hint">{gt("historyNone")}</p>;
  const score = historyScore(history);
  return (
    <div className="goal-history">
      <ol className="goal-history-strip">
        {history.map((entry) => (
          <li
            key={entry.sprintId}
            className={`goal-history-cell goal-${entry.outcome || "unmarked"}`}
            title={`${entry.sprintName}: ${outcomeLabel(entry.outcome)}. ${entry.text}`}
          >
            <span>{entry.sprintName}</span>
          </li>
        ))}
      </ol>
      {score.marked > 0 && <small className="goal-meta">{gt("historyScore", score)}</small>}
    </div>
  );
}
