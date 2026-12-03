// The Task templates card: pick a saved template (or start blank), see its child items as the Break down outline, edit
// them and create them with one approval. The outline can be saved as a template for a team or the whole project, and an
// optional AI pass fits the titles and hours to the item. Templates are saved straight to the extension's shared data;
// work items are only ever created through the approval card.
import * as React from "react";
import { CardActionsContext, CardModule, Dict, rows } from "../../chat/cards";
import { IconSave, IconSpark, IconTrash } from "../../chat/icons";
import { errorText } from "../../lib/errors";
import { Outline, OutlineTools } from "../breakdown/cardsBreakdown";
import { OutlineLevel, OutlineLine, TaskFieldsByType } from "../breakdown/outline";
import { APPLY_TASK_TEMPLATE } from "../oneClick/definitions";
import { parseJsonObject } from "../oneClick/modelJson";
import { deleteTemplate, saveTemplate } from "./templateStore";
import {
  applyFit,
  cleanTemplate,
  fitPrompts,
  linesToTemplate,
  MAX_TEMPLATE_NAME,
  TaskTemplate,
  templateId,
  templateToLines,
  templatesFor,
} from "./templates";
import { tt } from "./text";

export const templateCards: CardModule = {
  tools: [APPLY_TASK_TEMPLATE],
  render: (name, data) =>
    name === APPLY_TASK_TEMPLATE && Array.isArray(data.levels) && Array.isArray(data.templates) ? <Templates data={data} /> : null,
};

interface Root {
  id: number;
  type: string;
  title: string;
  description: string;
}

const BLANK = "";

function Templates({ data }: { data: Dict }): React.JSX.Element {
  const raw = (data.root && typeof data.root === "object" ? data.root : {}) as Record<string, unknown>;
  const root: Root = {
    id: typeof raw.id === "number" ? raw.id : 0,
    type: typeof raw.type === "string" ? raw.type : "",
    title: typeof raw.title === "string" ? raw.title : "",
    description: typeof raw.description === "string" ? raw.description : "",
  };
  const levels = rows<OutlineLevel>(data.levels);
  const projectId = typeof data.projectId === "string" ? data.projectId : "";
  const user = typeof data.user === "string" ? data.user : "";
  const language = typeof data.language === "string" && data.language ? data.language : "English";
  const teams = rows<{ id: string; name: string }>(data.teams).filter(
    (team) => typeof team.id === "string" && typeof team.name === "string",
  );
  const [templates, setTemplates] = React.useState<TaskTemplate[]>(() =>
    rows<unknown>(data.templates)
      .map(cleanTemplate)
      .filter((template): template is TaskTemplate => !!template),
  );
  const [picked, setPicked] = React.useState<string>(() => templates[0]?.id || BLANK);
  // A new number gives the outline a fresh start after a template was picked again or deleted.
  const [round, setRound] = React.useState(0);
  const [note, setNote] = React.useState("");
  const current = templates.find((template) => template.id === picked);

  const lines: OutlineLine[] = current
    ? templateToLines(current, root, levels)
    : [{ key: "n1", level: 0, type: levels[0]?.types[0] || "", title: "" }];
  const pick = (id: string) => {
    setPicked(id);
    setRound(round + 1);
    setNote("");
  };
  const onSaved = (saved: TaskTemplate) => {
    setTemplates(
      templatesFor(
        [...templates.filter((template) => template.id !== saved.id), saved],
        root.type,
        rows<string>(data.ownTeams).filter((team) => typeof team === "string"),
      ),
    );
    setPicked(saved.id);
    setNote(tt("saved", { name: saved.name }));
  };
  const onDeleted = (gone: TaskTemplate) => {
    const left = templates.filter((template) => template.id !== gone.id);
    setTemplates(left);
    setPicked(left[0]?.id || BLANK);
    setRound(round + 1);
    setNote(tt("removed", { name: gone.name }));
  };

  return (
    <>
      <section className="data-card template-picker">
        <strong>{tt("title", { type: root.type })}</strong>
        {templates.length === 0 && <p className="hint">{tt("none", { type: root.type })}</p>}
        <div className="template-chips" role="group" aria-label={tt("title", { type: root.type })}>
          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`btn btn-small ${template.id === picked ? "btn-primary" : "btn-ghost"}`}
              aria-pressed={template.id === picked}
              title={`${template.team?.name || tt("wholeProject")} · ${tt("items", { count: template.lines.length })}`}
              onClick={() => pick(template.id)}
            >
              {template.name}
              <small>{template.team?.name || tt("wholeProject")}</small>
            </button>
          ))}
          <button
            type="button"
            className={`btn btn-small ${picked === BLANK ? "btn-primary" : "btn-ghost"}`}
            aria-pressed={picked === BLANK}
            onClick={() => pick(BLANK)}
          >
            {tt("blank")}
          </button>
        </div>
        {note && (
          <p className="hint" role="status">
            {note}
          </p>
        )}
      </section>
      <Outline
        key={`${picked}:${round}`}
        data={{ ...data, lines }}
        taskLabels={{ hours: tt("hours"), activity: tt("activity"), none: tt("noActivity") }}
        tools={(state) => (
          <TemplateTools
            state={state}
            root={root}
            current={current}
            teams={teams}
            projectId={projectId}
            user={user}
            language={language}
            taskFields={(data.taskFields || {}) as TaskFieldsByType}
            onSaved={onSaved}
            onDeleted={onDeleted}
          />
        )}
      />
    </>
  );
}

function TemplateTools({
  state,
  root,
  current,
  teams,
  projectId,
  user,
  language,
  taskFields,
  onSaved,
  onDeleted,
}: {
  state: OutlineTools;
  root: Root;
  current: TaskTemplate | undefined;
  teams: { id: string; name: string }[];
  projectId: string;
  user: string;
  language: string;
  taskFields: TaskFieldsByType;
  onSaved: (template: TaskTemplate) => void;
  onDeleted: (template: TaskTemplate) => void;
}): React.JSX.Element | null {
  const actions = React.useContext(CardActionsContext);
  const [mode, setMode] = React.useState<"" | "save" | "delete">("");
  const [name, setName] = React.useState(current?.name || "");
  const [teamId, setTeamId] = React.useState(current?.team?.id || "");
  const [busy, setBusy] = React.useState<"" | "fit" | "store">("");
  const [problem, setProblem] = React.useState("");
  if (!state.editable) return null;

  const named = state.lines.filter((line) => line.title.trim());
  // The template's own team stays a choice for someone who isn't on it, so saving doesn't move it by accident.
  const scopes = current?.team && !teams.some((team) => team.id === current.team?.id) ? [...teams, current.team] : teams;

  const fit = async () => {
    if (!actions?.complete || !named.length) return;
    setBusy("fit");
    setProblem("");
    try {
      const prompts = fitPrompts(root, state.lines, language);
      state.setLines(applyFit(state.lines, parseJsonObject(await actions.complete(prompts.system, prompts.user)), taskFields));
    } catch (error) {
      setProblem(tt("fitFailed", { error: errorText(error) }));
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    const title = name.trim().slice(0, MAX_TEMPLATE_NAME);
    if (!title || !named.length || !projectId) return;
    const team = scopes.find((entry) => entry.id === teamId);
    // The same name and owner is the same template, saved again; anything else is a new one.
    const same = current && current.name === title && (current.team?.id || "") === (team?.id || "");
    setBusy("store");
    setProblem("");
    try {
      onSaved(
        await saveTemplate(projectId, {
          id: same ? current.id : templateId(title),
          name: title,
          type: root.type,
          ...(team ? { team: { id: team.id, name: team.name } } : {}),
          lines: linesToTemplate(state.lines),
          ...(user ? { by: user } : {}),
          at: new Date().toISOString(),
        }),
      );
      setMode("");
    } catch (error) {
      setProblem(tt("saveFailed", { error: errorText(error) }));
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    if (!current || !projectId) return;
    setBusy("store");
    setProblem("");
    try {
      await deleteTemplate(projectId, current.id);
      onDeleted(current);
    } catch (error) {
      setProblem(tt("saveFailed", { error: errorText(error) }));
      setBusy("");
    }
  };

  return (
    <>
      {actions?.complete && (
        <button type="button" className="btn btn-ghost" disabled={!!busy || !named.length} title={tt("fitHint")} onClick={() => void fit()}>
          <IconSpark size={14} />
          {busy === "fit" ? tt("fitting") : tt("fit")}
        </button>
      )}
      <button
        type="button"
        className="btn btn-ghost"
        disabled={!!busy || !named.length}
        onClick={() => setMode(mode === "save" ? "" : "save")}
      >
        <IconSave size={14} />
        {tt("save")}
      </button>
      {current && (
        <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setMode(mode === "delete" ? "" : "delete")}>
          <IconTrash size={14} />
          {tt("remove")}
        </button>
      )}
      {mode === "save" && (
        <div className="template-form">
          <div className="field">
            <label htmlFor="template-name">{tt("name")}</label>
            <input
              id="template-name"
              className="input"
              value={name}
              maxLength={MAX_TEMPLATE_NAME}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="template-scope">{tt("scope")}</label>
            <select id="template-scope" className="input" value={teamId} onChange={(event) => setTeamId(event.target.value)}>
              <option value="">{tt("wholeProject")}</option>
              {scopes.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </div>
          <p className="hint">{tt("tokens")}</p>
          <div className="intake-actions">
            <button type="button" className="btn btn-primary" disabled={!!busy || !name.trim()} onClick={() => void save()}>
              {tt("saveNow")}
            </button>
            <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setMode("")}>
              {tt("cancel")}
            </button>
          </div>
        </div>
      )}
      {mode === "delete" && current && (
        <div className="template-form">
          <p>{tt("removeAsk", { name: current.name })}</p>
          <div className="intake-actions">
            <button type="button" className="btn btn-danger" disabled={!!busy} onClick={() => void remove()}>
              {tt("removeYes")}
            </button>
            <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setMode("")}>
              {tt("cancel")}
            </button>
          </div>
        </div>
      )}
      {problem && (
        <p className="hint" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
