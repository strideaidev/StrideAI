import { cleanBoard, cleanPin, MAX_PINS, PINNABLE_TOOLS, withoutPin, withPin, Pin } from "../../src/features/boards/boards";
import { cell, monthlyReport, reportPath } from "../../src/features/boards/report";
import { runReadTool } from "../../src/features/boards/pinRunner";
import { parseWidgetConfig, rollupIds, ROLLUP_WIDGET_ITEMS, widgetKind, widgetToolArgs } from "../../src/features/boards/widgets";
import { DEFAULT_MINUTES } from "../../src/settings/settingsStore";

(globalThis as any).window = globalThis;
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

(async () => {
  // Pins: only read-only visual tools, sane arguments.
  const pin = (extra: Record<string, unknown> = {}) =>
    cleanPin({
      id: "abc123",
      tool: "get_burnup",
      args: '{"rootId":1180}',
      title: "Burnup",
      pinnedBy: "Ayşe",
      pinnedAt: "2026-11-08T10:00:00Z",
      ...extra,
    });
  check("pin: arguments as JSON text are read", JSON.stringify(pin()?.args) === '{"rootId":1180}');
  check(
    "pin: only visual read tools",
    PINNABLE_TOOLS.every((tool) => !!pin({ tool })) &&
      !pin({ tool: "reschedule_work_items" }) &&
      !pin({ tool: "update_work_items" }) &&
      !pin({ tool: "run_query" }),
  );
  check("pin: malformed arguments are rejected", !pin({ args: "{nope" }) && !pin({ args: "[1,2]" }) && !pin({ args: 5 }));
  check("pin: oversized arguments are rejected", !pin({ args: { wiql: "x".repeat(9000) } }));
  check("pin: unsafe ids are rejected", !pin({ id: "../x" }) && !pin({ id: "" }));
  check("pin: long titles are cut", (pin({ title: "t".repeat(300) })?.title.length || 0) === 120);
  const board = cleanBoard({ id: "b1", name: "Team board", pins: [pin(), { tool: "commit_changes", id: "zz" }, null] })!;
  check("board: bad pins are dropped when read", board.pins.length === 1);
  check("board: needs a name and a safe id", !cleanBoard({ id: "b1", name: " " }) && !cleanBoard({ id: "b 1", name: "x" }));
  const second = pin({ id: "def456", tool: "get_metric_tiles", args: { tiles: [] } })!;
  const added = withPin(board, second);
  check("board: new pins go on top", added.pins.map((item) => item.id).join(",") === "def456,abc123");
  const again = withPin(added, { ...pin()!, id: "ghi789" });
  check("board: the same chart pinned twice moves to the top", again.pins.length === 2 && again.pins[0].id === "ghi789");
  check(
    "board: removing a pin",
    withoutPin(again, "ghi789")
      .pins.map((item) => item.id)
      .join(",") === "def456",
  );
  const full = {
    ...board,
    pins: Array.from({ length: MAX_PINS }, (_, index) => ({ ...pin()!, id: `p${index}`, args: { rootId: index } })) as Pin[],
  };
  let threw = false;
  try {
    withPin(full, second);
  } catch {
    threw = true;
  }
  check("board: a full board says so", threw);

  // Widgets
  check(
    "widget kinds from contribution ids",
    widgetKind("strideai.strideai.strideai-widget-budget") === "budget" &&
      widgetKind("strideai.strideai-free-dev.strideai-free-dev-widget-sprint-config") === "sprint" &&
      widgetKind("strideai.strideai.strideai-widget-impact") === "impact" &&
      widgetKind("strideai.strideai.strideai-widget-visual") === "visual" &&
      widgetKind("strideai.strideai.strideai-widget-rollup-config") === "rollup" &&
      widgetKind("strideai.strideai.strideai-widget-maturity") === "maturity" &&
      widgetKind("strideai.strideai-free-dev.strideai-free-dev-widget-realtime-config") === "realtime",
  );
  check(
    "maturity widget: one unit, team first, with the pipeline",
    JSON.stringify(widgetToolArgs("maturity", {})) === "{}" &&
      JSON.stringify(widgetToolArgs("maturity", { team: "Web", areaPath: "Shop\\Pay", pipeline: "Deploy" })) ===
        '{"team":"Web","pipeline":"Deploy"}' &&
      JSON.stringify(widgetToolArgs("maturity", { tag: "Mobile" })) === '{"tag":"Mobile"}' &&
      JSON.stringify(
        parseWidgetConfig({ customSettings: { data: JSON.stringify({ areaPath: "Shop\\Pay", tag: 5, pipeline: "Deploy" }) } }),
      ) === '{"areaPath":"Shop\\\\Pay","pipeline":"Deploy"}',
  );
  check(
    "real time widget: an item ID wins over the sprint",
    JSON.stringify(widgetToolArgs("realtime", {})) === '{"sprint":"current"}' &&
      JSON.stringify(widgetToolArgs("realtime", { team: "Web" })) === '{"team":"Web","sprint":"current"}' &&
      JSON.stringify(widgetToolArgs("realtime", { team: "Web", items: "#189, 200" })) === '{"id":189}',
  );
  check(
    "rollup widget: ids are whole, unique and capped",
    JSON.stringify(rollupIds("12, #34 12; 0 x 56")) === "[12,34,56]" &&
      rollupIds(Array.from({ length: 20 }, (_, i) => i + 1).join(" ")).length === ROLLUP_WIDGET_ITEMS &&
      rollupIds(undefined).length === 0 &&
      rollupIds("99999999999999999999").length === 0,
  );
  check(
    "rollup widget: items and query are kept and trimmed to size",
    JSON.stringify(parseWidgetConfig({ customSettings: { data: JSON.stringify({ items: "1 2", query: "Shared Queries/Epics" }) } })) ===
      '{"items":"1 2","query":"Shared Queries/Epics"}' &&
      (parseWidgetConfig({ customSettings: { data: JSON.stringify({ query: "q".repeat(900) }) } }).query || "").length === 400,
  );
  check(
    "widget settings are read safely",
    JSON.stringify(parseWidgetConfig({ customSettings: { data: '{"boardId":"b1","pinId":"p1","evil":1,"teamId":5}' } })) ===
      '{"boardId":"b1","pinId":"p1"}' &&
      JSON.stringify(parseWidgetConfig({ customSettings: { data: "not json" } })) === "{}" &&
      JSON.stringify(parseWidgetConfig(undefined)) === "{}",
  );

  // Read tools for boards and widgets
  (globalThis as any).fetch = async () => new Response(JSON.stringify({ message: "TF401019: no access" }), { status: 403 });
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  const failed = await runReadTool(ctx, "get_burnup", { rootId: 1 });
  check(
    "read tool errors are shown, not drawn",
    typeof failed.error === "string" && failed.error.includes("403") && !failed.content,
    failed,
  );

  // Monthly report
  check(
    "cells can't add links, HTML, math, or columns",
    cell("<img src=x onerror=alert(1)> | [x](javascript:alert(1)) $5 $6") ===
      "\\<img src=x onerror=alert(1)\\> \\| \\[x\\](javascript:alert(1)) \\$5 \\$6",
  );
  const shared: any = {
    connections: [{ id: "c1", provider: "azure", models: [{ id: "gpt", tier: "smart", inputPrice: 2, outputPrice: 8 }] }],
    currency: "$",
    limits: { everyone: {}, people: {}, action: "fast", teams: { t1: { name: "Web | Team", cost: 50 } }, teamOf: {} },
    insights: { hideNames: false, minutes: { ...DEFAULT_MINUTES }, budget: 60 },
  };
  const docs: any[] = [
    {
      id: "u1",
      userId: "u1",
      userName: "<b>Ayşe</b>",
      month: "2026-10",
      teamId: "t1",
      models: { "c1/gpt": { label: "gpt", answers: 12, input: 1_000_000, output: 250_000 } },
      days: { "03": { "c1/gpt": [12, 1_000_000, 250_000, 0, 0] } },
      actions: { "03": { workItemsCreated: 4, comments: 2 } },
    },
    {
      id: "u2",
      userId: "u2",
      userName: "Can `rm`",
      month: "2026-10",
      models: { "c1/gpt": { label: "gpt", answers: 3, input: 100_000, output: 10_000 } },
      days: { "05": { "c1/gpt": [3, 100_000, 10_000, 0, 0] } },
    },
  ];
  const options: any[] = [{ ref: "c1/gpt", label: "GPT (Azure)", tier: "smart" }];
  const report = monthlyReport({
    month: "2026-10",
    docs,
    shared,
    options,
    projectName: "Shop",
    generated: new Date("2026-11-01T09:00:00Z"),
  });
  console.log(
    report.markdown
      .split("\n")
      .filter((line) => line.includes("Ay") || line.includes("Can"))
      .join("\n"),
  );
  check(
    "report: title and intro",
    report.markdown.startsWith("# StrideAI report · October 2026") && report.markdown.includes("How Shop used StrideAI in October 2026"),
  );
  check(
    "report: summary with cost and budget",
    report.markdown.includes("| Cost | \\$4.28 (budget \\$60.00) |"),
    report.markdown.split("\n").find((line) => line.startsWith("| Cost")),
  );
  check(
    "report: answers, people, changes, hours",
    report.markdown.includes("| Answers | 15 |") &&
      report.markdown.includes("| Active people | 2 |") &&
      report.markdown.includes("| Changes approved | 6 |"),
  );
  check("report: team table escapes names", report.markdown.includes("| Web \\| Team |"));
  check("report: model table", report.markdown.includes("| GPT (Azure) | 15 |"));
  check(
    "report: changes table",
    report.markdown.includes("## Changes made with StrideAI") && report.markdown.includes("| Work items created | 4 |"),
  );
  const outsideCode = report.markdown.split("```csv")[0];
  check(
    "report: people names are escaped outside the CSV block",
    outsideCode.includes("\\<b\\>Ayşe\\</b\\>") && !outsideCode.includes("<b>Ayşe</b>"),
  );
  check(
    "report: CSV can't close its code block",
    report.markdown.includes("```csv\nPerson,Answers") && !report.csv.includes("`") && (report.markdown.match(/```/g) || []).length === 2,
  );
  check("report: no message content", !report.markdown.toLowerCase().includes("prompt:"));
  const hidden = monthlyReport({
    month: "2026-10",
    docs,
    shared: { ...shared, insights: { ...shared.insights, hideNames: true } },
    options,
    projectName: "Shop",
    generated: new Date(),
  });
  check("report: hide names", !hidden.markdown.includes("Ayşe") && !hidden.csv.includes("Can") && hidden.markdown.includes("Person 1"));
  check("report: wiki path", reportPath("2026-10") === "/StrideAI/Reports/2026-10");
  check(
    "report: empty months are flagged",
    monthlyReport({ month: "2026-09", docs: [], shared, options, projectName: "Shop", generated: new Date() }).empty,
  );

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
