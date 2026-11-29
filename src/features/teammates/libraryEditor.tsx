import * as React from "react";
import { t } from "../../i18n";
import type { AdoProject } from "../../platform/ado";
import { IconDownload, IconPlus, IconTrash } from "../../chat/icons";
import { saveFile } from "../../chat/charts";
import { errorText } from "../../lib/errors";
import { deleteLibraryFile, fileDocId, LibraryFile, libraryFileName, libraryPath, saveLibraryFile } from "./libraryStore";
import { KnownNames, parsePlaybook, parseTeammate } from "./spec";

export const AGENT_TEMPLATE = `---
name: Product Owner
description: Keeps the backlog valuable and ready
tools: read-only
skills: [backlog, sprints]
---
You help the team keep a healthy backlog.

- Ask what outcome a request serves before writing stories.
- Write acceptance criteria as testable statements.
`;

export const SKILL_TEMPLATE = `---
name: Story splitting
description: How to split a large story into small, independently valuable ones
match: [split, "too big", smaller stories]
---
When a story is too large, split it along workflow steps first, then business rules, then data variations.

- Each resulting story must deliver something a user can see or use on its own.
- Propose the split as a list first and create the items only after the person agrees.
`;

interface Draft {
  kind: LibraryFile["kind"];
  id: string;
  content: string;
  /** The saved file this draft edits; undefined for a new one. */
  existing?: LibraryFile;
}

/** Validates a draft the way the loader will, so people see the same messages before saving. */
export function validateDraft(draft: Pick<Draft, "kind" | "id" | "content">, known: KnownNames): { name?: string; issues: string[] } {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(draft.id)) return { issues: [t("libraryBadId")] };
  const source = { repository: "StrideAI", repositoryId: "", path: libraryPath({ kind: draft.kind, id: draft.id }), commit: "draft" };
  if (draft.kind === "agent") {
    const result = parseTeammate(source, draft.content, known);
    return { name: result.teammate?.name, issues: result.issues };
  }
  const result = parsePlaybook(source, draft.content, known);
  return { name: result.playbook?.name, issues: result.issues };
}

/** The ID a file gets from its name field or its file name. */
export function suggestId(content: string, fileName?: string): string {
  const name = /^name:\s*(.+)$/m.exec(content.split(/^---$/m)[1] || "")?.[1] || fileName?.replace(/\.(agent|skill)?\.?md$/i, "") || "";
  return name
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function LibraryEditor({
  project,
  userName,
  files,
  known,
  canManage,
  onChanged,
}: {
  project: AdoProject;
  userName: string;
  files: LibraryFile[];
  known: KnownNames;
  canManage: boolean;
  onChanged: () => void;
}): React.JSX.Element {
  const [draft, setDraft] = React.useState<Draft>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const fileRef = React.useRef<HTMLInputElement>(null);
  const sorted = [...files].sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
  const check = draft ? validateDraft(draft, known) : undefined;
  const idTaken = !!draft && !draft.existing && files.some((file) => file.id === fileDocId(draft.kind, draft.id));

  const startNew = (kind: LibraryFile["kind"]) => {
    const content = kind === "agent" ? AGENT_TEMPLATE : SKILL_TEMPLATE;
    setDraft({ kind, id: kind === "agent" ? "product-owner" : "story-splitting", content });
    setError("");
  };
  const edit = (file: LibraryFile) => {
    setDraft({ kind: file.kind, id: file.id.replace(/^(agent|skill):/, ""), content: file.content, existing: file });
    setError("");
  };
  const save = async () => {
    if (!draft || !check || check.issues.some((issue) => /not a valid|no instructions|larger than|built-in skill/.test(issue)) || idTaken)
      return;
    setBusy(true);
    setError("");
    try {
      await saveLibraryFile(
        project.id,
        { id: fileDocId(draft.kind, draft.id), kind: draft.kind, content: draft.content, updatedBy: userName },
        userName,
      );
      if (draft.existing && draft.existing.id !== fileDocId(draft.kind, draft.id)) await deleteLibraryFile(project.id, draft.existing.id);
      setDraft(undefined);
      onChanged();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (file: LibraryFile) => {
    setBusy(true);
    setError("");
    try {
      await deleteLibraryFile(project.id, file.id);
      if (draft?.existing?.id === file.id) setDraft(undefined);
      onChanged();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const importFile = async (file: File) => {
    const content = (await file.text()).replace(/\r\n?/g, "\n");
    const kind: LibraryFile["kind"] = /skill\.md$/i.test(file.name) || /^match:/m.test(content) ? "skill" : "agent";
    setDraft({ kind, id: suggestId(content, file.name) || "imported", content });
    setError("");
  };
  const download = (file: LibraryFile) =>
    saveFile(new Blob([file.content], { type: "text/markdown;charset=utf-8" }), libraryFileName(file));

  return (
    <section className="card">
      <h2>{t("libraryTitle")}</h2>
      <p className="hint">{t("libraryHint")}</p>
      {sorted.length > 0 && (
        <div className="teammate-list">
          {sorted.map((file) => (
            <div className="teammate-item library-item" key={file.id}>
              <strong>
                {file.id.replace(/^(agent|skill):/, "")}{" "}
                <em className="lens-tag">{t(file.kind === "agent" ? "libraryKindAgent" : "libraryKindSkill")}</em>
              </strong>
              <span className="lens-actions">
                <button
                  type="button"
                  className="icon-button small"
                  aria-label={t("libraryDownload")}
                  title={t("libraryDownload")}
                  onClick={() => download(file)}
                >
                  <IconDownload size={14} />
                </button>
                {canManage && (
                  <>
                    <button type="button" className="link-button" disabled={busy} onClick={() => edit(file)}>
                      {t("healthEdit")}
                    </button>
                    <button
                      type="button"
                      className="icon-button small"
                      aria-label={t("libraryDelete")}
                      title={t("libraryDelete")}
                      disabled={busy}
                      onClick={() => void remove(file)}
                    >
                      <IconTrash size={14} />
                    </button>
                  </>
                )}
              </span>
              <span className="teammate-source">
                {libraryPath(file)}
                {file.updatedBy
                  ? ` · ${t("libraryUpdatedBy", { name: file.updatedBy, date: new Date(file.updatedAt).toLocaleDateString() })}`
                  : ""}
              </span>
            </div>
          ))}
        </div>
      )}
      {!sorted.length && <p className="hint">{t("libraryEmpty")}</p>}
      {canManage && !draft && (
        <div className="teammate-actions">
          <button type="button" className="btn btn-ghost" onClick={() => startNew("agent")}>
            <IconPlus size={14} />
            {t("libraryNewAgent")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => startNew("skill")}>
            <IconPlus size={14} />
            {t("libraryNewSkill")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
            {t("libraryImport")}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".md,text/markdown"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = "";
            }}
          />
        </div>
      )}
      {canManage && draft && check && (
        <div className="library-editor">
          <div className="field-row">
            <div className="field">
              <label htmlFor="library-kind">{t("libraryKind")}</label>
              <select
                id="library-kind"
                className="input"
                value={draft.kind}
                disabled={!!draft.existing}
                onChange={(event) => setDraft({ ...draft, kind: event.target.value as LibraryFile["kind"] })}
              >
                <option value="agent">{t("libraryKindAgent")}</option>
                <option value="skill">{t("libraryKindSkill")}</option>
              </select>
            </div>
            <div className="field grow">
              <label htmlFor="library-id">{t("libraryId")}</label>
              <input
                id="library-id"
                className="input"
                value={draft.id}
                maxLength={64}
                onChange={(event) => setDraft({ ...draft, id: event.target.value.toLowerCase() })}
              />
              <small className="hint">{t("libraryIdHint", { path: libraryPath({ kind: draft.kind, id: draft.id || "<id>" }) })}</small>
            </div>
          </div>
          <div className="field">
            <label htmlFor="library-content">{t("libraryContent")}</label>
            <textarea
              id="library-content"
              className="input library-content"
              rows={16}
              spellCheck={false}
              value={draft.content}
              onChange={(event) => setDraft({ ...draft, content: event.target.value })}
            />
          </div>
          <ul className="teammate-issues">
            {idTaken && <li>{t("libraryIdTaken")}</li>}
            {check.issues.map((issue, index) => (
              <li key={index}>{issue}</li>
            ))}
            {!check.issues.length && !idTaken && check.name && <li className="ok">{t("libraryLooksGood", { name: check.name })}</li>}
          </ul>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <div className="teammate-actions">
            <button type="button" className="btn btn-primary" disabled={busy || idTaken || !check.name} onClick={() => void save()}>
              {busy ? t("loading") : t("librarySave")}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDraft(undefined)}>
              {t("libraryCancel")}
            </button>
            <span className="hint">{t("libraryApplies")}</span>
          </div>
        </div>
      )}
    </section>
  );
}
