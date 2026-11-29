// Runs use-own-publisher.cjs on a copy of the manifests and task definitions.
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const repo = path.resolve(__dirname, "..");

function copyRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "strideai-own-publisher-"));
  fs.mkdirSync(path.join(dir, "build"));
  fs.copyFileSync(path.join(__dirname, "use-own-publisher.cjs"), path.join(dir, "build", "use-own-publisher.cjs"));
  for (const name of ["vss-extension.json", "vss-extension-dev.json"]) fs.copyFileSync(path.join(repo, name), path.join(dir, name));
  for (const task of fs.readdirSync(path.join(repo, "tasks"))) {
    const file = path.join(repo, "tasks", task, "task.json");
    if (!fs.existsSync(file)) continue;
    fs.mkdirSync(path.join(dir, "tasks", task), { recursive: true });
    fs.copyFileSync(file, path.join(dir, "tasks", task, "task.json"));
  }
  return dir;
}

const run = (dir, ...args) =>
  spawnSync(process.execPath, [path.join(dir, "build", "use-own-publisher.cjs"), ...args], { encoding: "utf8" });
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
const taskIds = (dir) =>
  fs
    .readdirSync(path.join(dir, "tasks"))
    .sort()
    .map((task) => read(dir, `tasks/${task}/task.json`).id);

test("moves the extension, its contributions and its task IDs to another publisher, the same way every time", () => {
  const dir = copyRepo();
  const upstream = taskIds(dir);
  const result = run(dir, "--publisher", "contoso", "--id", "strideai-contoso", "--name", 'StrideAI "Contoso"');
  assert.equal(result.status, 0, result.stderr);

  const manifest = read(dir, "vss-extension.json");
  assert.equal(manifest.publisher, "contoso");
  assert.equal(manifest.id, "strideai-contoso");
  assert.equal(manifest.name, 'StrideAI "Contoso"');
  assert.equal(manifest.public, false);
  for (const contribution of manifest.contributions) {
    assert.ok(contribution.id.startsWith("strideai-contoso-"), contribution.id);
    for (const target of contribution.targets || []) if (target.startsWith(".")) assert.ok(target.startsWith(".strideai-contoso-"), target);
  }
  assert.doesNotMatch(JSON.stringify(manifest), /strideai\.strideai\//);
  assert.equal(read(dir, "vss-extension-dev.json").id, "strideai-contoso-dev");

  const ids = taskIds(dir);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(new Set([...ids, ...upstream]).size, ids.length + upstream.length);

  const before = fs.readFileSync(path.join(dir, "vss-extension.json"), "utf8");
  assert.equal(run(dir, "--publisher", "contoso", "--id", "strideai-contoso", "--name", 'StrideAI "Contoso"').status, 0);
  assert.equal(fs.readFileSync(path.join(dir, "vss-extension.json"), "utf8"), before);
  assert.deepEqual(taskIds(dir), ids);
});

test("refuses the public publisher and invalid IDs", () => {
  const dir = copyRepo();
  assert.equal(run(dir, "--publisher", "strideai").status, 1);
  assert.equal(run(dir, "--publisher", "contoso", "--id", "bad id").status, 1);
  assert.equal(run(dir).status, 1);
  assert.equal(read(dir, "vss-extension.json").publisher, "strideai");
});
