// Shrinks the screenshots that ship in the package (images/overview, images/widgets, images/licences).
// Screenshots are most of the .vsix, and a browser writes them at about three times the size they need. pngquant stores the
// same picture with a table of up to 256 colours; a screenshot of the product looks the same and takes about a third of the bytes.
// A file that would drop below the quality floor is left as it is, and so is a file that is already shrunk. The two icons
// are small gradients and are not touched.
// Needs pngquant on the PATH (brew install pngquant, apt install pngquant) or its path in PNGQUANT. Nothing is added to package.json.
// Usage: node build/shrink-images.cjs [file or folder ...]
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const SCREENSHOT_FOLDERS = ["images/overview", "images/widgets", "images/licences"];
/** pngquant's own 0 to 100 scale. Below this floor it refuses the file instead of saving a visibly different picture. */
const QUALITY_FLOOR = 80;
/** PNG colour type 3 is a colour table: the file has been shrunk already. */
const isShrunk = (file) => {
  const header = Buffer.alloc(26);
  const handle = fs.openSync(file, "r");
  try {
    fs.readSync(handle, header, 0, 26, 0);
  } finally {
    fs.closeSync(handle);
  }
  return header[25] === 3;
};

function pngFiles(target) {
  if (!fs.existsSync(target)) return [];
  if (fs.statSync(target).isFile()) return target.toLowerCase().endsWith(".png") ? [target] : [];
  return fs
    .readdirSync(target)
    .sort()
    .flatMap((name) => pngFiles(path.join(target, name)));
}

/** Shrinks every screenshot under the targets. Returns false when pngquant is not installed, so callers can carry on without it. */
function shrink(targets = SCREENSHOT_FOLDERS.map((folder) => path.join(root, folder))) {
  const tool = process.env.PNGQUANT || "pngquant";
  if (spawnSync(tool, ["--version"], { stdio: "ignore" }).status !== 0) {
    console.error(
      "pngquant is not installed, so the screenshots keep their full size. Install it (brew install pngquant) and run npm run images.",
    );
    return false;
  }
  let before = 0;
  let after = 0;
  let changed = 0;
  for (const file of targets.flatMap((target) => pngFiles(path.resolve(target)))) {
    const size = fs.statSync(file).size;
    before += size;
    if (!isShrunk(file)) {
      // Exit 98 (result not smaller) and 99 (below the quality floor) both leave the original file in place.
      const run = spawnSync(
        tool,
        [`--quality=${QUALITY_FLOOR}-100`, "--speed", "1", "--strip", "--skip-if-larger", "--force", "--ext", ".png", "--", file],
        { encoding: "utf8" },
      );
      if (run.status !== 0 && run.status !== 98 && run.status !== 99)
        throw new Error(`pngquant failed on ${path.relative(root, file)}: ${run.stderr || run.status}`);
      const result = fs.statSync(file).size;
      if (result < size) {
        changed++;
        console.log(`${path.relative(root, file)}  ${kb(size)} -> ${kb(result)}`);
      } else console.log(`${path.relative(root, file)}  kept at ${kb(size)}`);
    }
    after += fs.statSync(file).size;
  }
  console.log(`${changed} screenshots shrunk: ${kb(before)} -> ${kb(after)}.`);
  return true;
}

const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;

if (require.main === module) {
  const targets = process.argv.slice(2);
  if (!shrink(targets.length ? targets : undefined)) process.exit(1);
}

module.exports = { shrink };
