import * as React from "react";
import {
  adoEnvironment,
  AdoProject,
  apiLevelLabel,
  canManageProjectSettings,
  getProjectInfo,
  listProjectTeams,
  listRepositories,
  listWorkItemTypes,
} from "../platform/ado";
import * as SDK from "azure-devops-extension-sdk";
import { accessAreas } from "../platform/ado/access";
import { invalidate } from "../platform/cache";
import { completeChat } from "../assistant/chatClient";
import { modelErrorLine } from "../assistant/modelErrors";
import { copyText } from "../lib/clipboard";
import { t } from "../i18n";
import { IconAlert, IconCheck, IconClose, IconCopy } from "../chat/icons";
import { errorText } from "../lib/errors";
import { describeStart, readStartTimes } from "../platform/startTimes";
import { encryptionAvailable } from "../features/sharedChats/sharedCrypto";
import { sharedStatus } from "../features/sharedChats/sharedStore";
import { checkExtensionData, hasProjectSettings, LoadedSettings, ModelOption } from "./settingsStore";

type CheckState = "ok" | "warn" | "error" | "info";

interface CheckResult {
  label: string;
  state: CheckState;
  detail: string;
}

/** A page that takes longer than this to show is marked as slow. */
const SLOW_START = 5000;

const MARKS: Record<CheckState, string> = { ok: "✓", warn: "!", error: "✗", info: "i" };

function report(results: CheckResult[]): string {
  const env = adoEnvironment();
  return [
    `StrideAI check · ${new Date().toISOString()}`,
    `Browser: ${navigator.userAgent}`,
    `Server URL reported by Azure DevOps: ${env.serviceLocation || "-"}`,
    `URL used by StrideAI: ${env.collectionUri || "-"}`,
    "",
    ...results.map((result) => `[${MARKS[result.state]}] ${result.label}: ${result.detail}`),
  ].join("\n");
}

/** Runs fresh checks of everything StrideAI depends on and shows where it breaks, for on-premises servers above all. */
export function CheckSetupCard({
  project,
  settings,
  options,
}: {
  project: AdoProject;
  settings: LoadedSettings;
  options: ModelOption[];
}): React.JSX.Element {
  const [results, setResults] = React.useState<CheckResult[]>();
  const [running, setRunning] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const run = async () => {
    setRunning(true);
    setCopied(false);
    const list: CheckResult[] = [];
    const push = (result: CheckResult) => {
      list.push(result);
      setResults([...list]);
    };
    const step = async (label: string, check: () => Promise<Omit<CheckResult, "label">>) => {
      try {
        push({ label, ...(await check()) });
      } catch (error) {
        push({ label, state: "error", detail: errorText(error) });
      }
    };

    const env = adoEnvironment();
    push({
      label: t("checkEnvironment"),
      state: "info",
      detail: env.hosted ? "Azure DevOps Services" : t("checkServer", { version: env.serverVersion || "?", api: apiLevelLabel() }),
    });
    const differs = !!env.serviceLocation && env.serviceLocation.replace(/\/?$/, "/") !== env.collectionUri.replace(/\/?$/, "/");
    push({
      label: t("checkAddress"),
      state: env.problem ? "error" : "ok",
      detail:
        env.problem || (differs ? t("checkAddressDiffers", { used: env.collectionUri, server: env.serviceLocation }) : env.collectionUri),
    });
    // How long each StrideAI page took to start the last time it opened in this browser, slowest first.
    for (const record of readStartTimes().sort((a, b) => b.total - a.total)) {
      push({
        label: t("checkStartup", { page: record.page }),
        state: record.total > SLOW_START ? "warn" : "info",
        detail: describeStart(record),
      });
    }
    // Cached project data could hide a broken connection, so the checks below read Azure DevOps directly.
    await invalidate(`${project.id}|types`);
    await invalidate(`${project.id}|repos`);
    await step(t("checkProject"), async () => ({ state: "ok", detail: (await getProjectInfo(project)).name }));
    await step(t("checkSettings"), async () =>
      (await hasProjectSettings(project))
        ? { state: "ok", detail: t("checkConnections", { count: settings.shared.connections.length }) }
        : { state: "warn", detail: t("checkSettingsMissing") },
    );
    await step(t("checkPermission"), async () => {
      const allowed = await canManageProjectSettings(project);
      if (allowed === undefined) return { state: "warn", detail: t("checkPermissionUnknown") };
      return { state: "info", detail: `${allowed ? t("checkCanManage") : t("checkCannotManage")}. ${t("managersHow")}` };
    });
    await step(t("checkPersonalData"), async () => {
      try {
        await checkExtensionData();
      } catch (error) {
        return { state: "error", detail: t("checkPersonalDataFailed", { detail: errorText(error) }) };
      }
      return { state: "ok", detail: t("checkReady") };
    });
    // Shared chats and sealed votes need WebCrypto, which browsers turn off on http:// pages (common on Azure DevOps Server).
    push({
      label: t("checkEncryption"),
      state: encryptionAvailable() ? "ok" : "warn",
      detail: encryptionAvailable() ? t("checkReady") : t("shareNeedsHttps"),
    });
    // Why someone may not see Share or chats shared with them: their keys, who can receive, and chats hidden by a changed key.
    if (encryptionAvailable())
      await step(t("checkShared"), async () => {
        const status = await sharedStatus(project.id, SDK.getUser().id);
        const counts = { people: status.people, chats: status.chats };
        const lines = [
          status.keys === "ready"
            ? t("checkSharedReady", counts)
            : status.keys === "none"
              ? t("checkSharedNoKeys", counts)
              : t("checkSharedUnpublished", counts),
          ...(status.keyChanged ? [t("checkSharedKeyChanged", { count: status.keyChanged })] : []),
        ];
        return { state: status.keys === "ready" && !status.keyChanged ? "ok" : "warn", detail: lines.join(" ") };
      });
    await step(t("checkWorkItems"), async () => ({
      state: "ok",
      detail: t("checkFound", { count: (await listWorkItemTypes(project)).length }),
    }));
    await step(t("checkRepos"), async () => ({
      state: "ok",
      detail: t("checkFound", { count: (await listRepositories(project)).length }),
    }));
    // One small read per permission area, so an administrator sees which of StrideAI's permissions work here.
    const teams = await listProjectTeams(project).catch(() => []);
    let teamId = "";
    try {
      teamId = SDK.getTeamContext().id;
    } catch {
      teamId = "";
    }
    const team = teams.find((item) => item.id === teamId) || teams[0];
    for (const area of accessAreas()) {
      const label = t("checkAccess", { area: area.area });
      try {
        await area.probe(project, team);
        push({ label, state: "ok", detail: t("checkReady") });
      } catch (error) {
        push({
          label,
          state: area.fallback ? "warn" : "error",
          detail: area.fallback ? `${errorText(error)} ${t("checkAccessFallback")}` : errorText(error),
        });
      }
    }
    if (!options.length) push({ label: t("checkModels"), state: "warn", detail: t("checkNoModels") });
    for (const option of options) {
      const label = option.label;
      if (!option.ready) {
        push({ label, state: "warn", detail: t("checkNoKey", { name: option.connection.name }) });
        continue;
      }
      await step(label, async () => {
        try {
          await completeChat(option.target, [{ role: "user", content: "Reply with OK." }]);
        } catch (error) {
          const line = modelErrorLine(error, option.connection.name, option.label);
          if (line) return { state: "error", detail: line };
          throw error;
        }
        return { state: "ok", detail: t("checkModelOk", { name: option.connection.name }) };
      });
    }
    setRunning(false);
  };

  const problems = (results || []).filter((result) => result.state === "error").length;
  const warnings = (results || []).filter((result) => result.state === "warn").length;
  const summary = problems
    ? t("checkProblems", { count: problems })
    : warnings
      ? t("checkWarnings", { count: warnings })
      : t("checkAllGood");
  return (
    <section className="card" id="check-setup">
      <h2>{t("checkSetupTitle")}</h2>
      <p className="hint">{t("checkSetupHint")}</p>
      {results && (
        <ul className="check-list">
          {results.map((result, index) => (
            <li key={index} className={`check-row ${result.state}`}>
              <span className="check-mark" aria-hidden="true">
                {result.state === "ok" ? (
                  <IconCheck size={13} />
                ) : result.state === "error" ? (
                  <IconClose size={13} />
                ) : result.state === "warn" ? (
                  <IconAlert size={13} />
                ) : (
                  "i"
                )}
              </span>
              <span className="check-label">{result.label}</span>
              <span className="check-detail">{result.detail}</span>
            </li>
          ))}
          {running && (
            <li className="check-row info">
              <span className="spinner tiny" />
              <span className="check-label">{t("runningChecks")}</span>
            </li>
          )}
        </ul>
      )}
      <div className="cache-row">
        {results && !running && (
          <span className={`status ${problems ? "error" : warnings ? "info" : "ok"}`} role="status">
            {summary}
          </span>
        )}
        <span className="spacer" />
        {results && !running && (
          <button type="button" className="btn" onClick={() => void copyText(report(results)).then(() => setCopied(true))}>
            {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
            {copied ? t("reportCopied") : t("copyReport")}
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={running}>
          {running ? t("runningChecks") : t("runChecks")}
        </button>
      </div>
    </section>
  );
}
