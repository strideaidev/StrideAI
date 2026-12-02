// Large documents: the text is split at its headings into sections, and sections are grouped into parts small enough
// for one model call. Each section gets a version hash, so a new version of the same document shows which sections
// changed. Pure, so the tests and the design passes share it.
import { hashText } from "./model";

/** Up to this many characters, the whole document goes into the outline call directly. */
export const SINGLE_PASS_CHARS = 36_000;
/** A part read in one call when the document is larger. */
export const PART_CHARS = 30_000;
/** The most text a design reads; a longer document is cut and the designer says so. */
export const MAX_DESIGN_CHARS = 600_000;

export interface Section {
  /** The heading, or "Introduction" for text before the first heading. */
  title: string;
  text: string;
}

export interface Part {
  index: number;
  sections: Section[];
  chars: number;
}

/** A line that reads like a heading: Markdown #, a numbered heading such as "2.1 Payments", or a short title line. */
export function isHeading(line: string, next: string | undefined): boolean {
  const text = line.trim();
  if (!text || text.length > 90) return false;
  if (/^#{1,6}\s+\S/.test(text)) return true;
  if (/^(\d+(\.\d+){0,3}\.?|[IVX]+\.|[A-Z]\.)\s+\S/.test(text) && !/[.:;,]$/.test(text) && text.split(/\s+/).length <= 10) return true;
  // A short line in capitals followed by text is a title in many exported documents.
  return text.length >= 4 && text === text.toUpperCase() && /\p{Lu}/u.test(text) && !!next?.trim() && text.split(/\s+/).length <= 8;
}

/** The document's sections, in order. Empty sections are merged into the next one's title. */
export function splitSections(text: string, introduction = "Introduction"): Section[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const sections: Section[] = [];
  let current: Section = { title: introduction, text: "" };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (isHeading(line, lines[index + 1])) {
      if (current.text.trim()) sections.push({ title: current.title, text: current.text.trim() });
      const title = line
        .trim()
        .replace(/^#{1,6}\s+/, "")
        .slice(0, 120);
      current = { title: current.text.trim() || current.title === introduction ? title : `${current.title} / ${title}`, text: "" };
    } else {
      current.text += `${line}\n`;
    }
  }
  if (current.text.trim()) sections.push({ title: current.title, text: current.text.trim() });
  // Same heading twice: number the later ones so each section keeps its own key.
  const seen = new Map<string, number>();
  for (const section of sections) {
    const count = (seen.get(section.title) || 0) + 1;
    seen.set(section.title, count);
    if (count > 1) section.title = `${section.title} (${count})`;
  }
  return sections;
}

/** Sections grouped into parts of at most PART_CHARS; a single longer section is cut into pieces. */
export function groupParts(sections: Section[], limit = PART_CHARS): Part[] {
  const parts: Part[] = [];
  let current: Section[] = [];
  let size = 0;
  const flush = () => {
    if (current.length) parts.push({ index: parts.length, sections: current, chars: size });
    current = [];
    size = 0;
  };
  for (const section of sections) {
    const pieces: Section[] = [];
    if (section.text.length > limit) {
      for (let start = 0, piece = 1; start < section.text.length; start += limit, piece++)
        pieces.push({ title: `${section.title} (${piece})`, text: section.text.slice(start, start + limit) });
    } else pieces.push(section);
    for (const piece of pieces) {
      const length = piece.title.length + piece.text.length + 4;
      if (size + length > limit) flush();
      current.push(piece);
      size += length;
    }
  }
  flush();
  return parts;
}

/** A part as text for the model, with its section headings kept. */
export function partText(part: Part): string {
  return part.sections.map((section) => `## ${section.title}\n${section.text}`).join("\n\n");
}

/** The version hash of each section, by heading. */
export function sectionHashes(sections: Section[]): Record<string, string> {
  return Object.fromEntries(sections.map((section) => [section.title, hashText(section.text.replace(/\s+/g, " ").trim())]));
}

/** A key for a document across versions: its name without extension, version marks, dates, or copy numbers. */
export function documentKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,5}$/, "")
    .replace(/[\s_-]*(v|version|rev)\s*\d+(\.\d+)*\b/g, "")
    .replace(/\b\d{4}[-_.]?\d{2}[-_.]?\d{2}\b/g, "")
    .replace(/\(\d+\)/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .slice(0, 120);
}

/** The section a quote comes from, by finding it in the section texts (spacing and case ignored). */
export function sectionOfQuote(quote: string, sections: Section[]): string | undefined {
  const key = quote.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120);
  if (key.length < 8) return undefined;
  return sections.find((section) => section.text.replace(/\s+/g, " ").toLowerCase().includes(key))?.title;
}
