import { adoEnvironment, apiLevelLabel, initializeAdo } from "../../src/platform/ado";
import { errorText } from "../../src/lib/errors";
import { checkExtensionData, loadSettings } from "../../src/settings/settingsStore";

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};
(globalThis as any).window = {
  location: {
    href: "https://devops.contoso.com/tfs/_apis/public/gallery/publisher/strideai/extension/strideai-free-dev/0.13.1/assetbyname/dist/hub.html",
  },
};
(globalThis as any).document = { referrer: "" };

// Hosts the browser can reach; anything else fails like a blocked or unknown address does in a browser.
let reachable = new Set<string>();
const LEVEL = 7.0;
const requests: string[] = [];
(globalThis as any).fetch = async (url: string) => {
  requests.push(url);
  const origin = new URL(url).origin;
  if (!reachable.has(origin)) throw new TypeError("Failed to fetch");
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const version = Number(/api-version=(\d+\.\d+)/.exec(url)?.[1]);
  if (version > LEVEL) {
    return json(
      {
        message: `The requested REST API version of ${version} is out of range for this server. The latest REST API version for this server is ${LEVEL.toFixed(1)}.`,
        typeKey: "VssVersionOutOfRangeException",
      },
      400,
    );
  }
  if (url.includes("/properties"))
    return json({
      value: [
        {
          name: "StrideAISettings",
          value: JSON.stringify({
            connections: [{ id: "c1", provider: "azure", endpoint: "https://ai.contoso.com", models: [{ id: "gpt-4.1", tier: "smart" }] }],
          }),
        },
      ],
    });
  if (url.includes("permissionevaluationbatch")) return json({ evaluations: [{ value: true }] });
  if (/_apis\/projects\/(p1|Shop)\?/.test(url)) return json({ id: "p1", name: "Shop" });
  if (/_apis\/projects\/[^/?]+\?/.test(url)) return json({ message: "The project does not exist." }, 404);
  return json({ value: [] });
};

const scenario = async (name: string, serviceLocation: string, referrer: string, hosts: string[]) => {
  (globalThis as any).SERVICE_LOCATION = serviceLocation;
  (globalThis as any).document.referrer = referrer;
  reachable = new Set(hosts);
  requests.length = 0;
  const project = await initializeAdo();
  const settings = await loadSettings(project);
  return { name, project, environment: adoEnvironment(), settings };
};

(async () => {
  // The server's public URL is an internal http name; people browse to the https address.
  let result = await scenario(
    "different address",
    "http://tfs-internal:8080/tfs/DefaultCollection/",
    "https://devops.contoso.com/tfs/DefaultCollection/Shop/_apps/hub/strideai.strideai-free-dev.strideai-free-dev-hub",
    ["https://devops.contoso.com"],
  );
  check(
    "uses the address people opened",
    result.project.collectionUri === "https://devops.contoso.com/tfs/DefaultCollection/",
    result.project.collectionUri,
  );
  check(
    "keeps the server's reported URL for diagnostics",
    result.environment.serviceLocation === "http://tfs-internal:8080/tfs/DefaultCollection/",
  );
  check("no start-up problem", !result.environment.problem, result.environment.problem);
  check("learns the server's REST API level", apiLevelLabel() === "7.0", apiLevelLabel());
  check("reads the project settings", result.settings.shared.connections.length === 1 && !result.settings.problem, result.settings.problem);
  check(
    "never calls the unreachable address after start-up",
    !requests.some((url) => url.startsWith("http://tfs-internal")),
    requests.filter((url) => url.startsWith("http://tfs-internal")),
  );
  check("admin permission read", result.settings.canManage === true);

  result = await scenario(
    "same address",
    "https://devops.contoso.com/tfs/DefaultCollection/",
    "https://devops.contoso.com/tfs/DefaultCollection/Shop/_apps/hub/x",
    ["https://devops.contoso.com"],
  );
  check(
    "same address is used as is",
    result.project.collectionUri === "https://devops.contoso.com/tfs/DefaultCollection/" && !result.environment.problem,
  );

  result = await scenario(
    "other virtual directory",
    "http://tfs-internal:8080/tfs/DefaultCollection/",
    "https://devops.contoso.com/DefaultCollection/Shop/_apps/hub/x",
    ["https://devops.contoso.com"],
  );
  check(
    "follows the virtual directory people use",
    result.project.collectionUri === "https://devops.contoso.com/DefaultCollection/",
    result.project.collectionUri,
  );

  result = await scenario("referrer is only an origin", "http://tfs-internal:8080/tfs/DefaultCollection/", "https://devops.contoso.com/", [
    "https://devops.contoso.com",
  ]);
  check(
    "origin-only referrer keeps the server's path",
    result.project.collectionUri === "https://devops.contoso.com/tfs/DefaultCollection/",
    result.project.collectionUri,
  );

  result = await scenario(
    "only the configured URL works",
    "https://tfs.contoso.com/tfs/DefaultCollection/",
    "https://alias.contoso.com/tfs/DefaultCollection/Shop/_apps/hub/x",
    ["https://tfs.contoso.com"],
  );
  check(
    "falls back to the server's URL",
    result.project.collectionUri === "https://tfs.contoso.com/tfs/DefaultCollection/" && !result.environment.problem,
    result.project.collectionUri,
  );

  result = await scenario(
    "nothing reachable",
    "http://tfs-internal:8080/tfs/DefaultCollection/",
    "https://devops.contoso.com/tfs/DefaultCollection/Shop/_apps/hub/x",
    [],
  );
  check(
    "start-up problem is reported",
    /Could not reach Azure DevOps at https:\/\/devops\.contoso\.com/.test(result.environment.problem || ""),
    result.environment.problem,
  );
  check(
    "settings problem is reported instead of an empty setup",
    /Could not reach Azure DevOps/.test(result.settings.problem || ""),
    result.settings.problem,
  );

  // Azure DevOps Server 2022 on Project settings: the handshake has no project.
  (globalThis as any).WEB_PROJECT = null;
  (globalThis as any).PAGE_PROJECT = { id: "p1", name: "Shop" };
  result = await scenario(
    "no project in handshake, page service has it",
    "https://devops.contoso.com/tfs/DefaultCollection/",
    "https://devops.contoso.com/tfs/DefaultCollection/Shop/_settings/strideai.strideai-free-dev.strideai-free-dev-settings",
    ["https://devops.contoso.com"],
  );
  check("project comes from the page data service", result.project.id === "p1" && result.project.name === "Shop", result.project);

  (globalThis as any).PAGE_PROJECT = "missing";
  result = await scenario(
    "no project in handshake or page service",
    "http://tfs-internal:8080/tfs/DefaultCollection/",
    "https://devops.contoso.com/tfs/DefaultCollection/Shop/_settings/strideai.strideai-free-dev.strideai-free-dev-settings",
    ["https://devops.contoso.com"],
  );
  check(
    "project comes from the page address",
    result.project.id === "p1" &&
      result.project.name === "Shop" &&
      result.project.collectionUri === "https://devops.contoso.com/tfs/DefaultCollection/",
    result.project,
  );

  (globalThis as any).PAGE_PROJECT = undefined;
  let message = "";
  try {
    await scenario(
      "collection page without a project",
      "https://devops.contoso.com/tfs/DefaultCollection/",
      "https://devops.contoso.com/tfs/DefaultCollection/_settings/extensions",
      ["https://devops.contoso.com"],
    );
  } catch (error) {
    message = (error as Error).message;
  }
  check("clear message when there is no project at all", message.startsWith("StrideAI could not tell which project"), message);

  // Check setup on a server where this person never saved a private setting (as reported from Azure DevOps Server 2022.2).
  let checked = "";
  try {
    await checkExtensionData();
  } catch (error) {
    checked = errorText(error);
  }
  check("private settings that were never saved pass the check", checked === "", checked);

  (globalThis as any).DATA_FAILURE = {
    name: "TFS.WebApi.Exception",
    status: 500,
    responseText: JSON.stringify({ message: "TF400898: An Internal Error Occurred." }),
  };
  checked = "";
  try {
    await checkExtensionData();
  } catch (error) {
    checked = errorText(error);
  }
  check("a real failure of the data service still fails the check", checked === "TF400898: An Internal Error Occurred.", checked);
  (globalThis as any).DATA_FAILURE = undefined;

  const raw = '%error="1660002";%:The collection does not exist\r\n%error="1660002";%:The collection does not exist';
  check(
    "the server's database marker and its repeated line are left out of a message",
    errorText({ status: 404, responseText: JSON.stringify({ message: raw }) }) === "The collection does not exist" &&
      errorText(new Error(raw)) === "The collection does not exist" &&
      errorText({ message: '%error="1660002";%:First\n%error="1660003";%:Second' }) === "First Second",
    errorText(new Error(raw)),
  );

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
