// Wireframe: cleaning the screen spec, the layout, the SVG file, the tools, and the card.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { ApiMessage } from "../../src/assistant/chatClient";
import { chooseSkills } from "../../src/assistant/skills";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { CardActionsContext } from "../../src/chat/cards";
import { assessRisk } from "../../src/assistant/guardrails";
import { cleanWireframe, layoutScreen, toSvg } from "../../src/features/wireframe/wireframe";
import { wireframeTools } from "../../src/features/wireframe/toolsWireframe";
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

const spec = {
  title: "Orders",
  screens: [
    {
      id: "List Screen",
      name: "Order list",
      size: "desktop",
      regions: [
        {
          type: "header",
          components: [
            { type: "heading", label: "Fabrikam Portal", span: 6 },
            { type: "search", span: 4 },
            { type: "avatar", label: "Ada", span: 2 },
          ],
        },
        { type: "nav", components: [{ type: "tabs", items: ["Orders", "Invoices"] }] },
        { type: "sidebar", components: [{ type: "list", label: "Filters", items: ["Open", "Shipped"] }] },
        {
          type: "content",
          components: [
            { type: "heading", label: "Open orders" },
            { type: "button", items: ["Export CSV", "New order"], primary: true, note: "Story #4312" },
            { type: "table", columns: ["Order", "Customer", "Status"], rows: 99 },
            { type: "hologram", label: "Unknown" },
          ],
        },
        { type: "footer", components: [{ type: "text", label: "© Fabrikam" }] },
      ],
      next: ["detail", "nowhere", "list-screen"],
    },
    {
      id: "detail",
      name: "Order detail",
      size: "phone",
      regions: [
        {
          type: "content",
          components: [
            { type: "badge", label: "Shipped" },
            { type: "image", label: "Map" },
            { type: "button", label: "Track", primary: true },
          ],
        },
      ],
    },
    { id: "empty", name: "Nothing", regions: [] },
  ],
};
const cleaned = cleanWireframe(spec);
const wf = cleaned.wireframe!;
check(
  "clean: ids slugged, empty screen dropped, size default",
  wf.screens.length === 2 &&
    wf.screens[0].id === "list-screen" &&
    wf.screens[1].size === "phone" &&
    cleaned.issues.some((issue) => /"empty" has no components/.test(issue)),
  cleaned.issues,
);
check(
  "clean: unknown component becomes text with an issue, rows clamped",
  wf.screens[0].regions[3].components[3].type === "text" &&
    wf.screens[0].regions[3].components[2].rows === 8 &&
    cleaned.issues.some((issue) => /hologram/.test(issue)),
);
check(
  "clean: next links filtered to known screens, not itself",
  wf.screens[0].next?.join() === "detail" && cleaned.issues.some((issue) => /nowhere/.test(issue)),
  wf.screens[0].next,
);
check("clean: nothing usable is an error", !cleanWireframe({ screens: [] }).wireframe && !cleanWireframe(null).wireframe);

const drawing = layoutScreen(wf.screens[0]);
check(
  "layout: desktop width, grows with content, one callout",
  drawing.width === 1100 && drawing.height > 400 && drawing.notes.length === 1 && drawing.notes[0].text === "Story #4312",
  { h: drawing.height, notes: drawing.notes },
);
const rects = drawing.primitives.filter((p) => p.kind === "rect");
check("layout: header, nav, footer bands span the width", rects.filter((p) => p.kind === "rect" && p.x === 0 && p.w === 1100).length >= 3);
check(
  "layout: sidebar divider drawn, table has header row and 8 rows",
  drawing.primitives.some((p) => p.kind === "line" && p.x1 === p.x2) &&
    drawing.primitives.filter((p) => p.kind === "line" && p.y1 === p.y2 && p.x1 > 264).length >= 8,
);
const phone = layoutScreen(wf.screens[1]);
check(
  "layout: phone width and primary button inverse text",
  phone.width === 360 && phone.primitives.some((p) => p.kind === "text" && p.inverse && p.text === "Track"),
);
check(
  "layout: content never leaves the frame",
  drawing.primitives.every((p) => (p.kind === "rect" ? p.x + p.w <= 1100.5 && p.y + p.h <= drawing.height + 0.5 : true)),
);

const svg = toSvg(wf.screens[0], drawing);
check(
  "svg: standalone file with title, size, escaped text, and callout list",
  svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="1100"') &&
    svg.includes("<title>Order list</title>") &&
    svg.includes("Story #4312") &&
    !/<script/.test(svg) &&
    svg.includes("&amp;") === spec.title.includes("&"),
);
check(
  "svg: labels are escaped",
  toSvg({
    id: "x",
    name: "a<b",
    size: "phone",
    regions: [{ type: "content", components: [{ type: "heading", label: '<img src=x onerror="1">' }] }],
  }).includes("&lt;img src=x onerror=&quot;1&quot;&gt;"),
);

const ask = (content: string): ApiMessage => ({ role: "user", content });
check(
  "skill: wireframe words load visualize",
  chooseSkills([ask("Sketch a wireframe for the order list screen")]).has("visualize") &&
    chooseSkills([ask("Make a mockup of the login page")]).has("visualize"),
);
check(
  "tools: draft is read-only with a card, attach is a write tool",
  TOOLS.some((tool) => tool.function.name === "draft_wireframe") &&
    !WRITE_TOOLS.has("draft_wireframe") &&
    CARD_TOOLS.has("draft_wireframe") &&
    WRITE_TOOLS.has("attach_wireframe"),
);
check("guardrails: attaching is low risk", assessRisk("attach_wireframe", { workItemId: 1, name: "x", svg: "<svg/>" }).level === "low");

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
const calls: string[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
(globalThis as any).fetch = async (input: string, init: RequestInit = {}) => {
  const path = decodeURIComponent(new URL(input).pathname);
  calls.push(`${init.method || "GET"} ${path}`);
  if (path.endsWith("/_apis/wit/attachments")) return json({ id: "att1", url: "https://dev.azure.com/contoso/_apis/wit/attachments/att1" });
  if (/\/_apis\/wit\/workitems\/4312$/.test(path)) return json({ id: 4312, rev: 2, fields: {}, relations: [] });
  if (/\/_apis\/wit\/workItems\/4312\/comments$/i.test(path)) return json({ id: 1 });
  return json({ message: `unexpected ${path}` }, 404);
};

(async () => {
  const result = (await wireframeTools.run(toolCtx, "draft_wireframe", { ...spec, workItemIds: [4312, 0, "x"] })) as Record<string, any>;
  check(
    "tool: screens rendered with svg, notes, sizes, and item links",
    result.screens.length === 2 &&
      result.screens[0].svg.startsWith("<svg") &&
      result.screens[0].notes.length === 1 &&
      result.screens[1].width === 360 &&
      result.workItems.length === 1,
    Object.keys(result),
  );
  check(
    "tool: empty spec is an error",
    "error" in ((await wireframeTools.run(toolCtx, "draft_wireframe", { title: "x", screens: [] })) as object),
  );

  const attached = (await wireframeTools.run(toolCtx, "attach_wireframe", {
    workItemId: 4312,
    name: "Orders - List",
    svg: result.screens[0].svg,
    comment: "Draft",
  })) as Record<string, any>;
  check(
    "attach: uploads, links, comments",
    attached.attached === "Orders - List.svg" &&
      attached.commentPosted === true &&
      calls.some((call) => /POST .*attachments/.test(call)) &&
      calls.some((call) => /PATCH .*workitems\/4312/i.test(call)),
    { attached, calls },
  );
  let refused = "";
  await wireframeTools
    .run(toolCtx, "attach_wireframe", { workItemId: 4312, name: "x", svg: "<svg><script>1</script></svg>" })
    .catch((error: Error) => (refused = error.message));
  check("attach: scripts refused", /not a plain SVG/.test(refused), refused);

  const proposed: unknown[] = [];
  const html = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { ask: () => undefined, propose: (tool: string, args: unknown) => proposed.push([tool, args]) } },
      React.createElement(ResultCard, { name: "draft_wireframe", content: JSON.stringify(result), collapsed: false }),
    ),
  );
  check(
    "card: tabs per screen with flow arrow, svg drawn, callouts, actions",
    html.includes('role="tab"') &&
      html.includes("→ Order detail") &&
      html.includes("<svg") &&
      html.includes("Fabrikam Portal") &&
      html.includes("Story #4312") &&
      html.includes("Download SVG") &&
      html.includes("Attach to work item") &&
      html.includes('value="4312"'),
    html.slice(0, 300),
  );
  check(
    "card: nothing for errors",
    renderToStaticMarkup(
      React.createElement(ResultCard, { name: "draft_wireframe", content: JSON.stringify({ error: "x" }), collapsed: false }),
    ) === "",
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
