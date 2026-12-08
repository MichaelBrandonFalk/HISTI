const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeVersion, windowsVersion, validate, sha256 } = require("../scripts/sweet_suite.cjs");
const { metadata } = require("../scripts/package_metadata.cjs");
const { merge } = require("../scripts/publish_suite_manifest.cjs");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const record = (os = "macos", version = "1.10.0") => ({ version, os, arch: os === "macos" ? "universal" : "x64", format: { macos: "zip", windows: "exe", linux: "deb" }[os], url: `https://github.com/MichaelBrandonFalk/HISTI/releases/download/v${version}/HISTI.V${version.replaceAll('.', '_')}.${{ macos: "macOS.zip", windows: "Windows.Setup.exe", linux: "Linux.amd64.deb" }[os]}`, sha256: "a".repeat(64) });
const manifest = r => ({ schemaVersion: 1, appId: "histi", name: "HISTI", downloads: r });

test("canonical package version and legacy release aliases agree", () => {
  assert.deepEqual(metadata(), { appId: "histi", version: require("../package.json").version });
  assert.equal(normalizeVersion("v1.10"), "1.10.0");
  assert.equal(windowsVersion("1.10.0.0"), "1.10.0");
  assert.throws(() => windowsVersion("1.10.0.1"));
  for (const value of ["0.0.0", "1.010.0", "1", "1.10.0-beta", "wat"]) assert.throws(() => normalizeVersion(value));
});
test("desktop manifest validates all three formats and independent versions", () => {
  validate(manifest([record(), record("windows", "1.9.0"), record("linux")]));
});
test("rejects web ZIP, untrusted URLs, bad checksum, version and duplicate records", () => {
  for (const patch of [
    { url: record().url.replace("macOS.zip", "web.zip") },
    { url: record().url.replace("https:", "http:") },
    { url: record().url + "?token=secret" },
    { url: record().url.replace("MichaelBrandonFalk", "other") },
    { version: "1.10" }, { sha256: "bad" }, { arch: "amd64" }, { format: "web" }, { variant: "upscale" },
  ]) assert.throws(() => validate(manifest([{ ...record(), ...patch }])));
  assert.throws(() => validate(manifest([record(), record()])));
});
test("platform merge preserves other platforms and prevents downgrade or replacement bytes", () => {
  const old = manifest([record(), record("windows")]);
  assert.equal(merge(old, [record("macos", "1.11.0")]).downloads.find(r => r.os === "windows").version, "1.10.0");
  assert.throws(() => merge(old, [record("macos", "1.9.0")]));
  assert.throws(() => merge(old, [{ ...record(), sha256: "b".repeat(64) }]));
  assert.equal(sha256(__filename).length, 64);
});
test("Electron hook writes canonical portable metadata beside the executable", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "histi-metadata-"));
  try {
    await require("../scripts/package_metadata.cjs")({ appOutDir: dir });
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "app-version.json"))), metadata());
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test("Mac version stamping preserves identity and puts JSON in the signed resources directory", { skip: process.platform !== "darwin" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "histi-mac-metadata-"));
  try {
    fs.mkdirSync(path.join(dir, "Contents/Resources"), { recursive: true });
    const plist = path.join(dir, "Contents/Info.plist");
    fs.copyFileSync(path.join(__dirname, "../macos/Info.plist"), plist);
    const { execFileSync } = require("node:child_process");
    execFileSync(process.execPath, [path.join(__dirname, "../scripts/package_metadata.cjs"), dir]);
    const info = JSON.parse(execFileSync("plutil", ["-convert", "json", "-o", "-", plist], { encoding: "utf8" }));
    assert.equal(info.CFBundleShortVersionString, metadata().version);
    assert.equal(info.CFBundleVersion, metadata().version);
    assert.equal(info.CFBundleIdentifier, "com.michaelbrandonfalk.histi");
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "Contents/Resources/app-version.json"))), metadata());
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
