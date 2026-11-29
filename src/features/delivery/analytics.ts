import type { RoleFeatureId, RoleReport, ReportTone } from "../rolePacks/report";

const MAX_FEATURES = 150;
const MAX_ITEMS = 800;
const MAX_TESTS = 4000;
const MAX_EVIDENCE = 1200;
const MAX_TEXT = 5000;
const MAX_INPUT_CHARS = 4_000_000;
const DAY = 86_400_000;

export const DELIVERY_ANALYSIS_FEATURES: Readonly<Record<string, RoleFeatureId>> = {
  get_release_readiness: "product-owner",
  review_acceptance: "product-owner",
  get_feature_outcomes: "product-owner",
  get_demo_digest: "product-owner",
  get_sprint_risks: "scrum-master",
  get_impediments: "scrum-master",
  get_retro_facts: "scrum-master",
  get_standup_brief: "scrum-master",
};

type Row = Record<string, unknown>;

function record(value: unknown, name: string): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${name} must be an object.`);
  return value as Row;
}

function list(value: unknown, name: string, maximum: number): Row[] {
  if (!Array.isArray(value) || value.length > maximum) throw new Error(`${name} must be an array of at most ${maximum} entries.`);
  return value.map((entry, index) => record(entry, `${name}[${index}]`));
}

function text(value: unknown, name: string, required = false): string {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${name} is required.`);
    return "";
  }
  if (typeof value !== "string" || value.length > MAX_TEXT) throw new Error(`${name} must be text of at most ${MAX_TEXT} characters.`);
  return value.trim();
}

function number(value: unknown, name: string, optional = false): number | undefined {
  if (value === undefined || value === null) {
    if (optional) return undefined;
    throw new Error(`${name} is required.`);
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error(`${name} must be a non-negative number.`);
  return value;
}

function id(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new Error("Work item IDs must be positive integers.");
  return value;
}

function bool(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") throw new Error("Boolean evidence must be true or false.");
  return value;
}

function validDate(value: unknown): number | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function rounded(value: number, digits = 1): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function toneForRisk(score: number, warning: number, critical: number): ReportTone {
  return score >= critical ? "critical" : score >= warning ? "warning" : "good";
}

function actionDocuments(title: string, summary: string, facts: string[], date: string): RoleReport["actions"] {
  const bullets = facts.length ? facts.map((fact) => `- ${fact}`).join("\n") : "- No matching facts were observed in the selected data.";
  const body = `# ${title}\n\n${summary}\n\n## Observed facts\n\n${bullets}\n`;
  return [
    {
      label: "Preview as a document",
      tool: "create_document",
      args: {
        title,
        template: title.toLowerCase().includes("retro") ? "retrospective" : "sprintReview",
        sections: [
          { heading: "Summary", text: summary },
          { heading: "Observed facts", text: bullets },
        ],
      },
    },
    {
      label: "Save facts to the wiki",
      tool: "save_wiki_page",
      args: { path: `/Delivery/${date}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, content: body, mode: "append" },
    },
  ];
}

function analysisReadiness(input: Row): RoleReport {
  const features = list(input.features, "features", MAX_FEATURES);
  const layerSet = new Set<string>();
  if (input.requiredLayers !== undefined && !Array.isArray(input.requiredLayers)) throw new Error("requiredLayers must be an array.");
  const requiredLayers = Array.isArray(input.requiredLayers)
    ? input.requiredLayers.map((layer, index) => text(layer, `requiredLayers[${index}]`, true)).slice(0, 20)
    : [];
  if (Array.isArray(input.requiredLayers) && input.requiredLayers.length > 20)
    throw new Error("requiredLayers may contain at most 20 entries.");
  for (const layer of requiredLayers) layerSet.add(layer);
  let totalItems = 0;
  let totalTests = 0;
  const normalized = features.map((feature) => {
    const stories = list(feature.stories ?? [], "feature.stories", MAX_ITEMS);
    const bugs = list(feature.bugs ?? [], "feature.bugs", MAX_ITEMS);
    const tests = list(feature.tests ?? [], "feature.tests", 100);
    totalItems += stories.length + bugs.length;
    totalTests += tests.length;
    if (totalItems > MAX_ITEMS) throw new Error(`The readiness dataset may contain at most ${MAX_ITEMS} scoped items.`);
    if (totalTests > MAX_TESTS) throw new Error(`The readiness dataset may contain at most ${MAX_TESTS} layer test entries.`);
    for (const test of tests) layerSet.add(text(test.layer, "test.layer", true));
    const idValue = id(feature.id);
    const scoped = stories.length;
    const done = stories.filter((story) => text(story.stateCategory, "story.stateCategory") === "Completed").length;
    const openBugs = bugs.filter((bug) => !["Completed", "Removed"].includes(text(bug.stateCategory, "bug.stateCategory"))).length;
    const signoff = bool(feature.signedOff);
    const hasScope = scoped > 0;
    const testsByLayer = new Map(tests.map((test) => [text(test.layer, "test.layer", true), test]));
    const layersToCheck = requiredLayers.length ? requiredLayers : [...testsByLayer.keys()];
    const layerDefinitionsKnown = requiredLayers.length > 0 && requiredLayers.every((layer) => layer.toLowerCase() !== "unknown");
    const hasTests =
      layerDefinitionsKnown &&
      layersToCheck.every((layer) => {
        const test = testsByLayer.get(layer);
        return !!test && number(test.cases, "test.cases")! > 0;
      });
    const testsPassed =
      hasTests &&
      layersToCheck.every((layer) => {
        const test = testsByLayer.get(layer);
        if (!test) return false;
        const cases = number(test.cases, "test.cases")!;
        const passed = number(test.passed, "test.passed", true);
        const failed = number(test.failed, "test.failed", true) || 0;
        return passed !== undefined && passed >= cases && failed === 0;
      });
    const risks = list(feature.risks ?? [], "feature.risks", 100);
    const missingCriteria = stories.filter((story) => !text(story.criteria, "story.criteria")).length;
    const missingOwners = stories.filter((story) => !text(story.owner, "story.owner")).length;
    const knownRisk = risks.length > 0 || openBugs > 0 || missingCriteria > 0 || missingOwners > 0 || signoff === false;
    const complete = hasScope && done === scoped;
    const fullyEvidenced = layerDefinitionsKnown && complete && hasTests && testsPassed && signoff === true && !knownRisk;
    const verdict = fullyEvidenced
      ? "Ready"
      : knownRisk || (hasScope && done < scoped) || tests.some((test) => (number(test.failed, "test.failed", true) || 0) > 0)
        ? "At risk"
        : "Unknown";
    const riskTexts = risks.map((risk) => text(risk.text, "risk.text", true));
    if (missingCriteria) riskTexts.push(`${missingCriteria} scoped story/stories lack acceptance criteria.`);
    if (missingOwners) riskTexts.push(`${missingOwners} scoped story/stories have no assigned owner.`);
    if (openBugs) riskTexts.push(`${openBugs} open bug(s) are in this feature's selected scope.`);
    const layerCounts = new Map(
      tests.map((test) => [
        text(test.layer, "test.layer", true),
        {
          cases: number(test.cases, "test.cases")!,
          passed: number(test.passed, "test.passed", true),
          failed: number(test.failed, "test.failed", true),
        },
      ]),
    );
    return {
      id: idValue,
      title: text(feature.title, "feature.title", true),
      url: text(feature.url, "feature.url"),
      stories,
      scoped,
      done,
      bugs: openBugs,
      signoff,
      layerCounts,
      testsPassed,
      verdict,
      riskTexts,
    };
  });
  const layers = [...layerSet].sort();
  const allStories = normalized.reduce((sum, feature) => sum + feature.scoped, 0);
  const allDone = normalized.reduce((sum, feature) => sum + feature.done, 0);
  const ready = normalized.filter((feature) => feature.verdict === "Ready").length;
  const rows = normalized.map((feature) => ({
    id: feature.id,
    url: feature.url || undefined,
    tone: feature.verdict === "Ready" ? ("good" as const) : feature.verdict === "At risk" ? ("warning" as const) : ("neutral" as const),
    cells: [
      feature.title,
      feature.scoped,
      feature.done,
      layers
        .map((layer) => {
          const outcome = feature.layerCounts.get(layer);
          return outcome
            ? `${layer}: ${outcome.cases} case(s), ${outcome.passed ?? "unknown"} passed, ${outcome.failed ?? "unknown"} failed`
            : `${layer}: unknown`;
        })
        .join("; ") || "No test-layer evidence",
      feature.signoff === undefined ? "Unknown" : feature.signoff ? "Signed off" : "Not signed off",
      feature.bugs,
      feature.riskTexts.join(" ") || "None observed",
      feature.verdict,
    ],
  }));
  const findings = normalized.flatMap((feature) => {
    const findings: RoleReport["findings"] = [];
    if (feature.verdict === "Ready")
      findings.push({
        tone: "good",
        text: `${feature.title}: every readiness gate has evidence.`,
        ids: feature.id ? [feature.id] : undefined,
      });
    else {
      const missing: string[] = [];
      if (!requiredLayers.length) missing.push("the expected test layers are unknown");
      if (!feature.scoped) missing.push("no scoped stories");
      else if (feature.done < feature.scoped)
        missing.push(`${feature.scoped - feature.done} story/stories are not in the Completed state category`);
      if (!feature.layerCounts.size) missing.push("test-layer evidence is missing");
      if (feature.layerCounts.size && !feature.testsPassed) missing.push("passing outcomes for every reported layer are not established");
      if (feature.signoff !== true) missing.push(feature.signoff === false ? "feature sign-off is missing" : "sign-off status is unknown");
      if (feature.bugs) missing.push(`${feature.bugs} open bug(s)`);
      if (feature.riskTexts.length) missing.push(...feature.riskTexts);
      findings.push({
        tone: feature.verdict === "At risk" ? "warning" : "neutral",
        text: `${feature.title}: ${missing.join("; ") || "readiness cannot be established from available evidence"}.`,
        ids: feature.id ? [feature.id] : undefined,
      });
    }
    return findings;
  });
  const table = {
    title: "Feature release readiness",
    columns: ["Feature", "Stories in scope", "Completed", "Tests by layer", "Sign-off", "Open bugs", "Risks", "Verdict"],
    rows,
  };
  const matrix = layers.length
    ? {
        title: "Test cases by feature and layer",
        columns: layers,
        rows: normalized.map((feature) => ({
          label: feature.title,
          id: feature.id,
          values: layers.map((layer) => feature.layerCounts.get(layer)?.cases ?? null),
        })),
      }
    : undefined;
  return {
    kind: "release-readiness",
    title: "Release readiness",
    summary: `${ready} of ${normalized.length} feature(s) meet every evidence gate; ${allDone} of ${allStories} scoped stories are in the mapped Completed category.`,
    metrics: [
      { label: "Features", value: normalized.length, tone: "neutral" },
      {
        label: "Stories completed",
        value: allStories ? `${allDone}/${allStories}` : null,
        tone: allStories && allDone === allStories ? "good" : "warning",
      },
      {
        label: "Ready features",
        value: `${ready}/${normalized.length}`,
        tone: ready === normalized.length && normalized.length > 0 ? "good" : "warning",
      },
      {
        label: "Readiness evidence",
        value: normalized.length ? "Per-feature gates" : "None",
        detail: "Missing scope, tests, outcomes, or sign-off is never treated as green.",
      },
    ],
    tables: [table],
    series: [
      {
        title: "Stories by feature",
        kind: "bar",
        points: normalized.map((feature) => ({
          label: feature.title,
          value: feature.scoped,
          tone: feature.verdict === "Ready" ? "good" : feature.verdict === "At risk" ? "warning" : "neutral",
        })),
      },
    ],
    matrix,
    findings: findings.length ? findings : [{ tone: "neutral", text: "No feature scope was returned; readiness is unknown, not ready." }],
    basis: [
      {
        label: "Scope and completion",
        description:
          "Stories are scoped by the selected iteration/team; completion uses the shared stateCategories helper (configured work-item-type categories where available and its established fallback otherwise), not a hard-coded state name.",
      },
      {
        label: "Tests",
        description:
          "Layer counts come from linked Test Plan points. Green requires at least one case and passing outcome for every reported layer; missing or unexecuted outcomes are unknown.",
      },
      {
        label: "Sign-off",
        description: "Only an explicit signed-off marker is counted. Missing sign-off evidence is unknown and blocks a Ready verdict.",
      },
      {
        label: "Bugs and risks",
        description:
          "Open bugs are items whose mapped state category is neither Completed nor Removed. Missing criteria/owners and supplied risks are reported as risk evidence.",
      },
    ],
  };
}

function analysisAcceptance(input: Row): RoleReport {
  const item = record(input.workItem, "workItem");
  const itemId = id(item.id);
  if (!itemId) throw new Error("workItem.id is required.");
  const criteria = list(input.criteria, "criteria", 80);
  const evidence = list(input.evidence ?? [], "evidence", MAX_EVIDENCE);
  const prs = list(input.deliveredPullRequests ?? [], "deliveredPullRequests", 50);
  const completionState = text(input.completionState, "completionState");
  for (const [index, entry] of evidence.entries()) {
    if (
      entry.criterionIndex !== undefined &&
      (typeof entry.criterionIndex !== "number" ||
        !Number.isSafeInteger(entry.criterionIndex) ||
        entry.criterionIndex < 0 ||
        entry.criterionIndex >= criteria.length)
    )
      throw new Error(`evidence[${index}].criterionIndex must point to a selected acceptance criterion.`);
  }
  const rows = criteria.map((criterion, index) => {
    const statement = text(criterion.text, `criteria[${index}].text`, true);
    const matching = evidence.filter((entry) => entry.criterionIndex === index);
    const passed = matching.filter(
      (entry) =>
        text(entry.source, "evidence.source") === "test" &&
        text(entry.outcome, "evidence.outcome").toLowerCase() === "passed" &&
        bool(entry.explicit) === true,
    );
    const linkedPrs = matching.filter(
      (entry) => text(entry.source, "evidence.source") === "pr" && bool(entry.delivered) === true && bool(entry.explicit) === true,
    );
    const linkedTests = matching.filter((entry) => text(entry.source, "evidence.source") === "test");
    return {
      statement,
      passed,
      linkedPrs,
      evidenceText: [
        ...linkedTests.map((entry) => {
          const label = text(entry.label, "evidence.label", true);
          return `Test: ${label}${text(entry.outcome, "evidence.outcome") ? ` (${text(entry.outcome, "evidence.outcome")})` : ""}`;
        }),
        ...linkedPrs.map((entry) => `PR: ${text(entry.label, "evidence.label", true)}`),
      ],
      satisfied: passed.length > 0 && linkedPrs.length > 0,
    };
  });
  const enoughEvidence = criteria.length > 0 && !!completionState && prs.length > 0 && rows.every((criterion) => criterion.satisfied);
  const eligibleActions = enoughEvidence
    ? [
        {
          label: `Propose state change to ${completionState}`,
          tool: "update_work_item",
          args: { id: itemId, fields: { "System.State": completionState } },
        },
      ]
    : [];
  const deliveredPrLabels = prs.map((pr) => {
    const prId = id(pr.id);
    return `!${prId ?? "?"} ${text(pr.title, "deliveredPullRequests.title", true)}`;
  });
  return {
    kind: "acceptance-review",
    title: `Acceptance evidence for #${itemId}`,
    summary: enoughEvidence
      ? `Every criterion has explicit matching text in a completed linked pull request and a passing linked test outcome. A state change to ${completionState} is proposed for approval only.`
      : "Acceptance is not established. No state change is proposed unless every criterion is explicitly evidenced by a completed linked pull request and a passing linked test outcome, with one unambiguous mapped Completed state.",
    metrics: [
      { label: "Criteria", value: criteria.length, tone: criteria.length ? "neutral" : "warning" },
      {
        label: "Criteria with passing evidence",
        value: rows.filter((criterion) => criterion.satisfied).length,
        tone: enoughEvidence ? "good" : "warning",
      },
      { label: "Completed linked PRs", value: prs.length, tone: prs.length ? "good" : "warning" },
      { label: "State proposal", value: enoughEvidence ? completionState : "None", tone: enoughEvidence ? "warning" : "neutral" },
    ],
    tables: [
      {
        title: "Criterion-by-criterion evidence",
        columns: ["Acceptance criterion", "Criterion-specific linked evidence", "Completed PRs", "Evidence status"],
        rows: rows.map((criterion) => ({
          id: itemId,
          url: text(item.url, "workItem.url") || undefined,
          tone: criterion.satisfied ? "good" : "warning",
          cells: [
            criterion.statement,
            criterion.evidenceText.join("; ") || "No linked test outcome",
            deliveredPrLabels.join("; ") || "No completed linked PR",
            criterion.satisfied
              ? "Explicit evidence present"
              : criterion.evidenceText.length
                ? "Outcome exists, criterion link not explicit/passing"
                : "Not established",
          ],
        })),
      },
    ],
    findings: enoughEvidence
      ? [
          {
            tone: "warning",
            text: "The evidence supports a proposed state change, but nothing is written until the user approves the existing update_work_item action.",
            ids: [itemId],
          },
        ]
      : [
          {
            tone: "neutral",
            text: "No state change is proposed: missing criterion evidence, delivered code, or a unique Completed state prevents a safe proposal.",
            ids: [itemId],
          },
        ],
    basis: [
      {
        label: "Acceptance criteria",
        description: "Each row is one criterion parsed from the selected work item's acceptance-criteria field.",
      },
      {
        label: "Test evidence",
        description:
          "Only a passing outcome from a Test Plan point in a suite linked to this work item whose test-case text explicitly contains the criterion can satisfy it. Keyword similarity alone, unexecuted, failed, or unlinked results do not count.",
      },
      {
        label: "Delivered code",
        description:
          "For each criterion, its exact normalized text must appear in a completed pull request's title or description, and that PR must be linked to the work item. The report never edits state; any eligible update is an approval action.",
      },
      {
        label: "Completion state",
        description: "The proposed state must be the single actual state mapped to the Completed category for this work-item type.",
      },
    ],
    actions: eligibleActions,
  };
}

function analysisOutcomes(input: Row): RoleReport {
  const mappings = record(input.fieldMappings ?? {}, "fieldMappings");
  const outcomes = list(input.outcomes ?? [], "outcomes", MAX_ITEMS);
  const roles = [
    ["hypothesis", "Hypothesis"],
    ["outcomeKpi", "Outcome KPI"],
    ["outcomeEvidence", "Outcome evidence"],
  ] as const;
  const mappingStatus = roles.map(([key, label]) => ({
    role: key,
    label,
    field: text(mappings[key], `fieldMappings.${key}`) || "",
  }));
  const rows = outcomes.map((entry) => {
    const values = record(entry.values ?? {}, "outcome.values");
    const kpiField = mappingStatus.find((role) => role.role === "outcomeKpi")?.field;
    const rawKpi = kpiField ? values[kpiField] : undefined;
    const numericKpi =
      typeof rawKpi === "number" && Number.isFinite(rawKpi)
        ? rawKpi
        : typeof rawKpi === "string" && rawKpi.trim() && Number.isFinite(Number(rawKpi))
          ? Number(rawKpi)
          : undefined;
    return {
      id: id(entry.id),
      title: text(entry.title, "outcome.title", true),
      url: text(entry.url, "outcome.url"),
      hypothesis: mappingStatus[0]?.field ? text(values[mappingStatus[0].field], "outcome.hypothesis") : "",
      kpi: rawKpi === undefined || rawKpi === null ? "" : textValue(rawKpi, "outcome.kpi"),
      evidence: mappingStatus[2]?.field ? text(values[mappingStatus[2].field], "outcome.evidence") : "",
      numericKpi,
    };
  });
  const mappedCount = mappingStatus.filter((role) => role.field).length;
  const points = rows.filter((row) => row.numericKpi !== undefined).map((row) => ({ label: row.title, value: row.numericKpi! }));
  const missing = mappingStatus.filter((role) => !role.field).map((role) => `${role.label} field is not mapped`);
  return {
    kind: "feature-outcomes",
    title: "Feature outcome tracking",
    summary:
      mappedCount === roles.length
        ? "Mapped hypotheses, KPI values, and evidence are shown as observed. The mapping does not define a target or success threshold, so whether an outcome landed remains a stakeholder judgment."
        : `${mappedCount} of ${roles.length} optional outcome fields are mapped; unmapped fields remain unknown rather than being inferred.`,
    metrics: [
      { label: "Features", value: rows.length, tone: "neutral" },
      { label: "Outcome fields mapped", value: `${mappedCount}/${roles.length}`, tone: mappedCount === roles.length ? "good" : "warning" },
      { label: "KPI values observed", value: points.length, tone: points.length ? "good" : "neutral" },
      { label: "Did it land?", value: "Not inferred", detail: "No target threshold is defined by the mapped fields.", tone: "neutral" },
    ],
    tables: [
      {
        title: "Observed feature outcomes",
        columns: ["Feature", "Hypothesis", "KPI value", "Evidence", "Outcome"],
        rows: rows.map((row) => ({
          id: row.id,
          url: row.url || undefined,
          tone: row.evidence ? "neutral" : "warning",
          cells: [row.title, row.hypothesis || "Unknown", row.kpi || "Unknown", row.evidence || "Unknown", "Not assessed"],
        })),
      },
      {
        title: "Optional field mappings",
        columns: ["Role", "Mapped field"],
        rows: mappingStatus.map((role) => ({ cells: [role.label, role.field || "Not mapped"] })),
      },
    ],
    series: points.length ? [{ title: "Observed numeric KPI values (not a success score)", kind: "bar", points }] : undefined,
    findings: [
      ...missing.map((message) => ({ tone: "neutral" as const, text: `${message}; related values are unknown.` })),
      {
        tone: "neutral",
        text: "A KPI value is an observation only; without an explicit target and measurement window, no pass/fail or causal impact is inferred.",
      },
    ],
    basis: [
      {
        label: "Mappings",
        description: "Hypothesis, KPI, and evidence are read only from the optional field references supplied by settings.",
      },
      {
        label: "Outcome judgment",
        description: "A KPI value without a target, baseline, or measurement window is not proof of success; no causal claim is made.",
      },
    ],
  };
}

function textValue(value: unknown, name: string): string {
  if (typeof value === "string" && value.length <= MAX_TEXT) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  throw new Error(`${name} must be text or a finite number.`);
}

function analysisDemo(input: Row): RoleReport {
  const pullRequests = list(input.pullRequests ?? [], "pullRequests", 100);
  const workItems = list(input.workItems ?? [], "workItems", MAX_ITEMS);
  const testRuns = list(input.testRuns ?? [], "testRuns", 200);
  const range = record(input.range ?? {}, "range");
  const since = text(range.since, "range.since") || text(input.since, "since");
  const until = text(range.until, "range.until") || text(input.until, "until");
  const linkedWorkItemIds = (value: unknown, name: string) => {
    if (!Array.isArray(value) || value.length > 200) throw new Error(`${name} must be an array of at most 200 work item IDs.`);
    return value.map((entry) => {
      const workItemId = typeof entry === "number" ? id(entry) : id(record(entry, name).id);
      if (!workItemId) throw new Error(`${name} must contain positive work item IDs.`);
      return workItemId;
    });
  };
  const released = pullRequests.map((pr) => ({
    id: id(pr.id),
    title: text(pr.title, "pullRequest.title", true),
    url: text(pr.url, "pullRequest.url"),
    closed: text(pr.closed, "pullRequest.closed"),
    workItems: linkedWorkItemIds(pr.workItems ?? [], "pullRequest.workItems"),
  }));
  const passed = testRuns.reduce((sum, run) => sum + (number(run.passedTests, "testRun.passedTests", true) || 0), 0);
  const failed = testRuns.reduce((sum, run) => sum + (number(run.failedTests, "testRun.failedTests", true) || 0), 0);
  const total = testRuns.reduce((sum, run) => sum + (number(run.totalTests, "testRun.totalTests", true) || 0), 0);
  const changes = workItems.map((item) => ({
    id: id(item.id),
    type: text(item.type, "workItem.type"),
    title: text(item.title, "workItem.title", true),
    state: text(item.state, "workItem.state"),
    url: text(item.url, "workItem.url"),
  }));
  const facts = [
    `${released.length} completed pull request(s) in ${since || "the selected"} through ${until || "current"} date range.`,
    `${changes.length} distinct linked work item(s) were returned by release-change tracking.`,
    testRuns.length
      ? `${passed} of ${total} test(s) passed in ${testRuns.length} run(s); ${failed} failure(s) were reported.`
      : "No test runs were found in the selected range.",
  ];
  return {
    kind: "demo-digest",
    title: "Since the last demo",
    summary: facts.join(" "),
    metrics: [
      { label: "Completed PRs", value: released.length, tone: released.length ? "good" : "neutral" },
      { label: "Linked work items", value: changes.length, tone: "neutral" },
      { label: "Test runs", value: testRuns.length, tone: testRuns.length ? (failed ? "warning" : "good") : "neutral" },
      { label: "Passing tests", value: testRuns.length ? `${passed}/${total}` : null, tone: failed ? "warning" : "neutral" },
    ],
    tables: [
      {
        title: "Delivered pull requests",
        columns: ["PR", "Title", "Completed", "Linked work items"],
        rows: released.map((pr) => ({
          id: pr.id,
          url: pr.url || undefined,
          tone: "good",
          cells: [
            pr.id ? `!${pr.id}` : "Unknown",
            pr.title,
            pr.closed || "Unknown",
            pr.workItems.map((workItem) => `#${workItem}`).join(", ") || "None linked",
          ],
        })),
      },
      {
        title: "Linked work item changes",
        columns: ["Work item", "Type", "Title", "Current state"],
        rows: changes.map((item) => ({
          id: item.id,
          url: item.url || undefined,
          cells: [item.id ? `#${item.id}` : "Unknown", item.type, item.title, item.state || "Unknown"],
        })),
      },
      {
        title: "Test run outcomes",
        columns: ["Run", "State", "Passed", "Total", "Failed"],
        rows: testRuns.map((run) => ({
          cells: [
            text(run.name, "testRun.name") || String(id(run.id) ? `#${run.id}` : "Unknown"),
            text(run.state, "testRun.state") || "Unknown",
            number(run.passedTests, "testRun.passedTests", true) ?? null,
            number(run.totalTests, "testRun.totalTests", true) ?? null,
            number(run.failedTests, "testRun.failedTests", true) ?? null,
          ],
        })),
      },
    ],
    series: released.length
      ? [
          {
            title: "Delivered PRs by completion date",
            kind: "bar",
            points: released.map((pr) => ({ label: pr.closed || "Date unknown", value: 1, tone: "good" })),
          },
        ]
      : undefined,
    findings: [
      {
        tone: released.length ? "good" : "neutral",
        text: released.length
          ? `${released.length} completed PR(s) provide a concrete delivery record.`
          : "No completed pull requests were found in this range; this does not prove that no work was delivered.",
      },
      ...(failed ? [{ tone: "warning" as const, text: `${failed} failed test(s) are reported across the selected test runs.` }] : []),
      ...(!testRuns.length
        ? [{ tone: "neutral" as const, text: "Test outcome evidence is unavailable for this range; test health is unknown." }]
        : []),
    ],
    basis: [
      {
        label: "Release changes",
        description: "Completed pull requests and linked work items come from the existing release-change query and its date window.",
      },
      {
        label: "Tests",
        description:
          "Test counts are the actual pipeline test-run summaries found in the selected window; no run means unknown, not zero failures.",
      },
    ],
    actions: actionDocuments("Demo digest", facts.join(" "), facts, since || new Date().toISOString().slice(0, 10)),
  };
}

interface SprintItem {
  id: number;
  title: string;
  url?: string;
  type: string;
  state: string;
  stateCategory: string;
  assignedTo: string;
  blocked: boolean;
  blockedSince: string;
  changedDate: string;
  createdDate: string;
  remainingWork?: number;
  manual?: boolean;
}

function sprintItems(value: unknown): SprintItem[] {
  return list(value, "items", MAX_ITEMS).map((item) => {
    const itemId = id(item.id);
    if (!itemId) throw new Error("Every sprint item requires a positive ID.");
    return {
      id: itemId,
      title: text(item.title, "item.title", true),
      url: text(item.url, "item.url") || undefined,
      type: text(item.type, "item.type"),
      state: text(item.state, "item.state"),
      stateCategory: text(item.stateCategory, "item.stateCategory"),
      assignedTo: text(item.assignedTo, "item.assignedTo"),
      blocked: bool(item.blocked) ?? false,
      blockedSince: text(item.blockedSince, "item.blockedSince"),
      changedDate: text(item.changedDate, "item.changedDate"),
      createdDate: text(item.createdDate, "item.createdDate"),
      remainingWork: number(item.remainingWork, "item.remainingWork", true),
      manual: bool(item.manual),
    };
  });
}

function analyzeSprint(input: Row) {
  const items = sprintItems(input.items ?? []);
  const sprint = record(input.sprint ?? {}, "sprint");
  const capacityInput = record(input.capacity ?? {}, "capacity");
  const asOf = text(input.asOf, "asOf") || new Date().toISOString();
  const asOfTime = validDate(asOf);
  if (asOfTime === undefined) throw new Error("asOf must be a valid date.");
  const start = text(sprint.start, "sprint.start");
  const startTime = validDate(start);
  const taskItems = items.filter(
    (item) => item.type.toLowerCase() === "task" && item.stateCategory !== "Completed" && item.stateCategory !== "Removed",
  );
  const hours = taskItems.map((item) => item.remainingWork);
  const remainingWork =
    taskItems.length && hours.every((value): value is number => value !== undefined)
      ? rounded(hours.reduce((sum, value) => sum + value, 0))
      : taskItems.length === 0
        ? 0
        : undefined;
  const capacityRemaining = number(capacityInput.remainingHours, "capacity.remainingHours", true);
  const capacityTotal = number(capacityInput.totalHours, "capacity.totalHours", true);
  const active = items.filter((item) => item.stateCategory !== "Removed");
  const incomplete = active.filter((item) => item.stateCategory !== "Completed");
  const wip = active.filter((item) => item.stateCategory === "InProgress");
  const blocked = active.filter((item) => item.blocked);
  const unassigned = active.filter((item) => !item.assignedTo);
  const createdInSprint =
    startTime === undefined
      ? undefined
      : active.filter((item) => {
          const created = validDate(item.createdDate);
          return created !== undefined && created >= startTime;
        }).length;
  const churnPercent = createdInSprint === undefined || !active.length ? undefined : rounded((createdInSprint / active.length) * 100);
  const loadPercent =
    remainingWork === undefined || capacityRemaining === undefined || capacityRemaining <= 0
      ? undefined
      : rounded((remainingWork / capacityRemaining) * 100);
  const noCapacityRisk = remainingWork !== undefined && capacityRemaining === 0 && remainingWork > 0;
  const blockedRows = blocked.map((item) => {
    const since = item.blockedSince || item.changedDate;
    const timestamp = validDate(since);
    const ageDays = timestamp === undefined ? undefined : Math.max(0, Math.floor((asOfTime - timestamp) / DAY));
    return { item, since, ageDays, inferred: !item.blockedSince && !!item.changedDate };
  });
  const worstBlockedAge = blockedRows.reduce((max, row) => Math.max(max, row.ageDays ?? 0), 0);
  const carryoverLikely = remainingWork !== undefined && capacityRemaining !== undefined ? remainingWork > capacityRemaining : undefined;
  const carryoverHours = carryoverLikely ? rounded(remainingWork! - capacityRemaining!) : 0;
  return {
    items,
    sprint,
    asOf,
    active,
    incomplete,
    wip,
    blockedRows,
    unassigned,
    createdInSprint,
    churnPercent,
    remainingWork,
    capacityRemaining,
    capacityTotal,
    loadPercent,
    noCapacityRisk,
    worstBlockedAge,
    carryoverLikely,
    carryoverHours,
    scopeTruncated: bool(input.truncated) ?? false,
    categoryCounts: new Map(
      ["Proposed", "InProgress", "Resolved", "Completed", "Removed"].map((category) => [
        category,
        items.filter((item) => item.stateCategory === category).length,
      ]),
    ),
  };
}

function analysisSprintRisks(input: Row): RoleReport {
  const result = analyzeSprint(input);
  const findings: RoleReport["findings"] = [];
  const churnTone = result.churnPercent === undefined ? "neutral" : toneForRisk(result.churnPercent, 20, 40);
  if (result.churnPercent === undefined)
    findings.push({ tone: "neutral", text: "Scope churn is unknown because the sprint start date or scoped item set is unavailable." });
  else
    findings.push({
      tone: churnTone,
      text: `${result.createdInSprint} of ${result.active.length} current active item(s) were created on or after sprint start (${result.churnPercent}%). This is a creation-date proxy, not a count of existing items moved between iterations.`,
      ids: result.items
        .filter((item) => item.createdDate && validDate(item.createdDate)! >= (validDate(result.sprint.start) || Infinity))
        .slice(0, 100)
        .map((item) => item.id),
    });
  if (result.scopeTruncated)
    findings.push({ tone: "warning", text: "The source sprint query reached its item limit; counts and risks may omit later work items." });
  const loadTone =
    result.loadPercent === undefined
      ? result.noCapacityRisk
        ? "critical"
        : "neutral"
      : result.loadPercent > 100
        ? "critical"
        : result.loadPercent >= 80
          ? "warning"
          : "good";
  findings.push(
    result.loadPercent === undefined
      ? result.noCapacityRisk
        ? {
            tone: "critical",
            text: `${result.remainingWork} remaining-work hour(s) have zero remaining capacity; the sprint is over capacity if the estimates are current.`,
          }
        : {
            tone: "neutral",
            text: "WIP-to-capacity load is unknown; remaining-work hours and positive remaining capacity are both required.",
          }
      : {
          tone: loadTone,
          text: `${result.remainingWork} remaining-work hour(s) are ${result.loadPercent}% of ${result.capacityRemaining} remaining capacity hour(s). 80–100% is an early warning; strictly above 100% is likely over capacity.`,
        },
  );
  if (!result.blockedRows.length)
    findings.push({ tone: "good", text: "No blocked marker or recognized blocked tag was observed in the selected sprint scope." });
  for (const row of result.blockedRows.slice(0, 25)) {
    const tone = row.ageDays === undefined ? "warning" : row.ageDays >= 5 ? "critical" : row.ageDays >= 2 ? "warning" : "neutral";
    findings.push({
      tone,
      text:
        row.ageDays === undefined
          ? `#${row.item.id} is marked blocked, but its blocked age is unknown.`
          : `#${row.item.id} has been blocked for ${row.ageDays} day(s)${row.inferred ? " (estimated from last change, not a recorded blocked-since timestamp)" : ""}.`,
      ids: [row.item.id],
    });
  }
  if (result.blockedRows.length > 25)
    findings.push({
      tone: "warning",
      text: `${result.blockedRows.length - 25} additional blocked item(s) are listed in the table; their individual age findings are omitted.`,
    });
  findings.push({
    tone: result.unassigned.length ? "warning" : "good",
    text: result.unassigned.length ? `${result.unassigned.length} active item(s) have no assignee.` : "Every active item has an assignee.",
    ids: result.unassigned.slice(0, 100).map((item) => item.id),
  });
  findings.push(
    result.carryoverLikely === undefined
      ? {
          tone: "neutral",
          text: `${result.incomplete.length} item(s) are currently not in the Completed or Removed state category; carry-over forecast is unknown without both remaining-work and capacity hours.`,
        }
      : result.carryoverLikely
        ? {
            tone: "critical",
            text: `Likely carry-over risk: ${result.carryoverHours} remaining-work hour(s) exceed remaining capacity. This is a capacity comparison, not a delivery-date prediction.`,
          }
        : {
            tone: "good",
            text: "Recorded remaining-work hours do not exceed remaining capacity; unrecorded work and interruptions are not modeled.",
          },
  );
  const tableRows = result.items.slice(0, 100).map((item) => {
    const blockedInfo = result.blockedRows.find((row) => row.item.id === item.id);
    return {
      id: item.id,
      url: item.url,
      tone: item.blocked || item.stateCategory === "Removed" ? ("warning" as const) : ("neutral" as const),
      cells: [
        item.title,
        item.state || "Unknown",
        item.stateCategory || "Unknown",
        item.assignedTo || "Unassigned",
        item.blocked ? (blockedInfo?.ageDays ?? "Age unknown") : "No",
        item.remainingWork ?? null,
      ],
    };
  });
  return {
    kind: "sprint-risks",
    title: `Sprint risk radar${text(result.sprint.name, "sprint.name") ? ` · ${text(result.sprint.name, "sprint.name")}` : ""}`,
    summary: `${result.active.length} active item(s), ${result.wip.length} in progress, ${result.blockedRows.length} blocked, and ${result.unassigned.length} unassigned.`,
    metrics: [
      {
        label: "Scope churn proxy",
        value: result.churnPercent === undefined ? null : `${result.churnPercent}%`,
        detail:
          result.createdInSprint === undefined
            ? "Start date or item set unavailable."
            : `${result.createdInSprint} items created since sprint start; existing iteration moves are not counted.`,
        tone: churnTone,
      },
      {
        label: "WIP items",
        value: result.wip.length,
        detail: "Items in the mapped InProgress state category; no universal item WIP limit is assumed.",
        tone: result.wip.length ? "warning" : "neutral",
      },
      {
        label: "Remaining work / capacity",
        value: result.noCapacityRisk ? "No capacity" : result.loadPercent === undefined ? null : `${result.loadPercent}%`,
        detail:
          result.remainingWork === undefined || result.capacityRemaining === undefined
            ? "Need both remaining-work hours and remaining capacity hours."
            : `${result.remainingWork}h / ${result.capacityRemaining}h`,
        tone: loadTone,
      },
      {
        label: "Blocked",
        value: result.blockedRows.length,
        detail: `Oldest known age: ${result.blockedRows.some((row) => row.ageDays !== undefined) ? `${result.worstBlockedAge} days` : "unknown"}`,
        tone: result.worstBlockedAge >= 5 ? "critical" : result.blockedRows.length ? "warning" : "good",
      },
      { label: "Unassigned", value: result.unassigned.length, tone: result.unassigned.length ? "warning" : "good" },
      {
        label: "Likely carry-over",
        value:
          result.carryoverLikely === undefined
            ? null
            : result.carryoverLikely
              ? `${result.carryoverHours}h over capacity`
              : "Not indicated",
        tone: result.carryoverLikely ? "critical" : result.carryoverLikely === false ? "good" : "neutral",
      },
    ],
    tables: [
      {
        title: "Sprint scope and signals",
        columns: ["Item", "State", "Mapped category", "Owner", "Blocked / age", "Remaining work (hours)"],
        rows: tableRows,
      },
    ],
    series: [
      {
        title: "Items by mapped state category",
        kind: "bar",
        points: [...result.categoryCounts.entries()].map(([label, value]) => ({
          label,
          value,
          tone: label === "Completed" ? "good" : label === "InProgress" ? "warning" : "neutral",
        })),
      },
    ],
    findings,
    basis: [
      {
        label: "State categories",
        description:
          "Each item category is resolved from the work-item type's Azure DevOps state mapping (stateCategories); state labels are not treated as universal.",
      },
      {
        label: "Scope churn proxy",
        description:
          "Created during sprint = current active items whose System.CreatedDate is on/after the sprint start. Warn at 20% and mark critical at 40%. Removed-category items are listed separately. Work item iteration-history moves are not inferred from current scope.",
      },
      {
        label: "WIP / capacity",
        description:
          "WIP is the count in mapped InProgress. Capacity load = sum of known remaining-work hours on unfinished Task items ÷ positive remaining capacity hours × 100; it is unknown if any unfinished Task lacks an estimate. 80–100% warns; >100% is critical. Story points are never mixed with hours.",
      },
      {
        label: "Blocked age",
        description:
          "Age is whole elapsed days from an explicit blockedSince value; when absent, last-change date is an explicitly marked estimate. Impediment follow-up warns at 2 days and is critical at 5 days.",
      },
      { label: "Unassigned", description: "Count of current items outside Completed/Removed with no assigned identity." },
      {
        label: "Carry-over",
        description:
          "Likely only when remaining-work hours exceed remaining capacity hours; the overage is shown, not an item-count or date prediction. Missing either number leaves the forecast unknown.",
      },
    ],
    truncated: result.items.length > 100 || result.scopeTruncated || undefined,
  };
}

function analysisImpediments(input: Row): RoleReport {
  const result = analyzeSprint(input);
  const detectedItems = result.blockedRows.map((row) => ({ ...row.item, ageDays: row.ageDays, inferred: row.inferred, detected: true }));
  const detectedIds = new Set(detectedItems.map((item) => item.id));
  const manualIds = new Set(result.items.filter((item) => item.manual).map((item) => item.id));
  const byId = new Map(detectedItems.map((item) => [item.id, item]));
  for (const item of result.items.filter((candidate) => candidate.manual)) {
    const detected = byId.get(item.id);
    byId.set(item.id, {
      ...(detected || { ...item, ageDays: undefined, inferred: false }),
      manual: true,
      detected: detectedIds.has(item.id),
    });
  }
  const rows = [...byId.values()].sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1));
  const actions = rows
    .filter((item) => item.id > 0)
    .slice(0, 20)
    .map((item) => ({
      label: `Propose a nudge on #${item.id}`,
      tool: "add_work_item_comment",
      args: {
        id: item.id,
        text: `Delivery impediment follow-up: please confirm whether this blocker is still active, name the dependency or decision needed, and identify an owner or next check-in. This is a proposed nudge; no comment has been posted.`,
      },
    }));
  return {
    kind: "impediments",
    title: "Impediment log",
    summary: `${rows.length} unique impediment(s): ${detectedIds.size} detected from blocked markers/tags and ${manualIds.size} explicitly included manually.`,
    metrics: [
      { label: "Detected blocked items", value: detectedIds.size, tone: detectedIds.size ? "warning" : "good" },
      { label: "Manual items", value: manualIds.size, tone: manualIds.size ? "neutral" : "good" },
      { label: "Age known", value: rows.filter((item) => item.ageDays !== undefined).length, tone: "neutral" },
      {
        label: "Oldest known",
        value: rows.some((item) => item.ageDays !== undefined) ? `${Math.max(...rows.map((item) => item.ageDays ?? 0))} days` : null,
        tone: "neutral",
      },
    ],
    tables: [
      {
        title: "Detected and manual impediments",
        columns: ["Item", "Type", "State", "Owner", "Age (days)", "Age basis", "Source"],
        rows: rows.slice(0, 100).map((item) => ({
          id: item.id || undefined,
          url: item.url,
          tone: item.ageDays !== undefined && item.ageDays >= 5 ? "critical" : "warning",
          cells: [
            item.title,
            item.type || "Unknown",
            item.state || "Unknown",
            item.assignedTo || "Unassigned",
            item.ageDays ?? null,
            item.ageDays === undefined ? "Unknown" : item.inferred ? "Estimated from last change" : "Blocked since",
            item.detected && item.manual ? "Detected + manual" : item.manual ? "Manual" : "Detected",
          ],
          actions: item.id > 0 ? [actions.find((action) => action.args.id === item.id)!] : undefined,
        })),
      },
    ],
    findings: rows.length
      ? [
          ...rows.slice(0, 50).map((item) => ({
            tone: item.ageDays !== undefined && item.ageDays >= 5 ? ("critical" as const) : ("warning" as const),
            text: `#${item.id || "?"} ${item.title}${item.ageDays === undefined ? " has unknown age." : ` has been tracked for ${item.ageDays} day(s)${item.inferred ? " estimated from last change" : ""}.`}`,
            ids: item.id > 0 ? [item.id] : undefined,
          })),
          ...(rows.length > 50
            ? [{ tone: "warning" as const, text: `${rows.length - 50} additional impediment finding(s) are summarized in the table.` }]
            : []),
        ]
      : [{ tone: "good", text: "No detected or manually included impediments were found in this sprint scope." }],
    basis: [
      {
        label: "Detected impediments",
        description:
          "An item is detected from the Azure Boards blocked field or a recognized blocked/blocker tag, using the existing sprint scope.",
      },
      {
        label: "Manual impediments",
        description: "IDs supplied by the caller are included even when no blocked marker exists; these are labeled Manual, not detected.",
      },
      {
        label: "Age",
        description: "Uses explicit blockedSince when present; otherwise uses last changed date as an estimate. Missing dates are unknown.",
      },
      {
        label: "Nudges",
        description: "Actions propose the existing add_work_item_comment tool only. No comment or work-item update is made by this report.",
      },
    ],
    actions,
    truncated: rows.length > 100 || result.scopeTruncated || undefined,
  };
}

function analysisRetro(input: Row): RoleReport {
  const raw = record(input.sprintReport, "sprintReport");
  const totals = record(raw.totals ?? {}, "sprintReport.totals");
  const attention = record(raw.attention ?? {}, "sprintReport.attention");
  const recent = record(raw.recent ?? {}, "sprintReport.recent");
  const points = raw.points === undefined ? undefined : record(raw.points, "sprintReport.points");
  const listCount = (value: unknown, name: string) => {
    const data = record(value ?? {}, name);
    return number(data.count, `${name}.count`, true) ?? list(data.items ?? [], `${name}.items`, MAX_ITEMS).length;
  };
  const completed = number(totals.completed, "totals.completed", true);
  const added = listCount(recent.added, "recent.added");
  const blocked = listCount(attention.blocked, "attention.blocked");
  const unassigned = listCount(attention.unassigned, "attention.unassigned");
  const stale = listCount(attention.stale, "attention.stale");
  const resolved = number(totals.resolved, "totals.resolved", true);
  const facts = [
    `Completed items in the current snapshot: ${completed ?? "unknown"}.`,
    `Items created since the report's previous-working-day window: ${added}.`,
    `Blocked: ${blocked}; stale: ${stale}; unassigned: ${unassigned}.`,
    points
      ? `Story points: ${number(points.done, "points.done", true) ?? "unknown"} completed of ${number(points.total, "points.total", true) ?? "unknown"} total.`
      : "Story-point totals are unavailable.",
    `Resolved-but-not-completed items: ${resolved ?? "unknown"}.`,
  ];
  const asOf = text(input.asOf, "asOf") || new Date().toISOString().slice(0, 10);
  return {
    kind: "retro-facts",
    title: `Retrospective facts · ${text(raw.sprint && record(raw.sprint, "sprint").name, "sprint.name") || "selected sprint"}`,
    summary: "Observed delivery facts for the team to interpret together; no subjective 'went well' or root-cause claims are inferred.",
    metrics: [
      { label: "Completed items", value: completed ?? null, tone: completed ? "good" : "neutral" },
      { label: "Blocked", value: blocked, tone: blocked ? "warning" : "good" },
      { label: "Stale", value: stale, tone: stale ? "warning" : "good" },
      { label: "Unassigned", value: unassigned, tone: unassigned ? "warning" : "good" },
      { label: "Added in recent window", value: added, tone: "neutral" },
    ],
    tables: [
      {
        title: "Observed sprint facts",
        columns: ["Fact", "Value", "Interpretation"],
        rows: [
          { cells: ["Completed", completed ?? null, "Observed state-category count; not an assessment of value or quality."] },
          { cells: ["Blocked", blocked, "Current blocked markers/tags."] },
          { cells: ["Stale", stale, "Existing sprint report's unchanged-in-progress rule."] },
          { cells: ["Unassigned", unassigned, "Current items without an owner."] },
          { cells: ["Added", added, `Existing report window beginning ${text(raw.since, "sprintReport.since") || "unknown"}.`] },
        ],
      },
    ],
    series: [
      {
        title: "Items by delivery state category",
        kind: "bar",
        points: ["proposed", "inProgress", "resolved", "completed", "removed"].map((key) => ({
          label: key,
          value: number(totals[key], `totals.${key}`, true) ?? 0,
          tone: key === "completed" ? "good" : key === "inProgress" ? "warning" : "neutral",
        })),
      },
    ],
    findings: [
      { tone: blocked ? "warning" : "good", text: `${blocked} currently blocked item(s) were observed.` },
      { tone: stale ? "warning" : "good", text: `${stale} stale item(s) were observed using the existing sprint report threshold.` },
      {
        tone: "neutral",
        text: "Use the facts as prompts for team discussion; the data does not establish causes, sentiment, or whether the sprint goal was met.",
      },
    ],
    basis: [
      {
        label: "Existing sprint report",
        description:
          "Counts reuse get_sprint_report's actual state-category mapping, blocked/stale/unassigned rules, previous-working-day recent window, and point totals.",
      },
      {
        label: "Interpretation",
        description: "Only measurable facts are presented. The team supplies context, causes, and retrospective actions.",
      },
    ],
    actions: actionDocuments("Sprint retrospective facts", facts.join(" "), facts, asOf),
  };
}

function analysisStandup(input: Row): RoleReport {
  const report = record(input.sprintReport, "sprintReport");
  const totals = record(report.totals ?? {}, "sprintReport.totals");
  const recent = record(report.recent ?? {}, "sprintReport.recent");
  const attention = record(report.attention ?? {}, "sprintReport.attention");
  const lists = ["completed", "progressed", "added"] as const;
  const recentRows = lists.flatMap((kind) => {
    const entry = record(recent[kind] ?? {}, `recent.${kind}`);
    return list(entry.items ?? [], `recent.${kind}.items`, MAX_ITEMS).map((item) => ({
      kind,
      id: id(item.id),
      title: text(item.title, `${kind}.title`, true),
      url: text(item.url, `${kind}.url`),
      owner: text(item.assignedTo, `${kind}.assignedTo`),
      state: text(item.state, `${kind}.state`),
    }));
  });
  const blockedItems = list(record(attention.blocked ?? {}, "attention.blocked").items ?? [], "blocked.items", MAX_ITEMS);
  const staleItems = list(record(attention.stale ?? {}, "attention.stale").items ?? [], "stale.items", MAX_ITEMS);
  const unassignedItems = list(record(attention.unassigned ?? {}, "attention.unassigned").items ?? [], "unassigned.items", MAX_ITEMS);
  const blockedCount = listCountValue(attention.blocked);
  const staleCount = listCountValue(attention.stale);
  const unassignedCount = listCountValue(attention.unassigned);
  const facts = [
    `${number(totals.completed, "totals.completed", true) ?? 0} items in the Completed state category; ${number(totals.inProgress, "totals.inProgress", true) ?? 0} in InProgress.`,
    `${listCountValue(recent.completed)} completed, ${listCountValue(recent.progressed)} progressed, and ${listCountValue(recent.added)} added since ${text(report.since, "sprintReport.since") || "the existing report window"}.`,
    `${blockedCount} blocked, ${staleCount} stale, and ${unassignedCount} unassigned item(s) need attention.`,
  ];
  const asOf = text(input.asOf, "asOf") || new Date().toISOString().slice(0, 10);
  return {
    kind: "standup-brief",
    title: `Stand-up brief · ${text(record(report.sprint ?? {}, "sprintReport.sprint").name, "sprint.name") || "selected sprint"}`,
    summary: facts.join(" "),
    metrics: [
      { label: "Completed", value: number(totals.completed, "totals.completed", true) ?? 0, tone: "good" },
      { label: "In progress", value: number(totals.inProgress, "totals.inProgress", true) ?? 0, tone: "warning" },
      { label: "Blocked", value: blockedCount, tone: blockedCount ? "critical" : "good" },
      { label: "Stale", value: staleCount, tone: staleCount ? "warning" : "good" },
      { label: "Unassigned", value: unassignedCount, tone: unassignedCount ? "warning" : "good" },
    ],
    tables: [
      {
        title: "Since the report's previous-working-day window",
        columns: ["Change", "Item", "State", "Owner"],
        rows: recentRows.map((item) => ({
          id: item.id,
          url: item.url || undefined,
          tone: item.kind === "completed" ? "good" : item.kind === "added" ? "warning" : "neutral",
          cells: [item.kind, item.title, item.state || "Unknown", item.owner || "Unassigned"],
        })),
      },
      {
        title: "Attention list",
        columns: ["Signal", "Item", "Owner", "Detail"],
        rows: [
          ...blockedItems.map((item) => ({
            cells: [
              "Blocked",
              `#${id(item.id) ?? "?"} ${text(item.title, "blocked.title")}`,
              text(item.assignedTo, "blocked.assignedTo") || "Unassigned",
              "Explicit blocked field/tag",
            ],
          })),
          ...staleItems.map((item) => ({
            cells: [
              "Stale",
              `#${id(item.id) ?? "?"} ${text(item.title, "stale.title")}`,
              text(item.assignedTo, "stale.assignedTo") || "Unassigned",
              `${number(item.idleDays, "stale.idleDays", true) ?? "Unknown"} idle day(s)`,
            ],
          })),
          ...unassignedItems.map((item) => ({
            cells: [
              "Unassigned",
              `#${id(item.id) ?? "?"} ${text(item.title, "unassigned.title")}`,
              "Unassigned",
              text(item.state, "unassigned.state") || "State unknown",
            ],
          })),
        ],
      },
    ],
    findings: [
      { tone: blockedCount ? "critical" : "good", text: `${blockedCount} currently blocked item(s).` },
      { tone: staleCount ? "warning" : "good", text: `${staleCount} stale item(s) by the existing report's rule.` },
      { tone: unassignedCount ? "warning" : "good", text: `${unassignedCount} active item(s) without an owner.` },
      {
        tone: "neutral",
        text: "The change window is the existing sprint report's previous-working-day window; the report does not assign work or infer intent.",
      },
    ],
    basis: [
      {
        label: "Existing sprint report",
        description:
          "Facts reuse get_sprint_report(mode=standup), including actual state-category mappings, previous-working-day changes, and its stale/blocked/unassigned definitions.",
      },
      { label: "Interpretation", description: "Recent state changes and attention markers are observed; no update or assignment is made." },
    ],
    truncated:
      blockedItems.length < blockedCount || staleItems.length < staleCount || unassignedItems.length < unassignedCount || undefined,
    actions: actionDocuments("Stand-up brief", facts.join(" "), facts, asOf),
  };
}

function listCountValue(value: unknown): number {
  const entry = record(value ?? {}, "recent");
  return number(entry.count, "recent.count", true) ?? list(entry.items ?? [], "recent.items", MAX_ITEMS).length;
}

export function runDeliveryAnalysis(operation: string, input: Record<string, unknown>): RoleReport {
  if (!Object.prototype.hasOwnProperty.call(DELIVERY_ANALYSIS_FEATURES, operation))
    throw new Error(`Unknown delivery analysis operation '${operation}'.`);
  const data = record(input, "input");
  if (JSON.stringify(data).length > MAX_INPUT_CHARS) throw new Error(`Delivery analysis input exceeds ${MAX_INPUT_CHARS} characters.`);
  switch (operation) {
    case "get_release_readiness":
      return analysisReadiness(data);
    case "review_acceptance":
      return analysisAcceptance(data);
    case "get_feature_outcomes":
      return analysisOutcomes(data);
    case "get_demo_digest":
      return analysisDemo(data);
    case "get_sprint_risks":
      return analysisSprintRisks(data);
    case "get_impediments":
      return analysisImpediments(data);
    case "get_retro_facts":
      return analysisRetro(data);
    case "get_standup_brief":
      return analysisStandup(data);
    default:
      throw new Error(`Unknown delivery analysis operation '${operation}'.`);
  }
}
