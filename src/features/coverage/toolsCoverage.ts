import {
  AdoProject,
  getBugType,
  getWorkItem,
  getWorkItemsBatch,
  listBacklogLevels,
  queryIds,
  WorkItem,
  workItemUrl,
} from "../../platform/ado";
import { htmlToText, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { parseTestSteps } from "../../assistant/tools/workItems";
import { t } from "../../i18n";
import { levelOf } from "../../lib/backlogLevels";
import { CHECK_TEST_COVERAGE, COVERAGE_TOOLS } from "../oneClick/definitions";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import {
  coverageSystemPrompt,
  coverageUserPrompt,
  Evaluation,
  ExistingTestCase,
  Focus,
  FOCUSES,
  focusSystemPrompt,
  focusUserPrompt,
  generationSystemPrompt,
  generationUserPrompt,
  parseEvaluation,
  parseTestCases,
  ProposedTestCase,
  SharedSteps,
  stillMissing,
  StoryText,
} from "./coverage";

const LONG = 20000;
const MAX_EXISTING = 60;

const MAX_SHARED = 20;

/** The project's most recently changed Shared Steps, for new test cases to reuse; none when they can't be read. */
export async function readSharedSteps(project: AdoProject): Promise<SharedSteps[]> {
  try {
    const ids = await queryIds(
      project,
      "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] IN GROUP 'Microsoft.SharedStepCategory' AND [System.State] <> 'Closed' ORDER BY [System.ChangedDate] DESC",
      MAX_SHARED,
    );
    if (!ids.length) return [];
    const items = await getWorkItemsBatch(project, ids.slice(0, MAX_SHARED), ["System.Title", "Microsoft.VSTS.TCM.Steps"]);
    return items.map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || "").slice(0, 200),
      steps: (parseTestSteps(item.fields["Microsoft.VSTS.TCM.Steps"]) || []).map((step) => step.action.slice(0, 120)).slice(0, 5),
    }));
  } catch {
    return [];
  }
}

const idOfUrl = (url: string) => Number(url.split("/").pop()) || undefined;

async function readExisting(ctx: ToolContext, item: WorkItem): Promise<{ cases: ExistingTestCase[]; total: number; unread: number }> {
  const ids = (item.relations || [])
    .filter((relation) => relation.rel === "Microsoft.VSTS.Common.TestedBy-Forward")
    .map((relation) => idOfUrl(relation.url))
    .filter((id): id is number => !!id);
  const asked = ids.slice(0, MAX_EXISTING);
  const read = asked.length
    ? await getWorkItemsBatch(ctx.project, asked, ["System.Title", "Microsoft.VSTS.TCM.Steps", "System.State"])
    : [];
  const cases = read.map((testCase) => ({
    id: testCase.id,
    title: String(testCase.fields["System.Title"] || ""),
    steps: (parseTestSteps(testCase.fields["Microsoft.VSTS.TCM.Steps"]) || []).map((step) => ({
      action: step.action,
      expected: step.expected,
    })),
  }));
  return { cases, total: ids.length, unread: asked.length - read.length };
}

export async function checkTestCoverage(ctx: ToolContext, id: number, asked?: Focus): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const [item, backlog, bugType] = await Promise.all([
    getWorkItem(project, id),
    listBacklogLevels(project).catch(() => []),
    getBugType(project),
  ]);
  const type = String(item.fields["System.WorkItemType"] || "");
  const level = levelOf(backlog, type);
  const isBug = !!bugType && type.toLowerCase() === bugType.toLowerCase();
  if (level && level.kind === "task" && !isBug)
    return { error: `#${id} is a ${type}; check the test coverage of the story it belongs to instead.` };
  // A bug gets regression tests; a story gets the coverage check, or the extra kind the person asked for.
  const focus: Focus | undefined = isBug ? "regression" : asked === "regression" ? undefined : asked;
  const parentId = (item.relations || [])
    .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Reverse")
    .map((relation) => idOfUrl(relation.url))
    .find((value): value is number => !!value);
  const [parent, existing, shared] = await Promise.all([
    parentId ? getWorkItem(project, parentId).catch(() => undefined) : Promise.resolve(undefined),
    readExisting(ctx, item),
    readSharedSteps(project),
  ]);
  const sharedIds = shared.map((entry) => entry.id);
  const sharedRows = shared.map((entry) => ({ id: entry.id, title: entry.title, url: workItemUrl(project, entry.id) }));
  const story: StoryText = {
    id,
    title: String(item.fields["System.Title"] || ""),
    description: htmlToText(item.fields[isBug ? "Microsoft.VSTS.TCM.ReproSteps" : "System.Description"], LONG),
    criteria: isBug
      ? [htmlToText(item.fields["System.Description"], LONG), htmlToText(item.fields["Microsoft.VSTS.TCM.SystemInfo"], LONG)]
          .filter(Boolean)
          .join("\n\n")
      : htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], LONG),
    ...(parent
      ? {
          feature: {
            title: String(parent.fields["System.Title"] || ""),
            description: htmlToText(parent.fields["System.Description"], 3000),
          },
        }
      : {}),
  };
  if (!story.description && !story.criteria)
    return {
      error: isBug
        ? `#${id} has no repro steps or description, so a regression test can't be written yet. Add its repro steps first.`
        : `#${id} has no description or acceptance criteria, so there is nothing to test yet. Write its acceptance criteria first.`,
    };
  const language = contentLanguageName(ctx);
  const titles = new Map(existing.cases.map((testCase) => [testCase.id, testCase.title]));
  const itemInfo = {
    id,
    type,
    title: story.title,
    url: workItemUrl(project, id),
    area: String(item.fields["System.AreaPath"] || ""),
    iteration: String(item.fields["System.IterationPath"] || ""),
  };
  const existingRows = existing.cases.map((testCase) => ({
    id: testCase.id,
    title: testCase.title,
    steps: testCase.steps.length,
    url: workItemUrl(project, testCase.id),
  }));
  if (focus) {
    const answer = await askJson(ctx, focusSystemPrompt(focus, language), focusUserPrompt(story, existing.cases, focus, shared), (raw) =>
      parseTestCases(raw, [], sharedIds),
    );
    return {
      item: itemInfo,
      decision: "FOCUS",
      focus,
      reason: "",
      covered: [],
      missing: [],
      existing: existingRows,
      ...(existing.unread ? { unread: existing.unread } : {}),
      proposed: answer.value,
      sharedSteps: sharedRows,
      calls: answer.calls,
      brief: "",
      next: "The proposed test cases are shown as a card; the person selects and creates them with one approval. Don't repeat the card in text.",
    };
  }
  const usable = existing.cases.filter((testCase) => testCase.steps.length);
  let calls = 0;
  let evaluation: Evaluation;
  if (!usable.length) {
    evaluation = { decision: "EMPTY", reason: "", covered: [], missing: [] };
  } else {
    const answer = await askJson(ctx, coverageSystemPrompt(language), coverageUserPrompt(story, usable), (raw) =>
      parseEvaluation(
        raw,
        usable.map((testCase) => testCase.id),
      ),
    );
    evaluation = answer.value;
    calls += answer.calls;
  }
  let proposed: ProposedTestCase[] = [];
  if (evaluation.decision !== "SUFFICIENT") {
    const missing = evaluation.decision === "INSUFFICIENT" ? evaluation.missing : [];
    const answer = await askJson(
      ctx,
      generationSystemPrompt(evaluation.decision === "INSUFFICIENT", language),
      generationUserPrompt(story, evaluation, shared),
      (raw) => parseTestCases(raw, missing, sharedIds),
    );
    proposed = answer.value;
    calls += answer.calls;
  }
  const uncovered = stillMissing(evaluation.missing, proposed);
  return {
    item: itemInfo,
    decision: evaluation.decision,
    reason: evaluation.reason,
    covered: evaluation.covered.map((entry) => ({
      scenario: entry.scenario,
      testCases: entry.testCases.map((caseId) => ({ id: caseId, title: titles.get(caseId) || "", url: workItemUrl(project, caseId) })),
    })),
    missing: evaluation.missing,
    ...(uncovered.length ? { stillMissing: uncovered } : {}),
    existing: existingRows,
    ...(existing.unread ? { unread: existing.unread } : {}),
    proposed,
    sharedSteps: sharedRows,
    calls,
    brief: evaluation.reason,
    next: "The coverage and the proposed test cases are shown as a card; the person selects and creates them with one approval. In text, say in one sentence what is missing; don't repeat the card.",
  };
}

export const coverageTools: ToolModule = {
  tools: COVERAGE_TOOLS,
  label(name, args) {
    return name === CHECK_TEST_COVERAGE ? t("toolCoverage", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== CHECK_TEST_COVERAGE) return undefined;
    const focus = FOCUSES.find((value) => value === args.focus);
    return checkTestCoverage(ctx, requireId(args.id), focus);
  },
};
