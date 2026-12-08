const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { appId, packageId, normalizeVersion } = require("./sweet_suite.cjs");
const root = path.resolve(__dirname, "..");

function metadata() {
  const config = require(path.join(root, "package.json"));
  const version = normalizeVersion(config.version);
  assert.equal(version, config.version, "package.json is the canonical MAJOR.MINOR.PATCH source");
  assert.equal(config.build.appId, packageId);
  const branded = fs.readFileSync(path.join(root, "VERSION"), "utf8").trim();
  assert.equal(normalizeVersion(branded), version, "VERSION is a branded alias, not a second version source");
  return { appId, version };
}

// electron-builder hook: put the portable marker beside the installed executable.
module.exports = async function afterPack(context) {
  const data = metadata();
  fs.writeFileSync(path.join(context.appOutDir, "app-version.json"), JSON.stringify(data, null, 2) + "\n");
};
module.exports.metadata = metadata;

if (require.main === module) {
  const app = process.argv[2];
  assert.ok(app, "Pass the macOS .app path before signing");
  const data = metadata();
  const { execFileSync } = require("node:child_process");
  const plist = path.join(app, "Contents", "Info.plist");
  assert.equal(execFileSync("/usr/libexec/PlistBuddy", ["-c", "Print :CFBundleIdentifier", plist], { encoding: "utf8" }).trim(), packageId);
  for (const key of ["CFBundleShortVersionString", "CFBundleVersion"]) {
    execFileSync("/usr/libexec/PlistBuddy", ["-c", `Set :${key} ${data.version}`, plist]);
  }
  // MacOS is a code-only directory: a JSON resource there breaks strict code signing.
  fs.writeFileSync(path.join(app, "Contents", "Resources", "app-version.json"), JSON.stringify(data, null, 2) + "\n");
}
