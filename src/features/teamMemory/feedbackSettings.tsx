import * as React from "react";
import { t } from "../../i18n";
import { clearFeedback, ratedAnswers } from "./feedback";

/**
 * Settings > Memory: what this person's thumbs do, how many answers they rated here, and a way to start over.
 * Keyed by project where it is used, so switching projects starts it fresh.
 */
export function FeedbackSettings({ projectId }: { projectId: string }): React.JSX.Element {
  const [count, setCount] = React.useState(() => ratedAnswers(projectId));
  const [reset, setReset] = React.useState(false);
  const clear = () => {
    clearFeedback(projectId);
    setCount(ratedAnswers(projectId));
    setReset(true);
  };
  return (
    <>
      <h3 className="subheading">{t("feedbackSettingsTitle")}</h3>
      <p className="hint">{t("feedbackSettingsHint")}</p>
      <div className="cache-row">
        <span>{count ? t("feedbackSettingsCount", { count }) : t("feedbackSettingsNone")}</span>
        <span className="spacer" />
        {reset && (
          <span className="status ok" role="status">
            {t("feedbackResetDone")}
          </span>
        )}
        <button type="button" className="btn" disabled={!count} onClick={clear}>
          {t("feedbackReset")}
        </button>
      </div>
    </>
  );
}
