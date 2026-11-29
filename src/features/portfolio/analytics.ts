import { reportId, reportList, reportNumber, reportRecord } from "../rolePacks/report";
import type { RoleReport, ReportTone } from "../rolePacks/report";

const DAY = 86_400_000;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const stamp = (value: unknown): number | null => {
  const parsed = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};
const round = (value: number) => Math.round(value * 100) / 100;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const lower = sorted[Math.floor((sorted.length - 1) / 2)];
  const upper = sorted[Math.ceil((sorted.length - 1) / 2)];
  if (lower === undefined || upper === undefined) throw new Error("Cannot calculate a median from incomplete observations.");
  return round((lower + upper) / 2);
};
const report = (kind: string, title: string): RoleReport => ({ kind, title, metrics: [], tables: [], findings: [], basis: [] });

function engineering(input: Record<string, unknown>): RoleReport {
  const result = report("engineering-metrics", "Engineering measures");
  const days = reportNumber(input.days, "Window days");
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error("Window days must be an integer between 1 and 365.");
  const start = stamp(input.since);
  const end = stamp(input.until);
  if (start === null || end === null || end <= start) throw new Error("A valid measurement window is required.");
  if (Math.abs(end - start - days * DAY) > 1) throw new Error("Window dates must match the frequency denominator.");
  const deployments = reportList(input.deployments, "deployments", 50)
    .map((row) => ({
      id: reportId(row.id),
      finished: stamp(row.finished),
      status: text(row.status),
      url: text(row.url),
      commits: reportList(row.commits, "commits", 200).map((commit) => ({ id: text(commit.id), time: stamp(commit.time) })),
    }))
    .filter((row) => row.finished !== null && row.finished >= start && row.finished <= end)
    .sort((a, b) => a.finished! - b.finished!);
  const successes = deployments.filter((row) => row.status === "succeeded");
  const failed = deployments.filter((row) => row.status === "failed");
  const lead: number[] = [];
  const observedCommits = new Set<string>();
  for (const deployment of successes) {
    for (const commit of deployment.commits) {
      if (!commit.id || commit.time === null || commit.time > deployment.finished! || observedCommits.has(commit.id)) continue;
      observedCommits.add(commit.id);
      lead.push((deployment.finished! - commit.time) / 3_600_000);
    }
  }
  const restoration: number[] = [];
  let incident: number | undefined;
  for (const deployment of deployments) {
    if (deployment.status === "failed" && incident === undefined) incident = deployment.finished!;
    if (deployment.status === "succeeded" && incident !== undefined) {
      restoration.push((deployment.finished! - incident) / 3_600_000);
      incident = undefined;
    }
  }
  const measured = successes.length + failed.length;
  result.metrics = [
    { label: "Successful deployments / day", value: measured ? round(successes.length / days) : null },
    { label: "Median change lead time (hours)", value: median(lead), detail: `${lead.length} unique commits with valid timestamps` },
    { label: "Change failure rate (%)", value: measured ? round((failed.length / measured) * 100) : null },
    { label: "Median restoration time (hours)", value: median(restoration), detail: `${restoration.length} closed failure episodes` },
  ];
  result.series = [
    {
      title: "Deployment outcomes",
      kind: "bar",
      points: [
        { label: "Succeeded", value: successes.length, tone: "good" },
        { label: "Failed", value: failed.length, tone: "critical" },
        { label: "Other", value: deployments.length - measured, tone: "neutral" },
      ],
    },
  ];
  result.tables = [
    {
      title: "Observed deployment runs",
      columns: ["Run", "Finished (UTC)", "Result", "Commit timestamps"],
      rows: deployments.map((row) => ({
        cells: [row.id, new Date(row.finished!).toISOString(), row.status, row.commits.length],
        url: row.url,
      })),
    },
  ];
  result.basis = [
    {
      label: "Deployment proxy",
      description: `Only the explicitly selected deployment pipeline is measured: ${text(input.pipeline)}. A successful build is not proof of a production deployment.`,
    },
    {
      label: "Window",
      description: `${text(input.since)} to ${text(input.until)}; at most 50 completed runs. Frequency denominator: ${days} calendar days.`,
    },
    {
      label: "Formulas",
      description:
        "Frequency = successful runs / window days. Lead time = first observed successful deployment finish minus commit timestamp. Failure rate = failed / (failed + succeeded); canceled and partially succeeded runs are not silently treated as success. Restoration = first failure in an episode to next successful deployment.",
    },
  ];
  if (incident !== undefined)
    result.findings.push({
      tone: "warning",
      text: "The last failure episode is still open; it is excluded from restoration-time statistics.",
    });
  if (!lead.length)
    result.findings.push({
      tone: "warning",
      text: "Change lead time is unknown: no dated commit was associated with an observed successful deployment.",
    });
  if (input.truncated === true) {
    result.truncated = true;
    result.findings.push({ tone: "warning", text: "The run or commit limit was reached; these measures cover only the returned sample." });
  }
  return result;
}

function outlook(input: Record<string, unknown>): RoleReport {
  const result = report("delivery-outlook", "Portfolio delivery outlook");
  const epics = reportList(input.outlooks, "outlooks", 8).map((row) => {
    const forecast = reportRecord(row.forecast, "forecast");
    const range = forecast.range ? reportRecord(forecast.range, "forecast range") : {};
    return {
      id: reportId(row.id),
      title: text(row.title),
      forecast,
      range,
      done: forecast.done === true,
      unknown: typeof forecast.error === "string" || (!forecast.done && !forecast.forecastDate),
    };
  });
  result.metrics = [
    { label: "Epics", value: epics.length },
    { label: "Complete", value: epics.filter((row) => row.done).length, tone: "good" },
    { label: "Insufficient evidence", value: epics.filter((row) => row.unknown).length, tone: "warning" },
  ];
  result.tables = [
    {
      title: "Outlook by epic",
      columns: ["Epic", "Expected finish", "Faster pace", "Slower pace", "Including scope growth", "Basis"],
      rows: epics.map((row) => ({
        id: row.id,
        cells: [
          `#${row.id} ${row.title}`,
          row.done ? "Complete" : text(row.forecast.forecastDate) || null,
          text(row.range.early) || null,
          text(row.range.late) || null,
          text(row.forecast.withScopeGrowth) || null,
          text(row.forecast.error) || `History since ${text(row.forecast.sampledFrom)}`,
        ],
        tone: row.unknown ? "warning" : row.forecast.scopeOutpacesWork ? "critical" : "neutral",
      })),
    },
  ];
  result.basis = [
    {
      label: "Forecast",
      description:
        "Uses the existing epic burnup and the most recent six weeks of observed completion pace. Early/late dates use faster/slower observed quartiles, not a calibrated probability or delivery promise. Team area paths remain visible in the underlying query.",
    },
  ];
  result.actions = epics.map((row) => ({ label: `Explain #${row.id}`, tool: "get_burnup", args: { rootId: row.id, weeks: 12 } }));
  return result;
}

function ageing(input: Record<string, unknown>): RoleReport {
  const result = report("ageing", "Ageing and cost of delay");
  const now = stamp(input.now);
  if (now === null) throw new Error("A valid observation time is required.");
  const rows = reportList(input.items, "items", 300)
    .map((row) => {
      const created = stamp(row.created);
      const changed = stamp(row.changed);
      const delay = finite(row.costOfDelay);
      return {
        id: reportId(row.id),
        title: text(row.title),
        state: text(row.state),
        team: text(row.team),
        age: created !== null && created <= now ? round((now - created) / DAY) : null,
        idle: changed !== null && changed <= now ? round((now - changed) / DAY) : null,
        delay: delay !== null && delay >= 0 ? delay : null,
      };
    })
    .sort((a, b) => (b.age ?? -1) - (a.age ?? -1));
  result.metrics = [
    { label: "Open items sampled", value: rows.length },
    { label: "Median age (days)", value: median(rows.flatMap((row) => (row.age === null ? [] : [row.age]))) },
    { label: "Unchanged for 14+ days", value: rows.filter((row) => row.idle !== null && row.idle >= 14).length, tone: "warning" },
  ];
  result.tables = [
    {
      title: "Oldest open work",
      columns: ["Item", "Area / team", "State", "Age (days)", "Unchanged (days)", "Delay score"],
      rows: rows.map((row) => ({ id: row.id, cells: [`#${row.id} ${row.title}`, row.team, row.state, row.age, row.idle, row.delay] })),
    },
  ];
  result.series = [
    {
      title: "Age distribution",
      kind: "bar",
      points: [
        { label: "< 7 days", value: rows.filter((row) => row.age !== null && row.age < 7).length },
        { label: "7–29 days", value: rows.filter((row) => row.age !== null && row.age >= 7 && row.age < 30).length },
        { label: "30+ days", value: rows.filter((row) => row.age !== null && row.age >= 30).length, tone: "warning" },
      ],
    },
  ];
  result.basis = [
    {
      label: "Age and delay",
      description:
        "Age = observed UTC time minus creation time, not time in a workflow state. Delay score comes only from the mapped time-criticality field; it is not money or an invented daily cost. Missing values remain unknown.",
    },
  ];
  return result;
}

function train(input: Record<string, unknown>, operation: string): RoleReport {
  const board = reportRecord(input.board, "program board");
  const features = reportList(board.features, "features", 200);
  const outside = board.outside === undefined ? [] : reportList(board.outside, "outside features", 100);
  const dependencies = reportList(board.dependencies, "dependencies", 5000);
  const byId = new Map([...features, ...outside].map((row) => [reportId(row.id), row]));
  const teams = [...new Set([...byId.values()].map((row) => text(row.team) || "Unmapped"))].sort();
  const matrix = teams.map((team) => ({ label: team, values: teams.map(() => 0) as (number | null)[] }));
  const risky = dependencies.filter((row) => row.health === "critical" || row.health === "atRisk");
  for (const edge of risky) {
    const from = byId.get(reportId(edge.predecessor));
    const to = byId.get(reportId(edge.successor));
    const r = teams.indexOf(text(from?.team) || "Unmapped");
    const c = teams.indexOf(text(to?.team) || "Unmapped");
    const row = matrix[r];
    if (row && c >= 0) row.values[c] = (row.values[c] ?? 0) + 1;
  }
  const result = report(
    operation,
    operation === "dependency-heatmap"
      ? "Cross-team dependency risks"
      : operation === "system-demo"
        ? "System demo digest"
        : "PI readiness",
  );
  result.matrix = { title: "At-risk dependencies: supplying team → consuming team", columns: teams, rows: matrix };
  const fields = reportList(input.fields, "feature readiness", 200);
  const fieldOf = new Map(fields.map((row) => [reportId(row.id), row]));
  const featureRows = features.map((row) => {
    const stories = reportRecord(row.stories, "feature stories");
    const mapped = fieldOf.get(reportId(row.id));
    const reasons: string[] = [];
    if (reportNumber(stories.total, "story count") === 0) reasons.push("No stories");
    if (!mapped || mapped.estimated !== true) reasons.push("Estimate missing");
    if (!mapped || !text(mapped.owner)) reasons.push("Owner missing");
    if (!text(row.team)) reasons.push("Team unmapped");
    if (typeof row.sprint !== "number" || row.sprint < 0) reasons.push("Not scheduled");
    if (risky.some((edge) => edge.successor === row.id)) reasons.push("Dependency at risk");
    return { row, stories, reasons };
  });
  const objectives = input.objectives ? reportRecord(input.objectives, "PI objectives") : {};
  const prediction = objectives.train ? reportRecord(objectives.train, "predictability") : {};
  result.metrics = [
    { label: "Features", value: features.length },
    { label: "Readiness gaps", value: featureRows.filter((row) => row.reasons.length).length, tone: "warning" },
    { label: "Risky dependencies", value: risky.length, tone: risky.length ? "critical" : "good" },
    {
      label: "PI predictability (%)",
      value: finite(prediction.predictability),
      detail: "Actual / planned committed business value; unknown when unmapped or unscored.",
    },
  ];
  result.tables = [
    {
      title: operation === "system-demo" ? "Demo evidence by feature" : "Readiness by feature",
      columns: ["Feature", "Team", "Stories done", "Stories total", "Checks / gaps"],
      rows: featureRows.map(({ row, stories, reasons }) => ({
        id: reportId(row.id),
        cells: [
          `#${row.id} ${text(row.title)}`,
          text(row.team) || "Unmapped",
          reportNumber(stories.done, "done stories"),
          reportNumber(stories.total, "story count"),
          reasons.join("; ") || "Checks satisfied",
        ],
        tone: reasons.length ? "warning" : "good",
      })),
    },
    {
      title: "Dependency evidence",
      columns: ["Predecessor", "Successor", "Assessment"],
      rows: risky.map((edge) => ({
        cells: [
          `#${reportId(edge.predecessor)}`,
          `#${reportId(edge.successor)}`,
          edge.health === "critical" ? "Critical" : edge.health === "atRisk" ? "At risk" : text(edge.health),
        ],
        tone: (edge.health === "critical" ? "critical" : "warning") as ReportTone,
      })),
    },
  ];
  result.basis = [
    {
      label: "Program board",
      description:
        "Reuses the existing PI/team area mapping and dependency rules: a prerequisite scheduled later or outside the PI is critical; same-sprint dependency is at risk. Unmapped owners, estimates and fields are gaps, never assumed complete.",
    },
    {
      label: "PI predictability",
      description:
        text(objectives.note) ||
        "Reuses get_pi_objectives with mapped planned/actual business value. Until all committed objectives are scored, this is a running indicator, not a final result.",
    },
  ];
  result.truncated = board.capped === true;
  if (result.truncated)
    result.findings.push({ tone: "warning", text: "The underlying program board was capped. Readiness is incomplete for this train." });
  if (operation === "system-demo")
    result.actions = [
      {
        label: "Draft system demo",
        prompt:
          "Create a system demo digest document from this report. Cite delivered stories and explicitly list untested or unsigned-off features; do not claim stakeholder acceptance.",
      },
    ];
  return result;
}

function qualityTrend(input: Record<string, unknown>): RoleReport {
  const result = report("quality-trend", "Quality trend");
  const snapshots = reportList(input.snapshots, "quality snapshots", 24)
    .map((row) => ({
      date: text(row.date),
      covered: reportNumber(row.covered, "covered stories"),
      total: reportNumber(row.total, "total stories"),
      escaped: finite(row.escaped),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const row of snapshots) if (stamp(row.date) === null || row.covered > row.total) throw new Error("Invalid quality snapshot.");
  result.series = [
    {
      title: "Stories with tests (%)",
      kind: "line",
      points: snapshots
        .filter((row) => row.total > 0)
        .map((row) => ({ label: row.date.slice(0, 10), value: round((row.covered / row.total) * 100) })),
    },
  ];
  result.tables = [
    {
      title: "Steward observations",
      columns: ["Date", "Covered stories", "Stories", "Escaped bugs"],
      rows: snapshots.map((row) => ({ cells: [row.date, row.covered, row.total, row.escaped] })),
    },
  ];
  result.metrics = [{ label: "Observed snapshots", value: snapshots.length }];
  result.basis = [
    {
      label: "Coverage history",
      description:
        "Counts are from stored steward artifacts, not today's links projected backwards. Per-run story cohorts can differ: these observations do not prove population-wide improvement. A linked case is coverage evidence, not proof of passing execution. Escaped bugs require an explicit escaped/production tag; an absent historical count stays unknown.",
    },
  ];
  if (snapshots.length < 2)
    result.findings.push({
      tone: "warning",
      text: "At least two steward snapshots are needed for a trend. No historical improvement is inferred.",
    });
  return result;
}

export function runPortfolioAnalysis(operation: string, input: Record<string, unknown>): RoleReport {
  switch (operation) {
    case "engineering-metrics":
      return engineering(input);
    case "delivery-outlook":
      return outlook(input);
    case "ageing":
      return ageing(input);
    case "quality-trend":
      return qualityTrend(input);
    case "pi-readiness":
    case "dependency-heatmap":
    case "system-demo":
      return train(input, operation);
    default:
      throw new Error(`Unknown portfolio analysis: ${operation}`);
  }
}
