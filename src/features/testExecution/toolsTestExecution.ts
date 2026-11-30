import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { requireId, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { loadTestExecution } from "./loadTestExecution";

export const GET_TEST_EXECUTION = "get_test_execution";

const TOOLS: ToolDefinition[] = [
  defineTool(
    GET_TEST_EXECUTION,
    "Manual test execution of a work item, without opening Test Plans: the test cases linked to it (Tested By) and, for a feature or epic, to every item below it, with their latest outcome in every test plan (passed, failed, blocked, in progress, not run), the pass rate, how many runs remain, runs needed per working day to finish by the item's target date or iteration end, the pace of the last five working days, the projected finish, a rollup per child, children without tests, and the most recent runs with who ran them. Use it for 'how is testing going on #123', 'what failed', 'are we on track to finish testing', or test status of a story, feature or epic. The card shows the numbers; in text, say what blocks it and whether the pace is enough.",
    { id: { type: "integer", description: "The story, bug, feature or epic." } },
    ["id"],
  ),
];

export const testExecutionTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    return name === GET_TEST_EXECUTION ? t("toolTestExecution", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== GET_TEST_EXECUTION) return undefined;
    const report = await loadTestExecution(ctx.project, requireId(args.id));
    return {
      ...report,
      ...(report.pointsError === "denied"
        ? { note: "The viewer can't read test plans, so outcomes are missing; say they need access to view test plans." }
        : {}),
    };
  },
};
