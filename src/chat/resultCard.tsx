import * as React from "react";
import { CardModule, Dict, ToolCardContext } from "./cards";
import { coreCards } from "./cardsCore";
import { plusCards } from "./cardsPlus";
import { docCards } from "../features/documents/cardsDocs";
import { metricCards } from "../features/metrics/cardsMetrics";
import { pokerCards } from "../features/poker/cardsPoker";
import { safeCards } from "../features/safe/cardsSafe";
import { securityCards } from "../features/security/cardsSecurity";
import { timelineCards } from "../features/timeline/cardsTimeline";
import { capacityCards } from "../features/capacity/cardsCapacity";
import { realTimeCards } from "../features/realTime/cardsRealTime";
import { catchUpCards } from "../features/deliveryTrack/cardsCatchUp";
import { maturityCards } from "../features/maturity/cardsMaturity";
import { healthCards } from "../features/health/cardsHealth";
import { itemQualityCards } from "../features/health/cardsItemQuality";
import { intakeCards } from "../features/intake/cardsIntake";
import { backlogDesignCards } from "../features/backlogDesign/cardsBacklogDesign";
import { breakdownCards } from "../features/breakdown/cardsBreakdown";
import { estimateCards } from "../features/estimate/cardsEstimate";
import { coverageCards } from "../features/coverage/cardsCoverage";
import { improveCards } from "../features/improve/cardsImprove";
import { inspectCards } from "../features/inspect/cardsInspect";
import { findCards } from "../features/improve/cardsFind";
import { analyzeCards } from "../features/analyze/cardsAnalyze";
import { describeCards } from "../features/prDescribe/cardsDescribe";
import { releaseNotesCards } from "../features/releaseNotes/cardsReleaseNotes";
import { visualizeCards } from "../features/visualize/cardsVisualize";
import { wireframeCards } from "../features/wireframe/cardsWireframe";
import { bulkCards } from "../features/bulk/cardsBulk";
import { discoveryCards } from "../features/discovery/cardsDiscovery";
import { impactCards } from "../features/impact/cardsImpact";
import { groundingCards } from "../features/grounding/cardsGrounding";
import { rewriteCards } from "../features/rewrite/cardsRewrite";
import { rolePackCards } from "../features/rolePacks/cardsRolePacks";
import { testExecutionCards } from "../features/testExecution/executionView";
import { testRunCards } from "../features/testRun/cardsTestRun";
import { templateCards } from "../features/taskTemplates/cardsTemplates";
import { goalCards } from "../features/sprintGoals/cardsGoal";
import { checklistCards } from "../features/checklists/cardsChecklist";

/** Every card, grouped by feature. A new feature adds its module here. */
const CARD_MODULES: readonly CardModule[] = [
  coreCards,
  plusCards,
  timelineCards,
  capacityCards,
  realTimeCards,
  catchUpCards,
  maturityCards,
  metricCards,
  docCards,
  pokerCards,
  safeCards,
  securityCards,
  healthCards,
  itemQualityCards,
  intakeCards,
  backlogDesignCards,
  breakdownCards,
  estimateCards,
  coverageCards,
  improveCards,
  findCards,
  inspectCards,
  analyzeCards,
  describeCards,
  releaseNotesCards,
  visualizeCards,
  wireframeCards,
  bulkCards,
  discoveryCards,
  impactCards,
  groundingCards,
  rewriteCards,
  rolePackCards,
  testExecutionCards,
  testRunCards,
  templateCards,
  goalCards,
  checklistCards,
];

const MODULE_OF = new Map(CARD_MODULES.flatMap((entry) => entry.tools.map((tool) => [tool, entry] as const)));

/** Tools whose results show as a card, so the model only writes a short summary next to it. */
export const CARD_TOOLS: ReadonlySet<string> = new Set(MODULE_OF.keys());

const renderCard = (name: string, data: Dict, collapsed = false) => MODULE_OF.get(name)?.render(name, data, collapsed) ?? null;

/** Shows a tool's JSON result as its card; nothing for errors, declined calls, and tools without a card. */
export function ResultCard({ name, content, collapsed }: { name: string; content: string; collapsed: boolean }): React.JSX.Element | null {
  const data = React.useMemo(() => {
    try {
      const value = JSON.parse(content) as unknown;
      return value && typeof value === "object" && !Array.isArray(value) && !("error" in value) && !("declined" in value)
        ? (value as Dict)
        : undefined;
    } catch {
      return undefined;
    }
  }, [content]);
  if (!data) return null;
  return <ToolCardContext.Provider value={renderCard}>{renderCard(name, data, collapsed)}</ToolCardContext.Provider>;
}
