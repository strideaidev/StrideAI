import * as React from "react";
import { WRITE_TOOLS } from "../../assistant/agent";
import { Card, CardActionsContext, ExternalLink, LinksContext } from "../../chat/cards";
import { IconChart } from "../../chat/icons";
import { t } from "../../i18n";
import type { ReportAction, ReportSeries, ReportTable, RoleReport } from "./report";

function Series({ series }: { series: ReportSeries }): React.JSX.Element {
  const points = series.points.filter((point) => Number.isFinite(point.value));
  const low = Math.min(0, ...points.map((point) => point.value));
  const high = Math.max(0, ...points.map((point) => point.value));
  const scale = (value: number) => 20 + ((high - value) / (high - low || 1)) * 150;
  const baseline = scale(0);
  const width = 620;
  const step = points.length > 1 ? 540 / (points.length - 1) : 0;
  return (
    <figure className="role-series">
      <figcaption>{series.title}</figcaption>
      <svg viewBox={`0 0 ${width} 220`} role="img" aria-label={series.title}>
        <line x1="40" y1={baseline} x2="600" y2={baseline} stroke="currentColor" opacity=".3" />
        {series.kind === "line" && (
          <polyline
            fill="none"
            stroke="var(--ai-accent, #1f8a73)"
            strokeWidth="3"
            points={points.map((point, index) => `${40 + step * index},${scale(point.value)}`).join(" ")}
          />
        )}
        {points.map((point, index) => {
          const x = series.kind === "line" ? 40 + step * index : 40 + (index * 560) / Math.max(1, points.length);
          const barWidth = Math.max(2, 560 / Math.max(1, points.length) - 10);
          const y = scale(point.value);
          return (
            <g key={`${point.label}-${index}`}>
              {series.kind === "line" ? (
                <circle cx={x} cy={y} r="4" fill="var(--ai-accent, #1f8a73)">
                  <title>{`${point.label}: ${point.value}`}</title>
                </circle>
              ) : (
                <rect
                  x={x}
                  y={Math.min(y, baseline)}
                  width={barWidth}
                  height={Math.max(1, Math.abs(baseline - y))}
                  rx="3"
                  fill={point.tone === "critical" ? "#c4314b" : point.tone === "warning" ? "#c18400" : "#1f8a73"}
                >
                  <title>{`${point.label}: ${point.value}`}</title>
                </rect>
              )}
              {(points.length <= 12 || index % Math.ceil(points.length / 8) === 0) && (
                <text x={x + (series.kind === "bar" ? barWidth / 2 : 0)} y="193" textAnchor="middle" fill="currentColor" fontSize="10">
                  {point.label.slice(0, points.length <= 4 ? 22 : points.length <= 8 ? 14 : 9)}
                </text>
              )}
              {points.length <= 12 && (
                <text
                  x={x + (series.kind === "bar" ? barWidth / 2 : 0)}
                  y={Math.max(15, y - 7)}
                  textAnchor="middle"
                  fill="currentColor"
                  fontSize="11"
                >
                  {point.value}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <details>
        <summary>{t("rolesEvidence")}</summary>
        <ul>
          {points.map((point, index) => (
            <li key={index}>
              {point.label}: {point.value}
            </li>
          ))}
        </ul>
      </details>
    </figure>
  );
}

function DataTable({
  table,
  onAction,
  canAct,
}: {
  table: ReportTable;
  onAction: (action: ReportAction) => void;
  canAct: (action: ReportAction) => boolean;
}): React.JSX.Element {
  const [page, setPage] = React.useState(0);
  const links = React.useContext(LinksContext);
  const pages = Math.ceil(table.rows.length / 25);
  const currentPage = Math.min(page, Math.max(0, pages - 1));
  return (
    <section className="role-table-section">
      <h3>{table.title}</h3>
      <div className="role-table-scroll">
        <table className="role-data-table">
          <thead>
            <tr>
              {table.columns.map((column, index) => (
                <th key={index} scope="col">
                  {column}
                </th>
              ))}
              <th scope="col">{t("rolesActions")}</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.slice(currentPage * 25, (currentPage + 1) * 25).map((row, index) => (
              <tr key={`${row.id ?? index}-${index}`} className={`role-tone-${row.tone ?? "neutral"}`}>
                {row.cells.map((cell, cellIndex) => (
                  <td key={cellIndex}>
                    {cellIndex === 0 && (row.url || (row.id && links)) ? (
                      <ExternalLink href={row.url || (row.id ? links?.workItemUrl(row.id) : undefined)}>
                        {cell ?? t("rolesUnknown")}
                      </ExternalLink>
                    ) : (
                      (cell ?? t("rolesUnknown"))
                    )}
                  </td>
                ))}
                <td>
                  {row.actions?.map((action, actionIndex) => (
                    <button
                      className="btn btn-small"
                      type="button"
                      key={actionIndex}
                      disabled={!canAct(action)}
                      onClick={() => onAction(action)}
                    >
                      {action.label}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!table.rows.length && <p className="hint">{t("rolesNoData")}</p>}
      {pages > 1 && (
        <div className="role-pagination">
          <button
            type="button"
            className="btn"
            aria-label={t("cardPrevious")}
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            &lsaquo;
          </button>
          <span>
            {currentPage + 1} / {pages}
          </span>
          <button
            type="button"
            className="btn"
            aria-label={t("cardNext")}
            disabled={currentPage + 1 >= pages}
            onClick={() => setPage(currentPage + 1)}
          >
            &rsaquo;
          </button>
        </div>
      )}
    </section>
  );
}

export function RoleReportView({
  report,
  onAction,
  canAction,
  collapsed = false,
}: {
  report: RoleReport;
  onAction?: (action: ReportAction) => void;
  canAction?: (action: ReportAction) => boolean;
  collapsed?: boolean;
}): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const canAct = (action: ReportAction): boolean =>
    (canAction?.(action) ?? true) &&
    (!!onAction ||
      (action.prompt ? !!actions?.ask : !!action.tool && (WRITE_TOOLS.has(action.tool) ? !!actions?.propose : !!actions?.ask)));
  const perform = (action: ReportAction) => {
    if (onAction) onAction(action);
    else if (action.prompt) actions?.ask(action.prompt);
    else if (action.tool && WRITE_TOOLS.has(action.tool)) actions?.propose?.(action.tool, action.args ?? {});
    else if (action.tool) actions?.ask(`Show ${action.label} using ${action.tool} with ${JSON.stringify(action.args ?? {})}.`);
  };
  const maximum =
    report.matrix?.rows.reduce((max, row) => row.values.reduce<number>((value, cell) => Math.max(value, cell ?? 0), max), 1) ?? 1;
  return (
    <Card icon={<IconChart size={18} />} title={report.title} collapsed={collapsed}>
      {report.summary && <p>{report.summary}</p>}
      <div className="role-metrics">
        {report.metrics.map((metric, index) => (
          <div key={index} className={`role-metric role-tone-${metric.tone ?? "neutral"}`}>
            <span>{metric.label}</span>
            <strong>{metric.value ?? t("rolesUnknown")}</strong>
            {metric.detail && <small>{metric.detail}</small>}
          </div>
        ))}
      </div>
      {!!report.findings.length && (
        <ul className="role-findings">
          {report.findings.map((finding, index) => (
            <li key={index} className={`role-tone-${finding.tone}`}>
              {finding.text}
            </li>
          ))}
        </ul>
      )}
      {!!report.series?.length && (
        <div className="role-charts">
          {report.series.map((series, index) => (
            <Series key={index} series={series} />
          ))}
        </div>
      )}
      {report.matrix && (
        <section>
          <h3>{report.matrix.title}</h3>
          <div className="role-table-scroll">
            <table className="role-data-table role-matrix">
              <thead>
                <tr>
                  <th scope="col" />
                  {report.matrix.columns.map((column, index) => (
                    <th key={index} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.matrix.rows.map((row, index) => (
                  <tr key={index}>
                    <th scope="row">{row.label}</th>
                    {row.values.map((value, cell) => (
                      <td
                        key={cell}
                        style={
                          typeof value === "number" ? { backgroundColor: `rgba(31,138,115,${0.08 + (0.62 * value) / maximum})` } : undefined
                        }
                      >
                        {value ?? t("rolesUnknown")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {report.tables.map((table, index) => (
        <DataTable key={`${report.kind}-${index}`} table={table} onAction={perform} canAct={canAct} />
      ))}
      {!!report.actions?.length && (
        <div className="role-actions">
          {report.actions.map((action, index) => (
            <button type="button" className="btn" key={index} disabled={!canAct(action)} onClick={() => perform(action)}>
              {action.label}
            </button>
          ))}
        </div>
      )}
      {report.truncated && (
        <p className="info-note" role="status">
          {t("rolesTruncated")}
        </p>
      )}
      <details className="role-basis">
        <summary>{t("rolesEvidence")}</summary>
        {report.basis.map((basis, index) => (
          <div key={index}>
            <strong>{basis.label}</strong>
            <p>{basis.description}</p>
            {basis.url && <ExternalLink href={basis.url}>{basis.url}</ExternalLink>}
          </div>
        ))}
      </details>
    </Card>
  );
}
