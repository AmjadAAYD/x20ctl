//! Always-on-top, draggable Desktop & In-Game 3D Controller & Battery HUD Overlay manager.
//!
//! Uses a pre-declared secondary WebviewWindow (`label = "overlay"`, `url = "overlay.html"`)
//! configured in `tauri.conf.json` so toggling the overlay never builds a WebView2 instance
//! mid-session on the UI thread (avoiding asset-protocol stalls and GPU texture eviction on
//! integrated graphics). On Windows, native `WS_EX_LAYERED`, `WS_EX_NOACTIVATE`,
//! `WS_EX_TOOLWINDOW`, and Windows 11 DWM rounded corners provide smooth OS-level opacity and
//! focus-safe topmost floating above borderless games.

use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize};
use x20_pcmode::detect_currently_playing_game;
use x20_protocol::PlayerSlot;
use x20_transport::{poll_xinput_slot, XInputSnapshot};

use crate::AppStore;

pub const OVERLAY_WINDOW_LABEL: &str = "overlay";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OverlayDisplayMode {
    Full,
    BatteryOnly,
    PadOnly,
}

impl Default for OverlayDisplayMode {
    fn default() -> Self {
        Self::Full
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OverlayPosition {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OverlayConfig {
    pub enabled: bool,
    pub mode: OverlayDisplayMode,
    pub click_through: bool,
    pub opacity: f32,
    pub scale: f32,
    pub tilt_3d_chassis: bool,
    #[serde(default)]
    pub show_rear: bool,
    pub default_position: OverlayPosition,
    pub per_game_positions: HashMap<String, OverlayPosition>,
}

impl Default for OverlayConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            mode: OverlayDisplayMode::Full,
            click_through: false,
            opacity: 0.94,
            scale: 1.0,
            tilt_3d_chassis: true,
            show_rear: false,
            default_position: OverlayPosition { x: 28, y: 28 },
            per_game_positions: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OverlayLiveSnapshot {
    pub config: OverlayConfig,
    pub slot: Option<PlayerSlot>,
    pub input: XInputSnapshot,
    pub active_game: Option<String>,
}

pub struct OverlayManager {
    config: Mutex<OverlayConfig>,
    active_game: Mutex<Option<String>>,
}

fn overlay_config_path() -> PathBuf {
    let dir = if let Ok(local) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local).join("X20Ctl")
    } else if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
        PathBuf::from(xdg).join("x20ctl")
    } else if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home).join(".config").join("x20ctl")
    } else {
        std::env::temp_dir().join("X20Ctl")
    };
    let _ = fs::create_dir_all(&dir);
    dir.join("overlay-config.json")
}

pub fn overlay_logical_dimensions(mode: OverlayDisplayMode, scale: f32) -> (f64, f64) {
    let s = f64::from(scale.clamp(0.75, 1.35));
    let (base_w, base_h) = match mode {
        OverlayDisplayMode::Full => (332.0, 244.0),
        OverlayDisplayMode::BatteryOnly => (240.0, 76.0),
        OverlayDisplayMode::PadOnly => (316.0, 210.0),
    };
    ((base_w * s).round(), (base_h * s).round())
}

#[cfg(target_os = "windows")]
mod win_overlay_style {
    use core::ffi::c_void;

    const GWL_EXSTYLE: i32 = -20;
    const WS_EX_LAYERED: isize = 0x0008_0000;
    const WS_EX_TRANSPARENT: isize = 0x0000_0020;
    const WS_EX_TOOLWINDOW: isize = 0x0000_0080;
    const WS_EX_NOACTIVATE: isize = 0x0800_0000;
    const WS_EX_TOPMOST: isize = 0x0000_0008;
    const LWA_ALPHA: u32 = 0x0000_0002;
    const HWND_TOPMOST: *mut c_void = (-1isize) as *mut c_void;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_FRAMECHANGED: u32 = 0x0020;

    #[link(name = "user32")]
    extern "system" {
        fn GetWindowLongPtrW(hwnd: *mut c_void, n_index: i32) -> isize;
        fn SetWindowLongPtrW(hwnd: *mut c_void, n_index: i32, dw_new_long: isize) -> isize;
        fn SetLayeredWindowAttributes(hwnd: *mut c_void, cr_key: u32, b_alpha: u8, dw_flags: u32) -> i32;
        fn SetWindowPos(
            hwnd: *mut c_void,
            hwnd_insert_after: *mut c_void,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            u_flags: u32,
        ) -> i32;
    }

    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: *mut c_void,
            dw_attribute: u32,
            pv_attribute: *const c_void,
            cb_attribute: u32,
        ) -> i32;
    }

    pub fn apply(hwnd: *mut c_void, opacity: f32, click_through: bool) {
        if hwnd.is_null() {
            return;
        }
        unsafe {
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let mut next_ex = ex | WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST;
            if click_through {
                next_ex |= WS_EX_NOACTIVATE | WS_EX_TRANSPARENT;
            } else {
                next_ex &= !(WS_EX_NOACTIVATE | WS_EX_TRANSPARENT);
            }
            if next_ex != ex {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next_ex);
            }
            let alpha = (opacity.clamp(0.45, 1.0) * 255.0).round() as u8;
            let _ = SetLayeredWindowAttributes(hwnd, 0, alpha, LWA_ALPHA);
            // Windows 11 crisp rounded corners: DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWCP_ROUND = 2
            let round_pref: u32 = 2;
            let _ = DwmSetWindowAttribute(
                hwnd,
                33,
                (&round_pref as *const u32).cast::<c_void>(),
                core::mem::size_of::<u32>() as u32,
            );
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
}

impl OverlayManager {
    pub fn load_or_default() -> Self {
        let mut cfg = fs::read_to_string(overlay_config_path())
            .ok()
            .and_then(|raw| serde_json::from_str::<OverlayConfig>(&raw).ok())
            .unwrap_or_default();
        cfg.opacity = cfg.opacity.clamp(0.45, 1.0);
        cfg.scale = cfg.scale.clamp(0.75, 1.35);
        Self {
            config: Mutex::new(cfg),
            active_game: Mutex::new(None),
        }
    }

    pub fn cached_active_game(&self) -> Option<String> {
        self.active_game.lock().ok().and_then(|g| g.clone())
    }

    pub fn get_config(&self) -> OverlayConfig {
        self.config
            .lock()
            .map(|c| c.clone())
            .unwrap_or_default()
    }

    fn persist(cfg: &OverlayConfig) {
        if let Ok(raw) = serde_json::to_string_pretty(cfg) {
            let _ = fs::write(overlay_config_path(), raw);
        }
    }

    pub fn update_config(&self, app: &AppHandle, mut next: OverlayConfig) -> OverlayConfig {
        next.opacity = next.opacity.clamp(0.45, 1.0);
        next.scale = next.scale.clamp(0.75, 1.35);
        if let Ok(mut guard) = self.config.lock() {
            *guard = next.clone();
        }
        Self::persist(&next);
        let active_game = self.cached_active_game();
        let app_clone = app.clone();
        let next_clone = next.clone();
        let _ = app.run_on_main_thread(move || {
            apply_overlay_window_state(&app_clone, &next_clone, active_game.as_deref());
        });
        let _ = app.emit("overlay-config-updated", next.clone());
        next
    }

    pub fn toggle_enabled(&self, app: &AppHandle, explicit: Option<bool>) -> OverlayConfig {
        let mut next = self.get_config();
        next.enabled = explicit.unwrap_or(!next.enabled);
        if next.enabled {
            next.click_through = false;
        }
        self.update_config(app, next)
    }

    pub fn toggle_click_through(&self, app: &AppHandle) -> OverlayConfig {
        let mut next = self.get_config();
        next.click_through = !next.click_through;
        self.update_config(app, next)
    }

    pub fn save_position(
        &self,
        app: &AppHandle,
        x: i32,
        y: i32,
        game_key: Option<String>,
    ) -> OverlayConfig {
        let mut next = self.get_config();
        let pos = OverlayPosition {
            x: x.clamp(-4000, 12000),
            y: y.clamp(-4000, 12000),
        };
        if let Some(gk) = game_key.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
            next.per_game_positions.insert(gk, pos);
        } else {
            next.default_position = pos;
        }
        if let Ok(mut guard) = self.config.lock() {
            *guard = next.clone();
        }
        Self::persist(&next);
        let _ = app.emit("overlay-config-updated", next.clone());
        next
    }

    pub fn clear_per_game_positions(&self, app: &AppHandle) -> OverlayConfig {
        let mut next = self.get_config();
        next.per_game_positions.clear();
        self.update_config(app, next)
    }

    pub fn start_game_position_watcher(
        self: &Arc<Self>,
        app: AppHandle,
        store_state: Arc<Mutex<x20_protocol::AppState>>,
    ) {
        // Keep the pre-declared overlay window reusable on Alt+F4 instead of destroying it,
        // and cleanly exit the whole process when the main window is destroyed.
        if let Some(overlay_win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            let mgr_close = Arc::clone(self);
            let app_close = app.clone();
            overlay_win.on_window_event(move |ev| {
                if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
                    api.prevent_close();
                    let _ = mgr_close.toggle_enabled(&app_close, Some(false));
                }
            });
        }
        if let Some(main_win) = app.get_webview_window("main") {
            let app_exit = app.clone();
            main_win.on_window_event(move |ev| {
                if let tauri::WindowEvent::Destroyed = ev {
                    app_exit.exit(0);
                }
            });
        }

        let mgr = Arc::clone(self);
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(1600));
            let boot_cfg = mgr.get_config();
            if boot_cfg.enabled {
                let app_boot = app.clone();
                let cfg_boot = boot_cfg.clone();
                let _ = app.run_on_main_thread(move || {
                    apply_overlay_window_state(&app_boot, &cfg_boot, None);
                });
            }

            let mut last_game: Option<String> = None;
            loop {
                std::thread::sleep(std::time::Duration::from_millis(1800));
                let cfg = mgr.get_config();
                if !cfg.enabled {
                    last_game = None;
                    if let Ok(mut guard) = mgr.active_game.lock() {
                        *guard = None;
                    }
                    continue;
                }
                let games = store_state
                    .lock()
                    .map(|s| s.games.clone())
                    .unwrap_or_default();
                let current_game = detect_currently_playing_game(&games).matched_game_title;
                if let Ok(mut guard) = mgr.active_game.lock() {
                    *guard = current_game.clone();
                }
                if current_game != last_game {
                    last_game = current_game.clone();
                    let app_move = app.clone();
                    let cfg_move = cfg.clone();
                    let game_move = current_game.clone();
                    let _ = app.run_on_main_thread(move || {
                        apply_overlay_window_state(&app_move, &cfg_move, game_move.as_deref());
                    });
                }
            }
        });
    }
}

pub fn build_overlay_live_snapshot(
    mgr: &OverlayManager,
    store: &AppStore,
) -> OverlayLiveSnapshot {
    let config = mgr.get_config();
    let slot = store
        .state
        .lock()
        .ok()
        .and_then(|st| {
            st.slots
                .iter()
                .find(|s| s.slot_index == st.active_slot)
                .or_else(|| st.slots.first())
                .cloned()
        });

    let preferred_idx = slot.as_ref().map(|s| s.slot_index).unwrap_or(1).clamp(1, 4);
    let mut input = poll_xinput_slot(preferred_idx);
    // If preferred XInput slot isn't live (e.g. Bluetooth controller mapped to slot 2/3/4), fall back to any live slot
    if !input.connected {
        for candidate in 1..=4u8 {
            if candidate == preferred_idx {
                continue;
            }
            let probe = poll_xinput_slot(candidate);
            if probe.connected {
                input = probe;
                break;
            }
        }
    }
    let active_game = mgr.cached_active_game();

    OverlayLiveSnapshot {
        config,
        slot,
        input,
        active_game,
    }
}

pub fn apply_overlay_window_state(
    app: &AppHandle,
    cfg: &OverlayConfig,
    active_game: Option<&str>,
) {
    let Some(win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) else {
        return;
    };

    if !cfg.enabled {
        let _ = win.set_ignore_cursor_events(false);
        let _ = win.hide();
        return;
    }

    let (logical_w, logical_h) = overlay_logical_dimensions(cfg.mode, cfg.scale);
    let target_pos = active_game
        .and_then(|g| cfg.per_game_positions.get(g))
        .unwrap_or(&cfg.default_position);

    let scale = win.scale_factor().unwrap_or(1.0).max(1.0);
    let phys_w = (logical_w * scale).round() as u32;
    let phys_h = (logical_h * scale).round() as u32;
    let _ = win.set_size(PhysicalSize::new(phys_w, phys_h));
    let _ = win.set_position(PhysicalPosition::new(target_pos.x, target_pos.y));
    let _ = win.set_always_on_top(true);
    let _ = win.set_ignore_cursor_events(cfg.click_through);
    let _ = win.show();

    #[cfg(target_os = "windows")]
    if let Ok(hwnd) = win.hwnd() {
        win_overlay_style::apply(
            hwnd.0 as *mut core::ffi::c_void,
            cfg.opacity,
            cfg.click_through,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_bounded_overlay_dimensions_per_mode() {
        let (fw, fh) = overlay_logical_dimensions(OverlayDisplayMode::Full, 1.0);
        let (bw, bh) = overlay_logical_dimensions(OverlayDisplayMode::BatteryOnly, 1.0);
        let (pw, ph) = overlay_logical_dimensions(OverlayDisplayMode::PadOnly, 1.0);
        assert!(fw > bw && fh > bh);
        assert!(pw > bw && ph > bh);
        let (clamped_w, _) = overlay_logical_dimensions(OverlayDisplayMode::Full, 5.0);
        assert_eq!(clamped_w, (332.0_f64 * 1.35).round());
    }
}
