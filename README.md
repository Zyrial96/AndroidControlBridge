# Android Control Bridge

Control an isolated Android 17 guest from a local MCP client. The bridge grants one task a time-limited lease. A local operator approves what that task can read, view or change.

**Source preview · 0.1.0-rc.1** · [Deutsch](GUIDE.de.md) · [Release notes](CHANGELOG.md)

## Verify the bridge

Use Node.js 24, npm and JDK 17 or newer. From the extracted source directory, run the following in a POSIX shell.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
javac --release 17 Verify.java
```

The preview version identifies the source package. The embedded MCP server identifies itself separately as `shared-android` 2.0.0.

These checks exercise both MCP transports, task ownership, approval expiry, socket loss, duplicate requests and local runtime helpers. They do not boot Android.

## Run a disposable device

1. Download the page, image and both **1080-4** files listed in the [manifest](wasmdroid/local/release.json) from [WasmDroid v0.0.1](https://github.com/Aditya1404Sal/wasmdroid/releases/tag/v0.0.1). Keep the original file names together outside the checkout. The runtime verifies size and SHA-256.
2. Install Chrome for Testing, Android SDK platform 36, Build Tools 36.0.0, OpenSSL and zip. Set `WASMDROID_RELEASE`, `CHROME_BIN` and `ANDROID_HOME` to the asset directory, browser executable and SDK directory. Reserve loopback port 8497 for the lab.
3. Start with an empty directory on a machine without private accounts in the browser or guest. Keep the browser sandbox enabled.

```sh
umask 077
export BRIDGE_DATA="$(mktemp -d)"
export BRIDGE_SOCKET="$BRIDGE_DATA/remote/phone.sock"
export BRIDGE_OFFLINE=1
probe/build.sh
node start.mjs --init-lab &
service=$!
# Wait for the control socket to report ready.
node bridge.mjs health
# Shut down the service created by this shell when finished.
kill -TERM "$service"
wait "$service"
```

For remote clients, configure a restricted SSH alias in `BRIDGE_SSH`. Use the same task name through acquire, renew and release. Give each input a stable request ID. Inspect the guest after an interrupted request before attempting another action. See the [German lab guide](GUIDE.de.md) for a complete rehearsal. The worker files are upstream runtime material. No cloud deployment is required.

## Security and contributions

Use a fresh guest and a dedicated OS user. Screenshots, notifications, browser state and saved guests can contain personal data. A lease does not isolate users on a shared device. Never give an agent arbitrary SSH access.

Read the [security policy](SECURITY.md) before connecting real data. See [contributing](CONTRIBUTING.md) for checks and review requirements.

## License

Original code is provided under the [MIT License](LICENSE). See [third-party notices](THIRD_PARTY.md) for separately licensed components.
