// The checklist check card: a ring with the lines the item meets, then every line with a green, amber or red mark, the
// evidence the model quoted, and where a tick and the evidence disagree. It changes nothing.
import * as React from "react";
import { Card, CardModule, Dict, rows } from "../../chat/cards";
import { IconCheck } from "../../chat/icons";
import { CHECK_CHECKLIST } from "../oneClick/definitions";
import { CheckVerdict, ChecklistGroup, LineVerdict } from "./checklists";
import { groupTitle, MiniRing } from "./checklistSection";
import { ct } from "./text";

export const checklistCards: CardModule = {
  tools: [CHECK_CHECKLIST],
  render: (name, data, collapsed) =>
    name === CHECK_CHECKLIST && Array.isArray(data.groups) && Array.isArray(data.verdicts) ? (
      <ChecklistCheck data={data} collapsed={collapsed} />
    ) : null,
};

const VERDICT_LABEL: Record<CheckVerdict, "verdictMet" | "verdictUnclear" | "verdictMissing"> = {
  met: "verdictMet",
  unclear: "verdictUnclear",
  missing: "verdictMissing",
};

function ChecklistCheck({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const item = (data.item && typeof data.item === "object" ? data.item : {}) as { id?: number; title?: string; url?: string };
  const groups = rows<ChecklistGroup>(data.groups).filter((group) => Array.isArray(group.lines));
  const verdicts = new Map(
    rows<LineVerdict>(data.verdicts)
      .filter((verdict) => typeof verdict.key === "string" && ["met", "unclear", "missing"].includes(verdict.verdict))
      .map((verdict) => [verdict.key, verdict] as const),
  );
  const total = groups.reduce((sum, group) => sum + group.lines.length, 0);
  const met = groups.reduce((sum, group) => sum + group.lines.filter((line) => verdicts.get(line.key)?.verdict === "met").length, 0);
  return (
    <Card
      icon={<IconCheck size={16} />}
      title={ct("cardTitle", { id: Number(item.id) || 0 })}
      meta={typeof item.title === "string" ? item.title : ""}
      {...(typeof item.url === "string" ? { url: item.url } : {})}
      collapsed={collapsed}
    >
      <div className="cl-card">
        <div className="cl-card-head">
          <MiniRing done={met} total={total} label={ct("cardMet", { met, total })} />
          <strong>{ct("cardMet", { met, total })}</strong>
        </div>
        {groups.map((group) => (
          <div key={group.key} className="cl-group">
            <small className="cl-group-name">{groupTitle(group)}</small>
            <ul className="cl-verdicts">
              {group.lines.map((line) => {
                const verdict = verdicts.get(line.key);
                const kind = verdict?.verdict || "unclear";
                const clash =
                  line.done && kind === "missing" ? ct("tickedNoEvidence") : !line.done && kind === "met" ? ct("metNotTicked") : "";
                return (
                  <li key={line.key} className={`cl-verdict cl-${kind}`}>
                    <span className="cl-dot" aria-hidden="true" />
                    <span className="cl-verdict-body">
                      <span>
                        {line.done ? "☑ " : "☐ "}
                        {line.text}
                        <small> · {ct(VERDICT_LABEL[kind])}</small>
                      </span>
                      {verdict?.evidence && <small className="cl-evidence">{verdict.evidence}</small>}
                      {clash && <small className="cl-clash">{clash}</small>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <p className="hint">{ct("cardNote")}</p>
      </div>
    </Card>
  );
}
