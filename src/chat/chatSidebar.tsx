import * as React from "react";
import { Conversation } from "../assistant/conversations";
import { t } from "../i18n";
import { IconAlert, IconChart, IconPlus, IconSettings, IconTeammate, IconTrash, IconUpload, IconUsers } from "./icons";

function groupByDate(conversations: Conversation[]): { label: string; items: Conversation[] }[] {
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const day = 86400000;
  const groups: { label: string; items: Conversation[] }[] = [
    { label: t("today"), items: [] },
    { label: t("yesterday"), items: [] },
    { label: t("previous7"), items: [] },
    { label: t("older"), items: [] },
  ];
  for (const conversation of conversations) {
    const at = conversation.updatedAt;
    const group = at >= startOfToday ? 0 : at >= startOfToday - day ? 1 : at >= startOfToday - 7 * day ? 2 : 3;
    groups[group].items.push(conversation);
  }
  return groups.filter((group) => group.items.length);
}

export interface ChatSidebarProps {
  conversations: Conversation[];
  /** The open chat, or undefined while settings or a new chat is shown. */
  activeId?: string;
  userName: string;
  settingsOpen: boolean;
  teamOpen?: boolean;
  onOpenTeam?: () => void;
  qualityOpen?: boolean;
  onOpenQuality?: () => void;
  onNew: () => void;
  /** Starts a backlog from a document the person picks; the row is left out without it. */
  onBacklogDoc?: () => void;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
  onOpenSettings: () => void;
}

export function ChatSidebar({
  conversations,
  activeId,
  userName,
  settingsOpen,
  teamOpen,
  onOpenTeam,
  qualityOpen,
  onOpenQuality,
  onNew,
  onBacklogDoc,
  onOpen,
  onRemove,
  onOpenSettings,
}: ChatSidebarProps): React.JSX.Element {
  const firstName = userName.split(" ")[0];
  return (
    <aside className="sidebar" aria-label={t("chatHistory")}>
      <div className="sidebar-top">
        <button type="button" className="new-chat" onClick={onNew}>
          <IconPlus size={16} />
          {t("newChat")}
        </button>
        {onBacklogDoc && (
          <button type="button" className="sidebar-link" title={t("capBacklogDocDetail")} onClick={onBacklogDoc}>
            <IconUpload size={16} />
            <span className="sidebar-link-text">{t("capBacklogDocTitle")}</span>
          </button>
        )}
        {onOpenQuality && (
          <button
            type="button"
            className={`sidebar-link ${qualityOpen ? "active" : ""}`}
            aria-current={qualityOpen ? "page" : undefined}
            title={t("rolesTitle")}
            onClick={onOpenQuality}
          >
            <IconChart size={16} />
            <span className="sidebar-link-text">{t("rolesTitle")}</span>
          </button>
        )}
      </div>
      <nav className="history">
        {!conversations.length && <p className="history-empty">{t("historyEmpty")}</p>}
        {groupByDate(conversations).map((group) => (
          <div className="history-group" key={group.label}>
            <div className="history-label">{group.label}</div>
            {group.items.map((conversation) => (
              <div className={`history-item ${conversation.id === activeId ? "active" : ""}`} key={conversation.id}>
                <button type="button" className="history-open" onClick={() => onOpen(conversation.id)} title={conversation.title}>
                  {conversation.pending?.length ? <span className="history-badge" title={t("waitingForYourApproval")} /> : null}
                  {conversation.watch && (
                    <span className="history-shared" title={t("watchLabel")} aria-label={t("watchLabel")}>
                      <IconAlert size={12} />
                    </span>
                  )}
                  {conversation.shared && (
                    <span className="history-shared" title={t("sharedLabel")} aria-label={t("sharedLabel")}>
                      <IconUsers size={12} />
                    </span>
                  )}
                  {conversation.title}
                </button>
                <button
                  type="button"
                  className="icon-button small history-delete"
                  aria-label={t("deleteChat", { title: conversation.title })}
                  onClick={() => onRemove(conversation.id)}
                >
                  <IconTrash size={14} />
                </button>
              </div>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-footer">
        <span className="user-avatar" aria-hidden="true">
          {(firstName[0] || "?").toUpperCase()}
        </span>
        <span className="user-name" title={userName}>
          {userName || t("you")}
        </span>
        {onOpenTeam && (
          <button
            type="button"
            className={`icon-button ${teamOpen ? "active" : ""}`}
            aria-label={t("teamTitle")}
            title={t("teamTitle")}
            onClick={onOpenTeam}
          >
            <IconTeammate size={17} />
          </button>
        )}
        <button
          type="button"
          className={`icon-button ${settingsOpen ? "active" : ""}`}
          aria-label={t("settings")}
          title={t("settings")}
          onClick={onOpenSettings}
        >
          <IconSettings size={17} />
        </button>
      </div>
    </aside>
  );
}
