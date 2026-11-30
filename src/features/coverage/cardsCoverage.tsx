import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, Pill, rows, Tone } from "../../chat/cards";
import { IconBeaker, IconCheck, IconChevron } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import type { ProposedTestCase } from "./coverage";
import { CHECK_TEST_COVERAGE } from "../oneClick/definitions";

export const coverageCards: CardModule = {
  tools: [CHECK_TEST_COVERAGE],
  render: (name, data) =>
    name === CHECK_TEST_COVERAGE && typeof data.decision === "string" && Array.isArray(data.proposed) ? <CoverageCard data={data} /> : null,
};

interface LinkedCase {
  id: number;
  title: string;
  url?: string;
}

const DECISION: Record<string, { label: MessageKey; tone: Tone }> = {
  SUFFICIENT: { label: "coverageSufficient", tone: "done" },
  INSUFFICIENT: { label: "coverageInsufficient", tone: "progress" },
  EMPTY: { label: "coverageEmpty", tone: "proposed" },
};

interface Draft extends ProposedTestCase {
  key: string;
  selected: boolean;
}

function CoverageCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const item = (data.item || {}) as { id?: number; title?: string; url?: string; area?: string; iteration?: string };
  const decision = DECISION[String(data.decision)] || DECISION.INSUFFICIENT;
  const covered = rows<{ scenario: string; testCases: LinkedCase[] }>(data.covered);
  const missing = rows<string>(data.missing).filter((entry) => typeof entry === "string");
  const existing = rows<LinkedCase & { steps?: number }>(data.existing);
  const [drafts, setDrafts] = React.useState<Draft[]>(() =>
    rows<ProposedTestCase>(data.proposed).map((testCase, index) => ({ ...testCase, key: `t${index}`, selected: true })),
  );
  const [open, setOpen] = React.useState<string>();
  const [proposed, setProposed] = React.useState(false);
  const editable = !!actions?.propose && !!item.id && !proposed;
  const selected = drafts.filter((draft) => draft.selected && draft.title.trim());

  const update = (key: string, patch: Partial<Draft>) =>
    setDrafts(drafts.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));
  const updateStep = (key: string, index: number, patch: Partial<ProposedTestCase["steps"][number]>) =>
    setDrafts(
      drafts.map((draft) =>
        draft.key === key
          ? { ...draft, steps: draft.steps.map((step, position) => (position === index ? { ...step, ...patch } : step)) }
          : draft,
      ),
    );
  const create = () => {
    if (!editable || !selected.length) return;
    actions?.propose?.("create_work_items", {
      items: selected.map((draft) => ({
        type: "Test Case",
        title: draft.title.trim(),
        testsId: item.id,
        steps: draft.steps
          .filter((step) => step.action.trim())
          .map((step) => ({ action: step.action.trim(), expected: step.expected.trim() })),
        fields: {
          ...(item.area ? { "System.AreaPath": item.area } : {}),
          ...(item.iteration ? { "System.IterationPath": item.iteration } : {}),
        },
      })),
    });
    setProposed(true);
  };

  return (
    <Card
      icon={<IconBeaker size={16} />}
      title={t("coverageTitle")}
      meta={item.id ? `#${item.id}${item.title ? ` ${item.title}` : ""}` : undefined}
      url={item.url}
    >
      <div className="oneclick-body">
        <div className="coverage-head">
          <Pill text={t(decision.label)} tone={decision.tone} />
          <span className="hint">
            {t("coverageCounts", { covered: covered.length, missing: missing.length, existing: existing.length })}
          </span>
        </div>
        {typeof data.reason === "string" && data.reason && <p>{data.reason}</p>}
        {typeof data.unread === "number" && data.unread > 0 && <p className="hint">{t("coverageUnread", { count: data.unread })}</p>}

        {(covered.length > 0 || missing.length > 0) && (
          <ul className="coverage-list">
            {covered.map((entry, index) => (
              <li key={`c${index}`} className="covered">
                <IconCheck size={14} />
                <span>{entry.scenario}</span>
                <span className="coverage-cases">
                  {entry.testCases.map((testCase) => (
                    <ExternalLink key={testCase.id} href={testCase.url}>
                      #{testCase.id}
                    </ExternalLink>
                  ))}
                </span>
              </li>
            ))}
            {missing.map((scenario, index) => (
              <li key={`m${index}`} className="missing">
                <span className="coverage-dot" aria-hidden="true" />
                <span>{scenario}</span>
                <span className="coverage-cases hint">{t("coverageMissing")}</span>
              </li>
            ))}
          </ul>
        )}

        {drafts.length > 0 && (
          <>
            <h4 className="coverage-subtitle">{t("coverageProposed", { count: drafts.length })}</h4>
            <ul className="draft-tree coverage-drafts">
              {drafts.map((draft) => {
                const expanded = open === draft.key;
                return (
                  <li key={draft.key} className={`draft-item ${expanded ? "open" : ""}`}>
                    <div className="draft-row">
                      <input
                        type="checkbox"
                        aria-label={t("coverageSelect")}
                        checked={draft.selected}
                        disabled={!editable}
                        onChange={(event) => update(draft.key, { selected: event.target.checked })}
                      />
                      <input
                        className="draft-title"
                        aria-label={t("intakeTitle")}
                        value={draft.title}
                        disabled={!editable}
                        onChange={(event) => update(draft.key, { title: event.target.value })}
                      />
                      <span className="hint">{t("coverageSteps", { count: draft.steps.length })}</span>
                      <button
                        type="button"
                        className={`icon-button small draft-toggle ${expanded ? "open" : ""}`}
                        aria-expanded={expanded}
                        aria-label={expanded ? t("intakeCollapse") : t("intakeExpand")}
                        onClick={() => setOpen(expanded ? undefined : draft.key)}
                      >
                        <IconChevron size={14} />
                      </button>
                    </div>
                    {expanded && (
                      <ol className="coverage-steps">
                        {draft.steps.map((step, index) => (
                          <li key={index}>
                            <textarea
                              className="input"
                              rows={2}
                              aria-label={t("coverageAction")}
                              value={step.action}
                              disabled={!editable}
                              onChange={(event) => updateStep(draft.key, index, { action: event.target.value })}
                            />
                            <textarea
                              className="input"
                              rows={2}
                              aria-label={t("coverageExpected")}
                              placeholder={t("coverageExpected")}
                              value={step.expected}
                              disabled={!editable}
                              onChange={(event) => updateStep(draft.key, index, { expected: event.target.value })}
                            />
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {existing.length > 0 && (
          <details className="estimate-section">
            <summary>{t("coverageExisting", { count: existing.length })}</summary>
            <ul>
              {existing.map((testCase) => (
                <li key={testCase.id}>
                  <ExternalLink href={testCase.url}>#{testCase.id}</ExternalLink> {testCase.title}
                  {testCase.steps === 0 && <span className="hint"> · {t("coverageNoSteps")}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}

        {editable && drafts.length > 0 && (
          <div className="intake-actions">
            <button type="button" className="btn btn-primary" disabled={!selected.length} onClick={create}>
              <IconCheck size={14} />
              {t("coverageCreate", { count: selected.length })}
            </button>
          </div>
        )}
        {proposed && <p className="hint">{t("intakeProposed")}</p>}
      </div>
    </Card>
  );
}
