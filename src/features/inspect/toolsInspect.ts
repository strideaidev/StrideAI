import {
  getWorkItem,
  getWorkItemComments,
  getWorkItemsWithRelations,
  lastTestOutcomes,
  listRepositories,
  repositoryFileUrl,
  WorkItem,
  workItemUrl,
} from "../../platform/ado";
import { htmlToText, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { INSPECT_BUG, INSPECT_TOOLS } from "../oneClick/definitions";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import { parseTerms } from "../improve/findImplementation";
import { searchCandidates } from "../improve/toolsFind";
import { BugFacts, bugTermsSystemPrompt, bugText, inspectSystemPrompt, inspectUserPrompt, parseInspection } from "./inspect";

const PARENT = "System.LinkTypes.Hierarchy-Reverse";
const TESTED_BY = "Microsoft.VSTS.Common.TestedBy-Forward";
const MAX_TESTS = 10;

const linked = (item: WorkItem, rel: string) =>
  (item.relations || [])
    .filter((relation) => relation.rel === rel && /\/workitems\/\d+$/i.test(relation.url))
    .map((relation) => Number(relation.url.split("/").pop()))
    .filter((id) => Number.isInteger(id) && id > 0);
const field = (item: WorkItem | undefined, name: string) => String(item?.fields[name] ?? "");

/**
 * Inspects one bug: reads the report, its comments, parent and linked test cases with their last outcome, searches the
 * code like Code impact (with the same repository choice), and asks the model for the root cause, places, fix plan,
 * verification and what the report lacks. Parts that can't be read are left out rather than failing the inspection.
 */
export async function inspectBug(ctx: ToolContext, id: number, repositories: string[] | undefined): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const [item, allRepos, comments] = await Promise.all([
    getWorkItem(project, id),
    listRepositories(project).catch(() => []),
    getWorkItemComments(project, id, 8).catch(() => []),
  ]);
  const parentId = linked(item, PARENT)[0];
  const testIds = linked(item, TESTED_BY).slice(0, MAX_TESTS);
  const [parent, tests, outcomes] = await Promise.all([
    parentId ? getWorkItem(project, parentId).catch(() => undefined) : Promise.resolve(undefined),
    testIds.length ? getWorkItemsWithRelations(project, testIds).catch(() => [] as WorkItem[]) : Promise.resolve([] as WorkItem[]),
    testIds.length ? lastTestOutcomes(project, testIds).catch(() => new Map<number, string>()) : Promise.resolve(new Map<number, string>()),
  ]);
  const bug: BugFacts = {
    id,
    type: field(item, "System.WorkItemType"),
    title: field(item, "System.Title"),
    state: field(item, "System.State"),
    severity: field(item, "Microsoft.VSTS.Common.Severity"),
    repro: htmlToText(item.fields["Microsoft.VSTS.TCM.ReproSteps"], 8000),
    systemInfo: htmlToText(item.fields["Microsoft.VSTS.TCM.SystemInfo"], 3000),
    description: htmlToText(item.fields["System.Description"], 4000),
    comments: comments.map((comment) => htmlToText(comment.text, 800)).filter(Boolean),
    ...(parent
      ? {
          parent: {
            id: parent.id,
            type: field(parent, "System.WorkItemType"),
            title: field(parent, "System.Title"),
            criteria: htmlToText(parent.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 2000),
          },
        }
      : {}),
    tests: tests.map((test) => ({ id: test.id, title: field(test, "System.Title"), outcome: outcomes.get(test.id) || "" })),
  };
  const first = await askJson(ctx, bugTermsSystemPrompt(), bugText(bug), parseTerms);
  const terms = first.value;
  const { candidates, searched, scope } = await searchCandidates(ctx, terms, allRepos, repositories, [item, ...(parent ? [parent] : [])]);
  const second = await askJson(
    ctx,
    inspectSystemPrompt(contentLanguageName(ctx), candidates.length > 0),
    inspectUserPrompt(bug, candidates),
    (raw) => parseInspection(raw, candidates),
  );
  const termsOf = new Map(candidates.map((candidate) => [`${candidate.repository}\u0000${candidate.path}`, candidate.terms]));
  const inspection = second.value;
  return {
    item: { id, type: bug.type, title: bug.title, url: workItemUrl(project, id) },
    terms,
    searched,
    candidates: candidates.length,
    repositories: scope,
    scopeKey: project.id,
    summary: inspection.summary,
    rootCause: inspection.rootCause,
    confidence: inspection.confidence,
    places: inspection.places.map((place) => ({
      ...place,
      url: repositoryFileUrl(project, place.repository, place.path),
      terms: termsOf.get(`${place.repository}\u0000${place.path}`) || [],
    })),
    fixPlan: inspection.fixPlan,
    verify: inspection.verify,
    missing: inspection.missing,
    calls: first.calls + second.calls,
    brief: inspection.summary || inspection.rootCause,
    next: "The inspection is shown as a card the person can save to the bug or turn into regression tests. In text, say in one sentence where the fix most likely goes; don't repeat the card.",
  };
}

export const inspectTools: ToolModule = {
  tools: INSPECT_TOOLS,
  label(name, args) {
    return name === INSPECT_BUG ? t("toolInspectBug", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== INSPECT_BUG) return undefined;
    const repositories = Array.isArray(args.repositories)
      ? args.repositories.filter((entry): entry is string => typeof entry === "string")
      : undefined;
    return inspectBug(ctx, requireId(args.id), repositories);
  },
};
