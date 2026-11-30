import { extensionData } from "../../platform/extensionData";
import { ACTION_KINDS, ActionKind, UsageLimit } from "../../settings/settingsStore";
import { monthKey } from "../usage/usage";

// Any project member can write extension data, so everything read back is validated and never raises a limit;
// approved amounts are saved in the project settings, which only StrideAI managers can change.

const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
const isId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const SAFE_URL = /^https?:\/\//i;

export type RequestStatus = "open" | "approved" | "declined";

export interface UsageRequest {
  /** One request per person and limit each month. */
  id: string;
  userId: string;
  userName: string;
  /** Set when the person's team reached its limit. */
  teamId?: string;
  teamName?: string;
  reason: string;
  /** Usage against the limit when asked, such as "$20.00 / $20.00". */
  usage: string;
  at: number;
  status: RequestStatus;
  decidedBy?: string;
  decidedAt?: number;
  /** What was added for the month, when approved. */
  extra?: UsageLimit;
  /** The work item created for the request, when administrators ask for one. */
  workItemId?: number;
}

const requestsCollection = (projectId: string, month: string) => `strideai-requests-${projectId}-${month}`;

export function requestIdFor(userId: string, teamId?: string): string {
  return teamId ? `${userId}-team-${teamId}` : userId;
}

function positiveAmount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function cleanRequest(value: unknown): UsageRequest | undefined {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Partial<UsageRequest>;
  const id = text(source.id, 200);
  const userId = text(source.userId, 100);
  const status = source.status === "approved" || source.status === "declined" ? source.status : "open";
  if (!id || !userId || typeof source.at !== "number") return undefined;
  const teamId = text(source.teamId, 100);
  const cost = positiveAmount(source.extra?.cost);
  const tokens = positiveAmount(source.extra?.tokens);
  return {
    id,
    userId,
    userName: text(source.userName, 200) || userId,
    ...(teamId ? { teamId, teamName: text(source.teamName, 200) || teamId } : {}),
    reason: text(source.reason, 1000),
    usage: text(source.usage, 200),
    at: source.at,
    status,
    ...(status !== "open" && text(source.decidedBy, 200) ? { decidedBy: text(source.decidedBy, 200) } : {}),
    ...(status !== "open" && typeof source.decidedAt === "number" ? { decidedAt: source.decidedAt } : {}),
    ...(status === "approved" && (cost || tokens) ? { extra: { ...(cost ? { cost } : {}), ...(tokens ? { tokens } : {}) } } : {}),
    ...(isId(source.workItemId) ? { workItemId: source.workItemId } : {}),
  };
}

/** Open requests first, then the newest. */
export function sortRequests(requests: UsageRequest[]): UsageRequest[] {
  return [...requests].sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || b.at - a.at);
}

export async function loadRequests(projectId: string, month = monthKey()): Promise<UsageRequest[]> {
  try {
    const docs = await (await extensionData()).getDocuments(requestsCollection(projectId, month), { scopeType: "Default" });
    return sortRequests(
      list(docs)
        .map(cleanRequest)
        .filter((request): request is UsageRequest => !!request),
    );
  } catch {
    // The collection does not exist until the first request.
    return [];
  }
}

export async function loadRequest(projectId: string, id: string, month = monthKey()): Promise<UsageRequest | undefined> {
  try {
    return cleanRequest(await (await extensionData()).getDocument(requestsCollection(projectId, month), id, { scopeType: "Default" }));
  } catch {
    return undefined;
  }
}

export async function saveRequest(projectId: string, request: UsageRequest, month = monthKey()): Promise<UsageRequest> {
  const clean = cleanRequest(request);
  if (!clean) throw new Error("The request is incomplete.");
  await (await extensionData()).setDocument(requestsCollection(projectId, month), { ...clean, __etag: -1 }, { scopeType: "Default" });
  return clean;
}

/** Half of each part of the limit, rounded, as the amount an administrator approves by default. */
export function suggestedExtra(limit: UsageLimit | undefined): UsageLimit {
  const cost = limit?.cost ? Math.max(1, Math.round(limit.cost / 2)) : undefined;
  const tokens = limit?.tokens ? Math.max(1000, Math.round(limit.tokens / 2 / 1000) * 1000) : undefined;
  return { ...(cost ? { cost } : {}), ...(tokens ? { tokens } : {}) };
}

export interface ActivityTarget {
  label: string;
  url?: string;
}

export interface ActivityEntry {
  at: number;
  tool: string;
  /** What was done, as the approval card said it, in the language of the person who approved it. */
  label: string;
  kind?: ActionKind;
  /** Items changed. */
  count: number;
  targets: ActivityTarget[];
  /** Part of the change failed. */
  partial?: boolean;
  /** The title of the chat it came from. */
  chat?: string;
}

export interface ActivityRow extends ActivityEntry {
  userId: string;
  userName: string;
}

const activityCollection = (projectId: string, month: string) => `strideai-activity-${projectId}-${month}`;
const MAX_ENTRIES = 2000;
const MAX_TARGETS = 25;

function targetsOf(
  tool: string,
  args: Record<string, unknown>,
  result: Record<string, unknown>,
  label: string,
  workItemUrl: (id: number) => string,
): ActivityTarget[] {
  const targets: ActivityTarget[] = [];
  const add = (name: unknown, url?: unknown) => {
    const value = typeof name === "number" ? String(name) : text(name, 160);
    if (!value || targets.length >= MAX_TARGETS || targets.some((target) => target.label === value)) return;
    targets.push({ label: value, ...(typeof url === "string" && SAFE_URL.test(url) ? { url } : {}) });
  };
  const workItem = (value: unknown) => {
    if (isId(value)) {
      add(`#${value}`, workItemUrl(value));
      return;
    }
    if (!value || typeof value !== "object") return;
    const item = value as { id?: unknown; title?: unknown; url?: unknown };
    if (!isId(item.id)) return;
    const title = text(item.title, 140);
    add(`#${item.id}${title ? ` ${title}` : ""}`, typeof item.url === "string" ? item.url : workItemUrl(item.id));
  };
  switch (tool) {
    case "create_work_items":
    case "create_security_bugs":
      list(result.created).forEach(workItem);
      break;
    case "update_work_items":
      list(result.items).forEach(workItem);
      if (!targets.length) list(args.ids).forEach(workItem);
      break;
    case "reschedule_work_items":
      list(result.updated).forEach(workItem);
      break;
    case "update_work_item":
      workItem({ id: result.id, title: result.title, url: result.url });
      break;
    case "add_work_item_comment":
      workItem({ id: result.workItemId, url: result.url });
      break;
    case "attach_images_to_work_item":
      workItem({ id: result.workItemId ?? result.id ?? args.id, url: result.url });
      break;
    case "add_test_cases_to_suite":
      list(result.added).forEach(workItem);
      break;
    case "record_test_results":
      if (isId(result.workItemId)) workItem({ id: result.workItemId, url: result.url });
      break;
    case "add_pull_request_comment":
    case "vote_pull_request":
    case "update_pull_request_description":
      if (isId(result.pullRequestId)) add(`!${result.pullRequestId}`, result.url);
      break;
    case "create_pull_request":
      if (isId(result.id)) add(`!${result.id}${text(result.title, 140) ? ` ${text(result.title, 140)}` : ""}`, result.url);
      break;
    case "run_pipeline":
    case "cancel_pipeline_run":
      add([text(result.pipeline, 120), text(String(result.number ?? ""), 60)].filter(Boolean).join(" "), result.url);
      break;
    case "retry_pipeline_stage":
      add(`${text(result.stage, 120)}${isId(result.runId) ? ` (${result.runId})` : ""}`, result.url);
      break;
    case "create_pi": {
      const pi = result.pi as { name?: unknown } | undefined;
      add(pi?.name);
      list(result.sprints).forEach((sprint) => add(sprint && typeof sprint === "object" ? (sprint as { name?: unknown }).name : sprint));
      break;
    }
    default:
      break;
  }
  if (!targets.length) {
    const approval = text(String(result.approvalId ?? ""), 80);
    const name = [
      result.title,
      result.name,
      result.path,
      result.branch,
      approval && `${approval}${text(result.status, 40) ? ` · ${text(result.status, 40)}` : ""}`,
    ].find((value) => typeof value === "string" && value.trim());
    if (name) add(name, result.url);
    else if (typeof result.url === "string") add(label, result.url);
  }
  return targets;
}

export interface ActivityInput {
  tool: string;
  args: Record<string, unknown>;
  /** The tool's output, as the model saw it. */
  output: string;
  label: string;
  /** The kind and count Insights counts, when the tool is one of those. */
  done?: { kind: ActionKind; count: number };
  chat?: string;
  at: number;
  workItemUrl: (id: number) => string;
}

/** The log entry for an approved change, or undefined when nothing changed. */
export function activityEntry(input: ActivityInput): ActivityEntry | undefined {
  let result: Record<string, unknown>;
  try {
    const parsed = JSON.parse(input.output) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    result = parsed as Record<string, unknown>;
  } catch {
    return undefined;
  }
  if (result.declined) return undefined;
  const targets = targetsOf(input.tool, input.args, result, input.label, input.workItemUrl);
  const failed = !!result.error || result.ok === false || (typeof result.failedCount === "number" && result.failedCount > 0);
  // A failure that changed nothing is not an activity.
  if (result.error && !targets.length) return undefined;
  const chat = text(input.chat, 120);
  return {
    at: input.at,
    tool: input.tool,
    label: text(input.label, 300) || input.tool,
    ...(input.done ? { kind: input.done.kind } : {}),
    count: input.done?.count || targets.length || 1,
    targets,
    ...(failed ? { partial: true } : {}),
    ...(chat ? { chat } : {}),
  };
}

function cleanEntry(value: unknown): ActivityEntry | undefined {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Partial<ActivityEntry>;
  const tool = text(source.tool, 80);
  if (typeof source.at !== "number" || !tool) return undefined;
  const kind = (ACTION_KINDS as readonly string[]).includes(String(source.kind)) ? source.kind : undefined;
  const chat = text(source.chat, 120);
  return {
    at: source.at,
    tool,
    label: text(source.label, 300) || tool,
    ...(kind ? { kind } : {}),
    count: isId(source.count) ? source.count : 1,
    targets: list(source.targets)
      .slice(0, MAX_TARGETS)
      .flatMap((target) => {
        const item = (target && typeof target === "object" ? target : {}) as ActivityTarget;
        const label = text(item.label, 160);
        return label ? [{ label, ...(typeof item.url === "string" && SAFE_URL.test(item.url) ? { url: item.url } : {}) }] : [];
      }),
    ...(source.partial ? { partial: true } : {}),
    ...(chat ? { chat } : {}),
  };
}

/** Rows of every person's log for a month, newest first. */
export function activityRows(docs: unknown[]): ActivityRow[] {
  return docs
    .flatMap((doc) => {
      const source = (doc && typeof doc === "object" ? doc : {}) as { userId?: unknown; userName?: unknown; entries?: unknown };
      const userId = text(source.userId, 100);
      if (!userId) return [];
      const userName = text(source.userName, 200) || userId;
      return list(source.entries)
        .map(cleanEntry)
        .filter((entry): entry is ActivityEntry => !!entry)
        .map((entry) => ({ ...entry, userId, userName }));
    })
    .sort((a, b) => b.at - a.at);
}

let writes: Promise<void> = Promise.resolve();

/** Adds an entry to the person's log for the entry's month; writes from this browser happen one at a time. */
export function recordActivity(projectId: string, user: { id: string; name: string }, entry: ActivityEntry): Promise<void> {
  const month = monthKey(new Date(entry.at));
  const write = async () => {
    const data = await extensionData();
    const collection = activityCollection(projectId, month);
    const saved = (await data.getDocument(collection, user.id, { scopeType: "Default" }).catch(() => undefined)) as
      { entries?: unknown } | undefined;
    const entries = [...list(saved?.entries), entry].slice(-MAX_ENTRIES);
    await data.setDocument(
      collection,
      { id: user.id, projectId, userId: user.id, userName: user.name, month, entries, updatedAt: Date.now(), __etag: -1 },
      { scopeType: "Default" },
    );
  };
  writes = writes.then(write, write);
  return writes;
}

export async function loadActivity(projectId: string, month: string): Promise<ActivityRow[]> {
  try {
    return activityRows(list(await (await extensionData()).getDocuments(activityCollection(projectId, month), { scopeType: "Default" })));
  } catch {
    return [];
  }
}
