import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, rows, typeColor } from "../../chat/cards";
import { IconCheck, IconChevron, IconComment, IconTrash } from "../../chat/icons";
import { t } from "../../i18n";
import { answersMessage, DraftIssue, DraftItem, IntakeQuestion, IntakeSource, possibleParents, toCreateItems, treeOrder } from "./intake";
import { ASK_QUESTIONS, DRAFT_ITEMS } from "./toolsIntake";

export const intakeCards: CardModule = {
  tools: [ASK_QUESTIONS, DRAFT_ITEMS],
  render: (name, data) =>
    name === ASK_QUESTIONS && Array.isArray(data.questions) ? (
      <QuestionsCard data={data} />
    ) : name === DRAFT_ITEMS && Array.isArray(data.items) ? (
      <DraftBoard data={data} />
    ) : null,
};

function QuestionsCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const questions = rows<IntakeQuestion>(data.questions).map((question) => ({
    ...question,
    id: String(question.id || ""),
    options: rows<string>(question.options),
  }));
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [sent, setSent] = React.useState(false);
  const answered = questions.filter((question) => (answers[question.id] || "").trim()).length;
  const submit = (skipAll: boolean) => {
    if (!actions) return;
    actions.ask(skipAll ? t("intakeSkipMessage") : answersMessage(questions, answers));
    setSent(true);
  };
  return (
    <Card icon={<IconComment size={16} />} title={t("intakeQuestionsTitle")} meta={String(data.topic || "")}>
      <p className="hint">{t("intakeQuestionsHint")}</p>
      <ol className="intake-questions">
        {questions.map((question) => (
          <li key={question.id}>
            <label htmlFor={`intake-${question.id}`}>{question.question}</label>
            {question.options.length > 0 && (
              <div className="intake-options">
                {question.options.map((option) => (
                  <button
                    type="button"
                    key={option}
                    className={`chip ${answers[question.id] === option ? "on" : ""}`}
                    disabled={sent}
                    onClick={() => setAnswers({ ...answers, [question.id]: answers[question.id] === option ? "" : option })}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
            <input
              id={`intake-${question.id}`}
              className="input"
              value={answers[question.id] || ""}
              disabled={sent}
              placeholder={question.assumption ? t("intakeAssumption", { assumption: question.assumption }) : t("intakeAnswerPlaceholder")}
              onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })}
            />
          </li>
        ))}
      </ol>
      {actions && !sent && (
        <div className="intake-actions">
          <button type="button" className="btn btn-primary" onClick={() => submit(false)}>
            <IconCheck size={14} />
            {answered ? t("intakeSendAnswers", { count: answered }) : t("intakeSendSkipped")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => submit(true)}>
            {t("intakeSkipAll")}
          </button>
        </div>
      )}
      {sent && <p className="hint">{t("intakeAnswersSent")}</p>}
    </Card>
  );
}

interface Editable extends DraftItem {
  included: boolean;
}

function fitTone(fit: number): string {
  return fit >= 70 ? "good" : fit >= 40 ? "warning" : "bad";
}

function DraftBoard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const source = (data.source || { kind: "conversation", label: "" }) as IntakeSource;
  const types = rows<string>(data.types);
  const issues = rows<DraftIssue>(data.issues);
  const suspicious = rows<{ document: string; reason: string; excerpt: string }>(data.suspicious);
  const [items, setItems] = React.useState<Editable[]>(() =>
    rows<DraftItem>(data.items).map((item) => ({ ...item, included: !item.unknownType && !item.unverified })),
  );
  const [open, setOpen] = React.useState<string>();
  const [proposed, setProposed] = React.useState(false);
  const included = new Set(items.filter((item) => item.included).map((item) => item.ref));
  const ordered = treeOrder(items) as { item: Editable; depth: number }[];
  const update = (ref: string, patch: Partial<Editable>) =>
    setItems(items.map((item) => (item.ref === ref ? { ...item, ...patch } : item)));
  const remove = (ref: string) =>
    setItems(items.filter((item) => item.ref !== ref).map((item) => (item.parentRef === ref ? { ...item, parentRef: undefined } : item)));
  const toggleAll = (on: boolean) => setItems(items.map((item) => ({ ...item, included: on })));
  const averageFit = items.length ? Math.round(items.reduce((sum, item) => sum + item.fit, 0) / items.length) : 0;
  const unknownIncluded = items.some((item) => item.included && (item.unknownType || (types.length > 0 && !types.includes(item.type))));
  const create = () => {
    if (!actions?.propose || !included.size) return;
    actions.propose("create_work_items", { items: toCreateItems(items, included, source) });
    setProposed(true);
  };

  return (
    <Card
      icon={<IconChevron size={16} />}
      title={t("intakeDraftTitle", { count: items.length })}
      meta={source.label ? t("intakeDraftFrom", { source: source.label }) : undefined}
      url={source.url}
    >
      <div className="intake-summary">
        <span>{t("intakeIncluded", { count: included.size, total: items.length })}</span>
        <span className={`fit-badge ${fitTone(averageFit)}`} title={t("intakeFitHelp")}>
          {t("intakeAverageFit", { fit: averageFit })}
        </span>
        <span className="spacer" />
        <button type="button" className="link-button" onClick={() => toggleAll(true)}>
          {t("intakeSelectAll")}
        </button>
        <button type="button" className="link-button" onClick={() => toggleAll(false)}>
          {t("intakeSelectNone")}
        </button>
      </div>
      {suspicious.length > 0 && (
        <div className="intake-warning" role="note">
          <strong>{t("intakeSuspicious", { count: suspicious.length })}</strong>
          <ul>
            {suspicious.map((passage, index) => (
              <li key={index}>
                {passage.document}: “{passage.excerpt}”
              </li>
            ))}
          </ul>
        </div>
      )}
      {issues.length > 0 && (
        <ul className="intake-issues">
          {issues.map((issue, index) => (
            <li key={index}>
              {issue.ref ? <code>{issue.ref}</code> : null} {issue.message}
            </li>
          ))}
        </ul>
      )}
      <ul className="draft-tree">
        {ordered.map(({ item, depth }) => {
          const expanded = open === item.ref;
          const parentOptions = possibleParents(items, item.ref);
          return (
            <li
              key={item.ref}
              className={`draft-item ${item.included ? "" : "off"} ${expanded ? "open" : ""}`}
              style={{ "--depth": depth } as React.CSSProperties}
            >
              <div className="draft-row">
                <input
                  type="checkbox"
                  checked={item.included}
                  aria-label={t("intakeInclude", { title: item.title })}
                  disabled={proposed}
                  onChange={(event) => update(item.ref, { included: event.target.checked })}
                />
                <select
                  className="draft-type"
                  aria-label={t("intakeType")}
                  value={item.type}
                  disabled={proposed}
                  style={{ borderColor: typeColor(item.type) }}
                  onChange={(event) => update(item.ref, { type: event.target.value, unknownType: false })}
                >
                  {!types.includes(item.type) && <option value={item.type}>{item.type}</option>}
                  {types.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                <input
                  className="draft-title"
                  aria-label={t("intakeTitle")}
                  value={item.title}
                  disabled={proposed}
                  onChange={(event) => update(item.ref, { title: event.target.value })}
                />
                {item.unverified && (
                  <span className="draft-unverified" title={t("intakeUnverifiedHelp")}>
                    {t("intakeUnverified")}
                  </span>
                )}
                <span className={`fit-badge ${fitTone(item.fit)}`} title={item.evidence || t("intakeFitHelp")}>
                  {item.fit} %
                </span>
                <button
                  type="button"
                  className={`icon-button small draft-toggle ${expanded ? "open" : ""}`}
                  aria-expanded={expanded}
                  aria-label={expanded ? t("intakeCollapse") : t("intakeExpand")}
                  onClick={() => setOpen(expanded ? undefined : item.ref)}
                >
                  <IconChevron size={14} />
                </button>
              </div>
              {expanded && (
                <div className="draft-detail">
                  {item.evidence && (
                    <p className="draft-evidence">
                      <strong>{t("intakeEvidence")}</strong> {item.evidence}
                    </p>
                  )}
                  <div className="field">
                    <label htmlFor={`draft-parent-${item.ref}`}>{t("intakeParent")}</label>
                    <select
                      id={`draft-parent-${item.ref}`}
                      className="input"
                      value={item.parentRef || ""}
                      disabled={proposed}
                      onChange={(event) => update(item.ref, { parentRef: event.target.value || undefined })}
                    >
                      <option value="">{item.parentId ? t("intakeExistingParent", { id: item.parentId }) : t("intakeTopLevel")}</option>
                      {parentOptions.map((parent) => (
                        <option key={parent.ref} value={parent.ref}>
                          {parent.type}: {parent.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor={`draft-desc-${item.ref}`}>{t("intakeDescription")}</label>
                    <textarea
                      id={`draft-desc-${item.ref}`}
                      className="input"
                      rows={4}
                      value={item.description}
                      disabled={proposed}
                      onChange={(event) => update(item.ref, { description: event.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`draft-ac-${item.ref}`}>{t("intakeCriteria")}</label>
                    <textarea
                      id={`draft-ac-${item.ref}`}
                      className="input"
                      rows={3}
                      value={item.acceptanceCriteria || ""}
                      disabled={proposed}
                      placeholder={t("intakeCriteriaPlaceholder")}
                      onChange={(event) => update(item.ref, { acceptanceCriteria: event.target.value || undefined })}
                    />
                  </div>
                  {!proposed && (
                    <button type="button" className="btn btn-ghost small" onClick={() => remove(item.ref)}>
                      <IconTrash size={14} />
                      {t("intakeRemove")}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {actions && !proposed && (
        <div className="intake-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!included.size || unknownIncluded || !actions.propose}
            onClick={create}
          >
            <IconCheck size={14} />
            {t("intakeCreate", { count: included.size })}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("intakeAskSplit"))}>
            {t("intakeSplitMore")}
          </button>
          <span className="hint">{unknownIncluded ? t("intakeUnknownType") : t("intakeEditHint")}</span>
        </div>
      )}
      {proposed && <p className="hint">{t("intakeProposed")}</p>}
    </Card>
  );
}
