// Sprint goals, the AI draft: reads the backlog items planned in one team's sprint and asks the model once for a goal
// and the items that carry it. Nothing is saved here; the card saves what the person keeps.
import { listProjectTeams } from "../../platform/ado";
import { findTeam, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { localToday } from "../../lib/dates";
import { DRAFT_SPRINT_GOAL, GOAL_TOOLS } from "../oneClick/definitions";
import { AnswerError, askJson, contentLanguageName } from "../oneClick/modelJson";
import { loadGoal } from "./goalStore";
import { draftPrompts, GoalSprint, pickSprint, readDraft } from "./goals";
import { sprintItems, teamSprints } from "./loadGoal";

const named = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** The sprint the person named, by name or path; the current one when they named none. */
function findSprint(sprints: GoalSprint[], wanted: string): GoalSprint | undefined {
  if (!wanted) return pickSprint(sprints, undefined, localToday());
  const value = wanted.replace(/\//g, "\\").toLowerCase();
  return sprints.find(
    (sprint) => sprint.id.toLowerCase() === value || sprint.path.toLowerCase() === value || sprint.name.toLowerCase() === value,
  );
}

export const goalTools: ToolModule = {
  tools: GOAL_TOOLS,
  label(name) {
    return name === DRAFT_SPRINT_GOAL ? t("toolSprintGoal") : undefined;
  },
  async run(ctx, name, args) {
    if (name !== DRAFT_SPRINT_GOAL) return undefined;
    // The Goal tab hands over both IDs at once; in the chat the person names the team and the sprint, or neither.
    const [teamId, sprintId] = named(args.goal).split(".");
    const team = teamId
      ? (await listProjectTeams(ctx.project)).find((entry) => entry.id.toLowerCase() === teamId.toLowerCase())
      : await findTeam(ctx.project, args.team);
    if (!team) return { error: "That team is not in this project anymore." };
    const sprints = await teamSprints(ctx.project, team);
    const sprint = findSprint(sprints, sprintId || named(args.sprint));
    if (!sprint)
      return { error: `${team.name} has no such sprint. Its sprints: ${sprints.map((entry) => entry.name).join(", ") || "none"}.` };
    const planned = await sprintItems(ctx.project, team, sprint);
    if (!planned.length)
      return { error: `${sprint.name} has no backlog items in ${team.name}'s areas yet, so there is nothing to draft a goal from.` };
    const prompts = draftPrompts(sprint, planned, contentLanguageName(ctx));
    const ids = planned.map((item) => item.id);
    const { value: draft } = await askJson(ctx, prompts.system, prompts.user, (json) => {
      try {
        return readDraft(json, ids);
      } catch (error) {
        throw new AnswerError(error instanceof Error ? error.message : String(error));
      }
    });
    const existing = await loadGoal(ctx.project.id, team.id, sprint.id).catch(() => undefined);
    return {
      projectId: ctx.project.id,
      user: ctx.userName,
      team,
      sprint,
      text: draft.text,
      items: draft.items,
      planned,
      ...(existing ? { existing } : {}),
      next: "The draft is shown as a card where the user edits the goal, ticks the items that carry it and saves it. Don't repeat the goal or the items in text.",
    };
  },
};
