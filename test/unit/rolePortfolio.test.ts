import { runPortfolioAnalysis } from "../../src/features/portfolio/analytics";
import { isRoleReport } from "../../src/features/rolePacks/report";

let failures = 0;
const check = (name: string, value: unknown) => {
  console.log(`${value ? "ok  " : "FAIL"} ${name}`);
  if (!value) failures++;
};
const rejects = (operation: string, input: Record<string, unknown>) => {
  try {
    runPortfolioAnalysis(operation, input);
    return false;
  } catch {
    return true;
  }
};
const engineering = {
  pipeline: "Production deploy",
  days: 3,
  since: "2026-11-01T00:00:00Z",
  until: "2026-11-04T00:00:00Z",
  deployments: [
    { id: 1, finished: "2026-11-01T12:00:00Z", status: "failed", commits: [] },
    { id: 2, finished: "2026-11-01T18:00:00Z", status: "failed", commits: [] },
    { id: 3, finished: "2026-11-02T12:00:00Z", status: "succeeded", commits: [{ id: "abc", time: "2026-11-02T06:00:00Z" }] },
    {
      id: 4,
      finished: "2026-11-03T12:00:00Z",
      status: "succeeded",
      commits: [
        { id: "abc", time: "2026-11-02T06:00:00Z" },
        { id: "def", time: "2026-11-03T10:00:00Z" },
      ],
    },
    { id: 5, finished: "2026-11-03T15:00:00Z", status: "canceled", commits: [] },
  ],
};
const measures = runPortfolioAnalysis("engineering-metrics", engineering);
check("engineering: frequency uses the explicit three-day denominator", measures.metrics[0].value === 0.67);
check("engineering: duplicate commits are measured only on their first observed successful deployment", measures.metrics[1].value === 4);
check("engineering: canceled runs are excluded from the failure-rate denominator", measures.metrics[2].value === 50);
check("engineering: repeated failed runs form one incident episode", measures.metrics[3].value === 24);
check(
  "engineering: formulas and deployment proxy assumptions are visible",
  measures.basis.some((entry) => entry.description.includes("not proof")),
);
const unknown = runPortfolioAnalysis("engineering-metrics", { ...engineering, deployments: [] });
check(
  "engineering: missing observations remain unknown, not zero-success claims",
  unknown.metrics.every((entry) => entry.value === null),
);
const open = runPortfolioAnalysis("engineering-metrics", { ...engineering, deployments: engineering.deployments.slice(0, 2) });
check(
  "engineering: an open failure episode has no fabricated restoration time",
  open.metrics[3].value === null && open.findings.some((entry) => entry.text.includes("still open")),
);
check("engineering: mismatched window denominators are rejected", rejects("engineering-metrics", { ...engineering, days: 1 }));
check("engineering: invalid windows fail explicitly", rejects("engineering-metrics", { ...engineering, until: engineering.since }));

const ageing = runPortfolioAnalysis("ageing", {
  now: "2026-11-19T00:00:00Z",
  items: [
    { id: 1, title: "Known", created: "2026-11-01T00:00:00Z", changed: "2026-11-01T00:00:00Z", costOfDelay: 3 },
    { id: 2, title: "Unknown", created: "invalid", changed: "2027-01-01T00:00:00Z" },
  ],
});
check(
  "ageing: malformed or future dates remain unknown",
  ageing.tables[0].rows[1].cells[3] === null && ageing.tables[0].rows[1].cells[4] === null,
);
check(
  "ageing: delay scores are not fabricated currency",
  ageing.tables[0].rows[0].cells[5] === 3 && ageing.basis[0].description.includes("not money"),
);
const trend = runPortfolioAnalysis("quality-trend", {
  snapshots: [
    { date: "2026-11-01", covered: 0, total: 0 },
    { date: "2026-11-02", covered: 2, total: 4 },
  ],
});
check(
  "quality trend: zero-denominator snapshots are not charted as zero coverage",
  trend.series?.[0].points.length === 1 && trend.series[0].points[0].value === 50,
);
check(
  "quality trend: absent historical escaped-bug counts stay unknown",
  trend.tables[0].rows.every((row) => row.cells[3] === null),
);
check("quality trend: changing-cohort limitation is disclosed", trend.basis[0].description.includes("cohorts can differ"));
check(
  "quality trend: impossible coverage counts are rejected",
  rejects("quality-trend", { snapshots: [{ date: "2026-11-01", covered: 3, total: 2 }] }),
);
const trainInput = {
  board: {
    features: [
      { id: 10, title: "A", team: "Alpha", sprint: 0, stories: { total: 1, done: 1 } },
      { id: 20, title: "B", team: "Beta", sprint: 1, stories: { total: 2, done: 0 } },
    ],
    dependencies: [{ predecessor: 10, successor: 20, health: "atRisk" }],
  },
  fields: [
    { id: 10, estimated: true, owner: "Ada" },
    { id: 20, estimated: true, owner: "Ben" },
  ],
  objectives: { train: { predictability: null } },
};
const train = runPortfolioAnalysis("dependency-heatmap", trainInput);
check(
  "RTE: the heatmap preserves supplying-to-consuming direction",
  train.matrix?.rows[0].values[1] === 1 && train.matrix.rows[1].values[0] === 0,
);
check("RTE: an at-risk prerequisite prevents a green readiness row", train.tables[0].rows[1].tone === "warning");
check("RTE: unscored predictability is unknown", train.metrics[3].value === null);
const noMapping = runPortfolioAnalysis("pi-readiness", { ...trainInput, fields: [] });
check(
  "RTE: unmapped ownership and estimates are explicit gaps",
  noMapping.tables[0].rows.every(
    (row) => String(row.cells[4]).includes("Owner missing") && String(row.cells[4]).includes("Estimate missing"),
  ),
);
check(
  "portfolio: every analysis produces a renderable visual report",
  [measures, unknown, open, ageing, trend, train, noMapping].every(isRoleReport),
);
check("portfolio: unknown operations do not return empty success", rejects("constructor", {}));
if (failures) process.exitCode = 1;
