# Changelog

## [V0.028] - 2026-12-11

Full Rust + Tauri v2 + React 19 rewrite of Voltgeist uniting Windows and Linux on one lean native codebase. Introduces native GameSir HID support (`VID 0x3537`), a transparent always-on-top 3D Controller and Battery HUD Overlay with a frosted console glass pill bar and per-game saved placement, a multi-provider Game Metadata and Artwork Database engine (LaunchBox GamesDB, SteamGridDB, TheGamesDB, IGDB, EmuMovies) with direct game-file scanning and native Win32 `ShellExecuteW` launching, accurate cross-transport battery telemetry across GameSir, EasySMX, and Xbox controllers, full GameSir and Xbox colorway editions with rear paddles, live ECDSA P-256 Community profile registration and badge equipping, the Horizon Console-OS shell, global Guide-button daemon, Quick Tray Blade, Discord Rich Presence, Smart Diagnosis, Disconnect Watchdog, and Integrated-GPU Fast Mode. The legacy `.NET 10` codebase from `V0.027` remains archived on branch [`legacy/v0.027-dotnet`](https://github.com/AmjadAAYD/voltgeist/tree/legacy/v0.027-dotnet).

### Added

- **Always-On-Top Draggable Transparent 3D Controller & Battery HUD Overlay (`overlay.html`).**
  - Dedicated pre-declared transparent, frameless, taskbar-free overlay window (`overlay.html`) where ONLY the sleek macOS/console-style frosted pill bar has glass fill while the zoomed-in 3D controller floats cleanly over borderless games and the desktop with zero idle CPU/GPU overhead when hidden. Switchable between **3D Pad + Glass Bar**, **Glass Battery Bar**, and **3D Pad Only**.
  - **Per-Controller & Per-Colorway Front 3D Renderer (`Controller3DMini`):** Mirrors the exact active controller and chosen color edition (every EasySMX, GameSir, and Xbox variant) inside a zoomed 3D perspective stage with colorway-matched accent lighting, optional 3D chassis lean, translucent macOS-style hinged 3D analog triggers (`LT` / `RT`), depressing 3D bumpers (`LB` / `RB`), high-DPI 3D sculpted concave thumbsticks, glossy face button glow, directional D-pad tilt, and dual-source native XInput + Web Gamepad live input.
  - **Per-Game Saved Placements, Inline Scaling & Bottom Dock Switch:** Automatically detects the foreground game via `voltgeist-pcmode` and saves/restores an independent `(x, y)` screen position per game in `%LOCALAPPDATA%\Voltgeist\overlay-config.json` (or `$XDG_CONFIG_HOME/voltgeist/overlay-config.json` on Linux). Includes live opacity (`45%`-`100%`), smooth widget scaling (`65%`-`150%` via Settings or inline `-` / `+` buttons), live color variant pills in Settings, and an instant **HUD Overlay (ON / OFF)** toggle tile in the Bottom Controller Dock and System-Tray Quick Blade.
- **Multi-Source Game Metadata & Artwork Database Engine (`crates/voltgeist-protocol/src/gamedb.rs`).**
  - Expands game title recognition, genres, icons, clear logos, box covers, and hero wallpapers far beyond the built-in 800-game catalog across five external game databases plus Steam Storefront:
    - **LaunchBox GamesDB (`gamesdb.launchbox-app.com`):** One-click local sync streaming `Metadata.zip` (`Metadata.xml`) directly with zero DOM allocation into an O(1) indexed local JSON database (`100,000+` titles) paired with `images.launchbox-app.com` fanart, clear logos, icons, and box fronts (no API key required).
    - **SteamGridDB (`steamgriddb.com` API v2):** Optional API key lookup by Steam AppID or autocomplete search fetching heroes, grids, transparent logos, and icons.
    - **TheGamesDB (`thegamesdb.net` API v1):** Optional public API key lookup fetching fanart, clear logos, and front boxart via CDN base URLs.
    - **IGDB (`igdb.com` API v4):** Optional Twitch Client ID / Secret with cached OAuth2 client-credentials token exchange querying artworks, screenshots, and covers (`images.igdb.com` `t_1080p` / `t_cover_big`).
    - **EmuMovies (`emumovies.com`):** Local **EmuMovies Sync** media folder scanner (matching `Fanart`, `Background`, `Clear Logo`, `Box`, `Icon`, and `Snap` directories via `file:///` caching) plus optional `api3.emumovies.com` bearer search.
  - Integrated directly into automatic game enrichment, manual game matching, the expanded **Game Wallpaper Modal** (raised from 6 to 24 deduplicated slots per game with provider source badges and inline live database search), and **Settings -> Game Databases**.
- **Native GameSir Protocol & Hardware Suite (`VID 0x3537`, Vendor HID Usage Page `0xFFF0`).**
  - Full binary packet codecs (`crates/voltgeist-protocol/src/gamesir.rs`) and cross-platform HID transport (`crates/voltgeist-transport/src/gamesir_hid.rs`, Win32 `hid.dll` + Linux `/dev/hidraw*`) supporting **GameSir G7 Pro 8K**, **GameSir G7 Pro**, **GameSir Cyclone 2**, **GameSir Tarantula Pro 8K**, and **GameSir G7 SE**.
  - Onboard memory bank read/write sync (Banks 1-4 plus Bank 5 Shift Layer where supported) and portable `GAMESIR:` share-code import/export.
  - Hardware tuning controls: selectable polling rates up to **8000 Hz**, 10/11/12-bit stick resolution and Raw Mode toggle, 0.1% 16-bit stick/trigger deadzones and anti-deadzones, Shift Layer and 3-key button chords, **Tarantula Pro 8K** 9-extra-button matrix + motorized ABXY swap and NFC flags, **G7 Pro** impulse trigger force/sync flags, dual-block Aim & Tilt 6-axis gyro configuration, 3.5 mm headset audio routing, and per-game auto-switching profiles with playtime counters.
  - Per-model hardware lighting: **Cyclone 2** 4-zone keyframe animation editor (`Bank 0x20`, up to 8 frames, speed/brightness, Home/Profile LED swap) and **G7 Pro 8K** 4-quadrant circular Home Ring (HSB `0`-`359`) + charging dock LED mode, brightness, auto-on/off, and sleep timers.
  - **GameSir Precision Lab:** Live 36-sector radial circularity analyzer, hardware stick/trigger calibration command flow, and built-in Aim Drill.
  - **GameSir Eco Battery Saver:** Real hardware power profile stepping wireless polling down to `250 Hz`, enabling `5`-minute auto-sleep, zeroing LEDs and vibration motors, and automatically restoring saved parameters when disabled.
- **Native Multi-Layer Controller Battery Telemetry Engine.**
  - **Win32 PnP Bluetooth Battery Reader (`DEVPKEY_Bluetooth_Battery` via `cfgmgr32.dll`):** Zero-subprocess native `< 2 ms` Bluetooth battery query matching active EasySMX (`X20`, `X20 Pro`, `X15`, `X05 Pro`, `D10`, `X10`, `Dune`), GameSir Bluetooth, and Xbox Series / One Bluetooth controllers directly from Windows PnP properties, with Linux `/sys/class/power_supply` (`scope == "device"`) parity.
  - **Bluetooth SIG GATT Battery Service (`0x180F` / `0x2A19`):** Direct exact `0`-`100%` GATT battery reader integrated into both KeyLinker and X10 KRLY BLE sessions alongside dedicated non-lighting battery polls (`poll_keylinker_battery_fast` and `poll_x10_battery_fast`).
- **3-Brand Hardware Selector, Official Color Editions & Rear Paddles.**
  - Split controller onboarding into **EasySMX**, **GameSir**, and **Xbox / Generic** with an official-style Xbox Sphere emblem, silky preloaded crossfade brand wallpaper transitions, and honest XInput / Linux `evdev` detection so standard Xbox and third-party gamepads never misidentify as EasySMX hardware.
  - Added full front and rear transparent WebP editions across the lineup: **Xbox Series X|S** (`Carbon Black`, `Robot White`, `Pulse Red`, `Shock Blue`, `Electric Volt`, `Velocity Green`, `Astral Purple`, and `Elite Series 2` with 4 machined titanium rear paddles `P1`-`P4`), **GameSir G7 Pro 8K** (`Shadow Ember`, `Mech White`, `Cobalt Pro`), **GameSir G7 Pro** (`Shadow Ember`, `Obsidian Gold`, `Cobalt Blue`), **GameSir G7 SE** (`Pearl White`, `Obsidian Black`, `Violet`, `Cobalt Blue`, `Ember Orange`), **GameSir Cyclone 2** (`Shadow Black`, `Phantom White`), and **GameSir Tarantula Pro 8K** (`Cyber Orange`, `Stealth Black`), all with live colorway selection and 3D HUD overlay support.
- **Horizon Console-OS Shell, Pure-Black Wake Intro & Vivid Living Atmosphere.**
  - PlayStation-inspired default **Horizon** interface featuring a zero-flash pure-black (`#000000`) console wake sequence on every GPU (including integrated graphics), bottom controller dock with an instant **HUD Overlay** toggle tile, contextual **Mini-Guide** hints, and `Tab` / `Guide` **Control Center** overlay with 4 instant **Edge Memory Banks** (`Alt+1` through `Alt+4`).
  - **Living Atmosphere Engine:** 5 distinct atmospheric worlds (`Obsidian Vapor`, `Twilight Bokeh`, `Prism Caustics`, `Deep Nebula`, `Kinetic Aurora`) with GPU-composited living overlays visible smoothly on both dedicated and integrated GPUs even over game wallpapers, plus evolving cross-morph, fixed, or static modes and 100 ambient variants.
- **Community Profile, Real ECDSA P-256 Registration, Owned Badges & `#easysmx` Channel.**
  - Implemented native Rust ECDSA P-256 (`p256`) identity vaulting, SHA-256 proof-of-work registration (`POST /api/community/profile/register`), signed profile updates (`POST /api/community/profile/update`), and live badge catalog sync from Cloudflare D1 so every newly registered user appears immediately in the live Members roster.
  - Added the full **My Profile & Badges** modal showing owned badges with live **Equip / Unequip** controls, locked badge previews, karma/upload stats, and a dedicated `#easysmx` public channel alongside `#gamesir`.
- **Global Guide Button Daemon, Always-On-Top Quick Blade & Taskbar Battery Progress.**
  - Background **Guide Button Daemon** (`XInputGetStateEx` ordinal 100): hold `Home` (~750 ms) anywhere to toggle Fullscreen Horizon Console Mode, or press `Home + RB` (configurable to `Home + Start` or double-tap `Home`) to summon the **System-Tray Quick Blade** popover with full gamepad/keyboard navigation for memory banks, RGB, vibration, Eco, PC Mode, Mouse Mode, Haptics, Discord RPC, and 3D HUD Overlay lock/toggle.
  - **Windows `ITaskbarList3` Battery Progress Overlay:** Mirrors live battery percentage and charging/low-battery color state directly onto the Windows taskbar button and dynamic RGBA tray icon bar.
- **Floating Live Media Pod (Windows SMTC & Linux MPRIS).**
  - Detached Now Playing pod above the controller dock integrating Windows Global System Media Transport Controls (Spotify, browsers/YouTube, Apple Music, VLC, TIDAL) and Linux `playerctl` / MPRIS with live timeline extrapolation and transport controls.
- **Discord Rich Presence IPC.**
  - Native Windows Named Pipe and Linux XDG Unix Socket IPC (`discord-ipc-0..9`) reporting active controller model, transport, polling rate, battery level, and foreground game, with a privacy toggle (hide game title) and optional custom Discord Application ID.
- **Dashboard Context Menu, Daily Game Pick & In-App Video Player.**
  - Right-click **Console Context Menu** on game tiles (`Play`, `Play with a Profile`, `Change Wallpaper`, `Remove Game from Dashboard` with persistent hide list) and deterministic **Daily Game Pick**.
  - **Newsroom HTML5 Video Player** modal with timeline scrubbing, `0.5x`-`2x` playback speed, theater mode, and keyboard shortcuts.
- **Universal Integrated-GPU Fast Mode.**
  - Startup GPU/CPU tier detector identifying Intel UHD/HD/Iris, AMD Radeon/Vega integrated GPUs, software rasterizers, and low-core systems to automatically disable WebGL2 shaders, `backdrop-filter` blur passes, and multi-layer CSS compositing for zero-lag clicks and tab switches, with a manual override (`Auto`, `Fast (iGPU)`, `Balanced`, `Full Visuals`) under **Settings -> Appearance & Motion**.
- **Smart Diagnosis Wizard, Disconnect Watchdog & Controller Scan Tab.**
  - Consent-gated **Smart Diagnosis** wizard running read-only USB, HID, driver, and power probes to report concrete root causes.
  - Zero-idle-CPU **Disconnect Watchdog** recording USB port resets, wireless dropouts, Windows USB Selective Suspend / `powercfg` / `wevtutil` flags, and Linux `usbcore` autosuspend / `journalctl` events with one-click diagnostic report export.
  - **Settings -> Feedback & Support** combining in-app issue reporting with a guided **Controller Scan** (A-hold, trigger travel, stick bounds, rumble check, system audit) and model-specific firmware version notes.
- **Bluetooth-Safe ViGEmBus Setup & 1-Click HidHide / Bluetooth Repair.**
  - Optional SHA-256-verified WHQL **ViGEmBus 1.22.0** installer (strictly excludes HidHide) paired with a **1-click Bluetooth & HidHide Repair** action that removes active HidHide cloaking and orphan HIDClass/XboxComposite `UpperFilters` registry entries before restarting Windows `bthserv` or Linux BlueZ/udev.
- **Focus Mode, In-App FAQ, Handle Claim Prompt & Arabic (RTL) Support.**
  - Automatic and manual **Focus Mode** locking gamepad UI navigation while recording remaps, curves, macros, or key binds so pressing `B` never backs out unexpectedly.
  - Built-in **Settings -> FAQ** (open-source verification and SmartScreen transparency), first-launch **Claim Your Handle** modal with snooze/dismiss, separated EasySMX/GameSir Eco breakdown modal, and **Arabic (`العربية`, full RTL layout)** localization.

### Changed

- **Complete Rust + Tauri v2 + React 19 Rewrite & 76%-91% Smaller Binaries.**
  - Replaced the separate Windows `.NET 10` WPF, Linux Avalonia, and C++ `native-core` codebases with a unified 6-crate Rust workspace (`voltgeist-protocol`, `voltgeist-transport`, `voltgeist-pcmode`, `voltgeist-haptics`, `voltgeist-community`, `voltgeist-agent`) hosted by Tauri v2.
  - Cut build footprints drastically compared to `V0.027`: Windows portable `.exe` dropped from `214.53 MB` to `18.45 MB` (`-91.4%`), Linux `.AppImage` from `65.93 MB` to `15.76 MB` (`-76.1%`), and Linux setup tarball from `68.98 MB` to `12.79 MB` (`-81.5%`), alongside new Windows LZMA NSIS (`12.14 MB`), `.msi` (`13.28 MB`), and Linux `.deb` (`13.05 MB`) packages.
- **Unprivileged Launch & Windows 11 Task Manager `Apps` Grouping.**
  - Removed forced startup UAC elevation; Voltgeist runs as a standard desktop process and requests elevation only when explicitly invoking ViGEmBus setup or Bluetooth/HidHide repair.
  - Added native `WS_CAPTION` + `WM_NCCALCSIZE` window subclassing so the frameless window groups under **Apps** in Windows 11 Task Manager instead of Background Processes.
- **Native Rust Linux Hardware Parity.**
  - Replaced Avalonia and Python helper scripts with native Rust Linux backends: `/dev/hidraw*` (GameSir), `/sys/bus/usb` and `/sys/bus/hid` PnP enumeration, `/dev/input/js*` polling, `/dev/uinput` virtual gamepads, PipeWire/PulseAudio `parec` audio loopback, MPRIS media transport, XDG Discord IPC, native Steam/Lutris/Heroic game scanning, and `packaging/linux/install-linux.sh` with `99-voltgeist-controllers.rules`.
- **PC Mode Virtual Targets & Safer Hot-Swap Lifecycle.**
  - Updated virtual controller targets to `Xbox 360`, `DualSense` (Standard HID), and `XInput Standard`.
  - Eliminated spurious startup connect chimes and unintended PC Mode activation; removing a controller tears down PC Mode cleanly, and hardware hot-swaps reconcile slots without overwriting manual selections.
- **Community Filtering, Classic Theme Deprecation & Update Pipeline.**
  - Replaced per-game Community filter chips with **"Compatible with My Pad"** and updated EasySMX / GameSir / Microsoft non-affiliation notices.
  - Marked the legacy `V0.027` Classic (**Apex**) interface as deprecated (`Not Recommended`) in favor of **Horizon**.
  - Centered the Dashboard update banner while preserving the 3-digit `V0.017+` comparator and pre-release skip guard so `V0.027` clients stay on stable until `v0.028` ships.

### Fixed

- **Native Game Launching & Direct Game-File Discovery (`crates/voltgeist-protocol/src/games.rs`).**
  - Fixed dashboard **Play** buttons passing `game.id` instead of `launch_uri` and `install_dir`, and added backend resolution so launching by game ID, URI, or executable path always resolves the real target.
  - Replaced `cmd /C start` and raw `Command::new` spawns with native Win32 `ShellExecuteW` (handling UAC elevation for games like Genshin Impact, preserving `&` and `?` in Epic/Steam protocol URIs, passing `--launch-product=...` via `RiotClientServices.exe` for Riot Vanguard titles, and passing `--app` for Roblox Desktop Player) plus real Linux `xdg-open` and direct binary spawning.
  - Added direct game-engine file detection (`has_game_engine_signature`: Unity, Unreal `Content/Paks`, Steamworks, EOS, Godot, RPG Maker, Ren'Py, FMOD/Wwise/Bink/DLSS) so standalone, portable, and indie titles are discovered directly from their game files without picking up launchers or desktop utilities.
- **GameSir Battery Reporting (`0x12`, G7 Pro `0x10`/`0xA2`/`0xE0`, Dual-Endpoint HID & Wired Models).**
  - Fixed GameSir Report `0x12` byte `36` being mis-scaled (`<= 5` multiplied by 20) even though firmware already reports a direct `0`-`100` integer percentage (which previously turned `1%`-`5%` into `20%`-`100%`).
  - Added strict rejection of all-zero placeholder `0x12` frames emitted by silent secondary `0xFFF0` collections and idle wireless dongles, and updated `poll_gamesir_telemetry_fast` to enumerate and probe every `VID 0x3537` vendor HID interface (`usage_page >= 0xFF00`, prioritizing `0xFFF0`) with a fresh `0x0F 0xF2 0x00` heartbeat right before reading.
  - Added dedicated **GameSir G7 Pro** (`0x10` / `0xA2` / `0xE0`) battery & charging frame decoding (byte `32` bit `0` charging, byte `33` battery `0`-`100%`) and cached live telemetry frames arriving during firmware/profile HID transactions instead of discarding them.
  - Handled wired-only GameSir controllers (`G7 SE`, `Tarantula Pro 8K`) explicitly as `Wired` / `USB` instead of reporting missing battery, and tracked PID in cached GameSir telemetry so controller hot-swaps never carry over stale percentages.
- **EasySMX & Generic Controller Battery Reporting (KeyLinker BLE, X10 KRLY, XInput & OS Bluetooth).**
  - Decoupled EasySMX KeyLinker battery polling (`poll_keylinker_battery_fast`) from RGB lighting reads so non-RGB models (including `EasySMX X20`, `X15`, `X05 Pro`, `D10`, and `Dune`) no longer abort BLE sessions when lighting registers are absent.
  - Expanded KeyLinker `0x1D` read-only power queries (`[0x02, 0xDF, 0xAB]` + `0x1E` NormalMode) with `WriteType::WithoutResponse` fallback to all verified KeyLinker pads answering `0x91`, fixed bit-priority decoding in `parse_keylinker_power_payload` for both one-hot and cumulative masks (`0x80` -> 4 bars, `0x40` -> 3, `0x20` -> 2, else 1), and made X10 KRLY (`0x31`) and KeyLinker watchers independent instead of mutually exclusive.
  - Cached EasySMX X10 KRLY battery immediately upon `0x31` reply (with cached-peripheral zero-scan lookup and GATT `0x180F/0x2A19` fallback) so downstream timeouts never drop the battery reading.
  - Fixed Win32 `XInputGetBatteryInformation` fabricating `"Wireless"` + `15%` when `BATTERY_TYPE_UNKNOWN (0xFF)` or `DISCONNECTED (0x00)` was returned; only `BATTERY_TYPE_ALKALINE (2)` and `BATTERY_TYPE_NIMH (3)` now report XInput percentages, and 2.4 GHz dongles no longer falsely report `"Wired"`.
  - Fixed `slot_state_signature` IPC diffing, Windows Tray/Taskbar `charging` state propagation (previously hardcoded `false`), and wired/charging battery badges across the Tray Quick Blade, Bottom Controller Dock, Dashboard, Device Overview, and Controller Zone.

### Removed

- **Legacy `.NET 10` / WPF / Avalonia / C++ (`native-core`) Runtime & Startup UAC Manifest.** Archived permanently on `legacy/v0.027-dotnet`.
- **HidHide Automatic Installation & Kernel Cloaking Dependency.** Removed due to recurring Windows Bluetooth stack breakage.
- **5 Legacy Illustrated Themes.** Removed `Channel`, `Undertow`, `Alert`, `Slate`, and `Multiverse`.
- **1-on-1 Community Direct Messages (`DMs`) & Per-Game Community Filter Chips.** Replaced with public channels and `"Compatible with My Pad"`.
- **Legacy PC Mode & Utility Extras.** Removed DS4Windows (`.xml`) and Steam Input (`.vdf`) importers, legacy OBS Input Overlay (superseded by the native 3D Controller & Battery HUD Overlay), 8-slice Radial Shortcut Wheel, Tournament / Clean Mode, A/B Curve Blind Test, standalone Aim Trainer (Aim Drill lives in GameSir Precision Lab), and Portable `./data` USB-Stick Mode.
- **Legacy Linux Packaging Formats & Standalone Python Scan Kit.** Removed `.flatpak`, `linux-musl-x64.tar.gz`, `linux-check.zip`, and `tools/controller-scan-kit` (replaced by `.deb`, `.AppImage`, setup `.tar.gz`, and the built-in Controller Scan).
- **Legacy Space / Starfield README Assets.** Replaced by the PlayStation 5 Console-OS README layout.

## [V0.027] - 2026-11-28

This major release introduces the in-app **Community Browser & Workshop Hub**, category-specific visual **Inspect** previews, a Discord-style **Chat** tab with 1-on-1 DMs and live member roster, permanent 3-layer handle preservation, early-adopter `OG V0.026` and `Founding 100` badges, Supporter perks, full native EasySMX **D10 Direct USB & 6-axis Motion** support, full native EasySMX **X10 BLE** configuration, the full-screen **Analog Studio**, the read-only **Hardware Lab** and competitive PC Mode suite, instant zero-teardown tab switching, and the Windows 11 21H2 CET startup crash fix.

### Added

- **Community Browser & Workshop Hub.** Full in-app Community Hub across both Native Mode (`X20`, `X20 Pro`) and PC Mode (`X20 Pro`, `X20`, `X05 Pro`, `X10`, `X15`, `D10`, `Dune 8K`, `Generic XInput`) with strict per-device capability filtering and a read-only web showcase at `api.voltgeist.app`. Includes 27 achievement emblems (including time-limited mythic `OG V0.026` and first-100 `Founding 100` badges) with rarity filters and animated unlock toasts, **Watchers / Watching** scope filter, 1-click game tags, upvotes, install counters, **Works Great** hardware verification, Setup Requests, Owner Notes, Polls & Challenges, Alerts Bell drawer, Top-3 podium Leaderboard (`Karma`, `Most Installed`, `Most Watched`), and offline pause via **Tools -> Offline mode**.
- **Rich Visual Inspect & Compare Previews.** Clicking **Inspect** (or **Compare & 5s Live Test**) renders category-specific interactive breakdowns instead of plain summaries: **Screen Art** mounts the `160x80` PNG/GIF inside interactive **Black X20 Pro** and **White X20 Pro** hardware frames with a `2x` pixel-accurate view; **RGB Lighting** shows animated dual moving grip LED strips with mode and brightness readouts; **Analog Curves** plots the response curve, inner deadzone band, outer limit, control points, and stick deadzone ring; **Full Setups / Packs** break down all 4 stick and trigger channels, button remaps, vibration motors, and macro slots; and **Vibration** and **Macros** show motor envelopes and step timelines.
- **Discord-Style Chat Tab, 1-on-1 DMs & Live Claimed Roster.** 3-column **Chat** workspace featuring public channels (`#general`, `#setups-help`, `#screen-art`, `#announcements`), 1-on-1 Direct Messages, inline replies, emoji reactions, role-colored handles, pinned announcements, and a live right-hand **Online / Offline** claimed member roster. Clicking the top-bar online counter opens the member browser to inspect profiles or start a DM.
- **3-Layer Permanent Handle & Identity Vault.** Claimed handles and ECDSA P-256 keys (`X20-XXXX-XXXX` UIDs and `X20K1.` recovery keys) persist across `LocalAppData`, `Roaming\Voltgeist-Vault`, and `HKCU\Software\Voltgeist\IdentityVault`, and uninstallers preserve the vault so updating, uninstalling, or redownloading keeps your handle intact.
- **Supporter & Badge Perks.** Verified Owners and Supporters unlock animated `64x64` GIF avatars, instant catalog publishing with zero cooldown, extended chat messages with zero slowmode, and distinct role colors; earned achievement badges (`Legend Maker`, `Master Maker`, `Pro Contributor`, `OG Maker`) unlock shorter upload cooldowns, higher chat limits, and custom handle colors.
- **EasySMX D10 Direct USB & 6-Axis Motion Support (`D10 Motion`).** Built on the [Murphy605/PadLab](https://github.com/Murphy605/PadLab) (GPL-3.0) protocol: built-in WinUSB driver switching/recovery (`EP81`/`EP83`/`EP02` wired and `C0/5A` + `C0/5C` 2.4 GHz; note that 2.4 GHz wireless motion requires PadLab's modified receiver firmware, as Voltgeist itself does not flash firmware), native Buttons/Curves/Macros/Vibration editing, complementary 6-axis steering/aim/gyro-mouse fusion with trajectory gating, 18-45 Hz motor harmonic cancellation, mid-range boost, resting + 15-pose 3-axis ellipsoid calibration, direct `M1`/`M2` macro & keyboard/mouse routing, `M + D-Pad` quick slots with haptic confirmation pulses, stuck-rumble/disconnect watchdogs, and per-game auto-switching profiles.
- **Full Native EasySMX X10 Bluetooth LE Support (`X10 Native`).** Bidirectional KRLY BLE GATT configuration for Buttons, Curves (deadzones, outer limits, X/Y axis inversion), Macros (`0x3A` rear paddles, passthrough remapping, or explicit disable), Dual Motor intensity + live 500 ms pulse testing (`0x45`), Hardware Turbo (`0x37`), stick/trigger/self-calibration (`0x78` / `0x41`), factory reset (`0x05`), and post-write read-back verification (`0x77` / `0x50` / `0x79`).
- **Analog Studio & Native Hardware Curve Flags (`VGC1`).** Full-screen PS5-inspired **Analog Studio** with Fritsch-Carlson monotonic cubic splines, Curve Archetypes, Radial/Axial/Hybrid deadzones, anti-deadzones, gate morphing (`Circular <-> Square`), axis rotation, 4/8-way angle snapping, adaptive smoothing, trigger splines, snapback detector, native hardware curve flags, and `VGC1.` share codes.
- **Hardware Lab, Deep Telemetry & Competitive PC Mode Suite.** Read-only **Hardware Lab** (Raw HID byte sniffer & descriptors, 12-bucket packet timing jitter histogram, 10s resting noise floor zoom with 1-click deadzone apply, wired/2.4G/BT transport benchmarks, live `16x16` stick dwell heatmaps + APM stats, BLE RSSI chart, battery drain graph, and KeyLinker config diff snapshot explorer), plus D-Pad/Left Stick **SOCD Cleaning**, **Rapid-Trigger**, force-curve & **Dual-Stage** triggers, **Hold-to-Aim Sniper Curve**, **A/B Curve Blind Test**, **Aim Trainer**, **Tournament / Clean Mode** (`Ctrl+Alt+T`), **OBS Input Overlay** (`Ctrl+Alt+O`), 8-slice **Radial Shortcut Wheel** (`View + LB`), per-game auto-switching rules, `X20B1.` full share bundles, rolling 10-snapshot auto-backups, and collapsible **Controller Firmware & Hardware Quirk Guide**.

### Changed

- **Reworked Screen Tab (`160x80`, X20 Pro).** Pure `#000000` `160x80` hardware preview embedded in the X20 Pro frame with image, animated GIF, and offline **Animated Templates** (`Gamertag`, `Retro Grid`, `Acoustic Wave`, `Minimal Emblem`, `Starfield Warp`, `Plasma Ring`), brightness/contrast/rotation, `.bin` export, and **Browse Community** / **Share to Community** shortcuts.
- **Reworked Inline Curves Tab.** 3-zone workspace combining the 10-point response curve editor and deadzone controls with live Stick & Trigger Telemetry and quick tuning / **Go Advanced** Analog Studio entry.
- **Dashboard & Header Polish.** Added live **Community Pulse & Alerts** bar (online user count + unread notifications) and collapsible Eco mode breakdown details.
- **Cloudflare Workers + D1 Backend.** Migrated Community Workshop, Chat, presence, and feedback report routes to `api.voltgeist.app` with throttled minimized heartbeat sync.

### Fixed

- **Windows 11 21H2 (`Build 22000.194`) single-file CET startup crash (`0x80131506`, `#87`).** Disabled `/CETCOMPAT` in `Voltgeist.Product.csproj` so .NET 10 `singlefilehost` does not abort on unpatched 21H2 installs lacking `QueueUserAPC2`.
- **Instant Community & Studio Tab Switching.** Eliminated visual-tree teardown and synchronous UI-thread image decoding by keeping persistent cached panes and top navigation tabs, running parallel throttled network sync, decoding GIF frames off the UI thread with SHA-256 caching, pausing hidden animations, skipping collapsed UI skin passes, and caching top-bar layout keys.
- **Accurate Online Presence & Fixed Screen Art Catalog.** Deduplicated online presence heartbeats by hardware hash on `X20ADMIN` so desktop + web sessions do not inflate counts, and repaired head/face cropping and blob integrity for `Purple Night`, `Sasha`, and `Lucy`.
- **Identity & Stability Fixes.** Fixed custom save-path overwrite in `CommunityIdentity`, fixed Analog Studio return button and live pulse disconnect handling, and hardened Community/Eco modals.

The Windows release still requests administrator permission on launch for optional ViGEmBus and HidHide driver installation. Automated .NET/Python test suites, headless Community/Inspect UI renders, and Linux Studio builds passed; live controller hardware verification over BLE, WinUSB, and 2.4 GHz dongle remains recommended on physical pads.

## [V0.026] - 2026-11-25

This release introduces the offline Universal Haptics engine, a ground-up rework of the Vibration and RGB workspaces, a real Battery Saving (Eco) mode that locks power-drawing subsystems, DS4Windows and Steam Input profile imports, standalone Mouse Mode, an expanded offline game scanner, and faster macro workflows.

### Added

- **Universal Haptics Engine (Games, Racing, FPS, Cinema & Music).** Offline pure-C# audio-to-haptics classifier trained on multitrack studio stems (`MUSDB18`) and sound effects (`ESC-50` plus game SFX, `<0.2 ms` inference) fused with 50 Hz XInput controller polling (`A`, `B`, `X`, `Y`, `LB`, `RB`, `LT`, `RT`), foreground auto-detection across 115+ built-in games and media apps, automatic WASAPI audio-device hot-switch recovery, Right-Grip-first game physics with menu and dialogue suppression, loudness-calibrated Music Mode (`0.34` anchor) with a neural vocal gate, **Music Mode Sub-Presets** (`Chill`, `Vocals`, `Club`), **Comfort Tiers** (`Feather`, `Balanced`, `Full Punch`), and per-app Surface & Combat calibration (`0-150%`). Starts off every launch until enabled from the Vibration tab, system tray, or `Ctrl+Alt+H`.
- **Audio Reactive RGB & 4-motor Audio Haptics.** 1024-pt Mid-Side FFT audio engine powering 6 reactive RGB styles (including `Auto` vibe detection) and an 8-band frequency spectrum (`SUB` to `AIR` plus harmonic `VOCAL` tracking) mapped to individual grip and trigger roles.
- **Full Battery Saving (Eco) Mode.** Replaces the Dashboard `Changes` box with an **Enable battery saving mode?** hardware switch. Turning Eco mode on switches controller LEDs off via BLE (`ModeOff`, `0x00`), stops Universal Haptics and zeroes all grip/trigger motors, blocks PC Mode game rumble forwarding, stops audio FFT capture, pauses periodic BLE battery polling, and greys out and locks **Vibration**, **RGB**, and **Screen** with `"Eco mode must be turned off"` and a one-click turn-off action.
- **DS4Windows and Steam Input profile imports.** Import **DS4Windows (`.xml`)** and **Steam Input (`.vdf`)** layouts directly into PC Mode.
- **Macro quick presets and slot copy/paste.** Added one-click Quick presets (`Rapid Fire (RT)`, `Drop Shot`, `Auto Sprint`, `Jump Shot`) and Copy/Paste slot controls to the Macros toolbar.

### Changed

- **Vibration Studio squares layout & 3D Kinetic Acoustic Orb.** Rebuilt Vibration into a squares Bento layout (**Active Mode**, **Mood & Comfort**, **Quick Check**, and a full-width **Master Intensity** slider) with an expandable **Open Advanced** drawer for fine sliders, PC game rumble blending, per-app calibration, individual 4-motor tiles, 8 built-in signature waves + an 8-step x 4-motor sequencer, and 8-band audio roles. Replaced the waveform graphic with a live **3D Kinetic Acoustic Orb**, dual orbital rings, and four separated segmented VU meters that rest cleanly at `STANDBY 0%`.
- **RGB Studio single-scroll layout & 2-strip diffuser.** Merged `Color & Mode`, `Live Effects`, and expandable `Advanced` controls (`Presets & Auto`) into one scrollable left column paired with a compact X20 Pro controller preview on top and a synchronized **2-strip** optical LED diffuser (`Left LED Strip` & `Right LED Strip`) below it.
- **Cleaner top bar and Dashboard.** Removed the redundant top-bar `Battery 4/4` pill and the Dashboard status card scrollbar.
- **Expanded offline game scanner.** Scans all fixed drives and local launcher manifests strictly offline across Steam, Epic Games, Xbox / Game Pass, EA App, Ubisoft Connect, Battle.net, GOG, Riot, Heroic, and Lutris.

### Fixed

- **Mouse Mode works with PC Mode off.** Desktop and launcher Mouse Mode now runs directly even when PC Mode is switched off.
- **Idle Vibration preview stuck at 70%.** Fixed the preview animation and grip readouts moving at 70% while the controller was idle; all channels now rest cleanly at 0%.
- **Lingering tooltips after closing or minimizing.** Fixed floating hover popups remaining visible after hiding, minimizing, or closing the studio window.
- **Trigger haptics compatibility and setup.** Whitelisted WebView2 in HidHide so WebView2-backed audio/haptics views keep receiving trigger feedback, and added an in-app `M + BACK` 2.4G/USB trigger setup guide alongside direct Bluetooth 4-motor control.
- **Multi-theme contrast and layout parity.** Verified Dashboard, Vibration, RGB, Macros, and Eco lockout renders across shipped themes (`Default`, `Channel`, `Alert`, etc.), fixing light-theme active button text contrast on `Auto Hybrid`.

The Windows release still requests administrator permission on launch for optional ViGEmBus and HidHide driver installation. Automated .NET/Python test suites and multi-theme offscreen renders passed on Windows, and Linux Studio builds cleanly in Release; live controller hardware verification over BLE and 2.4 GHz dongle remains recommended on physical pads.

## [V0.025] - 2026-11-19

This release brings the redesigned RGB Studio, simultaneous 2.4 GHz dongle + BLE lighting and configuration support, offline Voltgeist upgrades, theme and motion polish, Linux Flatpak packaging, and critical Controller Check fixes for EasySMX X20 Pro owners.

### Added

- **Redesigned native RGB Studio.** Theme-aware Lighting Studio across all six themes (Default, Channel, Undertow, Alert, Slate, Multiverse) with an interactive 4-zone X20 Pro preview, custom effects (Rainbow, Wave, Pulse, Audio/Ambient, Battery lighting, and custom palettes), saved presets, Screen Ambient color sampling, and hardware-safe BLE transactions.
- **Dongle + simultaneous BLE lighting and configuration.** When gaming over the 2.4 GHz receiver (`413D:2131`), X20 Pro lighting effects and supported settings send over simultaneous unpaired BLE whenever PC Bluetooth is on (no Windows pairing required). Agent Check-up now reports this setup clearly.
- **Offline Voltgeist upgrades.** Adds Tab-autocomplete, `+ New chat` cancellation for in-flight requests, interactive RGB lighting cards and effects commands, and improved undo/replay and spelling/NLU handling while staying 100% offline with no downloaded chat model.
- **Linux Flatpak packaging and input ownership.** Adds Flatpak packaging/updater support and Linux input-ownership improvements, plus `413D:2131` receiver recognition in Linux Controller Check.

### Changed

- **Theme consistency and motion polish.** Replaces hardcoded WPF colors across Vibration, Screen, Stick Tools, and Management workbenches with active theme tokens, updates the Vibration visual and controller outlines, and restores smooth panel entrance motion.
- **Clearer Controller Check mismatch handling.** When Windows reports a different EasySMX model name than selected, Controller Check now shows `"Detected <other>, not <chosen>"` and offers `"Continue as <chosen>"` alongside `"Enter Studio as <other>"` and `"Cancel"`. Real BLE hardware writes still verify the pad's own identity before sending.
- **Updater and release maintenance.** Skips pre-releases in the updater, bumps `bleak` in `tools/controller-scan-kit` to 3.1.0, and updates release/CI actions (`download-artifact@v8`, `codeql-action@v4.39.3`, `signpath@v2`).

### Fixed

- **EasySMX X20 Pro misdetected as X20 on dongle / DInput (`0079:181C` / Steam `STK-7024X`) and `1D57:FA60`.** Removes the hardcoded `0079:181C` (`STK-7024X`) and retracted `1D57:FA60` (Xenta wireless mouse/keyboard receiver) rules that locked X20 Pro owners out of X20 Pro Studio (`M5`/`M6`, RGB, Screen). Shared `0079:181C` DInput devices now stay `Unconfirmed` with a hint to switch to XInput mode for full PC support, compact/hyphenated strings such as `EasySMX X20PRO` resolve to `X20 Pro` before `X20`, and `413D:2131` or an exact target match takes priority when multiple devices are connected.
- **Crash guards and UI layout fixes.** Adds error guards around `async void` handlers in `StudioScene`, `DashboardConsolePage`, and `ProductWindow`, fixes Agent header status clipping and Battery lighting spectrum layout clipping, and fixes `AgentPanel.Checkup` receiver transport detection (`"Receiver"`).

The Windows release still requests administrator permission when opened. RGB Studio layouts across all six themes, offline Agent features, and Controller Check identity rules were verified with automated tests and offscreen renders; live hardware behavior on the final packaged build (including X20 Pro DInput mode and simultaneous dongle + BLE writes) should still be verified on physical hardware.

## [V0.024] - 2026-11-10

### Added

- **Handheld Voltgeist.** The Agent uses the selected controller's body and finish around its screen. Its sidebar gives you access to Chat, Ideas, Setups, History, Live, Check-up and Look. The phrasebook and help search run on your PC without a downloaded chat model.
- **Controller check-up in the Agent.** Follow the steps to check stick drift and range, trigger travel and button input. The report shows what Voltgeist measured.
- **Save and undo supported X20 Pro edits from the Agent.** With PC Mode off, the Agent can offer to save supported remaps and curve settings to the controller. It reads back the settings after writing. Undo stops if the affected controller record has changed since the save.

### Changed

- **Vibration motor tiles.** Click a square to test that motor and use the blue slider beside it to set its strength. The full-width control tests the motors together. Trigger tiles appear on models with trigger rumble.
- **Battery display in PC Mode.** The battery indicator hides while PC Mode is on and returns with the latest reading when it is switched off.

### Fixed

- **PC Mode navigation.** Enabling PC Mode on the X20 Pro opens the appropriate Studio. The PC Mode button always opens its own Status tab, with the switch and controller type, instead of the section used last. Keyboard and Mouse stay together, secondary tabs move into More when space runs out, LB/RB step only through tabs on the strip, and switching pages no longer shifts RB, changes which tabs fit at the same window width, or flashes tabs that belong in More back onto the strip.
- **Mouse and theme navigation.** Idle Mouse settings allow normal tab navigation. Pointer testing retains input capture. Keyboard opens with the correct background in all five shipped themes.

The Windows release still requests administrator permission when opened. Agent controller writes and motor output in this release were verified with fixtures and offscreen checks. Physical output and write-back still need testing on hardware.

## [V0.023] - 2026-11-09

### Added

- **Read an X10's own settings.** On the X10, the Device tab has Read from controller. Over Bluetooth it reads the battery, firmware, trigger ranges, stick ranges and inversion, vibration, turbo and button mappings, and lists them under On the controller. It only reads: nothing on the X10 is changed. The protocol (KRLY) was decoded by Edgard in EasyGamepad, and Voltgeist's version is ported from his. He is credited in About and the README. It has not yet been tried on a real X10.
- **Game vibration up to 200%.** In PC mode, the Vibration tab boosts games' rumble to as much as 200%, so weak effects can be felt. Each grip motor has its own share of the game's rumble, a minimum lifts very faint effects so they still register, and a live Game vibration readout shows what the game asks for and what the controller gets.
- **A vibration zone for every motor.** Vibration shows one zone per motor, each with its own slider and test: left and right grip on every controller, plus left and right trigger on the X20 Pro and the Dune. Test all four (Test both grips on other controllers) buzzes them together, each at its own strength. Trigger rumble uses a small built-in WebView2 and turns on after one button press on the controller; if the WebView2 runtime is missing, the tab says so.
- **Vietnamese.** Tiếng Việt is in the language menu.
- **The agent understands messy typing.** Typos and slang are read before matching, and it knows 3,048 phrasings (501 more). "Put everything back to normal" resets every setting, and plain requests to remap, swap, set turbo or switch PC mode are applied at once. It runs offline, without a chat model.
- **X05 Pro in D-Input mode.** The Write scan recognises an X05 Pro in D-Input mode by the USB identity SalimKr reported, and offers a probe that sends the one command he reported, after a warning that says so, then records what changed. It shows the pad listens, not what the command means.

### Changed

- **Updates never take a pre-release.** The updater, on Windows and Linux, now skips pre-releases even when the running copy is itself a pre-release.
- **The Write scan talks to the pad itself.** The phone recording and KeyLinker log are gone. Choose your controller, read what will happen, then Identify (reads only: the pad says whether it answers like an X20, like an X20 Pro, differently, or not at all), Read-back (button, curve and macro records, saved to a file), a Write test that writes each record back exactly as read and reads it again (only after a visible "this sends a write" confirmation, and it puts a record back if it reads back different), and visual tests for the button map, curves, triggers, vibration and macros. The result is a zip that stays on this PC until you review it and press Send.
- **The Read scan is slower and clearer.** You must choose your controller (or type its name) before it starts, so every report says what it is. A five-second countdown comes before each step, each hold is five seconds, and the last three seconds say "Release in 3, 2, 1" with a pulse. The control being asked for lights up on a plain layout (triggers 0 to 100 on top, bumpers under them, left stick and D-pad on the left, the four buttons and right stick on the right, Back and Start in the middle). The four-step bar reads Choose your controller, Press A to find it, Follow the prompts, Results. The M1 to M6 paddle steps are gone: no tested pad reports them to Windows.
- **Connected over Bluetooth alone.** When a controller answers only over its Bluetooth configuration link, the Studio's status and the Device tab read Connected over Bluetooth instead of not connected.
- **The X20 Pro can use PC mode again.** With PC mode off, its buttons, curves, macros and vibration still save to the controller itself.
- **No pop-ups from the tray.** Voltgeist no longer shows Windows notification balloons.
- **Tooltips only while Voltgeist is in front.** They no longer open while another window is active, and any open one closes when you switch away.
- **Diagnostics finds your controller on any slot.** With only one real controller connected, Diagnostics uses it even when Windows puts it on another player slot, as an X20 Pro on Bluetooth can be. It still never takes another player's controller.
- **The Bluetooth manager stays.** It opens from Tools and the no-controller screen, as before; the Write scan's old Bluetooth check screen is gone.
- **Licences.** NOTICE now carries the Microsoft WebView2 SDK licence, and THIRD_PARTY.md lists every package the apps use.

### Fixed

- **An old Bluetooth reading no longer counts as connected.** A battery reading remembered from earlier kept a controller marked connected over Bluetooth and reset its own age when it was shown again. Only a fresh reading counts now.
- **X20 Pro PC mode setups above 100% open.** A setup saved with vibration above 100% failed to load. It loads now, and on the controller itself the value is held at 100%. The Studio's memory of the last session is held the same way.
- **Trigger rumble starts only when used.** Its WebView2 started at every launch; now it starts the first time a trigger is tested. The Vibration tab no longer keeps old handlers after it closes, and a grip-only controller never sends a trigger pulse.
- **An X10 read can't close Voltgeist.** An unexpected Bluetooth error during a read is shown as a message.

## [V0.022.1] - 2026-11-07

### Added

- **Controller to keyboard input.** PC mode has a new Keyboard tab that turns any controller button into a keyboard key or a mouse button. Your controller sits on top and a full keyboard below it: pick a button, then click the key it should press. Every key is there, from letters, numbers and F1 to F12 to the arrows, Print Screen and the whole number pad, plus mouse buttons M1 to M7. A key in use turns green and names the button that presses it, and every mapping is listed at the bottom with Remove. The key stays held while the button is held and is sent like a real keyboard's, so games that ignore simulated keys still see it. A mapped button no longer reaches the game as a controller button; Clear this button gives it back.
- **Several keys from one press.** Custom plays up to 64 keys in a row from a single button, each with its own hold time (20 to 1000 ms) and pause before the next (0 to 1000 ms). A warning on the page says some games treat this as a macro and may ban you for it.
- **A clearer Mouse page.** The controller sits beside a drawn mouse with M1 to M7, and nothing is folded away. A mapped mouse button lights green and says which controller button clicks it. The D-pad moves the pointer, and M6 and M7 tilt the wheel left and right, because Windows has only five real mouse buttons.
- **Mouse turbo.** A button can repeat its click or key 2 to 30 times a second while held, set per button.
- **Mouse mode works with PC mode on.** The Mouse tab stays next to Keyboard while PC mode runs, and switching the mouse on from the tab, the tray or its controller shortcut works as before.
- **Choosing a controller scans for it.** Voltgeist looks for the pad over USB, a 2.4 GHz receiver or Bluetooth, says what it found and how it is connected, then shows Enter Studio. A pad that names itself as another model is offered as that model instead, never as the one you picked.
- **The Studio remembers.** Go back into a controller, even after closing Voltgeist, and its buttons, curves, macros, vibration and last tab are as you left them, for each player and model. PC mode changes not yet applied come back with Apply still lit.
- **Pair and connect Bluetooth controllers from the app.** Scan, pair, connect and disconnect from Tools, the Bluetooth check and the no-controller screen. Re-pairing asks first and says the old pairing is removed.
- **Find nearby Bluetooth controllers by listening.** Voltgeist reads what controllers broadcast and, when asked, lists the services they offer. Nothing is sent to them, and only a pad whose identity checks out is shown as configurable.
- **Vibration strength in PC mode.** On the Dune, X05 Pro, X10, D10 and X15, the Vibration tab now sets how strongly games make the pad vibrate, from 0 to 100% of the game's own rumble. Press Apply to PC mode to save it; it is kept for each player and each game profile, and 100% leaves the rumble as the game sends it.
- **Setups for every PC mode controller.** The Dune, X05 Pro, X10, D10 and X15 can now save, open, rename, duplicate and export setups, as the X20 could. A setup holds the button remaps, stick and trigger curves, macros with the button that plays each one, and the vibration strength.
- **A PlayStation 4 virtual controller in PC mode.** Pick it instead of Xbox 360 for games that prefer a PlayStation pad. It takes effect the next time the virtual controller is created, and the choice is kept across restarts.

### Changed

- **Every controller card says what it can do.** In Choose a controller, on every theme, the Dune, X05 Pro, X10, D10 and X15 read Full PC Mode Configuration, and the X20 and X20 Pro read Full configuration. This replaces Preview, Input testing and Not available yet.
- **The X20 and X20 Pro keep their own settings.** Their Studio still saves buttons, curves, macros and vibration to the controller itself. The PC mode Studio is for every other EasySMX controller.
- **PC mode's tabs.** With PC mode on, Keyboard replaces Macros, Mouse sits beside it and Device is hidden. With PC mode off, Macros and Device are back and Mouse is last.
- **The Combos tab is gone.** Saved combos keep working and can be removed from the Keyboard tab.
- **A warning before PC mode switches on.** It appears every time, and says some games and anti-cheat systems may treat a virtual controller as cheating and could ban the account.

### Fixed

- **Every EasySMX controller can be set up in PC mode.** The Dune, X05 Pro, X10, D10 and X15 said "Remapping is not verified for this model yet" on Buttons, and "Switch PC mode on to use the Keyboard tab" on Keyboard, even with PC mode on. Buttons, Curves, Macros, Keyboard, Mouse, Vibration and Setups now open ready to edit for these controllers. If PC mode is off, the settings are still saved, and the status bar says to switch it on in the Status tab to use them in games.
- **Macro paddles are named in PC mode.** A rear paddle reads Rear paddle · Macro slot instead of Configuration role unverified. In Macros, pick the button that plays its sequence, since Windows sees the paddles as A, B, L3 or R3.
- **PC mode switches on after a Reset.** With every setting back to default, the switch looked on but nothing ran. It now says it is on and waiting, and starts by itself once a setting changes or PlayStation 4 is picked.
- **A pad on a wireless receiver is fully hidden in PC mode.** Voltgeist now hides the receiver's XInput device as well as its gamepad, so games no longer see the real pad next to the virtual one.

## [V0.021] - 2026-11-05

### Added

- **Themes are back, with five new looks.** Channel, Undertow, Alert, Slate and Multiverse sit beside Default in Tools > Themes. Each one keeps Default's layout and controls, and gives every page its own background, buttons, panels and colours: the Dashboard, Buttons, Curves, Macros, Vibration, PC mode, Device, Mouse, Setups, Tester, Diagnostics, Tools, Agent and the scans.

### Fixed

- **A pad is scanned once per session.** After a controller passes the check, going back to the Controller Zone and in again no longer asks for a new scan. It is remembered until Voltgeist is closed.
- **The Controller Zone shows a checked pad as Connected.** It said "Not connected" even while the pad was working.
- **Selected buttons stay readable in every theme.** Highlighted choices such as "L Stick" and "Default" on Curves no longer lose their label.

## [V0.020] - 2026-11-04

### Changed

- **Themes are paused.** Default is the only look for now. The Themes page in Tools says it is under maintenance and keeps the language choice. A saved theme from before opens as Default. The old theme intro films, logos and previews are gone.
- **The pad's battery refreshes every minute** while the window is open.
- **X20 Pro settings stay off the virtual pad.** PC mode no longer treats them as part of the virtual controller.
- **Curve edits are saved to the pad** on every theme, not only some.
- **The app connects straight to the last pad** before it scans.
- **A GIF of any size fits the X20 Pro screen.**

### Added

- **A note when settings may need Bluetooth mode.**
- **Pad checks that change nothing lasting:** a reversible custom-colour check, a curve write check and a read-only curve record check.
- **The RGB settings are read when the page opens.**

## [V0.019] - 2026-11-03

### Added

- **Check over Bluetooth, no phone.** The Write scan's first screen can now ask an X20 or X20 Pro what it is, its firmware and which settings it exposes, over Bluetooth. Three read-only questions: nothing is written and no mode is entered. The phone recording is still there for anything the check can't answer.
- **Write test: vibration.** After the check, an X20 (firmware 1.23) or X20 Pro (firmware 1.44) in its recorded mode can run one write test: both motors to a value you pick, read back, then put back and read back again. It needs a tick before it runs, and any other controller or firmware is refused before anything is sent.
- **Artwork for the X20 Pro screen.** Preview a wallpaper or GIF, edit its crop and colors, save a project or binary, and try uploads in Simulate. A first-run check guides the owner through an explicit COM port, flash identity, dry run, test image and restore. Physical sends stay off until the owner enables them.
- **One-click update.** The top-bar notice reads "Update to version V0.019" (the newest release). Clicking it asks first, inside Voltgeist (Yes or No; Esc or B means No). Yes downloads the new exe from GitHub's latest release with a progress screen and a Cancel button, checks its size and checksum, installs it and restarts by itself. If anything fails, or this copy runs from a folder, Voltgeist says why in its own window and your current version is untouched; it never sends you to a web page. After the restart, a What's new screen shows that version's notes once, with OK or Never remind me again.
- **Interface sounds.** Switching tabs, clicking, choosing a controller, going back and typing each make a quiet, soft sound, and each kind has several variants so repeating an action does not repeat the sound. Hover is silent. The sounds follow the Sound switch and stay off in the background. Every theme uses the same sounds.
- **EasySMX X20 Pro in the command line and library.** The X20 Pro (firmware 1.44) is recognised, its 2.4 GHz receiver is identified, and its six macro slots (M1 to M6) are read and saved. Settings are changed over Bluetooth only, each one read back and restored in the logs: remaps, stick and trigger curves, vibration, idle timeout, macros and turbo. Calibrate and factory reset stay locked. (added by [Monratis](https://github.com/Monratis), tested on an X20 Pro)
- **Each Tools card tells its own little story** on its own while the page is open: the wrench fixing, feedback travelling to its inbox, pause turning into play, a link between phone and controller, a beating heart, and the star shining and filling. They are bolder and in colour, they spring as they move. They stop when you leave the page, and stay still with reduced motion.
- **A Controller check-up page in the agent.** The controller icon on the rail opens a page of common problems (a stick drifts, a button doesn't register, it won't connect and more), plus the Read scan, the Write scan and "Describe it yourself". Picking a problem gets a recommendation in the chat, and it can open Feedback with your issue filled in once you say yes.

### Changed

- **A new sound for the opening film.** The old one was loud, went silent before the strike and had a harsh high note. The new one is strings in E that build with the animation and a low piano chord on the strike, much quieter (-19 instead of -16 LUFS). The picture is unchanged.
- **The agent is steadier.** Browsing the topic pills no longer makes it talk, dragging it is lighter and the eyes wobble as it moves, and its lights and eyes share one colour: green when ready, purple when thinking, blue when it answers, red when unsure.
- **The agent's controller has the Voltgeist mark** on both sides, printed into the metal in pale silver, and the bumpers follow the controller's own outline, lit in silver instead of blue.
- **The agent's buttons each do their own thing.** LB undoes the agent's last change, RB puts the agent away, and the bulb on the rail opens the ideas. The gear that opened the same settings page as the sliders is gone.
- **A new outline for the selected game.** The white box is gone. The chosen game's cover now has a slim blue frame with a thin dark line inside it and a soft glow that fades in, and hovering a cover shows a faint version of it.
- **Controller cards glide together.** The picture and the card move as one when you swap the big card, even if you swap again halfway.

### Fixed

- **The mouse and the controller work together.** Using the mouse while a controller is connected no longer steals focus or stops the controller from navigating. (fixed by [Monratis](https://github.com/Monratis))

## [V0.018] - 2026-10-20

Tagged `v0.018`. Everything in V0.017.1 is included.

### Added

- **Save your settings as a setup.**
  - Say "save this as Rocket League" to keep the current settings under that name.
  - "load Rocket League" brings them back, and it can be undone like any other change.
  - "my setups" lists them; "delete the Rocket League setup" removes one.
  - The agent settings page has a Load button for each setup.
  - Setups are saved in `agent-setups.json`, next to the PC mode settings.
- **Undo goes further back than the last change.**
  - "undo" takes back the last change.
  - "undo everything" goes back to before the first change.
  - The agent settings page lists every change made since Voltgeist opened, newest first. Each one can be taken back to how things were before it.
  - An answer whose change was undone says "Undone".
- **Try a new curve with your real stick.** When an answer changes a stick curve, a dot on the Current and Proposed cards follows your stick. It shows what the game gets before and after the change.

### Changed

- **The opening no longer lurches, and its strike hits harder.** About two seconds in, while the outline was being drawn, the camera swung down and back up in a fraction of a second. It now zooms out gradually while the bird draws, so the whole route stays in view. The strike's impact frame has bolder speed lines. The sound and the logo's flight to the header are unchanged.
- **Voltgeist opens faster.**
  - The intro film starts loading the moment Voltgeist starts, so it plays as soon as the window appears instead of up to a second later.
  - After an update installs itself, the new version unpacks in the background, so its first open is about 2 s quicker.
  - The tray icon is set up just after the window appears, not before.
- **Voltgeist has a new look.** The agent is now a large handheld-style controller, with its screen filling the middle. The drawn controls work:
  - LB opens the ideas.
  - RB opens the settings.
  - The D-pad scrolls the conversation and steps through the ideas.
  - A sends, B puts the agent away, X starts a new conversation and Y searches the ideas.
  - FRONT / BACK on the bar under the screen puts the agent away and shows the back of your controller, where its paddles are.

  The sticks are its eyes.
- **A clearer agent screen.**
  - A rail on the left leads to the conversation, the ideas, another controller, the settings as they are now and PC mode.
  - Topic pills sit across the top: Aim & sticks, Triggers, Buttons and PC mode.
  - The chat bar along the bottom has a round send button.
- **Answers that change a stick show it.** The answer has a headline with your words under it. Current and Proposed curve cards come next, then one line on why, then Undo.
- **The Write scan gives a verdict.** Results now open with what was learned and how sure the scan is: High, Medium or Low confidence, or Nothing learned. Each point the verdict rests on is listed, along with what to do differently. For example:
  - The app changed the setting and changed it back.
  - The byte holds the values you typed.
  - The writes came on the steps where you made the change.

  A button goes straight back to the step that fixes it.
- **The Write scan checks the recording itself.**
  - A Filtered Android log is named as such, with the exact setting to change. Before, it only said "no KeyLinker frames".
  - Android logs now carry the phone's clock, so a log from another time is caught on Android too, as it already was on iPhone. Each change is labelled with the step you were on, even when the phone logs local time.
  - A bug report's earlier and filtered logs are read too.

### Fixed

- **A Write scan report is never bigger than VoltgeistADMIN can take.** The report site refuses anything over 4.5 MB, so the limit is now 4 MB, down from 8.

- **Sending from the ideas returns to the conversation**, so you see the answer.
- **When the agent can't do something, it says why in plain words.** For example: "Left stick dead zone: 0 to 40 only; 260 is outside." Before, it showed internal names.

### Linux

- **The Linux app opens with the Windows film, sound included.** Then the logo flies onto the header while the Controller Zone grows in around it, as on Windows. Esc, a click or any key skips it; M mutes it, and the choice is remembered.
- **The Linux app moves like the Windows one.**
  - Screens grow or shrink in as they change.
  - A player's card glides into the big spot.
  - Studio tabs slide in from their side, and the underline glides after them.
  - Buttons press in and spring back.
- **A bigger curve graph on Linux.** It spans the card, the stick buttons sit beside the stick's name, and the presets stand beside the graph.
- **Buttons and Curves fill the window on Linux**, and scroll when it is too short.
- **Every Studio tab shows on a narrow Linux window**, and notices wrap instead of being cut off.
- **Choosing a controller on Linux opens at once after the first time.**

### Not tested yet

- The Linux opening, motion and layout on a Linux desktop. They were checked by drawing every screen and clicking through them without a display, on Windows. The Flatpak has no sound permission, so its opening is silent.
- The faster start, timed with Voltgeist on screen.

## [V0.017.1] - 2026-10-19

Tagged `v0.017.1`. Everything in V0.017 is included.

### Changed

- **The setup is a small download.** `Voltgeist-<version>-windows-x64-setup.exe` is now a small downloader (about 0.3 MB) instead of a copy of the whole app. The controller artwork inside the exe is recompressed without any change to the pictures, which takes about 13 MB off the download. It fetches the release exe, checks it against the release's `SHA256SUMS.txt`, runs the install wizard from it and removes the download afterwards. If the checksum is missing or wrong, nothing is run. The plain exe is still the no-install download.

## [V0.017] - 2026-10-19

Tagged `v0.017`. Everything in [V0.016](https://github.com/AmjadAAYD/voltgeist/blob/main/CHANGELOG.md#v0016---2026-10-18) is included.

### Changed

- **A new logo and app icon.** The blue winged controller with the orange spark replaces the hooked X everywhere: the app icon, the header, the setup, the tray, the Linux packages and the README. Every size is scaled from one master image (`tools/build_brand_mark.py`).
- **A new opening.** A bird draws the controller's outline in one line, the camera pulls back, the bird charges on the top edge and strikes, and the logo forms; then it flies to the header as the Zone appears. It is a 7-second film with its own sound, played by the app. Mute and Skip work as before, and reduced motion skips it with a short fade. The Linux app keeps its drawn opening for now.
- **The Tools page matches the rest of the app.** Flat navy tiles with a coloured icon chip each, a thin border that brightens on hover, and no glow. The layout and every button are unchanged.
- **PC mode installs its drivers by itself.** Switching PC mode on (in its tab, or by asking Voltgeist) installs the virtual controller driver (ViGEmBus) and the controller hider (HidHide) from the copies carried inside the exe, checked against pinned hashes, with no Set up step first. It names both drivers and asks first, and Windows then asks for permission once; a refusal or a failure is reported and never retried in a loop. Setup has a *Set up PC mode drivers now* option that installs them during setup (silent installs: `--drivers`). A driver Windows has only marked for removal no longer counts as installed. Drivers already installed are left alone. *Set up PC mode* stays as the fallback if an install fails.

## [V0.016] - 2026-10-18

Tagged `v4.1.0-preview.7`, so copies up to V0.015 find it. Everything in [V0.015](https://github.com/AmjadAAYD/voltgeist/blob/main/CHANGELOG.md#v0015---2026-10-17) is included.

### Added

- **A setup wizard for Windows.** Each release carries `Voltgeist-<version>-windows-x64-setup.exe` next to the plain exe. It is the same file: a copy with that name opens a wizard in the app's own look (welcome, license, options, install, finish) instead of the app. It installs for your account only, in `%LOCALAPPDATA%\Programs\Voltgeist`, with a Start menu entry, an optional desktop shortcut and an entry in Windows Apps. The plain exe still runs from anywhere, with no install.
- **An uninstaller.** The entry in Windows Apps (or `Voltgeist.exe --uninstall`) removes the app, its shortcuts and its entry, and keeps your settings unless you tick *Also delete my settings*. The PC mode drivers stay installed. `--silent` skips the wizard for both setup and removal.

### Changed

- **New version names.** Releases are now numbered V0.016, V0.017 and so on, with fixes as V0.016.1. The first number turns to 1 at the first release that supports every controller. Earlier releases are renamed in the same way (4.1.0-preview.6 is V0.015) and keep their tags and downloads. There are no more previews. See [docs/versions.md](docs/versions.md).
- **Keep Voltgeist up to date is on by default.** Anyone who switched it off keeps it off. The setup asks about it, and Tools still turns it off.

### Fixed

- **The in-app updater never installed anything in a release build.** The one-file exe was mistaken for a folder build, so it announced updates but sent you to GitHub. It now recognises itself and swaps in the new, checksum-verified exe.

## [V0.015] - 2026-10-17

Tagged `v4.1.0-preview.6`.

A pre-release. Everything in [V0.014](#v0014---2026-10-12) is included.

### Added

- **Voltgeist**, a small assistant drawn as a controller, in the Studio title bar. Tell it in your own words how you play and it sets PC mode for you: stick and trigger curves (custom points, not just presets), dead zones, anti-dead zone, max output, hair triggers, turbo, remaps, mouse mode, and it measures stick drift before it picks a dead zone. Every request is checked against fixed rules first; each change is walked through on the page it lives on, with Undo. It answers questions about the app from these docs, and *Say HELP* lists what it can do. It runs on your PC with nothing to install and nothing you type leaves it. Spelling and grammar don't matter: it works out what you meant and shows *I read that as* when it rewrote your words.
- **Opening a controller scans it first**: a radar popup and a verdict, and a pad that names another model is not opened as this one.
- **Battery in the middle of the Studio title bar**: the level the controller reports (full, medium, low, empty or wired), a dash when it reports nothing. Click it for Device.
- **B resets the Buttons card**: with a control picked, B (or Esc) clears it back to *Select a control*; a second B leaves.
- **Every launch checks for a newer version**; a popup follows the intro only when there is one.
- **Your games**: Riot and GOG games, folders and games you add, their real icons; Play zooms in and the card shows *In game* while it runs.
- **Vibration preview** draws each controller's own grip edge, lit in its LED colours, with a moving light per motor.
- **X20 Pro macros on M5 and M6**, with macro slots that follow each controller.
- **Read scan, Write scan, send online, in one go.** When a Read scan finishes, *Continue to the Write scan* takes you straight on. The Write scan's warning says the Read scan comes along, and at the end *Send online* sends both together as one report. The Read scan's part is the same compact summary it already offered to send (controller names, IDs and results, no personal files). Starting the Write scan from Tools on its own works as before.
- **The Controller not working? card shows a computer scanning**, with the three steps (Read scan, Write scan, Send online), instead of a controller.

### Changed

- **A new intro.** The controller is drawn in one smooth stroke, the two halves of the X glide in and lock with a flash, then the slogan and the flight to the logo. It has an original score: piano, plucked strings and a soft pad in D minor, with each pluck placed where the line is drawing. Mute and skip work as before.
- **Buttons showcase** redrawn as the parts of a controller across the full width: a face-button diamond, a D-pad cross, triggers over bumpers, stick caps, View and Menu, Default and Disabled. The current output glows.
- **LB and RB** are shoulder-button keycaps on the tab line.
- **Controller Zone and Dashboard rebuilt**: matte navy surfaces, shared navigation, a header clock, a selected player shown large with the others beside it; Remove and Add controller stay inside their cards. Setups are kept per model.
- **Curves** draws exactly what games get, with handles and sliders for dead zone, full at, anti-dead zone and max output, and a live dot that follows the real stick.
- **Mouse, Diagnostics, Vibration and PC mode pages** refined; Diagnostics captures drift more reliably.
- Maximised and fullscreen windows stay above the taskbar.
- **New controller art for X20 Pro, X10, X15, D10 and Dune (D05)**, from the balanced product photographs. Each stick cap is its own layer with a dark socket left behind, so it really moves and tilts with the stick, and each trigger is lifted off the rear photo. Every button, D-pad arm, trigger and paddle outline was measured again on the new pictures. X20, X05 and X05 Pro keep their art.

### Linux

- **Scanning and connecting retry** instead of giving up after one pass, a paired pad is found through BlueZ when the scan can't see it, and `x20 scan --all` lists every Bluetooth device it hears. Not yet proven on a real pad: reports welcome.
- The Linux Controller Check and PC mode scripts ship with this release as before (`Voltgeist-4.1.0-preview.6-linux-check.zip`).

### Removed

- The legacy PySide and web interfaces, the pywebview bridge, the WebView2 packaging and the old standalone Python scanner. The command line and its core no longer depend on any of them.

## [V0.014] - 2026-10-12

Tagged `v4.1.0-preview.5`.

A pre-release. Everything in [V0.013](#v0013---2026-10-10) is included.

### Added

- **The intro now hands you to the Controller Zone.** After the X's heartbeat, the slogan *Keep it easy, Keep it 20* comes into focus under it (in squared, slanted capitals, white to silver like the mark, with its glow and a run of light). Then the X flies from the middle into the logo tile at the top left, shrinking as it goes, and lands there with one small pulse while the Zone grows in around it: the header, then Players, the four cards one after another, the footer. It no longer fades to black first, and it is a little shorter (about 6 seconds). The dark behind it is no longer empty: a faint navy glow and slow drifting dust are there from the first moment.
- **Mute the intro, or skip it at launch.** A Mute button beside Skip (or M on the keyboard, Y on the controller) fades the sound out and is remembered. Tools has a new *Opening intro* bar: *At launch* (off opens Voltgeist straight to your controllers; Replay Intro still plays it) and *Sound*.
- **PC mode** (Tools). Remaps, turbo, stick and trigger curves and macros for any controller, applied on the PC and handed to games as a virtual Xbox controller while the real one is hidden. Nothing is written to the controller. On by default but inert until a setting is changed; a one-time notice covers closing the app, online-game bans and the two drivers (ViGEmBus 1.22.0 and HidHide 1.5.230 by Nefarius, carried in the exe and checked against pinned SHA-256).
- **PC mode lives on every controller's tabs.** A new PC mode tab in each controller's Studio holds the switch, the per-game choice, turbo and sharing. While PC mode is on, that controller's own Buttons, Curves (with Advanced) and Macros tabs are PC mode's editor, for any model (the X05, X05 Pro and Dune included), and each change applies right away. Settings the tabs can't show (turbo, a remap of View, Menu or Home, a fifth macro) are kept. The editor that used to sit in Tools → PC mode is gone; Tools keeps the same compact page.
- **Macros in PC mode are played by a button you pick.** PC mode can't see a back paddle (EasySMX paddles only ever send ordinary buttons), so each Macros slot gets "In PC mode, played by", and that button plays the macro instead of its usual job.
- **PC mode for up to four controllers at once, each with its own settings**, and each with its own virtual Xbox controller, in the same order. Player N's settings (every-game and per-game) go to the Nth controller Windows sees, and each controller's Studio edits its own; Tools → PC mode has a Controller list. Settings saved before this are Player 1's. A controller plugged in later joins within a second.
- **PC mode settings per game.** *Settings for* picks *Every game* or a game; *Give a game its own settings* lists what's running and starts from your usual settings. Voltgeist follows the window in front and switches within half a second, without dropping the virtual controllers.
- **Hold View + Menu for a second** to switch PC mode's settings off mid-game and back on, with a notification each time.
- **Share PC mode settings** as a `.x20pc` file or a code (`X20PC1.…`, compressed, safe to paste in a chat). Only the settings go in; the game name and anything about the PC stay out. Imports are size-capped and checked before anything is used. The Linux script has `export` and `import` with the same codes and files.
- **Mouse tab: the controller as a mouse.** Pointer on one stick, scrolling (both ways) on the other, every button free to pick: clicks, back/forward, Enter, Escape, Tab, arrows, Windows key, Task view, volume, on-screen keyboard, or a slow pointer while held. Speed, acceleration, dead zone and scroll speed are adjustable; held arrows repeat. Switch it from the tab, the tray, or by holding View + Y. While it's on, PC mode gives games a resting controller and Voltgeist's own controller navigation pauses. Default layout after [Gopher360](https://github.com/Tylemagne/Gopher360) (GPL-3.0); written fresh. The Linux script has `mouse` too.
- **Use as dead zone** in Diagnostics: one click puts a stick's measured drift into PC mode's inner dead zone.
- **Battery in the tray:** the tooltip shows the controller's battery, and a notification warns once when it runs low.
- **Button chatter in the Controller Check**: presses shorter than 15 ms, which a finger can't make, are reported as a measured finding.
- **Curves → Advanced:** fine stick tools for PC mode, for any controller. Dead zones in 0.1% steps, anti-deadzone (an output floor so small moves register), max output, a square gate, up/down speed, and pure raw 1:1. Also one-click presets, copy to the other stick, a number table of what the game gets, and **Measure drift**, which sets each inner dead zone just past how far the stick wanders when left alone. The Linux script has the same settings (`set stick ... --anti --max --raw`).
- **Diagnostics tab** in the Studio, for every model. It reads the controller live and never writes to it. Each stick gets a range trace, roundness, resting drift (with the dead zone that would hide it) and step size. Triggers get travel and resolution; every button gets a press count, with chatter flagged for presses under 15 ms. The real report rate per controller comes from Raw Input, up to 8000 a second. **Copy report** puts the readings on the clipboard. While it is open it owns the controller's input, like the old Tester: hold B to leave.
- **Administrator permission at launch** for release builds, so PC mode can install its drivers.
- **Send feedback** (Tools): a bug, an idea or a note about your controller, straight to the Voltgeist inbox, with a receipt.
- **Keep Voltgeist up to date** (Tools, off by default): checks GitHub releases at launch, and the one-file exe downloads, verifies and swaps in the new version.
- **Controller Check 2.2:** Home, an M button step and a measured turbo test; the battery read every read-only way Windows offers (XInput, Bluetooth, Windows.Gaming.Input) plus a listen on the vendor channels; "Got instead" when a different button arrives, and "Start and Back look swapped".
- **The X05 has no back paddles**, confirmed by an owner; its scans no longer ask for M1 to M4.
- [PRIVACY.md](PRIVACY.md), and a release workflow that builds Windows and Linux together.
- **Controllers are only changed where that's been proven.** Every request is checked against a table of what has been measured on real hardware, per product, operating mode and firmware (`voltgeist/validation.py`), before it is sent. The X20 on firmware 1.23 keeps everything it had. An X20 on other firmware keeps the proven features, each still checked by reading it back. An X20 in an untested operating mode can be read but not changed. A controller that isn't in the table connects and is identified, nothing else is sent to it, and what it reports is saved to `unknown-controllers.json` so it can be validated. Lighting, turbo and mode switches are refused on every pad: none is proven.
- **The capability descriptor is kept whole.** Scans, status and reports carry the raw bytes and name every set bit nobody has traced, and the remap select-list bit (D6 bit 1) is decoded. Captures also keep the turbo, macro and per-slot macro-limit lists.
- **Macro slot limits are read and shown.** On a pad whose descriptor asks for it, each slot's limit comes from its own query (a list of 16-bit numbers, matched to slots by position). The X20 reports 42 for M1-M4. `status` prints it next to each slot and the desktop service returns it. It does not size writes: its relation to the 47-entry cap is unmeasured.
- **Write scan** (Tools), the partner of the Controller Check, which is now called the Read scan. The Read scan watches what a controller reports; the Write scan learns what KeyLinker writes to one. You change one setting in the official app on an Android phone while the phone's Bluetooth HCI snoop log records, then open the log or the bug report ZIP here. Voltgeist never talks to the controller during it. It decodes KeyLinker frames when they're there and shows the controller's identity, what its capability descriptor offers (and any bits nobody has traced), how it compares with the recorded X20, and each byte the app changed, against the last value the controller reported. Recordings that aren't KeyLinker get their writes grouped by place and size, with the bytes that vary. A second recording can be compared message by message. A warning up front says it can take 20 to 40 minutes. The findings are saved to `Documents\VoltgeistWriteScans` only when you press Save, and the raw log only if you tick the box.
- **The Write scan works with an iPhone too.** Apple's Bluetooth logging profile plus a sysdiagnose records the same traffic; Voltgeist takes the PacketLogger log (`.pklg`) out of the sysdiagnose (`.tar.gz`) without unpacking anything else, and reads either byte order. The phone page asks which phone you have and gives that phone's steps.
- **Send to Voltgeist** on the Write scan results: the summary, findings, timeline and decoded messages go to VoltgeistADMIN as a research report (schema 2, with a manifest of every file and its SHA-256), only after you tick that you've read the summary. The Bluetooth packets go only if you tick that too, re-packed without the HCI events where device names and addresses travel. Voltgeist asks the inbox first and sends nothing until it accepts Write scans.
- **Fixed:** the Write scan's guided test, and a second visit to its recording or results page, failed after the first step because a reused label was still attached to the old page.
- **The Write scan walks you through it, one step at a time.** Pick Samsung, Other Android or iPhone, and each step says what to do in a sentence or two, next to a drawing of the phone with the thing to tap marked ("Tap 7 times" on Build number, the snoop-log switch, the Bluetooth tile, the bug report notification). Samsung has its own steps, with One UI's menu names. Every step, and the test itself, has an "I'm stuck" button listing what usually goes wrong and what to do, with a Discord hand-off if none of it fits. The results page reminds you to turn the snoop log off, or remove Apple's profile.
- **A write is a request, not a stored setting.** The Write scan compared each write with the app's previous write as if the controller had taken it; it now compares with the last value the controller reported when read. Each write says whether the controller replied, and whether a later read in the recording held what was written ("read back as stored"), didn't, or wasn't read back.
- **Only the controller's connection is read.** A phone talks to its earbuds, watch and controller at the same time. The Write scan picks the controller's connection (the one with KeyLinker frames), reads only that one, and says how many others it left out. A shared trace holds that connection only, from just before the test to just after it.
- **The right log out of a sysdiagnose or bug report.** An archive can carry older Bluetooth logs beside the current one. The one with the controller's messages is chosen now, not the biggest, and the results say which of how many it was. An iPhone log whose clock doesn't cover the moment you made the change is flagged.
- **"Nothing decodes" is inconclusive**, not "the app speaks something else": a partial or filtered log looks the same. The iPhone steps no longer state as fact a restart, a few-day profile life or a ten-minute sysdiagnose; they point to Apple's own instructions.
- **`x20 state save` and `x20 state diff`**: read every setting record off a proven controller, change one setting in the official app or on the pad, read again, and see which record and bytes changed, with the field each byte is where that's known (curve points and deadzones, motor strength, idle shutdown, what each button sends). A third read after putting it back shows whether it returned to the start. Records the controller's descriptor switches off are not asked for. A comparison is void if the identity, firmware, mode, descriptor or button order changed between reads, and a record that came back incomplete is "not recorded", never "no change". It shows the stored state only: not the messages the app sent, and not whether a change survives a power-off.
- **`tools/compare_controllers.py`** compares what two controllers report (a capture, the unknown-controllers log or the recorded X20): generation and mode first, then identity, descriptor bits and lists.

### Fixed

- **Fullscreen no longer hides the bottom bar under the taskbar.** Voltgeist covers the whole screen only while it is the window you are using, and tells Windows so, which makes the taskbar step back for certain. Click another window or screen and it fits above the taskbar instead, so the footer hints are never left underneath it.
- **A softer intro sound.** The three bright "ting" pings as the LEDs blink are now soft, rounded notes (D, F#, A, in the key of the swell), about a third as bright and a little quieter. The noisy "fwoosh" while the outline draws is now a short, soft warm pad, and the noise riser while the line becomes the X is a low, warm chord that only grows in volume (no rising pitch). The heartbeat has a small "lub-dub" you can hear on laptop speakers (the old one sat at 45 Hz). The deep "vmmm" drone as the X lands is gone: the X now has a heartbeat of its own, a "dug dug" you hear as the mark swells twice on screen.
- **Tools tiles cut off their words.** *Support Voltgeist* and *Star our GitHub repo* wrapped their titles and lost the end of their description; the titles are a touch smaller and the star tile reads *Star on GitHub*.
- **The Controller Zone swap stutters less.** The hero card's glow was redrawn on every frame of the move; it now waits until the card lands and fades in (slow frames during a swap down by about 40%). The photos also scale more cheaply while moving.
- **The Tools hero's light sweep** ran at the full display rate forever; it is capped like every other endless animation.
- **The X20 Pro's M5 and M6** on the Macros photo could be clicked, and threw, since a macro draft holds M1 to M4.
- **An interrupted Zone swap while the window is hidden** left the cards' names faded out.
- **Only the official app's three address prefixes count as a controller.** The address filter accepted anything starting `98:B6:E`, which includes unrelated devices; it now takes `98:B6:E9`, `98:B6:EC` and `98:B6:ED`, as the app does. The `Xpert2` name still counts on its own.
- **The controller's identity was read one byte off.** The reply's size byte was parsed as data, so an X20 showed as `0710`/`1320` on firmware "9.01" and its flags were never decoded. It now reads `1013`/`2009`, firmware 1.23, operating mode 2, sensor 1, generation 2. The flags' low bits are named the operating mode (not a model), and the generation the official app routes on is derived from it.
- **"EQ" is gone from the supported features.** Descriptor byte 8 is not an equaliser: bit 1 tells the official app to ask each macro slot's limits. The field is now `engine`, with `new_macro_engine` for that bit.
- **Saving a scan with M paddle steps failed** ("Unknown evidence action"), which also made Back to Tools look broken.
- **Redo offered paddles a pad doesn't have.** When every paddle step comes back empty, Redo leaves them out.
- **The Controller Check could stay on "Finishing up" forever** after a redo. A failure now shows a message and leaves the screen usable.
- Tools tiles no longer let their icons overlap the titles.
- **A crash, or Windows shutting down, could leave the controller hidden from games** until Voltgeist was opened again (HidHide's list survives a reboot). Every way out now gives it back.
- **PC mode could read its own virtual controller** as the real one after a reconnect. It now only reads the controller it started with.
- **A broken PC mode settings file stopped PC mode** until the app restarted. It's now refused with a message, and the rest keeps working.
- **Turning PC mode off and quickly on again could leave it stopped.**
- **The Controller Check scanned PC mode's virtual controller** when PC mode was active. PC mode now pauses while the check is open.
- **The macro recorder could record PC mode's virtual controller** instead of the real one.
- **New source during the turbo step could crash the app** (the turbo sampler kept reading a freed XInput library).
- **Finishing a scan froze the window for up to 2 seconds** while the vendor-channel listener shut down.
- **Home was missing from PC mode's button list**, and macro text saved only when the box lost focus (Enter now saves too).
- The PC mode page no longer stays subscribed after Tools closes.
- Linux: `--version` printed the help, a controller another program held leaked a file handle, and a device error ended in a traceback instead of a plain message.

### Faster

- **About a quarter of the CPU when idle.** The slow background motion (nebula drift, stars, status-dot pulses) asked for a redraw at the display's full rate, so the idle Studio used about 1.7 CPU cores on the test PC. It now asks for 24 frames a second, and the floating controller moves on a 30 Hz timer: about 0.4 cores, and it looks the same.
- **Almost nothing while in the tray or minimized** (about 3% of one core, down from up to 80%): nothing is drawn while nobody can see it, which matters while PC mode runs for hours.
- **Tools opens about 40% faster** (300 → 180 ms; 120 → 70 ms the second time): the PC mode and feedback pages are built the first time you open them.
- **Screens open 25–30% faster in the release exe**, which is now precompiled (ReadyToRun) for 2 MB more.
- `--review-timing FILE`, a development tool that measures startup, each screen and idle CPU.

### Not tested yet

- PC mode on a real controller: the virtual pad, the hiding, and whether a game sees one controller. A tester runs it next.
- PC mode on Linux (`voltgeist-pcmode.py`) on a real distro.
- Diagnostics and Measure drift on a real controller: the report-rate counter and the bounce flags have only run without a pad.
- The controller as a mouse, two or more controllers in PC mode, per-game switching and the View + Menu switch: all built and unit-tested, none run with a real controller yet. The Linux `mouse` command and View + Menu in `run` have not run on a real distro.

## [V0.013] - 2026-10-10

Tagged `v4.1.0-preview.4`.

A pre-release test build, made for the first owner scans of the EasySMX Dune 8K. Everything in [V0.012](#v0012---2026-10-10) is included; the changes below are all in the Controller Check (now scanner 2.1).

### Added

- **A countdown on every step.** Each step says exactly what to do and for how long: hold for 2 seconds, let go, hold again, let go. It also shows "Step 5 of 27", what comes next, and a live "Holding A · 1.4 s".
- **M paddle steps.** M1 to M6, as many as the model has (4 on the Dune and X20, 6 on the X20 Pro). The report shows what each paddle sends, for example "M1 → A · M2 → B", or "no input seen". This only reads; paddle settings are never changed.
- **Model and connection filled in automatically.** They come from the name the controller gives Windows, for example "EasySMX D15 Dune 8K", and from its Bluetooth interface, when you leave them on Unknown or Not sure.
- **Bluetooth battery.** The level Windows keeps for a controller paired over Bluetooth, read-only. Other paired devices never appear in a report.
- **Redo what wasn't seen.** The results list the controls that weren't seen, with a "Redo the N not seen" button that reruns just those steps and saves an updated report.
- **Dune 8K identity.** `413D:2131` is recognised, from an owner's two scans. Its two vendor channels (`0xFF70` and `0xFF10`) are listed; nothing is sent to them.
- `--review-scanner-replay ZIP OUT.json`, a development tool that replays a saved report through the current analysis.

### Fixed

- **A button held past the end of its step was marked "not seen".** It now counts as seen and is listed under "Held past the step". Replaying the Dune 8K owner scan, it now reads 23 of 23 instead of 22.
- **Uploads to X20ADMIN carry the real app and scanner versions** (`4.1.0-preview.4`, `2.1.0-local`) instead of `native-preview`.

### Not tested yet

- The countdown screens with a controller pressing through them, and the Bluetooth battery read on a real controller. This build is how they get tested.
- Listening to the vendor channels for battery data is not built yet, and the Linux scanner (`voltgeist-check.py`) doesn't have these changes.
## [V0.012] - 2026-10-10

Tagged `v4.1.0-preview.3`.

A pre-release. Voltgeist is now a native Windows app, and everything below is new since Preview 2. The EasySMX X20 is the only verified controller; every other model is a read-only preview.

### Added

- **Native app.** The whole interface is rebuilt in WPF on .NET 10, and WebView2 is no longer needed. It ships as one self-contained `Voltgeist.exe`, beside the native input engine.
- **Brand and intro.** A new hooked-X mark, and a console-style opening that plays on every launch with its own original sound. You can replay it from Tools.
- **Controller Zone.** Four player cards. The selected card is the hero on the left and the other three wait on the right; swapping is animated. Press **+** on an empty card to choose a controller.
- **Eight controllers.** X20, X20 Pro, X15, X10, X05, X05 Pro, D10, and the new **Dune**, drawn from photos. The Dune's M1/M2 sit on the top and M3/M4 on the back.
- **Studio for every controller.** Dashboard, Buttons, Curves, Macros, Vibration, Device, Setups and Tester open for every model. On unverified models they are read-only previews, with a banner stating what is known about the controller, and where sources disagree.
- **Dashboard.** Controller status, draft and setup counts, and a game shelf. The shelf reads only the Steam and Epic launchers' local files, and you can launch a game from it.
- **Live controller art.** Sticks move and LT/RT press on every model, on the front and the back.
- **Clean controller outlines.** Each model has an outline traced from its own picture. The art is clipped to it, so the pixelated cut-out edges no longer show.
- **Vibration preview.** Each motor's outline pulses like a heartbeat, from 72 bpm at low strength to 180 bpm at full. Only the X20 Pro and the Dune have trigger motors; every other model has two grip motors.
- **Device page.** Battery card (four levels on the X20), plus firmware, hardware revision and transport. Gameplay and configuration are shown as separate connections, along with what Voltgeist supports on the model.
- **Tools hub.** It replaces Settings and gathers the Controller Check, Replay Intro, About, Support Voltgeist and Star on GitHub.
- **Controller Check.** A guided, read-only scan of every button, stick and trigger, with held times. It also reports stick resolution and report rate, battery, and what the controller reports to Windows. The report is a ZIP in `Documents\VoltgeistInputReports`. Sending it is optional and chosen before the scan starts. The first step, **Confirm it's your controller** (press A, then pull LT and RT), proves the scan is reading the pad in your hands.
- **New receivers recognised.** The X15 (1A34:F517) and D10 (2345:E062) receivers, reported by owners, are known to the check and to the Linux script.
- **Linux Controller Check.** `voltgeist-check.py`, a standalone Python 3 script.
- **Gamepad navigation** throughout: LB/RB for tabs, A/B, and footer hints.
- **"Not affiliated with EasySMX"** notice in the About page, README and NOTICE.

### Changed

- **Licence:** GPL-3.0-or-later from this release. Releases up to 4.1.0 Preview 2 were MIT, and MIT-contributed code keeps its notice.
- Download size: one 111 MB ZIP holding everything the app needs.
- About credits ReynArts' ApexSenseBridge as the design inspiration ("Made by Amjad AAYD").

### Not included yet

- Writing settings to any controller other than the X20. Preview models never write or store anything as if it had been applied.
- RGB lighting, gyro, turbo and firmware updates. These stay untouched by design.
- A native Linux build of the full Studio. Only the Controller Check runs on Linux for now.
- Code signing: the app is unsigned, so check the ZIP against `SHA256SUMS.txt`.
## [V0.011] - 2026-10-08

Tagged `v4.1.0-preview.2`.

- Experimental selected-source input for D10, X15, X05 and X10, with guarded configuration and Known/Missing status.
- Extended guided evidence collection, model-specific BLE discovery hints and HCI trace/context import.
- Reject explicitly named non-X20 peripherals before the X20 settings writer.
- Direct EXE preview distribution; persistent remapping remains disabled for these four models.

## [V0.010] - 2026-10-07

Tagged `v4.1.0-preview.1`.

- Seven-model, four-player desktop workspace and shared Studio sections.
- Experimental X15 read-only input and integrated guided scanner.
- Controller/control artwork, vibration contours, compact macro editing and launch sizing updates.
- Preview hardware remains evidence-gated; native acceptance and receiver deployment remain pending.

## [V0.009.1] - 2026-09-28

Tagged `v4.0.1`.

### Fixed

- The orange vibration strength track now follows the selected value.
- Support Voltgeist has a visible entry below the X20 studio navigation; the Ko-fi action is left aligned in its optional dialog.
- Removed the unfinished X20 Pro discovery footer link from the Controllers page. The Pro backend remains read-only, but its workspace is no longer offered in the visible navigation.
- Updated the desktop screenshots to reflect the current interface.

The paired scanner integrity check, report consent flow, and existing X20 functionality remain unchanged.

## [V0.009] - 2026-09-28

Tagged `v4.0.0`.

### What's added

- A fixed navy desktop interface with controller imagery, left navigation, and a compact status header.
- Keyboard and pointer controller preview for visual testing. Preview input does not change controller settings.
- Compatibility reports for a selected Bluetooth LE device. A separate scanner writes standard GATT diagnostics locally; Voltgeist validates and previews the report, then uploads it to X20ADMIN only after explicit consent. Failed uploads retain the same ZIP and submission UUID for retry.
- SHA-256 verification of the release-paired scanner. A missing or modified helper fails closed.
- Optional Support Voltgeist dialog opening the official Ko-fi page in the default browser.
- One Windows archive containing `voltgeist.exe` and `voltgeist-scanner.exe`, with their hash pairing verified after packaging.

### What's removed

- Theme Studio, the local color editor and metallic theme presets.
- The X20 Pro rear illustration/view. Its configuration controls remain unavailable.

### What's done so far

- Existing X20 configuration and saved setups remain available; X20 Pro discovery remains read-only.
- The 4.0.0 packaged desktop passed 28 automated smoke checks. Windows file and displayed version metadata both report 4.0.0.
- The scanner currently reads selected-device Bluetooth LE information only. USB/HID descriptors, input captures, new controller compatibility, and a live desktop-to-X20ADMIN report upload have not been verified for this release.

## [V0.008] - 2026-09-25

Tagged `v3.1.0`.

### Added

- Controllers entry page with separate X20 and X20 Pro workspaces.
- Dedicated front/rear X20 Pro SVG illustration, read-only BLE/GATT/HID discovery and an isolated Pro setup-store location. Pro configuration is explicitly unavailable until hardware validation.
- Four metallic theme presets, local advanced color editor, contrast checks, motion controls and reduced-motion support.
- Native missing-WebView2 dialog linking to Microsoft's installer, with Retry and Cancel.
- Model-isolation tests and packaged native-window checks for controller switching, Pro illustrations, themes and compact layouts.

### Changed

- Removed the private 308 MB WebView2 runtime from the download; the one-file Windows app now uses the serviced system runtime.
- XInput polling pauses outside live-input pages and when the X20 workspace is hidden. Unchanged samples no longer redraw the workspace.
- Pro hardware descriptions distinguish published features from observed data; smart-display image/GIF capabilities remain unverified.

### Fixed

- Backend operations now reject X20 profile exposure, import, reads and writes while Pro is selected; model changes disconnect the previous configuration link.
- Theme accent reaches controller drawings and primary interactive indicators instead of leaving them cyan under non-cyan palettes.
- Legacy X20 profiles retain their existing schema and location without migration.

### Removed

- Bundled fixed-version WebView2 fallback and its previous build/startup flags.

### Not included

- Pro configuration writes, macro uploads, lighting/display controls or GIF transfer. These require the physical X20 Pro, repeatable reads, backups and write/read-back verification before a later release.

## [V0.007] - 2026-09-19

Tagged `v3.0.0`.

### Added

- Added the metallic-grey studio shell with horizontal navigation, cyan state
  lighting, silver bevels and persistent read/apply controls.
- Added the saved-setup library, redesigned connection discovery, curve guide,
  help surfaces and themed confirmation dialogs.
- Added focus trapping, Escape handling and focus restoration for native dialogs.
- Added a 23-check native-window acceptance suite covering all seven pages,
  minimum-window layouts, persistence, cancellation and tray behavior.

### Changed

- Replaced the complete studio UI with metallic grey panels, silver bevels,
  cyan selections, horizontal navigation and persistent read/apply controls.
- Rebuilt the interactive controller drawing and button assignment inspector.
- Replaced stick and trigger curve editors, deadzone controls and live meters.
- Rebuilt M1-M4 macro sequencing and the piano-roll editor while preserving
  hardware limits, button chords, directional sticks and 5 ms timing.
- Redesigned vibration controls, battery/device information and auto-sleep.
- Rebuilt the input tester using actual XInput button, trigger and stick values.

### Fixed

- Unavailable gameplay input is explicitly distinct from a connected neutral
  reading throughout the redesigned instruments.
- In-app confirmation dialogs preserve the metallic theme, contain keyboard
  focus, support Escape, and restore focus to the triggering control.
- Expanded desktop acceptance to all seven pages, minimum-window layouts,
  setup replacement/deletion cancellation and saved-setup reload.
- Corrected the smoke harness to edit values inside the active dialog instead of
  accidentally targeting same-named controls behind the modal.

### Preserved

- Native Windows EXE packaging, BLE configuration, XInput, local setup files,
  category-scoped writes and read-back, tray behavior and optional updates.
- No invented hardware polling rate, latency, temperature, battery percentage,
  motor frequency or power-consumption displays. Battery remains four bars.
- The 2.0.1 firmware empty-macro-slot fix and previous controller compatibility.

### Removed

- Four unused synthetic JPG interface mockups left under `src/assets/images`.
  Product screenshots now come only from the running desktop application.

## [V0.006.1] - 2026-09-18

Tagged `v2.0.1`.

### Fixed

- Firmware 9.01 can report an unused macro slot as a neutral, zero-duration
  entry. Treat it as empty so saving a setup read from the controller succeeds.
  Preserve real initial delays and valid macro steps.
- Added regression coverage for both empty-slot saving and initial-delay preservation.

### Verified on hardware

- Connected to Xpert2 firmware 9.01 and read mappings, both stick/trigger curves,
  vibration, power, all four macro slots and battery without warnings.
- Changed the idle timer from 10 to 11 minutes, verified read-back, restored 10,
  and confirmed all settings matched the original snapshot.
- Detected live XInput button and left-stick changes. Saved the real setup in
  the connected desktop UI after the fix. Macro playback was not tested.

## [V0.006] - 2026-09-18

Tagged `v2.0.0`.

The first native desktop release of the new controller-studio interface.
Compared with 1.2.0, the primary UI changes while the proven Python protocol
engine remains. The intervening web/Tkinter prototype is not a shipped
hardware-capable release.

### Added

- Local React interface hosted in a native Windows window with a restricted
  Python bridge; downloadable self-contained x64 EXE.
- Button studio with selectable controller illustration, compact assignment
  panel and dark/light illustration styles.
- Curve editors for both sticks and triggers, independent deadzones and
  explicit illustration-only response previews.
- Macro piano roll, eight-way stick directions, loop intervals and real XInput
  recording into the M1 draft, using the hardware's 5 ms timing grid.
- Native JSON setup storage, import/export dialogs, saved-setup deletion and
  legacy 1.x migration that preserves which categories were actually present.
- Serialized native device operations, category-scoped writes, read-back
  verification, visible partial failures and explicit sent/unverified results.
- Single-instance desktop handling, close-to-tray/Open/Quit, optional quiet
  GitHub updates and a bundled Microsoft WebView2 fallback for offline startup.
- Genuine executable-window screenshots and repeatable native UI acceptance.
- Windows CI, pinned build dependencies, frontend checks and additional tests
  for bridge validation, persistence, device failures and macro fidelity.

### Fixed

- Updated the release environment to patched Pillow 12.3.0 and pytest 9.0.3 pins after GitHub security review.
- Restored the Python engine, CLI, hardware tools and regression tests deleted
  during the prototype rewrite.
- Macro recording no longer skips adjacent changed inputs or inserts unplayed
  default pauses. Zero-length pauses no longer consume wire entries.
- Missing remap replies no longer look like default mappings; strict macro
  reads distinguish empty slots from missing, corrupt or incomplete replies.
- Extended macro read assembly to cover the full supported record capacity.
- Corrected the 47-entry capacity and 5 ms timing validation, including pauses.
- Preserved unknown curve flags and converted UI percentages through native units.
- Fixed the native bridge readiness race before initial settings/profile loading.
- Removed unsupported Capture/Turbo remaps and Select/Start source remapping.
- Preserved drafts on connection, confirmed replacement of unsent edits, blocked
  duplicate operations and kept failed categories unsent.
- Rejected invalid profiles before persistence and preserved malformed stores
  instead of silently overwriting them.
- Improved controller/editor layout, readable labels and honest unavailable states.

### Removed

- Browser-only hardware configuration and unused, invented TypeScript packets.
- The separate Tkinter mock backend and fabricated macro recording.
- Fake polling-rate, latency/packet-loss and success claims.
- Synthetic marketing screenshots and undocumented preloaded hardware-like data.
- Invented hashes, nonexistent release links and false signed-attestation claims.
- Cross-platform/PWA support claims and misleading X05 selection.
- Unused ZIP/browser-Bluetooth dependencies, obsolete UI modules and stale lockfile.

### Verification limits

Software regression tests and native-window tests are required before publication.
No fresh physical-controller writes, macro replay or reset were tested with the
controller powered off. Intermediate battery levels and exact firmware curve
interpolation remain uncertain. X05 remains unsupported. The executable is
unsigned. Release hashes are generated from the actual final artifact, never
prewritten into documentation.

## [V0.005] - 2026-08-22

Tagged `v1.2.0`.

Adds a quiet update check at launch, and rules out the EasySMX X05 as a
KeyLinker device.

Download **voltgeist.exe** and run it. No install, no Python needed.

### Investigated

- The EasySMX X05: checked against a physical unit and found to have no
  KeyLinker/pulsenet protocol at all, on any transport. BLE scan, XInput, and a
  full HID feature-report sweep all came back empty; the manual confirms RGB,
  macros and vibration are on-pad-only. Documented in
  [docs/00-findings.md](docs/00-findings.md#7-other-controllers-checked) rather
  than left unexplained.

### Changed

- The update check now runs once at launch instead of only on demand, on a
  bottom-left line: a spinner and "Searching for a new update...", then
  "Currently at the latest version" and the version number.
- It stays silent when there is nothing to report. A newer release pops a
  dialog offering Cancel or Update; Update opens the release page. Nobody is
  made to update.
- A GitHub that cannot be reached says so on that line and never opens a
  dialog.
- The check runs on a worker thread. The on-demand one called urllib with an
  eight-second timeout on the UI thread, which would have frozen the window at
  launch on a slow network.

## [V0.004.2] - 2026-08-16

Tagged `v1.1.2`.

A read-everything bug hunt over the whole codebase.

Download **voltgeist.exe** and run it. No install, no Python needed.

### Fixed

- A controller that answered the stick query but not the trigger query crashed
  the load with `AttributeError`, leaving the workspace half filled. Reachable
  from a pad with no triggers and from a single read timing out, which the first
  query on a fresh link is known to do, so it was intermittent.
- The tray kept showing a battery reading after you left a controller, so with
  the window closed it could sit there stale or belong to a pad since switched
  off. It now clears.
- Macro slots were asked for by count rather than by bit position, so a pad with
  a gap in its macro bits would have been asked for the wrong slots.
- `transport.py` raised a `SyntaxWarning` on import from an unescaped device
  path in its docstring. That becomes an error in a future Python.
- `first_hide_to_tray` was created on first use rather than initialised.

### Verified, not changed

- Reading macros from inside the remapping callback is safe: the link releases
  before it calls back, so the chained read is not refused.
- `VibrationPage.load` takes a percentage and `client.vibration()` already
  converts from the raw 0-255 the pad stores. No unit mismatch.
- `transport.py` already documented the 2.4 GHz receiver as transparent, which
  independently confirms this release's dongle correction.

## [V0.004.1] - 2026-08-16

Tagged `v1.1.1`.

Download **voltgeist.exe** and run it. No install, no Python needed.

### Fixed

- Closing the window quit the app and took the tray icon with it. It now hides
  and keeps running; the tray icon stays, clicking it reopens the window, and
  Quit is on its right-click menu.
- The first time the window hides, the tray says where it went.

## [V0.004] - 2026-08-16

Tagged `v1.1.0`.

Acts on the first round of user feedback against 1.0.1.

Download **voltgeist.exe** and run it. No install, no Python needed.

### Added

- Taskbar tray icon showing battery, with Show and Quit
- Swap left and right sticks, on the Sticks page
- Swap L2 and R2, on the Triggers page
- Home button in the Test page, via XInputGetStateEx
- Macros now load from the controller on connect, all four at once

### Changed

- Power moved out of Advanced: a sleep timer needs no warning
- Power page says it is reading, instead of showing a value it has not read
- Battery readings carry the raw status byte, and `report.py` prints it

### Fixed

- Idle shutdown showed 10 minutes regardless of what the controller held
- Chunked `HOST_MENU` records silently truncated: continuations were sent as a
  bare index byte, which that opcode answers with silence
- `tools/ble_enum.py` read an OTA characteristic while claiming to skip OTA

### Protocol

- `HOST_MENU` kind 6 is macro step data; this pad reports 42 steps per slot
- Kind 7 is the device can-change list, and this pad does not answer it
- The full `SET_MODE` page table, `05 DF AB 00 <a> <b>`, including which pair
  enters firmware update
- `SET_MODE 03 DF AB 0A`–`0F` are a 5 ms uptime counter, not six features
- The USB bootloader's command set: opcode `0xF1` reads the same GUID as
  `HOST_GUID` does over BLE, and there is no bulk read at all
- Lighting writes are chunkable and do land; the LEDs ignore them regardless

### Known limitations

- Colour, brightness and RGB mode are on-pad only (`C` + `R3`, `C` + `L3`).
  `caps.lighting` is zero and KeyLinker cannot change them either.
- Battery has four steps because the controller reports four; the intermediate
  decode is unconfirmed against a discharging pad.
- Rear buttons cannot appear to Steam Input as their own buttons: the firmware
  replays them as existing buttons.
- The 2.4 GHz receiver carries no configuration channel.

## [V0.003] - 2026-08-16

Tagged `v1.0.1`.

First stable release. Verified on two EasySMX X20 controllers.

Download **voltgeist.exe** and run it. No install, no Python needed.

### Added

- Standalone Windows executable
- Controller roster: up to four controllers, one per player slot
- Per-controller save files, keyed by Bluetooth address
- Button remapping page
- Macro editor: piano-roll grid, all four slots, per-step timing, repeat
- Macro recording from live play
- Stick direction dial for macro steps, snapping to eight headings
- Saved macros page: whole-controller setups, open in editor or send to pad
- Trigger travel zones and response curves
- Idle shutdown timer, 1–30 minutes or never
- Sensor calibration
- Factory reset, behind a confirmation
- Battery level in the header
- Live connection state per controller, with a prompt when one goes quiet
- Vibration preview: the pad buzzes at the strength being set
- Update check against GitHub releases
- Simple and Advanced modes
- CLI: `sleep`, `remap`, `macro --read`, `calibrate`, `factory-reset`,
  `curve --gear`, `curve --preset`

### Changed

- App opens on the controller roster instead of the macro editor
- Sidebar navigation replaces the tab strip
- Every page that edits the controller has a Save button
- Vibration saves itself; no Apply needed
- Discovery returns every controller found, not just the first
- Higher-contrast text throughout
- Window opens at 1280×820

### Fixed

- Macros capped at 47 steps, where the chunk index runs out, instead of failing
  inside the packet builder
- Macro recording captures the left stick, not only buttons
- Key lists stop at their declared count instead of overrunning a repeated
  record
- Recording nothing no longer crashes
- Select and Start refused as remap sources; the controller accepts and ignores
  them

### Protocol

Decoded and verified on hardware:

- Idle shutdown timer lives inside the motor record, as 5 ms ticks
- Trigger zones are deadzone pairs; response curves are Hermite control points
- Sensor calibration is `SET_MODE 03 DF AB 10`
- Factory reset is `RECOVER 03 DF A9 02`; the wrong generation byte is ignored
  silently
- Macros read back via `HOST_MACRO`, not `READ_MACRO`
  (found by [chriss80](https://github.com/chriss80/voltgeist))
- Select and Start are key codes 93 and 94, not 9 and 10

### Known limitations

- Output mode (XInput / DirectInput) changes only by button combination on the
  controller
- Sensor calibration sends correctly; its effect is unverified
- Lighting and turbo are not configurable over this protocol
- Trigger settings are chosen by name, not drawn
- The executable is unsigned, so Windows warns that the publisher is unknown

## [V0.002.1]

Tagged `v0.2.1`.

Command line tool and single-controller GUI. Development releases.
