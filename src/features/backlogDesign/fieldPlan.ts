// No empty fields: every field of a work item type is sorted into a kind, and each kind has one fixed rule for how it
// is filled. People are never chosen by AI, list fields only take allowed values, and fields that belong to later in an
// item's life (closed date, resolved reason) aren't expected now. StrideAI never creates fields or changes the process.
// Pure, so the tests, the design passes, and the designer share it.
import type { FieldDefinition, WorkItemTypeField } from "../../platform/ado";
import type { DesignItem, FieldKind, FieldSpec, FieldValue, Role } from "./model";

/** Written by the design itself (title, description, criteria, steps, size); never asked of the model as a field. */
const CORE = new Set(
  [
    "System.Title",
    "System.Description",
    "Microsoft.VSTS.Common.AcceptanceCriteria",
    "Microsoft.VSTS.TCM.ReproSteps",
    "Microsoft.VSTS.TCM.Steps",
    "Microsoft.VSTS.Scheduling.StoryPoints",
    "Microsoft.VSTS.Scheduling.Effort",
    "Microsoft.VSTS.Scheduling.Size",
    "Microsoft.VSTS.Scheduling.OriginalEstimate",
    "Microsoft.VSTS.Scheduling.RemainingWork",
  ].map((field) => field.toLowerCase()),
);

/** Set by Azure DevOps, the board, or test tooling; never sent. */
const SYSTEM = new Set(
  [
    "Microsoft.VSTS.Common.StackRank",
    "Microsoft.VSTS.Common.BacklogPriority",
    "Microsoft.VSTS.TCM.AutomatedTestId",
    "Microsoft.VSTS.TCM.AutomatedTestName",
    "Microsoft.VSTS.TCM.AutomatedTestStorage",
    "Microsoft.VSTS.TCM.AutomatedTestType",
    "Microsoft.VSTS.TCM.LocalDataSource",
    "Microsoft.VSTS.TCM.Parameters",
    "Microsoft.VSTS.TCM.QueryText",
    "Microsoft.VSTS.TCM.TestSuiteType",
    "Microsoft.VSTS.TCM.TestSuiteTypeId",
    "Microsoft.VSTS.TCM.TestSuiteAudit",
    "Microsoft.VSTS.CodeReview.ContextType",
  ].map((field) => field.toLowerCase()),
);

/** Filled while the item is delivered: shown as "filled during delivery", not as missing. */
const LIFECYCLE = [
  /^Microsoft\.VSTS\.Common\.(Activated|Resolved|Closed|StateChange)(Date|By)$/i,
  /^Microsoft\.VSTS\.Common\.(ResolvedReason|ReviewedBy)$/i,
  /^Microsoft\.VSTS\.Build\./i,
  /^Microsoft\.VSTS\.Scheduling\.(CompletedWork|FinishDate|StartDate)$/i,
  /^Microsoft\.VSTS\.TCM\.SystemInfo$/i,
];

const SYSTEM_KEEP = new Set(["system.areapath", "system.iterationpath", "system.tags", "system.assignedto"]);

/** Sorts each field of a type into the rule that fills it. Fields the API marks read-only are system fields. */
export function classifyFields(fields: WorkItemTypeField[], definitions: Map<string, FieldDefinition>): FieldSpec[] {
  return fields.map((field): FieldSpec => {
    const ref = field.referenceName;
    const lower = ref.toLowerCase();
    const definition = definitions.get(lower);
    const type = (definition?.type || "").toLowerCase();
    const allowed = (field.allowedValues || []).filter((value) => typeof value === "string" && value !== "");
    const kind: FieldKind = CORE.has(lower)
      ? "core"
      : lower === "system.areapath"
        ? "area"
        : lower === "system.iterationpath"
          ? "iteration"
          : lower === "system.tags"
            ? "tags"
            : definition?.isIdentity || type === "identity" || lower === "system.assignedto"
              ? "identity"
              : (lower.startsWith("system.") && !SYSTEM_KEEP.has(lower)) || SYSTEM.has(lower) || definition?.readOnly || type === "treepath"
                ? "system"
                : LIFECYCLE.some((pattern) => pattern.test(ref))
                  ? "lifecycle"
                  : allowed.length
                    ? "pick"
                    : type === "integer" || type === "double"
                      ? "number"
                      : type === "boolean"
                        ? "boolean"
                        : type === "datetime"
                          ? "date"
                          : type === "html"
                            ? "html"
                            : "text";
    return {
      ref,
      name: field.name || ref,
      kind,
      required: !!field.alwaysRequired,
      ...(allowed.length ? { allowed: allowed.slice(0, 200) } : {}),
      ...(field.helpText || definition?.description ? { help: String(field.helpText || definition?.description).slice(0, 300) } : {}),
      ...(field.defaultValue !== undefined && field.defaultValue !== null && field.defaultValue !== ""
        ? { defaultValue: field.defaultValue }
        : {}),
    };
  });
}

/** The kinds the model fills from the document and the item. */
export const MODEL_KINDS: ReadonlySet<FieldKind> = new Set<FieldKind>(["pick", "number", "text", "html", "boolean", "date", "tags"]);

/** The fields the model is asked to fill for a type: what the design doesn't write itself, minus skipped ones. */
export function modelFields(specs: FieldSpec[], skipped: string[] = []): FieldSpec[] {
  return specs.filter((spec) => MODEL_KINDS.has(spec.kind) && !skipped.includes(spec.ref));
}

/** A compact line per field for the prompt: reference name, display name, what it takes, and its help text. */
export function describeFields(specs: FieldSpec[]): string {
  return specs
    .map((spec) => {
      const takes =
        spec.kind === "pick"
          ? `one of: ${(spec.allowed || []).slice(0, 40).join(" | ")}${(spec.allowed?.length || 0) > 40 ? " | …" : ""}`
          : spec.kind === "number"
            ? "a number"
            : spec.kind === "boolean"
              ? "true or false"
              : spec.kind === "date"
                ? "a date (YYYY-MM-DD), only if the document gives one"
                : spec.kind === "tags"
                  ? "a few short tags separated by ; "
                  : spec.kind === "html"
                    ? "text, Markdown allowed"
                    : "short text";
      return `- ${spec.ref} "${spec.name}"${spec.required ? " (required)" : ""}: ${takes}${spec.help ? `. Help: ${spec.help.replace(/\s+/g, " ")}` : ""}`;
    })
    .join("\n");
}

const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** The allowed value a model's answer means, matched without case, accents, or punctuation; undefined if none fits. */
export function matchAllowed(value: unknown, allowed: string[]): string | undefined {
  const text = String(value ?? "").trim();
  if (!text) return undefined;
  const exact = allowed.find((candidate) => candidate === text);
  if (exact) return exact;
  const key = normalize(text);
  if (!key) return undefined;
  return (
    allowed.find((candidate) => normalize(candidate) === key) ||
    // "2" for "2 - High" and the other way round.
    allowed.find((candidate) => {
      const other = normalize(candidate);
      return other.length > 0 && (other.startsWith(key) || key.startsWith(other)) && Math.min(other.length, key.length) >= 1;
    })
  );
}

/** A model's value for a field, checked against what the field takes; undefined when it can't be used. */
export function cleanFieldValue(spec: FieldSpec, raw: unknown): string | number | boolean | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  switch (spec.kind) {
    case "pick":
      return matchAllowed(raw, spec.allowed || []);
    case "number": {
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(",", "."));
      return Number.isFinite(n) && Math.abs(n) < 1e9 ? Math.round(n * 100) / 100 : undefined;
    }
    case "boolean":
      return raw === true || /^(true|yes|1)$/i.test(String(raw))
        ? true
        : raw === false || /^(false|no|0)$/i.test(String(raw))
          ? false
          : undefined;
    case "date": {
      const text = String(raw).trim();
      if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return undefined;
      const date = new Date(`${text.slice(0, 10)}T00:00:00Z`);
      return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
    }
    case "tags": {
      const tags = (Array.isArray(raw) ? raw.map(String) : String(raw).split(/[;,]/))
        .map((tag) => tag.replace(/[;,]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40))
        .filter(Boolean);
      return tags.length ? [...new Set(tags)].slice(0, 6).join("; ") : undefined;
    }
    case "html":
      return String(raw).trim().slice(0, 8000) || undefined;
    case "text":
      return String(raw).replace(/\s+/g, " ").trim().slice(0, 255) || undefined;
    default:
      return undefined;
  }
}

/** The values remembered from earlier items of a type ("Field values: <type>" notes: "Ref=Value; ..."). */
export function rememberedValues(noteText: string | undefined): Map<string, string> {
  return new Map([...(noteText || "").matchAll(/([^\s;=]+)=([^;]+)/g)].map((match) => [match[1], match[2].trim()]));
}

/**
 * Fills an item's fields from the model's answer: remembered list values first, then the model's value checked against
 * the field. A value the model says it inferred without support in the document is marked as a guess.
 */
export function fillFields(
  specs: FieldSpec[],
  answer: Record<string, unknown>,
  remembered: Map<string, string>,
  guessed: ReadonlySet<string>,
): { fields: Record<string, FieldValue>; unmatched: string[] } {
  const fields: Record<string, FieldValue> = {};
  const unmatched: string[] = [];
  const byLower = new Map(Object.entries(answer).map(([key, value]) => [key.toLowerCase(), value]));
  for (const spec of specs) {
    const rememberedValue = spec.kind === "pick" ? matchAllowed(remembered.get(spec.ref), spec.allowed || []) : undefined;
    if (rememberedValue) {
      fields[spec.ref] = { value: rememberedValue, source: "remembered" };
      continue;
    }
    const raw = byLower.get(spec.ref.toLowerCase());
    const value = cleanFieldValue(spec, raw);
    if (value === undefined) {
      if (raw !== undefined && raw !== null && raw !== "" && spec.kind === "pick") unmatched.push(spec.ref);
      continue;
    }
    fields[spec.ref] = {
      value,
      source: guessed.has(spec.ref.toLowerCase())
        ? "guess"
        : spec.kind === "number"
          ? "estimate"
          : spec.kind === "pick"
            ? "ai"
            : "document",
    };
  }
  return { fields, unmatched };
}

export interface Completeness {
  /** Fields that count: everything a person would expect filled now. */
  total: number;
  filled: number;
  /** Person fields nobody chose yet. */
  people: string[];
  /** Fields still empty that aren't people. */
  empty: string[];
  /** Filled as a guess, to review. */
  guesses: string[];
}

/** How complete an item is: which counted fields have a value (its own, the process default, or the design's). */
export function completeness(item: DesignItem, specs: FieldSpec[], skipped: string[] = []): Completeness {
  const result: Completeness = { total: 0, filled: 0, people: [], empty: [], guesses: [] };
  for (const spec of specs) {
    if (spec.kind === "system" || spec.kind === "lifecycle" || skipped.includes(spec.ref)) continue;
    if (spec.kind === "core" && !coreApplies(spec.ref, item.role)) continue;
    result.total++;
    const value = item.fields[spec.ref];
    const has =
      (value !== undefined && value.value !== "") ||
      spec.defaultValue !== undefined ||
      (spec.kind === "core" && coreFilled(spec.ref, item)) ||
      // The team's area, and its sprint or (without one) its backlog iteration, are values too.
      spec.kind === "area" ||
      spec.kind === "iteration";
    if (has) result.filled++;
    else if (spec.kind === "identity") result.people.push(spec.ref);
    else result.empty.push(spec.ref);
    if (value?.source === "guess") result.guesses.push(spec.ref);
  }
  return result;
}

const lower = (ref: string) => ref.toLowerCase();

/** Whether a core field is one the role writes (points on stories, hours on tasks, steps on test cases). */
function coreApplies(ref: string, role: Role): boolean {
  switch (lower(ref)) {
    case "microsoft.vsts.common.acceptancecriteria":
      return role !== "task" && role !== "testCase";
    case "microsoft.vsts.tcm.reprosteps":
      return role === "bug";
    case "microsoft.vsts.tcm.steps":
      return role === "testCase";
    case "microsoft.vsts.scheduling.storypoints":
    case "microsoft.vsts.scheduling.effort":
    case "microsoft.vsts.scheduling.size":
      return role === "story" || role === "bug";
    case "microsoft.vsts.scheduling.originalestimate":
    case "microsoft.vsts.scheduling.remainingwork":
      return role === "task";
    default:
      return true;
  }
}

function coreFilled(ref: string, item: DesignItem): boolean {
  switch (lower(ref)) {
    case "system.title":
      return !!item.title.trim();
    case "system.description":
      return !!item.description.trim();
    case "microsoft.vsts.common.acceptancecriteria":
      return item.scenarios.length > 0 || item.checklist.length > 0;
    case "microsoft.vsts.tcm.reprosteps":
      return !!item.reproSteps?.trim();
    case "microsoft.vsts.tcm.steps":
      return !!item.steps?.length;
    case "microsoft.vsts.scheduling.storypoints":
    case "microsoft.vsts.scheduling.effort":
    case "microsoft.vsts.scheduling.size":
      return item.points !== undefined;
    case "microsoft.vsts.scheduling.originalestimate":
    case "microsoft.vsts.scheduling.remainingwork":
      return item.hours !== undefined;
    default:
      return true;
  }
}

/** The story points field a type has (Story Points, Effort, or Size), if any. */
export function pointsFieldOf(specs: FieldSpec[]): string | undefined {
  const refs = new Set(specs.map((spec) => lower(spec.ref)));
  return ["Microsoft.VSTS.Scheduling.StoryPoints", "Microsoft.VSTS.Scheduling.Effort", "Microsoft.VSTS.Scheduling.Size"].find((ref) =>
    refs.has(lower(ref)),
  );
}
