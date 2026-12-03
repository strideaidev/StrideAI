// Personal search feedback: a thumbs up or down on an answer, kept in this browser only.
//
// Each rating belongs to one answer and remembers which wiki pages that answer read. A page's score is derived from the
// ratings, never stored on its own, so one answer always counts once (a reload doesn't let it count again), changing a
// rating or taking it back is exact, and a reset is simply dropping the ratings. Nothing here leaves the browser:
// colleagues don't see it, Azure DevOps doesn't store it, and no model learns from it.

import { isMemoryPath } from "./teamMemory";

export type Vote = 1 | -1;

interface Rating {
  vote: Vote;
  pages: string[];
  /** When it was given, in milliseconds; the oldest ratings go first once the list is full. */
  at: number;
}

interface Store {
  version: 2;
  ratings: Record<string, Rating>;
}

const KEY = (projectId: string) => `strideai:wikiFeedback:${projectId}`;
/** How far one page can move either way, in votes. */
const MAX_VOTES = 3;
/** How much one vote moves a page in search. */
const STEP = 0.07;
const MAX_RATINGS = 500;

const empty = (): Store => ({ version: 2, ratings: {} });

function isRating(value: unknown): value is Rating {
  if (!value || typeof value !== "object") return false;
  const rating = value as Partial<Rating>;
  return (
    (rating.vote === 1 || rating.vote === -1) &&
    Array.isArray(rating.pages) &&
    rating.pages.every((page) => typeof page === "string") &&
    Number.isFinite(rating.at)
  );
}

/**
 * Reads the store. 0.90 kept a score per page instead of ratings per answer: each such page becomes one rating with
 * the score's direction, so earlier feedback keeps pointing the same way.
 */
function read(projectId: string): Store {
  let parsed: unknown;
  try {
    parsed = JSON.parse(storage()?.getItem(KEY(projectId)) || "null");
  } catch {
    return empty();
  }
  if (!parsed || typeof parsed !== "object") return empty();
  const store = parsed as Partial<Store>;
  if (store.version === 2 && store.ratings && typeof store.ratings === "object") {
    return { version: 2, ratings: Object.fromEntries(Object.entries(store.ratings).filter((entry) => isRating(entry[1]))) };
  }
  const ratings: Record<string, Rating> = {};
  for (const [path, score] of Object.entries(parsed)) {
    if (typeof score === "number" && Number.isFinite(score) && score !== 0) {
      ratings[`legacy:${path}`] = { vote: score > 0 ? 1 : -1, pages: [path], at: 0 };
    }
  }
  return { version: 2, ratings };
}

/** The browser's storage, or undefined where the page may not use it (some private windows and sandboxes throw). */
function storage(): Storage | undefined {
  try {
    return globalThis.localStorage || undefined;
  } catch {
    return undefined;
  }
}

/** Saves the store; false when the browser refused (no storage, or storage full), so the caller can say so. */
function write(projectId: string, store: Store): boolean {
  const local = storage();
  if (!local) return false;
  try {
    if (Object.keys(store.ratings).length) local.setItem(KEY(projectId), JSON.stringify(store));
    else local.removeItem(KEY(projectId));
    return true;
  } catch {
    return false;
  }
}

/** This person's rating of one answer, or 0 when there is none. */
export function ratingOf(projectId: string, answerId: string): Vote | 0 {
  return read(projectId).ratings[answerId]?.vote || 0;
}

/**
 * Rates an answer by every wiki page it read, replacing any earlier rating of the same answer; 0 takes the rating
 * back. An answer that read no pages has nothing to rate. Returns false when the browser didn't let it be saved.
 */
export function rateAnswer(projectId: string, answerId: string, pages: string[], vote: Vote | 0, now = Date.now()): boolean {
  const store = read(projectId);
  const unique = [...new Set(pages)];
  if (vote && unique.length) store.ratings[answerId] = { vote, pages: unique, at: now };
  else delete store.ratings[answerId];
  const entries = Object.entries(store.ratings);
  if (entries.length > MAX_RATINGS) {
    entries.sort((a, b) => a[1].at - b[1].at);
    store.ratings = Object.fromEntries(entries.slice(-MAX_RATINGS));
  }
  return write(projectId, store);
}

/** How many answers this person rated in the project, for Settings. */
export function ratedAnswers(projectId: string): number {
  return Object.keys(read(projectId).ratings).length;
}

/** Forgets every rating this person gave in the project; false when the browser didn't let it. */
export function clearFeedback(projectId: string): boolean {
  return write(projectId, empty());
}

/** Each rated page's net votes, at most MAX_VOTES either way. */
export function pageScores(projectId: string): Map<string, number> {
  const scores = new Map<string, number>();
  for (const rating of Object.values(read(projectId).ratings)) {
    for (const page of rating.pages) scores.set(page, (scores.get(page) || 0) + rating.vote);
  }
  for (const [page, score] of scores) {
    const capped = Math.max(-MAX_VOTES, Math.min(MAX_VOTES, score));
    if (capped) scores.set(page, capped);
    else scores.delete(page);
  }
  return scores;
}

/** Team memory a little above other pages, and this person's feedback at most about a fifth up or down. */
export const MEMORY_BOOST = 1.15;

export function rankBoost(projectId: string): (path: string) => number {
  const scores = pageScores(projectId);
  return (path) => (isMemoryPath(path) ? MEMORY_BOOST : 1) * (1 + STEP * (scores.get(path) || 0));
}
