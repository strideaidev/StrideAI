// The Checklist section of the StrideAI box: a ring per Definition of Ready, Definition of Done and checklist that fits
// the item, a warning when work started or ended with lines open, and, when opened, the lines to tick, the item's own
// lines and the project's templates for its type. Ticks and lines live in the extension's shared data; the work item
// itself is never changed, so nothing here can block a state change.
import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject, AdoTeam, listMyTeams } from "../../platform/ado";
import { errorText } from "../../lib/errors";
import { deleteChecklistTemplate, saveChecklistTemplate, updateItemChecklist } from "./checklistStore";
import {
  addCustomLine,
  ChecklistGroup,
  ChecklistKind,
  ChecklistTemplate,
  checklistView,
  checklistWarnings,
  CHECKLIST_KINDS,
  ItemChecklist,
  MAX_CHECKLIST_NAME,
  MAX_LINE,
  newChecklistId,
  removeCustomLine,
  splitLines,
  templatesForItem,
  toggleTick,
} from "./checklists";
import { loadChecklist, LoadedChecklist, owningTeams } from "./loadChecklist";
import { ct } from "./text";

const KIND_LABEL: Record<ChecklistKind, "ready" | "done" | "list"> = { ready: "ready", done: "done", list: "list" };

/** A small ring with the share of ticked lines; green once every line is ticked. */
export function MiniRing({ done, total, label }: { done: number; total: number; label: string }): React.JSX.Element {
  const size = 22;
  const stroke = 4;
  const radius = (size - stroke) / 2;
  const around = 2 * Math.PI * radius;
  const share = total ? done / total : 0;
  return (
    <svg
      className={`cl-ring${total && done === total ? " full" : ""}`}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
    >
      <circle className="cl-ring-track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
      {share > 0 && (
        <circle
          className="cl-ring-done"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${share * around} ${around}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
    </svg>
  );
}

export const groupTitle = (group: ChecklistGroup): string =>
  group.name ? group.name : ct(group.templateId ? KIND_LABEL[group.kind] : "own");

type Loaded = { id: number; data: LoadedChecklist } | { id: number; error: string };

export default function ChecklistSection({
  project,
  id,
  stamp,
  onCheck,
}: {
  project: AdoProject;
  id: number;
  /** Changes whenever the form loads, saves or refreshes, so the state category is read again. */
  stamp: unknown;
  /** Opens the AI check in the side panel; missing when the action is off. */
  onCheck?: () => void;
}): React.JSX.Element | null {
  const [loaded, setLoaded] = React.useState<Loaded>();
  const [open, setOpen] = React.useState(false);
  const [managing, setManaging] = React.useState(false);
  const [line, setLine] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const user = React.useMemo(() => {
    try {
      return SDK.getUser().displayName || SDK.getUser().name || "";
    } catch {
      return "";
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    loadChecklist(project, id)
      .then((data) => active && setLoaded({ id, data }))
      .catch((reason: unknown) => active && setLoaded({ id, error: errorText(reason) }));
    return () => {
      active = false;
    };
  }, [project, id, stamp]);

  if (!loaded || loaded.id !== id) return null;
  if ("error" in loaded) return <p className="box-note">{ct("loadFailed", { error: loaded.error })}</p>;
  const data = loaded.data;
  const groups = checklistView(data.applicable, data.item);
  const warnings = checklistWarnings(groups, data.category);

  const change = async (apply: (current: ItemChecklist) => ItemChecklist) => {
    setBusy(true);
    setStatus("");
    try {
      const item = await updateItemChecklist(project.id, id, apply);
      setLoaded({ id, data: { ...data, item } });
    } catch (error) {
      setStatus(ct("saveFailed", { error: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };
  const tick = (key: string, done: boolean) => change((current) => toggleTick(current, key, done, user, new Date().toISOString()));
  const add = () => {
    const words = line.trim();
    if (!words) return;
    setLine("");
    void change((current) => addCustomLine(current, words, newChecklistId()));
  };
  const reloadTemplates = (all: ChecklistTemplate[]) =>
    void owningTeams(project, all, data.area)
      .catch(() => [] as string[])
      .then((own) =>
        setLoaded({
          id,
          data: {
            ...data,
            all,
            applicable: templatesForItem(all, data.type, own),
          },
        }),
      );

  return (
    <div className="cl">
      <div className="cl-head">
        <strong>{ct("title")}</strong>
        {groups.map((group) => (
          <span key={group.key} className="cl-sum" title={groupTitle(group)}>
            <MiniRing
              done={group.done}
              total={group.total}
              label={`${groupTitle(group)} ${ct("progress", { done: group.done, total: group.total })}`}
            />
            <span className="cl-sum-name">{groupTitle(group)}</span>
            <small>{ct("progress", { done: group.done, total: group.total })}</small>
          </span>
        ))}
        <button type="button" className="box-link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? ct("hide") : groups.length ? ct("show") : ct("add")}
        </button>
      </div>
      {warnings.map((warning) => (
        <p key={warning.kind} className="cl-warn" role="status">
          {ct(warning.kind === "ready" ? "warnReady" : "warnDone", { count: warning.open })}
        </p>
      ))}
      {open && (
        <div className="cl-body">
          {!groups.length && <p className="box-note">{ct("empty")}</p>}
          {groups.map((group) => (
            <div key={group.key} className="cl-group">
              <small className="cl-group-name">
                {groupTitle(group)}
                {group.name ? ` · ${ct(KIND_LABEL[group.kind])}` : ""}
              </small>
              <ul>
                {group.lines.map((entry) => (
                  <li key={entry.key}>
                    <label className="cl-line" title={entry.by ? ct("tickedBy", { name: entry.by }) : undefined}>
                      <input
                        type="checkbox"
                        checked={entry.done}
                        disabled={busy}
                        onChange={(event) => void tick(entry.key, event.target.checked)}
                      />
                      <span className={entry.done ? "cl-done" : ""}>{entry.text}</span>
                    </label>
                    {entry.custom && (
                      <button
                        type="button"
                        className="cl-remove"
                        aria-label={ct("remove")}
                        title={ct("remove")}
                        disabled={busy}
                        onClick={() => void change((current) => removeCustomLine(current, entry.key.replace(/^own:/, "")))}
                      >
                        ×
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="cl-add">
            <input
              className="input"
              value={line}
              maxLength={MAX_LINE}
              placeholder={ct("addPlaceholder")}
              aria-label={ct("addPlaceholder")}
              onChange={(event) => setLine(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") add();
              }}
            />
            <button type="button" className="btn" disabled={busy || !line.trim()} onClick={add}>
              {ct("add")}
            </button>
          </div>
          <div className="cl-actions">
            {onCheck && groups.length > 0 && (
              <button type="button" className="box-link" title={ct("checkHint")} onClick={onCheck}>
                {ct("check")}
              </button>
            )}
            <button type="button" className="box-link" aria-expanded={managing} onClick={() => setManaging(!managing)}>
              {ct("templates")}
            </button>
          </div>
          {managing && (
            <TemplateManager
              project={project}
              type={data.type}
              all={data.all}
              user={user}
              ownLines={data.item.custom.map((entry) => entry.text)}
              onSaved={reloadTemplates}
            />
          )}
          {status && (
            <p className="box-note" role="status">
              {status}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

type Draft = { id: string; name: string; kind: ChecklistKind; onlyType: boolean; team: string; lines: string };

/** The project's templates for the item's type, with a form to add, change or delete one. Changes are for everyone. */
export function TemplateManager({
  project,
  type,
  all,
  user,
  ownLines,
  onSaved,
}: {
  project: AdoProject;
  type: string;
  all: ChecklistTemplate[];
  user: string;
  ownLines: string[];
  onSaved: (all: ChecklistTemplate[]) => void;
}): React.JSX.Element {
  const [teams, setTeams] = React.useState<AdoTeam[]>([]);
  const [draft, setDraft] = React.useState<Draft>();
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState("");
  const [deleting, setDeleting] = React.useState<string>();
  React.useEffect(() => {
    let active = true;
    listMyTeams(project)
      .then((mine) => active && setTeams(mine))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project]);

  const shown = all.filter(
    (template) => !template.types.length || template.types.some((entry) => entry.toLowerCase() === type.toLowerCase()),
  );
  const start = (template?: ChecklistTemplate, lines?: string[]) =>
    setDraft(
      template
        ? {
            id: template.id,
            name: template.name,
            kind: template.kind,
            onlyType: template.types.length > 0,
            team: template.team?.id || "",
            lines: template.lines.join("\n"),
          }
        : { id: newChecklistId(), name: "", kind: "done", onlyType: true, team: "", lines: (lines || []).join("\n") },
    );
  const save = async () => {
    if (!draft) return;
    const lines = splitLines(draft.lines);
    const team = teams.find((entry) => entry.id === draft.team) || all.find((entry) => entry.team?.id === draft.team)?.team;
    setBusy(true);
    setStatus("");
    try {
      const saved = await saveChecklistTemplate(project.id, {
        id: draft.id,
        name: draft.name.trim(),
        kind: draft.kind,
        types: draft.onlyType && type ? [type] : [],
        ...(team ? { team: { id: team.id, name: team.name } } : {}),
        lines,
        ...(user ? { by: user } : {}),
        at: new Date().toISOString(),
      });
      setDraft(undefined);
      setStatus(ct("saved"));
      onSaved([...all.filter((entry) => entry.id !== saved.id), saved]);
    } catch (error) {
      setStatus(ct("saveFailed", { error: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (template: ChecklistTemplate) => {
    setBusy(true);
    setStatus("");
    try {
      await deleteChecklistTemplate(project.id, template.id);
      setDeleting(undefined);
      onSaved(all.filter((entry) => entry.id !== template.id));
    } catch (error) {
      setStatus(ct("saveFailed", { error: errorText(error) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cl-templates">
      <small className="cl-group-name">{ct("templatesTitle", { type })}</small>
      {!shown.length && <p className="box-note">{ct("templatesNone")}</p>}
      <ul>
        {shown.map((template) => (
          <li key={template.id} className="cl-template">
            <span>
              <strong>{template.name}</strong>
              <small>
                {" "}
                · {ct(KIND_LABEL[template.kind])} · {template.types.length ? template.types.join(", ") : ct("allTypes")} ·{" "}
                {template.team?.name || ct("wholeProject")} · {template.lines.length}
              </small>
            </span>
            {deleting === template.id ? (
              <span className="cl-confirm">
                <small>{ct("confirmDelete", { name: template.name })}</small>
                <button type="button" className="btn" disabled={busy} onClick={() => void remove(template)}>
                  {ct("delete")}
                </button>
                <button type="button" className="btn" onClick={() => setDeleting(undefined)}>
                  {ct("cancel")}
                </button>
              </span>
            ) : (
              <span className="cl-template-actions">
                <button type="button" className="box-link" onClick={() => start(template)}>
                  {ct("edit")}
                </button>
                <button type="button" className="box-link" onClick={() => setDeleting(template.id)}>
                  {ct("delete")}
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {!draft && (
        <div className="cl-actions">
          <button type="button" className="box-link" onClick={() => start()}>
            {ct("newTemplate")}
          </button>
          {ownLines.length > 0 && (
            <button type="button" className="box-link" onClick={() => start(undefined, ownLines)}>
              {ct("fromItem")}
            </button>
          )}
        </div>
      )}
      {draft && (
        <div className="cl-form">
          <label>
            <small>{ct("name")}</small>
            <input
              className="input"
              value={draft.name}
              maxLength={MAX_CHECKLIST_NAME}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <fieldset className="cl-kinds">
            <legend>
              <small>{ct("kind")}</small>
            </legend>
            {CHECKLIST_KINDS.map((kind) => (
              <label key={kind} className="cl-line">
                <input
                  type="radio"
                  name={`cl-kind-${draft.id}`}
                  checked={draft.kind === kind}
                  onChange={() => setDraft({ ...draft, kind })}
                />
                <span>{ct(KIND_LABEL[kind])}</span>
              </label>
            ))}
          </fieldset>
          {type && (
            <label className="cl-line">
              <input
                type="checkbox"
                checked={draft.onlyType}
                onChange={(event) => setDraft({ ...draft, onlyType: event.target.checked })}
              />
              <span>{ct("forType", { type })}</span>
            </label>
          )}
          <label>
            <small>{ct("team")}</small>
            <select className="input" value={draft.team} onChange={(event) => setDraft({ ...draft, team: event.target.value })}>
              <option value="">{ct("wholeProject")}</option>
              {draft.team && !teams.some((team) => team.id === draft.team) && (
                <option value={draft.team}>{all.find((entry) => entry.team?.id === draft.team)?.team?.name || draft.team}</option>
              )}
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <small>{ct("lines")}</small>
            <textarea
              className="input"
              rows={5}
              value={draft.lines}
              onChange={(event) => setDraft({ ...draft, lines: event.target.value })}
            />
          </label>
          <div className="cl-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !draft.name.trim() || !splitLines(draft.lines).length}
              onClick={() => void save()}
            >
              {ct("save")}
            </button>
            <button type="button" className="btn" onClick={() => setDraft(undefined)}>
              {ct("cancel")}
            </button>
          </div>
        </div>
      )}
      {status && (
        <p className="box-note" role="status">
          {status}
        </p>
      )}
    </div>
  );
}
