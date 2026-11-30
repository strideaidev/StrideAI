import * as React from "react";
import { t } from "../i18n";
import { friendlyError } from "./friendlyError";

/** An error as a plain sentence, with the original text under Details when it adds anything. */
export function ErrorNote({ error }: { error: unknown }): React.JSX.Element {
  const friendly = friendlyError(error);
  return (
    <div className="error-text error-note" role="alert">
      <p>{friendly.key ? t(friendly.key) : friendly.text}</p>
      {friendly.detail && (
        <details>
          <summary>{t("errorDetails")}</summary>
          <code>{friendly.detail}</code>
        </details>
      )}
    </div>
  );
}
