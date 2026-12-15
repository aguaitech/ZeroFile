# ZeroFile

**English** · [简体中文](docs/README.zh-Hans.md) · [繁體中文](docs/README.zh-Hant.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md) · [Deutsch](docs/README.de.md) · [Français](docs/README.fr.md) · [Español](docs/README.es.md) · [Português](docs/README.pt.md) · [Русский](docs/README.ru.md)

Browse drives and copy files or folders between computers on the same ZeroTier network. macOS and Windows include a desktop app and a command-line interface. Linux runs from the command line.

**Choose trusted peers carefully.** An allowed device can read every file your account can read and create files and folders wherever you have write access. Start with an allowlist. ZeroFile does not need to run as root or Administrator.

## Install

Install [ZeroTier One](https://www.zerotier.com/download/) on each computer, join the same network and confirm that both have addresses in the same IPv4 subnet. ZeroFile uses the first usable IPv4 address on each network. All four archives include a runtime.

| Platform | Archive in `dist/` | Start |
| --- | --- | --- |
| macOS, Apple silicon | `ZeroFile-macOS-arm64.zip` | Move `ZeroFile.app` into Applications and open it. |
| Windows x64 | `ZeroFile-Windows-x64.zip` | Extract the entire folder. Open `ZeroFile.exe` or run `.\zerofile.cmd` in PowerShell. |
| Linux x86-64, glibc | `ZeroFile-Linux-x64.tar.gz` | Extract and run `./zerofile` from the extracted directory. |
| Linux ARM64, glibc | `ZeroFile-Linux-arm64.tar.gz` | Use the same commands with `arm64` in place of `x64`. |

Linux requires no desktop or separate Node.js installation. Use `uname -m` to check the CPU. Choose `x64` for `x86_64` and `arm64` for `aarch64`.

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

The desktop app detects changes to your primary system language at startup, on focus and every five seconds. The CLI checks at launch. The languages linked above are supported. Regional variants use the corresponding language, with English as the fallback. For Linux CLI messages, `LC_ALL` takes precedence over `LC_MESSAGES` and then `LANG`.

## Startup and updates

Open **Settings** from the top-right controls or the tray menu. **Launch at login** and **Start silently** are independent and off by default. Turn on both to start sharing on sign-in without opening the window. Silent mode also applies to manual launches. Reopen from the menu bar or system tray. Keep the Windows folder in a permanent location before enabling login startup. If macOS requests approval, allow ZeroFile under Login Items.

The desktop app checks [GitHub Releases](https://github.com/aguaitech/ZeroFile/releases) at startup and every 12 hours by default. You can turn this off or check on demand. Newer stable archives for your OS and architecture are downloaded to the app’s update cache and verified using GitHub’s SHA-256 digest or the release’s `SHA256SUMS`. The tray menu and Settings show when the package is ready. **Show downloaded file** reveals the archive. Quit after transfers finish and install it manually. Developer ID releases include the profile for node verification. Install them without re-signing.

Run `./zerofile update --check` to check only, or `./zerofile update` to download and verify. The JSON response includes the downloaded path on success. The Linux cache is under `$XDG_CACHE_HOME/zerofile/updates` or `~/.cache/zerofile/updates`.

**Linux user services.** For optional background startup on systemd, place the extracted folder at `~/.local/opt/zerofile`. Configure a network and verify that `./zerofile serve` works as your user. Install the three files from the archive’s `systemd/` folder in `~/.config/systemd/user/`, then run `systemctl --user daemon-reload`. Enable the file service with `systemctl --user enable --now zerofile.service` and the optional update timer with `systemctl --user enable --now zerofile-update.timer`. Use `disable --now` to reverse either setting. These units run without privilege escalation. The timer only downloads archives.

## Share a computer

New networks start with sharing disabled. On each computer that should accept incoming requests, open **Permissions** or use the equivalent CLI commands below. Settings apply to incoming file operations on that computer.

- **Allowlist mode** denies access by default. Add each trusted 10-digit ZeroTier node ID with `allow`.
- **Blocklist mode** allows all members of that network except those marked `deny`. Use it only if you trust the entire network.
- **Off** overrides all device rules. Choosing `inherit` for a device restores the network default. A node on two networks can have different permissions on each.

Right-click a verified device in the sidebar and choose **Add to blocklist**, **Add to allowlist**, or **Network default**. This changes only that device’s incoming access to this computer on the network shown in the menu. An unverified announcement cannot grant file access.

On the host, replace the 16-digit network ID and the **other computer’s** 10-digit node ID with your values. Both IDs are hexadecimal. `serve` stays in the foreground until you press Ctrl+C. Skip it if the desktop app is already running, including in the background. A client that only initiates transfers needs no listener.

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

The macOS CLI is at `/Applications/ZeroFile.app/Contents/Resources/zerofile`. In the source tree use `./zerofile`. In Windows PowerShell replace `./zerofile` with `.\zerofile.cmd`.

## Transfer files

Click Name, Size or Modified in either pane to sort. Click again to reverse. Each pane remembers its order. Folders stay first. Size compares files only.

**Desktop.** Choose a device on the left or connect by its ZeroTier IP. The left pane shows this computer and the right pane shows the remote computer. Double-click a folder to open it or enter an absolute path. Use Drives to switch disks. On macOS look under `/Volumes` for external drives. The Hidden files button shows dotfiles.

Drag a row to the other pane or to a highlighted folder. Command/Ctrl and Shift select multiple items. Double-clicking a file copies it into the opposite pane. You can also drag between ZeroFile and Finder or File Explorer. Windows uses Windows PowerShell and WinForms to stage exports in `%TEMP%\ZeroFile-Drag`. Allow enough free space. Cache folders older than one day are removed at the next launch.

Closing the window keeps sharing and transfers running. Reopen from the macOS menu bar or Windows system tray. Choose **Quit ZeroFile** to stop sharing and interrupt active transfers.

**CLI.** On the client, replace the IP and paths below. The last argument to `get` or `put` is an existing destination directory. The source name is preserved. Remote paths must be absolute. A Windows remote path can be quoted as `'D:\Reports'`.

```sh
./zerofile peers --wait 3000
./zerofile probe 10.10.20.3
./zerofile roots 10.10.20.3
./zerofile ls 10.10.20.3 /home/alex
./zerofile ls 10.10.20.3 /home/alex --sort mtime --order desc
./zerofile stat 10.10.20.3 /home/alex/report.pdf
./zerofile get 10.10.20.3 /home/alex/report.pdf . --dry-run
./zerofile get 10.10.20.3 /home/alex/report.pdf . --node a1b2c3d4e5 --parallel 4 --progress
./zerofile put 10.10.20.3 ./README.md /home/alex --network 0123456789abcdef --conflict rename
```

For `ls`, choose `--sort name|size|mtime` and optionally `--order asc|desc`. Names default to ascending, sizes to largest first and modification times to newest first.

Use `probe` to confirm the peer and `--node` to pin the expected ID. Specify `--network` for overlapping subnets. `--dry-run` checks source and destination metadata without writing. It does not predict nested conflicts.

For `get` and `put`, use `--conflict skip|rename|overwrite|error` to choose one policy per command. Without a flag, an interactive terminal prompts on stderr. Enter `s`, `r`, or `o` for one item, or `sa`, `ra`, or `oa` for all remaining conflicts in a batch. Non-interactive calls default to `error` (EEXIST). The result includes `skipped`, `renamed`, and `overwritten`. Skipped files give exit code 2.

**Automation.** Run `schema` for the command list. stdout contains JSON with `{"ok":true,"result":...}` or `{"ok":false,"error":{"code":"...","message":"..."}}`. Exit codes are 0 for success, 1 for failure and 2 for a partial copy with `result.skipped`. `--progress` emits one JSON event per line on stderr. `bytes` includes reused bytes, reported separately as `reused`. Use codes such as `EACCES`, `EIDENTITY`, `EEXIST` and `ESTALE` instead of matching translated messages.

## Integrity and resume

Folders merge. Identical files are reused. When the contents differ, the desktop app offers **Skip**, **Rename** and **Overwrite**. Rename keeps both files by adding a number before the extension, e.g. `report (1).pdf`. The checkbox applies the choice only to remaining conflicts in this transfer, including subfolders. Overwrite requires a receiver running 0.1.9 or later. The receiver checks that the original has not changed before publishing the verified replacement. Files already completed remain in place. Links and special files are skipped. ACLs, extended attributes and resource forks are not copied.

Pause and retry on desktop, or repeat the same CLI command to resume. ZeroFile verifies partial blocks and retransmits missing or damaged ones. Clear a stale `.zerofile-*.part` in the destination only if you no longer need to resume. Clearing the transfer list leaves files untouched.

Small files up to 1 MiB use one write request. Larger files use 8 MiB blocks with SHA-256 checks and up to three additional retries per block. `--parallel` accepts 1–8, default 4. Completed files are published by hard link or exclusive copy where links are unavailable.

## Troubleshooting

- **ZeroTier not detected.** Run `zerotier-cli -j listnetworks` under the same account. For a custom install, set `ZEROFILE_ZT_CLI` to the absolute path of a trusted CLI or a wrapper that returns that command’s JSON. Restart ZeroFile after changing the environment.
- **Windows.** Check `Get-Service ZeroTierOneService` and `.\zerofile.cmd networks` in PowerShell. ZeroFile checks standard folders, `bin`, PATH, the registered service and active ZeroTier virtual adapters. For a renamed adapter it can use the network ID recorded by the driver. If the CLI is restricted, the adapter fallback may display the network ID in place of its name.
- **Linux.** The account must be able to obtain the network list. If necessary ask the administrator for a read-only wrapper restricted to `-j listnetworks`. Do not run the file server as root to work around CLI access. Leave `/proc/net/arp` readable or install `iproute2` for the `ip neigh` fallback.
- **No devices.** Start the desktop app or `serve` on the other computer and enable the same network. Try its ZeroTier IP directly. Allow TCP 43781 for file operations and UDP 43781 for discovery on that virtual subnet only. No public port forwarding is needed. Discovery uses multicast, plus directed subnet broadcast when explicitly enabled on a private network.
- **Unverified on macOS 27.** Device announcements may be visible even when the system withholds the neighbor table. File access and quick rule changes still require a verified node. Use a Developer ID release with Network Topology Observation. The v0.1.10 archive and local ad hoc builds lack this entitlement.
- **Access denied.** Check the remote computer’s incoming rules and file permissions. On macOS check Local Network access. Grant Full Disk Access only if you intend to share protected locations, then restart the app.

## Trust and configuration

The file server binds to enabled ZeroTier IPv4 addresses. Discovery can reveal the host name and node ID to network members. Peers are checked against the local interface, subnet and neighbor table using [ZeroTier’s MAC mapping](https://github.com/zerotier/ZeroTierOne/blob/dev/node/MAC.hpp). Verification failures deny access. Traffic protection relies on ZeroTier. ZeroFile adds no separate password or certificate. Avoid untrusted bridges, spoofable layer-2 networks and conflicting routes. IPv6-only networks, routed peers and nonstandard MAC mappings are unsupported. Authorized peers can deliberately replace writable files. ZeroFile has no remote delete or shell commands.

| Platform | Policy file |
| --- | --- |
| macOS | `~/Library/Application Support/ZeroFile/policy.json` |
| Windows | `%APPDATA%\ZeroFile\policy.json` |
| Linux | `$XDG_CONFIG_HOME/zerofile/policy.json` or `~/.config/zerofile/policy.json` |

## Build and test

Use Node.js 22.12 or later for development. The Linux CLI can run directly from source with `node src/cli.js` without npm dependencies. `npm run package:linux` uses curl and tar with xz support to fetch and verify official Node.js archives. It creates both Linux builds. For all platforms, build on macOS with Xcode Command Line Tools and ImageMagick. The local Mac build targets the build machine’s architecture, is ad hoc signed and is not notarized. Windows builds are unsigned.

```sh
npm ci
node node_modules/electron/install.js
npm run native
npm test
npm run test:i18n
npm run test:tray
npm run test:startup
npm run test:drag
npm run test:sort
npm start
npm run package
```

`scripts/linux-test.sh` tests the two CLI packages on an isolated Docker bridge with a simulated ZeroTier network listing. It uses `node:22` for ARM64 and `debian:bookworm-slim` for x64. The transfer, neighbor lookup, discovery and policy checks run against the packaged code. `scripts/cross-test.js` exercises macOS and Windows over loopback with Wine and simulated peer identity. See `dist/SHA256SUMS` for release checksums.

## Publishing a release

Commit the same stable version in `package.json` and `package-lock.json`, push the commit, then push its matching `vMAJOR.MINOR.PATCH` tag. The [release workflow](https://github.com/aguaitech/ZeroFile/actions/workflows/release.yml) tests and builds all four archives. A separate macOS job signs the app, submits it for Apple notarization, staples the ticket, and updates `SHA256SUMS`. Publishing requires successful validation of the final archives. Manual runs only build and verify the unsigned or ad hoc packages.

Restrict the GitHub `release` environment to tags matching `v*.*.*`. Only trusted maintainers should be able to create these tags. Set the following environment secrets before tagging a release.

- `MAC_CERTIFICATE_BASE64` and `MAC_CERTIFICATE_PASSWORD` hold a Base64-encoded encrypted Developer ID Application PKCS#12 identity and its password.
- `MAC_PROVISION_PROFILE_BASE64` holds the Base64-encoded Developer ID distribution profile for `com.zerofile.desktop`. It must match the certificate and include Network Topology Observation.
- `APPLE_TEAM_ID`, `APPLE_ID` and `APPLE_APP_SPECIFIC_PASSWORD` authenticate Apple notarization. Use an app-specific password. Keep private keys and credentials out of the repository and release assets.
