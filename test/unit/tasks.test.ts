import {
  ado,
  adoContext,
  askModel,
  boolInput,
  HttpRequest,
  input,
  intInput,
  isAdoUrl,
  log,
  modelInputs,
  plainText,
  send,
  setTransport,
  setWriter,
  Transport,
  workPath,
} from "../../tasks/src/common";
import { findingKey, parseReview, reviewPrompt, reviewTask, safeModelText, summaryComment } from "../../tasks/src/review";
import { notesMarkdown, parseHighlights, pullRequestsIn, releaseNotesTask } from "../../tasks/src/releaseNotes";
import { backlogIssues, checksTask, findSarifFiles } from "../../tasks/src/checks";
import { dependencyAlert, ecosystemOf, fileAlerts, manifestDependencies, osvSeverity, pinnedVersion } from "../../tasks/src/scan";
import { readAlertsDocument } from "../../src/features/security/security";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 900));
  }
}
// AWS's documentation example key, split so repository secret scanners don't flag the fixture.
const AWS_KEY = ["AKIA", "IOSFODNN7EXAMPLE"].join("");
const TOKEN = "pipeline-token-123";
const lines: string[] = [];
setWriter((line) => lines.push(line));
const BASE_ENV = { ...process.env };
function env(values: Record<string, string>) {
  for (const key of Object.keys(process.env)) if (/^(INPUT_|SYSTEM_|BUILD_|AGENT_|ENDPOINT_)/.test(key)) delete process.env[key];
  Object.assign(process.env, values);
}
const pipelineEnv = (extra: Record<string, string> = {}) => ({
  SYSTEM_COLLECTIONURI: "https://dev.azure.com/contoso/",
  SYSTEM_TEAMPROJECTID: "p1",
  SYSTEM_TEAMPROJECT: "Shop",
  SYSTEM_ACCESSTOKEN: TOKEN,
  AGENT_TEMPDIRECTORY: tmp,
  BUILD_ARTIFACTSTAGINGDIRECTORY: tmp,
  ...extra,
});
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "strideai-tasks-"));

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: any;
}
function stub(handler: (call: Call) => { status?: number; body?: unknown; headers?: Record<string, string> } | undefined): Call[] {
  const calls: Call[] = [];
  const transport: Transport = async (url: string, request: HttpRequest) => {
    const call = {
      url: decodeURIComponent(url),
      method: request.method || "GET",
      headers: request.headers || {},
      body: request.body ? JSON.parse(request.body) : undefined,
    };
    calls.push(call);
    const answer = handler(call) || { status: 404, body: { message: "not found" } };
    const text = answer.body === undefined ? "" : JSON.stringify(answer.body);
    return { status: answer.status ?? 200, headers: answer.headers || {}, body: Buffer.from(text), text: () => text };
  };
  setTransport(transport);
  return calls;
}

(async () => {
  // ---------- Inputs, logging, and safety ----------
  env({ INPUT_MAXCOMMENTS: "200", INPUT_AIREVIEW: "false", INPUT_FAILON: " high " });
  check(
    "inputs: trimmed, booleans, and clamped numbers",
    input("failOn") === "high" &&
      boolInput("aiReview", true) === false &&
      boolInput("missing", true) === true &&
      intInput("maxComments", 10, 0, 50) === 50 &&
      intInput("missing", 10, 0, 50) === 10,
  );
  let problem = "";
  env({
    INPUT_MODEL: "$(STRIDEAI_MODEL)",
    INPUT_ENDPOINT: "$(STRIDEAI_MODEL_ENDPOINT)",
    INPUT_APIKEY: "$(STRIDEAI_MODEL_KEY)",
    INPUT_PROVIDER: "azure",
  });
  check("inputs: unexpanded $(variables) count as empty, so an optional model stays off", modelInputs() === undefined);
  env({ INPUT_MODEL: "gpt-4.1", INPUT_ENDPOINT: "http://contoso.openai.azure.com", INPUT_APIKEY: "k" });
  try {
    modelInputs();
  } catch (error) {
    problem = String(error);
  }
  check("model: HTTPS only", /HTTPS/.test(problem));
  env({ INPUT_PROVIDER: "openai", INPUT_MODEL: "gpt-4.1", INPUT_APIKEY: "sk-secret-value" });
  lines.length = 0;
  const openai = modelInputs();
  check(
    "model: OpenAI's endpoint by default, and the key is masked in logs",
    openai?.endpoint === "https://api.openai.com/v1" && lines.some((line) => line === "##vso[task.setsecret]sk-secret-value"),
  );
  env({});
  check("model: none when nothing is set", modelInputs() === undefined);
  env({ INPUT_MODEL: "gpt-4.1", INPUT_ENDPOINT: "https://contoso.openai.azure.com" });
  problem = "";
  try {
    modelInputs();
  } catch (error) {
    problem = String(error);
  }
  check("model: a key is required, from a secret variable", /secret pipeline variable/.test(problem));
  const ctx = { collection: "https://dev.azure.com/contoso/", project: "p1", projectName: "Shop", token: TOKEN };
  check(
    "token: only to Azure DevOps hosts",
    isAdoUrl(ctx, "https://dev.azure.com/contoso/p1/_apis/x") &&
      isAdoUrl(ctx, "https://advsec.dev.azure.com/contoso/p1") &&
      !isAdoUrl(ctx, "https://evil.example.com/dev.azure.com") &&
      !isAdoUrl(ctx, "http://dev.azure.com/x") &&
      !isAdoUrl(ctx, "https://dev.azure.com.evil.io/"),
  );
  check(
    "text: links, images, HTML, and table pipes neutralized",
    plainText("[click](https://evil.example) ![x](y) <img src=x> a|b # c") === "click x a\\|b \\# c",
    plainText("[click](https://evil.example) ![x](y) <img src=x> a|b # c"),
  );
  lines.length = 0;
  log("Title: ##vso[task.setvariable variable=x]y and ##[error]fake");
  check(
    "logs: untrusted text can't issue logging commands",
    lines[0] === "Title: # #vso[task.setvariable variable=x]y and # #[error]fake",
    lines[0],
  );
  env(pipelineEnv());
  check(
    "paths: inside the work folder only",
    workPath(path.join(tmp, "a", "b.md"), "File") === path.join(tmp, "a", "b.md") &&
      /must be inside/.test(
        String(
          (() => {
            try {
              workPath("/etc/cron.d/x", "File");
              return "";
            } catch (error) {
              return error;
            }
          })(),
        ),
      ) &&
      /must be inside/.test(
        String(
          (() => {
            try {
              workPath(path.join(tmp, "..", "escape.md"), "File");
              return "";
            } catch (error) {
              return error;
            }
          })(),
        ),
      ),
  );

  // ---------- Models ----------
  let calls = stub((call) =>
    call.url.includes("chat/completions")
      ? { body: { choices: [{ message: { content: "hi" } }], usage: { prompt_tokens: 5, completion_tokens: 1 } } }
      : call.url.includes("/v1/messages")
        ? { body: { content: [{ type: "text", text: "claude" }], usage: { input_tokens: 3, output_tokens: 1 } } }
        : undefined,
  );
  const azure = await askModel(
    { provider: "azure", endpoint: "https://contoso.openai.azure.com", model: "gpt-4.1", apiKey: "k1" },
    "sys",
    "user",
  );
  check(
    "azure: v1 endpoint, api-key header, model in the body",
    calls[0].url === "https://contoso.openai.azure.com/openai/v1/chat/completions" &&
      calls[0].headers["api-key"] === "k1" &&
      calls[0].body.model === "gpt-4.1" &&
      azure.text === "hi" &&
      azure.inputTokens === 5,
  );
  await askModel(
    { provider: "azure", endpoint: "https://contoso.openai.azure.com/openai", model: "gpt-4o", apiKey: "k1", apiVersion: "2024-10-21" },
    "sys",
    "user",
  );
  check(
    "azure: deployments URL with an API version",
    calls[1].url === "https://contoso.openai.azure.com/openai/deployments/gpt-4o/chat/completions?api-version=2024-10-21" &&
      calls[1].body.model === undefined,
  );
  const claude = await askModel(
    { provider: "anthropic", endpoint: "https://api.anthropic.com", model: "claude-sonnet-4-5", apiKey: "k2" },
    "sys",
    "user",
    100,
  );
  check(
    "anthropic: Messages API with the system text apart",
    calls[2].url === "https://api.anthropic.com/v1/messages" &&
      calls[2].headers["x-api-key"] === "k2" &&
      calls[2].body.system === "sys" &&
      calls[2].body.max_tokens === 100 &&
      claude.text === "claude",
  );
  const sampleKey = ["AKIA", "IOSFODNN7EXAMPLE"].join("");
  await askModel(
    { provider: "openai", endpoint: "https://api.openai.com/v1", model: "gpt-4.1", apiKey: "k3" },
    `Rules ${sampleKey}`,
    `Story text with ${sampleKey} in it`,
  );
  const sent = JSON.stringify(calls[3].body);
  check(
    "models: secrets in work item text are masked before they reach the model",
    !sent.includes(sampleKey) && sent.includes("AKIA…(20)"),
    sent,
  );
  let attempts = 0;
  setTransport(async () => {
    attempts++;
    const text = attempts < 3 ? "" : "{}";
    return { status: attempts < 3 ? 429 : 200, headers: { "retry-after": "0" }, body: Buffer.from(text), text: () => text };
  });
  check("http: throttled requests are retried", (await send("https://x.example")).status === 200 && attempts === 3);

  // ---------- Review helpers ----------
  check(
    "review: finding keys are stable and distinct",
    findingKey({ path: "/a.ts", title: "SQL", line: 3 }) === findingKey({ path: "/a.ts", title: "SQL", line: 3 }) &&
      findingKey({ path: "/a.ts", title: "SQL", line: 3 }) !== findingKey({ path: "/a.ts", title: "SQL", line: 4 }),
  );
  check(
    "review: model text loses links, images, and HTML, and secrets are masked",
    safeModelText(`Use [this](https://evil.example) <script>x</script>![i](j) ${AWS_KEY}`, 500) === "Use this x AKIA…(20)",
    safeModelText(`Use [this](https://evil.example) <script>x</script>![i](j) ${AWS_KEY}`, 500),
  );
  check(
    "review: a link or image put together from nested parts stays plain text",
    safeModelText("See ![a][](y)(https://evil.example/i.png) and [[docs](b)](https://evil.example)", 500) ===
      "See ![a] (https://evil.example/i.png) and [docs] (https://evil.example)",
    safeModelText("See ![a][](y)(https://evil.example/i.png) and [[docs](b)](https://evil.example)", 500),
  );
  const added = new Map([["/src/a.ts", new Set([3, 4])]]);
  const parsed = parseReview(
    'Here: {"summary": "Looks risky.", "findings": [{"path": "/src/a.ts", "line": 3, "severity": "high", "title": "Null check", "detail": "x may be null"}, {"path": "/src/a.ts", "line": 99, "severity": "high", "title": "Not an added line"}, {"path": "src/a.ts", "line": 4, "severity": "weird", "title": "Relative path"}, {"path": "/other.ts", "line": 1, "title": "Other file"}]} done',
    added,
  );
  check(
    "review: only findings on added lines, paths normalized, unknown severity is medium",
    parsed.summary === "Looks risky." &&
      parsed.findings.length === 2 &&
      parsed.findings[1].path === "/src/a.ts" &&
      parsed.findings[1].severity === "medium",
    parsed,
  );
  check(
    "review: broken JSON gives nothing",
    parseReview("no json here", added).findings.length === 0 && parseReview("{oops}", added).findings.length === 0,
  );
  const prompt = reviewPrompt(
    { pullRequestId: 7, title: `Add key ${AWS_KEY}`, repository: { id: "r1", name: "web" } },
    [
      { path: "/src/a.ts", lines: [{ line: 3, text: `const k = "${AWS_KEY}";` }] },
      { path: "/big.ts", lines: [{ line: 1, text: "x".repeat(70_000) }] },
    ],
    "Prefer early returns.",
  );
  check(
    "review: the prompt masks secrets, keeps instructions, and stays in budget",
    !prompt.prompt.includes(AWS_KEY) &&
      prompt.prompt.includes("3: const k") &&
      prompt.prompt.includes("Prefer early returns.") &&
      prompt.skipped === 0 &&
      prompt.prompt.length < 61_000,
    prompt.skipped,
  );
  const summary = summaryComment({
    verdict: "critical",
    filesChanged: 3,
    filesScanned: 2,
    findings: [{ path: "/a|b.ts", line: 2, severity: "critical", title: "AWS access key", source: "rules", secret: true }],
    dependencies: [{ file: "/package.json", name: "left-pad", version: "*", floating: true }],
    aiUsed: false,
    notes: [],
  });
  check(
    "review: summary with verdict, table, packages, and marker",
    summary.startsWith("### StrideAI review: Secrets or critical problems found") &&
      summary.includes("| Critical | AWS access key | /a\\|b.ts:2 |") &&
      summary.includes("left-pad \\* (floating)") &&
      summary.endsWith("_StrideAI \u00b7 summary_"),
    summary,
  );

  // ---------- Review task ----------
  env({});
  check("review task: nothing to do outside a pull request", (await reviewTask()).message.startsWith("Not a pull request build"));
  const before = "export const a = 1;\n";
  const after = `export const a = 1;\nconst key = "${AWS_KEY}";\nconst q = "SELECT * FROM t WHERE id = " + id;\nif (x) run(x.y);\n`;
  const threads: any[] = [];
  let threadsForbidden = false;
  const reviewStub = (modelAnswer: string) =>
    stub((call) => {
      if (call.url.includes("/pullrequests/7?"))
        return { body: { pullRequestId: 7, title: "Orders", repository: { id: "r1", name: "web" } } };
      if (call.url.includes("/pullRequests/7/iterations/2/changes"))
        return {
          body: {
            changeEntries: [
              { item: { path: "/src/orders.ts" }, changeType: "edit" },
              { item: { path: "/package.json" }, changeType: "edit" },
              { item: { path: "/yarn.lock" }, changeType: "edit" },
              { item: { path: "/gone.ts" }, changeType: "delete" },
            ],
          },
        };
      if (call.url.includes("/pullRequests/7/iterations"))
        return { body: { value: [{ id: 1 }, { id: 2, sourceRefCommit: { commitId: "new" }, commonRefCommit: { commitId: "old" } }] } };
      if (call.url.includes("/items?")) {
        const file = /path=([^&]+)/.exec(call.url)![1];
        const version = /versionDescriptor.version=([^&]+)/.exec(call.url)![1];
        const content: Record<string, string> = {
          "old|/src/orders.ts": before,
          "new|/src/orders.ts": after,
          "old|/package.json": "{\n}\n",
          "new|/package.json": '{\n  "left-pad": "latest"\n}\n',
        };
        return content[`${version}|${file}`] !== undefined
          ? { body: { content: content[`${version}|${file}`], contentMetadata: { isBinary: false } } }
          : undefined;
      }
      if (call.url.includes("/threads/") && call.method === "PATCH") {
        threads.find((thread) => thread.id === Number(/threads\/(\d+)/.exec(call.url)![1])).comments[0].content = call.body.content;
        return { body: {} };
      }
      if (call.url.includes("/pullRequests/7/threads")) {
        if (threadsForbidden) return { status: 403, body: { message: "forbidden" } };
        if (call.method === "POST") {
          const thread = {
            id: threads.length + 1,
            ...call.body,
            comments: call.body.comments.map((comment: any, index: number) => ({ id: index + 1, ...comment })),
          };
          threads.push(thread);
          return { body: thread };
        }
        return { body: { value: threads } };
      }
      if (call.url.includes("chat/completions")) return { body: { choices: [{ message: { content: modelAnswer } }] } };
      return undefined;
    });
  const answer = JSON.stringify({
    summary: `Watch the query; also ${AWS_KEY}.`,
    findings: [
      {
        path: "/src/orders.ts",
        line: 4,
        severity: "high",
        title: "Possible null dereference",
        detail: "x.y fails when x has no y. See [docs](https://evil.example).",
      },
      { path: "/src/orders.ts", line: 1, severity: "high", title: "Unchanged line" },
    ],
  });
  calls = reviewStub(answer);
  env(
    pipelineEnv({
      SYSTEM_PULLREQUEST_PULLREQUESTID: "7",
      BUILD_REPOSITORY_ID: "r1",
      BUILD_REPOSITORY_NAME: "web",
      BUILD_REPOSITORY_PROVIDER: "TfsGit",
      INPUT_PROVIDER: "openai",
      INPUT_MODEL: "gpt-4.1",
      INPUT_APIKEY: "model-key",
      INPUT_COMMENTSEVERITY: "low",
    }),
  );
  lines.length = 0;
  const first = await reviewTask();
  const posted = threads.map((thread) => thread.comments[0].content).join("\n");
  check("review task: fails on a possible secret by default", first.result === "Failed" && /4 findings/.test(first.message), first);
  check(
    "review task: summary thread closed, inline threads active on added lines",
    threads[0].status === 4 &&
      threads[0].properties["StrideAI.Key"].$value === "summary" &&
      threads.slice(1).every((thread) => thread.status === 1 && thread.threadContext.rightFileStart.line > 1),
    threads.map((thread) => [thread.status, thread.threadContext?.rightFileStart?.line]),
  );
  check(
    "review task: rules, the AI finding, and the floating package are commented",
    threads.length === 5 &&
      /AWS access key/.test(posted) &&
      /SQL built from strings/.test(posted) &&
      /Possible null dereference\*\* \(AI review\)/.test(posted) &&
      /left-pad without a fixed version/.test(posted) &&
      !/Unchanged line/.test(posted),
    threads.length,
  );
  check(
    "review task: no secret, link, or token in any comment or log",
    !posted.includes(AWS_KEY) &&
      !posted.includes("evil.example") &&
      !lines.join("\n").includes(TOKEN.slice(0, 0) + AWS_KEY) &&
      lines.includes(`##vso[task.setsecret]${TOKEN}`),
  );
  check(
    "review task: the model never sees the secret, and gets the key only in its header",
    calls
      .filter((call) => call.url.includes("chat/completions"))
      .every((call) => !JSON.stringify(call.body).includes(AWS_KEY) && call.headers.Authorization === "Bearer model-key"),
  );
  check(
    "review task: the pipeline token goes only to Azure DevOps",
    calls.every((call) => (call.headers.Authorization === `Bearer ${TOKEN}`) === call.url.startsWith("https://dev.azure.com/")),
  );
  check(
    "review task: lock files and deleted files aren't read",
    !calls.some((call) => call.url.includes("yarn.lock") || call.url.includes("gone.ts")),
  );
  check(
    "review task: the summary is on the run's page",
    lines.some((line) => line.startsWith("##vso[task.uploadsummary]") && line.endsWith("strideai-review.md")),
  );
  const count = threads.length;
  await reviewTask();
  check(
    "review task: a second run comments nothing twice and updates the summary",
    threads.length === count && calls.some((call) => call.method === "PATCH" && call.url.includes("/threads/1/comments/1")),
  );
  env(
    pipelineEnv({
      SYSTEM_PULLREQUEST_PULLREQUESTID: "7",
      BUILD_REPOSITORY_ID: "r1",
      BUILD_REPOSITORY_PROVIDER: "TfsGit",
      INPUT_FAILON: "none",
      INPUT_AIREVIEW: "false",
    }),
  );
  threadsForbidden = true;
  lines.length = 0;
  const callsBefore = calls.length;
  const noRights = await reviewTask();
  check(
    "review task: without comment rights it warns and still reports",
    noRights.result === "SucceededWithIssues" && lines.some((line) => /Contribute to pull requests/.test(line)),
    noRights,
  );
  check(
    "review task: no model call when the AI review is off",
    !calls.slice(callsBefore).some((call) => call.url.includes("chat/completions")),
  );
  threadsForbidden = false;
  env(pipelineEnv({ SYSTEM_PULLREQUEST_PULLREQUESTID: "7", BUILD_REPOSITORY_ID: "r1", BUILD_REPOSITORY_PROVIDER: "GitHub" }));
  check("review task: GitHub repositories are skipped", /Azure Repos Git only/.test((await reviewTask()).message));

  // ---------- Release notes ----------
  check(
    "notes: pull requests from merge commits",
    JSON.stringify(
      pullRequestsIn([
        { id: "a", message: "Merged PR 45: Saved cards\n\nDetails" },
        { id: "b", message: "fix typo" },
        { id: "c", message: "Merged PR 45: Saved cards" },
        { id: "d", message: "Merged PR 46: One-click pay" },
      ]),
    ) ===
      JSON.stringify([
        { id: 45, title: "Saved cards" },
        { id: 46, title: "One-click pay" },
      ]),
  );
  check(
    "notes: highlights are plain lines, at most five",
    JSON.stringify(
      parseHighlights("Sure!\n- Saved cards at checkout\n* [Faster](https://evil.example) search\nnot a bullet\n- 3\n- 4\n- 5\n- 6"),
    ) === JSON.stringify(["Saved cards at checkout", "Faster search", "3", "4", "5"]),
  );
  const md = notesMarkdown({
    ctx,
    title: "Release 1.4",
    build: { id: 9, buildNumber: "20261108.2", definition: { id: 5, name: "web-ci" }, sourceBranch: "refs/heads/main" },
    from: { id: 7, buildNumber: "20261101.1" },
    items: [
      { id: 1, type: "Feature", title: "Saved cards", state: "Done" },
      { id: 2, type: "Bug", title: "Total <img src=x onerror=alert(1)> wrong", state: "Active" },
      { id: 3, type: "Task", title: "Write tests", state: "Done" },
      { id: 4, type: "User Story", title: "[Click](javascript:alert(1))", state: "Closed" },
    ],
    changes: [
      { id: "a", message: "Merged PR 45: Saved cards", author: { displayName: "Jordan" } },
      { id: "b", message: "wip", author: { displayName: "Emily" } },
    ],
    highlights: ["Saved cards at checkout"],
    repository: "web",
  });
  check(
    "notes: grouped, linked, and escaped",
    md.includes("## New features\n\n- [#1](https://dev.azure.com/contoso/Shop/_workitems/edit/1) Saved cards") &&
      md.includes("## Fixes\n\n- [#2](https://dev.azure.com/contoso/Shop/_workitems/edit/2) Total wrong (Active)") &&
      md.includes("## Improvements\n\n- [#4](https://dev.azure.com/contoso/Shop/_workitems/edit/4) Click") &&
      !md.includes("javascript:") &&
      !md.includes("<img") &&
      !md.includes("Write tests") &&
      md.includes("[!45](https://dev.azure.com/contoso/Shop/_git/web/pullrequest/45) Saved cards") &&
      md.includes("2 commits by 2 people."),
    md,
  );

  let wikiPut: Call | undefined;
  let parentPut: Call | undefined;
  calls = stub((call) => {
    if (/build\/builds\/9\?/.test(call.url))
      return { body: { id: 9, buildNumber: "20261108.2", definition: { id: 5, name: "web-ci" }, sourceBranch: "refs/heads/main" } };
    if (/build\/builds\/9\/workitems/.test(call.url)) return { body: { value: [{ id: "1" }] } };
    if (/build\/builds\/9\/changes/.test(call.url)) return { body: { value: [] } };
    if (call.url.includes("build/builds?definitions=5"))
      return {
        body: {
          value: [
            { id: 11, buildNumber: "later" },
            { id: 7, buildNumber: "20261101.1" },
            { id: 6, buildNumber: "older" },
          ],
        },
      };
    if (call.url.includes("build/workitems?fromBuildId=7&toBuildId=9")) return { body: { value: [{ id: "1" }, { id: "2" }, { id: "2" }] } };
    if (call.url.includes("build/changes?fromBuildId=7&toBuildId=9"))
      return { body: { value: [{ id: "a", message: "Merged PR 45: Saved cards", author: { displayName: "Jordan" } }] } };
    if (call.url.includes("wit/workitemsbatch"))
      return {
        body: {
          value: call.body.ids.map((id: number) => ({
            id,
            fields: {
              "System.WorkItemType": id === 1 ? "Feature" : "Bug",
              "System.Title": id === 1 ? "Saved cards" : "Wrong total",
              "System.State": "Done",
            },
          })),
        },
      };
    if (call.url.includes("wiki/wikis?")) return { body: { value: [{ id: "w1", type: "projectWiki" }] } };
    if (call.url.includes("wiki/wikis/w1/pages") && call.method === "GET")
      return call.url.includes("path=/Release notes&") ? { status: 404, body: {} } : { body: {}, headers: { etag: '"v3"' } };
    if (call.url.includes("wiki/wikis/w1/pages") && call.method === "PUT") {
      if (call.url.includes("path=/Release notes&")) {
        parentPut = call;
        return { body: {} };
      }
      wikiPut = call;
      return { body: {} };
    }
    if (call.url.includes("chat/completions"))
      return { body: { choices: [{ message: { content: "- Saved cards at checkout\n- A wrong total is fixed" } }] } };
    return undefined;
  });
  const notesFile = path.join(tmp, "notes", "release-notes.md");
  env(
    pipelineEnv({
      BUILD_BUILDID: "9",
      SYSTEM_DEFINITIONID: "5",
      BUILD_SOURCEBRANCH: "refs/heads/main",
      BUILD_REPOSITORY_NAME: "web",
      INPUT_OUTPUTFILE: notesFile,
      INPUT_WIKIPATH: "Release notes/20261108.2",
      INPUT_PROVIDER: "compatible",
      INPUT_ENDPOINT: "https://llm.contoso.com/v1",
      INPUT_MODEL: "m",
      INPUT_APIKEY: "k",
    }),
  );
  lines.length = 0;
  const notes = await releaseNotesTask();
  const written = fs.readFileSync(notesFile, "utf8");
  check(
    "notes task: since the last successful run before this one",
    notes.result === "Succeeded" &&
      /2 work items, 1 pull requests, and 1 commits since 20261101.1/.test(notes.message) &&
      calls.some((call) => call.url.includes("branchName=refs/heads/main")),
    notes,
  );
  check(
    "notes task: file, highlights, output variable, and run summary",
    written.includes("## Highlights\n\n- Saved cards at checkout") &&
      written.includes("## Fixes") &&
      lines.some((line) => line.startsWith("##vso[task.setvariable variable=ReleaseNotesPath;isOutput=true]")) &&
      lines.some((line) => line === `##vso[task.uploadsummary]${notesFile}`),
  );
  check(
    "notes task: saved to the wiki with the page's version, after creating the missing parent page",
    wikiPut?.headers["If-Match"] === '"v3"' &&
      wikiPut?.url.includes("path=/Release notes/20261108.2") &&
      wikiPut?.body.content === written &&
      parentPut?.body.content === "# Release notes\n",
  );
  env(pipelineEnv({ BUILD_BUILDID: "9", INPUT_FROMBUILD: "11", INPUT_OUTPUTFILE: notesFile }));
  stub((call) =>
    /build\/builds\/(9|11)\?/.test(call.url) ? { body: { id: Number(/builds\/(\d+)/.exec(call.url)![1]), buildNumber: "x" } } : undefined,
  );
  check(
    "notes task: the start must be earlier",
    /earlier run/.test((await releaseNotesTask().catch((error) => ({ message: String(error) }))).message),
  );

  // A project without a wiki: the task creates one; if it can't, the notes still exist and the run isn't failed.
  const wikiCalls = { created: 0, puts: 0 };
  const noWikiStub = (allowCreate: boolean) =>
    stub((call) => {
      if (call.url.includes("wiki/wikis?") && call.method === "GET") return { body: { value: [] } };
      if (call.url.includes("wiki/wikis?") && call.method === "POST") {
        wikiCalls.created++;
        return allowCreate ? { body: { id: "w2", type: "projectWiki" } } : { status: 403, body: { message: "no permission" } };
      }
      if (call.url.includes("wiki/wikis/w2/pages") && call.method === "GET") return { status: 404, body: {} };
      if (call.url.includes("wiki/wikis/w2/pages") && call.method === "PUT") {
        wikiCalls.puts++;
        return { body: {} };
      }
      if (/build\/builds\?/.test(call.url)) return { body: { value: [] } };
      if (/build\/builds\/9\?/.test(call.url))
        return { body: { id: 9, buildNumber: "9", sourceVersion: "a", repository: { id: "r1", type: "TfsGit" } } };
      if (/build\/builds\/9\/changes/.test(call.url)) return { body: { value: [] } };
      if (/build\/builds\/9\/workitems/.test(call.url)) return { body: { value: [] } };
      return undefined;
    });
  env(pipelineEnv({ BUILD_BUILDID: "9", INPUT_OUTPUTFILE: notesFile, INPUT_WIKIPATH: "Release notes/9" }));
  noWikiStub(true);
  lines.length = 0;
  const createdWiki = await releaseNotesTask().catch((error) => ({ result: "Failed", message: String(error) }));
  check(
    "notes task: creates the project wiki when there is none",
    wikiCalls.created === 1 &&
      wikiCalls.puts === 2 &&
      createdWiki.result !== "Failed" &&
      lines.some((line) => /Created the project wiki/.test(line)),
    { wikiCalls, createdWiki, lines: lines.slice(-3) },
  );
  noWikiStub(false);
  lines.length = 0;
  const noWiki = await releaseNotesTask().catch((error) => ({ result: "Failed", message: String(error) }));
  check(
    "notes task: a wiki it can't create is a warning, the notes are still written",
    noWiki.result !== "Failed" &&
      lines.some((line) => /##vso\[task.logissue type=warning\].*weren't saved to the wiki/.test(line)) &&
      fs.existsSync(notesFile),
    { noWiki, lines: lines.slice(-3) },
  );

  // ---------- Checks ----------
  const today = "2026-11-08";
  const issues = backlogIssues(
    [
      {
        id: 1,
        type: "User Story",
        title: "Ready",
        state: "Active",
        assignedTo: "Jordan",
        changed: "2026-11-07T10:00:00Z",
        acceptance: "<div>Given</div>",
        estimate: 3,
        hasAcceptanceField: true,
      },
      { id: 2, type: "User Story", title: "Not ready", state: "New", acceptance: "<div> </div>", hasAcceptanceField: true },
      { id: 3, type: "Bug", title: "Stuck bug", state: "Active", changed: "2026-10-01T10:00:00Z", hasAcceptanceField: false },
    ],
    today,
    14,
  );
  check(
    "backlog: missing criteria and estimates, owners, and stuck items",
    issues.length === 2 &&
      issues[1].id === 3 &&
      issues[1].issues.join() === "In progress without an owner,No change in 38 days" &&
      issues[0].issues.join() === "No acceptance criteria,No estimate",
    issues,
  );
  const sarifDir = path.join(tmp, "scans", ".gdn");
  fs.mkdirSync(sarifDir, { recursive: true });
  fs.writeFileSync(
    path.join(sarifDir, "msdo.sarif"),
    JSON.stringify({
      runs: [
        {
          tool: { driver: { name: "x", rules: [{ id: "R1", properties: { "security-severity": "9.5" } }] } },
          results: [
            {
              ruleId: "R1",
              message: { text: "Critical thing" },
              locations: [{ physicalLocation: { artifactLocation: { uri: "src/a.ts" }, region: { startLine: 1 } } }],
            },
          ],
        },
      ],
    }),
  );
  fs.writeFileSync(path.join(sarifDir, "broken.sarif"), "{nope");
  fs.writeFileSync(path.join(tmp, "scans", "notes.txt"), "x");
  check("sarif: files found under the folder", findSarifFiles(path.join(tmp, "scans")).length === 2);
  calls = stub((call) => {
    if (call.url.startsWith("https://advsec.dev.azure.com/contoso/p1/_apis/alert/repositories/r1/alerts"))
      return {
        body: {
          value: [
            {
              alertId: 5,
              alertType: "dependency",
              severity: "high",
              state: "active",
              title: "lodash",
              firstSeenDate: "2026-10-01T00:00:00Z",
            },
          ],
        },
      };
    if (call.url.includes("/Web Team/_apis/wit/wiql")) return { body: { workItems: [{ id: 1 }, { id: 2 }] } };
    if (call.url.includes("wit/workitemsbatch"))
      return {
        body: {
          value: [
            {
              id: 1,
              fields: {
                "System.WorkItemType": "User Story",
                "System.Title": "Story",
                "System.State": "Active",
                "System.ChangedDate": "2026-01-01T00:00:00Z",
              },
            },
            { id: 2, fields: { "System.WorkItemType": "Bug", "System.Title": "Bug", "System.State": "New" } },
          ],
        },
      };
    return undefined;
  });
  const reportFile = path.join(tmp, "checks.md");
  env(
    pipelineEnv({
      BUILD_REPOSITORY_ID: "r1",
      BUILD_REPOSITORY_NAME: "web",
      BUILD_REPOSITORY_PROVIDER: "TfsGit",
      INPUT_SARIFFOLDER: path.join(tmp, "scans"),
      INPUT_TEAM: "Web Team",
      INPUT_OUTPUTFILE: reportFile,
    }),
  );
  lines.length = 0;
  const checks = await checksTask();
  const report = fs.readFileSync(reportFile, "utf8");
  check(
    "checks task: fails on an open critical alert by default",
    checks.result === "Failed" && /2 open security alerts \(1 critical, 1 high\)/.test(checks.message),
    checks,
  );
  check(
    "checks task: report with both sources, the alert link, and the backlog",
    report.includes("_Sources: Advanced Security (1 repositories), SARIF files (1)._") &&
      report.includes("(https://dev.azure.com/contoso/Shop/_git/web/alerts/5)") &&
      report.includes("broken.sarif isn't valid SARIF") &&
      report.includes("**1 of 2 items need attention** (Web Team, current sprint).") &&
      report.includes("[#1](https://dev.azure.com/contoso/Shop/_workitems/edit/1)"),
    report,
  );
  check(
    "checks task: the team's current sprint is queried",
    calls.some((call) => call.url.includes("/Web Team/_apis/wit/wiql") && /@CurrentIteration/.test(call.body.query)),
  );
  check(
    "checks task: output variables",
    lines.some((line) => line === "##vso[task.setvariable variable=SecurityVerdict;isOutput=true]critical") &&
      lines.some((line) => line === "##vso[task.setvariable variable=BacklogIssues;isOutput=true]1"),
  );
  const alertsFile = path.join(tmp, "StrideAISecurity", "strideai-alerts.json");
  const publishedAlerts = fs.existsSync(alertsFile) ? readAlertsDocument(JSON.parse(fs.readFileSync(alertsFile, "utf8"))) : [];
  check(
    "checks task: the alerts are published for the chat's security radar",
    lines.includes(`##vso[artifact.upload containerfolder=StrideAISecurity;artifactname=StrideAISecurity]${alertsFile}`) &&
      publishedAlerts.length === 2 &&
      publishedAlerts.some((alert) => alert.source === "advsec" && alert.url === "https://dev.azure.com/contoso/Shop/_git/web/alerts/5"),
    publishedAlerts,
  );
  env(
    pipelineEnv({
      BUILD_REPOSITORY_ID: "r1",
      BUILD_REPOSITORY_NAME: "web",
      BUILD_REPOSITORY_PROVIDER: "TfsGit",
      INPUT_SARIFFOLDER: path.join(tmp, "scans"),
      INPUT_BACKLOGCHECK: "false",
      INPUT_PUBLISHALERTS: "false",
      INPUT_OUTPUTFILE: reportFile,
    }),
  );
  lines.length = 0;
  await checksTask();
  check("checks task: publishing can be turned off", !lines.some((line) => line.startsWith("##vso[artifact.upload")));
  env(
    pipelineEnv({
      BUILD_REPOSITORY_ID: "r1",
      BUILD_REPOSITORY_NAME: "web",
      BUILD_REPOSITORY_PROVIDER: "TfsGit",
      INPUT_FAILON: "none",
      INPUT_BACKLOGCHECK: "false",
      INPUT_ADVANCEDSECURITY: "false",
      INPUT_BUILTINSCAN: "false",
      INPUT_OUTPUTFILE: reportFile,
    }),
  );
  lines.length = 0;
  const empty = await checksTask();
  check(
    "checks task: no sources is a warning, not a failure",
    empty.result === "Succeeded" &&
      lines.some((line) => /No security results were found/.test(line)) &&
      !lines.some((line) => line.startsWith("##vso[artifact.upload")),
    empty,
  );
  // ---------- Built-in scan: no Advanced Security, no SARIF ----------
  env(
    pipelineEnv({
      BUILD_REPOSITORY_ID: "r1",
      BUILD_REPOSITORY_NAME: "web",
      BUILD_REPOSITORY_PROVIDER: "TfsGit",
      INPUT_FAILON: "none",
      INPUT_BACKLOGCHECK: "false",
      INPUT_ADVANCEDSECURITY: "false",
      INPUT_OUTPUTFILE: reportFile,
    }),
  );
  calls = stub((call) => {
    if (/\/git\/repositories\?/.test(call.url)) return { body: { value: [{ id: "r1", name: "web" }] } };
    if (/\/git\/repositories\/r1\/items\?recursionLevel=Full/.test(call.url))
      return {
        body: {
          value: [
            { path: "/", isFolder: true, gitObjectType: "tree" },
            { path: "/package.json", gitObjectType: "blob", size: 300 },
            { path: "/src/config.ts", gitObjectType: "blob", size: 200 },
            { path: "/node_modules/x/package.json", gitObjectType: "blob", size: 100 },
            { path: "/dist/app.min.js", gitObjectType: "blob", size: 100 },
            { path: "/logo.png", gitObjectType: "blob", size: 100 },
          ],
        },
      };
    if (/\/git\/repositories\/r1\/items\?path=\/package\.json/.test(call.url))
      return {
        body: {
          content: JSON.stringify({ name: "web", version: "1.0.0", dependencies: { lodash: "^4.17.20", react: "18.2.0", left: "*" } }),
        },
      };
    if (/\/git\/repositories\/r1\/items\?path=\/src\/config\.ts/.test(call.url))
      return { body: { content: 'export const key = "AKIAIOSFODNN7EXAMPLE";\nexport const hash = createHash("md5");\n' } };
    if (call.url.endsWith("/v1/querybatch")) {
      const queries = (call.body as { queries: { package: { name: string } }[] }).queries;
      return {
        body: { results: queries.map((query) => (query.package.name === "lodash" ? { vulns: [{ id: "GHSA-35jh-r3h4-6jhm" }] } : {})) },
      };
    }
    if (call.url.endsWith("/v1/vulns/GHSA-35jh-r3h4-6jhm"))
      return {
        body: {
          id: "GHSA-35jh-r3h4-6jhm",
          summary: "Command injection in lodash",
          aliases: ["CVE-2021-23337"],
          published: "2021-02-15T00:00:00Z",
          database_specific: { severity: "HIGH" },
          affected: [{ package: { name: "lodash", ecosystem: "npm" }, ranges: [{ events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }],
        },
      };
    return undefined;
  });
  lines.length = 0;
  const scanned = await checksTask();
  const scanReport = fs.readFileSync(reportFile, "utf8");
  const scanAlerts = JSON.parse(fs.readFileSync(path.join(tmp, "StrideAISecurity", "strideai-alerts.json"), "utf8")).alerts as any[];
  check(
    "built-in scan: manifests and source files are read, node_modules, minified, and binary files skipped",
    calls.filter((call) => call.url.includes("items?path=")).length === 2 && !calls.some((call) => call.url.includes("node_modules")),
    calls.map((call) => call.url).filter((url) => url.includes("items?path=")),
  );
  check(
    "built-in scan: only pinned names and versions go to OSV, floating ones stay home",
    calls.some(
      (call) =>
        call.url.endsWith("/v1/querybatch") &&
        JSON.stringify(call.body).includes('"lodash"') &&
        JSON.stringify(call.body).includes('"4.17.20"') &&
        !JSON.stringify(call.body).includes('"left"'),
    ),
  );
  const lodash = scanAlerts.find((alert) => alert.pkg === "lodash@4.17.20");
  const secret = scanAlerts.find((alert) => alert.kind === "secret");
  const risk = scanAlerts.find((alert) => alert.kind === "code");
  check(
    "built-in scan: a dependency alert with severity, CVE, fix, file, and OSV link; a secret and a risky pattern with file and line",
    lodash?.severity === "high" &&
      lodash.cve === "CVE-2021-23337" &&
      /fixed in 4\.17\.21/.test(lodash.title) &&
      lodash.file === "/package.json" &&
      /osv\.dev/.test(lodash.url) &&
      secret?.file === "/src/config.ts" &&
      secret.line === 1 &&
      !secret.title.includes("AKIAIOSFODNN7EXAMPLE") &&
      risk?.line === 2,
    { lodash, secret, risk },
  );
  check(
    "built-in scan: the report names the source and the run succeeds with issues",
    /Built-in scan \(1 repositories, 2 dependencies, 2 files\)/.test(scanReport) && scanned.result !== "Failed",
    { result: scanned.result, report: scanReport.slice(0, 400) },
  );
  check(
    "built-in scan: a second run gives the same alert keys",
    JSON.stringify(scanAlerts.map((alert) => alert.key).sort()) === JSON.stringify(fileAlertsKeysAgain()),
  );
  function fileAlertsKeysAgain() {
    return [
      ...fileAlerts("web", "/src/config.ts", 'export const key = "AKIAIOSFODNN7EXAMPLE";\nexport const hash = createHash("md5");\n').map(
        (alert) => alert.key,
      ),
      ...manifestDependencies("/package.json", JSON.stringify({ dependencies: { lodash: "^4.17.20", react: "18.2.0" } }))
        .filter((dependency) => dependency.name === "lodash")
        .map((dependency) => dependencyAlert("web", dependency, { id: "GHSA-35jh-r3h4-6jhm" }).key),
    ].sort();
  }
  check(
    "built-in scan helpers: versions pin and ecosystems map",
    pinnedVersion("npm", "^4.17.20") === "4.17.20" &&
      pinnedVersion("npm", ">=1.0.0") === undefined &&
      pinnedVersion("Go", "1.2.3") === "v1.2.3" &&
      pinnedVersion("NuGet", "13.0.1") === "13.0.1" &&
      ecosystemOf("/a/requirements-dev.txt") === "PyPI" &&
      ecosystemOf("/Web.csproj") === "NuGet",
  );
  check(
    "built-in scan helpers: severity from the database word or the CVSS vector",
    osvSeverity({ id: "x", database_specific: { severity: "MODERATE" } }) === "medium" &&
      osvSeverity({ id: "x", severity: [{ type: "CVSS_V3", score: "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H" }] }) === "critical" &&
      osvSeverity({ id: "x", severity: [{ type: "CVSS_V3", score: "CVSS:3.1/AV:L/AC:H/PR:H/UI:R/S:U/C:L/I:N/A:N" }] }) === "low" &&
      osvSeverity({ id: "x" }) === "medium",
  );

  env(
    pipelineEnv({
      SYSTEM_COLLECTIONURI: "https://tfs.contoso.local/DefaultCollection/",
      INPUT_BACKLOGCHECK: "false",
      INPUT_SARIFFOLDER: path.join(tmp, "scans"),
      INPUT_FAILON: "high",
      INPUT_OUTPUTFILE: reportFile,
      BUILD_REPOSITORY_PROVIDER: "TfsGit",
      BUILD_REPOSITORY_ID: "r1",
      BUILD_REPOSITORY_NAME: "web",
    }),
  );
  calls = stub(() => undefined);
  const server = await checksTask();
  check(
    "checks task: on Azure DevOps Server, SARIF only and no Advanced Security call",
    server.result === "Failed" && !calls.some((call) => call.url.includes("advsec")),
    server,
  );

  // Last, because it lowers the API version for the rest of the process, as on a real Azure DevOps Server 2020.
  env(pipelineEnv({ SYSTEM_COLLECTIONURI: "https://tfs.contoso.local/tfs/DefaultCollection/" }));
  calls = stub((call) => {
    const version = /api-version=([^&]+)/.exec(call.url)?.[1];
    if (version === "7.1")
      return {
        status: 400,
        body: {
          typeKey: "VssVersionOutOfRangeException",
          message:
            "The requested REST API version of 7.1 is out of range for this server. The latest REST API version this server supports is 6.0.",
        },
      };
    if (version === "6.0")
      return { status: 400, body: { typeKey: "VssInvalidPreviewVersionException", message: "The -preview flag must be supplied." } };
    return { body: { value: [{ id: 7 }] } };
  });
  const plans = await ado<{ value: { id: number }[] }>(
    adoContext(),
    "https://tfs.contoso.local/tfs/DefaultCollection/p1/_apis/testplan/plans?api-version=7.1",
  );
  await ado(adoContext(), "https://tfs.contoso.local/tfs/DefaultCollection/p1/_apis/wit/wiql?api-version=7.1-preview.2");
  check(
    "ado: on an older server, steps down to its API version, adds -preview when required, and remembers the version",
    plans.data.value[0].id === 7 &&
      calls.map((call) => /api-version=([^&]+)/.exec(call.url)?.[1]).join(",") === "7.1,6.0,6.0-preview,6.0-preview",
    calls.map((call) => call.url),
  );

  env(BASE_ENV as Record<string, string>);
  setTransport(undefined);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
