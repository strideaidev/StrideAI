const en = {
  toolReleaseReadiness:
    "Build an evidence-based release readiness board by feature from the selected sprint. Missing evidence is unknown, never green.",
  labelReleaseReadiness: "Checking release readiness",
  toolReviewAcceptance:
    "Review one work item's acceptance criteria against linked completed pull requests and actual Test Plan outcomes. Read-only; propose a state update only when every criterion has passing linked test evidence and a unique Completed state.",
  labelReviewAcceptance: "Reviewing acceptance evidence",
  toolFeatureOutcomes:
    "Read optional mapped hypothesis, KPI, and evidence fields for selected work items. Unmapped fields remain unknown; no outcome is inferred.",
  labelFeatureOutcomes: "Reading feature outcomes",
  toolDemoDigest:
    "Summarize completed pull requests, linked work items, and pipeline test outcomes in a date range since the last demo. Suggest a document or wiki action; do not write automatically.",
  labelDemoDigest: "Building the demo digest",
  toolSprintRisks:
    "Analyze sprint scope churn, WIP and capacity, blocked age, unassigned work, and likely carry-over using mapped state categories and explicit rules.",
  labelSprintRisks: "Checking sprint risks",
  toolImpediments:
    "List detected blocked work and optionally supplied manual work-item IDs, with observed or estimated age. Only suggest existing comment actions; do not write automatically.",
  labelImpediments: "Gathering impediments",
  toolRetroFacts:
    "Create a retrospective facts pack from the existing sprint report. Show observations, not inferred causes or sentiment; suggest document/wiki actions only.",
  labelRetroFacts: "Gathering retrospective facts",
  toolStandupBrief:
    "Create a daily stand-up brief from the existing sprint report's changes and attention lists. No assignments or updates are made.",
  labelStandupBrief: "Preparing the stand-up brief",
  readinessUnknown: "Unknown",
  readinessReady: "Ready",
  readinessAtRisk: "At risk",
  noEvidence: "No evidence",
  saveWikiAction: "Save facts to the wiki",
  createDocumentAction: "Preview as a document",
  observed: "Observed",
  inferred: "Inferred",
  notAssessed: "Not assessed",
};
export default en;
