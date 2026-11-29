import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, rows, SegmentBar } from "../../chat/cards";
import { IconCheck, IconSave, IconSearch } from "../../chat/icons";
import { t } from "../../i18n";
import { countByStatus, DiscoveryQuestion, draftMessage, groupByArea, QuestionStatus } from "./discovery";
import { EXPLORE_TOPIC } from "./toolsDiscovery";

export const discoveryCards: CardModule = {
  tools: [EXPLORE_TOPIC],
  render: (name, data) => (name === EXPLORE_TOPIC && Array.isArray(data.questions) ? <DiscoveryCard data={data} /> : null),
};

const STATUS_KEY = { known: "discoveryKnown", assumed: "discoveryAssumed", open: "discoveryOpen" } as const;
const STATUS_TONE = { known: "done", assumed: "proposed", open: "failed" } as const;

function DiscoveryCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const questions = rows<DiscoveryQuestion>(data.questions);
  const topic = String(data.topic || "");
  const wiki = data.wiki as { path: string; content: string } | undefined;
  const counts = countByStatus(questions);
  const [filter, setFilter] = React.useState<QuestionStatus | "all">("all");
  const [chosen, setChosen] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(questions.filter((question) => question.status === "open").map((question) => [question.id, true])),
  );
  const [saved, setSaved] = React.useState(false);
  const picked = questions.filter((question) => chosen[question.id]);
  const shown = filter === "all" ? questions : questions.filter((question) => question.status === filter);
  return (
    <Card icon={<IconSearch size={16} />} title={t("discoveryTitle", { topic })} meta={t("discoveryMeta", { count: questions.length })}>
      {data.summary ? <p className="diagram-note">{String(data.summary)}</p> : null}
      <div className="intake-summary discovery-bar">
        <SegmentBar
          segments={(["known", "assumed", "open"] as const).map((status) => ({
            tone: STATUS_TONE[status],
            value: counts[status],
            label: `${t(STATUS_KEY[status])}: ${counts[status]}`,
          }))}
        />
      </div>
      <div className="intake-summary">
        {(["all", "known", "assumed", "open"] as const).map((status) => (
          <button type="button" key={status} className={`chip ${filter === status ? "on" : ""}`} onClick={() => setFilter(status)}>
            {status === "all" ? t("discoveryAll") : t(STATUS_KEY[status])}
            <b>{status === "all" ? questions.length : counts[status]}</b>
          </button>
        ))}
      </div>
      {groupByArea(shown).map((group) => (
        <div className="discovery-group" key={group.area}>
          <div className="section-label">{group.area}</div>
          <ul className="discovery-list">
            {group.questions.map((question) => (
              <li key={question.id} className={`discovery-item status-${question.status}`}>
                <input
                  type="checkbox"
                  checked={!!chosen[question.id]}
                  aria-label={t("intakeInclude", { title: question.question })}
                  onChange={(event) => setChosen({ ...chosen, [question.id]: event.target.checked })}
                />
                <div>
                  <div className="discovery-question">
                    <span className={`discovery-status ${question.status}`}>{t(STATUS_KEY[question.status])}</span> {question.question}
                  </div>
                  {question.answer && <div className="discovery-answer">{question.answer}</div>}
                  {question.source && (
                    <small className="muted">
                      {question.url ? <ExternalLink href={question.url}>{question.source}</ExternalLink> : question.source}
                    </small>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {actions && (
        <div className="intake-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!picked.length}
            onClick={() => actions.ask(draftMessage({ topic, summary: String(data.summary || ""), questions }, picked))}
          >
            <IconCheck size={14} />
            {t("discoveryDraft", { count: picked.length })}
          </button>
          {wiki && actions.propose && !saved && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                actions.propose?.("save_wiki_page", { path: wiki.path, content: wiki.content, mode: "replace" });
                setSaved(true);
              }}
            >
              <IconSave size={14} />
              {t("diagramSaveWiki")}
            </button>
          )}
          {saved && <span className="hint">{t("diagramProposed")}</span>}
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("discoveryAskMore", { topic }))}>
            {t("discoveryMore")}
          </button>
        </div>
      )}
    </Card>
  );
}
