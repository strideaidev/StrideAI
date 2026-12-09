import * as React from "react";
import { Capability, capabilities, KIND_LABELS, quickStarts, ROLE_LABELS, SuggestedCard } from "../assistant/explore";
import { MessageKey, t } from "../i18n";
import { Role, ROLES } from "../settings/settingsStore";
import {
  IconBeaker,
  IconBoard,
  IconBranch,
  IconCalendar,
  IconChart,
  IconComment,
  IconDownload,
  IconEdit,
  IconPin,
  IconPipeline,
  IconPullRequest,
  IconUpload,
  IconUsers,
} from "./icons";

type IconType = (props: { size?: number }) => React.JSX.Element;

const KIND_ICONS: Record<Capability["kind"], IconType> = {
  chart: IconChart,
  board: IconBoard,
  document: IconDownload,
  session: IconUsers,
  change: IconEdit,
  answer: IconComment,
};

/** Each role gets its own icon, so the row reads at a glance. */
const ROLE_ICONS: Record<Role, IconType> = {
  developer: IconBranch,
  devops: IconPipeline,
  tester: IconBeaker,
  scrumMaster: IconUsers,
  productOwner: IconBoard,
  manager: IconChart,
  rte: IconCalendar,
};

/** The general suggestions, by their title key: what each gives back, so its icon and colour say so. */
const GENERAL: Partial<Record<MessageKey, { kind: Capability["kind"]; icon?: IconType }>> = {
  suggestExplainTitle: { kind: "document", icon: IconComment },
  suggestBreakdownTitle: { kind: "change" },
  suggestStandupTitle: { kind: "session" },
  suggestHealthTitle: { kind: "chart" },
  suggestReviewTitle: { kind: "board", icon: IconPullRequest },
  suggestPipelinesTitle: { kind: "chart", icon: IconPipeline },
  suggestReleaseTitle: { kind: "document" },
  suggestRefineTitle: { kind: "change" },
};

/** How many suggestions show before a role is picked; a role shows all of its quick starts. Everything else is one click away. */
const SHOWN = 4;
const SHOWN_FOR_ROLE = 6;

export interface StartScreenProps {
  /** Team prompts and the page's general suggestions; pinned team prompts come first. */
  suggested: SuggestedCard[];
  role: Role | "";
  onRole: (role: Role | "") => void;
  onPick: (prompt: string, edit: boolean) => void;
  /** Puts the cursor in the message box. */
  onAsk: () => void;
  /** Opens the file picker for Backlog from a document; without it that way in is left out. */
  onUpload?: () => void;
  /** A file dropped on the Backlog from a document card. */
  onFiles?: (files: File[]) => void;
  /** Shows the file types and how to bring a file from SharePoint, OneDrive or Teams. */
  onUploadHelp?: () => void;
  /** Opens the Workbench; without it that way in is left out. */
  onWorkbench?: () => void;
  /** Opens everything StrideAI can do. */
  onExplore: () => void;
  disabled?: boolean;
}

type Row = {
  key: string;
  title: string;
  detail: string;
  kind: Capability["kind"];
  icon: IconType;
  /** What the action gives back, in words, where that is known: shown on hover and read out. */
  gives?: string;
  run: () => void;
};

/** The empty chat: three ways in, each in its own colour, a one-line role picker, and four suggestions for the role. */
export function StartScreen({
  suggested,
  role,
  onRole,
  onPick,
  onAsk,
  onUpload,
  onFiles,
  onUploadHelp,
  onWorkbench,
  onExplore,
  disabled,
}: StartScreenProps): React.JSX.Element {
  const [over, setOver] = React.useState(false);
  const total = capabilities().filter((item) => !item.upload || !!onUpload).length;
  const pinned: Row[] = suggested
    .filter((item) => item.pinned)
    .map((item) => ({
      key: item.key,
      title: item.title,
      detail: item.detail,
      kind: "answer",
      icon: IconPin,
      run: () => onPick(item.prompt, false),
    }));
  const rows: Row[] = role
    ? quickStarts(role).map((item) => ({
        key: item.id,
        title: item.title,
        detail: item.detail,
        kind: item.kind,
        icon: item.upload ? IconUpload : KIND_ICONS[item.kind],
        gives: t(KIND_LABELS[item.kind]),
        run: () => (item.upload ? onUpload?.() : onPick(item.prompt, item.edit)),
      }))
    : suggested
        .filter((item) => !item.pinned)
        .map((item) => {
          const known = GENERAL[item.key as MessageKey];
          const kind = known?.kind || "answer";
          return {
            key: item.key,
            title: item.title,
            detail: item.detail,
            kind,
            icon: known?.icon || KIND_ICONS[kind],
            run: () => onPick(item.prompt, false),
          };
        });
  const shown = [...pinned, ...rows].slice(0, role ? SHOWN_FOR_ROLE : SHOWN);
  return (
    <div className="start-screen">
      <div className="start-doors">
        <div className="start-door tone-ask">
          <span className="start-door-icon" aria-hidden="true">
            <IconComment size={20} />
          </span>
          <strong>{t("startAskTitle")}</strong>
          <span className="start-door-body">{t("startAskBody")}</span>
          <button type="button" className="start-door-action" onClick={onAsk}>
            {t("startAskAction")} ↓
          </button>
        </div>
        {onUpload && (
          <div
            className={`start-door tone-doc ${over ? "over" : ""}`}
            onDragOver={(event) => {
              if (!onFiles || disabled || !event.dataTransfer.types.includes("Files")) return;
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
              if (!onFiles || disabled) return;
              event.preventDefault();
              setOver(false);
              onFiles(Array.from(event.dataTransfer.files));
            }}
          >
            <span className="start-door-icon" aria-hidden="true">
              <IconUpload size={20} />
            </span>
            <strong>{t("capBacklogDocTitle")}</strong>
            <span className="start-door-body">{t("startDocBody")}</span>
            <button type="button" className="start-door-action" disabled={disabled} onClick={onUpload}>
              {t("chooseFile")}
            </button>
            {onUploadHelp && (
              <button type="button" className="start-door-help" onClick={onUploadHelp}>
                {t("startDocHelp")}
              </button>
            )}
          </div>
        )}
        {onWorkbench && (
          <div className="start-door tone-bulk">
            <span className="start-door-icon" aria-hidden="true">
              <IconBoard size={20} />
            </span>
            <strong>{t("startBulkTitle")}</strong>
            <span className="start-door-body">{t("startBulkBody")}</span>
            <button type="button" className="start-door-action" disabled={disabled} onClick={onWorkbench}>
              {t("startBulkAction")}
            </button>
          </div>
        )}
      </div>
      <div className="start-roles" role="group" aria-label={t("startRoleQuestion")}>
        <strong>{t("startRoleQuestion")}</strong>
        {ROLES.map((item) => {
          const Icon = ROLE_ICONS[item];
          return (
            <button
              type="button"
              key={item}
              className={`start-role ${role === item ? "on" : ""}`}
              aria-pressed={role === item}
              onClick={() => onRole(role === item ? "" : item)}
            >
              <Icon size={13} />
              {t(ROLE_LABELS[item])}
            </button>
          );
        })}
      </div>
      <div className="start-popular-head">
        <strong>{role ? t("startForRole", { role: t(ROLE_LABELS[role]) }) : t("startPopular")}</strong>
        <span className="spacer" />
        <button type="button" className="link-button" onClick={onExplore}>
          {t("startAllActions", { count: total })} →
        </button>
      </div>
      <div className="start-rows">
        {shown.map((row) => {
          const Icon = row.icon;
          return (
            <button type="button" className="start-row" key={row.key} title={row.gives} disabled={disabled} onClick={row.run}>
              <span className={`explore-icon kind-${row.kind}`} aria-hidden="true">
                <Icon size={15} />
              </span>
              <span className="start-row-text">
                <strong>{row.title}</strong>
                <span>{row.detail}</span>
              </span>
              {row.gives && <span className="sr-only">{row.gives}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
