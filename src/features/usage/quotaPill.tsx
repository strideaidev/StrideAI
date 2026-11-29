import * as React from "react";
import { t } from "../../i18n";
import type { LimitStatus } from "./usage";

export interface QuotaView {
  /** Short text for the pill, e.g. "73 % of limit". */
  label: string;
  /** Share used of the governing limit, when one exists. */
  ratio?: number;
  /** Hover text with the full picture. */
  tooltip: string;
  tone: "" | "warning" | "bad";
}

const tone = (ratio?: number): QuotaView["tone"] => (ratio === undefined ? "" : ratio >= 1 ? "bad" : ratio >= 0.8 ? "warning" : "");

/** What the pill shows for the extension's own monthly limits (own-key connections). */
export function limitQuotaView(status: LimitStatus, detail: string, teamName: string): QuotaView {
  const percent = Math.floor(Math.min(1, status.ratio) * 100);
  return {
    label: t("quotaLimit", { percent }),
    ratio: Math.min(1, status.ratio),
    tooltip: [teamName ? t("quotaTeamTitle", { team: teamName }) : t("quotaPersonalTitle"), detail].filter(Boolean).join("\n"),
    tone: tone(status.ratio),
  };
}

/** Next to the model picker: how much of the extension's own usage limits the person has used. Hover for details. */
export function QuotaPill({
  status,
  limitDetail,
  teamName,
}: {
  status?: LimitStatus;
  limitDetail: string;
  teamName: string;
}): React.JSX.Element | null {
  const view = status ? limitQuotaView(status, limitDetail, teamName) : undefined;
  if (!view) return null;
  return (
    <span className={`quota-pill ${view.tone}`} title={view.tooltip} role="status" aria-label={view.tooltip}>
      {view.ratio !== undefined && (
        <span className="quota-bar" aria-hidden="true">
          <span style={{ width: `${Math.round(view.ratio * 100)}%` }} />
        </span>
      )}
      {view.label}
    </span>
  );
}
