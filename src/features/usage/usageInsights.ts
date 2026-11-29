import type { MessageKey } from "../../i18n";
import { ACTION_KINDS, ActionKind, UsageLimit } from "../../settings/settingsStore";
import { cost, PriceOf, UsageDocument } from "./usage";

export const ACTION_LABELS: Record<ActionKind, MessageKey> = {
  workItemsCreated: "actionWorkItemsCreated",
  workItemsUpdated: "actionWorkItemsUpdated",
  comments: "actionComments",
  reviews: "actionReviews",
  tests: "actionTests",
  code: "actionCode",
  wikiPages: "actionWikiPages",
  pipelines: "actionPipelines",
  planning: "actionPlanning",
};

export function daysInMonth(month: string): number {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number, 0).getDate();
}

export interface DayTotals {
  answers: number;
  tokens: number;
  cost: number;
  /** Some of the day's tokens came from a model with a price. */
  priced: boolean;
  /** People with an answer or an approved change that day. */
  people: number;
  actions: number;
  /** What Auto saved by answering with a Fast model instead of the Advanced one. */
  autoSaved: number;
}

/** Usage per day of the month. Answers recorded before daily history existed count on the first day. */
export function dailyTotals(
  docs: UsageDocument[],
  month: string,
  priceOf: PriceOf,
  options: { ref?: string; advancedRef?: string } = {},
): DayTotals[] {
  const result: DayTotals[] = Array.from({ length: daysInMonth(month) }, () => ({
    answers: 0,
    tokens: 0,
    cost: 0,
    priced: false,
    people: 0,
    actions: 0,
    autoSaved: 0,
  }));
  const advanced = options.advancedRef ? priceOf(options.advancedRef) : undefined;
  const add = (day: DayTotals, ref: string, cell: number[]) => {
    const [answers = 0, input = 0, output = 0, fastInput = 0, fastOutput = 0] = cell;
    day.answers += answers;
    day.tokens += input + output;
    const value = cost(input, output, priceOf(ref));
    if (value !== undefined) {
      day.cost += value;
      day.priced = day.priced || input + output > 0;
    }
    if (advanced && (fastInput || fastOutput))
      day.autoSaved += (cost(fastInput, fastOutput, advanced) || 0) - (cost(fastInput, fastOutput, priceOf(ref)) || 0);
  };
  for (const doc of docs) {
    const active = new Set<number>();
    const known: Record<string, number[]> = {};
    for (const [day, models] of Object.entries(doc.days || {})) {
      const index = Number(day) - 1;
      if (!(index >= 0 && index < result.length)) continue;
      for (const [ref, cell] of Object.entries(models)) {
        if (options.ref && ref !== options.ref) continue;
        add(result[index], ref, cell);
        const sum = known[ref] || (known[ref] = [0, 0, 0, 0, 0]);
        cell.forEach((value, position) => {
          sum[position] += value || 0;
        });
        if (cell[0]) active.add(index);
      }
    }
    for (const [ref, model] of Object.entries(doc.models || {})) {
      if (options.ref && ref !== options.ref) continue;
      const sum = known[ref] || [0, 0, 0, 0, 0];
      const rest = [
        model.answers - sum[0],
        model.input - sum[1],
        model.output - sum[2],
        (model.autoFastInput || 0) - sum[3],
        (model.autoFastOutput || 0) - sum[4],
      ].map((value) => Math.max(0, value || 0));
      if (rest[0] || rest[1] || rest[2]) {
        add(result[0], ref, rest);
        active.add(0);
      }
    }
    if (!options.ref) {
      for (const [day, kinds] of Object.entries(doc.actions || {})) {
        const index = Number(day) - 1;
        if (!(index >= 0 && index < result.length)) continue;
        const count = Object.values(kinds).reduce((sum, value) => sum + (value || 0), 0);
        result[index].actions += count;
        if (count) active.add(index);
      }
    }
    active.forEach((index) => {
      result[index].people++;
    });
  }
  return result;
}

/** Running totals up to and including `upTo` days; later days are empty. */
export function runningTotal(values: number[], upTo = values.length): (number | null)[] {
  let sum = 0;
  return values.map((value, index) => (index < upTo ? (sum += value) : null));
}

/** Projects the month's total from the average of the last seven elapsed days. */
export function forecastLine(values: number[], elapsed: number): { values: (number | null)[]; total: number } {
  if (elapsed <= 0) return { values: values.map(() => null), total: 0 };
  const done = Math.min(elapsed, values.length);
  const window = Math.min(7, done);
  const rate = values.slice(done - window, done).reduce((sum, value) => sum + value, 0) / window;
  const start = values.slice(0, done).reduce((sum, value) => sum + value, 0);
  return {
    values: values.map((_, index) => (index < done - 1 ? null : start + rate * (index - (done - 1)))),
    total: start + rate * (values.length - done),
  };
}

/** Days of a month that must pass before a forecast raises an alert; earlier forecasts swing too much. */
export const ALERT_MIN_DAYS = 5;

export interface BudgetAlert {
  /** "project", or the team's id. */
  key: string;
  /** The team's name; undefined for the project. */
  team?: string;
  unit: "cost" | "tokens";
  used: number;
  forecast: number;
  budget: number;
  /** The day of the month the forecast reaches the budget; undefined once it has. */
  reachDay?: number;
  over: boolean;
}

export interface AlertInput {
  month: string;
  /** Days of the month that have passed, today included. */
  elapsed: number;
  priceOf: PriceOf;
  /** The project's monthly budget in its currency. */
  budget?: number;
  /** Teams with a limit, which includes any amount approved for this month. */
  teams: { id: string; name: string; limit: UsageLimit }[];
}

function alertFor(
  key: string,
  team: string | undefined,
  unit: BudgetAlert["unit"],
  values: number[],
  budget: number,
  elapsed: number,
): BudgetAlert | undefined {
  const used = values.slice(0, elapsed).reduce((sum, value) => sum + value, 0);
  const line = forecastLine(values, elapsed);
  const base = { key, ...(team ? { team } : {}), unit, used, budget };
  if (used >= budget) return { ...base, forecast: Math.max(used, line.total), over: true };
  if (elapsed < ALERT_MIN_DAYS || line.total <= budget) return undefined;
  const index = line.values.findIndex((value) => value !== null && value >= budget);
  return { ...base, forecast: line.total, ...(index >= 0 ? { reachDay: index + 1 } : {}), over: false };
}

/** The project and the teams that will go over their budget or limit this month at the current pace, worst first. */
export function budgetAlerts(docs: UsageDocument[], input: AlertInput): BudgetAlert[] {
  const elapsed = Math.min(Math.max(0, input.elapsed), daysInMonth(input.month));
  const alerts: BudgetAlert[] = [];
  const worst = (candidates: (BudgetAlert | undefined)[]) => {
    const found = candidates
      .filter((alert): alert is BudgetAlert => !!alert)
      .sort((a, b) => b.forecast / b.budget - a.forecast / a.budget)[0];
    if (found) alerts.push(found);
  };
  if (input.budget) {
    const daily = dailyTotals(docs, input.month, input.priceOf);
    if (daily.some((day) => day.priced))
      worst([
        alertFor(
          "project",
          undefined,
          "cost",
          daily.map((day) => day.cost),
          input.budget,
          elapsed,
        ),
      ]);
  }
  for (const team of input.teams) {
    const daily = dailyTotals(
      docs.filter((doc) => doc.teamId === team.id),
      input.month,
      input.priceOf,
    );
    worst([
      team.limit.cost && daily.some((day) => day.priced)
        ? alertFor(
            team.id,
            team.name,
            "cost",
            daily.map((day) => day.cost),
            team.limit.cost,
            elapsed,
          )
        : undefined,
      team.limit.tokens
        ? alertFor(
            team.id,
            team.name,
            "tokens",
            daily.map((day) => day.tokens),
            team.limit.tokens,
            elapsed,
          )
        : undefined,
    ]);
  }
  return alerts.sort((a, b) => Number(b.over) - Number(a.over) || b.forecast / b.budget - a.forecast / a.budget);
}

/** Monday of the date's week, at midnight. */
function weekStart(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/** People with an answer or an approved change in each week, oldest first, up to `until`. */
export function weeklyActive(docs: UsageDocument[], until: Date): { start: Date; people: number }[] {
  const weeks = new Map<number, Set<string>>();
  for (const doc of docs) {
    const [year, month] = doc.month.split("-").map(Number);
    const days = new Set<string>([
      ...Object.entries(doc.days || {})
        .filter(([, models]) => Object.values(models).some((cell) => cell[0]))
        .map(([day]) => day),
      ...Object.entries(doc.actions || {})
        .filter(([, kinds]) => Object.values(kinds).some(Boolean))
        .map(([day]) => day),
    ]);
    for (const day of days) {
      const date = new Date(year, month - 1, Number(day));
      if (date > until) continue;
      const key = weekStart(date).getTime();
      const people = weeks.get(key) || new Set<string>();
      people.add(doc.userId);
      weeks.set(key, people);
    }
  }
  return [...weeks.entries()].sort(([a], [b]) => a - b).map(([key, people]) => ({ start: new Date(key), people: people.size }));
}

export function actionTotals(docs: UsageDocument[]): Record<ActionKind, number> {
  const totals = Object.fromEntries(ACTION_KINDS.map((kind) => [kind, 0])) as Record<ActionKind, number>;
  for (const doc of docs) {
    for (const kinds of Object.values(doc.actions || {})) {
      for (const kind of ACTION_KINDS) totals[kind] += kinds[kind] || 0;
    }
  }
  return totals;
}

export function hoursSaved(totals: Record<ActionKind, number>, minutes: Record<ActionKind, number>): number {
  return ACTION_KINDS.reduce((sum, kind) => sum + totals[kind] * (minutes[kind] || 0), 0) / 60;
}

export interface PersonInsight {
  userId: string;
  name: string;
  answers: number;
  tokens: number;
  actions: number;
  cost?: number;
  activeDays: number;
  hoursSaved: number;
}

export function peopleInsights(docs: UsageDocument[], priceOf: PriceOf, minutes: Record<ActionKind, number>): PersonInsight[] {
  return docs.map((doc) => {
    let answers = 0;
    let tokens = 0;
    let total = 0;
    let priced = false;
    for (const [ref, model] of Object.entries(doc.models || {})) {
      answers += model.answers || 0;
      tokens += (model.input || 0) + (model.output || 0);
      const value = cost(model.input || 0, model.output || 0, priceOf(ref));
      if (value !== undefined) {
        total += value;
        priced = true;
      }
    }
    const days = new Set<string>([
      ...Object.entries(doc.days || {})
        .filter(([, models]) => Object.values(models).some((cell) => cell[0]))
        .map(([day]) => day),
      ...Object.entries(doc.actions || {})
        .filter(([, kinds]) => Object.values(kinds).some(Boolean))
        .map(([day]) => day),
    ]);
    const done = actionTotals([doc]);
    return {
      userId: doc.userId,
      name: doc.userName || doc.userId,
      answers,
      tokens,
      actions: ACTION_KINDS.reduce((sum, kind) => sum + done[kind], 0),
      cost: priced ? total : undefined,
      activeDays: days.size || (answers ? 1 : 0),
      hoursSaved: hoursSaved(done, minutes),
    };
  });
}

/** Answers by weekday (rows Monday to Sunday) and hour (columns 0 to 23). */
export function weekHourMatrix(docs: UsageDocument[]): number[][] {
  const matrix = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const doc of docs) {
    for (const [slot, count] of Object.entries(doc.hours || {})) {
      const [weekday, hour] = slot.split("-").map(Number);
      if (weekday >= 0 && weekday < 7 && hour >= 0 && hour < 24) matrix[(weekday + 6) % 7][hour] += count || 0;
    }
  }
  return matrix;
}

export function modelAnswers(docs: UsageDocument[]): { ref: string; label: string; answers: number; tokens: number }[] {
  const rows = new Map<string, { ref: string; label: string; answers: number; tokens: number }>();
  for (const doc of docs) {
    for (const [ref, model] of Object.entries(doc.models || {})) {
      const row = rows.get(ref) || { ref, label: model.label || ref, answers: 0, tokens: 0 };
      row.answers += model.answers || 0;
      row.tokens += (model.input || 0) + (model.output || 0);
      rows.set(ref, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.answers - a.answers);
}

/** The share of a limit used, the larger of the cost and token shares; undefined without a limit. */
export function limitShare(totals: { cost?: number; tokens: number }, limit: UsageLimit): number | undefined {
  const shares: number[] = [];
  if (limit.cost) shares.push((totals.cost || 0) / limit.cost);
  if (limit.tokens) shares.push(totals.tokens / limit.tokens);
  return shares.length ? Math.max(...shares) : undefined;
}
