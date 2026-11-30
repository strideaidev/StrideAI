import * as React from "react";
import { AdoLinks, isKnownState, LinksContext, Pill } from "./cards";
import { copyText } from "../lib/clipboard";
import { t } from "../i18n";
import { IconCheck, IconCopy } from "./icons";

type Block =
  | { kind: "code"; lang: string; code: string }
  | { kind: "heading"; level: number; text: string }
  | { kind: "hr" }
  | { kind: "quote"; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: { depth: number; text: string }[] }
  | { kind: "table"; header: string[]; rows: string[][] }
  | { kind: "paragraph"; text: string };

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) {
      index++;
      continue;
    }
    const fence = trimmed.match(/^(`{3,}|~{3,})\s*([\w+#.-]*)/);
    if (fence) {
      const code: string[] = [];
      index++;
      while (index < lines.length && !lines[index].trim().startsWith(fence[1])) code.push(lines[index++]);
      index++;
      blocks.push({ kind: "code", lang: fence[2], code: code.join("\n") });
      continue;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2].replace(/\s#+$/, "") });
      index++;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: "hr" });
      index++;
      continue;
    }
    if (trimmed.startsWith(">")) {
      const quote: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith(">")) quote.push(lines[index++].trim().replace(/^>\s?/, ""));
      blocks.push({ kind: "quote", text: quote.join("\n") });
      continue;
    }
    if (trimmed.includes("|") && index + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[index + 1])) {
      const header = splitRow(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) rows.push(splitRow(lines[index++]));
      blocks.push({ kind: "table", header, rows });
      continue;
    }
    const first = line.match(LIST_ITEM);
    if (first) {
      const ordered = /\d/.test(first[2]);
      const items: { depth: number; text: string }[] = [];
      while (index < lines.length) {
        const match = lines[index].match(LIST_ITEM);
        if (match) {
          items.push({ depth: Math.min(3, Math.floor(match[1].replace(/\t/g, "  ").length / 2)), text: match[3] });
          index++;
        } else if (lines[index].trim() && /^\s{2,}/.test(lines[index]) && items.length) {
          items[items.length - 1].text += `\n${lines[index].trim()}`;
          index++;
        } else {
          break;
        }
      }
      blocks.push({ kind: "list", ordered, start: ordered ? parseInt(first[2], 10) || 1 : 1, items });
      continue;
    }
    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !LIST_ITEM.test(lines[index]) &&
      !/^\s*(#{1,6}\s|`{3,}|~{3,}|>)/.test(lines[index])
    ) {
      paragraph.push(lines[index++]);
    }
    if (!paragraph.length) paragraph.push(lines[index++]);
    blocks.push({ kind: "paragraph", text: paragraph.join("\n") });
  }
  return blocks;
}

const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\((https?:\/\/[^)\s]+)\))|(\*[^*\s][^*\n]*\*)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|(#(\d{1,7})(?![\w-]))/g;

function renderInline(text: string, keyPrefix = "i", links?: AdoLinks): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  const pattern = new RegExp(INLINE.source, "g");
  while ((match = pattern.exec(text))) {
    const [token] = match;
    // A work item reference must stand alone, not be part of a word, URL, or HTML entity.
    if (match[7] && (!links || /[\w&/#]/.test(text[match.index - 1] || ""))) continue;
    if (match.index > last) nodes.push(...withBreaks(text.slice(last, match.index), `${keyPrefix}-t${last}`));
    const key = `${keyPrefix}-${match.index}`;
    if (match[1])
      nodes.push(
        <code className="md-inline-code" key={key}>
          {token.slice(1, -1)}
        </code>,
      );
    else if (match[2]) nodes.push(<strong key={key}>{renderInline(token.slice(2, -2), key, links)}</strong>);
    else if (match[3]) {
      const label = token.slice(1, token.indexOf("]("));
      nodes.push(
        <a key={key} href={match[4]} target="_blank" rel="noopener noreferrer">
          {renderInline(label, key)}
        </a>,
      );
    } else if (match[5]) nodes.push(<em key={key}>{renderInline(token.slice(1, -1), key, links)}</em>);
    else if (match[6])
      nodes.push(
        <a key={key} href={token} target="_blank" rel="noopener noreferrer">
          {token}
        </a>,
      );
    else if (match[7] && links)
      nodes.push(
        <a key={key} className="md-ref" href={links.workItemUrl(Number(match[8]))} target="_blank" rel="noopener noreferrer">
          {token}
        </a>,
      );
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(...withBreaks(text.slice(last), `${keyPrefix}-t${last}`));
  return nodes;
}

function renderCell(cell: string, key: string, links?: AdoLinks): React.ReactNode {
  const plain = cell.replace(/^\*\*(.*)\*\*$/, "$1").trim();
  return plain.length < 30 && isKnownState(plain) ? <Pill text={plain} /> : renderInline(cell, key, links);
}

function withBreaks(text: string, key: string): React.ReactNode[] {
  return text.split("\n").flatMap((part, index) => (index === 0 ? [part] : [<br key={`${key}-${index}`} />, part]));
}

function CodeBlock({ lang, code }: { lang: string; code: string }): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="md-code">
      <div className="md-code-header">
        <span>{lang || t("code")}</span>
        <button
          type="button"
          onClick={() =>
            void copyText(code).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
          {copied ? t("copied") : t("copy")}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderList(block: Extract<Block, { kind: "list" }>, key: string, links?: AdoLinks): React.JSX.Element {
  const items = block.items.map((item, index) => (
    <li key={index} style={item.depth ? { marginLeft: item.depth * 20 } : undefined}>
      {renderInline(item.text, `${key}-${index}`, links)}
    </li>
  ));
  return block.ordered ? (
    <ol key={key} start={block.start}>
      {items}
    </ol>
  ) : (
    <ul key={key}>{items}</ul>
  );
}

/** One line of model text with inline code, bold, italics and links, for card fields that aren't full Markdown. */
export function InlineText({ text }: { text: string }): React.JSX.Element {
  return <>{renderInline(text)}</>;
}

export function Markdown({ text }: { text: string }): React.JSX.Element {
  const blocks = React.useMemo(() => parseBlocks(text), [text]);
  const links = React.useContext(LinksContext);
  return (
    <div className="markdown">
      {blocks.map((block, index) => {
        const key = `b${index}`;
        switch (block.kind) {
          case "code":
            return <CodeBlock key={key} lang={block.lang} code={block.code} />;
          case "heading": {
            const Tag = (block.level <= 1 ? "h2" : block.level === 2 ? "h3" : "h4") as "h2" | "h3" | "h4";
            return <Tag key={key}>{renderInline(block.text, key, links)}</Tag>;
          }
          case "hr":
            return <hr key={key} />;
          case "quote":
            return <blockquote key={key}>{renderInline(block.text, key, links)}</blockquote>;
          case "list":
            return renderList(block, key, links);
          case "table":
            return (
              <div className="md-table" key={key}>
                <table>
                  <thead>
                    <tr>
                      {block.header.map((cell, cellIndex) => (
                        <th key={cellIndex}>{renderInline(cell, `${key}-h${cellIndex}`, links)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => (
                          <td key={cellIndex}>{renderCell(cell, `${key}-${rowIndex}-${cellIndex}`, links)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          default:
            return <p key={key}>{renderInline(block.text, key, links)}</p>;
        }
      })}
    </div>
  );
}
