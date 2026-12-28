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
    licences: "./src/entries/licences.tsx",
    sums: "./src/entries/sums.tsx",
    goal: "./src/entries/goal.tsx",
    tags: "./src/entries/tags.tsx",
    print: "./src/entries/print.tsx",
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
    page("licences.html", "licences", "licences"),
    page("sums.html", "sums", "sums"),
    page("goal.html", "goal", "goal"),
    page("tags.html", "tags", "tags"),
    page("print.html", "print", "print"),
    page("action.html", "action"),
    page("widget.html", "widget", "widget"),
    page("widget-config.html", "widget", "widget-config"),
  ],
  // Code the pages share goes into common files the browser caches once for every page.
  optimization: {
    splitChunks: {
      chunks: "all",
      cacheGroups: {
        // React and the Azure DevOps SDK in one file for every page. Left to itself webpack wrote the SDK and React's core
        // into a separate, identical file for each page family, so the same code shipped six times and was cached six times.
        // The menu action stays out: it only needs the SDK and must not download React.
        framework: {
          test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler|azure-devops-extension-sdk)[\\/]/,
          name: "framework",
          chunks: (chunk) => chunk.name !== "action",
          enforce: true,
          priority: 20,
        },
      },
    },
  },
};

// The scripts a page needs before it can show anything; a production build that grows past this fails instead of slowing every page down.
// The PDF reader is exempt: it loads only when someone attaches a PDF.
// Lowered from 1 185 000 on 2026-11-30: the code that runs the SAFe, metrics, security, timeline, document, estimation and
// wireframe tools now loads the first time one of them runs (see assistant/lazyModule.ts), and widgets and boards load
// their cards the same way. New features follow that pattern: definitions and labels first, everything else on use.
const SIZE_BUDGET = 1_100_000;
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
