// Golden prompts: what people really type must load the right skills, pick a sensible model tier, and keep the request
// small. The budgets fail the build when a change makes every request heavier or a common question stops routing.
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { buildSystemPrompt } from "../../src/assistant/prompt";
import { ApiMessage } from "../../src/assistant/chatClient";
import { classify } from "../../src/assistant/router";
import { chooseSkills, selectTools, SKILL_IDS, SkillId } from "../../src/assistant/skills";
import { CARD_TOOLS } from "../../src/chat/resultCard";
import { CARD_TOOLS as LISTED_CARD_TOOLS } from "../../src/chat/cardTools";
import { setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700));
  }
}

const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
  knowledge: "Types: User Story, Bug, Task. Teams: Portal team. Sprints: Sprint 41, Sprint 42 (current). Repositories: web, api.",
};
const ask = (text: string): ApiMessage[] => [{ role: "user", content: text }];

interface Golden {
  text: string;
  /** Skills that must be loaded ("core" means none required). */
  skills: SkillId[];
  /** Tools the prompt must be able to call. */
  tools?: string[];
  tier?: "simple" | "complex";
  focus?: "workitem" | "pullrequest";
}

const GOLDEN: Golden[] = [
  { text: "What is in #4312?", skills: [], tools: ["get_work_item"], tier: "simple" },
  { text: "Show me the open bugs assigned to me", skills: [], tools: ["run_query"], tier: "simple" },
  { text: "Write acceptance criteria for #4312 and propose the update", skills: [], tools: ["propose_rewrite", "update_work_item"] },
  { text: "Translate the description of #4312 into German", skills: [], tools: ["propose_rewrite"] },
  {
    text: "Check the health of the current sprint's stories with the INVEST lens",
    skills: ["backlog", "sprints"],
    tools: ["check_backlog_health", "score_backlog_health"],
  },
  {
    text: "What changes if we move #4312 to next sprint, what depends on it?",
    skills: ["backlog"],
    tools: ["assess_change_impact"],
  },
  {
    text: "The nightly Deploy run fails with this, what is wrong and how do we fix it?\n```\nSystem.NullReferenceException: Object reference not set\n   at Shop.Export.CsvWriter.Write(Order order)\n   at Shop.Export.Job.Run()\n```",
    skills: ["pipelines"],
    tier: "complex",
  },
  {
    text: "Rewrite the titles of every item in Sprint 42 to start with a verb",
    skills: ["bulk", "sprints"],
    tools: ["plan_bulk_run", "apply_bulk_changes"],
  },
  { text: "Why did the Deploy pipeline fail last night?", skills: ["pipelines"], tools: ["list_pipeline_runs", "get_pipeline_run"] },
  { text: "Review pull request !88 for security problems", skills: ["pullrequests"], tools: ["get_pull_request"], focus: "pullrequest" },
  { text: "Generate Playwright tests for #4312 in the web repository", skills: ["code"], tools: ["generate_files", "read_file"] },
  { text: "Draw a sequence diagram of the checkout flow from #4325", skills: ["visualize"], tools: ["draw_diagram"] },
  {
    text: "Sketch a wireframe of the order list screen described in #4312",
    skills: ["visualize"],
    tools: ["draft_wireframe", "attach_wireframe"],
  },
  {
    text: "Turn these meeting notes into work items:\n- customers want CSV export\n- invoices should be downloadable\n- fix duplicate emails",
    skills: ["intake"],
    tools: ["ask_intake_questions", "draft_work_items"],
  },
  { text: "What do we know about the customer self-service portal before we build it?", skills: ["discovery"], tools: ["explore_topic"] },
  { text: "What is our branching policy according to the wiki?", skills: ["wiki"], tools: ["search_wiki"] },
  { text: "How many story points did we finish per sprint in the last 6 sprints?", skills: ["sprints"], tools: ["list_iterations"] },
  { text: "Sprint report for Sprint 42 as a Word document", skills: ["documents", "sprints"], tools: ["create_document"] },
  { text: "Plan a poker session for the top 5 backlog items", skills: ["estimation"], tools: ["start_planning_poker"] },
  { text: "Are we on track for the PI? Show the SAFe view", skills: ["safe"], tools: ["get_pi_status"] },
  { text: "thanks!", skills: [], tier: "simple" },
  { text: "Wie gesund ist unser Backlog? Nutze die INVEST-Linse", skills: ["backlog"], tools: ["check_backlog_health"] },
  { text: "¿Por qué falló la canalización Deploy?", skills: ["pipelines"], tools: ["list_pipeline_runs"] },
  { text: "Sprint 42'deki tüm öğelerin başlıklarını fiille başlat", skills: ["bulk"], tools: ["plan_bulk_run"] },
  { text: "Résume la pull request !88 et dis-moi si elle est prête", skills: ["pullrequests"], tools: ["get_pull_request"] },
];

const MAX_TOOLS_PER_REQUEST = 70;
const MAX_PROMPT_CHARS = 26_000;
const MAX_TOOL_SCHEMA_CHARS = 60_000;

const toolNames = new Set(TOOLS.map((tool) => tool.function.name));
let heaviest = { text: "", tools: 0, prompt: 0, schema: 0 };
for (const golden of GOLDEN) {
  const skills = chooseSkills(ask(golden.text), golden.focus);
  const tools = selectTools(TOOLS, skills);
  const names = new Set(tools.map((tool) => tool.function.name));
  const prompt = buildSystemPrompt(ctx, { skills, cards: CARD_TOOLS });
  const schema = JSON.stringify(tools).length;
  if (schema + prompt.length > heaviest.schema + heaviest.prompt)
    heaviest = { text: golden.text, tools: tools.length, prompt: prompt.length, schema };
  const missingSkills = golden.skills.filter((skill) => !skills.has(skill));
  const missingTools = (golden.tools || []).filter((tool) => !names.has(tool));
  const unknownTools = (golden.tools || []).filter((tool) => !toolNames.has(tool));
  check(
    `routing: "${golden.text.slice(0, 50).replace(/\n/g, " ")}"`,
    !missingSkills.length && !missingTools.length && !unknownTools.length,
    { skills: [...skills], missingSkills, missingTools, unknownTools },
  );
  if (golden.tier) {
    const tier = classify(ask(golden.text), golden.focus);
    check(`tier: "${golden.text.slice(0, 40)}" is ${golden.tier}`, tier === golden.tier, tier);
  }
  check(
    `budget: "${golden.text.slice(0, 40)}" sends at most ${MAX_TOOLS_PER_REQUEST} tools and ${MAX_PROMPT_CHARS} prompt chars`,
    tools.length <= MAX_TOOLS_PER_REQUEST && prompt.length <= MAX_PROMPT_CHARS,
    { tools: tools.length, prompt: prompt.length },
  );
}
check(
  `budget: the heaviest request keeps its tool schemas under ${MAX_TOOL_SCHEMA_CHARS} chars`,
  heaviest.schema <= MAX_TOOL_SCHEMA_CHARS,
  heaviest,
);
console.log(
  `     heaviest: ${heaviest.tools} tools, ${heaviest.prompt} prompt chars, ${heaviest.schema} schema chars for "${heaviest.text.slice(0, 40)}"`,
);

// The chat page tells the model which tools have cards from a plain list; it must match the card modules exactly.
const notListed = [...CARD_TOOLS].filter((name) => !LISTED_CARD_TOOLS.has(name));
const noCard = [...LISTED_CARD_TOOLS].filter((name) => !CARD_TOOLS.has(name));
check("cards: cardTools.ts lists exactly the tools that have a card module", !notListed.length && !noCard.length, { notListed, noCard });
check(
  "cards: every listed card tool exists",
  [...LISTED_CARD_TOOLS].every((name) => toolNames.has(name)),
  [...LISTED_CARD_TOOLS].filter((name) => !toolNames.has(name)),
);

// Every tool explains when to use it, and write tools say what they change.
const thin = TOOLS.filter((tool) => (tool.function.description || "").trim().length < 30).map((tool) => tool.function.name);
check("tools: every description says what the tool does (30+ chars)", !thin.length, thin);
const writesWithoutVerb = [...WRITE_TOOLS].filter((name) => {
  const description = TOOLS.find((tool) => tool.function.name === name)?.function.description || "";
  return !/creat|updat|add|sav|commit|appl|set|post|start|run|queue|retry|cancel|decid|approv|publish|attach|delet|remov|link|assign|send|writ|mov|merg|complet|abandon|vot|reopen|resolv|upload|revert/i.test(
    description,
  );
});
check("tools: every write tool names what it changes", !writesWithoutVerb.length, writesWithoutVerb);

// The full prompt with every skill stays readable for a model: no duplicated guide lines.
const full = buildSystemPrompt(ctx, { skills: new Set(SKILL_IDS), cards: CARD_TOOLS });
const guideLines = full.split("\n").filter((line) => line.startsWith("- ") && line.length > 40);
const duplicates = guideLines.filter((line, index) => guideLines.indexOf(line) !== index);
check("prompt: no guide line appears twice when every skill is loaded", !duplicates.length, duplicates.slice(0, 3));

console.log(failures ? `\n${failures} failing` : "\nall passed");
process.exitCode = failures ? 1 : 0;
