import {
  AdoProject,
  getBranchHead,
  getWikiPage,
  getWikiPageTree,
  listRepositories,
  listRepositoryItems,
  listWikis,
  readRepositoryFile,
  Wiki,
  WikiPageNode,
} from "../../platform/ado";
import {
  Chunk,
  chunkDocument,
  GroundingSettings,
  isTextFile,
  MAX_SOURCE_CHARS,
  MAX_SOURCES,
  MAX_TOTAL_CHARS,
  SourceDocument,
} from "./grounding";
import { wikiIndex } from "../wikiSearch/wikiIndex";

export interface SourceIndex {
  chunks: Chunk[];
  documents: { id: string; title: string; url: string; kind: "wiki" | "repo"; chars: number }[];
  issues: string[];
  builtAt: number;
}

const INDEX_TTL = 10 * 60 * 1000;
const indexes = new Map<string, { key: string; promise: Promise<SourceIndex> }>();

const settingsKey = (settings: GroundingSettings) => JSON.stringify([settings.wikiPaths, settings.repoFolders]);

/** The index for the project's grounding settings, built once and kept for ten minutes; `fresh` rebuilds it. */
export function sourceIndex(project: AdoProject, settings: GroundingSettings, fresh = false): Promise<SourceIndex> {
  const key = settingsKey(settings);
  const known = indexes.get(project.id);
  if (!fresh && known && known.key === key) {
    return known.promise.then((index) => (Date.now() - index.builtAt < INDEX_TTL ? index : buildAndKeep(project, settings, key)));
  }
  return buildAndKeep(project, settings, key);
}

function buildAndKeep(project: AdoProject, settings: GroundingSettings, key: string): Promise<SourceIndex> {
  const promise = buildIndex(project, settings).catch((error: unknown) => {
    indexes.delete(project.id);
    throw error;
  });
  indexes.set(project.id, { key, promise });
  return promise;
}

function flatten(node: WikiPageNode): WikiPageNode[] {
  return [node, ...(node.subPages || []).flatMap(flatten)];
}

export async function buildIndex(project: AdoProject, settings: GroundingSettings): Promise<SourceIndex> {
  const documents: SourceDocument[] = [];
  const issues: string[] = [];
  let total = 0;
  const add = (document: SourceDocument) => {
    if (documents.length >= MAX_SOURCES) return false;
    const text = document.text.length > MAX_SOURCE_CHARS ? document.text.slice(0, MAX_SOURCE_CHARS) : document.text;
    if (total + text.length > MAX_TOTAL_CHARS) return false;
    total += text.length;
    documents.push({ ...document, text });
    return true;
  };

  if (settings.wikiPaths.length) {
    const wikis = await listWikis(project).catch(() => [] as Wiki[]);
    const wiki = wikis.find((item) => item.type === "projectWiki") || wikis[0];
    if (!wiki) issues.push("The project has no wiki yet.");
    else {
      // The wiki index already holds every page; the pages under each path come from it without a request per page.
      const indexed = await wikiIndex(project, { wiki }).catch(() => undefined);
      for (const path of settings.wikiPaths) {
        if (indexed) {
          const wanted = path.toLowerCase();
          const under = indexed.pages.filter((page) => {
            const lower = page.path.toLowerCase();
            return lower === wanted || lower.startsWith(`${wanted}/`);
          });
          if (!under.length) {
            issues.push(`Wiki page ${path} was not found.`);
            continue;
          }
          let room = true;
          for (const page of under) {
            if (!add({ id: `wiki:${page.path}`, kind: "wiki", title: page.title, url: page.url, text: page.text })) {
              issues.push("The sources are larger than the index allows; later pages were left out.");
              room = false;
              break;
            }
          }
          if (!room) break;
          continue;
        }
        let tree: WikiPageNode;
        try {
          tree = await getWikiPageTree(project, wiki, path);
        } catch {
          issues.push(`Wiki page ${path} was not found.`);
          continue;
        }
        const pages = flatten(tree).filter((page) => !page.isParentPage || page.path === path);
        for (const page of pages) {
          const content = await getWikiPage(project, wiki, page.path).catch(() => undefined);
          if (!content?.content.trim()) continue;
          if (
            !add({
              id: `wiki:${page.path}`,
              kind: "wiki",
              title: page.path.split("/").filter(Boolean).pop() || page.path,
              url: content.remoteUrl || page.remoteUrl || "",
              text: content.content,
            })
          ) {
            issues.push("The sources are larger than the index allows; later pages were left out.");
            break;
          }
        }
      }
    }
  }

  if (settings.repoFolders.length) {
    const repos = await listRepositories(project).catch(() => []);
    for (const folder of settings.repoFolders) {
      const repo = repos.find((item) => item.name.toLowerCase() === folder.repository.toLowerCase());
      if (!repo) {
        issues.push(`Repository "${folder.repository}" was not found.`);
        continue;
      }
      const commit = await getBranchHead(project, repo).catch(() => undefined);
      if (!commit) {
        issues.push(`Repository "${repo.name}" has no default branch.`);
        continue;
      }
      let items: { path: string; isFolder: boolean }[];
      try {
        items = await listRepositoryItems(project, repo.id, folder.path, commit);
      } catch {
        issues.push(`Folder ${folder.path} was not found in "${repo.name}".`);
        continue;
      }
      const files = items.filter((item) => !item.isFolder && isTextFile(item.path)).slice(0, MAX_SOURCES);
      for (const file of files) {
        const read = await readRepositoryFile(project, repo.id, file.path, commit).catch(() => undefined);
        if (!read || read.isBinary || !read.content.trim()) continue;
        const url = `${project.collectionUri.replace(/\/+$/, "")}/${encodeURIComponent(project.name)}/_git/${encodeURIComponent(repo.name)}?path=${encodeURIComponent(file.path)}`;
        if (!add({ id: `repo:${repo.name}:${file.path}`, kind: "repo", title: `${repo.name}${file.path}`, url, text: read.content })) {
          issues.push("The sources are larger than the index allows; later files were left out.");
          break;
        }
      }
    }
  }

  return {
    chunks: documents.flatMap(chunkDocument),
    documents: documents.map((document) => ({
      id: document.id,
      title: document.title,
      url: document.url,
      kind: document.kind,
      chars: document.text.length,
    })),
    issues,
    builtAt: Date.now(),
  };
}
