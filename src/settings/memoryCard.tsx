import * as React from "react";
import { IconTrash } from "../chat/icons";
import { getLanguage, t } from "../i18n";
import { AdoProject } from "../platform/ado";
import { errorText } from "../lib/errors";
import { FeedbackSettings } from "../features/teamMemory/feedbackSettings";
import { cacheStats, CacheStats, clearNotes, deleteNote, invalidate, listNotes, Note } from "../platform/cache";

/** What the assistant learned (saved notes), this person's search feedback and the cached project data, all stored in this browser. */
export function MemoryCard({ project }: { project: AdoProject }): React.JSX.Element {
  const prefix = `${project.id}|`;
  const [notes, setNotes] = React.useState<Note[]>(() => listNotes(project.id));
  const [stats, setStats] = React.useState<CacheStats>();
  const [cleared, setCleared] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [clearError, setClearError] = React.useState("");
  React.useEffect(() => {
    void cacheStats(prefix).then(setStats);
  }, [prefix]);

  const remove = (id: string) => {
    deleteNote(project.id, id);
    setNotes(listNotes(project.id));
  };
  const forgetAll = () => {
    clearNotes(project.id);
    setNotes([]);
  };
  const clearCache = async () => {
    setClearing(true);
    setClearError("");
    try {
      await invalidate(prefix);
      setStats(await cacheStats(prefix));
      setCleared(true);
    } catch (error) {
      // The browser may block storage for this page, for example in a private window.
      setCleared(false);
      setClearError(errorText(error));
    } finally {
      setClearing(false);
    }
  };
  const date = (time: number) => new Date(time).toLocaleDateString(getLanguage(), { day: "numeric", month: "short", year: "numeric" });

  return (
    <section className="card">
      <h2>{t("memoryTitle")}</h2>
      <p className="hint">{t("memoryHint")}</p>
      <h3 className="subheading">{t("memoryNotesTitle", { count: notes.length })}</h3>
      {notes.length ? (
        <ul className="note-list">
          {notes.map((note) => (
            <li key={note.id}>
              <div className="note-body">
                {note.topic && <span className="type-badge">{note.topic}</span>}
                <span className="note-text">{note.text}</span>
                <small>{date(note.updatedAt)}</small>
              </div>
              <button
                type="button"
                className="icon-button small"
                aria-label={t("forgetNote")}
                title={t("forgetNote")}
                onClick={() => remove(note.id)}
              >
                <IconTrash size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">{t("notesEmpty")}</p>
      )}
      {notes.length > 1 && (
        <button type="button" className="link-button subtle" onClick={forgetAll}>
          {t("forgetAllNotes")}
        </button>
      )}

      <FeedbackSettings key={project.id} projectId={project.id} />

      <h3 className="subheading">{t("cacheTitle")}</h3>
      <p className="hint">{t("cacheHint")}</p>
      <div className="cache-row">
        {stats && <span>{t("cacheEntries", { count: stats.entries })}</span>}
        <span className="spacer" />
        {cleared && (
          <span className="status ok" role="status">
            {t("cacheCleared")}
          </span>
        )}
        {clearError && (
          <span className="status error" role="alert">
            {clearError}
          </span>
        )}
        <button type="button" className="btn" disabled={clearing} onClick={() => void clearCache()}>
          {t("clearCache")}
        </button>
      </div>
    </section>
  );
}
