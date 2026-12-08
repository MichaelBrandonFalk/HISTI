const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { repository, packageId, normalizeVersion, windowsVersion, sha256, validate } = require("./sweet_suite.cjs");
const run = (exe, args) => execFileSync(exe, args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }).trim();
const shell = (code) => run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference='Stop'; ${code}`]);

async function main() {
  const os = { darwin: "macos", win32: "windows", linux: "linux" }[process.platform];
  assert.ok(os);
  const suffix = { macos: ".macOS.zip", windows: ".Windows.Setup.exe", linux: ".Linux.amd64.deb" }[os];
  let tag = process.argv[2];
  if (!tag) {
    const pages = JSON.parse(run("gh", ["api", "--paginate", "--slurp", `repos/${repository}/releases?per_page=100`]));
    const candidates = pages.flat().filter(r => !r.draft && !r.prerelease && r.assets.some(a => a.name.endsWith(suffix)));
    candidates.sort((a, b) => {
      const av = normalizeVersion(a.tag_name).split('.').map(Number);
      const bv = normalizeVersion(b.tag_name).split('.').map(Number);
      return bv.map((n, i) => n - av[i]).find(n => n !== 0) || 0;
    });
    assert.ok(candidates.length, `No public desktop build for ${os}`);
    tag = candidates[0].tag_name;
  }
  const version = normalizeVersion(tag);
  const release = JSON.parse(run("gh", ["api", `repos/${repository}/releases/tags/${tag}`]));
  assert.ok(!release.draft && !release.prerelease);
  const assets = release.assets.filter(a => a.name.endsWith(suffix));
  assert.equal(assets.length, 1);
  const asset = assets[0];
  const dir = path.resolve("dist", "suite-audit", os);
  fs.mkdirSync(dir, { recursive: true });
  // Public unauthenticated HTTPS request verifies the same direct URL Suite will consume.
  const response = await fetch(asset.browser_download_url);
  assert.equal(response.status, 200, `Public download unavailable: ${asset.browser_download_url}`);
  const file = path.join(dir, asset.name);
  const { pipeline } = require("node:stream/promises");
  const { Readable } = require("node:stream");
  await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(file));
  const hash = sha256(file);
  assert.equal(fs.statSync(file).size, asset.size);
  assert.equal(`sha256:${hash}`, asset.digest);
  const evidence = { tag, filename: asset.name, sha256: hash, sidecar: null };
  let arch;
  if (os === "macos") {
    run("ditto", ["-x", "-k", file, dir]);
    const apps = fs.readdirSync(dir).filter(f => f.endsWith(".app"));
    assert.equal(apps.length, 1);
    const app = path.join(dir, apps[0]);
    const plist = JSON.parse(run("plutil", ["-convert", "json", "-o", "-", path.join(app, "Contents/Info.plist")]));
    assert.equal(plist.CFBundleIdentifier, packageId);
    assert.equal(normalizeVersion(plist.CFBundleShortVersionString), version);
    const exe = path.join(app, "Contents/MacOS", plist.CFBundleExecutable);
    const arches = run("lipo", ["-archs", exe]).split(/\s+/).sort();
    assert.deepEqual(arches, ["arm64", "x86_64"]);
    run("codesign", ["--verify", "--deep", "--strict", app]);
    Object.assign(evidence, { bundle: apps[0], id: plist.CFBundleIdentifier, name: plist.CFBundleName, displayName: plist.CFBundleDisplayName, installedVersion: plist.CFBundleShortVersionString, architectures: arches });
    evidence.sidecar = path.join(app, "Contents/Resources/app-version.json");
    arch = "universal";
  } else if (os === "windows") {
    const installed = path.join(dir, "installed");
    const result = spawnSync(file, ["/S", `/D=${installed}`], { timeout: 180000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0);
    const exe = path.join(installed, "HISTI.exe");
    const quoted = exe.replace(/'/g, "''");
    const info = JSON.parse(shell(`$v=(Get-Item '${quoted}').VersionInfo; $r=@(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' | Where-Object { $_.DisplayName -like 'HISTI*' }); if($r.Count -ne 1){throw 'Expected one HISTI uninstall entry'}; @{productVersion=$v.ProductVersion; fileVersion=$v.FileVersion; displayName=$r[0].DisplayName; displayVersion=$r[0].DisplayVersion; uninstallKey=$r[0].PSChildName} | ConvertTo-Json -Compress`));
    assert.equal(normalizeVersion(info.displayVersion), version);
    assert.equal(windowsVersion(info.productVersion), version);
    assert.equal(info.uninstallKey, "e48fd504-f05f-5ca2-8682-a753ee598289");
    const binary = fs.readFileSync(exe);
    assert.equal(binary.readUInt16LE(binary.readUInt32LE(0x3c) + 4), 0x8664);
    Object.assign(evidence, info, { installedVersion: info.displayVersion, architectures: ["x64"] });
    evidence.sidecar = path.join(installed, "app-version.json");
    arch = "x64";
  } else {
    const name = run("dpkg-deb", ["-f", file, "Package"]);
    const installedVersion = run("dpkg-deb", ["-f", file, "Version"]);
    assert.equal(name, "histi");
    assert.equal(normalizeVersion(installedVersion.replace(/-\d+$/, "")), version);
    assert.equal(run("dpkg-deb", ["-f", file, "Architecture"]), "amd64");
    const extracted = path.join(dir, "extracted");
    run("dpkg-deb", ["-x", file, extracted]);
    const exe = path.join(extracted, "opt/HISTI/histi");
    const binary = fs.readFileSync(exe);
    assert.equal(binary.subarray(0, 4).toString("hex"), "7f454c46");
    assert.equal(binary.readUInt16LE(18), 62);
    const desktop = fs.readFileSync(path.join(extracted, "usr/share/applications/histi.desktop"), "utf8");
    const displayName = desktop.match(/^Name=(.+)$/m)?.[1];
    assert.ok(displayName && displayName.startsWith("HISTI"));
    Object.assign(evidence, { id: name, displayName, installedVersion, architectures: ["x64"], executable: "/opt/HISTI/histi" });
    evidence.sidecar = path.join(path.dirname(exe), "app-version.json");
    arch = "x64";
  }
  if (fs.existsSync(evidence.sidecar)) {
    assert.deepEqual(JSON.parse(fs.readFileSync(evidence.sidecar)), { appId: "histi", version });
    evidence.sidecar = { present: true, path: path.relative(dir, evidence.sidecar) };
  } else evidence.sidecar = { present: false };
  const record = { version, os, arch, format: { macos: "zip", windows: "exe", linux: "deb" }[os], url: asset.browser_download_url, sha256: hash };
  validate({ schemaVersion: 1, appId: "histi", name: "HISTI", downloads: [record] });
  fs.writeFileSync(path.join(dir, "verified.json"), JSON.stringify({ record, evidence }, null, 2) + "\n");
  console.log(JSON.stringify({ record, evidence }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
