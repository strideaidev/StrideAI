// The model writes a document's text; StrideAI fetches and calculates its data.
import { cell, escapeMarkdown } from "../boards/report";

export interface DocTable {
  title?: string;
  columns: string[];
  rows: (string | number)[][];
  /** Rows before the table was shortened. */
  total?: number;
}

export interface DocChart {
  tool: string;
  args: Record<string, unknown>;
  title?: string;
  data: Record<string, unknown>;
}

export interface DocSection {
  heading?: string;
  text?: string;
  kpis?: { label: string; value: string }[];
  table?: DocTable;
  chart?: DocChart;
  /** The section's data couldn't be read. */
  error?: string;
}

export interface DocumentData {
  title: string;
  subtitle?: string;
  template: string;
  project: string;
  author: string;
  date: string;
  sections: DocSection[];
  /** The work item the Word file can be attached to, such as the Feature a test summary report is about. */
  attachTo?: { id: number; title: string };
}

export type Inline = { text: string; bold?: boolean }[];

export type Block =
  | { type: "title"; text: string }
  | { type: "subtitle"; text: string }
  | { type: "heading"; level: 1 | 2; text: string }
  | { type: "paragraph"; inline: Inline }
  | { type: "bullet"; inline: Inline }
  | { type: "kpis"; items: { label: string; value: string }[] }
  | { type: "table"; table: DocTable }
  | { type: "chart"; index: number; title: string }
  | { type: "note"; text: string };

/** Plain text with **bold**; links become "text (address)" and other Markdown marks are dropped. */
export function parseInline(text: string): Inline {
  const clean = text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, "$1$2");
  const parts: Inline = [];
  const pattern = /\*\*([^*]+)\*\*/g;
  let last = 0;
  for (let match = pattern.exec(clean); match; match = pattern.exec(clean)) {
    if (match.index > last) parts.push({ text: clean.slice(last, match.index) });
    parts.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < clean.length) parts.push({ text: clean.slice(last) });
  return parts.filter((part) => part.text);
}

/** Paragraphs, "- " bullets, and "## " sub-headings from the model's text. */
export function textBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", inline: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    const bullet = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line) flush();
    else if (bullet) {
      flush();
      blocks.push({ type: "bullet", inline: parseInline(bullet[1]) });
    } else if (heading) {
      flush();
      blocks.push({ type: "heading", level: 2, text: heading[1].replace(/\*\*/g, "") });
    } else paragraph.push(line);
  }
  flush();
  return blocks;
}

export function documentBlocks(doc: DocumentData, dateLabel: string): Block[] {
  const blocks: Block[] = [{ type: "title", text: doc.title }];
  blocks.push({ type: "subtitle", text: [doc.subtitle, dateLabel].filter(Boolean).join(" · ") });
  doc.sections.forEach((section, index) => {
    blocks.push(...sectionBlocks(section, index));
  });
  return blocks;
}

export function sectionBlocks(section: DocSection, index: number): Block[] {
  const blocks: Block[] = [];
  if (section.heading) blocks.push({ type: "heading", level: 1, text: section.heading });
  if (section.text) blocks.push(...textBlocks(section.text));
  if (section.kpis?.length) blocks.push({ type: "kpis", items: section.kpis });
  if (section.table) blocks.push({ type: "table", table: section.table });
  if (section.chart) blocks.push({ type: "chart", index, title: section.chart.title || section.heading || "" });
  if (section.error) blocks.push({ type: "note", text: section.error });
  return blocks;
}

/** The document as a wiki page; chart images are linked from their uploaded attachments. */
export function documentMarkdown(blocks: Block[], chartPaths: Map<number, string>): string {
  const inline = (parts: Inline) =>
    parts
      .map((part) => (part.bold ? `**${cell(part.text)}**` : escapeMarkdown(part.text)))
      .join("")
      .trim();
  const lines: string[] = [];
  let previous: Block["type"] | undefined;
  for (const block of blocks) {
    if (previous === "bullet" && block.type !== "bullet") lines.push("");
    previous = block.type;
    switch (block.type) {
      case "title":
        lines.push(`# ${cell(block.text)}`, "");
        break;
      case "subtitle":
        if (block.text) lines.push(`_${cell(block.text)}_`, "");
        break;
      case "heading":
        lines.push(`${block.level === 1 ? "##" : "###"} ${cell(block.text)}`, "");
        break;
      case "paragraph":
        lines.push(inline(block.inline), "");
        break;
      case "bullet":
        lines.push(`- ${inline(block.inline)}`);
        break;
      case "kpis":
        lines.push("", "| | |", "|---|---|", ...block.items.map((item) => `| ${cell(item.label)} | **${cell(item.value)}** |`), "");
        break;
      case "table":
        if (block.table.title) lines.push(`**${cell(block.table.title)}**`, "");
        lines.push(
          `| ${block.table.columns.map(cell).join(" | ")} |`,
          `|${block.table.columns.map(() => "---").join("|")}|`,
          ...block.table.rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
          "",
        );
        break;
      case "chart": {
        const path = chartPaths.get(block.index);
        if (path) lines.push(`![${cell(block.title)}](${encodeURI(path)})`, "");
        break;
      }
      case "note":
        lines.push(`> ${cell(block.text)}`, "");
        break;
      default:
        break;
    }
  }
  return `${lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()}\n`;
}

/** Worksheets for Excel: the key figures, then one sheet per table. */
export function documentSheets(doc: DocumentData): { name: string; rows: (string | number)[][] }[] {
  const sheets: { name: string; rows: (string | number)[][] }[] = [];
  const kpis = doc.sections.flatMap((section) => (section.kpis || []).map((item) => [section.heading || "", item.label, item.value]));
  sheets.push({ name: "Summary", rows: [[doc.title], [doc.date], [], ...(kpis.length ? [["Section", "Measure", "Value"], ...kpis] : [])] });
  for (const section of doc.sections) {
    if (!section.table) continue;
    sheets.push({
      name: section.table.title || section.heading || `Table ${sheets.length}`,
      rows: [section.table.columns, ...section.table.rows],
    });
  }
  return sheets;
}
