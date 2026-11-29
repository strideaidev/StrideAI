import { CARD_TOOLS } from "../../src/chat/resultCard";
import { splitChoices } from "../../src/assistant/choices";
import { capabilities, EXPLORE_GROUPS, followUps, needsInput } from "../../src/assistant/explore";
import { loadLanguage, setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Choices
const basic = splitChoices(
  "Open P1 bugs went up to **7**.\n\nWant me to list them?\n\n```choices\nYes, list the 7 P1 bugs\nShow them by owner\n```",
);
check(
  "choices: text kept, block removed",
  basic.text === "Open P1 bugs went up to **7**.\n\nWant me to list them?" &&
    same(basic.choices, ["Yes, list the 7 P1 bugs", "Show them by owner"]),
  basic,
);
const marked = splitChoices('Pick:\n```choices\n1. First\n- Second\n* "Third"\n• Fourth\n2) Fifth\nSixth\n```\n');
check(
  "choices: bullets, numbers, and quotes are removed, at most five",
  same(marked.choices, ["First", "Second", "Third", "Fourth", "Fifth"]),
  marked.choices,
);
check(
  "choices: duplicates and empty or long lines are skipped",
  same(splitChoices(`\`\`\`choices\nYes\nyes\n\n${"x".repeat(130)}\nNo\n\`\`\``).choices, ["Yes", "No"]),
);
check(
  "choices: tildes and language case",
  same(splitChoices("Ok\n~~~Choices\nA\nB\n~~~").choices, ["A", "B"]) && splitChoices("Ok\n~~~Choices\nA\nB\n~~~").text === "Ok",
);
const streaming = splitChoices("Here is the plan.\n\n```choices\nYes, cre");
check(
  "choices: an unfinished block is hidden while streaming",
  streaming.text === "Here is the plan." && same(streaming.choices, ["Yes, cre"]),
  streaming,
);
check(
  "choices: other code blocks stay",
  splitChoices("Run:\n```bash\nnpm test\n```").text === "Run:\n```bash\nnpm test\n```" &&
    !splitChoices("Run:\n```bash\nnpm test\n```").choices.length,
);
const twice = splitChoices("A\n```choices\nOld\n```\nB\n```choices\nNew\n```");
check("choices: the last block wins and all are removed", same(twice.choices, ["New"]) && twice.text === "A\nB", twice);
check("choices: plain text is unchanged", same(splitChoices("Just an answer."), { text: "Just an answer.", choices: [] }));
check(
  "choices: an empty block gives no buttons",
  same(splitChoices("Done.\n```choices\n```").choices, []) && splitChoices("Done.\n```choices\n```").text === "Done.",
);
check("choices: Windows line endings", same(splitChoices("Ok\r\n```choices\r\nA\r\nB\r\n```\r\n"), { text: "Ok", choices: ["A", "B"] }));
check("choices: a singular choice fence works too", same(splitChoices("Ok\n```choice\nA\n```"), { text: "Ok", choices: ["A"] }));
check(
  "choices: markdown in an option shows as plain text",
  same(splitChoices("```choices\n**Yes**, list [#12 Login](https://x/12)\n```").choices, ["Yes, list #12 Login"]),
);
const arriving = ["Plan ready.\n\n```", "Plan ready.\n\n```cho", "Plan ready.\n\n~~~Choic", "Plan ready.\n\n```choices"];
check(
  "choices: a fence still arriving is hidden while streaming",
  arriving.every((text) => splitChoices(text, true).text === "Plan ready."),
  arriving.map((text) => splitChoices(text, true).text),
);
check(
  "choices: other fences arriving stay while streaming",
  splitChoices("Run:\n```bash", true).text === "Run:\n```bash" &&
    splitChoices("Run:\n```bash\nnpm test\n```", true).text === "Run:\n```bash\nnpm test\n```",
);
check("choices: a finished answer keeps a bare fence", splitChoices("Odd\n```").text === "Odd\n```");

// What StrideAI can do
setLanguage("en");
const english = capabilities();
check(
  "capabilities: includes seven visual role workflows without duplicates",
  ["roleQuality", "roleInsights", "rolePo", "roleSm", "roleManager", "roleRte", "rolePipeline"].every((id) =>
    english.some((item) => item.id === id),
  ) && new Set(english.map((item) => item.id)).size === english.length,
);
check(
  "capabilities: every group has some",
  EXPLORE_GROUPS.every((group) => english.filter((item) => item.group === group.id).length >= 5),
  EXPLORE_GROUPS.map((group) => english.filter((item) => item.group === group.id).length),
);
check(
  "capabilities: every text is translated",
  english.every((item) => item.title && item.detail && item.prompt && !/^(cap|suggest)[A-Z]/.test(item.title + item.detail + item.prompt)),
  english.filter((item) => /^(cap|suggest)/.test(item.title)),
);
check(
  "capabilities: prompts that need an item wait for it",
  needsInput(english.find((item) => item.id === "burnup")!.prompt) &&
    needsInput(english.find((item) => item.id === "review")!.prompt) &&
    !needsInput(english.find((item) => item.id === "wsjf")!.prompt),
);
check(
  "capabilities: prompts that need editing are marked",
  english
    .filter((item) => item.edit)
    .map((item) => item.id)
    .join() === "createPi,bug,yaml",
);
const kinds = new Set(english.map((item) => item.kind));
check(
  "capabilities: every kind is used",
  ["chart", "board", "document", "session", "change", "answer"].every((kind) => kinds.has(kind as never)),
);
const turkishLoaded = loadLanguage("tr").then(() => {
  setLanguage("tr");
  const turkish = capabilities();
  const untranslated = turkish.filter(
    (item, index) => item.title === english[index].title && !/^(Planning poker|WSJF|Burnup)/.test(item.title),
  );
  check(
    "capabilities: Turkish has its own texts",
    !untranslated.length && turkish.every((item, index) => item.prompt !== english[index].prompt),
    untranslated.map((item) => item.id),
  );
  setLanguage("en");
});

// Next steps under cards
const tools = [
  "get_timeline",
  "get_burnup",
  "get_cumulative_flow",
  "get_metric_tiles",
  "get_flow_metrics",
  "get_sprint_report",
  "check_backlog_quality",
  "get_program_board",
  "get_team_plan",
  "get_wsjf",
  "get_pi_objectives",
  "get_risks",
  "get_pi_status",
  "create_document",
  "get_security_overview",
  "review_pull_request_security",
];
check(
  "next steps: every card has some",
  tools.every((tool) => followUps(tool).length >= 1 && followUps(tool).every((text) => text && !/^next[A-Z]/.test(text))),
  tools.filter((tool) => !followUps(tool).length),
);
check(
  "next steps: only for tools that show cards",
  tools.every((tool) => CARD_TOOLS.has(tool)),
  tools.filter((tool) => !CARD_TOOLS.has(tool)),
);
check("next steps: none for other tools", followUps("run_query").length === 0);

void turkishLoaded.then(() => {
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
});
