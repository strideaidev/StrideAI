import { reportList, reportNumber, reportRecord } from "../rolePacks/report";
import type { ReportTone, RoleReport } from "../rolePacks/report";
import { runQualityAnalysis } from "./analytics";
export interface PipelineReport extends RoleReport {
  gate: {
    status: "passed" | "failed" | "unknown";
    complete: boolean;
    reviews: number | null;
    uncovered: number | null;
    failures: number | null;
    flaky: number | null;
  };
}

export function runPipelineAnalysis(operation: string, input: Record<string, unknown>): PipelineReport {
  if (operation !== "pipeline-report") throw new Error(`Unknown pipeline quality operation: ${operation}`);
  const digestInput = reportRecord(input.digest, "quality digest");
  const digest = runQualityAnalysis("quality-digest", digestInput);
  const regression =
    input.regression === null || input.regression === undefined
      ? undefined
      : runQualityAnalysis("regression-selection", reportRecord(input.regression, "regression selection"));
  const current = digestInput.current ? reportRecord(digestInput.current, "snapshot") : undefined;
  const layers = current ? reportList(current.layers, "layers", 20) : [];
  const features = current ? reportList(current.features, "features", 1000) : [];
  const uncovered = current
    ? features.reduce((sum, feature) => {
        const counts = reportRecord(feature.layerCounts, "layer counts");
        return sum + layers.filter((layer) => !reportNumber(counts[String(layer.id)] ?? 0, "layer coverage")).length;
      }, 0)
    : null;
  const queue = input.reviewQueue === undefined ? undefined : reportList(input.reviewQueue, "review queue", 500);
  const reviews = queue ? queue.length : current?.reviewCount === undefined ? null : reportNumber(current.reviewCount, "review count");
  const failures = Array.isArray(digestInput.failures) ? digestInput.failures.length : null;
  const flakyData = digestInput.flaky ? reportRecord(digestInput.flaky, "flaky evidence") : undefined;
  const flaky =
    flakyData && Array.isArray(flakyData.flakyCandidates) && Array.isArray(flakyData.consistentlyFailing)
      ? flakyData.flakyCandidates.length + flakyData.consistentlyFailing.length
      : null;
  const asOf = typeof input.asOf === "string" ? Date.parse(input.asOf) : NaN;
  const observed = current && typeof current.generatedAt === "string" ? Date.parse(current.generatedAt) : NaN;
  if (!Number.isFinite(asOf)) throw new Error("A valid quality-gate observation time is required.");
  const fresh = Number.isFinite(observed) && observed <= asOf && asOf - observed <= 48 * 3_600_000;
  const complete =
    input.complete === true &&
    fresh &&
    features.length > 0 &&
    layers.length > 0 &&
    reviews !== null &&
    failures !== null &&
    flaky !== null &&
    flakyData?.complete === true &&
    !!regression &&
    regression.truncated !== true &&
    digest.truncated !== true &&
    digestInput.truncated !== true;
  const failed = !!((reviews ?? 0) + (uncovered ?? 0) + (failures ?? 0) + (flaky ?? 0));
  const status = !complete ? "unknown" : failed ? "failed" : "passed";
  const tone: ReportTone = status === "passed" ? "good" : status === "failed" ? "critical" : "warning";
  return {
    ...digest,
    kind: "pipeline-quality",
    gate: { status, complete, reviews, uncovered, failures, flaky },
    metrics: [{ label: "Quality gate", value: status, tone }, ...digest.metrics],
    tables: [
      ...digest.tables,
      ...(regression?.tables ?? []),
      {
        title: "Read-only review reminders",
        columns: ["Test case", "Reminder"],
        rows: (queue ?? []).map((item) => ({
          id: typeof item.id === "number" ? item.id : undefined,
          cells: [`#${String(item.id)} ${String(item.title ?? "")}`, "Needs review; approve or send back in the Quality workspace."],
          tone: "warning",
        })),
      },
    ],
    findings: [
      ...digest.findings,
      ...(regression?.findings ?? []),
      {
        tone,
        text: complete
          ? `The explicit quality gate ${status}.`
          : "The gate is unknown: missing, stale, sampled or incomplete evidence must not pass.",
      },
    ],
    basis: [
      ...digest.basis,
      ...(regression?.basis ?? []),
      {
        label: "Read-only gate",
        description:
          "Pass requires a nonempty snapshot no older than 48 hours, complete sampled test outcomes, a known regression/change window, no missing layer coverage, no review backlog, no failures and no flaky/consistently failing candidates. This samples published evidence; it never runs tests, generates test code, changes cases, creates suites or sends comments.",
      },
    ],
  };
}
