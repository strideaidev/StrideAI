// Workbench: one action on many items at once (a sprint, a saved query, or a list of IDs), from the StrideAI hub.
// Like Studio, it is a front door: the prompt goes through the normal agent loop, cards, and approvals.
import { AdoProject, AdoTeam, getSavedQuery, getWorkItemsBatch, queryByWiql, queryIds, SavedQuery, WorkItem } from "../../platform/ado";
import { escapeWiqlString } from "../../platform/ado/core";
import { getTeamAreas, teamAreaClause, TeamIteration } from "../../platform/ado/teams";
import { MAX_BULK_ITEMS } from "../bulk/bulk";
import type { MessageKey } from "../../i18n";
import type { BuiltInSkillId } from "../../assistant/skills";

export const MAX_WORKBENCH_ITEMS = MAX_BULK_ITEMS;

export type WorkbenchScope =
  | { kind: "sprint"; team: AdoTeam; iteration: TeamIteration }
  | { kind: "query"; query: SavedQuery; team?: AdoTeam }
  | { kind: "ids"; ids: number[] };

export interface WorkbenchAction {
  id: string;
  label: MessageKey;
  description: MessageKey;
  /** {count}, {scope}, {ids}, and {option} are filled in. */
  prompt: MessageKey;
  options?: "lens" | "language";
  skill?: BuiltInSkillId;
}

export const WORKBENCH_ACTIONS: WorkbenchAction[] = [
  {
    id: "health",
    label: "studioHealth",
    description: "workbenchHealthHint",
    prompt: "workbenchHealthPrompt",
    options: "lens",
    skill: "backlog",
  },
  { id: "improve", label: "studioImprove", description: "workbenchImproveHint", prompt: "workbenchImprovePrompt", skill: "bulk" },
  { id: "criteria", label: "studioCriteria", description: "workbenchCriteriaHint", prompt: "workbenchCriteriaPrompt", skill: "bulk" },
  {
    id: "translate",
    label: "studioTranslate",
    description: "workbenchTranslateHint",
    prompt: "workbenchTranslatePrompt",
    options: "language",
    skill: "bulk",
  },
  { id: "digest", label: "workbenchDigest", description: "workbenchDigestHint", prompt: "workbenchDigestPrompt" },
  { id: "duplicates", label: "workbenchDuplicates", description: "workbenchDuplicatesHint", prompt: "workbenchDuplicatesPrompt" },
];

/** "4312, #4313 4320" → [4312, 4313, 4320], unique, in order. */
export function parseIds(text: string): number[] {
  const ids: number[] = [];
  for (const match of text.matchAll(/\d+/g)) {
    const id = Number(match[0]);
    if (id > 0 && Number.isSafeInteger(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

export interface ResolvedScope {
  /** The IDs the action runs on, capped at MAX_WORKBENCH_ITEMS. */
  ids: number[];
  /** How many the scope has before the cap. */
  total: number;
  label: string;
  items: WorkItem[];
}

export function scopeLabel(scope: WorkbenchScope): string {
  if (scope.kind === "sprint") return `${scope.iteration.name} (${scope.team.name})`;
  if (scope.kind === "query") return scope.query.path || scope.query.name;
  return `${scope.ids.length} items`;
}

const PREVIEW_FIELDS = ["System.Id", "System.Title", "System.WorkItemType", "System.State"];

/** Finds the items a scope stands for and loads a short preview of them. */
export async function resolveScope(project: AdoProject, scope: WorkbenchScope): Promise<ResolvedScope> {
  let all: number[];
  if (scope.kind === "ids") all = scope.ids;
  else if (scope.kind === "sprint") {
    const areas = await getTeamAreas(project, scope.team).catch(() => []);
    const areaClause = teamAreaClause(areas);
    all = await queryIds(
      project,
      `SELECT [System.Id] FROM WorkItems WHERE [System.IterationPath] UNDER '${escapeWiqlString(scope.iteration.path)}'${areaClause ? ` AND ${areaClause}` : ""} AND [System.State] <> 'Removed' AND [System.WorkItemType] NOT IN ('Test Case', 'Test Suite', 'Test Plan', 'Shared Steps', 'Shared Parameter') ORDER BY [System.WorkItemType], [System.Id]`,
      500,
    );
  } else {
    const saved = scope.query.wiql ? scope.query : await getSavedQuery(project, scope.query.id);
    if (!saved?.wiql) throw new Error(`The query "${scope.query.name}" has no WIQL to run.`);
    const result = await queryByWiql(project, saved.wiql, scope.team, 500);
    const flat = result.workItems?.map((item) => item.id) || [];
    const linked = (result.workItemRelations || [])
      .flatMap((relation) => [relation.source?.id, relation.target?.id])
      .filter((id): id is number => !!id);
    all = [...new Set([...flat, ...linked])];
  }
  const ids = all.slice(0, MAX_WORKBENCH_ITEMS);
  const items = ids.length ? await getWorkItemsBatch(project, ids, PREVIEW_FIELDS) : [];
  return { ids, total: all.length, label: scopeLabel(scope), items };
}

/** Fills a Workbench prompt template. */
export function workbenchPrompt(template: string, values: { count: number; scope: string; ids: number[]; option?: string }): string {
  return template
    .replace(/\{count\}/g, String(values.count))
    .replace(/\{scope\}/g, values.scope)
    .replace(/\{ids\}/g, values.ids.map((id) => `#${id}`).join(", "))
    .replace(/\{option\}/g, values.option || "");
}

/** Where the Workbench remembers, per browser, whether the person left it open. */
export const WORKBENCH_OPEN_KEY = "strideai:workbench:open";

/**
 * Whether the chat shows the Workbench: in a new chat, when a context menu sent work to it, or when the person left it open.
 * During a conversation it stays out of the way unless asked for.
 */
export function showWorkbench(state: { messages: number; deepLink: boolean; leftOpen: boolean; upload?: boolean }): boolean {
  // A link that asks for a document lands on the upload card; the Workbench would open on top of it.
  if (state.upload && state.messages === 0) return false;
  return state.messages === 0 || state.deepLink || state.leftOpen;
}

export function workbenchLeftOpen(): boolean {
  try {
    return localStorage.getItem(WORKBENCH_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}
