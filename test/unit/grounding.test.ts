// Grounding sources: chunking, lexical search, the index built from wiki and repository stand-ins, the tool, and the card.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { buildSystemPrompt } from "../../src/assistant/prompt";
import { ApiMessage } from "../../src/assistant/chatClient";
import { chooseSkills } from "../../src/assistant/skills";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { chunkDocument, excerpt, normalizeGrounding, search, tokenize } from "../../src/features/grounding/grounding";
import { buildIndex } from "../../src/features/grounding/sources";
import { groundingTools } from "../../src/features/grounding/toolsGrounding";
import { KnowledgeTab } from "../../src/features/grounding/knowledgeTab";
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

check(
  "settings: normalize paths and folders",
  JSON.stringify(
    normalizeGrounding({
      enabled: true,
      wikiPaths: ["Architecture/", "/Process//DoD", 3],
      repoFolders: [{ repository: " web ", path: "docs/" }, { path: "x" }],
    }),
  ) ===
    JSON.stringify({ enabled: true, wikiPaths: ["/Architecture", "/Process/DoD"], repoFolders: [{ repository: "web", path: "/docs" }] }),
);
check("settings: default off", normalizeGrounding(undefined).enabled === false);
check(
  "tokenize: lower-case, stop words out, word and stem, accents",
  tokenize("The Deployments are done via Pipelines; Übergabe").join() === "deployments,deploy,via,pipelines,pipelin,ubergabe,ubergab",
);
check(
  "tokenize: word forms meet at one stem",
  ["deployment", "deployed", "deploying"].every((word) => tokenize(word).includes("deploy")) &&
    tokenize("Dağıtımları").includes(tokenize("dağıtım")[0]) &&
    tokenize("Bereitstellungen").includes("bereitstell") &&
    tokenize("bereitstellung").includes("bereitstell"),
);
check(
  "tokenize: every script has terms; Chinese, Japanese and Korean as character pairs",
  tokenize("развернуть приложение").length >= 2 &&
    tokenize("部署流程").join() === "部署,署流,流程" &&
    tokenize("デプロイ").join() === "デプ,プロ,ロイ" &&
    tokenize("배포 절차").join() === "배포,절차" &&
    tokenize("Wdrożenie").includes("wdrozenie") &&
    tokenize("API를").join() === "api,를",
);
check(
  "search: finds Russian and Chinese pages",
  search(
    chunkDocument({
      id: "wiki:/ru",
      kind: "wiki",
      title: "Развертывание",
      url: "u",
      text: "Откат приложения выполняется через конвейер.",
    }).concat(chunkDocument({ id: "wiki:/zh", kind: "wiki", title: "部署", url: "v", text: "回滚步骤在发布管道中执行。" })),
    "回滚",
  )[0]?.docId === "wiki:/zh" &&
    search(
      chunkDocument({
        id: "wiki:/ru",
        kind: "wiki",
        title: "Развертывание",
        url: "u",
        text: "Откат приложения выполняется через конвейер.",
      }),
      "откат приложений",
    )[0]?.docId === "wiki:/ru",
);

const doc = {
  id: "wiki:/Arch",
  kind: "wiki" as const,
  title: "Arch",
  url: "https://w/Arch",
  text: "# Architecture\n\nIntro paragraph about the portal.\n\n## Deployment\n\nWe deploy with pipelines to the blue slot first, then swap.\n\nRollback is a swap back within five minutes.\n\n## Data\n\nOrders live in the ERP; the portal caches nothing but sessions.",
};
const chunks = chunkDocument(doc);
check(
  "chunk: split on headings with heading paths",
  chunks.length === 3 && chunks[1].heading === "Architecture › Deployment" && chunks[2].text.startsWith("Orders live"),
  chunks.map((chunk) => chunk.heading),
);
const big = chunkDocument({
  ...doc,
  text: Array.from({ length: 12 }, (_, index) => `Paragraph ${index} about deployments and ${"word ".repeat(40)}`).join("\n\n"),
});
check(
  "chunk: long sections split by paragraphs",
  big.length >= 3 && big.every((chunk) => chunk.text.length <= 1900),
  big.map((chunk) => chunk.text.length),
);

const hits = search(chunks, "how do we roll back a deployment?");
check(
  "search: best passage first with heading and excerpt",
  hits[0]?.heading === "Architecture › Deployment" && /Rollback/.test(hits[0].excerpt) && hits.every((hit) => hit.score > 0),
  hits,
);
check(
  "search: nothing for unrelated words, empty query",
  search(chunks, "kubernetes helm chart").length === 0 && search(chunks, "the and of").length === 0,
);
const many = search(
  [
    ...chunks,
    ...chunkDocument({
      ...doc,
      id: "wiki:/Other",
      title: "Other",
      text: "# Other\n\nDeployment notes.\n\n## More\n\nDeployment again.\n\n## Third\n\nDeployment third.",
    }),
  ],
  "deployment",
  10,
);
check("search: at most two passages per document", many.filter((hit) => hit.docId === "wiki:/Other").length === 2);
check(
  "excerpt: centred on the first term with ellipses",
  excerpt(`${"a ".repeat(400)}. Rollback here. ${"b ".repeat(400)}`, ["rollback"]).includes("Rollback here") &&
    excerpt("short", ["x"]) === "short",
);

const ask = (content: string): ApiMessage => ({ role: "user", content });
check(
  "skill: policy and architecture words load wiki",
  chooseSkills([ask("What is our branching policy?")]).has("wiki") &&
    chooseSkills([ask("According to the architecture docs, where do orders live?")]).has("wiki"),
);
check(
  "tool: read-only with a card, in the wiki skill",
  TOOLS.some((tool) => tool.function.name === "search_sources") && !WRITE_TOOLS.has("search_sources") && CARD_TOOLS.has("search_sources"),
);

const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const grounding = { enabled: true, wikiPaths: ["/Architecture"], repoFolders: [{ repository: "web", path: "/docs" }] };
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
  grounding,
};
const withSources = buildSystemPrompt(ctx);
check(
  "prompt: grounding hint only when sources exist",
  withSources.includes("call search_sources first") &&
    !buildSystemPrompt({ ...ctx, grounding: { enabled: false, wikiPaths: [], repoFolders: [] } }).includes(
      "The administrators chose grounding sources",
    ),
  withSources.slice(0, 300),
);

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
(globalThis as any).fetch = async (input: string) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  if (path.endsWith("/_apis/wiki/wikis")) return json({ value: [{ id: "w1", name: "Fabrikam.wiki", type: "projectWiki" }] });
  if (path.includes("/wiki/wikis/w1/pages")) {
    const page = url.searchParams.get("path") || "/";
    if (url.searchParams.get("recursionLevel"))
      return json({
        path: "/Architecture",
        isParentPage: true,
        subPages: [
          { path: "/Architecture/Deployment", remoteUrl: "https://w/Deployment" },
          { path: "/Architecture/Data", remoteUrl: "https://w/Data" },
        ],
      });
    if (page === "/Architecture") return json({ path: page, content: "" });
    return json(
      {
        path: page,
        content: page.endsWith("Deployment")
          ? "# Deployment\n\nBlue slot first, then swap. Rollback is a swap back."
          : "# Data\n\nOrders live in the ERP.",
        remoteUrl: `https://w${page}`,
      },
      200,
      { ETag: '"1"' },
    );
  }
  if (path.endsWith("/git/repositories")) return json({ value: [{ id: "r1", name: "web", defaultBranch: "refs/heads/main" }] });
  if (path.endsWith("/refs")) return json({ value: [{ name: "refs/heads/main", objectId: "c1" }] });
  if (path.endsWith("/items")) {
    const file = url.searchParams.get("path");
    if (file)
      return json({
        content: file.endsWith("001.md") ? "# ADR 1: Use pipelines\n\nWe decided to deploy with YAML pipelines." : "binary",
        contentMetadata: { isBinary: !file.endsWith(".md") },
      });
    return json({
      value: [
        { path: "/docs", isFolder: true },
        { path: "/docs/adr/001.md", isFolder: false },
        { path: "/docs/logo.png", isFolder: false },
      ],
    });
  }
  return json({ message: `unexpected ${path}` }, 404);
};

(async () => {
  const index = await buildIndex(project, grounding);
  check(
    "index: wiki sub-pages and repository markdown, parent page without content skipped, binaries skipped",
    index.documents.map((document) => document.id).join() ===
      "wiki:/Architecture/Deployment,wiki:/Architecture/Data,repo:web:/docs/adr/001.md" &&
      index.chunks.length === 3 &&
      index.issues.length === 0,
    index.documents,
  );
  check("index: repository url built", index.documents[2].url.includes("/_git/web?path=%2Fdocs%2Fadr%2F001.md"));
  const missing = await buildIndex(project, { enabled: true, wikiPaths: [], repoFolders: [{ repository: "nope", path: "/" }] });
  check(
    "index: missing repository reported",
    missing.issues.some((issue) => /"nope" was not found/.test(issue)) && missing.chunks.length === 0,
  );

  const toolCtx = { ...ctx, runTool: async () => "" };
  const result = (await groundingTools.run(toolCtx, "search_sources", { query: "why pipelines for deploy" })) as Record<string, any>;
  check(
    "tool: hits from wiki and repository with links",
    result.hits.length >= 1 &&
      result.hits.some((hit: { url: string }) => hit.url.includes("_git/web")) &&
      result.searched.documents === 3 &&
      /Quote/.test(result.next),
    result,
  );
  const off = (await groundingTools.run({ ...toolCtx, grounding: { enabled: false, wikiPaths: [], repoFolders: [] } }, "search_sources", {
    query: "x",
  })) as { error?: string; notSetUp?: boolean; next?: string };
  check(
    "tool: nothing set up is not a failure and points to the wiki search",
    off.error === undefined && off.notSetUp === true && /search_wiki/.test(off.next || ""),
  );

  const html = renderToStaticMarkup(
    React.createElement(ResultCard, { name: "search_sources", content: JSON.stringify(result), collapsed: false }),
  );
  check(
    "card: title and meta in the collapsed header",
    html.includes("Sources for") && html.includes("3 documents") && html.includes("data-card closed"),
    html.slice(0, 300),
  );
  const tab = renderToStaticMarkup(React.createElement(KnowledgeTab, { project, grounding, canManage: true, onChange: () => undefined }));
  check(
    "settings tab: fields filled from settings",
    tab.includes("/Architecture") && tab.includes("web:/docs") && tab.includes("Read the sources now"),
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
