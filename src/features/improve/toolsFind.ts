import {
  GitRepository,
  getWorkItem,
  getWorkItemsWithRelations,
  listBacklogLevels,
  listRepositories,
  repositoryFileUrl,
  searchCodeInProject,
  WorkItem,
  workItemUrl,
} from "../../platform/ado";
import { htmlToText, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { repositoryTree } from "../../assistant/tools/shared";
import { t } from "../../i18n";
import { levelOf } from "../../lib/backlogLevels";
import { FIND_IMPLEMENTATION, FIND_TOOLS } from "../oneClick/definitions";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import {
  Candidate,
  Child,
  Hit,
  MAX_CHILDREN,
  parsePlaces,
  parseTerms,
  pastWorkRepositoryIds,
  pathRepositories,
  placesSystemPrompt,
  placesUserPrompt,
  rankHits,
  Source,
  termsSystemPrompt,
  termsUserPrompt,
} from "./findImplementation";
import { rememberedRepositories } from "./repoScope";

const CHILD = "System.LinkTypes.Hierarchy-Forward";

const childIds = (item: WorkItem) =>
  (item.relations || [])
    .filter((relation) => relation.rel === CHILD && /\/workitems\/\d+$/i.test(relation.url))
    .map((relation) => Number(relation.url.split("/").pop()))
    .filter((id) => Number.isInteger(id) && id > 0);

/** File paths that contain a term, in the given repositories, for projects without Code Search. */
async function pathHits(ctx: ToolContext, terms: string[], repos: { id: string; name: string; defaultBranch?: string }[]): Promise<Hit[]> {
  const hits: Hit[] = [];
  await Promise.all(
    repos.map(async (repo) => {
      const files = await repositoryTree(ctx, repo).catch(() => []);
      for (const file of files)
        if (!file.isFolder)
          for (const term of terms)
            if (file.path.toLowerCase().includes(term.toLowerCase()))
              hits.push({ repository: repo.name, path: file.path, term, matches: 0 });
    }),
  );
  return hits;
}

/** The repositories a search covers: all, the chosen ones, how many were read and which were skipped, and past work. */
export interface RepoScopeResult {
  all: string[];
  chosen: string[];
  searched: number;
  skipped: string[];
  past: string[];
}

/**
 * The ranked files for search terms: Code Search across the chosen repositories (all when none are chosen; the
 * person's remembered choice when `repositories` is left out), or file paths in up to 10 repositories without Code
 * Search. Repositories the items' past commits, pull requests and branches touched rank first.
 */
export async function searchCandidates(
  ctx: ToolContext,
  terms: string[],
  allRepos: GitRepository[],
  repositories: string[] | undefined,
  items: WorkItem[],
): Promise<{ candidates: Candidate[]; searched: "code" | "paths"; scope: RepoScopeResult }> {
  const { project } = ctx;
  const names = allRepos.map((repo) => repo.name);
  const byLower = new Map(names.map((name) => [name.toLowerCase(), name]));
  const chosen = (repositories ?? rememberedRepositories(project.id))
    .map((name) => byLower.get(name.toLowerCase()))
    .filter((name): name is string => !!name);
  const repoName = new Map(allRepos.map((repo) => [repo.id.toLowerCase(), repo.name]));
  const past = [
    ...new Set(
      pastWorkRepositoryIds(items.flatMap((entry) => entry.relations || []))
        .map((repoId) => repoName.get(repoId))
        .filter((name): name is string => !!name),
    ),
  ];
  const wanted = new Set(chosen.map((name) => name.toLowerCase()));
  let searched: "code" | "paths" = "code";
  let hits: Hit[] = [];
  let searchedRepos = chosen.length ? chosen : names;
  let skipped: string[] = [];
  try {
    const results = await Promise.all(
      terms.map((term) => searchCodeInProject(project, term, 50, chosen).then((found) => found.map((hit) => ({ ...hit, term })))),
    );
    hits = results.flat().filter((hit) => !wanted.size || wanted.has(hit.repository.toLowerCase()));
  } catch {
    searched = "paths";
  }
  if (!hits.length) {
    searched = "paths";
    const plan = pathRepositories(names, chosen, past);
    searchedRepos = plan.search;
    skipped = plan.skipped;
    const pick = new Set(plan.search);
    hits = await pathHits(
      ctx,
      terms,
      allRepos.filter((repo) => pick.has(repo.name)),
    );
  }
  return {
    candidates: rankHits(hits, new Set(past.map((name) => name.toLowerCase()))),
    searched,
    scope: { all: names, chosen, searched: searchedRepos.length, skipped, past },
  };
}

/**
 * Where one item's work belongs in the code. On a Story or Feature (or any level above tasks) it is Code impact: the
 * child items (up to 25) are read too, and each place says which of them lands there. `repositories` limits the
 * search; when left out, the person's remembered choice for the project applies, and none means all of them.
 */
export async function findImplementation(
  ctx: ToolContext,
  id: number,
  repositories: string[] | undefined,
): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const [item, levels, allRepos] = await Promise.all([
    getWorkItem(project, id),
    listBacklogLevels(project).catch(() => []),
    listRepositories(project).catch(() => []),
  ]);
  const source: Source = {
    type: String(item.fields["System.WorkItemType"] || ""),
    title: String(item.fields["System.Title"] || ""),
    description: htmlToText(item.fields["System.Description"], 8000),
    criteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 6000),
  };
  const kind = levelOf(levels, source.type)?.kind;
  const tree = kind === "portfolio" || kind === "requirement";
  const ids = tree ? childIds(item) : [];
  const childItems = ids.length
    ? (await getWorkItemsWithRelations(project, ids.slice(0, MAX_CHILDREN)).catch(() => [] as WorkItem[])).filter(
        (child) => String(child.fields["System.State"] || "") !== "Removed",
      )
    : [];
  const children: Child[] = childItems.map((child) => ({
    id: child.id,
    type: String(child.fields["System.WorkItemType"] || ""),
    title: String(child.fields["System.Title"] || ""),
    criteria: htmlToText(child.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 300),
  }));

  const first = await askJson(ctx, termsSystemPrompt(), termsUserPrompt(source, children), parseTerms);
  const terms = first.value;
  const { candidates, searched, scope } = await searchCandidates(ctx, terms, allRepos, repositories, [item, ...childItems]);
  const base = {
    item: { id, type: source.type, title: source.title, url: workItemUrl(project, id) },
    scope: tree ? "tree" : "item",
    children: children.map((child) => ({ id: child.id, type: child.type, title: child.title, url: workItemUrl(project, child.id) })),
    childrenCapped: ids.length > MAX_CHILDREN,
    terms,
    searched,
    repositories: scope,
    scopeKey: project.id,
  };
  if (!candidates.length)
    return { ...base, summary: t("findNothing"), places: [], candidates: 0, calls: first.calls, brief: t("findNothing") };
  const second = await askJson(
    ctx,
    placesSystemPrompt(contentLanguageName(ctx), children.length > 0),
    placesUserPrompt(source, candidates, children),
    (raw) =>
      parsePlaces(
        raw,
        candidates,
        children.map((child) => child.id),
      ),
  );
  const termsOf = new Map(candidates.map((candidate) => [`${candidate.repository}\u0000${candidate.path}`, candidate.terms]));
  return {
    ...base,
    summary: second.value.summary,
    places: second.value.places.map((place) => ({
      ...place,
      url: repositoryFileUrl(project, place.repository, place.path),
      terms: termsOf.get(`${place.repository}\u0000${place.path}`) || [],
    })),
    candidates: candidates.length,
    calls: first.calls + second.calls,
    brief: second.value.summary,
    next: "The places are shown as a card the person can save to the work item. In text, say in one sentence where the work belongs; don't repeat the list.",
  };
}

export const findTools: ToolModule = {
  tools: FIND_TOOLS,
  label(name, args) {
    return name === FIND_IMPLEMENTATION ? t("toolFind", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== FIND_IMPLEMENTATION) return undefined;
    const repositories = Array.isArray(args.repositories)
      ? args.repositories.filter((name): name is string => typeof name === "string")
      : undefined;
    return findImplementation(ctx, requireId(args.id), repositories);
  },
};
