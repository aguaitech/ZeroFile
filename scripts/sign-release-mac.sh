#!/bin/bash
# Run on a fresh hosted macOS runner, separate from npm and the build job.
set -euo pipefail
umask 077
: "${MAC_CERTIFICATE_BASE64:?Missing signing identity}"
: "${MAC_CERTIFICATE_PASSWORD:?Missing certificate password}"
: "${MAC_PROVISION_PROFILE_BASE64:?Missing Developer ID profile}"
: "${APPLE_TEAM_ID:?Missing team}"
app=dist/ZeroFile.app
contents="$app/Contents"
frameworks="$contents/Frameworks"
work=$(mktemp -d "${RUNNER_TEMP:?}/zerofile-sign.XXXXXX")
chain="$work/signing.keychain-db"
original=()
while IFS= read -r path; do
  [[ -z "$path" ]] || original+=("$path")
done < <(security list-keychains -d user | sed -E 's/^ *"//;s/"$//')
cleanup() {
  if (( ${#original[@]} )); then
    security list-keychains -d user -s "${original[@]}" || true
  fi
  security delete-keychain "$chain" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
[[ "$(plutil -extract CFBundleIdentifier raw "$contents/Info.plist")" == com.zerofile.desktop ]]
printf '%s' "$MAC_CERTIFICATE_BASE64" | base64 -D >"$work/identity.p12"
printf '%s' "$MAC_PROVISION_PROFILE_BASE64" | base64 -D >"$work/profile"
unset MAC_CERTIFICATE_BASE64 MAC_PROVISION_PROFILE_BASE64
password=$(openssl rand -hex 32)
echo "Prepare temporary signing keychain"
security create-keychain -p "$password" "$chain"
security set-keychain-settings -lut 3600 "$chain"
security unlock-keychain -p "$password" "$chain"
security list-keychains -d user -s "$chain" "${original[@]}"
echo "Import Developer ID identity"
security import "$work/identity.p12" -k "$chain" -f pkcs12 -P "$MAC_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
unset MAC_CERTIFICATE_PASSWORD
echo "Configure codesign access"
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$chain" >/dev/null
unset password
echo "Verify Developer ID identity and search list"
identity=$(security find-identity -v -p codesigning "$chain" | awk '/"Developer ID Application: / {print $2}')
[[ "$identity" =~ ^[A-F0-9]{40}$ ]] || { echo 'Expected one valid Developer ID Application identity'; exit 1; }
security find-identity -v -p codesigning | grep -F "$identity" >/dev/null
echo "Validate distribution profile"
python3 scripts/release-profile.py "$work/profile" "$APPLE_TEAM_ID" "$identity" "$work"
install -m 644 "$work/profile" "$contents/embedded.provisionprofile"
sign() {
  echo "Signing ${!#}"
  codesign --force --sign "$identity" --options runtime --timestamp "$@"
}
# Sign nested code first. Only V8 hosts need JIT permission.
for binary in "$contents"/Resources/app/build/{Neighbor,PromiseDrag}.node \
  "$frameworks"/*.framework/Versions/A/Libraries/*.dylib \
  "$frameworks"/Electron\ Framework.framework/Versions/A/Helpers/chrome_crashpad_handler \
  "$frameworks"/Squirrel.framework/Versions/A/Resources/ShipIt; do
  sign "$binary"
done
for framework in "$frameworks"/*.framework; do sign "$framework"; done
for helper in "$frameworks"/*.app; do
  case "$helper" in
    *" (GPU).app"|*" (Plugin).app") sign "$helper" ;;
    *) sign --entitlements "$work/jit.plist" "$helper" ;;
  esac
done
sign --entitlements "$work/app.plist" "$app"
codesign --verify --deep --strict --verbose=2 "$app"
details=$(codesign -dv --verbose=4 "$app" 2>&1)
grep -Fx "TeamIdentifier=$APPLE_TEAM_ID" <<<"$details"
grep '^Authority=Developer ID Application:' <<<"$details"
grep '^Timestamp=' <<<"$details"
