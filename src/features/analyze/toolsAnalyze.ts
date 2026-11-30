import {
  getFieldDefinitions,
  getPullRequest,
  getWorkItem,
  getWorkItemsWithRelations,
  getWorkItemTypeFields,
  lastTestOutcomes,
  listBacklogLevels,
  WorkItem,
  workItemUrl,
} from "../../platform/ado";
import { htmlToText, POINT_FIELDS, requireId, stateCategories, ToolContext, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { levelOf } from "../../lib/backlogLevels";
import { ANALYZE_DELIVERY, ANALYZE_TOOLS } from "../oneClick/definitions";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import { analyzeSystemPrompt, analyzeUserPrompt, BugFacts, countFacts, Facts, Mode, parseAnalysis, StoryFacts, TestFacts } from "./analyze";

const CHILD = "System.LinkTypes.Hierarchy-Forward";
const RELATED = "System.LinkTypes.Related";
const TESTED_BY = "Microsoft.VSTS.Common.TestedBy-Forward";
const MAX_PRS = 10;
const DAY = 86_400_000;
/** HTML fields the report never goes into: they hold the item's own content. */
const OWN_FIELDS = new Set([
  "System.Description",
  "System.History",
  "Microsoft.VSTS.Common.AcceptanceCriteria",
  "Microsoft.VSTS.TCM.ReproSteps",
  "Microsoft.VSTS.TCM.SystemInfo",
  "Microsoft.VSTS.TCM.Steps",
]);

const idOfUrl = (url: string) => Number(url.replace(/\/+$/, "").split("/").pop()) || undefined;
const linked = (item: WorkItem, ...rels: string[]) =>
  (item.relations || [])
    .filter((relation) => rels.includes(relation.rel) && /\/workitems\/\d+$/i.test(relation.url))
    .map((relation) => idOfUrl(relation.url))
    .filter((id): id is number => !!id);
const field = (item: WorkItem, name: string) => item.fields[name];
const typeOf = (item: WorkItem) => String(field(item, "System.WorkItemType") || "");
const stateOf = (item: WorkItem) => String(field(item, "System.State") || "");
const titleOf = (item: WorkItem) => String(field(item, "System.Title") || "");

function pullRequestIds(item: WorkItem): number[] {
  const ids = (item.relations || [])
    .filter((relation) => relation.rel === "ArtifactLink")
    .map((relation) => /vstfs:\/\/\/Git\/PullRequestId\/(?:[^/]+\/){2}(\d+)/i.exec(decodeURIComponent(relation.url))?.[1])
    .filter((id): id is string => !!id)
    .map(Number);
  return [...new Set(ids)].slice(0, MAX_PRS);
}

export async function analyzeDelivery(ctx: ToolContext, id: number): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const gaps: string[] = [];
  const safe = async <T>(what: string, read: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await read();
    } catch {
      gaps.push(what);
      return fallback;
    }
  };
  const [item, backlog, states] = await Promise.all([
    getWorkItem(project, id),
    listBacklogLevels(project).catch(() => []),
    stateCategories(project),
  ]);
  const type = typeOf(item);
  const mode: Mode = levelOf(backlog, type)?.kind === "portfolio" ? "feature" : "story";
  const category = (entry: WorkItem) => states.category(typeOf(entry), stateOf(entry));
  const done = (entry: WorkItem) => ["Completed", "Removed"].includes(category(entry));
  const closedBug = (entry: WorkItem) => ["Resolved", "Completed", "Removed"].includes(category(entry));
  const isType = (entry: WorkItem, ...names: string[]) => names.includes(typeOf(entry).toLowerCase());
  const points = (entry: WorkItem) => {
    const value = POINT_FIELDS.map((name) => field(entry, name)).find((value) => typeof value === "number");
    return typeof value === "number" ? value : undefined;
  };
  const read = (what: string, ids: number[]) =>
    ids.length
      ? safe(what, () => getWorkItemsWithRelations(project, [...new Set(ids)].slice(0, 400)), [] as WorkItem[])
      : Promise.resolve([]);

  const children = (await read("child items", linked(item, CHILD))).filter((child) => category(child) !== "Removed");
  const requirementTypes = new Set(backlog.find((level) => level.kind === "requirement")?.types.map((name) => name.toLowerCase()) || []);
  const stories =
    mode === "feature" ? children.filter((child) => requirementTypes.has(typeOf(child).toLowerCase()) && !isType(child, "bug")) : [];
  // Bugs, risks and issues one level down, and for a Feature also those under or related to its stories.
  const around = await read(
    "linked items",
    [...linked(item, RELATED), ...stories.flatMap((story) => linked(story, CHILD, RELATED))].filter(
      (other) => !children.some((child) => child.id === other),
    ),
  );
  const nearby = [...children, ...around].filter((entry, index, all) => all.findIndex((other) => other.id === entry.id) === index);
  const bugs = nearby.filter((entry) => isType(entry, "bug") && category(entry) !== "Removed");
  const risks = mode === "feature" ? nearby.filter((entry) => isType(entry, "risk", "issue") && category(entry) !== "Removed") : [];
  const testIds = [...new Set([...linked(item, TESTED_BY), ...stories.flatMap((story) => linked(story, TESTED_BY))])];
  const [testItems, outcomes, prs, htmlFields] = await Promise.all([
    read("test cases", testIds),
    testIds.length
      ? safe("test results", () => lastTestOutcomes(project, testIds), new Map<number, string>())
      : Promise.resolve(new Map<number, string>()),
    mode === "story"
      ? Promise.all(
          pullRequestIds(item).map((prId) => getPullRequest(project, prId).catch(() => (gaps.push(`pull request ${prId}`), undefined))),
        )
      : Promise.resolve([]),
    Promise.all([getWorkItemTypeFields(project, type), getFieldDefinitions(project)])
      .then(([fields, definitions]) =>
        fields
          .filter((entry) => definitions.get(entry.referenceName.toLowerCase())?.type === "html" && !OWN_FIELDS.has(entry.referenceName))
          .map((entry) => ({ ref: entry.referenceName, name: entry.name })),
      )
      .catch(() => [] as { ref: string; name: string }[]),
  ]);
  const now = Date.now();
  const days = (from: unknown, to: unknown) => {
    const start = Date.parse(String(from || ""));
    const end = to ? Date.parse(String(to)) : now;
    const value = Math.round((end - start) / DAY);
    return Number.isFinite(value) && value >= 0 && value < 3650 ? value : undefined;
  };
  const tasks = mode === "story" ? children.filter((child) => !isType(child, "bug")) : [];
  const storyFacts: StoryFacts[] = stories.map((story) => {
    const storyBugs = new Set(linked(story, CHILD, RELATED));
    return {
      id: story.id,
      title: titleOf(story),
      state: stateOf(story),
      done: done(story),
      points: points(story),
      hasCriteria: !!htmlToText(field(story, "Microsoft.VSTS.Common.AcceptanceCriteria"), 200).trim(),
      tests: linked(story, TESTED_BY).length,
      openBugs: bugs.filter((bug) => storyBugs.has(bug.id) && !closedBug(bug)).length,
      sprint:
        String(field(story, "System.IterationPath") || "")
          .split("\\")
          .pop() || undefined,
    };
  });
  const bugFacts: BugFacts[] = bugs.map((bug) => ({
    id: bug.id,
    title: titleOf(bug),
    state: stateOf(bug),
    open: !closedBug(bug),
    severity: String(field(bug, "Microsoft.VSTS.Common.Severity") || "") || undefined,
    days: days(
      field(bug, "System.CreatedDate"),
      closedBug(bug) ? field(bug, "Microsoft.VSTS.Common.ClosedDate") || field(bug, "Microsoft.VSTS.Common.ResolvedDate") : undefined,
    ),
  }));
  const testFacts: TestFacts[] = testItems
    .filter((test) => isType(test, "test case") && category(test) !== "Removed")
    .map((test) => ({
      id: test.id,
      title: titleOf(test),
      outcome: outcomes.get(test.id) || "",
      automated: String(field(test, "Microsoft.VSTS.TCM.AutomationStatus") || "").toLowerCase() === "automated",
    }));
  const facts: Facts = {
    mode,
    item: {
      id,
      type,
      title: titleOf(item),
      state: stateOf(item),
      description: htmlToText(field(item, "System.Description"), 8000),
      criteria: htmlToText(field(item, "Microsoft.VSTS.Common.AcceptanceCriteria"), 6000),
    },
    stories: storyFacts,
    tasks: {
      total: tasks.length,
      done: tasks.filter(done).length,
      remainingHours: tasks
        .filter((task) => !done(task))
        .reduce((sum, task) => sum + (Number(field(task, "Microsoft.VSTS.Scheduling.RemainingWork")) || 0), 0),
    },
    bugs: bugFacts,
    tests: testFacts,
    risks: risks.map((risk) => ({
      id: risk.id,
      type: typeOf(risk),
      title: titleOf(risk),
      state: stateOf(risk),
      open: !done(risk) && category(risk) !== "Resolved",
    })),
    pullRequests: prs
      .filter((pr): pr is NonNullable<typeof pr> => !!pr)
      .map((pr) => ({
        id: pr.pullRequestId,
        title: pr.title,
        status: pr.isDraft ? "draft" : pr.status,
        repository: pr.repository?.name || "",
      })),
    gaps,
  };
  const counts = countFacts(facts);
  const { value: analysis, calls } = await askJson(
    ctx,
    analyzeSystemPrompt(mode, contentLanguageName(ctx)),
    analyzeUserPrompt(facts, counts),
    (raw) => parseAnalysis(raw, mode),
  );
  return {
    item: { id, type, title: facts.item.title, state: facts.item.state, url: workItemUrl(project, id) },
    mode,
    ...analysis,
    counts,
    tasks: facts.tasks,
    unread: gaps,
    htmlFields,
    calls,
    brief: analysis.summary,
    next: "The analysis is shown as a card the person can save as a comment or into a field. In text, say in one sentence what matters most; don't repeat the card.",
  };
}

export const analyzeTools: ToolModule = {
  tools: ANALYZE_TOOLS,
  label: (name, args) => (name === ANALYZE_DELIVERY ? t("toolAnalyze", { id: String(args.id ?? "") }) : undefined),
  async run(ctx, name, args) {
    if (name !== ANALYZE_DELIVERY) return undefined;
    return analyzeDelivery(ctx, requireId(args.id));
  },
};
