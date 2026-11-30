import { getWorkItem, getWorkItemsBatch, listBacklogLevels, WorkItem, workItemUrl } from "../../platform/ado";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { htmlToText, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { parseTestSteps } from "../../assistant/tools/workItems";
import { t } from "../../i18n";
import { levelOf } from "../../lib/backlogLevels";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import {
  coverageSystemPrompt,
  coverageUserPrompt,
  Evaluation,
  ExistingTestCase,
  generationSystemPrompt,
  generationUserPrompt,
  parseEvaluation,
  parseTestCases,
  ProposedTestCase,
  StoryText,
} from "./coverage";

export const CHECK_TEST_COVERAGE = "check_test_coverage";

const LONG = 20000;
const MAX_EXISTING = 60;

const TOOLS: ToolDefinition[] = [
  defineTool(
    CHECK_TEST_COVERAGE,
    "Check which requirements of a backlog item its linked test cases (Tested By) already cover, and write test cases only for what is missing, with Given/When/Then steps. Use it whenever the user asks for test cases or test coverage of one item, instead of writing test cases yourself. The result is a card that lists what is covered and by which test case, what is missing, and the proposed test cases, which the person selects and creates with one approval. Don't repeat the card in text and don't call create_work_items yourself.",
    { id: { type: "integer", description: "The backlog item, such as a user story" } },
    ["id"],
  ),
];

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

export async function checkTestCoverage(ctx: ToolContext, id: number): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const [item, backlog] = await Promise.all([getWorkItem(project, id), listBacklogLevels(project).catch(() => [])]);
  const type = String(item.fields["System.WorkItemType"] || "");
  const level = levelOf(backlog, type);
  if (level && level.kind === "task") return { error: `#${id} is a ${type}; check the test coverage of the story it belongs to instead.` };
  const parentId = (item.relations || [])
    .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Reverse")
    .map((relation) => idOfUrl(relation.url))
    .find((value): value is number => !!value);
  const [parent, existing] = await Promise.all([
    parentId ? getWorkItem(project, parentId).catch(() => undefined) : Promise.resolve(undefined),
    readExisting(ctx, item),
  ]);
  const story: StoryText = {
    id,
    title: String(item.fields["System.Title"] || ""),
    description: htmlToText(item.fields["System.Description"], LONG),
    criteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], LONG),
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
      error: `#${id} has no description or acceptance criteria, so there is nothing to test yet. Write its acceptance criteria first.`,
    };
  const language = contentLanguageName(ctx);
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
    const answer = await askJson(
      ctx,
      generationSystemPrompt(evaluation.decision === "INSUFFICIENT", language),
      generationUserPrompt(story, evaluation),
      parseTestCases,
    );
    proposed = answer.value;
    calls += answer.calls;
  }
  const titles = new Map(existing.cases.map((testCase) => [testCase.id, testCase.title]));
  return {
    item: {
      id,
      type,
      title: story.title,
      url: workItemUrl(project, id),
      area: String(item.fields["System.AreaPath"] || ""),
      iteration: String(item.fields["System.IterationPath"] || ""),
    },
    decision: evaluation.decision,
    reason: evaluation.reason,
    covered: evaluation.covered.map((entry) => ({
      scenario: entry.scenario,
      testCases: entry.testCases.map((caseId) => ({ id: caseId, title: titles.get(caseId) || "", url: workItemUrl(project, caseId) })),
    })),
    missing: evaluation.missing,
    existing: existing.cases.map((testCase) => ({
      id: testCase.id,
      title: testCase.title,
      steps: testCase.steps.length,
      url: workItemUrl(project, testCase.id),
    })),
    ...(existing.unread ? { unread: existing.unread } : {}),
    proposed,
    calls,
    brief: evaluation.reason,
    next: "The coverage and the proposed test cases are shown as a card; the person selects and creates them with one approval. In text, say in one sentence what is missing; don't repeat the card.",
  };
}

export const coverageTools: ToolModule = {
  tools: TOOLS,
  label(name, args) {
    return name === CHECK_TEST_COVERAGE ? t("toolCoverage", { id: String(args.id ?? "") }) : undefined;
  },
  async run(ctx, name, args) {
    if (name !== CHECK_TEST_COVERAGE) return undefined;
    return checkTestCoverage(ctx, requireId(args.id));
  },
};
