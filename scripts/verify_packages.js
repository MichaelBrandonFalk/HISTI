const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const files = require("../package.json").build.extraResources[0].filter;
const release = require("../release_source.json");
const branded = fs.readFileSync(path.join(root, "VERSION"), "utf8").trim();
const packages = [
  [release.download_package, `HISTI v${branded}.app/Contents/Resources/site`],
  [release.web_package, `HISTI V${branded.replaceAll('.', '_')} Web`],
];

for (const [name, prefix] of packages) {
  const archive = path.join(root, "downloads", name);
  execFileSync("unzip", ["-t", archive], { stdio: "pipe" });
  for (const file of files) {
    const packaged = execFileSync("unzip", ["-p", archive, `${prefix}/${file}`], { maxBuffer: 10 * 1024 * 1024 });
    assert.deepEqual(packaged, fs.readFileSync(path.join(root, file)), `${name}: ${file} differs from source`);
  }
  console.log(`${name}: all ${files.length} shared files match the hosted source byte-for-byte`);
}
