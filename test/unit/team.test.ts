// Team page: role templates become wiki pages the loader reads back, and the page renders teammates with their source.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { SKILL_IDS } from "../../src/assistant/skills";
import { parseTeammate, slugId } from "../../src/features/teammates/spec";
import { wikiPagePathFor } from "../../src/features/teammates/loader";
import { ROLE_TEMPLATES, teammatePage } from "../../src/features/team/templates";
import { TeamPage } from "../../src/features/team/teamPage";
import { setLanguage, t } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };
(globalThis as any).window = globalThis;
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

const known = { tools: new Set(TOOLS.map((tool) => tool.function.name)), writeTools: WRITE_TOOLS, skills: new Set<string>(SKILL_IDS) };

check(
  "slug: titles become ids",
  slugId("Product Owner") === "product-owner" && slugId("  Ürün Sahibi! ") === "urun-sahibi" && slugId("!!!") === "",
);
check(
  "wiki path: under the root, kind folder, unsafe characters removed",
  wikiPagePathFor("/StrideAI/", "agent", "QA: Lead?") === "/StrideAI/Teammates/QA Lead",
);

for (const template of ROLE_TEMPLATES.filter((entry) => entry.id !== "custom")) {
  const page = teammatePage({
    name: t(template.name),
    description: t(template.description),
    skills: template.skills,
    readOnly: template.readOnly,
    duties: template.duties,
    instructions: template.instructions,
  });
  const parsed = parseTeammate(
    { repository: "Wiki", repositoryId: "wiki:w", path: `/StrideAI/Teammates/${t(template.name)}.md`, commit: "" },
    page,
    known,
  );
  check(
    `template ${template.id}: the page parses back without issues, with its skills, tools, and duties`,
    !!parsed.teammate &&
      !parsed.issues.length &&
      parsed.teammate.skills.join() === template.skills.join() &&
      (template.readOnly ? Array.isArray(parsed.teammate.tools) : parsed.teammate.tools === undefined) &&
      parsed.teammate.duties.length === template.duties.length,
    { issues: parsed.issues, page: page.slice(0, 200) },
  );
}
check(
  "template page: starts with a yaml block the wiki shows as code",
  teammatePage({ name: "X", description: "", skills: [], readOnly: false, duties: [], instructions: "Hi there" }).startsWith(
    "```yaml\nname: X\n```",
  ),
);

const project = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const po = parseTeammate(
  { repository: "Wiki", repositoryId: "wiki:w", path: "/StrideAI/Teammates/Product Owner.md", commit: "", url: "https://w/po" },
  teammatePage({
    name: "Product Owner",
    description: "Keeps the backlog ready",
    skills: ["backlog"],
    readOnly: false,
    duties: ["every day | sprint current | Draft the missing acceptance criteria"],
    instructions: "Help the PO.",
  }),
  known,
).teammate!;
const arch = parseTeammate(
  { repository: "web", repositoryId: "r1", path: "/.strideai/agents/architect/agent.md", commit: "c" },
  "---\nname: Architect\ntools: read-only\n---\nAdvise.",
  known,
).teammate!;
const html = renderToStaticMarkup(
  React.createElement(TeamPage, {
    project,
    library: { teammates: [po, arch], playbooks: [], issues: [], sources: [], loadedAt: 0 },
    settings: { enabled: true, repositories: ["web"], wiki: true, wikiRoot: "/StrideAI" },
    loading: false,
    runs: {},
    busy: false,
    onChat: () => undefined,
    onRunDuties: () => undefined,
    onOpenSettings: () => undefined,
    onSaved: () => undefined,
  }),
);
check(
  "page: cards with name, source, skills, duties count, Chat, Run duties, and an Edit link to the wiki page",
  html.includes("Product Owner") &&
    html.includes("Wiki page") &&
    html.includes("Repository web") &&
    html.includes("Backlog") &&
    html.includes("1 duties") &&
    html.includes(">Chat<") &&
    html.includes("Run duties now") &&
    html.includes('href="https://w/po"'),
  html.slice(0, 500),
);
check(
  "page: explains the three sources with the chosen repositories",
  html.includes("Where AI teammates come from") && html.includes("/StrideAI/Teammates") && html.includes("(web)"),
);
check(
  "page: says a teammate is AI and not a person, and marks every card as AI",
  html.includes(">AI teammates</h1>") &&
    html.includes("They are not people") &&
    html.includes("What is an AI teammate?") &&
    html.includes("Every change waits for your approval") &&
    (html.match(/class="ai-mark"/g) || []).length >= 2 &&
    !/<details[^>]*\bopen\b/.test(html),
);
const emptyHtml = renderToStaticMarkup(
  React.createElement(TeamPage, {
    project,
    library: { teammates: [], playbooks: [], issues: [], sources: [], loadedAt: 0 },
    settings: { enabled: true, repositories: [], wiki: true, wikiRoot: "/StrideAI" },
    loading: false,
    runs: {},
    busy: false,
    onChat: () => undefined,
    onRunDuties: () => undefined,
    onOpenSettings: () => undefined,
    onSaved: () => undefined,
  }),
);
check("page: the explanation is open while there are no teammates yet", /<details[^>]*\bopen\b/.test(emptyHtml));
const loadingHtml = renderToStaticMarkup(
  React.createElement(TeamPage, {
    project,
    library: { teammates: [po], playbooks: [], issues: [], sources: [], loadedAt: 0 },
    loading: true,
    settings: { enabled: true, repositories: [], wiki: true, wikiRoot: "/StrideAI" },
    runs: {},
    busy: false,
    onChat: () => undefined,
    onRunDuties: () => undefined,
    onOpenSettings: () => undefined,
    onSaved: () => undefined,
  }),
);
check(
  "page: while sources are still read it says so and already shows the teammates found",
  loadingHtml.includes("Looking for AI teammates") && loadingHtml.includes("Product Owner") && !html.includes("Looking for AI teammates"),
);

console.log(failures ? `\n${failures} failing` : "\nall passed");
process.stdout.write("", () => process.exit(failures ? 1 : 0));
