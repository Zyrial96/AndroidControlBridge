# Android Control Bridge v0.1.0-rc.1

Control an isolated Android 17 guest from a local MCP client. The bridge grants one task a time-limited lease. A local operator approves what that task can read, view or change.

Includes the WasmDroid adapter, exclusive leases, explicit action grants and persistent replay protection. Requires matching client and server versions. Android images, Chrome, APKs and profiles are external.

### Try it

Follow the [installation and verification steps](README.md) from the extracted source. Check the SHA-256 digest against the release checksum file. This candidate has no automatic updater or hosted service.

### Before connecting real data

Use a fresh guest and a dedicated OS user. Screenshots, notifications, browser state and saved guests can contain personal data. A lease does not isolate users on a shared device. Never give an agent arbitrary SSH access.
