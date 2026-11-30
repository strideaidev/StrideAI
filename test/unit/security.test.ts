import { executeTool } from "../../src/assistant/agent";
import { plannedSecurityBugs } from "../../src/features/security/toolsSecurity";
import { followUps } from "../../src/assistant/explore";
import {
  addedLines,
  alertsDocument,
  bugDescription,
  bugMarker,
  bugTitle,
  floatingVersion,
  maskSecrets,
  newDependencies,
  normalizeAdvancedSecurityAlert,
  parseSarif,
  readAlertsDocument,
  readSecurityBugs,
  scanAddedLines,
  scannablePath,
  SecurityAlert,
  summarizeAlerts,
} from "../../src/features/security/security";
import { utf8, zip } from "../../src/lib/zip";
import { initializeAdo } from "../../src/platform/ado";

(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(value: string) {
    return { body: { textContent: value.replace(/<[^>]+>/g, " ") } };
  }
};
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 900));
  }
}
const addDays = (day: string, count: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const daysAgo = (count: number) => `${addDays(today, -count)}T10:00:00Z`;
// The AWS documentation's example key: matches the pattern, unusable.
// AWS's documentation example key, split so repository secret scanners don't flag the fixture.
const AWS_KEY = ["AKIA", "IOSFODNN7EXAMPLE"].join("");

(async () => {
  // ---------- Advanced Security alerts ----------
  const dependency = normalizeAdvancedSecurityAlert(
    {
      alertId: 11,
      alertType: "dependency",
      severity: "critical",
      state: "active",
      title: "lodash: prototype pollution",
      tools: [{ rules: [{ friendlyName: "GHSA-jf85-cpcp-j695", additionalProperties: { cveId: "cve-2019-10744" } }] }],
      logicalLocations: [{ fullyQualifiedName: "lodash 4.17.11", kind: "vulnerableDependency" }],
      firstSeenDate: daysAgo(40),
    },
    "web",
    (id) => `https://dev.azure.com/contoso/Shop/_git/web/alerts/${id}`,
  );
  check(
    "advsec: a dependency alert keeps its package, advisory, severity, and link",
    dependency?.kind === "dependency" &&
      dependency.pkg === "lodash 4.17.11" &&
      dependency.cve === "CVE-2019-10744" &&
      dependency.severity === "critical" &&
      dependency.state === "open" &&
      dependency.url?.endsWith("/alerts/11") &&
      dependency.source === "advsec",
    dependency,
  );
  const secret = normalizeAdvancedSecurityAlert(
    {
      alertId: 12,
      alertType: "secret",
      severity: "high",
      state: "fixed",
      title: "Azure Storage key",
      physicalLocations: [{ filePath: "/app/config.js", region: { lineStart: 4 } }],
      firstSeenDate: daysAgo(20),
      fixedDate: daysAgo(3),
    },
    "web",
  );
  check(
    "advsec: a fixed secret keeps its file, line, and dates",
    secret?.kind === "secret" &&
      secret.state === "fixed" &&
      secret.file === "/app/config.js" &&
      secret.line === 4 &&
      !!secret.fixedAt &&
      !secret.pkg,
    secret,
  );
  check(
    "advsec: malware counts as a critical dependency, dismissed states map",
    normalizeAdvancedSecurityAlert({ alertId: 13, alertType: "malware", severity: "low", state: "autoDismissed" }, "web")?.severity ===
      "critical" &&
      normalizeAdvancedSecurityAlert({ alertId: 13, alertType: "malware", state: "autoDismissed" }, "web")?.state === "dismissed",
  );
  check(
    "advsec: alerts without an id are dropped",
    normalizeAdvancedSecurityAlert({ alertType: "code" }, "web") === undefined && normalizeAdvancedSecurityAlert(null, "web") === undefined,
  );

  // ---------- SARIF ----------
  const sarif = {
    runs: [
      {
        tool: {
          driver: {
            name: "CodeQL",
            rules: [
              {
                id: "js/sql-injection",
                shortDescription: { text: "Database query built from user-controlled sources" },
                properties: { "security-severity": "8.8", tags: ["security"] },
              },
              { id: "SEC101/001", name: "AzureStorageAccountKey", properties: { tags: ["secret"] } },
              { id: "js/weak-crypto", defaultConfiguration: { level: "note" } },
            ],
          },
        },
        results: [
          {
            ruleId: "js/sql-injection",
            message: { text: "This query depends on a user-provided value.\nMore text" },
            locations: [{ physicalLocation: { artifactLocation: { uri: "src/orders%20db.ts" }, region: { startLine: 42 } } }],
            partialFingerprints: { primaryLocationLineHash: "abc:1" },
          },
          {
            ruleIndex: 1,
            level: "error",
            message: { text: "Storage key found" },
            locations: [
              { physicalLocation: { artifactLocation: { uri: "file:///agent/_work/1/s/app/settings.json" }, region: { startLine: 3 } } },
            ],
          },
          { ruleId: "js/weak-crypto", message: { text: "MD5 used" }, suppressions: [{ kind: "inSource" }] },
          { ruleId: "js/weak-crypto", message: { text: "SHA1 used" }, baselineState: "absent" },
        ],
      },
    ],
  };
  const parsed = parseSarif(sarif, "web");
  check(
    "sarif: four results with stable keys",
    parsed.length === 4 &&
      parsed.every((alert) => /^f-[0-9a-f]{8}$/.test(alert.key)) &&
      parseSarif(sarif, "web")[0].key === parsed[0].key &&
      parseSarif(sarif, "api")[0].key !== parsed[0].key,
    parsed.map((alert) => alert.key),
  );
  check(
    "sarif: security-severity scores and levels set severity",
    parsed[0].severity === "high" && parsed[1].severity === "high" && parsed[2].severity === "low",
    parsed.map((alert) => alert.severity),
  );
  check(
    "sarif: secret rules, paths, lines, and first message lines",
    parsed[1].kind === "secret" &&
      parsed[0].kind === "code" &&
      parsed[0].file === "src/orders db.ts" &&
      parsed[0].line === 42 &&
      parsed[0].title === "This query depends on a user-provided value." &&
      parsed[1].file === "/agent/_work/1/s/app/settings.json",
    parsed.slice(0, 2),
  );
  check(
    "sarif: suppressed results are dismissed and absent ones fixed",
    parsed[2].state === "dismissed" && parsed[3].state === "fixed" && parsed[0].state === "open",
  );
  check("sarif: junk input gives nothing", parseSarif("nope", "web").length === 0 && parseSarif({ runs: [{}] }, "web").length === 0);

  // ---------- Summary ----------
  const alert = (
    key: string,
    repo: string,
    severity: SecurityAlert["severity"],
    kind: SecurityAlert["kind"],
    first: number,
    extra: Partial<SecurityAlert> = {},
  ): SecurityAlert => ({
    key,
    repo,
    severity,
    kind,
    state: "open",
    title: `Alert ${key}`,
    firstSeen: daysAgo(first),
    source: "advsec",
    ...extra,
  });
  const sample: SecurityAlert[] = [
    alert("1", "web", "critical", "dependency", 45, { pkg: "lodash 4.17.11" }),
    alert("2", "web", "high", "dependency", 10, { pkg: "lodash 4.17.11" }),
    alert("3", "api", "high", "secret", 5),
    alert("4", "api", "medium", "code", 2),
    alert("5", "api", "low", "dependency", 60, { pkg: "minimist 1.2.0" }),
    alert("6", "web", "critical", "code", 30, { state: "fixed", fixedAt: daysAgo(6) }),
    alert("7", "web", "high", "code", 14, { state: "fixed", fixedAt: daysAgo(4) }),
    alert("8", "api", "high", "code", 9, { state: "dismissed" }),
  ];
  const summary = summarizeAlerts(sample, today, { top: 3, weeks: 6 });
  check(
    "summary: open alerts counted by severity and type",
    summary.open === 5 &&
      summary.bySeverity.critical === 1 &&
      summary.bySeverity.high === 2 &&
      summary.byKind.secret === 1 &&
      summary.byKind.dependency === 3,
    summary,
  );
  check("summary: critical when a critical alert is open", summary.verdict === "critical");
  check(
    "summary: the worst first, oldest first within a severity",
    summary.top.map((item) => item.key).join() === "1,2,3" && summary.top[0].ageDays === 45,
    summary.top,
  );
  check(
    "summary: repositories with the most critical alerts first",
    summary.byRepo.map((repo) => `${repo.repo}:${repo.total}`).join() === "web:2,api:3",
    summary.byRepo,
  );
  check(
    "summary: packages behind the most alerts",
    summary.packages[0].pkg === "lodash 4.17.11" && summary.packages[0].count === 2 && summary.packages[0].severity === "critical",
    summary.packages,
  );
  check("summary: fixed in 30 days and mean days to fix", summary.fixedLast30 === 2 && summary.meanDaysToFix === 17, {
    fixed: summary.fixedLast30,
    mean: summary.meanDaysToFix,
  });
  check("summary: oldest critical or high alert", summary.oldestCriticalDays === 45);
  check(
    "summary: weekly trend ends today and counts fixes",
    summary.trend?.length === 6 &&
      summary.trend[5].end === today &&
      summary.trend[5].open === 5 + 0 &&
      summary.trend[4].fixed + summary.trend[5].fixed === 2,
    summary.trend,
  );
  check(
    "summary: attention for secrets alone, clear for low",
    summarizeAlerts([alert("9", "web", "medium", "secret", 1)], today).verdict === "attention" &&
      summarizeAlerts([alert("9", "web", "low", "code", 1)], today).verdict === "clear",
  );

  // ---------- Pull request scan ----------
  const before = "const a = 1;\nconst b = 2;\nexport { a, b };\n";
  const after =
    'const a = 1;\nconst key = "' +
    AWS_KEY +
    '";\nconst b = 2;\nconst q = "SELECT * FROM orders WHERE id = " + req.query.id;\nexport { a, b };\n';
  const added = addedLines(before, after);
  check("diff: only added lines, with their new line numbers", added.map((line) => line.line).join() === "2,4", added);
  const findings = scanAddedLines("src/orders.ts", added);
  check(
    "scan: an AWS key and SQL built from strings",
    findings.map((finding) => finding.rule).join() === "awsKey,sqlConcat" &&
      findings[0].severity === "critical" &&
      findings[0].kind === "secret",
    findings,
  );
  check(
    "scan: secrets are masked in snippets",
    !JSON.stringify(findings).includes(AWS_KEY) && findings[0].snippet.includes("AKIA…(20)"),
    findings[0].snippet,
  );
  check(
    "scan: placeholders and environment values aren't secrets",
    scanAddedLines("app.ts", [
      { line: 1, text: 'const password = "changeme123!";' },
      { line: 2, text: "const apiKey = process.env.API_KEY;" },
      { line: 3, text: 'password: "${DB_PASSWORD}"' },
    ]).length === 0,
  );
  check(
    "scan: a real-looking hard-coded password is found",
    scanAddedLines("app.ts", [{ line: 1, text: 'const dbPassword = "Xk9#mP2vL8qR";' }])[0]?.rule === "hardcodedSecret",
  );
  check(
    "scan: translated labels named like keys aren't secrets",
    scanAddedLines("src/locales/de.ts", [
      { line: 1, text: '  apiKey: "API-Schlüssel",' },
      { line: 2, text: '  secretLabel: "Geheimnis-Änderung",' },
    ]).length === 0,
  );
  check(
    "scan: risky code rules skip tests and docs, secrets don't",
    scanAddedLines("src/orders.test.ts", added)
      .map((finding) => finding.rule)
      .join() === "awsKey" && scanAddedLines("README.md", [{ line: 1, text: "eval(code)" }]).length === 0,
  );
  check(
    "scan: TLS checks off and innerHTML",
    scanAddedLines("src/api.ts", [
      { line: 1, text: "https.request({ rejectUnauthorized: false })" },
      { line: 2, text: "el.innerHTML = name;" },
    ])
      .map((finding) => finding.rule)
      .join() === "tlsOff,unsafeHtml",
  );
  check(
    "scan: lock files, images, and minified files aren't read",
    !scannablePath("package-lock.json") &&
      !scannablePath("img/logo.png") &&
      !scannablePath("dist/app.min.js") &&
      scannablePath("src/app.ts"),
  );
  check("mask: secrets in free text are hidden", maskSecrets(`key ${AWS_KEY} here`) === "key AKIA…(20) here");
  const deps = newDependencies("package.json", [
    { line: 5, text: '    "left-pad": "*",' },
    { line: 6, text: '    "react": "^18.2.0",' },
    { line: 7, text: '  "version": "1.0.0",' },
  ]);
  check(
    "dependencies: new packages from package.json, not its own version",
    deps.map((dep) => `${dep.name}@${dep.version}`).join() === "left-pad@*,react@^18.2.0",
    deps,
  );
  check(
    "dependencies: .csproj, requirements, and go.mod",
    newDependencies("src/App.csproj", [{ line: 1, text: '<PackageReference Include="Newtonsoft.Json" Version="13.0.1" />' }])[0]?.name ===
      "Newtonsoft.Json" &&
      newDependencies("requirements.txt", [{ line: 1, text: "requests>=2.0" }])[0]?.version === "2.0" &&
      newDependencies("go.mod", [{ line: 1, text: "require github.com/pkg/errors v0.9.1" }])[0]?.version === "v0.9.1",
  );
  check(
    "dependencies: floating versions",
    floatingVersion("*") &&
      floatingVersion("latest") &&
      floatingVersion(">=1.0") &&
      floatingVersion("") &&
      !floatingVersion("^18.2.0") &&
      !floatingVersion("13.0.1"),
  );

  // ---------- Bug drafts ----------
  let problem = "";
  try {
    readSecurityBugs({ alerts: [] });
  } catch (error) {
    problem = String(error);
  }
  check("bugs: at least one alert", /at least one/.test(problem));
  problem = "";
  try {
    readSecurityBugs({ alerts: [{ repository: "web", key: "../x", title: "X" }] });
  } catch (error) {
    problem = String(error);
  }
  check("bugs: keys must come from the overview", /key/.test(problem));
  problem = "";
  try {
    readSecurityBugs({ alerts: Array.from({ length: 26 }, (_, index) => ({ repository: "web", key: String(index + 1), title: "X" })) });
  } catch (error) {
    problem = String(error);
  }
  check("bugs: up to 25 at a time", /25/.test(problem));
  const drafts = readSecurityBugs({
    alerts: [
      {
        repository: "web",
        key: "11",
        title: "lodash [click](https://evil.example) <img>",
        severity: "critical",
        kind: "dependency",
        package: "lodash 4.17.11",
        cve: "CVE-2019-10744",
        fix: "Upgrade to **4.17.21**",
      },
      { repository: "web", key: "11", title: "duplicate" },
      { repository: "web", key: "F-1A2B3C4D", title: "Storage key", severity: "nope", kind: "secret", file: "app/settings.json", line: 3 },
    ],
  });
  check(
    "bugs: duplicates dropped, keys normalized, unknown severity is medium",
    drafts.length === 2 && drafts[1].key === "f-1a2b3c4d" && drafts[1].severity === "medium",
    drafts,
  );
  check(
    "bugs: markdown and HTML can't come in from alert text",
    !/[[\]<>*]/.test(drafts[0].title + drafts[0].fix) && drafts[0].title.includes("lodash"),
    drafts[0],
  );
  check(
    "bugs: titles carry the alert marker",
    bugTitle(drafts[0]).startsWith("Security: ") &&
      bugTitle(drafts[0]).endsWith(bugMarker("web", "11")) &&
      bugMarker("web", "f-1a2b3c4d") === "(web finding 1a2b3c4d)",
  );
  check(
    "bugs: very long titles still fit with their marker",
    bugTitle({ ...drafts[0], title: "x".repeat(400) }).length <= 255 &&
      bugTitle({ ...drafts[0], title: "x".repeat(400) }).endsWith("(web alert 11)"),
  );
  const description = bugDescription(drafts[0], "https://dev.azure.com/contoso/Shop/_git/web/alerts/11");
  check(
    "bugs: description lists severity, package, advisory, fix, and the alert link",
    /\*\*Severity:\*\* Critical/.test(description) &&
      description.includes("CVE-2019-10744") &&
      description.includes("4.17.21") &&
      description.includes("[Open the alert](https://dev.azure.com/"),
    description,
  );
  check("bugs: only https alert links", !bugDescription(drafts[0], "javascript:alert(1)").includes("javascript:"));
  check(
    "bugs: the approval card sees the same bugs",
    plannedSecurityBugs({ alerts: [{ repository: "web", key: "11", title: "T", severity: "high", kind: "code" }] })[0].bugTitle ===
      "Security: T (web alert 11)",
  );
  check(
    "next steps: under both security cards",
    followUps("get_security_overview").length === 2 && followUps("review_pull_request_security").length === 1,
  );

  // ---------- Tools against a stubbed Azure DevOps ----------
  const sarifZip = zip(
    new Map([
      ["CodeAnalysisLogs/codeql.sarif", utf8(JSON.stringify(sarif))],
      ["CodeAnalysisLogs/readme.txt", utf8("hi")],
    ]),
  );
  // What the checks task publishes: Advanced Security alerts of two repositories, plus entries someone tampered with.
  const published = JSON.parse(
    alertsDocument([
      {
        key: "11",
        repo: "web",
        kind: "dependency",
        severity: "critical",
        state: "open",
        title: "lodash: prototype pollution",
        pkg: "lodash 4.17.11",
        cve: "CVE-2019-10744",
        firstSeen: daysAgo(40),
        url: "https://dev.azure.com/contoso/Shop/_git/web/alerts/11",
        source: "advsec",
      },
      {
        key: "12",
        repo: "web",
        kind: "secret",
        severity: "high",
        state: "open",
        title: `Azure Storage account key ${AWS_KEY}`,
        file: "/app/config.js",
        line: 4,
        firstSeen: daysAgo(8),
        source: "advsec",
      },
      {
        key: "13",
        repo: "web",
        kind: "code",
        severity: "high",
        state: "fixed",
        title: "SQL injection",
        firstSeen: daysAgo(30),
        fixedAt: daysAgo(2),
        source: "advsec",
      },
      {
        key: "11",
        repo: "api",
        kind: "code",
        severity: "medium",
        state: "open",
        title: "Reflected XSS",
        firstSeen: daysAgo(3),
        url: "javascript:alert(1)",
        source: "advsec",
      },
    ]),
  );
  published.alerts.push(
    { key: "bad key!", repo: "web", kind: "code", severity: "high", state: "open", title: "x" },
    { key: "14", repo: "web", kind: "virus", severity: "high", state: "open", title: "x" },
    "junk",
  );
  const alertsZip = zip(new Map([["StrideAISecurity/strideai-alerts.json", utf8(JSON.stringify(published))]]));
  const cleaned = readAlertsDocument(published);
  check(
    "alerts file: tampered entries are dropped and javascript: links removed",
    cleaned.length === 4 && cleaned[3].url === undefined && cleaned[0].url?.endsWith("/alerts/11") && cleaned[0].cve === "CVE-2019-10744",
    cleaned,
  );
  check(
    "alerts file: secrets in titles are masked when written and when read",
    !JSON.stringify(published).includes(AWS_KEY) &&
      !readAlertsDocument({
        kind: "strideai-alerts",
        alerts: [{ key: "1", repo: "w", kind: "secret", severity: "high", state: "open", title: AWS_KEY }],
      })[0].title.includes(AWS_KEY),
  );
  check(
    "alerts file: other documents give nothing",
    readAlertsDocument({ alerts: published.alerts }).length === 0 && readAlertsDocument("nope").length === 0,
  );
  const requests: string[] = [];
  const posts: { url: string; body: any }[] = [];
  let nextId = 900;
  let artifactLink = "https://artprodcus3.artifacts.visualstudio.com/A1/p1/_apis/artifact/abc/content?format=file";
  const alertsLink = "https://artprodcus3.artifacts.visualstudio.com/A1/p1/_apis/artifact/def/content?format=file";
  let checksTaskRan = true;
  const files: Record<string, string> = {
    "old|/src/orders.ts": before,
    "new|/src/orders.ts": after,
    "old|/package.json": '{\n  "dependencies": {\n    "react": "^18.2.0"\n  }\n}\n',
    "new|/package.json": '{\n  "dependencies": {\n    "left-pad": "*",\n    "react": "^18.2.0"\n  }\n}\n',
    "new|/src/new.ts": "export const run = (code: string) => eval(code);\n",
  };
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, code = 200, headers: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), { status: code, headers });
    const decoded = decodeURIComponent(url);
    requests.push(decoded);
    if (url.startsWith("https://advsec.dev.azure.com/")) return json({ message: "StrideAI must not call Advanced Security" }, 500);
    if (url.includes("/git/repositories?"))
      return json({
        value: [
          { id: "r1", name: "web", defaultBranch: "refs/heads/main" },
          { id: "r2", name: "api" },
          { id: "r3", name: "old", isDisabled: true },
        ],
      });
    if (/\/build\/builds\/\d+\/artifacts/.test(url)) {
      const id = Number(/builds\/(\d+)\/artifacts/.exec(url)![1]);
      if (id === 32) return json({ value: [{ name: "StrideAISecurity", resource: { type: "Container", downloadUrl: alertsLink } }] });
      return json({
        value:
          id === 31
            ? [{ name: "drop", resource: { downloadUrl: "https://dev.azure.com/contoso/p1/drop" } }]
            : [{ name: "CodeAnalysisLogs", resource: { type: "Container", downloadUrl: artifactLink } }],
      });
    }
    if (url.includes("/build/builds?"))
      return json({
        value: [
          { id: 33, buildNumber: "20260512.3", status: "inProgress", definition: { id: 5, name: "web-ci" }, repository: { name: "web" } },
          ...(checksTaskRan
            ? [
                {
                  id: 32,
                  buildNumber: "20260512.2",
                  status: "completed",
                  result: "failed",
                  definition: { id: 6, name: "security-nightly" },
                  repository: { name: "web" },
                  finishTime: daysAgo(0),
                },
              ]
            : []),
          { id: 31, buildNumber: "20260512.1", status: "completed", definition: { id: 5, name: "web-ci" }, repository: { name: "web" } },
          {
            id: 30,
            buildNumber: "20260511.2",
            status: "completed",
            result: "failed",
            definition: { id: 5, name: "web-ci" },
            repository: { name: "web" },
            finishTime: daysAgo(1),
          },
        ],
      });
    if (url.startsWith(alertsLink.split("?")[0]))
      return new Response(alertsZip, { status: 200, headers: { "content-length": String(alertsZip.length) } });
    if (
      url.startsWith(artifactLink.split("?")[0]) ||
      url.startsWith("https://tfs.contoso.local/DefaultCollection/_apis/resources/Containers")
    ) {
      return new Response(sarifZip, { status: 200, headers: { "content-length": String(sarifZip.length) } });
    }
    if (/\/git\/pullrequests\/7\?/.test(url))
      return json({ pullRequestId: 7, title: "Add order search", status: "active", repository: { id: "r1", name: "web" } });
    if (url.includes("/pullRequests/7/iterations/2/changes"))
      return json({
        changeEntries: [
          { item: { path: "/src/orders.ts" }, changeType: "edit" },
          { item: { path: "/package.json" }, changeType: "edit" },
          { item: { path: "/package-lock.json" }, changeType: "edit" },
          { item: { path: "/img/logo.png" }, changeType: "add" },
          { item: { path: "/src/new.ts" }, changeType: "add" },
          { item: { path: "/src/gone.ts" }, changeType: "delete" },
          { item: { path: "/src", isFolder: true }, changeType: "edit" },
        ],
      });
    if (url.includes("/pullRequests/7/iterations"))
      return json({ value: [{ id: 1 }, { id: 2, sourceRefCommit: { commitId: "new" }, commonRefCommit: { commitId: "old" } }] });
    if (url.includes("/git/repositories/r1/items")) {
      const params = new URL(url).searchParams;
      const content = files[`${params.get("versionDescriptor.version")}|${params.get("path")}`];
      return content === undefined ? json({ message: "not found" }, 404) : json({ content, contentMetadata: { isBinary: false } });
    }
    if (url.includes("/_apis/wit/workitemtypes/Bug/fields"))
      return json({
        value: [
          "System.Title",
          "System.Tags",
          "Microsoft.VSTS.TCM.ReproSteps",
          "Microsoft.VSTS.Common.Severity",
          "Microsoft.VSTS.Common.Priority",
        ].map((referenceName) => ({ referenceName, name: referenceName })),
      });
    if (url.includes("/_apis/wit/workitemtypes")) return json({ value: [{ name: "Bug" }, { name: "Task" }] });
    if (url.includes("/_apis/wit/fields"))
      return json({
        value: [
          { referenceName: "Microsoft.VSTS.TCM.ReproSteps", name: "Repro Steps", type: "html" },
          { referenceName: "System.Title", name: "Title", type: "string" },
        ],
      });
    if (url.includes("/_apis/wit/wiql")) {
      posts.push({ url: decoded, body: JSON.parse(String(init.body)) });
      return json({ workItems: [{ id: 500 }] });
    }
    if (/\/_apis\/wit\/workitems\?ids=500/.test(decoded))
      return json({ value: [{ id: 500, rev: 1, fields: { "System.Title": "Security: Azure Storage account key (web alert 12)" } }] });
    if (init.method === "POST" && decoded.includes("/_apis/wit/workitems/$")) {
      posts.push({ url: decoded, body: JSON.parse(String(init.body)) });
      return json({ id: ++nextId, rev: 1, fields: {} });
    }
    return json({ value: [] });
  };
  const services: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Jordan",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  const onprem: any = { ...services, project: { id: "p2", name: "Shop", collectionUri: "https://tfs.contoso.local/DefaultCollection/" } };
  const run = async (ctx: any, name: string, args: Record<string, unknown>) => JSON.parse(await executeTool(ctx, name, args));

  const overview = await run(services, "get_security_overview", {});
  check(
    "overview: the checks task's alerts, including Advanced Security, from the newest run",
    overview.source === "pipeline" &&
      overview.build?.id === 32 &&
      overview.build.pipeline === "security-nightly" &&
      overview.repositories.join() === "web,api",
    overview.error || overview.build,
  );
  check("overview: the same alert id in two repositories counts twice", overview.open === 3 && overview.byRepo.length === 2, overview.open);
  check("overview: never calls Advanced Security from the browser", !requests.some((url) => url.includes("advsec")));
  check(
    "overview: verdict, top alerts, and alert links",
    overview.verdict === "critical" &&
      overview.top[0].key === "11" &&
      overview.top[0].url === "https://dev.azure.com/contoso/Shop/_git/web/alerts/11" &&
      overview.fixedLast30 === 1,
    overview.top?.[0],
  );
  check("overview: asks for bugs with the right fields", /create_security_bugs/.test(overview.bugsHint));
  const highOnly = await run(services, "get_security_overview", { minSeverity: "high", kinds: ["secret"] });
  check(
    "overview: severity and type filters",
    highOnly.open === 1 && highOnly.top[0].key === "12" && highOnly.filters.minSeverity === "high",
    highOnly,
  );
  const apiOnly = await run(services, "get_security_overview", { repositories: ["API"] });
  check("overview: one repository", apiOnly.open === 1 && apiOnly.top[0].repo === "api" && apiOnly.top[0].url === undefined, apiOnly);
  const unknownRepo = await run(services, "get_security_overview", { repositories: ["mobile"] });
  check("overview: unknown repositories are named", /mobile/.test(unknownRepo.error) && /web/.test(unknownRepo.error));

  checksTaskRan = false;
  requests.length = 0;
  const fromPipeline = await run(services, "get_security_overview", {});
  check(
    "pipeline: the newest completed run with SARIF results",
    fromPipeline.source === "pipeline" &&
      fromPipeline.build?.id === 30 &&
      fromPipeline.open === 2 &&
      fromPipeline.top.every((item: any) => item.source === "pipeline" && item.repo === "web"),
    fromPipeline.error || fromPipeline.build,
  );
  check(
    "pipeline: runs in progress and runs without SARIF are skipped",
    !requests.some((url) => url.includes("builds/33/artifacts")) && requests.some((url) => url.includes("builds/31/artifacts")),
  );
  check(
    "pipeline: artifacts are downloaded as zip",
    requests.some((url) => url.includes("artifact/abc/content") && url.includes("format=zip")),
  );

  artifactLink = "https://evil.example.com/steal?format=zip";
  requests.length = 0;
  const refused = await run(services, "get_security_overview", {});
  check(
    "pipeline: artifact links outside Azure DevOps are refused, never fetched",
    /No security results/.test(refused.error) &&
      /StrideAI security and backlog checks/.test(refused.error) &&
      !requests.some((url) => url.includes("evil.example.com")),
    refused,
  );

  artifactLink = "https://tfs.contoso.local/DefaultCollection/_apis/resources/Containers/9?itemPath=CodeAnalysisLogs";
  // Before initializeAdo knows the server's address, the sign-in goes only to the hosted service.
  let early = "";
  await run(onprem, "get_security_overview", {}).catch((error: unknown) => (early = String(error)));
  check(
    "token: before the server's address is known, nothing is sent to it",
    !requests.some((url) => url.includes("tfs.contoso.local")),
    early || requests,
  );
  (globalThis as any).SERVICE_LOCATION = "https://tfs.contoso.local/DefaultCollection/";
  await initializeAdo();
  requests.length = 0;
  const server = await run(onprem, "get_security_overview", {});
  check(
    "server: pipeline results on Azure DevOps Server",
    server.source === "pipeline" && server.open === 2 && !requests.some((url) => url.includes("advsec")),
    server.error || server.source,
  );
  checksTaskRan = true;

  const review = await run(services, "review_pull_request_security", { id: 7 });
  check(
    "pr: scans changed code, skips lock files, images, deletions, and folders",
    review.filesChanged === 5 && review.filesScanned === 3,
    review.error || { changed: review.filesChanged, scanned: review.filesScanned },
  );
  check(
    "pr: finds the key, the SQL, and eval in a new file",
    review.findings.map((finding: any) => `${finding.rule}@${finding.path}:${finding.line}`).join() ===
      "awsKey@/src/orders.ts:2,sqlConcat@/src/orders.ts:4,evalUse@/src/new.ts:1",
    review.findings,
  );
  check("pr: critical verdict with a secret", review.verdict === "critical" && review.secrets === 1 && review.risks === 2);
  check("pr: never repeats the secret", !JSON.stringify(review).includes(AWS_KEY));
  check(
    "pr: new packages and floating versions",
    review.newDependencies.length === 1 && review.newDependencies[0].name === "left-pad" && review.newDependencies[0].floating === true,
    review.newDependencies,
  );
  check("pr: links to the pull request", review.url === "https://dev.azure.com/contoso/Shop/_git/web/pullrequest/7");

  const bugs = await run(services, "create_security_bugs", {
    alerts: [
      {
        repository: "web",
        key: "11",
        title: "lodash: prototype pollution",
        severity: "critical",
        kind: "dependency",
        package: "lodash 4.17.11",
        cve: "CVE-2019-10744",
        fix: "Upgrade to 4.17.21",
      },
      {
        repository: "web",
        key: "12",
        title: "Azure Storage account key",
        severity: "high",
        kind: "secret",
        file: "/app/config.js",
        line: 4,
      },
    ],
    areaPath: "Shop\\Web",
  });
  const created = posts.filter((post) => post.url.includes("/workitems/$"));
  const field = (name: string) => created[0]?.body.find((op: any) => op.path === `/fields/${name}`)?.value;
  check(
    "bugs: one created, the one with a bug skipped",
    bugs.ok && bugs.type === "Bug" && bugs.created.length === 1 && bugs.skipped?.[0]?.existingId === 500 && created.length === 1,
    bugs,
  );
  check(
    "bugs: existing bugs are found by tag",
    posts.some((post) => post.url.includes("/wiql") && /CONTAINS 'StrideAI security'/.test(post.body.query)),
  );
  check(
    "bugs: title, tag, severity, priority, and area",
    field("System.Title") === "Security: lodash: prototype pollution (web alert 11)" &&
      field("System.Tags") === "StrideAI security; Security" &&
      field("Microsoft.VSTS.Common.Severity") === "1 - Critical" &&
      field("Microsoft.VSTS.Common.Priority") === 1 &&
      field("System.AreaPath") === "Shop\\Web",
    created[0]?.body,
  );
  check(
    "bugs: repro steps as HTML with the alert link built by StrideAI",
    /<b>Severity:<\/b> Critical/.test(field("Microsoft.VSTS.TCM.ReproSteps")) &&
      field("Microsoft.VSTS.TCM.ReproSteps").includes("https://dev.azure.com/contoso/Shop/_git/web/alerts/11"),
    field("Microsoft.VSTS.TCM.ReproSteps"),
  );
  check("bugs: links to the new bug", bugs.created[0].url === "https://dev.azure.com/contoso/Shop/_workitems/edit/901");

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
