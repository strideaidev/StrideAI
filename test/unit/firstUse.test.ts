// The core tools' code loads the first time one of them runs. These checks keep three promises: every tool still answers
// on first use, a download that fails ends in a clear error and a later call works again, and nothing that loads with
// the page pulls the tool code back into the first download.
import * as fs from "fs";
import * as path from "path";
import { executeTool, WRITE_TOOLS } from "../../src/assistant/agent";
import { lazyToolModule, TOOL_CODE_UNAVAILABLE } from "../../src/assistant/lazyModule";
import { TOOL_MODULES } from "../../src/assistant/toolRegistry";
import type { AgentContext, ToolContext, ToolModule } from "../../src/assistant/toolkit";
import * as lazy from "./firstUse.modules";
import type { AdoProject } from "../../src/platform/ado";

(globalThis as any).document ??= { documentElement: { lang: "en" } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 900));
  }
}

const project: AdoProject = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
const agentCtx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada Tester",
  userId: "ada",
  uiLanguage: "en",
  contentLanguage: "",
};
const ctx: ToolContext = { ...agentCtx, runTool: (tool, args) => executeTool(agentCtx, tool, args) };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const echo: ToolModule = {
  tools: [],
  label: (name) => name,
  run: async (_ctx, name) => {
    if (name === "broken") throw new Error("Work item 7 was not found.");
    return { ran: name };
  },
};

async function downloads() {
  // A slow connection: two tools asked for together wait for the same download instead of starting two.
  let started = 0;
  const slow = lazyToolModule(
    { tools: [], label: (name) => name },
    async () => {
      started++;
      await pause(150);
      return echo;
    },
    1,
  );
  const both = await Promise.all([slow.run(ctx, "first", {}), slow.run(ctx, "second", {})]);
  check("slow connection: both calls answer once the code arrives", JSON.stringify(both) === '[{"ran":"first"},{"ran":"second"}]', both);
  check("slow connection: the code is downloaded once", started === 1, started);
  await slow.run(ctx, "third", {});
  check("later calls reuse the downloaded code", started === 1, started);

  // One dropped request is retried without anyone noticing.
  let attempts = 0;
  const flaky = lazyToolModule(
    { tools: [], label: (name) => name },
    async () => {
      if (++attempts === 1) throw new Error("Loading chunk core-tools failed.");
      return echo;
    },
    1,
  );
  check("one failed download is retried by itself", JSON.stringify(await flaky.run(ctx, "first", {})) === '{"ran":"first"}');
  check("the retry is a second download", attempts === 2, attempts);

  // The connection is down: the call ends with a clear error, and works again once the connection is back.
  let online = false;
  let tries = 0;
  const offline = lazyToolModule(
    { tools: [], label: (name) => name },
    async () => {
      tries++;
      if (!online) throw new Error("Loading chunk core-tools failed.");
      return echo;
    },
    1,
  );
  const failed = await Promise.race([
    offline.run(ctx, "first", {}).catch((error: Error) => error.message),
    pause(2000).then(() => "stalled"),
  ]);
  check("a download that keeps failing ends in a clear error, not a stall", failed === TOOL_CODE_UNAVAILABLE, failed);
  check(
    "the error says nothing was changed and what to do",
    /Nothing was changed/.test(TOOL_CODE_UNAVAILABLE) && /reload/.test(TOOL_CODE_UNAVAILABLE),
  );
  check("it was tried twice before giving up", tries === 2, tries);
  online = true;
  check("the next call downloads again and works", JSON.stringify(await offline.run(ctx, "first", {})) === '{"ran":"first"}');

  // A tool's own error is not a download problem.
  const own = await slow.run(ctx, "broken", {}).catch((error: Error) => error.message);
  check("a tool's own error passes through unchanged", own === "Work item 7 was not found.", own);
  check("and does not start a new download", started === 1, started);
}

async function coreTools() {
  const pairs = lazy.CORE;
  check("all eleven core modules are covered", pairs.length === 11, pairs.length);
  const mismatched = pairs
    .filter(({ onPage, code }) => onPage.tools !== code.tools || onPage.label !== code.label || onPage.writeTools !== code.writeTools)
    .map(({ name }) => name);
  check("the model sees exactly the tools the code runs (same definitions, labels and write list)", !mismatched.length, mismatched);
  const unregistered = pairs.filter(({ onPage }) => !TOOL_MODULES.includes(onPage)).map(({ name }) => name);
  check("the registry uses the first-use modules", !unregistered.length, unregistered);

  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ count: 0, value: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  const names = pairs.flatMap(({ onPage }) => onPage.tools.map((tool) => tool.function.name));
  const unanswered: string[] = [];
  const notLoaded: string[] = [];
  const stalled: string[] = [];
  for (const { onPage } of pairs) {
    for (const tool of onPage.tools) {
      const name = tool.function.name;
      // Empty arguments: a tool either answers or says which argument it needs. Both mean its code ran.
      const outcome = await Promise.race([
        onPage.run(ctx, name, {}).then(
          (value) => (value === undefined ? "unanswered" : "ran"),
          (error: Error) => (error.message === TOOL_CODE_UNAVAILABLE ? "not loaded" : "ran"),
        ),
        pause(3000).then(() => "stalled"),
      ]);
      if (outcome === "unanswered") unanswered.push(name);
      if (outcome === "not loaded") notLoaded.push(name);
      if (outcome === "stalled") stalled.push(name);
    }
  }
  check(`first use: the code of all ${names.length} core tools loads`, names.length > 60 && !notLoaded.length, notLoaded);
  check("first use: every core tool is handled by its module", !unanswered.length, unanswered);
  check("first use: no core tool is left without an answer or an error", !stalled.length, stalled);

  const viaAgent = JSON.parse(await executeTool(agentCtx, "get_work_item", { id: 101 }));
  check("first use through the agent: a read tool reaches Azure DevOps", !/failed to download/.test(JSON.stringify(viaAgent)), viaAgent);
  check("write tools still need approval", WRITE_TOOLS.has("create_work_items") && WRITE_TOOLS.has("save_wiki_page"));
  globalThis.fetch = previousFetch;
}

function firstDownload() {
  const SRC = path.join(__dirname, "../../src");
  const sources = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return sources(full);
      return /\.tsx?$/.test(entry.name) ? [full] : [];
    });
  const core = lazy.CORE.map(({ name }) => name).join("|");
  const direct = new RegExp(`from\\s+"[^"]*/tools/(?:${core})"`);
  const toolFolder = path.join(SRC, "assistant", "tools");
  const offenders = sources(SRC)
    .filter((file) => path.dirname(file) !== toolFolder && direct.test(fs.readFileSync(file, "utf8")))
    .map((file) => path.relative(SRC, file));
  check(
    "nothing outside the tool files imports a core tool's code directly (shared parts live in tools/shared.ts)",
    !offenders.length,
    offenders,
  );
  const shared = fs.readFileSync(path.join(toolFolder, "shared.ts"), "utf8");
  check("tools/shared.ts does not import the tool code either", !/from\s+"\.\/(?!definitions\/)/.test(shared));
}

void (async () => {
  await downloads();
  await coreTools();
  firstDownload();
  if (failures) {
    console.log(`${failures} check(s) failed`);
    process.exit(1);
  }
  process.exit(0);
})();
