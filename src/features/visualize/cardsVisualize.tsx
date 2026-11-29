import * as React from "react";
import { Card, CardActionsContext, CardModule, Dict, ExternalLink, rows } from "../../chat/cards";
import { IconCheck, IconChart, IconCopy, IconSave } from "../../chat/icons";
import { copyText } from "../../lib/clipboard";
import { t } from "../../i18n";
import { DRAW_DIAGRAM } from "./toolsVisualize";

export const visualizeCards: CardModule = {
  tools: [DRAW_DIAGRAM],
  render: (name, data) => (name === DRAW_DIAGRAM && typeof data.mermaid === "string" ? <DiagramCard data={data} /> : null),
};

function DiagramCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const source = String(data.mermaid);
  const title = String(data.title || t("diagramTitle"));
  const kind = String(data.kind || "");
  const wiki = data.wiki as { path: string; content: string } | undefined;
  const links = rows<{ label: string; url: string }>(data.workItems);
  const issues = rows<string>(data.issues);
  const [copied, setCopied] = React.useState(false);
  const [proposed, setProposed] = React.useState(false);
  const [path, setPath] = React.useState(wiki?.path || "");
  const copy = async () => {
    await copyText(source).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  const save = () => {
    if (!actions?.propose || !wiki) return;
    actions.propose("save_wiki_page", { path: path.trim() || wiki.path, content: wiki.content, mode: "replace" });
    setProposed(true);
  };
  return (
    <Card
      icon={<IconChart size={16} />}
      title={title}
      meta={kind ? t("diagramKind", { kind, lines: Number(data.lines) || source.split("\n").length }) : undefined}
    >
      <pre className="diagram-source" tabIndex={0} aria-label={t("diagramSourceLabel")}>
        <code>{source}</code>
      </pre>
      {data.note ? <p className="diagram-note">{String(data.note)}</p> : null}
      {issues.length > 0 && (
        <ul className="intake-issues">
          {issues.map((issue, index) => (
            <li key={index}>{issue}</li>
          ))}
        </ul>
      )}
      {links.length > 0 && (
        <p className="diagram-links">
          {t("diagramDrawnFrom")}{" "}
          {links.map((link, index) => (
            <React.Fragment key={link.url}>
              {index ? ", " : ""}
              <ExternalLink href={link.url}>{link.label}</ExternalLink>
            </React.Fragment>
          ))}
        </p>
      )}
      <p className="hint diagram-hint">{t("diagramPreviewHint")}</p>
      {actions && !proposed && (
        <div className="intake-actions diagram-actions">
          <input
            className="input diagram-path"
            aria-label={t("diagramWikiPath")}
            value={path}
            onChange={(event) => setPath(event.target.value)}
          />
          <button type="button" className="btn btn-primary" disabled={!actions.propose || !wiki} onClick={save}>
            <IconSave size={14} />
            {t("diagramSaveWiki")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
            {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
            {copied ? t("diagramCopied") : t("diagramCopy")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => actions.ask(t("diagramAskRevise", { title }))}>
            {t("diagramRevise")}
          </button>
        </div>
      )}
      {proposed && <p className="hint">{t("diagramProposed")}</p>}
    </Card>
  );
}
