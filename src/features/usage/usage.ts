import { Usage } from "../../assistant/chatClient";
import { extensionData } from "../../platform/extensionData";
import { getLanguage } from "../../i18n";
import { ActionKind, modelRef, SharedSettings, UsageLimit } from "../../settings/settingsStore";

const COLLECTION = "strideai-usage";
const WRITE_DELAY = 3000;

export interface ModelUsage {
  label: string;
  answers: number;
  input: number;
  output: number;
  /** Some counts were estimated because the provider reported no usage. */
  estimated?: boolean;
  /** Tokens of answers that Auto sent to this (Fast) model instead of an Advanced one. */
  autoFastAnswers?: number;
  autoFastInput?: number;
  autoFastOutput?: number;
}

export interface UsageDocument {
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  month: string;
  models: Record<string, ModelUsage>;
  updatedAt: number;
  /** The one limited team this person's usage this month counts toward, as of their latest answer. */
  teamId?: string;
  /** Per day of the month ("01" to "31") and model: [answers, input tokens, output tokens, Auto-to-Fast input, Auto-to-Fast output]. */
  days?: Record<string, Record<string, number[]>>;
  /** Answers by the person's local weekday (0 is Sunday) and hour, keyed "weekday-hour". */
  hours?: Record<string, number>;
  /** Changes made in Azure DevOps after the person approved them, per day and kind. */
  actions?: Record<string, Partial<Record<ActionKind, number>>>;
  /** Times the person used each team prompt, by prompt id. */
  prompts?: Record<string, number>;
  /** Secrets kept from the model, by secret rule id. */
  secrets?: Record<string, number>;
}

export function monthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

const MAX_KEYS = 400;
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(value, 1e12) : 0);
const entries = (value: unknown) =>
  Object.entries(value && typeof value === "object" && !Array.isArray(value) ? value : {}).slice(0, MAX_KEYS);
const numbers = (value: unknown): Record<string, number> => Object.fromEntries(entries(value).map(([key, item]) => [key, count(item)]));

/** A usage document with the expected shape; any project member can write these documents, so nothing is trusted. */
export function cleanUsageDocument(raw: unknown): UsageDocument | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const doc = raw as Partial<UsageDocument> & { __etag?: unknown };
  const text = (value: unknown, max = 200) => (typeof value === "string" ? value.slice(0, max) : "");
  if (!text(doc.id) || !text(doc.projectId) || !text(doc.userId) || !/^\d{4}-\d{2}$/.test(text(doc.month))) return undefined;
  const models: Record<string, ModelUsage> = {};
  for (const [ref, value] of entries(doc.models)) {
    const model = (value && typeof value === "object" ? value : {}) as Partial<ModelUsage>;
    models[ref] = {
      label: text(model.label),
      answers: count(model.answers),
      input: count(model.input),
      output: count(model.output),
      ...(model.estimated === true ? { estimated: true } : {}),
      ...(model.autoFastAnswers
        ? {
            autoFastAnswers: count(model.autoFastAnswers),
            autoFastInput: count(model.autoFastInput),
            autoFastOutput: count(model.autoFastOutput),
          }
        : {}),
    };
  }
  const days: Record<string, Record<string, number[]>> = {};
  for (const [day, perModel] of entries(doc.days)) {
    if (!/^\d{2}$/.test(day)) continue;
    days[day] = Object.fromEntries(
      entries(perModel).map(([ref, cell]) => [ref, Array.from({ length: 5 }, (_, index) => count(Array.isArray(cell) ? cell[index] : 0))]),
    );
  }
  return {
    id: text(doc.id),
    projectId: text(doc.projectId),
    userId: text(doc.userId),
    userName: text(doc.userName),
    month: text(doc.month),
    models,
    updatedAt: count(doc.updatedAt),
    ...(text(doc.teamId) ? { teamId: text(doc.teamId) } : {}),
    days,
    hours: numbers(doc.hours),
    actions: Object.fromEntries(entries(doc.actions).map(([day, kinds]) => [day, numbers(kinds)])) as UsageDocument["actions"],
    prompts: numbers(doc.prompts),
    secrets: numbers(doc.secrets),
    ...(doc.__etag !== undefined ? { __etag: doc.__etag } : {}),
  } as UsageDocument;
}

let current: Promise<UsageDocument> | undefined;
let currentId = "";
let timer: number | undefined;

interface Recorded {
  docId: string;
  at: number;
  ref: string;
  label: string;
  usage: Usage;
  autoFast: boolean;
  /** Set for approved changes instead of answers. */
  action?: { kind: ActionKind; count: number };
  /** Set for a use of a team prompt instead of an answer. */
  prompt?: string;
  /** Set for secrets hidden from the model instead of an answer. */
  secrets?: Record<string, number>;
}

/** Answers recorded in this browser but not yet saved. */
let unsaved: Recorded[] = [];

function emptyDocument(projectId: string, userId: string, userName: string, month = monthKey()): UsageDocument {
  return { id: `${projectId}-${userId}-${month}`, projectId, userId, userName, month, models: {}, updatedAt: 0 };
}

async function ownDocument(projectId: string, userId: string, userName: string): Promise<UsageDocument> {
  const empty = emptyDocument(projectId, userId, userName);
  if (!current || currentId !== empty.id) {
    currentId = empty.id;
    current = extensionData()
      .then(async (data) => cleanUsageDocument(await data.getDocument(COLLECTION, empty.id, { scopeType: "Default" })) || empty)
      .catch(() => empty);
  }
  return current;
}

function apply(doc: UsageDocument, entry: Recorded): void {
  const date = new Date(entry.at);
  const day = String(date.getDate()).padStart(2, "0");
  if (entry.secrets) {
    const secrets = doc.secrets || (doc.secrets = {});
    for (const [id, number] of Object.entries(entry.secrets)) secrets[id] = (secrets[id] || 0) + number;
    return;
  }
  if (entry.prompt) {
    const prompts = doc.prompts || (doc.prompts = {});
    prompts[entry.prompt] = (prompts[entry.prompt] || 0) + 1;
    return;
  }
  if (entry.action) {
    const actions = doc.actions || (doc.actions = {});
    const today = actions[day] || (actions[day] = {});
    today[entry.action.kind] = (today[entry.action.kind] || 0) + entry.action.count;
    return;
  }
  const model = doc.models[entry.ref] || (doc.models[entry.ref] = { label: entry.label, answers: 0, input: 0, output: 0 });
  model.label = entry.label;
  model.answers++;
  model.input += entry.usage.input;
  model.output += entry.usage.output;
  if (entry.usage.estimated) model.estimated = true;
  if (entry.autoFast) {
    model.autoFastAnswers = (model.autoFastAnswers || 0) + 1;
    model.autoFastInput = (model.autoFastInput || 0) + entry.usage.input;
    model.autoFastOutput = (model.autoFastOutput || 0) + entry.usage.output;
  }
  const days = doc.days || (doc.days = {});
  const perModel = days[day] || (days[day] = {});
  const cell = perModel[entry.ref] || (perModel[entry.ref] = [0, 0, 0, 0, 0]);
  cell[0] += 1;
  cell[1] += entry.usage.input;
  cell[2] += entry.usage.output;
  if (entry.autoFast) {
    cell[3] += entry.usage.input;
    cell[4] += entry.usage.output;
  }
  const hours = doc.hours || (doc.hours = {});
  const slot = `${date.getDay()}-${date.getHours()}`;
  hours[slot] = (hours[slot] || 0) + 1;
}

/** A deep copy, so applying entries never changes a document someone else holds. */
function copyDocument(doc: UsageDocument): UsageDocument {
  return JSON.parse(JSON.stringify(doc)) as UsageDocument;
}

/** Adds this browser's new answers to the latest saved document, so other browsers of the same person are not overwritten. */
async function flush(doc: UsageDocument): Promise<void> {
  // Tabs of the same browser take turns, so two tabs saving at once don't drop each other's answers.
  const locks =
    typeof navigator === "undefined"
      ? undefined
      : (navigator as Navigator & { locks?: { request<T>(name: string, run: () => Promise<T>): Promise<T> } }).locks;
  if (locks) return locks.request(`strideai-usage-${doc.id}`, () => flushNow(doc));
  return flushNow(doc);
}

async function flushNow(doc: UsageDocument): Promise<void> {
  const entries = unsaved.filter((entry) => entry.docId === doc.id);
  if (!entries.length) return;
  const data = await extensionData();
  const saved = cleanUsageDocument(await data.getDocument(COLLECTION, doc.id, { scopeType: "Default" }).catch(() => undefined));
  const latest: UsageDocument = saved
    ? copyDocument({ ...saved, models: saved.models || {} })
    : emptyDocument(doc.projectId, doc.userId, doc.userName, doc.month);
  entries.forEach((entry) => apply(latest, entry));
  latest.userName = doc.userName;
  latest.updatedAt = Date.now();
  if (doc.teamId) latest.teamId = doc.teamId;
  else delete latest.teamId;
  await data.setDocument(COLLECTION, { ...latest, __etag: -1 }, { scopeType: "Default" });
  unsaved = unsaved.filter((entry) => !entries.includes(entry));
  // Show the saved totals, including other browsers, plus answers recorded while saving.
  const view = copyDocument(latest);
  unsaved.filter((entry) => entry.docId === doc.id).forEach((entry) => apply(view, entry));
  Object.assign(doc, {
    models: view.models,
    days: view.days,
    hours: view.hours,
    actions: view.actions,
    prompts: view.prompts,
    secrets: view.secrets,
    userName: view.userName,
    updatedAt: view.updatedAt,
  });
}

/** This person's usage this month, read once and kept up to date as answers are recorded. */
export function ownUsage(projectId: string, userId: string, userName: string): Promise<UsageDocument> {
  return ownDocument(projectId, userId, userName);
}

/** Adds one answer's tokens to this person's monthly totals; writes are batched. Returns the updated totals. */
export async function recordUsage(
  projectId: string,
  user: { id: string; name: string },
  ref: string,
  label: string,
  usage: Usage,
  autoFast: boolean,
  teamId?: string,
): Promise<UsageDocument> {
  const doc = await ownDocument(projectId, user.id, user.name);
  const entry: Recorded = { docId: doc.id, at: Date.now(), ref, label, usage, autoFast };
  apply(doc, entry);
  unsaved.push(entry);
  doc.userName = user.name;
  doc.updatedAt = Date.now();
  if (teamId) doc.teamId = teamId;
  else delete doc.teamId;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    void flush(doc).catch(() => undefined);
  }, WRITE_DELAY);
  return doc;
}

/** Counts changes made in Azure DevOps after the person approved them, for the impact in Insights. */
export async function recordAction(
  projectId: string,
  user: { id: string; name: string },
  kind: ActionKind,
  count: number,
): Promise<UsageDocument> {
  const doc = await ownDocument(projectId, user.id, user.name);
  const entry: Recorded = {
    docId: doc.id,
    at: Date.now(),
    ref: "",
    label: "",
    usage: { input: 0, output: 0 },
    autoFast: false,
    action: { kind, count },
  };
  apply(doc, entry);
  unsaved.push(entry);
  doc.updatedAt = Date.now();
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    void flush(doc).catch(() => undefined);
  }, WRITE_DELAY);
  return doc;
}

/** Counts one use of a team prompt, for the prompt library. */
export async function recordPromptUse(projectId: string, user: { id: string; name: string }, promptId: string): Promise<UsageDocument> {
  const doc = await ownDocument(projectId, user.id, user.name);
  const entry: Recorded = {
    docId: doc.id,
    at: Date.now(),
    ref: "",
    label: "",
    usage: { input: 0, output: 0 },
    autoFast: false,
    prompt: promptId,
  };
  apply(doc, entry);
  unsaved.push(entry);
  doc.updatedAt = Date.now();
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    void flush(doc).catch(() => undefined);
  }, WRITE_DELAY);
  return doc;
}

/** Counts secrets that were kept from the model, by secret rule id. */
export async function recordSecrets(
  projectId: string,
  user: { id: string; name: string },
  counts: Record<string, number>,
): Promise<UsageDocument | undefined> {
  if (!Object.keys(counts).length) return undefined;
  const doc = await ownDocument(projectId, user.id, user.name);
  const entry: Recorded = {
    docId: doc.id,
    at: Date.now(),
    ref: "",
    label: "",
    usage: { input: 0, output: 0 },
    autoFast: false,
    secrets: counts,
  };
  apply(doc, entry);
  unsaved.push(entry);
  doc.updatedAt = Date.now();
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    void flush(doc).catch(() => undefined);
  }, WRITE_DELAY);
  return doc;
}

/** Secrets kept from the model across people, by secret rule id. */
export function secretTotals(docs: UsageDocument[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const doc of docs)
    for (const [id, number] of Object.entries(doc.secrets || {})) if (number > 0) totals[id] = (totals[id] || 0) + number;
  return totals;
}

/** Uses of each team prompt and how many people used it, by prompt id. */
export function promptUsage(docs: UsageDocument[]): Record<string, { uses: number; people: number }> {
  const totals: Record<string, { uses: number; people: number }> = {};
  for (const doc of docs) {
    for (const [id, count] of Object.entries(doc.prompts || {})) {
      if (!(typeof count === "number" && count > 0)) continue;
      const total = totals[id] || (totals[id] = { uses: 0, people: 0 });
      total.uses += count;
      total.people++;
    }
  }
  return totals;
}

/** Everyone's usage documents for a project and month (people only write their own). */
export async function loadUsage(projectId: string, month: string): Promise<UsageDocument[]> {
  try {
    const docs = (await (await extensionData()).getDocuments(COLLECTION, { scopeType: "Default" })) as unknown[];
    return docs.map(cleanUsageDocument).filter((doc): doc is UsageDocument => !!doc && doc.projectId === projectId && doc.month === month);
  } catch {
    // The collection does not exist until the first answer is recorded.
    return [];
  }
}

export interface UsageRow extends ModelUsage {
  ref: string;
  people: number;
}

export function summarizeUsage(docs: UsageDocument[]): UsageRow[] {
  const rows = new Map<string, UsageRow>();
  for (const doc of docs) {
    for (const [ref, usage] of Object.entries(doc.models || {})) {
      const row = rows.get(ref) || {
        ref,
        label: usage.label,
        answers: 0,
        input: 0,
        output: 0,
        people: 0,
        autoFastAnswers: 0,
        autoFastInput: 0,
        autoFastOutput: 0,
      };
      row.answers += usage.answers || 0;
      row.input += usage.input || 0;
      row.output += usage.output || 0;
      row.estimated = row.estimated || usage.estimated;
      row.autoFastAnswers = (row.autoFastAnswers || 0) + (usage.autoFastAnswers || 0);
      row.autoFastInput = (row.autoFastInput || 0) + (usage.autoFastInput || 0);
      row.autoFastOutput = (row.autoFastOutput || 0) + (usage.autoFastOutput || 0);
      row.people++;
      rows.set(ref, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.answers - a.answers);
}

export function cost(input: number, output: number, price?: { inputPrice?: number; outputPrice?: number }): number | undefined {
  if (!price || (price.inputPrice === undefined && price.outputPrice === undefined)) return undefined;
  return (input / 1_000_000) * (price.inputPrice || 0) + (output / 1_000_000) * (price.outputPrice || 0);
}

export type PriceOf = (ref: string) => { inputPrice?: number; outputPrice?: number } | undefined;

export function priceLookup(shared: Pick<SharedSettings, "connections">): PriceOf {
  const prices = new Map<string, { inputPrice?: number; outputPrice?: number }>();
  for (const connection of shared.connections) {
    for (const model of connection.models) prices.set(modelRef(connection.id, model.id), model);
  }
  return (ref) => prices.get(ref);
}

export interface PersonTotals {
  userId: string;
  userName: string;
  answers: number;
  tokens: number;
  /** Undefined when none of the models used has a price. */
  cost?: number;
  /** Some tokens came from models without a price, so the cost is too low. */
  partialCost: boolean;
}

export function personTotals(doc: UsageDocument, priceOf: PriceOf): PersonTotals {
  let answers = 0;
  let tokens = 0;
  let total = 0;
  let priced = false;
  let unpriced = false;
  for (const [ref, model] of Object.entries(doc.models || {})) {
    answers += model.answers || 0;
    tokens += (model.input || 0) + (model.output || 0);
    const value = cost(model.input || 0, model.output || 0, priceOf(ref));
    if (value === undefined) unpriced = unpriced || !!(model.input || model.output);
    else {
      total += value;
      priced = true;
    }
  }
  return { userId: doc.userId, userName: doc.userName, answers, tokens, cost: priced ? total : undefined, partialCost: priced && unpriced };
}

export interface TeamTotals {
  people: number;
  answers: number;
  tokens: number;
  cost?: number;
  partialCost: boolean;
}

/** A team's usage: everyone whose usage counts toward it. Pass the person's own, freshest document in `own`. */
export function teamTotals(docs: UsageDocument[], teamId: string, priceOf: PriceOf, own?: UsageDocument): TeamTotals {
  const members = docs.filter((doc) => doc.teamId === teamId && doc.userId !== own?.userId);
  if (own?.teamId === teamId) members.push(own);
  const people = members.map((doc) => personTotals(doc, priceOf));
  const priced = people.filter((person) => person.cost !== undefined);
  return {
    people: people.length,
    answers: people.reduce((sum, person) => sum + person.answers, 0),
    tokens: people.reduce((sum, person) => sum + person.tokens, 0),
    cost: priced.length ? priced.reduce((sum, person) => sum + (person.cost || 0), 0) : undefined,
    partialCost:
      people.some((person) => person.partialCost) || (priced.length > 0 && priced.length < people.filter((person) => person.tokens).length),
  };
}

export interface LimitStatus {
  limit: UsageLimit;
  /** The largest share of the limit used, 1 meaning the limit is reached. */
  ratio: number;
  reached: boolean;
  /** 80% or more of the limit is used. */
  warning: boolean;
}

export function limitStatus(totals: Pick<PersonTotals, "tokens" | "cost">, limit?: UsageLimit): LimitStatus | undefined {
  if (!limit) return undefined;
  const ratios: number[] = [];
  if (limit.tokens) ratios.push(totals.tokens / limit.tokens);
  if (limit.cost) ratios.push((totals.cost || 0) / limit.cost);
  if (!ratios.length) return undefined;
  const ratio = Math.max(...ratios);
  return { limit, ratio, reached: ratio >= 1, warning: ratio >= 0.8 && ratio < 1 };
}

export function formatMoney(value: number, currency: string): string {
  return `${currency}${new Intl.NumberFormat(getLanguage(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;
}

export function formatTokens(value: number): string {
  return new Intl.NumberFormat(getLanguage(), { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

/** Short text such as "$12.40 / $20.00 · 1.2M / 2M tokens" for a person's use of a limit. */
export function limitUsageText(
  totals: Pick<PersonTotals, "tokens" | "cost">,
  limit: UsageLimit,
  currency: string,
  tokensWord: string,
): string {
  const parts: string[] = [];
  if (limit.cost) parts.push(`${formatMoney(totals.cost || 0, currency)} / ${formatMoney(limit.cost, currency)}`);
  if (limit.tokens) parts.push(`${formatTokens(totals.tokens)} / ${formatTokens(limit.tokens)} ${tokensWord}`);
  return parts.join(" · ");
}
