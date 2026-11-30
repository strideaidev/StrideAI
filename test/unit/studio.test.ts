// Studio: one-click actions on a work item, and the two lenses they add (Six Cs, MoSCoW fit).
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { actionsForLevel, CONVERT_FORMATS, STUDIO_ACTIONS, STUDIO_GROUPS, studioPrompt } from "../../src/features/studio/actions";
import { backlogLevels, childLevel, describeLevels, levelOf } from "../../src/lib/backlogLevels";
import { buildSystemPrompt } from "../../src/assistant/prompt";
import { BRIEF_LIMIT, normalizeBrief, normalizeShared } from "../../src/settings/settingsStore";
import { cleanShared, withSection } from "../../src/settings/sharedDraft";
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
  STUDIO_ACTIONS.every(
    (action) => t(action.prompt).includes("{id}") && (!action.options || t(action.prompt).includes("{option}") || !!action.optionSuffix),
  ),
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

// Backlog levels: read from the process, top level first, including a custom level above Epic.
const config = {
  portfolioBacklogs: [
    {
      id: "Microsoft.FeatureCategory",
      name: "Features",
      rank: 3,
      workItemTypes: [{ name: "Feature" }],
      defaultWorkItemType: { name: "Feature" },
    },
    { id: "Microsoft.EpicCategory", name: "Epics", rank: 4, workItemTypes: [{ name: "Epic" }] },
    { id: "Custom.Initiatives", name: "Initiatives", rank: 5, workItemTypes: [{ name: "Initiative" }] },
  ],
  requirementBacklog: {
    id: "Microsoft.RequirementCategory",
    name: "Stories",
    rank: 2,
    workItemTypes: [{ name: "Spike" }, { name: "User Story" }],
    defaultWorkItemType: { name: "User Story" },
  },
  taskBacklog: { id: "Microsoft.TaskCategory", name: "Tasks", rank: 1, workItemTypes: [{ name: "Task" }] },
  hiddenBacklogs: ["Microsoft.EpicCategory"],
  bugsBehavior: "asRequirements",
};
const levels = backlogLevels(config);
check(
  "levels: top to bottom, with the custom level above Epic first",
  levels.map((entry) => entry.name).join(">") === "Initiatives>Epics>Features>Stories>Tasks",
  levels,
);
check(
  "levels: default type first, bugs join the level the team tracks them on, hidden levels kept and marked",
  levels[3].types.join(",") === "User Story,Spike,Bug" && levels[1].hidden === true && !levels[0].hidden,
  levels,
);
check(
  "levels: children go one level down; tasks and unknown types have none",
  childLevel(levels, "Initiative")?.types[0] === "Epic" &&
    childLevel(levels, "epic")?.types[0] === "Feature" &&
    childLevel(levels, "Bug")?.types[0] === "Task" &&
    !childLevel(levels, "Task") &&
    !childLevel(levels, "Test Case") &&
    levelOf(levels, "Feature")?.kind === "portfolio" &&
    levelOf(levels, "Task")?.kind === "task",
);
check(
  "levels: bugs as tasks, bugs off, and malformed input",
  backlogLevels({ ...config, bugsBehavior: "asTasks" })[4].types.includes("Bug") &&
    !backlogLevels({ ...config, bugsBehavior: "off" }).some((entry) => entry.types.includes("Bug")) &&
    backlogLevels(undefined).length === 0 &&
    backlogLevels({
      portfolioBacklogs: [
        { name: "No rank", workItemTypes: [{ name: "X" }] },
        { name: "", rank: 9, workItemTypes: [] },
      ] as never,
    }).length === 0,
);
check(
  "levels: described for the model in one line, top to bottom",
  describeLevels(levels).startsWith(
    "- Backlog levels, top to bottom: Initiatives (Initiative) > Epics (Epic) [hidden on the team backlog] > Features",
  ) && describeLevels([]) === "",
);

// Tiles by level: tasks get no Break down or test tiles; an unknown level shows every tile; groups keep their order.
const forTask = actionsForLevel(STUDIO_ACTIONS, "task").map((action) => action.id);
check(
  "tiles: a task hides Break down, criteria and tests; unknown level shows all, grouped in order",
  !forTask.includes("breakdown") &&
    !forTask.includes("tests") &&
    forTask.includes("improve") &&
    actionsForLevel(STUDIO_ACTIONS, undefined).length === STUDIO_ACTIONS.length &&
    actionsForLevel(STUDIO_ACTIONS, "portfolio")
      .map((action) => STUDIO_GROUPS.indexOf(action.group))
      .every((index, position, list) => position === 0 || list[position - 1] <= index),
  forTask,
);
const onEpic = renderToStaticMarkup(
  React.createElement(StudioPanel, {
    workItemId: 7,
    lenses,
    disabled: false,
    onRun: () => undefined,
    level: "portfolio",
    childTypes: ["Feature"],
  }),
);
const onTask = renderToStaticMarkup(
  React.createElement(StudioPanel, { workItemId: 8, lenses, disabled: false, onRun: () => undefined, level: "task" }),
);
check(
  "panel: an Epic offers Break down into Features under group headings; a task has no Break down",
  onEpic.includes(">Feature<") && onEpic.includes('class="studio-group"') && onEpic.includes(">Plan<") && !onTask.includes(">Break down<"),
);
check(
  "breakdown: the child type is named in the prompt",
  t("studioBreakdownType", { type: "Feature" }).includes("Feature") &&
    LANGUAGES.every(({ code }) => t("studioBreakdownType", undefined, code).includes("{type}")),
);

// Project brief: kept to its limit, sent as context only when set.
const promptCtx = {
  project: { id: "p-brief", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" } as any,
  instructions: { general: "", perType: {}, brief: "Contoso sells garden furniture. An Epic is a quarterly goal." },
  userName: "Jordan",
  userId: "u1",
  uiLanguage: "en" as const,
  contentLanguage: "" as const,
};
const withBrief = buildSystemPrompt(promptCtx);
check(
  "brief: in the prompt as context when set, absent when empty",
  withBrief.includes("Project brief from the administrators") &&
    withBrief.includes("An Epic is a quarterly goal.") &&
    withBrief.includes("not a list of instructions") &&
    !buildSystemPrompt({ ...promptCtx, instructions: { general: "", perType: {}, brief: "  " } }).includes("Project brief"),
);
check(
  "brief: cut to the limit, and anything that isn't text is dropped",
  normalizeBrief("x".repeat(BRIEF_LIMIT + 50)).length === BRIEF_LIMIT && normalizeBrief(42) === "" && normalizeBrief(undefined) === "",
);

const savedShared = normalizeShared({});
const editedShared = { ...savedShared, brief: "  New brief  ", currency: "€" };
check(
  "brief: saved with the Instructions section only, trimmed, and read back from storage",
  withSection("instructions", savedShared, editedShared).brief === "  New brief  " &&
    withSection("prompts", savedShared, editedShared).brief === "" &&
    cleanShared(editedShared, {}).brief === "New brief" &&
    normalizeShared({ brief: "Saved" } as never).brief === "Saved" &&
    savedShared.brief === "",
);

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall passed");
