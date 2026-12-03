import * as React from "react";
import { CardModule, Dict, ToolCardContext } from "../../chat/cards";
import { chartPng } from "../../chat/charts";
import { fileSafe, saveFile } from "../../lib/files";
import { DocActionsContext } from "./docActions";
import { Block, documentBlocks, documentMarkdown, DocumentData, documentSheets, Inline, sectionBlocks } from "./documents";
import { IconDownload, IconSave } from "../../chat/icons";
import { getLanguage, MessageKey, t } from "../../i18n";
import { safeHref } from "../../lib/safeUrl";
import type { ChartImage } from "./office";

// The Word and Excel writer loads only when someone downloads a document.
const office = () => import(/* webpackChunkName: "office" */ "./office");
import { fromBase64 } from "../../lib/base64";
import { WordTemplate } from "./templatesStore";
import { documentText, DocumentVersion } from "./documentStore";
import { DiffPart, wordDiff } from "../rewrite/rewrite";

export const docCards: CardModule = {
  tools: ["create_document", "create_test_report"],
  render: (_name, data) =>
    Array.isArray(data.sections) && typeof data.title === "string" ? <DocumentCard data={data as unknown as DocumentData} /> : null,
};

const TEMPLATE_LABELS: Record<string, MessageKey> = {
  status: "docTemplateStatus",
  sprintReview: "docTemplateSprintReview",
  retrospective: "docTemplateRetrospective",
  releaseNotes: "docTemplateReleaseNotes",
  requirements: "docTemplateRequirements",
  traceability: "docTemplateTraceability",
  testReport: "docTemplateTestReport",
  custom: "docTemplateCustom",
};
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function InlineText({ parts }: { parts: Inline }): React.JSX.Element {
  return (
    <>
      {parts.map((part, index) =>
        part.bold ? <strong key={index}>{part.text}</strong> : <React.Fragment key={index}>{part.text}</React.Fragment>,
      )}
    </>
  );
}

/** Prints only the document; the browser's print window can save it as PDF. */
function printDocument(node: HTMLElement, title: string): void {
  const container = document.createElement("div");
  container.className = "print-container";
  container.appendChild(node.cloneNode(true));
  document.body.appendChild(container);
  document.body.classList.add("printing-doc");
  const previous = document.title;
  document.title = title;
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    container.remove();
    document.body.classList.remove("printing-doc");
    document.title = previous;
  };
  window.addEventListener("afterprint", done, { once: true });
  window.print();
  window.setTimeout(done, 120_000);
}

function Preview({ blocks, data }: { blocks: Block[]; data: DocumentData }): React.JSX.Element {
  const renderCard = React.useContext(ToolCardContext);
  const out: React.JSX.Element[] = [];
  let bullets: Inline[] = [];
  const flush = () => {
    if (bullets.length)
      out.push(
        <ul key={`ul-${out.length}`}>
          {bullets.map((parts, index) => (
            <li key={index}>
              <InlineText parts={parts} />
            </li>
          ))}
        </ul>,
      );
    bullets = [];
  };
  blocks.forEach((block, index) => {
    if (block.type === "bullet") {
      bullets.push(block.inline);
      return;
    }
    flush();
    switch (block.type) {
      case "title":
        out.push(
          <h1 key={index} className="doc-title">
            {block.text}
          </h1>,
        );
        break;
      case "subtitle":
        if (block.text)
          out.push(
            <p key={index} className="doc-subtitle">
              {block.text}
            </p>,
          );
        break;
      case "heading":
        out.push(block.level === 1 ? <h2 key={index}>{block.text}</h2> : <h3 key={index}>{block.text}</h3>);
        break;
      case "paragraph":
        out.push(
          <p key={index}>
            <InlineText parts={block.inline} />
          </p>,
        );
        break;
      case "kpis":
        out.push(
          <div key={index} className="doc-kpis">
            {block.items.map((item) => (
              <div key={item.label}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>,
        );
        break;
      case "table":
        out.push(
          <div key={index} className="doc-table-wrap">
            {block.table.title && <p className="doc-table-title">{block.table.title}</p>}
            <table className="doc-table">
              <thead>
                <tr>
                  {block.table.columns.map((column, position) => (
                    <th key={position}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.table.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {block.table.columns.map((_, position) => (
                      <td key={position}>{row[position] ?? ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {block.table.total !== undefined && (
              <p className="hint">{t("docShowing", { shown: block.table.rows.length, total: block.table.total })}</p>
            )}
          </div>,
        );
        break;
      case "chart": {
        const chart = data.sections[block.index]?.chart;
        if (chart)
          out.push(
            <div key={index} className="doc-chart" data-doc-chart={block.index}>
              {renderCard(chart.tool, chart.data as Dict)}
            </div>,
          );
        break;
      }
      case "note":
        out.push(
          <p key={index} className="doc-note" role="note">
            {block.text}
          </p>,
        );
        break;
      default:
        break;
    }
  });
  flush();
  return <>{out}</>;
}

/** Earlier versions of the same title: open one in place of the current, or see what changed since it. */
function VersionsPanel({
  current,
  onShow,
  onClose,
}: {
  current: DocumentData & { version?: number };
  onShow: (data: DocumentData | undefined) => void;
  onClose: () => void;
}): React.JSX.Element {
  const actions = React.useContext(DocActionsContext);
  const [versions, setVersions] = React.useState<DocumentVersion[]>();
  const [compare, setCompare] = React.useState<DocumentVersion>();
  React.useEffect(() => {
    if (!actions) return undefined;
    let active = true;
    void actions
      .versions(current.title)
      .then((list) => {
        if (active) setVersions(list.filter((version) => version.version !== current.version));
      })
      .catch(() => {
        if (active) setVersions([]);
      });
    return () => {
      active = false;
    };
  }, [actions, current.title, current.version]);
  const diff: DiffPart[] | undefined = React.useMemo(
    () => (compare ? wordDiff(documentText(compare.data), documentText(current)) : undefined),
    [compare, current],
  );
  const changed = diff ? diff.filter((part) => part.kind !== "same") : [];
  return (
    <div className="pin-panel doc-versions" role="region" aria-label={t("docVersions")}>
      <div className="why-head">
        <strong>{t("docVersionsOf", { title: current.title })}</strong>
        <span className="spacer" />
        <button type="button" className="link-button" onClick={onClose}>
          {t("close")}
        </button>
      </div>
      {!versions && <span className="hint">{t("loading")}</span>}
      {versions && !versions.length && <span className="hint">{t("docNoVersions")}</span>}
      {versions && versions.length > 0 && (
        <ul className="doc-version-list">
          {versions.map((version) => (
            <li key={version.id}>
              <span>
                <strong>v{version.version}</strong> · {new Date(version.savedAt).toLocaleString(getLanguage())} · {version.author}
              </span>
              <button type="button" className="link-button" onClick={() => onShow(version.data)}>
                {t("docOpenVersion")}
              </button>
              <button
                type="button"
                className={`link-button ${compare?.id === version.id ? "on" : ""}`}
                onClick={() => setCompare(compare?.id === version.id ? undefined : version)}
              >
                {t("docCompareVersion")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {compare && diff && (
        <div className="doc-diff">
          <div className="section-label">
            {changed.length ? t("docChangedSince", { version: compare.version }) : t("docUnchangedSince", { version: compare.version })}
          </div>
          {changed.length > 0 && (
            <p>
              {diff.map((part, index) =>
                part.kind === "same" ? (
                  <React.Fragment key={index}>{part.text}</React.Fragment>
                ) : (
                  <mark key={index} className={part.kind}>
                    {part.text}
                  </mark>
                ),
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function DocumentCard({
  data: original,
}: {
  data: DocumentData & { wordTemplate?: string; version?: number; earlier?: number };
}): React.JSX.Element {
  const actions = React.useContext(DocActionsContext);
  const [shown, setShown] = React.useState<DocumentData>();
  const [versionsOpen, setVersionsOpen] = React.useState(false);
  const data = shown || original;
  const page = React.useRef<HTMLDivElement>(null);
  const [templates, setTemplates] = React.useState<WordTemplate[]>([]);
  const [templateId, setTemplateId] = React.useState("");
  const [busy, setBusy] = React.useState<string>();
  const [status, setStatus] = React.useState<{ text: string; url?: string; error?: boolean }>();
  const [wikiPath, setWikiPath] = React.useState<string>();
  const dateLabel = new Date(`${data.date}T12:00:00`).toLocaleDateString(getLanguage(), { day: "numeric", month: "long", year: "numeric" });
  const blocks = React.useMemo(() => documentBlocks(data, dateLabel), [data, dateLabel]);

  React.useEffect(() => {
    if (!actions) return undefined;
    let active = true;
    void actions
      .templates()
      .then((list) => {
        if (!active) return;
        setTemplates(list);
        const wanted = original.wordTemplate?.toLowerCase();
        const match = wanted ? list.find((item) => item.name.toLowerCase() === wanted) : undefined;
        if (match) setTemplateId(match.id);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [actions, original.wordTemplate]);

  const images = async (): Promise<Map<number, ChartImage>> => {
    const result = new Map<number, ChartImage>();
    for (const block of blocks) {
      if (block.type !== "chart") continue;
      const node = page.current?.querySelector<HTMLElement>(`[data-doc-chart="${block.index}"] .visual-body`);
      const image = node ? await chartPng(node) : undefined;
      if (image) result.set(block.index, image);
    }
    return result;
  };

  const run = async (kind: string, task: () => Promise<void>) => {
    setBusy(kind);
    setStatus(undefined);
    try {
      await task();
    } catch (error) {
      setStatus({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(undefined);
    }
  };

  const wordBytes = async (): Promise<Uint8Array<ArrayBuffer>> => {
    const charts = await images();
    const template = templates.find((item) => item.id === templateId);
    const { buildDocx, fillTemplate } = await office();
    let bytes: Uint8Array<ArrayBuffer>;
    if (template?.data) {
      const kpis = new Map<string, string>();
      data.sections.forEach((section) => section.kpis?.forEach((item) => kpis.set(item.label.toLowerCase(), item.value)));
      const sections = data.sections.map((section, index) => ({ heading: section.heading || "", blocks: sectionBlocks(section, index) }));
      // Templates without a {{title}} placeholder still get the title at the top of the content.
      if (!template.placeholders.some((item) => item.trim().toLowerCase() === "title"))
        sections.unshift({ heading: "", blocks: blocks.slice(0, 2) });
      bytes = await fillTemplate(
        fromBase64(template.data),
        sections,
        { title: data.title, subtitle: data.subtitle || "", date: dateLabel, project: data.project, author: data.author },
        kpis,
        charts,
      );
    } else {
      bytes = buildDocx(blocks, charts, data.title);
    }
    return bytes;
  };

  const word = () =>
    run("word", async () => {
      saveFile(new Blob([await wordBytes()], { type: DOCX }), `${fileSafe(data.title)}.docx`);
    });

  // The Word file goes onto the work item the document is about, with its SHA-256 for an audit trail.
  const attachTo = shown ? undefined : original.attachTo;
  const attach = () =>
    run("attach", async () => {
      if (!actions || !attachTo) return;
      const { hash } = await actions.attach(attachTo.id, `${fileSafe(data.title)}.docx`, await wordBytes());
      setStatus({ text: t("docAttached", { id: attachTo.id, hash }) });
    });

  const excel = () =>
    run("excel", async () => {
      const { buildXlsx } = await office();
      saveFile(new Blob([buildXlsx(documentSheets(data))], { type: XLSX }), `${fileSafe(data.title)}.xlsx`);
    });

  const wiki = () =>
    run("wiki", async () => {
      if (!actions || wikiPath === undefined) return;
      const charts = await images();
      const saved = await actions.saveToWiki(wikiPath, charts, (paths) => documentMarkdown(blocks, paths));
      setStatus({ text: t(saved.replaced ? "docWikiReplaced" : "docWikiSaved"), url: saved.url || undefined });
      setWikiPath(undefined);
    });

  const hasTables = data.sections.some((section) => section.table || section.kpis?.length);
  return (
    <section className="card doc-card" aria-label={data.title}>
      <div className="doc-toolbar">
        <div className="grow">
          <strong>{data.title}</strong>
          <span className="hint"> · {t(TEMPLATE_LABELS[data.template] || "docTemplateCustom")}</span>
        </div>
        {templates.length > 0 && (
          <select
            className="input compact-select"
            value={templateId}
            aria-label={t("docStyle")}
            onChange={(event) => setTemplateId(event.target.value)}
          >
            <option value="">{t("docStrideStyle")}</option>
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="btn btn-small" disabled={!!busy} onClick={() => void word()}>
          <IconDownload size={14} />
          {busy === "word" ? t("docPreparing") : t("docWord")}
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={!!busy}
          title={t("docPdfHint")}
          onClick={() => {
            if (page.current) printDocument(page.current, data.title);
          }}
        >
          <IconDownload size={14} />
          {t("docPdf")}
        </button>
        {hasTables && (
          <button type="button" className="btn btn-small" disabled={!!busy} onClick={() => void excel()}>
            <IconDownload size={14} />
            {t("docExcel")}
          </button>
        )}
        {actions && attachTo && (
          <button type="button" className="btn btn-small" disabled={!!busy} onClick={() => void attach()}>
            <IconSave size={14} />
            {busy === "attach" ? t("docPreparing") : t("docAttach", { id: attachTo.id })}
          </button>
        )}
        {actions && (original.version || 0) > 0 && (
          <button type="button" className="btn btn-small" aria-expanded={versionsOpen} onClick={() => setVersionsOpen(!versionsOpen)}>
            {t("docVersionLabel", { version: original.version || 1 })}
            {original.earlier ? ` · ${t("docEarlierCount", { count: original.earlier })}` : ""}
          </button>
        )}
        {actions && (
          <button
            type="button"
            className="btn btn-small"
            disabled={!!busy}
            aria-expanded={wikiPath !== undefined}
            onClick={() => setWikiPath(wikiPath === undefined ? `/StrideAI/Documents/${data.title}` : undefined)}
          >
            <IconSave size={14} />
            {t("docWiki")}
          </button>
        )}
      </div>
      {versionsOpen && (
        <VersionsPanel
          current={original}
          onShow={(version) => {
            setShown(version);
            setVersionsOpen(false);
          }}
          onClose={() => setVersionsOpen(false)}
        />
      )}
      {shown && (
        <p className="hint doc-status" role="status">
          {t("docShowingEarlier")}{" "}
          <button type="button" className="link-button" onClick={() => setShown(undefined)}>
            {t("docBackToCurrent")}
          </button>
        </p>
      )}
      {wikiPath !== undefined && (
        <div className="pin-panel">
          <label htmlFor="doc-wiki-path">{t("docWikiPath")}</label>
          <input
            id="doc-wiki-path"
            className="input compact-input doc-wiki-path"
            value={wikiPath}
            maxLength={200}
            onChange={(event) => setWikiPath(event.target.value)}
          />
          <button type="button" className="btn btn-primary btn-small" disabled={!!busy || !wikiPath.trim()} onClick={() => void wiki()}>
            {busy === "wiki" ? t("docPreparing") : t("save")}
          </button>
          <button type="button" className="link-button" onClick={() => setWikiPath(undefined)}>
            {t("pinCancel")}
          </button>
          <span className="hint">{t("docWikiHint")}</span>
        </div>
      )}
      {status && (
        <p className={status.error ? "error-text doc-status" : "doc-status"} role={status.error ? "alert" : "status"}>
          {status.text}{" "}
          {safeHref(status.url) && (
            <a href={safeHref(status.url)} target="_blank" rel="noopener noreferrer">
              {t("docOpen")}
            </a>
          )}
        </p>
      )}
      <div className="doc-page" ref={page}>
        <Preview blocks={blocks} data={data} />
      </div>
    </section>
  );
}
