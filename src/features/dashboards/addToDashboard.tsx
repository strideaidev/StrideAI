// The Add to dashboard panel: pick a team, one of its dashboards (or a new one) and a size, and the widget lands under
// what is already there, set up. Loaded on first use, so pages that show the button don't carry it.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import type { WidgetConfig, WidgetKind } from "../boards/widgets";
import { AdoProject, AdoTeam, failedStatus, listProjectTeams } from "../../platform/ado";
import {
  addWidgets,
  createDashboard,
  DASHBOARD_NAME_MAX,
  dashboardUrl,
  DashboardSummary,
  listTeamDashboards,
} from "../../platform/ado/dashboards";
import { errorText } from "../../lib/errors";
import { strideWidget, WIDGET_SIZES } from "./catalog";
import { dt } from "./text";

export interface WidgetRequest {
  kind: WidgetKind;
  name: string;
  config: WidgetConfig;
  /** The team the widget is about, chosen first when the person can see it. */
  teamId?: string;
}

const NEW = "__new__";

function pageTeamId(): string {
  try {
    return SDK.getTeamContext().id;
  } catch {
    return "";
  }
}

/** What a refused dashboard change means for the person, in their words. */
export function dashboardError(error: unknown): string {
  const status = failedStatus(error);
  return status === 401 || status === 403 ? dt("noRights") : dt("failed", { error: errorText(error) });
}

export function AddToDashboardPanel({
  project,
  widget,
  onClose,
}: {
  project: AdoProject;
  widget: WidgetRequest;
  onClose: () => void;
}): React.JSX.Element {
  const [teams, setTeams] = React.useState<AdoTeam[]>([]);
  const [teamId, setTeamId] = React.useState("");
  const [dashboards, setDashboards] = React.useState<DashboardSummary[]>();
  const [dashboardId, setDashboardId] = React.useState("");
  const [newName, setNewName] = React.useState("StrideAI");
  const sizes = WIDGET_SIZES[widget.kind];
  const [sizeIndex, setSizeIndex] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [done, setDone] = React.useState<{ name: string; url: string }>();
  const id = React.useId();

  React.useEffect(() => {
    let active = true;
    void listProjectTeams(project)
      .then((list) => {
        if (!active) return;
        setTeams(list);
        const wanted = [widget.teamId, pageTeamId()].find((candidate) => candidate && list.some((team) => team.id === candidate));
        setTeamId(wanted || list[0]?.id || "");
      })
      .catch((reason: unknown) => active && setError(dt("loadFailed", { error: errorText(reason) })));
    return () => {
      active = false;
    };
  }, [project, widget.teamId]);

  React.useEffect(() => {
    const team = teams.find((item) => item.id === teamId);
    if (!team) return undefined;
    let active = true;
    void listTeamDashboards(project, team)
      .then((list) => {
        if (!active) return;
        setDashboards(list);
        setDashboardId(list[0]?.id || NEW);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setDashboards([]);
        setDashboardId(NEW);
        setError(dt("loadFailed", { error: errorText(reason) }));
      });
    return () => {
      active = false;
    };
  }, [project, teams, teamId]);

  const add = async () => {
    const team = teams.find((item) => item.id === teamId);
    if (!team) return;
    setBusy(true);
    setError("");
    try {
      const target =
        dashboardId === NEW ? await createDashboard(project, team, newName) : dashboards?.find((item) => item.id === dashboardId);
      if (!target) throw new Error(dt("loadFailed", { error: "?" }));
      await addWidgets(project, team, target.id, [strideWidget(widget.kind, widget.name, widget.config, sizes[sizeIndex])]);
      setDone({ name: target.name, url: dashboardUrl(project, target.id) });
    } catch (reason) {
      setError(dashboardError(reason));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="pin-panel" role="status">
        <span>{dt("added", { dashboard: done.name })}</span>
        <a href={done.url} target="_top">
          {dt("open")}
        </a>
        <button type="button" className="link-button" onClick={onClose}>
          {dt("close")}
        </button>
      </div>
    );
  }
  const ready = !!teamId && !!dashboards && (dashboardId !== NEW || !!newName.trim());
  return (
    <div className="pin-panel dashboard-panel">
      <label htmlFor={`${id}-team`}>{dt("team")}</label>
      <select
        id={`${id}-team`}
        className="input compact-input"
        value={teamId}
        onChange={(event) => {
          setDashboards(undefined);
          setTeamId(event.target.value);
        }}
      >
        {teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-dashboard`}>{dt("dashboard")}</label>
      <select
        id={`${id}-dashboard`}
        className="input compact-input"
        value={dashboardId}
        disabled={!dashboards}
        onChange={(event) => setDashboardId(event.target.value)}
      >
        {(dashboards || []).map((dashboard) => (
          <option key={dashboard.id} value={dashboard.id}>
            {dashboard.name}
          </option>
        ))}
        <option value={NEW}>{dt("newDashboard")}</option>
      </select>
      {dashboardId === NEW && (
        <input
          className="input compact-input"
          value={newName}
          maxLength={DASHBOARD_NAME_MAX}
          aria-label={dt("newName")}
          placeholder={dt("newName")}
          onChange={(event) => setNewName(event.target.value)}
        />
      )}
      {sizes.length > 1 && (
        <>
          <label htmlFor={`${id}-size`}>{dt("size")}</label>
          <select
            id={`${id}-size`}
            className="input compact-input"
            value={sizeIndex}
            onChange={(event) => setSizeIndex(Number(event.target.value))}
          >
            {sizes.map((size, index) => (
              <option key={`${size.columnSpan}x${size.rowSpan}`} value={index}>
                {size.columnSpan} × {size.rowSpan}
              </option>
            ))}
          </select>
        </>
      )}
      <button type="button" className="btn btn-primary btn-small" disabled={busy || !ready} onClick={() => void add()}>
        {busy ? dt("adding") : dt("add")}
      </button>
      <button type="button" className="link-button" onClick={onClose}>
        {dt("cancel")}
      </button>
      {error && (
        <span className="pin-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export default AddToDashboardPanel;
