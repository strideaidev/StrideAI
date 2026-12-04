// Studio: one-click actions on a work item, and the two lenses they add (Six Cs, MoSCoW fit).
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  actionsForLevel,
  BOX_ACTIONS,
  boxActions,
  boxKind,
  CONVERT_FORMATS,
  isBugType,
  moreBoxActions,
  STUDIO_ACTIONS,
  STUDIO_GROUPS,
  studioPrompt,
  studioRequest,
} from "../../src/features/studio/actions";
import { rollup, RollupItem } from "../../src/lib/rollup";
import { RollupBar } from "../../src/features/detailsBox/rollupBar";
import { BoxButtons, shownBoxActions, shownMoreActions } from "../../src/features/detailsBox/boxButtons";
import {
  canIndent,
  cleanOutline,
  indent,
  insertAfter,
  OutlineLine,
  outdent,
  outlineLevels,
  outlineToCreateItems,
  removeLine,
} from "../../src/features/breakdown/outline";
import { breakdownCards } from "../../src/features/breakdown/cardsBreakdown";
import { DEFAULT_FEATURES, normalizeFeatures } from "../../src/features/switchboard/features";
import { backlogLevels, childLevel, describeLevels, LevelKind, levelOf } from "../../src/lib/backlogLevels";
import { buildSystemPrompt } from "../../src/assistant/prompt";
import { BRIEF_LIMIT, normalizeBrief, normalizeShared } from "../../src/settings/settingsStore";
import { cleanShared, withSection } from "../../src/settings/sharedDraft";
import { StudioPanel } from "../../src/features/studio/studioPanel";
import { availableLenses, BUILT_IN_LENSES } from "../../src/features/health/lenses";
import { chooseSkills } from "../../src/assistant/skills";
import { ApiMessage } from "../../src/assistant/chatClient";
import { configurationOrNothing } from "../../src/platform/sdkConfiguration";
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
    BUILT_IN_LENSES.length === 16,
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
    (html.match(/class="studio-run"/g) || []).length === STUDIO_ACTIONS.filter((action) => !action.bugOnly && !action.upload).length,
  html.slice(0, 300),
);
check(
  "panel: disabled state",
  (
    renderToStaticMarkup(React.createElement(StudioPanel, { workItemId: 1, lenses, disabled: true, onRun: () => undefined })).match(
      /class="studio-run" disabled=""/g,
    ) || []
  ).length === STUDIO_ACTIONS.filter((action) => !action.bugOnly && !action.upload).length,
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
    actionsForLevel(STUDIO_ACTIONS, undefined).length === STUDIO_ACTIONS.filter((action) => !action.bugOnly && !action.upload).length &&
    actionsForLevel(STUDIO_ACTIONS, "portfolio")
      .map((action) => STUDIO_GROUPS.indexOf(action.group))
      .every((index, position, list) => position === 0 || list[position - 1] <= index),
  forTask,
);
const onBug = renderToStaticMarkup(
  React.createElement(StudioPanel, { workItemId: 9, lenses, disabled: false, onRun: () => undefined, level: "requirement", bug: true }),
);
check("tiles: a bug shows Inspect bug, other items don't", onBug.includes("Inspect bug") && !html.includes("Inspect bug"));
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

// Rollup: progress of the items below, counted on one level.
{
  const item = (id: number, type: string, category: string, size?: number): RollupItem => ({
    id,
    type,
    category,
    ...(size === undefined ? {} : { size }),
  });
  const epicTree = [
    item(1, "Feature", "InProgress"),
    item(2, "User Story", "Completed", 5),
    item(3, "User Story", "InProgress", 3),
    item(4, "Bug", "Proposed", 2),
    item(5, "User Story", "Removed", 8),
    item(6, "Task", "Completed"),
  ];
  const epic = rollup(levels, "Epic", epicTree);
  check(
    "rollup: an Epic counts its stories and bugs by points, leaving out removed items, features and tasks",
    epic?.level === "Stories" &&
      epic.unit === "points" &&
      epic.total === 10 &&
      epic.done === 5 &&
      epic.inProgress === 3 &&
      epic.notStarted === 2 &&
      epic.percent === 50 &&
      epic.items === 3 &&
      epic.doneItems === 1,
    epic,
  );
  const unsized = rollup(levels, "Feature", [
    item(2, "User Story", "Completed"),
    item(3, "User Story", "Proposed"),
    item(4, "User Story", "Proposed", 3),
  ]);
  check(
    "rollup: with few sized items it counts items instead",
    unsized?.unit === "items" && unsized.total === 3 && unsized.percent === 33,
    unsized,
  );
  const story = rollup(levels, "User Story", [item(7, "Task", "Completed", 8), item(8, "Task", "InProgress")]);
  check("rollup: a story counts its tasks, by count", story?.level === "Tasks" && story.unit === "items" && story.percent === 50, story);
  const featuresOnly = rollup(levels, "Initiative", [item(1, "Feature", "Completed"), item(9, "Epic", "InProgress")]);
  check(
    "rollup: without stories below, it counts the next level that has items",
    featuresOnly?.level === "Epics" && featuresOnly.items === 1,
    featuresOnly,
  );
  check(
    "rollup: nothing below gives no bar",
    rollup(levels, "Epic", []) === undefined && rollup(levels, "Epic", [item(5, "User Story", "Removed")]) === undefined,
  );
  const bar = renderToStaticMarkup(React.createElement(RollupBar, { summary: epic!, capped: true }));
  check(
    "rollup bar: percent, headline in points and the three widths",
    bar.includes("50%") &&
      bar.includes("5 of 10 points done (1 of 3 Stories)") &&
      bar.includes("width:50%") &&
      bar.includes("width:30%") &&
      bar.includes("width:20%") &&
      bar.includes("counted the first 2000"),
    bar,
  );
}

// Details box: up to four buttons that fit the level, and the panel runs the same request as the tile.
{
  const ids = (level: keyof typeof BOX_ACTIONS, features = DEFAULT_FEATURES) =>
    boxActions(level, features)
      .map((action) => action.id)
      .join(",");
  check(
    "box: every button is a real action that fits its level",
    (["portfolio", "requirement", "task"] as const).every((level) =>
      BOX_ACTIONS[level].every((id) => actionsForLevel(STUDIO_ACTIONS, level).some((action) => action.id === id)),
    ) && ids("portfolio") === "quality,analyze,delivery,breakdown,backlogDoc",
  );
  // Add from a document needs a parent that can hold a backlog: only on items known to be an Epic or Feature.
  check(
    "box: Add from a document shows on portfolio items only, never on an unknown level, and waits for a file",
    actionsForLevel(STUDIO_ACTIONS, "portfolio").some((action) => action.id === "backlogDoc") &&
      !actionsForLevel(STUDIO_ACTIONS, "requirement").some((action) => action.id === "backlogDoc") &&
      !actionsForLevel(STUDIO_ACTIONS, undefined).some((action) => action.id === "backlogDoc") &&
      !ids("unknown").includes("backlogDoc") &&
      !moreBoxActions("unknown", DEFAULT_FEATURES).some((action) => action.id === "backlogDoc") &&
      ids("portfolio", { ...DEFAULT_FEATURES, off: ["intake"] }) === "quality,analyze,delivery,breakdown" &&
      STUDIO_ACTIONS.find((action) => action.id === "backlogDoc")?.upload === true &&
      !STUDIO_ACTIONS.find((action) => action.id === "backlogDoc")?.pipeline,
  );
  check(
    "box: a bug gets its own set with Inspect bug first; Fix status shows once delivery exists",
    boxKind("requirement", "Bug") === "bug" &&
      boxKind("task", "Issue", "Issue") === "bug" &&
      boxKind("requirement", "User Story", "Bug") === "requirement" &&
      isBugType("bug") &&
      !isBugType(undefined) &&
      ids("bug").startsWith("inspectBug,") &&
      ids("bug").includes("tests") &&
      ids("bug").includes("improve") &&
      BOX_ACTIONS.bug.every((id) => id === "delivery" || STUDIO_ACTIONS.some((action) => action.id === id)),
    ids("bug"),
  );
  check(
    "box: Inspect bug only on bugs; a bug's More has no story code search",
    !actionsForLevel(STUDIO_ACTIONS, "requirement").some((action) => action.id === "inspectBug") &&
      actionsForLevel(STUDIO_ACTIONS, "requirement", true).some((action) => action.id === "inspectBug") &&
      !moreBoxActions("requirement", DEFAULT_FEATURES).some((action) => action.id === "inspectBug") &&
      !moreBoxActions("bug", DEFAULT_FEATURES).some((action) => ["codeImpact", "find", "inspectBug", "tests"].includes(action.id)) &&
      moreBoxActions("bug", DEFAULT_FEATURES).length > 0,
    moreBoxActions("bug", DEFAULT_FEATURES).map((action) => action.id),
  );
  check("box: no buttons when Studio is off", ids("portfolio", { ...DEFAULT_FEATURES, studio: false }) === "");
  check(
    "box: an area that is off drops its button",
    ids("portfolio", { ...DEFAULT_FEATURES, off: ["backlog"] }) === "delivery,breakdown,backlogDoc",
    ids("portfolio", { ...DEFAULT_FEATURES, off: ["backlog"] }),
  );
  check(
    "box: on by default and for settings saved before it existed, off when an admin turns it off",
    DEFAULT_FEATURES.detailsBox && normalizeFeatures({ off: [] }).detailsBox && !normalizeFeatures({ detailsBox: false }).detailsBox,
  );
  const breakdown = STUDIO_ACTIONS.find((action) => action.id === "breakdown")!;
  const request = studioRequest(breakdown, 189, { lenses: [], childTypes: ["Feature"] });
  check(
    "panel: Break down on an Epic asks for Features and names the item",
    request.title.includes("#189") && request.prompt.includes("189") && request.prompt.includes("Feature"),
    request,
  );
}

// Break down: an outline where the indent is a real backlog level.
{
  const below = outlineLevels(levels, "Initiative");
  check(
    "outline: levels below an item, none for tasks or types off the backlog",
    below?.map((level) => level.name).join(">") === "Epics>Features>Stories>Tasks" &&
      outlineLevels(levels, "Task") === undefined &&
      outlineLevels(levels, "Test Case") === undefined,
    below,
  );
  const epic = outlineLevels(levels, "epic")!;
  const { lines, issues } = cleanOutline(
    [
      { type: "Feature", title: "Checkout" },
      { type: "User Story", title: "Pay by card", acceptanceCriteria: "Visa works" },
      { type: "Task", title: "Card form" },
      { type: "Gizmo", title: "Odd one" },
      { type: "Task", title: "Orphan task" },
      { type: "Feature", title: "" },
      "junk",
    ],
    epic,
  );
  const shape = (list: OutlineLine[]) => list.map((line) => `${line.level}:${line.type}:${line.title}`).join("|");
  check(
    "outline: the model's draft keeps its levels; unknown types go to the top and orphans move up, both reported",
    shape(lines) === "0:Feature:Checkout|1:User Story:Pay by card|2:Task:Card form|0:Feature:Odd one|1:User Story:Orphan task" &&
      issues.length === 2,
    { lines: shape(lines), issues },
  );
  check("outline: Tab can't go past the line above or below the bottom level", !canIndent(lines, 0, epic) && !canIndent(lines, 2, epic));
  const tabbed = indent(lines, 3, epic);
  check(
    "outline: Tab moves a line and its own lines one level down, with the level's type",
    shape(tabbed) === "0:Feature:Checkout|1:User Story:Pay by card|2:Task:Card form|1:User Story:Odd one|2:Task:Orphan task",
    shape(tabbed),
  );
  const back = outdent(tabbed, 1, epic);
  check(
    "outline: Shift+Tab moves a line up a level; its own lines come along",
    shape(back) === "0:Feature:Checkout|0:Feature:Pay by card|1:User Story:Card form|1:User Story:Odd one|2:Task:Orphan task",
    shape(back),
  );
  const added = insertAfter(lines, 0, "n1", epic);
  const appended = insertAfter(lines, 4, "n2", epic);
  check(
    "outline: Enter on a parent adds its first child, otherwise a sibling",
    added.index === 1 && added.lines[1].level === 1 && added.lines[1].type === "User Story" && appended.lines[5].level === 1,
    shape(added.lines),
  );
  const removed = removeLine(lines, 1, epic);
  check(
    "outline: removing a line keeps the lines under it in the tree",
    shape(removed) === "0:Feature:Checkout|1:User Story:Card form|0:Feature:Odd one|1:User Story:Orphan task",
    shape(removed),
  );
  const items = outlineToCreateItems(
    [...lines.slice(0, 2), { key: "x", level: 2, type: "Task", title: "  " }, ...lines.slice(2)],
    {
      id: 42,
      area: "Shop\\Web",
      iteration: "Shop\\S1",
    },
    epic,
  );
  check(
    "outline: creates the tree on screen under the item, in its area and iteration, skipping empty lines",
    items.length === 5 &&
      items[0].parentId === 42 &&
      items[1].parentRef === items[0].ref &&
      items[2].parentRef === items[1].ref &&
      items[3].parentId === 42 &&
      items[1].fields["Microsoft.VSTS.Common.AcceptanceCriteria"] === "Visa works" &&
      items.every((item) => item.fields["System.AreaPath"] === "Shop\\Web" && item.title.trim()),
    items,
  );
  const card = (data: unknown) => {
    try {
      return renderToStaticMarkup(
        breakdownCards.render("draft_breakdown", data as Record<string, unknown>, false) || React.createElement("i"),
      );
    } catch (error) {
      return `THREW ${error instanceof Error ? error.message : String(error)}`;
    }
  };
  const html = card({ root: { id: 42, title: "Shop" }, levels: epic, lines, issues: [] });
  check(
    "outline card: lines at their level, read-only without chat actions, junk survives",
    html.includes("Pay by card") &&
      html.includes('aria-level="3"') &&
      !html.includes("outline-moves") &&
      !card({ root: 5, levels: [{}], lines: [1, null, { level: "x" }] }).startsWith("THREW") &&
      !card({ levels: [], lines: [] }).startsWith("THREW"),
    html.slice(0, 300),
  );
  check(
    "outline: the Break down tile's prompt loads the outline tool",
    chooseSkills([
      {
        role: "user",
        content: studioRequest(
          STUDIO_ACTIONS.find((a) => a.id === "breakdown")!,
          7,
          { lenses: [], childTypes: [] },
        ).prompt,
      },
    ]).has("intake"),
  );
}

// Timeline tile: Epics and Features only, grouped the way the person picks, through the charts skill.
{
  const timeline = STUDIO_ACTIONS.find((action) => action.id === "timeline")!;
  const request = studioRequest(timeline, 189, { lenses: [], childTypes: [] }, "iteration");
  check(
    "timeline tile: portfolio only, groups by person first, prompt carries the root and the grouping and loads charts",
    actionsForLevel(STUDIO_ACTIONS, "portfolio").includes(timeline) &&
      !actionsForLevel(STUDIO_ACTIONS, "requirement").includes(timeline) &&
      studioRequest(timeline, 189, { lenses: [], childTypes: [] }).prompt.includes("groupBy assignee") &&
      request.prompt.includes("rootId 189") &&
      request.prompt.includes("groupBy iteration") &&
      chooseSkills([{ role: "user", content: request.prompt }]).has("charts") &&
      !boxActions("portfolio", normalizeFeatures({ off: ["charts"] })).some((action) => action.id === "timeline"),
    request,
  );
}

// More: every other action that fits the level, none of the four already shown, nothing while the level loads.
{
  const more = (level: keyof typeof BOX_ACTIONS) => shownMoreActions(DEFAULT_FEATURES, level, true).map((action) => action.id);
  const story = more("requirement");
  const task = more("task");
  const feature = more("portfolio");
  check(
    "box more: the level's other actions, without the shown ones, Code impact only above tasks, Find in code only on tasks",
    story.length > 3 &&
      !story.some((id) => BOX_ACTIONS.requirement.includes(id)) &&
      !story.includes("find") &&
      story.includes("analyze") &&
      task.includes("convert") &&
      !task.includes("codeImpact") &&
      !task.includes("breakdown") &&
      feature.includes("timeline") &&
      !feature.includes("find") &&
      shownMoreActions(DEFAULT_FEATURES, "portfolio", false).length === 0 &&
      shownMoreActions({ ...DEFAULT_FEATURES, studio: false }, "portfolio", true).length === 0,
    { story, task, feature },
  );
  const html = renderToStaticMarkup(
    React.createElement(BoxButtons, {
      actions: boxActions("requirement", DEFAULT_FEATURES),
      more: shownMoreActions(DEFAULT_FEATURES, "requirement", true),
      onOpen: () => undefined,
    }),
  );
  check(
    "box more: a closed More button after the four, the list hidden until it opens",
    html.includes("Code impact") && html.includes('aria-expanded="false"') && html.includes(">More<svg") && !html.includes("box-more-list"),
    html,
  );
}

// The box's buttons: accent-colored with an icon each, nothing when there are no actions.
{
  const html = renderToStaticMarkup(
    React.createElement(BoxButtons, { actions: boxActions("portfolio", DEFAULT_FEATURES), onOpen: () => undefined }),
  );
  check(
    "box buttons: one accent button with an icon per action, none without actions",
    (html.match(/class="btn box-action"/g) || []).length === 5 &&
      (html.match(/<svg/g) || []).length === 5 &&
      html.includes("Break down") &&
      html.includes("Add from a document") &&
      renderToStaticMarkup(React.createElement(BoxButtons, { actions: [], onOpen: () => undefined })) === "",
    html,
  );
}

// The side panel's chat asks for its start while rendering, before the SDK handshake: that must not throw, or the panel
// never finishes loading. The real SDK throws there; the helper answers undefined instead.
{
  let threw = false;
  let start: unknown = "unset";
  try {
    start = configurationOrNothing();
  } catch {
    threw = true;
  }
  check(
    "panel start: no answer and no error before the SDK is ready",
    !threw && start === undefined && (configurationOrNothing(() => ({ workItemId: 7 })) as { workItemId: number }).workItemId === 7,
    { threw, start },
  );
}

// No buttons until the item's level is known, so a first set doesn't flash and change; then the level's own set.
{
  const ids = (level: LevelKind | undefined, settled: boolean) =>
    shownBoxActions(DEFAULT_FEATURES, level, settled)
      .map((action) => action.id)
      .join(",");
  check(
    "box buttons: none while the level loads, the level's set once loaded, the general set when unknown",
    ids("portfolio", false) === "" &&
      ids(undefined, false) === "" &&
      ids("portfolio", true) === "quality,analyze,delivery,breakdown,backlogDoc" &&
      ids(undefined, true) === "delivery,improve,criteria,quality" &&
      shownBoxActions(undefined, "portfolio", true).length === 0,
    [ids("portfolio", true), ids(undefined, true)],
  );
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall passed");
