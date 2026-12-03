// Screenshots of the License Manager page for its Marketplace listing, from the real page fed by a made-up organization
// (licences/people.ts), so no real names ever appear. Writes images/licences/*.png.
// Usage: node test/screens/licences.js   (needs Playwright with Chromium installed)
const path = require("path");
const webpack = require("webpack");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const MiniCssExtractPlugin = require("mini-css-extract-plugin");

const root = path.resolve(__dirname, "..", "..");
const [web] = require(path.join(root, "webpack.config.js"))({}, { mode: "development" });
const build = path.join(__dirname, ".build", "licences");
const stub = path.join(__dirname, "licences", "core.ts");

const config = {
  ...web,
  name: "licence-screens",
  mode: "development",
  devtool: false,
  context: root,
  entry: { licences: path.join(__dirname, "licences", "entry.tsx") },
  output: { path: build, filename: "[name].js", clean: true },
  optimization: {},
  module: {
    rules: [
      { test: /\.tsx?$/, loader: "ts-loader", options: { transpileOnly: true } },
      { test: /\.css$/, use: [MiniCssExtractPlugin.loader, "css-loader"] },
    ],
  },
  plugins: [
    new MiniCssExtractPlugin({ filename: "[name].css" }),
    new HtmlWebpackPlugin({
      filename: "index.html",
      templateContent: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"></head><body><div id="root"></div></body></html>`,
    }),
    // Only the licence page's own modules get the made-up organization; everything else stays real.
    new webpack.NormalModuleReplacementPlugin(/platform\/ado\/core$/, (resource) => {
      if (resource.context.includes(path.join("src", "features", "licences"))) resource.request = stub;
    }),
  ],
};

const SHOTS = [
  { name: "unused", days: 30, onlyUnused: true },
  { name: "everyone", days: 90, onlyUnused: false },
];

webpack(config, async (error, stats) => {
  if (error || stats.hasErrors()) {
    console.error(error || stats.toString("errors-only"));
    process.exit(1);
  }
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  const target = path.join(root, "images", "licences");
  require("fs").mkdirSync(target, { recursive: true });
  for (const shot of SHOTS) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2, locale: "en-US" });
    await page.goto(`file://${path.join(build, "index.html")}`);
    await page.waitForSelector(".lic-table");
    await page.selectOption("#lic-idle", String(shot.days));
    if (!shot.onlyUnused) await page.uncheck(".check input[type=checkbox]");
    const file = path.join(target, `${shot.name}.png`);
    await page.locator(".lic-page").screenshot({ path: file });
    console.log(path.relative(root, file));
    await page.close();
  }
  await browser.close();
  // Screenshots are most of the package: store them at about a third of the size a browser writes (needs pngquant).
  require("../../build/shrink-images.cjs").shrink([target]);
});
