#!/bin/sh
# 맥 연결 도우미 빌드 → dist/STARLAB-EV3-Bridge-mac.zip (arm64 + x86_64, 임시 서명)
# 필요한 것: Xcode Command Line Tools (swiftc · lipo · codesign · ditto)
set -e
W=$(cd "$(dirname "$0")" && pwd)
B="$W/build"; D="$W/dist"
rm -rf "$B"; mkdir -p "$B" "$D"
OVF=""
# Command Line Tools 가 고장 난 맥(module.modulemap 과 bridging.modulemap 이 같은 모듈을 둘 다 정의)
CLTI=/Library/Developer/CommandLineTools/usr/include/swift
if [ -f "$CLTI/module.modulemap" ] && [ -f "$CLTI/bridging.modulemap" ] && grep -q SwiftBridging "$CLTI/module.modulemap"; then
  : > "$B/empty.modulemap"
  printf '{ "version": 0, "case-sensitive": "false", "roots": [ { "name": "%s", "type": "directory", "contents": [ { "name": "module.modulemap", "type": "file", "external-contents": "%s" } ] } ] }\n' "$CLTI" "$B/empty.modulemap" > "$B/ov.yaml"
  OVF="-vfsoverlay $B/ov.yaml -Xcc -ivfsoverlay -Xcc $B/ov.yaml"
  for S in MacOSX14.5.sdk MacOSX14.sdk; do if [ -d "/Library/Developer/CommandLineTools/SDKs/$S" ]; then export SDKROOT="/Library/Developer/CommandLineTools/SDKs/$S"; break; fi; done
fi
PL="-Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker $W/Info.plist"
swiftc -O $OVF $PL -target arm64-apple-macos11 "$W/main.swift" -o "$B/ev3-bridge-arm64"
swiftc -O $OVF $PL -target x86_64-apple-macos11 "$W/main.swift" -o "$B/ev3-bridge-x86_64"
A="$B/STARLAB EV3 연결 도우미.app"
mkdir -p "$A/Contents/MacOS"
lipo -create "$B/ev3-bridge-arm64" "$B/ev3-bridge-x86_64" -output "$A/Contents/MacOS/ev3-bridge"
cp "$W/Info.plist" "$A/Contents/Info.plist"
codesign -s - -f --deep "$A"
rm -f "$D/STARLAB-EV3-Bridge-mac.zip"
(cd "$B" && ditto -c -k --keepParent "STARLAB EV3 연결 도우미.app" "$D/STARLAB-EV3-Bridge-mac.zip")
ls -la "$D/STARLAB-EV3-Bridge-mac.zip"
