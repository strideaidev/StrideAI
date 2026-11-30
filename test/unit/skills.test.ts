import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { buildSystemPrompt } from "../../src/assistant/prompt";
import { ApiMessage } from "../../src/assistant/chatClient";
import { CARD_TOOLS } from "../../src/chat/resultCard";
import { MessageKey, setLanguage, t } from "../../src/i18n";
import { de } from "../../src/locales/de";
import { es } from "../../src/locales/es";
import { fr } from "../../src/locales/fr";
import { tr } from "../../src/locales/tr";
import { chooseSkills, CORE_TOOLS, LOAD_SKILLS, loadSkills, selectTools, SKILL_IDS, SkillId, SKILLS } from "../../src/assistant/skills";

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

const ask = (text: string, extra: Partial<ApiMessage> = {}): ApiMessage => ({ role: "user", content: text, ...extra }) as ApiMessage;
const picked = (messages: ApiMessage[], focus?: "workitem" | "pullrequest") => [...chooseSkills(messages, focus)].sort();
const has = (messages: ApiMessage[], ...ids: SkillId[]) => ids.every((id) => chooseSkills(messages).has(id));

// Every tool is in the core or in exactly one skill, and every listed tool exists.
const names = TOOLS.map((tool) => tool.function.name);
const owners = new Map<string, string[]>();
for (const name of CORE_TOOLS) owners.set(name, ["core"]);
for (const skill of SKILLS) for (const name of skill.tools) owners.set(name, [...(owners.get(name) || []), skill.id]);
check(
  "every tool has exactly one home",
  names.every((name) => owners.get(name)?.length === 1),
  names.filter((name) => owners.get(name)?.length !== 1),
);
check(
  "every listed tool exists",
  [...owners.keys()].every((name) => names.includes(name)),
  [...owners.keys()].filter((name) => !names.includes(name)),
);
check("skill IDs and skills match", SKILLS.map((skill) => skill.id).join() === SKILL_IDS.join());

// Tools and cards are looked up by name, so a name used twice would hide one of them.
const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
check("tool names are unique", !duplicates.length, duplicates);
check(
  "every card belongs to a tool",
  [...CARD_TOOLS].every((name) => names.includes(name)),
  [...CARD_TOOLS].filter((name) => !names.includes(name)),
);
check(
  "every write tool exists",
  [...WRITE_TOOLS].every((name) => names.includes(name)),
  [...WRITE_TOOLS].filter((name) => !names.includes(name)),
);

// Questions pick their skills without an extra model call.
check("a plain question loads no skill", picked([ask("What is #123 about?")]).length === 0, picked([ask("What is #123 about?")]));
check("small talk loads no skill", picked([ask("hello")]).length === 0);
check("stand-up loads sprints", has([ask("Prepare the daily stand-up")], "sprints"));
check("Turkish capacity loads sprints", has([ask("Ekibin kapasitesi ne durumda?")], "sprints"));
check("failed build loads pipelines", has([ask("Why did the last build fail?")], "pipelines"));
check("PR number loads pull requests", has([ask("Review !42 please")], "pullrequests"));
check("gantt loads charts", has([ask("Show a Gantt chart for epic 12")], "charts"));
check("release notes load wiki", has([ask("Write release notes for the last two weeks")], "wiki"));
check("vulnerabilities load security", has([ask("Do we have critical vulnerabilities?")], "security"));
check("WSJF loads SAFe", has([ask("Rank the features by WSJF")], "safe"));
check("planning poker loads estimation", has([ask("Let's play planning poker for the sprint")], "estimation", "sprints"));
check("test plan loads tests", has([ask("What's the pass rate of the regression test plan?")], "tests"));
check("dashboard loads queries", has([ask("Save this as a query for our dashboard")], "queries"));
check("Word export loads documents", has([ask("Create a status report as Word")], "documents"));
check("cycle time loads backlog", has([ask("What is our cycle time this month?")], "backlog"));
check("repository loads code", has([ask("Which repository holds the login code?")], "code"));
check("German pipeline question", has([ask("Welche Bereitstellung ist fehlgeschlagen?")], "pipelines"));
check("Spanish roadmap question", has([ask("Muestra la hoja de ruta del proyecto")], "charts"));
check(
  "a pull request page loads pull requests and code",
  (["code", "pullrequests", "security"] as SkillId[]).every((id) => chooseSkills([ask("Summarize this")], "pullrequest").has(id)),
);
check(
  "pasted screenshots load screenshots",
  has([ask("Here is the error", { images: [{ name: "a.png", mime: "image/png" }] } as Partial<ApiMessage>)], "screenshots"),
);

// A short reply answers the offer at the end of the previous answer.
const offer: ApiMessage[] = [
  ask("Summarize sprint 12"),
  { role: "assistant", content: "Sprint 12 finished 18 of 20 items. Want me to save this summary as a wiki page?" },
  ask("yes please"),
];
check("a short yes follows the previous offer", has(offer, "wiki"));
const longReply: ApiMessage[] = [
  ask("x"),
  { role: "assistant", content: "Want me to save this summary as a wiki page?" },
  ask("No. Instead tell me which work items were closed by Emily Carter yesterday and today, sorted by title"),
];
check("a long new question doesn't inherit the offer", !chooseSkills(longReply).has("wiki"));

// Skills stay once used or loaded.
const used: ApiMessage[] = [
  ask("hi"),
  {
    role: "assistant",
    content: null,
    tool_calls: [{ id: "1", type: "function", function: { name: "get_pipeline_run", arguments: '{"id":5}' } }],
  },
  { role: "tool", tool_call_id: "1", content: "{}" },
  {
    role: "assistant",
    content: null,
    tool_calls: [{ id: "2", type: "function", function: { name: LOAD_SKILLS, arguments: '{"skills":["safe","nope"]}' } }],
  },
  { role: "tool", tool_call_id: "2", content: "{}" },
  ask("and now?"),
];
check("used and loaded skills stay; unknown IDs are ignored", picked(used).join() === "pipelines,safe", picked(used));

// Tools sent with a request.
const none = selectTools(TOOLS, new Set());
check(
  "core request: core tools plus load_skills",
  none.length === CORE_TOOLS.size + 1 && none[none.length - 1].function.name === LOAD_SKILLS,
  none.map((tool) => tool.function.name),
);
const pipelineTools = selectTools(TOOLS, new Set<SkillId>(["pipelines"])).map((tool) => tool.function.name);
check("a skill adds its tools", pipelineTools.includes("get_pipeline_run") && !pipelineTools.includes("get_wsjf"));
check("all skills loaded: no load_skills tool", !selectTools(TOOLS, new Set(SKILL_IDS)).some((tool) => tool.function.name === LOAD_SKILLS));
check(
  "load_skills answers with the tools it adds",
  JSON.stringify(loadSkills(["estimation"])) ===
    JSON.stringify({ loaded: ["estimation"], tools: ["start_planning_poker", "suggest_estimate"] }),
);
check("load_skills rejects unknown skills", "error" in loadSkills(["x"]) && "error" in loadSkills("pipelines"));

// The request is a fraction of the full size.
const ctx = {
  project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" } as any,
  instructions: { general: "", perType: {} },
  userName: "Jordan",
  userId: "u1",
  uiLanguage: "en" as const,
  contentLanguage: "" as const,
};
const size = (skills: Set<SkillId>) =>
  buildSystemPrompt(ctx, { skills, cards: CARD_TOOLS }).length + JSON.stringify(selectTools(TOOLS, skills)).length;
const full = buildSystemPrompt(ctx).length + JSON.stringify(TOOLS).length;
const core = size(new Set());
console.log(`     request size: core ${Math.round(core / 4)} tokens, full ${Math.round(full / 4)} tokens`);
check("a core request is under a third of the full size", core < full / 3, { core, full });
const corePrompt = buildSystemPrompt(ctx, { skills: new Set(), cards: CARD_TOOLS });
check(
  "core prompt lists every skill to load",
  SKILLS.every((skill) => corePrompt.includes(`- ${skill.id}: `)),
);
check("core prompt has no skill guide", !corePrompt.includes("get_pi_status") && !corePrompt.includes("Loaded skills:"));
check("core prompt lists only sent card tools", corePrompt.includes("cards: get_work_item") && !corePrompt.includes("get_burnup"));
const safePrompt = buildSystemPrompt(ctx, { skills: new Set<SkillId>(["safe"]), cards: CARD_TOOLS });
check(
  "a loaded skill brings its guide and leaves the catalog",
  safePrompt.includes("safe:\n- A PI is") && !safePrompt.includes("- safe: "),
);
check("the security rule about secrets stays in the core", corePrompt.includes("Never repeat a secret"));

// Suggestion chips in every language load the skills their English text loads, so they need no extra round.
const promptKeys = (Object.keys(de) as MessageKey[]).filter((key) => key.endsWith("Prompt"));
for (const [code, dictionary] of Object.entries({ de, fr, es, tr })) {
  const gaps = promptKeys.flatMap((key) => {
    const english = chooseSkills([ask(t(key, undefined, "en"))]);
    const translated = chooseSkills([ask(dictionary[key])]);
    const lost = [...english].filter((id) => !translated.has(id));
    return lost.length ? [`${key}: ${lost.join("+")} (${dictionary[key].slice(0, 60)})`] : [];
  });
  check(`${code} suggestion prompts load the same skills as English`, !gaps.length, gaps);
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall passed");
