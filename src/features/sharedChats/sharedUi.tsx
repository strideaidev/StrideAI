import * as React from "react";
import { t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { IconClose, IconUsers } from "../../chat/icons";
import { SharedInfo } from "./shared";
import { Contact, listContacts, trustKey } from "./sharedStore";

interface ShareDialogProps {
  projectId: string;
  me: string;
  /** People already in the chat, when adding more. */
  members?: string[];
  busy: boolean;
  onShare(people: Contact[]): void;
  onClose(): void;
}

/** Picks the people to share a chat with: everyone in the project who has opened StrideAI. */
export function ShareDialog({ projectId, me, members = [], busy, onShare, onClose }: ShareDialogProps): React.JSX.Element {
  const [contacts, setContacts] = React.useState<Contact[]>();
  const [problem, setProblem] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const isMember = React.useEffectEvent((id: string) => members.includes(id));
  React.useEffect(() => {
    let active = true;
    listContacts(projectId, me)
      .then((list) => {
        if (active) setContacts(list.filter((contact) => !isMember(contact.id)));
      })
      .catch((error: unknown) => {
        if (active) setProblem(errorText(error));
      });
    return () => {
      active = false;
    };
  }, [projectId, me]);
  const shown = (contacts || []).filter((contact) => contact.name.toLowerCase().includes(search.trim().toLowerCase()));
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <div
      className="share-dialog"
      role="dialog"
      aria-label={t("shareTitle")}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="share-head">
        <IconUsers size={16} />
        <strong className="grow">{members.length ? t("sharedAddPeople") : t("shareTitle")}</strong>
        <button type="button" className="icon-button small" aria-label={t("close")} title={t("close")} onClick={onClose}>
          <IconClose size={15} />
        </button>
      </div>
      <p className="share-note">{t("shareWarning")}</p>
      <input
        className="input"
        type="search"
        value={search}
        placeholder={t("shareSearch")}
        aria-label={t("shareSearch")}
        onChange={(event) => setSearch(event.target.value)}
        autoFocus
      />
      <div className="share-list" role="group" aria-label={t("shareTitle")}>
        {!contacts && !problem && (
          <span className="hint">
            <span className="spinner" /> {t("loading")}
          </span>
        )}
        {problem && <span className="error-text">{problem}</span>}
        {contacts && !shown.length && <span className="hint">{t("shareNoPeople")}</span>}
        {shown.map((contact) => (
          <label
            key={contact.id}
            className={`share-person${contact.changed ? " changed" : ""}`}
            title={contact.changed ? t("shareKeyChanged") : undefined}
          >
            <input
              type="checkbox"
              checked={picked.has(contact.id)}
              disabled={contact.changed || busy}
              onChange={() => toggle(contact.id)}
            />
            <span>
              {contact.name}
              {contact.changed && <small>{t("shareKeyChanged")}</small>}
            </span>
            {contact.changed && (
              <button
                type="button"
                className="link-button"
                disabled={busy}
                onClick={(event) => {
                  event.preventDefault();
                  void trustKey(projectId, contact.id)
                    .then(() => setContacts((list) => list?.map((item) => (item.id === contact.id ? { ...item, changed: false } : item))))
                    .catch((error: unknown) => setProblem(errorText(error)));
                }}
              >
                {t("sharedTrustKey")}
              </button>
            )}
          </label>
        ))}
      </div>
      <div className="share-actions">
        <button type="button" className="btn" onClick={onClose} disabled={busy}>
          {t("cancel")}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !picked.size}
          onClick={() => onShare((contacts || []).filter((contact) => picked.has(contact.id)))}
        >
          {busy ? t("working") : t("shareButton", { count: picked.size })}
        </button>
      </div>
    </div>
  );
}

interface SharedBarProps {
  info: SharedInfo;
  me: string;
  onAdd(): void;
  onEnd(): void;
  onLeave(): void;
}

/** Who a shared chat is with, and the owner's or member's choices. */
export function SharedBar({ info, me, onAdd, onEnd, onLeave }: SharedBarProps): React.JSX.Element {
  const [confirming, setConfirming] = React.useState(false);
  const owner = info.ownerId === me;
  const others = info.members.filter((member) => member.id !== me).map((member) => member.name);
  if (info.ended) {
    return (
      <div className="shared-bar ended" role="status">
        <IconUsers size={15} />
        <span className="grow">{owner ? t("sharedEndedYou") : t("sharedEnded", { name: info.ownerName })}</span>
        {!owner && (
          <button type="button" className="link-button" onClick={onLeave}>
            {t("sharedRemove")}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="shared-bar" role="status">
      <IconUsers size={15} />
      <span className="grow">
        {owner ? t("sharedWith", { names: others.join(", ") }) : t("sharedBy", { name: info.ownerName, count: info.members.length })}
      </span>
      {owner ? (
        <>
          <button type="button" className="link-button" onClick={onAdd}>
            {t("sharedAddPeople")}
          </button>
          <button
            type="button"
            className="link-button danger"
            onClick={() => (confirming ? onEnd() : setConfirming(true))}
            onBlur={() => setConfirming(false)}
          >
            {confirming ? t("sharedEndConfirm") : t("sharedEnd")}
          </button>
        </>
      ) : (
        <button type="button" className="link-button" onClick={onLeave}>
          {t("sharedLeave")}
        </button>
      )}
    </div>
  );
}
