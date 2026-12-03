// What the model sees of this feature (tool definitions, labels, which tools change Azure DevOps) loads with the page;
// the code that runs the tools loads the first time one runs.
import { ToolArgs } from "../../assistant/toolkit";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import { ALERT_KINDS, ALERTS_ARTIFACT, bugTitle, readSecurityBugs, SECURITY_TAG, SecurityBugDraft, SEVERITIES } from "./security";
import type { ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";
export const MAX_BUILDS = 15;
export const MAX_ARTIFACT_BYTES = 25 * 1024 * 1024;
export const MAX_PR_FILES = 60;
export const MAX_FINDINGS = 60;
export const SARIF_ARTIFACT = /codeanalysislogs|sarif|security|codeql|scan/i;

export const SECURITY_TOOLS: ToolDefinition[] = [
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

export function securityToolLabel(name: string, args: ToolArgs): string | undefined {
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
/** The bugs an approval would create, for the approval card; throws when the arguments can't be used. */
export function plannedSecurityBugs(args: ToolArgs): (SecurityBugDraft & { bugTitle: string })[] {
  return readSecurityBugs(args).map((draft) => ({ ...draft, bugTitle: bugTitle(draft) }));
}

export const securityTools: ToolModule = lazyToolModule(
  { tools: SECURITY_TOOLS, writeTools: { create_security_bugs: "workItemsCreated" }, label: securityToolLabel },
  async () => (await import(/* webpackChunkName: "security-tools" */ "./toolsSecurity")).securityTools,
);
