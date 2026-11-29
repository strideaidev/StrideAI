import { AdoProject, collectionUrl, failedStatus, fetchOk, JSON_HEADERS, projectApi, request, searchServiceUrl } from "./core";

export interface Wiki {
  id: string;
  name: string;
  type: string;
  remoteUrl?: string;
  /** The Git repository that stores the pages; wikiMaster for a project wiki, a chosen branch for a code wiki. */
  repositoryId?: string;
  /** Code wikis publish one folder of the repository; "/" for a project wiki. */
  mappedPath?: string;
  versions?: { version: string }[];
}

export interface WikiPageNode {
  path: string;
  isParentPage?: boolean;
  remoteUrl?: string;
  subPages?: WikiPageNode[];
}

function wikiApi(project: AdoProject, wiki: Wiki, path: string, params: Record<string, string>): string {
  const url = new URL(projectApi(project, `wiki/wikis/${encodeURIComponent(wiki.id)}/${path}`));
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  // Code wikis are published from a branch, so their pages need that version.
  if (wiki.type === "codeWiki" && wiki.versions?.[0]?.version) url.searchParams.set("versionDescriptor.version", wiki.versions[0].version);
  url.searchParams.set("api-version", "7.0");
  return url.toString();
}

export async function listWikis(project: AdoProject): Promise<Wiki[]> {
  const result = await request<{ value?: Wiki[] }>(projectApi(project, "wiki/wikis?api-version=7.0"));
  return result.value || [];
}

/** The project wiki, or the first wiki when the project only has code wikis. */
export function mainWiki(wikis: Wiki[]): Wiki | undefined {
  return wikis.find((wiki) => wiki.type === "projectWiki") || wikis[0];
}

/** The address of a page in the wiki, for people to open. */
export function wikiPageLink(project: AdoProject, wiki: Wiki, path: string): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_wiki/wikis/${encodeURIComponent(wiki.name)}?pagePath=${encodeURIComponent(path)}`;
}

/** The branch the wiki's pages live on: wikiMaster for a project wiki, the published branch for a code wiki. */
export function wikiBranch(wiki: Wiki): string {
  return wiki.versions?.[0]?.version || "wikiMaster";
}

export interface WikiFile {
  /** The page path, such as /Team/Onboarding. */
  page: string;
  /** The file inside the repository, such as /Team/Onboarding.md. */
  file: string;
  /** The Git blob ID; the same ID means the same content. */
  objectId: string;
}

/**
 * Every Markdown page of the wiki read from its Git repository in one request, with the commit the branch is at.
 * Blob IDs let an index keep the pages that didn't change and read only the rest.
 */
export async function listWikiFiles(project: AdoProject, wiki: Wiki): Promise<{ commit: string; files: WikiFile[] }> {
  if (!wiki.repositoryId) throw new Error(`Wiki ${wiki.name} has no repository.`);
  const branch = wikiBranch(wiki);
  const refs = new URL(projectApi(project, `git/repositories/${encodeURIComponent(wiki.repositoryId)}/refs`));
  refs.searchParams.set("filter", `heads/${branch}`);
  refs.searchParams.set("api-version", "7.0");
  const found = await request<{ value?: { name: string; objectId: string }[] }>(refs.toString());
  const commit = (found.value || []).find((ref) => ref.name === `refs/heads/${branch}`)?.objectId;
  if (!commit) throw new Error(`Wiki ${wiki.name} has no branch ${branch} yet.`);
  const root = `/${(wiki.mappedPath || "/").replace(/^\/+|\/+$/g, "")}`.replace(/\/+/g, "/");
  const items = new URL(projectApi(project, `git/repositories/${encodeURIComponent(wiki.repositoryId)}/items`));
  items.searchParams.set("scopePath", root);
  items.searchParams.set("recursionLevel", "Full");
  items.searchParams.set("versionDescriptor.version", commit);
  items.searchParams.set("versionDescriptor.versionType", "commit");
  items.searchParams.set("api-version", "7.0");
  const result = await request<{ value?: { path: string; objectId?: string; isFolder?: boolean; gitObjectType?: string }[] }>(
    items.toString(),
  );
  const prefix = root === "/" ? "" : root;
  const files = (result.value || [])
    .filter((item) => !item.isFolder && item.objectId && /\.md$/i.test(item.path) && !item.path.includes("/.attachments/"))
    .filter((item) => !/\/\.order$/.test(item.path) && (!prefix || item.path.startsWith(`${prefix}/`)))
    .map((item) => ({
      page: wikiFilePathToPage(prefix ? item.path.slice(prefix.length) : item.path),
      file: item.path,
      objectId: item.objectId as string,
    }))
    .filter((item) => item.page && item.page !== "/");
  return { commit, files };
}

/** The Markdown of one wiki file at a commit, read from the repository. */
export async function readWikiFile(project: AdoProject, wiki: Wiki, file: string, commit: string): Promise<string> {
  if (!wiki.repositoryId) throw new Error(`Wiki ${wiki.name} has no repository.`);
  const url = new URL(projectApi(project, `git/repositories/${encodeURIComponent(wiki.repositoryId)}/items`));
  url.searchParams.set("path", file);
  url.searchParams.set("includeContent", "true");
  url.searchParams.set("$format", "json");
  url.searchParams.set("versionDescriptor.version", commit);
  url.searchParams.set("versionDescriptor.versionType", "commit");
  url.searchParams.set("api-version", "7.0");
  const result = await request<{ content?: string }>(url.toString());
  return result.content || "";
}

export async function createProjectWiki(project: AdoProject): Promise<Wiki> {
  return request<Wiki>(`${collectionUrl(project)}_apis/wiki/wikis?api-version=7.0`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ type: "projectWiki", name: `${project.name}.wiki`, projectId: project.id }),
  });
}

export async function getWikiPageTree(project: AdoProject, wiki: Wiki, path = "/"): Promise<WikiPageNode> {
  return request<WikiPageNode>(wikiApi(project, wiki, "pages", { path, recursionLevel: "full" }));
}

export async function getWikiPage(
  project: AdoProject,
  wiki: Wiki,
  path: string,
): Promise<{ path: string; content: string; remoteUrl?: string; eTag?: string }> {
  const response = await fetchOk(wikiApi(project, wiki, "pages", { path, includeContent: "true" }));
  const page = (await response.json()) as { path: string; content?: string; remoteUrl?: string };
  return { path: page.path, content: page.content || "", remoteUrl: page.remoteUrl, eTag: response.headers.get("ETag") || undefined };
}

/** Creates or replaces the page, or replaces its content when eTag (the current version) is given. */
export async function saveWikiPage(
  project: AdoProject,
  wiki: Wiki,
  path: string,
  content: string,
  eTag?: string,
): Promise<{ path: string; remoteUrl?: string }> {
  return request<{ path: string; remoteUrl?: string }>(wikiApi(project, wiki, "pages", { path }), {
    method: "PUT",
    headers: { ...JSON_HEADERS, ...(eTag ? { "If-Match": eTag } : {}) },
    body: JSON.stringify({ content }),
  });
}

/**
 * A wiki page path such as /Team/Onboarding, with the characters page names can't have replaced in each part.
 * Returns "" when nothing is left.
 */
export function wikiPagePath(value: string): string {
  const parts = value
    .trim()
    .replace(/\.md$/i, "")
    .split("/")
    .map((part) =>
      part
        .replace(/[#?\\:*<>|"]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        // Page names can't start or end with a dot.
        .replace(/^\.+|\.+$/g, "")
        .trim(),
    )
    .filter(Boolean);
  return parts.length ? `/${parts.join("/")}` : "";
}

/** The page, or undefined when it doesn't exist; other failures, such as no permission, are thrown. */
export async function findWikiPage(
  project: AdoProject,
  wiki: Wiki,
  path: string,
): Promise<{ path: string; content: string; remoteUrl?: string; eTag?: string } | undefined> {
  try {
    return await getWikiPage(project, wiki, path);
  } catch (error) {
    if (failedStatus(error) === 404) return undefined;
    throw error;
  }
}

/**
 * Creates or updates a page. Azure DevOps refuses a page whose parent doesn't exist, so missing parents are
 * created first with just a title. `content` may build the text from the current page, for example to append.
 */
export async function writeWikiPage(
  project: AdoProject,
  wiki: Wiki,
  path: string,
  content: string | ((current?: string) => string),
): Promise<{ path: string; remoteUrl?: string; created: boolean }> {
  const clean = wikiPagePath(path);
  if (!clean) throw new Error("Give the wiki page a name, such as /Team/Onboarding.");
  const segments = clean.split("/").filter(Boolean);
  for (let depth = 1; depth < segments.length; depth++) {
    const parent = `/${segments.slice(0, depth).join("/")}`;
    if (await findWikiPage(project, wiki, parent)) continue;
    await saveWikiPage(project, wiki, parent, `# ${segments[depth - 1]}\n`).catch((error: unknown) => {
      // Someone else created it concurrently.
      if (![409, 412].includes(failedStatus(error) || 0)) throw error;
    });
  }
  const save = async (retry: boolean): Promise<{ path: string; remoteUrl?: string; created: boolean }> => {
    const existing = await findWikiPage(project, wiki, clean);
    const text = typeof content === "function" ? content(existing?.content) : content;
    try {
      const saved = await saveWikiPage(project, wiki, clean, text, existing?.eTag);
      return { path: saved.path || clean, remoteUrl: saved.remoteUrl || existing?.remoteUrl, created: !existing };
    } catch (error) {
      // The page was created or changed between reading and saving: read it again once.
      if (retry && [409, 412].includes(failedStatus(error) || 0)) return save(false);
      throw error;
    }
  };
  return save(true);
}

/** Uploads a file to the wiki's attachments and returns its path, for example /.attachments/chart-1.png. */
export async function uploadWikiAttachment(project: AdoProject, wiki: Wiki, name: string, base64: string): Promise<string> {
  const result = await request<{ attachment?: { path?: string } }>(wikiApi(project, wiki, "attachments", { name }), {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: base64,
  });
  return result.attachment?.path || `/.attachments/${name}`;
}

export interface WikiSearchHit {
  wiki: string;
  path: string;
  title: string;
  highlights: string[];
}

export async function searchWiki(project: AdoProject, text: string, top = 10): Promise<WikiSearchHit[]> {
  const result = await request<{
    results?: { fileName?: string; path?: string; wiki?: { name?: string }; hits?: { highlights?: string[] }[] }[];
  }>(`${searchServiceUrl(project)}${encodeURIComponent(project.name)}/_apis/search/wikisearchresults?api-version=7.0`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ searchText: text, $skip: 0, $top: top, filters: { Project: [project.name] }, includeFacets: false }),
  });
  return (result.results || []).map((hit) => ({
    wiki: hit.wiki?.name || "",
    path: wikiFilePathToPage(hit.path || ""),
    title: wikiFilePathToPage(hit.fileName || "").replace(/^\//, ""),
    highlights: (hit.hits || [])
      .flatMap((item) => item.highlights || [])
      .slice(0, 3)
      .map((text) => text.replace(/<\/?highlighthit>/g, "**")),
  }));
}

/** Wiki files store spaces as "-" and a real "-" as "%2D". */
export function wikiFilePathToPage(path: string): string {
  const page = path.replace(/\.md$/i, "").replace(/-/g, " ");
  try {
    return decodeURIComponent(page);
  } catch {
    return page;
  }
}
