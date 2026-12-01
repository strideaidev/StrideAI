// Creates the GitHub Release v<version> with the .vsix in out/ and its .sha256 file (run by .github/workflows/publish.yml
// after the Marketplace upload, so both carry the same file). The notes come from the CHANGELOG.md section for this
// version (headed "## 0.80" or "## 0.80.0"), followed by install steps. An existing release gets its files replaced.
// Env: GH_TOKEN (the workflow token with contents: write), GITHUB_SHA, MANIFEST (optional, see below).
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const cwd = path.resolve(__dirname, "..");
const outDir = path.join(cwd, "out");
// MANIFEST picks the listing: vss-extension.json (StrideAI, tag v<version>) or vss-extension-licences.json (StrideAI
// Licences listing (License Manager for Azure DevOps AI), tag licences-v<version>, never marked as the latest release so the StrideAI badge and download stay put).
const manifestFile = process.env.MANIFEST || "vss-extension.json";
const { id, name: title, publisher, version } = JSON.parse(fs.readFileSync(path.join(cwd, manifestFile), "utf8"));
const main = id === "strideai";
const tag = main ? `v${version}` : `${id.replace(/^strideai-/, "")}-v${version}`;
const files = fs
  .readdirSync(outDir)
  .filter((name) => name.endsWith(".vsix") || name.endsWith(".vsix.sha256"))
  .map((name) => path.join(outDir, name));
const vsix = files.find((file) => file.endsWith(".vsix"));
if (!vsix || files.length !== 2) {
  console.error(`Expected one .vsix and its .sha256 file in ${outDir}, found: ${files.map((f) => path.basename(f)).join(", ")}`);
  process.exit(1);
}

/** The CHANGELOG.md section for this version, without its heading, or "" when there is none. */
function changelogSection() {
  const short = version.split(".").slice(0, 2).join(".");
  const lines = fs.readFileSync(path.join(cwd, "CHANGELOG.md"), "utf8").split("\n");
  const start = lines.findIndex((line) => line.trim() === `## ${version}` || line.trim() === `## ${short}`);
  if (start < 0) return "";
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .join("\n")
    .trim();
}

const name = path.basename(vsix);
const licencesNotes = [
  `${title} adds a read-only **License Manager** page to Organization settings: paid access levels nobody has used for 30, 60 or 90 days, and what they cost. It never changes or removes an access level.`,
  "",
  "## Install",
  "",
  `- Install ${title} from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=${publisher}.${id}). This release's \`.vsix\` is the same file. Azure DevOps Services only.`,
  `- **Check the download:** \`sha256sum -c ${name}.sha256\` (macOS: \`shasum -a 256 -c ${name}.sha256\`).`,
].join("\n");
const notes = main ? strideNotes() : licencesNotes;
function strideNotes() {
  return [
    changelogSection() || "Maintenance release.",
    "",
    "## Install",
    "",
    "- **Azure DevOps Services:** install StrideAI from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai). This release's `.vsix` is the same file.",
    `- **Azure DevOps Server 2020.1 and later:** download \`${name}\` below, open \`https://<server>/<virtual-directory>/_gallery/manage\` as a Project Collection Administrator, select **Upload extension**, then **Install**.`,
    `- **Check the download:** \`sha256sum -c ${name}.sha256\` (macOS: \`shasum -a 256 -c ${name}.sha256\`).`,
    "",
    "Release notes for every version are in [CHANGELOG.md](CHANGELOG.md).",
  ].join("\n");
}
const notesFile = path.join(outDir, "release-notes.md");
fs.writeFileSync(notesFile, notes);

const gh = (args) => spawnSync("gh", args, { cwd, stdio: "inherit" }).status;
const exists = spawnSync("gh", ["release", "view", tag], { cwd, stdio: "ignore" }).status === 0;
const status = exists
  ? gh(["release", "upload", tag, ...files, "--clobber"])
  : gh([
      "release",
      "create",
      tag,
      ...files,
      "--title",
      `${title} ${version}`,
      ...(main ? [] : ["--latest=false"]),
      "--notes-file",
      notesFile,
      "--target",
      process.env.GITHUB_SHA || "main",
    ]);
if (status !== 0) process.exit(status || 1);
console.log(`${exists ? "Updated" : "Created"} GitHub Release ${tag} with ${files.map((f) => path.basename(f)).join(" and ")}.`);
