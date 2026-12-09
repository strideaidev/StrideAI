// Builds and runs test/screens/render.tsx, then screenshots each page with headless Chromium into images/overview.
// Usage: node test/screens/build.js [chrome path]
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const webpack = require("webpack");
const base = require("../webpack.config");
const { shrink } = require("../../build/shrink-images.cjs");

const root = path.resolve(__dirname, "..", "..");
const template = Array.isArray(base) ? base[0] : base;
const config = {
  ...template,
  name: "screens",
  entry: { screens: path.join(__dirname, "render.tsx") },
  output: { path: path.join(__dirname, ".build"), filename: "[name].js" },
};
const chrome =
  process.argv[2] ||
  process.env.CHROME ||
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1254/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;

webpack(config, (error, stats) => {
  if (error || stats.hasErrors()) {
    console.error(error || stats.toString("errors-only"));
    process.exit(1);
  }
  execFileSync(process.execPath, [path.join(__dirname, ".build", "screens.js")], { stdio: "inherit" });
  const pages = path.join(__dirname, ".build", "screens");
  const target = path.join(root, "images", "overview");
  for (const file of fs.readdirSync(pages).filter((name) => name.endsWith(".html"))) {
    const name = file.replace(/\.html$/, "");
    const width = /wireframe|team-page/.test(name)
      ? 1180
      : /library|lenses|hosted|bulk|discovery|impact|quality-lens|knowledge|rewrite|generated|workbench|presets|features|desk|start-screen/.test(
            name,
          )
        ? 900
        : 820;
    execFileSync(
      chrome,
      [
        "--headless=new",
        "--hide-scrollbars",
        "--force-device-scale-factor=2",
        `--window-size=${width},2000`,
        `--screenshot=${path.join(target, `${name}.png`)}`,
        `file://${path.join(pages, file)}`,
      ],
      { stdio: "ignore" },
    );
    crop(path.join(target, `${name}.png`));
    console.log(`images/overview/${name}.png`);
  }
  // Screenshots are most of the package: store them at about a third of the size a browser writes (needs pngquant).
  shrink([target]);
});

/** Cuts the empty page below the rendered content, keeping a small margin. */
function crop(file) {
  const script = `
from PIL import Image, ImageChops
im = Image.open(${JSON.stringify(file)}).convert("RGB")
bg = Image.new("RGB", im.size, (255, 255, 255))
box = ImageChops.difference(im, bg).getbbox()
if box:
    im.crop((0, 0, im.width, min(im.height, box[3] + 24))).save(${JSON.stringify(file)})
`;
  try {
    execFileSync(process.env.PYTHON || "python3", ["-c", script], { stdio: "ignore" });
  } catch {
    // Without Pillow the screenshot keeps its full height.
  }
}
