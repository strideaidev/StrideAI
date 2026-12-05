import {
  AdoProject,
  canManageProjectSettings,
  FieldDefinition,
  getProjectProperty,
  setProjectProperty,
  SETTINGS_PROPERTY as PROJECT_PROPERTY,
} from "../platform/ado";
import { keyRequired, ModelTarget, ModelTier, Provider, PROVIDERS, supportsEmbeddings } from "../assistant/providers";
import { extensionData, isMissingDocument } from "../platform/extensionData";
import { markStart } from "../platform/startTimes";
import { Language, toLanguage } from "../i18n";
import { HealthSettings, normalizeHealth } from "../features/health/lenses";
import { DEFAULT_GROUNDING, GroundingSettings, normalizeGrounding } from "../features/grounding/grounding";
import { DEFAULT_FEATURES, FeatureSettings, normalizeFeatures } from "../features/switchboard/features";
import { CustomSecretRule, MAX_CUSTOM_RULES, patternProblem } from "../assistant/redact";

const COLLECTION = "strideai-settings";
/** The connection created when migrating settings that stored a single endpoint. */
const LEGACY_CONNECTION_ID = "default";

export const AUTO_MODEL = "auto";

export interface ModelEntry {
  /** Deployment name for Azure, model name for the other providers. */
  id: string;
  label: string;
  tier: ModelTier;
  /** Optional price per million input tokens, for cost estimates. */
  inputPrice?: number;
  /** Optional price per million output tokens, for cost estimates. */
  outputPrice?: number;
}

export interface Connection {
  id: string;
  name: string;
  provider: Provider;
  endpoint: string;
  apiVersion: string;
  /** Optional project-wide key; readable by project members, so admins opt in explicitly. */
  sharedKey: string;
  /** The approved models of this connection, in order of preference. */
  models: ModelEntry[];
}

export interface TeamPrompt {
  /** Stable, so the uses counted for a prompt survive edits to its title. */
  id: string;
  title: string;
  prompt: string;
  /** Group in the prompt library, such as "Planning"; empty means none. */
  category?: string;
  /** Shown before the other prompts. */
  pinned?: boolean;
}

/** The id of a prompt saved before prompts had ids: derived from its title, so it stays the same on every load. */
export function promptIdFor(title: string): string {
  let hash = 0;
  for (const char of title) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return `p${(hash >>> 0).toString(36)}`;
}

export function newPromptId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Team prompts as saved: trimmed, complete, with unique ids. */
export function normalizeTeamPrompts(value: unknown): TeamPrompt[] {
  const seen = new Set<string>();
  const prompts: TeamPrompt[] = [];
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== "object") continue;
    const source = item as Partial<TeamPrompt>;
    const title = typeof source.title === "string" ? source.title.trim() : "";
    const prompt = typeof source.prompt === "string" ? source.prompt.trim() : "";
    if (!title || !prompt) continue;
    let id = typeof source.id === "string" && /^[\w-]{1,40}$/.test(source.id) ? source.id : promptIdFor(title);
    while (seen.has(id)) id = `${id}x`;
    seen.add(id);
    const category = typeof source.category === "string" ? source.category.trim().slice(0, 40) : "";
    prompts.push({ id, title, prompt, ...(category ? { category } : {}), ...(source.pinned === true ? { pinned: true } : {}) });
  }
  return prompts;
}

/** Roles with their own quick starts in a new chat. */
export const ROLES = ["developer", "devops", "tester", "scrumMaster", "productOwner", "manager", "rte"] as const;
export type Role = (typeof ROLES)[number];
export const toRole = (value: unknown): Role | "" => ((ROLES as readonly unknown[]).includes(value) ? (value as Role) : "");

export interface UsageLimit {
  /** Monthly cost in the project's currency; counts only models that have prices. */
  cost?: number;
  /** Monthly tokens in and out. */
  tokens?: number;
}

export interface PersonLimit extends UsageLimit {
  name: string;
  /** This person has no limit. */
  exempt?: boolean;
}

export interface TeamLimit extends UsageLimit {
  name: string;
}

/** More usage that an administrator approved for one month only. */
export interface ExtraLimit extends UsageLimit {
  month: string;
}

/** The key of a team in `extraLimits`; people use their user id. */
export const teamKey = (teamId: string): string => `team:${teamId}`;

/** Kinds of changes StrideAI makes in Azure DevOps after approval, counted for Insights. */
export const ACTION_KINDS = [
  "workItemsCreated",
  "workItemsUpdated",
  "comments",
  "reviews",
  "tests",
  "code",
  "wikiPages",
  "pipelines",
  "planning",
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
export const DEFAULT_MINUTES: Record<ActionKind, number> = {
  workItemsCreated: 5,
  workItemsUpdated: 2,
  comments: 3,
  reviews: 20,
  tests: 5,
  code: 15,
  wikiPages: 15,
  pipelines: 3,
  planning: 5,
};

/** Who may approve a kind of change: everyone, only people who manage StrideAI, or nobody. */
export const ACTION_MODES = ["on", "managers", "off"] as const;
export type ActionMode = (typeof ACTION_MODES)[number];

/** Guardrails for the changes StrideAI makes after approval. */
export interface SafetySettings {
  /** The mode for each kind of change; kinds that aren't listed are on. */
  modes: Partial<Record<ActionKind, ActionMode>>;
  /** High-risk changes, such as deployments or bulk updates, need the person to type a confirmation word. */
  confirmHighRisk: boolean;
  /** Changes one person may approve in an hour, across chats; 0 means no limit. */
  maxPerHour: number;
  secrets: SecretSettings;
}

export interface SecretSettings {
  /** Hide secrets from everything sent to a model. */
  enabled: boolean;
  /** What happens when someone types a secret: hide it and send, or refuse to send until it's removed. */
  typed: "mask" | "block";
  custom: CustomSecretRule[];
}

export const DEFAULT_SECRETS: SecretSettings = { enabled: true, typed: "mask", custom: [] };

function normalizeSecrets(value: unknown): SecretSettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<SecretSettings>;
  const custom = (Array.isArray(source.custom) ? source.custom : [])
    .filter((rule): rule is CustomSecretRule => !!rule && typeof rule === "object")
    .map((rule) => ({
      id: typeof rule.id === "string" && rule.id ? rule.id.slice(0, 40) : Math.random().toString(36).slice(2, 10),
      name: typeof rule.name === "string" ? rule.name.trim().slice(0, 60) : "",
      pattern: typeof rule.pattern === "string" ? rule.pattern : "",
      ...(rule.caseSensitive === true ? { caseSensitive: true } : {}),
    }))
    .filter((rule) => !patternProblem(rule.pattern, rule.caseSensitive))
    .slice(0, MAX_CUSTOM_RULES);
  return { enabled: source.enabled !== false, typed: source.typed === "block" ? "block" : "mask", custom };
}

export const DEFAULT_SAFETY: SafetySettings = { modes: {}, confirmHighRisk: true, maxPerHour: 30, secrets: DEFAULT_SECRETS };

export function normalizeSafety(value: unknown): SafetySettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<SafetySettings>;
  const saved = (source.modes && typeof source.modes === "object" ? source.modes : {}) as Record<string, unknown>;
  const modes: Partial<Record<ActionKind, ActionMode>> = {};
  for (const kind of ACTION_KINDS) {
    const mode = saved[kind];
    if (mode === "managers" || mode === "off") modes[kind] = mode;
  }
  const max = typeof source.maxPerHour === "number" && Number.isFinite(source.maxPerHour) ? Math.round(source.maxPerHour) : 30;
  return {
    modes,
    confirmHighRisk: source.confirmHighRisk !== false,
    maxPerHour: Math.max(0, Math.min(max, 500)),
    secrets: normalizeSecrets(source.secrets),
  };
}

/** Where the teammates and playbooks (agent.md and skill.md files) come from. */
export interface TeammateSettings {
  /** Read .strideai folders from code repositories. */
  enabled: boolean;
  /** Repository names to read; empty means every repository in the project. */
  repositories: string[];
  /** Read teammates and playbooks from the project wiki, under wikiRoot/Teammates and wikiRoot/Playbooks. */
  wiki: boolean;
  wikiRoot: string;
}

export const DEFAULT_WIKI_ROOT = "/StrideAI";
export const DEFAULT_TEAMMATES: TeammateSettings = { enabled: true, repositories: [], wiki: true, wikiRoot: DEFAULT_WIKI_ROOT };
export const DEFAULT_HEALTH: HealthSettings = { lenses: [], hidden: [] };
export { DEFAULT_GROUNDING, DEFAULT_FEATURES };

export function normalizeTeammates(value: unknown): TeammateSettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<TeammateSettings>;
  const names = Array.isArray(source.repositories)
    ? source.repositories.filter((name): name is string => typeof name === "string").map((name) => name.trim().slice(0, 200))
    : [];
  const root = typeof source.wikiRoot === "string" ? `/${source.wikiRoot.trim().replace(/^\/+|\/+$/g, "")}` : DEFAULT_WIKI_ROOT;
  return {
    enabled: source.enabled !== false,
    repositories: [...new Set(names.filter(Boolean))].slice(0, 25),
    wiki: source.wiki !== false,
    wikiRoot: root === "/" ? DEFAULT_WIKI_ROOT : root.slice(0, 200),
  };
}

export interface InsightsSettings {
  /** Monthly budget for the whole project; used for forecasts, not enforced. */
  budget?: number;
  /** Show people as "Person 1", "Person 2", and so on. */
  hideNames: boolean;
  /** Minutes one action of each kind saves, for the hours-saved estimate. */
  minutes: Record<ActionKind, number>;
}

/** Concepts StrideAI needs that projects keep in different, often custom, fields. */
export const FIELD_ROLES = [
  "project",
  "start",
  "target",
  "businessValue",
  "timeCriticality",
  "riskReduction",
  "jobSize",
  "actualValue",
  "riskStatus",
  "probability",
  "impact",
  "hypothesis",
  "outcomeKpi",
  "outcomeEvidence",
] as const;
export type FieldRole = (typeof FIELD_ROLES)[number];
/** The work item field reference name for each concept; missing roles use the standard field. */
export type FieldMap = Partial<Record<FieldRole, string>>;

export interface UsageLimits {
  /** The default monthly limit for everyone. */
  everyone: UsageLimit;
  /** Overrides by Azure DevOps user id. */
  people: Record<string, PersonLimit>;
  /** At the limit: keep answering with Fast models only, or stop until next month. */
  action: "fast" | "stop";
  /** Monthly limits by Azure DevOps team id, in the order administrators added them. */
  teams: Record<string, TeamLimit>;
  /** For people in more than one limited team: the one team their usage counts toward, by user id. */
  teamOf: Record<string, string>;
  /** Work item type to create for each request for more usage; empty means none. */
  requestType?: string;
}

export interface SharedSettings {
  connections: Connection[];
  /** AUTO_MODEL or a model reference from modelRef. */
  defaultModel: string;
  /** Whether people may pick another approved model for themselves. */
  allowModelChoice: boolean;
  /** Currency symbol for cost estimates. */
  currency: string;
  /** Ready-made prompts the administrators share with everyone. */
  teamPrompts: TeamPrompt[];
  limits: UsageLimits;
  /**
   * Approved requests for more, by user id or teamKey. Kept apart from `limits`, which the Usage tab saves as a whole,
   * so approving a request never conflicts with unsaved limit edits.
   */
  extraLimits: Record<string, ExtraLimit>;
  defaultSystemPrompt: string;
  workItemTypePrompts: Record<string, string>;
  /** Background about the project that administrators write once (goals, users, terms, architecture), sent as context. */
  brief: string;
  /** Language for work item content and comments; empty means the language of the person chatting. */
  contentLanguage: Language | "";
  insights: InsightsSettings;
  fields: FieldMap;
  safety: SafetySettings;
  teammates: TeammateSettings;
  health: HealthSettings;
  grounding: GroundingSettings;
  features: FeatureSettings;
}

export interface LoadedSettings {
  shared: SharedSettings;
  /** Personal API keys by connection id. */
  personalKeys: Record<string, string>;
  /** The person's own model choice; empty follows the project default. */
  preferredModel: string;
  /** Empty means follow the user's Azure DevOps profile language. */
  uiLanguage: Language | "";
  /** The person's role, for quick starts; empty means none chosen. */
  role: Role | "";
  /** Whether due Desk duties run by themselves in this person's browser, with their model key; off until they turn it on. */
  deskAuto?: boolean;
  /** undefined when the permission check could not run; Azure DevOps still enforces it on save. */
  canManage: boolean | undefined;
  /** Why the project's settings could not be read from Azure DevOps, if they could not. */
  problem?: string;
}

/** An approved model with the key this person would use for it. */
export interface ModelOption {
  ref: string;
  label: string;
  tier: ModelTier;
  connection: Connection;
  target: ModelTarget;
  /** False when the person still needs to add a key for the connection. */
  ready: boolean;
}

async function readDocument<T>(id: string, scopeType: "Default" | "User"): Promise<T | undefined> {
  const manager = await extensionData();
  try {
    return (await manager.getDocument(COLLECTION, id, { scopeType })) as T;
  } catch {
    // The data service rejects when the document does not exist yet.
    return undefined;
  }
}

async function writeDocument(id: string, value: object, scopeType: "Default" | "User"): Promise<void> {
  const manager = await extensionData();
  await manager.setDocument(COLLECTION, { ...value, id, __etag: -1 }, { scopeType });
}

/** Reads the person's private extension data once, to check that Azure DevOps' extension data service works. */
export async function checkExtensionData(): Promise<void> {
  const manager = await extensionData();
  try {
    await manager.getDocument(COLLECTION, "preferences", { scopeType: "User" });
  } catch (error) {
    // Someone who never saved a private setting has no collection yet: the service answered, which is what this checks.
    if (!isMissingDocument(error)) throw error;
  }
}

/** Settings as saved by any version, including the older single-endpoint shape. */
type StoredSettings = Partial<Omit<SharedSettings, "connections">> & {
  connections?: Partial<Connection>[];
  endpoint?: string;
  model?: string;
  apiVersion?: string;
  sharedApiKey?: string;
};

export const PROVIDER_NAMES: Record<Provider, string> = {
  azure: "Azure OpenAI",
  openai: "OpenAI",
  anthropic: "Claude",
  compatible: "OpenAI-compatible",
};

export function newConnectionId(): string {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function modelRef(connectionId: string, modelId: string): string {
  return `${connectionId}/${modelId}`;
}

function normalizeConnection(value: Partial<Connection>, index: number): Connection {
  const provider = value.provider && PROVIDERS.includes(value.provider) ? value.provider : "azure";
  return {
    id: value.id || `c${index + 1}`,
    name: value.name || PROVIDER_NAMES[provider],
    provider,
    endpoint: value.endpoint || "",
    apiVersion: value.apiVersion || "",
    sharedKey: value.sharedKey || "",
    models: (Array.isArray(value.models) ? value.models : [])
      .filter((model) => model && model.id)
      .map((model) => ({
        id: model.id,
        label: model.label || "",
        tier: model.tier === "fast" ? "fast" : "smart",
        ...(typeof model.inputPrice === "number" ? { inputPrice: model.inputPrice } : {}),
        ...(typeof model.outputPrice === "number" ? { outputPrice: model.outputPrice } : {}),
      })),
  };
}

const positive = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;

function normalizeLimit(value: unknown): UsageLimit {
  const source = (value && typeof value === "object" ? value : {}) as UsageLimit;
  const cost = positive(source.cost);
  const tokens = positive(source.tokens);
  return { ...(cost ? { cost } : {}), ...(tokens ? { tokens: Math.round(tokens) } : {}) };
}

export function normalizeLimits(value: unknown): UsageLimits {
  const source = (value && typeof value === "object" ? value : {}) as Partial<UsageLimits>;
  const people: Record<string, PersonLimit> = {};
  for (const [id, person] of Object.entries(source.people && typeof source.people === "object" ? source.people : {})) {
    if (!person || typeof person !== "object") continue;
    const entry: PersonLimit = {
      name: typeof person.name === "string" && person.name ? person.name : id,
      ...normalizeLimit(person),
      ...(person.exempt ? { exempt: true } : {}),
    };
    if (entry.exempt || entry.cost || entry.tokens) people[id] = entry;
  }
  const teams: Record<string, TeamLimit> = {};
  for (const [id, team] of Object.entries(source.teams && typeof source.teams === "object" ? source.teams : {})) {
    if (!team || typeof team !== "object") continue;
    teams[id] = { name: typeof team.name === "string" && team.name ? team.name : id, ...normalizeLimit(team) };
  }
  const teamOf: Record<string, string> = {};
  for (const [userId, teamId] of Object.entries(source.teamOf && typeof source.teamOf === "object" ? source.teamOf : {})) {
    if (typeof teamId === "string" && teams[teamId]) teamOf[userId] = teamId;
  }
  const requestType = typeof source.requestType === "string" ? source.requestType.trim().slice(0, 128) : "";
  return {
    everyone: normalizeLimit(source.everyone),
    people,
    action: source.action === "stop" ? "stop" : "fast",
    teams,
    teamOf,
    ...(requestType ? { requestType } : {}),
  };
}

export function normalizeExtraLimits(value: unknown): Record<string, ExtraLimit> {
  const extra: Record<string, ExtraLimit> = {};
  for (const [key, entry] of Object.entries(value && typeof value === "object" ? value : {})) {
    if (!/^[\w:.-]{1,80}$/.test(key) || !entry || typeof entry !== "object") continue;
    const month = (entry as ExtraLimit).month;
    const amount = normalizeLimit(entry);
    if (typeof month === "string" && /^\d{4}-\d{2}$/.test(month) && (amount.cost || amount.tokens)) extra[key] = { month, ...amount };
  }
  return extra;
}

/** A limit raised by what an administrator approved for `month`; only the parts the limit has are raised. */
export function withExtra<T extends UsageLimit>(limit: T | undefined, extra: ExtraLimit | undefined, month: string): T | undefined {
  if (!limit || !extra || extra.month !== month) return limit;
  return {
    ...limit,
    ...(limit.cost ? { cost: limit.cost + (extra.cost || 0) } : {}),
    ...(limit.tokens ? { tokens: limit.tokens + (extra.tokens || 0) } : {}),
  };
}

/** `extra` plus `add` for `month`; amounts from an earlier month are replaced, and other months' entries are dropped. */
export function addExtra(extraLimits: Record<string, ExtraLimit>, key: string, add: UsageLimit, month: string): Record<string, ExtraLimit> {
  const kept = Object.fromEntries(Object.entries(extraLimits).filter(([, entry]) => entry.month >= month));
  const before = kept[key]?.month === month ? kept[key] : undefined;
  const cost = (before?.cost || 0) + (add.cost || 0);
  const tokens = (before?.tokens || 0) + (add.tokens || 0);
  return { ...kept, [key]: { month, ...(cost ? { cost } : {}), ...(tokens ? { tokens: Math.round(tokens) } : {}) } };
}

/** The one limited team a person's usage counts toward: the administrators' choice, otherwise the first listed team they belong to. */
export function limitTeamFor(limits: UsageLimits, userId: string, memberOf: string[]): string | undefined {
  const chosen = limits.teamOf[userId];
  if (chosen && limits.teams[chosen] && memberOf.includes(chosen)) return chosen;
  return Object.keys(limits.teams).find((id) => memberOf.includes(id));
}

export function normalizeInsights(value: unknown): InsightsSettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<InsightsSettings>;
  const saved = (source.minutes && typeof source.minutes === "object" ? source.minutes : {}) as Partial<Record<ActionKind, unknown>>;
  const minutes = { ...DEFAULT_MINUTES };
  for (const kind of ACTION_KINDS) {
    const value = saved[kind];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) minutes[kind] = Math.min(value, 600);
  }
  const budget = positive(source.budget);
  return { ...(budget ? { budget } : {}), hideNames: source.hideNames === true, minutes };
}

/** How long the project brief may be: enough for a page of context, small enough to send with every request. */
export const BRIEF_LIMIT = 4000;

export function normalizeBrief(value: unknown): string {
  return typeof value === "string" ? value.slice(0, BRIEF_LIMIT) : "";
}

export function normalizeFields(value: unknown): FieldMap {
  const source = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const fields: FieldMap = {};
  for (const role of FIELD_ROLES) {
    const name = source[role];
    if (typeof name === "string" && /^[\w.]+$/.test(name)) fields[role] = name;
  }
  return fields;
}

const STANDARD_FIELDS: Partial<Record<FieldRole, string[]>> = {
  start: ["Microsoft.VSTS.Scheduling.StartDate"],
  target: ["Microsoft.VSTS.Scheduling.TargetDate", "Microsoft.VSTS.Scheduling.FinishDate"],
  businessValue: ["Microsoft.VSTS.Common.BusinessValue"],
  timeCriticality: ["Microsoft.VSTS.Common.TimeCriticality"],
  jobSize: ["Microsoft.VSTS.Scheduling.Effort", "Microsoft.VSTS.Scheduling.StoryPoints", "Microsoft.VSTS.Scheduling.Size"],
  probability: ["Microsoft.VSTS.CMMI.Probability"],
  impact: ["Microsoft.VSTS.Common.Severity"],
};
const ROLE_NAMES: Record<FieldRole, RegExp> = {
  project: /\b(project|program(me)?|initiative|proje|programm?)\b/i,
  start: /\bstart\b|başlangıç|beginn|début|inicio/i,
  target: /\b(target|due|end|finish|deadline)\b|bitiş|hedef|ende|fin\b/i,
  businessValue: /business ?value|iş değeri/i,
  timeCriticality: /time ?critical/i,
  riskReduction: /risk ?reduction|opportunity ?enablement|\brr ?\/? ?oe\b/i,
  jobSize: /job ?size|effort|story ?points|size/i,
  actualValue: /actual (business )?value|delivered value|achieved value|gerçekleşen/i,
  riskStatus: /\broam\b/i,
  probability: /probability|likelihood|olasılık/i,
  impact: /\bimpact\b|etki/i,
  hypothesis: /hypothesis|hypothese|hipotez|hipótesis|hypothèse/i,
  outcomeKpi: /\bkpi\b|outcome.*(metric|measure)|başarı.*ölç/i,
  outcomeEvidence: /outcome.*evidence|evidence.*outcome|sonuç.*kanıt/i,
};
const ROLE_TYPES: Record<FieldRole, RegExp> = {
  project: /^(string|picklistString|treePath)$/i,
  start: /^dateTime$/i,
  target: /^dateTime$/i,
  businessValue: /^(integer|double|picklistInteger|picklistDouble)$/i,
  timeCriticality: /^(integer|double|picklistInteger|picklistDouble)$/i,
  riskReduction: /^(integer|double|picklistInteger|picklistDouble)$/i,
  jobSize: /^(integer|double|picklistInteger|picklistDouble)$/i,
  actualValue: /^(integer|double|picklistInteger|picklistDouble)$/i,
  riskStatus: /^(string|picklistString)$/i,
  probability: /^(integer|double|picklistInteger|picklistDouble|string|picklistString)$/i,
  impact: /^(integer|double|picklistInteger|picklistDouble|string|picklistString)$/i,
  hypothesis: /^(string|html|plainText)$/i,
  outcomeKpi: /^(integer|double|string|html|plainText)$/i,
  outcomeEvidence: /^(string|html|plainText)$/i,
};

/** Fields that fit each concept by type; for the mapping pickers. */
export function fieldsForRole(role: FieldRole, fields: FieldDefinition[]): FieldDefinition[] {
  return fields.filter((field) => !field.type || ROLE_TYPES[role].test(field.type)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Suggests a field for each concept: the standard field when the project has it, otherwise a field whose name fits. */
export function suggestFields(fields: FieldDefinition[]): FieldMap {
  const byRef = new Map(fields.map((field) => [field.referenceName.toLowerCase(), field]));
  const map: FieldMap = {};
  for (const role of FIELD_ROLES) {
    const standard = (STANDARD_FIELDS[role] || []).find((name) => byRef.has(name.toLowerCase()));
    if (standard) {
      map[role] = byRef.get(standard.toLowerCase())?.referenceName;
      continue;
    }
    // Custom fields first: projects usually add their own "Project" or "Program" field.
    const candidates = fieldsForRole(role, fields)
      .filter((field) => ROLE_NAMES[role].test(field.name) || ROLE_NAMES[role].test(field.referenceName.split(".").pop() || ""))
      .sort((a, b) => Number(/^(System|Microsoft)\./.test(a.referenceName)) - Number(/^(System|Microsoft)\./.test(b.referenceName)));
    const pick = candidates.find(
      (field) => role !== "project" || !/^System\.(TeamProject|AreaPath|IterationPath)$/.test(field.referenceName),
    );
    if (pick) map[role] = pick.referenceName;
  }
  return map;
}

/** One person's monthly limit: their own value per field, otherwise the default; undefined means no limit. */
export function limitFor(limits: UsageLimits, userId: string): UsageLimit | undefined {
  const person = limits.people[userId];
  if (person?.exempt) return undefined;
  const cost = person?.cost ?? limits.everyone.cost;
  const tokens = person?.tokens ?? limits.everyone.tokens;
  return cost || tokens ? { ...(cost ? { cost } : {}), ...(tokens ? { tokens } : {}) } : undefined;
}

/** Saved project settings with every part present and checked; also gives the defaults from `{}`. */
export function normalizeShared(saved: StoredSettings): SharedSettings {
  let connections: Connection[] = [];
  // Project properties outlive the extension: a "strideai" connection left by another edition has no endpoint here, so it is dropped rather than misread as Azure.
  if (Array.isArray(saved.connections))
    connections = saved.connections.filter((entry) => (entry as { provider?: string }).provider !== "strideai").map(normalizeConnection);
  else if (saved.endpoint || saved.model) {
    connections = [
      {
        id: LEGACY_CONNECTION_ID,
        name: PROVIDER_NAMES.azure,
        provider: "azure",
        endpoint: saved.endpoint || "",
        apiVersion: saved.apiVersion || "",
        sharedKey: saved.sharedApiKey || "",
        models: saved.model ? [{ id: saved.model, label: "", tier: "smart" }] : [],
      },
    ];
  }
  return {
    connections,
    defaultModel: saved.defaultModel || AUTO_MODEL,
    allowModelChoice: saved.allowModelChoice !== false,
    currency: typeof saved.currency === "string" && saved.currency.trim() ? saved.currency.trim().slice(0, 4) : "$",
    teamPrompts: normalizeTeamPrompts(saved.teamPrompts),
    limits: normalizeLimits(saved.limits),
    extraLimits: normalizeExtraLimits(saved.extraLimits),
    defaultSystemPrompt: saved.defaultSystemPrompt || "",
    workItemTypePrompts: saved.workItemTypePrompts || {},
    brief: normalizeBrief(saved.brief),
    contentLanguage: toLanguage(saved.contentLanguage) || "",
    insights: normalizeInsights(saved.insights),
    fields: normalizeFields(saved.fields),
    safety: normalizeSafety(saved.safety),
    teammates: normalizeTeammates(saved.teammates),
    health: normalizeHealth(saved.health),
    grounding: normalizeGrounding(saved.grounding),
    features: normalizeFeatures(saved.features),
  };
}

/** Project-wide settings. Stored as a project property so only Project Administrators can change them. */
async function loadSharedSettings(project: AdoProject): Promise<{ shared: SharedSettings; problem?: string }> {
  let problem: string | undefined;
  const read = (name: string) =>
    getProjectProperty(project, name).catch((error: unknown) => {
      problem = problem || (error instanceof Error ? error.message : String(error));
      return undefined;
    });
  const property = await read(PROJECT_PROPERTY);
  if (property) return { shared: normalizeShared(JSON.parse(property) as StoredSettings) };
  // Never fall back to extension data or browser storage: any project member or other page could write those.
  return { shared: normalizeShared({}), problem };
}

/** Whether this project has saved StrideAI settings; throws when Azure DevOps cannot be read. */
export async function hasProjectSettings(project: AdoProject): Promise<boolean> {
  return !!(await getProjectProperty(project, PROJECT_PROPERTY));
}

export async function saveSharedSettings(project: AdoProject, settings: SharedSettings): Promise<void> {
  try {
    await setProjectProperty(project, PROJECT_PROPERTY, JSON.stringify(settings));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/\((401|403)\)/.test(message)) throw new Error("Only Project Administrators can change these settings.", { cause: error });
    throw error;
  }
}

/** Saves one part of the project settings on top of the latest saved version, so other parts and other administrators' changes stay. */
export async function saveSharedSection(project: AdoProject, apply: (latest: SharedSettings) => SharedSettings): Promise<SharedSettings> {
  const latest = await loadSharedSettings(project);
  // Without the latest version, saving would overwrite the other parts with what this page loaded.
  if (latest.problem) throw new Error(latest.problem);
  const next = apply(latest.shared);
  await saveSharedSettings(project, next);
  return next;
}

interface PersonalDocument {
  /** The single key of the older single-endpoint shape; it belongs to the migrated connection. */
  apiKey?: string;
  keys?: Record<string, string>;
  model?: string;
}

/** Personal keys and model choice live in the user's own extension data and are never visible to others. */
async function loadPersonal(projectId: string): Promise<{ keys: Record<string, string>; model: string }> {
  const saved = await readDocument<PersonalDocument>(`key-${projectId}`, "User");
  const keys = { ...(saved?.keys || {}) };
  if (saved?.apiKey && !keys[LEGACY_CONNECTION_ID]) keys[LEGACY_CONNECTION_ID] = saved.apiKey;
  return { keys, model: saved?.model || "" };
}

export async function savePersonal(projectId: string, keys: Record<string, string>, model: string): Promise<void> {
  const clean = Object.fromEntries(
    Object.entries(keys)
      .map(([id, key]) => [id, key.trim()])
      .filter(([, key]) => key),
  );
  await writeDocument(`key-${projectId}`, { keys: clean, model }, "User");
}

interface PreferencesDocument {
  uiLanguage?: string;
  role?: string;
  deskAuto?: boolean;
}

async function loadPreferences(): Promise<{ uiLanguage: Language | ""; role: Role | ""; deskAuto: boolean }> {
  const saved = await readDocument<PreferencesDocument>("preferences", "User");
  return { uiLanguage: toLanguage(saved?.uiLanguage) || "", role: toRole(saved?.role), deskAuto: saved?.deskAuto === true };
}

async function savePreferences(patch: PreferencesDocument): Promise<void> {
  const saved = await readDocument<PreferencesDocument>("preferences", "User");
  await writeDocument(
    "preferences",
    { uiLanguage: saved?.uiLanguage || "", role: saved?.role || "", deskAuto: saved?.deskAuto === true, ...patch },
    "User",
  );
}

export async function saveUserLanguage(uiLanguage: Language | ""): Promise<void> {
  await savePreferences({ uiLanguage });
}

export async function saveUserRole(role: Role | ""): Promise<void> {
  await savePreferences({ role });
}

/** Turns on or off, for this person, due Desk duties running by themselves in their browser. */
export async function saveDeskAuto(deskAuto: boolean): Promise<void> {
  await savePreferences({ deskAuto });
}

export async function loadSettings(project: AdoProject): Promise<LoadedSettings> {
  let personalProblem: string | undefined;
  const [loaded, personal, preferences, canManage] = await Promise.all([
    loadSharedSettings(project),
    loadPersonal(project.id).catch((error: unknown) => {
      personalProblem = error instanceof Error ? error.message : String(error);
      return { keys: {} as Record<string, string>, model: "" };
    }),
    loadPreferences().catch(() => ({ uiLanguage: "" as const, role: "" as const, deskAuto: false })),
    canManageProjectSettings(project),
  ]);
  markStart("settings");
  return {
    shared: loaded.shared,
    personalKeys: personal.keys,
    preferredModel: personal.model,
    uiLanguage: preferences.uiLanguage,
    role: preferences.role,
    deskAuto: preferences.deskAuto,
    canManage,
    problem: loaded.problem || personalProblem,
  };
}

/** Every approved model, with this person's key resolved: their own key first, then the project key. */
export function modelOptions(settings: LoadedSettings): ModelOption[] {
  return settings.shared.connections.flatMap((connection) => {
    const apiKey = settings.personalKeys[connection.id] || connection.sharedKey;
    return connection.models.map((model) => ({
      ref: modelRef(connection.id, model.id),
      label: model.label || model.id,
      tier: model.tier,
      connection,
      target: {
        provider: connection.provider,
        endpoint: connection.endpoint,
        apiVersion: connection.apiVersion,
        apiKey,
        model: model.id,
      },
      ready: !!apiKey || !keyRequired(connection.provider),
    }));
  });
}

/** The embedding model for AI wiki search with this person's key, or undefined when none is set up or its connection is gone. */
export function embeddingTarget(settings: LoadedSettings): ModelTarget | undefined {
  const chosen = settings.shared.grounding.embedding;
  if (!chosen) return undefined;
  const connection = settings.shared.connections.find((entry) => entry.id === chosen.connectionId);
  if (!connection || !supportsEmbeddings(connection.provider)) return undefined;
  const apiKey = settings.personalKeys[connection.id] || connection.sharedKey;
  if (!apiKey && keyRequired(connection.provider)) return undefined;
  return { provider: connection.provider, endpoint: connection.endpoint, apiVersion: connection.apiVersion, apiKey, model: chosen.model };
}

/** The model choice in effect: the person's own pick when allowed and still approved, otherwise the project default. */
export function activeChoice(settings: LoadedSettings, options: ModelOption[]): string {
  const approved = (ref: string) => ref === AUTO_MODEL || options.some((option) => option.ref === ref);
  if (settings.shared.allowModelChoice && settings.preferredModel && approved(settings.preferredModel)) return settings.preferredModel;
  return approved(settings.shared.defaultModel) ? settings.shared.defaultModel : AUTO_MODEL;
}
