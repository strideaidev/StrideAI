const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function fixture(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "strideai-release-check-"));
  try {
    fs.mkdirSync(path.join(root, "dist"));
    fs.mkdirSync(path.join(root, "tasks"));
    fs.mkdirSync(path.join(root, "tasks", "Task"));
    const files = [{ path: "dist" }, { path: "taskdist/Task" }];
    for (const name of ["vss-extension.json", "vss-extension-dev.json"])
      fs.writeFileSync(path.join(root, name), JSON.stringify({ categories: ["Azure Boards"], files }));
    return run(root, () => spawnSync(process.execPath, [path.join(__dirname, "check-extension-content.cjs"), root], { encoding: "utf8" }));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("release content permits built assets/license notices but rejects source maps and credential filenames", () =>
  fixture((root, check) => {
    fs.renameSync(path.join(root, "tasks"), path.join(root, "taskdist"));
    fs.writeFileSync(path.join(root, "dist", "main.js"), "export const app = true;");
    fs.writeFileSync(path.join(root, "dist", "main.js.LICENSE.txt"), "Third-party license notice");
    assert.equal(check().status, 0);
    for (const name of ["main.js.map", ".env.local", "publisher.key", "source.ts"]) {
      const file = path.join(root, "dist", name);
      fs.writeFileSync(file, "");
      assert.notEqual(check().status, 0, name);
      fs.unlinkSync(file);
    }
  }));

test("release content rejects symlinked parents even when the target stays inside the extension", (t) =>
  fixture((root, check) => {
    try {
      fs.symlinkSync(path.join(root, "tasks"), path.join(root, "taskdist"), "dir");
    } catch (error) {
      // Windows agents without the symlink privilege cannot create the fixture; the check itself still runs.
      if (error.code === "EPERM") return t.skip("symlink creation is not permitted on this agent");
      throw error;
    }
    assert.notEqual(check().status, 0);
  }));

test("menu hubs must use an icon that Azure DevOps can draw", () =>
  fixture((root, check) => {
    fs.renameSync(path.join(root, "tasks"), path.join(root, "taskdist"));
    const write = (iconName) =>
      fs.writeFileSync(
        path.join(root, "vss-extension.json"),
        JSON.stringify({
          categories: ["Azure Boards"],
          files: [{ path: "dist" }, { path: "taskdist/Task" }],
          contributions: [{ id: "hub", type: "ms.vss-web.hub", targets: [".group"], properties: { iconName } }],
        }),
      );
    write("Ribbon");
    assert.equal(check().status, 0);
    write("Trophy2");
    const result = check();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Menu icon Azure DevOps cannot draw: hub uses Trophy2/);
  }));

test("listings stay under Azure Boards: no Azure Pipelines category", () =>
  fixture((root, check) => {
    fs.renameSync(path.join(root, "tasks"), path.join(root, "taskdist"));
    const write = (categories) =>
      fs.writeFileSync(
        path.join(root, "vss-extension.json"),
        JSON.stringify({ categories, files: [{ path: "dist" }, { path: "taskdist/Task" }] }),
      );
    write(["Azure Boards", "Azure Repos", "Azure Test Plans"]);
    assert.equal(check().status, 0);
    write(["Azure Boards", "Azure Pipelines"]);
    assert.notEqual(check().status, 0);
    write(["Azure Repos"]);
    assert.notEqual(check().status, 0);
    write(undefined);
    assert.notEqual(check().status, 0);
    write(null);
    assert.notEqual(check().status, 0);
  }));

test("packaged images stay inside the size budget", () =>
  fixture((root, check) => {
    fs.renameSync(path.join(root, "tasks"), path.join(root, "taskdist"));
    fs.mkdirSync(path.join(root, "images", "overview"), { recursive: true });
    const files = [{ path: "dist" }, { path: "taskdist/Task" }, { path: "images/overview" }];
    fs.writeFileSync(path.join(root, "vss-extension.json"), JSON.stringify({ categories: ["Azure Boards"], files }));
    fs.writeFileSync(path.join(root, "images", "overview", "small.png"), Buffer.alloc(200_000));
    assert.equal(check().status, 0);
    fs.writeFileSync(path.join(root, "images", "overview", "huge.png"), Buffer.alloc(10_000_000));
    const result = check();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /over the 10 MB budget\. Run npm run images/);
  }));
