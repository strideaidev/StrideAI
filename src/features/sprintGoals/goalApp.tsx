// The Goal tab on a team's sprint page: the sprint's goal with a ring from the items linked to it, the items to link,
// the outcome once the sprint ends, and how past sprints went. Its own small page, so the sprint page never loads the
// chat. The AI draft runs in StrideAI itself, where the model, the limits and the guardrails are.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, AdoTeam, initializeAdo } from "../../platform/ado";
import { hubUrl } from "../../platform/deepLink";
import { CommonServiceIds } from "../../platform/hostServices";
import { detectLanguage, getLanguage, setLanguage } from "../../i18n";
import { localToday } from "../../lib/dates";
import { errorText } from "../../lib/errors";
import { loadSettings } from "../../settings/settingsStore";
import { loadGoals, saveGoal } from "./goalStore";
import {
  canMark,
  GOAL_OUTCOMES,
  goalHistory,
  goalId,
  GoalItem,
  GoalOutcome,
  goalProgress,
  GoalSprint,
  MAX_GOAL_ITEMS,
  MAX_GOAL_TEXT,
  MAX_NOTE,
  pickSprint,
  SprintGoal,
} from "./goals";
import { GoalCard, GoalHistory, outcomeLabel } from "./goalView";
import { readItems, sprintItems, teamSprints } from "./loadGoal";
import { gt } from "./text";
import { finishStart } from "../../platform/startTimes";

interface Navigation {
  getPageRoute(): Promise<{ routeValues?: Record<string, unknown> } | undefined>;
  navigate(url: string): void;
}

interface Loaded {
  sprint: GoalSprint;
  goals: SprintGoal[];
  goal?: SprintGoal;
  /** The sprint's backlog items, to link from. */
  planned: GoalItem[];
  /** The linked items as they are now, also the ones that have left the sprint. */
  linked: GoalItem[];
}

interface Draft {
  text: string;
  items: number[];
  outcome?: GoalOutcome;
  note: string;
}

const STATE_DOT: Record<string, string> = { completed: "rollup-done", inprogress: "rollup-active", resolved: "rollup-active" };

function currentTeam(): AdoTeam | undefined {
  try {
    const team = SDK.getTeamContext() as { id?: string; name?: string } | undefined;
    return team?.id ? { id: team.id, name: team.name || "" } : undefined;
  } catch {
    return undefined;
  }
}

/** The sprint in the host page's address, such as "Shop/Sprint 3", when the page is a sprint page. */
async function routeIteration(): Promise<string | undefined> {
  try {
    const navigation = await SDK.getService<Navigation>(CommonServiceIds.HostNavigationService);
    const value = (await navigation.getPageRoute())?.routeValues?.iteration;
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

const dates = (sprint: GoalSprint) => {
  const show = (iso?: string) =>
    iso ? new Date(iso).toLocaleDateString(getLanguage(), { month: "short", day: "numeric", timeZone: "UTC" }) : "";
  return sprint.start && sprint.finish ? `${show(sprint.start)} – ${show(sprint.finish)}` : "";
};

function ItemRow({ item }: { item: GoalItem }): React.JSX.Element {
  return (
    <>
      <i className={`sums-dot ${STATE_DOT[item.category.toLowerCase()] || "rollup-new"}`} />
      <span className="goal-item-id">#{item.id}</span>
      <span className="goal-item-title">{item.title}</span>
      <small className="goal-meta">{item.state}</small>
    </>
  );
}

export function GoalApp(): React.JSX.Element {
  const [project, setProject] = React.useState<AdoProject>();
  const [team, setTeam] = React.useState<AdoTeam>();
  const [sprints, setSprints] = React.useState<GoalSprint[]>([]);
  const [sprintId, setSprintId] = React.useState("");
  const [note, setNote] = React.useState("");
  const [loaded, setLoaded] = React.useState<Loaded>();
  const [draft, setDraft] = React.useState<Draft>();
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const [userName, setUserName] = React.useState("");

  React.useEffect(() => {
    SDK.ready()
      .then(async () => {
        const adoProject = await initializeAdo();
        const settings = await loadSettings(adoProject);
        setLanguage(settings.uiLanguage || detectLanguage());
        finishStart("sprint goal");
        SDK.notifyLoadSucceeded();
        if (!settings.shared.features.sprintGoals) return setNote(gt("off"));
        const own = currentTeam();
        if (!own) return setNote(gt("noTeam"));
        const list = await teamSprints(adoProject, own);
        if (!list.length) return setNote(gt("noSprints"));
        try {
          setUserName(SDK.getUser().displayName || "");
        } catch {
          // The goal is then saved without a name.
        }
        setProject(adoProject);
        setTeam(own);
        setSprints(list);
        setSprintId(pickSprint(list, await routeIteration(), localToday())?.id || list[0].id);
      })
      .catch((reason: unknown) => {
        setNote(gt("loadFailed", { error: errorText(reason) }));
        SDK.notifyLoadSucceeded();
      });
  }, []);

  React.useEffect(() => {
    const sprint = sprints.find((entry) => entry.id === sprintId);
    if (!project || !team || !sprint) return;
    let active = true;
    (async () => {
      const [goals, planned] = await Promise.all([loadGoals(project.id), sprintItems(project, team, sprint)]);
      const goal = goals.find((entry) => entry.id === goalId(team.id, sprint.id));
      const outside = (goal?.items || []).filter((id) => !planned.some((item) => item.id === id));
      const others = await readItems(project, outside);
      const linked = (goal?.items || [])
        .map((id) => [...planned, ...others].find((item) => item.id === id))
        .filter((item): item is GoalItem => !!item);
      if (active) setLoaded({ sprint, goals, goal, planned, linked });
    })().catch((reason: unknown) => active && setNote(gt("loadFailed", { error: errorText(reason) })));
    return () => {
      active = false;
    };
  }, [project, team, sprints, sprintId]);

  // What was read belongs to one sprint; after another is picked, the page waits for that one's.
  const current = loaded?.sprint.id === sprintId ? loaded : undefined;
  if (note) return <p className="hint capacity-page">{note}</p>;
  if (!project || !team || !current)
    return (
      <p className="hint capacity-page">
        <span className="spinner" />
      </p>
    );

  const { sprint, goal, planned, linked } = current;
  const today = localToday();
  const markable = canMark(sprint, today);
  const edit = () =>
    setDraft({
      text: goal?.text || "",
      items: goal?.items || [],
      note: goal?.note || "",
      ...(goal?.outcome ? { outcome: goal.outcome } : {}),
    });

  const save = async (next: Draft) => {
    const text = next.text.trim().slice(0, MAX_GOAL_TEXT);
    if (!text) return;
    setBusy(true);
    setStatus("");
    try {
      const saved = await saveGoal(project.id, {
        id: goalId(team.id, sprint.id),
        teamId: team.id,
        teamName: team.name,
        sprintId: sprint.id,
        sprintName: sprint.name,
        sprintPath: sprint.path,
        ...(sprint.start ? { start: sprint.start } : {}),
        ...(sprint.finish ? { finish: sprint.finish } : {}),
        text,
        items: next.items.slice(0, MAX_GOAL_ITEMS),
        ...(next.outcome ? { outcome: next.outcome } : {}),
        ...(next.outcome && next.note.trim() ? { note: next.note.trim().slice(0, MAX_NOTE) } : {}),
        ...(userName ? { by: userName } : {}),
        at: new Date().toISOString(),
      });
      const known = [...planned, ...linked];
      const missing = saved.items.filter((id) => !known.some((item) => item.id === id));
      const all = [...known, ...(await readItems(project, missing).catch(() => []))];
      setLoaded({
        ...current,
        goal: saved,
        goals: [...current.goals.filter((entry) => entry.id !== saved.id), saved],
        linked: saved.items.map((id) => all.find((item) => item.id === id)).filter((item): item is GoalItem => !!item),
      });
      setDraft(undefined);
      setStatus(gt("saved"));
    } catch (error) {
      setStatus(gt("saveFailed", { error: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };

  const openDraft = async () => {
    const navigation = await SDK.getService<Navigation>(CommonServiceIds.HostNavigationService);
    navigation.navigate(hubUrl(project.collectionUri, project.name, { goal: goalId(team.id, sprint.id) }));
  };

  const choices = [...planned, ...linked.filter((item) => !planned.some((entry) => entry.id === item.id))];
  const toggle = (id: number) =>
    draft && setDraft({ ...draft, items: draft.items.includes(id) ? draft.items.filter((entry) => entry !== id) : [...draft.items, id] });

  return (
    <div className="capacity-page goal-page">
      <div className="boards-head">
        <div className="grow">
          <h2>{gt("goalLabel")}</h2>
          <p className="hint">
            {team.name}
            {dates(sprint) ? ` · ${dates(sprint)}` : ""}
          </p>
        </div>
        <label className="goal-sprint">
          <span className="hint">{gt("sprint")}</span>
          <select
            className="input capacity-select"
            value={sprintId}
            disabled={busy}
            onChange={(event) => {
              setSprintId(event.target.value);
              setDraft(undefined);
              setStatus("");
            }}
          >
            {sprints.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section className="card goal-section">
        {!draft && goal && <GoalCard goal={goal} progress={goalProgress(linked)} ring={88} />}
        {!draft && !goal && <p className="hint">{gt("noGoal")}</p>}
        {draft && (
          <div className="field">
            <label htmlFor="goal-text">{gt("goalLabel")}</label>
            <textarea
              id="goal-text"
              className="input"
              rows={3}
              maxLength={MAX_GOAL_TEXT}
              value={draft.text}
              placeholder={gt("goalPlaceholder")}
              autoFocus
              onChange={(event) => setDraft({ ...draft, text: event.target.value })}
            />
          </div>
        )}

        {draft ? (
          <div className="goal-items">
            <strong>{gt("linked")}</strong>
            <p className="hint">{choices.length ? gt("linkHint") : gt("noItems")}</p>
            <ul>
              {choices.map((item) => (
                <li key={item.id}>
                  <label className="goal-item">
                    <input type="checkbox" checked={draft.items.includes(item.id)} onChange={() => toggle(item.id)} />
                    <ItemRow item={item} />
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          goal &&
          linked.length > 0 && (
            <div className="goal-items">
              <strong>{gt("linked")}</strong>
              <ul>
                {linked.map((item) => (
                  <li key={item.id} className="goal-item">
                    <ItemRow item={item} />
                  </li>
                ))}
              </ul>
            </div>
          )
        )}

        {draft && goal && markable && (
          <div className="goal-outcomes">
            <strong>{gt("outcomeLabel")}</strong>
            <div className="boards-bar" role="group" aria-label={gt("outcomeLabel")}>
              {GOAL_OUTCOMES.map((outcome) => (
                <button
                  key={outcome}
                  type="button"
                  className={`btn btn-small ${draft.outcome === outcome ? "btn-primary" : "btn-ghost"}`}
                  aria-pressed={draft.outcome === outcome}
                  onClick={() => setDraft({ ...draft, outcome: draft.outcome === outcome ? undefined : outcome })}
                >
                  {outcomeLabel(outcome)}
                </button>
              ))}
            </div>
            {draft.outcome && (
              <input
                className="input"
                aria-label={gt("notePlaceholder")}
                placeholder={gt("notePlaceholder")}
                maxLength={MAX_NOTE}
                value={draft.note}
                onChange={(event) => setDraft({ ...draft, note: event.target.value })}
              />
            )}
          </div>
        )}

        <div className="boards-bar goal-actions">
          {draft ? (
            <>
              <button
                type="button"
                className="btn btn-small btn-primary"
                disabled={busy || !draft.text.trim()}
                onClick={() => void save(draft)}
              >
                {gt("save")}
              </button>
              {goal && (
                <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => setDraft(undefined)}>
                  {gt("cancel")}
                </button>
              )}
            </>
          ) : (
            <button type="button" className="btn btn-small" onClick={edit}>
              {goal ? gt("edit") : gt("goalLabel")}
            </button>
          )}
          <button
            type="button"
            className="btn btn-small btn-ghost"
            disabled={busy || !planned.length}
            title={gt("draftHint")}
            onClick={() => void openDraft()}
          >
            {gt("draft")}
          </button>
          {status && (
            <span className="hint" role="status">
              {status}
            </span>
          )}
        </div>
      </section>

      <section className="card goal-section">
        <strong>{gt("history")}</strong>
        <GoalHistory history={goalHistory(current.goals, team.id, today)} />
      </section>
    </div>
  );
}
