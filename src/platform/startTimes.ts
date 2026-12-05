/**
 * How long each StrideAI page took to start, step by step, so a slow page on a particular server can be traced to the
 * step that waits. Every StrideAI page is served from the same extension address, so the last start of each page is kept
 * in this browser's local storage and Check setup can show them all. Nothing leaves the browser.
 */

export interface StartStep {
  step: string;
  /** Milliseconds since the page began to load. */
  at: number;
}

export interface StartRecord {
  page: string;
  /** When the page finished starting (ISO time). */
  when: string;
  /** Milliseconds from the start of loading until the page showed. */
  total: number;
  steps: StartStep[];
}

const KEY = "strideai.startTimes";
const steps: StartStep[] = [];
let finished = false;

function now(): number {
  return typeof performance !== "undefined" ? Math.round(performance.now()) : 0;
}

/** Notes that a start-up step just ended. Steps after the page showed are ignored. */
export function markStart(step: string): void {
  if (!finished) steps.push({ step, at: now() });
}

/** Saves this page's start-up once it shows; later calls do nothing. */
export function finishStart(page: string): void {
  if (finished) return;
  finished = true;
  const total = now();
  const record: StartRecord = { page, when: new Date().toISOString(), total, steps: [...steps, { step: "show", at: total }] };
  try {
    const all = readStartTimes().filter((entry) => entry.page !== page);
    localStorage.setItem(KEY, JSON.stringify([record, ...all].slice(0, 12)));
  } catch {
    // Storage blocked or full: timings are only a diagnostic.
  }
}

/** The last start of each page, newest first. */
export function readStartTimes(): StartRecord[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter(
          (entry): entry is StartRecord =>
            !!entry && typeof entry.page === "string" && typeof entry.total === "number" && Array.isArray(entry.steps),
        )
      : [];
  } catch {
    return [];
  }
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

/** One line per page: the total, then how long each step took after the one before it. */
export function describeStart(record: StartRecord): string {
  let previous = 0;
  const parts = record.steps.map((entry) => {
    const took = Math.max(0, entry.at - previous);
    previous = entry.at;
    return `${entry.step} ${seconds(took)}`;
  });
  return `${seconds(record.total)} (${parts.join(", ")})`;
}

/** For tests: forget this page's steps. */
export function resetStartForTests(): void {
  steps.length = 0;
  finished = false;
}
