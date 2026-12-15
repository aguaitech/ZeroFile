#!/bin/sh
# Only for a local Mac development copy. Never modify the distributed zip.
set -eu
cd "$(dirname "$0")/.."
profileApp="${1:?Pass the Xcode-built ZeroFile.app with the local development profile}"
profile="$profileApp/Contents/embedded.provisionprofile"
test -f "$profile"
dest=build/ZeroFile.app
test -d dist/ZeroFile.app
mkdir -p build/local-sign
python3 - "$profile" <<'PYTHON'
import plistlib, subprocess, sys
from pathlib import Path
profile = plistlib.loads(subprocess.check_output(['security', 'cms', '-D', '-i', sys.argv[1]]))
ent = profile['Entitlements']
team = profile['TeamIdentifier'][0]
app_id = ent['com.apple.application-identifier']
capability = 'com.apple.developer.networking.topology-observation'
if not app_id.endswith('.com.zerofile.desktop') or ent.get(capability) is not True:
    raise SystemExit('Expected a ZeroFile development profile with Network Topology Observation')
Path('build/local-sign/entitlements.plist').write_bytes(plistlib.dumps({
    'com.apple.application-identifier':app_id,
    'com.apple.developer.team-identifier':team,
    capability:True
}))
PYTHON
test "$(plutil -extract CFBundleIdentifier raw "$profileApp/Contents/Info.plist")" = com.zerofile.desktop
identity="$(cat build/local-sign/identity.txt)"
if [ -e "$dest" ]; then mv "$dest" "build/previous-$(date +%s).app"; fi
ditto dist/ZeroFile.app "$dest"
module="$dest/Contents/Resources/app/build/Neighbor.node"
clang++ -std=c++17 -bundle -undefined dynamic_lookup -mmacosx-version-min=12.0 \
  -I "$(dirname "$(command -v node)")/../include/node" native/Neighbor.cc -o "$module"
codesign --force --sign "$identity" "$module"
cp "$profile" "$dest/Contents/embedded.provisionprofile"
touch "$dest/Contents/Resources/local-development-build"
codesign --force --sign "$identity" --entitlements build/local-sign/entitlements.plist "$dest"
codesign --verify --deep --strict "$dest"
