const fs = require("fs");
const path = require("path");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const MiniCssExtractPlugin = require("mini-css-extract-plugin");

// Scripts only from the extension itself, images only from memory (no zero-click exfiltration through remote images), and no frames, forms, or plugins.
// Trusted Types: no string reaches an HTML or script sink except through the two named policies (inert parsing, webpack's chunk loader).
// Inline styles stay allowed because the Azure DevOps SDK applies the host theme with a <style> element.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src https: http:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types strideai-inert webpack",
].join("; ");

// Each page includes only the scripts of its own entry, so the browser fetches them all at once and a widget never downloads the chat.
const page = (filename, entry, mode) =>
  new HtmlWebpackPlugin({
    filename,
    chunks: [entry],
    templateContent: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body${mode ? ` data-mode="${mode}"` : ""}><div id="root"></div></body></html>`,
  });

const web = {
  name: "web",
  entry: {
    chat: "./src/entries/chat.tsx",
    boards: "./src/entries/boards.tsx",
    widget: "./src/entries/widget.tsx",
    action: "./src/entries/action.ts",
    box: "./src/entries/box.tsx",
    capacity: "./src/entries/capacity.tsx",
    maturity: "./src/entries/maturity.tsx",
  },
  output: {
    path: path.resolve(__dirname, "dist"),
    // Content hashes let browsers keep unchanged files across versions and never mix files from two versions.
    filename: "[name].[contenthash:8].js",
    // Languages, settings, and the document writer load on demand; the hash keeps browsers from mixing versions.
    chunkFilename: "chunks/[name].[contenthash:8].js",
    trustedTypes: { policyName: "webpack" },
    // ES2020 is already required by the source. Avoid webpack's old-browser new Function global lookup fallback.
    environment: { globalThis: true },
    clean: true,
  },
  resolve: {
    extensions: [".ts", ".tsx", ".js"],
    extensionAlias: { ".js": [".js", ".ts", ".tsx"] },
    alias: {
      "azure-devops-extension-sdk$": path.resolve(__dirname, "node_modules/azure-devops-extension-sdk/SDK.min.js"),
    },
  },
  module: {
    rules: [
      { test: /\.tsx?$/, loader: "ts-loader" },
      // A real stylesheet: the browser fetches and parses it alongside the script instead of after it runs.
      { test: /\.css$/, use: [MiniCssExtractPlugin.loader, "css-loader"] },
    ],
  },
  plugins: [
    new MiniCssExtractPlugin({ filename: "[name].[contenthash:8].css" }),
    page("hub.html", "chat"),
    page("settings.html", "chat", "settings"),
    page("team.html", "chat", "team"),
    page("quality.html", "chat", "quality"),
    page("workitem.html", "chat", "workitem"),
    page("panel.html", "chat", "panel"),
    page("box.html", "box", "box"),
    page("pullrequest.html", "chat", "pullrequest"),
    page("boards.html", "boards", "boards"),
    page("capacity.html", "capacity", "capacity"),
    page("maturity.html", "maturity", "maturity"),
    page("action.html", "action"),
    page("widget.html", "widget", "widget"),
    page("widget-config.html", "widget", "widget-config"),
  ],
  // Code the pages share goes into common files the browser caches once for every page.
  optimization: { splitChunks: { chunks: "all" } },
};

// The scripts a page needs before it can show anything; a production build that grows past this fails instead of slowing every page down.
// The PDF reader is exempt: it loads only when someone attaches a PDF.
// Raised from 1 150 000 when Run tests and the test summary report arrived: their tool definitions and English text must
// load first so the model and the tiles know them; their cards, report text and Azure DevOps calls load on use.
// Raised from 1 175 000 when Delivery, the delivery track, Catch me up and Inspect bug arrived together, for the same
// reason: their tool definitions, tiles and English labels load first; their cards and Azure DevOps calls load on use.
const SIZE_BUDGET = 1_185_000;
const budget = (mode) =>
  mode === "production"
    ? {
        hints: "error",
        maxEntrypointSize: SIZE_BUDGET,
        maxAssetSize: SIZE_BUDGET,
        assetFilter: (file) => file.endsWith(".js") && !/^chunks\/pdf(?:-worker)?\./.test(file),
      }
    : { hints: false };

const TASKS = {
  StrideAIReview: "review",
  StrideAIReleaseNotes: "releaseNotes",
  StrideAIChecks: "checks",
  StrideAIWatch: "watch",
  StrideAITestPlan: "testplan",
};

/** Copies each task.json with this build's version, so agents download every update, and the task icon. */
class TaskFilesPlugin {
  apply(compiler) {
    compiler.hooks.thisCompilation.tap("TaskFilesPlugin", (compilation) => {
      compilation.hooks.processAssets.tap(
        { name: "TaskFilesPlugin", stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
        () => {
          const { version } = JSON.parse(fs.readFileSync(path.resolve(__dirname, "vss-extension.json"), "utf8"));
          const [, minor, patch] = version.split(".").map(Number);
          const build = Number(process.env.BUILD_BUILDID);
          const icon = fs.readFileSync(path.resolve(__dirname, "tasks/icon.png"));
          for (const name of Object.keys(TASKS)) {
            const task = JSON.parse(fs.readFileSync(path.resolve(__dirname, `tasks/${name}/task.json`), "utf8"));
            task.version = { Major: 0, Minor: minor, Patch: Number.isInteger(build) && build > 0 ? build : patch };
            compilation.emitAsset(`${name}/task.json`, new compiler.webpack.sources.RawSource(`${JSON.stringify(task, null, 2)}\n`));
            compilation.emitAsset(`${name}/icon.png`, new compiler.webpack.sources.RawSource(icon));
          }
        },
      );
    });
  }
}

const tasks = {
  name: "tasks",
  target: "node16",
  entry: Object.fromEntries(Object.entries(TASKS).map(([name, file]) => [`${name}/index`, `./tasks/src/entries/${file}.ts`])),
  output: {
    path: path.resolve(__dirname, "taskdist"),
    filename: "[name].js",
    clean: true,
  },
  resolve: { extensions: [".ts", ".js"], extensionAlias: { ".js": [".js", ".ts"] } },
  module: {
    rules: [
      {
        test: /\.ts$/,
        loader: "ts-loader",
        options: { configFile: path.resolve(__dirname, "tasks/tsconfig.json"), instance: "tasks", onlyCompileBundledFiles: true },
      },
    ],
  },
  plugins: [new TaskFilesPlugin()],
  optimization: { minimize: false },
  performance: { hints: false },
};

module.exports = (_env, { mode } = {}) => [{ ...web, performance: budget(mode) }, tasks];
