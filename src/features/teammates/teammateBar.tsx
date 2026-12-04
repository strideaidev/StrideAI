import * as React from "react";
import { t } from "../../i18n";
import type { Teammate } from "./spec";

/** Chips above the message box to choose who answers: StrideAI itself or one of the team's AI teammates, each marked as AI. */
export function TeammateBar({
  teammates,
  active,
  disabled,
  onChange,
}: {
  teammates: Teammate[];
  active: string | undefined;
  disabled: boolean;
  onChange: (id: string | undefined) => void;
}): React.JSX.Element {
  const current = teammates.find((teammate) => teammate.id === active);
  return (
    <div className="teammate-bar" role="group" aria-label={t("teammatesLabel")}>
      <span className="teammate-bar-label">{t("teammatesLabel")}</span>
      <button
        type="button"
        className={`chip teammate-chip ${!current ? "on" : ""}`}
        aria-pressed={!current}
        disabled={disabled}
        onClick={() => onChange(undefined)}
      >
        StrideAI
      </button>
      {teammates.map((teammate) => (
        <button
          type="button"
          key={teammate.id}
          className={`chip teammate-chip ${teammate.id === current?.id ? "on" : ""}`}
          aria-pressed={teammate.id === current?.id}
          disabled={disabled}
          title={`${t("teammateNotPerson")}. ${teammate.description || `${teammate.source.repository}${teammate.source.path}`}`}
          onClick={() => onChange(teammate.id === current?.id ? undefined : teammate.id)}
        >
          {teammate.name}
          <span className="ai-mark">{t("aiMark")}</span>
        </button>
      ))}
      {current && (
        <span className="teammate-bar-note">
          {t("teammateNotPerson")} · {current.tools ? t("teammateLimitedTools", { count: current.tools.length }) : t("teammateAllTools")}
        </span>
      )}
    </div>
  );
}
