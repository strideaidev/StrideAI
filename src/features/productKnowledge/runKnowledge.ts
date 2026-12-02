import type { ToolArgs, ToolContext } from "../../assistant/toolkit";
import { failedStatus } from "../../platform/ado/core";
import { findWikiPage, getWikiPageTree, listWikis, mainWiki, Wiki, wikiPageLink, WikiPageNode } from "../../platform/ado/wiki";
import type { AdoProject } from "../../platform/ado/core";
import { looseName, PageKind, pageTargets, PRODUCTS_ROOT, readablePage, TEAMS_ROOT } from "./knowledge";

const CONTENT_LIMIT = 12_000;

interface KnowledgePage {
  kind: PageKind;
  name: string;
  path: string;
}

async function pagesUnder(project: AdoProject, wiki: Wiki, root: string, kind: PageKind): Promise<KnowledgePage[]> {
  let tree: WikiPageNode;
  try {
    tree = await getWikiPageTree(project, wiki, root);
  } catch (error) {
    if (failedStatus(error) === 404) return [];
    throw error;
  }
  return (tree.subPages || []).map((page) => ({ kind, name: page.path.split("/").pop() || page.path, path: page.path }));
}

/** The best page for a name: the same name, then one that contains it or is contained in it, then most shared words. */
export function matchPage<T extends { name: string }>(pages: readonly T[], wanted: string): T | undefined {
  const target = looseName(wanted);
  if (!target) return undefined;
  const named = pages.map((page) => ({ page, name: looseName(page.name) }));
  const exact = named.find((entry) => entry.name === target);
  if (exact) return exact.page;
  const contained = named.find((entry) => entry.name.includes(target) || target.includes(entry.name));
  if (contained) return contained.page;
  const words = new Set(target.split(" ").filter((word) => word.length > 2));
  let best: { page: T; score: number } | undefined;
  for (const entry of named) {
    const score = entry.name.split(" ").filter((word) => words.has(word)).length;
    if (score && (!best || score > best.score)) best = { page: entry.page, score };
  }
  return best?.page;
}

export async function productKnowledge(ctx: ToolContext, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  const wiki = mainWiki(await listWikis(project));
  const products = ctx.grounding?.products;
  const turnedOn = !!products?.enabled;
  const off = turnedOn
    ? undefined
    : "Product knowledge pages are off for this project; an administrator can turn them on in Settings > Knowledge. Answer from search_work_items and search_wiki instead.";
  if (!wiki) return { pages: [], note: off || "The project has no wiki yet, so there are no product knowledge pages." };
  const pages = [...(await pagesUnder(project, wiki, PRODUCTS_ROOT, "product")), ...(await pagesUnder(project, wiki, TEAMS_ROOT, "team"))];
  const list = pages.map((page) => ({ kind: page.kind, name: page.name, url: wikiPageLink(project, wiki, page.path) }));
  const wanted = typeof args.name === "string" ? args.name.trim() : "";
  if (!wanted) return { pages: list, ...(off ? { note: off } : {}) };
  // A chosen area or team is found by its own name too, such as the area path or the team's name as Azure DevOps has it.
  const chosen = pageTargets(products).map((target) => ({ name: target.name, path: target.path, kind: target.kind }));
  const page = matchPage(pages, wanted) || matchPage(chosen, wanted);
  if (!page)
    return {
      found: false,
      pages: list,
      note:
        off ||
        `No product knowledge page matches "${wanted}". Pick one of the pages listed, or answer from search_work_items and search_wiki.`,
    };
  const read = await findWikiPage(project, wiki, page.path);
  const url = wikiPageLink(project, wiki, page.path);
  if (!read)
    return {
      found: false,
      name: page.name,
      url,
      note: "This page hasn't been written yet: StrideAI writes it from finished work the next time someone opens StrideAI. Answer from search_work_items and search_wiki for now.",
    };
  const content = readablePage(read.content);
  return {
    found: true,
    kind: page.kind,
    name: page.name,
    path: page.path,
    url,
    content: content.length > CONTENT_LIMIT ? `${content.slice(0, CONTENT_LIMIT)}…` : content,
    note: "Written from finished work items (#numbers link to them) plus the team's own notes at the end. Say that it comes from this page, with its link.",
    ...(off ? { updates: "off" } : {}),
  };
}
