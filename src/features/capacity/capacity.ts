// Capacity overview: remaining work against the capacity left in a sprint, for one team or many, by team, person and
// Activity. The rules follow the Work details panel on the Sprints page. Pure functions, so they are easy to test.

export interface DayRange {
  start?: string;
  end?: string;
}

export interface CapacityPerson {
  /** Identity id, unique name or display name: whatever matches the Assigned To field best. */
  id?: string;
  uniqueName?: string;
  name: string;
  activities: { name: string; perDay: number }[];
  daysOff: DayRange[];
}

export interface CapacityWorkItem {
  id: number;
  assignedTo?: { id?: string; uniqueName?: string; name: string };
  activity?: string;
  remaining: number;
}

export interface TeamCapacityInput {
  team: { id: string; name: string };
  sprint: { id: string; name: string; path: string; start?: string; finish?: string };
  /** The team's working days, 0 = Sunday ... 6 = Saturday. */
  workingDays: number[];
  teamDaysOff: DayRange[];
  people: CapacityPerson[];
  items: CapacityWorkItem[];
  /** Today as YYYY-MM-DD in the viewer's time zone. */
  today: string;
}

/** Hours of remaining work against hours of capacity left; capacity is undefined when none is set. */
export interface Load {
  work: number;
  capacity?: number;
}

export interface PersonLoad extends Load {
  key: string;
  name: string;
  /** Activities this person has capacity for. */
  activities: string[];
  daysOff?: number;
}

export interface ActivityLoad extends Load {
  name: string;
}

export interface TeamCapacityResult extends Load {
  team: string;
  teamId: string;
  sprint: { name: string; path: string; start?: string; finish?: string };
  workDays: number;
  daysLeft: number;
  people: PersonLoad[];
  activities: ActivityLoad[];
  /** Work item contributions, so a task shared by two teams' areas counts once across teams. */
  items: { id: number; person: string; activity: string; remaining: number }[];
}

/** The key of rows without a person or an Activity. */
export const UNASSIGNED = "";

const DAY_MS = 24 * 3600 * 1000;
export const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export const round1 = (value: number) => Math.round(value * 10) / 10;

/** Working days of a team from start to end inclusive, as YYYY-MM-DD (UTC calendar days, as Azure DevOps stores them). */
export function workingDaysBetween(start: string | undefined, end: string | undefined, workingDays: number[]): string[] {
  if (!start || !end) return [];
  const days: string[] = [];
  const allowed = new Set(workingDays.length ? workingDays : [1, 2, 3, 4, 5]);
  const day = new Date(`${start.slice(0, 10)}T00:00:00Z`);
  const last = new Date(`${end.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || Number.isNaN(last.getTime())) return [];
  for (let guard = 0; day <= last && guard < 800; guard++) {
    if (allowed.has(day.getUTCDay())) days.push(day.toISOString().slice(0, 10));
    day.setTime(day.getTime() + DAY_MS);
  }
  return days;
}

/** Every calendar day covered by the ranges, as YYYY-MM-DD. */
export function daysIn(ranges: DayRange[] | undefined): Set<string> {
  return new Set((ranges || []).flatMap((range) => workingDaysBetween(range.start, range.end, [0, 1, 2, 3, 4, 5, 6])));
}

/** Weekday numbers from the team settings' names, such as ["monday", "tuesday"]; Monday to Friday when unknown. */
export function weekdayNumbers(names: unknown): number[] {
  const numbers = (Array.isArray(names) ? names : [])
    .map((name) => (typeof name === "number" ? name : DAY_NAMES.indexOf(String(name).toLowerCase())))
    .filter((value) => Number.isInteger(value) && value >= 0 && value <= 6);
  return numbers.length ? [...new Set(numbers)] : [1, 2, 3, 4, 5];
}

const lower = (value: string | undefined) => (value || "").trim().toLowerCase();

/** A stable key for a person, so the same person in two teams becomes one row. */
export function personKey(person: { id?: string; uniqueName?: string; name: string }): string {
  return lower(person.uniqueName) || lower(person.id) || lower(person.name);
}

/** Matches a work item's assignee to a person on the Capacity page: by unique name, then identity id, then display name. */
function matchPerson(people: CapacityPerson[], assignee: CapacityWorkItem["assignedTo"]): CapacityPerson | undefined {
  if (!assignee) return undefined;
  const unique = lower(assignee.uniqueName);
  const id = lower(assignee.id);
  const name = lower(assignee.name);
  return (
    (unique && people.find((person) => lower(person.uniqueName) === unique)) ||
    (id && people.find((person) => lower(person.id) === id)) ||
    (name && people.find((person) => lower(person.name) === name)) ||
    undefined
  );
}

/** Capacity and remaining work of one team in one sprint, following the Work details panel. */
export function teamCapacity(input: TeamCapacityInput): TeamCapacityResult {
  const sprintDays = workingDaysBetween(input.sprint.start, input.sprint.finish, input.workingDays);
  const teamOff = daysIn(input.teamDaysOff);
  const workDays = sprintDays.filter((day) => !teamOff.has(day));
  const left = workDays.filter((day) => day >= input.today);

  const people = new Map<string, PersonLoad>();
  const activities = new Map<string, ActivityLoad>();
  const activity = (name: string) => {
    const key = name.trim();
    let row = activities.get(key);
    if (!row) activities.set(key, (row = { name: key, work: 0 }));
    return row;
  };
  const single = new Map<string, string>();
  let teamCapacitySet = false;
  let capacityLeft = 0;

  for (const person of input.people) {
    const key = personKey(person);
    if (!key) continue;
    const own = daysIn(person.daysOff);
    const myDaysLeft = left.filter((day) => !own.has(day)).length;
    const named = person.activities.filter((entry) => entry.perDay > 0);
    const perDay = named.reduce((sum, entry) => sum + entry.perDay, 0);
    const row: PersonLoad = people.get(key) || {
      key,
      name: person.name,
      activities: [],
      work: 0,
    };
    if (perDay > 0) {
      teamCapacitySet = true;
      row.capacity = (row.capacity || 0) + perDay * myDaysLeft;
      capacityLeft += perDay * myDaysLeft;
      for (const entry of named) {
        const target = activity(entry.name);
        target.capacity = (target.capacity || 0) + entry.perDay * myDaysLeft;
        if (!row.activities.includes(entry.name.trim())) row.activities.push(entry.name.trim());
      }
    }
    const offInSprint = workDays.filter((day) => own.has(day)).length;
    if (offInSprint) row.daysOff = offInSprint;
    const distinct = [...new Set(named.map((entry) => entry.name.trim()))];
    if (distinct.length === 1) single.set(key, distinct[0]);
    people.set(key, row);
  }

  const items: TeamCapacityResult["items"] = [];
  let work = 0;
  for (const item of input.items) {
    const remaining = Number.isFinite(item.remaining) && item.remaining > 0 ? item.remaining : 0;
    const known = matchPerson(input.people, item.assignedTo);
    const key = known ? personKey(known) : item.assignedTo ? personKey(item.assignedTo) : UNASSIGNED;
    let row = people.get(key);
    if (!row) {
      row = { key, name: known?.name || item.assignedTo?.name || "", activities: [], work: 0 };
      people.set(key, row);
    }
    row.work += remaining;
    const activityName = (item.activity || "").trim() || single.get(key) || UNASSIGNED;
    activity(activityName).work += remaining;
    work += remaining;
    items.push({ id: item.id, person: key, activity: activityName, remaining });
  }

  const tidy = <T extends Load>(row: T): T => ({
    ...row,
    work: round1(row.work),
    ...(row.capacity !== undefined ? { capacity: round1(row.capacity) } : {}),
  });
  const byName = (a: { name: string }, b: { name: string }) =>
    (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  return {
    team: input.team.name,
    teamId: input.team.id,
    sprint: {
      name: input.sprint.name,
      path: input.sprint.path,
      start: input.sprint.start?.slice(0, 10),
      finish: input.sprint.finish?.slice(0, 10),
    },
    workDays: workDays.length,
    daysLeft: left.length,
    work: round1(work),
    ...(teamCapacitySet ? { capacity: round1(capacityLeft) } : {}),
    people: [...people.values()]
      .filter((row) => row.work > 0 || row.capacity !== undefined || row.key !== UNASSIGNED)
      .map(tidy)
      .sort(byName),
    activities: [...activities.values()]
      .filter((row) => row.work > 0 || row.capacity !== undefined)
      .map(tidy)
      .sort(byName),
    items,
  };
}

export interface Share extends Load {
  team: string;
}

export interface OverviewPerson extends Load {
  key: string;
  name: string;
  activities: string[];
  teams: Share[];
}

export interface OverviewActivity extends Load {
  name: string;
  teams: Share[];
}

export interface Overview extends Load {
  teams: TeamCapacityResult[];
  people: OverviewPerson[];
  activities: OverviewActivity[];
}

const add = (a: number | undefined, b: number | undefined) => (a === undefined && b === undefined ? undefined : (a || 0) + (b || 0));

/**
 * Several teams in one view. Capacity adds up across teams (a person in two teams has capacity in both); remaining work
 * counts each work item once, even when two teams' area paths overlap, credited to the first team that has it.
 */
export function combine(teams: TeamCapacityResult[]): Overview {
  const seen = new Set<number>();
  const people = new Map<string, OverviewPerson>();
  const activities = new Map<string, OverviewActivity>();
  let capacity: number | undefined;
  let work = 0;
  for (const team of teams) {
    capacity = add(capacity, team.capacity);
    const share = (rows: Share[]) => {
      let row = rows.find((entry) => entry.team === team.team);
      if (!row) rows.push((row = { team: team.team, work: 0 }));
      return row;
    };
    for (const person of team.people) {
      let row = people.get(person.key);
      if (!row) people.set(person.key, (row = { key: person.key, name: person.name, activities: [], teams: [], work: 0 }));
      row.capacity = add(row.capacity, person.capacity);
      for (const name of person.activities) if (!row.activities.includes(name)) row.activities.push(name);
      const part = share(row.teams);
      part.capacity = add(part.capacity, person.capacity);
    }
    for (const entry of team.activities) {
      let row = activities.get(entry.name);
      if (!row) activities.set(entry.name, (row = { name: entry.name, teams: [], work: 0 }));
      row.capacity = add(row.capacity, entry.capacity);
      const part = share(row.teams);
      part.capacity = add(part.capacity, entry.capacity);
    }
    for (const item of team.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      work += item.remaining;
      const person = people.get(item.person);
      if (person) {
        person.work += item.remaining;
        share(person.teams).work += item.remaining;
      }
      const entry = activities.get(item.activity);
      if (entry) {
        entry.work += item.remaining;
        share(entry.teams).work += item.remaining;
      }
    }
  }
  const tidy = <T extends Load & { teams: Share[] }>(row: T): T => ({
    ...row,
    work: round1(row.work),
    ...(row.capacity !== undefined ? { capacity: round1(row.capacity) } : {}),
    teams: row.teams.map((part) => ({
      team: part.team,
      work: round1(part.work),
      ...(part.capacity !== undefined ? { capacity: round1(part.capacity) } : {}),
    })),
  });
  const byName = (a: { name: string }, b: { name: string }) =>
    (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  return {
    teams,
    work: round1(work),
    ...(capacity !== undefined ? { capacity: round1(capacity) } : {}),
    people: [...people.values()]
      .filter((row) => row.work > 0 || row.capacity !== undefined || row.key !== UNASSIGNED)
      .map(tidy)
      .sort(byName),
    activities: [...activities.values()].map(tidy).sort(byName),
  };
}

export type LoadStatus = "none" | "fits" | "over";

/** Green when the work fits in the capacity left, red when it doesn't; no bar when no capacity is set. */
export function loadStatus(load: Load): LoadStatus {
  if (load.capacity === undefined) return "none";
  return load.work > load.capacity + 1e-9 ? "over" : "fits";
}

/** Work as a percentage of capacity, or undefined without capacity. */
export function loadPercent(load: Load): number | undefined {
  if (load.capacity === undefined) return undefined;
  if (load.capacity <= 0) return load.work > 0 ? undefined : 0;
  return Math.round((load.work / load.capacity) * 100);
}

/** The sprint a team has on a date (YYYY-MM-DD). */
export function sprintOnDate<T extends { attributes?: { startDate?: string; finishDate?: string } }>(
  sprints: T[],
  date: string,
): T | undefined {
  return sprints.find((sprint) => {
    const start = sprint.attributes?.startDate?.slice(0, 10);
    const finish = sprint.attributes?.finishDate?.slice(0, 10);
    return !!start && !!finish && start <= date && date <= finish;
  });
}

/** How a capacity overview is grouped: by team, person or Activity. */
export type CapacityView = "team" | "person" | "activity";
export const CAPACITY_VIEWS: CapacityView[] = ["team", "person", "activity"];
