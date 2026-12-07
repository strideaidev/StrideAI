// Team dashboards (vso.dashboards_manage). StrideAI only reads dashboards, creates a dashboard and adds widgets to one.
// It never moves, changes or deletes a widget that is already there, and never deletes a dashboard: there is no such call
// in this module, and a test keeps it that way.
import { AdoProject, AdoTeam, collectionUrl, JSON_HEADERS, request } from "./core";

export interface DashboardSummary {
  id: string;
  name: string;
}

export interface WidgetPosition {
  row: number;
  column: number;
}

export interface WidgetSize {
  rowSpan: number;
  columnSpan: number;
}

export interface DashboardWidget {
  id?: string;
  name: string;
  contributionId: string;
  position: WidgetPosition;
  size: WidgetSize;
  /** The widget's own settings as Azure DevOps stores them: a JSON string, or null for none. */
  settings: string | null;
}

/** A widget to add: where it goes is worked out from what is already on the dashboard. */
export type NewWidget = Omit<DashboardWidget, "id" | "position">;

interface Dashboard extends DashboardSummary {
  eTag?: string;
  widgets?: DashboardWidget[];
}

/** Dashboards keep widgets in columns 1 to this; wider rows wrap on small screens. */
export const DASHBOARD_COLUMNS = 8;
const API = "api-version=7.1-preview.3";
const WIDGET_API = "api-version=7.1-preview.2";

function dashboardsApi(project: AdoProject, team: AdoTeam, path = ""): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.id)}/${encodeURIComponent(team.id)}/_apis/dashboard/dashboards${path}`;
}

/** The address of a dashboard in Azure DevOps, to open after adding to it. */
export function dashboardUrl(project: AdoProject, dashboardId: string): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_dashboards/dashboard/${encodeURIComponent(dashboardId)}`;
}

/** The team's dashboards in the order Azure DevOps shows them. */
export async function listTeamDashboards(project: AdoProject, team: AdoTeam): Promise<DashboardSummary[]> {
  const result = await request<{ value?: (Dashboard & { position?: number })[] }>(dashboardsApi(project, team, `?${API}`));
  return (result.value || [])
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((dashboard) => ({ id: dashboard.id, name: dashboard.name }));
}

async function getDashboard(project: AdoProject, team: AdoTeam, dashboardId: string): Promise<Dashboard> {
  return request<Dashboard>(dashboardsApi(project, team, `/${encodeURIComponent(dashboardId)}?${API}`));
}

/** Azure DevOps refuses a longer dashboard name (VS402422) or description (VS403360). */
export const DASHBOARD_NAME_MAX = 32;
export const DASHBOARD_DESCRIPTION_MAX = 128;

/** Cuts text to at most max characters, at a word break with an ellipsis when it has to cut. */
function fit(text: string, max: number): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The name and description as Azure DevOps accepts them. */
export function dashboardFields(name: string, description = ""): { name: string; description: string } {
  return { name: fit(name, DASHBOARD_NAME_MAX), description: fit(description, DASHBOARD_DESCRIPTION_MAX) };
}

export async function createDashboard(project: AdoProject, team: AdoTeam, name: string, description = ""): Promise<DashboardSummary> {
  const fields = dashboardFields(name, description);
  if (!fields.name) throw new Error("Give the dashboard a name.");
  const created = await request<Dashboard>(dashboardsApi(project, team, `?${API}`), {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(fields),
  });
  return { id: created.id, name: created.name };
}

/** The first row below everything on the dashboard (rows and columns count from 1). */
export function nextFreeRow(widgets: readonly Pick<DashboardWidget, "position" | "size">[]): number {
  return widgets.reduce((row, widget) => Math.max(row, (widget.position?.row || 1) + (widget.size?.rowSpan || 1)), 1);
}

/**
 * Places widgets left to right from a starting row, wrapping at DASHBOARD_COLUMNS, so a set of widgets lands as a tidy
 * block under what is already there.
 */
export function layoutWidgets(sizes: readonly WidgetSize[], startRow: number): WidgetPosition[] {
  const positions: WidgetPosition[] = [];
  let row = startRow;
  let column = 1;
  let rowHeight = 0;
  for (const size of sizes) {
    const span = Math.min(size.columnSpan, DASHBOARD_COLUMNS);
    if (column > 1 && column + span - 1 > DASHBOARD_COLUMNS) {
      row += rowHeight;
      column = 1;
      rowHeight = 0;
    }
    positions.push({ row, column });
    column += span;
    rowHeight = Math.max(rowHeight, size.rowSpan);
  }
  return positions;
}

/**
 * Adds widgets under everything already on the dashboard and returns how many landed. Existing widgets are left as
 * they are. Each widget is its own add request rather than a rewrite of the whole dashboard, so a change someone else
 * makes to the dashboard at the same moment is kept.
 */
export async function addWidgets(project: AdoProject, team: AdoTeam, dashboardId: string, widgets: readonly NewWidget[]): Promise<number> {
  if (!widgets.length) return 0;
  const dashboard = await getDashboard(project, team, dashboardId);
  const positions = layoutWidgets(
    widgets.map((widget) => widget.size),
    nextFreeRow(dashboard.widgets || []),
  );
  let added = 0;
  for (const [index, widget] of widgets.entries()) {
    await request(dashboardsApi(project, team, `/${encodeURIComponent(dashboardId)}/widgets?${WIDGET_API}`), {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        name: widget.name.slice(0, 100),
        contributionId: widget.contributionId,
        size: widget.size,
        position: positions[index],
        settings: widget.settings,
        settingsVersion: { major: 1, minor: 0, patch: 0 },
      }),
    });
    added++;
  }
  return added;
}
