// The Sprint review dashboard: one dashboard per team whose widgets all follow the current sprint, so the same dashboard
// is right again next sprint. The two charts are pins on a StrideAI board, shown by the StrideAI Visual widget.
import { AdoProject, AdoTeam } from "../../platform/ado";
import { addWidgets, createDashboard, listTeamDashboards, NewWidget } from "../../platform/ado/dashboards";
import { FeatureSettings } from "../switchboard/features";
import { cleanPin, newId, pinToBoard } from "../boards/boards";
import { markdownWidget, strideWidget } from "./catalog";
import { dt } from "./text";
import en from "./text.en";

export const REVIEW_PARTS = ["sprint", "goal", "capacity", "burnup", "flow", "realtime", "notes"] as const;
export type ReviewPart = (typeof REVIEW_PARTS)[number];

/** Parts that show a message instead of data when their feature is off. */
export const PART_FEATURE: Partial<Record<ReviewPart, keyof FeatureSettings>> = {
  goal: "sprintGoals",
  capacity: "capacity",
  realtime: "realTime",
};

export function partAvailable(part: ReviewPart, features: FeatureSettings): boolean {
  const feature = PART_FEATURE[part];
  return !feature || features[feature] === true;
}

export function partLabel(part: ReviewPart): string {
  switch (part) {
    case "sprint":
      return dt("widgetSprint");
    case "goal":
      return dt("widgetGoal");
    case "capacity":
      return dt("widgetCapacity");
    case "burnup":
      return dt("widgetBurnup");
    case "flow":
      return dt("widgetFlow");
    case "realtime":
      return dt("widgetRealtime");
    case "notes":
      return dt("widgetNotes");
  }
}

/** The sprint's backlog items, for the burnup; @CurrentIteration follows the team given with the pin. */
export const SPRINT_WIQL =
  "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.IterationPath] = @CurrentIteration AND [System.WorkItemType] IN GROUP 'Microsoft.RequirementCategory'";

/** A Sprint review dashboard the team already has, in this language or in English. */
export function findReview(dashboards: readonly { id: string; name: string }[]): { id: string; name: string } | undefined {
  const names = new Set([dt("reviewName").toLowerCase(), en.reviewName.toLowerCase()]);
  return dashboards.find((dashboard) => names.has(dashboard.name.trim().toLowerCase()));
}

export interface ReviewResult {
  dashboardId: string;
  created: boolean;
  added: number;
}

/** The widgets for the chosen parts, in the order they are laid out; chart pins are saved first. */
export async function reviewWidgets(
  project: AdoProject,
  team: AdoTeam,
  parts: readonly ReviewPart[],
  userName: string,
): Promise<NewWidget[]> {
  const widgets: NewWidget[] = [];
  const board = dt("boardName", { team: team.name }).slice(0, 60);
  const pinChart = async (tool: string, args: Record<string, unknown>, title: string) => {
    const pin = cleanPin({ id: newId(), tool, args, title, pinnedBy: userName, pinnedAt: new Date().toISOString() });
    if (!pin) throw new Error(`${tool} can't be pinned.`);
    const saved = await pinToBoard(project.id, board, pin);
    // Pinning the same chart again keeps the earlier pin, so take the ID of the one on the board.
    const kept = saved.pins.find((item) => item.tool === pin.tool && JSON.stringify(item.args) === JSON.stringify(pin.args)) || pin;
    return { boardId: saved.id, pinId: kept.id };
  };
  for (const part of parts) {
    if (part === "sprint") widgets.push(strideWidget("sprint", dt("widgetSprint"), {}));
    else if (part === "goal") widgets.push(strideWidget("goal", dt("widgetGoal"), {}));
    else if (part === "capacity")
      widgets.push(strideWidget("capacity", dt("widgetCapacity"), { sprint: "current" }, { columnSpan: 2, rowSpan: 2 }));
    else if (part === "realtime") widgets.push(strideWidget("realtime", dt("widgetRealtime"), {}));
    else if (part === "notes") widgets.push(markdownWidget(dt("widgetNotes"), dt("notesText")));
    else if (part === "burnup") {
      const title = `${dt("widgetBurnup")} · ${team.name}`;
      const ids = await pinChart("get_burnup", { wiql: SPRINT_WIQL, team: team.name, weeks: 2, title }, title);
      widgets.push(strideWidget("visual", title, ids, { columnSpan: 4, rowSpan: 3 }));
    } else if (part === "flow") {
      const title = `${dt("widgetFlow")} · ${team.name}`;
      const ids = await pinChart("get_cumulative_flow", { team: team.name, weeks: 4, title }, title);
      widgets.push(strideWidget("visual", title, ids, { columnSpan: 4, rowSpan: 3 }));
    }
  }
  return widgets;
}

/** Opens the team's Sprint review dashboard when it has one; otherwise creates it with the chosen parts. */
export async function buildSprintReview(
  project: AdoProject,
  team: AdoTeam,
  parts: readonly ReviewPart[],
  userName: string,
): Promise<ReviewResult> {
  const existing = findReview(await listTeamDashboards(project, team));
  if (existing) return { dashboardId: existing.id, created: false, added: 0 };
  const widgets = await reviewWidgets(project, team, parts, userName);
  const dashboard = await createDashboard(project, team, dt("reviewName"), dt("reviewHint"));
  const added = await addWidgets(project, team, dashboard.id, widgets);
  return { dashboardId: dashboard.id, created: true, added };
}
