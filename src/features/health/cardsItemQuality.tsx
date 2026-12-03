import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, rows } from "../../chat/cards";
import { IconRetry, IconSave, IconStar } from "../../chat/icons";
import { getLanguage, MessageKey, t } from "../../i18n";
import { textMark } from "../../lib/textMark";
import { CHECK_ITEM_QUALITY } from "../oneClick/definitions";
import { CriterionResult, Fix, FixField, fixedFields, fixesByGain, Quadrant, QUADRANTS, Span, splitBySpans } from "./itemQuality";
import type { Grade } from "./lenses";
import { RadarChart, SCORE_COLORS } from "./radarChart";

export const itemQualityCards: CardModule = {
  tools: [CHECK_ITEM_QUALITY],
  render: (name, data) => (name === CHECK_ITEM_QUALITY && data.lens && data.item ? <ItemQualityCard data={data} /> : null),
};

interface LensInfo {
  id: string;
  name: string;
  description?: string;
  source?: string;
  kind?: string;
  criteria: { id: string; name: string; weight: number }[];
}

const FIELD_LABEL: Record<FixField, MessageKey> = { title: "qlFieldTitle", description: "qlFieldDescription", criteria: "qlFieldCriteria" };
const QUADRANT_LABEL: Record<Quadrant, MessageKey> = {
  strengths: "qlStrengths",
  weaknesses: "qlWeaknesses",
  opportunities: "qlOpportunities",
  threats: "qlThreats",
};
/** Highlight colours for the evidence map, one per criterion in turn; CSS gives each a light and a dark shade. */
const MARKS = 6;
const GRADE_TONE: Record<Grade, string> = { A: "good", B: "good", C: "warning", D: "bad" };

const dateText = (at: number) => new Date(at).toLocaleDateString(getLanguage(), { day: "numeric", month: "short" });

function ItemQualityCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const item = (data.item || {}) as { id?: number; title?: string; url?: string };
  const lens = data.lens as LensInfo;
  const lenses = rows<{ id: string; name: string }>(data.lenses);
  const criteria = rows<CriterionResult>(data.criteria);
  const spans = rows<Span>(data.spans);
  const itemText = (data.text || {}) as Record<FixField, string>;
  const html = (data.html || {}) as { description?: string; criteria?: string };
  const refs = (data.refs || {}) as Record<FixField, string>;
  const previous = data.previous as { at: number; percent: number; scores: Record<string, number> } | undefined;
  const percent = Number(data.percent) || 0;
  const grade = (String(data.grade || "D") as Grade) || "D";
  const quadrant = lens.kind === "quadrant";
  const [selected, setSelected] = React.useState<string>();
  const fixes = fixesByGain(criteria).filter((entry) => canApply(entry.fix!, html));
  const [picked, setPicked] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(fixes.slice(0, 3).map((entry) => [entry.id, true])),
  );
  const [proposed, setProposed] = React.useState(false);
  const markOf = new Map(criteria.map((entry, index) => [entry.id, index % MARKS]));
  const delta = previous ? percent - previous.percent : undefined;
  const kept = data.kept as { at: number } | undefined;
  const maxGain = Math.max(1, ...fixes.map((entry) => entry.gain));

  const rerun = (lensId: string, fresh = false) =>
    actions?.run?.(CHECK_ITEM_QUALITY, { id: item.id, lens: lensId, ...(fresh ? { fresh: true } : {}) });
  const apply = () => {
    if (!actions?.propose || !item.id) return;
    const chosen: Fix[] = fixes.filter((entry) => picked[entry.id]).map((entry) => entry.fix!);
    const fields = fixedFields({ description: html.description || "", criteria: html.criteria || "" }, chosen, refs);
    if (!Object.keys(fields).length) return;
    // The new text is the text read at the check plus the fixes; the marks let the write refuse when it was edited since.
    const unchanged = Object.fromEntries(
      (["description", "criteria"] as const)
        .filter((field) => refs[field] in fields)
        .map((field) => [refs[field], textMark(html[field] || "")]),
    );
    actions.propose("update_work_item", { id: item.id, fields, unchanged });
    setProposed(true);
  };
  const chosenCount = fixes.filter((entry) => picked[entry.id]).length;

  return (
    <Card
      icon={<IconStar size={16} />}
      title={t("qlTitle", { lens: lens.name })}
      meta={`#${item.id ?? ""} ${item.title || ""}`}
      url={item.url}
    >
      <div className="oneclick-body ql">
        {lenses.length > 1 && actions?.run && (
          <div className="ql-lenses" role="group" aria-label={t("qlLens")}>
            {lenses.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`ql-chip${entry.id === lens.id ? " on" : ""}`}
                aria-pressed={entry.id === lens.id}
                onClick={() => entry.id !== lens.id && rerun(entry.id)}
              >
                {entry.name}
              </button>
            ))}
          </div>
        )}
        {lens.source && <p className="hint">{t("qlSource", { source: lens.source })}</p>}
        {data.summary ? <p className="ql-summary">{String(data.summary)}</p> : null}
        {kept && (
          <p className="hint ql-kept">
            {t("qlKept", { date: dateText(kept.at) })}{" "}
            {actions?.run && (
              <button type="button" className="link-button" onClick={() => rerun(lens.id, true)}>
                {t("qlScoreAgain")}
              </button>
            )}
          </p>
        )}

        {quadrant ? (
          <SwotGrid quadrants={(data.quadrants || {}) as Record<Quadrant, string[]>} />
        ) : (
          <>
            <div className="ql-top">
              <RadarChart
                axes={criteria.map((entry) => ({ id: entry.id, label: entry.name, value: entry.score, na: entry.na }))}
                max={3}
                ghost={previous ? criteria.map((entry) => previous.scores?.[entry.id]) : undefined}
                target={Number(data.target) || 2}
                selected={selected}
                onSelect={(id) => setSelected(selected === id ? undefined : id)}
                label={t("qlRadarLabel")}
                format={(value, axis) => (axis.na ? t("qlNotApplicable") : t("qlScoreOf", { score: value }))}
              />
              <div className="ql-score">
                <span className="section-label">{t("qlScore")}</span>
                <span className={`ql-big ql-${GRADE_TONE[grade]}`}>
                  {percent}%<span className={`health-grade grade-${grade}`}>{grade}</span>
                </span>
                <span className={`ql-delta${delta === undefined ? "" : delta > 0 ? " up" : delta < 0 ? " down" : ""}`}>
                  {delta === undefined
                    ? t("qlFirstCheck")
                    : delta === 0
                      ? t("qlSame", { date: dateText(previous!.at) })
                      : t(delta > 0 ? "qlDeltaUp" : "qlDeltaDown", { delta: Math.abs(delta), date: dateText(previous!.at) })}
                </span>
                <ul className="ql-legend">
                  <li>
                    <i className="ql-key now" />
                    {t("qlNow")}
                  </li>
                  {previous && (
                    <li>
                      <i className="ql-key ghost" />
                      {t("qlLast", { date: dateText(previous.at) })}
                    </li>
                  )}
                  <li>
                    <i className="ql-key target" />
                    {t("qlTarget")}
                  </li>
                </ul>
              </div>
            </div>

            <div className="section-label">{t("qlCriteria")}</div>
            <p className="hint">{t("qlCriteriaHint")}</p>
            <ul className="ql-criteria">
              {criteria.map((entry) => {
                const open = selected === entry.id;
                return (
                  <li key={entry.id} className={open ? "open" : ""}>
                    <button type="button" className="ql-row" aria-expanded={open} onClick={() => setSelected(open ? undefined : entry.id)}>
                      <i className={`ql-mark mark-${markOf.get(entry.id)}`} />
                      <strong>{entry.name}</strong>
                      {entry.na ? (
                        <span className="hint">{t("qlNotApplicable")}</span>
                      ) : (
                        <span className="health-dots" aria-label={t("qlScoreOf", { score: entry.score })}>
                          {[0, 1, 2].map((dot) => (
                            <i key={dot} style={{ background: dot < entry.score ? SCORE_COLORS[entry.score] : undefined }} />
                          ))}
                        </span>
                      )}
                      <span className="ql-reason">{entry.reason}</span>
                    </button>
                    {open && (
                      <div className="ql-detail">
                        {entry.evidence.length ? (
                          <ul>
                            {entry.evidence.map((quote, index) => (
                              <li key={index}>“{quote}”</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="hint">{t("qlNoEvidence")}</p>
                        )}
                        {entry.gap && <p>{t("qlGap", { gap: entry.gap })}</p>}
                        {entry.fix && (
                          <p className="ql-fix">
                            <span className="hint">{t("qlAddsTo", { field: t(FIELD_LABEL[entry.fix.field]) })}</span>
                            <span>{entry.fix.text}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="section-label">{t("qlEvidence")}</div>
            <div className="ql-evidence">
              {(["title", "description", "criteria"] as FixField[]).map((field) => (
                <div key={field}>
                  <span className="ql-field">{t(FIELD_LABEL[field])}</span>
                  <p>
                    {itemText[field]
                      ? splitBySpans(itemText[field], spans, field).map((part, index) =>
                          part.criterion ? (
                            <mark
                              key={index}
                              className={`ql-mark mark-${markOf.get(part.criterion)}${selected === part.criterion ? " lit" : selected ? " dim" : ""}`}
                              onClick={() => setSelected(part.criterion)}
                            >
                              {part.text}
                            </mark>
                          ) : (
                            <React.Fragment key={index}>{part.text}</React.Fragment>
                          ),
                        )
                      : t("qlEmpty")}
                  </p>
                </div>
              ))}
              {criteria
                .filter((entry) => !entry.na && entry.gap)
                .map((entry) => (
                  <div key={entry.id} className={`ql-missing${selected === entry.id ? " lit" : ""}`} onClick={() => setSelected(entry.id)}>
                    <strong>{entry.name}</strong> {t("qlGap", { gap: entry.gap })}
                  </div>
                ))}
            </div>
            {Number(data.dropped) > 0 && <p className="hint">{t("qlDropped", { count: Number(data.dropped) })}</p>}

            {fixes.length > 0 && (
              <>
                <div className="section-label">{t("qlFixFirst")}</div>
                <p className="hint">{t("qlFixFirstHint")}</p>
                <ul className="ql-gains">
                  {fixes.map((entry) => (
                    <li key={entry.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={!!picked[entry.id]}
                          disabled={proposed}
                          onChange={(event) => setPicked({ ...picked, [entry.id]: event.target.checked })}
                        />
                        <span>{entry.name}</span>
                      </label>
                      <span className="ql-gain-bar" role="img" aria-label={`+${entry.gain}`}>
                        <span style={{ width: `${Math.round((entry.gain / maxGain) * 100)}%` }} />
                      </span>
                      <span className="ql-gain">+{entry.gain}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        {actions && item.id && (
          <div className="intake-actions">
            {!quadrant && actions.propose && fixes.length > 0 && !proposed && (
              <button type="button" className="btn btn-primary" disabled={!chosenCount} onClick={apply}>
                <IconSave size={14} />
                {t("qlApply", { count: chosenCount })}
              </button>
            )}
            {actions.run && (
              <button type="button" className="btn" onClick={() => rerun(lens.id)}>
                <IconRetry size={14} />
                {t("qlCheckAgain")}
              </button>
            )}
          </div>
        )}
        {!quadrant && fixes.length > 0 && !proposed && <p className="hint">{t("qlApplyHint")}</p>}
        {proposed && <p className="hint">{t("qlProposed")}</p>}
      </div>
    </Card>
  );
}

/** A fix can be applied when its field's current text came with the result (long fields are left out). */
function canApply(fix: Fix, html: { description?: string; criteria?: string }): boolean {
  return fix.field === "title" || typeof html[fix.field] === "string";
}

function SwotGrid({ quadrants }: { quadrants: Record<Quadrant, string[]> }): React.JSX.Element {
  return (
    <div className="ql-swot">
      {QUADRANTS.map((name) => (
        <div key={name} className={`ql-quadrant q-${name}`}>
          <strong>{t(QUADRANT_LABEL[name])}</strong>
          <ul>
            {rows<string>(quadrants[name])
              .filter((point) => typeof point === "string")
              .map((point, index) => (
                <li key={index}>{point}</li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
