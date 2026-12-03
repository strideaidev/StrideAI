// The sprint goal draft card: the goal the model proposed and the items it would hang it on, both the person's to change
// before saving. Saving writes the goal to the extension's shared data; no work item is touched.
import * as React from "react";
import { Card, CardModule, Dict, rows } from "../../chat/cards";
import { IconSave, IconStar } from "../../chat/icons";
import { errorText } from "../../lib/errors";
import { DRAFT_SPRINT_GOAL } from "../oneClick/definitions";
import { saveGoal } from "./goalStore";
import { cleanGoal, cleanIds, goalId, GoalItem, goalProgress, GoalSprint, MAX_GOAL_TEXT } from "./goals";
import { GoalRing, progressLine } from "./goalView";
import { gt } from "./text";

export const goalCards: CardModule = {
  tools: [DRAFT_SPRINT_GOAL],
  render: (name, data) =>
    name === DRAFT_SPRINT_GOAL && typeof data.text === "string" && Array.isArray(data.planned) ? <GoalDraft data={data} /> : null,
};

function GoalDraft({ data }: { data: Dict }): React.JSX.Element {
  const sprint = (data.sprint && typeof data.sprint === "object" ? data.sprint : {}) as Partial<GoalSprint>;
  const team = (data.team && typeof data.team === "object" ? data.team : {}) as { id?: string; name?: string };
  const planned = rows<GoalItem>(data.planned).filter((item) => typeof item.id === "number" && typeof item.title === "string");
  const existing = cleanGoal(data.existing);
  const projectId = typeof data.projectId === "string" ? data.projectId : "";
  const [text, setText] = React.useState(String(data.text).slice(0, MAX_GOAL_TEXT));
  const [items, setItems] = React.useState<number[]>(() => cleanIds(data.items).filter((id) => planned.some((item) => item.id === id)));
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const [saved, setSaved] = React.useState(false);
  const progress = goalProgress(planned.filter((item) => items.includes(item.id)));
  const ready = !!projectId && !!team.id && !!sprint.id && !!text.trim();

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setStatus("");
    try {
      await saveGoal(projectId, {
        id: goalId(String(team.id), String(sprint.id)),
        teamId: String(team.id),
        teamName: team.name || "",
        sprintId: String(sprint.id),
        sprintName: sprint.name || "",
        sprintPath: sprint.path || "",
        ...(sprint.start ? { start: sprint.start } : {}),
        ...(sprint.finish ? { finish: sprint.finish } : {}),
        text: text.trim(),
        items,
        // A goal that was already marked keeps how it ended; only its words and items change here.
        ...(existing?.outcome ? { outcome: existing.outcome } : {}),
        ...(existing?.note ? { note: existing.note } : {}),
        ...(typeof data.user === "string" && data.user ? { by: data.user } : {}),
        at: new Date().toISOString(),
      });
      setSaved(true);
      setStatus(gt("cardSaved"));
    } catch (error) {
      setStatus(gt("saveFailed", { error: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card icon={<IconStar size={16} />} title={gt("cardTitle", { sprint: sprint.name || "" })} meta={team.name}>
      <div className="goal-card">
        <GoalRing percent={progress.percent} label={`${progress.percent}% · ${progressLine(progress)}`} />
        <div className="goal-card-body grow">
          <label className="hint" htmlFor={`goal-draft-${sprint.id}`}>
            {gt("goalLabel")}
          </label>
          <textarea
            id={`goal-draft-${sprint.id}`}
            className="input"
            rows={3}
            maxLength={MAX_GOAL_TEXT}
            value={text}
            disabled={saved}
            onChange={(event) => setText(event.target.value)}
          />
          <small className="goal-meta">{progressLine(progress)}</small>
        </div>
      </div>
      <div className="goal-items">
        <strong>{gt("linked")}</strong>
        <p className="hint">{gt("linkHint")}</p>
        <ul>
          {planned.map((item) => (
            <li key={item.id}>
              <label className="goal-item">
                <input
                  type="checkbox"
                  checked={items.includes(item.id)}
                  disabled={saved}
                  onChange={() => setItems(items.includes(item.id) ? items.filter((id) => id !== item.id) : [...items, item.id])}
                />
                <span className="goal-item-id">#{item.id}</span>
                <span className="goal-item-title">{item.title}</span>
                <small className="goal-meta">{item.state}</small>
              </label>
            </li>
          ))}
        </ul>
      </div>
      {existing && !saved && <p className="hint">{gt("cardReplace", { text: existing.text })}</p>}
      <div className="intake-actions">
        {!saved && (
          <button type="button" className="btn btn-primary" disabled={busy || !ready} onClick={() => void save()}>
            <IconSave size={14} />
            {gt("cardSave")}
          </button>
        )}
        {status && (
          <p className="hint" role="status">
            {status}
          </p>
        )}
      </div>
    </Card>
  );
}
