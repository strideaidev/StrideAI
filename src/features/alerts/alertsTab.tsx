// Settings > Alerts: the signed-in person's StrideAI alerts, with Turn off, Remove and a form for a new one.
import * as React from "react";
import { AdoProject, AdoTeam, adoEnvironment, listBuildDefinitions, listProjectTeams } from "../../platform/ado";
import { Alert, listMyAlerts, removeAlert, setAlertEnabled } from "../../platform/ado/notifications";
import { errorText } from "../../lib/errors";
import { safeHref } from "../../lib/safeUrl";
import { addAlert, ALERT_KINDS, AlertKind } from "./alerts";
import { at } from "./text";

const KIND_LABEL = { state: "kindState", bug: "kindBug", pipeline: "kindPipeline" } as const;

export function AlertsTab({ project }: { project: AdoProject }): React.JSX.Element {
  const [alerts, setAlerts] = React.useState<Alert[]>();
  const [teams, setTeams] = React.useState<AdoTeam[]>([]);
  const [pipelines, setPipelines] = React.useState<string[]>([]);
  const [kind, setKind] = React.useState<AlertKind>("state");
  const [teamId, setTeamId] = React.useState("");
  const [state, setState] = React.useState("Blocked");
  const [priority, setPriority] = React.useState(0);
  const [pipeline, setPipeline] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const [note, setNote] = React.useState<{ ok: boolean; text: string }>();
  const id = React.useId();

  const reload = React.useCallback(async () => {
    try {
      setAlerts(await listMyAlerts(project));
    } catch (error) {
      setAlerts([]);
      setNote({ ok: false, text: at("loadFailed", { error: errorText(error) }) });
    }
  }, [project]);

  React.useEffect(() => {
    void listMyAlerts(project)
      .then(setAlerts)
      .catch((error: unknown) => {
        setAlerts([]);
        setNote({ ok: false, text: at("loadFailed", { error: errorText(error) }) });
      });
    void listProjectTeams(project)
      .then((list) => {
        setTeams(list);
        setTeamId((current) => current || list[0]?.id || "");
      })
      .catch(() => undefined);
    void listBuildDefinitions(project)
      .then((list) => {
        const names = list.map((definition) => definition.name).sort((a, b) => a.localeCompare(b));
        setPipelines(names);
        setPipeline((current) => current || names[0] || "");
      })
      .catch(() => undefined);
  }, [project]);

  const act = async (key: string, task: () => Promise<void>, done?: string) => {
    setBusy(key);
    setNote(undefined);
    try {
      await task();
      await reload();
      if (done) setNote({ ok: true, text: done });
    } catch (error) {
      setNote({ ok: false, text: at("failed", { error: errorText(error) }) });
    } finally {
      setBusy("");
    }
  };

  const create = () => {
    const team = teams.find((item) => item.id === teamId);
    return act(
      "create",
      async () => {
        if (kind === "pipeline") await addAlert(project, { kind, pipeline });
        else if (!team) throw new Error(at("team"));
        else if (kind === "state") await addAlert(project, { kind, team, state });
        else await addAlert(project, { kind, team, ...(priority ? { priority } : {}) });
      },
      at("created"),
    );
  };

  const ready = kind === "pipeline" ? !!pipeline.trim() : !!teamId && (kind !== "state" || !!state.trim());
  return (
    <section className="card alerts-tab">
      <h2>{at("featureTitle")}</h2>
      <p className="hint">{at("intro")}</p>
      {!adoEnvironment().hosted && <p className="hint">{at("serverMail")}</p>}

      <h3>{at("newAlert")}</h3>
      <div className="alerts-form">
        <label htmlFor={`${id}-kind`}>{at("when")}</label>
        <select id={`${id}-kind`} className="input" value={kind} onChange={(event) => setKind(event.target.value as AlertKind)}>
          {ALERT_KINDS.map((item) => (
            <option key={item} value={item}>
              {at(KIND_LABEL[item])}
            </option>
          ))}
        </select>
        {kind !== "pipeline" && (
          <>
            <label htmlFor={`${id}-team`}>{at("team")}</label>
            <select id={`${id}-team`} className="input" value={teamId} onChange={(event) => setTeamId(event.target.value)}>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </>
        )}
        {kind === "state" && (
          <>
            <label htmlFor={`${id}-state`}>{at("state")}</label>
            <input
              id={`${id}-state`}
              className="input"
              value={state}
              maxLength={60}
              placeholder={at("statePlaceholder")}
              onChange={(event) => setState(event.target.value)}
            />
          </>
        )}
        {kind === "bug" && (
          <>
            <label htmlFor={`${id}-priority`}>{at("priority")}</label>
            <select id={`${id}-priority`} className="input" value={priority} onChange={(event) => setPriority(Number(event.target.value))}>
              <option value={0}>{at("anyPriority")}</option>
              {[1, 2, 3, 4].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </>
        )}
        {kind === "pipeline" && (
          <>
            <label htmlFor={`${id}-pipeline`}>{at("pipeline")}</label>
            <input
              id={`${id}-pipeline`}
              className="input"
              list={`${id}-pipelines`}
              value={pipeline}
              maxLength={200}
              onChange={(event) => setPipeline(event.target.value)}
            />
            <datalist id={`${id}-pipelines`}>
              {pipelines.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </>
        )}
      </div>
      <button type="button" className="btn btn-primary btn-small" disabled={!!busy || !ready} onClick={() => void create()}>
        {busy === "create" ? at("creating") : at("create")}
      </button>
      {note && (
        <p className={note.ok ? "status ok" : "pin-error"} role={note.ok ? "status" : "alert"}>
          {note.text}
        </p>
      )}

      <h3>{at("yours")}</h3>
      {!alerts ? null : alerts.length === 0 ? (
        <p className="hint">{at("none")}</p>
      ) : (
        <ul className="alerts-list">
          {alerts.map((alert) => (
            <li key={alert.id} className={alert.enabled ? "" : "muted"}>
              <span className="grow">
                {alert.title}
                {alert.follow && <small> · {at("followed")}</small>}
                {!alert.enabled && <small> · {at("paused")}</small>}
              </span>
              {safeHref(alert.editUrl) && (
                <a href={safeHref(alert.editUrl)} target="_blank" rel="noopener noreferrer">
                  {at("edit")}
                </a>
              )}
              <button
                type="button"
                className="link-button"
                disabled={!!busy}
                onClick={() => void act(alert.id, async () => void (await setAlertEnabled(project, alert.id, !alert.enabled)))}
              >
                {alert.enabled ? at("turnOff") : at("turnOn")}
              </button>
              <button
                type="button"
                className="link-button"
                disabled={!!busy}
                onClick={() => void act(alert.id, () => removeAlert(project, alert.id))}
              >
                {at("remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default AlertsTab;
