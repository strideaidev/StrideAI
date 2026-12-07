// Teammates and playbooks: parsing agent.md and skill.md, loading them from repositories, and how they change a chat.
import * as React from "react";
import * as fs from "fs";
import * as path from "path";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { buildSystemPrompt } from "../../src/assistant/prompt";
import { AgentContext } from "../../src/assistant/toolkit";
import { ApiMessage } from "../../src/assistant/chatClient";
import {
  allSkills,
  chooseSkills,
  LOAD_SKILLS,
  loadSkills,
  registerPlaybooks,
  selectTools,
  SKILL_IDS,
  SKILLS,
} from "../../src/assistant/skills";
import { fileId, FileSource, KnownNames, parseFrontMatter, parsePlaybook, parseTeammate } from "../../src/features/teammates/spec";
import { loadTeammateLibrary } from "../../src/features/teammates/loader";
import {
  deleteLibraryFile,
  libraryFileName,
  libraryPath,
  listLibraryFiles,
  saveLibraryFile,
} from "../../src/features/teammates/libraryStore";
import { LibraryEditor, suggestId, validateDraft } from "../../src/features/teammates/libraryEditor";
import { teammateTools } from "../../src/features/teammates/tools";
import { teammatePrompt } from "../../src/features/teammates/teammatePrompt";
import { TeammateBar } from "../../src/features/teammates/teammateBar";
import { normalizeTeammates } from "../../src/settings/settingsStore";
import { setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

const known: KnownNames = {
  tools: new Set(TOOLS.map((tool) => tool.function.name)),
  writeTools: WRITE_TOOLS,
  skills: new Set<string>(SKILL_IDS),
};
const source = (path: string): FileSource => ({ repository: "Fabrikam", repositoryId: "r1", path, commit: "abc123def456" });

// ---- Front matter ----
const parsed = parseFrontMatter(
  `---\nname: Product Owner\ndescription: "Keeps the backlog ready"\ntools: [get_work_item, run_query]\nskills:\n  - backlog\n  - story-splitting\nlanguage: de # comment\n---\n\nBody line 1\n\nBody line 2\n`,
);
check("front matter: scalars", parsed.meta.name === "Product Owner" && parsed.meta.description === "Keeps the backlog ready", parsed.meta);
check(
  "front matter: inline list",
  Array.isArray(parsed.meta.tools) && (parsed.meta.tools as string[]).join() === "get_work_item,run_query",
  parsed.meta.tools,
);
check(
  "front matter: block list",
  Array.isArray(parsed.meta.skills) && (parsed.meta.skills as string[]).join() === "backlog,story-splitting",
  parsed.meta.skills,
);
check("front matter: comment stripped", parsed.meta.language === "de", parsed.meta.language);
check("front matter: body kept", parsed.body === "Body line 1\n\nBody line 2", parsed.body);
check(
  "front matter: none means whole file is body",
  parseFrontMatter("Just text").body === "Just text" && Object.keys(parseFrontMatter("Just text").meta).length === 0,
);
check("front matter: CRLF files parse", parseFrontMatter("---\r\nname: X\r\n---\r\nBody").meta.name === "X");

// ---- IDs ----
check("id: folder name for agent.md", fileId("/.strideai/agents/product-owner/agent.md", "agent") === "product-owner");
check("id: file name otherwise", fileId("/.strideai/agents/QA-Lead.md", "agent") === "qa-lead");
check("id: folder name for skill.md", fileId("/.strideai/skills/story-splitting/skill.md", "skill") === "story-splitting");

// ---- Teammates ----
const po = parseTeammate(
  source("/.strideai/agents/product-owner/agent.md"),
  "---\nname: Product Owner\ndescription: Backlog health\ntools: [get_work_item, run_query, nonsense_tool]\nskills: [backlog, story-splitting]\n---\nAsk what outcome a request serves.",
  known,
);
check("teammate: parsed", po.teammate?.id === "product-owner" && po.teammate.name === "Product Owner", po);
check(
  "teammate: unknown tool dropped with an issue",
  po.teammate?.tools?.join() === "get_work_item,run_query" && po.issues.some((issue) => issue.includes("nonsense_tool")),
  po,
);
check("teammate: skills kept", po.teammate?.skills.join() === "backlog,story-splitting", po.teammate?.skills);

const readOnly = parseTeammate(source("/.strideai/agents/reviewer/agent.md"), "---\ntools: read-only\n---\nReview only.", known);
check(
  "teammate: read-only expands to tools that don't change Azure DevOps",
  !!readOnly.teammate?.tools?.length &&
    readOnly.teammate.tools.every((tool) => !WRITE_TOOLS.has(tool)) &&
    readOnly.teammate.tools.includes("get_work_item"),
  readOnly.teammate?.tools?.length,
);
check("teammate: name from folder when missing", readOnly.teammate?.name === "Reviewer");
check(
  "teammate: all tools when none listed",
  parseTeammate(source("/.strideai/agents/arch/agent.md"), "Architect.", known).teammate?.tools === undefined,
);
check("teammate: empty body rejected", !parseTeammate(source("/.strideai/agents/x/agent.md"), "---\nname: X\n---\n", known).teammate);
check(
  "teammate: a folder name becomes a slug id",
  parseTeammate(source("/.strideai/agents/Bad Name!/agent.md"), "Hello", known).teammate?.id === "bad-name",
);
check("teammate: an id with nothing usable is rejected", !parseTeammate(source("/.strideai/agents/!!!/agent.md"), "Hello", known).teammate);
const long = parseTeammate(source("/.strideai/agents/long/agent.md"), "x".repeat(20_000), known);
check(
  "teammate: long instructions cut with an issue",
  long.teammate?.instructions.length === 12_000 && long.issues.length === 1,
  long.issues,
);

// ---- Playbooks ----
const split = parsePlaybook(
  source("/.strideai/skills/story-splitting/skill.md"),
  "---\nname: Story splitting\ndescription: Split big stories\nmatch: [split, slice, estimat*]\ntools: [save_wiki_page]\n---\nSplit by workflow steps first.",
  known,
);
check("playbook: parsed", split.playbook?.id === "story-splitting" && split.playbook.tools?.join() === "save_wiki_page", split);
check(
  "playbook: match words",
  !!split.playbook?.match?.test("Can you split this story?") &&
    !!split.playbook.match.test("estimating is hard") &&
    !split.playbook.match.test("splitting hairs"),
  String(split.playbook?.match),
);
check("playbook: built-in skill name rejected", !parsePlaybook(source("/.strideai/skills/sprints/skill.md"), "x", known).playbook);

// ---- Starter pack ----
const examples = path.join(__dirname, "..", "..", "examples", ".strideai");
// Repository paths always use forward slashes, whatever the test runs on; path.join is only for reading the files.
const exampleFiles = (folder: string) => fs.readdirSync(path.join(examples, folder)).map((id) => `${folder}/${id}`);
for (const folder of exampleFiles("agents")) {
  const file = `/.strideai/${folder}/agent.md`;
  const result = parseTeammate(source(file), fs.readFileSync(path.join(examples, folder, "agent.md"), "utf8"), known);
  check(
    `starter pack: ${file} parses cleanly`,
    !!result.teammate && !result.issues.length && result.teammate.description.length > 0,
    result.issues,
  );
}
const starterPlaybooks: string[] = [];
for (const folder of exampleFiles("skills")) {
  const file = `/.strideai/${folder}/skill.md`;
  const result = parsePlaybook(source(file), fs.readFileSync(path.join(examples, folder, "skill.md"), "utf8"), known);
  check(`starter pack: ${file} parses cleanly`, !!result.playbook && !result.issues.length && !!result.playbook.match, result.issues);
  if (result.playbook) starterPlaybooks.push(result.playbook.id);
}
for (const folder of exampleFiles("agents")) {
  const result = parseTeammate(
    source(`/.strideai/${folder}/agent.md`),
    fs.readFileSync(path.join(examples, folder, "agent.md"), "utf8"),
    known,
  );
  const missing = result.teammate?.skills.filter((skill) => !known.skills.has(skill) && !starterPlaybooks.includes(skill)) || [];
  check(`starter pack: ${folder} only uses skills that exist`, !missing.length, missing);
}

// ---- Skills registry ----
registerPlaybooks([split.playbook!]);
check(
  "registry: playbook joins the skills",
  allSkills().some((skill) => skill.id === "playbook:story-splitting") && allSkills().length === SKILLS.length + 1,
);
const ask = (text: string): ApiMessage => ({ role: "user", content: text });
check(
  "registry: match words load the playbook",
  chooseSkills([ask("Please split #12 into smaller stories")]).has("playbook:story-splitting"),
);
check(
  "registry: teammate skills always load",
  chooseSkills([ask("hello")], undefined, ["backlog", "story-splitting"]).has("playbook:story-splitting") &&
    chooseSkills([ask("hello")], undefined, ["backlog"]).has("backlog"),
);
check("registry: unknown always-skills ignored", chooseSkills([ask("hello")], undefined, ["nope"]).size === 0);
const loadedViaTool = chooseSkills([
  ask("x"),
  {
    role: "assistant",
    content: null,
    tool_calls: [
      { id: "1", type: "function", function: { name: LOAD_SKILLS, arguments: JSON.stringify({ skills: ["playbook:story-splitting"] }) } },
    ],
  } as ApiMessage,
]);
check("registry: load_skills accepts the playbook id", loadedViaTool.has("playbook:story-splitting"));
const loadResult = loadSkills(["playbook:story-splitting"]);
check(
  "registry: loadSkills returns the playbook's tools",
  "loaded" in loadResult && loadResult.tools.join() === "save_wiki_page",
  loadResult,
);
const sent = selectTools(TOOLS, new Set(["playbook:story-splitting"]));
check(
  "registry: selected tools include the playbook's tool and load_skills",
  sent.some((tool) => tool.function.name === "save_wiki_page") && sent.some((tool) => tool.function.name === LOAD_SKILLS),
);
const loadTool = sent.find((tool) => tool.function.name === LOAD_SKILLS)!;
check("registry: load_skills enum lists the playbook", JSON.stringify(loadTool).includes("playbook:story-splitting"));

// ---- Prompt ----
const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
  teammate: po.teammate,
};
const prompt = buildSystemPrompt(ctx, { skills: new Set(["playbook:story-splitting"]) });
check(
  "prompt: teammate instructions included",
  prompt.includes('"Product Owner" teammate') && prompt.includes("Ask what outcome a request serves."),
);
check("prompt: teammate rules never replace safety", prompt.includes("never replace them"));
check("prompt: limited tools explained", prompt.includes("limited set of tools"));
check("prompt: playbook guide loaded", prompt.includes("Split by workflow steps first."));
check("prompt: without a teammate nothing changes", !buildSystemPrompt({ ...ctx, teammate: undefined }).includes("teammate"));
check("prompt: language hint", teammatePrompt({ ...po.teammate!, language: "German" }).includes("answer in German"));

// ---- Tool allowlist ----
const allowed = teammateTools(TOOLS, po.teammate);
check(
  "tools: teammate list intersects",
  allowed.length === 2 && allowed.every((tool) => ["get_work_item", "run_query"].includes(tool.function.name)),
);
check("tools: no list means all", teammateTools(TOOLS, undefined).length === TOOLS.length);
const blockedFirst = TOOLS.filter((tool) => tool.function.name !== "run_query");
check("tools: safety filter applies before the teammate's list", teammateTools(blockedFirst, po.teammate).length === 1);

// ---- Settings ----
check(
  "settings: normalize",
  JSON.stringify(normalizeTeammates({ enabled: false, repositories: [" A ", "A", 3, ""], wiki: false, wikiRoot: "Team/AI/" })) ===
    JSON.stringify({ enabled: false, repositories: ["A"], wiki: false, wikiRoot: "/Team/AI" }),
);
check(
  "settings: defaults",
  JSON.stringify(normalizeTeammates(undefined)) === JSON.stringify({ enabled: true, repositories: [], wiki: true, wikiRoot: "/StrideAI" }),
);

// ---- Bar ----
const bar = renderToStaticMarkup(
  React.createElement(TeammateBar, {
    teammates: [po.teammate!, readOnly.teammate!],
    active: "product-owner",
    disabled: false,
    onChange: () => undefined,
  }),
);
check(
  "bar: chips for StrideAI and each teammate",
  bar.includes(">StrideAI<") && bar.includes(">Product Owner<") && bar.includes(">Reviewer<"),
);
check(
  "bar: active teammate pressed",
  /aria-pressed="true"[^>]*>Product Owner</.test(bar) || /class="chip teammate-chip on"[^>]*>Product Owner</.test(bar),
  bar,
);

// ---- Loader against a stand-in for Azure DevOps ----
const repoFiles: Record<string, Record<string, string>> = {
  r1: {
    "/.strideai/agents/product-owner/agent.md": "---\nname: Product Owner\n---\nKeep the backlog healthy.",
    "/.strideai/agents/broken/agent.md": "---\nname: Broken\n---\n",
    "/.strideai/skills/story-splitting/skill.md": "---\nmatch: [split]\n---\nSplit by steps.",
    "/.strideai/README.md": "not a teammate",
  },
  r2: {
    "/.strideai/agents/product-owner/agent.md": "---\nname: Duplicate\n---\nI clash.",
    "/.strideai/agents/architect/agent.md": "---\nskills: [missing-playbook]\n---\nDesign things.",
  },
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const folderChecks: string[] = [];
const refChecks: string[] = [];
let manyRepos = 0;
let wikiGate: Promise<void> | undefined;
let running = 0;
let mostRunning = 0;
(globalThis as any).fetch = async (input: string) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  if (path.endsWith("/git/repositories")) {
    if (manyRepos)
      return json({
        value: Array.from({ length: manyRepos }, (_, index) => ({
          id: `m${index}`,
          name: `Many ${index}`,
          defaultBranch: "refs/heads/main",
        })),
      });
    return json({
      value: [
        { id: "r1", name: "Fabrikam", defaultBranch: "refs/heads/main" },
        { id: "r2", name: "Tools", defaultBranch: "refs/heads/main" },
        { id: "r3", name: "Empty" },
        { id: "r4", name: "NoFolder", defaultBranch: "refs/heads/main" },
      ],
    });
  }
  if (path.endsWith("/wiki/wikis")) await wikiGate;
  if (path.endsWith("/wiki/wikis")) return json({ value: [{ id: "w1", name: "Fabrikam.wiki", type: "projectWiki" }] });
  if (path.endsWith("/wiki/wikis/w1/pages")) {
    const page = url.searchParams.get("path") || "";
    if (url.searchParams.get("recursionLevel")) {
      if (page === "/StrideAI/Teammates")
        return json({
          path: page,
          subPages: [
            { path: "/StrideAI/Teammates/Scrum Master", remoteUrl: "https://w/sm" },
            { path: "/StrideAI/Teammates/Product Owner", remoteUrl: "https://w/po" },
          ],
        });
      if (page === "/StrideAI/Playbooks")
        return json({ path: page, subPages: [{ path: "/StrideAI/Playbooks/Retro format", remoteUrl: "https://w/retro" }] });
      return json({ message: "not found" }, 404);
    }
    const pages: Record<string, string> = {
      "/StrideAI/Teammates/Scrum Master":
        "```yaml\nname: Scrum Master\ndescription: Keeps the sprint flowing\nskills: [sprints]\n```\nYou help the team run its sprint.",
      "/StrideAI/Teammates/Product Owner": "---\nname: PO from wiki\n---\nWiki PO.",
      "/StrideAI/Playbooks/Retro format":
        "---\nname: Retro format\ndescription: How we run retrospectives\nmatch: [retro]\n---\nStart with what went well.",
    };
    return pages[page] ? json({ path: page, content: pages[page], remoteUrl: `https://w${page}` }) : json({ message: "not found" }, 404);
  }
  const repo = /repositories\/([^/]+)\//.exec(path)?.[1] || "";
  if (path.endsWith("/refs")) refChecks.push(repo);
  if (path.endsWith("/refs")) return json({ value: [{ name: "refs/heads/main", objectId: `commit-${repo}` }] });
  if (path.endsWith("/items")) {
    const files = repoFiles[repo] || {};
    const file = url.searchParams.get("path");
    if (file === "/.strideai") {
      folderChecks.push(repo);
      if (manyRepos) {
        running++;
        mostRunning = Math.max(mostRunning, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
      }
      return Object.keys(files).length ? json({ path: file, isFolder: true }) : json({ message: "TF401174: not found" }, 404);
    }
    if (file) {
      const content = files[file];
      return content === undefined ? json({ message: "not found" }, 404) : json({ content, contentMetadata: { isBinary: false } });
    }
    if (!Object.keys(files).length) return json({ message: `TF401174: The item '/.strideai' could not be found` }, 404);
    return json({
      value: [{ path: "/.strideai", isFolder: true }, ...Object.keys(files).map((item) => ({ path: item, isFolder: false }))],
    });
  }
  return json({ message: `unexpected ${path}` }, 500);
};

(async () => {
  const library = await loadTeammateLibrary(project, { enabled: true, repositories: [], wiki: true, wikiRoot: "/StrideAI" }, known);
  check(
    "loader: teammates from the wiki and every repository",
    library.teammates
      .map((teammate) => teammate.id)
      .sort()
      .join() === "architect,product-owner,scrum-master",
    library.teammates.map((teammate) => teammate.id),
  );
  const scrum = library.teammates.find((teammate) => teammate.id === "scrum-master");
  check(
    "loader: a wiki page with a yaml block is a teammate; its title is the slug id and its address is kept",
    scrum?.name === "Scrum Master" &&
      scrum.skills.includes("sprints") &&
      scrum.source.repository === "Wiki" &&
      scrum.source.url === "https://w/StrideAI/Teammates/Scrum Master",
    scrum,
  );
  check(
    "loader: the wiki wins over repositories on duplicate ids",
    library.teammates.find((teammate) => teammate.id === "product-owner")?.source.repository === "Wiki",
  );
  check(
    "loader: wiki playbook loaded with its match words",
    library.playbooks.some((playbook) => playbook.id === "retro-format" && playbook.match?.test("our retro")),
  );
  check(
    "loader: duplicate reported",
    library.issues.some((issue) => issue.message.includes("already exists")),
    library.issues,
  );
  check(
    "loader: empty file reported",
    library.issues.some((issue) => issue.path.includes("broken")),
    library.issues,
  );
  check(
    "loader: missing playbook reported",
    library.issues.some((issue) => issue.message.includes("missing-playbook")),
    library.issues,
  );
  check(
    "loader: playbooks loaded",
    library.playbooks.length === 2 && library.playbooks.some((playbook) => playbook.id === "story-splitting"),
  );
  check(
    "loader: repositories without the folder are quiet",
    !library.issues.some((issue) => issue.repository === "NoFolder") && library.sources.length === 3,
    library.sources,
  );
  check("loader: source commit recorded", library.teammates.find((teammate) => teammate.id === "architect")?.source.commit === "commit-r2");

  // ---- Quick to open: few requests, a few at a time, and what is found shows before the rest is read ----
  const ALL = { enabled: true, repositories: [], wiki: true, wikiRoot: "/StrideAI" };
  check(
    "loader: a repository without the folder costs one request, an empty one none",
    folderChecks.filter((id) => id === "r4").length === 1 && !refChecks.includes("r4") && !folderChecks.includes("r3"),
    { folderChecks, refChecks },
  );
  await loadTeammateLibrary(project, ALL, known);
  check("loader: the next page doesn't ask again", folderChecks.length === 3, folderChecks);
  await loadTeammateLibrary(project, ALL, known, true);
  check("loader: Reload asks every repository again", folderChecks.length === 6, folderChecks);
  let openWiki: () => void = () => undefined;
  wikiGate = new Promise((resolve) => (openWiki = resolve));
  const early: string[] = [];
  let earlyIssues = 0;
  let reposShown: () => void = () => undefined;
  const bothRepos = new Promise<void>((resolve) => (reposShown = resolve));
  const slow = loadTeammateLibrary(project, ALL, known, false, [], (part) => {
    const po = part.teammates.find((teammate) => teammate.id === "product-owner");
    early.push(`${part.teammates.map((teammate) => teammate.id).join("+")}@${po?.source.repository}`);
    earlyIssues += part.issues.length;
    if (part.sources.length === 2) reposShown();
  });
  await bothRepos;
  check(
    "loader: teammates from repositories show while the wiki is still being read",
    early[early.length - 1] === "architect+product-owner@Fabrikam",
    early,
  );
  openWiki();
  wikiGate = undefined;
  const complete = await slow;
  check(
    "loader: the wiki still wins when it answers last",
    complete.teammates.find((teammate) => teammate.id === "product-owner")?.source.repository === "Wiki" &&
      early[early.length - 1].endsWith("@Wiki"),
    early,
  );
  check("loader: problems are only listed once everything is read", earlyIssues === 0 && complete.issues.length > 0, complete.issues);
  manyRepos = 25;
  await loadTeammateLibrary({ ...project, id: "many" }, { ...ALL, wiki: false }, known, false, []);
  check(
    "loader: 25 repositories without teammates cost 25 requests, four at a time",
    folderChecks.filter((id) => id.startsWith("m")).length === 25 && !refChecks.some((id) => id.startsWith("m")) && mostRunning === 4,
    { mostRunning },
  );
  manyRepos = 0;

  const filtered = await loadTeammateLibrary(
    project,
    { enabled: true, repositories: ["tools"], wiki: false, wikiRoot: "/StrideAI" },
    known,
  );
  check(
    "loader: repository filter is case-insensitive",
    filtered.teammates.length === 2 && filtered.teammates.every((teammate) => teammate.source.repository === "Tools"),
  );

  const off = await loadTeammateLibrary(project, { enabled: false, repositories: [], wiki: false, wikiRoot: "/StrideAI" }, known);
  check("loader: disabled loads nothing", off.teammates.length === 0 && off.sources.length === 0);

  // ---- Project library written in StrideAI (extension data) ----
  await saveLibraryFile(
    project.id,
    { id: "agent:product-owner", kind: "agent", content: "---\nname: Our PO\n---\nFrom settings.", updatedBy: "Ada" },
    "Ada",
  );
  await saveLibraryFile(
    project.id,
    { id: "skill:bug-triage", kind: "skill", content: "---\nmatch: [triage]\n---\nTriage like this.", updatedBy: "Ada" },
    "Ada",
  );
  await saveLibraryFile(project.id, { id: "agent:Bad Id", kind: "agent", content: "x", updatedBy: "Ada" }, "Ada");
  const stored = await listLibraryFiles(project.id);
  check(
    "library: files listed, invalid ids dropped",
    stored.length === 2 && stored.every((file) => file.updatedBy === "Ada" && file.updatedAt > 0),
    stored.map((file) => file.id),
  );
  check(
    "library: repository path and file name",
    libraryPath(stored[0]) === "/.strideai/agents/product-owner/agent.md" && libraryFileName(stored[0]) === "product-owner.agent.md",
  );
  const merged = await loadTeammateLibrary(project, { enabled: true, repositories: [], wiki: true, wikiRoot: "/StrideAI" }, known);
  check(
    "library: settings files win over repositories on the same id",
    merged.teammates.find((teammate) => teammate.id === "product-owner")?.name === "Our PO" &&
      merged.teammates.find((teammate) => teammate.id === "product-owner")?.source.repository === "StrideAI",
  );
  check(
    "library: repository duplicate reported, playbook from settings loaded",
    merged.issues.some((issue) => issue.repository === "Fabrikam" && /already exists in StrideAI/.test(issue.message)) &&
      merged.playbooks.some((playbook) => playbook.id === "bug-triage"),
  );
  check(
    "library: counted as a source",
    merged.sources.some((source) => source.repository === "StrideAI" && source.files === 2),
  );
  const offRepos = await loadTeammateLibrary(project, { enabled: false, repositories: [], wiki: false, wikiRoot: "/StrideAI" }, known);
  check("library: works with repositories turned off", offRepos.teammates.length === 1 && offRepos.playbooks.length === 1);
  await deleteLibraryFile(project.id, "agent:product-owner");
  await deleteLibraryFile(project.id, "agent:product-owner");
  check("library: delete is idempotent", (await listLibraryFiles(project.id)).length === 1);

  check(
    "editor: validate mirrors the loader",
    validateDraft({ kind: "agent", id: "po", content: "---\nname: PO\ntools: [nope]\n---\nHi" }, known).issues.some((issue) =>
      /nope/.test(issue),
    ) &&
      validateDraft({ kind: "agent", id: "Bad", content: "x" }, known).issues.length === 1 &&
      validateDraft({ kind: "skill", id: "sprints", content: "x" }, known).name === undefined,
  );
  check(
    "editor: id from name or file name",
    suggestId("---\nname: Release Manager\n---\nx") === "release-manager" && suggestId("no front matter", "QA Lead.agent.md") === "qa-lead",
  );
  const editorHtml = renderToStaticMarkup(
    React.createElement(LibraryEditor, {
      project,
      userName: "Ada",
      files: stored.slice(1),
      known,
      canManage: true,
      onChanged: () => undefined,
    }),
  );
  check(
    "editor: lists files with download and shows new/import buttons",
    editorHtml.includes("bug-triage") &&
      editorHtml.includes("Download as .md") &&
      editorHtml.includes("New AI teammate") &&
      editorHtml.includes("Import a .md file"),
    editorHtml.slice(0, 300),
  );
  const memberHtml = renderToStaticMarkup(
    React.createElement(LibraryEditor, {
      project,
      userName: "Bob",
      files: stored.slice(1),
      known,
      canManage: false,
      onChanged: () => undefined,
    }),
  );
  check(
    "editor: members see files read-only",
    memberHtml.includes("Download as .md") && !memberHtml.includes("New teammate") && !memberHtml.includes("Delete"),
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
