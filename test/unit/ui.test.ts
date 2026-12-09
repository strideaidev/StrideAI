// Renders the chat's building blocks to HTML and checks what people see, without a browser.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Conversation } from "../../src/assistant/conversations";
import { ChatSidebar, ChatSidebarProps } from "../../src/chat/chatSidebar";
import { ChatWelcome, ChatWelcomeProps } from "../../src/chat/chatWelcome";
import { Card, Pill } from "../../src/chat/cards";
import { Composer, ComposerProps } from "../../src/chat/composer";
import { StartScreen, StartScreenProps } from "../../src/chat/startScreen";
import { KIND_LABELS, quickStarts, SuggestedCard } from "../../src/assistant/explore";
import { t } from "../../src/i18n";
import { ROLES } from "../../src/settings/settingsStore";
import { coreCards } from "../../src/chat/cardsCore";
import { meter, positiveNumber } from "../../src/settings/limitWidgets";
import { clampZoom, stepZoom, zoomKey } from "../../src/platform/zoom";
import { ZoomControl } from "../../src/chat/zoomControl";
import { cleanKeys, sameSettings } from "../../src/settings/sharedDraft";
import type { SharedSettings } from "../../src/settings/settingsStore";

(globalThis as any).document = { documentElement: { lang: "en" } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

const html = (element: React.ReactElement) => renderToStaticMarkup(element);
const noop = () => undefined;

// ---------- Sidebar ----------

const now = Date.now();
const chat = (id: string, title: string, updatedAt: number, extra: Partial<Conversation> = {}): Conversation => ({
  id,
  title,
  updatedAt,
  messages: [],
  ...extra,
});
const sidebar = (props: Partial<ChatSidebarProps>) =>
  html(
    React.createElement(ChatSidebar, {
      conversations: [],
      userName: "Ada Lovelace",
      settingsOpen: false,
      onNew: noop,
      onOpen: noop,
      onRemove: noop,
      onOpenSettings: noop,
      ...props,
    }),
  );

const empty = sidebar({});
check("sidebar: empty history explains itself", empty.includes("Your conversations will appear here."), empty);
check("sidebar: shows the person's initial and name", empty.includes(">A</span>") && empty.includes("Ada Lovelace"), empty);
check("sidebar: no name falls back to You", sidebar({ userName: "" }).includes(">You<"));

const filled = sidebar({
  activeId: "b",
  conversations: [
    chat("a", "Sprint review", now),
    chat("b", "Release notes", now - 40 * 86_400_000, {
      shared: { sessionId: "s", ownerId: "o", ownerName: "Grace", members: [] },
    }),
    chat("c", "Waiting item", now, {
      pending: [{ toolCallId: "t", name: "update_work_items", args: {} }],
    }),
  ],
});
check("sidebar: chats are grouped by day", filled.indexOf("Today") >= 0 && filled.indexOf("Today") < filled.indexOf("Older"), filled);
check("sidebar: the open chat is highlighted", /history-item active"[^>]*>(?:(?!history-item).)*Release notes/.test(filled), filled);
check("sidebar: shared chats are marked", filled.includes("history-shared"));
check("sidebar: chats waiting for approval are marked", filled.includes("history-badge"));
check("sidebar: every chat can be deleted", (filled.match(/history-delete/g) || []).length === 3);
check("sidebar: settings button shows when settings are open", sidebar({ settingsOpen: true }).includes("icon-button active"));

// ---------- Welcome ----------

const welcome = (props: Partial<ChatWelcomeProps>, children?: React.ReactNode) =>
  html(
    React.createElement(
      ChatWelcome,
      {
        firstName: "Ada",
        intro: "Ask about Fabrikam.",
        onCheckSetup: noop,
        hasModels: true,
        onSetUp: noop,
        onSaveKey: async () => true,
        ...props,
      },
      children,
    ),
  );

const ready = welcome({}, React.createElement("div", { className: "explorer-stub" }));
check("welcome: greets by first name", ready.includes("How can I help today, Ada?"), ready);
check("welcome: shows the intro", ready.includes("Ask about Fabrikam."));
check("welcome: shows the suggestions once set up", ready.includes("explorer-stub"));
check("welcome: no setup card once set up", !ready.includes("setup-card"));

const problem = welcome({ problem: "403 Forbidden" });
check(
  "welcome: a setup problem is an alert with a check button",
  problem.includes('role="alert"') && problem.includes("403 Forbidden"),
  problem,
);

const admin = welcome({ hasModels: false, canManage: true }, React.createElement("div", { className: "explorer-stub" }));
check("welcome: admins are asked to connect a model", admin.includes("Connect a model to get started") && admin.includes("btn-primary"));
check("welcome: no suggestions before a model is connected", !admin.includes("explorer-stub"));
const member = welcome({ hasModels: false, canManage: false });
check(
  "welcome: members learn it isn't set up, without a button",
  member.includes("isn&#x27;t set up yet") && !member.includes("btn-primary"),
  member,
);

const key = welcome({ keyConnectionName: "Azure OpenAI" });
check("welcome: asks for the person's key by connection name", key.includes("Add your API key for Azure OpenAI"), key);
check("welcome: the key field is a password field", key.includes('type="password"') && key.includes('autoComplete="off"'));
check("welcome: save is disabled until a key is typed", /type="submit"[^>]*disabled=""/.test(key), key);

// ---------- Composer ----------

const composer = (props: Partial<ComposerProps>) =>
  html(
    React.createElement(Composer, {
      project: { id: "p", name: "Fabrikam", collectionUri: "https://dev.azure.com/o/" },
      value: "How is the sprint going?",
      onChange: noop,
      images: [],
      onImages: noop,
      onSend: noop,
      onStop: noop,
      enabled: true,
      running: false,
      canStop: false,
      prompts: [],
      inputRef: React.createRef<HTMLTextAreaElement>(),
      onError: noop,
      ...props,
    } as ComposerProps),
  );
const sendButton = (markup: string) => /<button type="submit"[^>]*>/.exec(markup)?.[0] || "";
check("composer: a typed question can be sent", !sendButton(composer({})).includes("disabled"), sendButton(composer({})));
const offline = composer({ offline: true });
check(
  "composer: offline blocks sending",
  sendButton(offline).includes("disabled") && sendButton(offline).includes('aria-label="Offline"'),
  offline,
);
check("composer: offline still allows typing", /<textarea(?![^>]*disabled)[^>]*>/.test(offline), offline);

const called = composer({ value: "", label: "Type your question here", placeholder: "e.g. an example" });
check(
  "composer: the start screen labels the box and shows an example",
  called.includes("composer-label") && called.includes("Type your question here") && called.includes('placeholder="e.g. an example"'),
  called,
);
check("composer: no label away from the start screen", !composer({}).includes("composer-label"));

// ---------- Start screen ----------

const general: SuggestedCard[] = ["One", "Two", "Three", "Four", "Five"].map((title) => ({
  key: title,
  title,
  detail: `${title} detail`,
  prompt: `${title} prompt`,
  team: false,
}));
const start = (props: Partial<StartScreenProps>) =>
  html(
    React.createElement(StartScreen, {
      suggested: general,
      role: "",
      onRole: noop,
      onPick: noop,
      onAsk: noop,
      onUpload: noop,
      onWorkbench: noop,
      onExplore: noop,
      ...props,
    } as StartScreenProps),
  );
const count = (markup: string, text: string) => markup.split(text).length - 1;
const first = start({});
check("start: three ways in", count(first, 'class="start-door ') === 3, first);
check("start: every role is offered", count(first, 'class="start-role ') === ROLES.length, first);
check("start: no role is picked in advance", !first.includes('aria-pressed="true"'), first);
check("start: four popular suggestions before a role is picked", count(first, 'class="start-row"') === 4 && !first.includes("Five"), first);
check("start: every action stays one click away", /See all \d+ actions/.test(first), first);
const asDeveloper = start({ role: "developer" });
check("start: the picked role is marked", count(asDeveloper, 'aria-pressed="true"') === 1, asDeveloper);
check(
  "start: a role shows all of its quick starts",
  quickStarts("developer").every((item) => asDeveloper.includes(item.title)) &&
    count(asDeveloper, 'class="start-row"') === quickStarts("developer").length,
  asDeveloper,
);
check(
  "start: a role's suggestions say what they give back",
  quickStarts("developer").every((item) => asDeveloper.includes(`title="${t(KIND_LABELS[item.kind])}"`)),
  asDeveloper,
);
check("start: general suggestions claim nothing they don't know", !start({}).includes('class="start-row" title='));
const asOwner = start({ role: "productOwner" });
check("start: a role keeps its own board", asOwner.includes(quickStarts("productOwner")[0].title), asOwner);
const pinnedFirst = start({
  role: "developer",
  suggested: [{ key: "team", title: "Team pinned prompt", detail: "", prompt: "p", team: true, pinned: true }, ...general],
});
check(
  "start: a pinned team prompt comes first",
  pinnedFirst.indexOf("Team pinned prompt") > 0 &&
    pinnedFirst.indexOf("Team pinned prompt") < pinnedFirst.indexOf(quickStarts("developer")[0].title, pinnedFirst.indexOf("start-rows")),
  pinnedFirst,
);
const noDoors = start({ onUpload: undefined, onWorkbench: undefined });
check(
  "start: ways in that are switched off are left out",
  count(noDoors, 'class="start-door ') === 1 && !noDoors.includes("Open Workbench") && !noDoors.includes("Choose a file"),
  noDoors,
);

// ---------- Cards ----------

check("pill: tone follows the state", html(React.createElement(Pill, { text: "Done" })).includes("tone-done"));
check("pill: an empty state renders nothing", html(React.createElement(Pill, { text: "" })) === "");
check(
  "card: collapsed cards hide their body",
  !html(React.createElement(Card, { icon: null, title: "T", collapsed: true, children: "secret body" })).includes("secret body"),
);
check(
  "card: links only open http(s) addresses",
  !html(React.createElement(Card, { icon: null, title: "T", url: "javascript:alert(1)", children: "x" })).includes("javascript:"),
);

const items = coreCards.render(
  "search_work_items",
  {
    items: [
      { id: 101, type: "Bug", title: "Login fails", state: "Active", url: "https://dev.azure.com/o/p/_workitems/edit/101" },
      { id: 102, type: "User Story", title: "Export to Excel", state: "Closed" },
    ],
  },
  false,
);
const itemsHtml = html(items as React.ReactElement);
check("work items card: lists every item", itemsHtml.includes("Login fails") && itemsHtml.includes("Export to Excel"), itemsHtml);
check("work items card: shows ids", itemsHtml.includes("101") && itemsHtml.includes("102"));
check(
  "core cards: every core list tool has a card",
  ["search_work_items", "list_pull_requests", "list_pipeline_runs", "get_sprint_report"].every((name) => coreCards.tools.includes(name)),
);

// ---------- Limits and settings helpers ----------

check("meter: warns from 80%", html(meter(0.85)).includes("warning") && html(meter(0.85)).includes("85%"));
check(
  "meter: reached at 100% and the bar stops at full width",
  html(meter(1.4)).includes("reached") && html(meter(1.4)).includes("width:100%"),
);
check("positive number: accepts positive values", positiveNumber("12.5") === 12.5);
check(
  "positive number: rejects empty, zero, negative, and text",
  ["", " ", "0", "-3", "abc"].every((value) => positiveNumber(value) === undefined),
);

const shared = { connections: [{ id: "c1" }, { id: "c2" }] } as unknown as SharedSettings;
const keys = cleanKeys({ c1: "  sk-1 ", c2: "  ", gone: "sk-3" }, shared);
check("keys: trimmed, empty ones and removed connections dropped", JSON.stringify(keys) === JSON.stringify({ c1: "sk-1" }), keys);
check("same settings: key order doesn't matter", sameSettings({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }));
check("same settings: array order does", !sameSettings({ list: [1, 2] }, { list: [2, 1] }));

// Zoom for small screens: fixed steps from 80 to 150%, Ctrl/Cmd shortcuts, and a control in the header.
check("zoom: unreadable values are 100%", clampZoom("abc") === 1 && clampZoom(null) === 1 && clampZoom(-2) === 1);
check("zoom: values snap to the nearest step", clampZoom(1.27) === 1.25 && clampZoom("0.5") === 0.8 && clampZoom(3) === 1.5);
check(
  "zoom: steps up and down and stops at the ends",
  stepZoom(1, 1) === 1.1 && stepZoom(1, -1) === 0.9 && stepZoom(1.5, 1) === 1.5 && stepZoom(0.8, -1) === 0.8,
);
const keyOf = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }>) =>
  zoomKey({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods });
check(
  "zoom: Ctrl or Cmd with plus, minus and zero",
  keyOf("=", { ctrlKey: true }) === 1 &&
    keyOf("+", { metaKey: true }) === 1 &&
    keyOf("-", { ctrlKey: true }) === -1 &&
    keyOf("0", { metaKey: true }) === 0,
);
check(
  "zoom: plain keys and Alt combinations are left alone",
  keyOf("+", {}) === undefined && keyOf("-", { ctrlKey: true, altKey: true }) === undefined,
);
const zoomHtml = renderToStaticMarkup(React.createElement(ZoomControl));
check(
  "zoom: the control shows the level and both buttons",
  zoomHtml.includes("100%") && (zoomHtml.match(/<button/g) || []).length === 3,
  zoomHtml,
);

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall passed");
