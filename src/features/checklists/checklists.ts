// Checklists on a work item: the team's Definition of Ready and Definition of Done, plain checklists per work item type,
// and the item's own lines. Templates say which lines an item gets; the item's document only says which lines are ticked
// and which lines were added to that item alone. They warn, they never block: nothing here changes the item's state.
// Pure, so the box, the AI check, its card and the tests share it.
import type { StateCategory } from "../../lib/rollup";

export type ChecklistKind = "ready" | "done" | "list";
export const CHECKLIST_KINDS: readonly ChecklistKind[] = ["ready", "done", "list"];

export const MAX_CHECKLIST_TEMPLATES = 100;
export const MAX_TEMPLATE_LINES = 40;
export const MAX_ITEM_LINES = 40;
export const MAX_LINE = 300;
export const MAX_CHECKLIST_NAME = 80;

export interface ChecklistTemplate {
  id: string;
  name: string;
  kind: ChecklistKind;
  /** The work item types it is for; every type when empty. */
  types: string[];
  /** The team it belongs to, for items in that team's areas; the whole project when missing. */
  team?: { id: string; name: string };
  lines: string[];
  /** Who saved it last, and when (ISO). */
  by?: string;
  at?: string;
}

export interface Tick {
  by?: string;
  at?: string;
}

/** One work item's checklist document: the lines added to it alone, and which lines are ticked, by line key. */
export interface ItemChecklist {
  id: string;
  custom: { id: string; text: string }[];
  ticks: Record<string, Tick>;
}

export interface ChecklistLine {
  key: string;
  text: string;
  done: boolean;
  by?: string;
  at?: string;
  /** Added to this item alone, so it can be removed from it. */
  custom?: boolean;
}

export interface ChecklistGroup {
  key: string;
  kind: ChecklistKind;
  /** The template's name; empty for the item's own lines. */
  name: string;
  templateId?: string;
  lines: ChecklistLine[];
  done: number;
  total: number;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** A template's lines from text with one line per line, empty lines and repeats dropped. */
export function splitLines(value: string | readonly unknown[]): string[] {
  const parts = typeof value === "string" ? value.split(/\r?\n/) : value;
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const part of parts) {
    const line = text(typeof part === "string" ? part.replace(/^\s*(?:[-*•]|\[[ xX]?\])\s*/, "") : "", MAX_LINE);
    if (!line || seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    lines.push(line);
  }
  return lines.slice(0, MAX_TEMPLATE_LINES);
}

/** A stored template with every part checked; undefined for anything that isn't one. Stored data is never trusted. */
export function cleanChecklistTemplate(value: unknown): ChecklistTemplate | undefined {
  const doc = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const id = text(doc.id, 64);
  const name = text(doc.name, MAX_CHECKLIST_NAME);
  const kind = CHECKLIST_KINDS.includes(doc.kind as ChecklistKind) ? (doc.kind as ChecklistKind) : undefined;
  const lines = splitLines(Array.isArray(doc.lines) ? doc.lines : []);
  if (!ID.test(id) || !name || !kind || !lines.length) return undefined;
  const types = [...new Set((Array.isArray(doc.types) ? doc.types : []).map((type) => text(type, 128)).filter((type) => !!type))].slice(
    0,
    20,
  );
  const team = (doc.team && typeof doc.team === "object" ? doc.team : {}) as Record<string, unknown>;
  const teamId = text(team.id, 64);
  const by = text(doc.by, 120);
  const at = text(doc.at, 40);
  return {
    id,
    name,
    kind,
    types,
    ...(teamId ? { team: { id: teamId, name: text(team.name, 120) || teamId } } : {}),
    lines,
    ...(by ? { by } : {}),
    ...(at ? { at } : {}),
  };
}

/** A stored item document with every part checked; an empty one for anything that isn't one. */
export function cleanItemChecklist(value: unknown, id: number): ItemChecklist {
  const doc = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const custom = (Array.isArray(doc.custom) ? doc.custom : [])
    .map((line) => {
      const entry = (line && typeof line === "object" ? line : {}) as Record<string, unknown>;
      return { id: text(entry.id, 64), text: text(entry.text, MAX_LINE) };
    })
    .filter((line) => ID.test(line.id) && !!line.text)
    .slice(0, MAX_ITEM_LINES);
  const ticks: Record<string, Tick> = {};
  const stored = doc.ticks && typeof doc.ticks === "object" && !Array.isArray(doc.ticks) ? (doc.ticks as Record<string, unknown>) : {};
  for (const [key, tick] of Object.entries(stored).slice(0, 500)) {
    if (!key || key.length > 400) continue;
    const entry = (tick && typeof tick === "object" ? tick : {}) as Record<string, unknown>;
    const by = text(entry.by, 120);
    const at = text(entry.at, 40);
    ticks[key] = { ...(by ? { by } : {}), ...(at ? { at } : {}) };
  }
  return { id: String(id), custom, ticks };
}

/** The key of a template line: the template and the line's words, so a reordered template keeps its ticks. */
export const templateLineKey = (templateId: string, line: string): string => `${templateId}:${line.toLowerCase().slice(0, MAX_LINE)}`;
export const customLineKey = (lineId: string): string => `own:${lineId}`;

/** Whether a template is for an item of `type` in the areas of the teams `ownTeamIds`. */
export function templateApplies(template: ChecklistTemplate, type: string, ownTeamIds: readonly string[]): boolean {
  return (
    (!template.types.length || template.types.some((entry) => same(entry, type))) &&
    (!template.team || ownTeamIds.includes(template.team.id))
  );
}

/** The templates for one item: Ready first, then Done, then plain checklists, each by name. */
export function templatesForItem(all: readonly ChecklistTemplate[], type: string, ownTeamIds: readonly string[]): ChecklistTemplate[] {
  return all
    .filter((template) => templateApplies(template, type, ownTeamIds))
    .sort((a, b) => CHECKLIST_KINDS.indexOf(a.kind) - CHECKLIST_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));
}

/** The item's checklists: one group per template that applies, then the item's own lines. */
export function checklistView(templates: readonly ChecklistTemplate[], item: ItemChecklist | undefined): ChecklistGroup[] {
  const ticks = item?.ticks || {};
  const line = (key: string, words: string, custom?: boolean): ChecklistLine => {
    const tick = ticks[key];
    return {
      key,
      text: words,
      done: !!tick,
      ...(tick?.by ? { by: tick.by } : {}),
      ...(tick?.at ? { at: tick.at } : {}),
      ...(custom ? { custom } : {}),
    };
  };
  const group = (key: string, kind: ChecklistKind, name: string, lines: ChecklistLine[], templateId?: string): ChecklistGroup => ({
    key,
    kind,
    name,
    ...(templateId ? { templateId } : {}),
    lines,
    done: lines.filter((entry) => entry.done).length,
    total: lines.length,
  });
  const groups = templates.map((template) =>
    group(
      template.id,
      template.kind,
      template.name,
      template.lines.map((words) => line(templateLineKey(template.id, words), words)),
      template.id,
    ),
  );
  const own = (item?.custom || []).map((entry) => line(customLineKey(entry.id), entry.text, true));
  return own.length ? [...groups, group("own", "list", "", own)] : groups;
}

export interface ChecklistWarning {
  kind: "ready" | "done";
  open: number;
}

/**
 * What the box warns about: Ready lines still open once work has started, and Done lines still open once the item is
 * resolved or done. A warning, never a block: the state was already changed by then.
 */
export function checklistWarnings(groups: readonly ChecklistGroup[], category: StateCategory | undefined): ChecklistWarning[] {
  const open = (kind: ChecklistKind) =>
    groups.filter((entry) => entry.kind === kind).reduce((sum, entry) => sum + entry.total - entry.done, 0);
  const started = category === "InProgress" || category === "Resolved" || category === "Completed";
  const finished = category === "Resolved" || category === "Completed";
  const warnings: ChecklistWarning[] = [];
  if (started && open("ready")) warnings.push({ kind: "ready", open: open("ready") });
  if (finished && open("done")) warnings.push({ kind: "done", open: open("done") });
  return warnings;
}

/** Ticks or unticks one line; ticks of lines that no longer exist are kept, so a template put back keeps them. */
export function toggleTick(item: ItemChecklist, key: string, done: boolean, by: string, at: string): ItemChecklist {
  const ticks = { ...item.ticks };
  if (done) ticks[key] = { ...(by ? { by } : {}), at };
  else delete ticks[key];
  return { ...item, ticks };
}

export function addCustomLine(item: ItemChecklist, words: string, id: string): ItemChecklist {
  const line = text(words, MAX_LINE);
  if (!line || item.custom.length >= MAX_ITEM_LINES || item.custom.some((entry) => same(entry.text, line))) return item;
  return { ...item, custom: [...item.custom, { id, text: line }] };
}

export function removeCustomLine(item: ItemChecklist, id: string): ItemChecklist {
  const ticks = { ...item.ticks };
  delete ticks[customLineKey(id)];
  return { ...item, custom: item.custom.filter((entry) => entry.id !== id), ticks };
}

/** A short ID for a new line or template. */
export function newChecklistId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export type CheckVerdict = "met" | "unclear" | "missing";

export interface LineVerdict {
  key: string;
  verdict: CheckVerdict;
  /** A quote from the item that shows the line is met, or what is missing. */
  evidence: string;
}

/** The AI check's prompts: every line, with its key, against the item's own words. */
export function checkPrompts(
  item: { id: number; type: string; title: string; state: string; text: string },
  groups: readonly ChecklistGroup[],
  language: string,
): { system: string; user: string } {
  const kindName: Record<ChecklistKind, string> = { ready: "Definition of Ready", done: "Definition of Done", list: "Checklist" };
  const lines = groups.flatMap((entry) =>
    entry.lines.map(
      (line) => `- key ${JSON.stringify(line.key)} (${kindName[entry.kind]}${entry.name ? `: ${entry.name}` : ""}): ${line.text}`,
    ),
  );
  return {
    system: [
      "You check one Azure DevOps work item against its checklist lines, using only the item's own text below.",
      "For every line decide: met (the item clearly shows it), unclear (partly, or it can't be told from the text) or missing (the item shows nothing for it).",
      "evidence: for met, a short quote from the item (at most 160 characters); otherwise one sentence on what is missing. Never invent facts that are not in the item.",
      `Write evidence in ${language}, except quotes, which stay as written.`,
      'Answer with JSON only: {"lines":[{"key":"<the line key>","verdict":"met|unclear|missing","evidence":"..."}]} with one entry per line.',
    ].join("\n"),
    user: [
      `Work item #${item.id} (${item.type}, state ${item.state}): ${item.title}`,
      "",
      item.text || "(no text)",
      "",
      "Checklist lines:",
      ...lines,
    ].join("\n"),
  };
}

/** The model's verdicts, one per known line; a line it skipped counts as unclear. */
export function readVerdicts(json: Record<string, unknown>, groups: readonly ChecklistGroup[]): LineVerdict[] {
  const keys = groups.flatMap((entry) => entry.lines.map((line) => line.key));
  const given = new Map<string, LineVerdict>();
  for (const entry of Array.isArray(json.lines) ? json.lines : []) {
    const row = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const key = typeof row.key === "string" ? row.key : "";
    const verdict = (["met", "unclear", "missing"] as const).find((value) => value === row.verdict);
    if (keys.includes(key) && verdict && !given.has(key)) given.set(key, { key, verdict, evidence: text(row.evidence, 240) });
  }
  if (!given.size) throw new Error("The answer has no verdict for any checklist line.");
  return keys.map((key) => given.get(key) || { key, verdict: "unclear", evidence: "" });
}
