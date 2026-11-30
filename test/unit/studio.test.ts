// Studio: one-click actions on a work item, and the two lenses they add (Six Cs, MoSCoW fit).
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CONVERT_FORMATS, STUDIO_ACTIONS, studioPrompt } from "../../src/features/studio/actions";
import { StudioPanel } from "../../src/features/studio/studioPanel";
import { availableLenses, BUILT_IN_LENSES } from "../../src/features/health/lenses";
import { chooseSkills } from "../../src/assistant/skills";
import { ApiMessage } from "../../src/assistant/chatClient";
import { en } from "../../src/locales/en";
import { LANGUAGES, setLanguage, t } from "../../src/i18n";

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
  "actions: includes layered scenarios and acceptance evidence with unique ids and existing keys",
  STUDIO_ACTIONS.some((action) => action.id === "layeredTests") &&
    STUDIO_ACTIONS.some((action) => action.id === "acceptanceEvidence") &&
    new Set(STUDIO_ACTIONS.map((action) => action.id)).size === STUDIO_ACTIONS.length &&
    STUDIO_ACTIONS.every((action) => action.label in en && action.description in en && action.prompt in en),
);
check(
  "actions: prompts name the item and the option where they have one",
  STUDIO_ACTIONS.every((action) => t(action.prompt).includes("{id}") && (!action.options || t(action.prompt).includes("{option}"))),
);
check(
  "prompt: fills id and option",
  studioPrompt("Check #{id} with '{option}'", 42, "testable") === "Check #42 with 'testable'" &&
    studioPrompt("Read #{id}", 7) === "Read #7",
);

// Every tile's prompt loads the skill that owns the tool it needs, so the first answer needs no extra round.
const ask = (content: string): ApiMessage => ({ role: "user", content });
const loads = (actionId: string, option: string | undefined, skill: string) => {
  const action = STUDIO_ACTIONS.find((item) => item.id === actionId)!;
  return chooseSkills([ask(studioPrompt(t(action.prompt), 12, option))]).has(skill as never);
};
check(
  "routing: health → backlog, impact → backlog, diagram/wireframe → visualize, tests → tests",
  loads("health", "testable", "backlog") &&
    loads("impact", undefined, "backlog") &&
    loads("diagram", "flowchart of the process", "visualize") &&
    loads("wireframe", undefined, "visualize") &&
    loads("tests", undefined, "tests"),
);
check("routing: translate loads bulk-free single item path (no bulk skill)", !loads("translate", "German", "bulk"));

check(
  "lenses: Six Cs and MoSCoW fit are built in with weighted criteria",
  BUILT_IN_LENSES.some((lens) => lens.id === "six-cs" && lens.criteria.length === 6) &&
    BUILT_IN_LENSES.some((lens) => lens.id === "moscow-fit" && lens.criteria.length === 5) &&
    BUILT_IN_LENSES.length === 7,
);
const lenses = availableLenses({ lenses: [], hidden: ["moscow-fit"] });
const html = renderToStaticMarkup(React.createElement(StudioPanel, { workItemId: 4312, lenses, disabled: false, onRun: () => undefined }));
check(
  "panel: tiles, lens options without the hidden lens, convert formats, languages",
  html.includes("Health check") &&
    html.includes(">Six Cs<") &&
    !html.includes(">MoSCoW fit<") &&
    html.includes(">Gherkin<") &&
    html.includes(">Deutsch<") &&
    (html.match(/class="studio-run"/g) || []).length === STUDIO_ACTIONS.length,
  html.slice(0, 300),
);
check(
  "panel: disabled state",
  (
    renderToStaticMarkup(React.createElement(StudioPanel, { workItemId: 1, lenses, disabled: true, onRun: () => undefined })).match(
      /class="studio-run" disabled=""/g,
    ) || []
  ).length === STUDIO_ACTIONS.length,
);
check(
  "tiles: every title and hint is short in every language, so no tile shows a paragraph",
  LANGUAGES.every(({ code }) =>
    STUDIO_ACTIONS.every((action) => t(action.label, undefined, code).length <= 32 && t(action.description, undefined, code).length <= 80),
  ),
  LANGUAGES.flatMap(({ code }) =>
    STUDIO_ACTIONS.filter((action) => t(action.label, undefined, code).length > 32).map((action) => `${code}:${action.id}`),
  ),
);
// A short work item tab starts with the tiles folded, unless the person opened them before.
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
};
(globalThis as any).window = { innerHeight: 460 };
const folded = renderToStaticMarkup(React.createElement(StudioPanel, { workItemId: 1, lenses, disabled: false, onRun: () => undefined }));
storage.set("strideai:studio:open", "1");
const reopened = renderToStaticMarkup(React.createElement(StudioPanel, { workItemId: 1, lenses, disabled: false, onRun: () => undefined }));
(globalThis as any).window = { innerHeight: 900 };
storage.clear();
const tall = renderToStaticMarkup(React.createElement(StudioPanel, { workItemId: 1, lenses, disabled: false, onRun: () => undefined }));
delete (globalThis as any).window;
delete (globalThis as any).localStorage;
check(
  "panel: folded on a short tab, open when the person opened it, open on a tall tab",
  !folded.includes("studio-grid") && reopened.includes("studio-grid") && tall.includes("studio-grid"),
);
check(
  "convert formats are self-describing for the model",
  CONVERT_FORMATS.every((format) => format.value.length > 20),
);

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall passed");
