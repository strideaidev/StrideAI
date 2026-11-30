import { getWorkItem, listRepositories, repositoryFileUrl, searchCodeInProject, workItemUrl } from "../../platform/ado";
import { htmlToText, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { repositoryTree } from "../../assistant/tools/code";
import { t } from "../../i18n";
import { FIND_IMPLEMENTATION, FIND_TOOLS } from "../oneClick/definitions";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import {
  Hit,
  parsePlaces,
  parseTerms,
  placesSystemPrompt,
  placesUserPrompt,
  rankHits,
  termsSystemPrompt,
  termsUserPrompt,
} from "./findImplementation";

const MAX_REPOS = 6;

/** File paths that contain a term, for projects without Code Search. */
async function pathHits(ctx: ToolContext, terms: string[], wanted: string[]): Promise<Hit[]> {
  const repos = (await listRepositories(ctx.project))
    .filter((repo) => !repo.isDisabled && (!wanted.length || wanted.includes(repo.name.toLowerCase())))
    .slice(0, MAX_REPOS);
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

export async function findImplementation(ctx: ToolContext, id: number, repositories: string[]): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const item = await getWorkItem(project, id);
  const source = {
    type: String(item.fields["System.WorkItemType"] || ""),
    title: String(item.fields["System.Title"] || ""),
    description: htmlToText(item.fields["System.Description"], 8000),
    criteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 6000),
  };
  const first = await askJson(ctx, termsSystemPrompt(), termsUserPrompt(source), parseTerms);
  const terms = first.value;
  const wanted = repositories.map((name) => name.toLowerCase());
  let searched: "code" | "paths" = "code";
  let hits: Hit[] = [];
  try {
    const results = await Promise.all(
      terms.map((term) => searchCodeInProject(project, term).then((found) => found.map((hit) => ({ ...hit, term })))),
    );
    hits = results.flat().filter((hit) => !wanted.length || wanted.includes(hit.repository.toLowerCase()));
  } catch {
    searched = "paths";
  }
  if (!hits.length) {
    searched = "paths";
    hits = await pathHits(ctx, terms, wanted);
  }
  const candidates = rankHits(hits);
  const base = {
    item: { id, title: source.title, url: workItemUrl(project, id) },
    terms,
    searched,
  };
  if (!candidates.length)
    return { ...base, summary: t("findNothing"), places: [], candidates: 0, calls: first.calls, brief: t("findNothing") };
  const second = await askJson(ctx, placesSystemPrompt(contentLanguageName(ctx)), placesUserPrompt(source, candidates), (raw) =>
    parsePlaces(raw, candidates),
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
      : [];
    return findImplementation(ctx, requireId(args.id), repositories);
  },
};
