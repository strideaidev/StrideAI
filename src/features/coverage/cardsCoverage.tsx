import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, Pill, rows, Tone } from "../../chat/cards";
import { IconBeaker, IconCheck, IconChevron } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import type { Focus, ProposedTestCase } from "./coverage";
import type { TestParameters } from "../../platform/ado/workItems";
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

// The extra kinds a person can ask for from a story's card; a bug gets regression tests by itself.
const MORE: { focus: Focus; label: MessageKey }[] = [
  { focus: "smoke", label: "coverageFocusSmoke" },
  { focus: "negative", label: "coverageFocusNegative" },
  { focus: "security", label: "coverageFocusSecurity" },
  { focus: "accessibility", label: "coverageFocusAccessibility" },
  { focus: "performance", label: "coverageFocusPerformance" },
];
const FOCUS_LABEL: Record<string, MessageKey> = {
  ...Object.fromEntries(MORE.map((entry) => [entry.focus, entry.label])),
  regression: "coverageFocusRegression",
};
const PRIORITIES = [1, 2, 3, 4];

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
  const uncovered = rows<string>(data.stillMissing).filter((entry) => typeof entry === "string");
  const sharedTitles = new Map(rows<LinkedCase>(data.sharedSteps).map((entry) => [entry.id, entry]));
  const focus = typeof data.focus === "string" ? data.focus : undefined;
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
          .filter((step) => step.sharedStepsId || step.action.trim())
          .map((step) =>
            step.sharedStepsId ? { sharedStepsId: step.sharedStepsId } : { action: step.action.trim(), expected: step.expected.trim() },
          ),
        ...(draft.parameters ? { parameters: draft.parameters } : {}),
        fields: {
          ...(item.area ? { "System.AreaPath": item.area } : {}),
          ...(item.iteration ? { "System.IterationPath": item.iteration } : {}),
          ...(draft.priority ? { "Microsoft.VSTS.Common.Priority": draft.priority } : {}),
          ...(draft.testData?.trim() ? { "System.Description": `${t("coverageTestData")}: ${draft.testData.trim()}` } : {}),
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
          {focus && FOCUS_LABEL[focus] ? (
            <Pill text={t(FOCUS_LABEL[focus])} tone="proposed" />
          ) : (
            <>
              <Pill text={t(decision.label)} tone={decision.tone} />
              <span className="hint">
                {t("coverageCounts", { covered: covered.length, missing: missing.length, existing: existing.length })}
              </span>
            </>
          )}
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

        {uncovered.length > 0 && (
          <p className="hint">
            {t("coverageStillMissing")} {uncovered.join(" · ")}
          </p>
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
                      <select
                        className="input compact-select"
                        aria-label={t("coveragePriority")}
                        title={t("coveragePriority")}
                        value={draft.priority || ""}
                        disabled={!editable}
                        onChange={(event) => update(draft.key, { priority: Number(event.target.value) || undefined })}
                      >
                        <option value="">{t("coveragePriority")}</option>
                        {PRIORITIES.map((value) => (
                          <option key={value} value={value}>
                            P{value}
                          </option>
                        ))}
                      </select>
                      <span className="hint">
                        {t("coverageSteps", { count: draft.steps.length })}
                        {draft.parameters ? ` · ${t("coverageRuns", { count: draft.parameters.rows.length })}` : ""}
                      </span>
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
                    {expanded && draft.covers && draft.covers.length > 0 && (
                      <p className="hint coverage-covers">{t("coverageCovers", { list: draft.covers.join(" · ") })}</p>
                    )}
                    {expanded && (
                      <label className="coverage-data">
                        <span className="hint">{t("coverageTestData")}</span>
                        <input
                          className="input"
                          value={draft.testData || ""}
                          maxLength={500}
                          disabled={!editable}
                          onChange={(event) => update(draft.key, { testData: event.target.value })}
                        />
                      </label>
                    )}
                    {expanded && (
                      <ol className="coverage-steps">
                        {draft.steps.map((step, index) =>
                          step.sharedStepsId ? (
                            <li key={index} className="coverage-shared">
                              <ExternalLink href={sharedTitles.get(step.sharedStepsId)?.url}>
                                {t("coverageSharedStep", { id: step.sharedStepsId })}
                              </ExternalLink>{" "}
                              {sharedTitles.get(step.sharedStepsId)?.title || ""}
                            </li>
                          ) : (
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
                          ),
                        )}
                      </ol>
                    )}
                    {expanded && draft.parameters && <ParameterTable parameters={draft.parameters} />}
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
        {actions?.run && item.id && focus !== "regression" && (
          <div className="coverage-more" role="group" aria-label={t("coverageMore")}>
            <span className="hint">{t("coverageMore")}</span>
            {MORE.filter((entry) => entry.focus !== focus).map((entry) => (
              <button
                key={entry.focus}
                type="button"
                className="btn btn-small"
                onClick={() => actions.run?.(CHECK_TEST_COVERAGE, { id: item.id, focus: entry.focus })}
              >
                {t(entry.label)}
              </button>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

/** An outline's values: one row per run, the column names as the steps write them after @. */
export function ParameterTable({ parameters }: { parameters: TestParameters }): React.JSX.Element {
  return (
    <div className="coverage-parameters">
      <span className="hint">{t("coverageParameters")}</span>
      <table>
        <thead>
          <tr>
            {parameters.names.map((name) => (
              <th key={name}>@{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {parameters.rows.map((row, index) => (
            <tr key={index}>
              {row.map((value, column) => (
                <td key={column}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
