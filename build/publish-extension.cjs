// Publishes the one .vsix in out/ to the Visual Studio Marketplace (run by .github/workflows/publish.yml).
// Usage: node build/publish-extension.cjs
// Sign-in: Marketplace Trusted Publishing first (the job's GitHub OIDC token, which needs `id-token: write` and a policy
// for this repository and workflow on the publisher's Trusted Publishing page), else the MARKETPLACE_TOKEN secret.
// Env: MARKETPLACE_SHARE_WITH (comma-separated organizations), MARKETPLACE_TOKEN (optional fallback).
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const MARKETPLACE = "https://marketplace.visualstudio.com";
// Waits before each retry when the Marketplace has a temporary outage; together well inside the 15-minute credential.
const RETRY_DELAYS_SECONDS = [30, 90, 180];
const TRANSIENT =
  /Services Unavailable|<!DOCTYPE html|\b(502|503|504)\b|Bad Gateway|Gateway Time-?out|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network timeout/i;

const setting = (name) => (process.env[name] || "").trim();
const cwd = path.resolve(__dirname, "..");

async function readJson(response, operation) {
  if (!response.ok) throw new Error(`${operation} failed: ${response.status} ${response.statusText}`);
  return response.json();
}

/** Trades the job's GitHub OIDC token for a 15-minute Marketplace credential, the same exchange as `vsce publish --oidc`. */
async function trustedPublishingCredential(publisher) {
  const requestUrl = setting("ACTIONS_ID_TOKEN_REQUEST_URL");
  const requestToken = setting("ACTIONS_ID_TOKEN_REQUEST_TOKEN");
  if (!requestUrl || !requestToken) return "";
  const url = new URL(requestUrl);
  url.searchParams.set("audience", "marketplace.visualstudio.com");
  const github = await readJson(
    await fetch(url, { headers: { Accept: "application/json", Authorization: `Bearer ${requestToken}` } }),
    "GitHub OIDC token request",
  );
  const exchange = await readJson(
    await fetch(`${MARKETPLACE}/_apis/gallery/token?api-version=7.2-preview.1`, {
      method: "POST",
      headers: { Accept: "application/json", Authorization: `FederatedToken ${github.value}`, "Content-Type": "application/json" },
      body: JSON.stringify({ publisherName: publisher }),
    }),
    "Marketplace token exchange",
  );
  if (typeof exchange.credential !== "string" || !exchange.credential) throw new Error("the Marketplace returned no credential");
  return exchange.credential;
}

async function marketplaceToken(publisher) {
  try {
    const credential = await trustedPublishingCredential(publisher);
    if (credential) {
      console.log(`::add-mask::${credential}`);
      console.log("Signed in with Marketplace Trusted Publishing.");
      return { token: credential, trusted: true };
    }
  } catch (error) {
    console.log(`::warning::Trusted Publishing did not work (${error.message}); trying the MARKETPLACE_TOKEN secret.`);
  }
  return { token: setting("MARKETPLACE_TOKEN"), trusted: false };
}

/** Prints tfx output, but only the title of an HTML error page instead of the whole page. */
function show(output) {
  const title = /<title>([^<]*)<\/title>/i.exec(output);
  console.log(title ? `The Marketplace answered with an error page: ${title[1].trim()}` : output.trim());
}

const sleep = (seconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);

async function main() {
  const outDir = path.join(cwd, "out");
  const vsix = fs
    .readdirSync(outDir)
    .filter((name) => name.endsWith(".vsix"))
    .map((name) => path.join(outDir, name));
  if (vsix.length !== 1) {
    console.error(`Expected one .vsix in ${outDir}, found ${vsix.length}.`);
    return 1;
  }

  const { publisher } = JSON.parse(fs.readFileSync(path.join(cwd, process.env.MANIFEST || "vss-extension.json"), "utf8"));
  const { token, trusted } = await marketplaceToken(publisher);
  if (!token) {
    console.log(
      `::error::No Marketplace sign-in: add a Trusted Publishing policy for this repository and workflow on ${MARKETPLACE}/manage/publishers/${publisher}/trustedpublishing, or set the MARKETPLACE_TOKEN secret.`,
    );
    return 1;
  }

  const shareWith = setting("MARKETPLACE_SHARE_WITH")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const tfx = require.resolve("tfx-cli/_build/tfx-cli.js", { paths: [cwd] });
  // The Marketplace finishes validating on its own after the upload, so the workflow does not wait for it.
  const args = [
    tfx,
    "extension",
    "publish",
    "--vsix",
    vsix[0],
    "--auth-type",
    "pat",
    "--token",
    token,
    "--no-prompt",
    "--no-wait-validation",
  ];
  // Trusted Publishing credentials may only upload and update ("403 ... only support extension upload and update").
  // Sharing stays in place across updates, so a new listing is shared once on the publisher page instead.
  if (shareWith.length && trusted) {
    console.log(`::notice::Not sharing with ${shareWith.join(", ")}: share a new listing once on the publisher page.`);
    shareWith.length = 0;
  }
  if (shareWith.length) args.push("--share-with", ...shareWith);

  console.log(`Publishing ${path.basename(vsix[0])}${shareWith.length ? ` and sharing it with ${shareWith.join(", ")}` : ""}`);
  for (let attempt = 0; ; attempt++) {
    const result = spawnSync(process.execPath, args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`;
    show(output);
    if (result.status === 0) return 0;
    // A retry after a lost response can find the version already published by the earlier attempt.
    if (attempt > 0 && /must increase|already exists/i.test(output)) {
      console.log("This version was already published by the previous attempt.");
      return 0;
    }
    if (attempt >= RETRY_DELAYS_SECONDS.length || !TRANSIENT.test(output)) break;
    const delay = RETRY_DELAYS_SECONDS[attempt];
    console.log(
      `::warning::The Marketplace is temporarily unavailable. Trying again in ${delay} seconds (attempt ${attempt + 2} of ${RETRY_DELAYS_SECONDS.length + 1}).`,
    );
    sleep(delay);
  }
  console.log("::error::Publishing to the Marketplace failed; see the tfx output above.");
  return 1;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.log(`::error::${error.message}`);
    process.exit(1);
  },
);
