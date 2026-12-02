// Product knowledge: page names and paths, the marker and the team's notes, the query for finished work, what the model
// may write, when pages are due, a full update against a fake Azure DevOps (new page, then an incremental update that
// keeps the notes and checks the version), the chat tool, the settings card, and its texts in every language.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { chooseSkills } from "../../src/assistant/skills";
import { normalizeGrounding } from "../../src/features/grounding/grounding";
import {
  areaName,
  doneQuery,
  isPageDue,
  markerLine,
  nextMarker,
  NOTES_MARK,
  pageTargets,
  plainText,
  readablePage,
  readDraft,
  readMarker,
  renderPage,
  splitPage,
  toDoneItem,
} from "../../src/features/productKnowledge/knowledge";
import { ProductKnowledgeCard } from "../../src/features/productKnowledge/knowledgeCard";
import { matchPage, productKnowledge } from "../../src/features/productKnowledge/runKnowledge";
import { ALL_PK_TEXTS } from "../../src/features/productKnowledge/texts";
import { PRODUCT_KNOWLEDGE, productKnowledgeTools } from "../../src/features/productKnowledge/toolsKnowledge";
import { contextFor, updateDuePages } from "../../src/features/productKnowledge/updater";
import { loadRuns } from "../../src/features/productKnowledge/store";
import { AnswerError } from "../../src/features/oneClick/modelJson";
import { setLanguage } from "../../src/i18n";
import type { AdoProject } from "../../src/platform/ado";

(globalThis as any).document = { documentElement: { lang: "en" }, visibilityState: "visible" };
(globalThis as any).window = { setTimeout, clearTimeout };
const stored = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
};
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

(async () => {
  // Settings: off by default, at most 20 of each, duplicates dropped.
  const none = normalizeGrounding({});
  const products = normalizeGrounding({
    products: {
      enabled: true,
      areas: ["Shop\\Web\\Checkout", "Shop\\Web\\Checkout", "Shop", 5],
      teams: [{ id: "t1", name: "Payments" }, { id: "t1", name: "Payments" }, { name: "no id" }],
    },
  }).products;
  check("settings: no product pages unless chosen", none.products === undefined);
  check(
    "settings: areas and teams cleaned",
    products?.enabled === true && products.areas.length === 2 && products.teams.length === 1,
    products,
  );
  check(
    "settings: capped at 20",
    normalizeGrounding({ products: { enabled: true, areas: Array.from({ length: 30 }, (_, index) => `Shop\\A${index}`), teams: [] } })
      .products?.areas.length === 20,
  );

  // Pages: one per area (named by the path below the project) and one per team.
  const targets = pageTargets(products);
  check("pages: area name below the project", areaName("Shop\\Web\\Checkout") === "Web - Checkout" && areaName("Shop") === "Shop");
  check(
    "pages: paths under /StrideAI Memory",
    targets[0].path === "/StrideAI Memory/Products/Web - Checkout" &&
      targets[1].path === "/StrideAI Memory/Products/Shop" &&
      targets[2].path === "/StrideAI Memory/Teams/Payments" &&
      targets[2].kind === "team",
    targets,
  );
  check(
    "pages: wiki-safe names",
    pageTargets({ enabled: true, areas: [], teams: [{ id: "x", name: 'Ops: "A/B" #1' }] })[0].path === "/StrideAI Memory/Teams/Ops A B 1",
  );

  // Marker and notes.
  const marker = { through: "2026-11-20", seen: [7, 8] };
  check("marker: round trip", JSON.stringify(readMarker(`${markerLine(marker)}\n# x`)) === JSON.stringify(marker));
  check("marker: a page without one has none", readMarker("# Checkout\n\nWritten by hand.") === undefined);
  check("marker: a broken one is ignored", readMarker('<!-- strideai-knowledge {"through":"soon"} -->') === undefined);
  check(
    "notes: a page StrideAI didn't write is kept whole as notes",
    splitPage("# Checkout\n\nWritten by hand.").notes === "# Checkout\n\nWritten by hand." && splitPage("# Checkout").generated === "",
  );
  const written = `${markerLine(marker)}\n# Checkout\n\n## What it is\n\nPays.\n\n${NOTES_MARK}\n\n## Notes from the team\n\nAsk Ops before Friday deploys.\n`;
  check(
    "notes: what people wrote under the last heading is separated",
    splitPage(written).notes === "Ask Ops before Friday deploys." &&
      splitPage(written).generated.includes("Pays.") &&
      !splitPage(written).generated.includes("Notes from the team"),
    splitPage(written),
  );
  check("readable page: no markers", !readablePage(written).includes("<!--") && readablePage(written).includes("Ask Ops"));

  // Finished work.
  const query = doneQuery("[System.AreaPath] UNDER 'Shop\\O''Neil'", "2026-06-01", true);
  check(
    "query: finished backlog items, features and epics since a date, never removed ones",
    query.includes("UNDER 'Shop\\O''Neil'") &&
      query.includes("Microsoft.RequirementCategory") &&
      query.includes("Microsoft.EpicCategory") &&
      query.includes("[Microsoft.VSTS.Common.ClosedDate] >= '2026-06-01'") &&
      query.includes("<> 'Removed'") &&
      query.endsWith("DESC") &&
      doneQuery("x", "2026-06-01", false).endsWith("ASC"),
    query,
  );
  check(
    "items: plain text from HTML, without a DOM",
    plainText("<div>Pay with <b>cards</b>&nbsp;&amp; wallets</div><p>Second</p>", 100) === "Pay with cards & wallets\nSecond",
  );
  const item = toDoneItem({
    id: 12,
    fields: {
      "System.WorkItemType": "User Story",
      "System.Title": "Pay with wallet",
      "Microsoft.VSTS.Common.ClosedDate": "2026-11-21T10:00:00Z",
      "System.Tags": "payments; wallet",
      "System.Parent": 3,
      "System.AssignedTo": { displayName: "Ada Lovelace" },
    },
  });
  check(
    "items: only the fields read, never people",
    item?.closed === "2026-11-21" && item.parent === 3 && item.tags.join() === "payments,wallet" && !JSON.stringify(item).includes("Ada"),
    item,
  );
  check("items: an item without a finished date is skipped", toDoneItem({ id: 1, fields: { "System.Title": "x" } }) === undefined);
  const next = nextMarker(
    [
      { id: 9, type: "Bug", title: "a", closed: "2026-11-20", tags: [], description: "" },
      { id: 10, type: "Bug", title: "b", closed: "2026-11-22", tags: [], description: "" },
      { id: 11, type: "Bug", title: "c", closed: "2026-11-22", tags: [], description: "" },
    ],
    marker,
  );
  check("marker: continues from the last finished date", next?.through === "2026-11-22" && next.seen.join() === "10,11", next);
  check(
    "marker: same day keeps what was already read",
    nextMarker([{ id: 9, type: "Bug", title: "a", closed: "2026-11-20", tags: [], description: "" }], marker)?.seen.join() === "7,8,9",
  );

  // What the model may write.
  const draft = readDraft(
    {
      labels: { about: "Was es ist", notes: "" },
      about: "Checkout takes payments (#12).",
      capabilities: [{ name: "Wallets", text: "Pay with a wallet #12", items: [12, 999] }],
      recent: [
        { month: "2026-11", text: "Wallet payments", items: [12] },
        { month: "Nov", text: "bad month", items: [] },
      ],
      terms: [{ term: "PSP", meaning: "Payment service provider" }],
    },
    new Set([12]),
  );
  check(
    "draft: only items it was given, no numbers in text",
    draft.capabilities[0].items.join() === "12" &&
      draft.capabilities[0].text === "Pay with a wallet" &&
      draft.about === "Checkout takes payments.",
    draft,
  );
  check("draft: bad months dropped", draft.recent.length === 1);
  check(
    "draft: labels in the page language, English where missing",
    draft.labels.about === "Was es ist" && draft.labels.notes === "Notes from the team",
  );
  let refused = false;
  try {
    readDraft({ capabilities: [] }, new Set());
  } catch (error) {
    refused = error instanceof AnswerError;
  }
  check("draft: an answer without 'about' is asked again", refused);
  const page = renderPage(targets[0], draft, { through: "2026-11-21", seen: [12] }, "Ask Ops before Friday deploys.", "2026-12-02");
  check(
    "render: marker, sections, item links, and the notes unchanged at the end",
    readMarker(page)?.through === "2026-11-21" &&
      page.includes("# Web - Checkout") &&
      page.includes("- **Wallets**: Pay with a wallet (#12)") &&
      page.includes("### 2026-11") &&
      page.trimEnd().endsWith("Ask Ops before Friday deploys.") &&
      splitPage(page).notes === "Ask Ops before Friday deploys.",
    page,
  );

  // When pages are due.
  const now = Date.parse("2026-12-02T12:00:00Z");
  check("due: never ran", isPageDue(undefined, now));
  check("due: ran yesterday", isPageDue({ startedAt: "2026-12-01T10:00:00Z", finishedAt: "2026-12-01T10:01:00Z", by: "A" }, now));
  check("due: not twice a day", !isPageDue({ startedAt: "2026-12-02T08:00:00Z", finishedAt: "2026-12-02T08:01:00Z", by: "A" }, now));
  check("due: not while another browser works on it", !isPageDue({ startedAt: "2026-12-02T11:55:00Z", by: "A" }, now));
  check("due: a tab that went away is taken over", isPageDue({ startedAt: "2026-12-01T11:00:00Z", by: "A" }, now));

  // A full update against a fake Azure DevOps.
  const project: AdoProject = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
  const pages = new Map<string, { content: string; version: number }>();
  const puts: { path: string; ifMatch?: string }[] = [];
  const queries: string[] = [];
  let finished: Record<string, unknown>[] = [];
  const json = (body: unknown, status = 200, headers?: Record<string, string>) => new Response(JSON.stringify(body), { status, headers });
  (globalThis as any).fetch = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const path = decodeURIComponent(url.pathname);
    if (path.endsWith("/_apis/wiki/wikis")) return json({ value: [{ id: "w1", name: "Shop.wiki", type: "projectWiki" }] });
    if (path.endsWith("/wiki/wikis/w1/pages")) {
      const pagePath = url.searchParams.get("path") || "/";
      if (init?.method === "PUT") {
        const ifMatch = (init.headers as Record<string, string>)["If-Match"];
        const current = pages.get(pagePath);
        if (current && ifMatch !== String(current.version)) return json({ message: "version" }, 412);
        puts.push({ path: pagePath, ifMatch });
        const content = (JSON.parse(String(init.body)) as { content: string }).content;
        pages.set(pagePath, { content, version: (current?.version || 0) + 1 });
        return json({ path: pagePath });
      }
      if (url.searchParams.get("recursionLevel")) {
        const subPages = [...pages.keys()].filter((key) => key.startsWith(`${pagePath}/`)).map((key) => ({ path: key }));
        return pages.has(pagePath) ? json({ path: pagePath, subPages }) : json({ message: "not found" }, 404);
      }
      const found = pages.get(pagePath);
      return found
        ? json({ path: pagePath, content: found.content }, 200, { ETag: String(found.version) })
        : json({ message: "not found" }, 404);
    }
    if (path.endsWith("/_apis/wit/wiql")) {
      queries.push((JSON.parse(String(init?.body)) as { query: string }).query);
      return json({ workItems: finished.map((entry) => ({ id: entry.id })) });
    }
    if (path.endsWith("/_apis/wit/workitems")) {
      const ids = (url.searchParams.get("ids") || "").split(",").map(Number);
      const fields = url.searchParams.get("fields") || "";
      return json({
        value: finished
          .filter((entry) => ids.includes(entry.id as number))
          .map((entry) => ({
            id: entry.id,
            fields: { ...(entry.fields as object), ...(fields.includes("AssignedTo") ? { leak: 1 } : {}) },
          })),
      });
    }
    if (path.endsWith("/teamsettings/teamfieldvalues")) return json({ values: [{ value: "Shop\\Payments", includeChildren: true }] });
    return json({ message: `unexpected ${path}` }, 500);
  };
  const story = (id: number, title: string, closed: string) => ({
    id,
    fields: { "System.WorkItemType": "User Story", "System.Title": title, "Microsoft.VSTS.Common.ClosedDate": closed },
  });
  finished = [story(21, "Pay by card", "2026-11-10T09:00:00Z"), story(22, "Refunds", "2026-11-12T09:00:00Z")];
  const prompts: string[] = [];
  const answer = (about: string, items: number[]) =>
    JSON.stringify({
      labels: {},
      about,
      capabilities: [{ name: "Payments", text: "Cards and refunds", items }],
      recent: [{ month: "2026-11", text: "Cards and refunds", items }],
      terms: [],
    });
  let reply = answer("Checkout takes payments.", [21, 22]);
  const schedule = {
    project,
    products: { enabled: true, areas: ["Shop\\Web\\Checkout"], teams: [] },
    userName: "Ada",
    contentLanguage: "",
    complete: async (system: string, user: string) => {
      prompts.push(`${system}\n${user}`);
      return reply;
    },
  };
  const first = await updateDuePages(contextFor(schedule));
  const checkout = pages.get("/StrideAI Memory/Products/Web - Checkout")?.content || "";
  check(
    "update: first page written with its parents, newest first",
    first[0]?.updated &&
      first[0].items === 2 &&
      pages.has("/StrideAI Memory") &&
      pages.has("/StrideAI Memory/Products") &&
      checkout.includes("Checkout takes payments.") &&
      queries[0].includes("DESC") &&
      queries[0].includes("UNDER 'Shop\\Web\\Checkout'"),
    { first, queries, puts },
  );
  check(
    "update: marker records how far it read",
    readMarker(checkout)?.through === "2026-11-12" && readMarker(checkout)?.seen.join() === "22",
  );
  check(
    "update: the model is told the language rule and never sees people",
    prompts[0].includes("the language the current page uses") && !prompts[0].includes("AssignedTo"),
  );
  const runs = await loadRuns(project.id);
  check(
    "update: run logged with who ran it",
    runs["area:shop\\web\\checkout"]?.by === "Ada" && !!runs["area:shop\\web\\checkout"]?.updatedAt,
    runs,
  );
  check("update: not again the same day", (await updateDuePages(contextFor(schedule))).length === 0);

  // Someone adds notes; the next update (forced for the test) keeps them and saves against the version it read.
  pages.set("/StrideAI Memory/Products/Web - Checkout", {
    content: `${checkout.trimEnd()}\n\nAsk Ops before Friday deploys.\n`,
    version: (pages.get("/StrideAI Memory/Products/Web - Checkout")?.version || 0) + 1,
  });
  finished = [story(22, "Refunds", "2026-11-12T09:00:00Z"), story(23, "Wallets", "2026-11-25T09:00:00Z")];
  reply = answer("Checkout takes card, wallet, and refund payments.", [21, 22, 23]);
  const second = await updateDuePages(contextFor(schedule), 2, "area:shop\\web\\checkout");
  const updated = pages.get("/StrideAI Memory/Products/Web - Checkout")?.content || "";
  check(
    "update: incremental, only new work, from the marker on",
    second[0]?.items === 1 && queries[queries.length - 1].includes(">= '2026-11-12'") && queries[queries.length - 1].includes("ASC"),
    { second, query: queries[queries.length - 1] },
  );
  check(
    "update: keeps the team's notes and items the page already named",
    updated.includes("Ask Ops before Friday deploys.") &&
      updated.includes("#21") &&
      updated.includes("#23") &&
      readMarker(updated)?.through === "2026-11-25",
    updated,
  );
  check("update: saved against the version it read", puts[puts.length - 1].ifMatch !== undefined);
  check("update: the prompt carried the notes as context", prompts[prompts.length - 1].includes("Ask Ops before Friday deploys."));

  // A page someone saves during the update is left alone.
  const realComplete = schedule.complete;
  schedule.complete = async (system: string, user: string) => {
    const current = pages.get("/StrideAI Memory/Products/Web - Checkout")!;
    pages.set("/StrideAI Memory/Products/Web - Checkout", {
      content: `${current.content}\nEdited meanwhile.`,
      version: current.version + 1,
    });
    return realComplete(system, user);
  };
  finished = [story(24, "Gift cards", "2026-11-28T09:00:00Z")];
  const third = await updateDuePages(contextFor(schedule), 2, "area:shop\\web\\checkout");
  check(
    "update: a page changed meanwhile isn't overwritten",
    !third[0]?.updated &&
      /changed the page/.test(third[0]?.problem || "") &&
      (pages.get("/StrideAI Memory/Products/Web - Checkout")?.content || "").includes("Edited meanwhile."),
    third,
  );
  schedule.complete = realComplete;

  // Team pages read the team's own areas.
  finished = [story(31, "Payouts", "2026-11-26T09:00:00Z")];
  reply = answer("The Payments team runs payouts.", [31]);
  const team = await updateDuePages(
    contextFor({ ...schedule, products: { enabled: true, areas: [], teams: [{ id: "t9", name: "Payments" }] } }),
  );
  check(
    "update: team page from the team's area paths",
    team[0]?.updated && queries[queries.length - 1].includes("UNDER 'Shop\\Payments'") && pages.has("/StrideAI Memory/Teams/Payments"),
    { team, query: queries[queries.length - 1] },
  );

  // The chat tool.
  check(
    "tool: registered, read-only, with a label",
    TOOLS.some((tool) => tool.function.name === PRODUCT_KNOWLEDGE) && !WRITE_TOOLS.has(PRODUCT_KNOWLEDGE),
  );
  check("tool: label", productKnowledgeTools.label(PRODUCT_KNOWLEDGE, { name: "Checkout" })?.includes("Checkout"));
  check(
    "skills: 'what does team X deliver' loads the tool's skill",
    chooseSkills([{ role: "user", content: "What does the Payments team deliver?" }]).has("wiki"),
  );
  check("match: loose names", matchPage([{ name: "Web - Checkout" }, { name: "Payments" }], "checkout")?.name === "Web - Checkout");
  check("match: nothing for an unrelated name", matchPage([{ name: "Payments" }], "Search") === undefined);
  const ctx = { project, grounding: { enabled: false, wikiPaths: [], repoFolders: [], products: schedule.products } } as any;
  const listed = (await productKnowledge(ctx, {})) as { pages: { name: string }[] };
  check("tool: lists the pages", listed.pages.map((entry) => entry.name).join() === "Web - Checkout,Payments", listed);
  const read = (await productKnowledge(ctx, { name: "checkout" })) as { found: boolean; content: string; url: string };
  check(
    "tool: reads the matching page without markers",
    read.found && read.content.includes("Checkout takes card") && !read.content.includes("<!--") && read.url.includes("pagePath="),
    read,
  );
  const offCtx = { project, grounding: { enabled: false, wikiPaths: [], repoFolders: [] } } as any;
  const missing = (await productKnowledge(offCtx, { name: "Search" })) as { found: boolean; note: string };
  check("tool: no page says what to use instead", !missing.found && /search_work_items/.test(missing.note), missing);

  // The settings card and its texts.
  const card = renderToStaticMarkup(
    React.createElement(ProductKnowledgeCard, { project, products: undefined, canManage: true, onChange: () => undefined }),
  );
  check(
    "card: off by default, with the switch",
    card.includes("Product knowledge") && card.includes('type="checkbox"') && !card.includes("checked"),
  );
  const keys = Object.keys(ALL_PK_TEXTS.en);
  const incomplete = Object.entries(ALL_PK_TEXTS).filter(
    ([, texts]) =>
      Object.keys(texts).length !== keys.length ||
      keys.some((key) => {
        const value = (texts as Record<string, string>)[key];
        const placeholders = (text: string) => (text.match(/\{\w+\}/g) || []).sort().join();
        return !value || placeholders(value) !== placeholders((ALL_PK_TEXTS.en as Record<string, string>)[key]);
      }),
  );
  check(
    "texts: every language has every text with its placeholders",
    Object.keys(ALL_PK_TEXTS).length === 13 && !incomplete.length,
    incomplete.map(([language]) => language),
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
  process.stdout.write("", () => process.exit(0));
})();
