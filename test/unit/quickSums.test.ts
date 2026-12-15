import { readFileSync } from "fs";
import { join } from "path";
import { LANGUAGES } from "../../src/i18n";
import { loadSums } from "../../src/features/quickSums/loadSums";
import { SUMS_MENU_LABEL, sumsMenuLabel } from "../../src/features/quickSums/menuLabel";
import { quickSums, SumItem, SUMS_LIMIT } from "../../src/features/quickSums/sums";
import { selectedIds } from "../../src/features/quickSums/sumsApp";
import { st, SUMS_TEXT } from "../../src/features/quickSums/text";
import en from "../../src/features/quickSums/text.en";
import { DEFAULT_FEATURES, normalizeFeatures } from "../../src/features/switchboard/features";
import { savedSwitchOn } from "../../src/platform/ado/projectSettings";
import { cleanShared } from "../../src/settings/sharedDraft";
import { normalizeShared } from "../../src/settings/settingsStore";
import { pickedAtClick, pickedIds, pickedQuery } from "../../src/lib/menuContext";
import { browserMemory, menuSwitch, menuSwitchKey } from "../../src/lib/menuSwitch";

(globalThis as any).window = globalThis;
(globalThis as any).document = { documentElement: { lang: "en" }, body: { dataset: {} } };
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
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

const POINTS = "Microsoft.VSTS.Scheduling.StoryPoints";
const REMAINING = "Microsoft.VSTS.Scheduling.RemainingWork";
const COMPLETED = "Microsoft.VSTS.Scheduling.CompletedWork";
const item = (state: string, category: string, fields: Record<string, unknown> = {}): SumItem => ({ state, category, fields });

// The pure sums.
{
  const sums = quickSums([
    item("New", "Proposed", { [POINTS]: 3 }),
    item("Active", "InProgress", { [POINTS]: 5, [REMAINING]: 6, [COMPLETED]: 2 }),
    item("Resolved", "Resolved", { [REMAINING]: 0.1, [COMPLETED]: 0.2 }),
    item("Closed", "Completed", { [POINTS]: 8, [COMPLETED]: 4 }),
    item("closed", "Completed", { [POINTS]: "13" }),
    item("Removed", "Removed", { [POINTS]: 2 }),
  ]);
  const total = (field: string) => sums.totals.find((entry) => entry.field === field);
  check("every read item is counted", sums.count === 6);
  check("points add up over the items that carry a number", total(POINTS)?.total === 18 && total(POINTS)?.items === 4, total(POINTS));
  check("a field keeps its own total, hours are not added to points", total(REMAINING)?.total === 6.1 && total(COMPLETED)?.total === 6.2);
  check("totals are rounded, not 6.199999", String(total(COMPLETED)?.total) === "6.2");
  check("fields nobody filled in are left out", sums.totals.length === 3, sums.totals);
  check(
    "items fall into done, in progress, not started and removed",
    sums.done === 2 && sums.inProgress === 2 && sums.notStarted === 1 && sums.removed === 1,
  );
  check("removed items stay out of the percentage", sums.percentDone === 40, sums.percentDone);
  check("hours done is Completed out of Completed plus Remaining", sums.percentHours === 50, sums.percentHours);
  check(
    "states come in the bar's order, the same state counted once whatever its case",
    sums.states.map((entry) => `${entry.state}:${entry.count}`).join(",") === "Closed:2,Active:1,Resolved:1,New:1,Removed:1",
    sums.states,
  );
}
{
  const empty = quickSums([]);
  check("an empty selection gives zeros, not NaN", empty.count === 0 && empty.percentDone === 0 && empty.percentHours === undefined);
  const removedOnly = quickSums([item("Removed", "Removed")]);
  check("only removed items: 0% and no division by zero", removedOnly.percentDone === 0 && removedOnly.removed === 1);
  const noHours = quickSums([item("New", "Proposed", { [POINTS]: 1 })]);
  check("no hours, no hours percentage", noHours.percentHours === undefined);
  const limited = quickSums([item("New", "Proposed", { [POINTS]: 1, [REMAINING]: 2 })], [POINTS]);
  check("only the fields the project has are summed", limited.totals.length === 1 && limited.totals[0].field === POINTS);
}

// The switch is on until a project administrator turns it off.
check("Quick sums is on by default", DEFAULT_FEATURES.quickSums === true && normalizeFeatures({}).quickSums === true);
check("Quick sums is on for settings saved before it existed", normalizeFeatures({ capacity: true, off: [] }).quickSums === true);
check("a false saved under the old defaults was not a choice, so it comes on", normalizeFeatures({ quickSums: false }).quickSums === true);
check(
  "only a false saved under the current defaults turns it off",
  normalizeFeatures({ defaults: 2, quickSums: false }).quickSums === false &&
    normalizeFeatures({ defaults: 2, quickSums: "no" }).quickSums === true,
);

// What the menu hands the dialog.
check("the dialog takes the picked IDs once each", selectedIds({ ids: [3, "4", 3, 0, -1, 1.5, "x"] }).join(",") === "3,4");
check("no configuration means no items", selectedIds(undefined).length === 0 && selectedIds({ ids: "1,2" }).length === 0);

// The context menu: the picked items arrive with the menu on older pages and with the click on the current ones.
const MENU_NAME = "ms.vss-work-web.work-item-context-menu";
const BACKLOG_CLICK = { team: { id: "t1", name: "Shop Team" }, workItemIds: [201, 205, 211], workItemTypeNames: ["Task"] };
const QUERY_CLICK = { workItemIds: [202], ids: [202], workItemId: 202, query: { id: "q-1", name: "Tasks" } };
check("a menu asked for by its name alone has no items yet", pickedIds(MENU_NAME).length === 0 && pickedIds(undefined).length === 0);
check("the click on a backlog hands over the picked items", pickedAtClick(BACKLOG_CLICK, MENU_NAME).join(",") === "201,205,211");
check(
  "the click on a query result hands over the item and the query",
  pickedAtClick(QUERY_CLICK, MENU_NAME).join(",") === "202" && pickedQuery(QUERY_CLICK) === "q-1",
);
check(
  "an older page's items, given with the menu, are used when the click brings none",
  pickedAtClick(undefined, { ids: [7, 8] }).join(",") === "7,8",
);
check(
  "a single item comes as workItemId or id",
  pickedIds({ workItemId: 5 }).join(",") === "5" && pickedIds({ id: "6" }).join(",") === "6",
);
check(
  "IDs are whole, positive and counted once, up to the limit",
  pickedIds({ ids: [3, 3, -1, 0, 2.5, "x", 4, 9] }, 2).join(",") === "3,4",
);
check("a folder of the query tree is not a query", pickedQuery({ query: { id: "f-1", isFolder: true } }) === undefined);
check(
  "a query is only a non-empty text ID",
  pickedQuery({ queryId: "q-2" }) === "q-2" && pickedQuery({ query: {} }) === undefined && pickedQuery("menu") === undefined,
);

// Every language has every word.
const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .sort()
    .join(",");
const keys = Object.keys(en) as (keyof typeof en)[];
for (const { code } of LANGUAGES) {
  const table = SUMS_TEXT[code] || {};
  const missing = keys.filter((key) => !table[key]?.trim());
  check(`${code}: every Quick sums text is there`, !missing.length, missing);
  const mismatched = keys.filter((key) => table[key] && placeholders(table[key] as string) !== placeholders(en[key]));
  check(`${code}: placeholders match English`, !mismatched.length, mismatched);
  check(`${code}: the menu entry has a name`, !!SUMS_MENU_LABEL[code]?.trim());
}
check(
  "an Azure DevOps culture picks its menu name",
  sumsMenuLabel("pt-BR") === SUMS_MENU_LABEL.pt && sumsMenuLabel("zh-TW") === SUMS_MENU_LABEL.zh,
);
check("an unknown culture gets English", sumsMenuLabel("nl-NL") === "Quick sums" && sumsMenuLabel(undefined) === "Quick sums");
check("text fills in its numbers", st("doneItems", { done: 2, total: 5 }, "en") === "2 of 5 items done");
check("text falls back to English", st("colTotal", undefined, "xx") === "Total");

// The dialog is a page of its own in both listings.
const root = join(__dirname, "..", "..");
for (const [file, prefix] of [
  ["vss-extension.json", "strideai"],
  ["vss-extension-dev.json", "strideai-free-dev"],
]) {
  const manifest = JSON.parse(readFileSync(join(root, file), "utf8")) as {
    scopes: string[];
    contributions: { id: string; type: string; properties?: { uri?: string } }[];
  };
  const dialog = manifest.contributions.find((entry) => entry.id === `${prefix}-sums-dialog`);
  check(
    `${file}: the dialog is external content at dist/sums.html`,
    dialog?.type === "ms.vss-web.external-content" && dialog.properties?.uri === "dist/sums.html",
  );
  check(`${file}: still the twelve scopes`, manifest.scopes.length === 12, manifest.scopes);
}
const webpackConfig = readFileSync(join(root, "webpack.config.js"), "utf8");
check(
  "webpack builds sums.html from its own entry",
  webpackConfig.includes('page("sums.html", "sums", "sums")') && webpackConfig.includes('sums: "./src/entries/sums.tsx"'),
);

// Reading a selection from Azure DevOps.
const project = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
let saved: string | undefined;
let asked: string[] = [];
(globalThis as any).fetch = async (url: string) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  if (url.includes("/properties?")) return json({ value: saved === undefined ? [] : [{ name: "StrideAISettings", value: saved }] });
  if (url.includes("/wit/fields?"))
    return json({
      value: [
        { referenceName: POINTS, name: "Story Points" },
        { referenceName: REMAINING, name: "Remaining Work" },
        { referenceName: "System.State", name: "State" },
      ],
    });
  if (url.includes("/wit/workitemtypes?"))
    return json({
      value: [
        {
          name: "Task",
          states: [
            { name: "Doing", category: "InProgress" },
            { name: "Finished", category: "Completed" },
          ],
        },
      ],
    });
  if (url.includes("/wit/workitems?")) {
    const query = new URL(url).searchParams;
    asked = (query.get("fields") || "").split(",");
    const ids = (query.get("ids") || "").split(",").map(Number);
    // #9 is in another project: the API leaves it out.
    return json({
      value: ids.map((id) =>
        id === 9
          ? null
          : {
              id,
              fields: {
                "System.WorkItemType": "Task",
                "System.State": id % 2 ? "Doing" : "Finished",
                [POINTS]: 2,
                [REMAINING]: id % 2 ? 3 : 0,
              },
            },
      ),
    });
  }
  return json({}, 404);
};

void (async () => {
  const loaded = await loadSums(project, [1, 2, 3, 9]);
  check(
    "only fields the project has are asked for",
    asked.includes(POINTS) && asked.includes(REMAINING) && !asked.includes(COMPLETED),
    asked,
  );
  check("the process's own state categories are used", loaded.sums.done === 1 && loaded.sums.inProgress === 2, loaded.sums);
  check("totals come with the project's field names", loaded.names[POINTS] === "Story Points" && loaded.sums.totals[0].total === 6);
  check("an item that can't be read is reported, not counted", loaded.missing === 1 && loaded.sums.count === 3 && !loaded.capped);
  const many = await loadSums(
    project,
    Array.from({ length: SUMS_LIMIT + 5 }, (_, index) => index + 10),
  );
  check("a longer selection is cut at the limit and says so", many.capped && many.sums.count === SUMS_LIMIT, many.sums.count);

  check("the menu entry shows while nothing is saved", (await savedSwitchOn(project, "quickSums")) === true);
  saved = JSON.stringify({ features: { quickSums: false, capacity: true } });
  check("a false saved under the old defaults still shows it", (await savedSwitchOn(project, "quickSums")) === true);
  saved = JSON.stringify({ features: { defaults: 2, quickSums: false } });
  check("a false saved under the current defaults hides it", (await savedSwitchOn(project, "quickSums")) === false);
  check("another switch's value is not borrowed", (await savedSwitchOn(project, "sprintGoals")) === true);
  // What Settings > Features saves is what the menu reads.
  const unticked = normalizeShared({});
  unticked.features = { ...unticked.features, quickSums: false };
  saved = JSON.stringify(cleanShared(unticked, {}));
  check("unticking the switch in Settings is saved and hides the entry", (await savedSwitchOn(project, "quickSums")) === false);
  check("it survives being read back", normalizeShared(JSON.parse(saved)).features.quickSums === false);
  saved = JSON.stringify(cleanShared(normalizeShared({}), {}));
  check("settings saved without touching the switch keep it on", (await savedSwitchOn(project, "quickSums")) === true);
  // The menu never waits on the settings once it has an answer from an earlier page.
  const kept = new Map<string, string>();
  const keptStore = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  const memory = browserMemory("switch:p1", () => keptStore);
  const never = new Promise<boolean>(() => undefined);
  check(
    "first time in a browser, a slow read ends in off instead of holding the menu",
    (await menuSwitch(() => never, memory, 20)()) === false,
  );
  check("a slow read leaves nothing remembered", memory.get() === undefined);
  const first = menuSwitch(async () => true, memory, 20);
  check("the first answer is waited for when it is quick", (await first()) === true && kept.get("switch:p1") === "1");
  check(
    "on the next page the remembered answer comes after a moment, while the read is still out",
    (await menuSwitch(() => never, memory, 20, false, 20)()) === true,
  );
  check(
    "a switch changed since the last page shows on the first right-click when the read is quick",
    (await menuSwitch(async () => false, memory, 20, false, 200)()) === false && memory.get() === false,
  );
  memory.set(true);
  check(
    "a slow read still falls back to the remembered answer",
    (await menuSwitch(() => new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 200)), memory, 20, false, 20)()) === true,
  );
  check(
    "Settings and the menu share one key per project and switch",
    menuSwitchKey("p9", "quickSums") === "strideai:menu:quickSums:p9" && menuSwitchKey(undefined, "quickSums") === undefined,
  );
  const turnedOff = menuSwitch(async () => false, memory, 20);
  await turnedOff();
  await Promise.resolve();
  check("a switch turned off is used as soon as it is read, and remembered", (await turnedOff()) === false && memory.get() === false);
  check(
    "a read that fails counts as off",
    (await menuSwitch(
      () => Promise.reject(new Error("offline")),
      browserMemory("switch:p2", () => keptStore),
      20,
    )()) === false,
  );
  const blocked = browserMemory("switch:p3", () => {
    throw new Error("storage is blocked");
  });
  blocked.set(true);
  check(
    "blocked storage is not an error, the switch is just asked for again",
    blocked.get() === undefined && (await menuSwitch(async () => true, blocked, 20)()) === true,
  );
  check("without a project there is nothing to remember under", browserMemory(undefined, () => keptStore).get() === undefined);

  saved = "{not json";
  check("settings that can't be read show it", (await savedSwitchOn(project, "quickSums")) === true);
  check(
    "a menu switch given a fallback of on shows the entry while the first read is slow",
    (await menuSwitch(
      () => never,
      browserMemory("switch:p4", () => keptStore),
      20,
      true,
    )()) === true,
  );

  if (failures) {
    console.log(`${failures} failed`);
    process.exit(1);
  }
})();
