// Built-in security scan for projects without GitHub Advanced Security: reads each repository's default branch with the
// pipeline's identity, finds vulnerable dependencies through the open OSV database, and scans source files for exposed
// secrets and risky patterns with the same rules as the pull request review. The result has the shape of Advanced
// Security alerts, so the security radar, the report, and the bugs work unchanged.
import { ado, AdoContext, projectApi, send, warn } from "./common";
import { newDependencies, scanAddedLines, SecurityAlert, Severity, shortHash } from "../../src/features/security/security";

export const OSV_URL = "https://api.osv.dev/v1";
const MAX_REPOS = 10;
const MAX_MANIFESTS = 40;
const MAX_SCAN_FILES = 300;
const MAX_FILE_BYTES = 200_000;
const MAX_DEPENDENCIES = 400;
const MAX_VULN_DETAILS = 80;

const SKIP_PATH =
  /(^|\/)(node_modules|bower_components|vendor|dist|build|out|bin|obj|target|\.git|\.idea|\.vs|coverage|__pycache__|packages|\.yarn)\//i;
const MANIFEST = /(^|\/)(package\.json|requirements[\w.-]*\.txt|go\.mod|[^/]+\.(?:csproj|fsproj|vbproj|props))$/i;
const TEXT_FILE =
  /\.(?:ts|tsx|js|jsx|mjs|cjs|cs|java|kt|py|rb|go|php|rs|swift|scala|json|ya?ml|xml|toml|ini|cfg|conf|env|properties|sh|ps1|psm1|bat|cmd|sql|tf|tfvars|bicep|dockerfile|gradle|txt|md)$|(^|\/)(dockerfile|\.env[\w.-]*)$/i;
const MINIFIED = /\.min\.(?:js|css)$|-lock\.json$|\.lock$|package-lock\.json$|yarn\.lock$/i;

interface GitItem {
  path: string;
  gitObjectType?: string;
  isFolder?: boolean;
  size?: number;
}

interface Dependency {
  ecosystem: "npm" | "PyPI" | "NuGet" | "Go";
  name: string;
  version: string;
  file: string;
}

interface OsvVuln {
  id: string;
  summary?: string;
  details?: string;
  aliases?: string[];
  modified?: string;
  published?: string;
  severity?: { type?: string; score?: string }[];
  database_specific?: { severity?: string };
  affected?: { package?: { name?: string; ecosystem?: string }; ranges?: { events?: { introduced?: string; fixed?: string }[] }[] }[];
}

/** The ecosystem OSV knows a manifest by. */
export function ecosystemOf(file: string): Dependency["ecosystem"] | undefined {
  const name = file.split("/").pop() || file;
  if (/^package\.json$/i.test(name)) return "npm";
  if (/^requirements[\w.-]*\.txt$/i.test(name)) return "PyPI";
  if (/\.(?:csproj|fsproj|vbproj|props)$/i.test(name)) return "NuGet";
  if (name === "go.mod") return "Go";
  return undefined;
}

/** A pinned version OSV can match: "^1.2.3" → "1.2.3", "v1.2.3" stays for Go, ranges and floats give nothing. */
export function pinnedVersion(ecosystem: Dependency["ecosystem"], raw: string): string | undefined {
  const text = raw.trim();
  if (!text || /^(?:\*|latest|next|x)$/i.test(text) || /\|\||\s-\s|^>=?\s*\d/.test(text)) return undefined;
  const match = /(v?\d+(?:\.\d+){0,3}(?:[-+][\w.]+)?)/.exec(text.replace(/^[\^~=\s]+/, ""));
  if (!match) return undefined;
  const version = match[1];
  return ecosystem === "Go" ? (version.startsWith("v") ? version : `v${version}`) : version.replace(/^v/, "");
}

/** Dependencies with pinned versions from a manifest's content. */
export function manifestDependencies(file: string, content: string): Dependency[] {
  const ecosystem = ecosystemOf(file);
  if (!ecosystem) return [];
  const seen = new Set<string>();
  const out: Dependency[] = [];
  // package.json is parsed as JSON (it may be on one line); the other manifests line by line like the review does.
  const found: { name: string; version: string }[] = [];
  if (ecosystem === "npm") {
    try {
      const parsed = JSON.parse(content) as Record<string, unknown>;
      for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
        const entries = parsed[section];
        if (entries && typeof entries === "object")
          for (const [name, version] of Object.entries(entries as Record<string, unknown>))
            if (typeof version === "string") found.push({ name, version });
      }
    } catch {
      // Not valid JSON; fall through to the line scan.
    }
  }
  if (!found.length) {
    const lines = content.split(/\r?\n/).map((text, index) => ({ line: index + 1, text }));
    found.push(...newDependencies(file, lines));
  }
  for (const entry of found) {
    const version = pinnedVersion(ecosystem, entry.version);
    const key = `${entry.name}@${version}`;
    if (!version || seen.has(key)) continue;
    seen.add(key);
    out.push({ ecosystem, name: entry.name.slice(0, 120), version, file });
    if (out.length >= 200) break;
  }
  return out;
}

/** Severity from what OSV knows: the database's own word, else the CVSS vector's impact, else medium. */
export function osvSeverity(vuln: OsvVuln): Severity {
  const word = (vuln.database_specific?.severity || "").toUpperCase();
  if (word === "CRITICAL") return "critical";
  if (word === "HIGH") return "high";
  if (word === "MODERATE" || word === "MEDIUM") return "medium";
  if (word === "LOW") return "low";
  const vector = (vuln.severity || []).map((entry) => entry.score || "").find((score) => /^CVSS:3/.test(score)) || "";
  if (vector) {
    // A rough read of the vector: network, no privileges, no interaction and high impact is critical; two of those is high.
    const easy = /\/AV:N\//.test(vector) && /\/PR:N\//.test(vector) && /\/UI:N\//.test(vector);
    const impacts = (vector.match(/\/(?:C|I|A):H/g) || []).length;
    if (easy && impacts >= 2) return "critical";
    if (easy || impacts >= 2) return "high";
    if (impacts === 1) return "medium";
    return "low";
  }
  return "medium";
}

/** The first version that fixes a vulnerability for this package, when OSV lists one. */
export function fixedVersion(vuln: OsvVuln, name: string): string | undefined {
  for (const affected of vuln.affected || []) {
    if (affected.package?.name && affected.package.name.toLowerCase() !== name.toLowerCase()) continue;
    for (const range of affected.ranges || []) for (const event of range.events || []) if (event.fixed) return event.fixed;
  }
  return undefined;
}

/** One alert per vulnerable dependency, stable across runs by repository, package, version, and vulnerability. */
export function dependencyAlert(repo: string, dependency: Dependency, vuln: OsvVuln): SecurityAlert {
  const cve = (vuln.aliases || []).find((alias) => /^CVE-/i.test(alias)) || (/^CVE-/i.test(vuln.id) ? vuln.id : undefined);
  const fixed = fixedVersion(vuln, dependency.name);
  const summary = (vuln.summary || vuln.details || "Known vulnerability").split("\n")[0].slice(0, 160);
  return {
    key: `f-${shortHash(`${repo}|${dependency.ecosystem}|${dependency.name}|${dependency.version}|${vuln.id}`)}`,
    repo,
    kind: "dependency",
    severity: osvSeverity(vuln),
    state: "open",
    title: `${dependency.name} ${dependency.version}: ${summary}${fixed ? ` (fixed in ${fixed})` : ""}`,
    rule: vuln.id,
    ...(cve ? { cve } : {}),
    pkg: `${dependency.name}@${dependency.version}`,
    file: dependency.file,
    ...(vuln.published ? { firstSeen: vuln.published } : {}),
    url: `https://osv.dev/vulnerability/${encodeURIComponent(vuln.id)}`,
    source: "pipeline",
  };
}

/** Alerts for secrets and risky patterns found in a file; keyed by rule and snippet, so a moved line stays one alert. */
export function fileAlerts(repo: string, file: string, content: string): SecurityAlert[] {
  const lines = content.split(/\r?\n/).map((text, index) => ({ line: index + 1, text }));
  return scanAddedLines(file, lines, 10).map((finding) => ({
    key: `f-${shortHash(`${repo}|${file}|${finding.rule}|${finding.snippet}`)}`,
    repo,
    kind: finding.kind === "secret" ? "secret" : "code",
    severity: finding.severity,
    state: "open",
    title: `${finding.label}: ${finding.snippet}`,
    rule: finding.rule,
    file,
    line: finding.line,
    source: "pipeline",
  }));
}

async function listItems(ctx: AdoContext, repoId: string): Promise<GitItem[]> {
  const { data } = await ado<{ value?: GitItem[] }>(
    ctx,
    projectApi(ctx, `git/repositories/${encodeURIComponent(repoId)}/items?recursionLevel=Full&api-version=6.0`),
  );
  return (data.value || []).filter((item) => item.path && !item.isFolder && item.gitObjectType !== "tree");
}

async function readItem(ctx: AdoContext, repoId: string, path: string): Promise<string> {
  const { data } = await ado<{ content?: string; isBinary?: boolean }>(
    ctx,
    projectApi(
      ctx,
      `git/repositories/${encodeURIComponent(repoId)}/items?path=${encodeURIComponent(path)}&includeContent=true&$format=json&api-version=6.0`,
    ),
  );
  return data.isBinary ? "" : String(data.content || "");
}

/** Asks OSV about every dependency in batches; returns the vulnerabilities per dependency index. */
export async function queryOsv(dependencies: Dependency[]): Promise<Map<number, OsvVuln[]>> {
  const found = new Map<number, OsvVuln[]>();
  const details = new Map<string, OsvVuln>();
  for (let start = 0; start < dependencies.length; start += 500) {
    const batch = dependencies.slice(start, start + 500);
    const response = await send(`${OSV_URL}/querybatch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        queries: batch.map((dependency) => ({
          package: { name: dependency.name, ecosystem: dependency.ecosystem },
          version: dependency.version,
        })),
      }),
    });
    if (response.status >= 400) throw new Error(`OSV didn't answer (${response.status}).`);
    const results = (JSON.parse(response.text() || "{}") as { results?: { vulns?: { id: string }[] }[] }).results || [];
    results.forEach((result, index) => {
      const ids = (result.vulns || []).map((vuln) => vuln.id).filter(Boolean);
      if (ids.length)
        found.set(
          start + index,
          ids.map((id) => ({ id })),
        );
    });
  }
  // Details (severity, summary, fix) for the vulnerabilities found, the most recent first, within a budget.
  const ids = [...new Set([...found.values()].flat().map((vuln) => vuln.id))].slice(0, MAX_VULN_DETAILS);
  for (const id of ids) {
    try {
      const response = await send(`${OSV_URL}/vulns/${encodeURIComponent(id)}`);
      if (response.status < 400) details.set(id, JSON.parse(response.text()) as OsvVuln);
    } catch {
      // The id alone still makes an alert.
    }
  }
  for (const [index, vulns] of found)
    found.set(
      index,
      vulns.map((vuln) => details.get(vuln.id) || vuln),
    );
  return found;
}

export interface BuiltInScanResult {
  alerts: SecurityAlert[];
  notes: string[];
  /** What was looked at, for the report. */
  checked: { repositories: number; manifests: number; dependencies: number; files: number };
}

/** The built-in scan over the project's repositories. Nothing but package names and versions leaves Azure DevOps. */
export async function builtInScan(
  ctx: AdoContext,
  repos: { id: string; name: string }[],
  options: { dependencies: boolean; secrets: boolean },
): Promise<BuiltInScanResult> {
  const alerts: SecurityAlert[] = [];
  const notes: string[] = [];
  const checked = { repositories: 0, manifests: 0, dependencies: 0, files: 0 };
  const allDependencies: { repo: string; dependency: Dependency }[] = [];
  for (const repo of repos.slice(0, MAX_REPOS)) {
    let items: GitItem[];
    try {
      items = await listItems(ctx, repo.id);
    } catch (error) {
      notes.push(`${repo.name} couldn't be read: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    checked.repositories++;
    const usable = items.filter((item) => !SKIP_PATH.test(item.path) && !MINIFIED.test(item.path) && (item.size || 0) <= MAX_FILE_BYTES);
    // A manifest is also a text file; read each file once.
    const contents = new Map<string, Promise<string>>();
    const read = (path: string) => {
      let pending = contents.get(path);
      if (!pending) {
        pending = readItem(ctx, repo.id, path);
        contents.set(path, pending);
      }
      return pending;
    };
    if (options.dependencies) {
      for (const item of usable.filter((entry) => MANIFEST.test(entry.path)).slice(0, MAX_MANIFESTS)) {
        try {
          const content = await read(item.path);
          checked.manifests++;
          for (const dependency of manifestDependencies(item.path, content)) allDependencies.push({ repo: repo.name, dependency });
        } catch {
          notes.push(`${repo.name}: ${item.path} couldn't be read.`);
        }
      }
    }
    if (options.secrets) {
      for (const item of usable.filter((entry) => TEXT_FILE.test(entry.path)).slice(0, MAX_SCAN_FILES)) {
        try {
          const content = await read(item.path);
          checked.files++;
          alerts.push(...fileAlerts(repo.name, item.path, content));
        } catch {
          // A file that can't be read isn't a finding.
        }
      }
    }
  }
  if (repos.length > MAX_REPOS)
    notes.push(`Only the first ${MAX_REPOS} repositories were scanned; name the ones that matter in the repositories input.`);
  const dependencies = allDependencies.slice(0, MAX_DEPENDENCIES);
  checked.dependencies = dependencies.length;
  if (allDependencies.length > MAX_DEPENDENCIES) notes.push(`Only the first ${MAX_DEPENDENCIES} dependencies were checked.`);
  if (options.dependencies && dependencies.length) {
    try {
      const vulns = await queryOsv(dependencies.map((entry) => entry.dependency));
      for (const [index, list] of vulns)
        for (const vuln of list) alerts.push(dependencyAlert(dependencies[index].repo, dependencies[index].dependency, vuln));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const hint = /certificate/i.test(message)
        ? " The agent reaches the internet through a proxy that re-signs TLS: configure the agent with --sslcacert <your CA file>, or set NODE_EXTRA_CA_CERTS on the agent, so api.osv.dev is trusted."
        : "";
      warn(`The dependency check didn't run: ${message}.${hint}`);
      notes.push(`Dependencies weren't checked against OSV this time: ${message}.${hint}`);
    }
  }
  return { alerts, notes, checked };
}
