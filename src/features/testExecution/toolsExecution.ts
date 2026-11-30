import { optionalId, optionalString, requireId, ToolArgs, ToolContext } from "../../assistant/toolkit";
import { isDay } from "./execution";
import { ExecutionSource, loadExecution } from "./loadExecution";
import { buildReport, reportBrief } from "./report";
import { executionHeadline } from "./executionStrip";
import { t } from "../../i18n";

function day(value: unknown, name: string): string | undefined {
  const text = optionalString(value);
  if (text === undefined) return undefined;
  if (!isDay(text)) throw new Error(`'${text}' is not a ${name} in YYYY-MM-DD format.`);
  return text;
}

/** The source the arguments ask for: a suite, several items, or one item. */
export function executionSource(args: ToolArgs): ExecutionSource {
  const planId = optionalId(args.planId);
  const suiteId = optionalId(args.suiteId);
  if (planId || suiteId) {
    if (!planId || !suiteId) throw new Error("Give both planId and suiteId to track a test suite.");
    return { kind: "suite", planId, suiteId, recursive: args.includeChildSuites !== false };
  }
  const list = Array.isArray(args.ids) ? args.ids.map(requireId).slice(0, 20) : [];
  if (list.length) return { kind: "items", ids: list };
  // The one-click panel passes the open item as id.
  return { kind: "items", ids: [requireId(args.workItemId ?? args.id)] };
}

export async function runTestExecutionTool(ctx: ToolContext, name: string, args: ToolArgs): Promise<unknown> {
  if (name !== "get_test_execution") throw new Error(`Unknown tool ${name}.`);
  const loaded = await loadExecution(ctx.project, executionSource(args), {
    history: true,
    ...(day(args.startDate, "start date") ? { start: day(args.startDate, "start date") } : {}),
    ...(day(args.targetDate, "target date") ? { target: day(args.targetDate, "target date") } : {}),
  });
  const report = buildReport(loaded);
  const status = report.tracker?.forecast.status;
  const line = [executionHeadline(report), status === "onTrack" ? t("texOnTrack") : status === "atRisk" ? t("texAtRisk") : ""];
  // brief is the line the one-click panel shows, in the reader's language; summary spells the forecast out for the model.
  return { ...report, brief: line.filter(Boolean).join(" · "), summary: reportBrief(report) };
}
