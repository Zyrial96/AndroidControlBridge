#!/bin/sh
# Build the isolated QA activity with a disposable signing identity.
set -eu
umask 077
: "${ANDROID_HOME:?Set ANDROID_HOME and install platforms;android-36 and build-tools;36.0.0}"
: "${BRIDGE_DATA:?BRIDGE_DATA must point at an empty lab or its dedicated data folder}"
cd "$(dirname "$0")"
sdk="$ANDROID_HOME/platforms/android-36/android.jar"
tools="$ANDROID_HOME/build-tools/36.0.0"
if ! test -r "$sdk" || ! test -x "$tools/d8"; then
  echo 'Run sdkmanager "platforms;android-36" "build-tools;36.0.0"' >&2
  exit 1
fi
target="$BRIDGE_DATA/inbox/probe.apk"
mkdir -p "$BRIDGE_DATA/inbox"
if test -e "$target"; then echo 'Probe APK already exists. Use a new lab for another signer.' >&2; exit 1; fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/classes" "$work/dex"
javac --release 8 -cp "$sdk" -d "$work/classes" Probe.java
"$tools/d8" --min-api 29 --lib "$sdk" --output "$work/dex" "$work"/classes/local/shared/probe/*.class
"$tools/aapt2" link -I "$sdk" --manifest AndroidManifest.xml -o "$work/base.apk"
(cd "$work/dex" && zip -q "$work/base.apk" classes.dex)
"$tools/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
PASS=$(openssl rand -hex 20)
export PASS
keytool -genkeypair -noprompt -keystore "$work/probe.p12" -storepass:env PASS -alias probe -keyalg RSA -keysize 2048 -validity 10 -dname "CN=Isolated QA"
"$tools/apksigner" sign --ks "$work/probe.p12" --ks-pass env:PASS --out "$work/signed.apk" "$work/aligned.apk"
"$tools/apksigner" verify "$work/signed.apk"
cp -n "$work/signed.apk" "$target"
