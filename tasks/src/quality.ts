import * as fs from "fs";
import * as path from "path";
import { inflateRawSync } from "zlib";
import {
  ado,
  AdoContext,
  command,
  getWorkItems,
  input,
  intInput,
  isAdoUrl,
  log,
  projectApi,
  projectWeb,
  send,
  setOutput,
  TaskResult,
  uploadSummary,
  variable,
  workItemWeb,
} from "./common";
import { flakyObservations } from "../../src/features/quality/flaky";
import type { TestObservation } from "../../src/features/quality/flaky";
import { extractStewardJson } from "../../src/features/quality/stewardArtifact";
import { stewardReportSnapshot } from "../../src/features/quality/analytics";
import type { QualitySnapshot } from "../../src/features/quality/analytics";
import { runPipelineAnalysis } from "../../src/features/quality/pipelineAnalysis";
import type { PipelineReport } from "../../src/features/quality/pipelineAnalysis";
import { isRoleReport, reportNumber, reportRecord } from "../../src/features/rolePacks/report";
import type { PoolReport } from "../../src/features/testpool/testpool";

interface Build {
  id: number;
  result?: string;
}
interface Case {
  id: number;
  fields: Record<string, unknown>;
  relations?: { rel: string; url: string }[];
}
const strings = (value: string) =>
  value
    .split(/[,;]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);
const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
const tagList = (value: unknown) => strings(String(value ?? "")).map((tag) => tag.toLowerCase());

async function snapshot(ctx: AdoContext, build: number): Promise<QualitySnapshot | undefined> {
  const artifacts = await ado<{ value: { name: string }[] }>(ctx, projectApi(ctx, `build/builds/${build}/artifacts?api-version=7.1`));
  if (!artifacts.data.value.some((entry) => entry.name === "StrideAITestPlan")) return undefined;
  const url = projectApi(ctx, `build/builds/${build}/artifacts?artifactName=StrideAITestPlan&$format=zip&api-version=7.1`);
  if (!isAdoUrl(ctx, url)) throw new Error("Refusing to send the pipeline token outside Azure DevOps.");
  const response = await send(url, { headers: { Authorization: `Bearer ${ctx.token}` } });
  if (response.status !== 200 || response.body.byteLength > 4 * 1024 * 1024)
    throw new Error(`The steward artifact could not be read safely (${response.status}).`);
  const raw = await extractStewardJson(
    response.body,
    async (bytes, maximum) => new Uint8Array(inflateRawSync(bytes, { maxOutputLength: maximum })),
  );
  if (raw === undefined) throw new Error(`Build ${build} has a steward artifact without strideai-testplan.json.`);
  return stewardReportSnapshot(raw, `${projectWeb(ctx)}_build/results?buildId=${build}`);
}

export async function escapedBugSnapshot(ctx: AdoContext): Promise<number | null> {
  const tags = strings(input("escapedBugTags"));
  if (!tags.length) return null;
  const query = `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject]=@project AND [System.WorkItemType]='Bug' AND (${tags.map((tag) => `[System.Tags] CONTAINS ${quote(tag)}`).join(" OR ")})`;
  const result = await ado<{ workItems: { id: number }[] }>(ctx, projectApi(ctx, "wit/wiql?$top=501&api-version=7.1"), {
    method: "POST",
    body: JSON.stringify({ query }),
  });
  return result.data.workItems.length > 500 ? null : result.data.workItems.length;
}

export async function pipelineQualityTask(ctx: AdoContext, pool?: PoolReport): Promise<{ result: TaskResult; message: string }> {
  const pipeline = input("qualityPipeline") || variable("System.DefinitionId");
  if (!/^[1-9]\d*$/.test(pipeline)) throw new Error("qualityPipeline must be a pipeline definition ID.");
  const count = intInput("qualityRuns", 5, 2, 20);
  const { data } = await ado<{ value: Build[] }>(
    ctx,
    projectApi(
      ctx,
      `build/builds?definitions=${pipeline}&statusFilter=completed&queryOrder=queueTimeDescending&$top=${count}&api-version=7.1`,
    ),
  );
  const builds = data.value;
  const currentId = variable("System.DefinitionId") === pipeline ? Number(variable("Build.BuildId")) : 0;
  const historical: QualitySnapshot[] = [];
  for (const build of builds) {
    const observed = await snapshot(ctx, build.id);
    if (observed) historical.push(observed);
  }
  let current = pool ? stewardReportSnapshot(pool) : undefined;
  if (!current && Number.isSafeInteger(currentId) && currentId > 0) current = await snapshot(ctx, currentId);
  historical.sort((a, b) => a.generatedAt.localeCompare(b.generatedAt));
  if (!current) current = historical.pop();
  const query =
    "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject]=@project AND [System.WorkItemType]='Test Case' AND [System.Tags] CONTAINS 'StrideAI' ORDER BY [System.ChangedDate] DESC";
  const casesResult = await ado<{ workItems: { id: number }[] }>(ctx, projectApi(ctx, "wit/wiql?$top=501&api-version=7.1"), {
    method: "POST",
    body: JSON.stringify({ query }),
  });
  const caseIds = casesResult.data.workItems.map((item) => item.id);
  const cases: Case[] = [];
  for (let index = 0; index < Math.min(caseIds.length, 500); index += 200) {
    const batch = await ado<{ value: Case[] }>(ctx, projectApi(ctx, "wit/workitemsbatch?api-version=7.1"), {
      method: "POST",
      body: JSON.stringify({
        ids: caseIds.slice(index, Math.min(index + 200, 500)),
        $expand: "Relations",
        fields: ["System.Id", "System.Title", "System.Tags", "System.State"],
      }),
    });
    cases.push(...batch.data.value);
  }
  let complete = caseIds.length <= 500 && cases.length === caseIds.length;
  const observations: TestObservation[] = [];
  const failures: Record<string, unknown>[] = [];
  for (const build of builds) {
    const runs = await ado<{ value: { id: number }[] }>(
      ctx,
      projectApi(
        ctx,
        `test/runs?buildUri=${encodeURIComponent(`vstfs:///Build/Build/${build.id}`)}&includeRunDetails=true&api-version=7.1`,
      ),
    );
    if (runs.data.value.length > 5 || runs.headers["x-ms-continuationtoken"]) complete = false;
    for (const run of runs.data.value.slice(0, 5)) {
      const results = await ado<{
        value: { testCaseTitle?: string; automatedTestName?: string; outcome?: string; errorMessage?: string }[];
      }>(ctx, projectApi(ctx, `test/runs/${run.id}/results?$top=200&api-version=7.1`));
      if (results.data.value.length >= 200 || results.headers["x-ms-continuationtoken"]) complete = false;
      for (const result of results.data.value) {
        const test = result.automatedTestName || result.testCaseTitle || "";
        observations.push({ buildId: build.id, test, outcome: result.outcome || "", error: result.errorMessage });
        if (/^(Failed|Aborted|Timeout|Error)$/i.test(result.outcome || "") && failures.length < 500)
          failures.push({
            test: test || "Unnamed test",
            message: result.errorMessage,
            runId: build.id,
            runUrl: `${projectWeb(ctx)}_build/results?buildId=${build.id}`,
          });
      }
    }
  }
  const flaky = flakyObservations(
    builds.map((build) => build.id),
    observations,
    complete,
  );
  complete &&= flaky.complete && failures.length < 500;
  const to = Number.isSafeInteger(currentId) && currentId > 0 ? currentId : builds[0]?.id;
  const from = builds.find((build) => build.result === "succeeded" && build.id !== to)?.id;
  let changedItems: { id: number; title: string; url: string }[] | undefined;
  if (from && to && from !== to) {
    const changes = await ado<{ value: { id: number }[] }>(
      ctx,
      projectApi(ctx, `build/workitems?fromBuildId=${from}&toBuildId=${to}&$top=201&api-version=7.1`),
    );
    if (changes.data.value.length > 200) complete = false;
    const changed = await getWorkItems(
      ctx,
      changes.data.value.slice(0, 200).map((item) => Number(item.id)),
      ["System.Id", "System.Title"],
    );
    if (changed.length !== changes.data.value.length) complete = false;
    changedItems = changed.map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || `#${item.id}`),
      url: workItemWeb(ctx, item.id),
    }));
  }
  const reviewQueue = cases
    .filter((item) => tagList(item.fields["System.Tags"]).includes("needs-review"))
    .map((item) => ({ id: item.id, title: String(item.fields["System.Title"] || `#${item.id}`) }));
  if (current) current = { ...current, reviewCount: reviewQueue.length };
  const analysis: Record<string, unknown> = {
    asOf: new Date().toISOString(),
    complete,
    digest: {
      current: current ?? null,
      history: historical,
      failures,
      flaky: flaky.runsWithTests ? flaky : undefined,
      truncated: !complete,
      notes: [
        "Coverage comes from dated steward artifacts. Review reminders count current StrideAI-tagged cases across the project, not just the snapshot's cohort.",
      ],
    },
    regression: changedItems
      ? {
          changedItems,
          tests: cases.map((item) => ({
            id: item.id,
            title: String(item.fields["System.Title"] || `#${item.id}`),
            url: workItemWeb(ctx, item.id),
            tags: tagList(item.fields["System.Tags"]),
            linkedItemIds: (item.relations ?? [])
              .filter((relation) => /TestedBy/i.test(relation.rel))
              .map((relation) => Number(relation.url.split("/").pop()))
              .filter((id) => Number.isSafeInteger(id) && id > 0),
          })),
          maxTests: 50,
          truncated: !complete,
        }
      : null,
    reviewQueue,
  };
  const value = runPipelineAnalysis("pipeline-report", analysis);
  if (!isRoleReport(value)) throw new Error("The quality analysis did not return a valid visual report.");
  const gate = reportRecord(reportRecord(value).gate, "quality gate");
  if (!["passed", "failed", "unknown"].includes(String(gate.status)) || typeof gate.complete !== "boolean")
    throw new Error("The quality analysis returned an invalid gate.");
  const countOrUnknown = (key: string) => (gate[key] === null ? null : reportNumber(gate[key], `gate.${key}`));
  const status = gate.status;
  if (status !== "passed" && status !== "failed" && status !== "unknown") throw new Error("The quality gate status is invalid.");
  const report: PipelineReport = {
    ...value,
    gate: {
      status,
      complete: gate.complete,
      reviews: countOrUnknown("reviews"),
      uncovered: countOrUnknown("uncovered"),
      failures: countOrUnknown("failures"),
      flaky: countOrUnknown("flaky"),
    },
  };
  const directory = path.join(variable("Build.ArtifactStagingDirectory") || process.cwd(), "StrideAIQuality");
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, "strideai-quality.json");
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  const cell = (value: unknown) =>
    String(value ?? "Unknown")
      .replace(/[\\|]/g, "\\$&")
      .replace(/\r?\n/g, " ");
  const markdown = [
    `# ${report.title}`,
    `Quality gate: **${report.gate.status}**`,
    report.summary || "",
    ...report.metrics.map((metric) => `- ${metric.label}: ${metric.value ?? "Unknown"}`),
    ...report.tables.flatMap((table) => [
      `## ${table.title}`,
      `| ${table.columns.map(cell).join(" | ")} |`,
      `| ${table.columns.map(() => "---").join(" | ")} |`,
      ...table.rows.map((row) => `| ${row.cells.map(cell).join(" | ")} |`),
    ]),
    "## Basis",
    ...report.basis.map((basis) => `- ${basis.label}: ${basis.description}`),
  ].join("\n\n");
  const summary = path.join(directory, "strideai-quality.md");
  fs.writeFileSync(summary, markdown);
  uploadSummary(summary);
  command("artifact.upload", { containerfolder: "StrideAIQuality", artifactname: "StrideAIQuality" }, file);
  setOutput("QualityGate", report.gate.status);
  setOutput("NeedsReview", String(report.gate.reviews ?? "unknown"));
  setOutput("FlakyCandidates", String(report.gate.flaky ?? "unknown"));
  const message = `Read-only quality gate: ${report.gate.status}. No tests were executed or work items changed.`;
  log(message);
  const fail = /^(true|yes|1)$/i.test(input("qualityFail"));
  return {
    result: fail && report.gate.status !== "passed" ? "Failed" : report.gate.status === "passed" ? "Succeeded" : "SucceededWithIssues",
    message,
  };
}
