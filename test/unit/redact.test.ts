// Secrets are hidden from everything sent to the model: built-in detectors, custom rules, and their limits.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BUILT_IN_RULES, customRules, findSecrets, patternProblem, redactMessages, redactText } from "../../src/assistant/redact";
import { Composer, ComposerProps } from "../../src/chat/composer";
import { secretTotals, UsageDocument } from "../../src/features/usage/usage";
import { normalizeSafety } from "../../src/settings/settingsStore";

(globalThis as any).document = { documentElement: { lang: "en" } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// Fixtures are joined from pieces so repository secret scanners don't flag this file.
const join = (...parts: string[]) => parts.join("");
const SAMPLES: Record<string, string> = {
  jwt: join("eyJhbGciOiJIUzI1NiJ9", ".", "eyJzdWIiOiIxMjM0NTY3ODkwIn0", ".", "dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"),
  azureDevOpsPat: join("abcdefghijklmnopqrstuvwxyz", "234567abcdefghijklmnopqrst"),
  githubToken: join("ghp_", "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8"),
  awsKey: join("AKIA", "IOSFODNN7EXAMPLE"),
  privateKey: join("-----BEGIN RSA ", "PRIVATE KEY-----"),
  bearerToken: join("Authorization: Bearer ", "abcDEF123456ghiJKL789mnoPQR"),
  urlPassword: join("https://deploy:", "S3cretPass", "@nuget.contoso.com/v3/index.json"),
  entraSecret: join("abc8Q~", "Zx1yW2vU3tS4rQ5pO6nM7lK8jI9hG0fE1d"),
  aiKey: join("sk-proj-", "Ab12Cd34Ef56Gh78Ij90Kl12Mn34"),
};
for (const [id, sample] of Object.entries(SAMPLES)) {
  const result = redactText(`See ${sample} please`, BUILT_IN_RULES);
  const secretPart = id === "urlPassword" ? "S3cretPass" : sample.slice(-12);
  check(`built-in: ${id} is hidden`, (result.counts[id] || 0) >= 1 && !result.text.includes(secretPart), result);
}
const newPat = join("A".repeat(40), "b".repeat(36), "AZDO", "x9Y8");
check("built-in: new-format Azure DevOps tokens are hidden", redactText(newPat, BUILT_IN_RULES).counts.azureDevOpsPat === 1);

const ordinary = [
  "Sprint 12 ends on Friday; 14 items are still open.",
  "Commit 3f786850e387550fdab836ed7e6dc881de23001b fixed the build.",
  "Work item 7b3f04a2-78b7-4263-bb1c-4415b4cd84fb is a GUID.",
  "Open https://dev.azure.com/contoso/project/_build?definitionId=7",
  "The Basic plan is enough for most teams.",
];
for (const text of ordinary)
  check(`not a secret: ${text.slice(0, 30)}`, redactText(text, BUILT_IN_RULES).text === text, redactText(text, BUILT_IN_RULES));

const hidden = redactText(`token ${SAMPLES.jwt}`, BUILT_IN_RULES).text;
check("placeholder names the kind and keeps nothing of the secret", hidden === "token [hidden: JSON Web Token]", hidden);
check("hiding twice changes nothing", redactText(hidden, BUILT_IN_RULES).text === hidden);
const url = redactText(SAMPLES.urlPassword, BUILT_IN_RULES).text;
check("only the password of a URL is hidden", url === "https://deploy:[hidden: Password in a URL]@nuget.contoso.com/v3/index.json", url);

// ---------- Custom rules ----------

const acme = customRules([{ id: "acme", name: "ACME license key", pattern: "ACME-[0-9]{8}" }]);
const custom = redactText("Use acme-12345678 for the build agent.", [...BUILT_IN_RULES, ...acme]);
check(
  "custom: hidden by its name, case-insensitive by default",
  custom.text === "Use [hidden: ACME license key] for the build agent." && custom.counts["custom:acme"] === 1,
  custom,
);
const strict = customRules([{ id: "s", name: "Strict", pattern: "ACME-[0-9]{8}", caseSensitive: true }]);
check("custom: match case when asked", redactText("acme-12345678", strict).text === "acme-12345678");
check("custom: empty pattern is refused", !!patternProblem(""));
check("custom: invalid pattern is refused", !!patternProblem("ACME-[0-9"));
check("custom: nested repetition is refused", !!patternProblem("(a+)+$"));
check("custom: matching empty text is refused", !!patternProblem("x*"));
check("custom: very long patterns are refused", !!patternProblem("a".repeat(301)));
check("custom: invalid rules never run", customRules([{ id: "bad", name: "Bad", pattern: "(" }]).length === 0);

// ---------- Messages and settings ----------

const messages = redactMessages(
  [
    { role: "system" as const, content: `Project notes: ${SAMPLES.awsKey}` },
    { role: "user" as const, content: `Why does ${SAMPLES.bearerToken} fail?` },
    { role: "tool" as const, tool_call_id: "1", content: JSON.stringify({ log: `password: ${SAMPLES.urlPassword}` }) },
    { role: "assistant" as const, content: null },
  ],
  BUILT_IN_RULES,
);
const sent = JSON.stringify(messages);
check(
  "messages: every role's text is hidden",
  !sent.includes("AKIA") && !sent.includes("abcDEF123456") && !sent.includes("S3cretPass"),
  sent,
);
check("messages: empty content stays as it is", messages[3].content === null);
check(
  "find: names each kind once with its count",
  JSON.stringify(findSecrets(`${SAMPLES.jwt} ${SAMPLES.jwt}`, BUILT_IN_RULES)) === '[{"id":"jwt","label":"JSON Web Token","count":2}]',
);

const safety = normalizeSafety({
  secrets: {
    enabled: true,
    typed: "block",
    custom: [{ id: "ok", name: "OK", pattern: "OK-\\d{4}" }, { id: "bad", name: "Bad", pattern: "(" }, "x"],
  },
});
check("settings: invalid custom rules are dropped", safety.secrets.custom.map((rule) => rule.id).join() === "ok", safety.secrets);
check("settings: block is kept", safety.secrets.typed === "block");
check("settings: on by default, hiding typed secrets", normalizeSafety({}).secrets.enabled && normalizeSafety({}).secrets.typed === "mask");

const doc = (secrets: Record<string, number>) => ({ secrets }) as unknown as UsageDocument;
check("totals: across people", JSON.stringify(secretTotals([doc({ jwt: 2 }), doc({ jwt: 1, awsKey: 4 })])) === '{"jwt":3,"awsKey":4}');

// ---------- The message box ----------

const composer = renderToStaticMarkup(
  React.createElement(Composer, {
    project: { id: "p", name: "Fabrikam", collectionUri: "https://dev.azure.com/o/" },
    value: "x",
    onChange: () => undefined,
    images: [],
    onImages: () => undefined,
    onSend: () => undefined,
    onStop: () => undefined,
    enabled: true,
    running: false,
    canStop: false,
    prompts: [],
    inputRef: React.createRef<HTMLTextAreaElement>(),
    onError: () => undefined,
    blockReason: "Remove the secret",
  } as ComposerProps),
);
const send = /<button type="submit"[^>]*>/.exec(composer)?.[0] || "";
check(
  "composer: a blocked secret disables sending and says why",
  send.includes("disabled") && send.includes('aria-label="Remove the secret"'),
  send,
);

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall passed");
