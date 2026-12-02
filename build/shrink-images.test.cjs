// Runs shrink-images.cjs on throwaway PNG files with a stand-in for pngquant, so the test needs no image tool installed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { shrink } = require("./shrink-images.cjs");

/** A file with a PNG header of the given colour type (2 is full colour, 3 is a colour table) and some picture bytes. */
function png(file, colourType, bytes = 400) {
  const data = Buffer.alloc(26 + bytes, 7);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data[25] = colourType;
  fs.writeFileSync(file, data);
  return data;
}

/** Stands in for pngquant: what it does depends on the file's name. It writes a colour-table PNG of 100 bytes when it "shrinks". */
const STAND_IN = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "--version") process.exit(0);
const file = args[args.length - 1];
fs.appendFileSync(process.env.STAND_IN_LOG, file + "\\n");
if (file.includes("larger")) process.exit(98);
if (file.includes("lowquality")) process.exit(99);
if (file.includes("broken")) { console.error("cannot decode image"); process.exit(2); }
const out = Buffer.alloc(100, 1);
fs.readFileSync(file).copy(out, 0, 0, 26);
out[25] = 3;
fs.writeFileSync(file, out);
`;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "strideai-shrink-"));
  const tool = path.join(dir, "pngquant-stand-in.js");
  fs.writeFileSync(tool, STAND_IN, { mode: 0o755 });
  const images = path.join(dir, "images");
  fs.mkdirSync(path.join(images, "nested"), { recursive: true });
  process.env.PNGQUANT = tool;
  process.env.STAND_IN_LOG = path.join(dir, "calls.log");
  fs.writeFileSync(process.env.STAND_IN_LOG, "");
  const calls = () =>
    fs
      .readFileSync(process.env.STAND_IN_LOG, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((file) => path.basename(file));
  return { dir, images, calls };
}

const quiet = (run) => {
  const { log, error } = console;
  console.log = console.error = () => undefined;
  try {
    return run();
  } finally {
    Object.assign(console, { log, error });
  }
};

test("shrinks full-colour screenshots in place, in folders and as single files", { skip: process.platform === "win32" }, () => {
  const { images, calls } = setup();
  png(path.join(images, "a.png"), 2);
  png(path.join(images, "nested", "b.png"), 6);
  fs.writeFileSync(path.join(images, "notes.txt"), "not a picture");
  assert.equal(
    quiet(() => shrink([images])),
    true,
  );
  assert.deepEqual(calls(), ["a.png", "b.png"]);
  assert.equal(fs.statSync(path.join(images, "a.png")).size, 100);
  assert.equal(fs.statSync(path.join(images, "nested", "b.png")).size, 100);
  assert.equal(fs.readFileSync(path.join(images, "notes.txt"), "utf8"), "not a picture");

  png(path.join(images, "single.png"), 2);
  assert.equal(
    quiet(() => shrink([path.join(images, "single.png")])),
    true,
  );
  assert.equal(fs.statSync(path.join(images, "single.png")).size, 100);
});

test("leaves a screenshot that is already shrunk untouched and does not run the tool on it", { skip: process.platform === "win32" }, () => {
  const { images, calls } = setup();
  const before = png(path.join(images, "done.png"), 3);
  assert.equal(
    quiet(() => shrink([images])),
    true,
  );
  assert.deepEqual(calls(), []);
  assert.deepEqual(fs.readFileSync(path.join(images, "done.png")), before);
});

test("keeps the original when the result would be larger or below the quality floor", { skip: process.platform === "win32" }, () => {
  const { images, calls } = setup();
  const larger = png(path.join(images, "larger.png"), 2);
  const low = png(path.join(images, "lowquality.png"), 2);
  assert.equal(
    quiet(() => shrink([images])),
    true,
  );
  assert.deepEqual(calls(), ["larger.png", "lowquality.png"]);
  assert.deepEqual(fs.readFileSync(path.join(images, "larger.png")), larger);
  assert.deepEqual(fs.readFileSync(path.join(images, "lowquality.png")), low);
});

test("stops with the file's name when the tool fails for another reason", { skip: process.platform === "win32" }, () => {
  const { images } = setup();
  const broken = png(path.join(images, "broken.png"), 2);
  assert.throws(() => quiet(() => shrink([images])), /pngquant failed on .*broken\.png: cannot decode image/);
  assert.deepEqual(fs.readFileSync(path.join(images, "broken.png")), broken);
});

test("reports a missing tool instead of failing, and changes nothing", () => {
  const { images, dir } = setup();
  const original = png(path.join(images, "a.png"), 2);
  process.env.PNGQUANT = path.join(dir, "not-installed");
  assert.equal(
    quiet(() => shrink([images])),
    false,
  );
  assert.deepEqual(fs.readFileSync(path.join(images, "a.png")), original);
});
