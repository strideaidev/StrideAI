// The test summary report as the model sees it: one tool that reads the test results of a work item (a story, or a
// Feature or Epic with everything below it) or of a test suite, and returns a Word-ready document. The code loads only
// when the tool runs.
import { defineTool } from "../../assistant/chatClient";
import type { ToolDefinition } from "../../assistant/chatClient";
import type { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";

export const CREATE_TEST_REPORT = "create_test_report";

export const TEST_REPORT_TOOLS: ToolDefinition[] = [
  defineTool(
    CREATE_TEST_REPORT,
    "Create a test summary report for audits from the real test results of a work item (for a Feature or Epic, every story below it) or of a test suite: key figures, a Green, Amber or Red status with a Go or No-Go recommendation from fixed exit criteria, results by story, test case results, defects, residual risks and a sign-off table. The card offers Word, PDF and Excel, and attaching the Word file to the work item with its SHA-256. StrideAI calculates everything; don't repeat the document in text.",
    {
      id: { type: "integer", description: "The story, Feature or Epic to report on" },
      planId: { type: "integer", description: "With suiteId, report on a test suite instead" },
      suiteId: { type: "integer" },
    },
  ),
];

export const testReportTools: ToolModule = {
  tools: TEST_REPORT_TOOLS,
  label: (name, args) =>
    name === CREATE_TEST_REPORT ? t("trepTool", { id: String(args.id ?? args.workItemId ?? args.suiteId ?? "") }) : undefined,
  run: async (ctx, name, args) => (await import("./toolsTestReport")).runTestReportTool(ctx, name, args),
};
