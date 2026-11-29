import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  ado,
  AdoContext,
  adoContext,
  AdoError,
  askModel,
  boolInput,
  command,
  getWorkItems,
  input,
  intInput,
  log,
  modelInputs,
  plainText,
  projectApi,
  projectWeb,
  setOutput,
  TaskResult,
  uploadSummary,
  variable,
  warn,
  workPath,
} from "./common";
import {
  BASELINE_DAYS,
  bugFindings,
  ChangeSample,
  changeFindings,
  describeFinding,
  Finding,
  pipelineFindings,
  RunSample,
  sortFindings,
  WATCH_ARTIFACT,
  WATCH_FILE,
  WATCH_TAG,
  WatchReport,
  cleanProposals,
  MAX_PROPOSALS,
} from "../../src/features/watch/watch";

const CLOSED_STATE = /^(?:closed|done|removed|resolved|completed|cut)$/i;
const MAX_PAGES = 5;

const PROPOSAL_SYSTEM = [
  "You help a software team's leads act on monitoring findings from Azure DevOps.",
  "For each finding, write one or two plain sentences: the most likely cause and the single next step a person should take, naming what to open or whom to ask.",
  "Be concrete and modest: say 'likely' when you infer. No greetings, no Markdown, no links.",
  'Answer with JSON only: {"proposals":[{"finding":<index>,"text":"..."}]}.',
].join(" ");

/** Asks the task's model for a next step per finding; failures become a note, never a failed run. */
async function proposeNextSteps(report: WatchReport, notes: string[]): Promise<void> {
  const model = modelInputs();
  if (!model || !report.findings.length) return;
  const list = report.findings
    .slice(0, MAX_PROPOSALS)
    .map((finding, index) => `${index}. [${finding.severity}] ${describeFinding(finding)}`)
    .join("\n");
  try {
    const answer = await askModel(model, PROPOSAL_SYSTEM, `Findings of the last ${report.windowHours} hours:\n${list}`, 1500);
    const json = answer.text.match(/\{[\s\S]*\}/)?.[0] || "{}";
    const parsed = JSON.parse(json) as { proposals?: unknown };
    const proposals = cleanProposals(parsed.proposals, report.findings.length).map((proposal) => ({
      ...proposal,
      text: plainText(proposal.text, 400),
    }));
    if (proposals.length) report.proposals = proposals;
    else notes.push("The model gave no usable proposals this time.");
    if (answer.inputTokens !== undefined) log(`Proposals used ${answer.inputTokens} input and ${answer.outputTokens ?? 0} output tokens.`);
  } catch (caught) {
    warn(`Proposals weren't written: ${caught instanceof Error ? caught.message : String(caught)}`);
    notes.push("Proposals weren't written this time; the findings are complete.");
  }
}

/** Completed runs of every pipeline since `since`, newest first, except this pipeline's own runs. */
async function recentRuns(ctx: AdoContext, since: Date): Promise<RunSample[]> {
  interface Build {
    definition?: { id?: number; name?: string };
    result?: string;
    startTime?: string;
    finishTime?: string;
    _links?: { web?: { href?: string } };
  }
  const own = Number(variable("System.DefinitionId"));
  const runs: RunSample[] = [];
  let continuation = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(projectApi(ctx, "build/builds"));
    url.searchParams.set("minTime", since.toISOString());
    url.searchParams.set("statusFilter", "completed");
    url.searchParams.set("queryOrder", "finishTimeDescending");
    url.searchParams.set("$top", "1000");
    if (continuation) url.searchParams.set("continuationToken", continuation);
    url.searchParams.set("api-version", "6.0");
    const { data, headers } = await ado<{ value?: Build[] }>(ctx, url.toString());
    for (const build of data.value || []) {
      const id = build.definition?.id;
      if (!id || id === own || !build.finishTime) continue;
      runs.push({
        pipeline: build.definition?.name || `#${id}`,
        pipelineId: id,
        result: build.result || "",
        start: build.startTime,
        finish: build.finishTime,
        url: `${projectWeb(ctx)}_build?definitionId=${id}`,
      });
    }
    continuation = headers["x-ms-continuationtoken"] || "";
    if (!continuation) break;
  }
  return runs;
}

async function wiql(ctx: AdoContext, query: string): Promise<number[]> {
  const { data } = await ado<{ workItems?: { id: number }[] }>(ctx, projectApi(ctx, "wit/wiql?api-version=6.0"), {
    method: "POST",
    body: JSON.stringify({ query }),
  });
  return (data.workItems || []).map((item) => item.id);
}

/** When each bug of the last four weeks and the window was created. */
async function bugCreatedDates(ctx: AdoContext, windowDays: number): Promise<string[]> {
  const ids = await wiql(
    ctx,
    `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] IN GROUP 'Microsoft.BugCategory' AND [System.CreatedDate] >= @today - ${28 + windowDays}`,
  );
  const items = await getWorkItems(ctx, ids.slice(0, 5000), ["System.CreatedDate"]);
  return items.map((item) => String(item.fields["System.CreatedDate"] || ""));
}

/** Work items changed in the window: who changed them last and whether they're closed now. */
async function recentChanges(ctx: AdoContext, windowDays: number): Promise<ChangeSample[]> {
  const ids = await wiql(
    ctx,
    `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.ChangedDate] >= @today - ${windowDays}`,
  );
  const items = await getWorkItems(ctx, ids.slice(0, 10000), [
    "System.ChangedBy",
    "System.ChangedDate",
    "System.State",
    "Microsoft.VSTS.Common.StateChangeDate",
  ]);
  return items.map((item) => {
    const by = item.fields["System.ChangedBy"] as { displayName?: string } | string | undefined;
    return {
      id: item.id,
      by: typeof by === "string" ? by.replace(/\s*<[^>]*>$/, "") : by?.displayName || "",
      at: String(item.fields["System.ChangedDate"] || ""),
      closed: CLOSED_STATE.test(String(item.fields["System.State"] || "")),
      stateChangedAt: item.fields["Microsoft.VSTS.Common.StateChangeDate"] as string | undefined,
    };
  });
}

/** Runs one part; a part that fails becomes a note instead of failing the whole check. */
async function part<T>(name: string, notes: string[], run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch (caught) {
    const reason =
      caught instanceof AdoError && caught.status === 401
        ? "the pipeline can't read it"
        : caught instanceof Error
          ? caught.message
          : String(caught);
    notes.push(`${name} weren't checked: ${reason}`);
    warn(`${name} weren't checked: ${reason}`);
    return fallback;
  }
}

export function watchMarkdown(report: WatchReport, title: string): string {
  const lines = [`# ${title}`, ""];
  lines.push(
    report.findings.length
      ? `StrideAI Watch found ${report.findings.length} thing${report.findings.length === 1 ? "" : "s"} to look at in the last ${report.windowHours} hours.`
      : `Nothing unusual in the last ${report.windowHours} hours.`,
    "",
  );
  report.findings.forEach((finding, index) => {
    lines.push(`- **${finding.severity === "high" ? "High" : "Medium"}:** ${describeFinding(finding)}`);
    const proposal = report.proposals?.find((entry) => entry.finding === index);
    if (proposal) lines.push(`  - Proposed: ${proposal.text}`);
  });
  if (report.findings.length) lines.push("");
  lines.push(
    `_Checked ${report.checked.runs} pipeline runs, ${report.checked.bugs} bugs, and ${report.checked.changes} changed work items._`,
  );
  for (const note of report.notes) lines.push("", `> ${note}`);
  return `${lines.join("\n")}\n`;
}

export async function watchTask(): Promise<{ result: TaskResult; message: string }> {
  const ctx = adoContext();
  const now = new Date();
  const windowHours = intInput("windowHours", 24, 1, 168);
  const windowDays = Math.ceil(windowHours / 24);
  const threshold = intInput("bulkThreshold", 50, 5, 5000);
  const ignore = input("ignorePeople")
    .split(/[,;\n]/)
    .map((name) => name.trim())
    .filter(Boolean);
  const notes: string[] = [];
  const findings: Finding[] = [];
  const checked = { runs: 0, bugs: 0, changes: 0 };

  if (boolInput("pipelines", true)) {
    const since = new Date(now.getTime() - (windowHours + BASELINE_DAYS * 24) * 3600_000);
    const runs = await part("Pipeline runs", notes, () => recentRuns(ctx, since), [] as RunSample[]);
    checked.runs = runs.length;
    findings.push(...pipelineFindings(runs, now, windowHours));
  }
  if (boolInput("bugs", true)) {
    const created = await part("Bugs", notes, () => bugCreatedDates(ctx, windowDays), [] as string[]);
    checked.bugs = created.length;
    findings.push(...bugFindings(created, now, windowHours, `${projectWeb(ctx)}_workitems/recentlycreated/`));
  }
  if (boolInput("workItemChanges", true)) {
    const changes = await part("Work item changes", notes, () => recentChanges(ctx, windowDays), [] as ChangeSample[]);
    checked.changes = changes.length;
    findings.push(...changeFindings(changes, now, windowHours, threshold, ignore));
  }

  const report: WatchReport = { version: 1, generatedAt: now.toISOString(), windowHours, findings: sortFindings(findings), checked, notes };
  await proposeNextSteps(report, notes);
  const file = path.join(variable("Agent.TempDirectory") || os.tmpdir(), WATCH_ARTIFACT, WATCH_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  command("artifact.upload", { containerfolder: WATCH_ARTIFACT, artifactname: WATCH_ARTIFACT }, file);
  // The chat finds the newest report by this tag instead of opening every run's artifacts.
  command("build.addbuildtag", {}, WATCH_TAG);

  const title = input("title") || `StrideAI Watch ${now.toISOString().slice(0, 10)}`;
  const outputFile = workPath(
    input("outputFile") || path.join(variable("Build.ArtifactStagingDirectory") || process.cwd(), "strideai-watch.md"),
    "The Markdown file",
  );
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(outputFile, watchMarkdown(report, title));
  uploadSummary(outputFile);
  setOutput("Findings", String(report.findings.length));
  for (const finding of report.findings) log(`${finding.severity === "high" ? "HIGH" : "MEDIUM"}  ${describeFinding(finding)}`);

  const high = report.findings.filter((finding) => finding.severity === "high").length;
  const message = report.findings.length
    ? `${report.findings.length} findings (${high} high) in the last ${windowHours} hours.`
    : `Nothing unusual in the last ${windowHours} hours.`;
  log(message);
  return { result: report.findings.length || notes.length ? "SucceededWithIssues" : "Succeeded", message };
}
