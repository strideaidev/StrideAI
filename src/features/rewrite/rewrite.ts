// Rewrite: a proposed new text for one or more fields of a work item, shown next to the current text before it is applied.

export const REWRITE_FIELDS = [
  "System.Title",
  "System.Description",
  "Microsoft.VSTS.Common.AcceptanceCriteria",
  "Microsoft.VSTS.TCM.ReproSteps",
  "Microsoft.VSTS.TCM.SystemInfo",
] as const;
export const MAX_REWRITE_CHARS = 20_000;

export interface FieldRewrite {
  field: string;
  /** The current value as plain text; what the diff is against. */
  before: string;
  after: string;
}

export type DiffPart = { kind: "same" | "added" | "removed"; text: string };

/** Word-level diff (LCS on word tokens) for a side-by-side view; falls back to whole-text replace when too large. */
export function wordDiff(before: string, after: string, maxTokens = 3000): DiffPart[] {
  const a = tokens(before);
  const b = tokens(after);
  if (a.length * b.length > maxTokens * maxTokens)
    return [
      { kind: "removed", text: before },
      { kind: "added", text: after },
    ];
  const table: Uint16Array[] = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string) => {
    const last = parts[parts.length - 1];
    if (last && last.kind === kind) last.text += text;
    else parts.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) push("removed", a[i++]);
    else push("added", b[j++]);
  }
  while (i < a.length) push("removed", a[i++]);
  while (j < b.length) push("added", b[j++]);
  return parts;
}

/** A word keeps its trailing whitespace, so "sales rep" changes as one run and both sides rebuild exactly. */
function tokens(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").match(/\S+\s*|\s+/g) || [];
}

/** How much changed, 0 to 1, by characters. */
export function changeRatio(parts: DiffPart[]): number {
  const changed = parts.filter((part) => part.kind !== "same").reduce((sum, part) => sum + part.text.length, 0);
  const total = parts.reduce((sum, part) => sum + part.text.length, 0);
  return total ? Math.min(1, changed / total) : 0;
}

/** Keeps only known fields with a non-empty new text; drops rewrites equal to the current text. */
export function cleanRewrites(raw: unknown, current: Record<string, string>): { rewrites: FieldRewrite[]; issues: string[] } {
  const issues: string[] = [];
  const rewrites: FieldRewrite[] = [];
  const seen = new Set<string>();
  const known = new Map(REWRITE_FIELDS.map((field) => [field.toLowerCase(), field] as const));
  for (const entry of Array.isArray(raw) ? raw : []) {
    if (!entry || typeof entry !== "object") continue;
    const source = entry as Record<string, unknown>;
    const field =
      known.get(
        String(source.field || "")
          .trim()
          .toLowerCase(),
      ) || (String(source.field || "").startsWith("Custom.") ? String(source.field).trim() : undefined);
    if (!field) {
      issues.push(`"${String(source.field || "")}" is not a text field a rewrite can change.`);
      continue;
    }
    if (seen.has(field)) continue;
    seen.add(field);
    const after = String(source.after ?? source.text ?? "")
      .trim()
      .slice(0, MAX_REWRITE_CHARS);
    if (!after) {
      issues.push(`${field}: the new text is empty.`);
      continue;
    }
    const before = (current[field] || "").trim();
    if (before === after) {
      issues.push(`${field}: the new text is the same as the current one.`);
      continue;
    }
    rewrites.push({ field, before, after });
  }
  return { rewrites, issues };
}
