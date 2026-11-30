import * as React from "react";
import { ModelErrorNotice } from "../assistant/modelErrors";
import { t } from "../i18n";
import { IconSettings } from "./icons";

/** A failed model call in plain words: what happened, what to do, and the provider's own message folded away. */
export function ModelErrorBody({
  notice,
  onOpen,
}: {
  notice: ModelErrorNotice;
  onOpen: (tab: "models" | "preferences") => void;
}): React.ReactElement {
  return (
    <div className="grow model-error">
      <p>{notice.text}</p>
      {notice.fix && <p className="model-error-fix">{notice.fix}</p>}
      {notice.open && (
        <button type="button" className="btn btn-ghost" onClick={() => onOpen(notice.open as "models" | "preferences")}>
          <IconSettings size={15} />
          {t("openSettingsButton")}
        </button>
      )}
      <details className="model-error-details">
        <summary>{t("modelErrDetails")}</summary>
        <code>{notice.detail}</code>
      </details>
    </div>
  );
}
