import { ActionKind } from "../settings/settingsStore";
import { ToolDefinition } from "./chatClient";
import { ToolModule } from "./toolkit";
import { workItemTools } from "./tools/definitions/workItems";
import { sprintTools } from "./tools/definitions/sprints";
import { codeTools } from "./tools/definitions/code";
import { memoryTools } from "./tools/definitions/memory";
import { testTools } from "./tools/definitions/tests";
import { pullRequestTools } from "./tools/definitions/pullRequests";
import { pipelineTools } from "./tools/definitions/pipelines";
import { backlogTools } from "./tools/definitions/backlog";
import { wikiTools } from "./tools/definitions/wiki";
import { gitTools } from "./tools/definitions/git";
import { pipelineInsightTools } from "./tools/definitions/pipelineInsights";
import { docTools } from "../features/documents/definitions";
import { metricTools } from "../features/metrics/definitions";
import { pokerTools } from "../features/poker/definitions";
import { safeTools } from "../features/safe/definitions";
import { securityTools } from "../features/security/definitions";
import { timelineTools } from "../features/timeline/definitions";
import { capacityTools } from "../features/capacity/toolsCapacity";
import { realTimeTools } from "../features/realTime/definitions";
import { catchUpTools } from "../features/deliveryTrack/definitions";
import { maturityTools } from "../features/maturity/definitions";
import { healthTools } from "../features/health/toolsHealth";
import { intakeTools } from "../features/intake/toolsIntake";
import { backlogDesignTools } from "../features/backlogDesign/toolsBacklogDesign";
import { breakdownTools } from "../features/breakdown/toolsBreakdown";
import { visualizeTools } from "../features/visualize/toolsVisualize";
import { wireframeTools } from "../features/wireframe/definitions";
import { bulkTools } from "../features/bulk/toolsBulk";
import { discoveryTools } from "../features/discovery/toolsDiscovery";
import { impactTools } from "../features/impact/toolsImpact";
import { groundingTools } from "../features/grounding/toolsGrounding";
import { productKnowledgeTools } from "../features/productKnowledge/toolsKnowledge";
import { rewriteTools } from "../features/rewrite/toolsRewrite";
import { oneClickTools } from "../features/oneClick/lazyTools";
import { qualityTools, deliveryTools, portfolioTools } from "../features/rolePacks/lazyTools";
import { testExecutionTools } from "../features/testExecution/definitions";
import { testRunTools } from "../features/testRun/definitions";
import { testReportTools } from "../features/testReport/definitions";
import { dashboardTools } from "../features/dashboards/definitions";
import { alertTools } from "../features/alerts/definitions";

/** Every tool the agent can call, grouped by module, in the order the model sees them. A new feature adds its module here. */
export const TOOL_MODULES: readonly ToolModule[] = [
  workItemTools,
  sprintTools,
  codeTools,
  memoryTools,
  testTools,
  testExecutionTools,
  testRunTools,
  testReportTools,
  pullRequestTools,
  pipelineTools,
  backlogTools,
  wikiTools,
  productKnowledgeTools,
  gitTools,
  pipelineInsightTools,
  timelineTools,
  capacityTools,
  realTimeTools,
  catchUpTools,
  maturityTools,
  metricTools,
  docTools,
  pokerTools,
  safeTools,
  securityTools,
  healthTools,
  intakeTools,
  backlogDesignTools,
  breakdownTools,
  oneClickTools,
  visualizeTools,
  wireframeTools,
  bulkTools,
  discoveryTools,
  impactTools,
  groundingTools,
  rewriteTools,
  qualityTools,
  deliveryTools,
  portfolioTools,
  dashboardTools,
  alertTools,
];

export const ALL_TOOLS: readonly ToolDefinition[] = TOOL_MODULES.flatMap((entry) => entry.tools);
export const WRITE_ACTIONS: Readonly<Record<string, ActionKind>> = Object.assign(
  {},
  ...TOOL_MODULES.map((entry) => entry.writeTools || {}),
);

const MODULE_OF = new Map(TOOL_MODULES.flatMap((entry) => entry.tools.map((tool) => [tool.function.name, entry] as const)));

export function toolModule(name: string): ToolModule | undefined {
  return MODULE_OF.get(name);
}
