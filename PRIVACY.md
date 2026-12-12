# Privacy Notice

Voltgeist is **local first**: it requires no account, collects zero background telemetry, and stores your controller setups, drafts, and diagnostic logs on your own device.

## Website and Workshop

The main site remembers the last opening controller image in local storage. The LCD editor creates PNG and GIF files in your browser. Cloudflare handles web traffic and request protection. Downloads go to GitHub, which provides aggregate release file counts. The website displays public Workshop handles, badge information and published work. Joining is optional. Avoid sharing personal information in public submissions. The owner area uses Cloudflare Access.

## What stays on your computer

- **Setups, drafts & PC Mode profiles:** Button assignments, stick and trigger curves, macros, RGB lighting presets, keyboard/mouse bindings, vibration calibration, and preferences stay locally in `%LocalAppData%\Voltgeist` on Windows or `~/.config/voltgeist` / `~/.local/share/voltgeist` on Linux.
- **Local game library & official artwork cache:** Voltgeist scans local launcher manifests (Steam, Epic, Riot, HoYoPlay, Xbox on Windows; Steam, Lutris, Heroic on Linux) on your machine so you can launch games and attach per-game controller profiles. Your installed game list is never uploaded. Official store key art is cached locally under `%LocalAppData%\Voltgeist\wallpaper-cache` (or `~/.cache/voltgeist`) with a 500 MB automatic LRU cap.
- **100% offline Voltgeist:** Phrase matching, typo correction, lighting guidance, and local diagnostics run completely offline in Rust with zero external AI API calls.
- **Smart Diagnostics & Disconnect Watchdog:** Hardware probes, stick/trigger telemetry, USB power checks, and disconnect flight-recorder reports stay local on disk unless you explicitly export or submit them.

## Optional network requests (user-controlled)

Voltgeist makes outbound network requests only in these opt-in or toggleable cases:

1. **GitHub update check (toggleable):** When **Check for Updates at Startup** is enabled in Settings, Voltgeist queries the public GitHub Releases API for `AmjadAAYD/voltgeist` and verifies downloaded updates against `SHA256SUMS.txt`. You can disable automatic checks anytime in **Settings -> Updates**.
2. **Community Workshop & Public Chat (opt-in):** Browsing community setups, claiming a handle, voting, or posting in public channels connects to the Voltgeist Community Worker (`api.voltgeist.app`). You can use Voltgeist completely offline without ever claiming a handle.
3. **Optional PC Mode driver download (user-confirmed):** On Windows, if you explicitly opt in to install the ViGEmBus driver during setup or inside Studio, Voltgeist downloads the Microsoft WHQL-signed `ViGEmBus 1.22.0` release from GitHub and verifies its exact SHA-256 digest before running it.
4. **Opt-in Feedback & Controller Scan reports:** Submitting a Feedback ticket or Controller Scan report previews the sanitized summary first and sends only after your confirmation.
5. **External links you click:** Links to GitHub, troubleshooting guides, or store pages open in your default browser only when you click them.

## What is stripped from diagnostic exports

Diagnostic and Controller Scan exports strip local OS usernames, full Windows/Linux home directory paths, controller serial numbers, and Bluetooth MAC addresses by default.

## Data removal

All local Voltgeist data can be deleted anytime by removing `%LocalAppData%\Voltgeist` (Windows) or `~/.config/voltgeist` and `~/.cache/voltgeist` (Linux), or by using **Settings -> Reset** inside the app.
