import { readFileSync } from "fs";
import { join } from "path";
import { LANGUAGES } from "../../src/i18n";
import { cardColours, CARD_COLOURS, cardsHtml, colourLegend, PrintCard, printablePage, toCard } from "../../src/features/printCards/cards";
import { loadCards } from "../../src/features/printCards/loadCards";
import { PRINT_MENU_LABEL, printMenuLabel } from "../../src/features/printCards/menuLabel";
import { printIds } from "../../src/features/printCards/printApp";
import { PRINT_TEXT, pc } from "../../src/features/printCards/text";
import en from "../../src/features/printCards/text.en";
import { normalizeFeatures } from "../../src/features/switchboard/features";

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

const card = toCard(
  12,
  {
    "System.WorkItemType": "User Story",
    "System.Title": "Pay with a card",
    "System.State": "Active",
    "System.AssignedTo": { displayName: "Ada Lovelace", uniqueName: "ada@contoso.com" },
    "System.Parent": 3,
    "System.Tags": "web; payments",
    "Microsoft.VSTS.Scheduling.StoryPoints": 5,
  },
  new Map([[3, "Checkout"]]),
);
check(
  "a card has what the wall needs",
  card.id === 12 && card.type === "User Story" && card.owner === "Ada Lovelace" && card.estimate === "5" && card.parentTitle === "Checkout",
  card,
);
check("tags come along", card.tags.join(",") === "web,payments");
const task = toCard(13, { "System.Title": "Write tests", "Microsoft.VSTS.Scheduling.RemainingWork": 2.5 }, new Map());
check("hours show with an h and no parent is fine", task.estimate === "2.5 h" && task.parentId === undefined, task);
check(
  "owner from a plain string drops the address",
  toCard(1, { "System.AssignedTo": "Ada <ada@contoso.com>" }, new Map()).owner === "Ada",
);

const cards: PrintCard[] = [
  card,
  { ...card, id: 14, type: "Bug" },
  { ...card, id: 15, parentId: 4, parentTitle: "Search" },
  { ...task, id: 16 },
];
const byParent = cardColours(cards, "parent");
check(
  "same parent, same colour; a new parent, the next colour; no parent, grey",
  byParent.get(12) === CARD_COLOURS[0] &&
    byParent.get(14) === CARD_COLOURS[0] &&
    byParent.get(15) === CARD_COLOURS[1] &&
    byParent.get(16) === "#718096",
  [...byParent],
);
const byType = cardColours(cards, "type");
check("by type: bugs get their own colour", byType.get(12) === byType.get(15) && byType.get(14) !== byType.get(12));
check(
  "legend names each parent once",
  JSON.stringify(colourLegend(cards, "parent", byParent).map((entry) => entry.label)) === JSON.stringify(["#3 Checkout", "#4 Search"]),
);

const risky = { ...card, title: '<img src=x onerror="alert(1)">', owner: "<b>x</b>" };
const html = cardsHtml([risky], byParent, "medium");
check("card text is escaped", !html.includes("<img") && html.includes("&lt;img") && !html.includes("<b>"), html);
const page = printablePage([card], byParent, "small", "Cards");
check("the saved page has no script and no outside files", !/<script|src=|href=/i.test(page) && page.startsWith("<!DOCTYPE html>"));
check("the saved page carries the size", page.includes("height:58mm"));

check("ids from the menu are cleaned", JSON.stringify(printIds({ ids: [3, "4", 3, -1, 1.5, "x"] })) === JSON.stringify([3, 4]));
check("no configuration, no ids", printIds(undefined).length === 0);

void (async () => {
  const project = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
  const asked: string[] = [];
  (globalThis as any).fetch = async (url: string) => {
    asked.push(url);
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    if (url.includes("/wit/fields?"))
      return json({ value: [{ referenceName: "Microsoft.VSTS.Scheduling.StoryPoints", name: "Story Points", type: "double" }] });
    if (url.includes("/workitems?")) {
      const ids = (new URL(url).searchParams.get("ids") || "").split(",").map(Number);
      const known: Record<number, Record<string, unknown>> = {
        7: { "System.WorkItemType": "Task", "System.Title": "B", "System.Parent": 9 },
        8: { "System.WorkItemType": "Task", "System.Title": "A", "Microsoft.VSTS.Scheduling.StoryPoints": 3 },
        9: { "System.Title": "Parent" },
      };
      return json({ value: ids.map((id) => (known[id] ? { id, rev: 1, fields: known[id] } : null)) });
    }
    return json({}, 404);
  };
  const loaded = await loadCards(project as any, [8, 7, 99]);
  check("cards keep the picked order", loaded.cards.map((entry) => entry.id).join(",") === "8,7", loaded);
  check("the parent title is read", loaded.cards[1].parentTitle === "Parent");
  check("an unreadable item is counted", loaded.missing === 1 && !loaded.capped);
  check(
    "only estimate fields the project has are asked for",
    asked.some((url) => url.includes("StoryPoints")) && !asked.some((url) => url.includes("Scheduling.Effort")),
  );

  const keys = Object.keys(en) as (keyof typeof en)[];
  for (const language of LANGUAGES) {
    const table = PRINT_TEXT[language.code] || {};
    const missing = keys.filter((key) => !table[key]);
    check(`${language.code}: every Print cards word is translated`, !missing.length, missing);
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) || []).sort().join();
    const wrong = keys.filter((key) => table[key] && placeholders(table[key]!) !== placeholders(en[key]));
    check(`${language.code}: Print cards placeholders match`, !wrong.length, wrong);
    check(`${language.code}: the menu has its label`, !!PRINT_MENU_LABEL[language.code]);
  }
  check("menu label for a culture", printMenuLabel("de-DE") === "Karten drucken" && printMenuLabel("nl-NL") === "Print cards");
  check("text fills in", pc("count", { count: 4 }, "en") === "Cards: 4");
  check("Print cards is on by default", normalizeFeatures({}).printCards === true);
  check("a saved off stays off", normalizeFeatures({ defaults: 2, printCards: false }).printCards === false);

  const root = join(__dirname, "..", "..");
  for (const [file, prefix] of [
    ["vss-extension.json", "strideai"],
    ["vss-extension-dev.json", "strideai-free-dev"],
  ]) {
    const manifest = JSON.parse(readFileSync(join(root, file), "utf8")) as {
      contributions: { id: string; type: string; properties?: { uri?: string } }[];
    };
    const panel = manifest.contributions.find((entry) => entry.id === `${prefix}-print-panel`);
    check(
      `${file}: the panel is external content at dist/print.html`,
      panel?.type === "ms.vss-web.external-content" && panel.properties?.uri === "dist/print.html",
    );
  }
  const action = readFileSync(join(root, "src", "entries", "action.ts"), "utf8");
  check("the menu opens the panel", action.includes('openOwnPanel("print-panel"'));

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
