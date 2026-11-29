// Visualize: checking Mermaid source, the wiki page it becomes, the tool, and the card.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { ApiMessage } from "../../src/assistant/chatClient";
import { chooseSkills } from "../../src/assistant/skills";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { CardActionsContext } from "../../src/chat/cards";
import { checkDiagram, wikiPageContent, wikiPathFor } from "../../src/features/visualize/visualize";
import { visualizeTools } from "../../src/features/visualize/toolsVisualize";
import { setLanguage } from "../../src/i18n";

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

const flow =
  'flowchart LR\n  A["#101 Cart"] --> B["#102 Checkout"]\n  B --> C{"Paid?"}\n  C -->|yes| D["#103 Confirmation"]\n  C -->|no| B';
const fenced = checkDiagram("```mermaid\n" + flow + "\n```", "flowchart");
check(
  "check: fences removed, kind found, no issues",
  fenced.kind === "flowchart" && fenced.source === flow && fenced.issues.length === 0 && fenced.lines === 5,
  fenced,
);
check("check: wiki block removed", checkDiagram("::: mermaid\nsequenceDiagram\n  A->>B: hi\n:::").kind === "sequence");
check(
  "check: directives before the header are fine",
  checkDiagram("%% a comment\n---\ntitle: X\n---\nstateDiagram-v2\n  [*] --> New").kind === "state",
);
check(
  "check: unknown header reported",
  checkDiagram("pie\n  a: 1").issues.some((issue) => /not a diagram type/.test(issue)),
);
check(
  "check: kind mismatch reported",
  checkDiagram(flow, "sequence").issues.some((issue) => /asked for/.test(issue)),
);
check(
  "check: html, click, init rejected",
  checkDiagram('flowchart TB\n  A["<img src=x>"]\n  click A href "https://x"\n  %%{init: {}}%%').issues.length === 3,
);
check(
  "check: unbalanced brackets",
  checkDiagram('flowchart TB\n  A["x"] --> B[y').issues.some((issue) => /Unbalanced/.test(issue)) &&
    checkDiagram('flowchart TB\n  A["a (b"] --> B').issues.length === 0,
);
check("check: empty", checkDiagram("   ").issues[0] === "The diagram is empty.");
const long = checkDiagram("flowchart TB\n" + Array.from({ length: 400 }, (_, index) => `  N${index} --> N${index + 1}`).join("\n"));
check("check: long diagrams cut with a note", long.lines === 300 && long.issues.some((issue) => /300 lines/.test(issue)));

const page = wikiPageContent("Checkout flow", flow, "Shows the happy path.", [{ label: "#101", url: "https://x/101" }]);
check(
  "wiki page: title, mermaid block, note, links",
  page.startsWith("# Checkout flow\n\n::: mermaid\n") &&
    page.includes("\n:::\n\nShows the happy path.") &&
    page.includes("- [#101](https://x/101)") &&
    /Drawn with StrideAI on \d{4}-\d{2}-\d{2}/.test(page),
);
check(
  "wiki path: by kind, unsafe characters removed",
  wikiPathFor("Order: checkout / payment?", "flowchart") === "/Diagrams/Flowchart/Order checkout payment" &&
    wikiPathFor("", undefined) === "/Diagrams/Other/Diagram",
);

const ask = (content: string): ApiMessage => ({ role: "user", content });
check(
  "skill: diagram words load visualize",
  chooseSkills([ask("Draw a sequence diagram of the payment integration")]).has("visualize") &&
    chooseSkills([ask("Zeichne ein Diagramm des Bestellprozesses")]).has("visualize"),
);
check(
  "tool registered, read-only, with a card",
  TOOLS.some((tool) => tool.function.name === "draw_diagram") && !WRITE_TOOLS.has("draw_diagram") && CARD_TOOLS.has("draw_diagram"),
);

const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
};
const toolCtx = { ...ctx, runTool: async () => "" };

(async () => {
  const result = (await visualizeTools.run(toolCtx, "draw_diagram", {
    title: "Checkout flow",
    kind: "flowchart",
    mermaid: flow,
    note: "Happy path only.",
    workItemIds: [101, 102, "x", 0],
  })) as Record<string, any>;
  check(
    "tool: result with wiki page and links",
    result.kind === "flowchart" &&
      result.wiki.path === "/Diagrams/Flowchart/Checkout flow" &&
      result.workItems.length === 2 &&
      result.workItems[0].url.includes("/_workitems/edit/101") &&
      result.wiki.content.includes(flow),
    result,
  );
  const bad = (await visualizeTools.run(toolCtx, "draw_diagram", {
    title: "x",
    kind: "flowchart",
    mermaid: 'flowchart TB\n  click A href "https://x"',
  })) as { error?: string };
  check(
    "tool: blocking issues become an error with instructions",
    /click and href/.test(bad.error || "") && /call draw_diagram again/.test(bad.error || ""),
    bad,
  );

  const proposed: { tool: string; args: Record<string, unknown> }[] = [];
  const html = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { ask: () => undefined, propose: (tool: string, args: Record<string, unknown>) => proposed.push({ tool, args }) } },
      React.createElement(ResultCard, { name: "draw_diagram", content: JSON.stringify(result), collapsed: false }),
    ),
  );
  check(
    "card: title, source, kind, links, actions",
    html.includes("Checkout flow") &&
      html.includes("flowchart LR") &&
      html.includes("5 lines of Mermaid") &&
      html.includes(">#101<") &&
      html.includes("Save to wiki") &&
      html.includes("Copy Mermaid") &&
      html.includes('value="/Diagrams/Flowchart/Checkout flow"'),
    html.slice(0, 400),
  );
  check(
    "card: html in labels is escaped, not rendered",
    !renderToStaticMarkup(
      React.createElement(ResultCard, {
        name: "draw_diagram",
        content: JSON.stringify({ ...result, mermaid: 'flowchart TB\n  A["<b>x</b>"]' }),
        collapsed: false,
      }),
    ).includes("<b>x</b>"),
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
