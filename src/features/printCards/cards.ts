// Print cards, the pure part: one card per work item with what a wall board needs (ID, type, title, estimate, owner,
// parent) and a colour per parent or per type, and the same cards as a page of their own to save and print anywhere.

/** At most this many items are printed at once. */
export const PRINT_LIMIT = 200;

/** Estimate fields, first one an item has wins: Agile, Scrum, CMMI and Basic each use one of these. */
export const ESTIMATE_FIELDS = [
  "Microsoft.VSTS.Scheduling.StoryPoints",
  "Microsoft.VSTS.Scheduling.Effort",
  "Microsoft.VSTS.Scheduling.Size",
  "Microsoft.VSTS.Scheduling.OriginalEstimate",
  "Microsoft.VSTS.Scheduling.RemainingWork",
] as const;

/** Hours, not points: shown with an h. */
const HOUR_FIELDS = new Set<string>(["Microsoft.VSTS.Scheduling.OriginalEstimate", "Microsoft.VSTS.Scheduling.RemainingWork"]);

export const CARD_FIELDS = ["System.WorkItemType", "System.Title", "System.State", "System.AssignedTo", "System.Parent", "System.Tags"];

/** Colours that print well on white and stay apart from each other; the eighth and later parents reuse them. */
export const CARD_COLOURS = ["#2b6cb0", "#c05621", "#2f855a", "#9b2c2c", "#6b46c1", "#b7791f", "#2c7a7b", "#97266d"];

export type ColourBy = "parent" | "type";
export type CardSize = "large" | "medium" | "small";

export interface PrintCard {
  id: number;
  type: string;
  title: string;
  state: string;
  owner: string;
  estimate: string;
  parentId?: number;
  parentTitle?: string;
  tags: string[];
}

const personName = (value: unknown): string => {
  if (!value) return "";
  if (typeof value === "string") return value.replace(/\s*<[^>]*>\s*$/, "").trim();
  if (typeof value === "object") return String((value as { displayName?: unknown }).displayName || "").trim();
  return "";
};

const formatNumber = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, ""));

/** The card for one item; `parents` holds parent titles by ID. */
export function toCard(id: number, fields: Record<string, unknown>, parents: Map<number, string>): PrintCard {
  const estimateField = ESTIMATE_FIELDS.find((field) => typeof fields[field] === "number" && Number.isFinite(fields[field]));
  const estimate = estimateField ? `${formatNumber(fields[estimateField] as number)}${HOUR_FIELDS.has(estimateField) ? " h" : ""}` : "";
  const parentId = Number(fields["System.Parent"]) || undefined;
  return {
    id,
    type: String(fields["System.WorkItemType"] || ""),
    title: String(fields["System.Title"] || ""),
    state: String(fields["System.State"] || ""),
    owner: personName(fields["System.AssignedTo"]),
    estimate,
    ...(parentId ? { parentId, parentTitle: parents.get(parentId) || "" } : {}),
    tags: String(fields["System.Tags"] || "")
      .split(";")
      .map((tag) => tag.trim())
      .filter(Boolean),
  };
}

/** A colour for each card: the same parent (or type) always gets the same colour, in the order they first appear. */
export function cardColours(cards: PrintCard[], by: ColourBy): Map<number, string> {
  const keys = new Map<string, string>();
  const colours = new Map<number, string>();
  for (const card of cards) {
    const key = by === "type" ? `t:${card.type.toLowerCase()}` : card.parentId ? `p:${card.parentId}` : "";
    if (!key) {
      colours.set(card.id, "#718096");
      continue;
    }
    if (!keys.has(key)) keys.set(key, CARD_COLOURS[keys.size % CARD_COLOURS.length]);
    colours.set(card.id, keys.get(key)!);
  }
  return colours;
}

/** The legend under the preview: each colour with its parent or type. */
export function colourLegend(cards: PrintCard[], by: ColourBy, colours: Map<number, string>): { colour: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const card of cards) {
    const label = by === "type" ? card.type : card.parentId ? `#${card.parentId} ${card.parentTitle || ""}`.trim() : "";
    if (label && !seen.has(label)) seen.set(label, colours.get(card.id) || "");
  }
  return [...seen].map(([label, colour]) => ({ colour, label }));
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] || char);

/** Card heights in millimetres on an A4 or Letter page, two cards across. */
export const CARD_HEIGHT_MM: Record<CardSize, number> = { large: 120, medium: 80, small: 58 };

export const CARD_CSS = `
.print-sheet{display:grid;grid-template-columns:1fr 1fr;gap:6mm;font-family:"Segoe UI",system-ui,sans-serif;color:#1a202c}
.print-card{box-sizing:border-box;border:1px solid #a0aec0;border-left:6mm solid var(--card-colour);border-radius:2mm;padding:4mm 5mm;background:#fff;display:flex;flex-direction:column;gap:2mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
.print-card-head{display:flex;justify-content:space-between;gap:3mm;font-size:11pt;color:#4a5568}
.print-card-id{font-weight:700;color:#1a202c}
.print-card-title{font-size:15pt;font-weight:600;line-height:1.25;flex:1;overflow:hidden}
.print-card.small .print-card-title{font-size:12pt}
.print-card.large .print-card-title{font-size:20pt}
.print-card-parent{font-size:10pt;color:#4a5568;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.print-card-foot{display:flex;justify-content:space-between;align-items:flex-end;gap:3mm;font-size:11pt}
.print-card-estimate{font-size:16pt;font-weight:700;border:1.5px solid #1a202c;border-radius:50%;min-width:11mm;height:11mm;display:flex;align-items:center;justify-content:center;padding:0 1mm}
.print-card-tags{font-size:9pt;color:#4a5568;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@page{margin:10mm}
@media print{.print-sheet{gap:5mm}}
`;

/** The cards as HTML, the same in the preview and in the saved page. Every text is escaped. */
export function cardsHtml(cards: PrintCard[], colours: Map<number, string>, size: CardSize): string {
  const height = CARD_HEIGHT_MM[size];
  return cards
    .map((card) => {
      const parent = card.parentId ? `<div class="print-card-parent">↑ #${card.parentId} ${escapeHtml(card.parentTitle || "")}</div>` : "";
      const tags = card.tags.length ? `<div class="print-card-tags">${escapeHtml(card.tags.join(" · "))}</div>` : "";
      const estimate = card.estimate ? `<span class="print-card-estimate">${escapeHtml(card.estimate)}</span>` : "<span></span>";
      return (
        `<article class="print-card ${size}" style="--card-colour:${colours.get(card.id) || "#718096"};height:${height}mm">` +
        `<div class="print-card-head"><span><span class="print-card-id">#${card.id}</span> ${escapeHtml(card.type)}</span><span>${escapeHtml(card.state)}</span></div>` +
        `<div class="print-card-title">${escapeHtml(card.title)}</div>${parent}${tags}` +
        `<div class="print-card-foot"><span>${escapeHtml(card.owner)}</span>${estimate}</div></article>`
      );
    })
    .join("");
}

/** A page of its own with the cards, to open in any browser and print, or keep. No script, no outside files. */
export function printablePage(cards: PrintCard[], colours: Map<number, string>, size: CardSize, title: string): string {
  return (
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
    `<style>body{margin:0 auto;padding:10mm;max-width:190mm;background:#fff}${CARD_CSS}</style></head>` +
    `<body><main class="print-sheet">${cardsHtml(cards, colours, size)}</main></body></html>`
  );
}
