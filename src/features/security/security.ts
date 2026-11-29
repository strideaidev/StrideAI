// Everything here is pure so it can be tested without Azure DevOps.
import { safeHref } from "../../lib/safeUrl";

export type Severity = "critical" | "high" | "medium" | "low";
export type AlertKind = "dependency" | "secret" | "code";
export type AlertState = "open" | "fixed" | "dismissed";
export type SecurityVerdict = "clear" | "attention" | "critical";

export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];
export const ALERT_KINDS: AlertKind[] = ["dependency", "secret", "code"];
const RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export interface SecurityAlert {
  /** The Advanced Security alert id, or "f-" and a hash of a SARIF result's fingerprint. */
  key: string;
  repo: string;
  kind: AlertKind;
  severity: Severity;
  state: AlertState;
  title: string;
  rule?: string;
  cve?: string;
  pkg?: string;
  file?: string;
  line?: number;
  firstSeen?: string;
  fixedAt?: string;
  url?: string;
  source: "advsec" | "pipeline";
}

type Obj = Record<string, unknown>;
const obj = (value: unknown): Obj => (value && typeof value === "object" && !Array.isArray(value) ? (value as Obj) : {});
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown, max = 300): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
const positive = (value: unknown): number | undefined => {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
};
const isoOf = (value: unknown): string | undefined => {
  if (typeof value !== "string" || !value) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) && time > 0 ? new Date(time).toISOString() : undefined;
};
const ADVISORY = /\b(CVE-\d{4}-\d{4,}|GHSA(?:-[0-9a-z]{4}){3})\b/i;

export function severityOf(value: unknown): Severity {
  switch (String(value || "").toLowerCase()) {
    case "critical":
      return "critical";
    case "high":
    case "error":
      return "high";
    case "medium":
    case "moderate":
    case "warning":
      return "medium";
    default:
      return "low";
  }
}

/** CVSS-style security-severity score (0-10) to a level, as GitHub code scanning does. */
export function severityFromScore(score: number): Severity | undefined {
  if (!Number.isFinite(score) || score <= 0) return undefined;
  return score >= 9 ? "critical" : score >= 7 ? "high" : score >= 4 ? "medium" : "low";
}

function advisoryIn(...values: unknown[]): string | undefined {
  const match = ADVISORY.exec(values.map((value) => (typeof value === "string" ? value : JSON.stringify(value ?? ""))).join(" "));
  if (!match) return undefined;
  return /^cve/i.test(match[1]) ? match[1].toUpperCase() : match[1];
}

export function normalizeAdvancedSecurityAlert(raw: unknown, repo: string, alertUrl?: (id: number) => string): SecurityAlert | undefined {
  const alert = obj(raw);
  const id = positive(alert.alertId);
  if (!id) return undefined;
  const type = str(alert.alertType).toLowerCase();
  const kind: AlertKind = type === "secret" ? "secret" : type === "dependency" || type === "malware" ? "dependency" : "code";
  const state = str(alert.state).toLowerCase();
  const rule = obj(arr(obj(arr(alert.tools)[0]).rules)[0]);
  const physical = obj(arr(alert.physicalLocations)[0]);
  const logical = arr(alert.logicalLocations).map(obj);
  const vulnerable = logical.find((location) => /vulnerable/i.test(str(location.kind))) || logical[0];
  return {
    key: String(id),
    repo,
    kind,
    severity: type === "malware" ? "critical" : severityOf(alert.severity),
    state: state === "fixed" ? "fixed" : state === "dismissed" || state === "autodismissed" ? "dismissed" : "open",
    title: str(alert.title, 200) || str(rule.friendlyName, 200) || `Alert ${id}`,
    rule: str(rule.friendlyName, 120) || str(rule.opaqueId, 120) || undefined,
    cve: advisoryIn(rule.additionalProperties, alert.title),
    pkg: kind === "dependency" ? str(vulnerable?.fullyQualifiedName, 160) || undefined : undefined,
    file: str(physical.filePath, 300) || undefined,
    line: positive(obj(physical.region).lineStart),
    firstSeen: isoOf(alert.firstSeenDate) || isoOf(alert.introducedDate),
    fixedAt: isoOf(alert.fixedDate),
    url: alertUrl?.(id),
    source: "advsec",
  };
}

/** A short, stable hash for SARIF results without an alert id. */
export function shortHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function sarifPath(uri: string): string {
  let path = uri.replace(/^file:\/+/i, "/");
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the raw path.
  }
  return path.slice(0, 300);
}

/** Results of a SARIF 2.1 log (from Microsoft Security DevOps, CodeQL, or another scanner), as alerts. */
export function parseSarif(input: unknown, repo: string, max = 5000): SecurityAlert[] {
  const out: SecurityAlert[] = [];
  for (const run of arr(obj(input).runs).map(obj)) {
    const driver = obj(obj(run.tool).driver);
    const rules = arr(driver.rules).map(obj);
    const byId = new Map(rules.map((rule) => [str(rule.id), rule]));
    for (const result of arr(run.results).map(obj)) {
      if (out.length >= max) return out;
      const ruleId = str(result.ruleId, 160) || str(obj(result.rule).id, 160);
      const index = Number(result.ruleIndex);
      const rule: Obj = byId.get(ruleId) || (Number.isInteger(index) ? rules[index] : undefined) || {};
      const properties = obj(rule.properties);
      const tags = arr(properties.tags).map((tag) => String(tag).toLowerCase());
      const score = Number(properties["security-severity"] ?? obj(result.properties)["security-severity"]);
      const level = str(result.level) || str(obj(rule.defaultConfiguration).level) || "warning";
      const location = obj(obj(arr(result.locations)[0]).physicalLocation);
      const file = str(obj(location.artifactLocation).uri, 600);
      const line = positive(obj(location.region).startLine);
      const message = str(obj(result.message).text, 600).split(/\r?\n/)[0];
      const name = str(obj(rule.shortDescription).text, 200) || str(rule.name, 200) || ruleId;
      const cve = advisoryIn(ruleId, name, message);
      const kind: AlertKind =
        tags.includes("secret") || /secret|credential|password/i.test(`${ruleId} ${name}`)
          ? "secret"
          : cve || tags.some((tag) => /dependenc|package|vulnerab|sca/.test(tag))
            ? "dependency"
            : "code";
      const fingerprint =
        Object.values(obj(result.partialFingerprints)).find((value) => typeof value === "string") ||
        Object.values(obj(result.fingerprints)).find((value) => typeof value === "string") ||
        `${ruleId}|${file}|${line ?? ""}|${message}`;
      out.push({
        key: `f-${shortHash(`${repo}|${String(fingerprint)}`)}`,
        repo,
        kind,
        severity: severityFromScore(score) ?? severityOf(level),
        state: str(result.baselineState) === "absent" ? "fixed" : arr(result.suppressions).length ? "dismissed" : "open",
        title: (message || name || ruleId || "Finding").slice(0, 200),
        rule: ruleId || undefined,
        cve,
        file: file ? sarifPath(file) : undefined,
        line,
        source: "pipeline",
      });
    }
  }
  return out;
}

/** The file in the StrideAISecurity artifact of the StrideAI checks task; the chat's radar reads it. */
export const ALERTS_FILE = "strideai-alerts.json";
export const ALERTS_ARTIFACT = "StrideAISecurity";
const STATES: AlertState[] = ["open", "fixed", "dismissed"];

export function alertsDocument(alerts: SecurityAlert[]): string {
  return JSON.stringify({
    kind: "strideai-alerts",
    version: 1,
    alerts: alerts.map((alert) => ({ ...alert, title: maskSecrets(alert.title) })),
  });
}

/** Alerts from an alerts file, cleaned field by field: anyone who can run a pipeline can publish one. */
export function readAlertsDocument(input: unknown, max = 5000): SecurityAlert[] {
  const doc = obj(input);
  if (doc.kind !== "strideai-alerts") return [];
  const out: SecurityAlert[] = [];
  for (const raw of arr(doc.alerts).slice(0, max).map(obj)) {
    const key = str(raw.key, 80);
    const repo = str(raw.repo, 120);
    const kind = ALERT_KINDS.find((value) => value === raw.kind);
    const severity = SEVERITIES.find((value) => value === raw.severity);
    const state = STATES.find((value) => value === raw.state);
    const title = str(raw.title, 200);
    if (!/^[\w.:-]+$/.test(key) || !repo || !kind || !severity || !state || !title) continue;
    out.push({
      key,
      repo,
      kind,
      severity,
      state,
      title: maskSecrets(title),
      rule: str(raw.rule, 120) || undefined,
      cve: advisoryIn(str(raw.cve, 60)),
      pkg: str(raw.pkg, 160) || undefined,
      file: str(raw.file, 300) || undefined,
      line: positive(raw.line),
      firstSeen: isoOf(raw.firstSeen),
      fixedAt: isoOf(raw.fixedAt),
      url: safeHref(raw.url),
      source: raw.source === "advsec" ? "advsec" : "pipeline",
    });
  }
  return out;
}

const dayOf = (iso?: string) => (iso ? iso.slice(0, 10) : "");
function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function bySeverity(a: SecurityAlert, b: SecurityAlert): number {
  return (
    RANK[a.severity] - RANK[b.severity] ||
    dayOf(a.firstSeen).localeCompare(dayOf(b.firstSeen)) ||
    a.repo.localeCompare(b.repo) ||
    a.key.localeCompare(b.key)
  );
}

export interface SecuritySummary {
  verdict: SecurityVerdict;
  open: number;
  bySeverity: Record<Severity, number>;
  byKind: Record<AlertKind, number>;
  byRepo: { repo: string; critical: number; high: number; medium: number; low: number; total: number }[];
  top: (SecurityAlert & { ageDays?: number })[];
  packages: { pkg: string; count: number; severity: Severity }[];
  trend?: { end: string; open: number; opened: number; fixed: number }[];
  openedLast30: number;
  fixedLast30: number;
  meanDaysToFix?: number;
  oldestCriticalDays?: number;
}

export function verdictOf(counts: Record<Severity, number>, secrets = 0): SecurityVerdict {
  if (counts.critical > 0) return "critical";
  return counts.high > 0 || secrets > 0 ? "attention" : "clear";
}

/** Counts, a weekly trend, and the alerts to fix first. `today` is YYYY-MM-DD. */
export function summarizeAlerts(alerts: SecurityAlert[], today: string, options: { top?: number; weeks?: number } = {}): SecuritySummary {
  const open = alerts.filter((alert) => alert.state === "open").sort(bySeverity);
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  const kinds: Record<AlertKind, number> = { dependency: 0, secret: 0, code: 0 };
  const repos = new Map<string, SecuritySummary["byRepo"][number]>();
  const packages = new Map<string, { pkg: string; count: number; severity: Severity }>();
  for (const alert of open) {
    counts[alert.severity]++;
    kinds[alert.kind]++;
    const repo = repos.get(alert.repo) || { repo: alert.repo, critical: 0, high: 0, medium: 0, low: 0, total: 0 };
    repo[alert.severity]++;
    repo.total++;
    repos.set(alert.repo, repo);
    if (alert.kind === "dependency" && alert.pkg) {
      const entry = packages.get(alert.pkg) || { pkg: alert.pkg, count: 0, severity: alert.severity };
      entry.count++;
      if (RANK[alert.severity] < RANK[entry.severity]) entry.severity = alert.severity;
      packages.set(alert.pkg, entry);
    }
  }
  const dated = alerts.filter((alert) => alert.firstSeen && alert.state !== "dismissed");
  let trend: SecuritySummary["trend"];
  const weeks = Math.max(2, Math.min(options.weeks ?? 8, 26));
  if (dated.length) {
    trend = [];
    for (let week = weeks - 1; week >= 0; week--) {
      const end = addDays(today, -7 * week);
      const start = addDays(end, -7);
      const fixedBy = (alert: SecurityAlert) => alert.state === "fixed" && (!alert.fixedAt || dayOf(alert.fixedAt) <= end);
      trend.push({
        end,
        open: dated.filter((alert) => dayOf(alert.firstSeen) <= end && !fixedBy(alert)).length,
        opened: dated.filter((alert) => dayOf(alert.firstSeen) > start && dayOf(alert.firstSeen) <= end).length,
        fixed: dated.filter((alert) => alert.fixedAt && dayOf(alert.fixedAt) > start && dayOf(alert.fixedAt) <= end).length,
      });
    }
  }
  const since30 = addDays(today, -30);
  const since90 = addDays(today, -90);
  const fixTimes = alerts
    .filter((alert) => alert.state === "fixed" && alert.firstSeen && alert.fixedAt && dayOf(alert.fixedAt) > since90)
    .map((alert) => Math.max(0, daysBetween(dayOf(alert.firstSeen), dayOf(alert.fixedAt))));
  const severe = open.filter((alert) => (alert.severity === "critical" || alert.severity === "high") && alert.firstSeen);
  const age = (alert: SecurityAlert) => (alert.firstSeen ? Math.max(0, daysBetween(dayOf(alert.firstSeen), today)) : undefined);
  return {
    verdict: verdictOf(counts, kinds.secret),
    open: open.length,
    bySeverity: counts,
    byKind: kinds,
    byRepo: [...repos.values()]
      .sort((a, b) => b.critical - a.critical || b.high - a.high || b.total - a.total || a.repo.localeCompare(b.repo))
      .slice(0, 15),
    top: open.slice(0, Math.max(1, Math.min(options.top ?? 15, 50))).map((alert) => ({ ...alert, ageDays: age(alert) })),
    packages: [...packages.values()]
      .sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.count - a.count || a.pkg.localeCompare(b.pkg))
      .slice(0, 8),
    trend,
    openedLast30: alerts.filter((alert) => alert.firstSeen && dayOf(alert.firstSeen) > since30).length,
    fixedLast30: alerts.filter((alert) => alert.state === "fixed" && alert.fixedAt && dayOf(alert.fixedAt) > since30).length,
    meanDaysToFix: fixTimes.length ? Math.round((fixTimes.reduce((a, b) => a + b, 0) / fixTimes.length) * 10) / 10 : undefined,
    oldestCriticalDays: severe.length ? Math.max(...severe.map((alert) => age(alert) ?? 0)) : undefined,
  };
}

export interface AddedLine {
  line: number;
  text: string;
}

/** Lines of the new text that weren't in the old one (as a multiset), with their new line numbers. */
export function addedLines(oldText: string, newText: string): AddedLine[] {
  const counts = new Map<string, number>();
  for (const line of oldText ? oldText.split(/\r?\n/) : []) counts.set(line, (counts.get(line) || 0) + 1);
  const out: AddedLine[] = [];
  (newText ? newText.split(/\r?\n/) : []).forEach((text, index) => {
    const left = counts.get(text) || 0;
    if (left > 0) counts.set(text, left - 1);
    else out.push({ line: index + 1, text });
  });
  return out;
}

interface ScanRule {
  id: string;
  kind: "secret" | "risk";
  severity: Severity;
  label: string;
  pattern: RegExp;
  /** Group of the pattern that holds the secret, for masking; the whole match when absent. */
  group?: number;
  files?: RegExp;
  check?: (match: RegExpExecArray, line: string) => boolean;
}

const CODE_FILES = /\.(?:[cm]?[jt]sx?|py|php|rb|java|kt|cs|go|rs|swift|scala|vue|svelte|html?|cshtml|razor|aspx|sh|ps1|psm1)$/i;
const SCRIPT_FILES = /\.(?:[cm]?[jt]sx?|vue|svelte|html?|cshtml|razor)$/i;
const PLACEHOLDER =
  /^(?:\$\{?|\{\{|<|%|\$\(|process\.env|os\.environ|env\(|changeme|change[-_]?me|password|passw0rd|secret|token|xxx+|\*+|\.\.\.|your|example|dummy|sample|placeholder|test|fake|todo|replace|none|null|undefined|redacted)/i;

function looksSecret(value: string): boolean {
  if (value.length < 8 || PLACEHOLDER.test(value)) return false;
  // Keys and passwords are printable ASCII; translated labels such as "API-Schlüssel" are not.
  if (!/^[\x21-\x7e]+$/.test(value)) return false;
  if (new Set(value).size < 6) return false;
  return /[A-Za-z]/.test(value) && /[\d!@#$%^&*_+=\-/.]/.test(value);
}

const SCAN_RULES: ScanRule[] = [
  { id: "privateKey", kind: "secret", severity: "critical", label: "Private key", pattern: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/ },
  { id: "awsKey", kind: "secret", severity: "critical", label: "AWS access key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  {
    id: "githubToken",
    kind: "secret",
    severity: "critical",
    label: "GitHub token",
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/,
  },
  {
    id: "azureStorageKey",
    kind: "secret",
    severity: "critical",
    label: "Azure Storage account key",
    pattern: /AccountKey=([A-Za-z0-9+/]{40,}={0,2})/,
    group: 1,
  },
  {
    id: "azureSas",
    kind: "secret",
    severity: "high",
    label: "Azure shared access signature",
    pattern: /\bsv=\d{4}-\d{2}-\d{2}&[^\s"'`]*?\bsig=([A-Za-z0-9%+/=]{20,})/,
    group: 1,
  },
  { id: "slackToken", kind: "secret", severity: "high", label: "Slack token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  { id: "googleKey", kind: "secret", severity: "high", label: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  {
    id: "aiKey",
    kind: "secret",
    severity: "high",
    label: "AI provider API key",
    pattern: /\bsk-(?:proj-|ant-(?:api\d+-)?)?[A-Za-z0-9_-]{20,}/,
    check: (match) => (match[0].match(/\d/g) || []).length >= 3 && /[A-Z]/.test(match[0]) && /[a-z]/.test(match[0]),
  },
  {
    id: "jwt",
    kind: "secret",
    severity: "medium",
    label: "JSON Web Token",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  },
  {
    id: "connectionPassword",
    kind: "secret",
    severity: "high",
    label: "Password in a connection string",
    pattern: /\b(?:Password|Pwd)\s*=\s*([^;"'`\s]{6,})/i,
    group: 1,
    check: (match) => looksSecret(match[1]),
  },
  {
    id: "hardcodedSecret",
    kind: "secret",
    severity: "high",
    label: "Hard-coded password or key",
    pattern:
      /\b[\w.-]*(?:password|passwd|pwd|secret|api[_-]?key|apikey|access[_-]?key|client[_-]?secret|auth[_-]?token|private[_-]?key)[\w.-]*["']?\s*[:=]\s*["'`]([^"'`\s]{8,})["'`]/i,
    group: 1,
    check: (match) => looksSecret(match[1]),
  },
  {
    id: "sqlConcat",
    kind: "risk",
    severity: "high",
    label: "SQL built from strings (SQL injection risk)",
    files: CODE_FILES,
    pattern: /\b(?:SELECT\b[^;]*\bFROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/i,
    check: (_match, line) =>
      /["'`]\s*\+\s*[\w$(]|[\w)\]]\s*\+\s*["'`]|\$\{|\$"|\bf["']|\.format\(|["']\s*%\s*[\w(]|String\.Format\(/.test(line),
  },
  {
    id: "tlsOff",
    kind: "risk",
    severity: "high",
    label: "TLS certificate checks turned off",
    pattern:
      /rejectUnauthorized\s*:\s*false|\bverify\s*=\s*False\b|InsecureSkipVerify\s*:\s*true|ServerCertificate(?:Custom)?ValidationCallback\s*=.*=>\s*true|NODE_TLS_REJECT_UNAUTHORIZED["']?\s*[=:]\s*["']?0|CURLOPT_SSL_VERIFYPEER\s*,\s*(?:false|0)\b/,
  },
  {
    id: "evalUse",
    kind: "risk",
    severity: "medium",
    label: "Code run from a string (eval)",
    files: CODE_FILES,
    pattern: /(?:^|[^\w.$])(?:eval|new\s+Function)\s*\(/,
  },
  {
    id: "unsafeHtml",
    kind: "risk",
    severity: "medium",
    label: "HTML inserted from code (XSS risk)",
    files: SCRIPT_FILES,
    pattern: /\.(?:innerHTML|outerHTML)\s*\+?=(?!=)|dangerouslySetInnerHTML|document\.write\s*\(|\bv-html\s*=|\[innerHTML\]\s*=/,
  },
  {
    id: "shellCommand",
    kind: "risk",
    severity: "medium",
    label: "Shell command built at run time",
    files: CODE_FILES,
    pattern:
      /\b(?:exec|execSync|spawnSync|spawn)\s*\(\s*(?:`[^`]*\$\{|["'][^"']*["']\s*\+)|subprocess\.\w+\([^)]*shell\s*=\s*True|\bos\.system\s*\(|Runtime\.getRuntime\(\)\.exec\s*\(/,
  },
  {
    id: "weakHash",
    kind: "risk",
    severity: "low",
    label: "Weak hash (MD5 or SHA-1)",
    files: CODE_FILES,
    pattern:
      /createHash\(\s*["'](?:md5|sha1)["']|\bhashlib\.(?:md5|sha1)\s*\(|\b(?:MD5|SHA1)\.Create\s*\(|MessageDigest\.getInstance\(\s*"(?:MD5|SHA-?1)"|\bnew\s+(?:MD5|SHA1)CryptoServiceProvider\b/,
  },
  {
    id: "corsAny",
    kind: "risk",
    severity: "low",
    label: "CORS open to every site",
    pattern: /Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*["']|\.AllowAnyOrigin\s*\(|\borigin\s*:\s*["']\*["']/,
  },
  {
    id: "plainHttp",
    kind: "risk",
    severity: "low",
    label: "Plain HTTP link",
    files: CODE_FILES,
    pattern:
      /["'`]http:\/\/(?!localhost\b|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|schemas\.|www\.w3\.org|json-schema\.org|example\.(?:com|org|net)|tempuri\.org|xmlns)[^"'`\s]+/i,
  },
];

const SECRET_RULES = SCAN_RULES.filter((rule) => rule.kind === "secret");

/** The secret rules of the code scan, for hiding secrets elsewhere, such as before text reaches a model. */
export function secretScanRules(): {
  id: string;
  label: string;
  pattern: RegExp;
  group?: number;
  check?: (match: RegExpExecArray) => boolean;
}[] {
  return SECRET_RULES.map((rule) => ({
    id: rule.id,
    label: rule.label,
    pattern: rule.pattern,
    group: rule.group,
    check: rule.check && ((match: RegExpExecArray) => rule.check!(match, match.input || "")),
  }));
}
const LOCKFILE =
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|packages\.lock\.json|composer\.lock|Gemfile\.lock|poetry\.lock|Cargo\.lock|go\.sum|[^/]+\.lock)$/i;
const NOT_SCANNED =
  /\.(?:min\.js|min\.css|map|svg|png|jpe?g|gif|ico|webp|bmp|pdf|zip|gz|tgz|7z|rar|jar|dll|exe|so|dylib|woff2?|ttf|eot|otf|mp[34]|mov|avi|snap)$/i;
const TEST_PATH = /(?:^|\/)(?:tests?|__tests__|spec|specs|fixtures?|__mocks__|testdata)\/|\.(?:test|spec)\.[a-z]+$/i;
const DOC_PATH = /\.(?:md|markdown|txt|rst|adoc)$/i;

export function scannablePath(path: string): boolean {
  return !LOCKFILE.test(path) && !NOT_SCANNED.test(path);
}

/** Hides a secret, keeping its first four characters and its length. */
export function maskValue(value: string): string {
  return `${value.slice(0, 4)}…(${value.length})`;
}

/** Masks every secret the scan rules recognize in a line, so findings never repeat a secret. */
export function maskSecrets(text: string): string {
  let out = text;
  for (const rule of SECRET_RULES) {
    const global = new RegExp(rule.pattern.source, rule.pattern.flags.includes("g") ? rule.pattern.flags : `${rule.pattern.flags}g`);
    out = out.replace(global, (...parts: unknown[]) => {
      const match = parts.slice(0, -2).map((part) => (typeof part === "string" ? part : "")) as unknown as RegExpExecArray;
      const whole = String(parts[0]);
      if (rule.check && !rule.check(match, text)) return whole;
      const secret = rule.group ? String(parts[rule.group] || "") : whole;
      return secret ? whole.replace(secret, maskValue(secret)) : whole;
    });
  }
  return out;
}

export interface ScanFinding {
  path: string;
  line: number;
  rule: string;
  label: string;
  kind: "secret" | "risk";
  severity: Severity;
  snippet: string;
}

/** Secrets and risky patterns in the added lines of one file. Secrets in the snippet are masked. */
export function scanAddedLines(path: string, lines: AddedLine[], maxPerFile = 20): ScanFinding[] {
  const findings: ScanFinding[] = [];
  const isTest = TEST_PATH.test(path);
  const isDoc = DOC_PATH.test(path);
  for (const { line, text } of lines) {
    const scanned = text.length > 2000 ? text.slice(0, 2000) : text;
    for (const rule of SCAN_RULES) {
      if (rule.kind === "risk" && (isTest || isDoc)) continue;
      if (rule.files && !rule.files.test(path)) continue;
      const match = rule.pattern.exec(scanned);
      if (!match || (rule.check && !rule.check(match, scanned))) continue;
      findings.push({
        path,
        line,
        rule: rule.id,
        label: rule.label,
        kind: rule.kind,
        severity: rule.severity,
        snippet: maskSecrets(scanned.trim()).slice(0, 180),
      });
      if (findings.length >= maxPerFile) return findings;
      if (rule.kind === "secret") break;
    }
  }
  return findings;
}

export interface NewDependency {
  file: string;
  name: string;
  version: string;
}

const NOT_DEPENDENCIES = new Set([
  "version",
  "name",
  "node",
  "npm",
  "yarn",
  "pnpm",
  "description",
  "main",
  "license",
  "type",
  "module",
  "types",
]);

/** Packages the added lines bring in, from package.json, .csproj and props files, requirements files, and go.mod. */
export function newDependencies(path: string, lines: AddedLine[]): NewDependency[] {
  const file = path.split("/").pop() || path;
  const out: NewDependency[] = [];
  for (const { text } of lines) {
    let match: RegExpExecArray | null = null;
    if (/^package\.json$/i.test(file)) {
      match = /^\s*"(@?[\w.-]+(?:\/[\w.-]+)?)"\s*:\s*"((?:[\^~<>=]*\s*)?\d[^"]*|latest|\*|next)"/.exec(text);
      if (match && NOT_DEPENDENCIES.has(match[1])) match = null;
    } else if (/\.(?:csproj|fsproj|vbproj|props|targets)$/i.test(file)) {
      match = /<Package(?:Reference|Version)\s+Include="([^"]+)"(?:\s+Version="([^"]*)")?/i.exec(text);
    } else if (/^requirements[\w.-]*\.txt$/i.test(file)) {
      match =
        /^\s*([A-Za-z0-9][\w.-]*)\s*(?:\[[^\]]*\])?\s*(?:===?|~=|>=|<=)\s*([\w.*+-]+)/.exec(text) || /^\s*([A-Za-z][\w.-]*)\s*$/.exec(text);
    } else if (file === "go.mod") {
      match = /^\s*(?:require\s+)?([a-z0-9.-]+\.[a-z]{2,}\/[\w./-]+)\s+(v[\w.+-]+)/i.exec(text);
    }
    if (match) out.push({ file: path, name: match[1].slice(0, 120), version: (match[2] || "").slice(0, 60) });
    if (out.length >= 30) break;
  }
  return out;
}

/** True for versions that float: *, latest, ranges without an upper bound, or none. */
export function floatingVersion(version: string): boolean {
  return !version || /^(?:\*|latest|next|x)$/i.test(version.trim()) || /^>=?\s*\d/.test(version.trim());
}

export interface SecurityBugDraft {
  repo: string;
  key: string;
  title: string;
  severity: Severity;
  kind: AlertKind;
  pkg?: string;
  cve?: string;
  file?: string;
  line?: number;
  fix?: string;
}

export const SECURITY_TAG = "StrideAI security";
export const MAX_SECURITY_BUGS = 25;
export const SEVERITY_VALUES: Record<Severity, string> = {
  critical: "1 - Critical",
  high: "2 - High",
  medium: "3 - Medium",
  low: "4 - Low",
};
const KEY = /^(?:\d{1,12}|f-[0-9a-f]{8})$/;

/** Markdown-free text, so values from scanners can't add links or formatting to a work item. */
const plain = (value: unknown, max: number) =>
  str(value, max)
    .replace(/[[\]*`<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The marker that ties a bug to its alert, used to skip alerts that already have one. */
export function bugMarker(repo: string, key: string): string {
  return `(${repo} ${key.startsWith("f-") ? `finding ${key.slice(2)}` : `alert ${key}`})`;
}

export function bugTitle(draft: SecurityBugDraft): string {
  const marker = ` ${bugMarker(draft.repo, draft.key)}`;
  const room = 255 - "Security: ".length - marker.length;
  const title = draft.title.length > room ? `${draft.title.slice(0, Math.max(10, room - 1))}…` : draft.title;
  return `Security: ${title}${marker}`;
}

/** The validated list of bugs create_security_bugs would make; throws when the arguments can't be used. */
export function readSecurityBugs(args: Record<string, unknown>): SecurityBugDraft[] {
  const list = arr(args.alerts);
  if (!list.length) throw new Error("alerts must list at least one alert from get_security_overview.");
  if (list.length > MAX_SECURITY_BUGS) throw new Error(`Up to ${MAX_SECURITY_BUGS} bugs at a time.`);
  const seen = new Set<string>();
  const drafts: SecurityBugDraft[] = [];
  for (const raw of list.map(obj)) {
    const repo = plain(raw.repository ?? raw.repo, 120);
    const key = str(raw.key ?? raw.alertId, 20).toLowerCase();
    const title = plain(raw.title, 200);
    if (!repo || !KEY.test(key) || !title) throw new Error("Each alert needs repository, key (from get_security_overview), and title.");
    const id = `${repo.toLowerCase()}|${key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const severity = SEVERITIES.includes(String(raw.severity) as Severity) ? (String(raw.severity) as Severity) : "medium";
    const kind = ALERT_KINDS.includes(String(raw.kind) as AlertKind) ? (String(raw.kind) as AlertKind) : "code";
    drafts.push({
      repo,
      key,
      title,
      severity,
      kind,
      pkg: plain(raw.package ?? raw.pkg, 160) || undefined,
      cve: advisoryIn(raw.cve),
      file: plain(raw.file, 300) || undefined,
      line: positive(raw.line),
      fix: plain(raw.fix, 600) || undefined,
    });
  }
  return drafts;
}

const KIND_NAMES: Record<AlertKind, string> = { dependency: "Vulnerable dependency", secret: "Exposed secret", code: "Code scanning" };
const SEVERITY_NAMES: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

/** The bug's description as Markdown; `alertUrl` is built by StrideAI, never taken from the model. */
export function bugDescription(draft: SecurityBugDraft, alertUrl?: string): string {
  const lines = [
    `**Severity:** ${SEVERITY_NAMES[draft.severity]}`,
    `**Type:** ${KIND_NAMES[draft.kind]}`,
    `**Repository:** ${draft.repo}`,
    draft.pkg ? `**Package:** ${draft.pkg}` : "",
    draft.cve ? `**Advisory:** ${draft.cve}` : "",
    draft.file ? `**Location:** ${draft.file}${draft.line ? `, line ${draft.line}` : ""}` : "",
    draft.fix ? `**Suggested fix:** ${draft.fix}` : "",
    alertUrl && /^https:\/\//.test(alertUrl) ? `[Open the alert](${alertUrl})` : "",
    "",
    draft.key.startsWith("f-")
      ? "Created by StrideAI from the pipeline's security scan results (SARIF)."
      : "Created by StrideAI from GitHub Advanced Security for Azure DevOps.",
  ];
  return lines.filter((line, index) => line || index === lines.length - 2).join("\n");
}
