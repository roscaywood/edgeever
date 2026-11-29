#!/usr/bin/env bash
# Build the personal "EdgeEver Custom" app (project.custom.yml) and install it
# on an iPhone connected by USB. Needs full Xcode, XcodeGen and an Apple ID
# signed in to Xcode. See apps/ios/README-custom.md.
#
#   bash Scripts/build-custom-device.sh           # build + install
#   bash Scripts/build-custom-device.sh --teams   # show signing teams
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! xcodebuild -version >/dev/null 2>&1; then
  echo "Full Xcode is required (install it from the Mac App Store, open it once, then run:" >&2
  echo "  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer )" >&2
  exit 1
fi

if [[ "${1:-}" == "--teams" ]]; then
  security find-identity -v -p codesigning || true
  echo "Your Team ID is the 10-character code in parentheses (or Xcode → Settings → Accounts)."
  exit 0
fi

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "XcodeGen is required: brew install xcodegen" >&2
  exit 1
fi

LOCAL_SIGNING="Config/Custom/Signing.local.xcconfig"
if [[ ! -f "$LOCAL_SIGNING" ]] || ! grep -Eq '^EDGEEVER_CUSTOM_TEAM_ID *= *[A-Z0-9]{10}' "$LOCAL_SIGNING"; then
  echo "Set your Apple team and bundle ID first:" >&2
  echo "  cp Config/Custom/Signing.example.xcconfig $LOCAL_SIGNING   # then edit it" >&2
  exit 1
fi

echo "› Building the editor bundle"
bash Scripts/build-editor-bundle.sh

echo "› Generating EdgeEverCustom.xcodeproj"
xcodegen generate --spec project.custom.yml

DEVICE_ID="${DEVICE_ID:-$(xcrun devicectl list devices 2>/dev/null | awk '/iPhone/ && /(available|connected)/ { for (i = 1; i <= NF; i++) if ($i ~ /^[0-9A-F]{8}-[0-9A-F]{4}-/) { print $i; exit } }')}"
if [[ -z "$DEVICE_ID" ]]; then
  echo "No iPhone found. Connect it by USB, unlock it, tap Trust, and turn on" >&2
  echo "Settings › Privacy & Security › Developer Mode. Or set DEVICE_ID=<id>." >&2
  xcrun devicectl list devices || true
  exit 1
fi

echo "› Building for iPhone $DEVICE_ID"
xcodebuild \
  -project EdgeEverCustom.xcodeproj \
  -scheme EdgeEver \
  -configuration Release \
  -destination "id=$DEVICE_ID" \
  -derivedDataPath build/custom \
  -allowProvisioningUpdates \
  build

APP="build/custom/Build/Products/Release-iphoneos/EdgeEver.app"
echo "› Installing on the iPhone"
xcrun devicectl device install app --device "$DEVICE_ID" "$APP"
echo "Done. Open “EdgeEver Custom” on the iPhone (first time: Settings › General › VPN & Device Management › trust your Apple ID)."
