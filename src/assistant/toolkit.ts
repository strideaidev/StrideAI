import * as SDK from "azure-devops-extension-sdk";
import { guessCategory, POINT_FIELDS, STATE_CATEGORIES, StateCategory } from "../lib/rollup";
export { guessCategory, POINT_FIELDS, STATE_CATEGORIES };
export type { StateCategory };
import {
  AdoProject,
  AdoTeam,
  Build,
  buildUrl,
  findBuildDefinitions,
  GitRepository,
  invalidateTeamIterations,
  listProjectTeams,
  listRepositories,
  listTeamIterations,
  listWorkItemTypes,
  personName,
  TeamIteration,
  WorkItem,
  workItemUrl,
} from "../platform/ado";
import { invalidate } from "../platform/cache";
import { parseInert } from "../lib/inertHtml";
import type { AgentFocus } from "../platform/host";
import type { Language } from "../i18n";
import type { ActionKind, FieldMap } from "../settings/settingsStore";
import type { ChatDocument, ChatImage, ModelTarget, ToolDefinition } from "./chatClient";
import type { Teammate } from "../features/teammates/spec";
import type { Lens } from "../features/health/lenses";
import type { GroundingSettings } from "../features/grounding/grounding";
import type { RoleFeatureId, RoleReportRunner } from "../features/rolePacks/report";
import type { FeatureSettings } from "../features/switchboard/features";

// Tools import this file, never agent.ts, so the agent can list every tool without a circular import.

export interface AgentContext {
  project: AdoProject;
  /** From the administrators: general guidance, per work item type, and the project brief (context, not instructions). */
  instructions: { general: string; perType: Record<string, string>; brief?: string };
  userName: string;
  userId: string;
  uiLanguage: Language;
  /** Empty means write work items in the language of the conversation. */
  contentLanguage: Language | "";
  /** Fields the administrators mapped to concepts such as the project or the target date. */
  fields?: FieldMap;
  /** Cached facts about the project, built by buildProjectKnowledge. */
  knowledge?: string;
  /** The work item or pull request the chat was opened from. */
  focus?: AgentFocus;
  /** Screenshots from the user's latest message, for attach_images_to_work_item. */
  images?: ChatImage[];
  /** Files attached in the recent messages, which the model still reads in full; a draft's evidence is checked against them. */
  documents?: ChatDocument[];
  /** The teammate the person is talking to, defined in a repository's .strideai folder. */
  teammate?: Teammate;
  /** The Backlog Health lenses the project uses; the built-in ones when not set. */
  lenses?: Lens[];
  /** The wiki pages and repository folders the team chose as its reference material. */
  grounding?: GroundingSettings;
  /** Executes a role analysis in the browser once the project allows that role pack. */
  roleReport?: RoleReportRunner;
  roleAuthorize?: (feature: RoleFeatureId) => Promise<void>;
  features?: FeatureSettings;
  /** The embedding model for AI wiki search, with this person's key; undefined keeps wiki search lexical. */
  embedding?: ModelTarget;
  /**
   * One model call without tools, for one-click actions whose pipeline asks the model a single question (an estimate,
   * a coverage check). It uses the model the chat routed to and counts towards the person's usage.
   */
  complete?: (system: string, user: string) => Promise<string>;
}

export type ToolArgs = Record<string, unknown>;

/** Runs another tool by name and returns its JSON output, for tools that combine the results of others. */
export type RunTool = (name: string, args: ToolArgs) => Promise<string>;

/** What a tool receives when it runs: the agent's context and a way to run other tools. */
export interface ToolContext extends AgentContext {
  runTool: RunTool;
}

/** The tools of one feature: their definitions, which of them change Azure DevOps, a label for each call, and how to run them. */
export interface ToolModule {
  readonly tools: readonly ToolDefinition[];
  /** Tools that change Azure DevOps, with the kind of change Insights counts; they run only after the user approves them on a card. */
  readonly writeTools?: Readonly<Record<string, ActionKind>>;
  /** A short line shown while the tool runs, or undefined to show the tool's name. */
  label(name: string, args: ToolArgs): string | undefined;
  run(ctx: ToolContext, name: string, args: ToolArgs): Promise<unknown>;
}

export function requireId(value: unknown): number {
  const id = Number(String(value ?? "").replace(/^[#!]/, ""));
  if (!Number.isSafeInteger(id) || id < 1) throw new Error(`'${value}' is not a valid ID.`);
  return id;
}

export function requireString(value: unknown, name: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new Error(`'${name}' is required.`);
  return text;
}

export function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function htmlToText(value: unknown, limit = 4000): string {
  if (typeof value !== "string" || !value) return "";
  const withBreaks = value.replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<li[^>]*>/gi, "- ");
  const text = parseInert(withBreaks, "text/html").body.textContent || "";
  const compact = text.replace(/\n{3,}/g, "\n\n").trim();
  return compact.length > limit ? `${compact.slice(0, limit)}…` : compact;
}

export const NON_PLANNING_TYPES = new Set([
  "test case",
  "test plan",
  "test suite",
  "shared steps",
  "shared parameter",
  "code review request",
  "code review response",
  "feedback request",
  "feedback response",
]);
export const REQUIREMENT_TYPES = new Set(["user story", "product backlog item", "requirement", "bug"]);

export async function stateCategories(project: AdoProject) {
  const types = await listWorkItemTypes(project).catch(() => []);
  const byType = new Map<string, Map<string, string>>();
  for (const type of types)
    byType.set(
      type.name.toLowerCase(),
      new Map((type.states || []).map((state) => [state.name.toLowerCase(), state.category || guessCategory(state.name)])),
    );
  const category = (type: unknown, state: unknown) =>
    byType.get(String(type).toLowerCase())?.get(String(state).toLowerCase()) || guessCategory(String(state));
  const statesIn = (wanted: string[], typeNames?: string[]) => [
    ...new Set(
      types
        .filter((type) => !typeNames || typeNames.some((name) => name.toLowerCase() === type.name.toLowerCase()))
        .flatMap((type) =>
          (type.states || []).filter((state) => wanted.includes(state.category || guessCategory(state.name))).map((state) => state.name),
        ),
    ),
  ];
  const requirementTypes = types.map((type) => type.name).filter((name) => REQUIREMENT_TYPES.has(name.toLowerCase()));
  const planningTypes = types.map((type) => type.name).filter((name) => !NON_PLANNING_TYPES.has(name.toLowerCase()));
  return {
    category,
    statesIn,
    requirementTypes: requirementTypes.length ? requirementTypes : ["User Story", "Product Backlog Item", "Requirement", "Bug"],
    planningTypes,
  };
}

/**
 * A WIQL value list such as ('Active', 'New'), with quotes escaped. An empty list becomes ('') because WIQL refuses IN ():
 * IN ('') then matches nothing and NOT IN ('') everything, which is what an empty list means.
 */
export function wiqlList(values: string[]): string {
  const list = values.filter((value) => typeof value === "string" && value !== "");
  if (!list.length) return "('')";
  return `(${list.map((value) => `'${value.replace(/'/g, "''")}'`).join(", ")})`;
}

export function summarize(project: AdoProject, item: WorkItem) {
  return {
    id: item.id,
    type: item.fields["System.WorkItemType"],
    title: item.fields["System.Title"],
    state: item.fields["System.State"],
    assignedTo: personName(item.fields["System.AssignedTo"]) || "Unassigned",
    area: item.fields["System.AreaPath"],
    iteration: item.fields["System.IterationPath"],
    changed: item.fields["System.ChangedDate"],
    url: workItemUrl(project, item.id),
  };
}

export function brief(item: WorkItem) {
  const title = String(item.fields["System.Title"] || "");
  return {
    id: item.id,
    type: item.fields["System.WorkItemType"],
    title: title.length > 90 ? `${title.slice(0, 89)}…` : title,
    state: item.fields["System.State"],
    assignedTo: personName(item.fields["System.AssignedTo"]) || "Unassigned",
  };
}

export function isCustomField(referenceName: string): boolean {
  return !/^(System|Microsoft)\./.test(referenceName);
}

export function branchName(ref: string | undefined): string {
  return (ref || "").replace(/^refs\/heads\//, "");
}

export function summarizeBuild(project: AdoProject, run: Build) {
  return {
    id: run.id,
    number: run.buildNumber,
    pipeline: run.definition?.name,
    status: run.status,
    result: run.result,
    branch: branchName(run.sourceBranch),
    reason: run.reason,
    requestedFor: run.requestedFor?.displayName,
    queued: run.queueTime,
    finished: run.finishTime,
    url: buildUrl(project, run),
  };
}

export async function resolvePipeline(project: AdoProject, value: string): Promise<{ id: number; name: string }> {
  const id = Number(value.replace(/^#/, ""));
  if (Number.isSafeInteger(id) && id > 0) return { id, name: value };
  const definitions = await findBuildDefinitions(project, value);
  const exact = definitions.filter((definition) => definition.name.toLowerCase() === value.toLowerCase());
  if (exact.length === 1) return exact[0];
  if (definitions.length === 1) return definitions[0];
  if (!definitions.length) throw new Error(`No pipeline matches '${value}'.`);
  throw new Error(
    `Several pipelines match '${value}': ${definitions
      .slice(0, 10)
      .map((definition) => definition.name)
      .join(", ")}. Use the exact name.`,
  );
}

export async function resolveRepository(ctx: AgentContext, value: unknown): Promise<GitRepository> {
  const wanted = requireString(value, "repository").toLowerCase();
  const find = (repos: GitRepository[]) => repos.find((repo) => repo.id.toLowerCase() === wanted || repo.name.toLowerCase() === wanted);
  let repos = await listRepositories(ctx.project);
  let match = find(repos);
  if (!match) {
    // The cached list may predate a new or renamed repository.
    await invalidate(`${ctx.project.id}|repos`);
    repos = await listRepositories(ctx.project);
    match = find(repos);
  }
  if (!match) throw new Error(`Repository '${value}' was not found. Available: ${repos.map((repo) => repo.name).join(", ") || "none"}.`);
  return match;
}

export function timeFrameName(value: string | number | undefined): string | undefined {
  return typeof value === "number" ? ["past", "current", "future"][value] : value;
}

export async function findTeam(project: AdoProject, name: unknown): Promise<AdoTeam> {
  let teams = await listProjectTeams(project);
  const wanted = optionalString(name);
  if (wanted) {
    // Widget settings keep a team's ID, the chat its name.
    const byIdOrName = (list: AdoTeam[]) => list.find((team) => team.id.toLowerCase() === wanted.toLowerCase()) || matchTeam(list, wanted);
    let match = byIdOrName(teams);
    if (!match) {
      // The cached list may predate a new or renamed team.
      await invalidate(`${project.id}|teams`);
      teams = await listProjectTeams(project);
      match = byIdOrName(teams);
    }
    if (!match) throw new Error(`Team '${wanted}' was not found. Teams: ${teams.map((candidate) => candidate.name).join(", ")}`);
    return match;
  }
  let currentTeamId = "";
  try {
    currentTeamId = SDK.getTeamContext().id;
  } catch {
    currentTeamId = "";
  }
  const team = teams.find((candidate) => candidate.id === currentTeamId) || teams[0];
  if (!team) throw new Error("No teams were found in this project.");
  return team;
}

function normalizeTeamName(value: string): string {
  return value
    .toLocaleLowerCase("en")
    .replace(/\s+(team|takım|takımı|takim|takimi)$/u, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Matches exact name, then ignoring case and a trailing "Team", then a unique partial match, then a unique close typo. */
export function matchTeam<T extends { name: string }>(teams: T[], wanted: string): T | undefined {
  const exact = teams.find((team) => team.name.toLowerCase() === wanted.toLowerCase());
  if (exact) return exact;
  const target = normalizeTeamName(wanted);
  if (!target) return undefined;
  const pick = (candidates: T[]) => (candidates.length === 1 ? candidates[0] : undefined);
  return (
    pick(teams.filter((team) => normalizeTeamName(team.name) === target)) ||
    pick(teams.filter((team) => normalizeTeamName(team.name).includes(target) || target.includes(normalizeTeamName(team.name)))) ||
    pick(teams.filter((team) => editDistance(normalizeTeamName(team.name), target) <= Math.max(1, Math.floor(target.length / 5))))
  );
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length];
}

function findSprint(iterations: TeamIteration[], wanted: string | undefined): TeamIteration | undefined {
  const sorted = [...iterations].sort((a, b) => (a.attributes?.startDate || "").localeCompare(b.attributes?.startDate || ""));
  const frame = (iteration: TeamIteration) => timeFrameName(iteration.attributes?.timeFrame);
  const key = (wanted || "current").trim().toLowerCase();
  if (["current", "this", "mevcut", "bu", "şu anki"].includes(key)) return sorted.find((iteration) => frame(iteration) === "current");
  if (["previous", "last", "önceki", "geçen"].includes(key)) return sorted.filter((iteration) => frame(iteration) === "past").pop();
  if (["next", "sonraki", "gelecek"].includes(key)) return sorted.find((iteration) => frame(iteration) === "future");
  return (
    sorted.find((iteration) => iteration.path.toLowerCase() === key || iteration.name.toLowerCase() === key) ||
    sorted.find((iteration) => iteration.path.toLowerCase().endsWith(`\\${key}`) || iteration.name.toLowerCase().includes(key))
  );
}

/** Finds a team's sprint, reloading the cached sprint list once if it is not found. */
export async function resolveSprint(
  project: AdoProject,
  team: AdoTeam,
  wanted: string | undefined,
): Promise<{ sprint?: TeamIteration; iterations: TeamIteration[] }> {
  let iterations = await listTeamIterations(project, team);
  let sprint = findSprint(iterations, wanted);
  if (!sprint) {
    await invalidateTeamIterations(project, team);
    iterations = await listTeamIterations(project, team);
    sprint = findSprint(iterations, wanted);
  }
  return { sprint, iterations };
}

export function optionalId(value: unknown): number | undefined {
  return value === undefined || value === null || value === "" ? undefined : requireId(value);
}

export function ids(value: unknown, max = 200): number[] {
  return (Array.isArray(value) ? value : []).map(requireId).slice(0, max);
}

export function isoDate(value: unknown, fallback: Date): string {
  const text = optionalString(value);
  if (text && !/^\d{4}-\d{2}-\d{2}/.test(text)) throw new Error(`'${text}' is not a date in YYYY-MM-DD format.`);
  return (text || fallback.toISOString()).slice(0, 10);
}

export function firstLine(text: string | undefined, max = 120): string {
  const line = (text || "").split(/\r?\n/)[0].trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export async function defaultBranch(repo: GitRepository): Promise<string> {
  if (!repo.defaultBranch)
    throw new Error(`Repository ${repo.name} is empty: it has no branch yet. Make its first commit with commit_changes.`);
  return repo.defaultBranch.replace(/^refs\/heads\//, "");
}
