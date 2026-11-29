import * as React from "react";
import { t } from "../i18n";
import { IconAlert, IconKey, IconSettings, IconSpark } from "./icons";

export interface ChatWelcomeProps {
  firstName: string;
  intro: string;
  /** Why Azure DevOps or the settings could not be read, if they couldn't. */
  problem?: string;
  onCheckSetup: () => void;
  hasModels: boolean;
  canManage?: boolean;
  onSetUp: () => void;
  /** The connection that still needs this person's key, if any. */
  keyConnectionName?: string;
  onSaveKey: (key: string) => Promise<boolean>;
  /** The suggestions, shown once everything is set up. */
  children?: React.ReactNode;
}

export function ChatWelcome({
  firstName,
  intro,
  problem,
  onCheckSetup,
  hasModels,
  canManage,
  onSetUp,
  keyConnectionName,
  onSaveKey,
  children,
}: ChatWelcomeProps): React.JSX.Element {
  const [keyDraft, setKeyDraft] = React.useState("");
  const submitKey = async (event: React.FormEvent) => {
    event.preventDefault();
    if (await onSaveKey(keyDraft.trim())) setKeyDraft("");
  };
  return (
    <div className="empty">
      <div className="empty-logo">
        <IconSpark size={26} />
      </div>
      <h1>{firstName ? t("greetingName", { name: firstName }) : t("greeting")}</h1>
      <p>{intro}</p>
      {problem && (
        <div className="error-block setup-problem" role="alert">
          <IconAlert size={18} />
          <span className="grow">{t("adoProblem", { error: problem })}</span>
          <button type="button" className="btn btn-ghost" onClick={onCheckSetup}>
            {t("checkSetupTitle")}
          </button>
        </div>
      )}
      {!hasModels ? (
        <div className="setup-card">
          <IconSettings size={20} />
          <div>
            <strong>{canManage === false ? t("notSetUpTitle") : t("connectTitle")}</strong>
            <span>{canManage === false ? t("notSetUpBody") : t("connectBody")}</span>
          </div>
          {canManage !== false && (
            <button type="button" className="btn btn-primary" onClick={onSetUp}>
              {t("setUp")}
            </button>
          )}
        </div>
      ) : keyConnectionName ? (
        <form className="setup-card" onSubmit={(event) => void submitKey(event)}>
          <IconKey size={20} />
          <div className="grow">
            <strong>{t("addKeyTitleFor", { name: keyConnectionName })}</strong>
            <span>{t("addKeyBody")}</span>
            <input
              className="input"
              type="password"
              autoComplete="off"
              value={keyDraft}
              onChange={(event) => setKeyDraft(event.target.value)}
              placeholder={t("pasteYourKey")}
              aria-label={t("apiKey")}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={!keyDraft.trim()}>
            {t("save")}
          </button>
        </form>
      ) : (
        children
      )}
    </div>
  );
}
