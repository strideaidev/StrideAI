// The Sprint goal dashboard widget: the dashboard team's goal for its current sprint, with the ring. It loads in its own
// file the first time a goal widget draws, so the other widgets don't carry it.
import * as React from "react";
import { AdoProject, AdoTeam } from "../../platform/ado";
import { localToday } from "../../lib/dates";
import { FeatureSettings } from "../switchboard/features";
import { loadGoal } from "./goalStore";
import { goalProgress, pickSprint } from "./goals";
import { GoalCard } from "./goalView";
import { readItems, teamSprints } from "./loadGoal";
import { gt } from "./text";

export type GoalWidget = { title: string; message: string } | { title: string; view: React.ReactNode };

export async function loadGoalWidget(project: AdoProject, team: AdoTeam, features: FeatureSettings): Promise<GoalWidget> {
  const title = gt("goalLabel");
  if (!features.sprintGoals) return { title, message: gt("off") };
  const sprint = pickSprint(await teamSprints(project, team), undefined, localToday());
  if (!sprint) return { title, message: gt("noSprints") };
  const goal = await loadGoal(project.id, team.id, sprint.id);
  if (!goal) return { title, message: gt("widgetNoGoal") };
  return { title, view: <GoalCard goal={goal} progress={goalProgress(await readItems(project, goal.items))} ring={64} /> };
}
