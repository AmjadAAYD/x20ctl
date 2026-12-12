# Frequently Asked Questions (FAQ)

## Is Voltgeist a virus? Why did Windows SmartScreen warn me?

**No. Voltgeist is 100% open-source, local-first software licensed under GPL-3.0.**

Windows Defender SmartScreen shows an *"Unknown publisher"* warning on almost every independent open-source Windows executable that does not pay annually for an Extended Validation (EV) code-signing certificate. That prompt means *"this binary is new or unsigned"*, not that malware was detected.

You can verify Voltgeist yourself:

1. **Full source code is public** right here in [`AmjadAAYD/voltgeist`](https://github.com/AmjadAAYD/voltgeist) (Rust backend + React/TypeScript UI).
2. **Reproducible CI builds & checksums:** Every official release is built from source by GitHub Actions (`.github/workflows/release.yml`) and published with `SHA256SUMS.txt`.
3. **Standard-user app:** Voltgeist does not require permanent administrator privileges, never injects into game processes, never flashes firmware, and never installs HidHide.
4. **Build it yourself:** Anyone can clone the repo and run `cargo test --workspace` and `npm run tauri build` locally.

## Which controllers are supported?

- **EasySMX (Native Protocols + PC Mode):** X20, X20 Pro (including 160x80 LCD screen studio), X10 (native KRLY BLE), D10 (native WinUSB / 2.4 GHz IMU), X15, X05 Pro, and Dune 8K.
- **GameSir (Native VID `0x3537` HID + PC Mode):** G7 Pro 8K, G7 Pro, Cyclone 2, Tarantula Pro 8K, and G7 SE (onboard memory banks, Precision Response curves, RGB/Home Ring, Eco Mode, `GAMESIR:...` share codes, and fast battery reader).
- **Xbox & Generic Controllers:** Standard Xbox Series/One/360 and XInput/evdev gamepads work with live battery/input telemetry, Smart Diagnostics, and PC Mode remapping/curves/macros.

## Is Voltgeist official EasySMX or GameSir software?

No. Voltgeist is an independent, community-built open-source alternative and is **not affiliated with EasySMX, GameSir, or Microsoft**. No manufacturer firmware or proprietary binaries are bundled.

## Does Voltgeist run on Linux?

Yes. Voltgeist provides first-class Linux support with native `/dev/hidraw*` and sysfs controller detection, `evdev` telemetry, `/dev/uinput` virtual PC Mode, PulseAudio/PipeWire audio haptics, MPRIS media controls, XDG Discord Rich Presence, Steam/Lutris/Heroic game discovery, and a one-command setup script (`packaging/linux/install-linux.sh`) for udev rules and PC Mode.

## What does Eco Battery Saver actually do?

- **On EasySMX:** Turns controller RGB LEDs off via BLE, zeroes grip/trigger motors, pauses audio haptics and FFT capture, and slows background battery polling.
- **On GameSir:** Steps wireless polling down to a power-saving 250 Hz profile, shortens idle sleep timeout to 5 minutes, dims/disables LED zones, and zeroes motors, then cleanly restores your previous settings when toggled off.

## Why is there an iGPU Fast Mode?

Many laptops and budget desktops run on Intel UHD/HD/Iris or AMD Radeon/Vega integrated graphics, where heavy glass blur (`backdrop-filter`) and WebGL background shaders cause lag. Voltgeist automatically detects integrated GPUs on launch and switches to **Fast (iGPU)** mode so clicking games, switching tabs, and editing curves stays instant. You can override this anytime in **Settings -> Appearance & Motion**.

## What is PC Mode and why is ViGEmBus optional?

Native hardware configuration writes directly to onboard controller memory on supported EasySMX and GameSir pads and needs **no extra driver**. **PC Mode** creates a virtual Xbox 360 gamepad (`ViGEmBus` on Windows, `/dev/uinput` on Linux) for advanced software curves, per-game auto-switching, keyboard/mouse bindings, and macros on any controller. You can opt in during setup or skip it entirely.

## Where did the older `.NET` (`V0.027`) version go?

The legacy C#/.NET codebase is preserved permanently on the [`legacy/v0.027-dotnet`](https://github.com/AmjadAAYD/voltgeist/tree/legacy/v0.027-dotnet) branch and in the historical GitHub Releases (`v0.017` through `v0.027`).
