# Contributing to Voltgeist

Thank you for helping improve **Voltgeist**. This guide covers the Rust + Tauri v2 repository layout, local verification checks, and hardware protocol guidelines.

## Repository Layout

| Path | Purpose |
|---|---|
| `crates/voltgeist-protocol/` | Controller catalog, EasySMX KeyLinker/KRLY/D10 codecs, GameSir `0x3537` HID bank codecs, Precision Response DSP curves, game scanner, official artwork cache, backups, and GitHub SHA-256 updater |
| `crates/voltgeist-transport/` | Cross-platform hardware transport for Windows & Linux (BLE GATT, HID / `hidraw`, D10 WinUSB, sysfs/PnP detection, fast battery reader, LT165 screen flashing) |
| `crates/voltgeist-pcmode/` | Virtual PC Mode engine (`ViGEmBus` on Windows, `/dev/uinput` + `evdev` on Linux), foreground game auto-switching, keyboard/mouse injection, macro playback |
| `crates/voltgeist-haptics/` | Offline 4-motor neural audio-to-haptics engine (WASAPI on Windows, PulseAudio/PipeWire on Linux) and audio-reactive RGB FFT pipeline |
| `crates/voltgeist-community/` | Community Workshop & Public Chat client (`api.voltgeist.app`), local ECDSA identity vault, and moderation rules |
| `crates/voltgeist-agent/` | 100% offline Voltgeist assistant and lighting/troubleshooting resolver |
| `src-tauri/` | Tauri v2 desktop host, async command bridge, Win32 Task Manager visibility subclass, SMTC / MPRIS media session, Discord RPC, Disconnect Watchdog, and NSIS hooks |
| `src/` | React 19 + TypeScript Studio UI, PS5 Horizon & Classic themes, 6-language i18n, and Universal iGPU Fast Mode (`src/lib/gpuTier.ts`) |
| `public/` | Controller front/rear renders, brand wallpapers, platform badges, and UI audio cues |
| `packaging/` | Linux udev rules + `install-linux.sh` installer and Windows MSIX packaging templates |

## Local Verification Checks

Run these before opening a pull request:

```powershell
# 1. Rust workspace unit tests across all crates
cargo test --workspace

# 2. TypeScript type-check and production Vite frontend bundle
npm ci
npm run build

# 3. Tauri desktop host compilation check
cargo check --manifest-path src-tauri/Cargo.toml
```

On Linux, install the Tauri system dependencies first (Debian/Ubuntu example):

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf libudev-dev libdbus-1-dev
```

## Contributing Hardware Support & Protocol Research

- Never upload proprietary manufacturer DLLs, APKs, raw unredacted captures, serial numbers, or Bluetooth MAC addresses to issues or pull requests.
- Use **Settings -> Feedback & Support -> Controller Scan** inside Voltgeist to capture sanitized hardware diagnostics when requesting new controller support.
- Never guess or add unverified hardware write packets. Every native write path must include unit tests covering frame encoding/decoding and clear documentation of whether it was verified on physical hardware or fixtures.

## Pull Requests & Licensing

- Keep commits focused, tested, and honest about what was verified on physical controllers versus automated tests.
- All contributions are licensed under **GPL-3.0-or-later** (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)).
