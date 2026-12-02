// Updates product knowledge pages: reads the work items finished since a page's marker, asks the model to merge them
// into the page, and saves the page only if nobody changed it in the meantime (the wiki's version check).
import { AdoProject, failedStatus } from "../../platform/ado/core";
import { getTeamAreas, teamAreaClause } from "../../platform/ado/teams";
import { findWikiPage, listWikis, mainWiki, saveWikiPage, Wiki, wikiPageLink, writeWikiPage } from "../../platform/ado/wiki";
import { getWorkItemsMany, queryIds } from "../../platform/ado/workItems";
import type { ProductPages } from "../grounding/grounding";
import { LANGUAGES } from "../../i18n";
import type { KnowledgeSchedule } from "./schedule";
import { askJson } from "../oneClick/modelJson";
import {
  areaScope,
  DoneItem,
  DONE_FIELDS,
  doneQuery,
  firstSince,
  isPageDue,
  knowledgeSystemPrompt,
  knowledgeUserPrompt,
  languageRule,
  MAX_ITEMS,
  nextMarker,
  PageTarget,
  pageItemIds,
  pageTargets,
  readDraft,
  readMarker,
  renderPage,
  splitPage,
  toDoneItem,
} from "./knowledge";
import { claimPage, finishPage, loadRuns } from "./store";

export interface UpdateContext {
  project: AdoProject;
  products: ProductPages | undefined;
  userName: string;
  /** The project's content language by its English name, or "" to keep the page's own language. */
  language: string;
  /** One model call; it counts towards the person's usage. */
  complete: (system: string, user: string) => Promise<string>;
}

export interface PageOutcome {
  path: string;
  url?: string;
  items: number;
  updated: boolean;
  problem?: string;
}

/** The update context of a scheduled run: the content language by its English name, which the model writes in. */
export function contextFor(schedule: KnowledgeSchedule): UpdateContext {
  const language = LANGUAGES.find((entry) => entry.code === schedule.contentLanguage)?.englishName || "";
  return { project: schedule.project, products: schedule.products, userName: schedule.userName, language, complete: schedule.complete };
}

class PageChanged extends Error {}

/** No wiki write permission in this browser: don't spend model calls on pages this person can't save for a week. */
const DENIED_KEY = (projectId: string) => `strideai:knowledgeDenied:${projectId}`;
const DENIED_MS = 7 * 24 * 3600_000;

function deniedRecently(projectId: string): boolean {
  try {
    const at = Number(localStorage.getItem(DENIED_KEY(projectId)));
    return Number.isFinite(at) && Date.now() - at < DENIED_MS;
  } catch {
    return false;
  }
}

function rememberDenied(projectId: string): void {
  try {
    localStorage.setItem(DENIED_KEY(projectId), String(Date.now()));
  } catch {
    // Private windows may refuse storage; the next run simply tries again.
  }
}

async function scopeOf(project: AdoProject, target: PageTarget): Promise<string> {
  if (target.area) return areaScope(target.area);
  const clause = teamAreaClause(await getTeamAreas(project, { id: target.teamId || "", name: target.name }));
  if (!clause) throw new Error(`The team ${target.name} has no area paths, so its finished work can't be found.`);
  return clause;
}

/** Reads the finished work since the page's marker and rewrites the page with it. */
export async function updatePage(ctx: UpdateContext, target: PageTarget, wiki?: Wiki): Promise<PageOutcome> {
  const { project } = ctx;
  const theWiki = wiki || mainWiki(await listWikis(project));
  if (!theWiki) return { path: target.path, items: 0, updated: false, problem: "The project has no wiki yet." };
  const url = wikiPageLink(project, theWiki, target.path);
  const existing = await findWikiPage(project, theWiki, target.path);
  const marker = readMarker(existing?.content);
  const since = marker?.through || firstSince();
  const ids = (await queryIds(project, doneQuery(await scopeOf(project, target), since, !marker), MAX_ITEMS + (marker?.seen.length || 0)))
    .filter((id) => !marker?.seen.includes(id))
    .slice(0, MAX_ITEMS);
  if (!ids.length) return { path: target.path, url, items: 0, updated: false };
  const items = (await getWorkItemsMany(project, ids, DONE_FIELDS))
    .map(toDoneItem)
    .filter((item): item is DoneItem => !!item)
    .sort((a, b) => a.closed.localeCompare(b.closed) || a.id - b.id);
  if (!items.length) return { path: target.path, url, items: 0, updated: false };
  const { generated, notes } = splitPage(existing?.content);
  const allowed = new Set([...items.map((item) => item.id), ...pageItemIds(generated)]);
  const { value: draft } = await askJson(
    ctx,
    knowledgeSystemPrompt(languageRule(ctx.language)),
    knowledgeUserPrompt(target, generated, notes, items),
    (json) => readDraft(json, allowed),
  );
  const next = nextMarker(items, marker);
  if (!next) return { path: target.path, url, items: 0, updated: false };
  const content = renderPage(target, draft, next, notes, new Date().toISOString().slice(0, 10));
  if (existing) {
    // The version read above: a page someone saved in the meantime is left alone until the next update.
    await saveWikiPage(project, theWiki, target.path, content, existing.eTag);
  } else {
    await writeWikiPage(project, theWiki, target.path, (current) => {
      if (current !== undefined) throw new PageChanged();
      return content;
    });
  }
  return { path: target.path, url, items: items.length, updated: true };
}

function problemOf(error: unknown): string {
  const status = failedStatus(error);
  if (error instanceof PageChanged || status === 409 || status === 412)
    return "Someone changed the page during the update; the next update reads it again.";
  if (status === 401 || status === 403) return "No permission to edit the wiki.";
  return error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300);
}

/**
 * Updates the pages that are due, at most `max` per call, one at a time. Each page is claimed first, so two browsers
 * never update the same page, and every outcome is logged for the administrators.
 */
export async function updateDuePages(ctx: UpdateContext, max = 2, only?: string): Promise<PageOutcome[]> {
  const { project } = ctx;
  if (!only && deniedRecently(project.id)) return [];
  const targets = pageTargets(ctx.products).filter((target) => !only || target.key === only);
  if (!targets.length) return [];
  const runs = await loadRuns(project.id);
  const due = only ? targets : targets.filter((target) => isPageDue(runs[target.key]));
  // Pages never written first, then the ones waiting longest.
  due.sort((a, b) => (runs[a.key]?.startedAt || "").localeCompare(runs[b.key]?.startedAt || ""));
  const wiki = due.length ? mainWiki(await listWikis(project)) : undefined;
  const outcomes: PageOutcome[] = [];
  for (const target of due.slice(0, max)) {
    if (!(await claimPage(project.id, target.key, ctx.userName))) continue;
    let outcome: PageOutcome;
    try {
      outcome = await updatePage(ctx, target, wiki);
    } catch (error) {
      outcome = { path: target.path, items: 0, updated: false, problem: problemOf(error) };
      if ([401, 403].includes(failedStatus(error) || 0)) rememberDenied(project.id);
    }
    outcomes.push(outcome);
    await finishPage(project.id, target.key, {
      items: outcome.items,
      ...(outcome.updated ? { updatedAt: new Date().toISOString() } : {}),
      ...(outcome.problem ? { problem: outcome.problem } : {}),
    });
    if (outcome.problem === "No permission to edit the wiki.") break;
  }
  return outcomes;
}
