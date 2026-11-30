import * as React from "react";
import { IconChevron } from "../../chat/icons";
import { getLanguage, t } from "../../i18n";
import type { Teammate } from "../teammates/spec";
import { Duty, dutyKey, DutyRun, dutyScopeLabel, isDue, nextDue } from "./desk";

export interface DeskEntry {
  teammate: Teammate;
  duty: Duty;
  run?: DutyRun;
}

export function deskEntries(teammates: readonly Teammate[], runs: Record<string, DutyRun>): DeskEntry[] {
  return teammates.flatMap((teammate) => teammate.duties.map((duty) => ({ teammate, duty, run: runs[dutyKey(teammate.id, duty)] })));
}

/** The jobs teammates do on their own: what, for which items, when they last ran, and a button to run one now. */
export function DeskPanel({
  entries,
  waiting,
  disabled,
  onRun,
  onOpen,
  initialOpen,
  auto = false,
  onAuto,
}: {
  /** Whether due duties start by themselves in this browser; off until the person turns it on. */
  auto?: boolean;
  onAuto?: (on: boolean) => void;
  entries: DeskEntry[];
  /** For previews and tests. */
  initialOpen?: boolean;
  /** Desk results with changes still waiting for approval. */
  waiting: number;
  disabled: boolean;
  onRun: (entry: DeskEntry) => void;
  onOpen: (conversationId: string) => void;
}): React.JSX.Element | null {
  const [open, setOpen] = React.useState(() => {
    if (initialOpen !== undefined) return initialOpen;
    try {
      return localStorage.getItem("strideai:desk:open") === "1";
    } catch {
      return false;
    }
  });
  if (!entries.length) return null;
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem("strideai:desk:open", open ? "0" : "1");
    } catch {
      // Storage may be blocked; the panel still toggles for this page.
    }
  };
  const due = entries.filter((entry) => isDue(entry.duty, entry.run)).length;
  const when = (time: number | undefined) =>
    time ? new Date(time).toLocaleString(getLanguage(), { dateStyle: "short", timeStyle: "short" }) : "—";
  return (
    <section className={`studio desk ${open ? "open" : ""}`} aria-label={t("deskTitle")}>
      <button type="button" className="studio-head" aria-expanded={open} onClick={toggle}>
        <strong>{t("deskTitle")}</strong>
        <span className="hint">{waiting ? t("deskWaiting", { count: waiting }) : due ? t("deskDue", { count: due }) : t("deskHint")}</span>
        <span className="spacer" />
        <IconChevron size={14} />
      </button>
      {open && (
        <ul className="desk-list">
          {entries.map((entry) => {
            const key = dutyKey(entry.teammate.id, entry.duty);
            const running = !!entry.run && !entry.run.finishedAt;
            return (
              <li key={key} className="desk-row">
                <div className="desk-text">
                  <strong>
                    {entry.teammate.name} · {t(`deskEvery_${entry.duty.every}` as "deskEvery_day")} · {dutyScopeLabel(entry.duty.scope)}
                  </strong>
                  <span>{entry.duty.task}</span>
                  <small className="muted">
                    {entry.run ? t("deskLastRun", { when: when(Date.parse(entry.run.startedAt)), by: entry.run.by }) : t("deskNeverRan")}
                    {entry.run?.items !== undefined ? ` · ${t("workbenchCount", { count: entry.run.items })}` : ""}
                    {entry.run?.error ? ` · ${entry.run.error}` : ""}
                    {entry.run?.finishedAt ? ` · ${t("deskNext", { when: when(nextDue(entry.duty, entry.run)) })}` : ""}
                  </small>
                </div>
                <div className="desk-actions">
                  {entry.run?.conversationId && (
                    <button type="button" className="link-button" onClick={() => onOpen(entry.run!.conversationId!)}>
                      {t("deskOpenResult")}
                    </button>
                  )}
                  <button type="button" className="btn btn-small" disabled={disabled || running} onClick={() => onRun(entry)}>
                    {running ? t("deskRunning") : t("deskRunNow")}
                  </button>
                </div>
              </li>
            );
          })}
          {onAuto && (
            <li className="desk-note">
              <label>
                <input type="checkbox" checked={auto} onChange={(event) => onAuto(event.target.checked)} /> {t("deskAuto")}
              </label>
            </li>
          )}
          <li className="desk-note hint">{t(auto ? "deskNote" : "deskNoteManual")}</li>
        </ul>
      )}
    </section>
  );
}
