import {
  AdoProject,
  addTestCasesToSuite,
  createTestPlan,
  createTestSuite,
  getTestPlan,
  listTestPlans,
  listTestPoints,
  listTestRunResults,
  listTestRunsForBuild,
  listTestSuites,
  TestPoint,
  updateTestPointOutcomes,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import { AgentContext, optionalString, requireId, requireString, ToolArgs, ToolModule } from "../toolkit";
import { t } from "../../i18n";

const TEST_TOOLS: ToolDefinition[] = [
  defineTool("list_test_plans", "List test plans in this project with their root suite IDs.", {
    activeOnly: { type: "boolean", description: "Only active plans (default true)" },
  }),
  defineTool(
    "list_test_suites",
    "List the suites of a test plan with IDs, types, parents, and linked requirement IDs.",
    {
      planId: { type: "integer" },
    },
    ["planId"],
  ),
  defineTool(
    "get_test_points",
    "Get the test cases in a suite with tester, configuration, and latest outcome, plus totals by outcome.",
    {
      planId: { type: "integer" },
      suiteId: { type: "integer" },
      recursive: { type: "boolean", description: "Include child suites (default true)" },
    },
    ["planId", "suiteId"],
  ),
  defineTool(
    "get_test_results",
    "Get automated test results of a pipeline run: test runs with pass counts and the failed tests with error messages.",
    {
      id: { type: "integer", description: "Pipeline run (build) ID" },
    },
    ["id"],
  ),
  defineTool(
    "create_test_plan",
    "Create a test plan. The user must approve it.",
    {
      name: { type: "string" },
      iteration: { type: "string", description: "Iteration path, for example Project\\Sprint 12" },
      areaPath: { type: "string" },
      startDate: { type: "string", description: "YYYY-MM-DD" },
      endDate: { type: "string", description: "YYYY-MM-DD" },
      description: { type: "string" },
    },
    ["name"],
  ),
  defineTool(
    "create_test_suite",
    "Create a test suite in a test plan. The user must approve it.",
    {
      planId: { type: "integer" },
      type: { type: "string", enum: ["static", "requirement", "query"] },
      name: { type: "string", description: "Suite name (not needed for requirement suites)" },
      requirementId: { type: "integer", description: "For requirement suites: the work item ID the suite tests" },
      query: { type: "string", description: "For query suites: WIQL that selects test cases" },
      parentSuiteId: { type: "integer", description: "Parent suite ID. Defaults to the plan's root suite." },
    },
    ["planId", "type"],
  ),
  defineTool(
    "add_test_cases_to_suite",
    "Add existing test cases to a static or requirement test suite. The user must approve it.",
    {
      planId: { type: "integer" },
      suiteId: { type: "integer" },
      testCaseIds: { type: "array", items: { type: "integer" } },
    },
    ["planId", "suiteId", "testCaseIds"],
  ),
  defineTool(
    "set_test_outcomes",
    "Record manual test outcomes for test cases in a suite. The user must approve it.",
    {
      planId: { type: "integer" },
      suiteId: { type: "integer" },
      results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            testCaseId: { type: "integer" },
            outcome: { type: "string", enum: ["passed", "failed", "blocked", "notApplicable", "none"] },
          },
          required: ["testCaseId", "outcome"],
        },
      },
    },
    ["planId", "suiteId", "results"],
  ),
];

export const testTools: ToolModule = {
  tools: TEST_TOOLS,
  writeTools: { create_test_plan: "tests", create_test_suite: "tests", add_test_cases_to_suite: "tests", set_test_outcomes: "tests" },
  label: testToolLabel,
  run: runTestTool,
};

function testToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "list_test_plans":
      return t("toolListTestPlans");
    case "list_test_suites":
      return t("toolListTestSuites", { id: str("planId") });
    case "get_test_points":
      return t("toolReadTestPoints", { id: str("suiteId") });
    case "get_test_results":
      return t("toolReadTestResults", { id: str("id") });
    case "create_test_plan":
      return t("toolCreateTestPlan", { name: str("name") });
    case "create_test_suite":
      return t("toolCreateTestSuite", { id: str("planId") });
    case "add_test_cases_to_suite":
      return t("toolAddTestCases", { count: Array.isArray(args.testCaseIds) ? args.testCaseIds.length : 0, id: str("suiteId") });
    case "set_test_outcomes":
      return t("toolSetOutcomes", { count: Array.isArray(args.results) ? args.results.length : 0 });
    default:
      return undefined;
  }
}

async function runTestTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  switch (name) {
    case "list_test_plans": {
      const plans = await listTestPlans(project, args.activeOnly !== false);
      return {
        count: plans.length,
        plans: plans.slice(0, 50).map((plan) => ({
          id: plan.id,
          name: plan.name,
          state: plan.state,
          iteration: plan.iteration,
          area: plan.areaPath,
          start: plan.startDate?.slice(0, 10),
          end: plan.endDate?.slice(0, 10),
          owner: plan.owner?.displayName,
          rootSuiteId: plan.rootSuite?.id,
          url: testPlanUrl(project, plan.id),
        })),
      };
    }
    case "list_test_suites": {
      const planId = requireId(args.planId);
      const suites = await listTestSuites(project, planId);
      return {
        planId,
        suites: suites.slice(0, 200).map((suite) => ({
          id: suite.id,
          name: suite.name,
          type: suite.suiteType,
          parentId: suite.parentSuite?.id,
          requirementId: suite.requirementId || undefined,
          query: suite.queryString || undefined,
        })),
      };
    }
    case "get_test_points": {
      const planId = requireId(args.planId);
      const suiteId = requireId(args.suiteId);
      const points = await listTestPoints(project, planId, suiteId, args.recursive !== false);
      const totals: Record<string, number> = {};
      for (const point of points) {
        const outcome = pointOutcome(point);
        totals[outcome] = (totals[outcome] || 0) + 1;
      }
      const passed = totals.passed || 0;
      return {
        planId,
        suiteId,
        total: points.length,
        totals,
        passRate: points.length ? `${Math.round((passed / points.length) * 100)}%` : undefined,
        points: points.slice(0, 150).map((point) => ({
          testCaseId: point.testCaseReference?.id,
          title: point.testCaseReference?.name,
          suite: point.testSuite?.name,
          configuration: point.configuration?.name,
          tester: point.tester?.displayName,
          outcome: pointOutcome(point),
          lastRun: point.results?.lastResultDetails?.dateCompleted?.slice(0, 10),
        })),
        url: testPlanUrl(project, planId, suiteId),
      };
    }
    case "get_test_results": {
      const id = requireId(args.id);
      const runs = await listTestRunsForBuild(project, id);
      const details = await Promise.all(
        runs.slice(0, 10).map(async (run) => {
          const failed = await listTestRunResults(project, run.id, "Failed,Aborted,Timeout,Error").catch(() => []);
          return {
            runId: run.id,
            name: run.name,
            state: run.state,
            total: run.totalTests,
            passed: run.passedTests,
            failed: failed.map((result) => ({
              test: result.automatedTestName || result.testCaseTitle,
              outcome: result.outcome,
              error: (result.errorMessage || "").slice(0, 500) || undefined,
              stack: (result.stackTrace || "").split(/\r?\n/).slice(0, 6).join("\n") || undefined,
            })),
            url: run.webAccessUrl,
          };
        }),
      );
      return runs.length ? { buildId: id, testRuns: details } : { buildId: id, note: "This run published no test results." };
    }
    case "create_test_plan": {
      const plan = await createTestPlan(project, {
        name: requireString(args.name, "name"),
        iteration: optionalString(args.iteration),
        areaPath: optionalString(args.areaPath),
        startDate: optionalString(args.startDate),
        endDate: optionalString(args.endDate),
        description: optionalString(args.description),
      });
      return { ok: true, id: plan.id, name: plan.name, rootSuiteId: plan.rootSuite?.id, url: testPlanUrl(project, plan.id) };
    }
    case "create_test_suite": {
      const planId = requireId(args.planId);
      const type = String(args.type);
      const parentSuiteId = args.parentSuiteId ? requireId(args.parentSuiteId) : (await getTestPlan(project, planId)).rootSuite?.id;
      if (!parentSuiteId) throw new Error(`Test plan ${planId} has no root suite.`);
      const requirementId = type === "requirement" ? requireId(args.requirementId) : undefined;
      const suite = await createTestSuite(project, planId, {
        suiteType: type === "requirement" ? "requirementTestSuite" : type === "query" ? "dynamicTestSuite" : "staticTestSuite",
        name: optionalString(args.name) || (requirementId ? `#${requirementId}` : requireString(args.name, "name")),
        parentSuite: { id: parentSuiteId },
        requirementId,
        queryString: type === "query" ? requireString(args.query, "query") : undefined,
      });
      return { ok: true, planId, suiteId: suite.id, name: suite.name, type: suite.suiteType, url: testPlanUrl(project, planId, suite.id) };
    }
    case "add_test_cases_to_suite": {
      const planId = requireId(args.planId);
      const suiteId = requireId(args.suiteId);
      const ids = (Array.isArray(args.testCaseIds) ? args.testCaseIds : []).map(requireId);
      if (!ids.length) throw new Error("testCaseIds must contain at least one test case ID.");
      await addTestCasesToSuite(project, planId, suiteId, ids);
      return { ok: true, planId, suiteId, added: ids, url: testPlanUrl(project, planId, suiteId) };
    }
    case "set_test_outcomes":
      return setTestOutcomes(ctx, args);
    default:
      return undefined;
  }
}

function pointOutcome(point: TestPoint): string {
  const outcome = point.results?.outcome;
  return !outcome || outcome === "unspecified" || outcome === "none" ? "notRun" : outcome;
}

function testPlanUrl(project: AdoProject, planId: number, suiteId?: number): string {
  return `${project.collectionUri.replace(/\/?$/, "/")}${encodeURIComponent(project.name)}/_testPlans/execute?planId=${planId}${suiteId ? `&suiteId=${suiteId}` : ""}`;
}

async function setTestOutcomes(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const planId = requireId(args.planId);
  const suiteId = requireId(args.suiteId);
  const results = (Array.isArray(args.results) ? (args.results as ToolArgs[]) : []).map((result) => ({
    testCaseId: requireId(result.testCaseId),
    outcome: requireString(result.outcome, "outcome"),
  }));
  if (!results.length) throw new Error("results must contain at least one test case.");
  const points = await listTestPoints(project, planId, suiteId, false);
  const updates: { id: number; outcome: string }[] = [];
  const missing: number[] = [];
  for (const result of results) {
    const matching = points.filter((point) => point.testCaseReference?.id === result.testCaseId);
    if (!matching.length) missing.push(result.testCaseId);
    for (const point of matching) updates.push({ id: point.id, outcome: result.outcome });
  }
  if (!updates.length) throw new Error(`None of the test cases (${missing.join(", ")}) are in suite ${suiteId}.`);
  await updateTestPointOutcomes(project, planId, suiteId, updates);
  return {
    ok: true,
    planId,
    suiteId,
    updatedPoints: updates.length,
    notInSuite: missing.length ? missing : undefined,
    url: testPlanUrl(project, planId, suiteId),
  };
}
