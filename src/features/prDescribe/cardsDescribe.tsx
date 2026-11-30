import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, Pill, rows, Tone } from "../../chat/cards";
import { IconPullRequest, IconSave } from "../../chat/icons";
import { Markdown } from "../../chat/markdown";
import { MessageKey, t } from "../../i18n";
import { DESCRIBE_PULL_REQUEST } from "../oneClick/definitions";

export const describeCards: CardModule = {
  tools: [DESCRIBE_PULL_REQUEST],
  render: (name, data) => (name === DESCRIBE_PULL_REQUEST && typeof data.proposed === "string" ? <DescribeCard data={data} /> : null),
};

const CRITERIA: Record<string, { label: MessageKey; tone: Tone }> = {
  met: { label: "describeMet", tone: "done" },
  partly: { label: "describePartly", tone: "progress" },
  not_met: { label: "describeNotMet", tone: "failed" },
  unknown: { label: "describeUnknown", tone: "neutral" },
};

function DescribeCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const pr = (data.pullRequest || {}) as { id?: number; title?: string; url?: string };
  const proposed = String(data.proposed || "");
  const criteria = (data.criteria || {}) as { verdict?: string; note?: string };
  const verdict = CRITERIA[String(criteria.verdict)] || CRITERIA.unknown;
  const files = (data.files || {}) as { total?: number; diffed?: number };
  const workItems = rows<{ id: number; title: string }>(data.workItems);
  const [applied, setApplied] = React.useState(false);
  const apply = () => {
    if (!actions?.propose || !pr.id || !proposed) return;
    actions.propose("update_pull_request_description", { id: pr.id, description: proposed });
    setApplied(true);
  };
  return (
    <Card icon={<IconPullRequest size={16} />} title={t("describeTitle")} meta={`!${pr.id ?? ""} ${pr.title || ""}`} url={pr.url}>
      <div className="oneclick-body">
        <div className="analyze-head">
          <Pill text={`${t("describeCriteria")}: ${t(verdict.label)}`} tone={verdict.tone} />
          <span className="hint">
            {t("describeFiles", { total: files.total ?? 0, diffed: files.diffed ?? 0 })}
            {workItems.length > 0 && ` · ${workItems.map((item) => `#${item.id}`).join(" ")}`}
          </span>
        </div>
        {data.tooLong === true ? (
          <p className="hint">{t("describeTooLong")}</p>
        ) : (
          <div className="approval-preview describe-preview">
            <Markdown text={proposed.replace(/<!--[\s\S]*?-->/g, "")} />
          </div>
        )}
        {data.keptText === true && <p className="hint">{t("describeKept")}</p>}
        {actions?.propose && proposed && !applied && (
          <div className="intake-actions">
            <button type="button" className="btn btn-primary" onClick={apply}>
              <IconSave size={14} />
              {t("describeApply")}
            </button>
          </div>
        )}
        {applied && <p className="hint">{t("intakeProposed")}</p>}
      </div>
    </Card>
  );
}
