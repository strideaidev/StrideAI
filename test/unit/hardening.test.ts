import { checkTemplateSafety, readTemplate } from "../../src/features/documents/office";
import { safeHref } from "../../src/lib/safeUrl";
import { mayCarryAdoToken } from "../../src/platform/ado/core";
import { cleanUsageDocument, summarizeUsage } from "../../src/features/usage/usage";
import { utf8, zip } from "../../src/lib/zip";
import { executeTool, readOnlyRunTool } from "../../src/assistant/agent";
import { DecisionDeps, runDecision } from "../../src/assistant/approvals";
import { DEFAULT_SAFETY } from "../../src/settings/settingsStore";
import { DEFAULT_FEATURES } from "../../src/features/switchboard/features";
import { toolSwitchedOff } from "../../src/features/switchboard/toolSwitch";
import { BUILT_IN_SKILL_IDS, skillTurningOff } from "../../src/assistant/skills";
import { maskedPassage, setEmbeddingSecretRules } from "../../src/features/wikiSearch/semantic";
import { BUILT_IN_RULES, customRules } from "../../src/assistant/redact";
import * as fs from "fs";
import * as path from "path";
import { describeStart, finishStart, markStart, readStartTimes, resetStartForTests } from "../../src/platform/startTimes";

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700));
  }
}
const throws = (run: () => unknown, pattern: RegExp) => {
  try {
    run();
    return false;
  } catch (error) {
    return pattern.test(String(error));
  }
};

(async () => {
  // ---------- Azure DevOps token ----------
  check(
    "token: goes to the collection and to Azure DevOps Services hosts",
    mayCarryAdoToken("https://dev.azure.com/contoso/_apis/projects", ["https://dev.azure.com/contoso/"]) &&
      mayCarryAdoToken("https://almsearch.dev.azure.com/contoso/_apis/search", ["https://dev.azure.com/contoso/"]) &&
      mayCarryAdoToken("https://contoso.visualstudio.com/_apis/projects", []) &&
      mayCarryAdoToken("http://tfs:8080/tfs/DefaultCollection/_apis/projects", ["", "http://tfs:8080/tfs/DefaultCollection/"]),
  );
  check(
    "token: never goes to another host, a look-alike, or plain http on Services",
    [
      "https://evil.example/_apis/projects",
      "https://dev.azure.com.evil.example/x",
      "https://evilvisualstudio.com/x",
      "http://dev.azure.com/contoso/_apis/projects",
      "http://tfs:8081/tfs/x",
      "not a url",
    ].every((url) => !mayCarryAdoToken(url, ["https://dev.azure.com/contoso/", "http://tfs:8080/tfs/DefaultCollection/"])),
  );

  // ---------- Links ----------
  check(
    "links: http and https pass",
    safeHref("https://dev.azure.com/contoso/Shop/_workitems/edit/1") === "https://dev.azure.com/contoso/Shop/_workitems/edit/1" &&
      safeHref("http://tfs:8080/tfs/x") === "http://tfs:8080/tfs/x",
  );
  check(
    "links: script and data schemes are dropped",
    [
      "javascript:alert(1)",
      " JaVaScRiPt:alert(1)",
      "data:text/html,<script>x</script>",
      "vbscript:msgbox",
      "blob:https://x/1",
      "file:///etc/passwd",
      "//evil.example",
      "",
      42,
      undefined,
    ].every((value) => safeHref(value) === undefined),
  );

  // ---------- Usage documents written by anyone ----------
  check(
    "usage: junk documents are dropped",
    [null, "x", 5, {}, { id: "a", projectId: "p", userId: "u", month: "nope" }].every((value) => cleanUsageDocument(value) === undefined),
  );
  const dirty = cleanUsageDocument({
    id: "p1-u1-2026-11",
    projectId: "p1",
    userId: "u1",
    userName: "Jordan",
    month: "2026-11",
    updatedAt: "soon",
    models: { "c1/gpt": { label: "GPT", answers: "9", input: -5, output: 1e30 }, weird: "string", nil: null },
    days: { "01": { "c1/gpt": [1, "x", 3] }, bad: { x: [1] } },
    hours: { "1-9": 2, "1-10": "y" },
    actions: { "01": { workItemsCreated: 2, x: {} } },
    prompts: "nope",
  });
  check(
    "usage: fields get the right shape and numbers are safe",
    !!dirty &&
      dirty.models["c1/gpt"].answers === 0 &&
      dirty.models["c1/gpt"].input === 0 &&
      dirty.models["c1/gpt"].output === 1e12 &&
      dirty.models.weird.answers === 0 &&
      JSON.stringify(dirty.days) === JSON.stringify({ "01": { "c1/gpt": [1, 0, 3, 0, 0] } }) &&
      dirty.hours!["1-10"] === 0 &&
      JSON.stringify(dirty.prompts) === "{}" &&
      dirty.updatedAt === 0,
    dirty,
  );
  check("usage: summaries of cleaned documents don't crash", Array.isArray(summarizeUsage([dirty!])));
  const many = cleanUsageDocument({
    id: "a",
    projectId: "p",
    userId: "u",
    month: "2026-11",
    models: Object.fromEntries(Array.from({ length: 5000 }, (_, index) => [`m${index}`, { answers: 1 }])),
  });
  check("usage: huge documents are capped", Object.keys(many!.models).length === 400);

  // ---------- Word templates anyone could replace ----------
  const docx = (extra: [string, string][]) =>
    new Map<string, Uint8Array<ArrayBuffer>>([
      ["[Content_Types].xml", utf8("<Types/>")],
      ["word/document.xml", utf8("<w:document><w:body><w:p><w:r><w:t>{{title}}</w:t></w:r></w:p></w:body></w:document>")],
      [
        "word/_rels/document.xml.rels",
        utf8(
          '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://contoso.com" TargetMode="External"/></Relationships>',
        ),
      ],
      ...extra.map(([name, value]) => [name, utf8(value)] as [string, Uint8Array<ArrayBuffer>]),
    ]);
  check("templates: a plain template with a hyperlink is fine", !throws(() => checkTemplateSafety(docx([])), /./));
  check(
    "templates: a remote attached template is refused",
    throws(
      () =>
        checkTemplateSafety(
          docx([
            [
              "word/_rels/settings.xml.rels",
              '<Relationships><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="https://evil.example/t.dotm" TargetMode="External"/></Relationships>',
            ],
          ]),
        ),
      /outside the document/,
    ),
  );
  check(
    "templates: a remote image is refused",
    throws(
      () =>
        checkTemplateSafety(
          docx([
            [
              "word/_rels/header1.xml.rels",
              "<Relationships><Relationship TargetMode='External' Id='r2' Type='http://schemas.openxmlformats.org/officeDocument/2006/relationships/image' Target='\\\\evil\\share\\x.png'/></Relationships>",
            ],
          ]),
        ),
      /outside the document/,
    ),
  );
  check(
    "templates: INCLUDEPICTURE and DDE fields are refused",
    throws(
      () =>
        checkTemplateSafety(
          docx([["word/footer1.xml", '<w:ftr><w:r><w:instrText> INCLUDEPICTURE "http://evil/x.png" \\d </w:instrText></w:r></w:ftr>']]),
        ),
      /INCLUDE, LINK, or DDE/,
    ) &&
      throws(
        () => checkTemplateSafety(docx([["word/document.xml", '<w:fldSimple w:instr=" DDEAUTO c:\\\\windows\\\\system32\\\\cmd.exe "/>']])),
        /INCLUDE, LINK, or DDE/,
      ),
  );
  check(
    "templates: macros are refused",
    throws(() => checkTemplateSafety(docx([["word/vbaProject.bin", "x"]])), /macros/),
  );
  let uploadProblem = "";
  await readTemplate(
    zip(
      docx([
        [
          "word/_rels/settings.xml.rels",
          '<Relationships><Relationship Type="x/attachedTemplate" Target="https://evil.example/t.dotm" TargetMode="External"/></Relationships>',
        ],
      ]),
    ),
  ).catch((error) => {
    uploadProblem = String(error);
  });
  check("templates: refused at upload too", /outside the document/.test(uploadProblem));

  // ---------- Shared settings come only from the protected property ----------
  const settingsSource = fs.readFileSync(path.join(__dirname, "../../src/settings/settingsStore.ts"), "utf8");
  const loader = settingsSource.slice(
    settingsSource.indexOf("async function loadSharedSettings"),
    settingsSource.indexOf("export async function hasProjectSettings"),
  );
  check(
    "settings: no fallback to member-writable extension data or browser storage",
    loader.length > 0 && !/readDocument|localStorage/.test(loader),
  );

  // ---------- A tool never changes Azure DevOps through another tool ----------
  // ---------- Approvals ----------
  // The guardrails for an approved change live in one module, so they can be checked without the chat page.
  const pageSettings = (modes: Record<string, string> = {}) =>
    ({ shared: { safety: { ...DEFAULT_SAFETY, modes }, features: DEFAULT_FEATURES }, canManage: false }) as never;
  const project = { id: "p1", name: "Contoso", collectionUri: "https://dev.azure.com/contoso/" } as never;
  const calls: string[] = [];
  const deps = (fresh: unknown, output = '{"updated":true}'): DecisionDeps => ({
    loadSettings: async () => {
      if (fresh instanceof Error) throw fresh;
      return fresh as never;
    },
    execute: async (ctx, name) => {
      calls.push(name);
      try {
        await ctx.roleAuthorize?.("qa-quality" as never);
      } catch (error) {
        return JSON.stringify({ error: String(error) });
      }
      return output;
    },
    snapshot: async () => ({ kind: "workItems", ids: [1], before: [] }) as never,
    capture: async () => ({ kind: "workItems" }) as never,
    recordAction: async () => undefined as never,
    recordActivity: async () => undefined,
  });
  const decision = (approve: boolean, settings = pageSettings()) => ({
    ctx: { project } as never,
    project,
    user: { id: "u1", name: "Ana" },
    settings,
    action: { toolCallId: "c1", name: "update_work_item", args: { id: 1 } },
    approve,
    chatTitle: "Test",
  });
  const declined = await runDecision(decision(false), deps(pageSettings()));
  check("approval: a declined change never runs", JSON.parse(declined.output).declined === true && !calls.length);
  const turnedOff = await runDecision(decision(true), deps(pageSettings({ workItemsUpdated: "off" })));
  check(
    "approval: settings read again on approval win over the page's",
    turnedOff.refused === "off" && !calls.length && turnedOff.settings !== decision(true).settings,
  );
  const unreadable = await runDecision(
    decision(true, pageSettings({ workItemsUpdated: "managers" })),
    deps({ ...(pageSettings() as object), problem: "offline" }),
  );
  check("approval: settings that can't be read never loosen the page's guardrails", unreadable.refused === "managers" && !calls.length);
  const ran = await runDecision(decision(true), deps(pageSettings()));
  check("approval: an allowed change runs once and can be undone", calls.length === 1 && !!ran.record && !ran.refused);
  const unverified = await runDecision(decision(true), deps(new Error("offline")));
  check(
    "approval: role pack changes need settings read fresh",
    /Cannot verify current project controls/.test(unverified.output) && !unverified.record,
    unverified.output,
  );

  // ---------- Features switches ----------
  // Every way of running a tool goes through executeTool, so a pinned result or widget can't run a tool that is off.
  const safeOff = JSON.parse(await executeTool({ features: { ...DEFAULT_FEATURES, off: ["safe"] } } as never, "get_wsjf", {}));
  check("switch: a tool of a skill that is off is refused", /turned off/.test(String(safeOff.error)), safeOff);
  check("switch: core tools stay on with every skill off", skillTurningOff("get_work_item", BUILT_IN_SKILL_IDS) === undefined);
  check("switch: nothing is off by default", !skillTurningOff("get_wsjf", []) && !toolSwitchedOff(DEFAULT_FEATURES, "get_real_time"));
  check(
    "switch: Real time, Catch me up, Delivery and test execution follow their switches",
    !!toolSwitchedOff({ ...DEFAULT_FEATURES, realTime: false }, "get_real_time") &&
      !!toolSwitchedOff({ ...DEFAULT_FEATURES, deliveryTrack: false }, "get_delivery") &&
      !!toolSwitchedOff({ ...DEFAULT_FEATURES, deliveryTrack: false }, "catch_me_up") &&
      !!toolSwitchedOff({ ...DEFAULT_FEATURES, testTracker: false }, "get_test_execution") &&
      !toolSwitchedOff({ ...DEFAULT_FEATURES, realTime: false }, "get_maturity"),
  );

  const nested = JSON.parse(await readOnlyRunTool({} as never)("update_work_item", { id: 1, fields: { "System.State": "Closed" } }));
  check("tools: a tool can't run a change through another tool", /approval/.test(String(nested.error)), nested);

  // ---------- Wiki passages are masked before they reach the embedding model ----------
  // Built at run time so the repository's own secret scan doesn't flag the sample.
  const sampleKey = ["AKIA", "IOSFODNN7EXAMPLE"].join("");
  const passage = maskedPassage(`Deploy notes\nUse key ${sampleKey} with the staging bucket.`);
  check("wiki: secrets masked before embedding", !passage.includes(sampleKey) && passage.includes("staging bucket"), passage);
  setEmbeddingSecretRules([...BUILT_IN_RULES, ...customRules([{ id: "1", name: "Ticket code", pattern: "CNTSO-\\d{6}" }])]);
  const custom = maskedPassage("Use CNTSO-123456 for the vendor portal.");
  check("wiki: the project's custom secret rules apply too", !custom.includes("CNTSO-123456"), custom);
  setEmbeddingSecretRules([]);
  check("wiki: nothing masked when the project turned Hide secrets off", maskedPassage(`key ${sampleKey}`).includes(sampleKey));
  setEmbeddingSecretRules(BUILT_IN_RULES);

  // Start-up timings: each page keeps its last start, steps are shown as the time each one took.
  const stored = new Map<string, string>();
  const realStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  };
  resetStartForTests();
  markStart("scripts");
  markStart("connect");
  finishStart("details box");
  finishStart("details box again");
  const starts = readStartTimes();
  check("start: one record for the page, later finishes ignored", starts.length === 1 && starts[0].page === "details box", starts);
  check(
    "start: steps end with show and line reads in seconds",
    starts[0].steps.map((entry) => entry.step).join(",") === "scripts,connect,show" &&
      /^\d+\.\d s \(scripts /.test(describeStart(starts[0])),
    describeStart(starts[0]),
  );
  check(
    "start: step times are the gaps between marks",
    describeStart({
      page: "x",
      when: "",
      total: 3500,
      steps: [
        { step: "a", at: 500 },
        { step: "b", at: 3000 },
        { step: "show", at: 3500 },
      ],
    }) === "3.5 s (a 0.5 s, b 2.5 s, show 0.5 s)",
  );
  stored.set("strideai.startTimes", "not json");
  check("start: unreadable storage gives no records", readStartTimes().length === 0);
  (globalThis as any).localStorage = realStorage;

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
