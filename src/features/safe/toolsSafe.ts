import {
  addTeamIteration,
  AdoProject,
  AdoTeam,
  createIterationNode,
  getFieldDefinitions,
  getTeamAreas,
  getTeamCapacity,
  getWorkItemsMany,
  invalidateTeamIterations,
  listIterationNodes,
  listProjectTeams,
  listTeamIterations,
  listWorkItemTypes,
  personName,
  queryByWiql,
  queryIds,
  TeamArea,
  teamAreaClause,
  WorkItem,
} from "../../platform/ado";
import {
  AgentContext,
  findTeam,
  optionalString,
  POINT_FIELDS,
  requireId,
  requireString,
  ToolArgs,
  ToolModule,
} from "../../assistant/toolkit";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import { localToday } from "../../lib/dates";
import {
  dependencyHealth,
  DependencyHealth,
  exposure,
  findPis,
  Pi,
  pickPi,
  piSprints,
  piVerdict,
  predictability,
  Roam,
  ROAM,
  roamOf,
  scale5,
  sprintIndex,
  teamOf,
  TeamAreas,
  validIterationName,
  wsjf,
} from "./safe";
import { runMetricTool } from "../metrics/toolsMetrics";
import { stateCategories, wiqlList } from "../../assistant/toolkit";

const MAX_TEAMS = 12;
const MAX_FEATURES = 200;
const MAX_STORIES = 1500;
const piArg = {
  type: "string",
  description: "The Planning Interval (PI): current (default), next, previous, or its name or path, for example PI 26.4.",
};
const teamsArg = {
  type: "array",
  items: { type: "string" },
  description: `Teams of the train, up to ${MAX_TEAMS}. Defaults to the teams that follow the PI's sprints.`,
};

const SAFE_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_program_board",
    "SAFe program board for a Planning Interval (PI): each team's features by sprint, with the dependencies between them rated healthy, at risk (planned in the same sprint), or critical (the feature that is needed is planned later or not in the PI). Use it for PI planning, the train's plan, and cross-team dependencies.",
    {
      pi: piArg,
      teams: teamsArg,
      types: { type: "array", items: { type: "string" }, description: "Work item types on the board. Default Feature." },
    },
  ),
  defineTool(
    "get_team_plan",
    "A team's plan for a Planning Interval: its features with their stories in each sprint, and each sprint's load against the team's recent velocity and its capacity. Use it for team PI planning and 'are we overcommitted?'.",
    {
      team: { type: "string", description: "Team name. Defaults to the current team." },
      pi: piArg,
    },
  ),
  defineTool(
    "get_wsjf",
    "Rank epics or features by WSJF (Weighted Shortest Job First): (business value + time criticality + risk reduction or opportunity enablement) / job size, from the fields in Field mapping. Lists the items that miss a value. Use it for portfolio and backlog prioritization.",
    {
      ids: { type: "array", items: { type: "integer" }, description: "Items to rank. Defaults to the open items of the given types." },
      wiql: { type: "string", description: "A flat WIQL query that selects the items to rank." },
      types: { type: "array", items: { type: "string" }, description: "Work item types to rank. Default Epic and Feature." },
      top: { type: "integer", description: "How many items to show, up to 100. Default 50." },
    },
  ),
  defineTool(
    "get_pi_objectives",
    "PI objectives per team for a Planning Interval: committed and uncommitted objectives, planned and actual business value, and predictability (actual value against the planned value of the committed objectives). Objectives are work items of an Objective type, or tagged 'PI Objective', in the PI's iterations; a tag 'Uncommitted' marks uncommitted ones.",
    {
      pi: piArg,
      teams: teamsArg,
    },
  ),
  defineTool(
    "get_risks",
    "ROAM risk board: risks (Risk or Impediment work items, or items tagged Risk) by ROAM status (resolved, owned, accepted, mitigated, or not ROAMed yet), with probability, impact, and an exposure matrix. Defaults to the current PI's risks.",
    {
      pi: piArg,
      teams: teamsArg,
      allOpen: { type: "boolean", description: "All open risks in the project instead of one PI's." },
    },
  ),
  defineTool(
    "get_pi_status",
    "One answer to 'will we make the PI?': the PI's scope burnup with a forecast against the PI's end, features done, committed objectives, risks, and critical dependencies, with a verdict (on track, at risk, or off track) and the reasons.",
    {
      pi: piArg,
      teams: teamsArg,
    },
  ),
  defineTool(
    "create_pi",
    "Create a Planning Interval: a parent iteration with its sprints and an optional Innovation and Planning (IP) sprint at the end, and add the sprints to teams. The user must approve it.",
    {
      name: { type: "string", description: "For example PI 26.4." },
      startDate: { type: "string", description: "YYYY-MM-DD, usually a Monday." },
      sprints: { type: "integer", description: "Development sprints, 1 to 12. Default 4." },
      sprintWeeks: { type: "integer", description: "Weeks per sprint, 1 to 4. Default 2." },
      ipSprint: { type: "boolean", description: "Add an Innovation and Planning sprint at the end. Default true." },
      parentPath: { type: "string", description: "Parent iteration path. Defaults to the project's root iteration." },
      teams: { type: "array", items: { type: "string" }, description: "Teams that follow the new sprints." },
    },
    ["name", "startDate"],
  ),
];

export const safeTools: ToolModule = { tools: SAFE_TOOLS, writeTools: { create_pi: "planning" }, label: safeToolLabel, run: runSafeTool };

function safeToolLabel(name: string, args: ToolArgs): string | undefined {
  switch (name) {
    case "get_program_board":
      return t("toolProgramBoard");
    case "get_team_plan":
      return t("toolTeamPlan", { team: optionalString(args.team) || "–" });
    case "get_wsjf":
      return t("toolWsjf");
    case "get_pi_objectives":
      return t("toolPiObjectives");
    case "get_risks":
      return t("toolRisks");
    case "get_pi_status":
      return t("toolPiStatus");
    case "create_pi":
      return t("toolCreatePi", { name: optionalString(args.name) || "" });
    default:
      return undefined;
  }
}

async function runSafeTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case "get_program_board":
      return programBoard(ctx, args);
    case "get_team_plan":
      return teamPlan(ctx, args);
    case "get_wsjf":
      return wsjfRanking(ctx, args);
    case "get_pi_objectives":
      return objectives(ctx, args);
    case "get_risks":
      return risks(ctx, args);
    case "get_pi_status":
      return piStatus(ctx, args);
    case "create_pi":
      return createPi(ctx, args);
    default:
      return undefined;
  }
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
const num = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value)
    ? value
    : typeof value === "string" && value.trim() && Number.isFinite(Number(value))
      ? Number(value)
      : undefined;
const round = (value: number) => Math.round(value * 10) / 10;
const BASE_FIELDS = [
  "System.Id",
  "System.Title",
  "System.WorkItemType",
  "System.State",
  "System.AreaPath",
  "System.IterationPath",
  "System.Tags",
  "System.AssignedTo",
];

interface TrainTeam {
  team: AdoTeam;
  areas: TeamArea[];
}

interface PiScope {
  pi: Pi;
  today: string;
  teams: TrainTeam[];
  /** True when the user named the teams, so work outside their areas is left out. */
  named: boolean;
}

function piSummary(pi: Pi, today: string) {
  return {
    name: pi.name,
    path: pi.path,
    start: pi.start,
    finish: pi.finish,
    sprints: pi.sprints.map((sprint) => ({
      name: sprint.name,
      start: sprint.start,
      finish: sprint.finish,
      current: !!sprint.start && sprint.start <= today && today <= (sprint.finish || ""),
    })),
  };
}

/** The PI the user means and the teams of its train. */
async function loadPi(ctx: AgentContext, args: ToolArgs): Promise<PiScope> {
  const { project } = ctx;
  const today = localToday();
  const pis = findPis(await listIterationNodes(project));
  if (!pis.length)
    throw new Error(
      "No Planning Interval was found: the project's sprints aren't grouped under a parent iteration such as 'PI 26.4'. create_pi can set one up.",
    );
  const wanted = optionalString(args.pi);
  const pi = pickPi(pis, wanted, today);
  if (!pi)
    throw new Error(
      `PI '${wanted}' was not found. PIs: ${pis
        .slice(-8)
        .map((item) => item.name)
        .join(", ")}`,
    );
  const names = (Array.isArray(args.teams) ? args.teams : []).map(String).filter(Boolean);
  let teams: AdoTeam[];
  if (names.length) {
    teams = [];
    for (const name of names.slice(0, MAX_TEAMS)) {
      const team = await findTeam(project, name);
      if (!teams.some((item) => item.id === team.id)) teams.push(team);
    }
  } else {
    const all = (await listProjectTeams(project)).slice(0, 40);
    const prefix = `${pi.path.toLowerCase()}\\`;
    const follows = await Promise.all(
      all.map(async (team) =>
        (await listTeamIterations(project, team).catch(() => [])).some((iteration) => iteration.path.toLowerCase().startsWith(prefix)),
      ),
    );
    teams = all.filter((_, index) => follows[index]).slice(0, MAX_TEAMS);
    if (!teams.length) teams = [await findTeam(project, undefined)];
  }
  const areas = await Promise.all(teams.map((team) => getTeamAreas(project, team).catch(() => [] as TeamArea[])));
  return { pi, today, teams: teams.map((team, index) => ({ team, areas: areas[index] })), named: names.length > 0 };
}

const trainAreas = (scope: PiScope): TeamAreas[] => scope.teams.map((entry) => ({ name: entry.team.name, areas: entry.areas }));

/** The work item types the user asked for that exist, or the first default that exists. */
async function typesOf(project: AdoProject, wanted: unknown, defaults: string[][]): Promise<string[]> {
  const names = (await listWorkItemTypes(project).catch(() => [])).map((type) => type.name);
  const has = (name: string) => names.find((item) => item.toLowerCase() === name.toLowerCase());
  const asked = (Array.isArray(wanted) ? wanted : [])
    .map(String)
    .map(has)
    .filter((name): name is string => !!name);
  if (asked.length) return asked;
  for (const set of defaults) {
    const found = set.map(has).filter((name): name is string => !!name);
    if (found.length) return found;
  }
  return defaults[0];
}

async function idsInPi(project: AdoProject, scope: PiScope, types: string[], limit: number, extra = ""): Promise<number[]> {
  const areas = scope.named ? scope.teams.flatMap((entry) => entry.areas) : [];
  return queryIds(
    project,
    [
      "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
      `AND [System.IterationPath] UNDER ${quote(scope.pi.path)}`,
      `AND [System.WorkItemType] IN ${wiqlList(types)}`,
      areas.length ? `AND ${teamAreaClause(areas)}` : "",
      extra,
    ]
      .filter(Boolean)
      .join(" "),
    limit,
  );
}

/** Child id to parent id for the children of the given items. */
async function parentsOf(project: AdoProject, parentIds: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  for (let index = 0; index < parentIds.length; index += 150) {
    const chunk = parentIds.slice(index, index + 150);
    const result = await queryByWiql(
      project,
      [
        "SELECT [System.Id] FROM WorkItemLinks WHERE",
        `[Source].[System.Id] IN (${chunk.join(",")})`,
        "AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward'",
        "MODE (MustContain)",
      ].join(" "),
      undefined,
      20000,
    );
    for (const relation of result.workItemRelations || []) {
      if (relation.rel && relation.source && relation.target) map.set(relation.target.id, relation.source.id);
    }
  }
  return map;
}

/** Predecessor and successor pairs that involve the given items. */
async function dependencyPairs(project: AdoProject, ids: number[]): Promise<{ predecessor: number; successor: number }[]> {
  const pairs = new Map<string, { predecessor: number; successor: number }>();
  for (let index = 0; index < ids.length; index += 150) {
    const chunk = ids.slice(index, index + 150).join(",");
    const result = await queryByWiql(
      project,
      [
        "SELECT [System.Id] FROM WorkItemLinks WHERE",
        `([Source].[System.Id] IN (${chunk}) OR [Target].[System.Id] IN (${chunk}))`,
        "AND [System.Links.LinkType] = 'System.LinkTypes.Dependency-Forward'",
        "MODE (MustContain)",
      ].join(" "),
      undefined,
      5000,
    );
    for (const relation of result.workItemRelations || []) {
      if (relation.rel && relation.source && relation.target)
        pairs.set(`${relation.source.id}>${relation.target.id}`, { predecessor: relation.source.id, successor: relation.target.id });
    }
  }
  return [...pairs.values()];
}

async function pointsFieldOf(project: AdoProject): Promise<string | undefined> {
  const definitions = await getFieldDefinitions(project).catch(() => new Map());
  return POINT_FIELDS.find((field) => definitions.has(field.toLowerCase()));
}

/** The mapped field when it exists in the project, otherwise the first standard one that does. */
async function fieldFor(
  ctx: AgentContext,
  mapped: string | undefined,
  ...standard: string[]
): Promise<{ reference: string; name: string } | undefined> {
  const definitions = await getFieldDefinitions(ctx.project).catch(() => new Map());
  const reference = [mapped, ...standard].find((name) => name && definitions.has(name.toLowerCase()));
  return reference ? { reference, name: definitions.get(reference.toLowerCase())?.name || reference } : undefined;
}

interface BoardFeature {
  id: number;
  title: string;
  type: string;
  state: string;
  done: boolean;
  team?: string;
  sprint: number;
  plannedBy: "item" | "stories" | "none";
  stories: { total: number; done: number };
}

interface BoardDependency {
  predecessor: number;
  successor: number;
  health: DependencyHealth;
  crossTeam: boolean;
}

async function boardData(ctx: AgentContext, scope: PiScope, types: string[]) {
  const { project } = ctx;
  const states = await stateCategories(project);
  const category = (item: WorkItem) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]);
  const [featureIds, storyIds] = await Promise.all([
    idsInPi(project, scope, types, MAX_FEATURES + 1),
    idsInPi(project, scope, states.requirementTypes, MAX_STORIES + 1),
  ]);
  const [features, stories, parents] = await Promise.all([
    getWorkItemsMany(project, featureIds.slice(0, MAX_FEATURES), BASE_FIELDS),
    getWorkItemsMany(project, storyIds.slice(0, MAX_STORIES), ["System.Id", "System.WorkItemType", "System.State", "System.IterationPath"]),
    parentsOf(project, featureIds.slice(0, MAX_FEATURES)),
  ]);
  const live = features.filter((item) => category(item) !== "Removed");
  const areas = trainAreas(scope);
  const storiesOf = new Map<number, WorkItem[]>();
  for (const story of stories) {
    const parent = parents.get(story.id);
    if (parent === undefined || category(story) === "Removed") continue;
    storiesOf.set(parent, [...(storiesOf.get(parent) || []), story]);
  }
  const board: BoardFeature[] = live.map((item) => {
    const own = sprintIndex(scope.pi, item.fields["System.IterationPath"]);
    const children = storiesOf.get(item.id) || [];
    const latest = Math.max(-1, ...children.map((story) => sprintIndex(scope.pi, story.fields["System.IterationPath"])));
    return {
      id: item.id,
      title: String(item.fields["System.Title"] || ""),
      type: String(item.fields["System.WorkItemType"] || ""),
      state: String(item.fields["System.State"] || ""),
      done: category(item) === "Completed",
      team: teamOf(item.fields["System.AreaPath"], areas),
      sprint: own >= 0 ? own : latest,
      plannedBy: own >= 0 ? "item" : latest >= 0 ? "stories" : "none",
      stories: { total: children.length, done: children.filter((story) => category(story) === "Completed").length },
    };
  });
  const byId = new Map(board.map((feature) => [feature.id, feature]));
  const pairs = board.length
    ? await dependencyPairs(
        project,
        board.map((feature) => feature.id),
      )
    : [];
  // Items outside the PI that features depend on, or that depend on them.
  const outsideIds = [...new Set(pairs.flatMap((pair) => [pair.predecessor, pair.successor]).filter((id) => !byId.has(id)))].slice(0, 100);
  const outside = outsideIds.length ? await getWorkItemsMany(project, outsideIds, BASE_FIELDS).catch(() => [] as WorkItem[]) : [];
  const outsideById = new Map(outside.map((item) => [item.id, item]));
  const describe = (id: number) => {
    const feature = byId.get(id);
    if (feature) return { id, title: feature.title, team: feature.team, sprint: feature.sprint, done: feature.done, inPi: true };
    const item = outsideById.get(id);
    return {
      id,
      title: String(item?.fields["System.Title"] || ""),
      team: item ? teamOf(item.fields["System.AreaPath"], areas) : undefined,
      sprint: item ? sprintIndex(scope.pi, item.fields["System.IterationPath"]) : -1,
      done: item ? category(item) === "Completed" : false,
      inPi: false,
      iteration: item ? String(item.fields["System.IterationPath"] || "") : undefined,
    };
  };
  const dependencies: BoardDependency[] = [];
  const others: Record<number, ReturnType<typeof describe>> = {};
  for (const pair of pairs) {
    if (!byId.has(pair.predecessor) && !byId.has(pair.successor)) continue;
    const before = describe(pair.predecessor);
    const after = describe(pair.successor);
    if (!before.inPi) others[before.id] = before;
    if (!after.inPi) others[after.id] = after;
    dependencies.push({
      predecessor: before.id,
      successor: after.id,
      health: dependencyHealth(before.sprint, after.sprint, before.done),
      crossTeam: (before.team || "") !== (after.team || ""),
    });
  }
  const order: DependencyHealth[] = ["critical", "atRisk", "healthy", "done"];
  dependencies.sort((a, b) => order.indexOf(a.health) - order.indexOf(b.health));
  return { board, dependencies, others: Object.values(others), capped: featureIds.length > MAX_FEATURES || storyIds.length > MAX_STORIES };
}

async function programBoard(ctx: AgentContext, args: ToolArgs) {
  const scope = await loadPi(ctx, args);
  const types = await typesOf(ctx.project, args.types, [["Feature"], ["Epic"]]);
  const { board, dependencies, others, capped } = await boardData(ctx, scope, types);
  const count = (health: DependencyHealth) => dependencies.filter((dependency) => dependency.health === health).length;
  return {
    pi: piSummary(scope.pi, scope.today),
    today: scope.today,
    teams: scope.teams.map((entry) => entry.team.name),
    types,
    features: board,
    dependencies,
    outside: others,
    counts: {
      features: board.length,
      done: board.filter((feature) => feature.done).length,
      notPlanned: board.filter((feature) => feature.sprint < 0).length,
      critical: count("critical"),
      atRisk: count("atRisk"),
      healthy: count("healthy"),
      resolved: count("done"),
    },
    capped: capped || undefined,
    note: "A feature's sprint is its own iteration, or else the latest sprint of its stories in the PI. Teams come from area paths.",
  };
}

function weekdays(start?: string, end?: string): string[] {
  if (!start || !end) return [];
  const days: string[] = [];
  const day = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  for (let guard = 0; day <= last && guard < 120; guard++) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return days;
}

const offDays = (ranges: { start?: string; end?: string }[] | undefined) =>
  new Set((ranges || []).flatMap((range) => weekdays(range.start?.slice(0, 10), range.end?.slice(0, 10))));

async function teamPlan(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const team = await findTeam(project, args.team);
  const scope = await loadPi(ctx, { pi: args.pi, teams: [team.name] });
  const areas = scope.teams[0].areas;
  const [states, pointsField, iterations] = await Promise.all([
    stateCategories(project),
    pointsFieldOf(project),
    listTeamIterations(project, team).catch(() => []),
  ]);
  const category = (item: WorkItem) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]);
  const ids = await idsInPi(project, scope, states.requirementTypes, MAX_STORIES + 1);
  const stories = (
    await getWorkItemsMany(project, ids.slice(0, MAX_STORIES), [...BASE_FIELDS, ...(pointsField ? [pointsField] : [])])
  ).filter((item) => category(item) !== "Removed");
  const size = (item: WorkItem) => (pointsField ? num(item.fields[pointsField]) || 0 : 1);

  // Lanes are the stories' parents.
  const parentIds = new Map<number, number>();
  if (stories.length) {
    for (let index = 0; index < stories.length; index += 150) {
      const chunk = stories
        .slice(index, index + 150)
        .map((item) => item.id)
        .join(",");
      const result = await queryByWiql(
        project,
        [
          "SELECT [System.Id] FROM WorkItemLinks WHERE",
          `[Target].[System.Id] IN (${chunk})`,
          "AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward'",
          "MODE (MustContain)",
        ].join(" "),
        undefined,
        20000,
      );
      for (const relation of result.workItemRelations || [])
        if (relation.rel && relation.source && relation.target) parentIds.set(relation.target.id, relation.source.id);
    }
  }
  const parents = await getWorkItemsMany(project, [...new Set(parentIds.values())].slice(0, 200), [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
  ]).catch(() => [] as WorkItem[]);
  const parentById = new Map(parents.map((item) => [item.id, item]));
  const sprintCount = scope.pi.sprints.length;
  const laneOf = new Map<
    number | "none",
    { id?: number; title?: string; type?: string; state?: string; cells: number[][]; unplanned: number[] }
  >();
  for (const story of stories) {
    const parent = parentIds.get(story.id);
    const key = parent !== undefined && parentById.has(parent) ? parent : "none";
    if (!laneOf.has(key)) {
      const item = key === "none" ? undefined : parentById.get(key);
      laneOf.set(key, {
        id: item?.id,
        title: item ? String(item.fields["System.Title"] || "") : undefined,
        type: item ? String(item.fields["System.WorkItemType"] || "") : undefined,
        state: item ? String(item.fields["System.State"] || "") : undefined,
        cells: Array.from({ length: sprintCount }, () => []),
        unplanned: [],
      });
    }
    const lane = laneOf.get(key)!;
    const index = sprintIndex(scope.pi, story.fields["System.IterationPath"]);
    if (index >= 0) lane.cells[index].push(story.id);
    else lane.unplanned.push(story.id);
  }
  const lanes = [...laneOf.entries()].sort(([a], [b]) => (a === "none" ? 1 : b === "none" ? -1 : 0)).map(([, lane]) => lane);

  // Velocity: finished size in the team's last three sprints before the PI.
  const past = iterations
    .filter(
      (iteration) =>
        (iteration.attributes?.finishDate || "").slice(0, 10) < (scope.pi.start || scope.today) &&
        !iteration.path.toLowerCase().startsWith(`${scope.pi.path.toLowerCase()}\\`),
    )
    .sort((a, b) => (a.attributes?.finishDate || "").localeCompare(b.attributes?.finishDate || ""))
    .slice(-3);
  let velocity: number | undefined;
  if (past.length) {
    const done = states.statesIn(["Completed"], states.requirementTypes);
    const finishedIds = done.length
      ? await queryIds(
          project,
          [
            "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
            `AND [System.WorkItemType] IN ${wiqlList(states.requirementTypes)}`,
            `AND [System.State] IN ${wiqlList(done)}`,
            `AND [System.IterationPath] IN ${wiqlList(past.map((iteration) => iteration.path))}`,
            areas.length ? `AND ${teamAreaClause(areas)}` : "",
          ]
            .filter(Boolean)
            .join(" "),
          3000,
        ).catch(() => [] as number[])
      : [];
    const finished = finishedIds.length
      ? await getWorkItemsMany(project, finishedIds.slice(0, 3000), ["System.Id", ...(pointsField ? [pointsField] : [])])
      : [];
    velocity = round(finished.reduce((sum, item) => sum + size(item), 0) / past.length);
  }

  // Capacity in hours, where the team set it in Azure Boards.
  const capacities = await Promise.all(
    scope.pi.sprints.map(async (sprint) => {
      const iteration = iterations.find((item) => item.path.toLowerCase() === sprint.path.toLowerCase());
      if (!iteration) return undefined;
      try {
        const { capacity, teamDaysOff } = await getTeamCapacity(project, team, iteration.id);
        const teamOff = offDays(teamDaysOff);
        const days = weekdays(sprint.start, sprint.finish).filter((day) => !teamOff.has(day));
        const hours = (capacity.teamMembers || []).reduce((sum, member) => {
          const perDay = (member.activities || []).reduce((total, activity) => total + (activity.capacityPerDay || 0), 0);
          const off = offDays(member.daysOff);
          return sum + perDay * days.filter((day) => !off.has(day)).length;
        }, 0);
        return hours > 0 ? round(hours) : undefined;
      } catch {
        return undefined;
      }
    }),
  );
  const storyInfo = Object.fromEntries(
    stories.map((item) => [
      item.id,
      {
        title: String(item.fields["System.Title"] || ""),
        state: String(item.fields["System.State"] || ""),
        done: category(item) === "Completed",
        size: pointsField ? num(item.fields[pointsField]) : undefined,
        assignedTo: personName(item.fields["System.AssignedTo"]) || undefined,
      },
    ]),
  );
  const sprints = piSummary(scope.pi, scope.today).sprints.map((sprint, index) => {
    const inSprint = stories.filter((item) => sprintIndex(scope.pi, item.fields["System.IterationPath"]) === index);
    return {
      ...sprint,
      load: round(inSprint.reduce((sum, item) => sum + size(item), 0)),
      done: round(inSprint.filter((item) => category(item) === "Completed").reduce((sum, item) => sum + size(item), 0)),
      unestimated: pointsField ? inSprint.filter((item) => num(item.fields[pointsField]) === undefined).length : 0,
      capacityHours: capacities[index],
    };
  });
  return {
    team: team.name,
    pi: piSummary(scope.pi, scope.today),
    unit: pointsField ? "points" : "items",
    velocity,
    velocitySprints: past.map((iteration) => iteration.name),
    sprints,
    lanes,
    stories: storyInfo,
    capped: ids.length > MAX_STORIES || undefined,
    note: velocity === undefined ? "The team has no finished sprints before this PI, so there is no velocity to compare with." : undefined,
  };
}

async function wsjfRanking(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const mapped = ctx.fields || {};
  const [bv, tc, rr, size, states] = await Promise.all([
    fieldFor(ctx, mapped.businessValue, "Microsoft.VSTS.Common.BusinessValue"),
    fieldFor(ctx, mapped.timeCriticality, "Microsoft.VSTS.Common.TimeCriticality"),
    fieldFor(ctx, mapped.riskReduction),
    fieldFor(ctx, mapped.jobSize, "Microsoft.VSTS.Scheduling.Effort", ...POINT_FIELDS),
    stateCategories(project),
  ]);
  if (!bv || !size) {
    return { error: "WSJF needs a business value field and a job size field. Map them in Settings > Field mapping." };
  }
  const top = Math.max(1, Math.min(100, typeof args.top === "number" ? Math.floor(args.top) : 50));
  let ids = (Array.isArray(args.ids) ? args.ids : []).map(requireId).slice(0, 300);
  const explicit = ids.length > 0;
  const wiql = optionalString(args.wiql);
  const types = await typesOf(project, args.types, [["Epic", "Feature"], ["Feature"], ["Epic"]]);
  if (!ids.length) {
    ids = await queryIds(
      project,
      wiql ||
        [
          "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
          `AND [System.WorkItemType] IN ${wiqlList(types)}`,
          (() => {
            const closed = states.statesIn(["Completed", "Removed"], types);
            return closed.length ? `AND [System.State] NOT IN ${wiqlList(closed)}` : "";
          })(),
          "ORDER BY [System.ChangedDate] DESC",
        ]
          .filter(Boolean)
          .join(" "),
      300,
    );
  }
  const fields = [bv, tc, rr, size].filter((field): field is NonNullable<typeof field> => !!field).map((field) => field.reference);
  const items = (
    await getWorkItemsMany(project, ids.slice(0, 300), [
      "System.Id",
      "System.Title",
      "System.WorkItemType",
      "System.State",
      ...new Set(fields),
    ])
  ).filter(
    (item) =>
      explicit ||
      !!wiql ||
      !["Completed", "Removed"].includes(states.category(item.fields["System.WorkItemType"], item.fields["System.State"])),
  );
  const ranked = items
    .map((item) => {
      const values = {
        businessValue: num(item.fields[bv.reference]),
        timeCriticality: tc ? num(item.fields[tc.reference]) : undefined,
        riskReduction: rr ? num(item.fields[rr.reference]) : undefined,
        jobSize: num(item.fields[size.reference]),
      };
      const result = wsjf(tc ? values : { ...values, timeCriticality: values.timeCriticality ?? 0 }, !!rr);
      return {
        id: item.id,
        title: String(item.fields["System.Title"] || ""),
        type: String(item.fields["System.WorkItemType"] || ""),
        state: String(item.fields["System.State"] || ""),
        ...values,
        costOfDelay: result.costOfDelay,
        score: result.score,
        missing: result.missing.length ? result.missing : undefined,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.id - b.id);
  return {
    fields: { businessValue: bv.name, timeCriticality: tc?.name, riskReduction: rr?.name, jobSize: size.name },
    riskReductionTracked: !!rr,
    count: ranked.length,
    missingCount: ranked.filter((item) => item.missing).length,
    items: ranked.slice(0, top),
    note:
      [
        !tc ? "No time criticality field was found, so it counts as 0." : "",
        !rr ? "No risk reduction / opportunity enablement field is mapped, so it counts as 0." : "",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
  };
}

async function objectivesData(ctx: AgentContext, scope: PiScope) {
  const { project } = ctx;
  const typeNames = (await listWorkItemTypes(project).catch(() => [])).map((type) => type.name);
  const objectiveTypes = typeNames.filter((name) => /objective/i.test(name));
  const [bv, actual, states] = await Promise.all([
    fieldFor(ctx, ctx.fields?.businessValue, "Microsoft.VSTS.Common.BusinessValue"),
    fieldFor(ctx, ctx.fields?.actualValue),
    stateCategories(project),
  ]);
  const areas = scope.named ? scope.teams.flatMap((entry) => entry.areas) : [];
  const ids = await queryIds(
    project,
    [
      "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
      `AND [System.IterationPath] UNDER ${quote(scope.pi.path)}`,
      objectiveTypes.length
        ? `AND ([System.WorkItemType] IN ${wiqlList(objectiveTypes)} OR [System.Tags] CONTAINS 'PI Objective')`
        : "AND [System.Tags] CONTAINS 'PI Objective'",
      areas.length ? `AND ${teamAreaClause(areas)}` : "",
    ]
      .filter(Boolean)
      .join(" "),
    300,
  );
  const items = (
    await getWorkItemsMany(project, ids, [...BASE_FIELDS, ...(bv ? [bv.reference] : []), ...(actual ? [actual.reference] : [])])
  ).filter((item) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) !== "Removed");
  const list = items.map((item) => ({
    id: item.id,
    title: String(item.fields["System.Title"] || ""),
    state: String(item.fields["System.State"] || ""),
    done: states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) === "Completed",
    committed: !/(^|;)\s*(uncommitted|stretch)\s*(;|$)/i.test(String(item.fields["System.Tags"] || "")),
    planned: bv ? num(item.fields[bv.reference]) : undefined,
    actual: actual ? num(item.fields[actual.reference]) : undefined,
    team: teamOf(item.fields["System.AreaPath"], trainAreas(scope)),
  }));
  const groups = [...scope.teams.map((entry) => entry.team.name), undefined]
    .map((name) => {
      const objectives = list.filter((item) => item.team === name);
      return { name, objectives, ...predictability(objectives) };
    })
    .filter((group) => group.objectives.length);
  const committed = list.filter((item) => item.committed);
  // Business owners score objectives at the end of the PI; until then predictability is only a running figure.
  const final = (scope.pi.finish || "") < scope.today || (committed.length > 0 && committed.every((item) => item.actual !== undefined));
  return { list, groups, train: predictability(list), final, fields: { planned: bv?.name, actual: actual?.name }, objectiveTypes };
}

async function objectives(ctx: AgentContext, args: ToolArgs) {
  const scope = await loadPi(ctx, args);
  const data = await objectivesData(ctx, scope);
  return {
    pi: piSummary(scope.pi, scope.today),
    teams: data.groups.map((group) => ({
      name: group.name,
      planned: group.planned,
      actual: group.actual,
      predictability: group.percent,
      objectives: group.objectives.map(({ team: _team, ...item }) => item),
    })),
    train: {
      planned: data.train.planned,
      actual: data.train.actual,
      predictability: data.train.percent,
      scored: data.train.scored,
      final: data.final,
    },
    fields: data.fields,
    count: data.list.length,
    note: !data.list.length
      ? `No PI objectives were found in ${scope.pi.name}. Create them as ${data.objectiveTypes[0] ? `${data.objectiveTypes[0]} work items` : "work items tagged 'PI Objective'"} in the PI's iterations, with business value; tag uncommitted ones 'Uncommitted'.`
      : !data.fields.actual
        ? "No Actual business value field is mapped in Settings > Field mapping, so predictability can't be measured yet."
        : undefined,
  };
}

async function risksData(ctx: AgentContext, scope: PiScope | undefined) {
  const { project } = ctx;
  const typeNames = (await listWorkItemTypes(project).catch(() => [])).map((type) => type.name);
  const riskTypes = typeNames.filter((name) => /risk|impediment/i.test(name));
  const [roamField, probabilityField, impactField, priorityField, states] = await Promise.all([
    fieldFor(ctx, ctx.fields?.riskStatus),
    fieldFor(ctx, ctx.fields?.probability, "Microsoft.VSTS.CMMI.Probability"),
    fieldFor(ctx, ctx.fields?.impact, "Microsoft.VSTS.Common.Severity"),
    fieldFor(ctx, undefined, "Microsoft.VSTS.Common.Priority"),
    stateCategories(project),
  ]);
  const areas = scope?.named ? scope.teams.flatMap((entry) => entry.areas) : [];
  const ids = await queryIds(
    project,
    [
      "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
      riskTypes.length
        ? `AND ([System.WorkItemType] IN ${wiqlList(riskTypes)} OR [System.Tags] CONTAINS 'Risk')`
        : "AND [System.Tags] CONTAINS 'Risk'",
      scope ? `AND [System.IterationPath] UNDER ${quote(scope.pi.path)}` : "",
      areas.length ? `AND ${teamAreaClause(areas)}` : "",
      "ORDER BY [System.ChangedDate] DESC",
    ]
      .filter(Boolean)
      .join(" "),
    300,
  );
  const extra = [roamField, probabilityField, impactField, priorityField]
    .filter((field): field is NonNullable<typeof field> => !!field)
    .map((field) => field.reference);
  const items = (await getWorkItemsMany(project, ids, [...BASE_FIELDS, ...new Set(extra)])).filter(
    (item) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) !== "Removed",
  );
  const list = items
    .map((item) => {
      const finished = states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) === "Completed";
      const roam: Roam | undefined =
        roamOf(roamField ? item.fields[roamField.reference] : undefined, item.fields["System.Tags"]) || (finished ? "resolved" : undefined);
      const priority = priorityField ? num(item.fields[priorityField.reference]) : undefined;
      const probability = probabilityField ? scale5(item.fields[probabilityField.reference]) : undefined;
      const impact =
        (impactField ? scale5(item.fields[impactField.reference]) : undefined) ??
        (priority ? Math.max(1, Math.min(5, 6 - priority)) : undefined);
      const exposed = exposure(probability, impact);
      return {
        id: item.id,
        title: String(item.fields["System.Title"] || ""),
        type: String(item.fields["System.WorkItemType"] || ""),
        state: String(item.fields["System.State"] || ""),
        roam,
        probability,
        impact,
        exposure: exposed.score,
        level: exposed.level,
        owner: personName(item.fields["System.AssignedTo"]) || undefined,
        team: scope ? teamOf(item.fields["System.AreaPath"], trainAreas(scope)) : undefined,
      };
    })
    .filter((risk) => scope || risk.roam !== "resolved")
    .sort((a, b) => (b.exposure ?? 0) - (a.exposure ?? 0) || a.id - b.id);
  const open = list.filter((risk) => risk.roam !== "resolved");
  const matrix = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
  for (const risk of open) if (risk.probability && risk.impact) matrix[risk.impact - 1][risk.probability - 1]++;
  return {
    list,
    open,
    matrix,
    counts: {
      ...Object.fromEntries(ROAM.map((status) => [status, list.filter((risk) => risk.roam === status).length])),
      notRoamed: list.filter((risk) => !risk.roam).length,
    },
    fields: {
      roam: roamField?.name,
      probability: probabilityField?.name,
      impact: impactField?.name || (priorityField ? priorityField.name : undefined),
    },
  };
}

async function risks(ctx: AgentContext, args: ToolArgs) {
  const scope =
    args.allOpen === true
      ? undefined
      : await loadPi(ctx, args).catch((error) => (optionalString(args.pi) ? Promise.reject(error) : undefined));
  const data = await risksData(ctx, scope);
  return {
    pi: scope ? piSummary(scope.pi, scope.today) : undefined,
    risks: data.list.slice(0, 100),
    count: data.list.length,
    counts: data.counts,
    matrix: data.matrix,
    fields: data.fields,
    note:
      [
        !data.list.length
          ? `No risks were found${scope ? ` in ${scope.pi.name}` : ""}. Risks are Risk or Impediment work items, or items tagged Risk.`
          : "",
        !data.fields.roam ? "ROAM status comes from tags (Resolved, Owned, Accepted, Mitigated) because no ROAM field is mapped." : "",
        data.list.length && !data.fields.probability
          ? "No probability field was found, so exposure can't be calculated; map one in Settings > Field mapping."
          : "",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
  };
}

async function piStatus(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const scope = await loadPi(ctx, args);
  const [states, pointsField, types] = await Promise.all([
    stateCategories(project),
    pointsFieldOf(project),
    typesOf(project, undefined, [["Feature"], ["Epic"]]),
  ]);
  const category = (item: WorkItem) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]);
  const storyIds = await idsInPi(project, scope, states.requirementTypes, MAX_STORIES + 1);
  const stories = (
    await getWorkItemsMany(project, storyIds.slice(0, MAX_STORIES), [
      "System.Id",
      "System.WorkItemType",
      "System.State",
      ...(pointsField ? [pointsField] : []),
    ])
  ).filter((item) => category(item) !== "Removed");
  const size = (item: WorkItem) => (pointsField ? num(item.fields[pointsField]) || 0 : 1);
  const total = round(stories.reduce((sum, item) => sum + size(item), 0));
  const done = round(stories.filter((item) => category(item) === "Completed").reduce((sum, item) => sum + size(item), 0));

  let burnup: { points?: unknown[]; forecast?: Record<string, unknown>; daysLate?: number } | undefined;
  const { pi, today } = scope;
  if (pi.start && pi.start < today && stories.length) {
    const areas = scope.named ? scope.teams.flatMap((entry) => entry.areas) : [];
    const weeks = Math.max(2, Math.min(52, Math.ceil((Date.parse(today) - Date.parse(pi.start)) / (7 * 86_400_000))));
    const wiql = [
      "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
      `AND [System.IterationPath] UNDER ${quote(pi.path)}`,
      `AND [System.WorkItemType] IN ${wiqlList(states.requirementTypes)}`,
      areas.length ? `AND ${teamAreaClause(areas)}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    burnup = (await runMetricTool(ctx, "get_burnup", { wiql, unit: pointsField ? "points" : "items", targetDate: pi.finish, weeks }).catch(
      () => undefined,
    )) as typeof burnup;
  }
  const [board, objectiveData, riskData] = await Promise.all([
    boardData(ctx, scope, types),
    objectivesData(ctx, scope),
    risksData(ctx, scope),
  ]);
  const committed = objectiveData.list.filter((item) => item.committed);
  const forecast = burnup?.forecast || {};
  const verdict = piVerdict({
    today,
    start: pi.start,
    finish: pi.finish,
    forecastDaysLate: typeof burnup?.daysLate === "number" ? burnup.daysLate : undefined,
    forecastDone: forecast.done === true,
    scopeDone: done,
    scopeTotal: total,
    criticalDependencies: board.dependencies.filter((dependency) => dependency.health === "critical").length,
    highRisks: riskData.open.filter((risk) => risk.level === "high").length,
    unroamedRisks: riskData.list.filter((risk) => !risk.roam).length,
    committedObjectives: committed.length,
    committedDone: committed.filter((item) => item.done).length,
    predictability: objectiveData.final ? objectiveData.train.percent : undefined,
  });
  return {
    pi: piSummary(pi, today),
    today,
    unit: pointsField ? "points" : "items",
    scope: { done, total, items: stories.length },
    burnup: burnup?.points ? { points: burnup.points, forecast: burnup.forecast, daysLate: burnup.daysLate } : undefined,
    features: {
      total: board.board.length,
      done: board.board.filter((feature) => feature.done).length,
      notPlanned: board.board.filter((feature) => feature.sprint < 0).length,
    },
    dependencies: {
      critical: board.dependencies.filter((dependency) => dependency.health === "critical").length,
      atRisk: board.dependencies.filter((dependency) => dependency.health === "atRisk").length,
      criticalPairs: board.dependencies
        .filter((dependency) => dependency.health === "critical")
        .slice(0, 5)
        .map((dependency) => {
          const title = (id: number) =>
            board.board.find((feature) => feature.id === id)?.title || board.others.find((item) => item.id === id)?.title || "";
          return {
            predecessor: { id: dependency.predecessor, title: title(dependency.predecessor) },
            successor: { id: dependency.successor, title: title(dependency.successor) },
          };
        }),
    },
    objectives: {
      total: objectiveData.list.length,
      committed: committed.length,
      committedDone: committed.filter((item) => item.done).length,
      planned: objectiveData.train.planned,
      actual: objectiveData.train.actual,
      predictability: objectiveData.train.percent,
      final: objectiveData.final,
    },
    risks: {
      open: riskData.open.length,
      high: riskData.open.filter((risk) => risk.level === "high").length,
      notRoamed: riskData.list.filter((risk) => !risk.roam).length,
      top: riskData.open.slice(0, 3).map((risk) => ({ id: risk.id, title: risk.title, level: risk.level, roam: risk.roam })),
    },
    verdict,
  };
}

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));

/** The PI create_pi would make, for the approval card and the tool. */
export function plannedPi(args: ToolArgs): { name: string; start: string; finish: string; sprints: ReturnType<typeof piSprints> } {
  const name = requireString(args.name, "name").trim();
  if (!validIterationName(name)) throw new Error(`'${name}' can't be used as an iteration name.`);
  const start = requireString(args.startDate, "startDate");
  if (!isDay(start)) throw new Error(`'${start}' is not a date in YYYY-MM-DD format.`);
  const count = typeof args.sprints === "number" ? Math.floor(args.sprints) : 4;
  const weeks = typeof args.sprintWeeks === "number" ? Math.floor(args.sprintWeeks) : 2;
  if (count < 1 || count > 12) throw new Error("A PI has 1 to 12 sprints.");
  if (weeks < 1 || weeks > 4) throw new Error("Sprints are 1 to 4 weeks long.");
  const sprints = piSprints(name, start, count, weeks, args.ipSprint !== false);
  return { name, start, finish: sprints[sprints.length - 1].finish as string, sprints };
}

async function createPi(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const plan = plannedPi(args);
  const teams: AdoTeam[] = [];
  for (const name of (Array.isArray(args.teams) ? args.teams : []).map(String).filter(Boolean).slice(0, MAX_TEAMS)) {
    const team = await findTeam(project, name);
    if (!teams.some((item) => item.id === team.id)) teams.push(team);
  }
  const created: { name: string; path: string; start?: string; finish?: string; existed?: boolean }[] = [];
  try {
    const piNode = await createIterationNode(project, plan.name, plan.start, plan.finish, optionalString(args.parentPath));
    const nodes = [];
    for (const sprint of plan.sprints) {
      const node = await createIterationNode(project, sprint.name, sprint.start as string, sprint.finish as string, piNode.path);
      nodes.push(node);
      created.push({ name: node.name, path: node.path, start: sprint.start, finish: sprint.finish, existed: node.existed || undefined });
    }
    for (const team of teams) {
      for (const node of nodes) await addTeamIteration(project, team, node.id);
      await invalidateTeamIterations(project, team);
    }
    return {
      ok: true,
      pi: { name: piNode.name, path: piNode.path, start: plan.start, finish: plan.finish, existed: piNode.existed || undefined },
      sprints: created,
      teams: teams.map((team) => team.name),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), created };
  }
}
