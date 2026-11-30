import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, rows } from "../../chat/cards";
import { IconCheck, IconCopy, IconDownload, IconEdit, IconPullRequest } from "../../chat/icons";
import { saveFile } from "../../chat/charts";
import { copyText } from "../../lib/clipboard";
import { t } from "../../i18n";
import type { DiffPart, FieldRewrite } from "./rewrite";
import { GENERATE_FILES, PROPOSE_REWRITE } from "./toolsRewrite";

export const rewriteCards: CardModule = {
  tools: [PROPOSE_REWRITE, GENERATE_FILES],
  render: (name, data) =>
    name === PROPOSE_REWRITE && Array.isArray(data.rewrites) ? (
      <RewriteCard data={data} />
    ) : name === GENERATE_FILES && Array.isArray(data.files) ? (
      <FilesCard data={data} />
    ) : null,
};

interface RewriteRow extends FieldRewrite {
  diff: DiffPart[];
  changed: number;
}

const FIELD_LABEL: Record<string, string> = {
  "System.Title": "Title",
  "System.Description": "Description",
  "Microsoft.VSTS.Common.AcceptanceCriteria": "Acceptance criteria",
  "Microsoft.VSTS.TCM.ReproSteps": "Repro steps",
  "Microsoft.VSTS.TCM.SystemInfo": "System info",
};
const fieldLabel = (field: unknown) =>
  FIELD_LABEL[String(field)] ||
  String(field || "")
    .split(".")
    .pop() ||
  String(field || "");

function DiffText({ parts, side }: { parts: DiffPart[]; side: "before" | "after" }): React.JSX.Element {
  return (
    <>
      {parts
        .filter((part) => part.kind === "same" || (side === "before" ? part.kind === "removed" : part.kind === "added"))
        .map((part, index) =>
          part.kind === "same" ? (
            <React.Fragment key={index}>{part.text}</React.Fragment>
          ) : (
            <mark key={index} className={part.kind}>
              {part.text}
            </mark>
          ),
        )}
    </>
  );
}

export function RewriteCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const rewrites = rows<RewriteRow>(data.rewrites).map((rewrite) => ({
    ...rewrite,
    field: String(rewrite.field || ""),
    before: String(rewrite.before || ""),
    after: String(rewrite.after || ""),
    diff: rows<DiffPart>(rewrite.diff),
    changed: Number(rewrite.changed) || 0,
  }));
  const issues = rows<string>(data.issues);
  const [included, setIncluded] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(rewrites.map((rewrite) => [rewrite.field, true])),
  );
  const [view, setView] = React.useState<"side" | "after">("side");
  const [proposed, setProposed] = React.useState(false);
  const chosen = rewrites.filter((rewrite) => included[rewrite.field]);
  const apply = () => {
    if (!actions?.propose || !chosen.length) return;
    actions.propose("update_work_item", {
      id: Number(data.workItemId),
      fields: Object.fromEntries(chosen.map((rewrite) => [rewrite.field, rewrite.after])),
    });
    setProposed(true);
  };
  return (
    <Card
      icon={<IconEdit size={16} />}
      title={t("rewriteTitle", { id: String(data.workItemId) })}
      meta={String(data.intent || "")}
      url={String(data.url || "")}
    >
      <div className="intake-summary">
        <span>{String(data.title || "")}</span>
        <span className="spacer" />
        <button type="button" className={`chip ${view === "side" ? "on" : ""}`} onClick={() => setView("side")}>
          {t("rewriteSideBySide")}
        </button>
        <button type="button" className={`chip ${view === "after" ? "on" : ""}`} onClick={() => setView("after")}>
          {t("rewriteNewOnly")}
        </button>
      </div>
      {rewrites.map((rewrite) => (
        <section className="rewrite-field" key={rewrite.field}>
          <label className="rewrite-head">
            <input
              type="checkbox"
              checked={!!included[rewrite.field]}
              disabled={proposed}
              onChange={(event) => setIncluded({ ...included, [rewrite.field]: event.target.checked })}
            />
            <strong>{fieldLabel(rewrite.field)}</strong>
            <small className="muted">{t("rewriteChanged", { percent: rewrite.changed })}</small>
          </label>
          <div className={`rewrite-columns ${view}`}>
            {view === "side" && (
              <div className="rewrite-pane before">
                <div className="section-label">{t("rewriteBefore")}</div>
                <p>{rewrite.before ? <DiffText parts={rewrite.diff} side="before" /> : <em className="muted">{t("rewriteEmpty")}</em>}</p>
              </div>
            )}
            <div className="rewrite-pane after">
              <div className="section-label">{t("rewriteAfter")}</div>
              <p>{view === "side" ? <DiffText parts={rewrite.diff} side="after" /> : rewrite.after}</p>
            </div>
          </div>
        </section>
      ))}
      {issues.length > 0 && (
        <ul className="intake-issues">
          {issues.map((issue, index) => (
            <li key={index}>{issue}</li>
          ))}
        </ul>
      )}
      {actions && !proposed && (
        <div className="intake-actions">
          <button type="button" className="btn btn-primary" disabled={!chosen.length || !actions.propose} onClick={apply}>
            <IconCheck size={14} />
            {t("rewriteApply", { count: chosen.length })}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("rewriteAskShorter"))}>
            {t("rewriteShorter")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("rewriteAskFormal"))}>
            {t("rewriteFormal")}
          </button>
        </div>
      )}
      {proposed && <p className="hint">{t("intakeProposed")}</p>}
    </Card>
  );
}

interface GeneratedFile {
  path: string;
  language: string;
  content: string;
  note: string;
}

function FilesCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const files = rows<GeneratedFile>(data.files).map((file) => ({
    ...file,
    path: String(file.path || "file.txt"),
    content: String(file.content || ""),
    language: String(file.language || ""),
    note: String(file.note || ""),
  }));
  const covers = rows<string>(data.covers);
  const gaps = rows<string>(data.gaps);
  const items = rows<{ id: number; url: string }>(data.workItems);
  const [current, setCurrent] = React.useState(0);
  const [copied, setCopied] = React.useState(false);
  const file = files[Math.min(current, files.length - 1)];
  if (!file) return <></>;
  const copy = async () => {
    await copyText(file.content).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  const download = () => saveFile(new Blob([file.content], { type: "text/plain;charset=utf-8" }), file.path.split("/").pop() || "file.txt");
  const commit = () =>
    actions?.ask(
      t("generateAskCommit", {
        count: files.length,
        repository: String(data.repository || "") || t("generateRepoUnknown"),
        paths: files.map((entry) => entry.path).join(", "),
      }),
    );
  return (
    <Card
      icon={<IconPullRequest size={16} />}
      title={String(data.title || "")}
      meta={t("generateMeta", { count: files.length, lines: Number(data.lines) || 0 })}
    >
      {files.length > 1 && (
        <div className="wireframe-tabs" role="tablist">
          {files.map((entry, index) => (
            <button
              type="button"
              role="tab"
              key={entry.path}
              aria-selected={index === current}
              className={`chip ${index === current ? "on" : ""}`}
              onClick={() => setCurrent(index)}
            >
              {entry.path.split("/").pop()}
            </button>
          ))}
        </div>
      )}
      <div className="md-code generated-file">
        <div className="md-code-header">
          <span>
            {file.path}
            {file.language ? ` · ${file.language}` : ""}
          </span>
          <button type="button" onClick={() => void copy()}>
            {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
            {copied ? t("copied") : t("copy")}
          </button>
        </div>
        <pre>
          <code>{file.content}</code>
        </pre>
      </div>
      {file.note && <p className="diagram-note">{file.note}</p>}
      {(covers.length > 0 || gaps.length > 0) && (
        <div className="generate-coverage">
          {covers.length > 0 && (
            <div>
              <div className="section-label">{t("generateCovers")}</div>
              <ul>
                {covers.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {gaps.length > 0 && (
            <div>
              <div className="section-label">{t("generateGaps")}</div>
              <ul>
                {gaps.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {items.length > 0 && (
        <p className="diagram-links">
          {t("diagramDrawnFrom")}{" "}
          {items.map((item, index) => (
            <React.Fragment key={item.id}>
              {index ? ", " : ""}
              <ExternalLink href={item.url}>#{item.id}</ExternalLink>
            </React.Fragment>
          ))}
        </p>
      )}
      {actions && (
        <div className="intake-actions">
          <button type="button" className="btn btn-primary" onClick={commit}>
            <IconPullRequest size={14} />
            {t("generateCommit")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={download}>
            <IconDownload size={14} />
            {t("generateDownload")}
          </button>
          <span className="hint">{t("generateHint")}</span>
        </div>
      )}
    </Card>
  );
}
