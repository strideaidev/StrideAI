import { Block, Inline } from "./documents";
import { text, unzip, utf8, zip, ZipEntries } from "../../lib/zip";

export interface ChartImage {
  png: Uint8Array<ArrayBuffer>;
  /** CSS pixels. */
  width: number;
  height: number;
}

// eslint-disable-next-line no-control-regex -- XML 1.0 forbids these control characters, so they are removed.
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
export const xml = (value: unknown) =>
  String(value ?? "")
    .replace(INVALID_XML, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
const unxml = (value: string) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const NS = {
  w: "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
};
const MAX_IMAGE_EMU = 5943600;

/** Style IDs to use; a customer template's own styles when it has them, otherwise direct formatting. */
export interface WordStyles {
  title?: string;
  subtitle?: string;
  heading1?: string;
  heading2?: string;
  table?: string;
}

const run = (value: string, props = "") =>
  `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(value)}</w:t></w:r>`;
const runs = (inline: Inline, props = "") => inline.map((part) => run(part.text, `${part.bold ? "<w:b/>" : ""}${props}`)).join("");
const paragraph = (content: string, style?: string, props = "") =>
  `<w:p>${style || props ? `<w:pPr>${style ? `<w:pStyle w:val="${xml(style)}"/>` : ""}${props}</w:pPr>` : ""}${content}</w:p>`;

function table(columns: string[], rows: (string | number)[][], styles: WordStyles, header = true): string {
  const width = Math.floor(9600 / Math.max(1, columns.length));
  const borders =
    "<w:tblBorders>" +
    ["top", "left", "bottom", "right", "insideH", "insideV"]
      .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="C8C6C4"/>`)
      .join("") +
    "</w:tblBorders>";
  const cell = (value: string | number, head: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="E3EFEB"/>' : ""}</w:tcPr>` +
    `${paragraph(run(String(value ?? ""), head ? "<w:b/>" : ""), undefined, '<w:spacing w:before="20" w:after="20"/>')}</w:tc>`;
  return (
    `<w:tbl><w:tblPr>${styles.table ? `<w:tblStyle w:val="${xml(styles.table)}"/>` : ""}<w:tblW w:w="5000" w:type="pct"/>${borders}<w:tblLayout w:type="autofit"/></w:tblPr>` +
    `<w:tblGrid>${columns.map(() => `<w:gridCol w:w="${width}"/>`).join("")}</w:tblGrid>` +
    (header ? `<w:tr><w:trPr><w:tblHeader/></w:trPr>${columns.map((column) => cell(column, true)).join("")}</w:tr>` : "") +
    rows.map((row) => `<w:tr>${columns.map((_, index) => cell(row[index] ?? "", false)).join("")}</w:tr>`).join("") +
    "</w:tbl>" +
    paragraph("")
  );
}

function drawing(rId: string, id: number, image: ChartImage, title: string): string {
  const cx = Math.min(MAX_IMAGE_EMU, Math.round(image.width * 9525));
  const cy = Math.round((cx * image.height) / Math.max(1, image.width));
  return (
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Chart ${id}" descr="${xml(title)}"/>` +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="chart${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"
  );
}

/** Body XML for blocks; charts use the relationship IDs in imageIds. */
export function bodyXml(blocks: Block[], styles: WordStyles, imageIds: Map<number, string>, images: Map<number, ChartImage>): string {
  let drawingId = 100;
  return blocks
    .map((block) => {
      switch (block.type) {
        case "title":
          return paragraph(run(block.text, styles.title ? "" : '<w:b/><w:sz w:val="44"/>'), styles.title, '<w:spacing w:after="80"/>');
        case "subtitle":
          return block.text
            ? paragraph(run(block.text, styles.subtitle ? "" : '<w:color w:val="605E5C"/>'), styles.subtitle, '<w:spacing w:after="240"/>')
            : "";
        case "heading": {
          const style = block.level === 1 ? styles.heading1 : styles.heading2;
          return paragraph(
            run(block.text, style ? "" : `<w:b/><w:sz w:val="${block.level === 1 ? 30 : 25}"/><w:color w:val="124A40"/>`),
            style,
            '<w:keepNext/><w:spacing w:before="240" w:after="80"/>',
          );
        }
        case "paragraph":
          return paragraph(runs(block.inline));
        case "bullet":
          return paragraph(
            run("•\u00a0\u00a0") + runs(block.inline),
            undefined,
            '<w:ind w:left="360" w:hanging="260"/><w:spacing w:after="40"/>',
          );
        case "kpis":
          return table(
            ["", ""],
            block.items.map((item) => [item.label, item.value]),
            styles,
            false,
          );
        case "table":
          return (
            (block.table.title ? paragraph(run(block.table.title, "<w:b/>"), undefined, "<w:keepNext/>") : "") +
            table(block.table.columns, block.table.rows, styles)
          );
        case "chart": {
          const id = imageIds.get(block.index);
          const image = images.get(block.index);
          return id && image ? paragraph(drawing(id, drawingId++, image, block.title), undefined, '<w:jc w:val="center"/>') : "";
        }
        case "note":
          return paragraph(run(block.text, '<w:i/><w:color w:val="A4262C"/>'));
        default:
          return "";
      }
    })
    .join("");
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS.w}">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:color w:val="124A40"/><w:sz w:val="48"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:color w:val="605E5C"/><w:sz w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="124A40"/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="176B5B"/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;

export function buildDocx(blocks: Block[], images: Map<number, ChartImage>, title: string, now = new Date()): Uint8Array<ArrayBuffer> {
  const styles: WordStyles = { title: "Title", subtitle: "Subtitle", heading1: "Heading1", heading2: "Heading2" };
  const imageIds = new Map<number, string>();
  const entries: ZipEntries = new Map();
  const relations = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
  ];
  for (const [index, image] of images) {
    const id = `rIdChart${index}`;
    imageIds.set(index, id);
    entries.set(`word/media/chart${index}.png`, image.png);
    relations.push(
      `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/chart${index}.png"/>`,
    );
  }
  const document =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${NS.w}" xmlns:r="${NS.r}" xmlns:wp="${NS.wp}"><w:body>` +
    bodyXml(blocks, styles, imageIds, images) +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>';
  entries.set(
    "[Content_Types].xml",
    utf8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>',
    ),
  );
  entries.set(
    "_rels/.rels",
    utf8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>',
    ),
  );
  entries.set(
    "word/_rels/document.xml.rels",
    utf8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relations.join("")}</Relationships>`,
    ),
  );
  entries.set("word/document.xml", utf8(document));
  entries.set("word/styles.xml", utf8(STYLES_XML));
  const stamp = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  entries.set(
    "docProps/core.xml",
    utf8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        `<dc:title>${xml(title)}</dc:title><dc:creator>StrideAI</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`,
    ),
  );
  entries.set(
    "docProps/app.xml",
    utf8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>StrideAI</Application></Properties>',
    ),
  );
  return zip(entries);
}

interface Paragraph {
  start: number;
  end: number;
  /** Inside a table cell, where paragraphs can't be removed or replaced by blocks. */
  inTable: boolean;
  nested: boolean;
}

/** The paragraphs of a Word XML part, including their position and whether they sit in a table or a text box. */
function paragraphs(source: string): Paragraph[] {
  const result: Paragraph[] = [];
  const pattern = /<(\/?)w:(p|tbl)(?=[\s>/])[^>]*?(\/?)>/g;
  const open: number[] = [];
  let tables = 0;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    const [whole, closing, name, selfClosing] = match;
    if (name === "tbl") {
      if (selfClosing) continue;
      tables += closing ? -1 : 1;
      continue;
    }
    if (selfClosing) {
      result.push({ start: match.index, end: match.index + whole.length, inTable: tables > 0, nested: open.length > 0 });
    } else if (!closing) {
      open.push(match.index);
    } else {
      const start = open.pop();
      if (start !== undefined) result.push({ start, end: match.index + whole.length, inTable: tables > 0, nested: open.length > 0 });
    }
  }
  return result.sort((a, b) => a.start - b.start);
}

const paragraphText = (part: string) => [...part.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((match) => unxml(match[1])).join("");

/** Rewrites a paragraph's text in one run, keeping its paragraph and first run formatting. */
function rewriteParagraph(part: string, value: string): string {
  const open = /^<w:p\b[^>]*>/.exec(part)?.[0] || "<w:p>";
  const properties = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(part)?.[0] || "";
  const runProperties = /<w:r\b[^>]*>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/.exec(part)?.[1] || "";
  return `${open}${properties}<w:r>${runProperties}<w:t xml:space="preserve">${xml(value)}</w:t></w:r></w:p>`;
}

export interface TemplateValues {
  fields: Record<string, string>;
  kpis: Map<string, string>;
  /** Body XML per section heading (lower case), and for everything. */
  sections: Map<string, string>;
  content: (exclude: Set<string>) => string;
}

function replaceInline(value: string, values: TemplateValues): string {
  return value.replace(/\{\{\s*([a-z]+)(?::([^}]*))?\s*\}\}/gi, (whole, name: string, argument?: string) => {
    const key = name.toLowerCase();
    if (key === "kpi" && argument !== undefined) return values.kpis.get(argument.trim().toLowerCase()) ?? "";
    if (key in values.fields && argument === undefined) return values.fields[key];
    return whole;
  });
}

function condition(expression: string, values: TemplateValues): boolean {
  const match = /^(section|kpi):(.+)$/i.exec(expression.trim());
  if (!match) return true;
  const key = match[2].trim().toLowerCase();
  if (match[1].toLowerCase() === "section") return !!values.sections.get(key);
  const value = values.kpis.get(key);
  return value !== undefined && value !== "" && value !== "–" && value !== "0";
}

/** Fills placeholders in one XML part. Block placeholders only work in the main document, outside tables and text boxes. */
export function fillPart(source: string, values: TemplateValues, main: boolean): { xml: string; usedContent: boolean; used: Set<string> } {
  const parts = paragraphs(source);
  const used = new Set<string>();
  let usedContent = false;
  const replacements: { start: number; end: number; value: string }[] = [];
  const stack: boolean[] = [];
  // Logos, text boxes, and section breaks must survive, so their paragraphs are never rewritten or removed.
  const fixed = (part: string) => /<w:(drawing|pict|txbxContent|object)\b/.test(part);
  // A section break lives in a paragraph's properties; keep the paragraph, empty.
  const replaced = (part: string, value: string) => (part.includes("<w:sectPr") ? value + rewriteParagraph(part, "") : value);
  for (const paragraph of parts) {
    if (paragraph.nested) continue;
    const part = source.slice(paragraph.start, paragraph.end);
    const value = paragraphText(part);
    const visible = stack.every(Boolean);
    const block =
      main && !paragraph.inTable && !fixed(part) ? /^\s*\{\{\s*(#if\s+[^}]+|\/if|content|section:[^}]+)\s*\}\}\s*$/i.exec(value) : null;
    if (block) {
      const token = block[1].trim();
      if (/^#if\s/i.test(token)) stack.push(condition(token.slice(3), values));
      else if (/^\/if$/i.test(token)) stack.pop();
      else if (visible && /^content$/i.test(token)) {
        usedContent = true;
        replacements.push({ start: paragraph.start, end: paragraph.end, value: replaced(part, "\u0000content\u0000") });
        continue;
      } else if (visible) {
        const key = token.slice(8).trim().toLowerCase();
        used.add(key);
        replacements.push({ start: paragraph.start, end: paragraph.end, value: replaced(part, values.sections.get(key) || "") });
        continue;
      }
      replacements.push({ start: paragraph.start, end: paragraph.end, value: replaced(part, "") });
      continue;
    }
    if (!visible && main && !paragraph.inTable && !fixed(part)) {
      replacements.push({ start: paragraph.start, end: paragraph.end, value: replaced(part, "") });
      continue;
    }
    if (value.includes("{{")) {
      if (fixed(part)) {
        // Next to a logo or text box, only placeholders typed within one run are filled, so nothing else moves.
        const next = part.replace(
          /(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g,
          (_, open: string, inner: string, close: string) => open + xml(replaceInline(unxml(inner), values)) + close,
        );
        if (next !== part) replacements.push({ start: paragraph.start, end: paragraph.end, value: next });
      } else {
        const filled = replaceInline(value, values);
        if (filled !== value) replacements.push({ start: paragraph.start, end: paragraph.end, value: rewriteParagraph(part, filled) });
      }
    }
  }
  let result = "";
  let position = 0;
  for (const item of replacements.sort((a, b) => a.start - b.start)) {
    if (item.start < position) continue;
    result += source.slice(position, item.start) + item.value;
    position = item.end;
  }
  result += source.slice(position);
  result = result.replace("\u0000content\u0000", values.content(used));
  return { xml: result.split("\u0000content\u0000").join(""), usedContent, used };
}

const STYLE_NAMES: Record<keyof WordStyles, string> = {
  title: "title",
  subtitle: "subtitle",
  heading1: "heading 1",
  heading2: "heading 2",
  table: "table grid",
};

/** The template's own style IDs for the built-in styles, which Word may name differently in other languages. */
export function templateStyles(stylesXml: string): WordStyles {
  const found: WordStyles = {};
  for (const match of stylesXml.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>[\s\S]*?<w:name w:val="([^"]+)"/g)) {
    const name = match[2].toLowerCase();
    for (const [role, wanted] of Object.entries(STYLE_NAMES) as [keyof WordStyles, string][]) {
      if (name === wanted && !found[role]) found[role] = match[1];
    }
  }
  return found;
}

/** Placeholders a template uses, to show them to administrators. */
export function templatePlaceholders(documentXml: string): string[] {
  const textOnly = paragraphs(documentXml)
    .map((paragraph) => paragraphText(documentXml.slice(paragraph.start, paragraph.end)))
    .join("\n");
  return [...new Set([...textOnly.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((match) => match[1]))];
}

/** Throws for templates that make Word fetch content from elsewhere (remote templates, images, frames, OLE links, INCLUDE or DDE fields) or carry macros; anyone in the project can replace a stored template. */
export function checkTemplateSafety(entries: Map<string, Uint8Array>): void {
  for (const [name, data] of entries) {
    if (/vbaProject|activeX|\.bin$/i.test(name))
      throw new Error("This template contains macros or embedded programs. Save it as a plain Word document (.docx) and upload it again.");
    if (name.endsWith(".rels")) {
      for (const match of text(data).matchAll(/<Relationship\b[^>]*>/g)) {
        if (/TargetMode\s*=\s*["']External["']/i.test(match[0]) && !/Type\s*=\s*["'][^"']*\/hyperlink["']/i.test(match[0])) {
          throw new Error(
            "This template loads content from outside the document, such as a remote template or image. Remove it and upload the template again.",
          );
        }
      }
    }
    if (/^word\/.*\.xml$/i.test(name)) {
      const xml = text(data);
      const fieldCodes =
        [...xml.matchAll(/<w:instrText\b[^>]*>([^<]*)<\/w:instrText>/g)].map((match) => match[1]).join("") +
        [...xml.matchAll(/\bw:instr="([^"]*)"/g)].map((match) => match[1]).join(" ");
      if (/\b(INCLUDEPICTURE|INCLUDETEXT|DDEAUTO|DDE|LINK|IMPORT)\b/i.test(fieldCodes)) {
        throw new Error(
          "This template has fields that load content from outside the document (INCLUDE, LINK, or DDE). Remove them and upload the template again.",
        );
      }
    }
  }
}

export async function readTemplate(bytes: Uint8Array<ArrayBuffer>): Promise<{ placeholders: string[] }> {
  const entries = await unzip(bytes);
  const document = entries.get("word/document.xml");
  if (!document) throw new Error("This file isn't a Word document (.docx).");
  checkTemplateSafety(entries);
  return { placeholders: templatePlaceholders(text(document)) };
}

/** Fills a customer's Word template: fields, KPI values, sections, conditions, and charts. Everything not placed goes where {{content}} is, or at the end. */
export async function fillTemplate(
  template: Uint8Array<ArrayBuffer>,
  blocksBySection: { heading: string; blocks: Block[] }[],
  fields: Record<string, string>,
  kpis: Map<string, string>,
  images: Map<number, ChartImage>,
): Promise<Uint8Array<ArrayBuffer>> {
  const entries = await unzip(template);
  const documentEntry = entries.get("word/document.xml");
  if (!documentEntry) throw new Error("The template isn't a Word document (.docx).");
  checkTemplateSafety(entries);
  const styles = templateStyles(entries.has("word/styles.xml") ? text(entries.get("word/styles.xml")!) : "");
  const imageIds = new Map<number, string>();
  const relsPath = "word/_rels/document.xml.rels";
  let rels = entries.has(relsPath)
    ? text(entries.get(relsPath)!)
    : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  for (const [index, image] of images) {
    const id = `rIdStrideAIChart${index}`;
    imageIds.set(index, id);
    entries.set(`word/media/strideai-chart${index}.png`, image.png);
    rels = rels.replace(
      "</Relationships>",
      `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/strideai-chart${index}.png"/></Relationships>`,
    );
  }
  entries.set(relsPath, utf8(rels));
  const types = text(entries.get("[Content_Types].xml") || utf8(""));
  if (images.size && !/Extension="png"/i.test(types))
    entries.set("[Content_Types].xml", utf8(types.replace("<Default ", '<Default Extension="png" ContentType="image/png"/><Default ')));

  const sections = new Map<string, string>();
  for (const section of blocksBySection) {
    if (section.heading) sections.set(section.heading.toLowerCase(), bodyXml(section.blocks, styles, imageIds, images));
  }
  const values: TemplateValues = {
    fields,
    kpis,
    sections,
    content: (exclude) =>
      blocksBySection
        .filter((section) => !section.heading || !exclude.has(section.heading.toLowerCase()))
        .map((section) => bodyXml(section.blocks, styles, imageIds, images))
        .join(""),
  };

  let document = text(documentEntry);
  const filled = fillPart(document, values, true);
  document = filled.xml;
  if (!filled.usedContent) {
    const end = document.lastIndexOf("<w:sectPr");
    const body = document.lastIndexOf("</w:body>");
    const at = end >= 0 && end < body ? end : body;
    document = document.slice(0, at) + values.content(filled.used) + document.slice(at);
  }
  // Charts need these namespaces on the root element.
  document = document.replace(/<w:document\b[^>]*>/, (root) => {
    let next = root;
    if (!/\sxmlns:r=/.test(next)) next = next.replace(/>$/, ` xmlns:r="${NS.r}">`);
    if (!/\sxmlns:wp=/.test(next)) next = next.replace(/>$/, ` xmlns:wp="${NS.wp}">`);
    return next;
  });
  entries.set("word/document.xml", utf8(document));
  for (const name of [...entries.keys()].filter((key) => /^word\/(header|footer)\d*\.xml$/.test(key))) {
    entries.set(name, utf8(fillPart(text(entries.get(name)!), values, false).xml));
  }
  return zip(entries);
}

const column = (index: number): string =>
  index < 26 ? String.fromCharCode(65 + index) : column(Math.floor(index / 26) - 1) + String.fromCharCode(65 + (index % 26));

/** Sheet names Excel accepts: no []:*?/\, at most 31 characters, and unique. */
export function sheetNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name, index) => {
    const base = (
      name
        .replace(/[[\]:*?/\\]/g, " ")
        .replace(/^'+|'+$/g, "")
        .trim() || `Sheet ${index + 1}`
    ).slice(0, 31);
    let candidate = base;
    for (let count = 2; used.has(candidate.toLowerCase()); count++)
      candidate = `${base.slice(0, 31 - String(count).length - 3)} (${count})`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

/** An Excel workbook with one sheet per table; text is never read as a formula. */
export function buildXlsx(sheets: { name: string; rows: (string | number)[][] }[]): Uint8Array<ArrayBuffer> {
  const names = sheetNames(sheets.map((sheet) => sheet.name));
  const entries: ZipEntries = new Map();
  sheets.forEach((sheet, index) => {
    const rows = sheet.rows
      .map(
        (row, rowIndex) =>
          `<row r="${rowIndex + 1}">${row
            .map((value, columnIndex) => {
              const ref = `${column(columnIndex)}${rowIndex + 1}`;
              const style = rowIndex === 0 || (index === 0 && rowIndex === 3) ? ' s="1"' : "";
              return typeof value === "number" && Number.isFinite(value)
                ? `<c r="${ref}"${style}><v>${value}</v></c>`
                : `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
            })
            .join("")}</row>`,
      )
      .join("");
    const widths = Math.max(1, ...sheet.rows.map((row) => row.length));
    const cols = Array.from({ length: widths }, (_, columnIndex) => {
      const longest = Math.min(60, Math.max(8, ...sheet.rows.map((row) => String(row[columnIndex] ?? "").length + 2)));
      return `<col min="${columnIndex + 1}" max="${columnIndex + 1}" width="${longest}" customWidth="1"/>`;
    }).join("");
    entries.set(
      `xl/worksheets/sheet${index + 1}.xml`,
      utf8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`,
      ),
    );
  });
  entries.set(
    "[Content_Types].xml",
    utf8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map(
            (_, index) =>
              `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join("") +
        "</Types>",
    ),
  );
  entries.set(
    "_rels/.rels",
    utf8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
  );
  entries.set(
    "xl/workbook.xml",
    utf8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${NS.r}"><sheets>` +
        names.map((name, index) => `<sheet name="${xml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("") +
        "</sheets></workbook>",
    ),
  );
  entries.set(
    "xl/_rels/workbook.xml.rels",
    utf8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        names
          .map(
            (_, index) =>
              `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
          )
          .join("") +
        `<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
  );
  entries.set(
    "xl/styles.xml",
    utf8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    ),
  );
  return zip(entries);
}
