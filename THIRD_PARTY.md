# Third-Party Components & Acknowledgments

Voltgeist source code is licensed under **GPL-3.0-or-later** (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)). The sections below summarize the open-source libraries, system runtimes, optional drivers, and community protocol research that power Voltgeist.

## Core Runtime & Framework

| Component | License | Role in Voltgeist |
|---|---|---|
| [Tauri v2](https://tauri.app/) | Apache-2.0 / MIT | Cross-platform desktop shell (WebView2 on Windows, WebKitGTK on Linux) |
| [Rust Standard & Ecosystem Crates](https://crates.io/) (`serde`, `serde_json`, `windows`, etc.) | MIT / Apache-2.0 | Native protocols, HID/BLE/USB transport, PC Mode engine, audio haptics, offline Agent |
| [React 19](https://react.dev/) & [Vite](https://vite.dev/) | MIT | Desktop Studio UI and production asset bundling |
| [Framer Motion](https://www.framer.com/motion/) | MIT | Hardware-accelerated UI transitions (automatically trimmed in iGPU Fast Mode) |
| [Three.js](https://threejs.org/) | MIT | Optional desktop ambient effects and console boot sequence (disabled in iGPU Fast Mode) |
| [Lucide Icons](https://lucide.dev/) | ISC | Vector interface iconography |
| Microsoft WebView2 Runtime | See [`licenses/MICROSOFT-WEBVIEW2.txt`](licenses/MICROSOFT-WEBVIEW2.txt) | System webview renderer on Windows 10/11 |
| WebKitGTK 4.1 & Linux `evdev` / `uinput` | LGPL / GPL-2.0 | System webview and kernel virtual controller support on Linux |

## Optional External Drivers (Downloaded Only With User Consent)

- **ViGEmBus (`1.22.0`, WHQL-signed)** by Nefarius Software Solutions (BSD-3-Clause): Optional virtual Xbox 360 gamepad driver on Windows for PC Mode remapping, custom curves, and macros. Voltgeist pins the exact SHA-256 checksum before launching the installer and **never installs HidHide**.

## Community Hardware Protocol Research & Open-Source Credits

- **[Edgard (edgardmessias) / EasyGamepad](https://github.com/edgardmessias/easygamepad)** (GPL-3.0-or-later): EasySMX X10 KRLY / QMacro BLE GATT protocol (`0xFF00` service, live battery `0x31`, firmware `0x84`, paged settings `0x77`, face remaps `0x50`, M1/M2 macros `0x79`, upload plan, motor test `0x45`, factory reset `0x05`).
- **[Murphy605 / PadLab](https://github.com/Murphy605/PadLab)** and **diniskss** (GPL-3.0): EasySMX D10 Direct USB (`045E:028E` `EP0x83` 500 Hz IMU / `EP0x02` rumble) and 2.4 GHz receiver (`2345:E062` `C0/5A` motion + `C0/5C` byte-13 special buttons) WinUSB protocol, IMU freshness/vibration guard insights, and Code 28 driver recovery research.
- **[Gopher360](https://github.com/Tylemagne/Gopher360)** (Tylemagne, GPL-3.0): Desktop mouse-control ergonomics inspiration.
- **[iitzrohan / ucon](https://github.com/iitzrohan/ucon)**, **[broroeror / gamesir-linux-tools](https://github.com/broroeror/gamesir-linux-tools)**, **[pedrosegato / gamesir-reverse-engineering](https://github.com/pedrosegato/gamesir-reverse-engineering)**, and **[KerbalSpace / gamesir-connect-codec](https://github.com/KerbalSpace/gamesir-connect-codec)** (MIT): Hardware-verified GameSir VID `0x3537` Usage Page `0xFFF0` HID protocol (`0x0F`/`0x10`/`0x12`), per-model register maps (Cyclone 2, G7 Pro 8K, G7 Pro, Tarantula Pro 8K, G7 SE), and `GAMESIR:...` share-code format.

## Controller Photography & Media Credits

- **Xbox Series X Carbon Black Controller front & rear cutouts** (`public/controllers/xbox_series_x/`): Derived from Wikimedia Commons photographs (`Xbox Series Controller Carbon Black.jpg`, CC BY-SA 4.0; `Xbox Series Controller Gold Shadow Special Edition (back).jpg` by Serhio Magpie, CC BY 4.0) with studio background isolation and framing adjustments.
- **Game Metadata & Artwork Database Integrations**: Supports user-synced [LaunchBox GamesDB](https://gamesdb.launchbox-app.com/) (`Metadata.zip` + `images.launchbox-app.com`), [SteamGridDB](https://www.steamgriddb.com/) API v2, [TheGamesDB](https://thegamesdb.net/) API v1, [IGDB](https://www.igdb.com/) API v4, [EmuMovies](https://emumovies.com/), and Steam Storefront.

Exact pinned dependency versions are tracked in [`Cargo.lock`](Cargo.lock) and [`package-lock.json`](package-lock.json).
