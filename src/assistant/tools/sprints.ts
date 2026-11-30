import {
  AdoProject,
  AdoTeam,
  createTeamSprint,
  FieldDefinition,
  getFieldDefinitions,
  getTeamAreas,
  getTeamCapacity,
  getWorkItemsBatch,
  invalidateTeamIterations,
  listProjectTeams,
  listTeamIterations,
  listTeamMembers,
  listTeamTriageItems,
  listWorkItemTypes,
  personName,
  queryByWiql,
  SUMMARY_FIELDS,
  teamAreaClause,
  TeamIteration,
  WorkItem,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import { daysIn, workingDaysBetween } from "../../features/capacity/capacity";
import { teamSetup } from "../../features/capacity/teamSetup";
import {
  AgentContext,
  brief,
  findTeam,
  guessCategory,
  NON_PLANNING_TYPES,
  optionalString,
  POINT_FIELDS,
  REQUIREMENT_TYPES,
  requireString,
  resolveSprint,
  STATE_CATEGORIES,
  StateCategory,
  summarize,
  timeFrameName,
  ToolArgs,
  ToolModule,
} from "../toolkit";
import { t } from "../../i18n";

const SPRINT_TOOLS: ToolDefinition[] = [
  defineTool("list_team_work_items", "List recently changed open work items in a team's area paths, for triage or stand-ups.", {
    team: { type: "string", description: "Team name. Defaults to the current team." },
  }),
  defineTool(
    "list_iterations",
    "List a team's sprints (iterations) with exact paths and dates, and identify the current, previous, and next sprint.",
    {
      team: { type: "string", description: "Team name. Defaults to the current team." },
    },
  ),
  defineTool("list_teams", "List the teams in this project. With team, also list that team's members.", {
    team: { type: "string", description: "Team name to include members for" },
  }),
  defineTool(
    "get_team_capacity",
    "Get a team's sprint capacity from Azure Boards: hours per day per person and activity, days off, working days, and total and remaining capacity in hours.",
    {
      team: { type: "string", description: "Team name. Defaults to the current team." },
      sprint: { type: "string", description: "Sprint name or path, or current, previous, or next. Defaults to current." },
    },
  ),
  defineTool(
    "create_sprint",
    "Create a sprint (iteration) with dates and add it to a team. The user must approve it.",
    {
      name: { type: "string", description: "Sprint name, for example Sprint 14" },
      startDate: { type: "string", description: "YYYY-MM-DD" },
      finishDate: { type: "string", description: "YYYY-MM-DD" },
      team: { type: "string", description: "Team to add the sprint to. Defaults to the current team." },
      parentPath: { type: "string", description: "Optional parent iteration path, for example Project\\Release 2" },
    },
    ["name", "startDate", "finishDate"],
  ),
  defineTool(
    "get_sprint_report",
    "Sprint health and daily stand-up report for a team's sprint: progress by state category, story points, remaining work against capacity per person, blocked, stale, unassigned, and unestimated items, and what was completed, started, or added since the previous working day.",
    {
      team: { type: "string", description: "Team name. Defaults to the current team." },
      sprint: { type: "string", description: "Sprint name or path, or current, previous, or next. Defaults to current." },
      mode: {
        type: "string",
        enum: ["health", "standup"],
        description: "health for sprint status and risks (default), standup for a daily stand-up",
      },
    },
  ),
];

export const sprintTools: ToolModule = {
  tools: SPRINT_TOOLS,
  writeTools: { create_sprint: "planning" },
  label: sprintToolLabel,
  run: runSprintTool,
};

function sprintToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "list_team_work_items":
      return str("team") ? t("toolLoadedRecentFor", { team: str("team") }) : t("toolLoadedRecent");
    case "list_iterations":
      return t("toolListIterations");
    case "list_teams":
      return t("toolListTeams");
    case "get_team_capacity":
      return t("toolTeamCapacity", { team: str("team") || "–", sprint: str("sprint") || "current" });
    case "create_sprint":
      return t("toolCreateSprint", { name: str("name") });
    case "get_sprint_report":
      return t(args.mode === "standup" ? "toolStandup" : "toolSprintReport", { sprint: str("sprint") || t("cardCurrent").toLowerCase() });
    default:
      return undefined;
  }
}

async function runSprintTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  switch (name) {
    case "list_team_work_items": {
      const team = await findTeam(project, args.team);
      const items = await listTeamTriageItems(project, team, 25);
      return { team: team.name, count: items.length, items: items.map((item) => summarize(project, item)) };
    }
    case "list_iterations": {
      const team = await findTeam(project, args.team);
      const iterations = (await listTeamIterations(project, team))
        .map((iteration) => ({
          name: iteration.name,
          path: iteration.path,
          start: iteration.attributes?.startDate?.slice(0, 10),
          finish: iteration.attributes?.finishDate?.slice(0, 10),
          timeFrame: timeFrameName(iteration.attributes?.timeFrame),
        }))
        .sort((a, b) => (a.start || "").localeCompare(b.start || ""));
      const past = iterations.filter((iteration) => iteration.timeFrame === "past");
      return {
        team: team.name,
        current: iterations.find((iteration) => iteration.timeFrame === "current"),
        previous: past[past.length - 1],
        next: iterations.find((iteration) => iteration.timeFrame === "future"),
        iterations: iterations.slice(-30),
      };
    }
    case "list_teams": {
      const teams = await listProjectTeams(project);
      if (!optionalString(args.team)) return { count: teams.length, teams: teams.map((team) => team.name) };
      const team = await findTeam(project, args.team);
      const members = await listTeamMembers(project, team);
      return {
        team: team.name,
        members: members.map((member) => ({
          name: member.identity?.displayName,
          email: member.identity?.uniqueName,
          admin: member.isTeamAdmin || undefined,
        })),
        otherTeams: teams.filter((candidate) => candidate.id !== team.id).map((candidate) => candidate.name),
      };
    }
    case "get_team_capacity":
      return teamCapacity(ctx, args);
    case "create_sprint": {
      const team = await findTeam(project, args.team);
      const startDate = requireDate(args.startDate, "startDate");
      const finishDate = requireDate(args.finishDate, "finishDate");
      if (finishDate < startDate) throw new Error("finishDate must be on or after startDate.");
      const sprint = await createTeamSprint(
        project,
        team,
        requireString(args.name, "name"),
        startDate,
        finishDate,
        optionalString(args.parentPath),
      );
      await invalidateTeamIterations(project, team);
      return {
        ok: true,
        team: team.name,
        ...sprint,
        startDate,
        finishDate,
        note: sprint.existed ? "A sprint with this name already existed there, so it was reused and added to the team." : undefined,
      };
    }
    case "get_sprint_report":
      return sprintReport(ctx, args);
    default:
      return undefined;
  }
}

/** Weekdays (UTC, YYYY-MM-DD) from start to end inclusive. */
function weekdays(start: string | undefined, end: string | undefined): string[] {
  if (!start || !end) return [];
  const days: string[] = [];
  const day = new Date(`${start.slice(0, 10)}T00:00:00Z`);
  const last = new Date(`${end.slice(0, 10)}T00:00:00Z`);
  for (let guard = 0; day <= last && guard < 400; guard++) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) days.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return days;
}

function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function teamCapacity(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const team = await findTeam(project, args.team);
  const { sprint, iterations } = await resolveSprint(project, team, optionalString(args.sprint));
  if (!sprint) {
    return {
      error: `Sprint '${optionalString(args.sprint) || "current"}' was not found for team ${team.name}.`,
      sprints: iterations.map((iteration) => iteration.path).slice(-15),
    };
  }
  return sprintCapacity(project, team, sprint);
}

async function sprintCapacity(project: AdoProject, team: AdoTeam, sprint: TeamIteration) {
  const [{ capacity, teamDaysOff }, setup] = await Promise.all([
    getTeamCapacity(project, team, sprint.id),
    teamSetup(project, team).catch(() => undefined),
  ]);
  // The team's own working days from its settings, so six-day weeks and other calendars count right.
  const sprintDays = workingDaysBetween(sprint.attributes?.startDate, sprint.attributes?.finishDate, setup?.workingDays || [1, 2, 3, 4, 5]);
  const today = localDay();
  const teamOff = daysIn(teamDaysOff);
  const workDays = sprintDays.filter((day) => !teamOff.has(day));
  const remainingDays = workDays.filter((day) => day >= today);
  const round = (value: number) => Math.round(value * 10) / 10;
  let totalHours = 0;
  let remainingHours = 0;
  const members = (capacity.teamMembers || []).map((member) => {
    const perDay = (member.activities || []).reduce((sum, activity) => sum + (activity.capacityPerDay || 0), 0);
    const off = daysIn(member.daysOff);
    const available = workDays.filter((day) => !off.has(day));
    const memberTotal = perDay * available.length;
    const memberRemaining = perDay * available.filter((day) => day >= today).length;
    totalHours += memberTotal;
    remainingHours += memberRemaining;
    return {
      name: member.teamMember?.displayName,
      hoursPerDay: round(perDay),
      activities: (member.activities || [])
        .filter((activity) => activity.capacityPerDay)
        .map((activity) => `${activity.name || "Unassigned"}: ${activity.capacityPerDay}h/day`),
      daysOff: workDays.filter((day) => off.has(day)).length || undefined,
      totalHours: round(memberTotal),
      remainingHours: round(memberRemaining),
    };
  });
  return {
    team: team.name,
    sprint: {
      name: sprint.name,
      path: sprint.path,
      start: sprint.attributes?.startDate?.slice(0, 10),
      finish: sprint.attributes?.finishDate?.slice(0, 10),
      timeFrame: timeFrameName(sprint.attributes?.timeFrame),
    },
    workingDays: workDays.length,
    remainingWorkingDays: remainingDays.length,
    teamDaysOff: sprintDays.length - workDays.length || undefined,
    hoursPerDay: round(capacity.totalCapacityPerDay ?? members.reduce((sum, member) => sum + member.hoursPerDay, 0)),
    totalHours: round(totalHours),
    remainingHours: round(remainingHours),
    members,
    note: members.some((member) => member.hoursPerDay > 0)
      ? undefined
      : "No capacity is set for this sprint in Azure Boards (Sprints > Capacity).",
  };
}

const DAY = 24 * 3600 * 1000;
const REPORT_LIMIT = 600;
const REPORT_LIST_LIMIT = 12;
const STALE_DAYS = 3;
const REMAINING_WORK = "Microsoft.VSTS.Scheduling.RemainingWork";
const BLOCKED_FIELD = "Microsoft.VSTS.CMMI.Blocked";
const STATE_CHANGE_DATE = "Microsoft.VSTS.Common.StateChangeDate";
/** Midnight (local time) at the start of the previous working day. */
function previousWorkingDay(now = new Date()): Date {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  do day.setDate(day.getDate() - 1);
  while (day.getDay() === 0 || day.getDay() === 6);
  return day;
}

function sprintBoardUrl(project: AdoProject, team: AdoTeam, sprint: TeamIteration): string {
  const path = sprint.path.split("\\").map(encodeURIComponent).join("/");
  return `${project.collectionUri.replace(/\/?$/, "/")}${encodeURIComponent(project.name)}/_sprints/taskboard/${encodeURIComponent(team.name)}/${path}`;
}

function listOf<T>(items: T[]) {
  return { count: items.length, items: items.slice(0, REPORT_LIST_LIMIT) };
}

async function sprintReport(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const mode = args.mode === "standup" ? "standup" : "health";
  const team = await findTeam(project, args.team);
  const { sprint, iterations } = await resolveSprint(project, team, optionalString(args.sprint));
  if (!sprint) {
    return {
      error: `Sprint '${optionalString(args.sprint) || "current"}' was not found for team ${team.name}.`,
      sprints: iterations.map((iteration) => iteration.path).slice(-15),
    };
  }
  const [definitions, types, areas, capacity] = await Promise.all([
    getFieldDefinitions(project).catch(() => new Map<string, FieldDefinition>()),
    listWorkItemTypes(project).catch(() => []),
    getTeamAreas(project, team).catch(() => []),
    sprintCapacity(project, team, sprint).catch(() => undefined),
  ]);
  const has = (field: string) => definitions.has(field.toLowerCase());
  const pointsField = POINT_FIELDS.find(has);
  const fields = [
    ...SUMMARY_FIELDS,
    "System.CreatedDate",
    "System.Tags",
    ...[REMAINING_WORK, BLOCKED_FIELD, STATE_CHANGE_DATE, pointsField].filter((field): field is string => !!field && has(field)),
  ];

  const areaClause = teamAreaClause(areas);
  const wiql = [
    "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
    `AND [System.IterationPath] = '${sprint.path.replace(/'/g, "''")}'`,
    areaClause ? `AND ${areaClause}` : "",
    "ORDER BY [System.ChangedDate] DESC",
  ]
    .filter(Boolean)
    .join(" ");
  const ids = ((await queryByWiql(project, wiql, undefined, REPORT_LIMIT)).workItems || []).map((item) => item.id);
  const batches: number[][] = [];
  for (let index = 0; index < ids.length; index += 200) batches.push(ids.slice(index, index + 200));
  const items = (await Promise.all(batches.map((batch) => getWorkItemsBatch(project, batch, fields))))
    .flat()
    .filter((item) => !NON_PLANNING_TYPES.has(String(item.fields["System.WorkItemType"] || "").toLowerCase()));

  const categories = new Map<string, string>();
  for (const type of types)
    for (const state of type.states || []) categories.set(`${type.name.toLowerCase()}|${state.name.toLowerCase()}`, state.category || "");
  const categoryOf = (item: WorkItem): StateCategory => {
    const state = String(item.fields["System.State"] || "");
    const known = categories.get(`${String(item.fields["System.WorkItemType"] || "").toLowerCase()}|${state.toLowerCase()}`);
    return (STATE_CATEGORIES as readonly string[]).includes(known || "") ? (known as StateCategory) : guessCategory(state);
  };
  const number = (value: unknown) => (typeof value === "number" ? value : 0);
  const round = (value: number) => Math.round(value * 10) / 10;
  const isBlocked = (item: WorkItem) =>
    String(item.fields[BLOCKED_FIELD] || "").toLowerCase() === "yes" ||
    String(item.fields["System.Tags"] || "")
      .split(";")
      .some((tag) => /^(blocked|blocker|engellendi|engelli|bloke)$/i.test(tag.trim()));

  const now = Date.now();
  const since = previousWorkingDay();
  const totals: Record<StateCategory, number> = { Proposed: 0, InProgress: 0, Resolved: 0, Completed: 0, Removed: 0 };
  const people = new Map<
    string,
    { name: string; total: number; done: number; inProgress: number; notStarted: number; remainingWork: number }
  >();
  const blocked: unknown[] = [];
  const stale: { idleDays: number }[] = [];
  const unassigned: unknown[] = [];
  const noEstimate: unknown[] = [];
  const completed: unknown[] = [];
  const progressed: unknown[] = [];
  const added: unknown[] = [];
  let pointsTotal = 0;
  let pointsDone = 0;
  let remainingTotal = 0;

  for (const item of items) {
    const category = categoryOf(item);
    totals[category]++;
    if (category === "Removed") continue;
    const done = category === "Completed";
    const assignee = personName(item.fields["System.AssignedTo"]);
    const remaining = number(item.fields[REMAINING_WORK]);
    const points = pointsField ? number(item.fields[pointsField]) : 0;
    const type = String(item.fields["System.WorkItemType"] || "").toLowerCase();
    pointsTotal += points;
    if (done) pointsDone += points;
    else remainingTotal += remaining;

    const name = assignee || "Unassigned";
    const row = people.get(name) || { name, total: 0, done: 0, inProgress: 0, notStarted: 0, remainingWork: 0 };
    row.total++;
    if (done) row.done++;
    else if (category === "Proposed") row.notStarted++;
    else row.inProgress++;
    if (!done) row.remainingWork += remaining;
    people.set(name, row);

    const changed = Date.parse(String(item.fields["System.ChangedDate"] || ""));
    const stateChanged = Date.parse(String(item.fields[STATE_CHANGE_DATE] || "")) || changed;
    const created = Date.parse(String(item.fields["System.CreatedDate"] || ""));
    if (!done) {
      if (isBlocked(item)) blocked.push(brief(item));
      if (category !== "Proposed" && now - changed > STALE_DAYS * DAY)
        stale.push({ ...brief(item), idleDays: Math.floor((now - changed) / DAY) });
      if (!assignee) unassigned.push(brief(item));
      const unestimated = type === "task" ? has(REMAINING_WORK) && !remaining : !!pointsField && REQUIREMENT_TYPES.has(type) && !points;
      if (unestimated) noEstimate.push(brief(item));
    }
    if (stateChanged >= since.getTime()) {
      if (done) completed.push(brief(item));
      else if (category !== "Proposed") progressed.push(brief(item));
    }
    if (created >= since.getTime()) added.push(brief(item));
  }
  stale.sort((a, b) => b.idleDays - a.idleDays);

  const capacityByName = new Map((capacity?.members || []).map((member) => [String(member.name || "").toLowerCase(), member]));
  for (const member of capacity?.members || []) {
    if (member.name && member.remainingHours > 0 && !people.has(member.name))
      people.set(member.name, { name: member.name, total: 0, done: 0, inProgress: 0, notStarted: 0, remainingWork: 0 });
  }
  const personRows = [...people.values()]
    .map((row) => {
      const member = capacityByName.get(row.name.toLowerCase());
      const capacityHours = member && member.totalHours > 0 ? member.remainingHours : undefined;
      return {
        ...row,
        remainingWork: round(row.remainingWork),
        capacityHours,
        loadPercent: capacityHours ? Math.round((row.remainingWork / capacityHours) * 100) : undefined,
      };
    })
    .sort((a, b) => (a.name === "Unassigned" ? 1 : 0) - (b.name === "Unassigned" ? 1 : 0) || b.total - b.done - (a.total - a.done));

  const days = weekdays(sprint.attributes?.startDate, sprint.attributes?.finishDate);
  const today = localDay();
  const workingDays = capacity?.workingDays ?? days.length;
  const remainingDays = capacity?.remainingWorkingDays ?? days.filter((day) => day >= today).length;
  const active = items.length - totals.Removed;
  const capacityHours = capacity && capacity.totalHours > 0 ? capacity.remainingHours : undefined;
  return {
    team: team.name,
    mode,
    sprint: {
      name: sprint.name,
      path: sprint.path,
      start: sprint.attributes?.startDate?.slice(0, 10),
      finish: sprint.attributes?.finishDate?.slice(0, 10),
      workingDays,
      remainingWorkingDays: remainingDays,
      elapsedPercent: workingDays ? Math.round(((workingDays - remainingDays) / workingDays) * 100) : undefined,
    },
    url: sprintBoardUrl(project, team, sprint),
    count: active,
    totals: {
      proposed: totals.Proposed,
      inProgress: totals.InProgress,
      resolved: totals.Resolved,
      completed: totals.Completed,
      removed: totals.Removed || undefined,
    },
    completedPercent: active ? Math.round((totals.Completed / active) * 100) : 0,
    points:
      pointsField && pointsTotal
        ? { field: definitions.get(pointsField.toLowerCase())?.name || pointsField, total: round(pointsTotal), done: round(pointsDone) }
        : undefined,
    remainingWork: has(REMAINING_WORK) ? { hours: round(remainingTotal), capacityHours } : undefined,
    people: personRows.slice(0, 30),
    attention: { blocked: listOf(blocked), stale: listOf(stale), unassigned: listOf(unassigned), noEstimate: listOf(noEstimate) },
    since: localDay(since),
    recent: { completed: listOf(completed), progressed: listOf(progressed), added: listOf(added) },
    truncated: ids.length >= REPORT_LIMIT || undefined,
    notes: [
      capacity?.note,
      `Stale means in progress with no change for more than ${STALE_DAYS} days. Mention items as #ID; the app links them.`,
    ].filter(Boolean),
  };
}

function requireDate(value: unknown, name: string): string {
  const text = requireString(value, name).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) throw new Error(`${name} must be a date in YYYY-MM-DD format.`);
  return text;
}
