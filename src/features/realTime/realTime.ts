// Real time: how long work really took, worked out from when things happened (state changes, who was assigned, Blocked,
// linked pull requests and builds) instead of typed estimates. Pure, so every number here is tested; the loader reads the
// data and the card only shows what this returns. Only working hours count: the team's working days, between the
// opening and closing hour, in the browser's time zone.
import type { WorkItemUpdate } from "../../platform/ado";
import { personName } from "../../platform/ado";
import { WEEKDAYS } from "../../lib/calendar";

export const PHASES = ["working", "review", "deploy", "testing", "waiting", "blocked"] as const;
export type Phase = (typeof PHASES)[number];
export type PhaseHours = Record<Phase, number>;

const HOUR = 3_600_000;
const DAY = 86_400_000;
const BLOCKED_FIELD = "Microsoft.VSTS.CMMI.Blocked";

export interface WorkingCalendar {
  /** 0 is Sunday, as Date.getDay(). */
  workingDays: number[];
  startHour: number;
  endHour: number;
  /** The team's days off (YYYY-MM-DD), not counted. */
  daysOff?: string[];
}

export const DEFAULT_CALENDAR: WorkingCalendar = { workingDays: [...WEEKDAYS], startHour: 9, endHour: 17 };

export const hoursPerDay = (calendar: WorkingCalendar) => Math.max(1, calendar.endHour - calendar.startHour);
export const round1 = (value: number) => Math.round(value * 10) / 10;
export const emptyPhases = (): PhaseHours => ({ working: 0, review: 0, deploy: 0, testing: 0, waiting: 0, blocked: 0 });

const pad = (value: number) => String(value).padStart(2, "0");
/** A local calendar day as YYYY-MM-DD, the way team days off are written. */
const localDay = (day: Date) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

/** Working hours between two moments: only the team's working days, between the opening and closing hour. */
export function workingHours(from: number, to: number, calendar: WorkingCalendar): number {
  if (!(to > from)) return 0;
  let total = 0;
  const day = new Date(from);
  day.setHours(0, 0, 0, 0);
  const off = new Set(calendar.daysOff || []);
  // Ten years of days at most, so a broken date can't loop for long.
  for (let guard = 0; day.getTime() < to && guard < 3700; guard++) {
    if (calendar.workingDays.includes(day.getDay()) && !off.has(localDay(day))) {
      const open = new Date(day);
      open.setHours(calendar.startHour, 0, 0, 0);
      const close = new Date(day);
      close.setHours(calendar.endHour, 0, 0, 0);
      const start = Math.max(from, open.getTime());
      const end = Math.min(to, close.getTime());
      if (end > start) total += end - start;
    }
    day.setDate(day.getDate() + 1);
  }
  return total / HOUR;
}

/** The item at one moment: its state, the state's category, who had it and whether it was blocked. */
export interface Snapshot {
  at: number;
  state: string;
  category: string;
  assignee?: string;
  blocked: boolean;
}

/** A linked pull request: when it was opened and, once completed, when it merged. Abandoned ones are left out. */
export interface PrSpan {
  id: number;
  created: number;
  merged?: number;
}

export interface ItemTimeline {
  snapshots: Snapshot[];
  prs: PrSpan[];
  /** When linked builds that shipped the item finished. */
  deploys: number[];
}

export interface Segment {
  from: number;
  to: number;
  phase: Phase;
  who?: string;
  hours: number;
}

const time = (value: unknown) => {
  const parsed = Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** "Ana Lima <ana@contoso.com>" or an identity object, as a plain name. */
export function who(value: unknown): string | undefined {
  const name = personName(value)
    .replace(/\s*<[^>]*>\s*$/, "")
    .trim();
  return name || undefined;
}

const isBlocked = (blockedField: unknown, tags: unknown) =>
  String(blockedField ?? "").toLowerCase() === "yes" ||
  String(tags ?? "")
    .split(";")
    .some((tag) => tag.trim().toLowerCase() === "blocked");

/** One snapshot per update that changed the state, the assignee or Blocked (the field, or a Blocked tag). */
export function snapshotsOf(
  updates: readonly WorkItemUpdate[],
  type: string,
  category: (type: string, state: string) => string,
): Snapshot[] {
  const snapshots: Snapshot[] = [];
  let state = "";
  let assignee: string | undefined;
  let blockedField: unknown;
  let tags: unknown;
  for (const update of updates) {
    const fields = update.fields || {};
    const at = time(fields["System.ChangedDate"]?.newValue) ?? time(update.revisedDate);
    if (at === undefined) continue;
    let changed = false;
    if (fields["System.State"] && fields["System.State"].newValue !== undefined) {
      state = String(fields["System.State"].newValue);
      changed = true;
    }
    if (fields["System.AssignedTo"]) {
      assignee = who(fields["System.AssignedTo"].newValue);
      changed = true;
    }
    if (fields[BLOCKED_FIELD]) {
      blockedField = fields[BLOCKED_FIELD].newValue;
      changed = true;
    }
    if (fields["System.Tags"]) {
      tags = fields["System.Tags"].newValue;
      changed = true;
    }
    if (!changed || !state) continue;
    const snapshot: Snapshot = {
      at,
      state,
      category: category(type, state),
      blocked: isBlocked(blockedField, tags),
      ...(assignee ? { assignee } : {}),
    };
    const last = snapshots[snapshots.length - 1];
    if (last && last.at === at) snapshots[snapshots.length - 1] = snapshot;
    else snapshots.push(snapshot);
  }
  return snapshots;
}

const STARTED = new Set(["InProgress", "Resolved", "Completed"]);
const CLOSED = new Set(["Completed", "Removed"]);

/** When the work started: the first move out of the proposed states. Time before it is backlog, not real time. */
export function startOf(snapshots: readonly Snapshot[]): number | undefined {
  return snapshots.find((snapshot) => STARTED.has(snapshot.category))?.at;
}

/** When the item was finished, if it is now in a completed state. */
export function finishOf(snapshots: readonly Snapshot[]): number | undefined {
  const last = snapshots[snapshots.length - 1];
  if (!last || last.category !== "Completed") return undefined;
  let index = snapshots.length - 1;
  while (index > 0 && snapshots[index - 1].category === "Completed") index--;
  return snapshots[index].at;
}

function phaseAt(snapshot: Snapshot, at: number, timeline: ItemTimeline, lastMerge: number | undefined): Phase | undefined {
  if (CLOSED.has(snapshot.category)) return undefined;
  if (snapshot.blocked) return "blocked";
  if (snapshot.category === "Proposed") return "waiting";
  if (snapshot.category === "Resolved") return "testing";
  if (timeline.prs.some((pr) => pr.created <= at && (pr.merged === undefined || at < pr.merged))) return "review";
  if (lastMerge !== undefined && at >= lastMerge && !timeline.deploys.some((deploy) => deploy >= lastMerge && deploy <= at))
    return "deploy";
  return "working";
}

/** The item's real time as phases: from the start of work until it was finished (or now), each phase with who had the item. */
export function segmentsOf(timeline: ItemTimeline, now: number, calendar: WorkingCalendar): Segment[] {
  const { snapshots } = timeline;
  const started = startOf(snapshots);
  if (started === undefined) return [];
  const merges = timeline.prs.map((pr) => pr.merged).filter((merged): merged is number => merged !== undefined);
  const lastMerge = merges.length ? Math.max(...merges) : undefined;
  const cuts = [...timeline.prs.flatMap((pr) => (pr.merged === undefined ? [pr.created] : [pr.created, pr.merged])), ...timeline.deploys];
  const segments: Segment[] = [];
  snapshots.forEach((snapshot, index) => {
    const from = Math.max(snapshot.at, started);
    const to = Math.min(index + 1 < snapshots.length ? snapshots[index + 1].at : now, now);
    if (!(to > from)) return;
    const points = [from, ...cuts.filter((cut) => cut > from && cut < to).sort((a, b) => a - b), to];
    for (let part = 0; part + 1 < points.length; part++) {
      const [start, end] = [points[part], points[part + 1]];
      if (!(end > start)) continue;
      const phase = phaseAt(snapshot, start, timeline, lastMerge);
      if (!phase) continue;
      const previous = segments[segments.length - 1];
      if (previous && previous.phase === phase && previous.who === snapshot.assignee && previous.to === start) previous.to = end;
      else segments.push({ from: start, to: end, phase, hours: 0, ...(snapshot.assignee ? { who: snapshot.assignee } : {}) });
    }
  });
  for (const segment of segments) segment.hours = round1(workingHours(segment.from, segment.to, calendar));
  return segments.filter((segment) => segment.hours > 0 || segment.to === now);
}

/**
 * Focus-adjusted working hours per segment: while one person had several items in Working at the same time, each hour
 * is shared between them, so a person's adjusted hours never add up to more than the hours they were at work.
 */
export function focusAdjusted(lists: readonly (readonly Segment[])[], calendar: WorkingCalendar): Map<Segment, number> {
  const adjusted = new Map<Segment, number>();
  const byPerson = new Map<string, Segment[]>();
  for (const segments of lists)
    for (const segment of segments) {
      if (segment.phase !== "working") continue;
      if (!segment.who) adjusted.set(segment, segment.hours);
      else byPerson.set(segment.who, [...(byPerson.get(segment.who) || []), segment]);
    }
  for (const segments of byPerson.values()) {
    const points = [...new Set(segments.flatMap((segment) => [segment.from, segment.to]))].sort((a, b) => a - b);
    for (const segment of segments) adjusted.set(segment, 0);
    for (let index = 0; index + 1 < points.length; index++) {
      const [start, end] = [points[index], points[index + 1]];
      const active = segments.filter((segment) => segment.from <= start && segment.to >= end);
      if (!active.length) continue;
      const share = workingHours(start, end, calendar) / active.length;
      for (const segment of active) adjusted.set(segment, (adjusted.get(segment) || 0) + share);
    }
  }
  for (const [segment, hours] of adjusted) adjusted.set(segment, round1(hours));
  return adjusted;
}

export interface RealTimeItemInput {
  id: number;
  title: string;
  type: string;
  state: string;
  assignee?: string;
  timeline: ItemTimeline;
}

export interface RealTimeItem {
  id: number;
  title: string;
  type: string;
  state: string;
  assignee?: string;
  started?: string;
  finished?: string;
  /** Calendar days from the start of work to finished, or to now. */
  days?: number;
  phases: PhaseHours;
  /** Working hours with focus adjustment. */
  focus: number;
  total: number;
}

export interface RealTimePerson {
  name: string;
  phases: PhaseHours;
  focus: number;
  items: number;
}

export interface RealTimeSummary {
  items: RealTimeItem[];
  phases: PhaseHours;
  focus: number;
  total: number;
  /** The phase other than Working with the most hours: where the work waited longest. */
  longestWait?: Phase;
  people?: RealTimePerson[];
  /** The single item's phases in order, when there is one item. */
  segments?: (Omit<Segment, "from" | "to"> & { from: string; to: string })[];
  prs?: { id: number; created: string; merged?: string }[];
  deploys?: string[];
  notStarted: number;
}

const iso = (value: number) => new Date(value).toISOString();
const add = (target: PhaseHours, phase: Phase, hours: number) => (target[phase] = round1(target[phase] + hours));
const sum = (phases: PhaseHours) => round1(PHASES.reduce((total, phase) => total + phases[phase], 0));

/**
 * Real time for one item or many: per item, totals, per person and, for one item, its timeline. `people` is true for
 * everyone's rows (project administrators), a name for that person's own row only, or false for none.
 */
export function summarize(
  inputs: readonly RealTimeItemInput[],
  options: { now: number; calendar: WorkingCalendar; people: boolean | string },
): RealTimeSummary {
  const { now, calendar } = options;
  const me = typeof options.people === "string" ? options.people.trim().toLowerCase() : "";
  // Names are compared as Azure DevOps shows them; two people with the same display name would share a row.
  const shown = (name: string | undefined) => !!name && (options.people === true || (!!me && name.trim().toLowerCase() === me));
  const lists = inputs.map((input) => segmentsOf(input.timeline, now, calendar));
  const adjusted = focusAdjusted(lists, calendar);
  const totals = emptyPhases();
  const people = new Map<string, RealTimePerson & { ids: Set<number> }>();
  let notStarted = 0;
  const items = inputs.map((input, index): RealTimeItem => {
    const segments = lists[index];
    const phases = emptyPhases();
    let focus = 0;
    for (const segment of segments) {
      add(phases, segment.phase, segment.hours);
      add(totals, segment.phase, segment.hours);
      const share = adjusted.get(segment) || 0;
      focus += share;
      if (shown(segment.who) && segment.who) {
        const person = people.get(segment.who) || { name: segment.who, phases: emptyPhases(), focus: 0, items: 0, ids: new Set<number>() };
        add(person.phases, segment.phase, segment.hours);
        person.focus = round1(person.focus + share);
        person.ids.add(input.id);
        people.set(segment.who, person);
      }
    }
    const started = startOf(input.timeline.snapshots);
    const finished = finishOf(input.timeline.snapshots);
    if (started === undefined) notStarted++;
    return {
      id: input.id,
      title: input.title,
      type: input.type,
      state: input.state,
      // Each item's assignee next to its hours adds up to the per-person totals, so it goes with them: everyone's for
      // administrators, the person's own otherwise.
      ...(input.assignee && (shown(input.assignee) || inputs.length === 1) ? { assignee: input.assignee } : {}),
      ...(started !== undefined ? { started: iso(started), days: round1(((finished ?? now) - started) / DAY) } : {}),
      ...(finished !== undefined ? { finished: iso(finished) } : {}),
      phases,
      focus: round1(focus),
      total: sum(phases),
    };
  });
  const waits = PHASES.filter((phase) => phase !== "working" && totals[phase] > 0).sort((a, b) => totals[b] - totals[a]);
  const single = inputs.length === 1 ? inputs[0] : undefined;
  return {
    items,
    phases: totals,
    focus: round1(items.reduce((total, item) => total + item.focus, 0)),
    total: sum(totals),
    ...(waits.length ? { longestWait: waits[0] } : {}),
    ...(options.people === true || people.size
      ? {
          people: [...people.values()]
            .map(({ ids, ...person }) => ({ ...person, items: ids.size }))
            .sort((a, b) => sum(b.phases) - sum(a.phases)),
        }
      : {}),
    ...(single
      ? {
          segments: lists[0].map((segment) => ({ ...segment, from: iso(segment.from), to: iso(segment.to) })),
          prs: single.timeline.prs.map((pr) => ({
            id: pr.id,
            created: iso(pr.created),
            ...(pr.merged !== undefined ? { merged: iso(pr.merged) } : {}),
          })),
          deploys: single.timeline.deploys.map(iso),
        }
      : {}),
    notStarted,
  };
}

/** Hours as working days and hours, such as "2d 3h" for 19 hours in an 8-hour day. */
export function formatHours(hours: number, calendar: WorkingCalendar = DEFAULT_CALENDAR): string {
  const perDay = hoursPerDay(calendar);
  const rounded = Math.round(hours);
  if (hours > 0 && rounded === 0) return "<1h";
  const days = Math.floor(rounded / perDay);
  const rest = rounded - days * perDay;
  return days ? (rest ? `${days}d ${rest}h` : `${days}d`) : `${rest}h`;
}
