import { DELIVERY_ANALYSIS_FEATURES, runDeliveryAnalysis } from "../../src/features/delivery/analytics";
import { DELIVERY_TOOL_FEATURES, deliveryTools } from "../../src/features/delivery/delivery";
import { DELIVERY_MESSAGES } from "../../src/features/delivery/messages";

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700));
  }
}

function throws(task: () => unknown): boolean {
  try {
    task();
    return false;
  } catch {
    return true;
  }
}

function metricTone(operation: string, input: Record<string, unknown>, label: string) {
  return runDeliveryAnalysis(operation, input).metrics.find((metric) => metric.label === label)?.tone;
}

const noEvidenceReadiness = runDeliveryAnalysis("get_release_readiness", {
  requiredLayers: ["e2e", "api"],
  features: [
    {
      id: 21,
      title: "Checkout",
      stories: [{ id: 22, title: "Pay", stateCategory: "Completed", criteria: "Payment succeeds", owner: "Alex" }],
      bugs: [],
      tests: [],
    },
  ],
});

check(
  "readiness: missing tests and sign-off never green",
  noEvidenceReadiness.tables[0].rows[0].cells[7] !== "Ready" &&
    noEvidenceReadiness.metrics.find((metric) => metric.label === "Ready features")?.value === "0/1" &&
    noEvidenceReadiness.matrix?.rows[0].values.every((value) => value === null),
);
check(
  "readiness: a fully evidenced feature can be ready",
  runDeliveryAnalysis("get_release_readiness", {
    requiredLayers: ["e2e", "api"],
    features: [
      {
        id: 20,
        title: "Checkout",
        signedOff: true,
        stories: [{ id: 21, title: "Authorize payment", stateCategory: "Completed", criteria: "Payment is authorized", owner: "Alex" }],
        bugs: [],
        tests: [
          { layer: "e2e", cases: 1, passed: 1, failed: 0 },
          { layer: "api", cases: 2, passed: 2, failed: 0 },
        ],
      },
    ],
  }).tables[0].rows[0].cells[7] === "Ready",
);
check(
  "readiness: completion state categories are required instead of state-label assumptions",
  runDeliveryAnalysis("get_release_readiness", {
    features: [
      {
        title: "Unmapped",
        stories: [{ id: 1, title: "Story", state: "Done" }],
        bugs: [],
        signedOff: true,
        tests: [{ layer: "api", cases: 1, passed: 1, failed: 0 }],
      },
    ],
  }).tables[0].rows[0].cells[7] !== "Ready",
);

const unsafeAcceptance = runDeliveryAnalysis("review_acceptance", {
  workItem: { id: 42, title: "Checkout" },
  criteria: [{ text: "Payment is authorized" }, { text: "Receipt is sent" }],
  evidence: [
    { criterionIndex: 0, source: "test", outcome: "passed", explicit: true, label: "Authorization test with exact criterion text" },
    { criterionIndex: 0, source: "pr", delivered: true, explicit: true, label: "PR description with exact criterion text" },
  ],
  deliveredPullRequests: [{ id: 80, title: "Checkout implementation" }],
  completionState: "Closed",
});
check(
  "acceptance: incomplete criterion evidence emits no state action",
  !unsafeAcceptance.actions?.some((action) => action.tool === "update_work_item"),
);

const safeAcceptance = runDeliveryAnalysis("review_acceptance", {
  workItem: { id: 42, title: "Checkout" },
  criteria: [{ text: "Payment is authorized" }],
  evidence: [
    { criterionIndex: 0, source: "test", outcome: "passed", explicit: true, label: "Authorization test with exact criterion text" },
    { criterionIndex: 0, source: "pr", delivered: true, explicit: true, label: "PR description with exact criterion text" },
  ],
  deliveredPullRequests: [{ id: 80, title: "Checkout implementation" }],
  completionState: "Closed",
});
check(
  "acceptance: complete delivered and passing evidence proposes only the mapped state for approval",
  safeAcceptance.actions?.length === 1 &&
    safeAcceptance.actions[0].tool === "update_work_item" &&
    (safeAcceptance.actions[0].args?.fields as Record<string, unknown>)["System.State"] === "Closed",
);
const inferredAcceptance = runDeliveryAnalysis("review_acceptance", {
  workItem: { id: 42, title: "Checkout" },
  criteria: [{ text: "Payment is authorized" }],
  evidence: [
    { criterionIndex: 0, source: "test", outcome: "passed", explicit: false, label: "Similar authorization test" },
    { criterionIndex: 0, source: "pr", delivered: true, explicit: false, label: "Related PR" },
  ],
  deliveredPullRequests: [{ id: 80, title: "Checkout implementation" }],
  completionState: "Closed",
});
check("acceptance: inferred matches do not authorize a state proposal", !inferredAcceptance.actions?.length);

const unmappedOutcomes = runDeliveryAnalysis("get_feature_outcomes", {
  fieldMappings: {},
  outcomes: [{ id: 71, title: "New dashboard", values: {} }],
});
check(
  "outcomes: optional fields remain unknown when unmapped",
  unmappedOutcomes.metrics.find((metric) => metric.label === "Outcome fields mapped")?.value === "0/3" &&
    unmappedOutcomes.tables[0].rows[0].cells.slice(1, 4).every((value) => value === "Unknown") &&
    unmappedOutcomes.tables[0].rows[0].cells[4] === "Not assessed",
);

function sprintInput(createdCount: number, remainingWork: number, capacity: number, blockedAge?: number) {
  const asOf = "2026-11-18T12:00:00Z";
  return {
    asOf,
    sprint: { name: "Sprint 8", start: "2026-11-01" },
    capacity: { remainingHours: capacity, totalHours: 200 },
    items: Array.from({ length: 5 }, (_, index) => ({
      id: index + 1,
      type: "Task",
      title: `Task ${index + 1}`,
      state: "Active",
      stateCategory: "InProgress",
      assignedTo: index ? "Ada" : "Unassigned",
      blocked: blockedAge !== undefined && index === 0,
      blockedSince: blockedAge !== undefined && index === 0 ? new Date(Date.parse(asOf) - blockedAge * 86_400_000).toISOString() : "",
      createdDate: index < createdCount ? "2026-11-02T00:00:00Z" : "2026-10-10T00:00:00Z",
      changedDate: "2026-11-17T00:00:00Z",
      remainingWork: remainingWork / 5,
    })),
  };
}

const churn20 = runDeliveryAnalysis("get_sprint_risks", sprintInput(1, 50, 100));
const churn40 = runDeliveryAnalysis("get_sprint_risks", sprintInput(2, 50, 100));
check(
  "sprint risk: scope-churn thresholds are exact at 20% and 40%",
  churn20.metrics.find((metric) => metric.label === "Scope churn proxy")?.tone === "warning" &&
    churn40.metrics.find((metric) => metric.label === "Scope churn proxy")?.tone === "critical",
);
check(
  "sprint risk: WIP/capacity is good below 80%, warning at 80% and 100%, critical strictly above 100%",
  metricTone("get_sprint_risks", sprintInput(0, 79, 100), "Remaining work / capacity") === "good" &&
    metricTone("get_sprint_risks", sprintInput(0, 80, 100), "Remaining work / capacity") === "warning" &&
    metricTone("get_sprint_risks", sprintInput(0, 100, 100), "Remaining work / capacity") === "warning" &&
    metricTone("get_sprint_risks", sprintInput(0, 101, 100), "Remaining work / capacity") === "critical",
);
check(
  "sprint risk: positive remaining work with zero capacity is critical, not unknown",
  metricTone("get_sprint_risks", sprintInput(0, 1, 0), "Remaining work / capacity") === "critical",
);
const blockedOne = runDeliveryAnalysis("get_sprint_risks", sprintInput(0, 50, 100, 1));
const blockedTwo = runDeliveryAnalysis("get_sprint_risks", sprintInput(0, 50, 100, 2));
const blockedFive = runDeliveryAnalysis("get_sprint_risks", sprintInput(0, 50, 100, 5));
check(
  "sprint risk: blocked age warns at 2 days and turns critical at 5",
  blockedOne.findings.find((finding) => finding.text.includes("#1 has been blocked"))?.tone === "neutral" &&
    blockedTwo.findings.find((finding) => finding.text.includes("#1 has been blocked"))?.tone === "warning" &&
    blockedFive.findings.find((finding) => finding.text.includes("#1 has been blocked"))?.tone === "critical",
);

const impediments = runDeliveryAnalysis("get_impediments", {
  asOf: "2026-11-18T12:00:00Z",
  sprint: { name: "Sprint 8" },
  capacity: {},
  items: [
    {
      id: 93,
      title: "Manual dependency",
      type: "Task",
      state: "Active",
      stateCategory: "InProgress",
      assignedTo: "",
      blocked: false,
      manual: true,
    },
  ],
});
check(
  "impediments: manual entries are distinct and only propose the existing comment action",
  impediments.tables[0].rows[0].cells[6] === "Manual" &&
    impediments.actions?.[0].tool === "add_work_item_comment" &&
    !impediments.actions?.some((action) => action.tool === "update_work_item"),
);

const retrospective = runDeliveryAnalysis("get_retro_facts", {
  asOf: "2026-11-18",
  sprintReport: {
    sprint: { name: "Sprint 8" },
    since: "2026-11-17",
    totals: { proposed: 1, inProgress: 2, resolved: 0, completed: 3, removed: 0 },
    points: { total: 13, done: 8 },
    attention: { blocked: { count: 1, items: [{ id: 1 }] }, stale: { count: 0, items: [] }, unassigned: { count: 1, items: [] } },
    recent: { added: { count: 2, items: [] } },
  },
});
check(
  "retro facts: observed counts include document and wiki proposal actions",
  retrospective.metrics.find((metric) => metric.label === "Completed items")?.value === 3 &&
    retrospective.actions?.some((action) => action.tool === "create_document") &&
    retrospective.actions?.some((action) => action.tool === "save_wiki_page"),
);

const operationNames = Object.keys(DELIVERY_ANALYSIS_FEATURES).sort();
check(
  "feature allowlist: tool and pure-analysis feature mappings agree",
  JSON.stringify(operationNames) === JSON.stringify(Object.keys(DELIVERY_TOOL_FEATURES).sort()) &&
    operationNames.every(
      (operation) =>
        ["product-owner", "scrum-master"].includes(DELIVERY_ANALYSIS_FEATURES[operation]) &&
        DELIVERY_ANALYSIS_FEATURES[operation] === DELIVERY_TOOL_FEATURES[operation],
    ),
);
check(
  "delivery tools: exposes exactly the eight requested read-only tools",
  JSON.stringify(deliveryTools.tools.map((tool) => tool.function.name).sort()) === JSON.stringify(operationNames) &&
    deliveryTools.writeTools === undefined,
);
check(
  "analysis: unknown operations throw",
  throws(() => runDeliveryAnalysis("free_feature_route", {})),
);
check(
  "analysis: oversized datasets are rejected",
  throws(() => runDeliveryAnalysis("get_release_readiness", { features: Array.from({ length: 151 }, () => ({})) })),
);
const localeKeys = Object.keys(DELIVERY_MESSAGES.en).sort().join("|");
check(
  "messages: all five locales expose identical keys",
  [DELIVERY_MESSAGES.de, DELIVERY_MESSAGES.es, DELIVERY_MESSAGES.fr, DELIVERY_MESSAGES.tr].every(
    (messages) => Object.keys(messages).sort().join("|") === localeKeys,
  ),
);

if (failures) process.exitCode = 1;
