[![Voltgeist controller studio for Windows and Linux](assets/readme/signal.png)](https://voltgeist.app)

# Voltgeist

Tune sticks and triggers, remap buttons and save game profiles for EasySMX, GameSir and Xbox controllers. Free and open source for Windows and Linux.

[Download Voltgeist](https://voltgeist.app/#download) · [Controller lineup](https://voltgeist.app/#controllers) · [FAQ](https://faq.voltgeist.app/) · [Community Workshop](https://workshop.voltgeist.app/) · [Upgrade guide](UPGRADING.md)

[![Release asset downloads](https://img.shields.io/github/downloads/AmjadAAYD/voltgeist/total?style=flat-square&label=release%20downloads&color=6633ed)](https://github.com/AmjadAAYD/voltgeist/releases)

## Get started

1. Choose Windows or Linux in the [download chooser](https://voltgeist.app/#download). The release page lists checksums and package sizes. Historical builds still carry the X20CTL name.
2. Open Studio and connect your controller. To explore first, choose **Add Controller** and **Assign Offline**. See [installation and usage](README.plain.md).
3. Try the [stick response preview](https://voltgeist.app/#curves) or design a [160 × 80 screen animation](https://voltgeist.app/#display) for the EasySMX X20 Pro.
4. Browse [community setups](https://workshop.voltgeist.app/) or claim a handle in the desktop app to share your own.

## Behind the project

I’m Amjad AAYD, an independent data scientist and controller owner. Voltgeist started as a spare-time project, inspired by the people sharing their findings in r/EasySMX and r/GameSir. [Read the story and credits](https://voltgeist.app/#about).

If Voltgeist helps you, a star makes it easier for other players to find. You can also [support development on Ko-fi](https://ko-fi.com/x20ctl) or [shop EasySMX](https://www.easysmx.com/?ref=X20CTL). I may earn a commission on qualifying purchases through the EasySMX link.

<details>
<summary><strong>V0.028 Release Highlights &amp; Build Verification</strong></summary>

- **Always-On-Top Transparent 3D Controller &amp; Battery HUD Overlay:** Dedicated transparent desktop and in-game widget (`overlay.html`) with a frosted console glass pill bar, inline scale controls (`65%`-`150%`), saved per-game screen placement, Bottom Dock **HUD Overlay** toggle, and a zoomed-in real-time 3D rendering of your exact chosen controller and color edition.
- **Full Color Editions, Rear Paddles &amp; Official Brand Selector:** Smooth crossfade brand picker with an official-style Xbox Sphere emblem and complete front/rear color editions across EasySMX, GameSir (`G7 Pro 8K`, `G7 Pro`, `G7 SE`, `Cyclone 2`, `Tarantula Pro 8K`), and Xbox Series X|S (`Carbon Black`, `Robot White`, `Pulse Red`, `Shock Blue`, `Electric Volt`, `Velocity Green`, `Astral Purple`, `Elite Series 2` with 4 rear paddles `P1`-`P4`).
- **Community Profile, Live Badge Equip &amp; `#easysmx` Channel:** Pure-Rust NIST P-256 (`secp256r1`) ECDSA registration with SHA-256 proof-of-work so every new member appears live in Cloudflare D1 Members, plus a **My Profile &amp; Badges** modal for viewing owned badges, equipping/unequipping badges live, and chatting in `#easysmx` and `#gamesir`.
- **Multi-Source Game Metadata, Game-File Discovery &amp; Native Launching:** Scans games directly by game files and manifests across **LaunchBox GamesDB** (`100,000+` local sync), **Steam**, **SteamGridDB**, **TheGamesDB**, **IGDB**, and **EmuMovies**, launching titles natively via Win32 `ShellExecuteW` (with UAC, Riot, Roblox, Epic, and Steam support) and Linux `xdg-open`.
- **Upgraded Controller Battery Telemetry:** Accurate multi-endpoint GameSir HID (`0x12` + G7 Pro `0x10`/`0xA2`/`0xE0`), non-RGB-safe EasySMX KeyLinker (`0x1D`) and X10 KRLY (`0x31`) polling, Bluetooth SIG GATT Battery Service (`0x180F`/`0x2A19`), and native OS Bluetooth battery (`DEVPKEY_Bluetooth_Battery` on Windows, `/sys/class/power_supply` on Linux).
- **Verify &amp; Build From Source:** `cargo test --workspace` and `npm ci && npm run build` (`tsc && vite build`). Full source instructions in [`README.plain.md`](README.plain.md) and [`CHANGELOG.md`](CHANGELOG.md).

</details>

<p align="center"><sub>Like Voltgeist? Star the repo to help other EasySMX, GameSir &amp; Xbox owners find it · <a href="docs/FAQ.md">FAQ</a> · <a href="IF-YOUR-CONTROLLER-ISNT-WORKING.md">Troubleshooting</a> · <a href="https://x.com/AmjadCTL">Updates on X (@AmjadCTL)</a> · <a href="https://voltgeist.app">voltgeist.app</a> · <a href="https://github.com/AmjadAAYD/voltgeist/discussions">Discussions</a> · <a href="https://github.com/AmjadAAYD/voltgeist/tree/legacy/v0.027-dotnet">Legacy V0.027 (.NET)</a> · Plain text in <a href="README.plain.md">README.plain.md</a>.</sub></p>
