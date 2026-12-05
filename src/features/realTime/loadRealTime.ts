// Reads what real time needs and hands it to the pure calculation: the items (one work item, the stories below a
// Feature or Epic, or a team's sprint), each item's updates, the pull requests and builds linked to it, and the team's
// working days. Project administrators get everyone's per-person totals; everyone else gets team totals and their own row.
import { AgentContext, findTeam, optionalString, requireId, stateCategories, ToolArgs } from "../../assistant/toolkit";
import { selectBacklogItems } from "../../assistant/tools/shared";
import { mapLimit } from "../../lib/async";
import {
  AdoProject,
  AdoTeam,
  analyticsByIds,
  canManageProjectSettings,
  getBuild,
  getPullRequest,
  getWorkItem,
  getWorkItemsMany,
  getWorkItemsWithRelations,
  getWorkItemUpdates,
  getTeamDaysOff,
  listTeamIterations,
  queryByWiql,
  WorkItem,
  WorkItemUpdate,
} from "../../platform/ado";
import { teamSetup } from "../capacity/teamSetup";
import { daysIn } from "../../lib/calendar";
import { workHours } from "../switchboard/features";
import {
  DEFAULT_CALENDAR,
  ItemTimeline,
  PrSpan,
  RealTimeItemInput,
  RealTimeSummary,
  snapshotsOf,
  summarize,
  who,
  WorkingCalendar,
} from "./realTime";

/** The most items measured at once when each one costs a read of its history (no Analytics). */
export const MAX_ITEMS = 40;
/** The most items measured at once when Analytics answers all their histories in a few queries. */
export const MAX_ITEMS_ANALYTICS = 200;
const MAX_DESCENDANTS = 400;
const MAX_LINKS = 80;
const ORIGINAL_ESTIMATE = "Microsoft.VSTS.Scheduling.OriginalEstimate";
const COMPLETED_WORK = "Microsoft.VSTS.Scheduling.CompletedWork";
const FIELDS = ["System.Id", "System.Title", "System.WorkItemType", "System.State", "System.AssignedTo", ORIGINAL_ESTIMATE, COMPLETED_WORK];

export type RealTimeScope = { kind: "item"; id: number; type: string; title: string } | { kind: "sprint"; team: string; sprint: string };

export interface RealTimeResult extends RealTimeSummary {
  scope: RealTimeScope;
  calendar: WorkingCalendar;
  estimate?: number;
  completed?: number;
  /** More items than were measured; the rest are left out. */
  truncated?: number;
  /** Other people's totals exist but are shown to project administrators only. */
  peopleHidden?: boolean;
  /** Linked pull requests or builds that could not be read with this person's access. */
  partial?: boolean;
  generated: string;
  summary: string;
}

/** The most sprints whose days off are read for one result. */
const MAX_SPRINTS = 12;

/** The team's days off in the sprints from `since` until today, as YYYY-MM-DD; none when they can't be read. */
export async function teamDaysOffSince(project: AdoProject, team: AdoTeam, since: number): Promise<string[]> {
  const iterations = await listTeamIterations(project, team).catch(() => []);
  const from = new Date(since).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const overlapping = iterations
    .filter((iteration) => {
      const start = iteration.attributes?.startDate?.slice(0, 10);
      const finish = iteration.attributes?.finishDate?.slice(0, 10);
      return !!start && !!finish && finish >= from && start <= today;
    })
    .slice(-MAX_SPRINTS);
  const ranges = (await mapLimit(overlapping, 4, (iteration) => getTeamDaysOff(project, team, iteration.id))).flat();
  return [...daysIn(ranges)].sort();
}

/** The links an item has now, from its updates: each ArtifactLink added and not removed again. */
export function artifactLinks(updates: readonly WorkItemUpdate[]): string[] {
  const links = new Set<string>();
  for (const update of updates) {
    for (const relation of update.relations?.added || []) if (relation.rel === "ArtifactLink") links.add(relation.url);
    for (const relation of update.relations?.removed || []) if (relation.rel === "ArtifactLink") links.delete(relation.url);
  }
  return [...links];
}

interface RevisionRow {
  WorkItemId: number;
  Revision: number;
  ChangedDate?: string;
  State?: string | null;
  Blocked?: string | null;
  TagNames?: string | null;
  AssignedTo?: { UserName?: string | null } | null;
}

/**
 * Every item's history from Analytics, shaped like REST updates (only the fields real time reads, and only when they
 * changed), so the calculation stays the same. Links come from the items as they are now.
 */
export async function historiesFromAnalytics(
  project: AdoProject,
  ids: number[],
): Promise<{ updates: WorkItemUpdate[][]; links: string[][] }> {
  const rows = await analyticsByIds<RevisionRow>(
    project,
    ids,
    (idFilter) =>
      `WorkItemRevisions?$filter=${idFilter}&$select=WorkItemId,Revision,ChangedDate,State,Blocked,TagNames&$expand=AssignedTo($select=UserName)&$orderby=WorkItemId,Revision`,
  );
  if (!rows.length) throw new Error("Analytics has no history for these items yet.");
  const byItem = new Map<number, RevisionRow[]>();
  for (const row of rows) byItem.set(row.WorkItemId, [...(byItem.get(row.WorkItemId) || []), row]);
  const updates = ids.map((id) => {
    const list = (byItem.get(id) || []).sort((a, b) => a.Revision - b.Revision);
    let previous: RevisionRow | undefined;
    return list.map((row) => {
      const fields: NonNullable<WorkItemUpdate["fields"]> = { "System.ChangedDate": { newValue: row.ChangedDate } };
      const changed = <K extends keyof RevisionRow>(key: K) => !previous || (previous[key] ?? null) !== (row[key] ?? null);
      if (changed("State") && row.State) fields["System.State"] = { newValue: row.State };
      const person = row.AssignedTo?.UserName || undefined;
      if (!previous || (previous.AssignedTo?.UserName || undefined) !== person)
        fields["System.AssignedTo"] = { newValue: person ? { displayName: person } : undefined };
      if (changed("Blocked")) fields["Microsoft.VSTS.CMMI.Blocked"] = { newValue: row.Blocked ?? undefined };
      if (changed("TagNames")) fields["System.Tags"] = { newValue: row.TagNames ?? undefined };
      previous = row;
      return { rev: row.Revision, revisedDate: row.ChangedDate, fields };
    });
  });
  const current = await getWorkItemsWithRelations(project, ids);
  const relationsOf = new Map(current.map((item) => [item.id, item.relations || []]));
  const links = ids.map((id) =>
    (relationsOf.get(id) || []).filter((relation) => relation.rel === "ArtifactLink").map((relation) => relation.url),
  );
  return { updates, links };
}

export function linkIds(links: readonly string[], kind: "pullRequest" | "build"): number[] {
  const pattern = kind === "pullRequest" ? /vstfs:\/\/\/Git\/PullRequestId\/(?:[^/]+\/){2}(\d+)/i : /vstfs:\/\/\/Build\/Build\/(\d+)/i;
  return [
    ...new Set(links.map((link) => Number(pattern.exec(decodeURIComponent(link))?.[1])).filter((id) => Number.isSafeInteger(id) && id > 0)),
  ];
}

const number = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && value !== null && value !== "" ? parsed : undefined;
};

async function descendants(project: AdoProject, rootId: number): Promise<number[]> {
  const tree = await queryByWiql(
    project,
    `SELECT [System.Id] FROM WorkItemLinks WHERE [Source].[System.Id] = ${rootId} AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward' MODE (Recursive)`,
    undefined,
    MAX_DESCENDANTS,
  );
  return [
    ...new Set((tree.workItemRelations || []).map((relation) => relation.target?.id).filter((id): id is number => !!id && id !== rootId)),
  ];
}

export async function getRealTime(ctx: AgentContext, args: ToolArgs): Promise<RealTimeResult> {
  if (ctx.features && ctx.features.realTime === false) throw new Error("Real time is turned off for this project in Settings > Features.");
  const project = ctx.project;
  const states = await stateCategories(project);
  const isRequirement = (type: string) => states.requirementTypes.some((name) => name.toLowerCase() === type.toLowerCase());
  const rawId = args.id ?? args.workItemId;
  let scope: RealTimeScope;
  let measured: WorkItem[];
  let all: WorkItem[];
  if (rawId !== undefined && rawId !== null && rawId !== "") {
    const id = requireId(rawId);
    const [root, below] = await Promise.all([getWorkItem(project, id), descendants(project, id)]);
    const children = below.length ? await getWorkItemsMany(project, below, FIELDS).catch(() => getWorkItemsMany(project, below, [])) : [];
    const type = String(root.fields["System.WorkItemType"] || "");
    scope = { kind: "item", id, type, title: String(root.fields["System.Title"] || "") };
    const stories = children.filter((item) => isRequirement(String(item.fields["System.WorkItemType"] || "")));
    // A story or bug is measured itself; a Feature or Epic through the stories and bugs below it.
    measured = isRequirement(type) || !stories.length ? [root] : stories;
    all = [root, ...children];
  } else {
    const selected = await selectBacklogItems(ctx, { scope: "sprint", team: args.team, sprint: args.sprint });
    if (selected.error) throw new Error(String((selected.error as { error?: unknown }).error || "The sprint was not found."));
    all = selected.itemIds.length
      ? await getWorkItemsMany(project, selected.itemIds, FIELDS).catch(() => getWorkItemsMany(project, selected.itemIds, []))
      : [];
    measured = all.filter((item) => isRequirement(String(item.fields["System.WorkItemType"] || "")));
    scope = { kind: "sprint", team: selected.teamInfo.name, sprint: selected.sprintPath || "" };
  }
  // Analytics reads every history in a few queries, so more items fit; without it each item costs one request.
  const fromAnalytics = await historiesFromAnalytics(
    project,
    measured.slice(0, MAX_ITEMS_ANALYTICS).map((item) => item.id),
  ).catch(() => undefined);
  const limit = fromAnalytics ? MAX_ITEMS_ANALYTICS : MAX_ITEMS;
  const truncated = measured.length > limit ? measured.length - limit : undefined;
  measured = measured.slice(0, limit);

  const team = await findTeam(project, scope.kind === "sprint" ? scope.team : optionalString(args.team)).catch(() => undefined);
  const workingDays = team ? (await teamSetup(project, team).catch(() => undefined))?.workingDays : undefined;
  const hours = workHours(ctx.features || {});
  const calendar: WorkingCalendar = {
    ...DEFAULT_CALENDAR,
    startHour: hours.workStart,
    endHour: hours.workEnd,
    ...(workingDays?.length ? { workingDays } : {}),
  };

  const histories =
    fromAnalytics?.updates ??
    (await mapLimit(measured, 6, (item) => getWorkItemUpdates(project, item.id).catch(() => [] as WorkItemUpdate[])));
  const links = fromAnalytics?.links ?? histories.map(artifactLinks);
  const prIds = [...new Set(links.flatMap((list) => linkIds(list, "pullRequest")))].slice(0, MAX_LINKS);
  const buildIds = [...new Set(links.flatMap((list) => linkIds(list, "build")))].slice(0, MAX_LINKS);
  let partial = false;
  const prs = new Map<number, PrSpan>();
  await mapLimit(prIds, 6, async (id) => {
    const pr = await getPullRequest(project, id).catch(() => {
      partial = true;
      return undefined;
    });
    const created = Date.parse(String(pr?.creationDate || ""));
    if (!pr || pr.status === "abandoned" || !Number.isFinite(created)) return;
    const closed = Date.parse(String(pr.closedDate || ""));
    prs.set(id, { id, created, ...(pr.status === "completed" && Number.isFinite(closed) ? { merged: closed } : {}) });
  });
  const builds = new Map<number, number>();
  await mapLimit(buildIds, 6, async (id) => {
    const build = await getBuild(project, id).catch(() => {
      partial = true;
      return undefined;
    });
    const finished = Date.parse(String(build?.finishTime || ""));
    if (build && /succeeded/i.test(String(build.result || "")) && Number.isFinite(finished)) builds.set(id, finished);
  });

  const inputs: RealTimeItemInput[] = measured.map((item, index) => {
    const type = String(item.fields["System.WorkItemType"] || "");
    const timeline: ItemTimeline = {
      snapshots: snapshotsOf(histories[index], type, states.category),
      prs: linkIds(links[index], "pullRequest").flatMap((id) => (prs.has(id) ? [prs.get(id)!] : [])),
      deploys: linkIds(links[index], "build")
        .flatMap((id) => (builds.has(id) ? [builds.get(id)!] : []))
        .sort((a, b) => a - b),
    };
    const assignee = who(item.fields["System.AssignedTo"]);
    return {
      id: item.id,
      title: String(item.fields["System.Title"] || ""),
      type,
      state: String(item.fields["System.State"] || ""),
      ...(assignee ? { assignee } : {}),
      timeline,
    };
  });
  // Team days off from the first state change measured until now, so a holiday doesn't count as waiting.
  const starts = inputs.flatMap((input) => input.timeline.snapshots.map((snapshot) => snapshot.at)).filter(Number.isFinite);
  if (team && starts.length) {
    const daysOff = await teamDaysOffSince(project, team, Math.min(...starts));
    if (daysOff.length) calendar.daysOff = daysOff;
  }
  const admin = (await canManageProjectSettings(project).catch(() => undefined)) === true;
  const summary = summarize(inputs, { now: Date.now(), calendar, people: admin || ctx.userName || false });
  const total = (field: string) => {
    const values = all.map((item) => number(item.fields[field])).filter((value): value is number => value !== undefined);
    return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) * 10) / 10 : undefined;
  };
  const estimate = total(ORIGINAL_ESTIMATE);
  const completed = total(COMPLETED_WORK);
  return {
    scope,
    calendar,
    ...summary,
    ...(estimate !== undefined ? { estimate } : {}),
    ...(completed !== undefined ? { completed } : {}),
    ...(truncated ? { truncated } : {}),
    ...(!admin && summary.items.length > 1 ? { peopleHidden: true } : {}),
    ...(partial ? { partial: true } : {}),
    generated: new Date().toISOString(),
    summary:
      "Hours are working hours. The card shows the phases, items and timeline; say where the work waited longest and what to look at, and don't repeat the numbers.",
  };
}
