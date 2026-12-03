import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, rows, typeColor } from "../../chat/cards";
import { IconCheck, IconChevron, IconPlus, IconTrash } from "../../chat/icons";
import { t } from "../../i18n";
import {
  canIndent,
  canOutdent,
  indent,
  insertAfter,
  MAX_OUTLINE_LINES,
  normalize,
  OutlineIssue,
  OutlineLevel,
  OutlineLine,
  OutlineRoot,
  outdent,
  outlineToCreateItems,
  removeLine,
  TaskFieldsByType,
} from "./outline";
import { DRAFT_BREAKDOWN } from "./toolsBreakdown";

export const breakdownCards: CardModule = {
  tools: [DRAFT_BREAKDOWN],
  render: (name, data) =>
    name === DRAFT_BREAKDOWN && Array.isArray(data.lines) && Array.isArray(data.levels) ? <Outline data={data} /> : null,
};

function cleanLevels(value: unknown): OutlineLevel[] {
  return rows<OutlineLevel>(value)
    .map((level) => ({
      name: String(level.name || ""),
      types: rows<string>(level.types).filter((type) => typeof type === "string" && type),
    }))
    .filter((level) => level.name && level.types.length);
}

function cleanLines(value: unknown, levels: OutlineLevel[]): OutlineLine[] {
  const lines = rows<OutlineLine>(value)
    .filter((line) => line && typeof line === "object")
    .slice(0, MAX_OUTLINE_LINES)
    .map((line, index) => ({
      key: typeof line.key === "string" && line.key ? line.key : `l${index + 1}`,
      level: typeof line.level === "number" && Number.isInteger(line.level) ? line.level : 0,
      type: typeof line.type === "string" ? line.type : "",
      title: typeof line.title === "string" ? line.title : "",
      ...(typeof line.description === "string" ? { description: line.description } : {}),
      ...(typeof line.criteria === "string" ? { criteria: line.criteria } : {}),
      ...(typeof line.activity === "string" && line.activity ? { activity: line.activity } : {}),
      ...(typeof line.estimate === "number" && Number.isFinite(line.estimate) && line.estimate >= 0 ? { estimate: line.estimate } : {}),
    }));
  return levels.length ? normalize(lines, levels) : [];
}

/** Which hour and activity fields each child type has, as a result may carry them; anything else is dropped. */
function cleanTaskFields(value: unknown): TaskFieldsByType {
  const source = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const names = (list: unknown) => rows<string>(list).filter((name) => typeof name === "string" && name);
  return Object.fromEntries(
    Object.entries(source).map(([type, entry]) => {
      const fields = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      return [
        type.toLowerCase(),
        {
          hours: names(fields.hours),
          ...(typeof fields.activity === "string" && fields.activity
            ? { activity: fields.activity, activities: names(fields.activities) }
            : {}),
        },
      ];
    }),
  );
}

/** What a card built around the outline may add to it: its own buttons, with the lines as they stand. */
export interface OutlineTools {
  lines: OutlineLine[];
  setLines: (lines: OutlineLine[]) => void;
  editable: boolean;
}

/** The names of the hour and activity inputs, from the card that turns them on. */
export interface OutlineTaskLabels {
  hours: string;
  activity: string;
  none: string;
}

/**
 * The outline. Break down shows it as it is; Task templates passes `tools` for its own buttons and `taskLabels` for the
 * hours and activity of each line, which show only for types that have those fields (`data.taskFields`).
 */
export function Outline({
  data,
  tools,
  taskLabels,
}: {
  data: Dict;
  tools?: (state: OutlineTools) => React.ReactNode;
  taskLabels?: OutlineTaskLabels;
}): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const levels = React.useMemo(() => cleanLevels(data.levels), [data.levels]);
  const taskFields = React.useMemo(() => cleanTaskFields(data.taskFields), [data.taskFields]);
  const raw = (data.root && typeof data.root === "object" ? data.root : {}) as Partial<OutlineRoot> & { url?: unknown };
  const root: OutlineRoot = {
    id: typeof raw.id === "number" ? raw.id : 0,
    ...(typeof raw.title === "string" ? { title: raw.title } : {}),
    ...(typeof raw.area === "string" ? { area: raw.area } : {}),
    ...(typeof raw.iteration === "string" ? { iteration: raw.iteration } : {}),
  };
  const issues = rows<OutlineIssue>(data.issues);
  const [lines, setLines] = React.useState<OutlineLine[]>(() => cleanLines(data.lines, levels));
  const [open, setOpen] = React.useState<string>();
  const [proposed, setProposed] = React.useState(false);
  const counter = React.useRef(lines.length);
  const inputs = React.useRef(new Map<string, HTMLInputElement>());
  // The line to focus once the outline has re-rendered, such as the one Enter just added.
  const focusNext = React.useRef<string>(undefined);
  React.useEffect(() => {
    if (!focusNext.current) return;
    inputs.current.get(focusNext.current)?.focus();
    focusNext.current = undefined;
  });
  const setFocusKey = (key: string) => {
    focusNext.current = key;
  };
  const focusNow = (key: string) => inputs.current.get(key)?.focus();

  const named = lines.filter((line) => line.title.trim()).length;
  const editable = !!actions && !proposed;
  const newKey = () => `n${++counter.current}`;

  const update = (index: number, patch: Partial<OutlineLine>) =>
    setLines(lines.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  const move = (index: number, deeper: boolean) => {
    setLines(deeper ? indent(lines, index, levels) : outdent(lines, index, levels));
    setFocusKey(lines[index].key);
  };
  const add = (index: number) => {
    if (lines.length >= MAX_OUTLINE_LINES) return;
    const next = insertAfter(lines, index, newKey(), levels);
    setLines(next.lines);
    if (next.index >= 0) setFocusKey(next.lines[next.index].key);
  };
  const remove = (index: number, focusPrevious: boolean) => {
    const previous = lines[index - 1]?.key ?? lines[index + 1]?.key;
    setLines(removeLine(lines, index, levels));
    if (focusPrevious && previous) setFocusKey(previous);
  };
  const create = () => {
    if (!actions?.propose || !named || !root.id) return;
    actions.propose("create_work_items", { items: outlineToCreateItems(lines, root, levels, taskFields) });
    setProposed(true);
  };

  const onKey = (event: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Tab") {
      // Tab only leaves the outline when the line can't move, so keyboard users can still get past it.
      const can = event.shiftKey ? canOutdent(lines, index) : canIndent(lines, index, levels);
      if (!can) return;
      event.preventDefault();
      move(index, !event.shiftKey);
    } else if (event.key === "Enter") {
      event.preventDefault();
      add(index);
    } else if (event.key === "Backspace" && !lines[index].title && lines.length > 1) {
      event.preventDefault();
      remove(index, true);
    } else if (event.key === "ArrowUp" && index > 0) {
      event.preventDefault();
      focusNow(lines[index - 1].key);
    } else if (event.key === "ArrowDown" && index + 1 < lines.length) {
      event.preventDefault();
      focusNow(lines[index + 1].key);
    }
  };

  return (
    <Card
      icon={<IconChevron size={16} />}
      title={t("outlineTitle", { count: named })}
      meta={root.id ? `#${root.id}${root.title ? ` ${root.title}` : ""}` : undefined}
      url={typeof raw.url === "string" ? raw.url : undefined}
    >
      {editable && <p className="hint">{t("outlineKeys")}</p>}
      {issues.length > 0 && (
        <ul className="intake-issues">
          {issues.map((issue, index) => (
            <li key={index}>
              {issue.title ? <strong>{issue.title}: </strong> : null}
              {issue.message}
            </li>
          ))}
        </ul>
      )}
      <ul className="draft-tree outline-tree" role="tree" aria-label={t("outlineTitle", { count: named })}>
        {lines.map((line, index) => {
          const level = levels[line.level];
          const expanded = open === line.key;
          const own = taskLabels ? taskFields[line.type.toLowerCase()] : undefined;
          return (
            <li
              key={line.key}
              role="treeitem"
              aria-level={line.level + 1}
              className={`draft-item ${expanded ? "open" : ""}`}
              style={{ "--depth": line.level } as React.CSSProperties}
            >
              <div className="draft-row outline-row">
                {level && level.types.length > 1 ? (
                  <select
                    className="draft-type"
                    aria-label={t("intakeType")}
                    title={level.name}
                    value={line.type}
                    disabled={!editable}
                    style={{ borderColor: typeColor(line.type) }}
                    onChange={(event) => update(index, { type: event.target.value })}
                  >
                    {level.types.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="draft-type outline-type" title={level?.name} style={{ borderColor: typeColor(line.type) }}>
                    {line.type}
                  </span>
                )}
                <input
                  ref={(element) => {
                    if (element) inputs.current.set(line.key, element);
                    else inputs.current.delete(line.key);
                  }}
                  className="draft-title"
                  aria-label={t("intakeTitle")}
                  value={line.title}
                  placeholder={t("outlineNewLine")}
                  disabled={!editable}
                  onChange={(event) => update(index, { title: event.target.value })}
                  onKeyDown={(event) => onKey(event, index)}
                />
                {own && own.hours.length > 0 && line.estimate !== undefined && <span className="outline-hours">{line.estimate} h</span>}
                {editable && (
                  <span className="outline-moves">
                    <button
                      type="button"
                      className="icon-button small"
                      disabled={!canOutdent(lines, index)}
                      title={t("outlineOutdent")}
                      aria-label={t("outlineOutdent")}
                      onClick={() => move(index, false)}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      className="icon-button small"
                      disabled={!canIndent(lines, index, levels)}
                      title={t("outlineIndent")}
                      aria-label={t("outlineIndent")}
                      onClick={() => move(index, true)}
                    >
                      →
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  className={`icon-button small draft-toggle ${expanded ? "open" : ""}`}
                  aria-expanded={expanded}
                  aria-label={expanded ? t("intakeCollapse") : t("intakeExpand")}
                  onClick={() => setOpen(expanded ? undefined : line.key)}
                >
                  <IconChevron size={14} />
                </button>
              </div>
              {expanded && (
                <div className="draft-detail">
                  <div className="field">
                    <label htmlFor={`outline-desc-${line.key}`}>{t("intakeDescription")}</label>
                    <textarea
                      id={`outline-desc-${line.key}`}
                      className="input"
                      rows={3}
                      value={line.description || ""}
                      disabled={!editable}
                      onChange={(event) => update(index, { description: event.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`outline-ac-${line.key}`}>{t("intakeCriteria")}</label>
                    <textarea
                      id={`outline-ac-${line.key}`}
                      className="input"
                      rows={3}
                      value={line.criteria || ""}
                      disabled={!editable}
                      placeholder={t("intakeCriteriaPlaceholder")}
                      onChange={(event) => update(index, { criteria: event.target.value })}
                    />
                  </div>
                  {own && taskLabels && (own.hours.length > 0 || own.activity) && (
                    <div className="outline-task-fields">
                      {own.hours.length > 0 && (
                        <div className="field">
                          <label htmlFor={`outline-hours-${line.key}`}>{taskLabels.hours}</label>
                          <input
                            id={`outline-hours-${line.key}`}
                            className="input"
                            type="number"
                            min={0}
                            max={999}
                            step={0.5}
                            value={line.estimate ?? ""}
                            disabled={!editable}
                            onChange={(event) => {
                              const hours = event.target.value === "" ? undefined : Number(event.target.value);
                              update(index, { estimate: hours !== undefined && Number.isFinite(hours) && hours >= 0 ? hours : undefined });
                            }}
                          />
                        </div>
                      )}
                      {own.activity && (
                        <div className="field">
                          <label htmlFor={`outline-activity-${line.key}`}>{taskLabels.activity}</label>
                          <select
                            id={`outline-activity-${line.key}`}
                            className="input"
                            value={line.activity || ""}
                            disabled={!editable}
                            onChange={(event) => update(index, { activity: event.target.value || undefined })}
                          >
                            <option value="">{taskLabels.none}</option>
                            {[...new Set([...(own.activities || []), ...(line.activity ? [line.activity] : [])])].map((activity) => (
                              <option key={activity} value={activity}>
                                {activity}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                  {editable && lines.length > 1 && (
                    <button type="button" className="btn btn-ghost small" onClick={() => remove(index, false)}>
                      <IconTrash size={14} />
                      {t("intakeRemove")}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editable && (
        <div className="intake-actions">
          <button type="button" className="btn btn-primary" disabled={!named || !root.id || !actions?.propose} onClick={create}>
            <IconCheck size={14} />
            {t("outlineCreate", { count: named })}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={lines.length >= MAX_OUTLINE_LINES}
            onClick={() => add(lines.length - 1)}
          >
            <IconPlus size={14} />
            {t("outlineAddLine")}
          </button>
          {tools?.({ lines, setLines, editable })}
        </div>
      )}
      {proposed && <p className="hint">{t("intakeProposed")}</p>}
    </Card>
  );
}
