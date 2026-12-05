// People and groups across the organization (Identity and Graph, read-only), and the Analytics helpers: people are found
// by the first letters of their name on Services and by full name or email otherwise, a group lists its direct members,
// the backlog designer offers "Someone else…", and the extension asks for exactly the read scopes it uses.
import { readFileSync } from "fs";
import { join } from "path";
import { executeTool, WRITE_TOOLS } from "../../src/assistant/agent";
import { allBacklogTexts } from "../../src/features/backlogDesign/texts";
import { setLanguage } from "../../src/i18n";
import { analyticsRoot, dateKeyFilter, odataIn } from "../../src/platform/ado/analytics";
import { identityRoot } from "../../src/platform/ado/people";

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

const project = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
check("analytics: Services root", analyticsRoot(project) === "https://analytics.dev.azure.com/contoso/p1/_odata/v4.0-preview/");
check(
  "analytics: an old visualstudio.com address uses the same root",
  analyticsRoot({ ...project, collectionUri: "https://contoso.visualstudio.com/" }) ===
    "https://analytics.dev.azure.com/contoso/p1/_odata/v4.0-preview/",
);
check(
  "analytics: quotes in names are doubled",
  odataIn("WorkItemType", ["User Story", "O'Brien"]) === "WorkItemType in ('User Story','O''Brien')",
);
check("analytics: an empty list adds no filter", odataIn("WorkItemType", []) === undefined);
check(
  "analytics: days are or-ed, once each",
  dateKeyFilter([20261201, 20261205, 20261201]) === "(DateSK eq 20261201 or DateSK eq 20261205)",
);
check("people: Services uses vssps", identityRoot(project) === "https://vssps.dev.azure.com/contoso/");

const identity = (name: string, mail: string, kind = "User", members: string[] = []) => ({
  providerDisplayName: name,
  isActive: true,
  members,
  properties: { SchemaClassName: { $value: kind }, Mail: { $value: mail }, Account: { $value: mail } },
});
let graphOn = true;
const calls: { url: string; method: string; body?: string }[] = [];
(globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  calls.push({ url, method: init.method || "GET", body: init.body ? String(init.body) : undefined });
  if (url.includes("/_apis/graph/subjectquery")) {
    if (!graphOn) return json({ message: "Graph is not available" }, 404);
    return json({
      value: [
        { subjectKind: "user", displayName: "Ana Lima", mailAddress: "ana@contoso.com" },
        { subjectKind: "group", displayName: "Analysts" },
      ],
    });
  }
  if (url.includes("/_apis/identities?searchFilter=General")) {
    const value = decodeURIComponent(/filterValue=([^&]*)/.exec(url)![1]);
    if (value === "bo@contoso.com") return json({ value: [identity("Bo Chen", "bo@contoso.com")] });
    if (value === "[Shop]\\Release Approvers")
      return json({ value: [identity("[Shop]\\Release Approvers", "", "Group", ["d-ana", "d-bo", "d-leads"])] });
    return json({ value: [] });
  }
  if (url.includes("/_apis/identities?descriptors=")) {
    return json({
      value: [identity("Bo Chen", "bo@contoso.com"), identity("Ana Lima", "ana@contoso.com"), identity("[Shop]\\Leads", "", "Group"), null],
    });
  }
  return json({ message: `unexpected ${url}` }, 404);
};

(async () => {
  const ctx: any = { project, instructions: { general: "", perType: {} }, uiLanguage: "en", contentLanguage: "", fields: {} };
  const found = JSON.parse(await executeTool(ctx, "find_people", { text: "Ana" }));
  check("find people: Graph finds by first letters, people only", found.count === 1 && found.people[0].email === "ana@contoso.com", found);
  check(
    "find people: Graph is asked for users",
    calls.some((call) => call.method === "POST" && call.body?.includes('"subjectKind":["User"]')),
  );
  graphOn = false;
  const exact = JSON.parse(await executeTool(ctx, "find_people", { text: "bo@contoso.com" }));
  check("find people: without Graph, the identity search finds an email", exact.people?.[0]?.name === "Bo Chen", exact);
  const none = JSON.parse(await executeTool(ctx, "find_people", { text: "Zed" }));
  check("find people: nobody found says what to try", none.count === 0 && /full name or email/.test(none.note), none);
  const short = JSON.parse(await executeTool(ctx, "find_people", { text: "a" }));
  check("find people: one letter is not a search", typeof short.error === "string", short);

  const group = JSON.parse(await executeTool(ctx, "get_group_members", { group: "Release Approvers" }));
  check(
    "group: found in the project, people first, a group inside listed as a group",
    group.group === "[Shop]\\Release Approvers" &&
      group.members.map((member: any) => member.name).join() === "Ana Lima,Bo Chen,[Shop]\\Leads" &&
      group.members[2].group === true,
    group,
  );
  const missing = JSON.parse(await executeTool(ctx, "get_group_members", { group: "Nobody here" }));
  check("group: an unknown group is an error, not an empty list", typeof missing.error === "string", missing);
  check(
    "people tools only read",
    !WRITE_TOOLS.has("find_people") &&
      !WRITE_TOOLS.has("get_group_members") &&
      calls.every((call) => call.method === "GET" || call.url.includes("subjectquery")),
  );

  const texts = allBacklogTexts();
  check(
    "designer: every language can find someone else",
    Object.values(texts).every((text: any) =>
      ["backlogFindSomeone", "backlogFindSomeoneHint", "backlogFindSomeoneSearch", "backlogFindSomeoneNone"].every(
        (key) => typeof text[key] === "string" && text[key],
      ),
    ),
  );

  const root = join(__dirname, "..", "..");
  for (const file of ["vss-extension.json", "vss-extension-dev.json"]) {
    const scopes = JSON.parse(readFileSync(join(root, file), "utf8")).scopes as string[];
    check(
      `${file}: Analytics, Graph and Identity are read only`,
      ["vso.analytics", "vso.graph", "vso.identity"].every((scope) => scopes.includes(scope)) &&
        !scopes.some((scope) => /^vso\.(graph|identity)_manage$/.test(scope)),
      scopes,
    );
  }

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
