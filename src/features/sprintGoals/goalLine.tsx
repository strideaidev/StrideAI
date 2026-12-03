// The sprint goal in the StrideAI box of a work item: the goal of the item's sprint in one line, and whether this item
// is one of those that carry it. Nothing shows when the sprint has no goal, or when several teams have one there and
// none of them links the item.
import * as React from "react";
import { AdoProject, getWorkItemsBatch } from "../../platform/ado";
import { loadGoals } from "./goalStore";
import { goalForItem, goalProgress, SprintGoal } from "./goals";
import { outcomeLabel } from "./goalView";
import { readItems } from "./loadGoal";
import { gt } from "./text";

interface Shown {
  id: number;
  goal: SprintGoal;
  linked: boolean;
  percent: number;
}

export function GoalLine({ project, id }: { project: AdoProject; id: number }): React.JSX.Element | null {
  const [shown, setShown] = React.useState<Shown>();

  React.useEffect(() => {
    let active = true;
    (async () => {
      const [goals, items] = await Promise.all([
        loadGoals(project.id),
        getWorkItemsBatch(project, [id], ["System.Id", "System.IterationPath"]),
      ]);
      const found = goalForItem(goals, String(items[0]?.fields["System.IterationPath"] || ""), id);
      if (!found) return;
      const percent = goalProgress(await readItems(project, found.goal.items)).percent;
      if (active) setShown({ id, ...found, percent });
    })().catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project, id]);

  if (!shown || shown.id !== id) return null;
  const { goal } = shown;
  return (
    <p className="box-note box-goal" title={goal.text}>
      <strong>
        {gt("goalLabel")}
        {" · "}
        {goal.outcome ? outcomeLabel(goal.outcome) : `${shown.percent}%`}
      </strong>
      <span>
        {goal.text}
        {shown.linked ? ` (${gt("boxLinked")})` : ""}
      </span>
    </p>
  );
}
