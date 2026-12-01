// Licence usage: access levels from Azure DevOps entitlements, who counts as unused, what it would save, the note for
// the organization owner, and that the page only ever reads.
import * as fs from "fs";
import * as path from "path";
import { setLanguage } from "../../src/i18n";
import { DEFAULT_PRICES, levelOf, licenceCsv, memberOf, summarize, usageOf } from "../../src/features/licences/licences";
import { entitlementBase } from "../../src/features/licences/loadLicences";
import { MESSAGE_NAMES, ownerMailto, ownerMessage } from "../../src/features/licences/message";
import { LICENCE_TEXT } from "../../src/features/licences/text";
import { readSaved } from "../../src/features/licences/licencesApp";
import en from "../../src/features/licences/text.en";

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

const NOW = Date.parse("2026-11-30T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW - days * 24 * 3600_000).toISOString();
const raw = (id: string, type: string, last: string, extra: Record<string, unknown> = {}) => ({
  id,
  user: { displayName: `Person ${id}`, mailAddress: `${id}@contoso.com`, subjectKind: "user" },
  accessLevel: {
    licensingSource: "account",
    accountLicenseType: type,
    licenseDisplayName: type === "advanced" ? "Basic + Test Plans" : type === "express" ? "Basic" : "Stakeholder",
    status: "active",
    assignmentSource: "unknown",
    ...((extra.accessLevel as object) || {}),
  },
  lastAccessedDate: last,
  dateCreated: (extra.created as string) || daysAgo(400),
  extensions: [],
});

// ---- Access levels ----
check(
  "levels: Basic, Basic + Test Plans, Stakeholder, Visual Studio, GitHub",
  levelOf({ accountLicenseType: "express" }) === "basic" &&
    levelOf({ accountLicenseType: "advanced" }) === "basicTest" &&
    levelOf({ accountLicenseType: "stakeholder" }) === "stakeholder" &&
    levelOf({ licensingSource: "msdn", accountLicenseType: "express" }) === "visualStudio" &&
    levelOf({ accountLicenseType: "express", licenseDisplayName: "GitHub Enterprise" }) === "github",
);
check("members: groups and service principals are left out", memberOf({ id: "g", user: { subjectKind: "group" } }) === undefined);
const never = memberOf(raw("n", "express", "0001-01-01T00:00:00Z"))!;
check("members: 0001-01-01 means never signed in", never.lastAccess === undefined, never);
const ruled = memberOf(raw("r", "express", daysAgo(50), { accessLevel: { assignmentSource: "groupRule" } }))!;
check("members: a group rule is noted", ruled.groupRule === true);

// ---- Usage ----
check("usage: 45 days idle with a 30-day limit is unused", usageOf(memberOf(raw("a", "express", daysAgo(45)))!, 30, NOW).usage === "idle");
check("usage: 10 days ago is active", usageOf(memberOf(raw("a", "express", daysAgo(10)))!, 30, NOW).usage === "active");
check(
  "usage: invited last week and not signed in yet is new, not unused",
  usageOf(memberOf(raw("a", "express", "0001-01-01T00:00:00Z", { created: daysAgo(7) }))!, 30, NOW).usage === "new",
);

const members = [
  raw("idleBasic", "express", daysAgo(45)),
  raw("idleTest", "advanced", daysAgo(120)),
  raw("neverBasic", "express", "0001-01-01T00:00:00Z"),
  raw("activeBasic", "express", daysAgo(2)),
  raw("idleStakeholder", "stakeholder", daysAgo(300)),
  raw("vs", "express", daysAgo(200), { accessLevel: { licensingSource: "msdn" } }),
  raw("ruled", "express", daysAgo(60), { accessLevel: { assignmentSource: "groupRule" } }),
].map((entry) => memberOf(entry)!);
const summary = summarize(members, { idleDays: 30, prices: DEFAULT_PRICES, now: NOW });
check("summary: paid licences count Basic and Basic + Test Plans only", summary.paid === 5, summary);
check("summary: unused and never signed in", summary.idle === 3 && summary.never === 1, summary);
check(
  "summary: saving is the price of every unused paid licence",
  summary.monthlySaving === 6 + 52 + 6 + 6 && summary.yearlySaving === 70 * 12,
  summary,
);
check(
  "summary: free levels never count as savings",
  summary.rows.filter((row) => row.level === "stakeholder" || row.level === "visualStudio").every((row) => row.saving === 0),
);
check(
  "summary: the most expensive unused licence comes first",
  summary.rows[0].id === "idleTest",
  summary.rows.map((row) => row.id),
);
check("summary: unused licences from a group rule are counted", summary.groupRuled === 1);
const strict = summarize(members, { idleDays: 90, prices: DEFAULT_PRICES, now: NOW });
check("summary: a longer limit finds fewer", strict.idle === 1 && strict.monthlySaving === 52 + 6, strict);
const priced = summarize(members, { idleDays: 30, prices: { basic: 5, basicTest: 40, currency: "EUR" }, now: NOW });
check("summary: the organization's own prices", priced.monthlySaving === 5 + 40 + 5 + 5);

// ---- Owner note ----
const note = ownerMessage(summary, "contoso", "USD", "en");
check(
  "note: names the organization, counts and saving",
  note.includes("contoso") && note.includes("4 paid access levels") && note.includes("$70"),
  note,
);
check(
  "note: lists the unused people and says nothing was changed",
  note.includes("Person idleTest (Basic + Test Plans)") && /Nothing has been changed/.test(note),
);
check("note: active people are not listed", !note.includes("Person activeBasic"));
const many = summarize(
  Array.from({ length: MESSAGE_NAMES + 5 }, (_, index) => memberOf(raw(`p${index}`, "express", daysAgo(40)))!),
  { idleDays: 30, prices: DEFAULT_PRICES, now: NOW },
);
check("note: long lists are cut with a count", ownerMessage(many, "contoso", "USD", "en").includes("and 5 more"));
const mailto = ownerMailto(summary, "contoso", "USD", "en");
check(
  "mailto: no names or addresses in the link",
  mailto.startsWith("mailto:?subject=") && !mailto.includes("Person") && !mailto.includes("contoso.com"),
  mailto,
);
check("csv: a header and one row per person", licenceCsv(summary).length === members.length + 1);

// ---- Settings kept in the browser ----
check(
  "saved: bad values fall back to the defaults",
  JSON.stringify(readSaved('{"idleDays":7,"prices":{"basic":-1,"basicTest":"x","currency":"dollars"}}')) ===
    JSON.stringify({ idleDays: 30, prices: DEFAULT_PRICES }),
);
check(
  "saved: good values are kept",
  readSaved('{"idleDays":60,"prices":{"basic":5,"basicTest":40,"currency":"EUR"}}').prices.currency === "EUR",
);

// ---- Where it reads ----
check(
  "api: the entitlement service of the organization",
  entitlementBase("https://dev.azure.com/contoso/") === "https://vsaex.dev.azure.com/contoso/" &&
    entitlementBase("https://contoso.visualstudio.com/") === "https://vsaex.dev.azure.com/contoso/" &&
    entitlementBase("https://tfs.contoso.local/DefaultCollection/") === undefined,
);
const sources = ["licences.ts", "loadLicences.ts", "message.ts", "licencesApp.tsx"].map((file) =>
  fs.readFileSync(path.join(__dirname, "../../src/features/licences", file), "utf8"),
);
check(
  "read only: no request changes anything",
  sources.every((source) => !/method:\s*["'](POST|PUT|PATCH|DELETE)/i.test(source) && !/JSON_HEADERS/.test(source)),
);

const listing = JSON.parse(fs.readFileSync(path.join(__dirname, "../../vss-extension-licences.json"), "utf8")) as {
  id: string;
  name: string;
  targets: { id: string }[];
  scopes: string[];
  contributions: { targets: string[]; properties: { uri: string } }[];
};
const main = JSON.parse(fs.readFileSync(path.join(__dirname, "../../vss-extension.json"), "utf8")) as { scopes: string[] };
check(
  "listing: its own extension, read-only scope, Organization settings only",
  listing.id === "strideai-licences" &&
    listing.name === "License Manager for Azure DevOps AI" &&
    JSON.stringify(listing.scopes) === JSON.stringify(["vso.memberentitlementmanagement"]) &&
    listing.targets.map((target) => target.id).join() === "Microsoft.VisualStudio.Services" &&
    listing.contributions.length === 1 &&
    listing.contributions[0].targets.join() === "ms.vss-admin-web.collection-admin-hub-group" &&
    listing.contributions[0].properties.uri === "dist/licences.html",
);
check("listing: StrideAI itself does not ask to read licences", !main.scopes.some((scope) => /entitlement/.test(scope)));

// ---- Text ----
check(
  "text: every language has every key and keeps the placeholders",
  Object.entries(LICENCE_TEXT).every(([, text]) =>
    (Object.keys(en) as (keyof typeof en)[]).every((key) => {
      const value = text[key];
      const wanted = (en[key].match(/\{\w+\}/g) || []).sort().join();
      return typeof value === "string" && (value.match(/\{\w+\}/g) || []).sort().join() === wanted;
    }),
  ),
);
check("text: 13 languages", Object.keys(LICENCE_TEXT).length === 13);

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
