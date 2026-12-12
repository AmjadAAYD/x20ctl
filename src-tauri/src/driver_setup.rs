//! Bluetooth-safe PC Mode driver management and 1-click HidHide / Bluetooth stack repair.
//!
//! Voltgeist keeps its main installer and Microsoft Store MSIX 100% driver-free. When a user opts into
//! virtual Xbox 360 gamepad output, this module downloads and SHA-256-verifies ONLY the Microsoft
//! WHQL-signed ViGEmBus 1.22.0 bus driver (which never touches Bluetooth or HIDClass UpperFilters).
//! For users whose Bluetooth was previously disrupted by HidHide, it also provides a safe 1-click
//! repair that turns off HidHide cloaking, strips only `HidHide` from class UpperFilters, and
//! restarts the Windows Bluetooth service without harming other system filters.

use std::fs;
use std::path::Path;
use std::process::Command;

use serde::{Deserialize, Serialize};
use voltgeist_pcmode::probe_driver_environment;
use voltgeist_protocol::updater::sha256_hex;

pub const VIGEMBUS_INSTALLER_NAME: &str = "ViGEmBus_1.22.0_x64_x86_arm64.exe";
pub const VIGEMBUS_DOWNLOAD_URL: &str =
    "https://github.com/nefarius/ViGEmBus/releases/download/v1.22.0/ViGEmBus_1.22.0_x64_x86_arm64.exe";
pub const VIGEMBUS_PINNED_SHA256: &str =
    "89220a7865076b342892f98865f3499fb7c4cfd673159e89d352c360fd014c6a";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PcDriverHealth {
    pub vigembus_installed: bool,
    pub hidhide_installed: bool,
    pub hidhide_in_upper_filters: bool,
    pub bluetooth_filter_risk: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverActionResult {
    pub ok: bool,
    pub reboot_recommended: bool,
    pub message: String,
    pub health: PcDriverHealth,
}

#[cfg(target_os = "windows")]
fn query_hid_upper_filters_has_hidhide() -> bool {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let out = Command::new("reg.exe")
        .args([
            "query",
            r"HKLM\SYSTEM\CurrentControlSet\Control\Class\{745a17a0-74d3-11d0-b6fe-00a0c90f57da}",
            "/v",
            "UpperFilters",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    match out {
        Ok(o) if o.status.success() => {
            String::from_utf8_lossy(&o.stdout)
                .to_ascii_lowercase()
                .contains("hidhide")
        }
        _ => false,
    }
}

#[cfg(not(target_os = "windows"))]
fn query_hid_upper_filters_has_hidhide() -> bool {
    false
}

pub fn probe_pc_driver_health() -> PcDriverHealth {
    let probe = probe_driver_environment();
    let in_filters = query_hid_upper_filters_has_hidhide();
    let orphan_risk = in_filters && !probe.hidhide_installed;
    let summary = if orphan_risk {
        "Warning: Orphan HidHide entry detected in HID UpperFilters (may block Bluetooth). Click Repair Bluetooth.".into()
    } else if probe.vigembus_installed && in_filters {
        "ViGEmBus ready (BT-safe) · HidHide filter present (use Repair if Bluetooth stops working).".into()
    } else if probe.vigembus_installed {
        "ViGEmBus WHQL driver ready · Zero HidHide filters · Bluetooth clean.".into()
    } else {
        "SendInput Mouse/Keyboard ready · Install ViGEmBus (BT-safe) for virtual Xbox 360 pad output.".into()
    };

    PcDriverHealth {
        vigembus_installed: probe.vigembus_installed,
        hidhide_installed: probe.hidhide_installed,
        hidhide_in_upper_filters: in_filters,
        bluetooth_filter_risk: in_filters,
        summary,
    }
}

#[cfg(target_os = "windows")]
pub fn install_vigembus_driver() -> DriverActionResult {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let before = probe_pc_driver_health();
    if before.vigembus_installed {
        return DriverActionResult {
            ok: true,
            reboot_recommended: false,
            message: "ViGEmBus (WHQL-signed, Bluetooth-safe) is already installed and ready.".into(),
            health: before,
        };
    }

    let dir = std::env::temp_dir().join("Voltgeist-Drivers");
    let _ = fs::create_dir_all(&dir);
    let dest = dir.join(VIGEMBUS_INSTALLER_NAME);

    let mut need_download = true;
    if dest.is_file() {
        if let Ok(existing) = fs::read(&dest) {
            if sha256_hex(&existing).eq_ignore_ascii_case(VIGEMBUS_PINNED_SHA256) {
                need_download = false;
            }
        }
    }

    if need_download {
        let dl = Command::new("curl")
            .args([
                "--fail",
                "--location",
                "--silent",
                "--show-error",
                "--max-time",
                "90",
                "-H",
                "User-Agent: Voltgeist/0.27",
                "-o",
            ])
            .arg(&dest)
            .arg(VIGEMBUS_DOWNLOAD_URL)
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        match dl {
            Ok(out) if out.status.success() => {}
            Ok(out) => {
                let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                return DriverActionResult {
                    ok: false,
                    reboot_recommended: false,
                    message: format!("Could not download ViGEmBus installer: {err}"),
                    health: probe_pc_driver_health(),
                };
            }
            Err(e) => {
                return DriverActionResult {
                    ok: false,
                    reboot_recommended: false,
                    message: format!("Could not run curl to fetch ViGEmBus: {e}"),
                    health: probe_pc_driver_health(),
                };
            }
        }
    }

    let bytes = match fs::read(&dest) {
        Ok(b) => b,
        Err(e) => {
            return DriverActionResult {
                ok: false,
                reboot_recommended: false,
                message: format!("Downloaded installer could not be read: {e}"),
                health: probe_pc_driver_health(),
            };
        }
    };
    let actual_sha = sha256_hex(&bytes);
    if !actual_sha.eq_ignore_ascii_case(VIGEMBUS_PINNED_SHA256) {
        let _ = fs::remove_file(&dest);
        return DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: format!(
                "SHA-256 verification failed for ViGEmBus installer (expected {VIGEMBUS_PINNED_SHA256}, got {actual_sha}). File deleted."
            ),
            health: probe_pc_driver_health(),
        };
    }

    let escaped_path = dest.to_string_lossy().replace('\'', "''");
    let ps_cmd = format!(
        "$p = Start-Process -FilePath '{escaped_path}' -ArgumentList '/quiet /norestart' -Verb RunAs -PassThru -Wait; exit $p.ExitCode"
    );
    let run = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &ps_cmd,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let after = probe_pc_driver_health();
    match run {
        Ok(out) if out.status.success() || after.vigembus_installed => DriverActionResult {
            ok: true,
            reboot_recommended: !after.vigembus_installed,
            message: if after.vigembus_installed {
                "ViGEmBus installed and SHA-256 verified (Bluetooth untouched, zero HidHide installed). Virtual Xbox 360 output is live.".into()
            } else {
                "ViGEmBus setup completed. Restart Windows once if virtual pad output does not appear immediately.".into()
            },
            health: after,
        },
        Ok(out) => {
            let code = out.status.code().unwrap_or(-1);
            DriverActionResult {
                ok: false,
                reboot_recommended: false,
                message: format!(
                    "ViGEmBus installer exited with code {code} (or UAC prompt was cancelled). Nothing else was modified."
                ),
                health: after,
            }
        }
        Err(e) => DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: format!("Could not launch elevated ViGEmBus setup: {e}"),
            health: after,
        },
    }
}

#[cfg(target_os = "linux")]
pub fn install_vigembus_driver() -> DriverActionResult {
    // On Linux, PC Mode uses the kernel's built-in /dev/uinput + udev rules (zero third-party drivers).
    let rules = r#"# Voltgeist controller & PC Mode udev rules
KERNEL=="uinput", MODE="0660", GROUP="input", TAG+="uaccess"
SUBSYSTEM=="hidraw", ATTRS{idVendor}=="3537", MODE="0660", TAG+="uaccess"
SUBSYSTEM=="usb", ATTR{idVendor}=="3537", MODE="0660", TAG+="uaccess"
SUBSYSTEM=="hidraw", ATTRS{idVendor}=="413d", MODE="0660", TAG+="uaccess"
SUBSYSTEM=="usb", ATTR{idVendor}=="413d", MODE="0660", TAG+="uaccess"
SUBSYSTEM=="usb", ATTR{idVendor}=="2345", ATTR{idProduct}=="e062", MODE="0660", TAG+="uaccess"
SUBSYSTEM=="tty", ATTRS{idVendor}=="eeef", ATTRS{idProduct}=="268a", MODE="0660", TAG+="uaccess"
"#;
    let tmp = std::env::temp_dir().join("99-voltgeist-controllers.rules");
    if let Err(e) = fs::write(&tmp, rules) {
        return DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: format!("Could not write temporary udev rules: {e}"),
            health: probe_pc_driver_health(),
        };
    }
    let script = format!(
        "install -m 644 '{}' /etc/udev/rules.d/99-voltgeist-controllers.rules && \
         printf 'uinput\\n' > /etc/modules-load.d/voltgeist-uinput.conf && \
         modprobe uinput && \
         udevadm control --reload-rules && udevadm trigger",
        tmp.to_string_lossy().replace('\'', "'\\''")
    );
    let out = Command::new("pkexec").args(["sh", "-c", &script]).output();
    let _ = fs::remove_file(&tmp);
    let after = probe_pc_driver_health();
    match out {
        Ok(o) if o.status.success() => DriverActionResult {
            ok: true,
            reboot_recommended: false,
            message: "Installed Linux PC Mode uinput module and controller udev rules. Replug your controller if it was already connected.".into(),
            health: after,
        },
        Ok(o) => DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: format!(
                "Linux udev/uinput setup cancelled or failed (exit {:?}). You can also run packaging/linux/install-linux.sh --with-pc-mode.",
                o.status.code()
            ),
            health: after,
        },
        Err(e) => DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: format!("pkexec unavailable ({e}). Run packaging/linux/install-linux.sh --with-pc-mode with sudo."),
            health: after,
        },
    }
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn install_vigembus_driver() -> DriverActionResult {
    DriverActionResult {
        ok: false,
        reboot_recommended: false,
        message: "Virtual controller driver setup requires Windows or Linux.".into(),
        health: probe_pc_driver_health(),
    }
}

#[cfg(target_os = "windows")]
pub fn repair_bluetooth_and_hidhide() -> DriverActionResult {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    // Step 1: Turn off active HidHide cloaking cleanly if HidHideCLI is present
    let prog_files = std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into());
    for rel in [
        r"Nefarius Software Solutions\HidHide\x64\HidHideCLI.exe",
        r"Nefarius Software Solutions\HidHide\HidHideCLI.exe",
    ] {
        let cli = Path::new(&prog_files).join(rel);
        if cli.is_file() {
            let _ = Command::new(&cli)
                .arg("--cloak-off")
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            break;
        }
    }

    // Step 2: Safely strip ONLY `HidHide` from HIDClass / XboxComposite UpperFilters & restart Bluetooth service
    let repair_script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$paths = @(
  'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{745a17a0-74d3-11d0-b6fe-00a0c90f57da}',
  'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{d61ca365-5af4-4486-998b-9db4734c6ca3}'
)
$removed = $false
foreach ($p in $paths) {
  if (Test-Path $p) {
    $vals = (Get-ItemProperty -Path $p -Name UpperFilters -ErrorAction SilentlyContinue).UpperFilters
    if ($vals) {
      $filtered = @($vals | Where-Object { $_ -and ($_ -notmatch '^HidHide$') })
      if ($filtered.Count -ne $vals.Count) {
        if ($filtered.Count -eq 0) {
          Remove-ItemProperty -Path $p -Name UpperFilters -Force
        } else {
          Set-ItemProperty -Path $p -Name UpperFilters -Value ([string[]]$filtered) -Type MultiString
        }
        $removed = $true
      }
    }
  }
}
Restart-Service -Name bthserv -Force -ErrorAction SilentlyContinue
if ($removed) { exit 10 } else { exit 0 }
"#;

    let script_path = std::env::temp_dir().join("voltgeist_bt_hidhide_repair.ps1");
    if let Err(e) = fs::write(&script_path, repair_script) {
        return DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: format!("Could not prepare Bluetooth repair script: {e}"),
            health: probe_pc_driver_health(),
        };
    }

    let escaped = script_path.to_string_lossy().replace('\'', "''");
    let elevate = format!(
        "$p = Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{escaped}\"' -Verb RunAs -PassThru -Wait; exit $p.ExitCode"
    );
    let out = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &elevate,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    let _ = fs::remove_file(&script_path);

    let after = probe_pc_driver_health();
    match out {
        Ok(o) if o.status.code() == Some(10) => DriverActionResult {
            ok: true,
            reboot_recommended: true,
            message: "Removed HidHide from Windows HID UpperFilters and restarted Bluetooth service. Reboot once to restore Bluetooth fully.".into(),
            health: after,
        },
        Ok(o) if o.status.success() => DriverActionResult {
            ok: true,
            reboot_recommended: false,
            message: "HID UpperFilters are clean (no HidHide filter found) and Bluetooth Support Service was refreshed.".into(),
            health: after,
        },
        Ok(o) => DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: format!(
                "Bluetooth repair cancelled or stopped (exit {:?}). No registry keys were altered.",
                o.status.code()
            ),
            health: after,
        },
        Err(e) => DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: format!("Could not run elevated Bluetooth repair: {e}"),
            health: after,
        },
    }
}

#[cfg(target_os = "linux")]
pub fn repair_bluetooth_and_hidhide() -> DriverActionResult {
    let out = Command::new("pkexec")
        .args([
            "sh",
            "-c",
            "udevadm control --reload-rules && udevadm trigger && systemctl restart bluetooth || true",
        ])
        .output();
    let after = probe_pc_driver_health();
    match out {
        Ok(o) if o.status.success() => DriverActionResult {
            ok: true,
            reboot_recommended: false,
            message: "Reloaded Linux udev controller rules and restarted the BlueZ Bluetooth service.".into(),
            health: after,
        },
        _ => DriverActionResult {
            ok: false,
            reboot_recommended: false,
            message: "Could not restart BlueZ/udev via pkexec. Run: sudo systemctl restart bluetooth".into(),
            health: after,
        },
    }
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn repair_bluetooth_and_hidhide() -> DriverActionResult {
    DriverActionResult {
        ok: false,
        reboot_recommended: false,
        message: "Bluetooth repair requires Windows or Linux.".into(),
        health: probe_pc_driver_health(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vigembus_sha256_pin_is_valid_64_hex_chars() {
        assert_eq!(VIGEMBUS_PINNED_SHA256.len(), 64);
        assert!(VIGEMBUS_PINNED_SHA256.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn driver_health_probe_runs_without_panic() {
        let health = probe_pc_driver_health();
        assert!(!health.summary.is_empty());
    }
}
