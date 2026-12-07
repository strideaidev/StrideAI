import type { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import {
  ANALYZE_DELIVERY,
  ANALYZE_TOOLS,
  APPLY_TASK_TEMPLATE,
  CHECK_CHECKLIST,
  CHECK_ITEM_QUALITY,
  CHECK_TEST_COVERAGE,
  CHECKLIST_TOOLS,
  COVERAGE_TOOLS,
  DESCRIBE_PULL_REQUEST,
  DESCRIBE_TOOLS,
  DRAFT_SPRINT_GOAL,
  ESTIMATE_TOOLS,
  FIND_IMPLEMENTATION,
  FIND_TOOLS,
  GOAL_TOOLS,
  IMPROVE_TOOLS,
  INSPECT_BUG,
  INSPECT_TOOLS,
  IMPROVE_WORK_ITEM,
  QUALITY_TOOLS,
  RELEASE_NOTES_TOOLS,
  SUGGEST_ESTIMATE,
  TEMPLATE_TOOLS,
  WRITE_RELEASE_NOTES,
} from "./definitions";

/** Each action's pipeline, loaded on first use so its prompts stay out of the page's first download. */
const LOADERS: Record<string, () => Promise<ToolModule>> = {
  [SUGGEST_ESTIMATE]: async () => (await import("../estimate/toolsEstimate")).estimateTools,
  [CHECK_TEST_COVERAGE]: async () => (await import("../coverage/toolsCoverage")).coverageTools,
  [IMPROVE_WORK_ITEM]: async () => (await import("../improve/toolsImprove")).improveTools,
  [FIND_IMPLEMENTATION]: async () => (await import("../improve/toolsFind")).findTools,
  [ANALYZE_DELIVERY]: async () => (await import("../analyze/toolsAnalyze")).analyzeTools,
  [INSPECT_BUG]: async () => (await import("../inspect/toolsInspect")).inspectTools,
  [DESCRIBE_PULL_REQUEST]: async () => (await import("../prDescribe/toolsDescribe")).describeTools,
  [WRITE_RELEASE_NOTES]: async () => (await import("../releaseNotes/toolsReleaseNotes")).releaseNotesTools,
  [CHECK_ITEM_QUALITY]: async () => (await import("../health/toolsItemQuality")).itemQualityTools,
  [APPLY_TASK_TEMPLATE]: async () => (await import("../taskTemplates/toolsTemplates")).templateTools,
  [DRAFT_SPRINT_GOAL]: async () => (await import("../sprintGoals/toolsGoal")).goalTools,
  [CHECK_CHECKLIST]: async () => (await import("../checklists/toolsChecklist")).checklistTools,
};
const LABELS: Record<string, Parameters<typeof t>[0]> = {
  [SUGGEST_ESTIMATE]: "toolEstimate",
  [CHECK_TEST_COVERAGE]: "toolCoverage",
  [IMPROVE_WORK_ITEM]: "toolImprove",
  [FIND_IMPLEMENTATION]: "toolFind",
  [INSPECT_BUG]: "toolInspectBug",
  [ANALYZE_DELIVERY]: "toolAnalyze",
  [DESCRIBE_PULL_REQUEST]: "toolDescribe",
  [CHECK_ITEM_QUALITY]: "toolItemQuality",
  [APPLY_TASK_TEMPLATE]: "toolTemplates",
  [DRAFT_SPRINT_GOAL]: "toolSprintGoal",
  [CHECK_CHECKLIST]: "toolChecklist",
};

export const oneClickTools: ToolModule = {
  tools: [
    ...ESTIMATE_TOOLS,
    ...COVERAGE_TOOLS,
    ...IMPROVE_TOOLS,
    ...FIND_TOOLS,
    ...INSPECT_TOOLS,
    ...ANALYZE_TOOLS,
    ...DESCRIBE_TOOLS,
    ...RELEASE_NOTES_TOOLS,
    ...QUALITY_TOOLS,
    ...TEMPLATE_TOOLS,
    ...GOAL_TOOLS,
    ...CHECKLIST_TOOLS,
  ],
  label: (name, args) =>
    name === WRITE_RELEASE_NOTES
      ? t("toolReleaseNotes", { sprint: String(args.sprint ?? "") })
      : LABELS[name]
        ? t(LABELS[name], { id: String(args.id ?? "") })
        : undefined,
  run: async (ctx, name, args) => (LOADERS[name] ? (await LOADERS[name]()).run(ctx, name, args) : undefined),
};
