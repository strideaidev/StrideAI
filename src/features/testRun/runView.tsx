// The test runner card: every test point of the item with its steps; the tester marks each point, saves the marks as
// one run per plan with one approval, and can then file a bug for each failure. Nothing is written without approval.
import * as React from "react";
import { Card, CardActionsContext, ExternalLink } from "../../chat/cards";
import { IconBeaker, IconCheck, IconChevron } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import { OUTCOME_LABEL } from "../testExecution/executionStrip";
import { RECORD_TEST_RESULTS } from "./definitions";
import { bugDrafts, Filter, Mark, ResultOutcome, resultArgs, RunnerCase, RunnerData, visibleCases } from "./runner";

const MARKS: { outcome: ResultOutcome; label: MessageKey; key: string }[] = [
  { outcome: "passed", label: "trunPass", key: "pass" },
  { outcome: "failed", label: "trunFail", key: "fail" },
  { outcome: "blocked", label: "trunBlock", key: "block" },
  { outcome: "notApplicable", label: "trunNotApplicable", key: "na" },
];

const FILTERS: { value: Filter; label: MessageKey }[] = [
  { value: "open", label: "trunFilterOpen" },
  { value: "failed", label: "trunFilterFailed" },
  { value: "all", label: "trunFilterAll" },
];

export function RunnerCard({ data }: { data: RunnerData }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const [filter, setFilter] = React.useState<Filter>(() =>
    data.cases.some((testCase) => testCase.points.some((point) => point.outcome !== "passed")) ? "open" : "all",
  );
  const [marks, setMarks] = React.useState<Record<number, Mark>>({});
  const [open, setOpen] = React.useState<number | undefined>(() => data.cases.find((testCase) => testCase.points.length)?.id);
  const [saved, setSaved] = React.useState(false);
  const [bugsFiled, setBugsFiled] = React.useState(false);
  const cases = visibleCases(data.cases, filter);
  const marked = Object.keys(marks).length;
  const failures = Object.values(marks).filter((mark) => mark.outcome === "failed").length;
  const editable = !!actions?.propose && !saved;

  const mark = (pointId: number, patch: Partial<Mark> | undefined) =>
    setMarks((current) => {
      const next = { ...current };
      if (!patch) delete next[pointId];
      else next[pointId] = { ...(current[pointId] || { outcome: "passed" }), ...patch } as Mark;
      return next;
    });
  // Marking every point of a test case at once, the common case of one configuration.
  const markCase = (testCase: RunnerCase, outcome: ResultOutcome) => {
    for (const point of testCase.points) mark(point.id, { outcome });
  };

  const save = () => {
    const results = resultArgs(data.cases, marks);
    if (!results.length || !actions?.propose) return;
    actions.propose(RECORD_TEST_RESULTS, { workItemId: data.item.id, results });
    setSaved(true);
  };
  const fileBugs = () => {
    const items = bugDrafts(data, data.cases, marks);
    if (!items.length || !actions?.propose) return;
    actions.propose("create_work_items", { items });
    setBugsFiled(true);
  };

  const points = data.cases.reduce((sum, testCase) => sum + testCase.points.length, 0);
  return (
    <Card icon={<IconBeaker size={16} />} title={t("trunTitle")} meta={`#${data.item.id} ${data.item.title}`} url={data.item.url}>
      <div className="oneclick-body trun">
        <p className="hint">{data.brief}</p>
        {data.access === "denied" && <p className="hint">{t("trunDeniedHint")}</p>}
        {data.hidden > 0 && <p className="hint">{t("trunHidden", { count: data.hidden })}</p>}
        {points > 0 && (
          <div className="trun-filters" role="group" aria-label={t("trunFilter")}>
            {FILTERS.map((entry) => (
              <button
                key={entry.value}
                type="button"
                className={`btn btn-small ${filter === entry.value ? "btn-primary" : ""}`}
                aria-pressed={filter === entry.value}
                onClick={() => setFilter(entry.value)}
              >
                {t(entry.label)}
              </button>
            ))}
          </div>
        )}
        {points > 0 && !cases.length && <p className="hint">{t("trunNothingHere")}</p>}
        <ul className="trun-cases">
          {cases.map((testCase) => {
            const expanded = open === testCase.id;
            return (
              <li key={testCase.id} className={`trun-case ${expanded ? "open" : ""}`}>
                <div className="trun-case-head">
                  <button
                    type="button"
                    className={`icon-button small draft-toggle ${expanded ? "open" : ""}`}
                    aria-expanded={expanded}
                    aria-label={expanded ? t("intakeCollapse") : t("intakeExpand")}
                    onClick={() => setOpen(expanded ? undefined : testCase.id)}
                  >
                    <IconChevron size={14} />
                  </button>
                  <span className="trun-case-title">
                    <ExternalLink href={testCase.url}>#{testCase.id}</ExternalLink> {testCase.title}
                    {testCase.story && (
                      <span className="hint">
                        {" "}
                        · #{testCase.storyId} {testCase.story}
                      </span>
                    )}
                  </span>
                  {editable && testCase.points.length > 1 && (
                    <button type="button" className="btn btn-small" onClick={() => markCase(testCase, "passed")}>
                      {t("trunPassAll")}
                    </button>
                  )}
                </div>
                {!testCase.points.length && <p className="hint trun-indent">{t("trunNotInSuite")}</p>}
                {expanded && testCase.steps.length > 0 && (
                  <ol className="trun-steps">
                    {testCase.steps.map((step, index) => (
                      <li key={index}>
                        <span>{step.action}</span>
                        {step.expected && (
                          <span className="hint">
                            {" "}
                            → {t("trunExpected")} {step.expected}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
                {expanded && !testCase.steps.length && testCase.points.length > 0 && <p className="hint trun-indent">{t("trunNoSteps")}</p>}
                {testCase.points.map((point) => {
                  const current = marks[point.id];
                  return (
                    <div key={point.id} className="trun-point">
                      <div className="trun-point-head">
                        <span className={`tex-outcome tex-text-${point.outcome}`}>
                          <i className={`tex-dot tex-${point.outcome}`} />
                          {t(OUTCOME_LABEL[point.outcome])}
                        </span>
                        <span className="hint">
                          {[point.configuration, point.plan, point.suite, point.tester].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                      {editable && (
                        <div className="trun-marks" role="group" aria-label={t("trunMarkLabel")}>
                          {MARKS.map((entry) => (
                            <button
                              key={entry.key}
                              type="button"
                              className={`btn btn-small trun-mark trun-${entry.key} ${current?.outcome === entry.outcome ? "on" : ""}`}
                              aria-pressed={current?.outcome === entry.outcome}
                              onClick={() => mark(point.id, current?.outcome === entry.outcome ? undefined : { outcome: entry.outcome })}
                            >
                              {t(entry.label)}
                            </button>
                          ))}
                        </div>
                      )}
                      {editable && current && (
                        <div className="trun-detail">
                          {current.outcome === "failed" && testCase.steps.length > 0 && (
                            <select
                              className="input compact-select"
                              aria-label={t("trunFailedStep")}
                              value={current.failedStep || ""}
                              onChange={(event) => mark(point.id, { failedStep: Number(event.target.value) || undefined })}
                            >
                              <option value="">{t("trunFailedStep")}</option>
                              {testCase.steps.map((step, index) => (
                                <option key={index} value={index + 1}>
                                  {index + 1}. {step.action.slice(0, 60)}
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            className="input"
                            aria-label={t("trunComment")}
                            placeholder={current.outcome === "failed" ? t("trunWhatHappened") : t("trunComment")}
                            value={current.comment || ""}
                            maxLength={1000}
                            onChange={(event) => mark(point.id, { comment: event.target.value })}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </li>
            );
          })}
        </ul>
        {editable && points > 0 && (
          <div className="intake-actions">
            <button type="button" className="btn btn-primary" disabled={!marked} onClick={save}>
              <IconCheck size={14} />
              {t("trunSave", { count: marked })}
            </button>
          </div>
        )}
        {saved && <p className="hint">{t("intakeProposed")}</p>}
        {saved && failures > 0 && data.bugType && !bugsFiled && (
          <div className="intake-actions">
            <button type="button" className="btn" onClick={fileBugs}>
              {t("trunFileBugs", { count: failures, type: data.bugType })}
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}
