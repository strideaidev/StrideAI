// The Capacity page: several teams' sprint capacity in one place for managers. Pick teams once (remembered in this
// browser), choose each team's current sprint or the sprint on a date, and read it by team, person or Activity.
import * as React from "react";
import { ErrorNote } from "../../chat/errorNote";
import * as SDK from "azure-devops-extension-sdk";
import { AddToDashboardButton } from "../dashboards/dashboardButton";
import { AdoProject, AdoTeam, initializeAdo, listMyTeams, listProjectTeams } from "../../platform/ado";
import { detectLanguage, loadLanguage, setLanguage, t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { localToday } from "../../lib/dates";
import { loadSettings } from "../../settings/settingsStore";
import { CapacityPanel } from "./capacityView";
import { CapacityOverview, loadCapacityOverview, MAX_TEAMS, SprintChoice } from "./loadCapacity";
import { finishStart } from "../../platform/startTimes";

interface Saved {
  teams: string[];
  date?: string;
}

const storageKey = (project: AdoProject) => `strideai:capacity:${project.id}`;

function readSaved(project: AdoProject): Saved | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(project)) || "null") as Saved | null;
    return value && Array.isArray(value.teams)
      ? { teams: value.teams.filter((id) => typeof id === "string").slice(0, MAX_TEAMS), date: value.date }
      : undefined;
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

function currentTeamId(): string {
  try {
    return SDK.getTeamContext().id;
  } catch {
    return "";
  }
}

export function CapacityApp(): React.JSX.Element {
  const [project, setProject] = React.useState<AdoProject>();
  const [enabled, setEnabled] = React.useState(true);
  const [dashboardsOn, setDashboardsOn] = React.useState(false);
  const [allTeams, setAllTeams] = React.useState<AdoTeam[]>([]);
  const [chosen, setChosen] = React.useState<string[]>([]);
  const [mode, setMode] = React.useState<"current" | "date">("current");
  const [date, setDate] = React.useState(localToday());
  const [picking, setPicking] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [result, setResult] = React.useState<{ key: string; data?: CapacityOverview; error?: string; at?: number }>();
  const [refreshes, setRefreshes] = React.useState(0);
  const [failed, setFailed] = React.useState("");

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const adoProject = await initializeAdo();
        const settings = await loadSettings(adoProject);
        const language = settings.uiLanguage || detectLanguage();
        await loadLanguage(language).catch(() => undefined);
        setLanguage(language);
        setProject(adoProject);
        setEnabled(settings.shared.features.capacity);
        setDashboardsOn(settings.shared.features.dashboards);
        const teams = await listProjectTeams(adoProject);
        setAllTeams(teams);
        const saved = readSaved(adoProject);
        let first = (saved?.teams || []).filter((id) => teams.some((team) => team.id === id));
        if (!first.length) first = (await listMyTeams(adoProject).catch(() => [])).map((team) => team.id).slice(0, MAX_TEAMS);
        if (!first.length) first = [currentTeamId() || teams[0]?.id].filter(Boolean);
        setChosen(first);
        if (saved?.date) {
          setMode("date");
          setDate(saved.date);
        }
        finishStart("capacity");
        SDK.notifyLoadSucceeded();
      })
      .catch((reason: unknown) => {
        setFailed(errorText(reason));
        SDK.notifyLoadFailed(errorText(reason));
      });
  }, []);

  const choice: SprintChoice = mode === "date" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { kind: "date", date } : { kind: "current" };
  const choiceKey = JSON.stringify(choice);
  const teamsKey = chosen.join(",");

  const requestKey = `${teamsKey}|${choiceKey}|${refreshes}`;
  const busy = chosen.length > 0 && result?.key !== requestKey;
  const data = result?.data;

  const fetchOverview = React.useEffectEvent(async (): Promise<CapacityOverview | undefined> => {
    if (!project) return undefined;
    const teams = chosen.map((id) => allTeams.find((team) => team.id === id)).filter((team): team is AdoTeam => !!team);
    writeSaved(project, { teams: chosen, date: choice.kind === "date" ? choice.date : undefined });
    return teams.length ? loadCapacityOverview(project, teams, choice) : undefined;
  });

  React.useEffect(() => {
    if (!project || !enabled || !allTeams.length) return undefined;
    let active = true;
    fetchOverview()
      .then((loaded) => active && setResult({ key: requestKey, data: loaded, at: Date.now() }))
      .catch((reason: unknown) => active && setResult({ key: requestKey, error: errorText(reason) }));
    return () => {
      active = false;
    };
  }, [project, enabled, allTeams.length, requestKey]);

  const toggleTeam = (id: string) =>
    setChosen((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(0, MAX_TEAMS)));
  const words = search.trim().toLowerCase();
  const listed = allTeams.filter((team) => !words || team.name.toLowerCase().includes(words));
  const chosenNames = chosen.map((id) => allTeams.find((team) => team.id === id)?.name).filter(Boolean);

  const error = failed || (result?.key === requestKey ? result.error : "") || "";
  if (!project && !error) return <p className="hint capacity-page">{t("loading")}</p>;
  return (
    <div className="capacity-page">
      <div className="boards-head">
        <div className="grow">
          <h1>{t("capacityTitle")}</h1>
          <p className="hint">{t("capacityPageHint")}</p>
        </div>
        {project && enabled && dashboardsOn && chosen.length > 0 && (
          <AddToDashboardButton
            project={project}
            widget={{
              kind: "capacity",
              name: t("capacityTitle"),
              config: chosen.length === 1 ? { teams: chosen, sprint: "current" } : { teams: chosen },
              teamId: chosen[0],
            }}
          />
        )}
      </div>
      {error && <ErrorNote error={error} />}
      {!enabled ? (
        <section className="card">
          <p>{t("capacityOff")}</p>
        </section>
      ) : (
        <>
          <div className="boards-bar capacity-bar-controls">
            <button type="button" className="btn btn-small" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              {t("capacityTeamsButton", { count: chosen.length })}
            </button>
            <span className="hint capacity-team-names">{chosenNames.join(", ")}</span>
            <select
              className="input capacity-select"
              value={mode}
              aria-label={t("capacitySprintLabel")}
              onChange={(event) => setMode(event.target.value === "date" ? "date" : "current")}
            >
              <option value="current">{t("capacitySprintCurrent")}</option>
              <option value="date">{t("capacitySprintOnDate")}</option>
            </select>
            {mode === "date" && (
              <input
                className="input capacity-date"
                type="date"
                value={date}
                aria-label={t("capacitySprintOnDate")}
                onChange={(event) => setDate(event.target.value)}
              />
            )}
            <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => setRefreshes((count) => count + 1)}>
              {busy ? t("capacityLoading") : t("boardsRefresh")}
            </button>
            {result?.at && !busy && (
              <span className="hint">
                {t("boardsUpdated", { time: new Date(result.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}
              </span>
            )}
          </div>
          {picking && (
            <section className="card capacity-picker" aria-label={t("capacityTeamsLabel")}>
              <div className="boards-bar">
                <input
                  className="input"
                  type="search"
                  value={search}
                  placeholder={t("capacitySearchTeams")}
                  aria-label={t("capacitySearchTeams")}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <button
                  type="button"
                  className="link-button"
                  onClick={() => void listMyTeams(project!).then((teams) => setChosen(teams.map((team) => team.id).slice(0, MAX_TEAMS)))}
                >
                  {t("capacityMyTeams")}
                </button>
                <button type="button" className="link-button" onClick={() => setChosen(listed.map((team) => team.id).slice(0, MAX_TEAMS))}>
                  {t("capacitySelectShown")}
                </button>
                <button type="button" className="link-button" onClick={() => setChosen([])}>
                  {t("capacityClear")}
                </button>
              </div>
              <div className="capacity-team-list">
                {listed.map((team) => (
                  <label className="check inline" key={team.id}>
                    <input type="checkbox" checked={chosen.includes(team.id)} onChange={() => toggleTeam(team.id)} />
                    <span>{team.name}</span>
                  </label>
                ))}
              </div>
              <p className="hint">{t("capacityTeamsLimit", { count: MAX_TEAMS })}</p>
            </section>
          )}
          {!chosen.length ? (
            <section className="card">
              <p>{t("capacityChooseTeams")}</p>
            </section>
          ) : data ? (
            <section className="card capacity-card">
              <CapacityPanel data={data} title={project?.name || t("capacityTitle")} view={chosen.length > 1 ? "team" : "person"} />
              <p className="hint capacity-how">{t("capacityHow")}</p>
            </section>
          ) : (
            <p className="hint">{t("capacityLoading")}</p>
          )}
        </>
      )}
    </div>
  );
}
