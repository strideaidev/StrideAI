// Team memory: answers and corrections that teammates approved, kept as ordinary pages in the project wiki.
//
// Nothing is trained and nothing leaves the organization. A saved answer is a wiki page under MEMORY_ROOT, so the wiki
// index finds it like any page, Azure DevOps permissions and page history apply, and anyone can edit or delete it.
// Saving goes through the usual approval card (save_wiki_page), so the model can't write memory on its own.
//
// Feedback (thumbs up or down on an answer) is personal: it nudges the pages that answer read, in this browser only.

import { t } from "../../i18n";

export const MEMORY_ROOT = "/StrideAI Memory";

export const isMemoryPath = (path: string) => path === MEMORY_ROOT || path.startsWith(`${MEMORY_ROOT}/`);

/** A wiki page name from the question: characters wiki page names can't hold become spaces, at most 80 characters. */
export function memoryPagePath(question: string, date = new Date()): string {
  const name = question
    .replace(/[\\/:*?"<>|#%{}[\]\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\-\s]+|[.\-\s]+$/g, "");
  const short = [...name].length > 80 ? `${[...name].slice(0, 79).join("").trimEnd()}…` : name;
  return `${MEMORY_ROOT}/${short || t("memoryUntitled", { date: date.toISOString().slice(0, 10) })}`;
}

export interface MemorySource {
  title: string;
  url: string;
}

/** The Markdown of one memory entry; entries for the same question are appended to the same page. */
export function memoryEntry(entry: { question: string; answer: string; sources: MemorySource[]; savedBy: string; date?: Date }): string {
  const date = (entry.date || new Date()).toISOString().slice(0, 10);
  const question = entry.question.replace(/\s+/g, " ").trim();
  const sources = entry.sources.length
    ? `\n\n**${t("memorySources")}**\n\n${entry.sources.map((source) => `- [${source.title.replace(/[[\]]/g, "")}](${source.url})`).join("\n")}`
    : "";
  return `## ${question}\n\n${entry.answer.trim()}${sources}\n\n_${t("memorySavedBy", { name: entry.savedBy || "?", date })}_\n`;
}

/** The wiki pages an answer read (read_wiki_page results), as sources for a memory entry and targets for feedback. */
export function pagesRead(calls: { name: string; result?: string }[]): (MemorySource & { path: string })[] {
  const pages = new Map<string, MemorySource & { path: string }>();
  for (const call of calls) {
    if (call.name !== "read_wiki_page" || !call.result) continue;
    try {
      const parsed = JSON.parse(call.result) as { path?: unknown; url?: unknown };
      if (typeof parsed.path !== "string" || typeof parsed.url !== "string" || !/^https:\/\//.test(parsed.url)) continue;
      const title = parsed.path.split("/").filter(Boolean).pop() || parsed.path;
      pages.set(parsed.path, { path: parsed.path, url: parsed.url, title: title.replace(/-/g, " ") });
    } catch {
      // A result that isn't JSON came from an error; it read nothing.
    }
  }
  return [...pages.values()];
}

// Personal feedback, per project, in this browser.

const FEEDBACK_KEY = (projectId: string) => `strideai:wikiFeedback:${projectId}`;
const MAX_VOTES = 3;
const STEP = 0.07;
const MAX_PAGES = 500;

type Votes = Record<string, number>;

function readVotes(projectId: string): Votes {
  try {
    const parsed = JSON.parse(globalThis.localStorage?.getItem(FEEDBACK_KEY(projectId)) || "{}") as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, number] => Number.isFinite(entry[1])));
  } catch {
    return {};
  }
}

/** Records a thumbs up (+1) or down (-1) for the pages an answer read; each page moves at most MAX_VOTES either way. */
export function recordFeedback(projectId: string, paths: string[], vote: 1 | -1): void {
  if (!paths.length) return;
  const votes = readVotes(projectId);
  for (const path of paths) {
    const next = Math.max(-MAX_VOTES, Math.min(MAX_VOTES, (votes[path] || 0) + vote));
    if (next) votes[path] = next;
    else delete votes[path];
  }
  // The oldest entries go first when the list grows past its limit; object keys keep insertion order.
  const kept = Object.entries(votes).slice(-MAX_PAGES);
  try {
    globalThis.localStorage?.setItem(FEEDBACK_KEY(projectId), JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Private windows and full storage: feedback is a convenience, the answer stays the same.
  }
}

/** Clears this person's feedback for the project. */
export function clearFeedback(projectId: string): void {
  try {
    globalThis.localStorage?.removeItem(FEEDBACK_KEY(projectId));
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

/** Team memory a little above other pages, and this person's feedback at most about a fifth up or down. */
export const MEMORY_BOOST = 1.15;

export function rankBoost(projectId: string): (path: string) => number {
  const votes = readVotes(projectId);
  return (path) => (isMemoryPath(path) ? MEMORY_BOOST : 1) * (1 + STEP * (votes[path] || 0));
}
