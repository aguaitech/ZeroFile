#!/bin/bash
set -euo pipefail
: "${APPLE_ID:?Missing notarization Apple ID}"
: "${APPLE_TEAM_ID:?Missing team}"
: "${APPLE_APP_SPECIFIC_PASSWORD:?Missing app-specific password}"
app=dist/ZeroFile.app
zip=dist/ZeroFile-macOS-arm64.zip
work=$(mktemp -d "${RUNNER_TEMP:?}/zerofile-notary.XXXXXX")
trap 'rm -rf "$work"' EXIT
ditto -c -k --norsrc --noextattr --keepParent "$app" "$work/submission.zip"
auth=(--apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD")
unset APPLE_APP_SPECIFIC_PASSWORD
xcrun notarytool submit "$work/submission.zip" "${auth[@]}" --wait --timeout 30m --output-format json > "$work/result.json"
if [[ "$(plutil -extract status raw "$work/result.json")" != Accepted ]]; then
  id=$(plutil -extract id raw "$work/result.json")
  xcrun notarytool log "$id" "${auth[@]}" || true
  exit 1
fi
unset auth
xcrun stapler staple "$app"
xcrun stapler validate "$app"
codesign --verify --deep --strict "$app"
spctl --assess --type execute --verbose=2 "$app"
ditto -c -k --norsrc --noextattr --keepParent "$app" "$work/final.zip"
mv "$work/final.zip" "$zip"
(cd dist && shasum -a 256 ZeroFile-macOS-arm64.zip ZeroFile-Windows-x64.zip ZeroFile-Linux-{arm64,x64}.tar.gz > SHA256SUMS)
