// The test execution tool as the model sees it. Kept apart from its code, which loads only when the tool runs, so the
// chat page stays within its size budget.
import { defineTool } from "../../assistant/chatClient";
import type { ToolDefinition } from "../../assistant/chatClient";
import type { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";

export const TEST_EXECUTION_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_test_execution",
    "Test execution of a work item or a test suite: test points passed, failed, blocked and not run, the result history of each linked test case (who ran it, when, linked bugs), and for a Feature or Epic the same rolled up per story with stories that have no tests. With history it adds a burndown, points needed per working day to the target date, the actual pace, and a forecast. Read-only. Use it for 'how is testing going', 'which stories have failing tests', or 'will testing finish by the date'.",
    {
      workItemId: { type: "integer", description: "A story, bug, feature or epic; everything below it is included." },
      ids: { type: "array", items: { type: "integer" }, description: "Several work items instead of one, up to 20." },
      planId: { type: "integer", description: "A test plan, with suiteId, to track a suite instead of work items." },
      suiteId: { type: "integer", description: "The suite in planId. Child suites are included unless includeChildSuites is false." },
      includeChildSuites: { type: "boolean" },
      targetDate: {
        type: "string",
        description: "YYYY-MM-DD. Defaults to the item's target date, its iteration's end, or the plan's end.",
      },
      startDate: {
        type: "string",
        description: "YYYY-MM-DD start of the reporting period. Defaults to the item's or plan's start, at most 91 days back.",
      },
    },
  ),
];

/** The tool with its code loaded on first use. */
export const testExecutionTools: ToolModule = {
  tools: TEST_EXECUTION_TOOLS,
  label: () => t("texTitle"),
  run: async (ctx, name, args) => (await import("./toolsExecution")).runTestExecutionTool(ctx, name, args),
};
