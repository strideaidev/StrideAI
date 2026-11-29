import { DELIVERY_TOOL_FEATURES, DEFINITIONS } from "./definitions";
export { DELIVERY_TOOL_FEATURES } from "./definitions";
import {
  getFieldDefinitions,
  getPullRequest,
  getPullRequestWorkItemIds,
  getTeamAreas,
  getWorkItem,
  getWorkItemsMany,
  listBuilds,
  listPullRequests,
  listTestPlans,
  listTestPoints,
  listTestRunsForBuild,
  listTestSuites,
  personName,
  pullRequestUrl,
  queryByWiql,
  teamAreaClause,
  workItemUrl,
} from "../../platform/ado";
import { findTeam, htmlToText, NON_PLANNING_TYPES, optionalString, resolveSprint, stateCategories } from "../../assistant/toolkit";
import type { AgentContext, ToolArgs, ToolContext, ToolModule } from "../../assistant/toolkit";
import { isRoleReport } from "../rolePacks/report";
import type { RoleReport, RoleReportRunner } from "../rolePacks/report";
import { DEFAULT_LAYERS } from "../testpool/testpool";
import { classifyLink } from "../impact/impact";
import { DELIVERY_MESSAGES } from "./messages";
import { DELIVERY_ANALYSIS_FEATURES, runDeliveryAnalysis } from "./analytics";

const MAX_SPRINT_ITEMS = 600;
const MAX_MANUAL_IDS = 80;
const MAX_FEATURE_IDS = 80;
const MAX_TEST_PLANS = 5;
const MAX_TEST_SUITES = 300;
const MAX_RELEVANT_SUITES = 60;
const MAX_POINTS_PER_SUITE = 500;
const MAX_PR_LINKS = 30;

type DeliveryContext = ToolContext & { roleReport?: RoleReportRunner };
type ItemRecord = Awaited<ReturnType<typeof getWorkItemsMany>>[number];

function stringArg(value: unknown, name: string, maximum = 200): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || value.trim().length > maximum) throw new Error(`${name} must be text of at most ${maximum} characters.`);
  return value.trim() || undefined;
}

function idsArg(value: unknown, name: string, maximum: number, required = false): number[] {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || value.length > maximum || (required && !value.length))
    throw new Error(`${name} must be an array${required ? " with at least one" : ""} of at most ${maximum} positive integer IDs.`);
  const ids = value.map((entry) => {
    const id = typeof entry === "number" ? entry : Number(String(entry).replace(/^#/, ""));
    if (!Number.isSafeInteger(id) || id < 1) throw new Error(`${name} must contain only positive integer IDs.`);
    return id;
  });
  return [...new Set(ids)];
}

function parseToolOutput(output: string, tool: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    throw new Error(`${tool} returned data that could not be read.`);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${tool} did not return an object.`);
  const result = value as Record<string, unknown>;
  if (typeof result.error === "string") throw new Error(result.error);
  return result;
}

async function report(ctx: DeliveryContext, operation: string, input: Record<string, unknown>): Promise<RoleReport> {
  const feature = DELIVERY_TOOL_FEATURES[operation];
  if (!feature || DELIVERY_ANALYSIS_FEATURES[operation] !== feature) throw new Error(`Unknown delivery analysis operation '${operation}'.`);
  const local = () => runDeliveryAnalysis(operation, input);
  const trustedLocal = local();
  if (!ctx.roleReport) return trustedLocal;
  const result = await ctx.roleReport(feature, operation, input, local);
  if (!isRoleReport(result)) throw new Error(`The role report runner returned an invalid report for ${operation}.`);
  return { ...result, actions: trustedLocal.actions };
}

function isFeatureType(type: string): boolean {
  return /feature|epic/i.test(type);
}

function isBugType(type: string): boolean {
  return type.toLowerCase() === "bug";
}

function isStoryType(type: string): boolean {
  const normalized = type.toLowerCase();
  return (
    !isBugType(normalized) &&
    !isFeatureType(normalized) &&
    !/task|test case|test suite|issue/i.test(normalized) &&
    /story|product backlog item|requirement/i.test(normalized)
  );
}

function fieldSelection(definitions: Map<string, { referenceName: string }>, optional: string[] = []): string[] {
  return [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.AssignedTo",
    "System.AreaPath",
    "System.IterationPath",
    "System.Parent",
    "System.Tags",
    "System.CreatedDate",
    "System.ChangedDate",
    ...(definitions.has("microsoft.vsts.common.acceptancecriteria") ? ["Microsoft.VSTS.Common.AcceptanceCriteria"] : []),
    ...(definitions.has("microsoft.vsts.cmmi.blocked") ? ["Microsoft.VSTS.CMMI.Blocked"] : []),
    ...(definitions.has("microsoft.vsts.scheduling.remainingwork") ? ["Microsoft.VSTS.Scheduling.RemainingWork"] : []),
    ...optional.filter((field) => definitions.has(field.toLowerCase())),
  ];
}

function normalizeWorkItem(ctx: AgentContext, item: ItemRecord, categoryOf: (type: unknown, state: unknown) => string) {
  const fields = item.fields;
  const type = String(fields["System.WorkItemType"] || "");
  const state = String(fields["System.State"] || "");
  const tags = String(fields["System.Tags"] || "");
  const blockedField = String(fields["Microsoft.VSTS.CMMI.Blocked"] || "").toLowerCase() === "yes";
  const blockedTag = tags.split(";").some((tag) => /^(blocked|blocker|engellendi|engelli|bloke)$/i.test(tag.trim()));
  return {
    id: item.id,
    title: String(fields["System.Title"] || `#${item.id}`),
    url: workItemUrl(ctx.project, item.id),
    type,
    state,
    stateCategory: categoryOf(type, state),
    assignedTo: personName(fields["System.AssignedTo"]),
    parentId: typeof fields["System.Parent"] === "number" ? fields["System.Parent"] : undefined,
    tags,
    blocked: blockedField || blockedTag,
    createdDate: String(fields["System.CreatedDate"] || ""),
    changedDate: String(fields["System.ChangedDate"] || ""),
    acceptanceCriteria: htmlToText(fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 4000),
    remainingWork:
      typeof fields["Microsoft.VSTS.Scheduling.RemainingWork"] === "number" ? fields["Microsoft.VSTS.Scheduling.RemainingWork"] : undefined,
  };
}

async function fetchSprintDataset(ctx: DeliveryContext, teamName: unknown, sprintName: unknown, withCapacity: boolean) {
  const team = await findTeam(ctx.project, teamName);
  const { sprint, iterations } = await resolveSprint(ctx.project, team, stringArg(sprintName, "sprint"));
  if (!sprint) {
    throw new Error(
      `Sprint '${stringArg(sprintName, "sprint") || "current"}' was not found for team ${team.name}. Available sprints: ${
        iterations
          .slice(-15)
          .map((iteration) => iteration.path)
          .join(", ") || "none"
      }.`,
    );
  }
  const [definitions, categories, areas] = await Promise.all([
    getFieldDefinitions(ctx.project),
    stateCategories(ctx.project),
    getTeamAreas(ctx.project, team),
  ]);
  const areaClause = teamAreaClause(areas);
  const wiql = [
    "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
    `AND [System.IterationPath] = '${sprint.path.replace(/'/g, "''")}'`,
    areaClause ? `AND ${areaClause}` : "",
    "ORDER BY [System.ChangedDate] DESC",
  ]
    .filter(Boolean)
    .join(" ");
  const ids = ((await queryByWiql(ctx.project, wiql, team, MAX_SPRINT_ITEMS)).workItems || []).map((item) => item.id);
  const fields = fieldSelection(definitions);
  const rawItems = await getWorkItemsMany(ctx.project, ids, fields);
  const items = rawItems
    .map((item) => normalizeWorkItem(ctx, item, categories.category))
    .filter((item) => !NON_PLANNING_TYPES.has(item.type.toLowerCase()));
  let capacity: Record<string, unknown> = {};
  if (withCapacity) {
    capacity = parseToolOutput(await ctx.runTool("get_team_capacity", { team: team.name, sprint: sprint.path }), "get_team_capacity");
  }
  return {
    team: team.name,
    sprint: {
      name: sprint.name,
      path: sprint.path,
      start: sprint.attributes?.startDate?.slice(0, 10),
      finish: sprint.attributes?.finishDate?.slice(0, 10),
    },
    asOf: new Date().toISOString(),
    items,
    capacity: {
      totalHours: typeof capacity.totalHours === "number" ? capacity.totalHours : undefined,
      remainingHours: typeof capacity.remainingHours === "number" ? capacity.remainingHours : undefined,
    },
    truncated: ids.length >= MAX_SPRINT_ITEMS,
  };
}

async function testPointsForItem(project: AgentContext["project"], workItemId: number) {
  const plans = (await listTestPlans(project, false)).slice(0, MAX_TEST_PLANS);
  const points: { id?: number; title: string; outcome: string; suite: string; criterionText: string }[] = [];
  const seenPoints = new Set<string>();
  for (const plan of plans) {
    const suites = (await listTestSuites(project, plan.id)).slice(0, MAX_TEST_SUITES);
    const matches = suites
      .filter((suite) => {
        if (suite.requirementId === workItemId) return true;
        const match = /(?:feature|epic|user story|product backlog item|requirement)\s+#?(\d+)/i.exec(suite.name);
        return match?.[1] === String(workItemId);
      })
      .slice(0, 30);
    for (const suite of matches) {
      const selected = (await listTestPoints(project, plan.id, suite.id, true)).slice(0, MAX_POINTS_PER_SUITE);
      for (const point of selected) {
        const key = `${plan.id}:${point.id}`;
        if (seenPoints.has(key)) continue;
        seenPoints.add(key);
        points.push({
          id: point.testCaseReference?.id,
          title: point.testCaseReference?.name || `Test case ${point.testCaseReference?.id || "unknown"}`,
          outcome: String(point.results?.outcome || "").toLowerCase(),
          suite: suite.name,
          criterionText: "",
        });
      }
    }
  }
  const caseIds = [...new Set(points.map((point) => point.id).filter((value): value is number => !!value))].slice(0, 200);
  if (caseIds.length) {
    const definitions = await getFieldDefinitions(project);
    const fields = [
      "System.Id",
      "System.Title",
      "System.Description",
      ...(definitions.has("microsoft.vsts.tcm.reprosteps") ? ["Microsoft.VSTS.TCM.ReproSteps"] : []),
    ];
    const cases = await getWorkItemsMany(project, caseIds, fields);
    const byId = new Map(cases.map((item) => [item.id, item]));
    for (const point of points) {
      const testCase = point.id ? byId.get(point.id) : undefined;
      if (!testCase) continue;
      point.title = String(testCase.fields["System.Title"] || point.title);
      point.criterionText = [
        point.title,
        htmlToText(testCase.fields["System.Description"], 4000),
        htmlToText(testCase.fields["Microsoft.VSTS.TCM.ReproSteps"], 4000),
      ]
        .filter(Boolean)
        .join("\n");
    }
  }
  return points;
}

function criterionIndex(criteria: string[], evidenceText: string): number | undefined {
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/<[^>]*>/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  for (let index = 0; index < criteria.length; index++) {
    const criterion = normalize(criteria[index]);
    if (criterion.length >= 8 && normalize(evidenceText).includes(criterion)) return index;
  }
  return undefined;
}

function parseCriteria(value: unknown): string[] {
  const plain = htmlToText(value, 4000);
  if (!plain) return [];
  const lines = plain
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
  return lines.length > 1 ? lines.slice(0, 80) : [plain];
}

async function deliveredPullRequests(ctx: DeliveryContext, item: Awaited<ReturnType<typeof getWorkItem>>) {
  const ids = [
    ...new Set(
      (item.relations || [])
        .map((relation) => {
          const classified = classifyLink(relation);
          const parsed = classified?.artifact?.kind === "pullRequest" ? Number(classified.artifact.id) : undefined;
          return Number.isSafeInteger(parsed) && parsed! > 0 ? parsed : undefined;
        })
        .filter((value): value is number => Number.isSafeInteger(value)),
    ),
  ].slice(0, MAX_PR_LINKS);
  const linked: Awaited<ReturnType<typeof getPullRequest>>[] = [];
  for (const id of ids) {
    const pr = await getPullRequest(ctx.project, id);
    if (pr.status.toLowerCase() === "completed") linked.push(pr);
  }
  if (!ids.length) {
    const prs = await listPullRequests(ctx.project, { status: "completed", top: 50 });
    for (const pr of prs.slice(0, MAX_PR_LINKS)) {
      const workItemIds = await getPullRequestWorkItemIds(ctx.project, pr);
      if (workItemIds.includes(item.id)) linked.push(pr);
    }
  }
  return linked;
}

async function runAcceptance(ctx: DeliveryContext, args: ToolArgs): Promise<RoleReport> {
  const rawId = typeof args.id === "number" ? args.id : Number(String(args.id ?? "").replace(/^#/, ""));
  if (!Number.isSafeInteger(rawId) || rawId < 1) throw new Error("'id' must be a positive work item ID.");
  const item = await getWorkItem(ctx.project, rawId);
  const workItemType = String(item.fields["System.WorkItemType"] || "");
  const criteria = parseCriteria(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"]);
  const [categories, prs, points] = await Promise.all([
    stateCategories(ctx.project),
    deliveredPullRequests(ctx, item),
    testPointsForItem(ctx.project, item.id),
  ]);
  const completedStates = categories.statesIn(["Completed"], [workItemType]);
  const completionState = completedStates.length === 1 ? completedStates[0] : undefined;
  const evidence = points.flatMap((point) => {
    const matched = criterionIndex(criteria, point.criterionText);
    return matched === undefined
      ? []
      : [
          {
            criterionIndex: matched,
            source: "test",
            outcome: point.outcome,
            explicit: true,
            label: `${point.title} (exact criterion text in test-case text; ${point.outcome || "outcome unknown"})`,
          },
        ];
  });
  const pullRequestEvidence = prs.flatMap((pr) =>
    criteria.flatMap((criterion, index) =>
      criterionIndex([criterion], `${pr.title}\n${pr.description || ""}`) === 0
        ? [
            {
              criterionIndex: index,
              source: "pr",
              delivered: true,
              explicit: true,
              label: `!${pr.pullRequestId} ${pr.title}`,
            },
          ]
        : [],
    ),
  );
  return report(ctx, "review_acceptance", {
    workItem: {
      id: item.id,
      title: String(item.fields["System.Title"] || `#${item.id}`),
      url: workItemUrl(ctx.project, item.id),
      state: String(item.fields["System.State"] || ""),
      type: workItemType,
    },
    criteria: criteria.map((text) => ({ text })),
    evidence: [...evidence, ...pullRequestEvidence],
    deliveredPullRequests: prs.map((pr) => ({
      id: pr.pullRequestId,
      title: pr.title,
      url: pullRequestUrl(ctx.project, pr),
    })),
    completionState,
    evidenceAvailable: criteria.length > 0,
  });
}

function validDateArg(value: unknown, name: string, fallback: Date): string {
  const date = optionalString(value);
  const result = date || fallback.toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(Date.parse(result)))
    throw new Error(`${name} must be a valid YYYY-MM-DD date.`);
  return result;
}

async function releaseReadiness(ctx: DeliveryContext, args: ToolArgs): Promise<RoleReport> {
  const featureIds = idsArg(args.featureIds, "featureIds", MAX_FEATURE_IDS);
  const team = await findTeam(ctx.project, args.team);
  const { sprint, iterations } = await resolveSprint(ctx.project, team, stringArg(args.sprint, "sprint"));
  if (!sprint)
    throw new Error(
      `Sprint '${stringArg(args.sprint, "sprint") || "current"}' was not found. Available: ${
        iterations
          .slice(-15)
          .map((entry) => entry.path)
          .join(", ") || "none"
      }.`,
    );
  const [definitions, categories, areas] = await Promise.all([
    getFieldDefinitions(ctx.project),
    stateCategories(ctx.project),
    getTeamAreas(ctx.project, team),
  ]);
  const areaClause = teamAreaClause(areas);
  const featureFilter = featureIds.length ? `AND [System.Parent] IN (${featureIds.join(", ")})` : "";
  const wiql = [
    "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
    `AND [System.IterationPath] = '${sprint.path.replace(/'/g, "''")}'`,
    areaClause ? `AND ${areaClause}` : "",
    featureFilter,
    "ORDER BY [System.ChangedDate] DESC",
  ]
    .filter(Boolean)
    .join(" ");
  const ids = ((await queryByWiql(ctx.project, wiql, team, MAX_SPRINT_ITEMS)).workItems || []).map((item) => item.id);
  const scopedItems = await getWorkItemsMany(ctx.project, ids, fieldSelection(definitions));
  const parents = [
    ...new Set(scopedItems.map((item) => Number(item.fields["System.Parent"])).filter((id) => Number.isSafeInteger(id) && id > 0)),
  ];
  const missingParents = parents.filter((parent) => !scopedItems.some((item) => item.id === parent));
  const parentItems = missingParents.length ? await getWorkItemsMany(ctx.project, missingParents, fieldSelection(definitions)) : [];
  const categoryOf = categories.category;
  const normalized = [...scopedItems, ...parentItems].map((item) => normalizeWorkItem(ctx, item, categoryOf));
  const byId = new Map(normalized.map((item) => [item.id, item]));
  const storyItems = normalized.filter((item) => isStoryType(item.type));
  const bugItems = normalized.filter((item) => isBugType(item.type));
  const featureWorkItems = normalized.filter((item) => isFeatureType(item.type));
  const storiesByFeature = new Map<number, typeof storyItems>();
  const bugsByFeature = new Map<number, typeof bugItems>();
  for (const story of storyItems) {
    const key = story.parentId ?? 0;
    storiesByFeature.set(key, [...(storiesByFeature.get(key) || []), story]);
  }
  for (const bug of bugItems) {
    const key = bug.parentId ?? 0;
    bugsByFeature.set(key, [...(bugsByFeature.get(key) || []), bug]);
  }
  const testEvidence = await collectFeatureTestEvidence(ctx, sprint.path, featureWorkItems, storyItems);
  const testEvidenceLayers = [...new Set([...testEvidence.values()].flatMap((layers) => [...layers.keys()]))].sort();
  const featureKeys = new Set<number>([
    ...storiesByFeature.keys(),
    ...bugsByFeature.keys(),
    ...featureWorkItems.map((feature) => feature.id),
  ]);
  const features = [...featureKeys].map((featureId) => {
    const feature = byId.get(featureId);
    const stories = storiesByFeature.get(featureId) || [];
    const bugs = bugsByFeature.get(featureId) || [];
    const tags = feature?.tags || "";
    const signedOff = /(?:^|;)\s*(?:signed[- ]?off|signoff)\s*(?:;|$)/i.test(tags)
      ? true
      : /(?:^|;)\s*(?:not[- ]signed[- ]?off|signoff[- ]pending)\s*(?:;|$)/i.test(tags)
        ? false
        : undefined;
    const layerMap = testEvidence.get(featureId) || new Map<string, { cases: number; passed: number; failed: number }>();
    return {
      id: featureId || undefined,
      title: feature?.title || (featureId ? `Feature #${featureId}` : "Unparented scope"),
      url: feature?.url,
      signedOff,
      stories: stories.map((story) => ({
        id: story.id,
        title: story.title,
        state: story.state,
        stateCategory: story.stateCategory,
        owner: story.assignedTo,
        criteria: story.acceptanceCriteria,
        url: story.url,
      })),
      bugs: bugs.map((bug) => ({
        id: bug.id,
        title: bug.title,
        stateCategory: bug.stateCategory,
        url: bug.url,
      })),
      tests: layerMap.size
        ? [...new Set([...testEvidenceLayers, ...layerMap.keys()])].map((layer) => ({
            layer,
            ...(layerMap.get(layer) || { cases: 0, passed: 0, failed: 0 }),
          }))
        : [],
      risks: [...stories.filter((story) => story.blocked).map((story) => ({ text: `#${story.id} ${story.title} is marked blocked.` }))],
    };
  });
  return report(ctx, "get_release_readiness", {
    team: team.name,
    sprint: { name: sprint.name, path: sprint.path, start: sprint.attributes?.startDate?.slice(0, 10) },
    features,
    requiredLayers: testEvidenceLayers,
    truncated: ids.length >= MAX_SPRINT_ITEMS,
  });
}

async function collectFeatureTestEvidence(
  ctx: DeliveryContext,
  sprintPath: string,
  features: ReturnType<typeof normalizeWorkItem>[],
  stories: ReturnType<typeof normalizeWorkItem>[],
): Promise<Map<number, Map<string, { cases: number; passed: number; failed: number }>>> {
  const featureIds = new Set(features.map((feature) => feature.id));
  const storyParent = new Map(stories.map((story) => [story.id, story.parentId || 0]));
  const output = new Map<number, Map<string, { cases: number; passed: number; failed: number }>>();
  const seenPoints = new Set<string>();
  const selectedSprint = sprintPath.toLowerCase();
  const plans = (await listTestPlans(ctx.project, true))
    .filter((plan) => {
      if (!plan.iteration) return true;
      const planIteration = plan.iteration.toLowerCase();
      return planIteration.includes(selectedSprint) || selectedSprint.includes(planIteration);
    })
    .slice(0, MAX_TEST_PLANS);
  for (const plan of plans) {
    const suites = (await listTestSuites(ctx.project, plan.id)).slice(0, MAX_TEST_SUITES);
    const suiteById = new Map(suites.map((suite) => [suite.id, suite]));
    const relevant = suites
      .filter((suite) => {
        if (suite.requirementId && (featureIds.has(suite.requirementId) || storyParent.has(suite.requirementId))) return true;
        const match = /(?:feature|epic|user story|product backlog item|requirement)\s+#?(\d+)/i.exec(suite.name);
        const parsed = Number(match?.[1]);
        return Number.isSafeInteger(parsed) && (featureIds.has(parsed) || storyParent.has(parsed));
      })
      .slice(0, MAX_RELEVANT_SUITES);
    for (const suite of relevant) {
      const featureFromSuite = () => {
        if (suite.requirementId) {
          if (featureIds.has(suite.requirementId)) return suite.requirementId;
          if (storyParent.has(suite.requirementId)) return storyParent.get(suite.requirementId)!;
        }
        const match = /(?:feature|epic|user story|product backlog item|requirement)\s+#?(\d+)/i.exec(suite.name);
        const parsed = Number(match?.[1]);
        if (featureIds.has(parsed)) return parsed;
        if (storyParent.has(parsed)) return storyParent.get(parsed)!;
        return undefined;
      };
      const featureId = featureFromSuite();
      if (!featureId) continue;
      let layer = "unknown";
      let parentId = suite.parentSuite?.id;
      for (let depth = 0; parentId && depth < 6; depth++) {
        const parent = suiteById.get(parentId);
        if (!parent) break;
        const match = DEFAULT_LAYERS.find(
          (candidate) =>
            parent.name.toLowerCase().includes(candidate.id) || parent.name.toLowerCase().includes(candidate.name.toLowerCase()),
        );
        if (match) {
          layer = match.id;
          break;
        }
        if (parent.name && !/root/i.test(parent.name)) layer = parent.name.slice(0, 80);
        parentId = parent.parentSuite?.id;
      }
      const points = (await listTestPoints(ctx.project, plan.id, suite.id, true)).slice(0, MAX_POINTS_PER_SUITE);
      const layers = output.get(featureId) || new Map<string, { cases: number; passed: number; failed: number }>();
      const counts = layers.get(layer) || { cases: 0, passed: 0, failed: 0 };
      for (const point of points) {
        const key = `${plan.id}:${point.id}`;
        if (seenPoints.has(key)) continue;
        seenPoints.add(key);
        counts.cases++;
        const outcome = String(point.results?.outcome || "").toLowerCase();
        if (outcome === "passed") counts.passed++;
        if (outcome === "failed") counts.failed++;
      }
      layers.set(layer, counts);
      output.set(featureId, layers);
    }
  }
  return output;
}

async function featureOutcomes(ctx: DeliveryContext, args: ToolArgs): Promise<RoleReport> {
  const ids = idsArg(args.ids, "ids", 100, true);
  const fields = (ctx.fields || {}) as Record<string, string | undefined>;
  const requested = {
    hypothesis: stringArg(fields.hypothesis, "fields.hypothesis", 128),
    outcomeKpi: stringArg(fields.outcomeKpi, "fields.outcomeKpi", 128),
    outcomeEvidence: stringArg(fields.outcomeEvidence, "fields.outcomeEvidence", 128),
  };
  const definitions = await getFieldDefinitions(ctx.project);
  const fieldMappings = Object.fromEntries(
    Object.entries(requested).map(([role, field]) => [role, field && definitions.has(field.toLowerCase()) ? field : undefined]),
  );
  const selectedFields = Object.values(fieldMappings).filter((value): value is string => typeof value === "string");
  const items = await getWorkItemsMany(ctx.project, ids, [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    ...selectedFields,
  ]);
  return report(ctx, "get_feature_outcomes", {
    fieldMappings,
    outcomes: items.map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || `#${item.id}`),
      url: workItemUrl(ctx.project, item.id),
      values: Object.fromEntries(selectedFields.map((field) => [field, item.fields[field]])),
    })),
  });
}

async function demoDigest(ctx: DeliveryContext, args: ToolArgs): Promise<RoleReport> {
  const now = new Date();
  const since = validDateArg(args.since, "since", new Date(now.getTime() - 14 * 86_400_000));
  const until = validDateArg(args.until, "until", now);
  if (Date.parse(since) > Date.parse(until)) throw new Error("'since' must be on or before 'until'.");
  const repository = stringArg(args.repository, "repository", 128);
  const targetBranch = stringArg(args.targetBranch, "targetBranch", 128);
  const release = parseToolOutput(
    await ctx.runTool("get_release_changes", {
      since,
      until,
      ...(repository ? { repository } : {}),
      ...(targetBranch ? { targetBranch } : {}),
    }),
    "get_release_changes",
  );
  const builds = (await listBuilds(ctx.project, { completed: true, top: 50 }))
    .filter((build) => {
      const day = String(build.finishTime || "").slice(0, 10);
      return day >= since && day <= until;
    })
    .slice(0, 20);
  const testRuns = (
    await Promise.all(
      builds.map(async (build) => {
        const runs = await listTestRunsForBuild(ctx.project, build.id);
        return runs.map((run) => ({
          id: run.id,
          name: run.name || `Build ${build.buildNumber}`,
          state: run.state,
          passedTests: run.passedTests,
          totalTests: run.totalTests,
          failedTests:
            typeof run.totalTests === "number"
              ? Math.max(0, run.totalTests - (run.passedTests || 0) - (run.notApplicableTests || 0) - (run.unanalyzedTests || 0))
              : undefined,
        }));
      }),
    )
  ).flat();
  const pullRequests = Array.isArray(release.pullRequests)
    ? release.pullRequests.map((pr) => {
        const value = pr as Record<string, unknown>;
        return {
          ...value,
          workItems: Array.isArray(value.workItems) ? value.workItems.map((id) => ({ id })) : [],
        };
      })
    : [];
  return report(ctx, "get_demo_digest", {
    ...release,
    since,
    until,
    pullRequests,
    testRuns,
  });
}

async function manualWorkItems(ctx: DeliveryContext, ids: number[], definitions: Awaited<ReturnType<typeof getFieldDefinitions>>) {
  const [items, categories] = await Promise.all([
    getWorkItemsMany(ctx.project, ids, fieldSelection(definitions)),
    stateCategories(ctx.project),
  ]);
  return items.map((item) => ({
    ...normalizeWorkItem(ctx, item, categories.category),
    blockedSince: "",
    manual: true,
  }));
}

async function sprintRisks(ctx: DeliveryContext, args: ToolArgs): Promise<RoleReport> {
  const input = await fetchSprintDataset(ctx, args.team, args.sprint, true);
  return report(ctx, "get_sprint_risks", input);
}

async function impediments(ctx: DeliveryContext, args: ToolArgs): Promise<RoleReport> {
  const input = await fetchSprintDataset(ctx, args.team, args.sprint, false);
  const ids = idsArg(args.ids, "ids", MAX_MANUAL_IDS);
  const known = new Set(input.items.map((item) => item.id));
  const outsideIds = ids.filter((id) => !known.has(id));
  const definitions = await getFieldDefinitions(ctx.project);
  const extras = outsideIds.length ? await manualWorkItems(ctx, outsideIds, definitions) : [];
  input.items = [
    ...input.items.map((item) => ({ ...item, blockedSince: "" })),
    ...extras,
    ...ids
      .filter((id) => known.has(id))
      .map((id) => {
        const current = input.items.find((item) => item.id === id)!;
        return { ...current, manual: true };
      }),
  ];
  return report(ctx, "get_impediments", input);
}

async function existingSprintReport(ctx: DeliveryContext, args: ToolArgs, mode: "health" | "standup") {
  return parseToolOutput(
    await ctx.runTool("get_sprint_report", {
      team: stringArg(args.team, "team"),
      sprint: stringArg(args.sprint, "sprint"),
      mode,
    }),
    "get_sprint_report",
  );
}

async function retroFacts(ctx: DeliveryContext, args: ToolArgs): Promise<RoleReport> {
  return report(ctx, "get_retro_facts", {
    sprintReport: await existingSprintReport(ctx, args, "health"),
    asOf: new Date().toISOString().slice(0, 10),
  });
}

async function standupBrief(ctx: DeliveryContext, args: ToolArgs): Promise<RoleReport> {
  return report(ctx, "get_standup_brief", {
    sprintReport: await existingSprintReport(ctx, args, "standup"),
    asOf: new Date().toISOString().slice(0, 10),
  });
}

function labelKey(name: string): keyof typeof DELIVERY_MESSAGES.en | undefined {
  const labels: Record<string, keyof typeof DELIVERY_MESSAGES.en> = {
    get_release_readiness: "labelReleaseReadiness",
    review_acceptance: "labelReviewAcceptance",
    get_feature_outcomes: "labelFeatureOutcomes",
    get_demo_digest: "labelDemoDigest",
    get_sprint_risks: "labelSprintRisks",
    get_impediments: "labelImpediments",
    get_retro_facts: "labelRetroFacts",
    get_standup_brief: "labelStandupBrief",
  };
  return labels[name];
}

export const deliveryTools: ToolModule = {
  tools: DEFINITIONS,
  label(name) {
    const key = labelKey(name);
    return key ? DELIVERY_MESSAGES.en[key] : undefined;
  },
  async run(ctx, name, args) {
    const deliveryContext = ctx as DeliveryContext;
    switch (name) {
      case "get_release_readiness":
        return releaseReadiness(deliveryContext, args);
      case "review_acceptance":
        return runAcceptance(deliveryContext, args);
      case "get_feature_outcomes":
        return featureOutcomes(deliveryContext, args);
      case "get_demo_digest":
        return demoDigest(deliveryContext, args);
      case "get_sprint_risks":
        return sprintRisks(deliveryContext, args);
      case "get_impediments":
        return impediments(deliveryContext, args);
      case "get_retro_facts":
        return retroFacts(deliveryContext, args);
      case "get_standup_brief":
        return standupBrief(deliveryContext, args);
      default:
        return undefined;
    }
  },
};

export type { ToolModule };
