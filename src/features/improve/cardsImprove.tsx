import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, Pill, rows, Tone } from "../../chat/cards";
import { IconCheck, IconEdit } from "../../chat/icons";
import { LANGUAGES, MessageKey, t } from "../../i18n";
import { RewriteCard } from "../rewrite/cardsRewrite";
import { IMPROVE_WORK_ITEM } from "../oneClick/definitions";

export const improveCards: CardModule = {
  tools: [IMPROVE_WORK_ITEM],
  render: (name, data) =>
    name === IMPROVE_WORK_ITEM && Array.isArray(data.rewrites) && data.verdicts && typeof data.verdicts === "object" ? (
      <ImproveCard data={data} />
    ) : null,
};

const FIELD_LABELS: [string, MessageKey][] = [
  ["System.Title", "improveFieldTitle"],
  ["System.Description", "improveFieldDescription"],
  ["Microsoft.VSTS.Common.AcceptanceCriteria", "improveFieldCriteria"],
];
const VERDICT: Record<string, { label: MessageKey; tone: Tone }> = {
  improved: { label: "improveImproved", tone: "progress" },
  translated: { label: "improveTranslated", tone: "proposed" },
  good: { label: "improveGood", tone: "done" },
};

interface Missing {
  title: string;
  description: string;
  reason: string;
}

function ImproveCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const id = Number(data.workItemId);
  const verdicts = data.verdicts as Record<string, { verdict?: string; reason?: string }>;
  const inferred = rows<string>(data.inferred).filter((entry) => typeof entry === "string");
  const missing = rows<Missing>(data.missing);
  const [picked, setPicked] = React.useState<boolean[]>(() => missing.map(() => true));
  const [created, setCreated] = React.useState(false);
  const chosen = missing.filter((_, index) => picked[index]);
  const childType = String(data.childType || "Task");
  const create = () => {
    if (!actions?.propose || !chosen.length || !id) return;
    actions.propose("create_work_items", {
      items: chosen.map((entry, index) => ({
        ref: `m${index + 1}`,
        type: childType,
        title: entry.title,
        parentId: id,
        fields: {
          ...(entry.description ? { "System.Description": entry.description } : {}),
          ...(data.area ? { "System.AreaPath": String(data.area) } : {}),
          ...(data.iteration ? { "System.IterationPath": String(data.iteration) } : {}),
        },
      })),
    });
    setCreated(true);
  };
  return (
    <>
      <Card
        icon={<IconEdit size={16} />}
        title={t("improveTitle")}
        meta={`#${id} ${String(data.title || "")}`}
        url={String(data.url || "")}
      >
        <div className="oneclick-body">
          {actions?.run && (
            <label className="improve-language">
              <span>{t("improveLanguage")}</span>
              <select
                className="studio-option"
                value={String(data.language || "")}
                onChange={(event) => actions.run?.(IMPROVE_WORK_ITEM, { id, language: event.target.value })}
              >
                {LANGUAGES.map((language) => (
                  <option key={language.code} value={language.code}>
                    {language.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ul className="improve-verdicts">
            {FIELD_LABELS.map(([field, label]) => {
              const entry = verdicts[field] || {};
              const verdict = VERDICT[String(entry.verdict)] || VERDICT.good;
              return (
                <li key={field}>
                  <strong>{t(label)}</strong>
                  <Pill text={t(verdict.label)} tone={verdict.tone} />
                  <span>{entry.reason}</span>
                </li>
              );
            })}
          </ul>
          {data.fromContext === true && <p className="hint">{t("improveFromContext")}</p>}
          {inferred.length > 0 && (
            <div className="estimate-section">
              <strong>{t("improveInferred")}</strong>
              <ul>
                {inferred.map((entry, index) => (
                  <li key={index}>{entry}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Card>
      {Array.isArray(data.rewrites) && data.rewrites.length > 0 && <RewriteCard data={data} />}
      {missing.length > 0 && (
        <Card icon={<IconCheck size={16} />} title={t("improveMissingTitle", { count: missing.length })}>
          <div className="oneclick-body">
            <ul className="improve-missing">
              {missing.map((entry, index) => (
                <li key={index}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!picked[index]}
                      disabled={created}
                      onChange={(event) => setPicked(picked.map((value, position) => (position === index ? event.target.checked : value)))}
                    />
                    <strong>{entry.title}</strong>
                  </label>
                  {entry.description && <div>{entry.description}</div>}
                  {entry.reason && <div className="hint">{entry.reason}</div>}
                </li>
              ))}
            </ul>
            {actions?.propose && !created && (
              <div className="intake-actions">
                <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={create}>
                  <IconCheck size={14} />
                  {t("improveCreateMissing", { count: chosen.length, type: childType })}
                </button>
              </div>
            )}
            {created && <p className="hint">{t("intakeProposed")}</p>}
          </div>
        </Card>
      )}
    </>
  );
}
