import * as React from "react";
import { CardActionsContext, CardModule, Dict, rows } from "../../chat/cards";
import { BarChart, LineChart, Tile, VisualCard } from "../../chat/charts";
import { getLanguage, MessageKey, t } from "../../i18n";
import { safeHref } from "../../lib/safeUrl";
import type { AlertKind, SecuritySummary, Severity } from "./security";

export const securityCards: CardModule = {
  tools: ["get_security_overview", "review_pull_request_security"],
  render: (name, data) => <SecurityToolCard name={name} data={data} />,
};

function SecurityToolCard({ name, data }: { name: string; data: Dict }): React.JSX.Element | null {
  switch (name) {
    case "get_security_overview":
      return data.bySeverity && data.byKind ? <SecurityCard data={data} /> : null;
    case "review_pull_request_security":
      return data.pullRequestId && data.bySeverity ? <PrSecurityCard data={data} /> : null;
    default:
      return null;
  }
}

const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low"];
const SEVERITY_LABEL: Record<Severity, MessageKey> = { critical: "sevCritical", high: "sevHigh", medium: "sevMedium", low: "sevLow" };
const SEVERITY_COLOR: Record<Severity, string> = { critical: "#d13438", high: "#c4410b", medium: "#e8a200", low: "#8a8886" };
const KIND_LABEL: Record<AlertKind, MessageKey> = { dependency: "secKindDependency", secret: "secKindSecret", code: "secKindCode" };
const VERDICT_CLASS: Record<string, string> = { clear: "onTrack", attention: "atRisk", critical: "offTrack" };

const number = (value: number | undefined) =>
  value === undefined ? "–" : new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: 1 }).format(value);
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString(getLanguage(), { day: "numeric", month: "short" });
const severityOf = (value: unknown): Severity => (SEVERITY_ORDER.includes(value as Severity) ? (value as Severity) : "low");

function SeverityBadge({ severity }: { severity: Severity }): React.JSX.Element {
  return <span className={`sev-badge sev-${severity}`}>{t(SEVERITY_LABEL[severity])}</span>;
}

type TopAlert = SecuritySummary["top"][number];

function location(alert: TopAlert): string {
  if (alert.pkg) return alert.pkg;
  if (alert.file) return alert.line ? `${alert.file}:${alert.line}` : alert.file;
  return "";
}

function SecurityCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const counts = data.bySeverity as Record<Severity, number>;
  const kinds = data.byKind as Record<AlertKind, number>;
  const verdict = String(data.verdict || "clear");
  const top = rows<TopAlert>(data.top);
  const repos = rows<SecuritySummary["byRepo"][number]>(data.byRepo);
  const packages = rows<SecuritySummary["packages"][number]>(data.packages);
  const trend = rows<NonNullable<SecuritySummary["trend"]>[number]>(data.trend);
  const notes = rows<string>(data.notes);
  const build = data.build as { pipeline?: string; number?: string; url?: string } | undefined;
  const open = Number(data.open) || 0;
  const oldest = data.oldestCriticalDays as number | undefined;
  const meanFix = data.meanDaysToFix as number | undefined;
  const severe = counts.critical + counts.high;
  const reasons: string[] = [];
  if (counts.critical) reasons.push(t("secReasonCritical", { count: counts.critical }));
  if (counts.high) reasons.push(t("secReasonHigh", { count: counts.high }));
  if (kinds.secret) reasons.push(t("secReasonSecrets", { count: kinds.secret }));
  if (oldest !== undefined && oldest > 30) reasons.push(t("secReasonOldest", { days: oldest }));
  if (!reasons.length) reasons.push(open ? t("secReasonOnlyLow", { count: open }) : t("secReasonNone"));
  const hint = t("secSourcePipeline", { pipeline: build?.pipeline || "", number: build?.number || "" });
  return (
    <VisualCard
      title={t("secTitle")}
      hint={hint}
      how={t("secHow")}
      image={trend.length > 0 || repos.length > 0}
      csv={() => [
        [t("secSeverity"), t("secKind"), t("secRepository"), t("csvTitle"), t("secLocation"), "CVE", t("secAge"), "URL"],
        ...top.map((alert) => [
          t(SEVERITY_LABEL[alert.severity]),
          t(KIND_LABEL[alert.kind]),
          alert.repo,
          alert.title,
          location(alert),
          alert.cve,
          alert.ageDays,
          alert.url,
        ]),
      ]}
    >
      <div className={`pi-verdict ${VERDICT_CLASS[verdict] || "atRisk"}`} role="status">
        <strong>
          {t(verdict === "critical" ? "secVerdictCritical" : verdict === "attention" ? "secVerdictAttention" : "secVerdictClear")}
        </strong>
        <ul>
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>
      <div className="tiles compact">
        <Tile label={t("secOpen")} value={number(open)} detail={t("secNewIn30", { count: Number(data.openedLast30) || 0 })} />
        <Tile label={t("sevCritical")} value={number(counts.critical)} tone={counts.critical ? "bad" : "good"} />
        <Tile label={t("sevHigh")} value={number(counts.high)} tone={counts.high ? "warning" : undefined} />
        <Tile
          label={t("secSecrets")}
          value={number(kinds.secret)}
          detail={t("secDependenciesCode", { dependencies: kinds.dependency, code: kinds.code })}
          tone={kinds.secret ? "bad" : undefined}
        />
        <Tile
          label={t("secFixed30")}
          value={number(Number(data.fixedLast30) || 0)}
          detail={meanFix !== undefined ? t("secMeanFix", { days: number(meanFix) }) : undefined}
          tone={Number(data.fixedLast30) ? "good" : undefined}
        />
        <Tile
          label={t("secOldest")}
          value={oldest !== undefined ? t("secDays", { days: oldest }) : "–"}
          detail={t("secOldestDetail")}
          tone={oldest !== undefined && oldest > 30 ? "bad" : undefined}
        />
      </div>
      {trend.length > 1 && (
        <>
          <div className="section-label">{t("secTrend")}</div>
          <LineChart
            labels={trend.map((point) => day(point.end))}
            height={200}
            format={(value) => number(value)}
            series={[
              { name: t("secOpen"), values: trend.map((point) => point.open), color: SEVERITY_COLOR.critical, area: true },
              { name: t("secOpened"), values: trend.map((point) => point.opened), color: SEVERITY_COLOR.medium, dashed: true },
              { name: t("secFixed"), values: trend.map((point) => point.fixed), color: "#339933" },
            ]}
          />
        </>
      )}
      {repos.length > 1 && (
        <>
          <div className="section-label">{t("secByRepository")}</div>
          <BarChart
            format={(value) => number(value)}
            rows={repos.slice(0, 10).map((repo) => ({
              label: repo.repo,
              value: repo.total,
              display:
                repo.critical || repo.high
                  ? t("secRepoDisplay", { total: repo.total, severe: repo.critical + repo.high })
                  : number(repo.total),
              color: SEVERITY_COLOR[repo.critical ? "critical" : repo.high ? "high" : repo.medium ? "medium" : "low"],
            }))}
          />
        </>
      )}
      {top.length > 0 && (
        <>
          <div className="section-label">{t("secFixFirst")}</div>
          <div className="safe-scroll">
            <table className="usage-table security-table">
              <thead>
                <tr>
                  <th>{t("secSeverity")}</th>
                  <th>{t("secAlert")}</th>
                  <th>{t("secRepository")}</th>
                  <th className="num">{t("secAge")}</th>
                </tr>
              </thead>
              <tbody>
                {top.map((alert) => (
                  <tr key={`${alert.repo}-${alert.key}`}>
                    <td>
                      <SeverityBadge severity={severityOf(alert.severity)} />
                    </td>
                    <td className="security-alert">
                      {safeHref(alert.url) ? (
                        <a href={safeHref(alert.url)} target="_blank" rel="noopener noreferrer">
                          {alert.title}
                        </a>
                      ) : (
                        alert.title
                      )}
                      <small>{[t(KIND_LABEL[alert.kind] || "secKindCode"), location(alert), alert.cve].filter(Boolean).join(" · ")}</small>
                    </td>
                    <td>{alert.repo}</td>
                    <td className="num">{alert.ageDays !== undefined ? t("secDays", { days: alert.ageDays }) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {packages.length > 0 && (
        <div className="security-packages">
          <span>{t("secPackages")}</span>
          {packages.map((item) => (
            <span key={item.pkg} className={`sev-chip sev-${severityOf(item.severity)}`}>
              {item.pkg}
              {item.count > 1 ? ` ×${item.count}` : ""}
            </span>
          ))}
        </div>
      )}
      {notes.length > 0 && <p className="security-note">{notes.join(" ")}</p>}
      {actions && top.length > 0 && (
        <div className="security-actions">
          {severe > 0 && (
            <button
              type="button"
              className="btn btn-small"
              onClick={() => actions.ask(t("secBugsPrompt", { count: Math.min(severe, 25) }))}
            >
              {t("secBugs", { count: Math.min(severe, 25) })}
            </button>
          )}
          <button type="button" className="btn btn-small" onClick={() => actions.ask(t("secPlanPrompt"))}>
            {t("secPlan")}
          </button>
        </div>
      )}
    </VisualCard>
  );
}

interface Finding {
  path: string;
  line: number;
  label: string;
  kind: "secret" | "risk";
  severity: Severity;
  snippet: string;
}

interface Dependency {
  file: string;
  name: string;
  version: string;
  floating: boolean;
}

function PrSecurityCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const id = Number(data.pullRequestId);
  const verdict = String(data.verdict || "clear");
  const findings = rows<Finding>(data.findings);
  const dependencies = rows<Dependency>(data.newDependencies);
  const counts = data.bySeverity as Record<Severity, number>;
  const secrets = Number(data.secrets) || 0;
  const floating = dependencies.filter((item) => item.floating).length;
  const reasons: string[] = [];
  if (secrets) reasons.push(t("prSecReasonSecrets", { count: secrets }));
  if (counts.critical + counts.high - secrets > 0) reasons.push(t("prSecReasonHigh", { count: counts.critical + counts.high - secrets }));
  if (floating) reasons.push(t("prSecReasonFloating", { count: floating }));
  if (!reasons.length)
    reasons.push(
      findings.length ? t("prSecReasonLow", { count: findings.length }) : t("prSecReasonNone", { count: Number(data.filesScanned) || 0 }),
    );
  return (
    <VisualCard
      title={t("prSecTitle", { id })}
      hint={`${String(data.title || "")} · ${String(data.repository || "")}`}
      how={t("prSecHow")}
      image={false}
      csv={() => [
        [t("secSeverity"), t("secFinding"), t("secLocation"), t("prSecSnippet")],
        ...findings.map((item) => [t(SEVERITY_LABEL[item.severity]), item.label, `${item.path}:${item.line}`, item.snippet]),
        ...dependencies.map((item) => [
          item.floating ? t("sevMedium") : t("sevLow"),
          t("prSecNewPackage"),
          item.file,
          `${item.name} ${item.version}`.trim(),
        ]),
      ]}
    >
      <div className={`pi-verdict ${VERDICT_CLASS[verdict] || "atRisk"}`} role="status">
        <strong>
          {t(verdict === "critical" ? "prSecVerdictCritical" : verdict === "attention" ? "prSecVerdictAttention" : "prSecVerdictClear")}
        </strong>
        <ul>
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>
      <div className="tiles compact">
        <Tile label={t("secSecrets")} value={number(secrets)} tone={secrets ? "bad" : "good"} />
        <Tile
          label={t("prSecRisks")}
          value={number(Number(data.risks) || 0)}
          tone={counts.high || counts.critical ? "warning" : undefined}
        />
        <Tile
          label={t("prSecPackages")}
          value={number(dependencies.length)}
          detail={floating ? t("prSecFloating", { count: floating }) : undefined}
          tone={floating ? "warning" : undefined}
        />
        <Tile
          label={t("prSecFiles")}
          value={number(Number(data.filesScanned) || 0)}
          detail={t("prSecFilesDetail", { count: Number(data.filesChanged) || 0 })}
        />
      </div>
      {findings.length > 0 && (
        <div className="safe-scroll">
          <table className="usage-table security-table">
            <thead>
              <tr>
                <th>{t("secSeverity")}</th>
                <th>{t("secFinding")}</th>
              </tr>
            </thead>
            <tbody>
              {findings.map((item, index) => (
                <tr key={`${item.path}-${item.line}-${index}`}>
                  <td>
                    <SeverityBadge severity={severityOf(item.severity)} />
                  </td>
                  <td className="security-alert">
                    {item.label}
                    <small className="security-path">
                      {item.path}:{item.line}
                    </small>
                    <code className="security-snippet">{item.snippet}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dependencies.length > 0 && (
        <>
          <div className="section-label">{t("prSecNewPackages")}</div>
          <div className="security-packages">
            {dependencies.map((item) => (
              <span key={`${item.file}-${item.name}`} className={`sev-chip ${item.floating ? "sev-medium" : "sev-low"}`} title={item.file}>
                {item.name}
                {item.version ? ` ${item.version}` : ""}
                {item.floating ? ` · ${t("prSecFloatingTag")}` : ""}
              </span>
            ))}
          </div>
        </>
      )}
      {data.notScanned ? <p className="security-note">{t("prSecNotScanned", { count: Number(data.notScanned) })}</p> : null}
      {actions && (findings.length > 0 || floating > 0) && (
        <div className="security-actions">
          <button type="button" className="btn btn-small" onClick={() => actions.ask(t("prSecCommentPrompt", { id }))}>
            {t("prSecComment")}
          </button>
          <button type="button" className="btn btn-small" onClick={() => actions.ask(t("prSecFixPrompt"))}>
            {t("prSecFix")}
          </button>
        </div>
      )}
    </VisualCard>
  );
}
