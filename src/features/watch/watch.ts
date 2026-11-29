// Pure functions shared by the pipeline task, which finds anomalies, and the extension, which reads the report.

export const WATCH_ARTIFACT = "StrideAIWatch";
export const WATCH_FILE = "strideai-watch.json";
/** Build tag on runs that published a report, so the chat finds the newest one without opening every run. */
export const WATCH_TAG = "strideai-watch";

export const FINDING_KINDS = ["pipelineFailures", "pipelineSlower", "bugInflow", "bulkEdits", "bulkCloses"] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];
export type FindingSeverity = "high" | "medium";

export interface Finding {
  kind: FindingKind;
  severity: FindingSeverity;
  /** What it's about: a pipeline's or a person's name, or empty for the project. */
  subject: string;
  /** The numbers behind it, which the message shows. */
  values: Record<string, number>;
  /** Where to look in Azure DevOps. */
  url?: string;
}

export interface WatchReport {
  version: 1;
  generatedAt: string;
  windowHours: number;
  findings: Finding[];
  /** How much was looked at, so "nothing found" can be told apart from "nothing checked". */
  checked: { runs: number; bugs: number; changes: number };
  /** Parts that couldn't be checked, and why. */
  notes: string[];
  /** What a model proposed to do about the findings, when the task was given one. Plain text, one per finding at most. */
  proposals?: Proposal[];
}

export interface Proposal {
  /** Index into findings. */
  finding: number;
  /** One or two sentences: the likely cause and the next step. */
  text: string;
}

export const MAX_PROPOSALS = 10;

/** Proposals as the task's model wrote them, limited to known findings, one per finding, plain text. */
export function cleanProposals(raw: unknown, findingCount: number): Proposal[] {
  const proposals: Proposal[] = [];
  const seen = new Set<number>();
  for (const entry of Array.isArray(raw) ? raw : []) {
    if (!entry || typeof entry !== "object") continue;
    const source = entry as Record<string, unknown>;
    const finding = typeof source.finding === "number" ? Math.floor(source.finding) : -1;
    const text = oneLine(source.text, 400)
      .replace(/<[^>]*>/g, "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .trim();
    if (finding < 0 || finding >= findingCount || seen.has(finding) || !text) continue;
    seen.add(finding);
    proposals.push({ finding, text });
    if (proposals.length >= MAX_PROPOSALS) break;
  }
  return proposals;
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** How far back the usual level of a pipeline is measured. */
export const BASELINE_DAYS = 14;
const BUG_BASELINE_DAYS = 28;

const median = (values: number[]): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export interface RunSample {
  pipeline: string;
  pipelineId: number;
  /** succeeded, partiallySucceeded, failed, or canceled. */
  result: string;
  start?: string;
  finish: string;
  url?: string;
}

/**
 * Pipelines that started failing far more often, or running far longer, in the window than over the two weeks before.
 * A few runs prove little, so each rule needs a minimum number of runs.
 */
export function pipelineFindings(runs: RunSample[], now: Date, windowHours: number): Finding[] {
  const windowStart = now.getTime() - windowHours * HOUR;
  const baselineStart = windowStart - BASELINE_DAYS * DAY;
  const byPipeline = new Map<number, RunSample[]>();
  for (const run of runs) {
    const at = Date.parse(run.finish);
    if (!Number.isFinite(at) || at < baselineStart || at > now.getTime()) continue;
    byPipeline.set(run.pipelineId, [...(byPipeline.get(run.pipelineId) || []), run]);
  }
  const findings: Finding[] = [];
  for (const list of byPipeline.values()) {
    const recent = list.filter((run) => Date.parse(run.finish) >= windowStart && run.result !== "canceled");
    const before = list.filter((run) => Date.parse(run.finish) < windowStart && run.result !== "canceled");
    const name = list[0].pipeline;
    const url = list.find((run) => run.url)?.url;

    const failed = recent.filter((run) => run.result === "failed").length;
    const rate = percent(failed, recent.length);
    const usualRate = percent(before.filter((run) => run.result === "failed").length, before.length);
    const unusual = before.length >= 5 ? rate - usualRate >= 30 : rate >= 60;
    if (recent.length >= 3 && rate >= 50 && unusual)
      findings.push({
        kind: "pipelineFailures",
        severity: rate >= 80 ? "high" : "medium",
        subject: name,
        values: { failed, runs: recent.length, percent: rate, usualPercent: before.length >= 5 ? usualRate : -1 },
        url,
      });

    const seconds = (run: RunSample) => (Date.parse(run.finish) - Date.parse(run.start || "")) / 1000;
    const durations = (sample: RunSample[]) =>
      sample.filter((run) => run.result === "succeeded" && Number.isFinite(seconds(run)) && seconds(run) > 0).map(seconds);
    const recentDurations = durations(recent);
    const usualDurations = durations(before);
    if (recentDurations.length >= 2 && usualDurations.length >= 5) {
      const current = median(recentDurations);
      const typical = median(usualDurations);
      if (current >= typical * 1.5 && current - typical >= 180)
        findings.push({
          kind: "pipelineSlower",
          severity: current >= typical * 2.5 ? "high" : "medium",
          subject: name,
          values: { minutes: Math.round(current / 60), usualMinutes: Math.round(typical / 60) },
          url,
        });
    }
  }
  return findings;
}

/** Far more bugs created in the window than usual for a window that long, over the four weeks before. */
export function bugFindings(created: string[], now: Date, windowHours: number, url?: string): Finding[] {
  const windowStart = now.getTime() - windowHours * HOUR;
  const baselineStart = windowStart - BUG_BASELINE_DAYS * DAY;
  const times = created.map((value) => Date.parse(value)).filter((at) => Number.isFinite(at) && at <= now.getTime());
  const count = times.filter((at) => at >= windowStart).length;
  const before = times.filter((at) => at >= baselineStart && at < windowStart).length;
  const usual = before / ((BUG_BASELINE_DAYS * 24) / windowHours);
  if (count < 5 || count < usual * 2) return [];
  return [
    {
      kind: "bugInflow",
      severity: count >= 10 && count >= usual * 3 ? "high" : "medium",
      subject: "",
      values: { count, usual: Math.round(usual * 10) / 10 },
      url,
    },
  ];
}

export interface ChangeSample {
  id: number;
  /** Who changed the item last. */
  by: string;
  at: string;
  /** Whether the item is now closed, done, resolved, or removed, and when its state last changed. */
  closed: boolean;
  stateChangedAt?: string;
}

/**
 * One person changing or closing an unusual number of work items in the window: often a bulk edit, a script,
 * or an assistant doing more than intended. People in `ignore`, such as service accounts, aren't reported.
 */
export function changeFindings(
  changes: ChangeSample[],
  now: Date,
  windowHours: number,
  threshold: number,
  ignore: string[] = [],
): Finding[] {
  const windowStart = now.getTime() - windowHours * HOUR;
  const skip = new Set(ignore.map((name) => name.trim().toLowerCase()).filter(Boolean));
  const edits = new Map<string, number>();
  const closes = new Map<string, number>();
  for (const change of changes) {
    const at = Date.parse(change.at);
    if (!change.by || skip.has(change.by.toLowerCase()) || !Number.isFinite(at) || at < windowStart || at > now.getTime()) continue;
    edits.set(change.by, (edits.get(change.by) || 0) + 1);
    const closedAt = Date.parse(change.stateChangedAt || "");
    if (change.closed && Number.isFinite(closedAt) && closedAt >= windowStart) closes.set(change.by, (closes.get(change.by) || 0) + 1);
  }
  const findings: Finding[] = [];
  const closeThreshold = Math.max(10, Math.round(threshold / 2));
  for (const [person, count] of closes)
    if (count >= closeThreshold) findings.push({ kind: "bulkCloses", severity: "high", subject: person, values: { count } });
  for (const [person, count] of edits)
    if (count >= threshold && !findings.some((finding) => finding.subject === person))
      findings.push({ kind: "bulkEdits", severity: count >= threshold * 2 ? "high" : "medium", subject: person, values: { count } });
  return findings;
}

/** High first, then by kind, so the most urgent finding leads. */
export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1) ||
      FINDING_KINDS.indexOf(a.kind) - FINDING_KINDS.indexOf(b.kind) ||
      a.subject.localeCompare(b.subject),
  );
}

/** One line in English for the pipeline's log and summary; the chat writes its own in the person's language. */
export function describeFinding(finding: Finding): string {
  const v = finding.values;
  switch (finding.kind) {
    case "pipelineFailures":
      return `${finding.subject}: ${v.failed} of ${v.runs} runs failed (${v.percent}%)${v.usualPercent >= 0 ? `, usually ${v.usualPercent}%` : ""}.`;
    case "pipelineSlower":
      return `${finding.subject}: runs take ${v.minutes} minutes, usually ${v.usualMinutes}.`;
    case "bugInflow":
      return `${v.count} new bugs, usually about ${v.usual} in the same time.`;
    case "bulkEdits":
      return `${finding.subject} changed ${v.count} work items.`;
    case "bulkCloses":
      return `${finding.subject} closed or removed ${v.count} work items.`;
  }
}

const safeUrl = (value: unknown) => (typeof value === "string" && /^https?:\/\//i.test(value) ? value.slice(0, 2000) : undefined);
const oneLine = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\r\n]+/g, " ").slice(0, max) : "");

/** A report read from a pipeline artifact, which anyone who can run a pipeline can write: cleaned field by field. */
export function readWatchReport(value: unknown): WatchReport | undefined {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Record<string, unknown>;
  if (source.version !== 1 || typeof source.generatedAt !== "string" || !Number.isFinite(Date.parse(source.generatedAt))) return undefined;
  const findings: Finding[] = [];
  for (const raw of Array.isArray(source.findings) ? source.findings.slice(0, 50) : []) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (!FINDING_KINDS.includes(item.kind as FindingKind)) continue;
    const values: Record<string, number> = {};
    const rawValues = item.values && typeof item.values === "object" ? (item.values as Record<string, unknown>) : {};
    for (const [key, number] of Object.entries(rawValues).slice(0, 10))
      if (/^[a-zA-Z]{1,20}$/.test(key) && typeof number === "number" && Number.isFinite(number)) values[key] = number;
    findings.push({
      kind: item.kind as FindingKind,
      severity: item.severity === "high" ? "high" : "medium",
      subject: oneLine(item.subject, 200),
      values,
      url: safeUrl(item.url),
    });
  }
  const checked = (source.checked && typeof source.checked === "object" ? source.checked : {}) as Record<string, unknown>;
  const count = (key: string) => {
    const number = checked[key];
    return typeof number === "number" && Number.isFinite(number) ? Math.max(0, Math.round(number)) : 0;
  };
  const hours = source.windowHours;
  return {
    version: 1,
    generatedAt: new Date(Date.parse(source.generatedAt)).toISOString(),
    windowHours: typeof hours === "number" && Number.isFinite(hours) && hours > 0 ? Math.min(Math.round(hours), 24 * 31) : 24,
    findings: sortFindings(findings),
    checked: { runs: count("runs"), bugs: count("bugs"), changes: count("changes") },
    notes: (Array.isArray(source.notes) ? source.notes : [])
      .filter((note): note is string => typeof note === "string")
      .slice(0, 10)
      .map((note) => oneLine(note, 300)),
    ...(Array.isArray(source.proposals) && source.proposals.length ? { proposals: cleanProposals(source.proposals, findings.length) } : {}),
  };
}
