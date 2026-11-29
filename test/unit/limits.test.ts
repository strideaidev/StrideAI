import { limitFor, limitTeamFor, normalizeLimits } from "../../src/settings/settingsStore";
import { limitStatus, limitUsageText, ownUsage, personTotals, priceLookup, recordUsage, teamTotals } from "../../src/features/usage/usage";
const { documents } = require("../stubs/sdkModels.js");

(globalThis as any).window = globalThis;

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  // Limits: defaults, per-person overrides field by field, exemptions, and cleanup of bad input.
  const limits = normalizeLimits({
    everyone: { cost: 20, tokens: -5 },
    people: {
      u1: { name: "Ay\u015fe", tokens: 2_000_000 },
      u2: { name: "Can", exempt: true },
      u3: { name: "Empty" },
      u4: { name: "Big spender", cost: 100 },
    },
    action: "nonsense",
  });
  check("bad values are dropped", limits.everyone.cost === 20 && limits.everyone.tokens === undefined, limits.everyone);
  check("unknown action falls back to Fast models", limits.action === "fast");
  check("empty overrides are dropped", !limits.people.u3 && !!limits.people.u1);
  check("default applies to people without an override", JSON.stringify(limitFor(limits, "nobody")) === JSON.stringify({ cost: 20 }));
  check(
    "override adds a token limit and keeps the default cost",
    JSON.stringify(limitFor(limits, "u1")) === JSON.stringify({ cost: 20, tokens: 2_000_000 }),
    limitFor(limits, "u1"),
  );
  check("override replaces the default cost", limitFor(limits, "u4")?.cost === 100);
  check("exempt person has no limit", limitFor(limits, "u2") === undefined);
  check("no limits at all", limitFor(normalizeLimits(undefined), "u1") === undefined && normalizeLimits(undefined).action === "fast");
  check("stop action is kept", normalizeLimits({ action: "stop" }).action === "stop");

  // Totals and status with prices for one model and none for another.
  const shared = {
    connections: [
      {
        id: "az",
        name: "Azure",
        provider: "azure",
        endpoint: "",
        apiVersion: "",
        sharedKey: "",
        models: [
          { id: "gpt-4.1", label: "", tier: "smart", inputPrice: 2, outputPrice: 8 },
          { id: "mini", label: "", tier: "fast" },
        ],
      },
    ],
  } as any;
  const prices = priceLookup(shared);
  const doc = {
    id: "d",
    projectId: "p1",
    userId: "u1",
    userName: "Ay\u015fe",
    month: "2026-11",
    updatedAt: 0,
    models: {
      "az/gpt-4.1": { label: "GPT-4.1", answers: 10, input: 1_000_000, output: 500_000 },
      "az/mini": { label: "mini", answers: 30, input: 400_000, output: 100_000 },
    },
  };
  const totals = personTotals(doc, prices);
  check("tokens summed across models", totals.tokens === 2_000_000 && totals.answers === 40, totals);
  check("cost from priced models only", Math.abs((totals.cost || 0) - 6) < 1e-9 && totals.partialCost, totals);
  const status = limitStatus(totals, { cost: 20, tokens: 2_000_000 });
  check("the tighter limit decides", !!status && status.ratio === 1 && status.reached, status);
  const warn = limitStatus({ tokens: 850_000, cost: 1 }, { tokens: 1_000_000 });
  check("warning from 80%", !!warn && warn.warning && !warn.reached, warn);
  check("no limit, no status", limitStatus(totals, undefined) === undefined);
  const text = limitUsageText(totals, { cost: 20, tokens: 2_000_000 }, "$", "tokens");
  check("usage text shows both limits", text === "$6.00 / $20.00 \u00b7 2M / 2M tokens", text);

  // Two browsers of the same person: the second save adds to the first instead of overwriting it.
  const user = { id: "u9", name: "Mehmet" };
  const month = new Date();
  const id = `p1-u9-${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  await ownUsage("p1", user.id, user.name);
  await recordUsage("p1", user, "az/mini", "mini", { input: 100, output: 50 }, true);
  documents.set(`Default:${id}`, {
    id,
    projectId: "p1",
    userId: "u9",
    userName: "Mehmet",
    month: id.slice(-7),
    updatedAt: 1,
    models: { "az/gpt-4.1": { label: "GPT-4.1", answers: 2, input: 1000, output: 500 } },
  });
  await wait(3300);
  await recordUsage("p1", user, "az/mini", "mini", { input: 10, output: 5 }, false);
  const saved = documents.get(`Default:${id}`);
  check(
    "first save merged with the other browser's answers",
    saved.models["az/gpt-4.1"]?.answers === 2 && saved.models["az/mini"]?.answers === 1,
    saved.models,
  );
  const local = await ownUsage("p1", user.id, user.name);
  check(
    "local totals show both browsers plus unsaved answers",
    local.models["az/gpt-4.1"]?.answers === 2 && local.models["az/mini"]?.answers === 2,
    local.models,
  );
  await wait(3300);
  const final = documents.get(`Default:${id}`);
  check(
    "second save adds only the new answer",
    final.models["az/mini"].answers === 2 && final.models["az/mini"].input === 110 && final.models["az/gpt-4.1"].answers === 2,
    final.models,
  );

  // Team limits: one team per person, the administrators' choice first, then list order.
  const teamLimits = normalizeLimits({
    teams: { web: { name: "Web", cost: 50 }, pay: { name: "Payments", tokens: 1_000_000 }, ops: { name: "Ops" }, bad: null },
    teamOf: { u1: "pay", u2: "gone", u3: 7 },
  });
  check("teams keep their order and empty limits", Object.keys(teamLimits.teams).join() === "web,pay,ops", teamLimits.teams);
  check("choices for removed teams are dropped", JSON.stringify(teamLimits.teamOf) === JSON.stringify({ u1: "pay" }), teamLimits.teamOf);
  check("older settings get no team limits", JSON.stringify(normalizeLimits({ action: "stop" }).teams) === "{}");
  check("in one limited team: that team", limitTeamFor(teamLimits, "u5", ["other", "pay"]) === "pay");
  check("in several: the first in the list", limitTeamFor(teamLimits, "u5", ["pay", "web"]) === "web");
  check("in several: the administrators' choice", limitTeamFor(teamLimits, "u1", ["web", "pay"]) === "pay");
  check("choice no longer a member: the first of their teams", limitTeamFor(teamLimits, "u1", ["web", "ops"]) === "web");
  check("in no limited team: none", limitTeamFor(teamLimits, "u5", ["other"]) === undefined);

  const teamDoc = (userId: string, teamId: string | undefined, input: number) => ({
    id: `p1-${userId}`,
    projectId: "p1",
    userId,
    userName: userId,
    month: "2026-11",
    updatedAt: 0,
    ...(teamId ? { teamId } : {}),
    models: { "az/gpt-4.1": { label: "GPT-4.1", answers: 1, input, output: 0 } },
  });
  const teamDocs = [
    teamDoc("a", "web", 1_000_000),
    teamDoc("b", "web", 2_000_000),
    teamDoc("c", "pay", 4_000_000),
    teamDoc("d", undefined, 8_000_000),
  ];
  const web = teamTotals(teamDocs, "web", prices);
  check(
    "team totals count only that team's people",
    web.people === 2 && web.tokens === 3_000_000 && Math.abs((web.cost || 0) - 6) < 1e-9,
    web,
  );
  check("a person counts toward one team only", teamTotals(teamDocs, "pay", prices).tokens === 4_000_000);
  const withOwn = teamTotals(teamDocs, "web", prices, teamDoc("a", "web", 1_500_000));
  check("the person's own fresh totals replace the read ones", withOwn.people === 2 && withOwn.tokens === 3_500_000, withOwn);
  const moved = teamTotals(teamDocs, "web", prices, teamDoc("c", "web", 4_000_000));
  check("a person who moved team counts toward the new one", moved.people === 3 && moved.tokens === 7_000_000, moved);
  check("team status uses the team's limit", limitStatus(web, teamLimits.teams.web)?.ratio === 6 / 50);

  const teamUser = { id: "u8", name: "Elif" };
  const teamDocId = `p1-u8-${id.slice(-7)}`;
  await ownUsage("p1", teamUser.id, teamUser.name);
  await recordUsage("p1", teamUser, "az/mini", "mini", { input: 100, output: 50 }, false, "web");
  await wait(3300);
  check("the team is saved with the usage", documents.get(`Default:${teamDocId}`)?.teamId === "web", documents.get(`Default:${teamDocId}`));
  await recordUsage("p1", teamUser, "az/mini", "mini", { input: 10, output: 5 }, false, undefined);
  await wait(3300);
  check(
    "leaving all limited teams clears it",
    documents.get(`Default:${teamDocId}`)?.teamId === undefined && documents.get(`Default:${teamDocId}`)?.models["az/mini"].answers === 2,
  );

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
