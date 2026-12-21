// Check the actual manifest-declared release trees, without opening local secret files.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = fs.realpathSync(path.resolve(process.argv[2] || "."));
// The separate licence listing (License Manager for Azure DevOps AI) ships from the same trees when its manifest is present.
// Hub icon names that Azure DevOps' own icon font draws (checked on dev.azure.com). A name outside its font, such as
// Trophy2, leaves the menu entry with a blank icon and no error, so new hub icons must be checked there and added here.
// Tag (the Tags page) is also in the icon subset azure-devops-ui ships, which only holds icons the host draws.
const DRAWN_HUB_ICONS = new Set(["Chat", "People", "TestPlan", "ViewDashboard", "Group", "Ribbon", "TriggerAuto", "Tag"]);
// Screenshots, not code, are most of the .vsix, and Azure DevOps Server has refused packages of about 25 MB. Shrunk
// screenshots (npm run images) take about 110 KB each; this budget fails the build when unshrunk ones pile up.
// Set on 2026-12-02 with 8.5 MB of images in the main listing.
const IMAGE_BUDGET = 10_000_000;
const manifests = ["vss-extension.json", "vss-extension-dev.json", "vss-extension-licences.json"].filter(
  (name, index) => index < 2 || fs.existsSync(path.join(root, name)),
);
for (const name of manifests) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
  // The Marketplace lists categories in its own fixed order (Azure Pipelines before Azure Boards) and files the listing
  // under the first one, whatever order the manifest uses. Leaving Azure Pipelines out keeps the listings under Azure Boards.
  const categories = Array.isArray(manifest.categories) ? manifest.categories : [];
  assert.ok(categories.includes("Azure Boards"), `${name} must list the Azure Boards category`);
  assert.ok(!categories.includes("Azure Pipelines"), `${name} would be filed under Azure Pipelines`);
  for (const hub of manifest.contributions || []) {
    const inMenu = hub.type === "ms.vss-web.hub" && (hub.targets || []).some((target) => target.startsWith("."));
    if (inMenu)
      assert.ok(
        DRAWN_HUB_ICONS.has(hub.properties?.iconName),
        `Menu icon Azure DevOps cannot draw: ${hub.id} uses ${hub.properties?.iconName}`,
      );
  }
  let imageBytes = 0;
  for (const entry of manifest.files) {
    assert.ok(/^(dist|taskdist|images)(\/|$)/.test(entry.path), `Unexpected packaged tree: ${entry.path}`);
    const bytes = inspect(path.resolve(root, entry.path));
    if (/^images(\/|$)/.test(entry.path)) imageBytes += bytes;
  }
  assert.ok(
    imageBytes <= IMAGE_BUDGET,
    `${name} packages ${(imageBytes / 1e6).toFixed(1)} MB of images, over the ${IMAGE_BUDGET / 1e6} MB budget. Run npm run images to shrink new screenshots.`,
  );
}
console.log("Release content contains only approved built assets; no source maps or credential filenames.");

function inspect(file) {
  const relative = path.relative(root, file);
  assert.ok(relative && !relative.startsWith("..") && !path.isAbsolute(relative), "Package path escapes the extension.");
  assert.ok(!fs.lstatSync(file).isSymbolicLink(), `Symlink cannot be packaged: ${relative}`);
  assert.equal(fs.realpathSync(file), file, `Symlinked package parent: ${relative}`);
  const name = path.basename(file);
  assert.ok(
    !/^\.env(?:\.|$)|^token\.txt$|\.map$|\.(?:pem|pfx|p12|key|ts|tsx)$/i.test(name),
    `Private/source file cannot be packaged: ${relative}`,
  );
  const stat = fs.statSync(file);
  if (!stat.isDirectory()) return stat.size;
  return fs.readdirSync(file).reduce((bytes, child) => bytes + inspect(path.join(file, child)), 0);
}
