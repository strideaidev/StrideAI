import * as React from "react";
import { Capability, capabilities, quickStarts, ROLE_LABELS, SuggestedCard } from "../assistant/explore";
import { t } from "../i18n";
import { Role, ROLES } from "../settings/settingsStore";
import { IconBoard, IconChart, IconComment, IconDownload, IconEdit, IconGrid, IconPin, IconUpload, IconUsers } from "./icons";

const KIND_ICONS: Record<Capability["kind"], (props: { size?: number }) => React.JSX.Element> = {
  chart: IconChart,
  board: IconBoard,
  document: IconDownload,
  session: IconUsers,
  change: IconEdit,
  answer: IconComment,
};

/** How many starting points the row under the message box shows. */
const SHOWN = 4;

interface StartChipsProps {
  /** Team prompts and suggestions for this page; pinned team prompts come first. */
  suggested: SuggestedCard[];
  role: Role | "";
  onRole: (role: Role | "") => void;
  onPick: (prompt: string, edit: boolean) => void;
  /** Opens the file picker for Backlog from a document; without it the button is left out. */
  onUpload?: () => void;
  /** Why the last file couldn't be used, shown under the buttons. */
  uploadNote?: string;
  /** Opens the Workbench; without it the button is left out. */
  onWorkbench?: () => void;
  /** Opens everything StrideAI can do. */
  onExplore: () => void;
  disabled?: boolean;
}

type Chip = { key: string; title: string; icon: React.JSX.Element; pinned?: boolean; run: () => void };

/** The few starting points under the message box on an empty chat: the person's role picks four, the rest stay one click away. */
export function StartChips({
  suggested,
  role,
  onRole,
  onPick,
  onUpload,
  uploadNote,
  onWorkbench,
  onExplore,
  disabled,
}: StartChipsProps): React.JSX.Element {
  const all = capabilities().filter((item) => !item.upload || !!onUpload);
  const pinned: Chip[] = suggested
    .filter((item) => item.pinned)
    .map((item) => ({
      key: item.key,
      title: item.title,
      icon: <IconPin size={14} />,
      pinned: true,
      run: () => onPick(item.prompt, false),
    }));
  // A role's own board (its first quick start) is named after the role, which reads oddly as a button; the row shows the tasks.
  const starts: Chip[] = role
    ? quickStarts(role)
        .filter((item) => !item.id.startsWith("role"))
        .map((item) => {
          const Icon = item.upload ? IconUpload : KIND_ICONS[item.kind];
          return {
            key: item.id,
            title: item.title,
            icon: <Icon size={14} />,
            run: () => (item.upload ? onUpload?.() : onPick(item.prompt, item.edit)),
          };
        })
    : suggested
        .filter((item) => !item.pinned)
        .map((item) => ({ key: item.key, title: item.title, icon: <IconComment size={14} />, run: () => onPick(item.prompt, false) }));
  const chips = [...pinned, ...starts].slice(0, SHOWN);
  return (
    <div className="start-actions">
      <p className="start-tip">{t("startTip")}</p>
      <div className="start-chips" role="group" aria-label={t("startSuggestionsFor")}>
        {chips.map((chip) => (
          <button
            type="button"
            key={chip.key}
            className={`start-chip ${chip.pinned ? "pinned" : ""}`}
            disabled={disabled}
            onClick={chip.run}
          >
            {chip.icon}
            <span>{chip.title}</span>
          </button>
        ))}
      </div>
      <div className="start-chips quiet">
        {onUpload && (
          <button type="button" className="start-chip" disabled={disabled} onClick={onUpload}>
            <IconUpload size={14} />
            <span>{t("capBacklogDocTitle")}</span>
          </button>
        )}
        {onWorkbench && (
          <button type="button" className="start-chip" disabled={disabled} onClick={onWorkbench}>
            <IconBoard size={14} />
            <span>{t("startWorkbench")}</span>
          </button>
        )}
        <button type="button" className="start-chip" disabled={disabled} onClick={onExplore}>
          <IconGrid size={14} />
          <span>{t("startAllActions", { count: all.length })}</span>
        </button>
      </div>
      {uploadNote && <p className="start-note">{uploadNote}</p>}
      <label className="start-role">
        <span>{t("startSuggestionsFor")}</span>
        <select value={role} onChange={(event) => onRole(event.target.value as Role | "")}>
          <option value="">{t("startEveryone")}</option>
          {ROLES.map((item) => (
            <option key={item} value={item}>
              {t(ROLE_LABELS[item])}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
