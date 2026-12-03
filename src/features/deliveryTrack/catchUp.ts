// Catch me up: what changed on a work item since the person last looked. Pure parts: when the last look was (the
// StrideAI box records each visit in this browser) and what the item's history says changed after it.

/** Opening the item again within this time is the same visit, so a quick reload doesn't hide the changes. */
export const SAME_VISIT = 10 * 60_000;
/** Without an earlier visit, the changes of the last week. */
export const DEFAULT_WINDOW = 7 * 86_400_000;
const MAX_VISITS = 500;

export interface Visit {
  last: number;
  previous?: number;
}

export function recordVisit(visit: Visit | undefined, now: number): Visit {
  if (!visit) return { last: now };
  if (now - visit.last < SAME_VISIT) return { ...visit, last: now };
  return { last: now, previous: visit.last };
}

/** When the person last looked before this visit, or undefined when this browser has no earlier visit. */
export function lastLook(visit: Visit | undefined, now: number): number | undefined {
  if (!visit) return undefined;
  return now - visit.last < SAME_VISIT ? visit.previous : visit.last;
}

// Kept per person, like chats, so people sharing a browser profile don't see which items each other opened.
const visitsKey = (projectId: string, userId: string) => `strideai:visits:${userId}/${projectId}`;

function readVisits(projectId: string, userId: string): Record<string, Visit> {
  try {
    const value = JSON.parse(localStorage.getItem(visitsKey(projectId, userId)) || "{}") as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, Visit>) : {};
  } catch {
    return {};
  }
}

export function visitOf(projectId: string, userId: string, id: number): Visit | undefined {
  const visit = readVisits(projectId, userId)[String(id)];
  return visit && Number.isFinite(visit.last) ? visit : undefined;
}

/** Records that the item was opened now and returns the visit; storage that is blocked only forgets. */
export function noteVisit(projectId: string, userId: string, id: number, now = Date.now()): Visit {
  const visits = readVisits(projectId, userId);
  const visit = recordVisit(visits[String(id)], now);
  visits[String(id)] = visit;
  const kept = Object.entries(visits)
    .filter(([, entry]) => entry && Number.isFinite(entry.last))
    .sort((a, b) => b[1].last - a[1].last)
    .slice(0, MAX_VISITS);
  try {
    localStorage.setItem(visitsKey(projectId, userId), JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // A private window may block storage; Catch me up then shows the last week.
  }
  return visit;
}

// ---- What the history says ----

export interface HistoryUpdate {
  revisedBy?: { displayName?: string };
  revisedDate?: string;
  fields?: Record<string, { oldValue?: unknown; newValue?: unknown }>;
  relations?: { added?: { rel: string; url: string; attributes?: Record<string, unknown> }[]; removed?: { rel: string; url: string }[] };
}

export interface FieldChange {
  field: string;
  from: string;
  to: string;
  by: string[];
  at: string;
}

export const LINK_KINDS = [
  "child",
  "parent",
  "test",
  "tests",
  "related",
  "pullRequest",
  "build",
  "commit",
  "branch",
  "attachment",
  "hyperlink",
  "other",
] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export interface LinkChange {
  kind: LinkKind;
  added: boolean;
  /** A work item, pull request or build id, when the link names one. */
  target?: number;
  /** A file name or address, for attachments and hyperlinks. */
  name?: string;
  by: string;
  at: string;
}

/** Bookkeeping fields that change with every save or are shown another way (state changes, links, comments). */
const QUIET = new Set(
  [
    "System.Rev",
    "System.ChangedDate",
    "System.ChangedBy",
    "System.AuthorizedDate",
    "System.AuthorizedAs",
    "System.RevisedDate",
    "System.Watermark",
    "System.PersonId",
    "System.StateChangeDate",
    "System.History",
    "System.Parent",
    "System.NodeName",
    "System.AreaId",
    "System.IterationId",
    "System.TeamProject",
    "System.IsDeleted",
    "System.CreatedDate",
    "System.CreatedBy",
    "System.Id",
    "System.BoardColumnDone",
    "System.BoardLane",
    "Microsoft.VSTS.Common.StateChangeDate",
    "Microsoft.VSTS.Common.ActivatedDate",
    "Microsoft.VSTS.Common.ActivatedBy",
    "Microsoft.VSTS.Common.ResolvedDate",
    "Microsoft.VSTS.Common.ResolvedBy",
    "Microsoft.VSTS.Common.ClosedDate",
    "Microsoft.VSTS.Common.ClosedBy",
  ].map((name) => name.toLowerCase()),
);

export function quietField(field: string): boolean {
  const name = field.toLowerCase();
  return QUIET.has(name) || /count$/.test(name) || /level\d+$/.test(name) || /^wef_/.test(name) || name.startsWith("system.extension");
}

/** A field value as one short line: a person's name, text without its HTML, or the value itself. */
export function valueText(value: unknown, limit = 140): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "object") {
    const named = value as { displayName?: unknown; name?: unknown };
    return String(named.displayName ?? named.name ?? "");
  }
  const text = String(value)
    .replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** When an update happened: its ChangedDate, since the newest update's revisedDate is a far-future placeholder. */
export function updateTime(update: HistoryUpdate): number {
  const changed = Date.parse(String(update.fields?.["System.ChangedDate"]?.newValue || ""));
  if (Number.isFinite(changed)) return changed;
  const revised = Date.parse(String(update.revisedDate || ""));
  return Number.isFinite(revised) && revised < Date.parse("9000-01-01") ? revised : NaN;
}

export function linkKind(rel: string, url: string): LinkKind {
  const name = rel.toLowerCase();
  if (name === "system.linktypes.hierarchy-forward") return "child";
  if (name === "system.linktypes.hierarchy-reverse") return "parent";
  if (name === "microsoft.vsts.common.testedby-forward") return "test";
  if (name === "microsoft.vsts.common.testedby-reverse") return "tests";
  if (name === "attachedfile") return "attachment";
  if (name === "hyperlink") return "hyperlink";
  if (name === "artifactlink") {
    const decoded = decode(url).toLowerCase();
    if (decoded.includes("/git/pullrequestid/")) return "pullRequest";
    if (decoded.includes("/build/build/")) return "build";
    if (decoded.includes("/git/commit/")) return "commit";
    if (decoded.includes("/git/ref/")) return "branch";
    return "other";
  }
  if (name.startsWith("system.linktypes.") || name.startsWith("microsoft.vsts.")) return "related";
  return "other";
}

function linkTarget(kind: LinkKind, url: string): number | undefined {
  const decoded = decode(url);
  const pattern =
    kind === "pullRequest"
      ? /PullRequestId\/(?:[^/]+\/){2}(\d+)/i
      : kind === "build"
        ? /Build\/Build\/(\d+)/i
        : ["child", "parent", "test", "tests", "related"].includes(kind)
          ? /workItems\/(\d+)/i
          : undefined;
  const found = pattern?.exec(decoded)?.[1];
  return found ? Number(found) : undefined;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export interface HistoryChanges {
  fields: FieldChange[];
  links: LinkChange[];
  /** How many saves happened after the last look. */
  saves: number;
  people: string[];
}

/** The field and link changes after `since`, one row per field from its value then to its value now. */
export function changesSince(updates: readonly HistoryUpdate[], since: number): HistoryChanges {
  const fields = new Map<string, FieldChange>();
  const links: LinkChange[] = [];
  const people = new Set<string>();
  let saves = 0;
  for (const update of updates) {
    const at = updateTime(update);
    if (!Number.isFinite(at) || at <= since) continue;
    const by = update.revisedBy?.displayName || "";
    const time = new Date(at).toISOString();
    let counted = false;
    for (const [field, change] of Object.entries(update.fields || {})) {
      if (quietField(field)) continue;
      counted = true;
      const existing = fields.get(field);
      const to = valueText(change.newValue);
      if (existing) {
        existing.to = to;
        existing.at = time;
        if (by && !existing.by.includes(by)) existing.by.push(by);
      } else fields.set(field, { field, from: valueText(change.oldValue), to, by: by ? [by] : [], at: time });
    }
    for (const [list, added] of [
      [update.relations?.added || [], true],
      [update.relations?.removed || [], false],
    ] as const) {
      for (const relation of list) {
        counted = true;
        const kind = linkKind(relation.rel, relation.url);
        const target = linkTarget(kind, relation.url);
        const name =
          kind === "attachment" || kind === "hyperlink"
            ? valueText((relation as { attributes?: Record<string, unknown> }).attributes?.name) || relation.url
            : undefined;
        links.push({ kind, added, ...(target ? { target } : {}), ...(name ? { name } : {}), by, at: time });
      }
    }
    if (counted) {
      saves++;
      if (by) people.add(by);
    }
  }
  // A field changed and changed back is no change.
  const changed = [...fields.values()].filter((change) => change.from !== change.to);
  return { fields: changed, links, saves, people: [...people] };
}
