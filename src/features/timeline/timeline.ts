export type DateSource = "dates" | "iteration" | "children" | "predecessor" | "estimate" | "none";

export interface TimelineInput {
  id: number;
  title: string;
  type: string;
  state: string;
  done: boolean;
  parentId?: number;
  predecessors: number[];
  /** ISO dates (YYYY-MM-DD). */
  start?: string;
  target?: string;
  /** When a done item actually finished. */
  closed?: string;
  iterationStart?: string;
  iterationFinish?: string;
  remainingHours?: number;
  completedHours?: number;
  assignedTo?: string;
  group?: string;
  url?: string;
}

export interface TimelineRow {
  id: number;
  title: string;
  type: string;
  state: string;
  depth: number;
  parentId?: number;
  hasChildren: boolean;
  group?: string;
  assignedTo?: string;
  url?: string;
  start?: string;
  end?: string;
  /** When the item will likely finish, after predecessors and children push it. */
  forecastEnd?: string;
  target?: string;
  source: DateSource;
  /** 0 to 1, when known. */
  progress?: number;
  done: boolean;
  /** Not done and its end date has passed. */
  overdue: boolean;
  /** Not done and its forecast finish is after its target date. */
  beyondTarget: boolean;
  critical: boolean;
  milestone: boolean;
  predecessors: number[];
}

export type GroupStatus = "done" | "onTrack" | "atRisk" | "late" | "unscheduled";

export interface TimelineGroup {
  name: string;
  status: GroupStatus;
  start?: string;
  end?: string;
  items: number;
  done: number;
  overdue: number;
  beyondTarget: number;
  /** Items behind the status, worst first. */
  reasons: { id: number; title: string; reason: "overdue" | "beyondTarget"; days: number }[];
}

export interface Schedule {
  rows: TimelineRow[];
  start?: string;
  end?: string;
  critical: number[];
}

const DAY = 86_400_000;
export const toDay = (iso: string): number => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
export const fromDay = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);
const validDate = (value: string | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}/.test(value) && Number.isFinite(toDay(value)) ? value.slice(0, 10) : undefined;
/** A working day has about six hours of focused work. */
const HOURS_PER_DAY = 6;
const DEFAULT_DAYS = 5;

interface Planned {
  start?: number;
  end?: number;
  source: DateSource;
}

/** Schedules items. `shifts` moves the planned dates of some items by whole days, for what-if questions. */
export function schedule(items: TimelineInput[], today: string, shifts: { id: number; days: number }[] = []): Schedule {
  const byId = new Map(items.map((item) => [item.id, item]));
  const children = new Map<number, number[]>();
  for (const item of items) {
    if (item.parentId && byId.has(item.parentId) && item.parentId !== item.id)
      children.set(item.parentId, [...(children.get(item.parentId) || []), item.id]);
  }
  const shiftOf = new Map(shifts.map((shift) => [shift.id, Math.round(shift.days)]));
  const todayDay = toDay(today);

  // Own dates: the item's fields, then its iteration, then an estimate from remaining work.
  const own = new Map<number, Planned>();
  for (const item of items) {
    const fieldStart = validDate(item.start);
    const fieldEnd = item.done ? validDate(item.closed) || validDate(item.target) : validDate(item.target);
    let start = fieldStart
      ? toDay(fieldStart)
      : item.iterationStart && validDate(item.iterationStart)
        ? toDay(item.iterationStart)
        : undefined;
    let end = fieldEnd
      ? toDay(fieldEnd)
      : item.iterationFinish && validDate(item.iterationFinish)
        ? toDay(item.iterationFinish)
        : undefined;
    let source: DateSource = fieldStart || fieldEnd ? "dates" : start !== undefined || end !== undefined ? "iteration" : "none";
    if (start !== undefined && end === undefined) {
      end = start + Math.max(0, Math.ceil((item.remainingHours || DEFAULT_DAYS * HOURS_PER_DAY) / HOURS_PER_DAY) - 1);
      source = source === "none" ? "estimate" : source;
    }
    if (end !== undefined && start === undefined && !children.has(item.id)) start = end;
    if (start !== undefined && end !== undefined && end < start) end = start;
    const shift = shiftOf.get(item.id) || 0;
    own.set(item.id, { start: start === undefined ? undefined : start + shift, end: end === undefined ? undefined : end + shift, source });
  }

  // Planned span: children fill in what the item itself doesn't say.
  const planned = new Map<number, Planned>();
  const plan = (id: number, trail: Set<number>): Planned => {
    const known = planned.get(id);
    if (known) return known;
    const mine = own.get(id) || { source: "none" as DateSource };
    if (trail.has(id)) return mine;
    trail.add(id);
    const kids = (children.get(id) || []).map((child) => plan(child, trail));
    trail.delete(id);
    const starts = kids.map((kid) => kid.start).filter((day): day is number => day !== undefined);
    const ends = kids.map((kid) => kid.end).filter((day): day is number => day !== undefined);
    const result: Planned = {
      start: mine.start ?? (starts.length ? Math.min(...starts) : undefined),
      end: mine.end ?? (ends.length ? Math.max(...ends) : undefined),
      source: mine.source !== "none" ? mine.source : starts.length || ends.length ? "children" : "none",
    };
    planned.set(id, result);
    return result;
  };
  items.forEach((item) => plan(item.id, new Set()));

  // Forecast: an item can't start before its predecessors finish, and a parent finishes with its last child.
  const forecast = new Map<number, { start?: number; end?: number; driver?: number; source: DateSource }>();
  const predict = (id: number, trail: Set<number>): { start?: number; end?: number; driver?: number; source: DateSource } => {
    const known = forecast.get(id);
    if (known) return known;
    const item = byId.get(id)!;
    const span = planned.get(id) || { source: "none" as DateSource };
    if (trail.has(id)) return { start: span.start, end: span.end, source: span.source };
    trail.add(id);
    let start = span.start;
    let end = span.end;
    let source = span.source;
    let driver: number | undefined;
    if (!item.done) {
      for (const predecessorId of item.predecessors) {
        if (!byId.has(predecessorId)) continue;
        const before = predict(predecessorId, trail);
        if (before.end === undefined) continue;
        const earliest = before.end + 1;
        if (start === undefined) {
          const length =
            end !== undefined && span.start !== undefined
              ? end - span.start
              : Math.max(0, Math.ceil((item.remainingHours || DEFAULT_DAYS * HOURS_PER_DAY) / HOURS_PER_DAY) - 1);
          start = earliest;
          end = Math.max(end ?? earliest, earliest + length);
          source = source === "none" ? "predecessor" : source;
          driver = predecessorId;
        } else if (start < earliest) {
          const delta = earliest - start;
          start += delta;
          end = (end ?? start) + delta;
          driver = predecessorId;
        }
      }
      let latestChild: { id: number; end: number } | undefined;
      for (const childId of children.get(id) || []) {
        const child = predict(childId, trail);
        if (child.end !== undefined && (!latestChild || child.end > latestChild.end)) latestChild = { id: childId, end: child.end };
      }
      if (latestChild && (end === undefined || latestChild.end >= end)) {
        end = latestChild.end;
        driver = latestChild.id;
      }
    }
    trail.delete(id);
    const result = { start, end, driver, source };
    forecast.set(id, result);
    return result;
  };
  items.forEach((item) => predict(item.id, new Set()));

  // The critical path ends at the latest unfinished forecast and follows what drove each date.
  const critical: number[] = [];
  let latest: number | undefined;
  for (const item of items) {
    const end = forecast.get(item.id)?.end;
    if (!item.done && end !== undefined && (latest === undefined || end > (forecast.get(latest)?.end ?? -Infinity))) latest = item.id;
  }
  for (let id = latest, guard = 0; id !== undefined && guard < items.length; guard++) {
    critical.push(id);
    id = forecast.get(id)?.driver;
  }
  // A parent's span covers its children; the critical chain shows the leaves and their predecessors.
  const criticalSet = new Set(critical);

  const rows: TimelineRow[] = [];
  const visit = (id: number, depth: number, seen: Set<number>) => {
    if (seen.has(id)) return;
    seen.add(id);
    const item = byId.get(id)!;
    const span = planned.get(id) || { source: "none" as DateSource };
    const next = forecast.get(id) || { source: "none" as DateSource };
    const kids = children.get(id) || [];
    const doneKids = kids.filter((kid) => byId.get(kid)?.done).length;
    const hours = (item.completedHours || 0) + (item.remainingHours || 0);
    const progress = item.done ? 1 : kids.length ? doneKids / kids.length : hours ? (item.completedHours || 0) / hours : undefined;
    const targetDate = validDate(item.target);
    const forecastEnd = next.end ?? span.end;
    // Items placed only by their predecessors take their dates from the forecast.
    const startDay = span.start ?? next.start;
    const endDay = span.end ?? next.end;
    rows.push({
      id,
      title: item.title,
      type: item.type,
      state: item.state,
      depth,
      parentId: item.parentId,
      hasChildren: kids.length > 0,
      group: item.group,
      assignedTo: item.assignedTo,
      url: item.url,
      start: startDay === undefined ? undefined : fromDay(startDay),
      end: endDay === undefined ? undefined : fromDay(endDay),
      forecastEnd: forecastEnd === undefined ? undefined : fromDay(forecastEnd),
      target: targetDate,
      source: span.source === "none" ? next.source : span.source,
      progress,
      done: item.done,
      overdue: !item.done && endDay !== undefined && endDay < todayDay,
      beyondTarget: !item.done && !!targetDate && forecastEnd !== undefined && forecastEnd > toDay(targetDate),
      critical: criticalSet.has(id),
      milestone: startDay !== undefined && startDay === endDay && !kids.length,
      predecessors: item.predecessors.filter((other) => byId.has(other)),
    });
    const ordered = [...kids].sort((a, b) => (planned.get(a)?.start ?? Infinity) - (planned.get(b)?.start ?? Infinity) || a - b);
    ordered.forEach((kid) => visit(kid, depth + 1, seen));
  };
  const roots = items
    .filter((item) => !item.parentId || !byId.has(item.parentId))
    .map((item) => item.id)
    .sort((a, b) => (planned.get(a)?.start ?? Infinity) - (planned.get(b)?.start ?? Infinity) || a - b);
  const seen = new Set<number>();
  roots.forEach((id) => visit(id, 0, seen));
  items.forEach((item) => visit(item.id, 0, seen));

  const starts = rows
    .map((row) => row.start)
    .filter((day): day is string => !!day)
    .map(toDay);
  const ends = rows
    .map((row) => row.forecastEnd)
    .filter((day): day is string => !!day)
    .map(toDay);
  return {
    rows,
    start: starts.length ? fromDay(Math.min(...starts)) : undefined,
    end: ends.length ? fromDay(Math.max(...ends)) : undefined,
    critical,
  };
}

/** Status per group, such as per project: late when something is overdue, at risk when a forecast passes its target. */
export function groupStatus(rows: TimelineRow[], today: string): TimelineGroup[] {
  const groups = new Map<string, TimelineRow[]>();
  for (const row of rows) {
    const name = row.group || "";
    groups.set(name, [...(groups.get(name) || []), row]);
  }
  const todayDay = toDay(today);
  return [...groups.entries()]
    .map(([name, list]) => {
      const starts = list
        .map((row) => row.start)
        .filter((day): day is string => !!day)
        .map(toDay);
      const ends = list
        .map((row) => row.forecastEnd)
        .filter((day): day is string => !!day)
        .map(toDay);
      const reasons = list
        .flatMap((row) => [
          ...(row.overdue && row.end
            ? [{ id: row.id, title: row.title, reason: "overdue" as const, days: todayDay - toDay(row.end) }]
            : []),
          ...(row.beyondTarget && row.target && row.forecastEnd
            ? [{ id: row.id, title: row.title, reason: "beyondTarget" as const, days: toDay(row.forecastEnd) - toDay(row.target) }]
            : []),
        ])
        .sort((a, b) => b.days - a.days);
      const overdue = list.filter((row) => row.overdue).length;
      const beyondTarget = list.filter((row) => row.beyondTarget).length;
      const done = list.filter((row) => row.done).length;
      const status: GroupStatus =
        done === list.length
          ? "done"
          : overdue
            ? "late"
            : beyondTarget
              ? "atRisk"
              : starts.length || ends.length
                ? "onTrack"
                : "unscheduled";
      return {
        name,
        status,
        items: list.length,
        done,
        overdue,
        beyondTarget,
        reasons: reasons.slice(0, 5),
        start: starts.length ? fromDay(Math.min(...starts)) : undefined,
        end: ends.length ? fromDay(Math.max(...ends)) : undefined,
      };
    })
    .sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999") || a.name.localeCompare(b.name));
}

/** What moves when some items slip: items whose forecast finish changes, by how many days. */
export function compareSchedules(
  before: Schedule,
  after: Schedule,
): { id: number; title: string; from?: string; to?: string; days: number }[] {
  const old = new Map(before.rows.map((row) => [row.id, row]));
  return after.rows.flatMap((row) => {
    const previous = old.get(row.id);
    if (!previous?.forecastEnd || !row.forecastEnd || previous.forecastEnd === row.forecastEnd) return [];
    return [
      {
        id: row.id,
        title: row.title,
        from: previous.forecastEnd,
        to: row.forecastEnd,
        days: toDay(row.forecastEnd) - toDay(previous.forecastEnd),
      },
    ];
  });
}
