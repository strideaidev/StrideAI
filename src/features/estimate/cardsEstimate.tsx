import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, Pill, rows } from "../../chat/cards";
import { IconChart, IconCheck, IconComment, IconPlus, IconUsers } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import { Comparison, Dimension, headline, Relation, Suggestion } from "./estimate";
import { SUGGEST_ESTIMATE } from "../oneClick/definitions";

export const estimateCards: CardModule = {
  tools: [SUGGEST_ESTIMATE],
  render: (name, data) =>
    name === SUGGEST_ESTIMATE && data.suggestion && typeof data.suggestion === "object" && Array.isArray(data.scale) ? (
      <EstimateCard data={data} />
    ) : null,
};

interface ExampleRow {
  id: number;
  title: string;
  points: number;
  source: string;
  url?: string;
}

const RELATION: Record<Relation, MessageKey> = { similar: "estimateSimilar", larger: "estimateLarger", smaller: "estimateSmaller" };
const LEVEL: Record<string, MessageKey> = { low: "estimateLow", medium: "estimateMedium", high: "estimateHigh" };
const SOURCE: Record<string, MessageKey> = {
  sibling: "estimateSourceSibling",
  similar: "estimateSourceSimilar",
  scale: "estimateSourceScale",
  team: "estimateSourceTeam",
};

function DimensionRow({ label, dimension }: { label: MessageKey; dimension?: Dimension }): React.JSX.Element | null {
  if (!dimension) return null;
  const bars = { low: 1, medium: 2, high: 3 }[dimension.level] || 0;
  return (
    <li className="estimate-dimension">
      <span className="estimate-dimension-name">{t(label)}</span>
      <span className={`estimate-bars level-${dimension.level}`} aria-label={t(LEVEL[dimension.level])} title={t(LEVEL[dimension.level])}>
        {[1, 2, 3].map((bar) => (
          <i key={bar} className={bar <= bars ? "on" : ""} />
        ))}
      </span>
      <span className="estimate-dimension-reason">{dimension.reason}</span>
    </li>
  );
}

function EstimateCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const suggestion = data.suggestion as Suggestion;
  const item = (data.item || {}) as {
    id?: number;
    title?: string;
    url?: string;
    type?: string;
    area?: string;
    iteration?: string;
    parentId?: number;
  };
  const field = (data.field || {}) as { ref?: string; name?: string };
  const scale = (Array.isArray(data.scale) ? data.scale : []).filter((value): value is number => typeof value === "number");
  const current = typeof data.current === "number" ? data.current : undefined;
  const examples = rows<ExampleRow>(data.examples);
  const byId = new Map(examples.map((example) => [example.id, example]));
  const notes = rows<string>(data.notes).filter((note) => typeof note === "string");
  const context = (data.context || {}) as Record<string, unknown>;
  const [picked, setPicked] = React.useState<number | undefined>(suggestion.points ?? undefined);
  const [done, setDone] = React.useState<Record<string, boolean>>({});
  const can = !!actions?.propose && !!item.id;
  const mark = (key: string) => setDone((state) => ({ ...state, [key]: true }));

  const apply = () => {
    if (!can || picked === undefined || !field.ref) return;
    actions?.propose?.("update_work_item", { id: item.id, fields: { [field.ref]: picked } });
    mark("apply");
  };
  const askQuestions = () => {
    if (!can || !suggestion.questions.length) return;
    const text = `**${t("estimateQuestionsTitle")}**\n\n${suggestion.questions.map((question) => `- ${question}`).join("\n")}`;
    actions?.propose?.("add_work_item_comment", { id: item.id, text });
    mark("questions");
  };
  const split = suggestion.split || [];
  const createSplit = () => {
    if (!can || !split.length) return;
    const fields = (points?: number) => ({
      ...(item.area ? { "System.AreaPath": item.area } : {}),
      ...(item.iteration ? { "System.IterationPath": item.iteration } : {}),
      ...(points && field.ref ? { [field.ref]: points } : {}),
    });
    actions?.propose?.("create_work_items", {
      items: split.map((part, index) => ({
        ref: `split${index + 1}`,
        type: item.type || "User Story",
        title: part.title,
        ...(item.parentId ? { parentId: item.parentId } : {}),
        fields: fields(part.points),
      })),
    });
    mark("split");
  };
  const poker = () => {
    if (!actions?.run || !item.id) return;
    actions.run("start_planning_poker", { title: `${t("estimateTitle")} #${item.id}`, kind: "poker", ids: [item.id] });
    mark("poker");
  };

  const groups = headline(suggestion.comparisons || []);
  const comparisons = (suggestion.comparisons || []).slice(0, 6);
  const same = picked !== undefined && picked === current;
  return (
    <Card
      icon={<IconChart size={16} />}
      title={t("estimateTitle")}
      meta={item.id ? `#${item.id}${item.title ? ` ${item.title}` : ""}` : undefined}
      url={item.url}
    >
      <div className="oneclick-body">
        <div className="estimate-head">
          <div className="estimate-value">
            <strong>{suggestion.points ?? "?"}</strong>
            <span>{field.name || t("estimatePoints")}</span>
          </div>
          <div className="estimate-headline">
            {suggestion.points === undefined ? (
              <p>{t("estimateNone")}</p>
            ) : (
              groups.map((group) => (
                <p key={group.relation}>
                  {t(RELATION[group.relation])} {group.ids.map((id) => `#${id}`).join(", ")}
                </p>
              ))
            )}
            <Pill text={`${t("estimateConfidence")}: ${t(LEVEL[suggestion.confidence] || "estimateLow")}`} tone="neutral" />
            {current !== undefined && <span className="hint">{t("estimateCurrent", { value: current })}</span>}
          </div>
        </div>
        {suggestion.summary && <p className="estimate-summary">{suggestion.summary}</p>}
        {suggestion.adjusted && <p className="hint">{t("estimateAdjusted")}</p>}

        <div className="estimate-scale" role="radiogroup" aria-label={t("estimatePick")}>
          {scale.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={picked === value}
              className={`estimate-chip ${picked === value ? "on" : ""} ${suggestion.runnerUp === value ? "runner" : ""} ${current === value ? "current" : ""}`}
              title={
                suggestion.runnerUp === value ? t("estimateRunnerUp") : current === value ? t("estimateCurrent", { value }) : undefined
              }
              disabled={!!done.apply}
              onClick={() => setPicked(value)}
            >
              {value}
            </button>
          ))}
        </div>

        <ul className="estimate-dimensions">
          <DimensionRow label="estimateComplexity" dimension={suggestion.complexity} />
          <DimensionRow label="estimateEffort" dimension={suggestion.effort} />
          <DimensionRow label="estimateUncertainty" dimension={suggestion.uncertainty} />
        </ul>

        {comparisons.length > 0 && (
          <details className="estimate-section" open>
            <summary>{t("estimateCompared")}</summary>
            <table className="estimate-table">
              <tbody>
                {comparisons.map((comparison: Comparison) => {
                  const example = byId.get(comparison.id);
                  return (
                    <tr key={comparison.id} className={comparison.contradicts ? "contradicts" : ""}>
                      <td>
                        {example?.url ? <ExternalLink href={example.url}>#{comparison.id}</ExternalLink> : `#${comparison.id}`}
                        {example && <div className="hint">{t(SOURCE[example.source] || "estimateSourceTeam")}</div>}
                      </td>
                      <td>
                        <strong>{example?.title}</strong>
                        <div>{comparison.reason}</div>
                      </td>
                      <td className="estimate-points">{example?.points}</td>
                      <td>{t(RELATION[comparison.relation])}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </details>
        )}

        {suggestion.questions.length > 0 && (
          <div className="estimate-section">
            <strong>{suggestion.points === undefined ? t("estimateAnswerFirst") : t("estimateQuestionsTitle")}</strong>
            <ul>
              {suggestion.questions.map((question, index) => (
                <li key={index}>{question}</li>
              ))}
            </ul>
            {can && (
              <button type="button" className="btn btn-ghost small" disabled={!!done.questions} onClick={askQuestions}>
                <IconComment size={14} />
                {t("estimateAskQuestions")}
              </button>
            )}
          </div>
        )}

        {(split.length > 0 || suggestion.splitNote) && (
          <div className="estimate-section">
            <strong>{t("estimateSplitTitle")}</strong>
            {split.length ? (
              <ul>
                {split.map((part, index) => (
                  <li key={index}>
                    {part.title}
                    {part.points ? ` · ${part.points}` : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">{t("estimateSplitNote")}</p>
            )}
            {can && split.length > 0 && (
              <button type="button" className="btn btn-ghost small" disabled={!!done.split} onClick={createSplit}>
                <IconPlus size={14} />
                {t("estimateCreateSplit", { count: split.length })}
              </button>
            )}
          </div>
        )}

        <p className="hint estimate-context">
          {[
            context.parent && typeof context.parent === "object"
              ? `${(context.parent as { type?: string }).type || ""} #${(context.parent as { id?: number }).id}`
              : t("estimateNoParent"),
            t("estimateContextLine", {
              siblings: Number(context.siblings) || 0,
              criteria: Number(context.criteria) || 0,
              pool: Number(context.pool) || 0,
            }),
          ].join(" · ")}
        </p>
        {data.fewHistory === true && <p className="hint">{t("estimateFewHistory")}</p>}
        {notes.map((note, index) => (
          <p key={index} className="hint">
            {note}
          </p>
        ))}

        {can && (
          <div className="intake-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={picked === undefined || same || !!done.apply || !field.ref}
              onClick={apply}
            >
              <IconCheck size={14} />
              {picked === undefined
                ? t("estimatePick")
                : same
                  ? t("estimateAlready", { value: picked })
                  : t("estimateApply", { value: picked })}
            </button>
            {actions?.run && (
              <button type="button" className="btn btn-ghost" disabled={!!done.poker} onClick={poker}>
                <IconUsers size={14} />
                {t("estimatePoker")}
              </button>
            )}
          </div>
        )}
        {done.apply && <p className="hint">{t("intakeProposed")}</p>}
      </div>
    </Card>
  );
}
