import { readFileSync } from "fs";
import { join } from "path";
import { LANGUAGES } from "../../src/i18n";
import { applyMerge, inBatches, loadMergePlan, loadTags, SCAN_QUERY, taggedWithQuery } from "../../src/features/tagCleanup/loadTags";
import {
  cloudSize,
  countTags,
  mergedTags,
  oneEditApart,
  planMerge,
  splitTags,
  tagGroups,
  tagKey,
  tagNameProblem,
} from "../../src/features/tagCleanup/tags";
import { TAGS_TEXT, tg } from "../../src/features/tagCleanup/text";
import en from "../../src/features/tagCleanup/text.en";
import { normalizeFeatures } from "../../src/features/switchboard/features";
import { wiqlProblem } from "../../src/platform/ado/queries";

(globalThis as any).window = globalThis;
(globalThis as any).document = { documentElement: { lang: "en" }, body: { dataset: {} } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

// Splitting and counting.
check("tags split on ; and drop blanks and repeats", JSON.stringify(splitTags(" ui ;UI; ; api ")) === JSON.stringify(["ui", "api"]));
check("a missing tag field has no tags", splitTags(undefined).length === 0 && splitTags(5).length === 0);
const usages = countTags([
  { id: 1, tags: "Frontend; api" },
  { id: 2, tags: "frontend; API" },
  { id: 3, tags: "Front-end" },
  { id: 4, tags: "frontend" },
]);
check(
  "counts ignore case and keep the spelling most items use",
  JSON.stringify(usages) ===
    JSON.stringify([
      { name: "frontend", count: 3 },
      { name: "api", count: 2 },
      { name: "Front-end", count: 1 },
    ]),
  usages,
);

// Look-alike tags.
check("separators and case are left out of the key", tagKey("Front-End") === tagKey("front end") && tagKey("front_end") === "frontend");
check("plural endings are left out of the key", tagKey("bugs") === "bug" && tagKey("stories") === "story" && tagKey("fixes") === "fix");
check("short words keep their s", tagKey("ios") === "ios" && tagKey("class") === "class");
check(
  "one typo apart",
  oneEditApart("regression", "regresion") && oneEditApart("payment", "paymnet") && oneEditApart("release", "relaese"),
);
check("two typos are not one", !oneEditApart("regression", "regresoin2") && !oneEditApart("abc", "abc"));
const groups = tagGroups([
  { name: "frontend", count: 9 },
  { name: "Front-end", count: 3 },
  { name: "front end", count: 1 },
  { name: "regression", count: 5 },
  { name: "regresion", count: 2 },
  { name: "sprint 11", count: 4 },
  { name: "sprint 12", count: 4 },
  { name: "v1", count: 1 },
  { name: "v2", count: 1 },
  { name: "ui", count: 6 },
  { name: "api", count: 6 },
]);
check("two groups found", groups.length === 2, groups);
check(
  "spelling group keeps the most used first",
  groups[0].reason === "spelling" && groups[0].tags.map((tag) => tag.name).join("|") === "frontend|Front-end|front end",
  groups[0],
);
check("typo group", groups[1].reason === "typo" && groups[1].tags[0].name === "regression", groups[1]);
check("numbers never group", !groups.some((group) => group.tags.some((tag) => /sprint|^v\d/.test(tag.name))));
check(
  "a large project groups quickly",
  (() => {
    const many = Array.from({ length: 3000 }, (_, index) => ({
      name: `component-${index.toString(36)}-${"x".repeat(index % 7)}`,
      count: 1,
    }));
    const started = Date.now();
    tagGroups(many);
    return Date.now() - started < 2000;
  })(),
);

// Merging.
check(
  "merge puts the target where the first source was",
  mergedTags("a; Front-end; b; front end", ["Front-end", "front end"], "frontend") === "a; frontend; b",
);
check("merge keeps an existing target once", mergedTags("frontend; Front-end", ["Front-end"], "frontend") === "frontend");
check("an item without the sources is left alone", mergedTags("a; b", ["c"], "d") === undefined);
check("a case-only change is no change", mergedTags("UI", ["UI"], "ui") === undefined);
check("rename one tag", mergedTags("old; x", ["old"], " new ") === "new; x");
const plan = planMerge(
  [
    { id: 1, rev: 3, tags: "Front-end" },
    { id: 2, rev: 1, tags: "api" },
    { id: 3, rev: 7, tags: "frontend; front end" },
  ],
  ["Front-end", "front end", "frontend"],
  "frontend",
);
check(
  "plan lists only items that change",
  plan.changes.length === 2 && plan.changes[0].after === "frontend" && plan.changes[1].after === "frontend" && plan.changes[1].rev === 7,
  plan,
);
check(
  "tag names are checked",
  tagNameProblem(" ") === "empty" &&
    tagNameProblem("a;b") === "separator" &&
    tagNameProblem("x".repeat(401)) === "long" &&
    !tagNameProblem("ok"),
);
check(
  "cloud sizes grow with use",
  cloudSize(1, 100) === 12 && cloudSize(100, 100) === 30 && cloudSize(10, 100) > 12 && cloudSize(1, 1) === 12,
);

// The query is valid WIQL.
// Azure DevOps refuses <> '', IS NOT EMPTY and CONTAINS '' on System.Tags (live check, 21 Dec 2026).
check("the counting query has a valid shape and no tag condition", !wiqlProblem(SCAN_QUERY) && !SCAN_QUERY.includes("System.Tags"));
check(
  "the per-tag query escapes quotes",
  taggedWithQuery(" it's ").endsWith("[System.Tags] CONTAINS 'it''s'") && !wiqlProblem(taggedWithQuery("x")),
  taggedWithQuery(" it's "),
);

// Batches keep their order and their limit.
void (async () => {
  let running = 0;
  let most = 0;
  const out = await inBatches([1, 2, 3, 4, 5, 6, 7], 3, async (value) => {
    running++;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running--;
    return value * 2;
  });
  check("batches keep order and limit", out.join(",") === "2,4,6,8,10,12,14" && most === 3, { out, most });

  // Reading and writing through a mocked Azure DevOps.
  const project = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
  const items: Record<number, { rev: number; tags: string }> = {
    1: { rev: 2, tags: "Front-end; api" },
    2: { rev: 5, tags: "frontend" },
    3: { rev: 1, tags: "" },
  };
  const wiql: string[] = [];
  const patches: { id: number; body: unknown[] }[] = [];
  (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    if (url.includes("/wiql")) {
      const query = JSON.parse(String(init?.body)).query as string;
      wiql.push(query);
      const named = /CONTAINS '([^']*)'/.exec(query)?.[1];
      const ids = Object.keys(items)
        .map(Number)
        .filter((id) => !named || items[id].tags.toLowerCase().split("; ").includes(named.toLowerCase()));
      return json({ workItems: ids.map((id) => ({ id })) });
    }
    if (init?.method === "PATCH") {
      const id = Number(/workitems\/(\d+)/.exec(url)?.[1]);
      const body = JSON.parse(String(init.body)) as { op: string; path: string; value: unknown }[];
      patches.push({ id, body });
      const test = body.find((op) => op.op === "test");
      if (test && test.value !== items[id].rev) return json({ message: "TF26071: This work item has been changed by someone else" }, 409);
      const write = body.find((op) => op.path === "/fields/System.Tags");
      // Like Azure DevOps: "add" on System.Tags appends to the tags already there, "replace" sets them.
      const value = String(write?.value);
      const tags = write?.op === "add" ? [...new Set([...items[id].tags.split("; "), ...value.split("; ")])].join("; ") : value;
      items[id] = { rev: items[id].rev + 1, tags };
      return json({ id, rev: items[id].rev, fields: {} });
    }
    if (url.includes("/workitems?")) {
      const ids = (new URL(url).searchParams.get("ids") || "").split(",").map(Number);
      return json({ value: ids.map((id) => ({ id, rev: items[id].rev, fields: { "System.Tags": items[id].tags } })) });
    }
    return json({}, 404);
  };
  const loaded = await loadTags(project as any);
  check(
    "counts keep only the tagged items",
    loaded.usages.length === 3 && loaded.items.length === 2 && loaded.scanned === 3 && !loaded.capped,
    loaded,
  );
  const merge = await loadMergePlan(project as any, ["Front-end", "frontend"], "frontend");
  check("a merge asks for each tag by name", wiql.filter((query) => query.includes("CONTAINS")).length === 2, wiql);
  check("the plan holds the items with a source tag", merge.changes.map((change) => change.id).join(",") === "1", merge);
  // Someone changes item 1 after it was read.
  items[1] = { rev: 3, tags: "Front-end; api; urgent" };
  const result = await applyMerge(project as any, merge);
  check(
    "a changed item is read again and merged from there",
    result.changed.join(",") === "1" && items[1].tags === "frontend; api; urgent",
    { result, items },
  );
  check(
    "every save checks the revision",
    patches.every((patch) => patch.body.some((op: any) => op.op === "test" && op.path === "/rev")),
  );
  check("item 2 needed no change", !patches.some((patch) => patch.id === 2));
  check(
    "every save replaces the tags instead of adding to them",
    patches.every((patch) => patch.body.some((op: any) => op.op === "replace" && op.path === "/fields/System.Tags")),
    patches,
  );

  // Words, switch and manifest.
  const keys = Object.keys(en) as (keyof typeof en)[];
  for (const language of LANGUAGES) {
    const table = TAGS_TEXT[language.code] || {};
    const missing = keys.filter((key) => !table[key]);
    check(`${language.code}: every Tags word is translated`, !missing.length, missing);
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) || []).sort().join();
    const wrong = keys.filter((key) => table[key] && placeholders(table[key]!) !== placeholders(en[key]));
    check(`${language.code}: Tags placeholders match`, !wrong.length, wrong);
  }
  check("text fills in", tg("summary", { tags: 3, items: 9 }, "en") === "3 tags on 9 items");
  check("Tag clean-up is on by default", normalizeFeatures({}).tagCleanup === true && normalizeFeatures(undefined).tagCleanup === true);
  check("a saved off stays off", normalizeFeatures({ defaults: 2, tagCleanup: false }).tagCleanup === false);
  check("an off saved under the old defaults turns on", normalizeFeatures({ tagCleanup: false }).tagCleanup === true);
  const root = join(__dirname, "..", "..");
  for (const [file, prefix] of [
    ["vss-extension.json", "strideai"],
    ["vss-extension-dev.json", "strideai-free-dev"],
  ]) {
    const manifest = JSON.parse(readFileSync(join(root, file), "utf8")) as {
      scopes: string[];
      contributions: { id: string; type: string; targets?: string[]; properties?: { uri?: string } }[];
    };
    const hub = manifest.contributions.find((entry) => entry.id === `${prefix}-tags-hub`);
    check(
      `${file}: Tags is a hub in the StrideAI section`,
      hub?.type === "ms.vss-web.hub" && hub.properties?.uri === "dist/tags.html" && hub.targets?.[0] === `.${prefix}-hub-group`,
    );
    check(`${file}: still the twelve scopes`, manifest.scopes.length === 12, manifest.scopes);
  }
  const webpackConfig = readFileSync(join(root, "webpack.config.js"), "utf8");
  check(
    "webpack builds tags.html from its own entry",
    webpackConfig.includes('page("tags.html", "tags", "tags")') && webpackConfig.includes('tags: "./src/entries/tags.tsx"'),
  );

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
