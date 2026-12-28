// Builds the test suites in test/unit for Node. Each suite runs in its own process with a stand-in for the Azure DevOps SDK.
const path = require("path");

const root = path.resolve(__dirname, "..");
const stub = (name) => path.join(__dirname, "stubs", `${name}.js`);

// The SDK stand-in each suite needs; the pipeline tasks don't use the SDK.
const SUITES = {
  models: "sdkModels",
  limits: "sdkModels",
  insights: "sdkModels",
  timeline: "sdkModels",
  capacity: "sdkModels",
  metrics: "sdkModels",
  boards: "sdkModels",
  licences: "sdkModels",
  docs: "sdkModels",
  chat: "sdkModels",
  governance: "sdkModels",
  skills: "sdkModels",
  i18n: "sdkModels",
  onprem: "sdkOnprem",
  server: "sdkServer",
  poker: "sdkPoker",
  safe: "sdkPoker",
  security: "sdkPoker",
  secrets: "sdkPoker",
  queries: "sdkPoker",
  hardening: "sdkPoker",
  shared: "sdkPoker",
  ui: "sdkModels",
  blank: "sdkModels",
  rules: "sdkModels",
  guardrails: "sdkModels",
  watch: "sdkModels",
  redact: "sdkModels",
  teammates: "sdkModels",
  health: "sdkModels",
  itemQuality: "sdkModels",
  intake: "sdkModels",
  backlogDesign: "sdkModels",
  productKnowledge: "sdkModels",
  visualize: "sdkModels",
  wireframe: "sdkModels",
  bulk: "sdkModels",
  impact: "sdkModels",
  grounding: "sdkModels",
  wikisearch: "sdkModels",
  studio: "sdkModels",
  rewrite: "sdkModels",
  workbench: "sdkModels",
  quality: "sdkModels",
  smoke: "sdkModels",
  desk: "sdkModels",
  team: "sdkModels",
  tasks: undefined,
  testplan: undefined,
  roleQuality: "sdkModels",
  roleDelivery: "sdkModels",
  rolePortfolio: "sdkModels",
  rolePacks: "sdkModels",
  execution: "sdkModels",
  oneclick: "sdkModels",
  testRun: "sdkModels",
  testReport: "sdkModels",
  realTime: "sdkModels",
  maturity: "sdkModels",
  deliveryTrack: "sdkModels",
  stability: "sdkModels",
  firstUse: "sdkModels",
  quickSums: "sdkModels",
  tagCleanup: "sdkModels",
  printCards: "sdkModels",
  taskTemplates: "sdkModels",
  checklists: "sdkModels",
  sprintGoals: "sdkModels",
  uploadDoor: "sdkModels",
  people: "sdkModels",
  notify: "sdkModels",
};

const config = (sdk, names) => ({
  name: sdk || "tasks",
  mode: "development",
  devtool: false,
  target: "node",
  context: root,
  entry: Object.fromEntries(names.map((name) => [name, path.join(__dirname, "unit", `${name}.test.ts`)])),
  output: { path: path.join(__dirname, ".build"), filename: "[name].test.js" },
  // Tests read source files next to them, so __dirname stays the real folder of the built suite.
  node: { __dirname: false, __filename: false },
  resolve: {
    extensions: [".ts", ".tsx", ".js"],
    extensionAlias: { ".js": [".js", ".ts", ".tsx"] },
    modules: [path.join(root, "node_modules")],
    alias: sdk ? { "azure-devops-extension-sdk$": stub(sdk) } : {},
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        loader: "ts-loader",
        options: { transpileOnly: true, configFile: path.join(__dirname, "tsconfig.json") },
      },
    ],
  },
  stats: "errors-only",
});

const groups = new Map();
for (const [name, sdk] of Object.entries(SUITES)) groups.set(sdk, [...(groups.get(sdk) || []), name]);

module.exports = [...groups].map(([sdk, names]) => config(sdk, names));
module.exports.SUITES = SUITES;
