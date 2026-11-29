import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { executeTool, fitOutput } from "../../src/assistant/agent";
import { TOOLS } from "../../src/assistant/agent";
import { chooseSkills, selectTools } from "../../src/assistant/skills";
import type { AgentContext } from "../../src/assistant/toolkit";
import { loadSettings } from "../../src/settings/settingsStore";
import { DEFAULT_FEATURES, normalizeFeatures } from "../../src/features/switchboard/features";
import { fetchRoleAccess, roleReportRunner } from "../../src/features/rolePacks/access";
import { isRoleReport } from "../../src/features/rolePacks/report";
import type { RoleReport } from "../../src/features/rolePacks/report";
import { RoleReportView } from "../../src/features/rolePacks/reportView";
import { assessRisk } from "../../src/assistant/guardrails";
import { setLanguage } from "../../src/i18n";

Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "en" } }, configurable: true });
setLanguage("en");
let failures = 0;
const check = (name: string, value: unknown) => {
  console.log(`${value ? "ok  " : "FAIL"} ${name}`);
  if (!value) failures++;
};
const visual: RoleReport = {
  kind: "fixture",
  title: "Evidence",
  metrics: [{ label: "Unknown", value: null }],
  findings: [],
  basis: [],
  tables: [
    {
      title: "Items",
      columns: ["Item"],
      rows: [{ cells: ["First"], actions: [{ label: "Approve", tool: "review_test_cases", args: { ids: [1] } }] }],
    },
  ],
  series: [
    {
      title: "Signed outcome change",
      kind: "bar",
      points: [
        { label: "Negative", value: -7 },
        { label: "Positive", value: 3 },
      ],
    },
  ],
};
const project = { id: "role-project", name: "Role project", collectionUri: "https://dev.azure.com/fixture/" };
const ctx: AgentContext = {
  project,
  userId: "u",
  userName: "Ada",
  uiLanguage: "en",
  contentLanguage: "",
  instructions: { general: "", perType: {} },
};
async function main() {
  check(
    "report validation: missing table cells fail closed",
    !isRoleReport({ ...visual, tables: [{ title: "Bad", columns: ["A"], rows: [{}] }] }),
  );
  check(
    "report validation: table widths must match headers",
    !isRoleReport({ ...visual, tables: [{ title: "Bad", columns: ["A"], rows: [{ cells: [] }] }] }),
  );
  check(
    "report validation: non-finite chart values are rejected",
    !isRoleReport({ ...visual, series: [{ title: "Bad", kind: "bar", points: [{ label: "A", value: NaN }] }] }),
  );
  check(
    "report validation: malformed matrix values are rejected",
    !isRoleReport({ ...visual, matrix: { title: "Bad", columns: ["A"], rows: [{ label: "A", values: [-1] }] } }),
  );
  const markup = renderToStaticMarkup(React.createElement(RoleReportView, { report: visual }));
  const bars = [...markup.matchAll(/<rect[^>]* y="([^"]+)"[^>]* height="([^"]+)"/g)];
  check(
    "visual charts: positive and negative bars both remain inside the chart",
    bars.length === 2 && bars.every((entry) => Number(entry[1]) >= 20 && Number(entry[1]) + Number(entry[2]) <= 170.001),
  );
  check("visual actions: an approval button without an approval handler is disabled", /disabled=""[^>]*>Approve/.test(markup));
  check("visual metrics: missing evidence is shown as Unknown", markup.includes("Unknown") && !markup.includes(">null<"));
  const large: RoleReport = {
    ...visual,
    tables: [
      {
        title: "Large",
        columns: ["Item"],
        rows: Array.from({ length: 200 }, (_, id) => ({ cells: [`Item ${id} ${"evidence ".repeat(20)}`] })),
      },
    ],
  };
  const bounded: unknown = JSON.parse(fitOutput(large, 5000));
  check(
    "report sizing: narrowing large reports preserves the visual schema",
    isRoleReport(bounded) && bounded.truncated === true && JSON.stringify(bounded).length <= 5000,
  );
  const risk = assessRisk("sign_off_feature", { featureId: 1 });
  check("approval: feature sign-off is a nontrivial, undoable work-item change", risk.level === "medium" && risk.undoable);
  const blocked = JSON.parse(
    await executeTool({ ...ctx, features: { ...DEFAULT_FEATURES, off: ["qa-quality"] } }, "review_test_cases", { ids: [1] }),
  ) as { error?: string };
  check("switchboard: direct role write calls cannot bypass a disabled project area", blocked.error?.includes("disabled"));
  const normalized = normalizeFeatures({ ...DEFAULT_FEATURES, premiumOff: ["qa-quality"], roleServiceEndpoint: "https://x.invalid" });
  check(
    "project policies: settings saved by older versions load without platform fields",
    !("premiumOff" in normalized) && !("roleServiceEndpoint" in normalized),
  );
  for (const [question, tool] of [
    ["Show the test pool coverage grid", "get_test_pool"],
    ["Show release readiness", "get_release_readiness"],
    ["Show sprint risk radar", "get_sprint_risks"],
    ["Show the delivery outlook", "get_delivery_outlook"],
    ["Show the dependency heatmap", "get_dependency_heatmap"],
    ["Show the quality digest", "get_quality_digest"],
  ]) {
    const skills = chooseSkills([{ role: "user", content: question }]);
    check(
      `routing: ${tool} has a natural-language entry point`,
      selectTools(TOOLS, skills).some((entry) => entry.function.name === tool),
    );
  }
  const settings = await loadSettings(project);
  settings.shared.connections = [];
  settings.shared.features = { ...DEFAULT_FEATURES, off: [] };
  const access = await fetchRoleAccess(settings);
  check(
    "access: every role pack is free and allowed",
    access.features.every((entry) => entry.allowed),
  );
  const originalFetch = globalThis.fetch;
  let remoteCalls = 0;
  let localCalls = 0;
  globalThis.fetch = async () => {
    remoteCalls++;
    throw new Error("No network call is expected");
  };
  try {
    await roleReportRunner(settings)("manager", "ageing", {}, () => {
      localCalls++;
      return visual;
    });
    check("access: role reports run in the browser without any service call", remoteCalls === 0 && localCalls === 1);
    settings.shared.features = { ...DEFAULT_FEATURES, off: ["manager"] };
    let refused = false;
    try {
      await roleReportRunner(settings)("manager", "ageing", {}, () => {
        localCalls++;
        return visual;
      });
    } catch {
      refused = true;
    }
    check("access: a pack turned off for the project is refused", refused && localCalls === 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
}
void main()
  .then(() => {
    if (failures) process.exitCode = 1;
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
