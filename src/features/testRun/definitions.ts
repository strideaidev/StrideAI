// Running tests from a work item, as the model sees it: run_tests opens the runner for an item's test points, and
// record_test_results saves the outcomes as a real test run after approval. The code loads only when a tool runs.
import { defineTool } from "../../assistant/chatClient";
import type { ToolDefinition } from "../../assistant/chatClient";
import type { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";

export const RUN_TESTS = "run_tests";
export const RECORD_TEST_RESULTS = "record_test_results";
export const RESULT_OUTCOMES = ["passed", "failed", "blocked", "notApplicable"] as const;

export const TEST_RUN_TOOLS: ToolDefinition[] = [
  defineTool(
    RUN_TESTS,
    "Open the test runner for a work item: the test points of its linked test cases (for a Feature or Epic, of every story below it), each test case's steps and expected results, and the current outcome of each point. The person marks Pass, Fail, Blocked or Not applicable on the card and saves them as one test run with one approval; failures can become bugs. Use it when someone wants to run, execute or record tests for an item. Don't repeat the card in text.",
    { id: { type: "integer", description: "The story, bug, feature or epic whose tests to run" } },
    ["id"],
  ),
  defineTool(
    RECORD_TEST_RESULTS,
    "Save manual test results for test points as one test run per test plan, so they show in Test Plans and in the test history. Only call it with results the person gave you; the run_tests card calls it itself. The user must approve it.",
    {
      workItemId: { type: "integer", description: "The work item the tests were run from" },
      results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            pointId: { type: "integer" },
            planId: { type: "integer" },
            testCaseId: { type: "integer" },
            title: { type: "string", description: "The test case title, shown on the approval card" },
            outcome: { type: "string", enum: [...RESULT_OUTCOMES] },
            comment: { type: "string" },
            failedStep: { type: "string", description: "For a failure: the step that failed and what happened" },
          },
          required: ["pointId", "planId", "outcome"],
        },
      },
    },
    ["results"],
  ),
];

export const testRunTools: ToolModule = {
  tools: TEST_RUN_TOOLS,
  writeTools: { [RECORD_TEST_RESULTS]: "tests" },
  label: (name, args) =>
    name === RUN_TESTS
      ? t("trunTool", { id: String(args.id ?? "") })
      : name === RECORD_TEST_RESULTS
        ? t("trunSaveTool", { count: Array.isArray(args.results) ? args.results.length : 0 })
        : undefined,
  run: async (ctx, name, args) => (await import("./toolsTestRun")).runTestRunTool(ctx, name, args),
};
