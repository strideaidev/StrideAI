// Notify me: the alerts StrideAI offers, turned into Azure DevOps subscriptions. Every alert is the person's own, goes
// by email from Azure DevOps, and leaves out the person's own changes. StrideAI runs nothing in the background.
import { AdoProject, AdoTeam, getTeamAreas, getWorkItemsBatch, listProjectTeams, queryByWiql, TeamArea } from "../../platform/ado";
import { AlertClause, createAlert, ExpressionAlert, listMyAlerts, MAX_ALERTS, MAX_FOLLOWS } from "../../platform/ado/notifications";
import { at } from "./text";

export const WORK_ITEM_CHANGED = "ms.vss-work.workitem-changed-event";
export const BUILD_COMPLETED = "ms.vss-build.build-completed-event";

export type AlertRequest =
  | { kind: "state"; team: AdoTeam; state: string }
  | { kind: "bug"; team: AdoTeam; priority?: number }
  | { kind: "pipeline"; pipeline: string };

export const ALERT_KINDS = ["state", "bug", "pipeline"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

const NOT_ME: AlertClause = { logicalOperator: "And", fieldName: "Authorized As", operator: "<>", value: "[Me]" };

/** The team's area paths as clauses, bracketed together; empty when the team has none. */
function areaClauses(areas: readonly TeamArea[]): AlertClause[] {
  return areas.slice(0, 20).map((area, index) => ({
    logicalOperator: index === 0 ? "And" : "Or",
    fieldName: "Area Path",
    operator: area.includeChildren ? "Under" : "=",
    value: area.value,
  }));
}

/** Joins clause runs, bracketing each run of area clauses so "Or" stays inside it. */
function withAreas(before: AlertClause[], areas: AlertClause[], after: AlertClause[]): Pick<ExpressionAlert, "clauses" | "groups"> {
  const clauses = [...before, ...areas, ...after];
  const groups = areas.length > 1 ? [{ start: before.length + 1, end: before.length + areas.length }] : [];
  return { clauses, groups };
}

/** The subscription for an alert, with its description in the person's language. */
export function buildAlert(request: AlertRequest, areas: readonly TeamArea[] = []): ExpressionAlert {
  if (request.kind === "pipeline") {
    const pipeline = request.pipeline.trim();
    if (!pipeline) throw new Error("Name the pipeline.");
    return {
      kind: "expression",
      description: at("descPipeline", { pipeline }),
      eventType: BUILD_COMPLETED,
      clauses: [
        { fieldName: "Status", operator: "=", value: "Failed" },
        { logicalOperator: "And", fieldName: "Definition name", operator: "=", value: pipeline },
      ],
    };
  }
  if (request.kind === "state") {
    const state = request.state.trim();
    if (!state) throw new Error("Name the state.");
    return {
      kind: "expression",
      description: at("descState", { team: request.team.name, state }),
      eventType: WORK_ITEM_CHANGED,
      ...withAreas([{ fieldName: "State", operator: "Changes to", value: state }], areaClauses(areas), [NOT_ME]),
    };
  }
  const priority =
    request.priority && Number.isInteger(request.priority) && request.priority > 0 && request.priority < 5 ? request.priority : undefined;
  return {
    kind: "expression",
    description: priority ? at("descBugPriority", { team: request.team.name, priority }) : at("descBug", { team: request.team.name }),
    eventType: WORK_ITEM_CHANGED,
    ...withAreas(
      [
        { fieldName: "Work Item Type", operator: "=", value: "Bug" },
        // A new item is one whose state changes from nothing, as in Azure DevOps' own "A work item is created".
        { logicalOperator: "And", fieldName: "State", operator: "Changes from", value: "" },
        ...(priority ? [{ logicalOperator: "And" as const, fieldName: "Priority", operator: "=", value: String(priority) }] : []),
      ],
      areaClauses(areas),
      [NOT_ME],
    ),
  };
}

async function checkRoom(project: AdoProject): Promise<void> {
  const alerts = (await listMyAlerts(project)).filter((alert) => !alert.follow);
  if (alerts.length >= MAX_ALERTS) throw new Error(at("limit", { count: MAX_ALERTS }));
}

/** Creates the alert for the signed-in person. */
export async function addAlert(project: AdoProject, request: AlertRequest) {
  await checkRoom(project);
  const areas = request.kind === "pipeline" ? [] : await getTeamAreas(project, request.team);
  return createAlert(project, buildAlert(request, areas));
}

/** A team by ID or name. */
export async function teamFor(project: AdoProject, wanted: string): Promise<AdoTeam> {
  const teams = await listProjectTeams(project);
  const key = wanted.trim().toLowerCase();
  const team = teams.find((item) => item.id.toLowerCase() === key || item.name.toLowerCase() === key);
  if (!team) throw new Error(`Team '${wanted}' was not found. Teams: ${teams.map((item) => item.name).join(", ")}`);
  return team;
}

/** The item and everything below it, at most MAX_FOLLOWS. */
export async function itemAndBelow(project: AdoProject, rootId: number): Promise<{ ids: number[]; more: number }> {
  const tree = await queryByWiql(
    project,
    `SELECT [System.Id] FROM WorkItemLinks WHERE [Source].[System.Id] = ${rootId} AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward' MODE (Recursive)`,
    undefined,
    1000,
  );
  const below = (tree.workItemRelations || []).map((relation) => relation.target?.id).filter((id): id is number => !!id && id !== rootId);
  const all = [rootId, ...new Set(below)];
  return { ids: all.slice(0, MAX_FOLLOWS), more: Math.max(0, all.length - MAX_FOLLOWS) };
}

/** Follows the item and everything below it, skipping items the person already follows through StrideAI. */
export async function followBelow(project: AdoProject, rootId: number): Promise<{ followed: number; more: number }> {
  const { ids, more } = await itemAndBelow(project, rootId);
  const existing = new Set((await listMyAlerts(project)).filter((alert) => alert.follow).map((alert) => alert.title.match(/#(\d+)/)?.[1]));
  const wanted = ids.filter((id) => !existing.has(String(id)));
  const titles = new Map(
    (await getWorkItemsBatch(project, wanted, ["System.Id", "System.Title"])).map((item) => [
      item.id,
      String(item.fields["System.Title"] || ""),
    ]),
  );
  let followed = 0;
  for (const id of wanted) {
    await createAlert(project, {
      kind: "follow",
      description: at("descFollow", { id, title: titles.get(id) || "" }).slice(0, 200),
      workItemId: id,
    });
    followed++;
  }
  return { followed, more };
}
