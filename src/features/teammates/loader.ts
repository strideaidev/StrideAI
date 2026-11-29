import {
  AdoProject,
  failedStatus,
  getBranchHead,
  getWikiPage,
  getWikiPageTree,
  GitRepository,
  listRepositories,
  listRepositoryItems,
  listWikis,
  readRepositoryFile,
  Wiki,
  WikiPageNode,
} from "../../platform/ado";
import {
  AGENTS_FOLDER,
  FileIssue,
  FileSource,
  KnownNames,
  MAX_PLAYBOOKS,
  MAX_TEAMMATES,
  parsePlaybook,
  parseTeammate,
  Playbook,
  PLAYBOOKS_FOLDER,
  Teammate,
  TeammateLibrary,
  TEAMMATES_FOLDER,
} from "./spec";
import type { TeammateSettings } from "../../settings/settingsStore";
import { LibraryFile, LIBRARY_SOURCE, libraryPath, listLibraryFiles } from "./libraryStore";

const MAX_REPOSITORIES = 25;

const under = (path: string, folder: string) => path.toLowerCase().startsWith(`${folder.toLowerCase()}/`);
const isMarkdown = (path: string) => /\.md$/i.test(path);

/** The repositories to read, in the order their teammates win on duplicate IDs: the settings order, or by name. */
function chosenRepositories(all: GitRepository[], settings: TeammateSettings): GitRepository[] {
  if (!settings.repositories.length) return [...all].sort((a, b) => a.name.localeCompare(b.name)).slice(0, MAX_REPOSITORIES);
  const order = settings.repositories.map((name) => name.toLowerCase());
  return all
    .filter((repo) => order.includes(repo.name.toLowerCase()))
    .sort((a, b) => order.indexOf(a.name.toLowerCase()) - order.indexOf(b.name.toLowerCase()))
    .slice(0, MAX_REPOSITORIES);
}

interface RepositoryFiles {
  repo: GitRepository;
  commit: string;
  teammates: Teammate[];
  playbooks: Playbook[];
  issues: FileIssue[];
}

async function readRepository(
  project: AdoProject,
  repo: GitRepository,
  known: KnownNames,
  fresh: boolean,
): Promise<RepositoryFiles | undefined> {
  const issues: FileIssue[] = [];
  const note = (path: string, message: string) => issues.push({ repository: repo.name, path, message });
  const commit = await getBranchHead(project, repo, fresh).catch(() => undefined);
  if (!commit) return undefined;
  let items: { path: string; isFolder: boolean }[];
  try {
    items = await listRepositoryItems(project, repo.id, TEAMMATES_FOLDER, commit);
  } catch (error) {
    if (failedStatus(error) === 404) return undefined;
    note(TEAMMATES_FOLDER, error instanceof Error ? error.message : String(error));
    return { repo, commit, teammates: [], playbooks: [], issues };
  }
  const files = items.filter((item) => !item.isFolder && isMarkdown(item.path));
  const agentFiles = files.filter((item) => under(item.path, AGENTS_FOLDER)).slice(0, MAX_TEAMMATES);
  const playbookFiles = files.filter((item) => under(item.path, PLAYBOOKS_FOLDER)).slice(0, MAX_PLAYBOOKS);
  if (!agentFiles.length && !playbookFiles.length) return undefined;

  const read = async (path: string) => {
    try {
      const file = await readRepositoryFile(project, repo.id, path, commit);
      if (file.isBinary) {
        note(path, "The file is not a text file.");
        return undefined;
      }
      return file.content;
    } catch (error) {
      note(path, error instanceof Error ? error.message : String(error));
      return undefined;
    }
  };
  const source = (path: string): FileSource => ({ repository: repo.name, repositoryId: repo.id, path, commit });
  const teammates = await Promise.all(
    agentFiles.map(async ({ path }) => {
      const content = await read(path);
      if (content === undefined) return undefined;
      const result = parseTeammate(source(path), content, known);
      result.issues.forEach((message) => note(path, message));
      return result.teammate;
    }),
  );
  const playbooks = await Promise.all(
    playbookFiles.map(async ({ path }) => {
      const content = await read(path);
      if (content === undefined) return undefined;
      const result = parsePlaybook(source(path), content, known);
      result.issues.forEach((message) => note(path, message));
      return result.playbook;
    }),
  );
  return {
    repo,
    commit,
    teammates: teammates.filter((teammate): teammate is Teammate => !!teammate),
    playbooks: playbooks.filter((playbook): playbook is Playbook => !!playbook),
    issues,
  };
}

/** The files written in StrideAI's own settings, parsed like repository files. */
function readLibraryFiles(files: LibraryFile[], known: KnownNames): RepositoryFiles | undefined {
  if (!files.length) return undefined;
  const result: RepositoryFiles = {
    repo: { id: "", name: LIBRARY_SOURCE },
    commit: "settings",
    teammates: [],
    playbooks: [],
    issues: [],
  };
  for (const file of files) {
    const path = libraryPath(file);
    const source: FileSource = { repository: LIBRARY_SOURCE, repositoryId: "", path, commit: `settings:${file.updatedAt}` };
    const note = (message: string) => result.issues.push({ repository: LIBRARY_SOURCE, path, message });
    if (file.kind === "agent") {
      const parsed = parseTeammate(source, file.content, known);
      parsed.issues.forEach(note);
      if (parsed.teammate) result.teammates.push(parsed.teammate);
    } else {
      const parsed = parsePlaybook(source, file.content, known);
      parsed.issues.forEach(note);
      if (parsed.playbook) result.playbooks.push(parsed.playbook);
    }
  }
  return result;
}

export const WIKI_SOURCE = "Wiki";
export const WIKI_TEAMMATES = "Teammates";
export const WIKI_PLAYBOOKS = "Playbooks";

/** The project wiki, or undefined when the project has none. */
export async function projectWikiOf(project: AdoProject): Promise<Wiki | undefined> {
  const wikis = await listWikis(project);
  return wikis.find((wiki) => wiki.type === "projectWiki") || wikis[0];
}

/** The wiki page path a teammate or playbook lives at. */
export function wikiPagePathFor(root: string, kind: "agent" | "skill", name: string): string {
  return `${root.replace(/\/+$/, "")}/${kind === "agent" ? WIKI_TEAMMATES : WIKI_PLAYBOOKS}/${name
    .replace(/[/\\#?*:<>|"]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()}`;
}

/**
 * Reads teammates from `<root>/Teammates/<Name>` wiki pages and playbooks from `<root>/Playbooks/<Name>`: anyone who
 * may edit the wiki can add or change them, with no repository or settings access. A page is the same Markdown as
 * an agent.md or skill.md; the ID is the page title as a slug.
 */
async function readWiki(project: AdoProject, settings: TeammateSettings, known: KnownNames): Promise<RepositoryFiles | undefined> {
  const issues: FileIssue[] = [];
  const note = (path: string, message: string) => issues.push({ repository: WIKI_SOURCE, path, message });
  let wiki: Wiki | undefined;
  try {
    wiki = await projectWikiOf(project);
  } catch {
    return undefined;
  }
  if (!wiki) return undefined;
  const root = settings.wikiRoot.replace(/\/+$/, "");
  const children = async (path: string): Promise<WikiPageNode[]> => {
    try {
      const tree = await getWikiPageTree(project, wiki, path);
      return tree.subPages || [];
    } catch (error) {
      if (failedStatus(error) !== 404) note(path, error instanceof Error ? error.message : String(error));
      return [];
    }
  };
  const agentPages = (await children(`${root}/${WIKI_TEAMMATES}`)).slice(0, MAX_TEAMMATES);
  const playbookPages = (await children(`${root}/${WIKI_PLAYBOOKS}`)).slice(0, MAX_PLAYBOOKS);
  if (!agentPages.length && !playbookPages.length) return undefined;
  const repo: GitRepository = { id: `wiki:${wiki.id}`, name: WIKI_SOURCE };
  const read = async (path: string) => {
    try {
      return await getWikiPage(project, wiki, path);
    } catch (error) {
      note(path, error instanceof Error ? error.message : String(error));
      return undefined;
    }
  };
  const source = (page: WikiPageNode, kind: "agent" | "skill"): FileSource => ({
    repository: WIKI_SOURCE,
    repositoryId: repo.id,
    // The loader derives the ID from the last path segment; a wiki page title becomes a slug.
    path: `${page.path}.md`.replace(/\.md\.md$/, ".md"),
    commit: "",
    url: page.remoteUrl,
    kind,
  });
  const teammates = await Promise.all(
    agentPages.map(async (page) => {
      const content = await read(page.path);
      if (!content || !content.content.trim()) return undefined;
      const result = parseTeammate({ ...source(page, "agent"), url: content.remoteUrl || page.remoteUrl }, content.content, known);
      result.issues.forEach((message) => note(page.path, message));
      return result.teammate;
    }),
  );
  const playbooks = await Promise.all(
    playbookPages.map(async (page) => {
      const content = await read(page.path);
      if (!content || !content.content.trim()) return undefined;
      const result = parsePlaybook({ ...source(page, "skill"), url: content.remoteUrl || page.remoteUrl }, content.content, known);
      result.issues.forEach((message) => note(page.path, message));
      return result.playbook;
    }),
  );
  return {
    repo,
    commit: "",
    teammates: teammates.filter((item): item is Teammate => !!item),
    playbooks: playbooks.filter((item): item is Playbook => !!item),
    issues,
  };
}

/**
 * Reads the teammates and playbooks the project uses: the ones written in StrideAI's settings first, then the
 * project wiki, then the .strideai folders of the chosen repositories (when enabled). On duplicate IDs the first
 * source wins.
 */
export async function loadTeammateLibrary(
  project: AdoProject,
  settings: TeammateSettings,
  known: KnownNames,
  fresh = false,
  libraryFiles?: LibraryFile[],
): Promise<TeammateLibrary> {
  const library: TeammateLibrary = { teammates: [], playbooks: [], issues: [], sources: [], loadedAt: Date.now() };
  const own = readLibraryFiles(libraryFiles ?? (await listLibraryFiles(project.id).catch(() => [])), known);
  const repositories = settings.enabled ? chosenRepositories(await listRepositories(project), settings) : [];
  const [wiki, ...repos] = await Promise.all([
    settings.wiki ? readWiki(project, settings, known) : Promise.resolve(undefined),
    ...repositories.map((repo) => readRepository(project, repo, known, fresh)),
  ]);
  const results = [own, wiki, ...repos];
  const owners = new Map<string, string>();
  for (const result of results) {
    if (!result) continue;
    library.sources.push({ repository: result.repo.name, commit: result.commit, files: result.teammates.length + result.playbooks.length });
    library.issues.push(...result.issues);
    for (const teammate of result.teammates) {
      const other = owners.get(`agent:${teammate.id}`);
      if (other) {
        library.issues.push({
          repository: result.repo.name,
          path: teammate.source.path,
          message: `Another teammate with the ID "${teammate.id}" already exists in ${other}; this one was skipped.`,
        });
      } else {
        owners.set(`agent:${teammate.id}`, result.repo.name);
        library.teammates.push(teammate);
      }
    }
    for (const playbook of result.playbooks) {
      const other = owners.get(`skill:${playbook.id}`);
      if (other) {
        library.issues.push({
          repository: result.repo.name,
          path: playbook.source.path,
          message: `Another playbook with the ID "${playbook.id}" already exists in ${other}; this one was skipped.`,
        });
      } else {
        owners.set(`skill:${playbook.id}`, result.repo.name);
        library.playbooks.push(playbook);
      }
    }
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  library.teammates.sort(byName);
  library.playbooks.sort(byName);
  for (const teammate of library.teammates) {
    for (const skill of teammate.skills) {
      if (!known.skills.has(skill) && !library.playbooks.some((playbook) => playbook.id === skill)) {
        library.issues.push({
          repository: teammate.source.repository,
          path: teammate.source.path,
          message: `The skill or playbook "${skill}" does not exist.`,
        });
      }
    }
  }
  return library;
}

export const findTeammate = (library: TeammateLibrary, id: string | undefined): Teammate | undefined =>
  id ? library.teammates.find((teammate) => teammate.id === id) : undefined;
