import { initializeAdo, supportsApiVersion } from "../../src/platform/ado";
import { executeTool } from "../../src/assistant/agent";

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

// Simulated server: LEVEL=6.0 is Azure DevOps Server 2020, 7.0 is Server 2022 RTM.
const LEVEL = Number(process.env.LEVEL || "6.0");
const SAY_VERSION = process.env.SAY_VERSION !== "0";
const PREVIEW_ONLY = ["/TestPoint", "/comments"];
const log: string[] = [];

(globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
  const method = init.method || "GET";
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const version = /api-version=([^&]+)/.exec(url)?.[1] || "";
  const number = Number(/^(\d+\.\d+)/.exec(version)?.[1]);
  const short = decodeURIComponent(url.replace("http://tfs.contoso.local/tfs/DefaultCollection/", "…/"));
  if (number > LEVEL) {
    log.push(`400 ${method} ${short}`);
    return json(
      {
        message: `The requested REST API version of ${version} is out of range for this server.${SAY_VERSION ? ` The latest REST API version for this server is ${LEVEL.toFixed(1)}.` : ""}`,
        typeKey: "VssVersionOutOfRangeException",
      },
      400,
    );
  }
  if (PREVIEW_ONLY.some((part) => url.includes(part)) && !version.includes("preview")) {
    log.push(`400 ${method} ${short}`);
    return json(
      {
        message: `The requested version "${version}" of the resource is under preview. The -preview flag must be supplied in the api-version for such requests. For example: "${version}-preview"`,
        typeKey: "VssInvalidPreviewVersionException",
      },
      400,
    );
  }
  log.push(`200 ${method} ${short}${init.body ? ` ${String(init.body).slice(0, 90)}` : ""}`);
  if (url.includes("/_apis/projects/p1/teams")) return json({ value: [{ id: "t1", name: "Fabrikam Team" }] });
  if (url.includes("/capacities"))
    return json({
      count: 1,
      value: [{ teamMember: { displayName: "Ayşe" }, activities: [{ name: "Development", capacityPerDay: 6 }], daysOff: [] }],
    });
  if (url.includes("/teamsettings/iterations"))
    return json({
      value: [
        {
          id: "it-3",
          name: "Sprint 3",
          path: "Fabrikam\\Sprint 3",
          attributes: { startDate: "2026-11-02T00:00:00Z", finishDate: "2026-11-13T00:00:00Z", timeFrame: "current" },
        },
      ],
    });
  if (url.includes("/comments")) return json({ id: 77 });
  if (url.includes("/TestPoint"))
    return json({ value: [{ id: 1, testCaseReference: { id: 501, name: "Login" }, results: { outcome: "passed" } }] });
  return json({ value: [] });
};

(async () => {
  let failures = 0;
  const check = (name: string, condition: unknown, detail?: unknown) => {
    if (condition) console.log(`ok   ${name}`);
    else {
      failures++;
      console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
    }
  };
  await initializeAdo();
  check(
    "server 2020: REST 6.0 is detected from the first refusal",
    !supportsApiVersion(7.1) &&
      supportsApiVersion(6.0) &&
      log[0].startsWith("400 GET …/_apis/projects?$top=1&api-version=7.1") &&
      log[1] === "200 GET …/_apis/projects?$top=1&api-version=6.0",
    log.slice(0, 2),
  );
  const ctx = {
    project: { id: "p1", name: "Fabrikam", collectionUri: "http://tfs.contoso.local/tfs/DefaultCollection/" },
    instructions: { general: "", perType: {} },
    fields: {},
    userName: "Jordan",
    userId: "u",
    uiLanguage: "en" as const,
    contentLanguage: "" as const,
  };
  log.length = 0;
  const capacity = JSON.parse(await executeTool(ctx as never, "get_team_capacity", {}));
  check(
    "server 2020: capacity of the current sprint",
    capacity.members?.[0]?.name === "Ayşe" && capacity.members[0].hoursPerDay === 6,
    capacity,
  );
  check(
    "server 2020: later calls go straight to 6.0",
    log.length > 0 && log.every((line) => line.startsWith("200 ") && line.includes("api-version=6.0")),
    log,
  );
  const comment = JSON.parse(await executeTool(ctx as never, "add_work_item_comment", { id: 5, text: "**Done** in `main`" }));
  check(
    "server 2020: comments use the preview API the server needs",
    comment.ok === true && comment.commentId === 77 && log.some((line) => line.includes("/comments?api-version=6.0-preview")),
    comment,
  );
  log.length = 0;
  const points = JSON.parse(await executeTool(ctx as never, "get_test_points", { planId: 7, suiteId: 71 }));
  check(
    "server 2020: a refused version is retried as preview",
    points.passRate === "100%" && log[0].startsWith("400 ") && log[1].includes("api-version=6.0-preview"),
    log,
  );
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
