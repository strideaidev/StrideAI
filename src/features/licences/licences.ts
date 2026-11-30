// Licence usage: who holds which paid access level and when they last signed in. Read only: nothing here changes or
// removes an access level; the page shows where money could be saved and prepares a note for the organization owner.

export type LicenceLevel = "basic" | "basicTest" | "stakeholder" | "visualStudio" | "github" | "other";

export interface Member {
  id: string;
  name: string;
  email: string;
  level: LicenceLevel;
  /** What Azure DevOps calls the access level, such as "Basic + Test Plans". */
  levelLabel: string;
  /** Assigned by a group rule: change the rule, not the person. */
  groupRule: boolean;
  /** Invited but never accepted. */
  pending: boolean;
  /** ISO time of the last sign-in; undefined when never. */
  lastAccess?: string;
  created?: string;
  /** Paid Marketplace extensions assigned to this person, by name. */
  extensions: string[];
}

/** Monthly price per paid access level, in the organization's billing currency. */
export interface Prices {
  basic: number;
  basicTest: number;
  currency: string;
}

/** Microsoft's public list prices in US dollars; admins can change them on the page. */
export const DEFAULT_PRICES: Prices = { basic: 6, basicTest: 52, currency: "USD" };

export const IDLE_CHOICES = [30, 60, 90] as const;

export type Usage = "active" | "idle" | "never" | "new";

export interface MemberRow extends Member {
  usage: Usage;
  /** Whole days since the last sign-in, or since the invitation when never. */
  daysIdle?: number;
  monthlyCost: number;
  /** What changing this person to Stakeholder would save each month, when they are idle or never signed in. */
  saving: number;
}

export interface LicenceSummary {
  rows: MemberRow[];
  idleDays: number;
  paid: number;
  idle: number;
  never: number;
  groupRuled: number;
  monthlyCost: number;
  monthlySaving: number;
  yearlySaving: number;
  byLevel: { level: LicenceLevel; label: string; people: number; idle: number; monthlyCost: number }[];
}

/** Azure DevOps writes 0001-01-01 for someone who never signed in. */
function realDate(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).getUTCFullYear() > 1900 ? new Date(time).toISOString() : undefined;
}

interface RawEntitlement {
  id?: string;
  user?: { displayName?: string; principalName?: string; mailAddress?: string; subjectKind?: string };
  accessLevel?: {
    licensingSource?: string;
    accountLicenseType?: string;
    msdnLicenseType?: string;
    licenseDisplayName?: string;
    status?: string;
    assignmentSource?: string;
  };
  lastAccessedDate?: string;
  dateCreated?: string;
  extensions?: { id?: string; name?: string; source?: string }[];
}

export function levelOf(access: RawEntitlement["accessLevel"]): LicenceLevel {
  const source = String(access?.licensingSource || "").toLowerCase();
  const type = String(access?.accountLicenseType || "").toLowerCase();
  const label = String(access?.licenseDisplayName || "").toLowerCase();
  if (source === "msdn") return "visualStudio";
  if (label.includes("github")) return "github";
  if (type === "stakeholder") return "stakeholder";
  if (type === "advanced") return "basicTest";
  if (type === "express") return "basic";
  return "other";
}

/** One user entitlement from Azure DevOps → a member, or undefined for a service principal or a group. */
export function memberOf(raw: RawEntitlement): Member | undefined {
  const kind = String(raw.user?.subjectKind || "user").toLowerCase();
  if (!raw.id || kind !== "user") return undefined;
  const level = levelOf(raw.accessLevel);
  return {
    id: raw.id,
    name: String(raw.user?.displayName || raw.user?.principalName || raw.id),
    email: String(raw.user?.mailAddress || raw.user?.principalName || ""),
    level,
    levelLabel: String(raw.accessLevel?.licenseDisplayName || level),
    groupRule: String(raw.accessLevel?.assignmentSource || "").toLowerCase() === "grouprule",
    pending: String(raw.accessLevel?.status || "").toLowerCase() === "pending",
    lastAccess: realDate(raw.lastAccessedDate),
    created: realDate(raw.dateCreated),
    // Only extensions someone pays for per person; ones that come with a subscription cost nothing extra.
    extensions: (raw.extensions || [])
      .filter((extension) => String(extension.source || "").toLowerCase() !== "msdn")
      .map((extension) => String(extension.name || extension.id || ""))
      .filter(Boolean),
  };
}

export function monthlyCostOf(level: LicenceLevel, prices: Prices): number {
  return level === "basic" ? prices.basic : level === "basicTest" ? prices.basicTest : 0;
}

const DAY = 24 * 3600_000;

export function usageOf(member: Member, idleDays: number, now: number): { usage: Usage; daysIdle?: number } {
  if (member.lastAccess) {
    const days = Math.floor((now - Date.parse(member.lastAccess)) / DAY);
    return { usage: days >= idleDays ? "idle" : "active", daysIdle: Math.max(0, days) };
  }
  // Never signed in: only worth raising once they have had the same grace period as everyone else.
  if (!member.created) return { usage: "never" };
  const days = Math.floor((now - Date.parse(member.created)) / DAY);
  return { usage: days >= idleDays ? "never" : "new", daysIdle: Math.max(0, days) };
}

/** Paid access levels a person no longer uses: the money it would save each month to move them to Stakeholder. */
export function summarize(members: readonly Member[], options: { idleDays: number; prices: Prices; now: number }): LicenceSummary {
  const { idleDays, prices, now } = options;
  const rows: MemberRow[] = members.map((member) => {
    const { usage, daysIdle } = usageOf(member, idleDays, now);
    const monthlyCost = monthlyCostOf(member.level, prices);
    const unused = usage === "idle" || usage === "never";
    return { ...member, usage, ...(daysIdle !== undefined ? { daysIdle } : {}), monthlyCost, saving: unused ? monthlyCost : 0 };
  });
  // Unused paid licences first, the most expensive and longest idle at the top, then everyone else by name.
  rows.sort(
    (a, b) =>
      Number(b.saving > 0) - Number(a.saving > 0) ||
      b.saving - a.saving ||
      (b.daysIdle ?? Infinity) - (a.daysIdle ?? Infinity) ||
      a.name.localeCompare(b.name),
  );
  const levels = new Map<LicenceLevel, LicenceSummary["byLevel"][number]>();
  for (const row of rows) {
    const entry = levels.get(row.level) || { level: row.level, label: row.levelLabel, people: 0, idle: 0, monthlyCost: 0 };
    entry.people += 1;
    if (row.usage === "idle" || row.usage === "never") entry.idle += 1;
    entry.monthlyCost += row.monthlyCost;
    levels.set(row.level, entry);
  }
  const paidRows = rows.filter((row) => row.monthlyCost > 0);
  const monthlySaving = rows.reduce((sum, row) => sum + row.saving, 0);
  return {
    rows,
    idleDays,
    paid: paidRows.length,
    idle: paidRows.filter((row) => row.usage === "idle").length,
    never: paidRows.filter((row) => row.usage === "never").length,
    groupRuled: rows.filter((row) => row.saving > 0 && row.groupRule).length,
    monthlyCost: paidRows.reduce((sum, row) => sum + row.monthlyCost, 0),
    monthlySaving,
    yearlySaving: monthlySaving * 12,
    byLevel: [...levels.values()].sort((a, b) => b.monthlyCost - a.monthlyCost || b.people - a.people),
  };
}

export function formatMoney(value: number, currency: string, language = "en"): string {
  try {
    return new Intl.NumberFormat(language, { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${Math.round(value)} ${currency}`;
  }
}

/** Rows for a CSV file: every person, with the reason they are listed. */
export function licenceCsv(summary: LicenceSummary): (string | number | undefined)[][] {
  return [
    ["Name", "Email", "Access level", "Last sign-in", "Days idle", "Usage", "Assigned by group rule", "Monthly cost", "Monthly saving"],
    ...summary.rows.map((row) => [
      row.name,
      row.email,
      row.levelLabel,
      row.lastAccess?.slice(0, 10) || "never",
      row.daysIdle,
      row.usage,
      row.groupRule ? "yes" : "no",
      row.monthlyCost,
      row.saving,
    ]),
  ];
}
