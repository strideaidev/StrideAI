import * as fs from "fs";
import * as path from "path";
import { addedLines, scanAddedLines, ScanFinding } from "../../src/features/security/security";

// StrideAI's own secret scanner runs over this repository, so a key can't be committed by mistake.
let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail, null, 1).slice(0, 2000));
  }
}

const root = path.resolve(__dirname, "../..");
const SKIP_DIRS = new Set(["node_modules", "dist", "taskdist", "out", "legacy-v1", ".build", "images", ".git"]);
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|ya?ml|md|css|html|py|txt|editorconfig)$/;
// These suites feed made-up secrets to the scanner on purpose.
const FIXTURES = new Set(["test/unit/security.test.ts", "test/unit/tasks.test.ts", "test/unit/secrets.test.ts"]);

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : files(full);
    return TEXT.test(entry.name) ? [full] : [];
  });
}

const scanned = files(root);
const findings: ScanFinding[] = [];
for (const file of scanned) {
  const relative = path.relative(root, file).split(path.sep).join("/");
  if (FIXTURES.has(relative)) continue;
  findings.push(
    ...scanAddedLines(relative, addedLines("", fs.readFileSync(file, "utf8")), 50).filter((finding) => finding.kind === "secret"),
  );
}
check(`scanned ${scanned.length} files`, scanned.length > 100, scanned.length);
check(
  "no secrets in the repository",
  !findings.length,
  findings.map(({ path: file, line, label, snippet }) => ({ file, line, label, snippet })),
);
check("the token file is ignored by git", fs.readFileSync(path.join(root, ".gitignore"), "utf8").split(/\r?\n/).includes("token.txt"));

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall passed");
