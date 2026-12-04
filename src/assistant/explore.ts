import { MessageKey, t } from "../i18n";
import { allSkills, BUILT_IN_SKILL_IDS, matchedSkills } from "./skills";

/** Built-in skills the project turned off (absent from allSkills). */
const disabled = () => {
  const on = new Set(allSkills().map((skill) => skill.id as string));
  return new Set(BUILT_IN_SKILL_IDS.filter((id) => !on.has(id)));
};
import type { Role, TeamPrompt } from "../settings/settingsStore";

export interface SuggestedCard {
  key: string;
  title: string;
  detail: string;
  prompt: string;
  team: boolean;
  badge?: string;
  pinned?: boolean;
}

export function teamPromptCard(prompt: TeamPrompt): SuggestedCard {
  return {
    key: `team-${prompt.id}`,
    title: prompt.title,
    detail: prompt.prompt.length > 90 ? `${prompt.prompt.slice(0, 88)}…` : prompt.prompt,
    prompt: prompt.prompt,
    team: true,
    ...(prompt.category ? { badge: prompt.category } : {}),
    ...(prompt.pinned ? { pinned: true } : {}),
  };
}

export type ExploreGroup = "charts" | "sprints" | "safe" | "items" | "code";
/** What a capability gives back, so people know whether they'll get a chart, a board, a document, or a change to approve. */
export type ExploreKind = "chart" | "board" | "document" | "session" | "change" | "answer";

export const EXPLORE_GROUPS: { id: ExploreGroup; label: MessageKey }[] = [
  { id: "charts", label: "exploreCharts" },
  { id: "sprints", label: "exploreSprints" },
  { id: "safe", label: "exploreSafe" },
  { id: "items", label: "exploreItems" },
  { id: "code", label: "exploreCode" },
];

export const KIND_LABELS: Record<ExploreKind, MessageKey> = {
  chart: "kindChart",
  board: "kindBoard",
  document: "kindDocument",
  session: "kindSession",
  change: "kindChange",
  answer: "kindAnswer",
};

interface Spec {
  id: string;
  group: ExploreGroup;
  kind: ExploreKind;
  title: MessageKey;
  detail: MessageKey;
  prompt: MessageKey;
  /** Put the prompt in the message box to finish it instead of sending it. */
  edit?: boolean;
  requires?: string[];
  /** Starts from a file the person picks instead of a message: the card opens the file picker. */
  upload?: boolean;
  /** Extra words the search finds it by, such as where people keep their files. */
  words?: MessageKey;
}

const SPECS: Spec[] = [
  {
    id: "roleQuality",
    group: "items",
    kind: "board",
    title: "rolesQuality",
    detail: "rolesHint",
    prompt: "rolesQualityPrompt",
    requires: ["qa-quality", "tests"],
  },
  {
    id: "roleInsights",
    group: "code",
    kind: "chart",
    title: "rolesQualityInsights",
    detail: "rolesHint",
    prompt: "rolesInsightsPrompt",
    requires: ["qa-insights", "tests"],
  },
  {
    id: "rolePo",
    group: "items",
    kind: "board",
    title: "rolesPo",
    detail: "rolesHint",
    prompt: "rolesPoPrompt",
    requires: ["product-owner", "backlog"],
  },
  {
    id: "roleSm",
    group: "sprints",
    kind: "chart",
    title: "rolesSm",
    detail: "rolesHint",
    prompt: "rolesSmPrompt",
    requires: ["scrum-master", "sprints"],
  },
  {
    id: "roleManager",
    group: "charts",
    kind: "chart",
    title: "rolesManager",
    detail: "rolesHint",
    prompt: "rolesManagerPrompt",
    requires: ["manager", "charts"],
  },
  {
    id: "roleRte",
    group: "safe",
    kind: "board",
    title: "rolesRte",
    detail: "rolesHint",
    prompt: "rolesRtePrompt",
    requires: ["rte", "safe"],
  },
  {
    id: "rolePipeline",
    group: "code",
    kind: "chart",
    title: "rolesPipeline",
    detail: "rolesHint",
    prompt: "rolesPipelinePrompt",
    requires: ["pipeline-quality", "pipelines"],
  },
  { id: "timeline", group: "charts", kind: "chart", title: "capTimelineTitle", detail: "capTimelineDetail", prompt: "capTimelinePrompt" },
  { id: "roadmap", group: "charts", kind: "chart", title: "capRoadmapTitle", detail: "capRoadmapDetail", prompt: "capRoadmapPrompt" },
  { id: "burnup", group: "charts", kind: "chart", title: "capBurnupTitle", detail: "capBurnupDetail", prompt: "capBurnupPrompt" },
  { id: "cfd", group: "charts", kind: "chart", title: "capCfdTitle", detail: "capCfdDetail", prompt: "capCfdPrompt" },
  { id: "tiles", group: "charts", kind: "chart", title: "capTilesTitle", detail: "capTilesDetail", prompt: "capTilesPrompt" },
  { id: "flow", group: "charts", kind: "chart", title: "capFlowTitle", detail: "capFlowDetail", prompt: "capFlowPrompt" },
  {
    id: "document",
    group: "charts",
    kind: "document",
    title: "capDocumentTitle",
    detail: "capDocumentDetail",
    prompt: "capDocumentPrompt",
  },
  {
    id: "release",
    group: "charts",
    kind: "answer",
    title: "suggestReleaseTitle",
    detail: "suggestReleaseDetail",
    prompt: "suggestReleasePrompt",
  },
  {
    id: "standup",
    group: "sprints",
    kind: "answer",
    title: "suggestStandupTitle",
    detail: "suggestStandupDetail",
    prompt: "suggestStandupPrompt",
  },
  {
    id: "health",
    group: "sprints",
    kind: "answer",
    title: "suggestHealthTitle",
    detail: "suggestHealthDetail",
    prompt: "suggestHealthPrompt",
  },
  { id: "capacity", group: "sprints", kind: "answer", title: "capCapacityTitle", detail: "capCapacityDetail", prompt: "capCapacityPrompt" },
  { id: "poker", group: "sprints", kind: "session", title: "capPokerTitle", detail: "capPokerDetail", prompt: "capPokerPrompt" },
  {
    id: "confidence",
    group: "sprints",
    kind: "session",
    title: "capConfidenceTitle",
    detail: "capConfidenceDetail",
    prompt: "capConfidencePrompt",
  },
  { id: "rollover", group: "sprints", kind: "change", title: "capRolloverTitle", detail: "capRolloverDetail", prompt: "capRolloverPrompt" },
  { id: "piStatus", group: "safe", kind: "board", title: "capPiStatusTitle", detail: "capPiStatusDetail", prompt: "capPiStatusPrompt" },
  {
    id: "programBoard",
    group: "safe",
    kind: "board",
    title: "capProgramBoardTitle",
    detail: "capProgramBoardDetail",
    prompt: "capProgramBoardPrompt",
  },
  { id: "teamPlan", group: "safe", kind: "board", title: "capTeamPlanTitle", detail: "capTeamPlanDetail", prompt: "capTeamPlanPrompt" },
  { id: "wsjf", group: "safe", kind: "board", title: "capWsjfTitle", detail: "capWsjfDetail", prompt: "capWsjfPrompt" },
  {
    id: "objectives",
    group: "safe",
    kind: "board",
    title: "capObjectivesTitle",
    detail: "capObjectivesDetail",
    prompt: "capObjectivesPrompt",
  },
  { id: "risks", group: "safe", kind: "board", title: "capRisksTitle", detail: "capRisksDetail", prompt: "capRisksPrompt" },
  {
    id: "createPi",
    group: "safe",
    kind: "change",
    title: "capCreatePiTitle",
    detail: "capCreatePiDetail",
    prompt: "capCreatePiPrompt",
    edit: true,
  },
  {
    id: "explain",
    group: "items",
    kind: "answer",
    title: "suggestExplainTitle",
    detail: "suggestExplainDetail",
    prompt: "suggestExplainPrompt",
  },
  {
    id: "breakdown",
    group: "items",
    kind: "change",
    title: "suggestBreakdownTitle",
    detail: "suggestBreakdownDetail",
    prompt: "suggestBreakdownPrompt",
  },
  {
    id: "backlogDoc",
    group: "items",
    kind: "change",
    title: "capBacklogDocTitle",
    detail: "capBacklogDocDetail",
    prompt: "backlogDocPrompt",
    requires: ["intake"],
    upload: true,
    words: "capBacklogDocWords",
  },
  { id: "tests", group: "items", kind: "change", title: "suggestTestsTitle", detail: "suggestTestsDetail", prompt: "suggestTestsPrompt" },
  {
    id: "refine",
    group: "items",
    kind: "answer",
    title: "suggestRefineTitle",
    detail: "suggestRefineDetail",
    prompt: "suggestRefinePrompt",
  },
  {
    id: "duplicates",
    group: "items",
    kind: "answer",
    title: "capDuplicatesTitle",
    detail: "capDuplicatesDetail",
    prompt: "capDuplicatesPrompt",
  },
  { id: "bug", group: "items", kind: "change", title: "capBugTitle", detail: "capBugDetail", prompt: "capBugPrompt", edit: true },
  {
    id: "review",
    group: "code",
    kind: "answer",
    title: "suggestReviewTitle",
    detail: "suggestReviewDetail",
    prompt: "suggestReviewPrompt",
  },
  {
    id: "pipelines",
    group: "code",
    kind: "answer",
    title: "suggestPipelinesTitle",
    detail: "suggestPipelinesDetail",
    prompt: "suggestPipelinesPrompt",
  },
  { id: "plan", group: "code", kind: "answer", title: "suggestPlanTitle", detail: "suggestPlanDetail", prompt: "suggestPlanPrompt" },
  {
    id: "implement",
    group: "code",
    kind: "change",
    title: "capImplementTitle",
    detail: "capImplementDetail",
    prompt: "capImplementPrompt",
  },
  {
    id: "pipelineHealth",
    group: "code",
    kind: "answer",
    title: "capPipelineHealthTitle",
    detail: "capPipelineHealthDetail",
    prompt: "capPipelineHealthPrompt",
  },
  { id: "compare", group: "code", kind: "answer", title: "capCompareTitle", detail: "capCompareDetail", prompt: "capComparePrompt" },
  { id: "yaml", group: "code", kind: "answer", title: "capYamlTitle", detail: "capYamlDetail", prompt: "capYamlPrompt", edit: true },
  { id: "security", group: "code", kind: "board", title: "capSecurityTitle", detail: "capSecurityDetail", prompt: "capSecurityPrompt" },
  {
    id: "prSecurity",
    group: "code",
    kind: "answer",
    title: "capPrSecurityTitle",
    detail: "capPrSecurityDetail",
    prompt: "capPrSecurityPrompt",
  },
];

export interface Capability {
  id: string;
  group: ExploreGroup;
  kind: ExploreKind;
  title: string;
  detail: string;
  prompt: string;
  edit: boolean;
  /** Starts from a file the person picks: the card opens the file picker instead of sending the prompt. */
  upload?: boolean;
  /** Extra words the search finds it by. */
  words?: string;
}

/** Everything StrideAI can do, in the current interface language. */
export function capabilities(): Capability[] {
  const off = disabled();
  return SPECS.filter((spec) => [...(spec.requires ?? []), ...matchedSkills(t(spec.prompt))].every((skill) => !off.has(skill))).map(
    (spec) => ({
      id: spec.id,
      group: spec.group,
      kind: spec.kind,
      title: t(spec.title),
      detail: t(spec.detail),
      prompt: t(spec.prompt),
      edit: !!spec.edit,
      ...(spec.upload ? { upload: true } : {}),
      ...(spec.words ? { words: t(spec.words) } : {}),
    }),
  );
}

/** Prompts that end with # or ! wait for a work item or pull request, so they go to the message box instead of being sent. */
export function needsInput(prompt: string): boolean {
  return /[#!]\s*$/.test(prompt);
}

export const ROLE_LABELS: Record<Role, MessageKey> = {
  developer: "roleDeveloper",
  devops: "roleDevOps",
  scrumMaster: "roleScrumMaster",
  productOwner: "roleProductOwner",
  manager: "roleManager",
  tester: "roleTester",
  rte: "roleRte",
};

/** The capabilities each role starts with, most useful first. */
export const ROLE_QUICK_STARTS: Record<Role, string[]> = {
  developer: ["plan", "implement", "review", "pipelines", "explain", "yaml"],
  devops: ["rolePipeline", "pipelines", "pipelineHealth", "yaml", "security", "release"],
  scrumMaster: ["roleSm", "standup", "health", "capacity", "poker", "rollover"],
  productOwner: ["rolePo", "refine", "breakdown", "burnup", "roadmap", "wsjf"],
  manager: ["roleManager", "roadmap", "tiles", "document", "flow", "timeline"],
  tester: ["roleQuality", "roleInsights", "tests", "bug", "pipelineHealth", "explain"],
  rte: ["roleRte", "piStatus", "programBoard", "teamPlan", "objectives", "risks"],
};

export function quickStarts(role: Role): Capability[] {
  const all = capabilities();
  return ROLE_QUICK_STARTS[role]
    .map((id) => all.find((capability) => capability.id === id))
    .filter((capability): capability is Capability => !!capability);
}

/** Next steps offered under a card when the answer doesn't suggest its own. */
const FOLLOW_UPS: Record<string, MessageKey[]> = {
  get_timeline: ["nextTimelineLate", "nextTimelineWhatIf"],
  get_burnup: ["nextBurnupScope", "nextReport"],
  get_cumulative_flow: ["nextCfdStuck"],
  get_metric_tiles: ["nextTilesItems"],
  get_flow_metrics: ["nextFlowSlowest", "nextFlowForecast"],
  get_sprint_report: ["nextSprintBlocked", "nextSprintRollover"],
  check_backlog_quality: ["nextQualityCriteria", "nextQualityPoker"],
  score_backlog_health: ["nextHealthImprove", "nextHealthComments"],
  get_program_board: ["nextBoardFix", "nextPiRisks"],
  get_team_plan: ["nextTeamBalance"],
  get_wsjf: ["nextWsjfTop"],
  get_pi_objectives: ["nextObjectivesBehind"],
  get_risks: ["nextRisksOwners"],
  get_pi_status: ["nextPiBoard", "nextPiRisks"],
  get_security_overview: ["nextSecurityFirst", "nextSecurityBugs"],
  review_pull_request_security: ["nextPrSecurityComment"],
  create_document: ["nextDocShorter"],
};

export function followUps(tool: string): string[] {
  return (FOLLOW_UPS[tool] || []).map((key) => t(key));
}
