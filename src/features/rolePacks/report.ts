export type RoleFeatureId = "qa-quality" | "qa-insights" | "product-owner" | "scrum-master" | "manager" | "rte" | "pipeline-quality";
export type ReportTone = "good" | "warning" | "critical" | "neutral";

export interface ReportMetric {
  label: string;
  value: string | number | null;
  detail?: string;
  tone?: ReportTone;
}

export interface ReportAction {
  label: string;
  tool?: string;
  args?: Record<string, unknown>;
  prompt?: string;
}

export interface ReportTable {
  title: string;
  columns: string[];
  rows: { cells: (string | number | null)[]; id?: number; url?: string; tone?: ReportTone; actions?: ReportAction[] }[];
}

export interface ReportSeries {
  title: string;
  kind: "bar" | "line";
  points: { label: string; value: number; tone?: ReportTone }[];
}

export interface ReportMatrix {
  title: string;
  columns: string[];
  rows: { label: string; values: (number | null)[]; id?: number }[];
}

export interface RoleReport {
  kind: string;
  title: string;
  summary?: string;
  metrics: ReportMetric[];
  tables: ReportTable[];
  series?: ReportSeries[];
  matrix?: ReportMatrix;
  findings: { tone: ReportTone; text: string; ids?: number[] }[];
  basis: { label: string; description: string; url?: string }[];
  actions?: ReportAction[];
  truncated?: boolean;
}

export type RoleReportRunner = (
  feature: RoleFeatureId,
  operation: string,
  input: Record<string, unknown>,
  local: () => RoleReport,
) => Promise<RoleReport>;

export function reportRecord(value: unknown, name = "input"): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${name} must be an object.`);
  return value as Record<string, unknown>;
}

export function reportList(value: unknown, name: string, limit = 1000): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > limit) throw new Error(`${name} must be an array of at most ${limit} entries.`);
  return value.map((entry) => reportRecord(entry, name));
}

export function reportId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new Error("A positive work item ID is required.");
  return value;
}

export function reportNumber(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error(`${name} must be a non-negative number.`);
  return value;
}

export function isRoleReport(value: unknown): value is RoleReport {
  const record = (entry: unknown): entry is Record<string, unknown> => !!entry && typeof entry === "object" && !Array.isArray(entry);
  const text = (entry: unknown): entry is string => typeof entry === "string" && entry.length <= 20000;
  const finite = (entry: unknown): entry is number => typeof entry === "number" && Number.isFinite(entry);
  const id = (entry: unknown) => finite(entry) && Number.isSafeInteger(entry) && entry > 0;
  const scalar = (entry: unknown) => entry === null || text(entry) || finite(entry);
  const tone = (entry: unknown) => entry === "good" || entry === "warning" || entry === "critical" || entry === "neutral";
  const list = (entry: unknown, check: (item: unknown) => boolean, max = 1000): entry is unknown[] =>
    Array.isArray(entry) && entry.length <= max && entry.every(check);
  const action = (entry: unknown) =>
    record(entry) &&
    text(entry.label) &&
    (entry.tool === undefined || (text(entry.tool) && /^[a-z][a-z0-9_]{0,80}$/.test(entry.tool))) &&
    (entry.prompt === undefined || text(entry.prompt)) &&
    (!!entry.tool || !!entry.prompt) &&
    (entry.args === undefined || record(entry.args));
  const table = (entry: unknown) => {
    if (!record(entry) || !text(entry.title) || !list(entry.columns, text, 40)) return false;
    const columns = entry.columns.length;
    return list(
      entry.rows,
      (row) =>
        record(row) &&
        list(row.cells, scalar, 40) &&
        row.cells.length === columns &&
        (row.id === undefined || id(row.id)) &&
        (row.url === undefined || text(row.url)) &&
        (row.tone === undefined || tone(row.tone)) &&
        (row.actions === undefined || list(row.actions, action, 20)),
    );
  };
  const series = (entry: unknown) =>
    record(entry) &&
    text(entry.title) &&
    (entry.kind === "bar" || entry.kind === "line") &&
    list(
      entry.points,
      (point) => record(point) && text(point.label) && finite(point.value) && (point.tone === undefined || tone(point.tone)),
    );
  const matrix = (entry: unknown) => {
    if (!record(entry) || !text(entry.title) || !list(entry.columns, text, 300)) return false;
    const columns = entry.columns.length;
    return list(
      entry.rows,
      (row) =>
        record(row) &&
        text(row.label) &&
        (row.id === undefined || id(row.id)) &&
        list(row.values, (cell) => cell === null || (finite(cell) && cell >= 0), 300) &&
        row.values.length === columns,
    );
  };
  return (
    record(value) &&
    text(value.kind) &&
    text(value.title) &&
    (value.summary === undefined || text(value.summary)) &&
    list(
      value.metrics,
      (entry) =>
        record(entry) &&
        text(entry.label) &&
        scalar(entry.value) &&
        (entry.detail === undefined || text(entry.detail)) &&
        (entry.tone === undefined || tone(entry.tone)),
      40,
    ) &&
    list(value.tables, table, 30) &&
    (value.series === undefined || list(value.series, series, 20)) &&
    (value.matrix === undefined || matrix(value.matrix)) &&
    list(
      value.findings,
      (entry) => record(entry) && tone(entry.tone) && text(entry.text) && (entry.ids === undefined || list(entry.ids, id)),
    ) &&
    list(
      value.basis,
      (entry) => record(entry) && text(entry.label) && text(entry.description) && (entry.url === undefined || text(entry.url)),
      100,
    ) &&
    (value.actions === undefined || list(value.actions, action, 40)) &&
    (value.truncated === undefined || typeof value.truncated === "boolean")
  );
}
