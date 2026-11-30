// Measures one unit of a project (the whole project, a team, an area path or a tag) for the maturity score. Every number
// comes from Azure DevOps through a few WIQL queries and REST reads over the last 90 days; no model is involved. Pull
// requests and deployments belong to repositories and pipelines, not area paths, so they are measured project-wide and
// for the chosen deployment pipeline. The result is kept as this month's snapshot so the page can show the trend.
import { findTeam, stateCategories, wiqlList } from "../../assistant/toolkit";
import { POINT_FIELDS } from "../../lib/rollup";
import { localToday } from "../../lib/dates";
import {
  AdoProject,
  AdoTeam,
  findBuildDefinitions,
  getBugType,
  getFieldDefinitions,
  getTeamAreas,
  getWorkItemsMany,
  listPullRequests,
  listTeamIterations,
  PullRequest,
  queryByWiql,
  queryIds,
  teamAreaClause,
  WorkItem,
} from "../../platform/ado";
import { escapeWiqlString, projectApi, request } from "../../platform/ado/core";
import { extensionData } from "../../platform/extensionData";
import {
  assess,
  Assessment,
  deliveryNumbers,
  Measured,
  median,
  percent,
  Run,
  Snapshot,
  snapshotOf,
  throughputVariation,
  Trend,
  trendOf,
  withSnapshot,
} from "./maturity";

export const WINDOW_DAYS = 90;
const DAY = 86_400_000;
const MAX_ITEMS = 1000;
const MAX_PRS = 200;
const ACCEPTANCE = "Microsoft.VSTS.Common.AcceptanceCriteria";
const ACTIVATED = "Microsoft.VSTS.Common.ActivatedDate";
const CLOSED = "Microsoft.VSTS.Common.ClosedDate";

export type MaturityUnit =
  { kind: "project" } | { kind: "team"; team: string } | { kind: "area"; path: string } | { kind: "tag"; tag: string };

export interface MaturityResult extends Assessment {
  unit: MaturityUnit & { label: string };
  pipeline?: string;
  windowDays: number;
  month: string;
  trend: Trend[];
  generated: string;
  summary: string;
}

export function unitLabel(unit: MaturityUnit, projectName: string): string {
  return unit.kind === "team" ? unit.team : unit.kind === "area" ? unit.path : unit.kind === "tag" ? unit.tag : projectName;
}

/** A short id that is safe in a document id: the unit kind plus a hash of its value. */
export function unitKey(unit: MaturityUnit): string {
  const text = unit.kind === "team" ? unit.team : unit.kind === "area" ? unit.path : unit.kind === "tag" ? unit.tag : "";
  let hash = 2166136261;
  for (const char of text.toLowerCase()) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return `${unit.kind}-${hash.toString(36)}`;
}

async function unitClause(project: AdoProject, unit: MaturityUnit): Promise<{ clause: string; team?: AdoTeam }> {
  if (unit.kind === "team") {
    const team = await findTeam(project, unit.team);
    const areas = await getTeamAreas(project, team);
    return { clause: areas.length ? ` AND ${teamAreaClause(areas)}` : "", team };
  }
  if (unit.kind === "area") return { clause: ` AND [System.AreaPath] UNDER '${escapeWiqlString(unit.path)}'` };
  if (unit.kind === "tag") return { clause: ` AND [System.Tags] CONTAINS '${escapeWiqlString(unit.tag)}'` };
  return { clause: "" };
}

const date = (value: unknown) => {
  const parsed = Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : undefined;
};

async function readItems(project: AdoProject, ids: number[], fields: string[]): Promise<WorkItem[]> {
  if (!ids.length) return [];
  // A field the process lacks fails the whole read, so fall back to every field.
  return getWorkItemsMany(project, ids.slice(0, MAX_ITEMS), fields).catch(() => getWorkItemsMany(project, ids.slice(0, MAX_ITEMS), []));
}

async function backlogAndFlow(project: AdoProject, base: string, now: number, measured: Measured): Promise<void> {
  const states = await stateCategories(project);
  const definitions = await getFieldDefinitions(project).catch(() => new Map());
  const has = (field: string) => definitions.has(field.toLowerCase());
  const sizeField = POINT_FIELDS.find(has);
  const types = `[System.WorkItemType] IN ${wiqlList(states.requirementTypes)}`;
  const open = wiqlList([...states.statesIn(["Proposed", "InProgress", "Resolved"]), "New", "Active"]);
  const done = wiqlList([...states.statesIn(["Completed"]), "Closed", "Done"]);
  const since = new Date(now - WINDOW_DAYS * DAY).toISOString().slice(0, 10);
  const [openIds, closedIds] = await Promise.all([
    queryIds(project, `${base} AND ${types} AND [System.State] IN ${open}`, MAX_ITEMS),
    queryIds(project, `${base} AND ${types} AND [System.State] IN ${done} AND [System.ChangedDate] >= '${since}'`, MAX_ITEMS),
  ]);
  const [openItems, closedItems] = await Promise.all([
    readItems(project, openIds, [
      "System.State",
      "System.WorkItemType",
      "System.CreatedDate",
      "System.AssignedTo",
      "System.Description",
      ...(has(ACCEPTANCE) ? [ACCEPTANCE] : []),
      ...(sizeField ? [sizeField] : []),
    ]),
    readItems(project, closedIds, [
      "System.CreatedDate",
      ...(has(ACTIVATED) ? [ACTIVATED] : []),
      ...(has(CLOSED) ? [CLOSED] : []),
      "Microsoft.VSTS.Common.StateChangeDate",
    ]),
  ]);
  const text = (value: unknown) =>
    String(value ?? "")
      .replace(/<[^>]+>/g, " ")
      .trim();
  if (openItems.length) {
    measured.acceptanceCriteria = percent(openItems.filter((item) => text(item.fields[ACCEPTANCE]).length > 10).length, openItems.length);
    if (sizeField) measured.estimated = percent(openItems.filter((item) => Number(item.fields[sizeField]) > 0).length, openItems.length);
    measured.stale = percent(
      openItems.filter((item) => (date(item.fields["System.CreatedDate"]) ?? now) < now - 180 * DAY).length,
      openItems.length,
    );
    const inProgress = openItems.filter(
      (item) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) === "InProgress",
    );
    const people = new Set(inProgress.map((item) => JSON.stringify(item.fields["System.AssignedTo"] ?? "")).filter((who) => who !== '""'));
    if (people.size) measured.wipPerPerson = inProgress.filter((item) => item.fields["System.AssignedTo"]).length / people.size;
  }
  const closedAt = closedItems
    .map((item) => ({
      start: date(item.fields[ACTIVATED]) ?? date(item.fields["System.CreatedDate"]),
      end: date(item.fields[CLOSED]) ?? date(item.fields["Microsoft.VSTS.Common.StateChangeDate"]),
    }))
    .filter(
      (entry): entry is { start: number | undefined; end: number } => entry.end !== undefined && entry.end >= now - WINDOW_DAYS * DAY,
    );
  const cycle = median(
    closedAt.filter((entry) => entry.start !== undefined && entry.end >= entry.start!).map((entry) => (entry.end - entry.start!) / DAY),
  );
  if (cycle !== undefined) measured.cycleTime = cycle;
  const variation = throughputVariation(
    closedAt.map((entry) => entry.end),
    now,
    Math.floor(WINDOW_DAYS / 7),
  );
  if (variation !== undefined) measured.throughputStability = variation;
}

async function quality(project: AdoProject, base: string, now: number, measured: Measured): Promise<void> {
  const states = await stateCategories(project);
  const since = new Date(now - WINDOW_DAYS * DAY).toISOString().slice(0, 10);
  const bugType = (await getBugType(project).catch(() => undefined)) || "Bug";
  const bugs = wiqlList([bugType]);
  const done = wiqlList([...states.statesIn(["Completed"]), "Closed", "Done"]);
  const [created, closed] = await Promise.all([
    queryIds(project, `${base} AND [System.WorkItemType] IN ${bugs} AND [System.CreatedDate] >= '${since}'`, MAX_ITEMS),
    queryIds(
      project,
      `${base} AND [System.WorkItemType] IN ${bugs} AND [System.State] IN ${done} AND [Microsoft.VSTS.Common.ClosedDate] >= '${since}'`,
      MAX_ITEMS,
    ).catch(() =>
      queryIds(
        project,
        `${base} AND [System.WorkItemType] IN ${bugs} AND [System.State] IN ${done} AND [System.ChangedDate] >= '${since}'`,
        MAX_ITEMS,
      ),
    ),
  ]);
  if (created.length) measured.bugBalance = closed.length / created.length;
  else if (closed.length) measured.bugBalance = 1;
  const stories = states.requirementTypes.filter((type) => type.toLowerCase() !== bugType.toLowerCase());
  const storyClause = `[System.WorkItemType] IN ${wiqlList(stories.length ? stories : states.requirementTypes)} AND [System.State] IN ${done} AND [System.ChangedDate] >= '${since}'`;
  const closedStories = await queryIds(project, `${base} AND ${storyClause}`, MAX_ITEMS);
  if (!closedStories.length) return;
  const linkBase = base.replace(/^SELECT \[System\.Id\] FROM WorkItems WHERE /, "").replace(/\[System\./g, "[Source].[System.");
  const tested = await queryByWiql(
    project,
    `SELECT [System.Id] FROM WorkItemLinks WHERE (${linkBase} AND ${storyClause.replace(/\[System\./g, "[Source].[System.")}) AND ([System.Links.LinkType] = 'Microsoft.VSTS.Common.TestedBy-Forward') MODE (MustContain)`,
    undefined,
    MAX_ITEMS * 4,
  ).catch(() => undefined);
  if (!tested) return;
  const withTests = new Set(
    (tested.workItemRelations || []).filter((relation) => relation.source && relation.target).map((relation) => relation.source!.id),
  );
  measured.storiesWithTests = percent(closedStories.filter((id) => withTests.has(id)).length, closedStories.length);
}

async function predictability(
  project: AdoProject,
  team: AdoTeam | undefined,
  base: string,
  now: number,
  measured: Measured,
): Promise<void> {
  if (!team) {
    measured.sprintDone = "teamOnly";
    return;
  }
  const states = await stateCategories(project);
  const finished = (await listTeamIterations(project, team))
    .filter((iteration) => (date(iteration.attributes?.finishDate) ?? Infinity) < now)
    .sort((a, b) => (date(a.attributes?.finishDate) ?? 0) - (date(b.attributes?.finishDate) ?? 0))
    .slice(-3);
  if (!finished.length) return;
  const types = `[System.WorkItemType] IN ${wiqlList(states.requirementTypes)}`;
  const done = wiqlList([...states.statesIn(["Completed"]), "Closed", "Done"]);
  let total = 0;
  let completed = 0;
  for (const sprint of finished) {
    const end = new Date((date(sprint.attributes?.finishDate) ?? now) + DAY).toISOString().slice(0, 10);
    const inSprint = `${base} AND ${types} AND [System.IterationPath] UNDER '${escapeWiqlString(sprint.path)}' AND [System.State] <> 'Removed'`;
    const [all, closed] = await Promise.all([
      queryIds(project, `${inSprint} ASOF '${end}T00:00:00Z'`, MAX_ITEMS),
      queryIds(project, `${inSprint} AND [System.State] IN ${done} ASOF '${end}T00:00:00Z'`, MAX_ITEMS),
    ]);
    total += all.length;
    completed += closed.length;
  }
  if (total) measured.sprintDone = percent(completed, total);
}

async function delivery(project: AdoProject, pipeline: string | undefined, now: number, measured: Measured): Promise<string | undefined> {
  if (!pipeline) {
    measured.deployFrequency = measured.changeFailure = measured.restoreTime = "noPipeline";
    return undefined;
  }
  const definitions = await findBuildDefinitions(project, pipeline);
  const definition = definitions.find((entry) => entry.name.toLowerCase() === pipeline.toLowerCase()) || definitions[0];
  if (!definition) throw new Error(`No pipeline named '${pipeline}' was found.`);
  const since = new Date(now - WINDOW_DAYS * DAY).toISOString();
  const result = await request<{ value?: { result?: string; finishTime?: string }[] }>(
    projectApi(
      project,
      `build/builds?definitions=${definition.id}&statusFilter=completed&minTime=${encodeURIComponent(since)}&$top=1000&api-version=7.1`,
    ),
  );
  const runs: Run[] = (result.value || []).flatMap((run) => {
    const finished = date(run.finishTime);
    const outcome = String(run.result || "").toLowerCase();
    if (finished === undefined || outcome === "canceled") return [];
    return [{ finished, succeeded: outcome === "succeeded" || outcome === "partiallysucceeded" }];
  });
  const numbers = deliveryNumbers(runs, WINDOW_DAYS);
  measured.deployFrequency = numbers.perWeek;
  if (numbers.failure !== undefined) measured.changeFailure = numbers.failure;
  if (numbers.restore !== undefined) measured.restoreTime = numbers.restore;
  return definition.name;
}

async function review(project: AdoProject, now: number, measured: Measured): Promise<void> {
  const prs: PullRequest[] = [];
  for (let skip = 0; skip < MAX_PRS; skip += 50) {
    const page = await listPullRequests(project, { status: "completed", top: 50, skip });
    prs.push(...page);
    if (page.length < 50 || page.some((pr) => (date(pr.closedDate) ?? now) < now - WINDOW_DAYS * DAY)) break;
  }
  const recent = prs.filter((pr) => (date(pr.closedDate) ?? 0) >= now - WINDOW_DAYS * DAY);
  if (!recent.length) return;
  const hours = median(
    recent.flatMap((pr) => {
      const [start, end] = [date(pr.creationDate), date(pr.closedDate)];
      return start !== undefined && end !== undefined && end >= start ? [(end - start) / 3_600_000] : [];
    }),
  );
  if (hours !== undefined) measured.reviewTime = hours;
  measured.approvedByOthers = percent(
    recent.filter((pr) => (pr.reviewers || []).some((reviewer) => reviewer.vote >= 5 && reviewer.id !== pr.createdBy?.id)).length,
    recent.length,
  );
}

const COLLECTION = "strideai-maturity";
const SCOPE = { scopeType: "Default" };

async function loadSnapshots(projectId: string, key: string): Promise<Snapshot[]> {
  try {
    const doc = (await (await extensionData()).getDocument(COLLECTION, `${projectId}-${key}`, SCOPE)) as { snapshots?: Snapshot[] };
    return Array.isArray(doc?.snapshots) ? doc.snapshots : [];
  } catch {
    return [];
  }
}

async function saveSnapshots(projectId: string, key: string, snapshots: Snapshot[]): Promise<void> {
  await (await extensionData()).setDocument(COLLECTION, { id: `${projectId}-${key}`, snapshots, __etag: -1 }, SCOPE);
}

/** A unit someone saved on the Maturity page for everyone in the project, with its deployment pipeline. */
export interface SavedUnit {
  kind: "project" | "team" | "area" | "tag";
  value: string;
  pipeline: string;
}

const MAX_SAVED = 20;
const savedId = (projectId: string) => `${projectId}--saved-units`;
const sameUnit = (a: SavedUnit, b: SavedUnit) => a.kind === b.kind && a.value.toLowerCase() === b.value.toLowerCase();

/** Only well-formed units, at most 20, without duplicates; anything else in the shared document is dropped. */
export function cleanSavedUnits(value: unknown): SavedUnit[] {
  const units: SavedUnit[] = [];
  for (const entry of Array.isArray(value) ? value : []) {
    const raw = (entry && typeof entry === "object" ? entry : {}) as Partial<SavedUnit>;
    if (!["project", "team", "area", "tag"].includes(String(raw.kind))) continue;
    const unit: SavedUnit = {
      kind: raw.kind as SavedUnit["kind"],
      value:
        raw.kind === "project"
          ? ""
          : String(raw.value || "")
              .trim()
              .slice(0, 200),
      pipeline: String(raw.pipeline || "")
        .trim()
        .slice(0, 200),
    };
    if ((unit.kind === "project" || unit.value) && !units.some((other) => sameUnit(other, unit))) units.push(unit);
  }
  return units.slice(0, MAX_SAVED);
}

/** The units saved for the project; none when they can't be read. */
export async function loadSavedUnits(projectId: string): Promise<SavedUnit[]> {
  try {
    const doc = (await (await extensionData()).getDocument(COLLECTION, savedId(projectId), SCOPE)) as { units?: unknown };
    return cleanSavedUnits(doc?.units);
  } catch {
    return [];
  }
}

/** Adds or removes one unit and returns the list as saved; read again first, so two people saving at once both count. */
export async function changeSavedUnits(projectId: string, unit: SavedUnit, add: boolean): Promise<SavedUnit[]> {
  const current = await loadSavedUnits(projectId);
  const rest = current.filter((other) => !sameUnit(other, unit));
  const units = cleanSavedUnits(add ? [...rest, unit] : rest);
  await (await extensionData()).setDocument(COLLECTION, { id: savedId(projectId), units, __etag: -1 }, SCOPE);
  return units;
}

/** Runs one part; a part that can't be read marks its numbers as no access instead of failing the whole score. */
async function part(run: () => Promise<unknown>, ids: (keyof Measured)[], measured: Measured): Promise<void> {
  try {
    await run();
  } catch {
    for (const id of ids) if (measured[id] === undefined) measured[id] = "noAccess";
  }
}

export async function loadMaturity(project: AdoProject, unit: MaturityUnit, pipeline?: string, now = Date.now()): Promise<MaturityResult> {
  const { clause, team } = await unitClause(project, unit);
  const base = `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project${clause}`;
  const measured: Measured = {};
  let pipelineName: string | undefined;
  await Promise.all([
    part(
      () => backlogAndFlow(project, base, now, measured),
      ["acceptanceCriteria", "estimated", "stale", "cycleTime", "throughputStability", "wipPerPerson"],
      measured,
    ),
    part(() => quality(project, base, now, measured), ["bugBalance", "storiesWithTests"], measured),
    part(() => predictability(project, team, base, now, measured), ["sprintDone"], measured),
    part(
      async () => (pipelineName = await delivery(project, pipeline, now, measured)),
      ["deployFrequency", "changeFailure", "restoreTime"],
      measured,
    ),
    part(() => review(project, now, measured), ["reviewTime", "approvedByOthers"], measured),
  ]);
  const assessment = assess(measured);
  const month = localToday().slice(0, 7);
  const key = unitKey(unit);
  const snapshots = withSnapshot(await loadSnapshots(project.id, key), snapshotOf(month, assessment));
  await saveSnapshots(project.id, key, snapshots).catch(() => undefined);
  return {
    unit: { ...unit, label: unitLabel(unit, project.name) },
    ...(pipelineName ? { pipeline: pipelineName } : {}),
    windowDays: WINDOW_DAYS,
    month,
    ...assessment,
    trend: trendOf(snapshots, month),
    generated: new Date(now).toISOString(),
    summary:
      "Scores are computed in code from the last 90 days. The card shows every number; name the weakest dimensions and the two or three concrete improvements that would raise them, and don't repeat the numbers.",
  };
}
