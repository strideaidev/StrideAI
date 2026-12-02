// The parts of the core tools that code loaded with the page also uses: approval cards read the same arguments the tool will,
// undo finds the same wiki page, and the backlog cards look at the same items. They live here so the tool files themselves
// can wait until a tool first runs.
import {
  AdoTeam,
  cleanTestParameters,
  createProjectWiki,
  FileChange,
  getBranchHead,
  getTeamAreas,
  GitRepository,
  listRepositoryItems,
  listWikis,
  mainWiki,
  queryIds,
  teamAreaClause,
  TestParameters,
  TestStep,
  Wiki,
  wikiPagePath,
} from "../../platform/ado";
import {
  AgentContext,
  findTeam,
  htmlToText,
  ids,
  optionalString,
  requireId,
  requireString,
  resolveSprint,
  stateCategories,
  ToolArgs,
  wiqlList,
} from "../toolkit";
import { parseInert } from "../../lib/inertHtml";

export interface PlannedItem {
  ref?: string;
  type: string;
  title: string;
  fields: Record<string, unknown>;
  parentId?: number;
  parentRef?: string;
  testsId?: number;
  relatedIds?: number[];
  steps?: TestStep[];
  parameters?: TestParameters;
}

export function readNewItems(args: ToolArgs): PlannedItem[] {
  const raw = Array.isArray(args.items) ? (args.items as ToolArgs[]) : [];
  if (!raw.length) throw new Error("'items' must contain at least one work item.");
  if (raw.length > 50) throw new Error("Create at most 50 work items at a time.");
  return raw.map((item) => ({
    ref: optionalString(item.ref),
    type: requireString(item.type, "type"),
    title: requireString(item.title, "title"),
    fields:
      item.fields && typeof item.fields === "object" && !Array.isArray(item.fields) ? { ...(item.fields as Record<string, unknown>) } : {},
    parentId: item.parentId === undefined || item.parentId === null ? undefined : requireId(item.parentId),
    parentRef: optionalString(item.parentRef),
    testsId: item.testsId === undefined || item.testsId === null ? undefined : requireId(item.testsId),
    relatedIds: Array.isArray(item.relatedIds) ? [...new Set(item.relatedIds.map(requireId))].slice(0, 10) : undefined,
    steps: Array.isArray(item.steps)
      ? (item.steps as ToolArgs[])
          .filter((step) => sharedStepsOf(step) || optionalString(step.action))
          .map((step) => {
            const sharedStepsId = sharedStepsOf(step);
            return sharedStepsId
              ? { action: "", sharedStepsId }
              : { action: String(step.action).trim(), expected: optionalString(step.expected) };
          })
      : undefined,
    parameters: cleanTestParameters(item.parameters),
  }));
}

const sharedStepsOf = (step: ToolArgs) =>
  typeof step.sharedStepsId === "number" && Number.isInteger(step.sharedStepsId) && step.sharedStepsId > 0 ? step.sharedStepsId : undefined;

const MAX_CHANGED_FILES = 20;

const MAX_CHANGE_BYTES = 400_000;

export function readFileChanges(args: ToolArgs): FileChange[] {
  const raw = Array.isArray(args.changes) ? args.changes : [];
  if (!raw.length) throw new Error("changes must contain at least one file.");
  if (raw.length > MAX_CHANGED_FILES) throw new Error(`At most ${MAX_CHANGED_FILES} files can be changed in one commit.`);
  const changes = raw.map((value, index) => {
    const change = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    const path = requireString(change.path, `changes[${index}].path`);
    const action = change.action === "add" || change.action === "delete" ? change.action : change.action === "edit" ? "edit" : undefined;
    if (!action) throw new Error(`changes[${index}].action must be add, edit, or delete.`);
    const content = typeof change.content === "string" ? change.content : undefined;
    if (action !== "delete" && content === undefined) throw new Error(`changes[${index}] needs the complete file content.`);
    return { path: path.startsWith("/") ? path : `/${path}`, changeType: action, content } as FileChange;
  });
  if (changes.reduce((sum, change) => sum + (change.content?.length || 0), 0) > MAX_CHANGE_BYTES)
    throw new Error("The changes are too large for one commit.");
  return changes;
}

export function pagePath(value: string): string {
  const path = wikiPagePath(value);
  if (!path) throw new Error("A page path such as /Team/Onboarding is required.");
  return path;
}

export async function resolveWiki(ctx: AgentContext, value: unknown, createIfMissing = false): Promise<Wiki> {
  const wikis = await listWikis(ctx.project);
  const wanted = optionalString(value)?.toLowerCase();
  if (wanted) {
    const match = wikis.find(
      (wiki) => wiki.id.toLowerCase() === wanted || wiki.name.toLowerCase() === wanted || wiki.name.toLowerCase() === `${wanted}.wiki`,
    );
    if (!match) throw new Error(`Wiki '${value}' was not found. Wikis: ${wikis.map((wiki) => wiki.name).join(", ") || "none"}.`);
    return match;
  }
  const found = mainWiki(wikis);
  if (found) return found;
  if (createIfMissing) return createProjectWiki(ctx.project);
  throw new Error("This project has no wiki yet.");
}

export type BacklogScope = "backlog" | "sprint" | "ids" | "query";

/** The work items a backlog check looks at: explicit IDs, a WIQL query, a sprint, or the team's open backlog. */
export async function selectBacklogItems(
  ctx: AgentContext,
  args: ToolArgs,
): Promise<{ teamInfo: AdoTeam; scope: BacklogScope; itemIds: number[]; sprintPath?: string; error?: unknown }> {
  const { project } = ctx;
  const teamInfo = await findTeam(project, args.team);
  const states = await stateCategories(project);
  const explicit = ids(args.ids);
  const wiql = optionalString(args.wiql);
  const scope: BacklogScope = explicit.length ? "ids" : wiql ? "query" : args.scope === "sprint" ? "sprint" : "backlog";
  let itemIds = explicit;
  let sprintPath: string | undefined;
  if (scope === "query" && wiql) {
    itemIds = await queryIds(project, wiql, 300);
  } else if (scope === "sprint") {
    const { sprint, iterations } = await resolveSprint(project, teamInfo, optionalString(args.sprint));
    if (!sprint) {
      return {
        teamInfo,
        scope,
        itemIds: [],
        error: {
          error: `Sprint '${optionalString(args.sprint) || "current"}' was not found for team ${teamInfo.name}.`,
          sprints: iterations.map((iteration) => iteration.path).slice(-15),
        },
      };
    }
    sprintPath = sprint.path;
    itemIds = await queryIds(
      project,
      [
        "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
        `AND [System.IterationPath] UNDER '${sprint.path.replace(/'/g, "''")}'`,
        `AND [System.WorkItemType] IN ${wiqlList(states.planningTypes)}`,
        `AND [System.State] NOT IN ${wiqlList(states.statesIn(["Removed"]).concat("Removed"))}`,
      ].join(" "),
      300,
    );
  } else if (scope === "backlog") {
    const areas = await getTeamAreas(project, teamInfo);
    const closed = states.statesIn(["Completed", "Removed"]).concat("Closed", "Done", "Removed");
    itemIds = await queryIds(
      project,
      [
        "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
        areas.length ? `AND ${teamAreaClause(areas)}` : "",
        `AND [System.WorkItemType] IN ${wiqlList(states.requirementTypes)}`,
        `AND [System.State] NOT IN ${wiqlList([...new Set(closed)])}`,
        "ORDER BY [System.ChangedDate] DESC",
      ].join(" "),
      300,
    );
  }
  return { teamInfo, scope, itemIds, sprintPath };
}

export function parseTestSteps(value: unknown): { step: number; action: string; expected: string }[] | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const doc = parseInert(value, "text/xml");
  return Array.from(doc.getElementsByTagName("step")).map((step, index) => {
    const parts = step.getElementsByTagName("parameterizedString");
    return {
      step: index + 1,
      action: htmlToText(parts[0]?.textContent || "", 800),
      expected: htmlToText(parts[1]?.textContent || "", 800),
    };
  });
}

/** Full file tree of the default branch, cached until a new commit lands on it. */
export async function repositoryTree(ctx: AgentContext, repo: GitRepository) {
  const head = await getBranchHead(ctx.project, repo);
  return listRepositoryItems(ctx.project, repo.id, "/", head);
}
