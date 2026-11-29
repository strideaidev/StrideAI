// Runs every test suite: builds them once, then runs each in its own Node process.
// Usage: npm test            all suites
//        npm test -- docs    only the named suites
const { spawnSync } = require("child_process");
const path = require("path");
const webpack = require("webpack");
const configs = require("./webpack.config");

const wanted = process.argv.slice(2);
const names = Object.keys(configs.SUITES).filter((name) => !wanted.length || wanted.includes(name));
if (!names.length) {
  console.error(`No suite named ${wanted.join(", ")}. Suites: ${Object.keys(configs.SUITES).join(", ")}`);
  process.exit(1);
}

webpack(configs, (error, stats) => {
  if (error || stats.hasErrors()) {
    console.error(error || stats.toString("errors-only"));
    process.exit(1);
  }
  let failed = 0;
  for (const name of names) {
    const started = Date.now();
    const run = spawnSync(process.execPath, [path.join(__dirname, ".build", `${name}.test.js`)], { encoding: "utf8" });
    const output = `${run.stdout || ""}${run.stderr || ""}`;
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    if (run.status === 0) {
      const checks = (output.match(/^(ok|PASS) /gm) || []).length;
      console.log(`ok    ${name.padEnd(11)} ${String(checks).padStart(3)} checks  ${seconds}s`);
    } else {
      failed++;
      console.log(`FAIL  ${name.padEnd(11)} ${seconds}s`);
      console.log(
        output
          .split("\n")
          .filter((line) => /^FAIL|Error|error/.test(line))
          .slice(0, 15)
          .map((line) => `      ${line}`)
          .join("\n"),
      );
    }
  }
  console.log(failed ? `\n${failed} of ${names.length} suites failed` : `\nAll ${names.length} suites passed`);
  process.exit(failed ? 1 : 0);
});
