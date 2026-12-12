//! Live Controller Disconnect Watchdog ("Black Box" Flight Recorder) & Windows USB Power Audit.
//!
//! Designed to pinpoint why high-polling (up to 8000 Hz) and wireless controllers such as the
//! GameSir G7 Pro 8K, Cyclone 2, or EasySMX X20/X20 Pro randomly turn off, disconnect, and
//! reconnect mid-game on Windows:
//! - Simultaneously tracks Windows USB PnP presence (`cfgmgr32.dll`), XInput packet continuity,
//!   battery level, and WASAPI haptics load to separate USB host/port/cable resets from wireless
//!   RF interference, controller firmware watchdog reboots, or battery/rumble voltage sags.
//! - Audits Windows active Power Plan USB Selective Suspend (AC/DC) and per-device
//!   `EnhancedPowerManagementEnabled` registry flags.
//! - Queries recent Windows `USBXHCI`, `USBHUB3`, and `Kernel-PnP` System Event Log warnings
//!   on demand and exports a clean diagnostic report.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use voltgeist_haptics::WasapiHapticsRuntime;
use voltgeist_protocol::AppState;
use voltgeist_transport::{classify_pnp_instances, enumerate_pnp_instance_ids, poll_all_xinput_slots};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DisconnectCause {
    UsbHostOrPortReset,
    WirelessLinkOrFirmwareReset,
    BatteryOrRumbleBrownout,
    WindowsPowerSuspend,
    UnknownDrop,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DisconnectEvent {
    pub id: u64,
    pub dropped_at_epoch: u64,
    pub reconnected_at_epoch: Option<u64>,
    pub offline_duration_ms: u64,
    pub controller_name: String,
    pub polling_hz: u16,
    pub battery_pct: Option<u8>,
    pub usb_dongle_stayed_mounted: bool,
    pub was_haptics_active: bool,
    pub usb_power_suspend_active: bool,
    pub max_pre_drop_gap_ms: u64,
    pub cause: DisconnectCause,
    pub cause_label: String,
    pub summary: String,
    pub fix_hint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsbPowerAuditCheck {
    pub id: String,
    pub label: String,
    pub status: String, // "ok" | "warning" | "info"
    pub detail: String,
    pub recommendation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowsUsbSystemEvent {
    pub timestamp: String,
    pub provider: String,
    pub event_id: u32,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct DisconnectWatchdogSnapshot {
    pub monitoring: bool,
    pub started_at_epoch: Option<u64>,
    pub uptime_secs: u64,
    pub total_drops: u32,
    pub currently_dropped: bool,
    pub usb_links_detected: usize,
    pub xinput_active_slots: usize,
    pub active_controller_name: String,
    pub active_polling_hz: u16,
    pub max_packet_gap_ms: u64,
    pub micro_stalls_over_250ms: u32,
    pub usb_selective_suspend_ac: Option<bool>,
    pub usb_selective_suspend_dc: Option<bool>,
    pub device_power_mgmt_flagged: Vec<String>,
    pub audit_checks: Vec<UsbPowerAuditCheck>,
    pub windows_usb_events: Vec<WindowsUsbSystemEvent>,
    pub events: Vec<DisconnectEvent>,
    pub last_audit_epoch: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportedDiagnosticReport {
    pub saved_path: String,
    pub content: String,
}

fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Debug, Clone)]
pub struct DropClassificationInput {
    pub usb_dongle_stayed_mounted: bool,
    pub battery_pct: Option<u8>,
    pub was_haptics_active: bool,
    pub usb_power_suspend_active: bool,
    pub polling_hz: u16,
    pub offline_duration_ms: u64,
}

/// Classifies the most likely root cause of a mid-game controller disconnect from real telemetry.
pub fn classify_disconnect_cause(
    input: &DropClassificationInput,
) -> (DisconnectCause, String, String, String) {
    if !input.usb_dongle_stayed_mounted {
        if input.usb_power_suspend_active {
            return (
                DisconnectCause::WindowsPowerSuspend,
                "Windows USB Power Suspend / Hub Reset".into(),
                format!(
                    "The USB controller/receiver vanished from Windows PnP for {:.1}s while Windows USB power saving was active.",
                    input.offline_duration_ms as f64 / 1000.0
                ),
                "Disable USB Selective Suspend in your Windows Power Plan and uncheck 'Allow the computer to turn off this device to save power' on the USB Root Hub in Device Manager.".into(),
            );
        }
        let hz_note = if input.polling_hz >= 4000 {
            format!(
                " At {} Hz, rear motherboard USB 2.0/dedicated root ports avoid xHCI hub bandwidth resets.",
                input.polling_hz
            )
        } else {
            String::new()
        };
        return (
            DisconnectCause::UsbHostOrPortReset,
            "USB Port, Cable, or xHCI Host Reset".into(),
            format!(
                "The physical USB device disappeared from Windows and re-enumerated after {:.1}s.",
                input.offline_duration_ms as f64 / 1000.0
            ),
            format!(
                "Plug directly into a rear motherboard USB port (avoid front-panel headers and unpowered USB hubs) and test another USB-C cable.{hz_note}"
            ),
        );
    }

    if input.battery_pct.map(|b| b <= 20).unwrap_or(false)
        || (input.was_haptics_active && input.battery_pct.map(|b| b <= 35).unwrap_or(false))
    {
        let bat = input
            .battery_pct
            .map(|b| format!("{b}%"))
            .unwrap_or_else(|| "low".into());
        return (
            DisconnectCause::BatteryOrRumbleBrownout,
            "Battery / Motor Voltage Sag".into(),
            format!(
                "The USB receiver stayed online in Windows while the pad dropped for {:.1}s at {bat} battery{}.",
                input.offline_duration_ms as f64 / 1000.0,
                if input.was_haptics_active {
                    " during active rumble/haptics"
                } else {
                    ""
                }
            ),
            "Recharge the controller above 50% or lower motor intensity / enable Eco Mode to prevent voltage brownouts under peak rumble draw.".into(),
        );
    }

    if input.usb_dongle_stayed_mounted {
        let hz_tip = if input.polling_hz >= 4000 {
            format!(
                " Also try stepping polling from {} Hz down to 2000 Hz or 1000 Hz to test if firmware RF/USB watchdog resets stop.",
                input.polling_hz
            )
        } else {
            String::new()
        };
        return (
            DisconnectCause::WirelessLinkOrFirmwareReset,
            "Wireless RF Drop or Controller Firmware Reboot".into(),
            format!(
                "The USB receiver stayed mounted in Windows the entire time, while the controller link dropped for {:.1}s and reconnected.",
                input.offline_duration_ms as f64 / 1000.0
            ),
            format!(
                "Move the 2.4 GHz dongle away from active USB 3.0 ports, external SSDs, and Wi-Fi routers using a short USB 2.0 extension cable.{hz_tip}"
            ),
        );
    }

    (
        DisconnectCause::UnknownDrop,
        "Unclassified Controller Drop".into(),
        format!(
            "Controller disconnected for {:.1}s and reconnected.",
            input.offline_duration_ms as f64 / 1000.0
        ),
        "Run the Full USB Power Audit and export the diagnostic log after reproducing one drop.".into(),
    )
}

/// Parses `powercfg /q SCHEME_CURRENT 2a737441-... 48e6b7a6-...` output for AC & DC USB Selective Suspend.
/// Returns `(ac_enabled, dc_enabled)` where `Some(true)` = Enabled (0x00000001) and `Some(false)` = Disabled (0x00000000).
pub fn parse_powercfg_usb_suspend_output(stdout: &str) -> (Option<bool>, Option<bool>) {
    let mut ac: Option<bool> = None;
    let mut dc: Option<bool> = None;
    for line in stdout.lines() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.contains("current ac power setting index") {
            if let Some(hex) = trimmed.rsplit(':').next() {
                let clean = hex.trim().trim_start_matches("0x").trim_start_matches("0X");
                if let Ok(val) = u32::from_str_radix(clean, 16) {
                    ac = Some(val != 0);
                }
            }
        } else if lower.contains("current dc power setting index") {
            if let Some(hex) = trimmed.rsplit(':').next() {
                let clean = hex.trim().trim_start_matches("0x").trim_start_matches("0X");
                if let Ok(val) = u32::from_str_radix(clean, 16) {
                    dc = Some(val != 0);
                }
            }
        }
    }
    (ac, dc)
}

#[cfg(target_os = "windows")]
fn run_hidden_command(program: &str, args: &[&str]) -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let output = std::process::Command::new(program)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !output.status.success() && output.stdout.is_empty() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

#[cfg(target_os = "linux")]
fn run_hidden_command(program: &str, args: &[&str]) -> Option<String> {
    let output = std::process::Command::new(program).args(args).output().ok()?;
    if !output.status.success() && output.stdout.is_empty() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn run_hidden_command(_program: &str, _args: &[&str]) -> Option<String> {
    None
}

fn query_usb_selective_suspend() -> (Option<bool>, Option<bool>) {
    #[cfg(target_os = "windows")]
    {
        let Some(out) = run_hidden_command(
            "powercfg",
            &[
                "/q",
                "SCHEME_CURRENT",
                "2a737441-1930-4402-8d77-b2bebba308a3",
                "48e6b7a6-50f5-4782-a5d4-53bb8f07e226",
            ],
        ) else {
            return (None, None);
        };
        return parse_powercfg_usb_suspend_output(&out);
    }
    #[cfg(target_os = "linux")]
    {
        // Linux kernel global usbcore autosuspend: -1 disables autosuspend, >=0 enables it
        if let Ok(raw) = std::fs::read_to_string("/sys/module/usbcore/parameters/autosuspend") {
            let trimmed = raw.trim();
            if let Ok(secs) = trimmed.parse::<i32>() {
                let enabled = secs >= 0;
                return (Some(enabled), Some(enabled));
            }
        }
        return (None, None);
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        (None, None)
    }
}

fn query_controller_registry_power_flags(pnp_ids: &[String]) -> Vec<String> {
    let mut flagged = Vec::new();
    #[cfg(target_os = "windows")]
    {
        let mut checked = 0usize;
        for id in pnp_ids {
            let up = id.to_ascii_uppercase();
            if !(up.starts_with("USB\\VID_3537")
                || up.starts_with("USB\\VID_413D")
                || up.starts_with("USB\\VID_045E&PID_028E")
                || up.starts_with("USB\\VID_2345&PID_E062"))
            {
                continue;
            }
            if checked >= 6 {
                break;
            }
            checked += 1;
            let reg_path = format!(
                r"HKLM\SYSTEM\CurrentControlSet\Enum\{}\Device Parameters",
                id
            );
            if let Some(out) = run_hidden_command("reg", &["query", &reg_path]) {
                let lo = out.to_ascii_lowercase();
                if lo.contains("enhancedpowermanagementenabled") && lo.contains("0x1") {
                    flagged.push(format!("{id} (EnhancedPowerManagementEnabled=1)"));
                } else if lo.contains("selectivesuspendenabled") && lo.contains("0x1") {
                    flagged.push(format!("{id} (SelectiveSuspendEnabled=1)"));
                }
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        let _ = pnp_ids;
        if let Ok(entries) = std::fs::read_dir("/sys/bus/usb/devices") {
            for entry in entries.flatten() {
                let dir = entry.path();
                let vid = std::fs::read_to_string(dir.join("idVendor"))
                    .unwrap_or_default()
                    .trim()
                    .to_ascii_lowercase();
                if !matches!(vid.as_str(), "3537" | "413d" | "2345" | "045e") {
                    continue;
                }
                let ctrl = std::fs::read_to_string(dir.join("power/control"))
                    .unwrap_or_default()
                    .trim()
                    .to_ascii_lowercase();
                if ctrl == "auto" {
                    let pid = std::fs::read_to_string(dir.join("idProduct"))
                        .unwrap_or_default()
                        .trim()
                        .to_ascii_uppercase();
                    flagged.push(format!(
                        "USB VID_{} PID_{} ({}/power/control=auto)",
                        vid.to_ascii_uppercase(),
                        pid,
                        entry.file_name().to_string_lossy()
                    ));
                }
            }
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    let _ = pnp_ids;
    flagged
}

fn query_recent_windows_usb_events() -> Vec<WindowsUsbSystemEvent> {
    let mut events = Vec::new();
    #[cfg(target_os = "windows")]
    {
        // Query up to 5 recent Warning/Error/Critical System events from USBXHCI, USBHUB3, or Kernel-PnP (last 24h)
        let xpath = "*[System[(Provider[@Name='USBXHCI' or @Name='USBHUB3' or @Name='Microsoft-Windows-Kernel-PnP']) and (Level=1 or Level=2 or Level=3) and TimeCreated[timediff(@SystemTime) <= 86400000]]]";
        if let Some(out) = run_hidden_command(
            "wevtutil",
            &["qe", "System", "/q", xpath, "/c:5", "/rd:true", "/f:text"],
        ) {
            let mut cur_provider = String::new();
            let mut cur_ts = String::new();
            let mut cur_id: u32 = 0;
            let mut cur_desc = String::new();
            let mut in_desc = false;

            let flush_event = |events: &mut Vec<WindowsUsbSystemEvent>,
                               provider: &mut String,
                               ts: &mut String,
                               id: &mut u32,
                               desc: &mut String| {
                if !provider.is_empty() || *id > 0 {
                    events.push(WindowsUsbSystemEvent {
                        timestamp: ts.trim().to_string(),
                        provider: provider.trim().to_string(),
                        event_id: *id,
                        message: desc.trim().chars().take(220).collect(),
                    });
                }
                provider.clear();
                ts.clear();
                *id = 0;
                desc.clear();
            };

            for raw_line in out.lines() {
                let line = raw_line.trim();
                if line.starts_with("Event[") {
                    flush_event(&mut events, &mut cur_provider, &mut cur_ts, &mut cur_id, &mut cur_desc);
                    in_desc = false;
                } else if let Some(v) = line.strip_prefix("Source:") {
                    cur_provider = v.trim().to_string();
                } else if let Some(v) = line.strip_prefix("Date:") {
                    cur_ts = v.trim().to_string();
                } else if let Some(v) = line.strip_prefix("Event ID:") {
                    cur_id = v.trim().parse::<u32>().unwrap_or(0);
                } else if line.starts_with("Description:") {
                    in_desc = true;
                } else if in_desc && !line.is_empty() && cur_desc.len() < 220 {
                    if !cur_desc.is_empty() {
                        cur_desc.push(' ');
                    }
                    cur_desc.push_str(line);
                }
            }
            flush_event(&mut events, &mut cur_provider, &mut cur_ts, &mut cur_id, &mut cur_desc);
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Some(out) = run_hidden_command(
            "journalctl",
            &["-k", "--since", "24 hours ago", "--no-pager", "-n", "120"],
        ) {
            for line in out.lines().rev() {
                let lo = line.to_ascii_lowercase();
                if (lo.contains("usb") || lo.contains("xhci"))
                    && (lo.contains("disconnect")
                        || lo.contains("reset")
                        || lo.contains("error")
                        || lo.contains("over-current")
                        || lo.contains("device not accepting"))
                {
                    events.push(WindowsUsbSystemEvent {
                        timestamp: line.split_whitespace().take(3).collect::<Vec<_>>().join(" "),
                        provider: "Linux Kernel USB / xHCI".into(),
                        event_id: 0,
                        message: line.chars().take(220).collect(),
                    });
                    if events.len() >= 5 {
                        break;
                    }
                }
            }
        }
    }
    events
}

pub fn format_diagnostic_report(snapshot: &DisconnectWatchdogSnapshot) -> String {
    let mut lines = Vec::new();
    lines.push("Voltgeist Controller Disconnect & USB Stability Report".to_string());
    lines.push("===================================================".to_string());
    lines.push(format!(
        "Active Controller: {}",
        if snapshot.active_controller_name.is_empty() {
            "None detected"
        } else {
            &snapshot.active_controller_name
        }
    ));
    lines.push(format!(
        "Polling Rate: {} Hz | USB Links: {} | Active XInput Slots: {}",
        snapshot.active_polling_hz, snapshot.usb_links_detected, snapshot.xinput_active_slots
    ));
    lines.push(format!(
        "Watchdog Status: {} | Session Drops: {} | Max Packet Gap: {} ms | Micro-Stalls (>250ms): {}",
        if snapshot.monitoring { "Armed" } else { "Standby" },
        snapshot.total_drops,
        snapshot.max_packet_gap_ms,
        snapshot.micro_stalls_over_250ms
    ));
    lines.push(format!(
        "USB Selective Suspend (AC / DC): {} / {}",
        match snapshot.usb_selective_suspend_ac {
            Some(true) => "ENABLED (Warning)",
            Some(false) => "Disabled (OK)",
            None => "Unknown",
        },
        match snapshot.usb_selective_suspend_dc {
            Some(true) => "ENABLED (Warning)",
            Some(false) => "Disabled (OK)",
            None => "Unknown",
        }
    ));
    lines.push(String::new());
    lines.push("USB & Power Audit Checks:".to_string());
    if snapshot.audit_checks.is_empty() {
        lines.push("  (No audit run yet)".to_string());
    } else {
        for c in &snapshot.audit_checks {
            lines.push(format!(
                "  [{}] {}: {} -> {}",
                c.status.to_ascii_uppercase(),
                c.label,
                c.detail,
                c.recommendation
            ));
        }
    }
    lines.push(String::new());
    lines.push("Recorded Disconnect Events:".to_string());
    if snapshot.events.is_empty() {
        lines.push("  (Zero mid-game disconnects recorded in current session)".to_string());
    } else {
        for ev in &snapshot.events {
            lines.push(format!(
                "  #{} [epoch {}] {} ({} Hz, bat {:?}) | Offline: {:.1}s | Dongle stayed mounted: {} | Cause: {}",
                ev.id,
                ev.dropped_at_epoch,
                ev.controller_name,
                ev.polling_hz,
                ev.battery_pct,
                ev.offline_duration_ms as f64 / 1000.0,
                if ev.usb_dongle_stayed_mounted { "YES" } else { "NO" },
                ev.cause_label
            ));
            lines.push(format!("     Detail: {}", ev.summary));
            lines.push(format!("     Fix: {}", ev.fix_hint));
        }
    }
    if !snapshot.windows_usb_events.is_empty() {
        lines.push(String::new());
        lines.push("Recent Windows USBXHCI / USBHUB3 / Kernel-PnP Events (24h):".to_string());
        for we in &snapshot.windows_usb_events {
            lines.push(format!(
                "  [{}] {} (ID {}): {}",
                we.timestamp, we.provider, we.event_id, we.message
            ));
        }
    }
    lines.join("\n")
}

struct WatchdogInner {
    snapshot: DisconnectWatchdogSnapshot,
    started_instant: Option<Instant>,
    next_event_id: u64,
}

pub struct DisconnectWatchdogManager {
    armed: Arc<AtomicBool>,
    inner: Arc<Mutex<WatchdogInner>>,
    app_state: Arc<Mutex<AppState>>,
    wasapi_runtime: Arc<Mutex<WasapiHapticsRuntime>>,
}

impl DisconnectWatchdogManager {
    pub fn new(
        app_state: Arc<Mutex<AppState>>,
        wasapi_runtime: Arc<Mutex<WasapiHapticsRuntime>>,
    ) -> Self {
        Self {
            armed: Arc::new(AtomicBool::new(false)),
            inner: Arc::new(Mutex::new(WatchdogInner {
                snapshot: DisconnectWatchdogSnapshot::default(),
                started_instant: None,
                next_event_id: 1,
            })),
            app_state,
            wasapi_runtime,
        }
    }

    pub fn set_monitoring(&self, enable: bool) -> DisconnectWatchdogSnapshot {
        let was_armed = self.armed.swap(enable, Ordering::SeqCst);
        if enable {
            if let Ok(mut guard) = self.inner.lock() {
                guard.snapshot.monitoring = true;
                if guard.started_instant.is_none() {
                    guard.started_instant = Some(Instant::now());
                    guard.snapshot.started_at_epoch = Some(unix_now_secs());
                }
            }
            if !was_armed {
                self.spawn_monitor_loop();
            }
        } else if let Ok(mut guard) = self.inner.lock() {
            guard.snapshot.monitoring = false;
            guard.started_instant = None;
            guard.snapshot.uptime_secs = 0;
            guard.snapshot.currently_dropped = false;
        }
        self.snapshot()
    }

    pub fn clear_events(&self) -> DisconnectWatchdogSnapshot {
        if let Ok(mut guard) = self.inner.lock() {
            guard.snapshot.events.clear();
            guard.snapshot.total_drops = 0;
            guard.snapshot.max_packet_gap_ms = 0;
            guard.snapshot.micro_stalls_over_250ms = 0;
        }
        self.snapshot()
    }

    pub fn run_full_audit(&self) -> DisconnectWatchdogSnapshot {
        let pnp_ids = enumerate_pnp_instance_ids();
        let usb_links = classify_pnp_instances(&pnp_ids);
        let xinput = poll_all_xinput_slots();
        let active_xinput = xinput.iter().filter(|x| x.connected).count();
        let (ac_susp, dc_susp) = query_usb_selective_suspend();
        let flagged_reg = query_controller_registry_power_flags(&pnp_ids);
        let win_events = query_recent_windows_usb_events();

        let (active_name, active_hz) = self
            .app_state
            .lock()
            .ok()
            .and_then(|st| {
                st.slots
                    .iter()
                    .find(|s| s.slot_index == st.active_slot)
                    .or_else(|| st.slots.first())
                    .map(|s| (s.display_name.clone(), s.polling_hz))
            })
            .unwrap_or_else(|| (String::new(), 0));

        let mut checks = Vec::new();
        checks.push(match ac_susp {
            Some(true) => UsbPowerAuditCheck {
                id: "usb_selective_suspend_ac".into(),
                label: "Windows USB Selective Suspend (Plugged In)".into(),
                status: "warning".into(),
                detail: "ENABLED on your active Windows power plan.".into(),
                recommendation: "Disable USB Selective Suspend in Edit Power Plan -> Advanced -> USB settings to stop Windows from sleeping 2.4 GHz / 8000 Hz receivers mid-game.".into(),
            },
            Some(false) => UsbPowerAuditCheck {
                id: "usb_selective_suspend_ac".into(),
                label: "Windows USB Selective Suspend (Plugged In)".into(),
                status: "ok".into(),
                detail: "Disabled on your active Windows power plan.".into(),
                recommendation: "Optimal setting for zero USB sleep drops.".into(),
            },
            None => UsbPowerAuditCheck {
                id: "usb_selective_suspend_ac".into(),
                label: "Windows USB Selective Suspend (Plugged In)".into(),
                status: "info".into(),
                detail: "Could not read powercfg USB suspend index.".into(),
                recommendation: "Verify USB Selective Suspend is Disabled in Windows Control Panel -> Power Options.".into(),
            },
        });

        if !flagged_reg.is_empty() {
            checks.push(UsbPowerAuditCheck {
                id: "enhanced_power_mgmt".into(),
                label: "Controller USB Device Power Saving".into(),
                status: "warning".into(),
                detail: format!("{} USB device(s) have power-saving enabled.", flagged_reg.len()),
                recommendation: "In Device Manager -> Universal Serial Bus controllers / Human Interface Devices, uncheck 'Allow the computer to turn off this device to save power'.".into(),
            });
        } else {
            checks.push(UsbPowerAuditCheck {
                id: "enhanced_power_mgmt".into(),
                label: "Controller USB Device Power Saving".into(),
                status: "ok".into(),
                detail: "No controller VID_3537 / VID_413D / XInput EnhancedPowerManagement flags detected.".into(),
                recommendation: "USB power flags look clean on currently enumerated controller devices.".into(),
            });
        }

        if active_hz >= 4000 || active_name.contains("8K") {
            checks.push(UsbPowerAuditCheck {
                id: "high_polling_8k".into(),
                label: "8000 Hz USB Port & RF Isolation".into(),
                status: "info".into(),
                detail: format!("{} supports up to 8000 Hz polling (125 microsecond intervals).", if active_name.is_empty() { "Active 8K controller" } else { &active_name }),
                recommendation: "Plug the dongle or cable directly into a rear motherboard USB port away from active USB 3.0 drives/hubs. If drops persist, test 2000 Hz or 1000 Hz to isolate firmware watchdog resets.".into(),
            });
        }

        if !win_events.is_empty() {
            checks.push(UsbPowerAuditCheck {
                id: "windows_usb_log".into(),
                label: "Windows USBXHCI / Kernel-PnP Event Log (24h)".into(),
                status: "warning".into(),
                detail: format!("Found {} USB host/PnP warning or error event(s) in the last 24 hours.", win_events.len()),
                recommendation: "Inspect the Windows USB events below: repeated USBXHCI resets point to motherboard chipset drivers, BIOS AGESA/USB stability, or an overloaded USB hub.".into(),
            });
        } else {
            checks.push(UsbPowerAuditCheck {
                id: "windows_usb_log".into(),
                label: "Windows USBXHCI / Kernel-PnP Event Log (24h)".into(),
                status: "ok".into(),
                detail: "Zero USBXHCI / USBHUB3 / Kernel-PnP host errors logged in the last 24 hours.".into(),
                recommendation: "If your controller still drops mid-game, arm the Black Box Watchdog below to check whether the USB dongle stays mounted while the wireless link resets.".into(),
            });
        }

        if let Ok(mut guard) = self.inner.lock() {
            guard.snapshot.usb_links_detected = usb_links.len();
            guard.snapshot.xinput_active_slots = active_xinput;
            guard.snapshot.active_controller_name = active_name;
            guard.snapshot.active_polling_hz = active_hz;
            guard.snapshot.usb_selective_suspend_ac = ac_susp;
            guard.snapshot.usb_selective_suspend_dc = dc_susp;
            guard.snapshot.device_power_mgmt_flagged = flagged_reg;
            guard.snapshot.audit_checks = checks;
            guard.snapshot.windows_usb_events = win_events;
            guard.snapshot.last_audit_epoch = Some(unix_now_secs());
        }

        self.snapshot()
    }

    pub fn export_report(&self) -> Result<ExportedDiagnosticReport, String> {
        let snap = self.snapshot();
        let content = format_diagnostic_report(&snap);
        let dir = if let Ok(local) = std::env::var("LOCALAPPDATA") {
            PathBuf::from(local).join("Voltgeist")
        } else {
            std::env::temp_dir().join("Voltgeist")
        };
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("disconnect-diagnostics-report.txt");
        fs::write(&path, &content).map_err(|e| format!("Could not save report: {e}"))?;
        Ok(ExportedDiagnosticReport {
            saved_path: path.to_string_lossy().to_string(),
            content,
        })
    }

    pub fn snapshot(&self) -> DisconnectWatchdogSnapshot {
        let mut snap = self
            .inner
            .lock()
            .map(|g| {
                let mut s = g.snapshot.clone();
                if let Some(started) = g.started_instant {
                    s.uptime_secs = started.elapsed().as_secs();
                }
                s
            })
            .unwrap_or_default();
        snap.monitoring = self.armed.load(Ordering::SeqCst);
        snap
    }

    fn spawn_monitor_loop(&self) {
        let armed = Arc::clone(&self.armed);
        let inner = Arc::clone(&self.inner);
        let app_state = Arc::clone(&self.app_state);
        let wasapi_runtime = Arc::clone(&self.wasapi_runtime);

        let _ = thread::Builder::new()
            .name("x20-disconnect-watchdog".into())
            .spawn(move || {
                let mut prev_xinput_connected = false;
                let mut prev_packet_num: u32 = 0;
                let mut last_packet_tick = Instant::now();
                let mut max_recent_gap_ms: u64 = 0;

                // Active drop tracking
                let mut drop_started_instant: Option<Instant> = None;
                let mut drop_started_epoch: u64 = 0;
                let mut drop_usb_vanished = false;
                let mut drop_controller_name = String::new();
                let mut drop_polling_hz: u16 = 0;
                let mut drop_battery_pct: Option<u8> = None;
                let mut drop_haptics_active = false;
                let mut drop_pre_gap_ms: u64 = 0;
                let mut active_open_event_id: Option<u64> = None;

                // Seed initial baseline cleanly so arming with no controller connected doesn't fake a drop
                let init_xi = poll_all_xinput_slots();
                if let Some(first_live) = init_xi.iter().find(|s| s.connected) {
                    prev_xinput_connected = true;
                    prev_packet_num = first_live.packet_number;
                }

                while armed.load(Ordering::SeqCst) {
                    let xi = poll_all_xinput_slots();
                    let pnp = enumerate_pnp_instance_ids();
                    let usb_links = classify_pnp_instances(&pnp);

                    let live_slot = xi.iter().find(|s| s.connected);
                    let now_connected = live_slot.is_some();
                    let active_xi_count = xi.iter().filter(|s| s.connected).count();
                    let usb_present = !usb_links.is_empty();

                    let (slot_name, slot_hz, slot_bat) = app_state
                        .lock()
                        .ok()
                        .and_then(|st| {
                            st.slots
                                .iter()
                                .find(|s| s.slot_index == st.active_slot)
                                .or_else(|| st.slots.first())
                                .map(|s| (s.display_name.clone(), s.polling_hz, s.battery_pct))
                        })
                        .unwrap_or_else(|| ("Controller".into(), 0, None));

                    let haptics_running = wasapi_runtime
                        .lock()
                        .map(|w| w.status().running)
                        .unwrap_or(false);

                    // Track packet-interval jitter/stalls while controller is live and sending input
                    if let Some(live) = live_slot {
                        if live.packet_number != prev_packet_num {
                            let gap_ms = last_packet_tick.elapsed().as_millis() as u64;
                            prev_packet_num = live.packet_number;
                            last_packet_tick = Instant::now();
                            // Only treat 250ms..4000ms gaps during active input as micro-stalls (ignore idle desk pauses)
                            if (250..=4000).contains(&gap_ms) {
                                max_recent_gap_ms = max_recent_gap_ms.max(gap_ms);
                                if let Ok(mut guard) = inner.lock() {
                                    guard.snapshot.max_packet_gap_ms =
                                        guard.snapshot.max_packet_gap_ms.max(gap_ms);
                                    guard.snapshot.micro_stalls_over_250ms =
                                        guard.snapshot.micro_stalls_over_250ms.saturating_add(1);
                                }
                            }
                        }
                    }

                    // Detect mid-game disconnect (connected: true -> false)
                    if prev_xinput_connected && !now_connected {
                        drop_started_instant = Some(Instant::now());
                        drop_started_epoch = unix_now_secs();
                        drop_usb_vanished = !usb_present;
                        drop_controller_name = if slot_name.is_empty() {
                            "XInput Controller".into()
                        } else {
                            slot_name.clone()
                        };
                        drop_polling_hz = slot_hz;
                        drop_battery_pct = slot_bat;
                        drop_haptics_active = haptics_running;
                        drop_pre_gap_ms = max_recent_gap_ms;
                        active_open_event_id = None;
                        if let Ok(mut guard) = inner.lock() {
                            guard.snapshot.currently_dropped = true;
                        }
                    } else if let Some(started_at) = drop_started_instant {
                        if !now_connected {
                            if !usb_present {
                                drop_usb_vanished = true;
                            }
                            let offline_ms = started_at.elapsed().as_millis() as u64;
                            // If still offline after 4s, surface an open drop event immediately so user sees it live
                            if offline_ms >= 4000 && active_open_event_id.is_none() {
                                if let Ok(mut guard) = inner.lock() {
                                    let susp = guard.snapshot.usb_selective_suspend_ac == Some(true)
                                        || !guard.snapshot.device_power_mgmt_flagged.is_empty();
                                    let (cause, label, summary, hint) =
                                        classify_disconnect_cause(&DropClassificationInput {
                                            usb_dongle_stayed_mounted: !drop_usb_vanished,
                                            battery_pct: drop_battery_pct,
                                            was_haptics_active: drop_haptics_active,
                                            usb_power_suspend_active: susp,
                                            polling_hz: drop_polling_hz,
                                            offline_duration_ms: offline_ms,
                                        });
                                    let ev_id = guard.next_event_id;
                                    guard.next_event_id += 1;
                                    active_open_event_id = Some(ev_id);
                                    guard.snapshot.total_drops += 1;
                                    guard.snapshot.events.insert(
                                        0,
                                        DisconnectEvent {
                                            id: ev_id,
                                            dropped_at_epoch: drop_started_epoch,
                                            reconnected_at_epoch: None,
                                            offline_duration_ms: offline_ms,
                                            controller_name: drop_controller_name.clone(),
                                            polling_hz: drop_polling_hz,
                                            battery_pct: drop_battery_pct,
                                            usb_dongle_stayed_mounted: !drop_usb_vanished,
                                            was_haptics_active: drop_haptics_active,
                                            usb_power_suspend_active: susp,
                                            max_pre_drop_gap_ms: drop_pre_gap_ms,
                                            cause,
                                            cause_label: label,
                                            summary,
                                            fix_hint: hint,
                                        },
                                    );
                                    guard.snapshot.events.truncate(50);
                                }
                            }
                        } else {
                            // Reconnected! Finalize the drop event with exact offline duration and root cause.
                            let offline_ms = started_at.elapsed().as_millis() as u64;
                            let reconnected_epoch = unix_now_secs();
                            if let Ok(mut guard) = inner.lock() {
                                let susp = guard.snapshot.usb_selective_suspend_ac == Some(true)
                                    || !guard.snapshot.device_power_mgmt_flagged.is_empty();
                                let (cause, label, summary, hint) =
                                    classify_disconnect_cause(&DropClassificationInput {
                                        usb_dongle_stayed_mounted: !drop_usb_vanished,
                                        battery_pct: drop_battery_pct,
                                        was_haptics_active: drop_haptics_active,
                                        usb_power_suspend_active: susp,
                                        polling_hz: drop_polling_hz,
                                        offline_duration_ms: offline_ms,
                                    });
                                if let Some(open_id) = active_open_event_id {
                                    if let Some(ev) =
                                        guard.snapshot.events.iter_mut().find(|e| e.id == open_id)
                                    {
                                        ev.reconnected_at_epoch = Some(reconnected_epoch);
                                        ev.offline_duration_ms = offline_ms;
                                        ev.usb_dongle_stayed_mounted = !drop_usb_vanished;
                                        ev.cause = cause;
                                        ev.cause_label = label;
                                        ev.summary = summary;
                                        ev.fix_hint = hint;
                                    }
                                } else {
                                    let ev_id = guard.next_event_id;
                                    guard.next_event_id += 1;
                                    guard.snapshot.total_drops += 1;
                                    guard.snapshot.events.insert(
                                        0,
                                        DisconnectEvent {
                                            id: ev_id,
                                            dropped_at_epoch: drop_started_epoch,
                                            reconnected_at_epoch: Some(reconnected_epoch),
                                            offline_duration_ms: offline_ms,
                                            controller_name: drop_controller_name.clone(),
                                            polling_hz: drop_polling_hz,
                                            battery_pct: drop_battery_pct,
                                            usb_dongle_stayed_mounted: !drop_usb_vanished,
                                            was_haptics_active: drop_haptics_active,
                                            usb_power_suspend_active: susp,
                                            max_pre_drop_gap_ms: drop_pre_gap_ms,
                                            cause,
                                            cause_label: label,
                                            summary,
                                            fix_hint: hint,
                                        },
                                    );
                                    guard.snapshot.events.truncate(50);
                                }
                                guard.snapshot.currently_dropped = false;
                            }
                            drop_started_instant = None;
                            active_open_event_id = None;
                            max_recent_gap_ms = 0;
                            last_packet_tick = Instant::now();
                        }
                    }

                    if let Ok(mut guard) = inner.lock() {
                        guard.snapshot.usb_links_detected = usb_links.len();
                        guard.snapshot.xinput_active_slots = active_xi_count;
                        if !slot_name.is_empty() {
                            guard.snapshot.active_controller_name = slot_name;
                            guard.snapshot.active_polling_hz = slot_hz;
                        }
                    }

                    prev_xinput_connected = now_connected;
                    thread::sleep(Duration::from_millis(180));
                }
            });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_usb_port_reset_vs_wireless_firmware_reboot_and_power_suspend() {
        // Case 1: Dongle stayed mounted in Windows while G7 Pro 8K dropped for 1.8s
        let (c1, _, s1, h1) = classify_disconnect_cause(&DropClassificationInput {
            usb_dongle_stayed_mounted: true,
            battery_pct: Some(82),
            was_haptics_active: false,
            usb_power_suspend_active: false,
            polling_hz: 8000,
            offline_duration_ms: 1800,
        });
        assert_eq!(c1, DisconnectCause::WirelessLinkOrFirmwareReset);
        assert!(s1.contains("stayed mounted"));
        assert!(h1.contains("8000 Hz"));

        // Case 2: Physical USB device disappeared while Windows USB Selective Suspend was enabled
        let (c2, _, _, h2) = classify_disconnect_cause(&DropClassificationInput {
            usb_dongle_stayed_mounted: false,
            battery_pct: Some(90),
            was_haptics_active: false,
            usb_power_suspend_active: true,
            polling_hz: 8000,
            offline_duration_ms: 2900,
        });
        assert_eq!(c2, DisconnectCause::WindowsPowerSuspend);
        assert!(h2.contains("Selective Suspend"));

        // Case 3: Physical USB device vanished with power suspend disabled -> port/cable/xHCI reset
        let (c3, _, _, h3) = classify_disconnect_cause(&DropClassificationInput {
            usb_dongle_stayed_mounted: false,
            battery_pct: Some(75),
            was_haptics_active: false,
            usb_power_suspend_active: false,
            polling_hz: 8000,
            offline_duration_ms: 3400,
        });
        assert_eq!(c3, DisconnectCause::UsbHostOrPortReset);
        assert!(h3.contains("motherboard"));

        // Case 4: Low battery + haptics active while dongle stayed mounted -> battery brownout
        let (c4, _, _, h4) = classify_disconnect_cause(&DropClassificationInput {
            usb_dongle_stayed_mounted: true,
            battery_pct: Some(15),
            was_haptics_active: true,
            usb_power_suspend_active: false,
            polling_hz: 1000,
            offline_duration_ms: 2100,
        });
        assert_eq!(c4, DisconnectCause::BatteryOrRumbleBrownout);
        assert!(h4.contains("Eco Mode"));
    }

    #[test]
    fn parses_windows_powercfg_usb_selective_suspend_hex_values() {
        let sample = r#"
Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
  Subgroup GUID: 2a737441-1930-4402-8d77-b2bebba308a3  (USB settings)
    Power Setting GUID: 48e6b7a6-50f5-4782-a5d4-53bb8f07e226  (USB selective suspend setting)
      Current AC Power Setting Index: 0x00000001
      Current DC Power Setting Index: 0x00000000
"#;
        let (ac, dc) = parse_powercfg_usb_suspend_output(sample);
        assert_eq!(ac, Some(true));
        assert_eq!(dc, Some(false));
    }

    #[test]
    fn formats_clean_diagnostic_report_without_em_dashes() {
        let snap = DisconnectWatchdogSnapshot {
            monitoring: true,
            active_controller_name: "GameSir G7 Pro 8K".into(),
            active_polling_hz: 8000,
            usb_links_detected: 1,
            xinput_active_slots: 1,
            total_drops: 1,
            usb_selective_suspend_ac: Some(true),
            usb_selective_suspend_dc: Some(false),
            ..Default::default()
        };
        let report = format_diagnostic_report(&snap);
        assert!(report.contains("GameSir G7 Pro 8K"));
        assert!(report.contains("8000 Hz"));
        assert!(report.contains("ENABLED (Warning)"));
        assert!(!report.contains('\u{2014}'));
    }
}
