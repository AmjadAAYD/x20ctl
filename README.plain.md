<div align="center">

<img src="public/brand/voltgeist-icon.png" alt="Voltgeist" width="84" height="84" />

# Voltgeist

**Open-source native controller studio for EasySMX, GameSir, and Xbox controllers on Windows and Linux.**

<p>
  <a href="https://github.com/AmjadAAYD/voltgeist/releases/latest"><img src="https://img.shields.io/github/v/release/AmjadAAYD/voltgeist?style=flat-square&color=1D4ED8&label=Release" alt="Latest release" /></a>
  <a href="https://github.com/AmjadAAYD/voltgeist/releases"><img src="https://img.shields.io/github/downloads/AmjadAAYD/voltgeist/total?style=flat-square&color=16A34A&label=Downloads" alt="Total downloads" /></a>
  <a href="https://github.com/AmjadAAYD/voltgeist/stargazers"><img src="https://img.shields.io/github/stars/AmjadAAYD/voltgeist?style=flat-square&color=D97706&label=Stars" alt="GitHub stars" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20%7C%20Linux-111827?style=flat-square" alt="Windows and Linux" />
  <img src="https://img.shields.io/badge/Stack-Rust%20%2B%20Tauri%20v2-111827?style=flat-square" alt="Rust and Tauri v2" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-111827?style=flat-square" alt="GPL-3.0 License" /></a>
</p>

<p>
  <a href="https://ko-fi.com/x20ctl"><img src="https://img.shields.io/badge/Support-Ko--fi-E11D48?style=flat-square&logo=kofi&logoColor=white" alt="Support on Ko-fi" /></a>
  <a href="https://www.easysmx.com/?ref=X20CTL"><img src="https://img.shields.io/badge/Shop-EasySMX%20(?ref%3DX20CTL)-059669?style=flat-square" alt="EasySMX Referral" /></a>
  <a href="https://x.com/AmjadCTL"><img src="https://img.shields.io/badge/Updates-%40AmjadCTL-09090B?style=flat-square&logo=x&logoColor=white" alt="Follow @AmjadCTL on X" /></a>
</p>

<p>
  <a href="#studio-tour"><strong>Studio Tour</strong></a> &nbsp;|&nbsp;
  <a href="#supported-hardware"><strong>Supported Hardware</strong></a> &nbsp;|&nbsp;
  <a href="#core-capabilities"><strong>Capabilities</strong></a> &nbsp;|&nbsp;
  <a href="#installation"><strong>Install</strong></a> &nbsp;|&nbsp;
  <a href="#building-from-source"><strong>Build</strong></a> &nbsp;|&nbsp;
  <a href="https://faq.voltgeist.app/"><strong>FAQ</strong></a> &nbsp;|&nbsp;
  <a href="IF-YOUR-CONTROLLER-ISNT-WORKING.md"><strong>Troubleshooting</strong></a> &nbsp;|&nbsp;
  <a href="CHANGELOG.md"><strong>Changelog</strong></a>
</p>

<br />

<img src="docs/screenshots/hardware-showcase.webp" alt="Voltgeist Console Hardware Showcase featuring GameSir Cyclone 2" width="100%" />

</div>

<br />

> [!NOTE]
> **Independent, unofficial open-source project.** Voltgeist is not affiliated with, endorsed by, or supported by EasySMX, GameSir, or Microsoft. It runs locally as a standard-user desktop app, collects zero telemetry, and **never flashes controller firmware**.

---

## Studio Tour

Built around a crisp, controller-first console interface designed for full D-pad/gamepad navigation, instant response on integrated GPUs, and zero bloat.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/studio-workbench.webp" alt="Onboard Memory Banks and Active Tuning Modules" width="100%" /><br />
      <sub><strong>Onboard Memory Banks &amp; Eco Control</strong>: Instant 4-bank switching (<code>Alt+1..4</code>), <code>GAMESIR:...</code> share codes, and per-brand Eco Battery Saver.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/precision-curves.webp" alt="Precision Response Engine and Analog Curves" width="100%" /><br />
      <sub><strong>Precision Response &amp; Polling</strong>: Hardware polling up to 8000 Hz, 12-bit stick resolution, Raw Mode, custom curves, and anti-deadzone tuning.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/screenshots/settings-diagnostics.webp" alt="Hardware Diagnostics, Smart Diagnosis, and System Settings" width="82%" /><br />
      <sub><strong>Hardware Diagnostics &amp; Smart Diagnosis</strong>: Guided root-cause probes, Disconnect Watchdog flight recorder, USB power audit, in-app FAQ, and Controller Scan.</sub>
    </td>
  </tr>
</table>

---

## Supported Hardware

### EasySMX Lineup

| Controller | Native Protocol | Transports | Highlights | OS |
|---|---|---|---|---|
| **EasySMX X20 Pro** | KeyLinker BLE + LT165 Screen | 2.4 GHz + BLE, USB, BT | `160x80` LCD Screen Studio (stills, GIFs, animated templates), 2-strip RGB, M1-M6 paddles, 4-level BLE battery | Windows &amp; Linux |
| **EasySMX X20** | KeyLinker BLE | 2.4 GHz + BLE, USB, BT | Button remaps, 10-point stick/trigger curves, M1-M4 paddles &amp; macros, dual-strip RGB, 4-motor vibration | Windows &amp; Linux |
| **EasySMX X10** | KRLY / QMacro BLE (`0xFF00`) | BLE, USB, 2.4 GHz | Live battery (`0x31`), firmware read (`0x84`), face remaps, M1/M2 macros, motor test, hardware reset | Windows &amp; Linux |
| **EasySMX D10** | Direct USB WinUSB + `2345:E062` | USB, 2.4 GHz | 500 Hz 6-axis IMU motion telemetry, special buttons, rumble, and PC Mode tuning | Windows &amp; Linux |
| **EasySMX X15 / X05 Pro / Dune 8K** | PC Mode + Hardware Profile | USB, 2.4 GHz, BT | Live input telemetry, custom curves, macros, keyboard/mouse bindings, audio haptics | Windows &amp; Linux |

### GameSir Lineup (Native VID `0x3537`, Usage Page `0xFFF0`)

| Controller | Polling &amp; Sticks | Extra Controls | Native Capabilities | OS |
|---|---|---|---|---|
| **GameSir G7 Pro 8K** | Up to 8000 Hz, 12-bit TMR | 4 rear/extra buttons | Onboard hardware banks, 4-quadrant Home Ring &amp; Dock RGB, fast battery reader, Eco Mode, `GAMESIR:...` share codes | Windows &amp; Linux |
| **GameSir G7 Pro** | Up to 1000 Hz, Tri-Mode | 4 extra buttons + 4 motors | Hardware banks, impulse triggers &amp; sync, dock power/brightness, rear paddle view, Eco Mode | Windows &amp; Linux |
| **GameSir Cyclone 2** | Up to 1000 Hz, TMR + Gyro | L4 / R4 paddles | 4-zone keyframe RGB (`Bank 0x20`), 6-axis gyro, hardware banks, fast battery &amp; Eco Mode | Windows &amp; Linux |
| **GameSir Tarantula Pro 8K** | Up to 8000 Hz, TMR + Gyro | 9 programmable buttons | Rotary ABXY switch, NFC, 9-button remap banks, fast battery reader, Eco Mode | Windows &amp; Linux |
| **GameSir G7 SE** | Up to 1000 Hz, Hall Effect | 2 rear paddles + 4 motors | 3 onboard wired banks, stick/trigger curves, impulse vibration, rear paddle inspection | Windows &amp; Linux |

### Xbox &amp; Generic Controllers

| Category | Transports | Capabilities | OS |
|---|---|---|---|
| **Xbox Series X / S / One / 360 &amp; Generic Gamepads** | USB, Xbox Wireless, Bluetooth | Authentic Xbox Series X studio renders, honest XInput / `evdev` detection, native OS Bluetooth battery (`DEVPKEY_Bluetooth_Battery` / Linux `sysfs`), live 3D HUD overlay, Smart Diagnostics, Audio Haptics, and PC Mode curves, remaps, and macros | Windows &amp; Linux |

---

## Core Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Hardware Studio &amp; Precision Response</h3>
      <ul>
        <li>Onboard memory bank read/flash across supported EasySMX and GameSir pads plus per-game auto-switching profiles.</li>
        <li><strong>Precision Response Engine</strong>: 10-point curves, anti-deadzone boost, outer threshold cap, circular/square gate shapes, radial/axial/hybrid deadzones, and 10/11/12-bit stick resolution controls.</li>
        <li>Right-click any game tile on the Dashboard to <strong>Play</strong>, <strong>Play with a Profile</strong>, <strong>Change Wallpaper</strong>, or <strong>Remove Game from Dashboard</strong>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Universal 4-Motor Audio Haptics &amp; RGB</h3>
      <ul>
        <li>Offline Rust neural audio-to-haptics engine (WASAPI loopback on Windows, PulseAudio/PipeWire on Linux) translating game SFX, explosions, footsteps, and music into 4-motor grip + trigger haptics.</li>
        <li>Real-time 1024-point FFT audio-reactive RGB lighting and hardware LED strip / Home Ring control.</li>
        <li>Separated <strong>Eco Battery Saver</strong> profiles for EasySMX and GameSir with an in-app breakdown of every power-saving action.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Bluetooth-Safe PC Mode (Windows &amp; Linux)</h3>
      <ul>
        <li>Optional virtual gamepad engine for universal curves, remaps, macros, keyboard chords, and desktop mouse control.</li>
        <li><strong>Windows:</strong> Optional Microsoft WHQL-signed <code>ViGEmBus 1.22.0</code> verified by pinned SHA-256. <strong>Never installs HidHide.</strong></li>
        <li><strong>Linux:</strong> Native kernel <code>/dev/uinput</code> + <code>evdev</code> with standard user-group udev rules. Automatically disconnects PC Mode when you remove a controller.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Smart Diagnosis &amp; Disconnect Watchdog</h3>
      <ul>
        <li><strong>Smart Diagnosis Wizard</strong>: Choose your symptom, confirm safe read-only probes, and get real root-cause findings for USB dropouts, driver conflicts, or drift.</li>
        <li><strong>Disconnect Watchdog</strong>: Zero-idle-CPU flight recorder with Windows USB Selective Suspend auditing to pinpoint mid-game 2.4 GHz / 8000 Hz dropouts.</li>
        <li><strong>Feedback &amp; Controller Scan</strong>: Guided interactive button/trigger scan plus model-specific firmware upgrade/downgrade guidance.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>3D Controller &amp; Battery HUD Overlay</h3>
      <ul>
        <li>Draggable always-on-top desktop and in-game HUD widget (<strong>3D Pad + Battery</strong>, <strong>Compact Battery Pill</strong>, or <strong>3D Pad Only</strong>) that remembers a separate screen placement per game.</li>
        <li>Real-time 3D miniature of your active controller (zero flat SVG) with 3D-projected sculpted concave thumbsticks, hinged <code>LT</code>/<code>RT</code> analog triggers, depressing bumpers, glowing face buttons, and optional 3D chassis tilt.</li>
        <li>One-click click-through lock for uninterrupted gaming, unlockable anytime from the System-Tray Quick Blade, Control Center, or <strong>Settings &rarr; 3D HUD Overlay</strong>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Multi-Database Game Metadata &amp; Artwork Engine</h3>
      <ul>
        <li>Expands game names, genres, icons, clear logos, covers, and wallpapers well beyond the built-in 800-game catalog across <strong>LaunchBox GamesDB</strong> (1-click <code>100,000+</code> local index sync, no API key), <strong>Steam Storefront</strong>, <strong>SteamGridDB</strong>, <strong>TheGamesDB</strong>, <strong>IGDB</strong>, and <strong>EmuMovies</strong> (local Sync folder + API).</li>
        <li>Unified multi-source artwork pool (up to 24 wallpapers per game) with inline database search directly inside the Dashboard Wallpaper Picker and provider management in <strong>Settings &rarr; Game Databases</strong>.</li>
        <li>Upgraded multi-layer battery telemetry across GameSir vendor HID (<code>0x12</code> + G7 Pro <code>0x10</code>/<code>A2</code>/<code>E0</code>), EasySMX KeyLinker/KRLY BLE, Bluetooth SIG GATT (<code>0x180F</code>), and Win32/Linux OS Bluetooth PnP.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Universal Integrated-GPU Fast Mode</h3>
      <ul>
        <li>Automatically detects Intel UHD/HD/Iris, AMD Radeon/Vega integrated GPUs, software renderers, and low-core laptops on launch.</li>
        <li>Cuts full-screen WebGL shaders, blur passes, and heavy layer reflows so clicking games and switching Studio tabs feels instant on any computer.</li>
        <li>Live override under <strong>Settings &rarr; Appearance &amp; Motion</strong> (<code>Auto</code>, <code>Fast (iGPU)</code>, <code>Balanced</code>, <code>Full Visuals</code>).</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Community Workshop, Offline Agent &amp; 6 Languages</h3>
      <ul>
        <li>Browse, preview, and install community curves, setups, RGB presets, and X20 Pro screen art filtered directly for your connected controller (works with both EasySMX and GameSir).</li>
        <li><strong>100% Offline Voltgeist</strong> built in Rust for instant local setup help and lighting suggestions without cloud AI calls.</li>
        <li>Complete translations for <strong>English, French, German, Spanish, Japanese, and Arabic</strong> (including RTL support).</li>
      </ul>
    </td>
  </tr>
</table>

---

See the [upgrade guide](UPGRADING.md) for earlier X20CTL releases.

## Installation

### Windows (10 / 11 x64)

1. Download the latest release from [**GitHub Releases**](https://github.com/AmjadAAYD/voltgeist/releases) (or build from source below):
   - **Recommended:** `Voltgeist-*-windows-x64-setup.exe` (lean LZMA installer with an optional prompt to install SHA-256-verified ViGEmBus for PC Mode).
   - **Portable:** `Voltgeist-*-windows-x64.exe` (single standalone executable; supports SHA-256-verified in-app auto-updates).
2. Verify checksums against the published `SHA256SUMS.txt` if desired.
3. Launch **Voltgeist** (runs as a standard user and appears cleanly under Windows 11 Task Manager **Apps**).

### Linux (Ubuntu, Debian, Arch, Fedora, SteamOS)

Voltgeist ships with native Linux hardware transport (`/dev/hidraw*`, sysfs PnP, `evdev`, `/dev/uinput`, PulseAudio/PipeWire, MPRIS, Steam/Lutris/Heroic discovery).

```bash
# Install Voltgeist launcher + optional PC Mode (uinput kernel module + udev rules for EasySMX & GameSir)
chmod +x packaging/linux/install-linux.sh
./packaging/linux/install-linux.sh --binary ./target/release/voltgeist --with-pc-mode
```

> [!TIP]
> After installing udev rules on Linux, unplug and replug your controller (or log out and back in once so your user picks up the `input` group).

### Archived `.NET` Release Line (`V0.027`)

Looking for the previous C# / `.NET 10` codebase? The full `V0.027` source tree is permanently archived on branch [`legacy/v0.027-dotnet`](https://github.com/AmjadAAYD/voltgeist/tree/legacy/v0.027-dotnet).

---

## Building from Source

### Prerequisites

- **Rust** (stable toolchain via [rustup](https://rustup.rs/))
- **Node.js 22+** and npm
- **Windows:** Visual Studio C++ Build Tools + WebView2 Runtime (preinstalled on Windows 11)
- **Linux (Debian/Ubuntu):**
  ```bash
  sudo apt-get update
  sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf libudev-dev libdbus-1-dev
  ```

### Build &amp; Verification Commands

```bash
# 1. Run all Rust workspace tests (protocol, transport, PC Mode, haptics, community, offline agent)
cargo test --workspace

# 2. Install frontend packages, type-check TypeScript, and bundle Vite production assets
npm ci
npm run build

# 3. Verify Tauri v2 desktop binary
cargo check --manifest-path src-tauri/Cargo.toml

# 4. Run live desktop app in development mode
npm run tauri dev

# 5. Build production installers (Windows: NSIS + MSI | Linux: .deb + AppImage)
npm run tauri build
```

<details>
<summary><strong>Workspace Architecture (6 Rust Crates + Tauri v2 + React 19)</strong></summary>

| Crate / Folder | Responsibility |
|---|---|
| `crates/voltgeist-protocol` | Controller catalog, EasySMX KeyLinker/KRLY/D10 codecs, GameSir `0x3537` HID bank/battery codecs, Precision Response DSP curves, multi-provider GameDB engine (LaunchBox, SteamGridDB, TheGamesDB, IGDB, EmuMovies), artwork LRU cache, backups, SHA-256 GitHub updater |
| `crates/voltgeist-transport` | Cross-platform Windows &amp; Linux hardware transport (BLE GATT + SIG Battery `0x180F`, HID / `hidraw`, Win32 `DEVPKEY_Bluetooth_Battery` &amp; Linux `sysfs`, D10 WinUSB, LT165 LCD screen flashing) |
| `crates/voltgeist-pcmode` | Virtual gamepad engine (`ViGEmBus` / `/dev/uinput`), foreground game auto-switching, macros, keyboard/mouse injection |
| `crates/voltgeist-haptics` | Offline 4-motor neural audio-to-haptics classifier and 1024-pt FFT audio-reactive RGB engine |
| `crates/voltgeist-community` | Community Workshop &amp; Public Chat API client (`api.voltgeist.app`) and local ECDSA identity vault |
| `crates/voltgeist-agent` | 100% offline Voltgeist assistant and lighting resolver |
| `src-tauri` | Tauri v2 desktop host, async command layer, always-on-top 3D HUD overlay window manager (`overlay.rs`), Win32 Task Manager subclass, SMTC/MPRIS media integration, Discord RPC, Disconnect Watchdog, NSIS hooks |
| `src` &amp; `public` | React 19 + TypeScript Console UI, Horizon &amp; Classic themes, miniature 3D controller renderer (`Controller3DMini`), Universal iGPU Fast Mode, Xbox Series X / EasySMX / GameSir hardware renders |
| `packaging` | Linux `install-linux.sh` + `99-voltgeist-controllers.rules` and Windows MSIX packaging scripts |

</details>

---

## Security, Privacy &amp; FAQ

> [!IMPORTANT]
> **"Is Voltgeist a virus?"** No. Windows SmartScreen flags almost every independent open-source Windows binary without a paid EV signing certificate. Every line of Voltgeist is open source under GPL-3.0, every release ships with `SHA256SUMS.txt` built from source in GitHub Actions, and the app runs as a standard user with zero telemetry.

- Read the full [**FAQ**](docs/FAQ.md)
- Review our [**Privacy Notice**](PRIVACY.md) and [**Security Policy**](SECURITY.md)
- Having trouble connecting a pad? Check [**If Your Controller Isn't Working**](IF-YOUR-CONTROLLER-ISNT-WORKING.md)

---

## Credits &amp; Acknowledgments

Thanks to [Monratis](https://github.com/Monratis), [SalimKr](https://github.com/SalimKr), [SpookyyQ](https://github.com/SpookyyQ) and the players who tested and documented controller behavior. Browse [community work](https://workshop.voltgeist.app/). Purchases through the EasySMX referral link may earn the maintainer a commission.

- **Amjad AAYD**: Creator and maintainer of Voltgeist.
- **Kiin &amp; Team EasySMX**: Special thanks for providing an EasySMX X20 Pro controller for direct hardware testing ([Shop EasySMX with `?ref=X20CTL`](https://www.easysmx.com/?ref=X20CTL)).
- **[Edgard (edgardmessias) / EasyGamepad](https://github.com/edgardmessias/easygamepad)** (GPL-3.0-or-later): EasySMX X10 KRLY / QMacro BLE GATT protocol (`0xFF00` service, live battery, firmware, paged settings, remaps, macros, motor test, factory reset).
- **[Murphy605 / PadLab](https://github.com/Murphy605/PadLab)** &amp; **diniskss** (GPL-3.0): EasySMX D10 Direct USB and 2.4 GHz receiver WinUSB IMU/rumble protocol and Code 28 recovery research.
- **[Gopher360](https://github.com/Tylemagne/Gopher360)** (Tylemagne, GPL-3.0): Desktop mouse-control ergonomics inspiration.
- **[iitzrohan / ucon](https://github.com/iitzrohan/ucon)**, **[broroeror / gamesir-linux-tools](https://github.com/broroeror/gamesir-linux-tools)**, **[pedrosegato / gamesir-reverse-engineering](https://github.com/pedrosegato/gamesir-reverse-engineering)**, and **[KerbalSpace / gamesir-connect-codec](https://github.com/KerbalSpace/gamesir-connect-codec)** (MIT): Hardware-verified GameSir VID `0x3537` Usage Page `0xFFF0` HID protocol, per-model register maps, and `GAMESIR:...` share-code codec.

---

<div align="center">
  <sub>Licensed under <a href="LICENSE">GNU GPL v3.0 or later</a> &nbsp;|&nbsp; <a href="https://ko-fi.com/x20ctl">Support on Ko-fi</a> &nbsp;|&nbsp; <a href="CONTRIBUTING.md">Contributing</a></sub>
</div>
