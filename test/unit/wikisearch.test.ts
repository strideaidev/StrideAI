// AI wiki search: the browser-side wiki index built from the wiki's repository, incremental by blob ID, the vector
// store and hybrid ranking, the search_wiki tool, and the settings behind it.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { wikiTools } from "../../src/assistant/tools/wiki";
import { embedTexts, supportsEmbeddings } from "../../src/assistant/chatClient";
import { normalizeGrounding, rankLexical, search } from "../../src/features/grounding/grounding";
import { embeddingTarget, LoadedSettings } from "../../src/settings/settingsStore";
import { dequantize, dot, normalize, quantize, textKey } from "../../src/features/wikiSearch/vectors";
import { fuse, rankSemantic, searchWikiIndex, wikiVectors } from "../../src/features/wikiSearch/semantic";
import { buildPages, wikiIndex } from "../../src/features/wikiSearch/wikiIndex";
import { KnowledgeTab } from "../../src/features/grounding/knowledgeTab";
import { setLanguage } from "../../src/i18n";
import {
  isMemoryPath,
  MEMORY_BOOST,
  memoryEntry,
  memoryPagePath,
  pagesRead,
  rankBoost,
  recordFeedback,
} from "../../src/features/teamMemory/teamMemory";

(globalThis as any).document = { documentElement: { lang: "en" } };
(globalThis as any).window = { setTimeout, clearTimeout };
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// Team memory: pages under /StrideAI Memory, written through the approval card; feedback stays in this browser.
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
};
check(
  "memory: page path from the question, without characters wiki names can't hold",
  memoryPagePath("How do we roll back? (prod/eu) #3") === "/StrideAI Memory/How do we roll back (prod eu) 3" &&
    memoryPagePath("x".repeat(200)).length < 100 &&
    memoryPagePath("???", new Date("2026-12-01T10:00:00Z")) === "/StrideAI Memory/Answer of 2026-12-01" &&
    isMemoryPath("/StrideAI Memory/x") &&
    !isMemoryPath("/StrideAI Memorya"),
);
const entry = memoryEntry({
  question: "How do we roll back?",
  answer: "Run the rollback stage.",
  sources: [{ title: "Deployment", url: "https://dev.azure.com/o/p/_wiki/wikis/w?pagePath=/Deployment" }],
  savedBy: "Ada",
  date: new Date("2026-12-01T10:00:00Z"),
});
check(
  "memory: entry has the question, answer, sources and who saved it",
  entry.startsWith("## How do we roll back?\n\nRun the rollback stage.") &&
    entry.includes("- [Deployment](https://dev.azure.com/") &&
    entry.includes("Ada") &&
    entry.includes("2026-12-01"),
  entry,
);
const read = pagesRead([
  { name: "read_wiki_page", result: JSON.stringify({ path: "/Deploy-Guide", url: "https://dev.azure.com/o/p/_wiki/a" }) },
  { name: "read_wiki_page", result: JSON.stringify({ error: "Page /x was not found." }) },
  { name: "read_wiki_page", result: JSON.stringify({ path: "/Evil", url: "javascript:alert(1)" }) },
  { name: "search_wiki", result: JSON.stringify({ path: "/Other", url: "https://dev.azure.com/o/p/_wiki/b" }) },
]);
check("memory: sources are the pages the answer read, https only", read.length === 1 && read[0].title === "Deploy Guide", read);
recordFeedback("p1", ["/A", "/B"], 1);
recordFeedback("p1", ["/A"], 1);
recordFeedback("p1", ["/B"], -1);
for (let index = 0; index < 6; index++) recordFeedback("p1", ["/C"], -1);
const boost = rankBoost("p1");
check(
  "feedback: thumbs nudge pages, capped, per project; team memory ranks a little higher",
  boost("/A") > 1.1 &&
    boost("/B") === 1 &&
    boost("/C") > 0.75 &&
    boost("/C") < 0.8 &&
    rankBoost("p2")("/A") === 1 &&
    boost("/StrideAI Memory/x") === MEMORY_BOOST,
);

// Vectors: quantized unit vectors keep their cosine similarity closely enough to rank.
const a = [0.3, -0.5, 0.8, 0.1];
const b = [0.28, -0.52, 0.79, 0.12];
const c = [-0.9, 0.1, 0.1, 0.4];
const cosine = (x: number[], y: number[]) => dot(normalize(x), normalize(y));
check(
  "vectors: quantize/dequantize round trip keeps similarity",
  Math.abs(dot(dequantize(quantize(a)), normalize(b)) - cosine(a, b)) < 0.02 && dot(dequantize(quantize(a)), normalize(c)) < 0,
);
check(
  "vectors: text key is stable and differs by text",
  textKey("hello world") === textKey("hello world") && textKey("a") !== textKey("b"),
);

// Fusion: a passage high in both lists beats one high in only one.
const fused = fuse([
  [
    { index: 1, score: 9 },
    { index: 2, score: 8 },
    { index: 3, score: 7 },
  ],
  [
    { index: 2, score: 0.9 },
    { index: 5, score: 0.8 },
  ],
]);
check("fusion: reciprocal rank fusion order", fused.map((entry) => entry.index).join() === "2,1,5,3", fused);

// Settings: the embedding model is kept only when complete, and left out of the normalized object otherwise.
check(
  "settings: embedding kept when complete",
  JSON.stringify(normalizeGrounding({ embedding: { connectionId: "c1", model: " text-embedding-3-small " } }).embedding) ===
    JSON.stringify({ connectionId: "c1", model: "text-embedding-3-small" }),
);
check("settings: embedding dropped when incomplete", !("embedding" in normalizeGrounding({ embedding: { connectionId: "c1" } })));
check(
  "providers: anthropic has no embeddings",
  !supportsEmbeddings("anthropic") && supportsEmbeddings("azure") && supportsEmbeddings("compatible"),
);

const connection = {
  id: "c1",
  name: "Azure",
  provider: "azure" as const,
  endpoint: "https://x.openai.azure.com",
  apiVersion: "",
  sharedKey: "",
  models: [],
};
const settings = {
  shared: {
    connections: [connection],
    grounding: { enabled: false, wikiPaths: [], repoFolders: [], embedding: { connectionId: "c1", model: "emb" } },
  },
  personalKeys: { c1: "k" },
} as unknown as LoadedSettings;
check(
  "settings: embedding target uses the person's key",
  embeddingTarget(settings)?.apiKey === "k" && embeddingTarget(settings)?.model === "emb",
);
check(
  "settings: no target without a key or connection",
  embeddingTarget({ ...settings, personalKeys: {} }) === undefined &&
    embeddingTarget({ ...settings, shared: { ...settings.shared, connections: [] } }) === undefined,
);

// Azure DevOps stand-in: a project wiki with three pages in its repository, one blob changing between commits.
const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let commit = "c1";
const blobs: Record<string, string> = {
  b1: "# Deployment\n\nBlue slot first, then swap. Rollback is a swap back.",
  b2: "# Data\n\nOrders live in the ERP.",
  b3: "# Onboarding\n\nNew joiners get a buddy.",
};
const tree = () => [
  { path: "/Architecture", isFolder: true },
  { path: "/Architecture/Deployment.md", objectId: commit === "c1" ? "b1" : "b1x" },
  { path: "/Architecture/Data.md", objectId: "b2" },
  { path: "/Team-Onboarding.md", objectId: "b3" },
  { path: "/.attachments/x.md", objectId: "b9" },
  { path: "/.order", objectId: "b8" },
];
const contentReads: string[] = [];
const embedCalls: string[][] = [];
const urls: string[] = [];
(globalThis as any).fetch = async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  urls.push(url.pathname);
  const path = decodeURIComponent(url.pathname);
  if (path.endsWith("/embeddings")) {
    const body = JSON.parse(String(init?.body)) as { input: string[]; dimensions?: number };
    embedCalls.push(body.input);
    // A toy embedding: "swap" texts point one way, everything else another.
    return json({
      data: body.input.map((text, index) => ({ index, embedding: /swap|roll ?back|revert/i.test(text) ? [1, 0.1, 0] : [0, 0.2, 1] })),
    });
  }
  if (path.endsWith("/_apis/wiki/wikis"))
    return json({
      value: [
        {
          id: "w1",
          name: "Fabrikam.wiki",
          type: "projectWiki",
          repositoryId: "r1",
          mappedPath: "/",
          versions: [{ version: "wikiMaster" }],
        },
      ],
    });
  if (path.endsWith("/refs")) return json({ value: [{ name: "refs/heads/wikiMaster", objectId: commit }] });
  if (path.endsWith("/git/repositories/r1/items")) {
    if (url.searchParams.get("recursionLevel")) return json({ value: tree() });
    const file = url.searchParams.get("path") || "";
    const item = tree().find((entry) => entry.path === file);
    contentReads.push(file);
    if (!item?.objectId) return json({ message: "not found" }, 404);
    return json({
      content:
        item.objectId === "b1x"
          ? "# Deployment\n\nCanary first, then full rollout. Revert by redeploying the last tag."
          : blobs[item.objectId],
    });
  }
  if (path.includes("wikisearchresults")) return json({ results: [] });
  return json({ message: `unexpected ${path}` }, 404);
};

(async () => {
  const index = await wikiIndex(project);
  check(
    "index: every markdown page, attachments and .order skipped, titles from paths",
    index &&
      index.pages.map((page) => page.path).join() === "/Architecture/Deployment,/Architecture/Data,/Team Onboarding" &&
      index.pages[2].title === "Team Onboarding" &&
      index.chunks.length === 3 &&
      index.fetched === 3,
    index?.pages.map((page) => page.path),
  );
  check(
    "index: page links open the wiki",
    index?.pages[0].url.includes("/_wiki/wikis/Fabrikam.wiki?pagePath=%2FArchitecture%2FDeployment"),
  );
  const before = urls.length;
  const again = await wikiIndex(project);
  check("index: a second call within a minute makes no request", again === index && urls.length === before);

  // Incremental: only the changed blob is read again.
  commit = "c2";
  contentReads.length = 0;
  const next = await buildPages(
    project,
    index!.wiki,
    "c2",
    [
      { page: "/Architecture/Deployment", file: "/Architecture/Deployment.md", objectId: "b1x" },
      { page: "/Architecture/Data", file: "/Architecture/Data.md", objectId: "b2" },
      { page: "/Team Onboarding", file: "/Team-Onboarding.md", objectId: "b3" },
    ],
    index!.pages,
  );
  check(
    "index: unchanged blobs are kept, one changed page read",
    next.fetched === 1 &&
      contentReads.join() === "/Architecture/Deployment.md" &&
      next.pages[0].text.includes("Canary") &&
      next.pages[1].text.includes("ERP"),
    { fetched: next.fetched, reads: contentReads },
  );
  commit = "c1";

  // Lexical search alone.
  const lexical = await searchWikiIndex(project, index!, "how do we roll back a deployment");
  check(
    "search: lexical finds the deployment page and reports no semantics",
    lexical.hits[0]?.title === "Deployment" && lexical.semantic === false && !lexical.semanticProblem,
    lexical,
  );
  const wide = await searchWikiIndex(project, index!, "how do we roll back a deployment", { alternatives: ["buddy"] });
  const first = wide.hits[0]?.docId.replace(/^wiki:/, "") || "";
  const second = wide.hits.find((hit) => hit.docId.replace(/^wiki:/, "") !== first)?.docId.replace(/^wiki:/, "") || "";
  const boosted = await searchWikiIndex(project, index!, "how do we roll back a deployment", {
    alternatives: ["buddy"],
    boost: (path) => (path === second ? 100 : 1),
  });
  check(
    "search: a boost moves a page up",
    !!second && boosted.hits[0]?.docId === `wiki:${second}`,
    boosted.hits.map((hit) => hit.docId),
  );
  check(
    "search: alternatives widen the lexical side",
    (await searchWikiIndex(project, index!, "zzz", { alternatives: ["buddy"] })).hits[0]?.title === "Team Onboarding",
  );
  check(
    "grounding: search still works through rankLexical",
    search(index!.chunks, "ERP orders")[0]?.title === "Data" && rankLexical(index!.chunks, "nothing-here").length === 0,
  );

  // Semantic search: vectors embedded once in batches, reused, and fused with the lexical ranking.
  const target = { provider: "openai" as const, endpoint: "", apiKey: "k", model: "text-embedding-3-small" };
  const vectors = await wikiVectors(project, index!, target);
  check(
    "vectors: every passage embedded in one batch",
    vectors?.covered === 3 && embedCalls.length === 1 && embedCalls[0].length === 3,
    embedCalls,
  );
  const reused = await wikiVectors(project, index!, target);
  check("vectors: second call reuses the stored vectors", reused?.covered === 3 && embedCalls.length === 1);
  const ranked = rankSemantic(vectors!, normalize([1, 0, 0]), 3);
  check("vectors: cosine ranking puts the swap passage first", index!.chunks[ranked[0].index].title === "Deployment", ranked);
  const semantic = await searchWikiIndex(project, index!, "revert a release", { embedding: target });
  check(
    "search: a paraphrase with no shared word finds the page through vectors",
    semantic.semantic && semantic.hits[0]?.title === "Deployment" && embedCalls.length === 2 && embedCalls[1][0] === "revert a release",
    semantic,
  );
  const raw = await embedTexts(target, ["x"], 512);
  check("embeddings: dimensions sent only for models that shorten", raw.length === 1 && urls[urls.length - 1].endsWith("/embeddings"));

  // The tool.
  const ctx: AgentContext = {
    project,
    instructions: { general: "", perType: {} },
    userName: "Ada",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    embedding: target,
  };
  const result = (await wikiTools.run({ ...ctx, runTool: async () => "" }, "search_wiki", {
    query: "undo a deployment",
    alternatives: ["rollback"],
  })) as Record<string, any>;
  check(
    "tool: hits with page paths and links, counts, and semantic flag",
    result.hits?.[0]?.path === "/Architecture/Deployment" &&
      result.hits[0].url.includes("_wiki") &&
      result.searched.pages === 3 &&
      result.semantic === true &&
      /read_wiki_page/.test(result.next),
    result,
  );
  const broken = (await wikiTools.run({ ...ctx, runTool: async () => "", embedding: { ...target, apiKey: "" } }, "search_wiki", {
    query: "rollback",
  })) as Record<string, any>;
  check(
    "tool: a failing embedding model falls back to lexical and says why",
    broken.semantic === false && broken.issues.some((issue: string) => /API key/.test(issue)) && broken.hits.length > 0,
    broken,
  );

  // Settings tab renders the embedding picker.
  const tab = renderToStaticMarkup(
    React.createElement(KnowledgeTab, {
      project,
      grounding: { enabled: false, wikiPaths: [], repoFolders: [], embedding: { connectionId: "c1", model: "emb" } },
      connections: [connection, { ...connection, id: "c2", name: "Claude", provider: "anthropic" }],
      canManage: true,
      onChange: () => undefined,
    }),
  );
  check(
    "settings tab: embedding connections listed without anthropic, model filled",
    tab.includes("AI wiki search") && tab.includes(">Azure<") && !tab.includes(">Claude<") && tab.includes('value="emb"'),
    tab.slice(0, 400),
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})().catch((error) => {
  console.log("FAIL suite crashed", error);
  process.exit(1);
});
