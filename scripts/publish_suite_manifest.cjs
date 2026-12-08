const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { validate } = require("./sweet_suite.cjs");

function merge(previous, records) {
  const byKey = new Map();
  const key = r => [r.os, r.arch, r.format, r.variant || ""].join("/");
  if (previous) for (const r of validate(previous).downloads) byKey.set(key(r), r);
  for (const record of records) {
    const old = byKey.get(key(record));
    if (old) {
      const before = old.version.split(".").map(Number);
      const after = record.version.split(".").map(Number);
      const difference = after.map((n, i) => n - before[i]).find(n => n !== 0) || 0;
      assert.ok(difference >= 0, "Refusing a platform version downgrade");
      if (!difference) assert.equal(record.sha256, old.sha256, "Published installer bytes changed without a version bump");
    }
    byKey.set(key(record), record);
  }
  return validate({ schemaVersion: 1, appId: "histi", name: "HISTI", downloads: [...byKey.values()].sort((a, b) => key(a).localeCompare(key(b))) });
}

async function main() {
  const dir = process.argv[2];
  assert.ok(dir, "Pass the downloaded audit reports directory");
  const reports = fs.readdirSync(dir, { recursive: true }).filter(f => path.basename(f) === "verified.json").map(f => JSON.parse(fs.readFileSync(path.join(dir, f))));
  assert.equal(reports.length, 3, "Require successful native audits for all three public platforms");
  assert.deepEqual(reports.map(r => r.record.os).sort(), ["linux", "macos", "windows"]);
  const target = "sweet-suite-release.json";
  const manifest = merge(fs.existsSync(target) ? JSON.parse(fs.readFileSync(target)) : null, reports.map(r => r.record));
  for (const record of manifest.downloads) {
    const response = await fetch(record.url, { method: "HEAD" });
    assert.equal(response.status, 200, `Public installer unavailable: ${record.url}`);
  }
  fs.writeFileSync(target, JSON.stringify(manifest, null, 2) + "\n");
  console.log(JSON.stringify(manifest, null, 2));
}
module.exports = { merge };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
