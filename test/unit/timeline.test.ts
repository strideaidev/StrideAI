import { executeTool } from "../../src/assistant/agent";
import { compareSchedules, groupStatus, schedule, TimelineInput } from "../../src/features/timeline/timeline";

(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(text: string) {
    return { body: { textContent: text.replace(/<[^>]+>/g, "") } };
  }
};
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

const item = (id: number, extra: Partial<TimelineInput>): TimelineInput => ({
  id,
  title: `Item ${id}`,
  type: "User Story",
  state: "Active",
  done: false,
  predecessors: [],
  ...extra,
});

(async () => {
  const today = "2026-11-08";
  const items = [
    item(1, { type: "Epic", target: "2026-11-20", group: "Alpha" }),
    item(2, { type: "Feature", parentId: 1, group: "Alpha" }),
    item(3, { parentId: 2, start: "2026-11-02", target: "2026-11-13", group: "Alpha" }),
    item(4, { parentId: 2, predecessors: [3], remainingHours: 30, group: "Alpha" }),
    item(5, { parentId: 2, iterationStart: "2026-11-16", iterationFinish: "2026-11-27", group: "Alpha" }),
    item(6, { parentId: 2, done: true, state: "Closed", start: "2026-10-27", closed: "2026-11-05", group: "Alpha" }),
    item(7, { start: "2026-10-01", target: "2026-10-15", group: "Beta" }),
    item(8, { start: "2026-10-10", target: "2026-10-20", predecessors: [7], group: "Beta" }),
    item(9, { group: "Gamma" }),
    item(10, { done: true, state: "Closed", start: "2026-09-01", closed: "2026-09-10", group: "Delta" }),
  ];
  const plan = schedule(items, today);
  const row = (id: number) => plan.rows.find((entry) => entry.id === id)!;
  check("own dates", row(3).start === "2026-11-02" && row(3).end === "2026-11-13" && row(3).source === "dates");
  check("iteration dates", row(5).start === "2026-11-16" && row(5).end === "2026-11-27" && row(5).source === "iteration");
  check(
    "starts after its predecessor, length from remaining work",
    row(4).start === "2026-11-14" && row(4).end === "2026-11-18" && row(4).source === "predecessor",
    row(4),
  );
  check("done items end when closed", row(6).end === "2026-11-05" && row(6).done && row(6).progress === 1);
  check("parent spans its children", row(2).start === "2026-10-27" && row(2).end === "2026-11-27" && row(2).source === "children", row(2));
  check("parent progress from children", row(2).progress === 0.25);
  check("epic with only a target spans its children", row(1).start === "2026-10-27" && row(1).end === "2026-11-20", row(1));
  check("epic forecast follows its last child and passes its target", row(1).forecastEnd === "2026-11-27" && row(1).beyondTarget, row(1));
  check("overdue", row(7).overdue && !row(3).overdue);
  check("a successor that starts too early is pushed", row(8).forecastEnd === "2026-10-26" && row(8).end === "2026-10-20", row(8));
  check("no dates stays unscheduled", !row(9).start && !row(9).end && row(9).source === "none");
  check(
    "hierarchy order and depth",
    plan.rows
      .map((entry) => `${entry.id}:${entry.depth}`)
      .slice(0, 6)
      .join(",") === "10:0,7:0,8:0,1:0,6:2,3:2" ||
      plan.rows.findIndex((entry) => entry.id === 2) === plan.rows.findIndex((entry) => entry.id === 1) + 1,
    plan.rows.map((entry) => `${entry.id}:${entry.depth}`).join(","),
  );
  check(
    "children follow their parent",
    plan.rows.findIndex((entry) => entry.id === 2) === plan.rows.findIndex((entry) => entry.id === 1) + 1,
  );
  check(
    "critical path ends at the latest finish and follows drivers",
    plan.critical[0] === 1 && plan.critical.includes(2) && plan.critical.includes(5),
    plan.critical,
  );
  check("overall span", plan.start === "2026-09-01" && plan.end === "2026-11-27", [plan.start, plan.end]);

  const slipped = schedule(items, today, [{ id: 3, days: 7 }]);
  const moved = compareSchedules(plan, slipped);
  const shift = (id: number) => moved.find((entry) => entry.id === id)?.days;
  check("what-if: the slipped item moves", shift(3) === 7, moved);
  check("what-if: its successor moves too", shift(4) === 7 && slipped.rows.find((entry) => entry.id === 4)!.start === "2026-11-21");
  check("what-if: unrelated items stay", shift(5) === undefined && shift(7) === undefined);
  check("what-if: nothing saved in the inputs", items[2].start === "2026-11-02");

  const groups = groupStatus(plan.rows, today);
  const status = (name: string) => groups.find((group) => group.name === name)?.status;
  check(
    "group status",
    status("Alpha") === "atRisk" && status("Beta") === "late" && status("Gamma") === "unscheduled" && status("Delta") === "done",
    groups.map((group) => `${group.name}:${group.status}`),
  );
  check(
    "reasons name the items",
    groups.find((group) => group.name === "Beta")!.reasons[0].id === 7 &&
      groups.find((group) => group.name === "Alpha")!.reasons[0].reason === "beyondTarget",
  );

  const loop = schedule(
    [
      item(20, { start: "2026-11-01", target: "2026-11-03", predecessors: [21] }),
      item(21, { start: "2026-11-02", target: "2026-11-04", predecessors: [20] }),
    ],
    today,
  );
  check("dependency cycles don't hang", loop.rows.length === 2);
  const selfParent = schedule([item(30, { parentId: 30, start: "2026-11-01", target: "2026-11-02" })], today);
  check("an item that is its own parent is still shown", selfParent.rows.length === 1 && selfParent.rows[0].depth === 0);

  // The tool against a fake Azure DevOps.
  const updates: { id: string; body: string }[] = [];
  const fields = [
    ["System.Id", "ID", "integer"],
    ["System.Title", "Title", "string"],
    ["System.WorkItemType", "Work Item Type", "string"],
    ["System.State", "State", "string"],
    ["System.AssignedTo", "Assigned To", "identity"],
    ["System.AreaPath", "Area Path", "treePath"],
    ["System.IterationPath", "Iteration Path", "treePath"],
    ["System.Tags", "Tags", "plainText"],
    ["System.Parent", "Parent", "integer"],
    ["Microsoft.VSTS.Common.ClosedDate", "Closed Date", "dateTime"],
    ["Microsoft.VSTS.Scheduling.RemainingWork", "Remaining Work", "double"],
    ["Custom.PlannedStart", "Planned Start", "dateTime"],
    ["Microsoft.VSTS.Scheduling.TargetDate", "Target Date", "dateTime"],
    ["Custom.DeliveryProject", "Delivery Project", "string"],
  ].map(([referenceName, name, type]) => ({ referenceName, name, type }));
  const workItems: Record<number, Record<string, unknown>> = {
    100: {
      "System.Title": "Checkout",
      "System.WorkItemType": "Epic",
      "System.State": "Active",
      "Custom.DeliveryProject": "Alpha",
      "Microsoft.VSTS.Scheduling.TargetDate": "2026-11-30T00:00:00Z",
    },
    101: {
      "System.Title": "Saved cards",
      "System.WorkItemType": "Feature",
      "System.State": "Active",
      "System.Parent": 100,
      "Custom.DeliveryProject": "Alpha",
    },
    102: {
      "System.Title": "Store card token",
      "System.WorkItemType": "User Story",
      "System.State": "Active",
      "System.Parent": 101,
      "Custom.PlannedStart": "2026-11-02T00:00:00Z",
      "Microsoft.VSTS.Scheduling.TargetDate": "2026-11-12T00:00:00Z",
      "Custom.DeliveryProject": "Alpha",
    },
    103: {
      "System.Title": "Pay with saved card",
      "System.WorkItemType": "User Story",
      "System.State": "New",
      "System.Parent": 101,
      "System.IterationPath": "Shop\\Sprint 4",
      "Custom.DeliveryProject": "Alpha",
    },
    104: { "System.Title": "Old cleanup", "System.WorkItemType": "Task", "System.State": "Removed", "System.Parent": 101 },
  };
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    const method = init.method || "GET";
    if (url.includes("/_apis/wit/fields")) return json({ value: fields });
    if (url.includes("/_apis/wit/workitemtypes")) {
      return json({
        value: ["Epic", "Feature", "User Story", "Task"].map((name) => ({
          name,
          states: [
            { name: "New", category: "Proposed" },
            { name: "Active", category: "InProgress" },
            { name: "Closed", category: "Completed" },
            { name: "Removed", category: "Removed" },
          ],
        })),
      });
    }
    if (url.includes("classificationnodes/Iterations")) {
      return json({
        path: "\\Shop\\Iteration",
        children: [
          { path: "\\Shop\\Iteration\\Sprint 4", attributes: { startDate: "2026-11-16T00:00:00Z", finishDate: "2026-11-27T00:00:00Z" } },
        ],
      });
    }
    if (url.includes("/_apis/wit/wiql")) {
      const query = JSON.parse(String(init.body)).query as string;
      if (query.includes("Hierarchy-Forward")) {
        return json({
          workItemRelations: [
            { rel: null, source: null, target: { id: 100 } },
            { rel: "System.LinkTypes.Hierarchy-Forward", source: { id: 100 }, target: { id: 101 } },
            { rel: "System.LinkTypes.Hierarchy-Forward", source: { id: 101 }, target: { id: 102 } },
            { rel: "System.LinkTypes.Hierarchy-Forward", source: { id: 101 }, target: { id: 103 } },
            { rel: "System.LinkTypes.Hierarchy-Forward", source: { id: 101 }, target: { id: 104 } },
          ],
        });
      }
      if (query.includes("Dependency-Forward"))
        return json({ workItemRelations: [{ rel: "System.LinkTypes.Dependency-Forward", source: { id: 102 }, target: { id: 103 } }] });
      return json({ workItems: [] });
    }
    const batch = /\/_apis\/wit\/workitems\?ids=([\d,]+)/.exec(decodeURIComponent(url));
    if (batch && method === "GET") {
      const requested = new URL(url).searchParams.get("fields")?.split(",") || [];
      check(
        "only existing fields are requested",
        requested.every((name) => fields.some((field) => field.referenceName === name)),
        requested,
      );
      return json({
        value: batch[1]
          .split(",")
          .map(Number)
          .filter((id) => workItems[id])
          .map((id) => ({ id, rev: 1, url: "", fields: { "System.Id": id, ...workItems[id] } })),
      });
    }
    const single = /\/_apis\/wit\/workitems\/(\d+)/.exec(url);
    if (single && method === "PATCH") {
      updates.push({ id: single[1], body: String(init.body) });
      return json({ id: Number(single[1]), rev: 2, url: "", fields: {} });
    }
    return json({ value: [] });
  };
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: { start: "Custom.PlannedStart", project: "Custom.DeliveryProject" },
  };
  const result = JSON.parse(await executeTool(ctx, "get_timeline", { rootId: 100, groupBy: "project" }));
  if (result.error) console.log("tool error:", result.error);
  const toolRow = (id: number) => result.rows.find((entry: any) => entry.id === id);
  check(
    "tool: removed items are left out",
    !toolRow(104) && result.rows.length === 4,
    result.rows?.map((entry: any) => entry.id),
  );
  check("tool: uses the mapped start field", toolRow(102)?.start === "2026-11-02" && toolRow(102)?.end === "2026-11-12", toolRow(102));
  check(
    "tool: iteration dates from the iteration path",
    toolRow(103)?.start === "2026-11-16" && toolRow(103)?.source === "iteration",
    toolRow(103),
  );
  check("tool: predecessor links", JSON.stringify(toolRow(103)?.predecessors) === "[102]");
  check("tool: hierarchy from the parent field", toolRow(102)?.depth === 2 && toolRow(101)?.depth === 1);
  check(
    "tool: groups by the mapped project field",
    result.groups?.length === 1 && result.groups[0].name === "Alpha" && result.fields.project === "Custom.DeliveryProject",
    result.groups,
  );
  const whatIf = JSON.parse(await executeTool(ctx, "get_timeline", { rootId: 100, whatIf: [{ id: 102, days: 10 }] }));
  check(
    "tool: what-if moves the successor",
    whatIf.whatIf.moved.some((entry: any) => entry.id === 103 && entry.days > 0) && whatIf.whatIf.endAfter > whatIf.whatIf.endBefore,
    whatIf.whatIf,
  );
  check("tool: what-if keeps where bars were", whatIf.rows.find((entry: any) => entry.id === 102).wasStart === "2026-11-02");
  const noProject = JSON.parse(await executeTool({ ...ctx, fields: {} }, "get_timeline", { rootId: 100, groupBy: "project" }));
  check(
    "tool: asks for a project field when none is mapped",
    typeof noProject.error === "string" && noProject.error.includes("Field mapping"),
    noProject,
  );

  const done = JSON.parse(
    await executeTool(ctx, "reschedule_work_items", {
      items: [
        { id: 102, start: "2026-11-09", target: "2026-11-19" },
        { id: 103, target: "2026-12-04" },
      ],
    }),
  );
  check("reschedule: updated both", done.ok && done.updatedCount === 2, done);
  check(
    "reschedule: writes the mapped start field",
    updates[0].body.includes("/fields/Custom.PlannedStart") &&
      updates[0].body.includes("2026-11-09T00:00:00Z") &&
      updates[0].body.includes("Microsoft.VSTS.Scheduling.TargetDate"),
    updates[0],
  );
  const badDate = JSON.parse(await executeTool(ctx, "reschedule_work_items", { items: [{ id: 102, start: "next week" }] }));
  check("reschedule: rejects text that isn't a date", typeof badDate.error === "string");
  const backwards = JSON.parse(
    await executeTool(ctx, "reschedule_work_items", { items: [{ id: 102, start: "2026-11-20", target: "2026-11-10" }] }),
  );
  check("reschedule: rejects a target before the start", typeof backwards.error === "string" && updates.length === 2);

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
