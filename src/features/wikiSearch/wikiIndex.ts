// The wiki index: every page of the project wiki, chunked and searchable in the browser in milliseconds.
//
// Why not the Search service or an external store: the Search service needs the Code Search extension, is missing on
// many Azure DevOps Server installations, ranks by keywords only, and the extension can't change it. The wiki is a Git
// repository, so one request lists every page with its blob ID; pages whose ID didn't change are kept from the last
// index in IndexedDB and only new or edited pages are read. After the first build, a search costs one cheap request
// (is the branch still at the same commit?) at most once a minute, and no request at all between checks.

import { AdoProject, listWikiFiles, listWikis, mainWiki, readWikiFile, Wiki, WikiFile, wikiPageLink } from "../../platform/ado";
import { cached, HOUR, invalidate, peek } from "../../platform/cache";
import { mapLimit } from "../../lib/async";
import { errorText } from "../../lib/errors";
import { Chunk, chunkDocument, MAX_SOURCE_CHARS } from "../grounding/grounding";

/** The most pages and text one wiki index holds; beyond that the deepest pages are left out and the index says so. */
export const MAX_WIKI_PAGES = 3000;
export const MAX_WIKI_CHARS = 8_000_000;
const SNAPSHOT_TTL = 7 * 24 * HOUR;
const HEAD_CHECK = 60 * 1000;
const READ_CONCURRENCY = 6;

export interface WikiIndexPage {
  path: string;
  objectId: string;
  title: string;
  url: string;
  text: string;
}

/** What IndexedDB keeps between sessions; chunks are rebuilt from the text in a moment. */
interface Snapshot {
  wikiId: string;
  commit: string;
  pages: WikiIndexPage[];
  builtAt: number;
  /** Pages left out because the wiki is larger than the index allows. */
  leftOut: number;
}

export interface WikiIndex {
  wiki: Wiki;
  commit: string;
  pages: WikiIndexPage[];
  chunks: Chunk[];
  builtAt: number;
  /** Pages read from Azure DevOps for this build; zero when everything came from the last index. */
  fetched: number;
  issues: string[];
}

export interface BuildProgress {
  done: number;
  total: number;
}

export const snapshotKey = (project: AdoProject, wiki: Wiki) => `${project.id}|wikiIndex|${wiki.id}`;

const memo = new Map<string, { index: WikiIndex; checkedAt: number; building?: Promise<WikiIndex> }>();

function pageTitle(path: string): string {
  return path.split("/").filter(Boolean).pop() || path;
}

/** Builds the pages of a snapshot from the file list, keeping every page whose blob didn't change. */
export async function buildPages(
  project: AdoProject,
  wiki: Wiki,
  commit: string,
  files: WikiFile[],
  previous: WikiIndexPage[],
  onProgress?: (progress: BuildProgress) => void,
): Promise<{ pages: WikiIndexPage[]; fetched: number; failed: number; leftOut: number }> {
  const known = new Map(previous.map((page) => [page.objectId, page]));
  const wanted = files.slice(0, MAX_WIKI_PAGES);
  let fetched = 0;
  let failed = 0;
  let done = 0;
  const report = () => onProgress?.({ done: ++done, total: wanted.length });
  const read = await mapLimit(wanted, READ_CONCURRENCY, async (file): Promise<WikiIndexPage | undefined> => {
    const url = wikiPageLink(project, wiki, file.page);
    const old = known.get(file.objectId);
    if (old) {
      report();
      return { ...old, path: file.page, title: pageTitle(file.page), url };
    }
    try {
      const text = await readWikiFile(project, wiki, file.file, commit);
      fetched++;
      return { path: file.page, objectId: file.objectId, title: pageTitle(file.page), url, text: text.slice(0, MAX_SOURCE_CHARS) };
    } catch {
      failed++;
      return undefined;
    } finally {
      report();
    }
  });
  const pages: WikiIndexPage[] = [];
  let total = 0;
  for (const page of read) {
    if (!page || !page.text.trim()) continue;
    if (total + page.text.length > MAX_WIKI_CHARS) break;
    total += page.text.length;
    pages.push(page);
  }
  const kept = read.filter((page) => page && page.text.trim()).length;
  return { pages, fetched, failed, leftOut: files.length - wanted.length + (kept - pages.length) };
}

function toChunks(pages: WikiIndexPage[]): Chunk[] {
  return pages.flatMap((page) =>
    chunkDocument({ id: `wiki:${page.path}`, kind: "wiki", title: page.title, url: page.url, text: page.text }),
  );
}

async function build(project: AdoProject, wiki: Wiki, fresh: boolean, onProgress?: (progress: BuildProgress) => void): Promise<WikiIndex> {
  const { commit, files } = await listWikiFiles(project, wiki);
  const key = snapshotKey(project, wiki);
  if (fresh) await invalidate(key);
  let fetched = 0;
  let failed = 0;
  const snapshot = await cached<Snapshot>(key, { ttl: SNAPSHOT_TTL, stamp: commit, maxSize: 24_000_000 }, async () => {
    const previous = (await peek<Snapshot>(key))?.pages || [];
    const result = await buildPages(project, wiki, commit, files, previous, onProgress);
    fetched = result.fetched;
    failed = result.failed;
    return { wikiId: wiki.id, commit, pages: result.pages, builtAt: Date.now(), leftOut: result.leftOut };
  });
  const issues: string[] = [];
  if (failed) issues.push(`${failed} page(s) could not be read and are not in the index.`);
  if (snapshot.leftOut) issues.push(`The wiki is larger than the index allows; ${snapshot.leftOut} page(s) were left out.`);
  return {
    wiki,
    commit: snapshot.commit,
    pages: snapshot.pages,
    chunks: toChunks(snapshot.pages),
    builtAt: snapshot.builtAt,
    fetched,
    issues,
  };
}

/**
 * The index of the project wiki (or the named one), ready to search; undefined when the project has no wiki.
 * Between calls the branch head is checked at most once a minute; `fresh` reads every page again.
 */
export async function wikiIndex(
  project: AdoProject,
  options: { wiki?: Wiki; fresh?: boolean; onProgress?: (progress: BuildProgress) => void } = {},
): Promise<WikiIndex | undefined> {
  // The list of wikis changes rarely; it is cached like the repositories so a warm index answers without any request.
  // An empty list is checked again each time, so a wiki created a moment ago is found.
  const wikis = options.fresh ? await listWikis(project) : await cached(`${project.id}|wikis`, { ttl: HOUR }, () => listWikis(project));
  const wiki = options.wiki || mainWiki(wikis.length ? wikis : await listWikis(project));
  if (!wiki) return undefined;
  if (!wiki.repositoryId) throw new Error(`Wiki ${wiki.name} has no repository to index.`);
  const key = snapshotKey(project, wiki);
  const known = memo.get(key);
  if (known?.building) return known.building;
  if (!options.fresh && known && Date.now() - known.checkedAt < HEAD_CHECK) return known.index;
  const building = build(project, wiki, !!options.fresh, options.onProgress)
    .then((index) => {
      memo.set(key, { index, checkedAt: Date.now() });
      return index;
    })
    .catch((error: unknown) => {
      memo.delete(key);
      // The last index still answers when Azure DevOps can't be reached right now.
      if (known)
        return { ...known.index, issues: [...known.index.issues, `The wiki could not be checked for changes: ${errorText(error)}`] };
      throw error;
    });
  memo.set(key, { index: known?.index as WikiIndex, checkedAt: known?.checkedAt || 0, building });
  return building;
}
