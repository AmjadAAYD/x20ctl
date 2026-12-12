# Security Policy

## Supported Version

The active development line is **V0.028** (Rust + Tauri v2 on `main`). The archived `.NET` release line (`V0.027`) is preserved on branch [`legacy/v0.027-dotnet`](https://github.com/AmjadAAYD/voltgeist/tree/legacy/v0.027-dotnet) for reference only and no longer receives feature backports.

## Reporting a Vulnerability

If you discover a security issue, unsafe privilege boundary, credential/data leak, updater verification bypass, or malformed-input crash:

1. **Do not** open a public GitHub issue containing exploit payloads or private hardware captures.
2. Report it privately through GitHub **Security Advisories** on [`AmjadAAYD/voltgeist`](https://github.com/AmjadAAYD/voltgeist/security/advisories).
3. Include reproduction steps, affected OS (Windows or Linux), affected component (Tauri host, Rust crates, updater, installer, or Community client), and sanitized logs with usernames/serials removed.

## Release Verification & Safety Guarantees

- **100% open-source builds & SHA-256 verification:** Release installers and portable binaries are built cleanly from source via `.github/workflows/release.yml` and published with `SHA256SUMS.txt`. The in-app updater verifies download size and exact SHA-256 digest before performing an atomic `.old` executable swap.
- **No firmware flashing:** Voltgeist **never flashes controller firmware**. Native configuration writes are strictly bounded to verified protocol commands for supported EasySMX and GameSir models.
- **Bluetooth-safe PC Mode without HidHide:** On Windows, optional PC Mode installs only Microsoft WHQL-signed `ViGEmBus 1.22.0` verified by pinned SHA-256 (`89220a7865076b342892f98865f3499fb7c4cfd673159e89d352c360fd014c6a`). Voltgeist **never installs HidHide** and never modifies kernel USB filter stacks unexpectedly.
- **Standard-user execution:** Voltgeist runs as a normal standard-user desktop app on both Windows and Linux. On Linux, hardware HID and `/dev/uinput` access is granted via standard user-group udev rules (`packaging/linux/99-voltgeist-controllers.rules`).
- **Offline Voltgeist:** Local assistant lookups and hardware diagnostics execute strictly on-device with zero telemetry or remote LLM calls.
