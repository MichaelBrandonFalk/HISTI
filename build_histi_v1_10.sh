#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
node -e "require('${ROOT_DIR}/scripts/package_metadata.cjs').metadata()"
RELEASE="$(tr -d '\r\n' < "${ROOT_DIR}/VERSION")"
TOKEN="${RELEASE//./_}"
BUILD_DIR="${ROOT_DIR}/build/v${RELEASE}"
APP_DIR="${BUILD_DIR}/HISTI v${RELEASE}.app"
WEB_DIR="${BUILD_DIR}/HISTI V${TOKEN} Web"
SIGN_IDENTITY="${HISTI_SIGN_IDENTITY:--}"

if [[ -e "${BUILD_DIR}" ]]; then
  echo "Build directory already exists: ${BUILD_DIR}" >&2
  exit 1
fi

for asset in "HISTI.V${TOKEN}.macOS.zip" "HISTI.V${TOKEN}.web.zip"; do
  if [[ -e "${ROOT_DIR}/downloads/${asset}" ]]; then
    echo "Package already exists: ${asset}" >&2
    exit 1
  fi
done

mkdir -p "${APP_DIR}/Contents/MacOS" "${APP_DIR}/Contents/Resources/site/assets" \
  "${APP_DIR}/Contents/Resources/site/vendor" "${WEB_DIR}/vendor" \
  "${WEB_DIR}/assets" "${BUILD_DIR}/HISTI.iconset" "${BUILD_DIR}/module-cache" "${ROOT_DIR}/downloads"

for file in index.html styles.css app.js histi_core.js histi_resample.js zip_store.js site.webmanifest release_source.json README.md CHANGELOG.md VERSION vendor/pica.min.js vendor/pica.LICENSE; do
  cp -X "${ROOT_DIR}/${file}" "${APP_DIR}/Contents/Resources/site/${file}"
  cp -X "${ROOT_DIR}/${file}" "${WEB_DIR}/${file}"
done
cp -X "${ROOT_DIR}/assets/histi_icon.png" "${APP_DIR}/Contents/Resources/site/assets/"
cp -X "${ROOT_DIR}/assets/histi_icon.png" "${WEB_DIR}/assets/"
cp -X "${ROOT_DIR}/macos/Info.plist" "${APP_DIR}/Contents/Info.plist"

for size in 16 32 128 256 512; do
  sips -z "${size}" "${size}" "${ROOT_DIR}/assets/histi_icon.png" --out "${BUILD_DIR}/HISTI.iconset/icon_${size}x${size}.png" >/dev/null
  retina_size=$((size * 2))
  sips -z "${retina_size}" "${retina_size}" "${ROOT_DIR}/assets/histi_icon.png" --out "${BUILD_DIR}/HISTI.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "${BUILD_DIR}/HISTI.iconset" -o "${APP_DIR}/Contents/Resources/HISTI.icns"

for arch in arm64 x86_64; do
  xcrun swiftc -O -target "${arch}-apple-macos12.0" -module-cache-path "${BUILD_DIR}/module-cache" \
    -framework AppKit -framework WebKit "${ROOT_DIR}/macos/HISTIApp.swift" "${ROOT_DIR}/macos/main.swift" \
    -o "${BUILD_DIR}/HISTI-${arch}"
done
lipo -create "${BUILD_DIR}/HISTI-arm64" "${BUILD_DIR}/HISTI-x86_64" -output "${APP_DIR}/Contents/MacOS/HISTI"
node "${ROOT_DIR}/scripts/package_metadata.cjs" "${APP_DIR}"

if [[ "${SIGN_IDENTITY}" == "-" ]]; then
  codesign --force --sign - "${APP_DIR}"
else
  codesign --force --options runtime --timestamp --sign "${SIGN_IDENTITY}" "${APP_DIR}"
fi
codesign --verify --deep --strict "${APP_DIR}"

ditto -c -k --sequesterRsrc --keepParent "${APP_DIR}" "${ROOT_DIR}/downloads/HISTI.V${TOKEN}.macOS.zip"
if [[ -n "${HISTI_NOTARY_PROFILE:-}" ]]; then
  xcrun notarytool submit "${ROOT_DIR}/downloads/HISTI.V${TOKEN}.macOS.zip" --keychain-profile "${HISTI_NOTARY_PROFILE}" --wait
  xcrun stapler staple "${APP_DIR}"
  ditto -c -k --sequesterRsrc --keepParent "${APP_DIR}" "${ROOT_DIR}/downloads/HISTI.V${TOKEN}.macOS.zip"
fi
ditto -c -k --sequesterRsrc --keepParent "${WEB_DIR}" "${ROOT_DIR}/downloads/HISTI.V${TOKEN}.web.zip"

echo "Created ${ROOT_DIR}/downloads/HISTI.V${TOKEN}.macOS.zip"
echo "Created ${ROOT_DIR}/downloads/HISTI.V${TOKEN}.web.zip"
