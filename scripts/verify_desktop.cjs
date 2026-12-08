const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const asar = require("@electron/asar");
const root = path.resolve(__dirname, "..");
const executable = process.argv[2];
assert.ok(executable, "Pass the installed or unpacked application executable");
const expectedMetadata = require("./package_metadata.cjs").metadata();
const marker = process.platform === "darwin" ? path.resolve(executable, "../../Resources/app-version.json") : path.join(path.dirname(executable), "app-version.json");
assert.deepEqual(JSON.parse(fs.readFileSync(marker)), expectedMetadata);
const { execFileSync } = require("node:child_process");
if (process.platform === "linux") {
  assert.equal(execFileSync("dpkg-query", ["-W", "-f=${Version}", "histi"], { encoding: "utf8" }).trim().replace(/-\d+$/, ""), expectedMetadata.version);
} else if (process.platform === "win32") {
  const script = `$ErrorActionPreference='Stop'; $v=(Get-Item '${executable.replace(/'/g, "''")}').VersionInfo; $r=Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\e48fd504-f05f-5ca2-8682-a753ee598289'; @{version=$v.ProductVersion; installed=$r.DisplayVersion; name=$r.DisplayName} | ConvertTo-Json -Compress`;
  const info = JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { encoding: "utf8" }));
  assert.equal(require("./sweet_suite.cjs").windowsVersion(info.version), expectedMetadata.version);
  assert.equal(info.installed, expectedMetadata.version);
  assert.equal(info.name, require("../package.json").build.nsis.uninstallDisplayName);
}
const resources = process.platform === "darwin"
  ? path.resolve(executable, "../../Resources") : path.join(path.dirname(executable), "resources");
const files = require("../package.json").build.extraResources[0].filter;
for (const file of files) {
  assert.deepEqual(fs.readFileSync(path.join(resources, "site", file)), fs.readFileSync(path.join(root, file)), `${file} differs from versioned source`);
}
for (const file of ["desktop/main.cjs", "desktop/preload.cjs", "desktop/policy.cjs"]) {
  assert.deepEqual(asar.extractFile(path.join(resources, "app.asar"), file), fs.readFileSync(path.join(root, file)), `${file} differs from wrapper source`);
}
console.log(`PASS: ${files.length} shared files and all desktop wrapper files match the versioned source`);
