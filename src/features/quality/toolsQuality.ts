import { QUALITY_TOOL_FEATURES, TOOLS } from "./definitions";
export { QUALITY_TOOL_FEATURES } from "./definitions";
import { t } from "../../i18n";
import type qualityLabels from "./tools.en";
import type { AdoProject } from "../../platform/ado";
import {
  Build,
  buildUrl,
  downloadBuildArtifact,
  getBuildDefinition,
  getChangesBetweenBuilds,
  getTestPlan,
  getWorkItem,
  getWorkItemsMany,
  getWorkItemsWithRelations,
  getWorkItemIdsBetweenBuilds,
  getWorkItemTypeFields,
  listBuildArtifacts,
  listBuilds,
  listTestPlans,
  listTestPoints,
  listTestRunResults,
  listTestRunsForBuild,
  listTestSuites,
  listWorkItemTypes,
  personName,
  queryIds,
  TestPlan,
  TestPoint,
  TestSuite,
  updateWorkItem,
  workItemUrl,
  writeWikiPage,
} from "../../platform/ado";
import {
  AgentContext,
  htmlToText,
  optionalString,
  requireId,
  requireString,
  ToolArgs,
  ToolContext,
  ToolModule,
  resolvePipeline,
} from "../../assistant/toolkit";
import { resolveWiki } from "../../assistant/tools/wiki";
import { DEFAULT_LAYERS, POOL_TAG, REVIEW_TAG } from "../testpool/testpool";
import type { RoleReport, RoleReportRunner } from "../rolePacks/report";
import { runQualityAnalysis, stewardReportSnapshot } from "./analytics";
import type { QualityCase, QualityFailure, QualityLayer, QualitySnapshot, StewardArtifactHistory } from "./analytics";
import type { QualityLanguage } from "./messages";
import { extractStewardJson } from "./stewardArtifact";
export { extractStewardJson } from "./stewardArtifact";

export { QUALITY_ANALYSIS_FEATURES } from "./analytics";

const MAX_CASES = 500;
const MAX_REVIEW = 100;
const MAX_BUILDS = 30;
const MAX_FAILURE_RUNS = 5;
const MAX_FAILURE_TEST_RUNS = 5;
const MAX_FAILURE_RESULTS = 100;
const MAX_HISTORY_RUNS = 30;
const MAX_ARTIFACT_BYTES = 4 * 1024 * 1024;
const SIGNED_OFF_TAG = "strideai-signed-off";
const SIGN_OFF_WIKI_PATH = "/StrideAI/Quality Sign-offs";
const DEFAULT_PLAN_NAME = "StrideAI Test Pool";

/** Public tool names paired with the pure operation used by the report backend. */
export const QUALITY_ANALYSIS_OPERATIONS: Readonly<Record<string, string>> = {
  get_test_pool: "test-pool",
  get_quality_insights: "quality-insights",
  triage_bugs: "bug-triage",
  pick_regression: "regression-selection",
  create_exploratory_charter: "exploratory-charter",
  get_quality_digest: "quality-digest",
};

export interface LiveQualityTest {
  id: number;
  title: string;
  state?: string;
  url: string;
  layer?: string;
  outcome: string | null;
  tags: string[];
  needsReview: boolean;
  featureKeys: string[];
  linkedItemIds: number[];
}

export interface LiveQualityFeature {
  key: string;
  name: string;
  url: string;
  type: string;
  signedOff: boolean;
  signOffAllowed: boolean;
  layerCounts: Record<string, number>;
  testCases: LiveQualityTest[];
}

export interface LiveTestPool {
  plan: { id: number; name: string; url: string; rootSuiteId?: number } | null;
  layers: QualityLayer[];
  features: LiveQualityFeature[];
  testCases: LiveQualityTest[];
  reviewQueue: LiveQualityTest[];
  notes: string[];
  truncated: boolean;
  noPlan: boolean;
}

export interface LoadTestPoolOptions {
  planId?: number;
  maxCases?: number;
}

interface AdoLink {
  rel: string;
  url: string;
}

function langOf(ctx: AgentContext): QualityLanguage {
  return ctx.uiLanguage === "de" || ctx.uiLanguage === "es" || ctx.uiLanguage === "fr" || ctx.uiLanguage === "tr" ? ctx.uiLanguage : "en";
}

function uiMessage(key: keyof typeof qualityLabels, language: QualityLanguage, values?: Record<string, string | number>): string {
  return t(key, values, language);
}

export const qualityTools: ToolModule = {
  tools: TOOLS,
  writeTools: { review_test_cases: "tests", sign_off_feature: "tests" },
  label,
  run,
};

function label(name: string, args: ToolArgs): string | undefined {
  const language = "en";
  switch (name) {
    case "get_test_pool":
      return uiMessage("toolPool", language);
    case "review_test_cases":
      return uiMessage("toolReview", language, { count: Array.isArray(args.ids) ? args.ids.length : 0 });
    case "sign_off_feature":
      return `${uiMessage("toolSignOff", language)} #${String(args.featureId || "")}`;
    case "get_quality_insights":
      return `${uiMessage("toolInsights", language)} ${String(args.pipeline || "")}`.trim();
    case "triage_bugs":
      return uiMessage("toolBugs", language);
    case "pick_regression":
      return uiMessage("toolRegression", language);
    case "create_exploratory_charter":
      return `${uiMessage("toolCharter", language)} #${String(args.storyId || "")}`;
    case "get_quality_digest":
      return uiMessage("toolDigest", language);
    default:
      return undefined;
  }
}

function run(ctx: ToolContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case "get_test_pool":
      return getTestPool(ctx, args);
    case "review_test_cases":
      return reviewTestCases(ctx, args);
    case "sign_off_feature":
      return signOffFeature(ctx, args);
    case "get_quality_insights":
      return getQualityInsights(ctx, args);
    case "triage_bugs":
      return triageBugs(ctx, args);
    case "pick_regression":
      return pickRegression(ctx, args);
    case "create_exploratory_charter":
      return createExploratoryCharter(ctx, args);
    case "get_quality_digest":
      return getQualityDigest(ctx, args);
    default:
      return Promise.resolve(undefined);
  }
}

function uniqueIds(value: unknown, name: string, limit: number): number[] {
  if (!Array.isArray(value) || !value.length || value.length > limit)
    throw new Error(`${name} must be a non-empty array of at most ${limit} IDs.`);
  const ids = [...new Set(value.map((entry) => requireId(entry)))];
  if (ids.length !== value.length) throw new Error(`${name} must not contain duplicate IDs.`);
  return ids;
}

function positiveInt(value: unknown, fallback: number, min: number, max: number, name: string): number {
  if (value === undefined || value === null) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) throw new Error(`${name} must be an integer from ${min} to ${max}.`);
  return parsed;
}

function tagsOf(value: unknown): string[] {
  return String(value || "")
    .split(";")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function hasTag(tags: readonly string[], tag: string): boolean {
  return tags.some((entry) => entry.toLowerCase() === tag.toLowerCase());
}

function itemId(url: string): number | undefined {
  const id = Number(/\/(\d+)(?:\?.*)?$/.exec(url)?.[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function linksOf(relations: unknown): AdoLink[] {
  return Array.isArray(relations)
    ? relations.filter(
        (entry): entry is AdoLink =>
          !!entry && typeof entry === "object" && typeof (entry as AdoLink).rel === "string" && typeof (entry as AdoLink).url === "string",
      )
    : [];
}

function layerIdFromTags(tags: string[], layers: QualityLayer[]): string | undefined {
  const candidate = tags
    .find((tag) => tag.toLowerCase().startsWith("strideai-"))
    ?.slice("strideai-".length)
    .toLowerCase();
  return candidate && layers.find((layer) => layer.id.toLowerCase() === candidate)?.id;
}

function layerFromSuite(point: TestPoint, suites: TestSuite[], rootSuiteId: number, layers: QualityLayer[]): string | undefined {
  const suiteId = point.testSuite?.id;
  if (!suiteId) return undefined;
  const byId = new Map(suites.map((suite) => [suite.id, suite]));
  let suite = byId.get(suiteId);
  const seen = new Set<number>();
  while (suite && suite.id !== rootSuiteId && !seen.has(suite.id)) {
    seen.add(suite.id);
    if (suite.parentSuite?.id === rootSuiteId) {
      const byName = layers.find((layer) => layer.name.toLowerCase() === suite!.name.toLowerCase());
      if (byName) return byName.id;
      const slug = suite.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      if (layers.some((layer) => layer.id === slug)) return slug;
    }
    suite = suite.parentSuite?.id ? byId.get(suite.parentSuite.id) : undefined;
  }
  return undefined;
}

function planUrl(ctx: AgentContext, planId: number, suiteId?: number): string {
  return `${ctx.project.collectionUri.replace(/\/?$/, "/")}${encodeURIComponent(ctx.project.name)}/_testPlans/execute?planId=${planId}${suiteId ? `&suiteId=${suiteId}` : ""}`;
}

function featureType(type: string): boolean {
  return /feature/i.test(type);
}

function itemFields(item: { fields: Record<string, unknown> }) {
  return item.fields;
}

/**
 * Reads the active steward plan and linked Test Case work items without changing Azure DevOps.
 * The case, point, and work-item limits are explicit; omissions are returned in notes/truncated.
 */
export async function loadTestPool(ctx: AgentContext, options: LoadTestPoolOptions = {}): Promise<LiveTestPool> {
  const project = ctx.project;
  let layers: QualityLayer[] = DEFAULT_LAYERS.map(({ id, name }) => ({ id, name }));
  const maxCases = options.maxCases === undefined ? MAX_CASES : positiveInt(options.maxCases, MAX_CASES, 1, MAX_CASES, "maxCases");
  const activePlans = await listTestPlans(project, true);
  let plan: TestPlan | undefined;
  if (options.planId) {
    plan = activePlans.find((candidate) => candidate.id === options.planId) || (await getTestPlan(project, options.planId));
  } else {
    plan = activePlans.find((candidate) => candidate.name.toLowerCase() === DEFAULT_PLAN_NAME.toLowerCase());
  }
  let reviewIds = await queryIds(
    project,
    `SELECT TOP ${MAX_REVIEW + 1} [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] = 'Test Case' AND [System.Tags] CONTAINS '${REVIEW_TAG}' ORDER BY [System.ChangedDate] DESC`,
    MAX_REVIEW + 1,
  );
  const reviewTruncated = reviewIds.length > MAX_REVIEW;
  reviewIds = reviewIds.slice(0, MAX_REVIEW);
  if (!plan) {
    const reviewItems = await getWorkItemsMany(project, reviewIds, [
      "System.Id",
      "System.Title",
      "System.State",
      "System.WorkItemType",
      "System.Tags",
    ]);
    const reviewQueue = reviewItems.map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || `Test Case #${item.id}`),
      state: String(item.fields["System.State"] || ""),
      url: workItemUrl(project, item.id),
      tags: tagsOf(item.fields["System.Tags"]),
      needsReview: true,
      layer: layerIdFromTags(tagsOf(item.fields["System.Tags"]), layers),
      outcome: null,
      featureKeys: [],
      linkedItemIds: [],
    }));
    return {
      plan: null,
      layers,
      features: [],
      testCases: [],
      reviewQueue,
      notes: activePlans.length
        ? [
            `No active plan named "${DEFAULT_PLAN_NAME}" was selected. Specify planId; available active plans: ${activePlans
              .slice(0, 20)
              .map((entry) => `${entry.name} (#${entry.id})`)
              .join(", ")}.`,
          ]
        : ["No active test plan was returned by Azure DevOps."],
      truncated: reviewTruncated || activePlans.length > 20,
      noPlan: true,
    };
  }

  const fullPlan = plan.rootSuite?.id ? plan : await getTestPlan(project, plan.id);
  const rootSuiteId = fullPlan.rootSuite?.id;
  if (!rootSuiteId) throw new Error(`Test plan "${plan.name}" (#${plan.id}) has no root suite.`);
  const suites = await listTestSuites(project, plan.id);
  const layerSuites = suites.filter((suite) => suite.parentSuite?.id === rootSuiteId).slice(0, 20);
  if (layerSuites.length) {
    layers = layerSuites.map((suite) => {
      const standard = DEFAULT_LAYERS.find((layer) => layer.name.toLowerCase() === suite.name.toLowerCase());
      const id =
        standard?.id ||
        suite.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 30);
      return { id: id || `layer-${suite.id}`, name: suite.name };
    });
  }
  const rawPoints = await listTestPoints(project, plan.id, rootSuiteId, true);
  const points = rawPoints.slice(0, maxCases * 4);
  const suiteCaseIds = points.map((point) => point.testCaseReference?.id).filter((value): value is number => !!value);
  const taggedIds = await queryIds(
    project,
    `SELECT TOP ${maxCases + 1} [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] = 'Test Case' AND [System.Tags] CONTAINS '${POOL_TAG}' ORDER BY [System.ChangedDate] DESC`,
    maxCases + 1,
  );
  const sourceIds = [...new Set([...reviewIds, ...suiteCaseIds, ...taggedIds])];
  const truncatedByCaseInputs =
    rawPoints.length > points.length ||
    sourceIds.length > maxCases ||
    taggedIds.length > maxCases ||
    reviewTruncated ||
    suites.filter((suite) => suite.parentSuite?.id === rootSuiteId).length > 20;
  const caseIds = sourceIds.slice(0, maxCases);
  const caseItems = await getWorkItemsWithRelations(project, caseIds);
  const missingCaseIds = caseIds.filter((id) => !caseItems.some((item) => item.id === id));
  const pointByCase = new Map<number, TestPoint[]>();
  for (const point of points) {
    const caseId = point.testCaseReference?.id;
    if (!caseId) continue;
    pointByCase.set(caseId, [...(pointByCase.get(caseId) || []), point]);
  }
  const linkedByCase = new Map<number, number[]>();
  const linkedIds = new Set<number>();
  for (const test of caseItems) {
    const linked = linksOf(test.relations)
      .filter((relation) => /testedby|hierarchy-reverse/i.test(relation.rel))
      .map((relation) => itemId(relation.url))
      .filter((value): value is number => !!value);
    linkedByCase.set(test.id, [...new Set(linked)]);
    for (const linkedId of linked) linkedIds.add(linkedId);
  }
  const linkedItemIds = [...linkedIds];
  const linkedItems = await getWorkItemsWithRelations(project, linkedItemIds.slice(0, maxCases));
  const linkedById = new Map(linkedItems.map((item) => [item.id, item]));
  const parentIds = new Set<number>();
  for (const item of linkedItems) {
    for (const relation of linksOf(item.relations)) {
      if (!/hierarchy-reverse/i.test(relation.rel)) continue;
      const parentId = itemId(relation.url);
      if (parentId) parentIds.add(parentId);
    }
  }
  const truncated = truncatedByCaseInputs || linkedItemIds.length > maxCases || parentIds.size > maxCases;
  const parentItems = await getWorkItemsWithRelations(project, [...parentIds].slice(0, maxCases));
  const parentById = new Map(parentItems.map((item) => [item.id, item]));
  const features = new Map<string, LiveQualityFeature>();
  const testCases: LiveQualityTest[] = [];
  for (const test of caseItems) {
    const fields = itemFields(test);
    const tags = tagsOf(fields["System.Tags"]);
    const pointsForCase = pointByCase.get(test.id) || [];
    const outcomeValues = [
      ...new Set(
        pointsForCase
          .map((point) => point.results?.outcome)
          .filter((value): value is string => !!value && !/^(?:none|unspecified)$/i.test(value)),
      ),
    ];
    const outcome = outcomeValues.length === 0 ? null : outcomeValues.length === 1 ? outcomeValues[0] : "mixed";
    const layer =
      layerIdFromTags(tags, layers) || pointsForCase.map((point) => layerFromSuite(point, suites, rootSuiteId, layers)).find(Boolean);
    const linkedItemIds = linkedByCase.get(test.id) || [];
    const featureKeys: string[] = [];
    for (const linkedId of linkedItemIds) {
      const linked = linkedById.get(linkedId);
      if (!linked) continue;
      const linkedType = String(linked.fields["System.WorkItemType"] || "");
      let feature = featureType(linkedType) ? linked : undefined;
      if (!feature) {
        const parentId = linksOf(linked.relations)
          .filter((relation) => /hierarchy-reverse/i.test(relation.rel))
          .map((relation) => itemId(relation.url))
          .find((value): value is number => !!value);
        const parent = parentId ? parentById.get(parentId) : undefined;
        if (parent && featureType(String(parent.fields["System.WorkItemType"] || ""))) feature = parent;
      }
      const key = feature ? String(feature.id) : String(linked.id);
      const featureName = feature
        ? String(feature.fields["System.Title"] || `Feature #${feature.id}`)
        : `${linkedType || "Work item"} #${linked.id}: ${String(linked.fields["System.Title"] || "")}`;
      const featureTags = tagsOf((feature || linked).fields["System.Tags"]);
      const featureEntry =
        features.get(key) ||
        ({
          key,
          name: featureName,
          url: workItemUrl(project, feature?.id || linked.id),
          type: String((feature || linked).fields["System.WorkItemType"] || ""),
          signedOff: hasTag(featureTags, SIGNED_OFF_TAG),
          signOffAllowed: !!feature && featureType(String(feature.fields["System.WorkItemType"] || "")),
          layerCounts: {},
          testCases: [],
        } satisfies LiveQualityFeature);
      if (layer && !featureKeys.includes(key) && !featureEntry.testCases.some((entry) => entry.id === test.id))
        featureEntry.layerCounts[layer] = (featureEntry.layerCounts[layer] || 0) + 1;
      featureKeys.push(key);
      features.set(key, featureEntry);
    }
    const liveCase: LiveQualityTest = {
      id: test.id,
      title: String(fields["System.Title"] || `Test Case #${test.id}`),
      state: String(fields["System.State"] || ""),
      url: workItemUrl(project, test.id),
      layer,
      outcome,
      tags,
      needsReview: hasTag(tags, REVIEW_TAG),
      featureKeys: [...new Set(featureKeys)],
      linkedItemIds,
    };
    testCases.push(liveCase);
    for (const key of liveCase.featureKeys) {
      const feature = features.get(key);
      if (feature && !feature.testCases.some((entry) => entry.id === liveCase.id)) feature.testCases.push(liveCase);
    }
  }
  const reviewQueue = testCases.filter((test) => test.needsReview);
  const casesWithoutLinks = testCases.filter((test) => !test.featureKeys.length).length;
  const notes: string[] = [];
  if (missingCaseIds.length) notes.push(`${missingCaseIds.length} test case ID(s) from plan points or tags could not be read.`);
  if (casesWithoutLinks)
    notes.push(`${casesWithoutLinks} test case(s) have no readable feature or requirement link and are not counted in feature coverage.`);
  if (rawPoints.length > points.length) notes.push(`Only the first ${points.length} plan points were used.`);
  if (truncated) notes.push(`Data was bounded at ${maxCases} distinct test cases; counts may be incomplete.`);
  return {
    plan: { id: plan.id, name: plan.name, url: planUrl(ctx, plan.id), rootSuiteId },
    layers,
    features: [...features.values()].map(({ testCases: cases, ...feature }) => ({ ...feature, testCases: cases })),
    testCases,
    reviewQueue: reviewQueue.slice(0, MAX_REVIEW),
    notes,
    truncated,
    noPlan: false,
  };
}

function snapshotFromLivePool(pool: LiveTestPool): QualitySnapshot | undefined {
  if (!pool.plan) return undefined;
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    planId: pool.plan.id,
    planName: pool.plan.name,
    planUrl: pool.plan.url,
    layers: pool.layers,
    features: pool.features.map((feature) => ({
      key: feature.key,
      name: feature.name,
      url: feature.url,
      layerCounts: feature.layerCounts,
      signedOff: feature.signedOff,
      signOffAllowed: feature.signOffAllowed,
    })),
    reviewCount: pool.reviewQueue.length,
    signedOffCount: pool.features.filter((feature) => feature.signOffAllowed && feature.signedOff).length,
  };
}

async function report(
  ctx: ToolContext,
  toolName: keyof typeof QUALITY_ANALYSIS_OPERATIONS,
  input: Record<string, unknown>,
): Promise<RoleReport> {
  const operation = QUALITY_ANALYSIS_OPERATIONS[toolName];
  const feature = QUALITY_TOOL_FEATURES[toolName];
  const local = () => runQualityAnalysis(operation, input);
  const runner = (ctx as ToolContext & { roleReport?: RoleReportRunner }).roleReport;
  return runner ? runner(feature, operation, input, local) : local();
}

async function getTestPool(ctx: ToolContext, args: ToolArgs): Promise<RoleReport> {
  const planId = args.planId === undefined ? undefined : requireId(args.planId);
  const pool = await loadTestPool(ctx, { planId });
  let stewardSnapshot: QualitySnapshot | undefined;
  let historyTruncated = false;
  const notes = [...pool.notes];
  const stewardPipeline = optionalString(args.stewardPipeline);
  if (stewardPipeline) {
    const definition = await resolvePipeline(ctx.project, stewardPipeline);
    const historyRuns = positiveInt(args.historyRuns, 5, 1, 10, "historyRuns");
    const history = await readStewardArtifactHistory(ctx, definition.id, { runs: historyRuns });
    stewardSnapshot = history.snapshots[history.snapshots.length - 1];
    historyTruncated = history.truncated;
    if (!history.artifactsFound)
      notes.push(`No StrideAITestPlan steward artifact was found in the ${history.runsRead} inspected run(s) of ${definition.name}.`);
    else if (history.artifactsFound < history.runsRead)
      notes.push(`Only ${history.artifactsFound} of ${history.runsRead} inspected run(s) contained a steward artifact.`);
  }
  const data = {
    language: langOf(ctx),
    noPlan: pool.noPlan,
    plan: pool.plan,
    layers: pool.layers,
    features: pool.features.map((feature) => ({
      key: feature.key,
      name: feature.name,
      url: feature.url,
      layerCounts: feature.layerCounts,
      signedOff: feature.signedOff,
      signOffAllowed: feature.signOffAllowed,
    })),
    testCases: pool.testCases,
    reviewQueue: pool.reviewQueue,
    stewardSnapshot,
    notes,
    truncated: pool.truncated || historyTruncated,
  };
  return report(ctx, "get_test_pool", data);
}

function rawIds(args: ToolArgs): number[] {
  return uniqueIds(args.ids, "ids", MAX_REVIEW);
}

async function reviewTestCases(ctx: ToolContext, args: ToolArgs) {
  const ids = rawIds(args);
  const items = await getWorkItemsMany(ctx.project, ids, [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.Tags",
  ]);
  const byId = new Map(items.map((item) => [item.id, item]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) throw new Error(`Cannot approve missing or unreadable test case(s): ${missing.map((id) => `#${id}`).join(", ")}.`);
  const invalid = ids.filter((id) => {
    const item = byId.get(id)!;
    return (
      String(item.fields["System.WorkItemType"] || "").toLowerCase() !== "test case" ||
      !hasTag(tagsOf(item.fields["System.Tags"]), REVIEW_TAG)
    );
  });
  if (invalid.length)
    throw new Error(`Only Test Case work items still tagged ${REVIEW_TAG} can be approved: ${invalid.map((id) => `#${id}`).join(", ")}.`);
  const caseType = (await listWorkItemTypes(ctx.project)).find((type) => type.name.toLowerCase() === "test case");
  const readyState = caseType?.states?.find((state) => state.name.trim().toLowerCase() === "ready")?.name;
  if (!readyState) throw new Error("This project's Test Case work item type has no allowed state named Ready; no cases were changed.");
  const succeeded: number[] = [];
  const failed: { id: number; error: string }[] = [];
  for (const id of ids) {
    const item = byId.get(id)!;
    const tags = tagsOf(item.fields["System.Tags"]).filter((tag) => tag.toLowerCase() !== REVIEW_TAG);
    try {
      await updateWorkItem(ctx.project, id, { "System.Tags": tags.join("; "), "System.State": readyState });
      succeeded.push(id);
    } catch (error) {
      failed.push({ id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  if (failed.length)
    throw new Error(
      `Test-case review partially completed. Approved #${succeeded.join(", #") || "none"}; failed ${failed.map((entry) => `#${entry.id}: ${entry.error}`).join("; ")}.`,
    );
  return { ok: true, decision: "approve", state: readyState, updatedIds: succeeded, removedTag: REVIEW_TAG };
}

async function signOffFeature(ctx: ToolContext, args: ToolArgs) {
  const featureId = requireId(args.featureId);
  const planId = args.planId === undefined ? undefined : requireId(args.planId);
  const item = await getWorkItem(ctx.project, featureId);
  const type = String(item.fields["System.WorkItemType"] || "");
  if (!featureType(type)) throw new Error(`#${featureId} is a ${type || "work item"}, not a Feature; no sign-off was recorded.`);
  const pool = await loadTestPool(ctx, { planId });
  const feature = pool.features.find((entry) => entry.key === String(featureId));
  if (!feature) throw new Error(`No live Test Plan cases linked to feature #${featureId}; sign-off requires actual cases.`);
  const cases = [...feature.testCases].sort((a, b) => a.id - b.id);
  if (!cases.length) throw new Error(`Feature #${featureId} has no actual test cases; no sign-off was recorded.`);
  const unreviewed = cases.filter((test) => test.needsReview);
  if (unreviewed.length)
    throw new Error(`Feature #${featureId} still has cases needing review: ${unreviewed.map((test) => `#${test.id}`).join(", ")}.`);
  const who = ctx.userName.trim() || ctx.userId.trim();
  if (!who) throw new Error("Azure DevOps did not provide the signing-in user's identity; no sign-off was recorded.");
  const signedAt = new Date().toISOString();
  const caseList = cases.map((test) => ({
    id: test.id,
    title: test.title,
    url: test.url,
    layer: test.layer || null,
    outcome: test.outcome,
  }));
  const tags = tagsOf(item.fields["System.Tags"]);
  const audit = [
    `## Feature sign-off: #${featureId} ${String(item.fields["System.Title"] || "")}`,
    "",
    `- Signed by: ${who}`,
    `- Signed at: ${signedAt}`,
    `- Test plan: ${pool.plan?.name || "unknown"}${pool.plan ? ` (#${pool.plan.id})` : ""}`,
    `- Feature tag: \`${SIGNED_OFF_TAG}\``,
    "- This historical record logs the approved request. The current feature tag determines active sign-off, including after Undo.",
    "",
    "| Test case | Layer | Last recorded outcome |",
    "|---|---|---|",
    ...caseList.map((test) => `| [#${test.id} ${test.title}](${test.url}) | ${test.layer || "unknown"} | ${test.outcome || "unknown"} |`),
    "",
    `<!-- strideai-quality-signoff-v1 ${JSON.stringify({ featureId, signedAt, signedBy: who, testPlanId: pool.plan?.id, cases: caseList })} -->`,
  ].join("\n");
  let saved: { path: string; remoteUrl?: string; created: boolean };
  try {
    const wiki = await resolveWiki(ctx, undefined, true);
    saved = await writeWikiPage(
      ctx.project,
      wiki,
      SIGN_OFF_WIKI_PATH,
      (current) => `${current?.trimEnd() || "# Quality sign-offs"}\n\n${audit}\n`,
    );
  } catch (error) {
    throw new Error(
      `The wiki audit could not be written; no feature tag was changed. ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  if (!hasTag(tags, SIGNED_OFF_TAG)) {
    try {
      await updateWorkItem(ctx.project, featureId, { "System.Tags": [...tags, SIGNED_OFF_TAG].join("; ") });
    } catch (error) {
      throw new Error(
        `The approved request was audited, but the live feature tag update could not be confirmed. Inspect #${featureId} before retrying. ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }
  return {
    ok: true,
    featureId,
    featureTag: SIGNED_OFF_TAG,
    signedAt,
    signedBy: who,
    testPlanId: pool.plan?.id,
    cases: caseList,
    audit: { path: saved.path, url: saved.remoteUrl, created: saved.created },
    note: "The wiki audit is historical and is not removed if the live feature tag is later undone.",
  };
}

function urlForPullRequest(project: AdoProject, repositoryName: string | undefined, id: number): string | undefined {
  return repositoryName
    ? `${project.collectionUri.replace(/\/?$/, "/")}${encodeURIComponent(project.name)}/_git/${encodeURIComponent(repositoryName)}/pullrequest/${id}`
    : undefined;
}

async function flakyEvidence(
  ctx: ToolContext,
  pipeline: string,
  branch: string | undefined,
  runs: number,
): Promise<Record<string, unknown> | null> {
  const raw = await ctx.runTool("find_flaky_tests", { pipeline, branch, runs });
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    throw new Error(`find_flaky_tests returned invalid JSON: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("find_flaky_tests returned an invalid result.");
  const result = value as Record<string, unknown>;
  if (result.error) throw new Error(`find_flaky_tests failed: ${String(result.error)}`);
  if (result.note && !Array.isArray(result.flakyCandidates)) return null;
  return result;
}

interface PipelineQualityEvidence {
  pipeline: string;
  pipelineUrl?: string;
  failures: QualityFailure[];
  flaky: Record<string, unknown> | null;
  lastGreenUrl?: string;
  truncated: boolean;
  builds: Build[];
}

async function pipelineEvidence(ctx: ToolContext, args: ToolArgs, options: { loadFlaky: boolean }): Promise<PipelineQualityEvidence> {
  const pipelineName = requireString(args.pipeline, "pipeline");
  const found = await resolvePipeline(ctx.project, pipelineName);
  const count = positiveInt(args.runs, 15, 5, MAX_BUILDS, "runs");
  const branch = optionalString(args.branch);
  const builds = (await listBuilds(ctx.project, { definitionIds: [found.id], branch, completed: true, top: count })).filter(
    (build) => build.status === "completed",
  );
  const definition = await getBuildDefinition(ctx.project, found.id);
  const failedBuilds = builds
    .filter((build) => build.result === "failed" || build.result === "partiallySucceeded")
    .slice(0, MAX_FAILURE_RUNS);
  const failureDetails = await Promise.all(
    failedBuilds.map(async (build) => {
      const afterIndex = builds.findIndex((entry) => entry.id === build.id);
      const lastGreen = builds.slice(afterIndex + 1).find((entry) => entry.result === "succeeded");
      const changes = lastGreen ? await getChangesBetweenBuilds(ctx.project, lastGreen.id, build.id) : [];
      const repoName = definition.repository?.name || build.repository?.name;
      const commits = changes.map((change) => ({
        id: change.id,
        message: change.message?.split(/\r?\n/)[0],
        url: repoName
          ? `${ctx.project.collectionUri.replace(/\/?$/, "/")}${encodeURIComponent(ctx.project.name)}/_git/${encodeURIComponent(repoName)}/commit/${encodeURIComponent(change.id)}`
          : undefined,
      }));
      const prIds = [
        ...new Set(
          changes
            .map((change) => /Merged PR\s+(\d+)/i.exec(change.message || "")?.[1])
            .filter(Boolean)
            .map(Number),
        ),
      ].slice(0, 20);
      const pullRequests = prIds.map((id) => ({ id, url: urlForPullRequest(ctx.project, repoName, id) }));
      const testRuns = await listTestRunsForBuild(ctx.project, build.id);
      const selectedRuns = testRuns.slice(0, MAX_FAILURE_TEST_RUNS);
      const resultsByRun = await Promise.all(
        selectedRuns.map(async (testRun) => ({
          testRun,
          results: await listTestRunResults(ctx.project, testRun.id, "Failed,Aborted,Timeout,Error", MAX_FAILURE_RESULTS),
        })),
      );
      const failures = resultsByRun.flatMap(({ results }) =>
        results.map((result) => ({
          test: result.automatedTestName || result.testCaseTitle || "Unnamed test",
          message: result.errorMessage?.slice(0, 1500),
          stack: result.stackTrace?.split(/\r?\n/).slice(0, 12).join("\n"),
          runId: build.id,
          runNumber: build.buildNumber,
          runUrl: buildUrl(ctx.project, build),
          commits,
          pullRequests,
        })),
      );
      return {
        build,
        lastGreen,
        failures,
        testRunsTruncated: testRuns.length > selectedRuns.length,
        resultsTruncated: resultsByRun.some((entry) => entry.results.length >= MAX_FAILURE_RESULTS),
      };
    }),
  );
  const latestGreen = failureDetails.find((entry) => entry.lastGreen)?.lastGreen;
  let flaky: Record<string, unknown> | null = null;
  if (options.loadFlaky) flaky = await flakyEvidence(ctx, pipelineName, branch, count);
  const truncated =
    flaky?.complete === false ||
    builds.length >= count ||
    (failedBuilds.length > 0 &&
      builds.filter((build) => build.result === "failed" || build.result === "partiallySucceeded").length > MAX_FAILURE_RUNS) ||
    failureDetails.some((entry) => entry.testRunsTruncated || entry.resultsTruncated);
  return {
    pipeline: found.name,
    pipelineUrl: builds[0] ? buildUrl(ctx.project, builds[0]) : undefined,
    failures: failureDetails.flatMap((entry) => entry.failures).slice(0, MAX_FAILURE_RUNS * MAX_FAILURE_TEST_RUNS * MAX_FAILURE_RESULTS),
    flaky,
    lastGreenUrl: latestGreen ? buildUrl(ctx.project, latestGreen) : undefined,
    truncated,
    builds,
  };
}

async function getQualityInsights(ctx: ToolContext, args: ToolArgs): Promise<RoleReport> {
  const evidence = await pipelineEvidence(ctx, args, { loadFlaky: true });
  return report(ctx, "get_quality_insights", {
    language: langOf(ctx),
    pipeline: evidence.pipeline,
    pipelineUrl: evidence.pipelineUrl,
    lastGreenUrl: evidence.lastGreenUrl,
    failures: evidence.failures,
    flaky: evidence.flaky,
    truncated: evidence.truncated,
  });
}

function bugData(ctx: AgentContext, item: { id: number; fields: Record<string, unknown> }) {
  const assigned = item.fields["System.AssignedTo"];
  const assignedToId =
    assigned && typeof assigned === "object"
      ? String((assigned as { uniqueName?: string; id?: string }).uniqueName || (assigned as { id?: string }).id || "")
      : "";
  return {
    id: item.id,
    title: String(item.fields["System.Title"] || `Bug #${item.id}`),
    url: workItemUrl(ctx.project, item.id),
    description: htmlToText(item.fields["System.Description"], 3000),
    reproSteps: htmlToText(item.fields["Microsoft.VSTS.TCM.ReproSteps"], 3000),
    actual: "",
    expected: "",
    state: String(item.fields["System.State"] || ""),
    severity: String(item.fields["Microsoft.VSTS.Common.Severity"] || ""),
    assignedTo: personName(assigned),
    assignedToId: assignedToId || undefined,
    areaPath: String(item.fields["System.AreaPath"] || ""),
    tags: tagsOf(item.fields["System.Tags"]),
  };
}

async function triageBugs(ctx: ToolContext, args: ToolArgs): Promise<RoleReport> {
  const days = positiveInt(args.days, 14, 1, 90, "days");
  const limit = positiveInt(args.limit, 30, 1, 100, "limit");
  const recentIds = await queryIds(
    ctx.project,
    `SELECT TOP ${limit + 1} [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] = 'Bug' AND [System.CreatedDate] >= @Today - ${days} ORDER BY [System.CreatedDate] DESC`,
    limit + 1,
  );
  const historyIds = await queryIds(
    ctx.project,
    `SELECT TOP 101 [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] = 'Bug' ORDER BY [System.ChangedDate] DESC`,
    101,
  );
  const selectedRecent = recentIds.slice(0, limit);
  const fields = [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.Description",
    "System.CreatedDate",
    "System.AssignedTo",
    "System.AreaPath",
    "System.Tags",
    "Microsoft.VSTS.Common.Severity",
    "Microsoft.VSTS.TCM.ReproSteps",
  ];
  const [bugs, history] = await Promise.all([
    getWorkItemsMany(ctx.project, selectedRecent, fields),
    getWorkItemsMany(
      ctx.project,
      historyIds.slice(0, 100).filter((id) => !selectedRecent.includes(id)),
      fields,
    ),
  ]);
  const seen = new Set([...bugs, ...history].map((item) => item.id));
  const missingRecent = selectedRecent.filter((id) => !seen.has(id));
  const bugTypeFields = bugs.length ? await getWorkItemTypeFields(ctx.project, "Bug") : [];
  const severityField = bugTypeFields.find((field) => field.referenceName.toLowerCase() === "microsoft.vsts.common.severity");
  return report(ctx, "triage_bugs", {
    language: langOf(ctx),
    bugs: bugs.map((item) => bugData(ctx, item)),
    historyBugs: history.map((item) => bugData(ctx, item)),
    allowedSeverityValues: severityField?.allowedValues || [],
    truncated: recentIds.length > limit || historyIds.length > 100 || missingRecent.length > 0,
  });
}

function matchFailureRate(test: LiveQualityTest, flaky: Record<string, unknown> | null): number | undefined {
  if (!flaky || !Array.isArray(flaky.flakyCandidates)) return undefined;
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const matched = (flaky.flakyCandidates as Record<string, unknown>[]).find((entry) => {
    const name = typeof entry.test === "string" ? normalize(entry.test) : "";
    return name && (name === normalize(test.title) || name.includes(normalize(test.title)) || normalize(test.title).includes(name));
  });
  return typeof matched?.failureRatePercent === "number" ? matched.failureRatePercent : undefined;
}

function chosenPlan(plans: TestPlan[], planId?: number): TestPlan | undefined {
  if (planId) return plans.find((plan) => plan.id === planId);
  return plans.find((plan) => plan.name.toLowerCase() === DEFAULT_PLAN_NAME.toLowerCase());
}

async function pickRegression(ctx: ToolContext, args: ToolArgs): Promise<RoleReport> {
  const planId = args.planId === undefined ? undefined : requireId(args.planId);
  let plan: TestPlan | undefined;
  if (planId) plan = await getTestPlan(ctx.project, planId);
  else plan = chosenPlan(await listTestPlans(ctx.project, true));
  if (!plan) throw new Error(`No "${DEFAULT_PLAN_NAME}" test plan is available. Specify planId for the approved suite proposal.`);
  const maxTests = positiveInt(args.maxTests, 50, 1, 150, "maxTests");
  let changedIds = args.workItemIds === undefined ? [] : uniqueIds(args.workItemIds, "workItemIds", 100);
  const pipelineName = optionalString(args.pipeline);
  let evidence: PipelineQualityEvidence | undefined;
  if (!changedIds.length) {
    if (!pipelineName) throw new Error("Provide workItemIds or a pipeline whose recent runs define the release changes.");
    evidence = await pipelineEvidence(ctx, { ...args, pipeline: pipelineName }, { loadFlaky: true });
    const completed = evidence.builds.filter((build) => build.status === "completed");
    if (completed.length >= 2) changedIds = await getWorkItemIdsBetweenBuilds(ctx.project, completed[1].id, completed[0].id);
  }
  const changedItems = await getWorkItemsMany(ctx.project, changedIds.slice(0, 100), [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
  ]);
  const pool = await loadTestPool(ctx, { planId: plan.id, maxCases: MAX_CASES });
  if (!evidence && pipelineName) evidence = await pipelineEvidence(ctx, { ...args, pipeline: pipelineName }, { loadFlaky: true });
  const flaky = evidence?.flaky || null;
  const changedSet = new Set(changedItems.map((item) => item.id));
  const tests: QualityCase[] = pool.testCases.map((test) => ({
    id: test.id,
    title: test.title,
    url: test.url,
    layer: test.layer,
    outcome: test.outcome,
    failureRatePercent: matchFailureRate(test, flaky),
    linkedItemIds: test.linkedItemIds,
    tags: test.tags,
  }));
  const usedChangedIds = new Set(tests.flatMap((test) => test.linkedItemIds || []).filter((id) => changedSet.has(id)));
  const input = {
    language: langOf(ctx),
    plan: { id: plan.id, name: plan.name, url: planUrl(ctx, plan.id) },
    changedItems: changedItems.map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || `#${item.id}`),
      url: workItemUrl(ctx.project, item.id),
    })),
    tests,
    maxTests,
    suiteName: `Proposed regression ${new Date().toISOString().slice(0, 10)}`,
    truncated: pool.truncated || changedIds.length > 100 || changedItems.length < changedIds.length || tests.length > maxTests,
  };
  const result = await report(ctx, "pick_regression", input);
  if (!changedItems.length && !usedChangedIds.size) {
    result.findings.unshift({
      tone: "warning",
      text: "No changed work items were returned for this release range; impact links are unknown and no tests can be judged safe to omit.",
    });
  }
  return result;
}

async function createExploratoryCharter(ctx: ToolContext, args: ToolArgs): Promise<RoleReport> {
  const storyId = requireId(args.storyId);
  const item = await getWorkItem(ctx.project, storyId);
  const fields = item.fields;
  const areas = Array.isArray(args.areas) ? args.areas.map((value) => requireString(value, "area")) : [];
  const risks = Array.isArray(args.risks) ? args.risks.map((value) => requireString(value, "risk")) : [];
  const input = {
    language: langOf(ctx),
    story: {
      id: item.id,
      title: String(fields["System.Title"] || `Work item #${item.id}`),
      description: htmlToText(fields["System.Description"], 6000),
      criteria: htmlToText(fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 6000),
      url: workItemUrl(ctx.project, item.id),
    },
    timeboxMinutes: args.timeboxMinutes,
    areas,
    risks,
    wikiPath: optionalString(args.wikiPath),
  };
  return report(ctx, "create_exploratory_charter", input);
}

function snapshotForReport(report: unknown, sourceUrl: string): QualitySnapshot {
  return stewardReportSnapshot(report, sourceUrl);
}

/** Reads up to 30 recent runs of a pipeline and validates actual StrideAITestPlan/strideai-testplan.json snapshots. */
export async function readStewardArtifactHistory(
  ctx: AgentContext,
  definitionId: number,
  options: { runs?: number } = {},
): Promise<StewardArtifactHistory> {
  const id = requireId(definitionId);
  const runs = positiveInt(options.runs, 10, 1, MAX_HISTORY_RUNS, "runs");
  const builds = await listBuilds(ctx.project, { definitionIds: [id], completed: true, top: runs });
  const selected = builds.filter((build) => build.status === "completed").slice(0, runs);
  const snapshots: QualitySnapshot[] = [];
  let artifactsFound = 0;
  for (const build of selected) {
    const artifacts = await listBuildArtifacts(ctx.project, build.id);
    const artifact = artifacts.find((entry) => entry.name === "StrideAITestPlan");
    if (!artifact) continue;
    artifactsFound++;
    const bytes = await downloadBuildArtifact(ctx.project, artifact, MAX_ARTIFACT_BYTES);
    const raw = await extractStewardJson(bytes);
    if (raw === undefined) throw new Error(`Run #${build.id} publishes StrideAITestPlan but contains no strideai-testplan.json.`);
    const snapshot = snapshotForReport(raw, buildUrl(ctx.project, build));
    snapshots.push(snapshot);
  }
  snapshots.sort((a, b) => a.generatedAt.localeCompare(b.generatedAt));
  return {
    snapshots,
    runsRead: selected.length,
    artifactsFound,
    truncated: selected.length >= runs,
  };
}

async function getQualityDigest(ctx: ToolContext, args: ToolArgs): Promise<RoleReport> {
  const planId = args.planId === undefined ? undefined : requireId(args.planId);
  const pool = await loadTestPool(ctx, { planId });
  const current = snapshotFromLivePool(pool);
  const historyRuns = positiveInt(args.historyRuns, 10, 1, MAX_HISTORY_RUNS, "historyRuns");
  let history: StewardArtifactHistory = { snapshots: [], runsRead: 0, artifactsFound: 0, truncated: false };
  const stewardPipeline = optionalString(args.stewardPipeline);
  if (stewardPipeline) {
    const definition = await resolvePipeline(ctx.project, stewardPipeline);
    history = await readStewardArtifactHistory(ctx, definition.id, { runs: historyRuns });
  }
  let pipeline: PipelineQualityEvidence | undefined;
  if (optionalString(args.pipeline)) pipeline = await pipelineEvidence(ctx, args, { loadFlaky: true });
  return report(ctx, "get_quality_digest", {
    language: langOf(ctx),
    current: current || null,
    history: history.snapshots,
    historyMeta: { runsRead: history.runsRead, artifactsFound: history.artifactsFound, truncated: history.truncated },
    failures: pipeline ? pipeline.failures : undefined,
    flaky: pipeline ? pipeline.flaky : undefined,
    pipeline: pipeline?.pipeline,
    pipelineUrl: pipeline?.pipelineUrl,
    notes: [
      ...pool.notes,
      ...(stewardPipeline && history.artifactsFound < history.runsRead
        ? [`${history.artifactsFound} of ${history.runsRead} inspected runs contained a steward artifact.`]
        : stewardPipeline && !history.artifactsFound
          ? [`No StrideAITestPlan steward artifact was found in the ${history.runsRead} inspected run(s).`]
          : []),
    ],
    truncated: pool.truncated || history.truncated || pipeline?.truncated || false,
  });
}
