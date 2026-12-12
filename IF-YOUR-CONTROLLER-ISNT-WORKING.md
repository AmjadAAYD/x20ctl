# If Your Controller Isn't Working

Quick troubleshooting guide for **EasySMX**, **GameSir**, and **Xbox / Generic** controllers on Windows and Linux.

> **Start inside the app first:** Open **Settings -> Smart Diagnosis** to run guided hardware, USB power, and driver checks, or use **Settings -> Feedback & Support -> Controller Scan** for step-by-step input verification.

## Controller does not appear in scan

- **Power & mode check:** Confirm the controller is powered on and visible in Windows (`joy.cpl` or **Settings -> Bluetooth & devices**) or Linux (`ls /dev/input/event*` and `ls /dev/hidraw*`).
- **GameSir controllers (VID `0x3537`):** Make sure the controller is in PC / XInput or native HID mode (not Switch or Android mode) when flashing onboard banks. Over 2.4 GHz or wired USB, close GameSir Nexus before applying changes so both apps do not contend for the `0xFFF0` HID interface.
- **EasySMX X20 / X20 Pro over 2.4 GHz + BLE:** You can play over the 2.4 GHz receiver while Voltgeist configures lighting and native settings over BLE. Keep your PC's Bluetooth radio turned on (no manual Windows pairing is required for KeyLinker BLE discovery).
- **Linux permissions:** Run `./packaging/linux/install-linux.sh --with-pc-mode` (or install `packaging/linux/99-voltgeist-controllers.rules` to `/etc/udev/rules.d/` and add your user to the `input` group), then **unplug and replug** the controller (or log out and back in once).

## Random mid-game disconnects (G7 Pro 8K, 2.4 GHz dongles, USB)

- Open **Studio -> Device -> Disconnect Watchdog** (or **Settings -> Smart Diagnosis**) to inspect the real-time event log and Windows **USB Selective Suspend** power audit.
- Plug 8000 Hz / 2.4 GHz receivers directly into a rear motherboard USB port instead of an unpowered front-panel hub.
- Disable USB Selective Suspend in your active Windows power plan if the Watchdog flags USB sleep dropouts.

## Battery level takes time or shows unavailable

- **GameSir (`0x3537`):** Voltgeist polls battery status within ~450 ms of connection and refreshes every 12 seconds. Wired-only pads (such as G7 SE) do not carry an internal battery.
- **EasySMX BLE:** KeyLinker reports 4-level battery brackets over BLE. Make sure Bluetooth is enabled if you are connected via 2.4 GHz dongle.
- **Xbox / Generic XInput:** Windows XInput reports 4-step battery levels for wireless Xbox pads; wired third-party XInput controllers may report wired/full status only.

## PC Mode is not working or games see double inputs

- **Windows:** Open **Studio -> PC Mode** to verify that **ViGEmBus 1.22.0** is installed. Voltgeist never installs HidHide (to keep Bluetooth stable); if a game reads both the physical pad and virtual pad simultaneously, enable Steam Input exclusion or switch to native onboard hardware banks where supported (EasySMX X20/X20 Pro/X10/D10 and GameSir models).
- **Linux:** Confirm `/dev/uinput` exists and is writable (`ls -l /dev/uinput`) and that the `uinput` kernel module is loaded (`lsmod | grep uinput`).
- **Auto-disconnect safety:** Removing your controller from your active list or quitting Voltgeist immediately tears down the virtual PC Mode gamepad so no phantom controller stays attached.

## App feels slow on integrated graphics or an older laptop

- Voltgeist automatically enables **Fast (iGPU)** mode on Intel UHD/HD/Iris, AMD Radeon/Vega integrated graphics, and low-core systems.
- You can manually switch between **Auto**, **Fast (iGPU)**, **Balanced**, and **Full Visuals** anytime under **Settings -> Appearance & Motion -> Graphics & Performance Mode**.

## Hardware factory reset & firmware notes

- **Voltgeist never flashes firmware.** If you need to upgrade or downgrade manufacturer firmware, open **Settings -> Feedback & Support -> Controller Scan** and select the firmware option for direct, model-specific official instructions.
- **EasySMX X20 / X20 Pro hardware reset:** Hold **C** on the controller for 5 seconds to restore factory onboard defaults.
- **App reset:** Delete `%LocalAppData%\Voltgeist` (Windows) or `~/.config/voltgeist` (Linux), or use **Settings -> Reset** inside Voltgeist.
