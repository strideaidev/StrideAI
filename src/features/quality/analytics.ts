import type { ReportAction, RoleFeatureId, RoleReport } from "../rolePacks/report";
import { QUALITY_MESSAGES, qualityMessage, type QualityLanguage } from "./messagesData";

export type QualityAnalysisOperation =
  "test-pool" | "quality-insights" | "bug-triage" | "regression-selection" | "exploratory-charter" | "quality-digest";

/** Every operation accepted by runQualityAnalysis, including its public tool-name alias. */
export const QUALITY_ANALYSIS_FEATURES: Readonly<Record<string, RoleFeatureId>> = {
  "test-pool": "qa-quality",
  "quality-insights": "qa-insights",
  "bug-triage": "qa-insights",
  "regression-selection": "qa-insights",
  "exploratory-charter": "qa-insights",
  "quality-digest": "pipeline-quality",
  get_test_pool: "qa-quality",
  get_quality_insights: "qa-insights",
  triage_bugs: "qa-insights",
  pick_regression: "qa-insights",
  create_exploratory_charter: "qa-insights",
  get_quality_digest: "pipeline-quality",
};

export interface QualityLayer {
  id: string;
  name: string;
}

export interface QualityFeatureSnapshot {
  key: string;
  name: string;
  url?: string;
  layerCounts: Record<string, number>;
  signedOff?: boolean;
  signOffAllowed?: boolean;
}

export interface QualitySnapshot {
  version: 1;
  generatedAt: string;
  planId: number;
  planName: string;
  planUrl?: string;
  layers: QualityLayer[];
  features: QualityFeatureSnapshot[];
  reviewCount?: number;
  signedOffCount?: number;
  sourceUrl?: string;
}

export interface StewardArtifactHistory {
  snapshots: QualitySnapshot[];
  runsRead: number;
  artifactsFound: number;
  truncated: boolean;
}

export interface QualityCase {
  id: number;
  title: string;
  state?: string;
  layer?: string;
  outcome?: string | null;
  failureRatePercent?: number;
  url?: string;
  featureKeys?: string[];
  tags?: string[];
  needsReview?: boolean;
  linkedItemIds?: number[];
}

export interface QualityFailure {
  test: string;
  message?: string;
  stack?: string;
  runId: number;
  runNumber?: string;
  runUrl?: string;
  commits?: { id: string; message?: string; url?: string }[];
  pullRequests?: { id: number; title?: string; url?: string }[];
}

type Input = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

function record(value: unknown, name: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${name} must be an object.`);
  return value;
}

function list(value: unknown, name: string, limit = 1000): unknown[] {
  if (!Array.isArray(value) || value.length > limit) throw new Error(`${name} must be an array of at most ${limit} entries.`);
  return value;
}

function text(value: unknown, name: string, allowEmpty = false): string {
  if (typeof value !== "string" || (!allowEmpty && !value.trim())) throw new Error(`${name} must be a non-empty string.`);
  return value.trim();
}

function optionalText(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return text(value, name);
}

function id(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer.`);
  return value;
}

function count(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error(`${name} must be a non-negative number.`);
  return value;
}

function flag(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new Error(`${name} must be a boolean.`);
  return value;
}

function language(input: Input): QualityLanguage {
  const value = input.language;
  return typeof value === "string" && value in QUALITY_MESSAGES ? (value as QualityLanguage) : "en";
}

function percent(numerator: number, denominator: number): number | null {
  return denominator ? Math.round((numerator / denominator) * 100) : null;
}

function asLayer(value: unknown): QualityLayer {
  const source = record(value, "layer");
  return { id: text(source.id, "layer.id"), name: text(source.name, "layer.name") };
}

function asFeature(value: unknown, layerIds: Set<string>): QualityFeatureSnapshot {
  const source = record(value, "feature");
  const countsSource = record(source.layerCounts, "feature.layerCounts");
  const layerCounts: Record<string, number> = {};
  for (const [layerId, rawCount] of Object.entries(countsSource)) {
    if (!layerIds.has(layerId)) throw new Error(`Unknown layer '${layerId}' in feature.layerCounts.`);
    layerCounts[layerId] = count(rawCount, `feature.layerCounts.${layerId}`);
  }
  const signedOff = source.signedOff === undefined ? undefined : flag(source.signedOff, "feature.signedOff");
  const signOffAllowed = source.signOffAllowed === undefined ? undefined : flag(source.signOffAllowed, "feature.signOffAllowed");
  return {
    key: text(source.key, "feature.key"),
    name: text(source.name, "feature.name"),
    url: optionalText(source.url, "feature.url"),
    layerCounts,
    signedOff,
    signOffAllowed,
  };
}

function asSnapshot(value: unknown, name = "snapshot"): QualitySnapshot {
  const source = record(value, name);
  if (source.version !== 1) throw new Error(`${name}.version must be 1.`);
  const layers = list(source.layers, `${name}.layers`, 20).map(asLayer);
  if (!layers.length) throw new Error(`${name}.layers must contain at least one layer.`);
  const layerIds = new Set(layers.map((layer) => layer.id));
  if (layerIds.size !== layers.length) throw new Error(`${name}.layers must have unique IDs.`);
  const features = list(source.features, `${name}.features`, 1000).map((feature) => asFeature(feature, layerIds));
  const reviewCount = source.reviewCount === undefined ? undefined : count(source.reviewCount, `${name}.reviewCount`);
  const signedOffCount = source.signedOffCount === undefined ? undefined : count(source.signedOffCount, `${name}.signedOffCount`);
  return {
    version: 1,
    generatedAt: text(source.generatedAt, `${name}.generatedAt`),
    planId: id(source.planId, `${name}.planId`),
    planName: text(source.planName, `${name}.planName`),
    planUrl: optionalText(source.planUrl, `${name}.planUrl`),
    layers,
    features,
    reviewCount,
    signedOffCount,
    sourceUrl: optionalText(source.sourceUrl, `${name}.sourceUrl`),
  };
}

function byLayer(snapshot: QualitySnapshot, layerId: string): { covered: number; total: number; cases: number } {
  const total = snapshot.features.length;
  let covered = 0;
  let cases = 0;
  for (const feature of snapshot.features) {
    const value = feature.layerCounts[layerId] || 0;
    if (value > 0) covered++;
    cases += value;
  }
  return { covered, total, cases };
}

function allLayerSlots(snapshot: QualitySnapshot): { covered: number; total: number; cases: number } {
  const total = snapshot.features.length * snapshot.layers.length;
  let covered = 0;
  let cases = 0;
  for (const feature of snapshot.features) {
    for (const layer of snapshot.layers) {
      const value = feature.layerCounts[layer.id] || 0;
      if (value > 0) covered++;
      cases += value;
    }
  }
  return { covered, total, cases };
}

/** Converts the test steward's real strideai-testplan.json into a comparable coverage snapshot. */
export function stewardReportSnapshot(value: unknown, sourceUrl?: string): QualitySnapshot {
  const source = record(value, "steward artifact");
  if (source.version !== 1) throw new Error("The steward artifact version is not supported.");
  const plan = record(source.plan, "steward artifact.plan");
  const rawLayers = list(source.layers, "steward artifact.layers", 20).map(asLayer);
  if (!rawLayers.length) throw new Error("The steward artifact has no test layers.");
  const layers = new Map(rawLayers.map((layer) => [layer.id, layer]));
  if (layers.size !== rawLayers.length) throw new Error("The steward artifact has duplicate layer IDs.");
  const groups = new Map<string, QualityFeatureSnapshot>();
  const stories = list(source.stories, "steward artifact.stories", 1000);
  for (const rawStory of stories) {
    const story = record(rawStory, "steward artifact story");
    const storyId = id(story.id, "steward artifact story.id");
    const storyName = text(story.title, "steward artifact story.title");
    const parent = optionalText(story.parent, "steward artifact story.parent");
    const key = (parent && /^.+?\s([1-9]\d*):/.exec(parent)?.[1]) || parent || "unparented";
    const name = key === "unparented" ? "Unparented items" : parent || key;
    const feature = groups.get(key) || { key, name, layerCounts: {} };
    const coverage = record(story.coverage, `story #${storyId}.coverage`);
    const created = isRecord(story.created) ? story.created : {};
    for (const layer of layers.values()) {
      feature.layerCounts[layer.id] =
        (feature.layerCounts[layer.id] || 0) +
        count(coverage[layer.id] ?? 0, `story #${storyId}.coverage.${layer.id}`) +
        count(created[layer.id] ?? 0, `story #${storyId}.created.${layer.id}`);
    }
    if (key === "unparented") feature.name = `${name} (${storyName})`;
    groups.set(key, feature);
  }
  return asSnapshot(
    {
      version: 1,
      generatedAt: text(source.generatedAt, "steward artifact.generatedAt"),
      planId: id(plan.id, "steward artifact.plan.id"),
      planName: text(plan.name, "steward artifact.plan.name"),
      planUrl: optionalText(plan.url, "steward artifact.plan.url"),
      layers: rawLayers,
      features: [...groups.values()],
      sourceUrl,
    },
    "steward snapshot",
  );
}

function qualityPool(input: Input): RoleReport {
  const lang = language(input);
  const noPlan = input.noPlan === true;
  const plan = input.plan === null ? null : record(input.plan, "plan");
  const layers = list(input.layers, "layers", 20).map(asLayer);
  if (!layers.length) throw new Error("layers must contain at least one layer.");
  const layerIds = new Set(layers.map((layer) => layer.id));
  const features = list(input.features, "features", 1000).map((feature) => asFeature(feature, layerIds));
  const reviewQueue = list(input.reviewQueue, "reviewQueue", 500).map((entry) => {
    const item = record(entry, "reviewQueue entry");
    const tags = list(item.tags || [], "reviewQueue.tags", 100).map((tag) => text(tag, "reviewQueue tag"));
    return {
      id: id(item.id, "reviewQueue.id"),
      title: text(item.title, "reviewQueue.title"),
      state: optionalText(item.state, "reviewQueue.state") || qualityMessage("unknown", lang),
      url: optionalText(item.url, "reviewQueue.url"),
      tags,
    };
  });
  const poolTests = list(input.testCases || [], "testCases", 1000).map((entry) => {
    const item = record(entry, "testCases entry");
    return {
      id: id(item.id, "testCases.id"),
      title: text(item.title, "testCases.title"),
      state: optionalText(item.state, "testCases.state") || qualityMessage("unknown", lang),
      layer: optionalText(item.layer, "testCases.layer") || qualityMessage("unknown", lang),
      outcome:
        item.outcome === null || item.outcome === undefined ? qualityMessage("unknown", lang) : text(item.outcome, "testCases.outcome"),
      url: optionalText(item.url, "testCases.url"),
    };
  });
  const stewardSnapshot =
    input.stewardSnapshot === undefined || input.stewardSnapshot === null
      ? undefined
      : asSnapshot(input.stewardSnapshot, "stewardSnapshot");
  const featureRows = features.map((feature) => ({
    cells: [
      feature.name,
      ...layers.map((layer) => feature.layerCounts[layer.id] || 0),
      feature.signedOff === undefined ? qualityMessage("unknown", lang) : feature.signedOff ? qualityMessage("signedOff", lang) : "—",
    ],
    id: /^\d+$/.test(feature.key) ? Number(feature.key) : undefined,
    url: feature.url,
    tone: feature.signedOff ? ("good" as const) : ("neutral" as const),
    actions:
      feature.signedOff === false && feature.signOffAllowed === true && /^\d+$/.test(feature.key)
        ? [{ label: qualityMessage("signOff", lang), tool: "sign_off_feature", args: { featureId: Number(feature.key) } }]
        : undefined,
  }));
  const reviewRows = reviewQueue.map((item) => ({
    cells: [item.id, item.title, item.state],
    id: item.id,
    url: item.url,
    tone: "warning" as const,
    actions: [
      { label: qualityMessage("approve", lang), tool: "review_test_cases", args: { ids: [item.id] } },
      {
        label: qualityMessage("sendBack", lang),
        prompt: `Ask the author to rewrite test case #${item.id} (${item.title}) against the linked acceptance criteria, then leave it in needs-review.`,
      },
    ],
  }));
  const knownFeatures = features.length;
  const caseCount = poolTests.length;
  const slots = features.length * layers.length;
  const covered = features.reduce((sum, feature) => sum + layers.filter((layer) => (feature.layerCounts[layer.id] || 0) > 0).length, 0);
  const totals = layers.map((layer) => ({
    label: layer.name,
    value: features.reduce((sum, feature) => sum + (feature.layerCounts[layer.id] || 0), 0),
    tone: "neutral" as const,
  }));
  const findings: RoleReport["findings"] = [];
  if (noPlan) {
    findings.push({ tone: "warning", text: qualityMessage("noPlan", lang) });
  } else if (!knownFeatures) {
    findings.push({ tone: "neutral", text: "The test plan was read, but no feature-linked test coverage was returned." });
  }
  if (reviewQueue.length)
    findings.push({
      tone: "warning",
      text: `${reviewQueue.length} test case(s) still carry needs-review; none were changed by this read.`,
    });
  for (const feature of features) {
    const missing = layers.filter((layer) => !(feature.layerCounts[layer.id] || 0)).map((layer) => layer.name);
    if (missing.length)
      findings.push({
        tone: "warning",
        text: `${feature.name}: no linked case was found in ${missing.join(", ")}.`,
        ids: /^\d+$/.test(feature.key) ? [Number(feature.key)] : undefined,
      });
  }
  if (features.length && features.every((feature) => feature.signedOff === undefined))
    findings.push({ tone: "neutral", text: "Sign-off tags were not available in the supplied feature data; sign-off state is unknown." });
  if (stewardSnapshot)
    findings.push({
      tone: "neutral",
      text: `A validated steward artifact from ${stewardSnapshot.generatedAt.slice(0, 10)} is shown separately from the live Test Plan; counts are not added together.`,
    });
  const notes = list(input.notes || [], "notes", 50).map((note) => text(note, "note"));
  for (const note of notes) findings.push({ tone: "warning", text: note });
  const basis: RoleReport["basis"] = [
    {
      label: qualityMessage("testPlan", lang),
      description: plan ? `${String(plan.name)} (#${String(plan.id)})` : qualityMessage("unknown", lang),
      url: optionalText(plan?.url, "plan.url"),
    },
    {
      label: "Coverage formula",
      description:
        "A feature-layer cell is covered only when at least one linked test case is present in the live plan; missing links are not counted as passed.",
    },
    ...(stewardSnapshot
      ? [
          {
            label: "Steward artifact",
            description: `${stewardSnapshot.planName}, generated ${stewardSnapshot.generatedAt}; its cases are shown as a separate snapshot.`,
            url: stewardSnapshot.sourceUrl || stewardSnapshot.planUrl,
          },
        ]
      : []),
  ];
  const report: RoleReport = {
    kind: "quality-pool",
    title: qualityMessage("poolTitle", lang),
    summary: noPlan
      ? qualityMessage("noPlan", lang)
      : `${caseCount} linked test case(s), ${features.length} feature(s), ${reviewQueue.length} awaiting review.`,
    metrics: [
      {
        label: qualityMessage("featureCount", lang),
        value: noPlan ? null : features.length,
        detail: noPlan ? qualityMessage("unknown", lang) : undefined,
      },
      {
        label: qualityMessage("caseCount", lang),
        value: noPlan ? null : caseCount,
        detail: "Distinct live Test Case work items in the selected plan.",
      },
      {
        label: qualityMessage("coverage", lang),
        value: noPlan || !slots ? null : `${percent(covered, slots)}%`,
        detail: `${covered} of ${slots} feature-layer cells contain at least one test case.`,
      },
      { label: qualityMessage("needsReview", lang), value: noPlan ? null : reviewQueue.length },
      {
        label: qualityMessage("signedOff", lang),
        value: features.some((feature) => feature.signedOff !== undefined) ? features.filter((feature) => feature.signedOff).length : null,
      },
    ],
    tables: [
      {
        title: qualityMessage("coverage", lang),
        columns: [qualityMessage("feature", lang), ...layers.map((layer) => layer.name), qualityMessage("signedOff", lang)],
        rows: featureRows,
      },
      {
        title: qualityMessage("needsReview", lang),
        columns: [qualityMessage("testCase", lang), "Title", qualityMessage("state", lang)],
        rows: reviewRows,
      },
      {
        title: qualityMessage("outcome", lang),
        columns: [qualityMessage("testCase", lang), "Title", qualityMessage("layer", lang), qualityMessage("outcome", lang)],
        rows: poolTests.map((test) => ({ cells: [test.id, test.title, test.layer, test.outcome], id: test.id, url: test.url })),
      },
      ...(stewardSnapshot
        ? [
            {
              title: `Steward artifact · ${stewardSnapshot.generatedAt.slice(0, 10)}`,
              columns: [qualityMessage("feature", lang), ...stewardSnapshot.layers.map((layer) => layer.name)],
              rows: stewardSnapshot.features.map((feature) => ({
                cells: [feature.name, ...stewardSnapshot.layers.map((layer) => feature.layerCounts[layer.id] || 0)],
                id: /^\d+$/.test(feature.key) ? Number(feature.key) : undefined,
                url: feature.url,
              })),
            },
          ]
        : []),
    ],
    series: [{ title: qualityMessage("cases", lang), kind: "bar", points: totals }],
    matrix: {
      title: qualityMessage("coverageMatrix", lang),
      columns: layers.map((layer) => layer.name),
      rows: features.map((feature) => ({
        label: feature.name,
        // A missing layer count is an observed zero in this snapshot, not unknown evidence.
        values: layers.map((layer) => feature.layerCounts[layer.id] ?? 0),
        id: /^\d+$/.test(feature.key) ? Number(feature.key) : undefined,
      })),
    },
    findings: findings.length
      ? findings
      : [{ tone: "good", text: "Every reported feature has at least one linked test case in each listed layer." }],
    basis,
    truncated: input.truncated === true || undefined,
  };
  if (input.actions !== undefined)
    report.actions = list(input.actions, "actions", 100).map((action) => record(action, "action") as unknown as ReportAction);
  return report;
}

function wordSet(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/\b0x[0-9a-f]+\b/g, " ")
      .replace(/\b\d+\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 2 && !["the", "and", "for", "with", "from", "when", "then"].includes(token)),
  );
}

function similarity(left: string, right: string): number {
  const a = wordSet(left);
  const b = wordSet(right);
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const token of a) if (b.has(token)) overlap++;
  return overlap / (a.size + b.size - overlap);
}

function asFailure(value: unknown): QualityFailure {
  const source = record(value, "failure");
  const commits =
    source.commits === undefined
      ? []
      : list(source.commits, "failure.commits", 50).map((entry) => {
          const item = record(entry, "failure commit");
          return {
            id: text(item.id, "failure commit.id"),
            message: optionalText(item.message, "failure commit.message"),
            url: optionalText(item.url, "failure commit.url"),
          };
        });
  const pullRequests =
    source.pullRequests === undefined
      ? []
      : list(source.pullRequests, "failure.pullRequests", 50).map((entry) => {
          const item = record(entry, "failure pull request");
          return {
            id: id(item.id, "failure pull request.id"),
            title: optionalText(item.title, "failure pull request.title"),
            url: optionalText(item.url, "failure pull request.url"),
          };
        });
  return {
    test: text(source.test, "failure.test"),
    message: optionalText(source.message, "failure.message"),
    stack: optionalText(source.stack, "failure.stack"),
    runId: id(source.runId, "failure.runId"),
    runNumber: optionalText(source.runNumber, "failure.runNumber"),
    runUrl: optionalText(source.runUrl, "failure.runUrl"),
    commits,
    pullRequests,
  };
}

function clusterFailures(failures: QualityFailure[]) {
  const clusters: { key: string; failures: QualityFailure[] }[] = [];
  for (const failure of failures) {
    const signature = `${failure.message || ""}\n${(failure.stack || "").split(/\r?\n/).slice(0, 5).join("\n")}`;
    let match = clusters.find(
      (cluster) =>
        similarity(signature, cluster.key) >= 0.6 ||
        (signature.trim() && cluster.key.trim() && signature.trim().toLowerCase() === cluster.key.trim().toLowerCase()),
    );
    if (!match) {
      match = { key: signature, failures: [] };
      clusters.push(match);
    }
    match.failures.push(failure);
  }
  return clusters;
}

function asFlaky(value: unknown): {
  runsChecked?: number;
  flakyCandidates: Record<string, unknown>[];
  consistentlyFailing: Record<string, unknown>[];
} {
  const source = record(value, "flaky");
  const toEntries = (raw: unknown, name: string) =>
    list(raw, name, 200).map((entry) => {
      const item = record(entry, name);
      return {
        ...item,
        test: text(item.test, `${name}.test`),
        failedIn: count(item.failedIn, `${name}.failedIn`),
        of: count(item.of, `${name}.of`),
        failureRatePercent: count(item.failureRatePercent, `${name}.failureRatePercent`),
      };
    });
  return {
    runsChecked: source.runsChecked === undefined ? undefined : count(source.runsChecked, "flaky.runsChecked"),
    flakyCandidates: toEntries(source.flakyCandidates ?? [], "flaky.flakyCandidates"),
    consistentlyFailing: toEntries(source.consistentlyFailing ?? [], "flaky.consistentlyFailing"),
  };
}

function qualityInsights(input: Input): RoleReport {
  const lang = language(input);
  const pipeline = text(input.pipeline, "pipeline");
  const failures = list(input.failures, "failures", 500).map(asFailure);
  const flaky = input.flaky === undefined || input.flaky === null ? undefined : asFlaky(input.flaky);
  const clusters = clusterFailures(failures);
  const clusterRows = clusters
    .map((cluster) => {
      const representative = cluster.failures[0];
      if (!representative) throw new Error("A failure cluster must have at least one observation.");
      const message = representative.message || representative.stack?.split(/\r?\n/)[0] || "Error text not published";
      const related = cluster.failures.length > 1 ? cluster.failures.slice(1).map((failure) => failure.runId) : [];
      const links = cluster.failures.flatMap((failure) => [
        ...(failure.commits || []).map(
          (commit) => `${commit.id.slice(0, 8)}${commit.message ? `: ${commit.message}` : ""}${commit.url ? ` (${commit.url})` : ""}`,
        ),
        ...(failure.pullRequests || []).map((pr) => `PR #${pr.id}${pr.title ? ` ${pr.title}` : ""}${pr.url ? ` (${pr.url})` : ""}`),
      ]);
      return {
        cells: [
          representative.test,
          message.slice(0, 240),
          cluster.failures.length,
          [...new Set(cluster.failures.map((failure) => failure.runId))].join(", "),
          links.length ? links.join("\n") : qualityMessage("unknown", lang),
        ],
        url: representative.runUrl,
        tone: cluster.failures.length > 1 ? ("warning" as const) : ("neutral" as const),
        actions: related.length
          ? [
              {
                label: "Inspect related failures",
                prompt: `Compare the same error in pipeline runs ${[representative.runId, ...related].join(", ")}.`,
              },
            ]
          : undefined,
      };
    })
    .slice(0, 50);
  const flakyRows = (flaky?.flakyCandidates || []).slice(0, 50).map((entry) => ({
    cells: [
      String(entry.test),
      Number(entry.failedIn),
      Number(entry.of),
      `${Number(entry.failureRatePercent)}%`,
      String(entry.lastError || ""),
    ],
    tone: "warning" as const,
  }));
  const flakyTotal = flaky ? flaky.flakyCandidates.length : null;
  const consistent = flaky ? flaky.consistentlyFailing.length : null;
  return {
    kind: "quality-insights",
    title: qualityMessage("insightsTitle", lang),
    summary: `${pipeline}: ${failures.length} failure record(s) grouped into ${clusters.length} probable cluster(s).`,
    metrics: [
      { label: qualityMessage("failures", lang), value: failures.length },
      { label: "Probable clusters", value: clusters.length },
      {
        label: "Flaky candidates",
        value: flakyTotal,
        detail: flaky ? `${flaky.runsChecked ?? "?"} runs were checked.` : qualityMessage("unknown", lang),
      },
      {
        label: "Consistently failing",
        value: consistent,
        detail: flaky ? "Existing find_flaky_tests output." : qualityMessage("unknown", lang),
      },
    ],
    tables: [
      {
        title: qualityMessage("failures", lang),
        columns: [
          qualityMessage("testCase", lang),
          "Error signature",
          "Records",
          qualityMessage("run", lang),
          qualityMessage("linkedChanges", lang),
        ],
        rows: clusterRows,
      },
      {
        title: "Flaky-test evidence",
        columns: [qualityMessage("testCase", lang), "Failed runs", "Runs with results", "Failure rate", "Last error"],
        rows: flakyRows,
      },
    ],
    findings: [
      ...(clusters.length
        ? clusters.slice(0, 10).map((cluster) => ({
            tone: cluster.failures.length > 1 ? ("warning" as const) : ("neutral" as const),
            text: `${cluster.failures.length} failure record(s) share a probable error signature; this is a similarity heuristic, not a confirmed root cause.`,
            ids: [...new Set(cluster.failures.map((failure) => failure.runId))],
          }))
        : [{ tone: "neutral" as const, text: qualityMessage("noEvidence", lang) }]),
      ...(flaky === undefined
        ? [{ tone: "neutral" as const, text: "Flakiness is unknown because find_flaky_tests evidence was not supplied." }]
        : []),
    ],
    basis: [
      { label: qualityMessage("pipeline", lang), description: pipeline, url: optionalText(input.pipelineUrl, "pipelineUrl") },
      {
        label: "Failure grouping",
        description:
          "Normalized message and first five stack lines are grouped by exact signature or token Jaccard similarity of at least 0.60.",
      },
      ...(optionalText(input.lastGreenUrl, "lastGreenUrl")
        ? [
            {
              label: "Last green run",
              description: "Change links are limited to changes reported between the last green run and the latest failing run.",
              url: optionalText(input.lastGreenUrl, "lastGreenUrl"),
            },
          ]
        : []),
      {
        label: qualityMessage("linkedChanges", lang),
        description:
          "Commit and pull-request links come from build changes between those two runs; no source changes are inferred when that range is unavailable.",
      },
    ],
    truncated: input.truncated === true || undefined,
  };
}

interface Bug {
  id: number;
  title: string;
  url?: string;
  description: string;
  reproSteps: string;
  actual: string;
  expected: string;
  state: string;
  severity?: string;
  assignedTo?: string;
  assignedToId?: string;
  areaPath?: string;
  tags: string[];
}

function asBug(value: unknown, name: string): Bug {
  const source = record(value, name);
  const tags = source.tags === undefined ? [] : list(source.tags, `${name}.tags`, 100).map((tag) => text(tag, `${name}.tag`));
  return {
    id: id(source.id, `${name}.id`),
    title: text(source.title, `${name}.title`),
    url: optionalText(source.url, `${name}.url`),
    description: optionalText(source.description, `${name}.description`) || "",
    reproSteps: optionalText(source.reproSteps, `${name}.reproSteps`) || "",
    actual: optionalText(source.actual, `${name}.actual`) || "",
    expected: optionalText(source.expected, `${name}.expected`) || "",
    state: optionalText(source.state, `${name}.state`) || qualityMessage("unknown", language({})),
    severity: optionalText(source.severity, `${name}.severity`),
    assignedTo: optionalText(source.assignedTo, `${name}.assignedTo`),
    assignedToId: optionalText(source.assignedToId, `${name}.assignedToId`),
    areaPath: optionalText(source.areaPath, `${name}.areaPath`),
    tags,
  };
}

function severityHint(bug: Bug): { value: string; evidence: string } | undefined {
  const textValue = `${bug.title}\n${bug.description}\n${bug.reproSteps}`.toLowerCase();
  if (/\b(data loss|security breach|unauthorized access|service unavailable|production outage)\b/.test(textValue))
    return { value: "1 - Critical", evidence: "Title or description mentions data loss, security impact, or production unavailability." };
  if (/\b(crash|blocking|cannot log in|can't log in|corrupt|payment failure)\b/.test(textValue))
    return { value: "2 - High", evidence: "Title or description contains a crash, blocking, corruption, sign-in, or payment failure cue." };
  if (/\b(intermittent|workaround|degraded|slow|minor|cosmetic)\b/.test(textValue))
    return { value: "4 - Low", evidence: "Title or description contains an intermittent, mitigated, degraded, or cosmetic cue." };
  return undefined;
}

function reproductionScore(bug: Bug): { score: number | null; evidence: string[] } {
  const body = `${bug.description}\n${bug.reproSteps}`.toLowerCase();
  const evidence: string[] = [];
  const stepCount = (bug.reproSteps.match(/(?:^|\n)\s*(?:\d+[.)]|[-*])\s+/g) || []).length;
  if (stepCount) evidence.push(`${stepCount} numbered or bulleted reproduction step(s).`);
  if (bug.reproSteps.length >= 40) evidence.push("Reproduction field has at least 40 characters.");
  if (/\b(expected|should|expect)\b/.test(body) || bug.expected) evidence.push("Expected behavior is named.");
  if (/\b(actual|instead|observed|got)\b/.test(body) || bug.actual) evidence.push("Actual behavior is named.");
  if (/\b(browser|version|environment|os|operating system|build)\b/.test(body)) evidence.push("Environment or version context is named.");
  const hasEvidence = !!(bug.description || bug.reproSteps || bug.expected || bug.actual);
  if (!hasEvidence)
    return { score: null, evidence: ["No description, reproduction steps, expected result, or actual result was supplied."] };
  const points = Math.min(
    5,
    (stepCount ? 1 : 0) +
      (bug.reproSteps.length >= 40 ? 1 : 0) +
      (/\b(expected|should|expect)\b/.test(body) || bug.expected ? 1 : 0) +
      (/\b(actual|instead|observed|got)\b/.test(body) || bug.actual ? 1 : 0) +
      (/\b(browser|version|environment|os|operating system|build)\b/.test(body) ? 1 : 0),
  );
  return { score: points, evidence };
}

function bugTriage(input: Input): RoleReport {
  const lang = language(input);
  const bugs = list(input.bugs, "bugs", 200).map((entry, index) => asBug(entry, `bugs[${index}]`));
  const history = list(input.historyBugs || [], "historyBugs", 500).map((entry, index) => asBug(entry, `historyBugs[${index}]`));
  const allowedSeverityValues =
    input.allowedSeverityValues === undefined
      ? []
      : list(input.allowedSeverityValues, "allowedSeverityValues", 100).map((value) => text(value, "allowedSeverityValue"));
  const items = bugs.map((bug) => {
    const duplicates = history
      .filter((candidate) => candidate.id !== bug.id)
      .map((candidate) => ({
        candidate,
        score: similarity(bug.title, candidate.title) * 0.7 + similarity(bug.description, candidate.description) * 0.3,
      }))
      .filter((entry) => entry.score >= 0.34)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const severity = bug.severity ? undefined : severityHint(bug);
    const similarArea = history.filter((candidate) => bug.areaPath && candidate.areaPath?.toLowerCase() === bug.areaPath.toLowerCase());
    const owners = new Map<string, { count: number; id?: string }>();
    for (const candidate of similarArea) {
      if (!candidate.assignedTo) continue;
      const existing = owners.get(candidate.assignedTo) || { count: 0, id: candidate.assignedToId };
      existing.count++;
      owners.set(candidate.assignedTo, existing);
    }
    const owner = [...owners.entries()].sort((a, b) => b[1].count - a[1].count)[0];
    const repro = reproductionScore(bug);
    return { bug, duplicates, severity, owner, repro };
  });
  const rows = items.map(({ bug, duplicates, severity, owner, repro }) => {
    const actions: ReportAction[] = [];
    if (severity && severity.value !== bug.severity && allowedSeverityValues.includes(severity.value))
      actions.push({
        label: `Propose ${severity.value}`,
        tool: "update_work_item",
        args: { id: bug.id, fields: { "Microsoft.VSTS.Common.Severity": severity.value } },
      });
    if (owner?.[1].id && owner[0] !== bug.assignedTo)
      actions.push({
        label: `Propose owner ${owner[0]}`,
        tool: "update_work_item",
        args: { id: bug.id, fields: { "System.AssignedTo": owner[1].id } },
      });
    actions.push({
      label: "Review suggestions",
      prompt: `Review triage suggestions for bug #${bug.id}. Confirm duplicates, severity, reproduction details, and owner with the team before changing anything.`,
    });
    return {
      cells: [
        `#${bug.id} ${bug.title}`,
        duplicates.length
          ? duplicates.map(({ candidate, score }) => `#${candidate.id} ${candidate.title} (${Math.round(score * 100)}%)`).join("\n")
          : "No close title/description match in supplied history.",
        severity
          ? `${severity.value}: ${severity.evidence}${allowedSeverityValues.includes(severity.value) ? "" : " The process did not confirm this value as allowed; no update action is offered."}`
          : bug.severity || "No severity recommendation; evidence is insufficient.",
        repro.score === null
          ? qualityMessage("unknown", lang)
          : `${repro.score}/5: ${repro.evidence.join(" ") || "No positive signals found."}`,
        owner ? `${owner[0]} (${owner[1].count} same-area historical bug(s))` : "No assigned same-area history.",
      ],
      id: bug.id,
      url: bug.url,
      tone: duplicates.length || (repro.score !== null && repro.score < 2) ? ("warning" as const) : ("neutral" as const),
      actions,
    };
  });
  return {
    kind: "bug-triage",
    title: qualityMessage("bugsTitle", lang),
    summary: `${bugs.length} recent bug(s) reviewed against ${history.length} historical bug(s). Suggestions are heuristics and no work item was changed.`,
    metrics: [
      { label: qualityMessage("bug", lang), value: bugs.length },
      {
        label: qualityMessage("duplicate", lang),
        value: items.filter((item) => item.duplicates.length).length,
        detail: "At least one title/description Jaccard score ≥ 34%.",
      },
      { label: qualityMessage("severity", lang), value: items.filter((item) => !!item.severity).length },
      { label: qualityMessage("owner", lang), value: items.filter((item) => !!item.owner).length },
    ],
    tables: [
      {
        title: qualityMessage("bugsTitle", lang),
        columns: [
          qualityMessage("bug", lang),
          qualityMessage("duplicate", lang),
          qualityMessage("severity", lang),
          qualityMessage("reproQuality", lang),
          qualityMessage("owner", lang),
        ],
        rows,
      },
    ],
    findings: rows.length
      ? items.slice(0, 20).map(({ bug, duplicates, severity, repro }) => ({
          tone: duplicates.length || (repro.score !== null && repro.score < 2) ? ("warning" as const) : ("neutral" as const),
          text: `#${bug.id}: ${duplicates.length} possible duplicate(s); ${severity ? severity.evidence : "no severity cue was strong enough to recommend a value"}; reproduction evidence ${repro.score === null ? "unknown" : `${repro.score}/5`}.`,
          ids: [bug.id, ...duplicates.map(({ candidate }) => candidate.id)],
        }))
      : [{ tone: "neutral", text: qualityMessage("noEvidence", lang) }],
    basis: [
      {
        label: "Duplicate heuristic",
        description:
          "Token Jaccard similarity is weighted 70% on title and 30% on description; candidates at or above 34% are shown, not marked as duplicates.",
      },
      {
        label: "Severity heuristic",
        description: "Only explicit text cues yield a suggestion; severity is not inferred from missing fields.",
      },
      {
        label: "Good bug report lens",
        description:
          "Checks for reproduction steps, expected and actual behavior, and environment/version context. Missing evidence is unknown, not a failing score.",
      },
      {
        label: "Owner heuristic",
        description:
          "Most frequent assigned person among supplied historical bugs in the exact same area path; suggestions are never applied automatically.",
      },
    ],
    truncated: input.truncated === true || undefined,
  };
}

function regressionSelection(input: Input): RoleReport {
  const lang = language(input);
  const changedItems = list(input.changedItems, "changedItems", 200).map((entry) => {
    const item = record(entry, "changedItems entry");
    return {
      id: id(item.id, "changedItems.id"),
      title: text(item.title, "changedItems.title"),
      url: optionalText(item.url, "changedItems.url"),
    };
  });
  const tests = list(input.tests, "tests", 500).map((entry, index) => {
    const item = record(entry, `tests[${index}]`);
    const linkedItemIds =
      item.linkedItemIds === undefined
        ? []
        : list(item.linkedItemIds, `tests[${index}].linkedItemIds`, 100).map((value) => id(value, "test linkedItemId"));
    const failureRate =
      item.failureRatePercent === undefined ? undefined : count(item.failureRatePercent, `tests[${index}].failureRatePercent`);
    return {
      id: id(item.id, `tests[${index}].id`),
      title: text(item.title, `tests[${index}].title`),
      url: optionalText(item.url, `tests[${index}].url`),
      layer: optionalText(item.layer, `tests[${index}].layer`),
      outcome: optionalText(item.outcome, `tests[${index}].outcome`),
      failureRate,
      linkedItemIds,
      tags: item.tags === undefined ? [] : list(item.tags, `tests[${index}].tags`, 100).map((tag) => text(tag, "test tag")),
    };
  });
  const changedIds = new Set(changedItems.map((item) => item.id));
  const maxTests = input.maxTests === undefined ? 50 : count(input.maxTests, "maxTests");
  if (!Number.isSafeInteger(maxTests) || maxTests < 1 || maxTests > 150) throw new Error("maxTests must be an integer from 1 to 150.");
  const ranked = tests
    .map((test) => {
      const matched = test.linkedItemIds.filter((linkedId) => changedIds.has(linkedId));
      const reasons: string[] = [];
      let score = 0;
      if (matched.length) {
        score += 5;
        reasons.push(`linked to changed work item(s) ${matched.map((value) => `#${value}`).join(", ")}`);
      }
      if (test.failureRate !== undefined && test.failureRate > 0) {
        score += Math.min(4, 1 + Math.ceil(test.failureRate / 25));
        reasons.push(`failed in ${test.failureRate}% of sampled runs`);
      }
      if (/^(failed|error|timeout|aborted)$/i.test(test.outcome || "")) {
        score += 3;
        reasons.push(`last recorded outcome was ${test.outcome}`);
      } else if (!test.outcome) reasons.push("last outcome is unknown");
      if (test.tags.some((tag) => /(?:^|[- ])regression$/i.test(tag))) {
        score += 2;
        reasons.push("tagged for regression");
      }
      return { test, matched, reasons, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.test.id - b.test.id)
    .slice(0, maxTests);
  const plan = input.plan === undefined || input.plan === null ? undefined : record(input.plan, "plan");
  const planId = plan ? id(plan.id, "plan.id") : undefined;
  const suiteName = optionalText(input.suiteName, "suiteName") || `Proposed regression ${new Date(0).toISOString().slice(0, 10)}`;
  const query = ranked.length
    ? `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] = 'Test Case' AND [System.Id] IN (${ranked.map((entry) => entry.test.id).join(", ")})`
    : undefined;
  const action =
    planId && query
      ? [{ label: "Create proposed dynamic suite", tool: "create_test_suite", args: { planId, type: "query", name: suiteName, query } }]
      : undefined;
  return {
    kind: "regression-selection",
    title: qualityMessage("regressionTitle", lang),
    summary: `${ranked.length} candidate(s) ranked from ${changedItems.length} changed work item(s) and ${tests.length} linked test case(s). No tests were run.`,
    metrics: [
      { label: qualityMessage("linkedChanges", lang), value: changedItems.length },
      { label: qualityMessage("selectedTests", lang), value: ranked.length },
      { label: "Change-linked candidates", value: ranked.filter((entry) => entry.matched.length).length },
      { label: "Candidates with known outcome", value: ranked.filter((entry) => !!entry.test.outcome).length },
    ],
    tables: [
      {
        title: qualityMessage("selectedTests", lang),
        columns: [
          qualityMessage("testCase", lang),
          qualityMessage("layer", lang),
          qualityMessage("outcome", lang),
          "Priority score",
          qualityMessage("evidence", lang),
        ],
        rows: ranked.map(({ test, reasons, score }) => ({
          cells: [
            test.title,
            test.layer || qualityMessage("unknown", lang),
            test.outcome || qualityMessage("unknown", lang),
            score,
            reasons.join("; "),
          ],
          id: test.id,
          url: test.url,
          tone: score >= 7 ? ("warning" as const) : ("neutral" as const),
        })),
      },
    ],
    findings: [
      ...(ranked.length
        ? [
            {
              tone: "neutral" as const,
              text: "Scores prioritize direct change links, known failures, recent outcomes, and regression tags; they do not prove that unselected tests are safe to omit.",
            },
          ]
        : [
            {
              tone: "warning" as const,
              text: "No linked test case had sufficient impact or history evidence for selection; coverage is unknown rather than zero risk.",
            },
          ]),
      ...(tests.some((test) => !test.outcome)
        ? [{ tone: "neutral" as const, text: "Some test outcomes were not returned; missing outcomes were not treated as passing." }]
        : []),
    ],
    basis: [
      {
        label: "Selection heuristic",
        description:
          "Direct test-to-changed-item link (+5), prior failure rate (up to +4), failed/timeout latest outcome (+3), and regression tag (+2).",
      },
      {
        label: qualityMessage("linkedChanges", lang),
        description: changedItems.length
          ? changedItems.map((item) => `#${item.id} ${item.title}`).join("; ")
          : qualityMessage("noEvidence", lang),
      },
      {
        label: "Execution policy",
        description: "This operation never executes a test or pipeline. It proposes an existing approved create_test_suite action only.",
      },
    ],
    actions: action,
    truncated: input.truncated === true || undefined,
  };
}

function exploratoryCharter(input: Input): RoleReport {
  const lang = language(input);
  const story = record(input.story, "story");
  const storyId = id(story.id, "story.id");
  const title = text(story.title, "story.title");
  const criteria = optionalText(story.criteria, "story.criteria") || "";
  const description = optionalText(story.description, "story.description") || "";
  const storyUrl = optionalText(story.url, "story.url");
  const timebox = input.timeboxMinutes === undefined ? 60 : count(input.timeboxMinutes, "timeboxMinutes");
  if (timebox < 10 || timebox > 480) throw new Error("timeboxMinutes must be between 10 and 480.");
  const areas = list(input.areas || [], "areas", 20).map((entry) => text(entry, "area"));
  const risks = list(input.risks || [], "risks", 20).map((entry) => text(entry, "risk"));
  const criteriaLines = criteria
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 12);
  const charterAreas = [...new Set([...areas, ...criteriaLines])].slice(0, 12);
  const charterRisks = risks.length
    ? risks
    : ["Use only risks stated in the story or acceptance criteria; add unknown risks with the team before testing."];
  const mission = `Explore ${title} and challenge the behaviors described in work item #${storyId}; record surprises with exact context and evidence.`;
  const path = optionalText(input.wikiPath, "wikiPath") || `/StrideAI/Exploratory Charters/${storyId}-${title.slice(0, 48)}`;
  const markdown = [
    `# Exploratory charter: ${title}`,
    "",
    `- Story: [#${storyId} ${title}](${storyUrl || ""})`,
    `- Time box: ${timebox} minutes`,
    "",
    `## ${qualityMessage("charterMission", lang)}`,
    mission,
    "",
    `## ${qualityMessage("charterAreas", lang)}`,
    ...(charterAreas.length
      ? charterAreas.map((area) => `- ${area}`)
      : ["- No acceptance criteria or exploration areas were supplied; ask the product owner before the session."]),
    "",
    `## ${qualityMessage("charterRisks", lang)}`,
    ...charterRisks.map((risk) => `- ${risk}`),
    "",
    "## Notes and observations",
    "- Record setup, exact steps, observed behavior, expected behavior, and supporting evidence.",
    "",
    "## Story context",
    description || "(No description supplied.)",
    "",
    "## Acceptance criteria",
    criteria || "(No acceptance criteria supplied; coverage is unknown.)",
  ].join("\n");
  const testCaseDescription = [
    `Exploratory charter for work item #${storyId}:`,
    "",
    mission,
    "",
    `Time box: ${timebox} minutes`,
    "",
    `Areas: ${charterAreas.join("; ") || "To be agreed with the product owner."}`,
    `Risks: ${charterRisks.join("; ")}`,
    "",
    "Record session notes and observations before marking this case Ready.",
  ].join("\n");
  const actions: ReportAction[] = [
    { label: qualityMessage("saveWiki", lang), tool: "save_wiki_page", args: { path, content: markdown, mode: "append" } },
    {
      label: qualityMessage("saveTestCase", lang),
      tool: "create_work_items",
      args: {
        items: [
          {
            type: "Test Case",
            title: `Exploratory charter: ${title}`.slice(0, 128),
            fields: { "System.Description": testCaseDescription, "System.Tags": "StrideAI; needs-review" },
            testsId: storyId,
          },
        ],
      },
    },
  ];
  return {
    kind: "exploratory-charter",
    title: qualityMessage("charterTitle", lang),
    summary: mission,
    metrics: [
      { label: qualityMessage("charterTimebox", lang), value: timebox, detail: "minutes" },
      { label: qualityMessage("charterAreas", lang), value: charterAreas.length },
      { label: qualityMessage("charterRisks", lang), value: risks.length },
      {
        label: qualityMessage("coverage", lang),
        value: criteria ? "criteria supplied" : null,
        detail: criteria ? undefined : qualityMessage("unknown", lang),
      },
    ],
    tables: [
      {
        title: qualityMessage("charterAreas", lang),
        columns: [qualityMessage("evidence", lang)],
        rows: charterAreas.map((area) => ({ cells: [area] })),
      },
      {
        title: qualityMessage("charterRisks", lang),
        columns: [qualityMessage("evidence", lang)],
        rows: charterRisks.map((risk) => ({ cells: [risk] })),
      },
    ],
    findings: [
      {
        tone: criteria ? "neutral" : "warning",
        text: criteria
          ? `Charter is grounded in #${storyId} and its acceptance criteria; risks not supplied by the user remain questions.`
          : `#${storyId} has no acceptance criteria in the supplied data; test coverage is unknown.`,
      },
      { tone: "neutral", text: "Saving to the wiki or creating a test case requires the existing approval flow." },
    ],
    basis: [
      { label: "Source work item", description: `#${storyId} ${title}`, url: storyUrl },
      {
        label: "Charter formula",
        description: "Areas are the supplied exploration areas plus non-empty acceptance-criteria lines; no hidden behavior is inferred.",
      },
      { label: qualityMessage("wikiPath", lang), description: path },
    ],
    actions,
  };
}

function qualityDigest(input: Input): RoleReport {
  const lang = language(input);
  const current = input.current === null || input.current === undefined ? undefined : asSnapshot(input.current, "current");
  const history = list(input.history, "history", 50).map((entry, index) => asSnapshot(entry, `history[${index}]`));
  const historyMeta = input.historyMeta === undefined ? undefined : record(input.historyMeta, "historyMeta");
  if (historyMeta) {
    count(historyMeta.runsRead, "historyMeta.runsRead");
    count(historyMeta.artifactsFound, "historyMeta.artifactsFound");
    flag(historyMeta.truncated, "historyMeta.truncated");
  }
  const ordered = [...history].sort((a, b) => a.generatedAt.localeCompare(b.generatedAt));
  const currentOverall = current ? allLayerSlots(current) : undefined;
  const previous = ordered[ordered.length - 1];
  const previousOverall = previous ? allLayerSlots(previous) : undefined;
  const currentCoverage = currentOverall ? percent(currentOverall.covered, currentOverall.total) : null;
  const previousCoverage = previousOverall ? percent(previousOverall.covered, previousOverall.total) : null;
  const cohort = (snapshot: QualitySnapshot) =>
    JSON.stringify([snapshot.planId, snapshot.layers.map((entry) => entry.id).sort(), snapshot.features.map((entry) => entry.key).sort()]);
  const comparable = !!current && !!previous && cohort(current) === cohort(previous);
  const delta = comparable && currentCoverage !== null && previousCoverage !== null ? currentCoverage - previousCoverage : null;
  const flaky = input.flaky === undefined || input.flaky === null ? undefined : asFlaky(input.flaky);
  const failures = input.failures === undefined ? undefined : list(input.failures, "failures", 500).map(asFailure);
  const clusterCount = failures === undefined ? null : clusterFailures(failures).length;
  const currentLayerIds = new Set(current?.layers.map((layer) => layer.id) || []);
  const trendPoints = ordered.slice(-10).flatMap((snapshot) => {
    const coverage = allLayerSlots(snapshot);
    const value = percent(coverage.covered, coverage.total);
    return value === null ? [] : [{ label: snapshot.generatedAt.slice(0, 10), value }];
  });
  if (current && currentCoverage !== null && previous?.generatedAt !== current.generatedAt)
    trendPoints.push({ label: current.generatedAt.slice(0, 10), value: currentCoverage });
  const series = trendPoints.length ? [{ title: qualityMessage("trend", lang), kind: "line" as const, points: trendPoints }] : [];
  const perLayer = current
    ? current.layers.map((layer) => {
        const now = byLayer(current, layer.id);
        const before = previous && previous.layers.some((item) => item.id === layer.id) ? byLayer(previous, layer.id) : undefined;
        return {
          cells: [
            layer.name,
            `${now.covered}/${now.total}`,
            percent(now.covered, now.total) === null ? qualityMessage("unknown", lang) : `${percent(now.covered, now.total)}%`,
            before ? `${before.covered}/${before.total}` : qualityMessage("unknown", lang),
          ],
          tone: now.total && now.covered === now.total ? ("good" as const) : now.covered ? ("warning" as const) : ("neutral" as const),
        };
      })
    : [];
  const historyRows = ordered.map((snapshot) => {
    const coverage = allLayerSlots(snapshot);
    return {
      cells: [
        snapshot.generatedAt,
        snapshot.planName,
        snapshot.features.length,
        `${coverage.covered}/${coverage.total}`,
        percent(coverage.covered, coverage.total) === null
          ? qualityMessage("unknown", lang)
          : `${percent(coverage.covered, coverage.total)}%`,
      ],
      url: snapshot.sourceUrl || snapshot.planUrl,
    };
  });
  if (current && !ordered.some((snapshot) => snapshot.generatedAt === current.generatedAt)) {
    historyRows.push({
      cells: [
        current.generatedAt,
        current.planName,
        current.features.length,
        `${currentOverall?.covered || 0}/${currentOverall?.total || 0}`,
        currentCoverage === null ? qualityMessage("unknown", lang) : `${currentCoverage}%`,
      ],
      url: current.sourceUrl || current.planUrl,
    });
  }
  const findings: RoleReport["findings"] = [];
  if (!current) findings.push({ tone: "neutral", text: qualityMessage("noPlan", lang) });
  if (ordered.length < 1) findings.push({ tone: "neutral", text: qualityMessage("noHistory", lang) });
  if (current && previous && !comparable)
    findings.push({
      tone: "warning",
      text: "The feature cohort, plan, or layers changed. The coverage delta is unknown; per-snapshot observations are not evidence of population-wide improvement.",
    });
  if (delta !== null)
    findings.push({
      tone: delta < 0 ? "warning" : delta > 0 ? "good" : "neutral",
      text: `Coverage changed ${delta > 0 ? "+" : ""}${delta} percentage point(s) since the most recent steward artifact (${previous?.generatedAt.slice(0, 10)}).`,
    });
  if (flaky === undefined)
    findings.push({ tone: "neutral", text: "Flaky-test status is unknown because find_flaky_tests evidence was not supplied." });
  else if (flaky.flakyCandidates.length)
    findings.push({ tone: "warning", text: `${flaky.flakyCandidates.length} flaky candidate(s) were returned by find_flaky_tests.` });
  if (failures === undefined)
    findings.push({ tone: "neutral", text: "Pipeline failure status is unknown because no failure dataset was supplied." });
  else
    findings.push({
      tone: failures.length ? "warning" : "good",
      text: `${failures.length} failure result(s) in the supplied recent-run window, grouped into ${clusterCount} probable cluster(s).`,
    });
  for (const note of list(input.notes || [], "notes", 50).map((value) => text(value, "note")))
    findings.push({ tone: "warning", text: note });
  const failureRows = (failures || []).slice(0, 50).map((failure) => ({
    cells: [
      failure.test,
      failure.message || failure.stack?.split(/\r?\n/)[0] || qualityMessage("unknown", lang),
      failure.runNumber || String(failure.runId),
      [...(failure.commits || []).map((commit) => commit.id.slice(0, 8)), ...(failure.pullRequests || []).map((pr) => `PR #${pr.id}`)].join(
        ", ",
      ) || qualityMessage("unknown", lang),
    ],
    id: failure.runId,
    url: failure.runUrl,
  }));
  const metrics = [
    {
      label: qualityMessage("coverage", lang),
      value: currentCoverage === null ? null : `${currentCoverage}%`,
      detail: current ? `${currentOverall?.covered} covered cells / ${currentOverall?.total} cells` : qualityMessage("unknown", lang),
    },
    {
      label: qualityMessage("trend", lang),
      value: delta === null ? null : `${delta > 0 ? "+" : ""}${delta} pp`,
      detail: previous
        ? `${previous.generatedAt.slice(0, 10)} → ${current?.generatedAt.slice(0, 10) || qualityMessage("unknown", lang)}`
        : qualityMessage("unknown", lang),
    },
    {
      label: qualityMessage("needsReview", lang),
      value: current?.reviewCount ?? null,
      detail: current?.reviewCount === undefined ? qualityMessage("unknown", lang) : undefined,
    },
    {
      label: qualityMessage("signedOff", lang),
      value: current?.signedOffCount ?? null,
      detail: current?.signedOffCount === undefined ? qualityMessage("unknown", lang) : undefined,
    },
    { label: "Flaky candidates", value: flaky?.flakyCandidates.length ?? null },
    { label: qualityMessage("failures", lang), value: failures?.length ?? null },
  ];
  const basis: RoleReport["basis"] = [
    {
      label: "Coverage formula",
      description:
        "Covered feature-layer cells divided by all feature-layer cells in each actual steward snapshot; missing historical sign-off and review fields remain unknown.",
    },
    {
      label: qualityMessage("history", lang),
      description: ordered.length
        ? `${ordered.length} validated steward artifact(s), ordered by generatedAt; current live plan is shown separately.${historyMeta ? ` ${historyMeta.artifactsFound} artifact(s) found in ${historyMeta.runsRead} inspected run(s).` : ""}`
        : qualityMessage("noHistory", lang),
    },
    ...(current?.planUrl ? [{ label: qualityMessage("testPlan", lang), description: current.planName, url: current.planUrl }] : []),
    ...(optionalText(input.pipelineUrl, "pipelineUrl")
      ? [
          {
            label: qualityMessage("pipeline", lang),
            description: text(input.pipeline, "pipeline"),
            url: optionalText(input.pipelineUrl, "pipelineUrl"),
          },
        ]
      : []),
    ...(currentLayerIds.size ? [{ label: qualityMessage("layer", lang), description: [...currentLayerIds].join(", ") }] : []),
  ];
  return {
    kind: "quality-digest",
    title: qualityMessage("digestTitle", lang),
    summary: current
      ? `${current.planName}: ${current.features.length} feature(s), ${currentCoverage === null ? "coverage unknown" : `${currentCoverage}% feature-layer coverage`}; ${ordered.length} historical steward artifact(s).`
      : qualityMessage("noPlan", lang),
    metrics,
    tables: [
      {
        title: qualityMessage("coverage", lang),
        columns: [qualityMessage("layer", lang), "Covered cells", qualityMessage("percent", lang), "Previous covered cells"],
        rows: perLayer,
      },
      {
        title: qualityMessage("history", lang),
        columns: [
          "Generated",
          qualityMessage("testPlan", lang),
          qualityMessage("featureCount", lang),
          "Covered cells",
          qualityMessage("percent", lang),
        ],
        rows: historyRows,
      },
      {
        title: qualityMessage("failures", lang),
        columns: [qualityMessage("testCase", lang), "Error", qualityMessage("run", lang), qualityMessage("linkedChanges", lang)],
        rows: failureRows,
      },
      {
        title: "Flaky-test evidence",
        columns: [qualityMessage("testCase", lang), "Failed runs", "Runs with results", "Failure rate"],
        rows: (flaky?.flakyCandidates || []).slice(0, 50).map((entry) => ({
          cells: [String(entry.test), Number(entry.failedIn), Number(entry.of), `${Number(entry.failureRatePercent)}%`],
          tone: "warning" as const,
        })),
      },
    ],
    series,
    findings: findings.length ? findings : [{ tone: "neutral", text: qualityMessage("noEvidence", lang) }],
    basis,
    truncated: input.truncated === true || undefined,
  };
}

/** Pure, validated report analysis shared by the browser tools and pipeline-side consumers. */
export function runQualityAnalysis(operation: string, input: Record<string, unknown>): RoleReport {
  if (!isRecord(input)) throw new Error("input must be an object.");
  const toolOperations: Readonly<Record<string, QualityAnalysisOperation>> = {
    get_test_pool: "test-pool",
    get_quality_insights: "quality-insights",
    triage_bugs: "bug-triage",
    pick_regression: "regression-selection",
    create_exploratory_charter: "exploratory-charter",
    get_quality_digest: "quality-digest",
  };
  switch (toolOperations[operation] || operation) {
    case "test-pool":
      return qualityPool(input);
    case "quality-insights":
      return qualityInsights(input);
    case "bug-triage":
      return bugTriage(input);
    case "regression-selection":
      return regressionSelection(input);
    case "exploratory-charter":
      return exploratoryCharter(input);
    case "quality-digest":
      return qualityDigest(input);
    default:
      throw new Error(`Unknown quality analysis operation '${operation}'.`);
  }
}
