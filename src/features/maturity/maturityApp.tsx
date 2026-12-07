// The Maturity page: pick a unit (the whole project, a team, an area path or a tag) and the deployment pipeline once,
// remembered in this browser, then measure. Measuring reads 90 days of data, so it runs when asked, not on every change.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AddToDashboardButton } from "../dashboards/dashboardButton";
import { saveFile, toCsv } from "../../lib/files";
import { ErrorNote } from "../../chat/errorNote";
import { AdoProject, AdoTeam, initializeAdo, listBuildDefinitions, listProjectTeams } from "../../platform/ado";
import { detectLanguage, loadLanguage, setLanguage, t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { loadSettings } from "../../settings/settingsStore";
import { changeSavedUnits, loadMaturity, loadSavedUnits, MaturityResult, MaturityUnit, SavedUnit } from "./loadMaturity";
import { maturityCsv, MaturityPanel } from "./maturityView";
import { mt } from "./text";
import { finishStart } from "../../platform/startTimes";

type Kind = MaturityUnit["kind"];

interface Saved {
  kind: Kind;
  value: string;
  pipeline: string;
}

const storageKey = (project: AdoProject) => `strideai:maturity:${project.id}`;

function readSaved(project: AdoProject): Saved | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(project)) || "null") as Partial<Saved> | null;
    if (!value || !["project", "team", "area", "tag"].includes(String(value.kind))) return undefined;
    return { kind: value.kind as Kind, value: String(value.value || ""), pipeline: String(value.pipeline || "") };
  } catch {
    return undefined;
  }
}

function writeSaved(project: AdoProject, saved: Saved): void {
  try {
    localStorage.setItem(storageKey(project), JSON.stringify(saved));
  } catch {
    // Private windows may block storage; the page still works, it just forgets the choice.
  }
}

export function unitOf(kind: Kind, value: string): MaturityUnit | undefined {
  const text = value.trim();
  if (kind === "project") return { kind };
  if (!text) return undefined;
  return kind === "team" ? { kind, team: text } : kind === "area" ? { kind, path: text } : { kind, tag: text };
}

export function MaturityApp(): React.JSX.Element {
  const [project, setProject] = React.useState<AdoProject>();
  const [enabled, setEnabled] = React.useState(true);
  const [dashboardsOn, setDashboardsOn] = React.useState(false);
  const [teams, setTeams] = React.useState<AdoTeam[]>([]);
  const [pipelines, setPipelines] = React.useState<string[]>([]);
  const [kind, setKind] = React.useState<Kind>("project");
  const [value, setValue] = React.useState("");
  const [pipeline, setPipeline] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [data, setData] = React.useState<MaturityResult>();
  const [error, setError] = React.useState("");
  const [savedUnits, setSavedUnits] = React.useState<SavedUnit[]>([]);

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const adoProject = await initializeAdo();
        const settings = await loadSettings(adoProject);
        const language = settings.uiLanguage || detectLanguage();
        await loadLanguage(language).catch(() => undefined);
        setLanguage(language);
        setProject(adoProject);
        setEnabled(settings.shared.features.maturity);
        setDashboardsOn(settings.shared.features.dashboards);
        const [teamList, definitions] = await Promise.all([
          listProjectTeams(adoProject).catch(() => [] as AdoTeam[]),
          listBuildDefinitions(adoProject).catch(() => []),
        ]);
        setTeams(teamList);
        void loadSavedUnits(adoProject.id).then(setSavedUnits);
        setPipelines(definitions.map((definition) => definition.name));
        const saved = readSaved(adoProject);
        if (saved) {
          setKind(saved.kind);
          setValue(saved.value);
          setPipeline(saved.pipeline);
        }
        finishStart("maturity");
        SDK.notifyLoadSucceeded();
      })
      .catch((reason: unknown) => {
        setError(errorText(reason));
        SDK.notifyLoadFailed(errorText(reason));
      });
  }, []);

  const chosen = kind === "team" ? value || teams[0]?.name || "" : value;
  const unit = unitOf(kind, chosen);
  const current: SavedUnit = { kind, value: kind === "project" ? "" : chosen.trim(), pipeline };
  const isSaved = savedUnits.some((saved) => saved.kind === current.kind && saved.value.toLowerCase() === current.value.toLowerCase());
  const unitName = (saved: SavedUnit) =>
    saved.kind === "project" ? mt("unitProject") : saved.kind === "tag" ? `#${saved.value}` : saved.value.split("\\").pop() || saved.value;
  const changeSaved = (saved: SavedUnit, add: boolean) => {
    if (!project) return;
    changeSavedUnits(project.id, saved, add)
      .then(setSavedUnits)
      .catch((reason: unknown) => setError(errorText(reason)));
  };
  const measure = async (pick?: SavedUnit) => {
    const target = pick ? unitOf(pick.kind, pick.value) : unit;
    if (!project || !target) return;
    if (pick) {
      setKind(pick.kind);
      setValue(pick.value);
      setPipeline(pick.pipeline);
    }
    const use = pick || { kind, value: chosen, pipeline };
    writeSaved(project, use);
    setBusy(true);
    setError("");
    try {
      setData(await loadMaturity(project, target, use.pipeline || undefined));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  if (!project && !error) return <p className="hint capacity-page">{t("loading")}</p>;
  return (
    <div className="capacity-page">
      <div className="boards-head">
        <div className="grow">
          <h1>{t("matTitle")}</h1>
          <p className="hint">{t("matPageHint")}</p>
        </div>
        {project && enabled && dashboardsOn && (
          <AddToDashboardButton
            project={project}
            widget={{
              kind: "maturity",
              name: t("matTitle"),
              config: {
                ...(kind === "team" && teams.find((team) => team.name === chosen)
                  ? { team: teams.find((team) => team.name === chosen)!.id }
                  : {}),
                ...(kind === "area" && chosen.trim() ? { areaPath: chosen.trim() } : {}),
                ...(kind === "tag" && chosen.trim() ? { tag: chosen.trim() } : {}),
                ...(pipeline ? { pipeline } : {}),
              },
              teamId: kind === "team" ? teams.find((team) => team.name === chosen)?.id : undefined,
            }}
          />
        )}
      </div>
      {error && <ErrorNote error={error} />}
      {!enabled ? (
        <section className="card">
          <p>{t("matOff")}</p>
        </section>
      ) : (
        <>
          {savedUnits.length > 0 && (
            <div className="boards-bar maturity-saved" aria-label={mt("savedUnits")}>
              <span className="hint">{mt("savedUnits")}</span>
              {savedUnits.map((saved) => (
                <span key={`${saved.kind}:${saved.value}`} className="maturity-chip">
                  <button
                    type="button"
                    className="link-button"
                    disabled={busy}
                    title={saved.value || mt("unitProject")}
                    onClick={() => void measure(saved)}
                  >
                    {unitName(saved)}
                  </button>
                  <button
                    type="button"
                    className="link-button"
                    aria-label={mt("removeUnit", { unit: unitName(saved) })}
                    title={mt("removeUnit", { unit: unitName(saved) })}
                    onClick={() => changeSaved(saved, false)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="boards-bar capacity-bar-controls">
            <select
              className="input capacity-select"
              value={kind}
              aria-label={mt("unitKind")}
              onChange={(event) => {
                setKind(event.target.value as Kind);
                setValue("");
              }}
            >
              <option value="project">{mt("unitProject")}</option>
              <option value="team">{mt("unitTeam")}</option>
              <option value="area">{mt("unitArea")}</option>
              <option value="tag">{mt("unitTag")}</option>
            </select>
            {kind === "team" && (
              <select
                className="input capacity-select"
                value={value || teams[0]?.name || ""}
                aria-label={mt("unitTeam")}
                onChange={(event) => setValue(event.target.value)}
              >
                {teams.map((team) => (
                  <option key={team.id} value={team.name}>
                    {team.name}
                  </option>
                ))}
              </select>
            )}
            {(kind === "area" || kind === "tag") && (
              <input
                className="input"
                value={value}
                aria-label={kind === "area" ? mt("unitArea") : mt("unitTag")}
                placeholder={kind === "area" ? mt("areaPlaceholder") : mt("tagPlaceholder")}
                onChange={(event) => setValue(event.target.value)}
              />
            )}
            <select
              className="input capacity-select"
              value={pipeline}
              aria-label={mt("pipelineLabel")}
              title={mt("pipelineLabel")}
              onChange={(event) => setPipeline(event.target.value)}
            >
              <option value="">
                {mt("pipelineLabel")}: {mt("noPipelineOption")}
              </option>
              {pipelines.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-small" disabled={busy || !unit} onClick={() => void measure()}>
              {busy ? mt("measuring") : mt("measureButton")}
            </button>
            {unit && !isSaved && (
              <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => changeSaved(current, true)}>
                {mt("saveUnit")}
              </button>
            )}
            {data && !busy && (
              <button
                type="button"
                className="btn btn-small btn-ghost"
                onClick={() => saveFile(new Blob([toCsv(maturityCsv(data))], { type: "text/csv;charset=utf-8" }), "maturity.csv")}
              >
                CSV
              </button>
            )}
          </div>
          {data && (
            <section className="card capacity-card">
              <h2>{mt("title", { unit: data.unit.label })}</h2>
              <MaturityPanel data={data} />
              <p className="hint capacity-how">{mt("how", { days: data.windowDays })}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
