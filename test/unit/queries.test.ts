import { executeTool } from "../../src/assistant/agent";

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
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700));
  }
}

(async () => {
  // An in-memory query tree: path -> item.
  const items = new Map<string, { id: string; name: string; path: string; isFolder?: boolean; wiql?: string }>([
    ["My Queries", { id: "f-my", name: "My Queries", path: "My Queries", isFolder: true }],
    ["Shared Queries", { id: "f-shared", name: "Shared Queries", path: "Shared Queries", isFolder: true }],
    [
      "Shared Queries/Dashboards/Open P1 bugs",
      { id: "q-old", name: "Open P1 bugs", path: "Shared Queries/Dashboards/Open P1 bugs", wiql: "SELECT old" },
    ],
    ["Shared Queries/Dashboards", { id: "f-dash", name: "Dashboards", path: "Shared Queries/Dashboards", isFolder: true }],
    ["Shared Queries/Bugs", { id: "q-bugs", name: "Bugs", path: "Shared Queries/Bugs", wiql: "SELECT x" }],
  ]);
  const requests: { method: string; path: string; body?: any }[] = [];
  let next = 0;
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    const match = /\/_apis\/wit\/queries\/([^?]*)/.exec(url);
    if (!match) return json({ value: [] });
    const path = decodeURIComponent(match[1]);
    const method = init.method || "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ method, path, body });
    if (method === "GET") {
      const item = items.get(path);
      return item ? json(item) : json({ message: `TF401243: The query ${path} does not exist.` }, 404);
    }
    if (method === "POST") {
      const parent = items.get(path);
      if (!parent?.isFolder) return json({ message: "TF237087: folder not found" }, 404);
      const child = `${path}/${body.name}`;
      if (items.has(child)) return json({ message: "TF237018: already exists" }, 409);
      const item = { id: `new-${++next}`, name: body.name, path: child, isFolder: body.isFolder, wiql: body.wiql };
      items.set(child, item);
      return json(item);
    }
    if (method === "PATCH") {
      const item = [...items.values()].find((entry) => entry.id === path);
      if (!item) return json({ message: "not found" }, 404);
      item.wiql = body.wiql;
      return json(item);
    }
    return json({ message: "unexpected" }, 400);
  };
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Jordan",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  const run = async (args: Record<string, unknown>) => JSON.parse(await executeTool(ctx, "save_query", args));
  const WIQL = "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] = 'Bug'";

  const nested = await run({ name: "Dashboard - Open P1 bugs", wiql: WIQL, folder: "Shared Queries/Dashboards/Web Team" });
  check(
    "save: missing subfolders are created, then the query",
    nested.ok &&
      nested.path === "Shared Queries/Dashboards/Web Team/Dashboard - Open P1 bugs" &&
      items.get("Shared Queries/Dashboards/Web Team")?.isFolder === true &&
      nested.replaced === false &&
      !nested.note,
    nested,
  );
  check(
    "save: links to the saved query",
    nested.url === `https://dev.azure.com/contoso/Shop/_queries/query/${nested.url.split("/").slice(-2)[0]}/`,
  );
  requests.length = 0;
  const again = await run({
    name: "Dashboard - Open P1 bugs",
    wiql: `${WIQL} AND [System.State] <> 'Closed'`,
    folder: "shared queries/Dashboards/Web Team",
  });
  check(
    "save: the same name again updates the query instead of failing",
    again.ok &&
      again.replaced === true &&
      requests.some((request) => request.method === "PATCH") &&
      !requests.some((request) => request.method === "POST") &&
      items.get("Shared Queries/Dashboards/Web Team/Dashboard - Open P1 bugs")?.wiql?.endsWith("<> 'Closed'"),
    again,
  );
  const existing = await run({ name: "Open P1 bugs", wiql: "SELECT new", folder: "Shared Queries/Dashboards" });
  check(
    "save: an existing shared query gets the new WIQL",
    existing.replaced === true && items.get("Shared Queries/Dashboards/Open P1 bugs")?.wiql === "SELECT new",
    existing,
  );
  const mine = await run({ name: "Mine", wiql: WIQL });
  check(
    "save: My Queries by default, with a note that dashboards need Shared Queries",
    mine.path === "My Queries/Mine" && /can't be added to a dashboard/.test(mine.note),
    mine,
  );
  const badRoot = await run({ name: "X", wiql: WIQL, folder: "Dashboards" });
  check("save: folders must be under My Queries or Shared Queries", /must be My Queries, Shared Queries/.test(badRoot.error), badRoot);
  const notFolder = await run({ name: "X", wiql: WIQL, folder: "Shared Queries/Bugs" });
  check("save: a query can't be used as a folder", /is a query, not a folder/.test(notFolder.error), notFolder);

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
