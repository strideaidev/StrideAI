// A brand-new project: no wiki, no pages, no iterations. Writes must create what's missing and be safe to repeat.
import {
  AdoProject,
  AdoTeam,
  addTeamIteration,
  createIterationNode,
  createTeamSprint,
  createWorkItem,
  EMPTY_COMMIT,
  failedStatus,
  pushChanges,
  saveQuery,
  writeWikiPage,
  Wiki,
  wikiPagePath,
} from "../../src/platform/ado";
import { docActions } from "../../src/features/documents/docActions";

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const team: AdoTeam = { id: "t1", name: "Fabrikam Team" };

// ---------- Simulated Azure DevOps, with its rules for parents and duplicates ----------

let wikis: Wiki[] = [];
const pages = new Map<string, { content: string; version: number }>();
const nodes = new Map<string, { id: string; dates: boolean }>([["", { id: "root", dates: false }]]);
const teamIterations = new Set<string>();
/** Iterations outside this path are refused for the team, like a team backlog iteration in Team configuration. */
let backlogIteration = "";
const log: string[] = [];
const files = new Set<string>();
const pushes: any[] = [];
const queries = new Map<string, { id: string; name: string; path: string; isFolder: boolean }>([
  ["Shared Queries", { id: "Shared Queries", name: "Shared Queries", path: "Shared Queries", isFolder: true }],
]);
let doubleSave = false;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const fail = (status: number, message: string) => json({ message }, status);

(globalThis as any).fetch = async (input: string, init: RequestInit = {}) => {
  const url = new URL(input);
  const method = init.method || "GET";
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  const headers = (init.headers || {}) as Record<string, string>;
  const path = decodeURIComponent(url.pathname);
  log.push(`${method} ${path}${url.searchParams.get("path") ? ` ${url.searchParams.get("path")}` : ""}`);

  if (path.endsWith("/_apis/wiki/wikis") && method === "GET") return json({ value: wikis });
  if (path.endsWith("/_apis/wiki/wikis") && method === "POST") {
    const wiki = { id: "w1", name: body.name, type: "projectWiki" };
    wikis.push(wiki);
    return json(wiki);
  }
  if (path.includes("/wiki/wikis/w1/attachments")) return json({ attachment: { path: `/.attachments/${url.searchParams.get("name")}` } });
  if (path.includes("/wiki/wikis/w1/pages")) {
    const page = url.searchParams.get("path") || "/";
    const current = pages.get(page);
    if (method === "GET") {
      if (!current) return fail(404, `The page '${page}' specified in the add operation does not exist.`);
      return json({ path: page, content: current.content, remoteUrl: `https://wiki${page}` }, 200, { ETag: `"${current.version}"` });
    }
    const parent = page.slice(0, page.lastIndexOf("/")) || "/";
    if (parent !== "/" && !pages.has(parent)) return fail(400, `The parent page '${parent}' doesn't exist. Create it first.`);
    const ifMatch = headers["If-Match"];
    if (current && !ifMatch) return fail(409, `The page '${page}' already exists.`);
    if (current && ifMatch !== `"${current.version}"`) return fail(412, "The page was changed.");
    pages.set(page, { content: body.content, version: (current?.version || 0) + 1 });
    return json({ path: page, remoteUrl: `https://wiki${page}` });
  }

  const nodeMatch = /\/_apis\/wit\/classificationnodes\/Iterations\/?(.*)$/.exec(path);
  if (nodeMatch) {
    const at = nodeMatch[1];
    if (method === "GET") {
      const node = nodes.get(at);
      if (!node) return fail(404, `VS402485: The node name '${at}' could not be found.`);
      return json({
        identifier: node.id,
        name: at.split("/").pop(),
        attributes: node.dates ? { startDate: "x", finishDate: "y" } : undefined,
      });
    }
    if (method === "PATCH") {
      nodes.get(at)!.dates = !!body.attributes;
      return json({});
    }
    if (!nodes.has(at)) return fail(404, `VS402485: The parent node '${at}' could not be found.`);
    const child = at ? `${at}/${body.name}` : body.name;
    if (nodes.has(child)) return fail(400, `VS402371: Classification node name ${body.name} is already in use.`);
    const id = `id-${child}`;
    nodes.set(child, { id, dates: !!body.attributes });
    return json({ identifier: id, name: body.name });
  }

  if (path.endsWith("/work/teamsettings/iterations")) {
    if (method === "GET") return json({ value: [...teamIterations].map((id) => ({ id })) });
    if (teamIterations.has(body.id)) return fail(409, "The iteration is already in this team's iterations.");
    if (!body.id.startsWith(`id-${backlogIteration}`))
      return fail(400, "TF400499: The iteration is not under the team's backlog iteration.");
    teamIterations.add(body.id);
    return json({ id: body.id });
  }
  if (path.endsWith("/git/repositories/r1/items")) {
    const file = url.searchParams.get("path") || "";
    if (!files.has(file)) return fail(404, "TF401174: not found");
    // Like Azure DevOps: without $format=json a single file comes back as its raw content.
    return url.searchParams.get("$format") === "json" ? json({ path: file }) : new Response(`// ${file}`, { status: 200 });
  }
  if (path.endsWith("/git/repositories/r1/pushes")) {
    pushes.push(body);
    for (const change of body.commits[0].changes) {
      const exists = files.has(change.item.path);
      if (change.changeType === "add" && exists) return fail(409, `TF402455: ${change.item.path} already exists.`);
      if (change.changeType !== "add" && !exists) return fail(404, `TF401174: ${change.item.path} not found.`);
    }
    return json({ commits: [{ commitId: "c1" }] });
  }

  if (path.endsWith("/_apis/wit/workitemtypes")) return json({ value: [{ name: "Epic" }, { name: "Issue" }, { name: "Task" }] });
  if (path.includes("/_apis/wit/workitemtypes/") && path.endsWith("/fields"))
    return json({
      value: [
        { referenceName: "System.Title", name: "Title" },
        { referenceName: "Microsoft.VSTS.Scheduling.Effort", name: "Effort" },
      ],
    });
  if (path.endsWith("/_apis/wit/fields")) return json({ value: [] });
  const typeMatch = /\/_apis\/wit\/workitems\/\$(.+)$/.exec(path);
  if (typeMatch) {
    if (!["epic", "issue", "task"].includes(typeMatch[1].toLowerCase()))
      return fail(404, `TF401326: Invalid work item type ${typeMatch[1]}.`);
    const unknown = body.find((operation: any) => !/System.Title|Effort/.test(operation.path));
    if (unknown) return fail(400, `TF51535: Cannot find field ${unknown.path.replace("/fields/", "")}.`);
    return json({ id: 1, rev: 1, url: "", fields: {} });
  }

  const queryMatch = /\/_apis\/wit\/queries\/(.+)$/.exec(path);
  if (queryMatch) {
    const at = queryMatch[1];
    if (method === "GET") return queries.has(at) ? json(queries.get(at)) : fail(404, "TF401243: The query doesn't exist.");
    if (method === "PATCH") return json({ id: at, name: "Bugs", path: at });
    const child = `${at}/${body.name}`;
    if (queries.has(child)) return fail(400, "TF237018: A query with this name already exists.");
    const item = { id: child, name: body.name, path: child, isFolder: !!body.isFolder };
    queries.set(child, item);
    // Another click saves the same query at the same moment.
    if (doubleSave && !body.isFolder) {
      doubleSave = false;
      return fail(400, "TF237018: A query with this name already exists.");
    }
    return json(item);
  }
  return fail(404, `Unexpected ${method} ${path}`);
};

const rejects = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

(async () => {
  // ---------- Wiki ----------

  check("wiki path: invalid characters and dots are removed", wikiPagePath(" Team / Q&A: #1? / .notes. ") === "/Team/Q&A 1/notes");
  check("wiki path: nothing left is empty", wikiPagePath(" / .. / ") === "");
  check("failed status: read from the request error", failedStatus(new Error("Azure DevOps request failed (412): changed")) === 412);
  check("failed status: other errors have none", failedStatus(new Error("Could not reach Azure DevOps")) === undefined);

  const wiki: Wiki = { id: "w1", name: "Fabrikam.wiki", type: "projectWiki" };
  wikis = [wiki];
  const first = await writeWikiPage(project, wiki, "/StrideAI/Reports/2026-11", "# November");
  check("wiki: missing parent pages are created first", pages.has("/StrideAI") && pages.has("/StrideAI/Reports"), [...pages.keys()]);
  check("wiki: the page is created", first.created && pages.get("/StrideAI/Reports/2026-11")?.content === "# November", first);
  check("wiki: parents get a title", pages.get("/StrideAI/Reports")?.content === "# Reports\n");

  const again = await writeWikiPage(project, wiki, "/StrideAI/Reports/2026-11", "# November, updated");
  check(
    "wiki: saving again replaces the page",
    !again.created && pages.get("/StrideAI/Reports/2026-11")?.content === "# November, updated",
  );
  check("wiki: existing parents are left as they are", pages.get("/StrideAI")?.version === 1);

  await writeWikiPage(project, wiki, "/StrideAI/Reports/2026-11", (current) => `${current}\n\nMore`);
  check("wiki: content can build on the current page", pages.get("/StrideAI/Reports/2026-11")?.content === "# November, updated\n\nMore");

  check(
    "wiki: an empty path is refused clearly",
    /Give the wiki page a name/.test(await rejects(() => writeWikiPage(project, wiki, " / ", "x"))),
  );

  // Someone changes the page between our read and our save: it is read again once.
  const real = (globalThis as any).fetch;
  let raced = false;
  (globalThis as any).fetch = async (input: string, init: RequestInit = {}) => {
    if (!raced && init.method === "PUT" && String(input).includes("Reports%2F2026-11")) {
      raced = true;
      const page = pages.get("/StrideAI/Reports/2026-11")!;
      page.version++;
    }
    return real(input, init);
  };
  const retried = await writeWikiPage(project, wiki, "/StrideAI/Reports/2026-11", "# Final");
  (globalThis as any).fetch = real;
  check(
    "wiki: a page changed meanwhile is saved after reading it again",
    raced && pages.get("/StrideAI/Reports/2026-11")?.content === "# Final",
    retried,
  );

  // A project without a wiki: saving a document creates the project wiki and the folders.
  wikis = [];
  pages.clear();
  const saved = await docActions(project).saveToWiki("Team/Retros/Sprint 3", new Map(), () => "# Retro");
  check("document: creates the project wiki when there is none", wikis.length === 1 && wikis[0].type === "projectWiki");
  check(
    "document: saves under new folders",
    pages.has("/Team") && pages.has("/Team/Retros") && pages.get("/Team/Retros/Sprint 3")?.content === "# Retro",
  );
  check("document: reports a new page", saved.replaced === false && saved.url.endsWith("/Team/Retros/Sprint 3"), saved);

  // ---------- Iterations and sprints ----------

  const sprint = await createIterationNode(project, "Sprint 1", "2026-11-09", "2026-11-20", "Fabrikam\\Iteration\\Release 1\\PI 1");
  check("iteration: missing parents are created", nodes.has("Release 1") && nodes.has("Release 1/PI 1"), [...nodes.keys()]);
  check("iteration: parents have no dates", !nodes.get("Release 1")!.dates);
  check("iteration: the sprint is created with dates", !sprint.existed && nodes.get("Release 1/PI 1/Sprint 1")?.dates === true, sprint);
  check("iteration: the path uses backslashes", sprint.path === "Fabrikam\\Release 1\\PI 1\\Sprint 1", sprint.path);

  const posts = log.filter((line) => line.startsWith("POST") && line.includes("classificationnodes")).length;
  const repeat = await createIterationNode(project, "Sprint 1", "2026-11-09", "2026-11-20", "Release 1/PI 1");
  check("iteration: running it again reuses the sprint", repeat.existed && repeat.id === sprint.id, repeat);
  check(
    "iteration: nothing is created twice",
    log.filter((line) => line.startsWith("POST") && line.includes("classificationnodes")).length === posts,
  );

  nodes.set("Release 1/PI 1/Planning", { id: "id-Release 1/PI 1/Planning", dates: false });
  await createIterationNode(project, "Planning", "2026-11-23", "2026-11-27", "Release 1/PI 1");
  check("iteration: an existing iteration without dates gets them", nodes.get("Release 1/PI 1/Planning")?.dates === true);

  check(
    "iteration: invalid names are refused before calling Azure DevOps",
    /can't be used as an iteration name/.test(await rejects(() => createIterationNode(project, "Sprint #1", "2026-11-09", "2026-11-20"))),
  );
  check(
    "iteration: finish before start is refused",
    /finish date must be on or after/.test(await rejects(() => createIterationNode(project, "Sprint 9", "2026-11-20", "2026-11-09"))),
  );

  const teamSprint = await createTeamSprint(project, team, "Sprint 2", "2026-11-23", "2026-12-04", "Release 1");
  check("sprint: created and added to the team", !teamSprint.existed && teamIterations.has("id-Release 1/Sprint 2"), teamSprint);
  const teamAgain = await createTeamSprint(project, team, "Sprint 2", "2026-11-23", "2026-12-04", "Release 1");
  check("sprint: creating it again is safe", teamAgain.existed && teamIterations.size === 1, teamAgain);

  backlogIteration = "Release 2";
  const outside = await rejects(() => addTeamIteration(project, team, "id-Release 1/PI 1/Sprint 1"));
  check("sprint: outside the team's backlog iteration explains where to fix it", /Team configuration/.test(outside), outside);

  // ---------- Git ----------

  await pushChanges(project, "r1", "main", EMPTY_COMMIT, "First commit", [
    { path: "README.md", changeType: "edit", content: "# Fabrikam" },
  ]);
  const firstPush = pushes[0];
  check("git: the first push to an empty repository starts from zeros", firstPush.refUpdates[0].oldObjectId === EMPTY_COMMIT, firstPush);
  check("git: files in the first push are added", firstPush.commits[0].changes[0].changeType === "add");
  check("git: paths start with a slash", firstPush.commits[0].changes[0].item.path === "/README.md");

  files.add("/README.md");
  const fitted = await pushChanges(project, "r1", "main", "c1", "Update", [
    { path: "/README.md", changeType: "add", content: "# New" },
    { path: "/docs/new.md", changeType: "edit", content: "new" },
    { path: "/old.md", changeType: "delete" },
  ]);
  const changes = pushes[1].commits[0].changes.map((change: any) => `${change.changeType} ${change.item.path}`);
  check(
    "git: add of an existing file becomes an edit, edit of a new one an add",
    changes.join() === "edit /README.md,add /docs/new.md",
    changes,
  );
  check("git: deleting a file that isn't there is skipped and reported", fitted.skipped.join() === "/old.md", fitted);
  check(
    "git: nothing left to commit is explained",
    /Nothing to commit/.test(
      await rejects(() => pushChanges(project, "r1", "main", "c1", "x", [{ path: "/gone.md", changeType: "delete" }])),
    ),
  );

  // ---------- Work items in a Basic process ----------

  const wrongType = await rejects(() => createWorkItem(project, { type: "User Story", fields: { "System.Title": "Login" } }));
  check(
    "work item: a type from another process lists this project's types",
    /isn't a work item type.*Epic, Issue, Task/.test(wrongType),
    wrongType,
  );
  const wrongField = await rejects(() =>
    createWorkItem(project, { type: "Issue", fields: { "System.Title": "Login", "Microsoft.VSTS.Scheduling.StoryPoints": 3 } }),
  );
  check(
    "work item: a field the type doesn't have is named",
    /Issue in this project has no field Microsoft.VSTS.Scheduling.StoryPoints/.test(wrongField),
    wrongField,
  );
  check(
    "work item: a valid item is created",
    (await createWorkItem(project, { type: "issue", fields: { "System.Title": "Login" } })).id === 1,
  );

  // ---------- Queries ----------

  doubleSave = true;
  const savedQuery = await saveQuery(project, "Shared Queries/Team/Bugs", "Active bugs", "SELECT [System.Id] FROM WorkItems");
  check(
    "query: missing folders are created",
    queries.get("Shared Queries/Team")?.isFolder && queries.get("Shared Queries/Team/Bugs")?.isFolder,
  );
  check("query: a save that raced another click updates that query", savedQuery.replaced === true, savedQuery);

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
