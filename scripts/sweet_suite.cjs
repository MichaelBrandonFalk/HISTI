const assert = require("node:assert/strict");
const fs = require("node:fs");
const crypto = require("node:crypto");

const appId = "histi";
const packageId = "com.michaelbrandonfalk.histi";
const repository = "MichaelBrandonFalk/HISTI";
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function normalizeVersion(value) {
  const version = value.replace(/^[vV]/, "");
  const normalized = /^\d+\.\d+$/.test(version) ? `${version}.0` : version;
  assert.ok(semver.test(normalized) && normalized !== "0.0.0", `Invalid release version: ${value}`);
  return normalized;
}

function windowsVersion(value) {
  // Win32 fixed-file ProductVersion has four words; a zero revision is not an app release bump.
  return normalizeVersion(value.replace(/^(\d+\.\d+\.\d+)\.0$/, "$1"));
}

function validate(manifest) {
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.appId, appId);
  assert.equal(manifest.name, "HISTI");
  assert.ok(Array.isArray(manifest.downloads) && manifest.downloads.length > 0);
  const keys = new Set();
  for (const record of manifest.downloads) {
    assert.equal(record.version, normalizeVersion(record.version));
    assert.ok(["macos", "windows", "linux"].includes(record.os));
    assert.ok(["arm64", "x64", "universal"].includes(record.arch));
    assert.ok(/^[a-f0-9]{64}$/.test(record.sha256));
    const url = new URL(record.url);
    assert.equal(url.origin, "https://github.com");
    assert.equal(url.search + url.hash + url.username + url.password, "");
    const parts = url.pathname.split("/");
    assert.equal(parts.slice(1, 5).join("/"), `${repository}/releases/download`);
    assert.equal(parts.length, 7);
    assert.equal(normalizeVersion(parts[5]), record.version);
    const filename = decodeURIComponent(parts[6]);
    // Deliberately exclude the offline web ZIP, checksum files and source archives.
    const formats = { macos: ["macOS.zip", "zip"], windows: ["Windows.Setup.exe", "exe"], linux: ["Linux.amd64.deb", "deb"] };
    assert.ok(filename.startsWith("HISTI.V") && filename.endsWith(`.${formats[record.os][0]}`));
    assert.equal(record.format, formats[record.os][1]);
    assert.ok(!record.variant, "HISTI currently has one desktop edition");
    const key = [record.os, record.arch, record.format, record.variant || ""].join("/");
    assert.ok(!keys.has(key), `Duplicate download: ${key}`);
    keys.add(key);
  }
  return manifest;
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

module.exports = { appId, packageId, repository, normalizeVersion, windowsVersion, validate, sha256 };
