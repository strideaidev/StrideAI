import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, rows } from "../../chat/cards";
import { IconCopy, IconSave, IconStar } from "../../chat/icons";
import { Markdown } from "../../chat/markdown";
import { t } from "../../i18n";
import { WRITE_RELEASE_NOTES } from "../oneClick/definitions";
import { Entry, NoteItem, Notes, notesMarkdown } from "./releaseNotes";

export const releaseNotesCards: CardModule = {
  tools: [WRITE_RELEASE_NOTES],
  render: (name, data) =>
    name === WRITE_RELEASE_NOTES && Array.isArray(data.entries) && data.sprint ? <ReleaseNotesCard data={data} /> : null,
};

function ReleaseNotesCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const sprint = (data.sprint || {}) as { name?: string; path?: string };
  const sprints = rows<{ name: string; path: string }>(data.sprints);
  const items = rows<NoteItem>(data.items);
  const entries = rows<Entry>(data.entries);
  const skipped = rows<{ id: number; title: string }>(data.skipped);
  const [chosen, setChosen] = React.useState<Set<number>>(() => new Set(items.map((item) => item.id)));
  const [copied, setCopied] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const title = t("notesTitle", { sprint: sprint.name || "" });
  const notes: Notes = { intro: String(data.intro || ""), highlights: rows<string>(data.highlights), entries };
  const markdown = notesMarkdown(
    { title, highlights: t("notesHighlights"), fixed: t("notesFixed"), other: t("notesOther") },
    notes,
    items,
    chosen,
  );
  const toggle = (id: number, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };
  const copy = () => {
    void navigator.clipboard
      ?.writeText(markdown)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };
  const save = () => {
    if (!actions?.propose) return;
    actions.propose("save_wiki_page", {
      path: `/${t("notesWikiFolder")}/${(sprint.name || "Sprint").replace(/[\\/]/g, "-")}`,
      content: markdown,
    });
    setSaved(true);
  };
  return (
    <Card icon={<IconStar size={16} />} title={title} meta={String(data.team || "")}>
      <div className="oneclick-body">
        {actions?.run && sprints.length > 1 && (
          <label className="improve-language">
            <span>{t("notesSprint")}</span>
            <select
              className="studio-option"
              value={sprint.path || ""}
              onChange={(event) => actions.run?.(WRITE_RELEASE_NOTES, { sprint: event.target.value, team: data.team })}
            >
              {sprints.map((entry) => (
                <option key={entry.path} value={entry.path}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {items.length === 0 ? (
          <p className="hint">{String(data.brief || "")}</p>
        ) : (
          <>
            <details className="estimate-section">
              <summary>{t("notesPick", { chosen: chosen.size, total: items.length })}</summary>
              <ul className="improve-missing">
                {items.map((item) => (
                  <li key={item.id}>
                    <label>
                      <input type="checkbox" checked={chosen.has(item.id)} onChange={(event) => toggle(item.id, event.target.checked)} />
                      <span>
                        #{item.id} {entries.find((entry) => entry.id === item.id)?.title || item.title}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </details>
            <div className="approval-preview describe-preview">
              <Markdown text={markdown} />
            </div>
          </>
        )}
        {skipped.length > 0 && <p className="hint">{t("notesSkipped", { list: skipped.map((item) => `#${item.id}`).join(", ") })}</p>}
        {items.length > 0 && (
          <div className="intake-actions">
            <button type="button" className="btn" onClick={copy} disabled={!chosen.size}>
              <IconCopy size={14} />
              {copied ? t("notesCopied") : t("notesCopy")}
            </button>
            {actions?.propose && !saved && (
              <button type="button" className="btn" onClick={save} disabled={!chosen.size}>
                <IconSave size={14} />
                {t("notesSaveWiki")}
              </button>
            )}
          </div>
        )}
        {saved && <p className="hint">{t("intakeProposed")}</p>}
      </div>
    </Card>
  );
}
