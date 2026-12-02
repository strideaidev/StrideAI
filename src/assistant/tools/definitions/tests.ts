// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../tests.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const TEST_TOOLS: ToolDefinition[] = [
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

export function testToolLabel(name: string, args: ToolArgs): string | undefined {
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

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: TEST_TOOLS,
  writeTools: { create_test_plan: "tests", create_test_suite: "tests", add_test_cases_to_suite: "tests", set_test_outcomes: "tests" },
  label: testToolLabel,
};

export const testTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../tests")).testTools,
);
