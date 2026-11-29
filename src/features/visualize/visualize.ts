// Visualize turns work items, code, or a description into a Mermaid diagram. The wiki renders Mermaid natively,
// so saving the diagram there is the preview; the chat shows and checks the source.

export const DIAGRAM_KINDS = ["flowchart", "sequence", "state", "class", "er", "gantt", "journey", "mindmap", "timeline"] as const;
export type DiagramKind = (typeof DIAGRAM_KINDS)[number];

const FIRST_LINE: Record<DiagramKind, RegExp> = {
  flowchart: /^(flowchart|graph)\s+(TB|TD|BT|RL|LR)\b/,
  sequence: /^sequenceDiagram\b/,
  state: /^stateDiagram(-v2)?\b/,
  class: /^classDiagram\b/,
  er: /^erDiagram\b/,
  gantt: /^gantt\b/,
  journey: /^journey\b/,
  mindmap: /^mindmap\b/,
  timeline: /^timeline\b/,
};

export const MAX_DIAGRAM_CHARS = 12_000;
export const MAX_DIAGRAM_LINES = 300;

export interface DiagramCheck {
  kind?: DiagramKind;
  source: string;
  lines: number;
  issues: string[];
}

/** Cleans and checks Mermaid source the way the wiki will read it: a known header, no HTML, no click or link directives. */
export function checkDiagram(raw: unknown, wantedKind?: string): DiagramCheck {
  const issues: string[] = [];
  let source = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/^\s*```(mermaid)?\s*\n?/i, "")
    .replace(/\n?\s*```\s*$/i, "")
    .replace(/^\s*:::\s*mermaid\s*\n?/i, "")
    .replace(/\n?\s*:::\s*$/i, "")
    .trim();
  if (!source) return { source: "", lines: 0, issues: ["The diagram is empty."] };
  if (source.length > MAX_DIAGRAM_CHARS) {
    source = source.slice(0, MAX_DIAGRAM_CHARS);
    issues.push(`The diagram was cut at ${MAX_DIAGRAM_CHARS.toLocaleString()} characters.`);
  }
  let lines = source.split("\n");
  if (lines.length > MAX_DIAGRAM_LINES) {
    lines = lines.slice(0, MAX_DIAGRAM_LINES);
    source = lines.join("\n");
    issues.push(`The diagram was cut at ${MAX_DIAGRAM_LINES} lines.`);
  }
  // Directives and front matter are allowed before the header.
  const header =
    lines
      .find((line) => line.trim() && !/^%%/.test(line.trim()) && !/^---$/.test(line.trim()) && !/^\s*(title|config):/.test(line))
      ?.trim() || "";
  const kind = DIAGRAM_KINDS.find((candidate) => FIRST_LINE[candidate].test(header));
  if (!kind)
    issues.push(
      `The first line "${header.slice(0, 40)}" is not a diagram type the wiki renders (flowchart, sequenceDiagram, stateDiagram-v2, classDiagram, erDiagram, gantt, journey, mindmap, timeline).`,
    );
  else if (wantedKind && DIAGRAM_KINDS.includes(wantedKind as DiagramKind) && wantedKind !== kind)
    issues.push(`A ${wantedKind} diagram was asked for, but this is a ${kind}.`);
  if (/<\s*(script|iframe|img|svg|object|embed|a)\b/i.test(source)) issues.push("HTML tags are not allowed in a diagram.");
  if (/^\s*click\s+/m.test(source) || /\bhref\b|javascript:/i.test(source))
    issues.push("click and href directives are not allowed; link the work items in the text instead.");
  if (/%%\{\s*init/i.test(source)) issues.push("init directives are not allowed; the wiki uses its own theme.");
  const unbalanced = ["[]", "()", "{}"].filter(([open, close]) => count(source, open) !== count(source, close));
  if (unbalanced.length) issues.push(`Unbalanced ${unbalanced.map((pair) => pair[0] + pair[1]).join(", ")} brackets.`);
  return { kind, source, lines: lines.length, issues };
}

function count(text: string, char: string): number {
  // Brackets inside quoted labels don't need a partner.
  const unquoted = text.replace(/"[^"\n]*"/g, "");
  return unquoted.split(char).length - 1;
}

/** The wiki page content: title, the diagram in the block the wiki renders, and where it came from. */
export function wikiPageContent(title: string, source: string, note: string, links: { label: string; url: string }[]): string {
  const parts = [`# ${title}`, "", "::: mermaid", source, ":::"];
  if (note.trim()) parts.push("", note.trim());
  if (links.length) parts.push("", "Drawn from:", ...links.map((link) => `- [${link.label}](${link.url})`));
  parts.push(
    "",
    `_Drawn with StrideAI on ${new Date().toISOString().slice(0, 10)}. Edit the diagram in this page; the chat can redraw it from the items._`,
  );
  return parts.join("\n");
}

/** A wiki page path for the diagram, under one folder per kind. */
export function wikiPathFor(title: string, kind: DiagramKind | undefined): string {
  const clean = title
    .replace(/[\\/#?:*<>|"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `/Diagrams/${kind ? kind[0].toUpperCase() + kind.slice(1) : "Other"}/${clean || "Diagram"}`;
}
