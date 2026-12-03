// Desk: the jobs a teammate does on its own. A teammate's agent.md lists duties, one per line:
//   duties:
//     - every day | sprint current | Draft acceptance criteria for the stories that have none
//     - every week | query Shared Queries/Open bugs | Find likely duplicates and say which to keep
//     - every hour | wiql SELECT [System.Id] FROM WorkItems WHERE [System.State] = 'New' | Tag items that mention a customer
// While a StrideAI page is open, due duties run in the person's browser with the person's model and permissions; every
// change a duty wants to make waits for approval like any other. Nothing runs when no StrideAI page is open.
import type { WorkbenchScope } from "../workbench/workbench";

export type DutyEvery = "hour" | "day" | "week";

export interface DutyScope {
  kind: "sprint" | "query" | "wiql" | "ids";
  /** "current" for the sprint, a saved query name or path, WIQL, or IDs. */
  value: string;
}

export interface Duty {
  /** Stable within the teammate: a hash of the line. */
  id: string;
  every: DutyEvery;
  scope: DutyScope;
  task: string;
}

/** Duty runs as stored in extension data, which any project member can write: only entries with the expected types. */
export function cleanDutyRuns(value: unknown): Record<string, DutyRun> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const optional = (field: unknown, type: "string" | "number") => field === undefined || typeof field === type;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([, run]) => {
      const entry = run as Partial<DutyRun> | null;
      return (
        !!entry &&
        typeof entry === "object" &&
        typeof entry.startedAt === "string" &&
        typeof entry.by === "string" &&
        optional(entry.finishedAt, "string") &&
        optional(entry.conversationId, "string") &&
        optional(entry.error, "string") &&
        optional(entry.items, "number")
      );
    }),
  ) as Record<string, DutyRun>;
}

export interface DutyRun {
  startedAt: string;
  finishedAt?: string;
  conversationId?: string;
  /** Who ran it (their browser did the work). */
  by: string;
  items?: number;
  error?: string;
}

const EVERY_MS: Record<DutyEvery, number> = { hour: 3600_000, day: 24 * 3600_000, week: 7 * 24 * 3600_000 };
/** A claim this old without a finish is a tab that went away; another may take over. */
export const CLAIM_MS = 20 * 60_000;
export const MAX_DUTIES = 8;

function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return (value >>> 0).toString(16).padStart(8, "0");
}

/** One duty line → a duty, or a reason it isn't one. */
export function parseDuty(line: string): { duty?: Duty; issue?: string } {
  const parts = line.split("|").map((part) => part.trim());
  if (parts.length < 3)
    return { issue: `A duty needs three parts separated by |: "every day | sprint current | what to do" (got "${line.slice(0, 60)}").` };
  const every = /^every\s+(hour|day|week)$/i.exec(parts[0])?.[1]?.toLowerCase() as DutyEvery | undefined;
  if (!every) return { issue: `A duty starts with "every hour", "every day", or "every week" (got "${parts[0]}").` };
  const scopeMatch = /^(sprint|query|wiql|ids)\s+([\s\S]+)$/i.exec(parts[1]);
  if (!scopeMatch)
    return { issue: `A duty's scope is "sprint current", "query <name>", "wiql <query>", or "ids 1, 2" (got "${parts[1]}").` };
  const kind = scopeMatch[1].toLowerCase() as DutyScope["kind"];
  const value = scopeMatch[2].trim().slice(0, 2000);
  if (kind === "sprint" && value.toLowerCase() !== "current")
    return { issue: `Only "sprint current" is supported for now (got "${value}").` };
  if (kind === "wiql" && !/^select\b/i.test(value)) return { issue: "A wiql scope must start with SELECT." };
  if (kind === "wiql" && /\b(delete|update|insert)\b/i.test(value)) return { issue: "A wiql scope can only read." };
  const task = parts.slice(2).join(" | ").trim().slice(0, 1000);
  if (task.length < 8) return { issue: "A duty's task needs a sentence saying what to do." };
  return { duty: { id: hash(line.trim()), every, scope: { kind, value }, task } };
}

export function parseDuties(lines: readonly string[]): { duties: Duty[]; issues: string[] } {
  const duties: Duty[] = [];
  const issues: string[] = [];
  for (const line of lines) {
    const { duty, issue } = parseDuty(line);
    if (duty && !duties.some((other) => other.id === duty.id)) duties.push(duty);
    if (issue) issues.push(issue);
  }
  if (duties.length > MAX_DUTIES) issues.push(`A teammate can have up to ${MAX_DUTIES} duties; the rest were ignored.`);
  return { duties: duties.slice(0, MAX_DUTIES), issues };
}

export const dutyKey = (teammateId: string, duty: Duty) => `${teammateId}:${duty.id}`;

/** Due when it never ran, or its interval has passed since the last start, unless a fresh claim is in progress. */
export function isDue(duty: Duty, run: DutyRun | undefined, now = Date.now()): boolean {
  if (!run) return true;
  const started = Date.parse(run.startedAt);
  if (!Number.isFinite(started)) return true;
  if (!run.finishedAt && now - started < CLAIM_MS) return false;
  return now - started >= EVERY_MS[duty.every];
}

export function nextDue(duty: Duty, run: DutyRun | undefined): number | undefined {
  if (!run) return undefined;
  const started = Date.parse(run.startedAt);
  return Number.isFinite(started) ? started + EVERY_MS[duty.every] : undefined;
}

/** The Workbench scope a duty stands for; sprint and query need the project to fill in the team and the query. */
export function dutyScopeLabel(scope: DutyScope): string {
  if (scope.kind === "sprint") return "current sprint";
  if (scope.kind === "query") return scope.value;
  if (scope.kind === "ids") return `items ${scope.value}`;
  return "a query";
}

/** The question the duty asks, with the items it applies to. */
export function dutyPrompt(duty: Duty, ids: readonly number[], scopeLabel: string): string {
  return `${duty.task}\n\nDo this for these ${ids.length} items from ${scopeLabel}: ${ids.map((id) => `#${id}`).join(", ")}. Read them first. Propose every change through the usual tools so I can review and approve it; don't ask me questions, decide with the information in the items and say what you assumed. Finish with a short list of what you propose and what needs a person.`;
}

export type { WorkbenchScope };
