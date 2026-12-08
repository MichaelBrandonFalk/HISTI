# Sweet Suite Release Integration

App ID: `histi`. Catalog: <https://michaelbrandonfalk.github.io/HISTI/>.
Manifest: <https://michaelbrandonfalk.github.io/HISTI/sweet-suite-release.json>.

## Version Source

`package.json.version` is the canonical MAJOR.MINOR.PATCH version. Electron uses
it for executable ProductVersion, NSIS DisplayVersion, and DEB Version.
`VERSION`, UI labels and release tags may retain the two-component branding;
`scripts/package_metadata.cjs` checks that they normalize to the canonical version.
The Mac build stamps both plist version fields from that same source before signing.
There is no updater or dependency on Sweet Suite.

The unchanged V1.10 Mac bundle reports the accurate legacy version `1.10`, which
normalizes to `1.10.0` in the manifest. Do not rebuild or replace this published ZIP
just to add a patch component. Existing Windows/Linux packages already use
`1.10.0` (Windows executable ProductVersion uses Win32's four-part `1.10.0.0`).
Future Mac packages use all three components.

## Installed Identities

| Platform | Stable Identity | Current Name / Layout |
| --- | --- | --- |
| macOS | `com.michaelbrandonfalk.histi` | `HISTI v1.10.app`; executable `Contents/MacOS/HISTI` |
| Windows | appId `com.michaelbrandonfalk.histi`; NSIS key `e48fd504-f05f-5ca2-8682-a753ee598289` | `HISTI.exe`; uninstall display name `HISTI v1.10` |
| Linux | DEB Package `histi` | `/opt/HISTI/histi`; desktop display name `HISTI v1.10` |

Windows uninstall metadata is under
`Software\Microsoft\Windows\CurrentVersion\Uninstall\e48fd504-f05f-5ca2-8682-a753ee598289`
in HKCU for the normal per-user install (HKLM if an older all-users install exists).
Keep the appId and electron-builder's deterministic NSIS GUID unchanged.

Aliases to recognize: `HISTI`, `HISTI.app`, `HISTI v<version>.app`,
`HISTI v<version>` (Windows uninstall name, shortcuts and Linux desktop name),
and `Honey, I Shrunk the Images` (Mac display name). Tags v1.6 and v1.8 confirm
the same Mac identifier across the unversioned/versioned bundle names.
"Honey, I blew up the images" is a feature title, not a separate edition.

## Portable Metadata

The current public Mac ZIP contains a universal arm64/x86_64 `.app`, detectable
from its Info.plist. It has no `app-version.json`. The current Windows download is
an x64 NSIS installer, not a portable ZIP; Linux is an amd64 DEB, not an AppImage.
Use Windows registry/executable metadata and Linux dpkg metadata respectively.

Future builds ship `{ "appId": "histi", "version": "<canonical version>" }` at
`HISTI v<version>.app/Contents/Resources/app-version.json` on Mac,
`<install directory>/app-version.json` beside `HISTI.exe` on Windows, and
`/opt/HISTI/app-version.json` beside `histi` on Linux. The Electron `afterPack` hook
writes it before packaging/signing; the Mac build writes it before signing.
Mac resources cannot be placed beside the executable in `Contents/MacOS` without
breaking strict code signing, so its marker uses `Contents/Resources` instead.
This does not retroactively add files to published packages.

## Publication

The `Verify and publish Sweet Suite manifest` workflow follows successful
`Publish tested desktop release` runs. It can also audit an existing public tag
via workflow_dispatch. Run it from main with `publish=true` to publish its result;
the default manual run is verification-only.

Native macOS, Windows and Linux runners download the exact public assets without
authentication, compute their SHA-256, compare GitHub's asset digest, and inspect
package identities, versions and binary architectures. Windows silently installs
the actual NSIS package and checks the uninstall registry and ProductVersion;
Linux inspects/extracts the DEB; macOS checks the universal executable, Info.plist
and code signature. Audit reports are retained as workflow artifacts.

Only after all audits succeed does the workflow validate the manifest, check the
public HTTPS URLs again, and commit the JSON at the Pages root. It never uploads
or replaces installer assets. Existing platform records are retained across
independent releases, and version downgrades or changed hashes for the same
version are rejected. The offline web ZIP is explicitly rejected by validation.

For a new binary release, increment the canonical version and its branded aliases,
follow the existing build/test/publish process, and let the post-release audit
publish the manifest. Do not change tags or reuse an existing version for different
installer bytes. `npm test` includes manifest validation and portable-marker tests;
`scripts/verify_desktop.cjs` checks installed metadata and marker files in future CI builds.
