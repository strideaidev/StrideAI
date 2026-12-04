import * as React from "react";
import { IconChevron } from "../../chat/icons";
import { AdoProject, AdoTeam, listMyTeams, listProjectTeams, listSavedQueries, SavedQuery } from "../../platform/ado";
import { listTeamIterations, TeamIteration } from "../../platform/ado/teams";
import { LANGUAGES, t } from "../../i18n";
import { errorText } from "../../lib/errors";
import type { Lens } from "../health/lenses";
import { FeatureSettings, featureOn } from "../switchboard/features";
import type { DeepLink } from "../../platform/deepLink";
import {
  MAX_WORKBENCH_ITEMS,
  parseIds,
  ResolvedScope,
  resolveScope,
  WORKBENCH_ACTIONS,
  WORKBENCH_OPEN_KEY,
  WorkbenchAction,
  WorkbenchScope,
  workbenchPrompt,
} from "./workbench";

type ScopeKind = WorkbenchScope["kind"];

function keyOf(scope: WorkbenchScope): string {
  if (scope.kind === "sprint") return `sprint|${scope.team.id}|${scope.iteration.id}`;
  if (scope.kind === "query") return `query|${scope.query.id}|${scope.team?.id || ""}`;
  return `ids|${scope.ids.join(",")}`;
}

function initialKey(initial: { teams: AdoTeam[]; iterations: TeamIteration[] }): string {
  return `sprint|${initial.teams[0]?.id || ""}|${initial.iterations[0]?.id || ""}`;
}

function currentIteration(iterations: TeamIteration[]): TeamIteration | undefined {
  return (
    iterations.find(
      (iteration) => String(iteration.attributes?.timeFrame).toLowerCase() === "current" || iteration.attributes?.timeFrame === 1,
    ) || iterations[iterations.length - 1]
  );
}

/** A strip above the message box of the hub: pick a sprint, a saved query, or item IDs, then one action for all of them. */
export function WorkbenchPanel({
  project,
  lenses,
  disabled,
  onRun,
  initial,
  features,
  start,
}: {
  project: AdoProject;
  lenses: Lens[];
  disabled: boolean;
  onRun: (prompt: string, title: string, actionId: string) => void;
  features?: FeatureSettings;
  /** A deep link from a context menu: items or a query to start with, and an action to run right away. */
  start?: DeepLink;
  /** Initial state for previews and tests; the panel still loads live data when something changes. */
  initial?: { teams: AdoTeam[]; iterations: TeamIteration[]; resolved: ResolvedScope };
}): React.JSX.Element {
  const [open, setOpen] = React.useState(() => {
    if (initial || start?.ids || start?.query) return true;
    try {
      return localStorage.getItem(WORKBENCH_OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [kind, setKind] = React.useState<ScopeKind>(start?.query ? "query" : start?.ids ? "ids" : "sprint");
  const [teams, setTeams] = React.useState<AdoTeam[] | undefined>(initial?.teams);
  const [teamId, setTeamId] = React.useState(initial?.teams[0]?.id || "");
  const [iterationsByTeam, setIterationsByTeam] = React.useState<Record<string, TeamIteration[]>>(() =>
    initial?.teams[0] ? { [initial.teams[0].id]: initial.iterations } : {},
  );
  const [iterationId, setIterationId] = React.useState(initial?.iterations[0]?.id || "");
  const [queries, setQueries] = React.useState<SavedQuery[]>();
  const [queryId, setQueryId] = React.useState(start?.query || "");
  const [idsText, setIdsText] = React.useState(start?.ids?.join(", ") || "");
  // The result remembers which scope it answers, so a changed scope shows as loading without a synchronous reset.
  const [result, setResult] = React.useState<{ key: string; resolved?: ResolvedScope; error?: string } | undefined>(() =>
    initial ? { key: initialKey(initial), resolved: initial.resolved } : undefined,
  );
  const [error, setError] = React.useState("");
  const [choices, setChoices] = React.useState<Record<string, string>>({});

  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(WORKBENCH_OPEN_KEY, open ? "0" : "1");
    } catch {
      // Storage may be blocked; the panel still toggles for this page.
    }
  };

  React.useEffect(() => {
    if (!open || teams) return;
    listMyTeams(project)
      .then((mine) => (mine.length ? mine : listProjectTeams(project)))
      .then((list) => {
        setTeams(list);
        setTeamId((current) => current || list[0]?.id || "");
      })
      .catch((reason: unknown) => setError(errorText(reason)));
  }, [open, teams, project]);

  const team = teams?.find((item) => item.id === teamId);
  const iterations = team ? iterationsByTeam[team.id] : undefined;
  React.useEffect(() => {
    if (!open || !team || iterations) return;
    listTeamIterations(project, team)
      .then((list) => {
        setIterationsByTeam((current) => ({ ...current, [team.id]: list }));
        setIterationId(currentIteration(list)?.id || "");
      })
      .catch((reason: unknown) => setError(errorText(reason)));
  }, [open, team, iterations, project]);

  React.useEffect(() => {
    if (!open || kind !== "query" || queries) return;
    listSavedQueries(project)
      .then((list) => {
        setQueries(list);
        setQueryId((current) => current || list[0]?.id || "");
      })
      .catch((reason: unknown) => setError(errorText(reason)));
  }, [open, kind, queries, project]);

  const scope = React.useMemo<WorkbenchScope | undefined>(() => {
    if (kind === "sprint") {
      const iteration = iterations?.find((item) => item.id === iterationId);
      return team && iteration ? { kind, team, iteration } : undefined;
    }
    if (kind === "query") {
      const query = queries?.find((item) => item.id === queryId);
      return query ? { kind, query, team } : undefined;
    }
    const ids = parseIds(idsText);
    return ids.length ? { kind, ids } : undefined;
  }, [kind, team, iterations, iterationId, queries, queryId, idsText]);

  const scopeKey = scope ? keyOf(scope) : "";
  React.useEffect(() => {
    if (!open || !scope || result?.key === scopeKey) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      resolveScope(project, scope)
        .then((resolved) => {
          if (!cancelled) setResult({ key: scopeKey, resolved });
        })
        .catch((reason: unknown) => {
          if (!cancelled) setResult({ key: scopeKey, error: errorText(reason) });
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, scope, scopeKey, result, project]);
  const resolved = result?.key === scopeKey ? result.resolved : undefined;
  const scopeError = result?.key === scopeKey ? result.error : undefined;
  const loading = !!scope && result?.key !== scopeKey;

  const optionsFor = (action: WorkbenchAction) =>
    action.options === "lens"
      ? lenses.map((lens) => ({ value: lens.id, label: lens.name }))
      : action.options === "language"
        ? LANGUAGES.map((language) => ({ value: language.englishName, label: language.name }))
        : [];
  const run = (action: WorkbenchAction) => {
    if (!resolved?.ids.length) return;
    const options = optionsFor(action);
    const chosen = options.find((option) => option.value === choices[action.id]) || options[0];
    const title = `${t(action.label)}${chosen ? ` · ${chosen.label}` : ""} · ${resolved.label}`;
    onRun(
      workbenchPrompt(t(action.prompt), { count: resolved.ids.length, scope: resolved.label, ids: resolved.ids, option: chosen?.value }),
      title,
      action.id,
    );
  };
  const ready = !!resolved?.ids.length && !disabled && !loading;
  // A deep link with an action runs it once the items are known; the person asked for it from the menu. A ref, not
  // state, remembers that it ran, so the effect doesn't schedule another render.
  const startedRef = React.useRef(false);
  React.useEffect(() => {
    if (!start?.action || startedRef.current || !ready) return;
    const action = WORKBENCH_ACTIONS.find((entry) => entry.id === start.action && featureOn(features, entry.skill));
    if (!action) return;
    startedRef.current = true;
    run(action);
  });

  return (
    <section className={`studio workbench ${open ? "open" : ""}`} aria-label={t("workbenchTitle")}>
      <button type="button" className="studio-head" aria-expanded={open} onClick={toggle}>
        <strong>{t("workbenchTitle")}</strong>
        <span className="hint">{t("workbenchHint")}</span>
        <span className="spacer" />
        <IconChevron size={14} />
      </button>
      {open && (
        <div className="workbench-body">
          <div className="workbench-scope" role="group" aria-label={t("workbenchScope")}>
            <div className="workbench-kinds" role="tablist">
              {(["sprint", "query", "ids"] as ScopeKind[]).map((item) => (
                <button
                  type="button"
                  role="tab"
                  key={item}
                  aria-selected={kind === item}
                  className={`chip ${kind === item ? "on" : ""}`}
                  onClick={() => setKind(item)}
                >
                  {t(item === "sprint" ? "workbenchSprint" : item === "query" ? "workbenchQuery" : "workbenchIds")}
                </button>
              ))}
            </div>
            {kind === "sprint" && (
              <div className="workbench-fields">
                <select
                  aria-label={t("workbenchTeam")}
                  value={teamId}
                  disabled={!teams}
                  onChange={(event) => setTeamId(event.target.value)}
                >
                  {(teams || []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t("workbenchSprint")}
                  value={iterationId}
                  disabled={!iterations}
                  onChange={(event) => setIterationId(event.target.value)}
                >
                  {(iterations || []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {kind === "query" && (
              <div className="workbench-fields">
                <select
                  aria-label={t("workbenchQuery")}
                  value={queryId}
                  disabled={!queries}
                  onChange={(event) => setQueryId(event.target.value)}
                >
                  {(queries || []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.path}
                    </option>
                  ))}
                </select>
                {queries && !queries.length && <span className="hint">{t("workbenchNoQueries")}</span>}
              </div>
            )}
            {kind === "ids" && (
              <div className="workbench-fields">
                <input
                  type="text"
                  aria-label={t("workbenchIds")}
                  placeholder={t("workbenchIdsPlaceholder")}
                  value={idsText}
                  onChange={(event) => setIdsText(event.target.value)}
                />
              </div>
            )}
            <div className="workbench-preview" aria-live="polite">
              {loading && <span className="hint">{t("workbenchLoading")}</span>}
              {(error || scopeError) && <span className="error-text">{error || scopeError}</span>}
              {!loading && !scopeError && resolved && (
                <>
                  <strong>
                    {resolved.total > resolved.ids.length
                      ? t("workbenchCountCapped", { count: resolved.ids.length, total: resolved.total, max: MAX_WORKBENCH_ITEMS })
                      : t("workbenchCount", { count: resolved.ids.length })}
                  </strong>
                  {resolved.items.slice(0, 6).map((item) => (
                    <span
                      className="workbench-item"
                      key={item.id}
                      title={`${item.fields["System.WorkItemType"]} · ${item.fields["System.State"]}`}
                    >
                      #{item.id} {String(item.fields["System.Title"] || "")}
                    </span>
                  ))}
                  {resolved.items.length > 6 && <span className="hint">+{resolved.items.length - 6}</span>}
                </>
              )}
            </div>
          </div>
          <div className="studio-grid">
            {WORKBENCH_ACTIONS.filter((action) => featureOn(features, action.skill)).map((action) => {
              const options = optionsFor(action);
              return (
                <div className="studio-tile" key={action.id}>
                  <button type="button" className="studio-run" disabled={!ready} onClick={() => run(action)}>
                    <strong>{t(action.label)}</strong>
                    <small>{t(action.description)}</small>
                  </button>
                  {options.length > 0 && (
                    <select
                      className="studio-option"
                      aria-label={`${t(action.label)}: ${t("studioOption")}`}
                      value={choices[action.id] || options[0].value}
                      disabled={!ready}
                      onChange={(event) => setChoices({ ...choices, [action.id]: event.target.value })}
                    >
                      {options.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
