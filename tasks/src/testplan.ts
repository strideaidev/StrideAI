// StrideAI test steward: keeps one test plan for the project (a suite per layer, a suite per feature under it), finds
// the stories delivered since the last run, writes test cases for them from their acceptance criteria with the
// pipeline's model, links them, files them in the right suite, and reports coverage and sign-off per feature.
// Without a model it still keeps the structure and reports what has no tests.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { escapedBugSnapshot, pipelineQualityTask } from "./quality";
import {
  ado,
  AdoContext,
  adoContext,
  askModel,
  boolInput,
  command,
  getWorkItems,
  input,
  intInput,
  log,
  modelInputs,
  projectApi,
  projectWeb,
  saveWikiPage,
  setOutput,
  TaskResult,
  uploadSummary,
  variable,
  warn,
  workItemWeb,
  workPath,
} from "./common";
import {
  cleanProposal,
  coverageOf,
  featureSuiteName,
  Layer,
  layerTag,
  parseLayers,
  POOL_TAG,
  poolMarkdown,
  PoolReport,
  PROPOSAL_SYSTEM,
  proposalPrompt,
  REVIEW_TAG,
  StoryForTests,
} from "../../src/features/testpool/testpool";

export const POOL_ARTIFACT = "StrideAITestPlan";
export const POOL_FILE = "strideai-testplan.json";
const DEFAULT_TYPES = ["User Story", "Product Backlog Item", "Requirement", "Bug"];
const TEXT_LIMIT = 6000;

interface Plan {
  id: number;
  name: string;
  rootSuite?: { id: number };
}
interface Suite {
  id: number;
  name: string;
  parentSuite?: { id: number };
}
interface WorkItemRef {
  id: number;
  fields: Record<string, unknown>;
  relations?: { rel: string; url: string }[];
}

const plain = (html: unknown, max = TEXT_LIMIT) =>
  String(html ?? "")
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/div>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);

const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The Steps field of a test case, as Azure DevOps stores it. */
export function stepsXml(steps: { action: string; expected: string }[]): string {
  const cell = (text: string) => escapeXml(`<DIV><P>${escapeXml(text).replace(/\r?\n/g, "<BR/>")}</P></DIV>`);
  const body = steps
    .map(
      (step, index) =>
        `<step id="${index + 2}" type="${step.expected ? "ValidateStep" : "ActionStep"}"><parameterizedString isformatted="true">${cell(step.action)}</parameterizedString><parameterizedString isformatted="true">${cell(step.expected)}</parameterizedString><description/></step>`,
    )
    .join("");
  return `<steps id="0" last="${steps.length + 1}">${body}</steps>`;
}

async function ensurePlan(ctx: AdoContext, name: string, areaPath: string): Promise<Plan> {
  const { data } = await ado<{ value?: Plan[] }>(ctx, projectApi(ctx, "testplan/plans?filterActivePlans=true&api-version=7.1"));
  const found = (data.value || []).find((plan) => plan.name.toLowerCase() === name.toLowerCase());
  if (found) return found;
  const created = await ado<Plan>(ctx, projectApi(ctx, "testplan/plans?api-version=7.1"), {
    method: "POST",
    body: JSON.stringify({
      name,
      ...(areaPath ? { areaPath } : {}),
      description: "Kept by the StrideAI test steward: a suite per test layer, a suite per feature, test cases from acceptance criteria.",
    }),
  });
  log(`Created the test plan "${name}".`);
  return created.data;
}

class Suites {
  private byParent = new Map<string, Suite>();
  constructor(
    private ctx: AdoContext,
    private planId: number,
    all: Suite[],
  ) {
    for (const suite of all) this.byParent.set(`${suite.parentSuite?.id || 0}|${suite.name.toLowerCase()}`, suite);
  }
  async ensure(parentId: number, name: string): Promise<Suite> {
    const key = `${parentId}|${name.toLowerCase()}`;
    const found = this.byParent.get(key);
    if (found) return found;
    const { data } = await ado<Suite>(this.ctx, projectApi(this.ctx, `testplan/Plans/${this.planId}/suites?api-version=7.1`), {
      method: "POST",
      body: JSON.stringify({ suiteType: "staticTestSuite", name, parentSuite: { id: parentId } }),
    });
    this.byParent.set(key, data);
    return data;
  }
}

async function deliveredSince(
  ctx: AdoContext,
  since: string | undefined,
  types: string[],
  states: string[],
  areaPath: string,
  max: number,
): Promise<number[]> {
  const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
  const clauses = [
    `[System.TeamProject] = @project`,
    `[System.WorkItemType] IN (${types.map(quote).join(", ")})`,
    `[System.State] IN (${states.map(quote).join(", ")})`,
    since ? `[System.ChangedDate] >= ${quote(since.slice(0, 10))}` : "",
    areaPath ? `[System.AreaPath] UNDER ${quote(areaPath)}` : "",
  ].filter(Boolean);
  const query = `SELECT [System.Id] FROM WorkItems WHERE ${clauses.join(" AND ")} ORDER BY [System.ChangedDate] DESC`;
  const { data } = await ado<{ workItems?: { id: number }[] }>(ctx, projectApi(ctx, `wit/wiql?$top=${max}&api-version=6.0`), {
    method: "POST",
    body: JSON.stringify({ query }),
  });
  return (data.workItems || []).map((item) => item.id);
}

async function previousRunFinished(ctx: AdoContext): Promise<string | undefined> {
  const definition = variable("System.DefinitionId");
  const current = Number(variable("Build.BuildId"));
  if (!definition) return undefined;
  const { data } = await ado<{ value?: { id: number; finishTime?: string }[] }>(
    ctx,
    projectApi(
      ctx,
      `build/builds?definitions=${encodeURIComponent(definition)}&resultFilter=succeeded,partiallySucceeded&statusFilter=completed&queryOrder=finishTimeDescending&$top=5&api-version=6.0`,
    ),
  );
  return (data.value || []).find((build) => build.id !== current)?.finishTime;
}

const idOf = (url: string) => Number(/\/(\d+)$/.exec(url)?.[1]);

async function loadStories(ctx: AdoContext, ids: number[], layers: Layer[]): Promise<StoryForTests[]> {
  if (!ids.length) return [];
  const { data } = await ado<{ value?: WorkItemRef[] }>(
    ctx,
    projectApi(ctx, `wit/workitems?ids=${ids.join(",")}&$expand=relations&api-version=6.0`),
  );
  const items = data.value || [];
  const parentIds = new Set<number>();
  const testIds = new Set<number>();
  for (const item of items) {
    for (const relation of item.relations || []) {
      if (relation.rel === "System.LinkTypes.Hierarchy-Reverse") parentIds.add(idOf(relation.url));
      if (relation.rel === "Microsoft.VSTS.Common.TestedBy-Forward") testIds.add(idOf(relation.url));
    }
  }
  const parents = new Map(
    (await getWorkItems(ctx, [...parentIds].filter(Boolean), ["System.Title", "System.WorkItemType"])).map((item) => [item.id, item]),
  );
  const tests = new Map(
    (await getWorkItems(ctx, [...testIds].filter(Boolean), ["System.Title", "System.Tags", "System.WorkItemType"])).map((item) => [
      item.id,
      item,
    ]),
  );
  return items.map((item) => {
    const parentId = (item.relations || [])
      .filter((relation) => relation.rel === "System.LinkTypes.Hierarchy-Reverse")
      .map((relation) => idOf(relation.url))[0];
    const parent = parentId ? parents.get(parentId) : undefined;
    const existing = (item.relations || [])
      .filter((relation) => relation.rel === "Microsoft.VSTS.Common.TestedBy-Forward")
      .map((relation) => tests.get(idOf(relation.url)))
      .filter((test): test is NonNullable<typeof test> => !!test)
      .map((test) => {
        const tags = String(test.fields["System.Tags"] || "").toLowerCase();
        const layer = layers.find((candidate) => tags.includes(layerTag(candidate).toLowerCase()));
        return { id: test.id, title: String(test.fields["System.Title"] || ""), layer: layer?.id || "" };
      });
    return {
      id: item.id,
      type: String(item.fields["System.WorkItemType"] || ""),
      title: String(item.fields["System.Title"] || ""),
      state: String(item.fields["System.State"] || ""),
      description: plain(item.fields["System.Description"]),
      criteria: plain(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"]),
      areaPath: String(item.fields["System.AreaPath"] || "") || undefined,
      iterationPath: String(item.fields["System.IterationPath"] || "") || undefined,
      ...(parent
        ? {
            parent: {
              id: parent.id,
              title: String(parent.fields["System.Title"] || ""),
              type: String(parent.fields["System.WorkItemType"] || ""),
            },
          }
        : {}),
      existing,
    };
  });
}

async function createTestCase(
  ctx: AdoContext,
  story: StoryForTests,
  layer: Layer,
  proposal: { title: string; priority: number; steps: { action: string; expected: string }[]; covers: string },
): Promise<number> {
  const operations = [
    { op: "add", path: "/fields/System.Title", value: proposal.title },
    { op: "add", path: "/fields/Microsoft.VSTS.TCM.Steps", value: stepsXml(proposal.steps) },
    { op: "add", path: "/fields/Microsoft.VSTS.Common.Priority", value: proposal.priority },
    { op: "add", path: "/fields/System.Tags", value: `${POOL_TAG}; ${layerTag(layer)}; ${REVIEW_TAG}` },
    {
      op: "add",
      path: "/fields/System.Description",
      value: `<p>Written by the StrideAI test steward from <a href="${workItemWeb(ctx, story.id)}">#${story.id} ${escapeXml(story.title)}</a> for the <b>${escapeXml(layer.name)}</b> layer.${proposal.covers ? ` Covers: ${escapeXml(proposal.covers)}.` : ""} Review before the first run, then remove the ${REVIEW_TAG} tag.</p>`,
    },
    ...(story.areaPath ? [{ op: "add", path: "/fields/System.AreaPath", value: story.areaPath }] : []),
    ...(story.iterationPath ? [{ op: "add", path: "/fields/System.IterationPath", value: story.iterationPath }] : []),
    {
      op: "add",
      path: "/relations/-",
      value: { rel: "Microsoft.VSTS.Common.TestedBy-Reverse", url: `${ctx.collection}_apis/wit/workItems/${story.id}` },
    },
  ];
  const { data } = await ado<{ id: number }>(ctx, projectApi(ctx, "wit/workitems/$Test%20Case?api-version=6.0"), {
    method: "POST",
    headers: { "Content-Type": "application/json-patch+json" },
    body: JSON.stringify(operations),
  });
  return data.id;
}

async function addToSuite(ctx: AdoContext, planId: number, suiteId: number, ids: number[]): Promise<void> {
  if (!ids.length) return;
  await ado(ctx, projectApi(ctx, `testplan/Plans/${planId}/Suites/${suiteId}/TestCase?api-version=7.1`), {
    method: "POST",
    body: JSON.stringify(ids.map((id) => ({ workItem: { id } }))),
  });
}

export async function testPlanTask(): Promise<{ result: TaskResult; message: string }> {
  const ctx = adoContext();
  if (boolInput("qualityOnly")) return pipelineQualityTask(ctx);
  const planName = input("planName") || "StrideAI Test Pool";
  const layers = parseLayers(input("layers"));
  const areaPath = input("areaPath");
  const types = (input("workItemTypes") || DEFAULT_TYPES.join(", "))
    .split(/[,\n;]/)
    .map((type) => type.trim())
    .filter(Boolean);
  const states = (input("states") || "Active, Resolved, Closed, Done, Committed")
    .split(/[,\n;]/)
    .map((state) => state.trim())
    .filter(Boolean);
  const maxItems = intInput("maxItems", 20, 1, 200);
  const windowDays = intInput("windowDays", 14, 1, 365);
  const createCases = boolInput("createCases", true);
  const notes: string[] = [];
  const model = modelInputs();
  if (!model) notes.push("No model was set up, so no test cases were written; the structure and the coverage report are kept up to date.");

  let plan: Plan;
  try {
    plan = await ensurePlan(ctx, planName, areaPath);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    if (/permission/i.test(message)) {
      const error = new Error(
        `${message} Give "${ctx.projectName} Build Service" the Manage test plans and Manage test suites permissions on the area path (Project settings > Project configuration > Areas > … > Security), and Contribute on work items.`,
      );
      (error as Error & { cause?: unknown }).cause = caught;
      throw error;
    }
    throw caught;
  }
  const rootId =
    plan.rootSuite?.id || (await ado<Plan>(ctx, projectApi(ctx, `testplan/plans/${plan.id}?api-version=7.1`))).data.rootSuite?.id;
  if (!rootId) throw new Error(`The test plan "${planName}" has no root suite.`);
  const { data: suiteList } = await ado<{ value?: Suite[] }>(ctx, projectApi(ctx, `testplan/Plans/${plan.id}/suites?api-version=7.1`));
  const suites = new Suites(ctx, plan.id, suiteList.value || []);
  const layerSuites = new Map<string, Suite>();
  for (const layer of layers) layerSuites.set(layer.id, await suites.ensure(rootId, layer.name));

  const since =
    input("since") ||
    (await previousRunFinished(ctx).catch(() => undefined)) ||
    new Date(Date.now() - windowDays * 86_400_000).toISOString();
  const ids = await deliveredSince(ctx, since, types, states, areaPath, maxItems);
  const stories = await loadStories(ctx, ids, layers);
  log(`${stories.length} items changed since ${since.slice(0, 10)}; plan "${plan.name}" (#${plan.id}) with ${layers.length} layers.`);

  const report: PoolReport = {
    version: 1,
    generatedAt: new Date().toISOString(),
    plan: { id: plan.id, name: plan.name, url: `${projectWeb(ctx)}_testPlans/define?planId=${plan.id}` },
    layers,
    stories: [],
    created: 0,
    notes,
  };
  let tokens = { input: 0, output: 0 };
  for (const story of stories) {
    const coverage = Object.fromEntries(coverageOf(story, layers).map((entry) => [entry.layer.id, entry.cases]));
    const created: Record<string, number> = {};
    const gaps: string[] = [];
    const missingLayers = layers.filter((layer) => !coverage[layer.id]);
    if (!story.criteria)
      gaps.push(
        "The item has no acceptance criteria; the test cases below (if any) are smoke checks only. What must be true for this item to be accepted?",
      );
    if (model && createCases && missingLayers.length) {
      try {
        const answer = await askModel(model, PROPOSAL_SYSTEM, proposalPrompt(story, missingLayers), 6000);
        tokens = { input: tokens.input + (answer.inputTokens || 0), output: tokens.output + (answer.outputTokens || 0) };
        const json = answer.text.match(/\{[\s\S]*\}/)?.[0] || "{}";
        const proposal = cleanProposal(JSON.parse(json), missingLayers, story);
        gaps.push(...proposal.gaps);
        for (const layer of missingLayers) {
          const cases = proposal.cases.filter((entry) => entry.layer === layer.id);
          if (!cases.length) continue;
          const suite = await suites.ensure(layerSuites.get(layer.id)!.id, featureSuiteName(story.parent));
          const newIds: number[] = [];
          for (const entry of cases) {
            try {
              newIds.push(await createTestCase(ctx, story, layer, entry));
            } catch (caught) {
              notes.push(`#${story.id}: a test case couldn't be created (${caught instanceof Error ? caught.message : String(caught)}).`);
            }
          }
          await addToSuite(ctx, plan.id, suite.id, newIds).catch((caught: unknown) =>
            notes.push(
              `#${story.id}: ${newIds.length} cases weren't added to the suite "${suite.name}" (${caught instanceof Error ? caught.message : String(caught)}).`,
            ),
          );
          created[layer.id] = newIds.length;
          report.created += newIds.length;
          log(`#${story.id} ${story.title}: ${newIds.length} ${layer.name} cases → ${suite.name}`);
        }
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : String(caught);
        warn(`#${story.id}: the model didn't answer (${message}).`);
        notes.push(`#${story.id}: no cases were written this run (${message}).`);
      }
    }
    report.stories.push({
      id: story.id,
      title: story.title,
      type: story.type,
      state: story.state,
      url: workItemWeb(ctx, story.id),
      ...(story.parent ? { parent: featureSuiteName(story.parent) } : {}),
      hasCriteria: !!story.criteria,
      coverage,
      created,
      gaps,
    });
  }
  if (tokens.input) log(`The model used ${tokens.input} input and ${tokens.output} output tokens.`);
  if (boolInput("qualityReports")) report.escapedBugs = await escapedBugSnapshot(ctx);

  const file = path.join(variable("Agent.TempDirectory") || os.tmpdir(), POOL_ARTIFACT, POOL_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  command("artifact.upload", { containerfolder: POOL_ARTIFACT, artifactname: POOL_ARTIFACT }, file);
  const title = input("title") || `${plan.name} ${report.generatedAt.slice(0, 10)}`;
  const markdown = poolMarkdown(report, title);
  const outputFile = workPath(
    input("outputFile") || path.join(variable("Build.ArtifactStagingDirectory") || process.cwd(), "strideai-testplan.md"),
    "The Markdown file",
  );
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(outputFile, markdown);
  uploadSummary(outputFile);
  const wikiPath = input("wikiPath");
  if (wikiPath) {
    try {
      log(`Saved to the wiki: ${await saveWikiPage(ctx, wikiPath, markdown)}`);
    } catch (caught) {
      warn(`The report wasn't saved to the wiki: ${caught instanceof Error ? caught.message : String(caught)}`);
    }
  }
  const uncovered = report.stories.filter((story) =>
    layers.some((layer) => !(story.coverage[layer.id] || 0) && !(story.created[layer.id] || 0)),
  ).length;
  const missingCriteria = report.stories.filter((story) => !story.hasCriteria).length;
  setOutput("CasesCreated", String(report.created));
  setOutput("ItemsWithoutTests", String(uncovered));
  setOutput("ItemsWithoutCriteria", String(missingCriteria));
  const message = `${report.stories.length} items, ${report.created} test cases created, ${uncovered} items still without tests in some layer, ${missingCriteria} without acceptance criteria.`;
  log(message);
  const failOn = (input("failOn") || "never").toLowerCase();
  const failed = (failOn === "criteria" && missingCriteria > 0) || (failOn === "uncovered" && uncovered > 0);
  if (boolInput("qualityReports")) {
    const quality = await pipelineQualityTask(ctx, report);
    return { result: failed ? "Failed" : quality.result, message: `${message} ${quality.message}` };
  }
  return { result: failed ? "Failed" : notes.length || uncovered || missingCriteria ? "SucceededWithIssues" : "Succeeded", message };
}
