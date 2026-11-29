import {
  duplicatePairs,
  flowMetrics,
  forecastByDate,
  forecastCompletion,
  historyOf,
  keywords,
  qualityIssues,
  QualityItem,
  similarity,
  weeklyThroughput,
} from "../../features/metrics/insights";
import { t } from "../../i18n";
import {
  addWorkItemComment,
  addWorkItemRelation,
  AdoTeam,
  getFieldDefinitions,
  getIterationDates,
  getTeamAreas,
  getWorkItem,
  getWorkItemsMany,
  getWorkItemTypeFields,
  getWorkItemUpdates,
  personName,
  queryByWiql,
  queryIds,
  TeamArea,
  teamAreaClause,
  uploadAttachment,
  WorkItem,
  workItemUrl,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import {
  AgentContext,
  findTeam,
  htmlToText,
  ids,
  isoDate,
  optionalId,
  optionalString,
  POINT_FIELDS,
  requireId,
  REQUIREMENT_TYPES,
  resolveSprint,
  stateCategories,
  summarize,
  timeFrameName,
  ToolArgs,
  ToolModule,
  wiqlList,
} from "../toolkit";

const team = { type: "string", description: "Team name. Defaults to the current team." };

const TOOLS: ToolDefinition[] = [
  defineTool(
    "get_work_item_history",
    "Change history of a work item: who changed what and when, every state change, and how long the item spent in each state.",
    {
      id: { type: "integer" },
    },
    ["id"],
  ),
  defineTool(
    "check_backlog_quality",
    "Check work items for refinement problems: missing description or acceptance criteria, no estimate, too big, vague title, stale, unassigned in the sprint, no parent, and likely duplicates.",
    {
      team,
      scope: {
        type: "string",
        enum: ["backlog", "sprint", "ids", "query"],
        description: "backlog (default: open backlog items of the team), sprint, ids, or query.",
      },
      sprint: { type: "string", description: "For scope sprint: current (default), previous, next, or a sprint name." },
      ids: { type: "array", items: { type: "integer" }, description: "For scope ids: the work items to check." },
      wiql: { type: "string", description: "For scope query: a WIQL query selecting the items." },
    },
  ),
  defineTool(
    "find_similar_work_items",
    "Find existing work items that look like duplicates of a text or of a work item, ranked by similarity.",
    {
      text: { type: "string", description: "Title or short description to compare." },
      id: { type: "integer", description: "Compare with this work item instead of text." },
      type: { type: "string", description: "Only this work item type, for example Bug." },
    },
  ),
  defineTool(
    "get_dependencies",
    "Find predecessor and successor dependencies and flag the risky ones: dependency planned later, not planned, overdue, blocked, or the successor already started. Also marks cross-team links.",
    {
      team: { type: "string", description: "Only dependencies that involve this team's area paths. Defaults to the whole project." },
      ids: { type: "array", items: { type: "integer" }, description: "Only dependencies of these work items." },
    },
  ),
  defineTool(
    "get_flow_metrics",
    "Team flow metrics from completed work: cycle time, lead time, weekly throughput, work in progress, and velocity of past sprints. Optionally a Monte Carlo forecast of when a number of items, or an epic or feature's remaining children, will be done, or how many items will be done by a date.",
    {
      team,
      weeks: { type: "integer", description: "History to analyse, 4 to 52 weeks. Default 12." },
      forecastParentId: { type: "integer", description: "Forecast when the open descendants of this epic or feature will be done." },
      forecastItems: { type: "integer", description: "Forecast when this many items will be done." },
      forecastDate: { type: "string", description: "Forecast how many items will be done by this date (YYYY-MM-DD)." },
    },
  ),
  defineTool(
    "attach_images_to_work_item",
    "Attach the screenshots from the user's latest message to a work item, for example a bug you just created from them. Optionally posts a comment that shows them inline. The user must approve it.",
    {
      id: { type: "integer" },
      comment: { type: "string", description: "Optional Markdown comment to post with the screenshots shown inline." },
    },
    ["id"],
  ),
];

export const backlogTools: ToolModule = {
  tools: TOOLS,
  writeTools: {
    attach_images_to_work_item: "workItemsUpdated",
  },
  label,
  run,
};

function label(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "get_work_item_history":
      return t("toolHistory", { id: str("id") });
    case "check_backlog_quality":
      return t("toolBacklogQuality");
    case "find_similar_work_items":
      return t("toolFindSimilar");
    case "get_dependencies":
      return t("toolDependencies");
    case "get_flow_metrics":
      return t("toolFlowMetrics");
    case "attach_images_to_work_item":
      return t("toolAttachImages", { id: str("id") });
    default:
      return undefined;
  }
}

async function run(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case "get_work_item_history":
      return workItemHistory(ctx, requireId(args.id));
    case "check_backlog_quality":
      return backlogQuality(ctx, args);
    case "find_similar_work_items":
      return similarItems(ctx, args);
    case "get_dependencies":
      return dependencies(ctx, args);
    case "get_flow_metrics":
      return flow(ctx, args);
    case "attach_images_to_work_item":
      return attachImages(ctx, args);
    default:
      return undefined;
  }
}

async function attachImages(ctx: AgentContext, args: ToolArgs): Promise<unknown> {
  const id = requireId(args.id);
  const images = (ctx.images || []).filter((image) => image.data);
  if (!images.length) throw new Error("The user's latest message has no screenshots to attach. Ask them to paste the screenshots again.");
  const attached: { name: string; url: string }[] = [];
  for (const [index, image] of images.entries()) {
    const bytes = Uint8Array.from(atob(image.data || ""), (char) => char.charCodeAt(0));
    const base = (image.name || `screenshot-${index + 1}`).replace(/[\\/:*?"<>|]/g, "-");
    const fileName = `${base}${image.mime === "image/png" ? ".png" : ".jpg"}`;
    const upload = await uploadAttachment(ctx.project, fileName, new Blob([bytes], { type: image.mime }));
    await addWorkItemRelation(ctx.project, id, "AttachedFile", upload.url, { comment: "Screenshot added with StrideAI" });
    attached.push({ name: fileName, url: upload.url });
  }
  const comment = optionalString(args.comment);
  if (comment) {
    await addWorkItemComment(ctx.project, id, `${comment}\n\n${attached.map((file) => `![${file.name}](${file.url})`).join("\n\n")}`);
  }
  return { workItemId: id, url: workItemUrl(ctx.project, id), attached: attached.map((file) => file.name), commentPosted: !!comment };
}

function underAreas(areaPath: unknown, areas: TeamArea[]): boolean {
  const path = String(areaPath || "").toLowerCase();
  return areas.some((area) => {
    const value = area.value.toLowerCase();
    return path === value || (area.includeChildren && path.startsWith(`${value}\\`));
  });
}

async function workItemHistory(ctx: AgentContext, id: number) {
  const [item, updates] = await Promise.all([getWorkItem(ctx.project, id), getWorkItemUpdates(ctx.project, id)]);
  const history = historyOf(updates);
  return {
    ...summarize(ctx.project, item),
    revisions: updates.length,
    ...history,
    changes: history.changes.slice(0, 40),
  };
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

async function backlogQuality(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const selected = await selectBacklogItems(ctx, args);
  if (selected.error) return selected.error;
  const { teamInfo, scope, itemIds, sprintPath } = selected;
  if (!itemIds.length) return { team: teamInfo.name, scope, sprint: sprintPath, checked: 0, note: "No matching work items." };

  const definitions = await getFieldDefinitions(project).catch(() => new Map());
  const has = (field: string) => definitions.has(field.toLowerCase());
  const pointsField = POINT_FIELDS.find(has);
  const fields = [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.AssignedTo",
    "System.ChangedDate",
    "System.IterationPath",
    "System.Description",
    "Microsoft.VSTS.Common.AcceptanceCriteria",
    "Microsoft.VSTS.Scheduling.RemainingWork",
    "Microsoft.VSTS.Scheduling.OriginalEstimate",
    ...(pointsField ? [pointsField] : []),
    ...(has("System.Parent") ? ["System.Parent"] : []),
  ].filter((field) => field.startsWith("System.") || has(field));
  const items = await getWorkItemsMany(project, itemIds.slice(0, 300), fields);
  const typeFields = new Map<string, Set<string>>();
  for (const type of new Set(items.map((item) => String(item.fields["System.WorkItemType"])))) {
    const list = await getWorkItemTypeFields(project, type).catch(() => []);
    typeFields.set(type, new Set(list.map((field) => field.referenceName)));
  }
  const now = Date.now();
  const checked = items.map((item) => {
    const type = String(item.fields["System.WorkItemType"]);
    const available = typeFields.get(type) || new Set<string>();
    const isRequirement = REQUIREMENT_TYPES.has(type.toLowerCase());
    const estimateField = isRequirement
      ? pointsField && available.has(pointsField)
        ? pointsField
        : undefined
      : ["Microsoft.VSTS.Scheduling.RemainingWork", "Microsoft.VSTS.Scheduling.OriginalEstimate"].find((field) => available.has(field));
    const estimateValue = estimateField ? item.fields[estimateField] : undefined;
    const quality: QualityItem = {
      id: item.id,
      title: String(item.fields["System.Title"] || ""),
      type,
      state: String(item.fields["System.State"] || ""),
      description: htmlToText(item.fields["System.Description"], 2000),
      acceptanceCriteria: available.has("Microsoft.VSTS.Common.AcceptanceCriteria")
        ? htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 2000)
        : undefined,
      estimate: estimateField ? (typeof estimateValue === "number" ? estimateValue : null) : undefined,
      assignedTo: personName(item.fields["System.AssignedTo"]),
      changed: String(item.fields["System.ChangedDate"] || ""),
      inSprint: scope === "sprint",
      hasParent: has("System.Parent") ? !!item.fields["System.Parent"] : undefined,
      isRequirement,
    };
    return { quality, issues: qualityIssues(quality, { now }) };
  });
  const summary: Record<string, number> = {};
  for (const entry of checked) for (const issue of entry.issues) summary[issue] = (summary[issue] || 0) + 1;
  const duplicates = duplicatePairs(
    checked.map((entry) => ({ id: entry.quality.id, title: entry.quality.title, text: entry.quality.description.slice(0, 300) })),
  );
  const titleOf = new Map(checked.map((entry) => [entry.quality.id, entry.quality.title]));
  return {
    team: teamInfo.name,
    scope,
    sprint: sprintPath,
    checked: checked.length,
    healthy: checked.filter((entry) => !entry.issues.length).length,
    issueCounts: summary,
    items: checked
      .filter((entry) => entry.issues.length)
      .sort((a, b) => b.issues.length - a.issues.length)
      .slice(0, 60)
      .map((entry) => ({
        id: entry.quality.id,
        type: entry.quality.type,
        title: entry.quality.title,
        state: entry.quality.state,
        assignedTo: entry.quality.assignedTo || "Unassigned",
        estimate: entry.quality.estimate ?? undefined,
        issues: entry.issues,
        url: workItemUrl(project, entry.quality.id),
      })),
    likelyDuplicates: duplicates.map((pair) => ({ ...pair, titleA: titleOf.get(pair.a), titleB: titleOf.get(pair.b) })),
  };
}

async function similarItems(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const sourceId = optionalId(args.id);
  let title = optionalString(args.text) || "";
  let text = "";
  let type = optionalString(args.type);
  if (sourceId) {
    const item = await getWorkItem(project, sourceId);
    title = String(item.fields["System.Title"] || "");
    text = htmlToText(item.fields["System.Description"] || item.fields["Microsoft.VSTS.TCM.ReproSteps"], 1500);
    type = type || String(item.fields["System.WorkItemType"]);
  }
  if (!title) throw new Error("Give text or id.");
  const words = keywords(title, 4);
  if (!words.length) return { error: "The text has no distinctive words to search for." };
  const query = [
    "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
    `AND (${words.map((word) => `[System.Title] CONTAINS '${word.replace(/'/g, "''")}'`).join(" OR ")})`,
    type ? `AND [System.WorkItemType] = '${type.replace(/'/g, "''")}'` : "",
    sourceId ? `AND [System.Id] <> ${sourceId}` : "",
    "ORDER BY [System.ChangedDate] DESC",
  ].join(" ");
  const candidates = await queryIds(project, query, 200);
  const items = await getWorkItemsMany(project, candidates.slice(0, 200), [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.AssignedTo",
    "System.Description",
    "System.ChangedDate",
  ]);
  const ranked = items
    .map((item) => ({
      item,
      score: similarity(title, text, String(item.fields["System.Title"] || ""), htmlToText(item.fields["System.Description"], 600)),
    }))
    .filter((entry) => entry.score >= 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  return {
    comparedWith: sourceId ? `#${sourceId} ${title}` : title,
    searchedWords: words,
    matches: ranked.map((entry) => ({ ...summarize(project, entry.item), similarity: entry.score })),
    note: ranked.length ? "Similarity above 0.5 is a likely duplicate; 0.2 to 0.5 is related." : "No similar items were found.",
  };
}

async function dependencies(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const only = ids(args.ids, 100);
  const teamInfo: AdoTeam | undefined = optionalString(args.team) ? await findTeam(project, args.team) : undefined;
  const areas = teamInfo ? await getTeamAreas(project, teamInfo) : [];
  const clause = only.length ? `AND ([Source].[System.Id] IN (${only.join(",")}) OR [Target].[System.Id] IN (${only.join(",")}))` : "";
  const result = await queryByWiql(
    project,
    [
      "SELECT [System.Id] FROM WorkItemLinks WHERE [Source].[System.TeamProject] = @project",
      "AND [System.Links.LinkType] = 'System.LinkTypes.Dependency-Forward'",
      clause,
      "MODE (MustContain)",
    ].join(" "),
    undefined,
    1000,
  );
  const pairs = (result.workItemRelations || [])
    .filter((relation) => relation.rel && relation.source && relation.target)
    .map((relation) => ({ predecessor: relation.source!.id, successor: relation.target!.id }));
  if (!pairs.length) return { team: teamInfo?.name, dependencies: 0, note: "No predecessor or successor links were found." };

  const definitions = await getFieldDefinitions(project).catch(() => new Map());
  const blockedField = ["Microsoft.VSTS.CMMI.Blocked"].find((field) => definitions.has(field.toLowerCase()));
  const itemIds = [...new Set(pairs.flatMap((pair) => [pair.predecessor, pair.successor]))].slice(0, 400);
  const [items, iterationDates, states] = await Promise.all([
    getWorkItemsMany(project, itemIds, [
      "System.Id",
      "System.Title",
      "System.WorkItemType",
      "System.State",
      "System.AssignedTo",
      "System.AreaPath",
      "System.IterationPath",
      "System.Tags",
      ...(definitions.has("microsoft.vsts.scheduling.targetdate") ? ["Microsoft.VSTS.Scheduling.TargetDate"] : []),
      ...(blockedField ? [blockedField] : []),
    ]),
    getIterationDates(project).catch(() => new Map()),
    stateCategories(project),
  ]);
  const byId = new Map(items.map((item) => [item.id, item]));
  const today = new Date().toISOString().slice(0, 10);
  const finishOf = (item: WorkItem) => iterationDates.get(String(item.fields["System.IterationPath"] || "").toLowerCase())?.finish;
  const category = (item: WorkItem) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]);
  const isDone = (item: WorkItem) => ["Completed", "Removed"].includes(category(item));
  const isBlocked = (item: WorkItem) =>
    /(^|;\s*)blocked(\s*;|$)/i.test(String(item.fields["System.Tags"] || "")) ||
    (blockedField ? item.fields[blockedField] === "Yes" : false);
  const brief = (item: WorkItem) => ({
    id: item.id,
    type: item.fields["System.WorkItemType"],
    title: item.fields["System.Title"],
    state: item.fields["System.State"],
    assignedTo: personName(item.fields["System.AssignedTo"]) || "Unassigned",
    area: item.fields["System.AreaPath"],
    iteration: item.fields["System.IterationPath"],
    sprintEnds: finishOf(item),
    url: workItemUrl(project, item.id),
  });

  const evaluated = pairs
    .map((pair) => {
      const before = byId.get(pair.predecessor);
      const after = byId.get(pair.successor);
      if (!before || !after) return undefined;
      if (
        teamInfo &&
        areas.length &&
        !underAreas(before.fields["System.AreaPath"], areas) &&
        !underAreas(after.fields["System.AreaPath"], areas)
      )
        return undefined;
      const risks: string[] = [];
      if (!isDone(before)) {
        const beforeEnd = finishOf(before);
        const afterEnd = finishOf(after);
        if (beforeEnd && afterEnd && beforeEnd > afterEnd) risks.push("dependencyPlannedLater");
        if (!beforeEnd && afterEnd) risks.push("dependencyNotPlanned");
        if (["InProgress", "Resolved"].includes(category(after))) risks.push("successorStartedFirst");
        const target = String(before.fields["Microsoft.VSTS.Scheduling.TargetDate"] || "").slice(0, 10);
        if ((target && target < today) || (beforeEnd && beforeEnd < today)) risks.push("dependencyOverdue");
        if (isBlocked(before)) risks.push("dependencyBlocked");
        if (personName(before.fields["System.AssignedTo"]) === "") risks.push("dependencyUnassigned");
      }
      const crossTeam = String(before.fields["System.AreaPath"]) !== String(after.fields["System.AreaPath"]);
      return { predecessor: brief(before), successor: brief(after), done: isDone(before), crossTeam, risks };
    })
    .filter((entry): entry is NonNullable<typeof entry> => !!entry);

  return {
    team: teamInfo?.name,
    dependencies: evaluated.length,
    resolved: evaluated.filter((entry) => entry.done).length,
    atRisk: evaluated.filter((entry) => entry.risks.length).slice(0, 40),
    openWithoutRisk: evaluated
      .filter((entry) => !entry.done && !entry.risks.length)
      .slice(0, 20)
      .map((entry) => ({
        predecessor: entry.predecessor.id,
        successor: entry.successor.id,
        crossTeam: entry.crossTeam,
      })),
  };
}

async function flow(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const teamInfo = await findTeam(project, args.team);
  const weeks = Math.max(4, Math.min(52, typeof args.weeks === "number" ? Math.floor(args.weeks) : 12));
  const [states, areas, definitions] = await Promise.all([
    stateCategories(project),
    getTeamAreas(project, teamInfo),
    getFieldDefinitions(project).catch(() => new Map()),
  ]);
  const has = (field: string) => definitions.has(field.toLowerCase());
  const types = states.requirementTypes;
  const done = states.statesIn(["Completed"], types);
  const inProgress = states.statesIn(["InProgress", "Resolved"], types);
  const area = areas.length ? `AND ${teamAreaClause(areas)}` : "";
  const typeClause = `AND [System.WorkItemType] IN ${wiqlList(types)}`;

  const completedIds = done.length
    ? await queryIds(
        project,
        [
          "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
          area,
          typeClause,
          `AND [System.State] IN ${wiqlList(done)}`,
          `AND [Microsoft.VSTS.Common.StateChangeDate] >= @Today - ${weeks * 7}`,
        ].join(" "),
        3000,
      )
    : [];
  const dateFields = [
    "Microsoft.VSTS.Common.ActivatedDate",
    "Microsoft.VSTS.Common.ClosedDate",
    "Microsoft.VSTS.Common.StateChangeDate",
  ].filter(has);
  const completed = await getWorkItemsMany(project, completedIds.slice(0, 2000), [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.CreatedDate",
    ...dateFields,
  ]);
  const flowItems = completed
    .map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || ""),
      type: String(item.fields["System.WorkItemType"] || ""),
      created: item.fields["System.CreatedDate"] as string | undefined,
      activated: item.fields["Microsoft.VSTS.Common.ActivatedDate"] as string | undefined,
      closed: String(item.fields["Microsoft.VSTS.Common.ClosedDate"] || item.fields["Microsoft.VSTS.Common.StateChangeDate"] || ""),
    }))
    .filter((item) => item.closed);
  const metrics = flowMetrics(flowItems, weeks);

  const wip = inProgress.length
    ? (
        await queryIds(
          project,
          [
            "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
            area,
            typeClause,
            `AND [System.State] IN ${wiqlList(inProgress)}`,
          ].join(" "),
          2000,
        )
      ).length
    : undefined;

  // Velocity: completed points (or items) per past sprint.
  const pointsField = POINT_FIELDS.find(has);
  const { iterations } = await resolveSprint(project, teamInfo, "current");
  const pastSprints = iterations
    .filter((iteration) => timeFrameName(iteration.attributes?.timeFrame) === "past")
    .sort((a, b) => (a.attributes?.startDate || "").localeCompare(b.attributes?.startDate || ""))
    .slice(-6);
  let velocity: { sprint: string; items: number; points?: number }[] | undefined;
  if (pastSprints.length && done.length) {
    const sprintIds = await queryIds(
      project,
      [
        "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
        typeClause,
        `AND [System.State] IN ${wiqlList(done)}`,
        `AND [System.IterationPath] IN ${wiqlList(pastSprints.map((sprint) => sprint.path))}`,
      ].join(" "),
      3000,
    );
    const sprintItems = await getWorkItemsMany(project, sprintIds.slice(0, 2000), [
      "System.Id",
      "System.IterationPath",
      ...(pointsField ? [pointsField] : []),
    ]);
    velocity = pastSprints.map((sprint) => {
      const inSprint = sprintItems.filter(
        (item) => String(item.fields["System.IterationPath"]).toLowerCase() === sprint.path.toLowerCase(),
      );
      const points = pointsField ? inSprint.reduce((sum, item) => sum + (Number(item.fields[pointsField]) || 0), 0) : undefined;
      return { sprint: sprint.name, items: inSprint.length, points };
    });
  }

  const samples = weeklyThroughput(
    flowItems.map((item) => item.closed),
    weeks,
  )
    .slice(0, -1)
    .map((week) => week.count);
  let forecast: unknown;
  const parentId = optionalId(args.forecastParentId);
  if (parentId) {
    const open = states.statesIn(["Completed", "Removed"]).concat("Removed");
    const tree = await queryByWiql(
      project,
      [
        "SELECT [System.Id] FROM WorkItemLinks WHERE",
        `[Source].[System.Id] = ${parentId}`,
        "AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward'",
        `AND [Target].[System.WorkItemType] IN ${wiqlList(types)}`,
        `AND [Target].[System.State] NOT IN ${wiqlList([...new Set(open)])}`,
        "MODE (Recursive)",
      ].join(" "),
      undefined,
      5000,
    );
    const remaining = new Set(
      (tree.workItemRelations || []).map((relation) => relation.target?.id).filter((id): id is number => !!id && id !== parentId),
    ).size;
    forecast = { parentId, ...forecastCompletion(samples, remaining) };
  } else if (typeof args.forecastItems === "number") {
    forecast = forecastCompletion(samples, Math.floor(args.forecastItems));
  }
  const byDate = optionalString(args.forecastDate) ? forecastByDate(samples, isoDate(args.forecastDate, new Date())) : undefined;
  const velocityValues = (velocity || []).map((sprint) =>
    pointsField && velocity!.some((entry) => (entry.points || 0) > 0) ? sprint.points || 0 : sprint.items,
  );

  return {
    team: teamInfo.name,
    weeks,
    types,
    ...metrics,
    workInProgress: wip,
    velocity,
    velocityUnit: pointsField ? pointsField.split(".").pop() : "items",
    velocityRange: velocityValues.length
      ? {
          average: Math.round((velocityValues.reduce((sum, value) => sum + value, 0) / velocityValues.length) * 10) / 10,
          min: Math.min(...velocityValues),
          max: Math.max(...velocityValues),
        }
      : undefined,
    forecast,
    forecastByDate: byDate,
    note: flowItems.some((item) => item.activated)
      ? undefined
      : "Activated dates are not recorded in this process, so cycle time is unavailable; lead time is shown instead.",
  };
}
