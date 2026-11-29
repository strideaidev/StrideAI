// Points this copy of StrideAI at your own Visual Studio Marketplace publisher, so you can publish it as a private
// extension for your organization (docs/self-publishing.md).
// Usage: npm run own-publisher -- --publisher <publisher-id> [--id <extension-id>] [--name "<display name>"]
// Changes, as small text edits so later merges from upstream stay simple:
// - vss-extension.json: publisher, extension ID, display name, contribution IDs (they start with the extension ID),
//   and "public": false. vss-extension-dev.json gets the same publisher and the ID <extension-id>-dev.
// - tasks/*/task.json: a new ID for every pipeline task, derived from the publisher, extension ID and task name, so the
//   same input always gives the same ID and running the script again (for example after an update) changes nothing.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const match = /^--(publisher|id|name)(?:=(.*))?$/.exec(argv[i]);
    if (!match) throw new Error(`Unknown argument: ${argv[i]}`);
    args[match[1]] = match[2] ?? argv[++i];
  }
  return args;
}

/** A name-based UUID (version 5 layout) from the text, so each task gets a stable ID of its own. */
function stableUuid(text) {
  const bytes = crypto.createHash("sha1").update(text).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function rebrandManifest(file, publisher, id, name) {
  const full = path.join(root, file);
  let text = fs.readFileSync(full, "utf8");
  const old = JSON.parse(text);
  const swap = (pattern, value) => {
    text = text.replace(pattern, value);
  };
  // Contribution IDs and the targets that point at them start with the extension ID; asset paths start with both.
  swap(new RegExp(`("id":\\s*")${escape(old.id)}-`, "g"), `$1${id}-`);
  swap(new RegExp(`"\\.${escape(old.id)}-`, "g"), `".${id}-`);
  swap(new RegExp(`"${escape(`${old.publisher}.${old.id}`)}/`, "g"), `"${publisher}.${id}/`);
  // Then the top-level fields, which come before "contributions", so the first match is the extension's own.
  swap(/("publisher":\s*")[^"]*"/, `$1${publisher}"`);
  swap(/("id":\s*")[^"]*"/, `$1${id}"`);
  if (name) swap(/("name":\s*)"(?:[^"\\]|\\.)*"/, (_, key) => key + JSON.stringify(name));
  swap(/("public":\s*)true/, "$1false");
  fs.writeFileSync(full, text);
  const result = JSON.parse(text);
  if (result.publisher !== publisher || result.id !== id) throw new Error(`${file}: publisher or ID not updated.`);
  const stale = result.contributions.filter((c) => !c.id.startsWith(`${id}-`)).map((c) => c.id);
  if (stale.length) throw new Error(`${file}: contribution IDs that do not start with ${id}-: ${stale.join(", ")}`);
  console.log(`${file}: ${old.publisher}.${old.id} -> ${publisher}.${id}`);
}

function rebrandTasks(publisher, id) {
  const tasks = path.join(root, "tasks");
  for (const dir of fs.readdirSync(tasks).sort()) {
    const file = path.join(tasks, dir, "task.json");
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    const task = JSON.parse(text);
    const next = stableUuid(`${publisher}.${id}/${task.name}`);
    if (task.id === next) continue;
    fs.writeFileSync(file, text.replace(`"id": "${task.id}"`, `"id": "${next}"`));
    console.log(`tasks/${dir}/task.json: ${task.name} ${task.id} -> ${next}`);
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const publisher = (args.publisher || "").trim();
  const id = (args.id || "strideai").trim();
  if (!ID.test(publisher) || !ID.test(id)) {
    console.error('Usage: npm run own-publisher -- --publisher <publisher-id> [--id <extension-id>] [--name "<name>"]');
    console.error("IDs use letters, digits, hyphens and underscores, and start with a letter or digit.");
    return 1;
  }
  if (publisher.toLowerCase() === "strideai") {
    console.error("Use your own publisher ID; strideai is the publisher of the public StrideAI listing.");
    return 1;
  }
  rebrandManifest("vss-extension.json", publisher, id, args.name);
  rebrandManifest("vss-extension-dev.json", publisher, `${id}-dev`, args.name && `${args.name} (dev)`);
  rebrandTasks(publisher, id);
  console.log("\nDone. Next: npm ci && npm run package, then publish out/*.vsix (docs/self-publishing.md).");
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { stableUuid };
