import {
  AdoProject,
  createWorkItem,
  downloadBuildArtifact,
  getLatestPullRequestIteration,
  getPullRequest,
  getPullRequestChanges,
  getWorkItemsMany,
  getWorkItemTypeFields,
  listBuildArtifacts,
  listBuilds,
  listRepositories,
  listWorkItemTypes,
  pullRequestUrl,
  queryIds,
  readRepositoryFile,
  workItemUrl,
  buildUrl,
} from "../../platform/ado";
import { AgentContext, optionalString, requireId, resolvePipeline, ToolArgs, ToolModule } from "../../assistant/toolkit";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import { mapLimit } from "../../lib/async";
import { localToday } from "../../lib/dates";
import { errorText } from "../../lib/errors";
import {
  addedLines,
  ALERT_KINDS,
  AlertKind,
  ALERTS_ARTIFACT,
  ALERTS_FILE,
  bugDescription,
  bugMarker,
  bugTitle,
  floatingVersion,
  maskSecrets,
  newDependencies,
  NewDependency,
  parseSarif,
  readAlertsDocument,
  readSecurityBugs,
  scanAddedLines,
  ScanFinding,
  scannablePath,
  SECURITY_TAG,
  SecurityAlert,
  SecurityBugDraft,
  SEVERITIES,
  Severity,
  SEVERITY_VALUES,
  summarizeAlerts,
} from "./security";
import { text, unzip } from "../../lib/zip";

const MAX_BUILDS = 15;
const MAX_ARTIFACT_BYTES = 25 * 1024 * 1024;
const MAX_PR_FILES = 60;
const MAX_FINDINGS = 60;
const SARIF_ARTIFACT = /codeanalysislogs|sarif|security|codeql|scan/i;

const SECURITY_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_security_overview",
    `Security radar: open vulnerable dependencies, exposed secrets, and code scanning alerts by severity, repository, and type, with a weekly trend, the alerts to fix first, and the packages behind them. Reads the newest pipeline run that published security results: the ${ALERTS_ARTIFACT} artifact of the StrideAI security and backlog checks task (which includes GitHub Advanced Security alerts) or SARIF files, such as Microsoft Security DevOps' CodeAnalysisLogs artifact. Works on Azure DevOps Services and Server. Never invent alerts.`,
    {
      repositories: { type: "array", items: { type: "string" }, description: "Repository names. Defaults to every repository." },
      pipeline: {
        type: "string",
        description: "Pipeline whose latest run published security results. Defaults to the most recent run that has them.",
      },
      minSeverity: { type: "string", enum: SEVERITIES, description: "Leave out alerts below this severity." },
      kinds: { type: "array", items: { type: "string", enum: ALERT_KINDS }, description: "Only these types: dependency, secret, code." },
      top: { type: "integer", description: "How many alerts to list first, up to 50. Default 15." },
    },
  ),
  defineTool(
    "review_pull_request_security",
    "Checks the lines a pull request adds for exposed secrets (keys, tokens, passwords, private keys), risky code (SQL built from strings, eval, HTML from code, shell commands, TLS checks turned off, weak hashes, open CORS, plain HTTP), and new or floating package versions. Uses fixed patterns, not a model; secrets are masked in the results.",
    {
      id: { type: "integer", description: "Pull request ID." },
    },
    ["id"],
  ),
  defineTool(
    "create_security_bugs",
    `Create one bug per security alert from get_security_overview, tagged '${SECURITY_TAG}', with the severity, location, advisory, and a suggested fix. Alerts that already have a bug are skipped. The user must approve it.`,
    {
      alerts: {
        type: "array",
        description: "Up to 25 alerts copied from get_security_overview's top list.",
        items: {
          type: "object",
          properties: {
            repository: { type: "string" },
            key: { type: "string", description: "The alert's key from get_security_overview." },
            title: { type: "string" },
            severity: { type: "string", enum: SEVERITIES },
            kind: { type: "string", enum: ALERT_KINDS },
            package: { type: "string" },
            cve: { type: "string" },
            file: { type: "string" },
            line: { type: "integer" },
            fix: { type: "string", description: "A short suggested fix, such as the version to upgrade to." },
          },
          required: ["repository", "key", "title", "severity", "kind"],
          additionalProperties: false,
        },
      },
      areaPath: { type: "string", description: "Area path for the bugs. Defaults to the project's." },
      iterationPath: { type: "string", description: "Iteration path for the bugs." },
    },
    ["alerts"],
  ),
];

export const securityTools: ToolModule = {
  tools: SECURITY_TOOLS,
  writeTools: { create_security_bugs: "workItemsCreated" },
  label: securityToolLabel,
  run: runSecurityTool,
};

function securityToolLabel(name: string, args: ToolArgs): string | undefined {
  switch (name) {
    case "get_security_overview":
      return t("toolSecurityOverview");
    case "review_pull_request_security":
      return t("toolPrSecurity", { id: String(args.id ?? "") });
    case "create_security_bugs":
      return t("toolSecurityBugs", { count: Array.isArray(args.alerts) ? args.alerts.length : 0 });
    default:
      return undefined;
  }
}

async function runSecurityTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case "get_security_overview":
      return securityOverview(ctx, args);
    case "review_pull_request_security":
      return pullRequestSecurity(ctx, args);
    case "create_security_bugs":
      return createSecurityBugs(ctx, args);
    default:
      return undefined;
  }
}

/** The bugs an approval would create, for the approval card; throws when the arguments can't be used. */
export function plannedSecurityBugs(args: ToolArgs): (SecurityBugDraft & { bugTitle: string })[] {
  return readSecurityBugs(args).map((draft) => ({ ...draft, bugTitle: bugTitle(draft) }));
}

/** The project's web address, ending with a slash. */
function projectWebUrl(project: AdoProject): string {
  return workItemUrl(project, 1).replace(/_workitems\/edit\/1$/, "");
}

function alertUrl(project: AdoProject, repo: string, id: number | string): string {
  return `${projectWebUrl(project)}_git/${encodeURIComponent(repo)}/alerts/${id}`;
}

const RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

interface PipelineResults {
  alerts: SecurityAlert[];
  build: { id: number; number?: string; pipeline?: string; repository?: string; finished?: string; url: string };
}

/** The newest completed run whose artifacts include security results (the checks task's alerts or SARIF files), and its findings. */
async function pipelineResults(ctx: AgentContext, pipeline?: string): Promise<PipelineResults | undefined> {
  const { project } = ctx;
  const definitionIds = pipeline ? [(await resolvePipeline(project, pipeline)).id] : undefined;
  const builds = (await listBuilds(project, { definitionIds, top: 40 }))
    .filter((build) => build.status === "completed")
    .slice(0, MAX_BUILDS);
  for (const build of builds) {
    const artifacts = (await listBuildArtifacts(project, build.id).catch(() => []))
      .filter((artifact) => SARIF_ARTIFACT.test(artifact.name))
      .slice(0, 3);
    if (!artifacts.length) continue;
    const repo = build.repository?.name || build.definition?.name || "";
    const alerts: SecurityAlert[] = [];
    let read = 0;
    for (const artifact of artifacts) {
      const archive = await downloadBuildArtifact(project, artifact, MAX_ARTIFACT_BYTES).catch(() => undefined);
      if (!archive) continue;
      const entries = await unzip(archive).catch(() => undefined);
      for (const [path, data] of entries || []) {
        const alertsFile = path.split("/").pop() === ALERTS_FILE;
        if (!alertsFile && !/\.sarif(?:\.json)?$/i.test(path)) continue;
        try {
          const parsed = JSON.parse(text(data)) as unknown;
          alerts.push(...(alertsFile ? readAlertsDocument(parsed) : parseSarif(parsed, repo)));
          read++;
        } catch {
          // A file that isn't valid SARIF is skipped.
        }
      }
    }
    if (!read) continue;
    const unique = [...new Map(alerts.map((alert) => [`${alert.repo}|${alert.key}`, alert])).values()];
    return {
      alerts: unique,
      build: {
        id: build.id,
        number: build.buildNumber,
        pipeline: build.definition?.name,
        repository: build.repository?.name,
        finished: build.finishTime,
        url: buildUrl(project, build),
      },
    };
  }
  return undefined;
}

async function securityOverview(ctx: AgentContext, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  const repos = (await listRepositories(project)).filter((repo) => !repo.isDisabled);
  const wanted = (Array.isArray(args.repositories) ? args.repositories : [])
    .map((value) => String(value).trim().toLowerCase())
    .filter(Boolean);
  const chosen = repos.filter((repo) => wanted.includes(repo.name.toLowerCase()) || wanted.includes(repo.id.toLowerCase()));
  if (wanted.length && !chosen.length)
    return { error: `No repository matches ${wanted.join(", ")}. Available: ${repos.map((repo) => repo.name).join(", ") || "none"}.` };

  const results = await pipelineResults(ctx, optionalString(args.pipeline));
  if (!results) {
    return {
      error: `No security results found. Add the StrideAI security and backlog checks task to a pipeline: it publishes the ${ALERTS_ARTIFACT} artifact with GitHub Advanced Security alerts and SARIF results. Or publish SARIF results from a pipeline, for example with the Microsoft Security DevOps task's CodeAnalysisLogs artifact.`,
    };
  }
  const names = new Set(chosen.map((repo) => repo.name.toLowerCase()));
  const alerts = wanted.length ? results.alerts.filter((alert) => names.has(alert.repo.toLowerCase())) : results.alerts;

  const minimum = SEVERITIES.includes(args.minSeverity as Severity) ? (args.minSeverity as Severity) : undefined;
  const kinds = (Array.isArray(args.kinds) ? args.kinds : []).filter((kind): kind is AlertKind => ALERT_KINDS.includes(kind as AlertKind));
  const filtered = alerts.filter(
    (alert) => (!minimum || RANK[alert.severity] <= RANK[minimum]) && (!kinds.length || kinds.includes(alert.kind)),
  );
  const top = Math.max(1, Math.min(Number(args.top) || 15, 50));
  const summary = summarizeAlerts(filtered, localToday(), { top });
  return {
    source: "pipeline",
    repositories: [...new Set(alerts.map((alert) => alert.repo))],
    build: results.build,
    ...(minimum || kinds.length ? { filters: { ...(minimum ? { minSeverity: minimum } : {}), ...(kinds.length ? { kinds } : {}) } } : {}),
    total: filtered.length,
    ...summary,
    top: summary.top.map((alert) => ({ ...alert, title: maskSecrets(alert.title) })),
    bugsHint:
      "To file bugs, pass alerts from top to create_security_bugs with repository (repo), key, title, severity, kind, package (pkg), cve, file, and line.",
  };
}

async function pullRequestSecurity(ctx: AgentContext, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  const pr = await getPullRequest(project, requireId(args.id));
  const iteration = await getLatestPullRequestIteration(project, pr);
  const changes = (await getPullRequestChanges(project, pr, iteration.id)).filter(
    (change) => !/delete/i.test(change.changeType) && !change.path.endsWith("/"),
  );
  const candidates = changes.filter((change) => scannablePath(change.path));
  const files = candidates.slice(0, MAX_PR_FILES);
  const empty = { content: "", isBinary: false };
  const read = (path: string, commit?: string) =>
    commit ? readRepositoryFile(project, pr.repository.id, path, commit).catch(() => empty) : Promise.resolve(empty);
  const findings: ScanFinding[] = [];
  const dependencies: NewDependency[] = [];
  let scanned = 0;
  await mapLimit(files, 4, async (change) => {
    const [before, after] = await Promise.all([
      /add/i.test(change.changeType) ? Promise.resolve(empty) : read(change.originalPath || change.path, iteration.baseCommit),
      read(change.path, iteration.sourceCommit),
    ]);
    if (after.isBinary || before.isBinary || !after.content) return;
    scanned++;
    const added = addedLines(before.content, after.content);
    findings.push(...scanAddedLines(change.path, added));
    dependencies.push(...newDependencies(change.path, added));
  });
  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.path.localeCompare(b.path) || a.line - b.line);
  const secrets = findings.filter((finding) => finding.kind === "secret").length;
  const bySeverity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  findings.forEach((finding) => {
    bySeverity[finding.severity]++;
  });
  const floating = dependencies.filter((dependency) => floatingVersion(dependency.version)).length;
  return {
    pullRequestId: pr.pullRequestId,
    title: pr.title,
    repository: pr.repository.name,
    url: pullRequestUrl(project, pr),
    verdict: secrets || bySeverity.critical ? "critical" : bySeverity.high || bySeverity.medium || floating ? "attention" : "clear",
    filesChanged: changes.length,
    filesScanned: scanned,
    ...(candidates.length > files.length ? { notScanned: candidates.length - files.length } : {}),
    secrets,
    risks: findings.length - secrets,
    bySeverity,
    findings: findings.slice(0, MAX_FINDINGS),
    newDependencies: dependencies.slice(0, 30).map((dependency) => ({ ...dependency, floating: floatingVersion(dependency.version) })),
    note: "Fixed patterns on the added lines, not a model; secrets are masked. Check each finding before acting on it.",
  };
}

async function createSecurityBugs(ctx: AgentContext, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  const drafts = readSecurityBugs(args);
  const types = await listWorkItemTypes(project);
  const type = ["Bug", "Issue", "Task"].find((name) => types.some((item) => item.name === name && !item.isDisabled));
  if (!type) return { error: "This project has no Bug, Issue, or Task work item type to file security findings as." };
  const fields = new Set((await getWorkItemTypeFields(project, type)).map((field) => field.referenceName));
  const ids = await queryIds(
    project,
    `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.Tags] CONTAINS '${SECURITY_TAG}' AND [System.State] <> 'Removed'`,
    2000,
  );
  const existing = ids.length ? await getWorkItemsMany(project, ids, ["System.Id", "System.Title"]) : [];
  const areaPath = optionalString(args.areaPath);
  const iterationPath = optionalString(args.iterationPath);
  const created: { id: number; title: string; url: string; severity: Severity }[] = [];
  const skipped: { repository: string; key: string; existingId: number }[] = [];
  const failed: { title: string; error: string }[] = [];
  for (const draft of drafts) {
    const marker = bugMarker(draft.repo, draft.key);
    const found = existing.find((item) => String(item.fields["System.Title"] || "").includes(marker));
    if (found) {
      skipped.push({ repository: draft.repo, key: draft.key, existingId: found.id });
      continue;
    }
    const title = bugTitle(draft);
    const description = bugDescription(draft, /^\d+$/.test(draft.key) ? alertUrl(project, draft.repo, draft.key) : undefined);
    const values: Record<string, unknown> = {
      "System.Title": title,
      "System.Tags": `${SECURITY_TAG}; Security`,
      [fields.has("Microsoft.VSTS.TCM.ReproSteps") ? "Microsoft.VSTS.TCM.ReproSteps" : "System.Description"]: description,
      ...(fields.has("Microsoft.VSTS.Common.Severity") ? { "Microsoft.VSTS.Common.Severity": SEVERITY_VALUES[draft.severity] } : {}),
      ...(fields.has("Microsoft.VSTS.Common.Priority") ? { "Microsoft.VSTS.Common.Priority": RANK[draft.severity] + 1 } : {}),
      ...(areaPath ? { "System.AreaPath": areaPath } : {}),
      ...(iterationPath ? { "System.IterationPath": iterationPath } : {}),
    };
    try {
      const item = await createWorkItem(project, { type, fields: values });
      created.push({ id: item.id, title, url: workItemUrl(project, item.id), severity: draft.severity });
    } catch (error) {
      failed.push({ title, error: errorText(error).slice(0, 300) });
    }
  }
  return {
    ok: !failed.length,
    type,
    created,
    ...(skipped.length ? { skipped } : {}),
    ...(failed.length ? { failed, ...(created.length ? {} : { error: `No bugs were created: ${failed[0].error}` }) } : {}),
  };
}
