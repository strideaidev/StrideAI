import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, Pill, rows, Tone } from "../../chat/cards";
import { IconChart, IconComment, IconSave } from "../../chat/icons";
import { MessageKey, t } from "../../i18n";
import { ANALYZE_DELIVERY } from "../oneClick/definitions";
import { Analysis, analysisMarkdown, Counts, Section } from "./analyze";

export const analyzeCards: CardModule = {
  tools: [ANALYZE_DELIVERY],
  render: (name, data) =>
    name === ANALYZE_DELIVERY && typeof data.status === "string" && Array.isArray(data.sections) ? <AnalyzeCard data={data} /> : null,
};

const STATUS: Record<string, { label: MessageKey; tone: Tone }> = {
  on_track: { label: "analyzeOnTrack", tone: "done" },
  at_risk: { label: "analyzeAtRisk", tone: "progress" },
  off_track: { label: "analyzeOffTrack", tone: "failed" },
};
const VERDICT: Record<string, { label: MessageKey; tone: Tone }> = {
  good: { label: "analyzeGood", tone: "done" },
  watch: { label: "analyzeWatch", tone: "progress" },
  problem: { label: "analyzeProblem", tone: "failed" },
};
const SECTION_LABELS: Record<string, MessageKey> = {
  scope: "analyzeScope",
  quality: "analyzeQuality",
  tests: "analyzeTests",
  risks: "analyzeRisks",
  consistency: "analyzeConsistency",
  implementation: "analyzeImplementation",
};

function tiles(mode: string, counts: Counts, tasks: { total: number; done: number }): [MessageKey, string][] {
  const tests: [MessageKey, string] = ["analyzeTilePassed", `${counts.passed}/${counts.tests}`];
  const bugs: [MessageKey, string] = ["analyzeTileBugs", String(counts.bugsOpen)];
  return mode === "feature"
    ? [
        ["analyzeTileStories", `${counts.storiesDone}/${counts.stories}`],
        ["analyzeTilePoints", String(counts.pointsOpen)],
        bugs,
        tests,
        ["analyzeTileRisks", String(counts.risksOpen)],
      ]
    : [["analyzeTileTasks", `${tasks.done}/${tasks.total}`], ["analyzeTilePrs", String(counts.pullRequestsOpen)], bugs, tests];
}

function AnalyzeCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const item = (data.item || {}) as { id?: number; title?: string; url?: string };
  const status = STATUS[String(data.status)] || STATUS.at_risk;
  const sections = rows<Section>(data.sections);
  const next = rows<string>(data.actions).filter((entry) => typeof entry === "string");
  const unread = rows<string>(data.unread).filter((entry) => typeof entry === "string");
  const fields = rows<{ ref: string; name: string }>(data.htmlFields);
  const [target, setTarget] = React.useState(fields[0]?.ref || "");
  const [saved, setSaved] = React.useState<string>();
  const counts = (data.counts || {}) as Counts;
  const report = () =>
    analysisMarkdown(
      {
        heading: t("analyzeTitle"),
        status: t(status.label),
        sections: Object.fromEntries(Object.entries(SECTION_LABELS).map(([key, label]) => [key, t(label)])),
        verdicts: Object.fromEntries(Object.entries(VERDICT).map(([key, verdict]) => [key, t(verdict.label)])),
        actions: t("analyzeActions"),
      },
      { status: data.status, summary: String(data.summary || ""), sections, actions: next } as Analysis,
    );
  const saveComment = () => {
    if (!actions?.propose || !item.id) return;
    actions.propose("add_work_item_comment", { id: item.id, text: report() });
    setSaved("comment");
  };
  const writeField = () => {
    if (!actions?.propose || !item.id || !target) return;
    actions.propose("update_work_item", { id: item.id, fields: { [target]: report() } });
    setSaved("field");
  };
  return (
    <Card icon={<IconChart size={16} />} title={t("analyzeTitle")} meta={`#${item.id ?? ""} ${item.title || ""}`} url={item.url}>
      <div className="oneclick-body">
        <div className="analyze-head">
          <Pill text={t(status.label)} tone={status.tone} />
          {data.summary ? <span>{String(data.summary)}</span> : null}
        </div>
        <div className="analyze-tiles">
          {tiles(String(data.mode), counts, (data.tasks || { total: 0, done: 0 }) as { total: number; done: number }).map(
            ([label, value]) => (
              <div key={label} className="analyze-tile">
                <strong>{value}</strong>
                <span>{t(label)}</span>
              </div>
            ),
          )}
        </div>
        {sections.map((section) => {
          const verdict = VERDICT[section.verdict] || VERDICT.watch;
          return (
            <div key={section.key} className="analyze-section">
              <div className="analyze-section-head">
                <strong>{t(SECTION_LABELS[section.key] || "analyzeTitle")}</strong>
                <Pill text={t(verdict.label)} tone={verdict.tone} />
              </div>
              <ul>
                {section.points.map((point, index) => (
                  <li key={index}>{point}</li>
                ))}
              </ul>
            </div>
          );
        })}
        {next.length > 0 && (
          <div className="analyze-section">
            <strong>{t("analyzeActions")}</strong>
            <ol>
              {next.map((entry, index) => (
                <li key={index}>{entry}</li>
              ))}
            </ol>
          </div>
        )}
        {unread.length > 0 && <p className="hint">{t("analyzeUnread", { list: unread.join(", ") })}</p>}
        {actions?.propose && item.id && !saved && (
          <div className="intake-actions">
            <button type="button" className="btn" onClick={saveComment}>
              <IconComment size={14} />
              {t("analyzeSaveComment")}
            </button>
            {fields.length > 0 && (
              <>
                <select
                  className="studio-option"
                  aria-label={t("analyzeField")}
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                >
                  {fields.map((entry) => (
                    <option key={entry.ref} value={entry.ref}>
                      {entry.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn" onClick={writeField}>
                  <IconSave size={14} />
                  {t("analyzeWriteField")}
                </button>
              </>
            )}
          </div>
        )}
        {saved && <p className="hint">{t("intakeProposed")}</p>}
      </div>
    </Card>
  );
}
