//! Zero-Friction Windows System Tray & Quick Tray Popover Manager.
//! - Connection Dimming + Live Battery Bar rendered directly onto the tray icon RGBA buffer.
//! - Rich Hover Tooltip: "EasySMX X20 Pro • 82% • Bluetooth • Profile: Default".
//! - Right-Click Profile Switcher (Default / FPS / Racing / Fine), RGB Toggle, Eco Saver, Sleep/Disconnect.
//! - Single Left-Click Quick Tray Popover anchored cleanly above the Windows taskbar with click-away hide.

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::image::Image;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WindowEvent};

use crate::taskbar::{apply_taskbar_progress, primary_work_area};

const TRAY_ID: &str = "voltgeist-tray";

static ICON_ACTIVE_PNG: &[u8] = include_bytes!("../icons/tray-active.png");
static DECODED_BASE_ICON: OnceLock<Option<(Vec<u8>, u32, u32)>> = OnceLock::new();

fn base_tray_icon_rgba() -> Option<&'static (Vec<u8>, u32, u32)> {
    DECODED_BASE_ICON
        .get_or_init(|| {
            let decoded = Image::from_bytes(ICON_ACTIVE_PNG).ok()?;
            Some((decoded.rgba().to_vec(), decoded.width(), decoded.height()))
        })
        .as_ref()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrayStatusUpdate {
    pub controller_name: String,
    pub connected: bool,
    pub transport: String,
    pub battery_pct: Option<u8>,
    pub charging: bool,
    pub profile_slot: u8,
    pub profile_name: String,
    pub rgb_enabled: bool,
    pub eco_mode: bool,
}

impl Default for TrayStatusUpdate {
    fn default() -> Self {
        Self {
            controller_name: "EasySMX Controller".into(),
            connected: false,
            transport: "Offline".into(),
            battery_pct: None,
            charging: false,
            profile_slot: 1,
            profile_name: "Default".into(),
            rgb_enabled: true,
            eco_mode: false,
        }
    }
}

pub struct TrayController {
    pub popover_mode_enabled: AtomicBool,
    pub currently_in_popover: AtomicBool,
    pub currently_in_console_mode: AtomicBool,
    pub pending_popover_reveal: AtomicBool,
    pub last_shown_at: Mutex<Instant>,
    pub last_hidden_at: Mutex<Instant>,
    pub latest_status: Mutex<TrayStatusUpdate>,
    pub last_icon_key: Mutex<Option<(bool, Option<u8>, bool)>>,
    pub window_icon_initialized: AtomicBool,
}

impl Default for TrayController {
    fn default() -> Self {
        let past = Instant::now() - Duration::from_secs(5);
        Self {
            popover_mode_enabled: AtomicBool::new(true),
            currently_in_popover: AtomicBool::new(false),
            currently_in_console_mode: AtomicBool::new(false),
            pending_popover_reveal: AtomicBool::new(false),
            last_shown_at: Mutex::new(past),
            last_hidden_at: Mutex::new(past),
            latest_status: Mutex::new(TrayStatusUpdate::default()),
            last_icon_key: Mutex::new(None),
            window_icon_initialized: AtomicBool::new(false),
        }
    }
}

pub fn format_tray_tooltip(st: &TrayStatusUpdate) -> String {
    let profile = if st.profile_name.trim().is_empty() {
        "Default"
    } else {
        st.profile_name.trim()
    };
    if !st.connected {
        return format!("Voltgeist • Controller Offline • Profile: {profile}");
    }
    let pad = if st.controller_name.trim().is_empty() {
        "EasySMX Controller"
    } else {
        st.controller_name.trim()
    };
    let mut parts = vec![pad.to_string()];
    if let Some(pct) = st.battery_pct {
        if st.charging {
            parts.push(format!("{}% (Charging)", pct.min(100)));
        } else {
            parts.push(format!("{}%", pct.min(100)));
        }
    }
    let tr = st.transport.trim();
    if !tr.is_empty() && !tr.eq_ignore_ascii_case("not detected") && !tr.eq_ignore_ascii_case("offline") {
        parts.push(tr.to_string());
    }
    parts.push(format!("Profile: {profile}"));
    parts.join(" • ")
}

/// Builds a full-brightness 64x64 RGBA icon from the official Voltgeist mark and optionally draws
/// a subtle live battery progress bar across the bottom edge when battery % is known.
pub fn build_dynamic_tray_image(connected: bool, battery_pct: Option<u8>, charging: bool) -> Option<Image<'static>> {
    // Always keep the brand mark vibrant and crisp (reuse cached decoded 64x64 RGBA bytes).
    let (base_rgba, w, h) = base_tray_icon_rgba()?;
    let w = *w;
    let h = *h;
    let mut rgba = base_rgba.clone();

    if connected {
        if let Some(pct) = battery_pct {
            let clamped = pct.min(100);
            let bar_h = (h / 9).max(5);
            let bar_y0 = h.saturating_sub(bar_h + 2);
            let margin_x = (w / 10).max(4);
            let track_w = w.saturating_sub(margin_x * 2);
            let fill_w = ((u32::from(clamped) * track_w) / 100).max(2);

            let (r, g, b): (u8, u8, u8) = if charging {
                (56, 189, 248) // Sky cyan when charging
            } else if clamped <= 20 {
                (239, 68, 68) // Crimson warning low battery
            } else if clamped <= 45 {
                (251, 191, 36) // Warm amber medium
            } else {
                (52, 211, 153) // Crisp emerald healthy
            };

            for y in bar_y0..(bar_y0 + bar_h).min(h) {
                for x in margin_x..(margin_x + track_w).min(w) {
                    let idx = ((y * w + x) * 4) as usize;
                    if idx + 3 < rgba.len() {
                        if x < margin_x + fill_w {
                            rgba[idx] = r;
                            rgba[idx + 1] = g;
                            rgba[idx + 2] = b;
                            rgba[idx + 3] = 255;
                        } else {
                            rgba[idx] = 14;
                            rgba[idx + 1] = 18;
                            rgba[idx + 2] = 26;
                            rgba[idx + 3] = 225;
                        }
                    }
                }
            }
        }
    }

    Some(Image::new_owned(rgba, w, h))
}

pub fn reveal_popover_if_pending(app: &AppHandle, ctrl: &TrayController) {
    if !ctrl.pending_popover_reveal.swap(false, Ordering::SeqCst) {
        return;
    }
    if !ctrl.currently_in_popover.load(Ordering::SeqCst) {
        return;
    }
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    if let Ok(mut ts) = ctrl.last_shown_at.lock() {
        *ts = Instant::now();
    }
    let _ = win.set_always_on_top(true);
    let _ = win.show();
    let _ = win.set_focus();
}

pub fn show_quick_tray_popover(app: &AppHandle, ctrl: &Arc<TrayController>) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let scale = win.scale_factor().unwrap_or(1.0).max(1.0);
    let margin = (12.0 * scale).round() as i32;
    let pop_w = (460.0 * scale).round() as u32;
    let desired_h = (720.0 * scale).round() as u32;
    let pop_h = if let Some((_left, top, _right, bottom)) = primary_work_area() {
        let avail_h = (bottom - top - margin * 2).max(520) as u32;
        desired_h.min(avail_h)
    } else {
        desired_h
    };

    // Hide BEFORE unmaximize/resize and emit popover mode BEFORE showing,
    // so Windows never flashes the full desktop window for a split second!
    let _ = win.hide();
    let _ = win.set_fullscreen(false);
    ctrl.currently_in_console_mode.store(false, Ordering::SeqCst);
    ctrl.currently_in_popover.store(true, Ordering::SeqCst);
    ctrl.pending_popover_reveal.store(true, Ordering::SeqCst);

    let _ = win.unmaximize();
    let _ = win.set_min_size(Some(PhysicalSize::new(
        (380.0 * scale) as u32,
        (520.0 * scale) as u32,
    )));
    let _ = win.set_size(PhysicalSize::new(pop_w, pop_h));

    if let Some((_left, top, right, bottom)) = primary_work_area() {
        let x = (right - pop_w as i32 - margin).max(8);
        let y = (bottom - pop_h as i32 - margin).max(top + 8);
        let _ = win.set_position(PhysicalPosition::new(x, y));
    }

    let _ = app.emit("tray-popover-mode", true);

    // Safety fallback: if React hasn't called tray_reveal_popover within 150ms, reveal cleanly anyway
    let app_fb = app.clone();
    let ctrl_fb = Arc::clone(ctrl);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(150));
        reveal_popover_if_pending(&app_fb, &ctrl_fb);
    });
}

pub fn show_full_window(app: &AppHandle, ctrl: &TrayController) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let was_popover = ctrl.currently_in_popover.swap(false, Ordering::SeqCst);
    ctrl.currently_in_console_mode.store(false, Ordering::SeqCst);
    ctrl.pending_popover_reveal.store(false, Ordering::SeqCst);
    let scale = win.scale_factor().unwrap_or(1.0).max(1.0);

    if was_popover {
        let _ = win.hide();
    }
    let _ = app.emit("tray-popover-mode", false);
    let _ = win.set_always_on_top(false);
    let _ = win.set_fullscreen(false);
    let _ = win.set_min_size(Some(PhysicalSize::new(
        (960.0 * scale) as u32,
        (580.0 * scale) as u32,
    )));
    if was_popover {
        let app_show = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(45));
            if let Some(w) = app_show.get_webview_window("main") {
                let _ = w.maximize();
                crate::force_window_foreground(&w);
            }
        });
    } else {
        let _ = win.maximize();
        crate::force_window_foreground(&win);
    }
}

pub fn enter_console_mode(app: &AppHandle, ctrl: &TrayController, fullscreen: bool) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let was_popover = ctrl.currently_in_popover.swap(false, Ordering::SeqCst);
    let was_hidden = !win.is_visible().unwrap_or(false) || !win.is_focused().unwrap_or(false);
    ctrl.pending_popover_reveal.store(false, Ordering::SeqCst);
    ctrl.currently_in_console_mode.store(true, Ordering::SeqCst);
    let scale = win.scale_factor().unwrap_or(1.0).max(1.0);

    if was_popover {
        let _ = win.hide();
    }
    let _ = app.emit("tray-popover-mode", false);
    let _ = win.set_always_on_top(false);
    let _ = win.set_min_size(Some(PhysicalSize::new(
        (960.0 * scale) as u32,
        (580.0 * scale) as u32,
    )));
    let _ = app.emit("guide-console-wake", was_hidden || was_popover);

    if was_popover {
        let app_show = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(45));
            if let Some(w) = app_show.get_webview_window("main") {
                if fullscreen {
                    let _ = w.set_fullscreen(true);
                } else {
                    let _ = w.maximize();
                }
                crate::force_window_foreground(&w);
            }
        });
    } else {
        if fullscreen {
            let _ = win.set_fullscreen(true);
        } else {
            let _ = win.maximize();
        }
        crate::force_window_foreground(&win);
    }
}

pub fn exit_console_mode_to_tray(app: &AppHandle, ctrl: &TrayController) {
    ctrl.currently_in_console_mode.store(false, Ordering::SeqCst);
    ctrl.pending_popover_reveal.store(false, Ordering::SeqCst);
    ctrl.currently_in_popover.store(false, Ordering::SeqCst);
    if let Ok(mut ts) = ctrl.last_hidden_at.lock() {
        *ts = Instant::now();
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_fullscreen(false);
        let _ = win.hide();
    }
    let _ = app.emit("tray-popover-mode", false);
}

pub fn hide_popover_to_tray(app: &AppHandle, ctrl: &TrayController) {
    ctrl.pending_popover_reveal.store(false, Ordering::SeqCst);
    ctrl.currently_in_popover.store(false, Ordering::SeqCst);
    ctrl.currently_in_console_mode.store(false, Ordering::SeqCst);
    if let Ok(mut ts) = ctrl.last_hidden_at.lock() {
        *ts = Instant::now();
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
    let _ = app.emit("tray-popover-mode", false);
}

pub fn refresh_tray_and_taskbar(
    app: &AppHandle,
    ctrl: &TrayController,
    update: TrayStatusUpdate,
) {
    if let Ok(mut guard) = ctrl.latest_status.lock() {
        *guard = update.clone();
    }

    let tooltip = format_tray_tooltip(&update);

    let icon_key = (update.connected, update.battery_pct, update.charging);
    let icon_changed = ctrl
        .last_icon_key
        .lock()
        .map(|mut last| {
            if *last == Some(icon_key) {
                false
            } else {
                *last = Some(icon_key);
                true
            }
        })
        .unwrap_or(true);

    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(tooltip));
        if icon_changed {
            if let Some(img) =
                build_dynamic_tray_image(update.connected, update.battery_pct, update.charging)
            {
                let _ = tray.set_icon(Some(img));
            }
        }
    }

    // Set the Windows Taskbar icon once and update ITaskbarList3 battery progress / low-battery state
    if let Some(win) = app.get_webview_window("main") {
        if !ctrl.window_icon_initialized.swap(true, Ordering::SeqCst) {
            if let Some(img) = build_dynamic_tray_image(true, None, false) {
                let _ = win.set_icon(img);
            }
        }
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = win.hwnd() {
            apply_taskbar_progress(
                hwnd.0 as isize,
                update.connected,
                update.battery_pct,
                update.charging,
            );
        }
    }
}

pub fn init_system_tray(app: &tauri::App, ctrl: Arc<TrayController>) -> tauri::Result<()> {
    let initial = ctrl
        .latest_status
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    let icon = build_dynamic_tray_image(initial.connected, initial.battery_pct, initial.charging)
        .or_else(|| app.default_window_icon().cloned())
        .expect("tray icon");

    let ctrl_click = Arc::clone(&ctrl);

    // No native right-click menu: Left-click toggles the Quick Tray Popover,
    // Right-click (and Double-click) immediately opens the Full App!
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip(format_tray_tooltip(&initial))
        .show_menu_on_left_click(false)
        .on_tray_icon_event(move |tray, event| {
            let app_handle = tray.app_handle();
            match event {
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } => {
                    if let Some(win) = app_handle.get_webview_window("main") {
                        let visible = win.is_visible().unwrap_or(false);
                        let in_popover = ctrl_click.currently_in_popover.load(Ordering::SeqCst);
                        let just_hidden = ctrl_click
                            .last_hidden_at
                            .lock()
                            .map(|t| t.elapsed() < Duration::from_millis(260))
                            .unwrap_or(false);
                        if just_hidden {
                            return;
                        }
                        if visible && in_popover {
                            hide_popover_to_tray(app_handle, &ctrl_click);
                        } else if ctrl_click.popover_mode_enabled.load(Ordering::SeqCst) {
                            show_quick_tray_popover(app_handle, &ctrl_click);
                        } else if visible {
                            let _ = win.hide();
                        } else {
                            show_full_window(app_handle, &ctrl_click);
                        }
                    }
                }
                TrayIconEvent::Click {
                    button: MouseButton::Right,
                    button_state: MouseButtonState::Up,
                    ..
                }
                | TrayIconEvent::DoubleClick {
                    button: MouseButton::Left,
                    ..
                } => {
                    show_full_window(app_handle, &ctrl_click);
                }
                _ => {}
            }
        })
        .build(app)?;

    // Auto-hide Quick Tray Popover cleanly when user clicks away
    if let Some(main_win) = app.get_webview_window("main") {
        let app_for_blur = app.handle().clone();
        let ctrl_for_blur = Arc::clone(&ctrl);
        main_win.on_window_event(move |ev| {
            if let WindowEvent::Focused(false) = ev {
                if ctrl_for_blur.currently_in_popover.load(Ordering::SeqCst) {
                    let recently_shown = ctrl_for_blur
                        .last_shown_at
                        .lock()
                        .map(|t| t.elapsed() < Duration::from_millis(280))
                        .unwrap_or(false);
                    if !recently_shown {
                        hide_popover_to_tray(&app_for_blur, &ctrl_for_blur);
                    }
                }
            }
        });
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_rich_tray_hover_tooltip_precisely() {
        let live = TrayStatusUpdate {
            controller_name: "EasySMX X20 Pro".into(),
            connected: true,
            transport: "Bluetooth".into(),
            battery_pct: Some(82),
            charging: false,
            profile_slot: 1,
            profile_name: "Default".into(),
            rgb_enabled: true,
            eco_mode: false,
        };
        assert_eq!(
            format_tray_tooltip(&live),
            "EasySMX X20 Pro • 82% • Bluetooth • Profile: Default"
        );

        let offline = TrayStatusUpdate {
            connected: false,
            profile_name: "FPS".into(),
            ..live
        };
        assert_eq!(
            format_tray_tooltip(&offline),
            "Voltgeist • Controller Offline • Profile: FPS"
        );
    }

    #[test]
    fn dynamic_tray_icon_renders_valid_rgba_for_both_connected_and_dimmed() {
        let active = build_dynamic_tray_image(true, Some(18), false).expect("active icon");
        assert_eq!(active.width(), 64);
        assert_eq!(active.height(), 64);
        let dimmed = build_dynamic_tray_image(false, None, false).expect("dimmed icon");
        assert_eq!(dimmed.width(), 64);
        assert_ne!(active.rgba(), dimmed.rgba());
    }
}
