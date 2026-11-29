// Pure calculations: numbers are computed here, never by the model.
import { percentile } from "./insights";

const DAY = 86_400_000;

export const AGGREGATES = ["count", "sum", "average", "median", "min", "max", "cycleTime", "leadTime"] as const;
export type Aggregate = (typeof AGGREGATES)[number];

/** Combines numbers; undefined when there is nothing to combine. Count is the number of values. */
export function aggregate(kind: Aggregate, values: number[]): number | undefined {
  if (kind === "count") return values.length;
  if (!values.length) return kind === "sum" ? 0 : undefined;
  switch (kind) {
    case "sum":
      return values.reduce((sum, value) => sum + value, 0);
    case "average":
      return values.reduce((sum, value) => sum + value, 0) / values.length;
    case "min":
      return Math.min(...values);
    case "max":
      return Math.max(...values);
    default:
      return percentile(values, 50);
  }
}

type Token = { kind: "number"; value: number } | { kind: "name"; value: string } | { kind: "op"; value: string };

function tokenize(text: string): Token[] {
  if (text.length > 200) throw new Error("The formula is too long; keep it under 200 characters.");
  const tokens: Token[] = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (/\s/.test(char)) {
      index++;
    } else if (/[0-9.]/.test(char)) {
      const match = /^\d*\.?\d+/.exec(text.slice(index));
      if (!match) throw new Error(`'${char}' is not a valid number in the formula.`);
      tokens.push({ kind: "number", value: Number(match[0]) });
      index += match[0].length;
    } else if (/[A-Za-z_]/.test(char)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(index))!;
      tokens.push({ kind: "name", value: match[0] });
      index += match[0].length;
    } else if ("+-*/()".includes(char)) {
      tokens.push({ kind: "op", value: char });
      index++;
    } else {
      throw new Error(`'${char}' is not allowed in a formula. Use query names, numbers, + - * / and parentheses.`);
    }
  }
  return tokens;
}

/** The query names a formula uses. Throws when the formula is not valid. */
export function formulaNames(text: string): string[] {
  const names = new Set<string>();
  evaluate(
    text,
    (name) => {
      names.add(name);
      return 1;
    },
    true,
  );
  return [...names];
}

/**
 * Evaluates arithmetic on named values with + - * / and parentheses, without eval.
 * Returns undefined when a value is missing or a division is by zero.
 */
export function evaluateFormula(text: string, values: Record<string, number | undefined>): number | undefined {
  return evaluate(
    text,
    (name) => {
      if (!(name in values)) throw new Error(`The formula uses '${name}', but no query has that name.`);
      return values[name];
    },
    false,
  );
}

function evaluate(text: string, lookup: (name: string) => number | undefined, checkOnly: boolean): number | undefined {
  const tokens = tokenize(text);
  if (!tokens.length) throw new Error("The formula is empty.");
  let position = 0;
  let missing = false;
  const peek = () => tokens[position];
  const take = () => tokens[position++];
  const expression = (): number => {
    let value = term();
    while (peek()?.kind === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = take().value;
      const right = term();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  };
  const term = (): number => {
    let value = factor();
    while (peek()?.kind === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = take().value;
      const right = factor();
      if (op === "/" && right === 0 && !checkOnly) missing = true;
      value = op === "*" ? value * right : right === 0 ? 0 : value / right;
    }
    return value;
  };
  const factor = (depth = 0): number => {
    if (depth > 20) throw new Error("The formula is nested too deeply.");
    const token = take();
    if (!token) throw new Error("The formula ends too early.");
    if (token.kind === "number") return token.value;
    if (token.kind === "name") {
      const value = lookup(token.value);
      if (value === undefined || !Number.isFinite(value)) {
        missing = true;
        return 0;
      }
      return value;
    }
    if (token.value === "-") return -factor(depth + 1);
    if (token.value === "(") {
      const value = expression();
      if (take()?.value !== ")") throw new Error("A parenthesis is not closed in the formula.");
      return value;
    }
    throw new Error(`'${token.value}' is in the wrong place in the formula.`);
  };
  const result = expression();
  if (position < tokens.length) throw new Error(`'${String(tokens[position].value)}' is in the wrong place in the formula.`);
  return missing ? undefined : result;
}

export type Tone = "good" | "warning" | "bad";
export interface ToneRule {
  op: ">" | ">=" | "<" | "<=" | "=";
  value: number;
  tone: Tone;
}

/** The tone of the first rule that matches, in the order given. */
export function toneFor(value: number | undefined, rules: ToneRule[]): Tone | undefined {
  if (value === undefined) return undefined;
  const rule = rules.find((candidate) => {
    switch (candidate.op) {
      case ">":
        return value > candidate.value;
      case ">=":
        return value >= candidate.value;
      case "<":
        return value < candidate.value;
      case "<=":
        return value <= candidate.value;
      default:
        return Math.abs(value - candidate.value) < 1e-9;
    }
  });
  return rule?.tone;
}

export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/** Up to maxPoints dates from `from` to `to`, ending on `to`; weekly steps for longer ranges so points fall on the same weekday. */
export function snapshotDates(from: string, to: string, maxPoints = 26): string[] {
  const total = Math.max(0, daysBetween(from, to));
  let step = Math.max(1, Math.ceil(total / Math.max(1, maxPoints - 1)));
  if (total > 45 && step % 7) step = Math.ceil(step / 7) * 7;
  const dates: string[] = [];
  for (let day = to; daysBetween(from, day) >= 0 && dates.length < maxPoints; day = addDays(day, -step)) dates.push(day);
  return dates.reverse();
}

export interface BurnupPoint {
  date: string;
  scope: number;
  done: number;
}

/**
 * Forecast from the pace of the last six weeks: the average daily done rate, with a range from the slower
 * and faster quarter of the intervals. Scope growth is reported, and a second date includes it.
 */
export function burnupForecast(points: BurnupPoint[], maxFuture = 40) {
  const last = points[points.length - 1];
  if (!last) return { error: "No history was found." };
  const remaining = Math.max(0, last.scope - last.done);
  const window = points.filter((point) => daysBetween(point.date, last.date) <= 42);
  const base = window[0];
  const span = daysBetween(base.date, last.date);
  if (remaining === 0) return { remaining, done: true };
  if (span < 7) return { remaining, error: "At least a week of history is needed for a forecast." };
  const rate = (last.done - base.done) / span;
  const scopeRate = (last.scope - base.scope) / span;
  const intervals = window
    .slice(1)
    .map((point, index) => Math.max(0, (point.done - window[index].done) / Math.max(1, daysBetween(window[index].date, point.date))));
  const slow = percentile(intervals, 25) ?? rate;
  const fast = percentile(intervals, 75) ?? rate;
  const when = (perDay: number) => (perDay > 0 ? addDays(last.date, Math.ceil(remaining / perDay)) : undefined);
  const withGrowth = rate > scopeRate && scopeRate > 0 ? addDays(last.date, Math.ceil(remaining / (rate - scopeRate))) : undefined;
  if (!(rate > 0)) {
    return {
      remaining,
      ratePerWeek: 0,
      scopePerWeek: round(scopeRate * 7),
      error: "Nothing was finished in the last weeks, so a finish date can't be forecast.",
    };
  }
  // The projection continues at the history's step until the scope is reached.
  const step = points.length > 1 ? Math.max(1, daysBetween(points[points.length - 2].date, last.date)) : 7;
  const projection: BurnupPoint[] = [];
  for (let day = addDays(last.date, step); projection.length < maxFuture; day = addDays(day, step)) {
    const done = Math.min(last.scope, last.done + rate * daysBetween(last.date, day));
    projection.push({ date: day, scope: last.scope, done: round(done) ?? done });
    if (done >= last.scope) break;
  }
  return {
    remaining,
    ratePerWeek: round(rate * 7),
    scopePerWeek: round(scopeRate * 7),
    forecastDate: when(rate),
    range: { early: when(fast), late: when(slow) },
    withScopeGrowth: withGrowth,
    scopeOutpacesWork: scopeRate >= rate,
    sampledFrom: base.date,
    projection,
  };
}

function round(value: number, digits = 1): number | undefined {
  if (!Number.isFinite(value)) return undefined;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

const CATEGORY_ORDER = ["Completed", "Resolved", "InProgress", "Proposed"];

/** States ordered for a cumulative flow chart: done at the bottom, new at the top; states with no items are left out. */
export function flowStates(counts: Record<string, number>[], categoryOf: (state: string) => string): string[] {
  const seen = new Set<string>();
  for (const snapshot of counts) for (const [state, count] of Object.entries(snapshot)) if (count > 0) seen.add(state);
  const rank = (state: string) => {
    const index = CATEGORY_ORDER.indexOf(categoryOf(state));
    return index < 0 ? CATEGORY_ORDER.length : index;
  };
  return [...seen].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Work in progress, arrivals, and departures across the snapshots, for explaining a cumulative flow chart. */
export function flowSummary(dates: string[], counts: Record<string, number>[], categoryOf: (state: string) => string) {
  const total = (index: number, categories?: string[]) =>
    Object.entries(counts[index] || {})
      .filter(([state]) => !categories || categories.includes(categoryOf(state)))
      .reduce((sum, [, count]) => sum + count, 0);
  const last = counts.length - 1;
  if (last < 1) return undefined;
  const weeks = Math.max(1, daysBetween(dates[0], dates[last])) / 7;
  const wip = counts.map((_, index) => total(index, ["InProgress", "Resolved"]));
  return {
    inProgressStart: wip[0],
    inProgressNow: wip[last],
    inProgressAverage: round(wip.reduce((sum, value) => sum + value, 0) / wip.length),
    addedPerWeek: round((total(last) - total(0)) / weeks),
    donePerWeek: round((total(last, ["Completed"]) - total(0, ["Completed"])) / weeks),
  };
}

/**
 * Why a chart over time can't be drawn yet, or undefined when it can. `totals` is how many items (or points) the chart holds on
 * each date, oldest first; a burnup or cumulative flow needs work on at least two dates, a week apart.
 */
export function missingHistory(dates: string[], totals: number[], chart: string): string | undefined {
  const filled = dates.filter((_, index) => (totals[index] || 0) > 0);
  if (!filled.length)
    return `There isn't enough history for a ${chart} yet: no work items were found in this period. Show the items as a list instead, or try again once the team has worked on them for a week or two.`;
  if (filled.length < 2 || daysBetween(filled[0], filled[filled.length - 1]) < 7)
    return `There isn't enough history for a ${chart} yet: the work items only go back to ${filled[0]}, and the chart needs at least a week. Show the current numbers instead, or try again in a week.`;
  return undefined;
}
