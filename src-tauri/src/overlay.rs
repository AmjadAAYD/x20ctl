//! Always-on-top transparent, draggable Desktop & In-Game HUD Overlay window manager.
//!
//! Renders a lightweight secondary WebviewWindow (`label = "overlay"`) showing live controller
//! battery telemetry and a 3D interactive miniature controller widget. Remembers per-game screen
//! placements so players can drag the widget to the cleanest corner for each game, and supports
//! one-click cursor pass-through locking (`set_ignore_cursor_events`).

use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};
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
        OverlayDisplayMode::Full => (328.0, 232.0),
        OverlayDisplayMode::BatteryOnly => (232.0, 74.0),
        OverlayDisplayMode::PadOnly => (312.0, 204.0),
    };
    ((base_w * s).round(), (base_h * s).round())
}

impl OverlayManager {
    pub fn load_or_default() -> Self {
        let mut cfg = fs::read_to_string(overlay_config_path())
            .ok()
            .and_then(|raw| serde_json::from_str::<OverlayConfig>(&raw).ok())
            .unwrap_or_default();
        // Always start unlocked if restored so a user never gets stuck with an invisible click-through lock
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
        // Opening manually always starts interactive if previously hidden while locked
        if next.enabled && explicit == Some(true) {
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

    /// Background watcher that automatically moves the open overlay to the user's saved
    /// placement whenever they switch between games (or back to the desktop).
    pub fn start_game_position_watcher(
        self: &Arc<Self>,
        app: AppHandle,
        store_state: Arc<Mutex<x20_protocol::AppState>>,
    ) {
        let mgr = Arc::clone(self);
        std::thread::spawn(move || {
            // If user left the overlay enabled in their last session, restore it cleanly after boot.
            std::thread::sleep(std::time::Duration::from_millis(1200));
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

    let slot_idx = slot.as_ref().map(|s| s.slot_index).unwrap_or(1);
    let input = poll_xinput_slot(slot_idx);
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
    let (logical_w, logical_h) = overlay_logical_dimensions(cfg.mode, cfg.scale);
    let target_pos = active_game
        .and_then(|g| cfg.per_game_positions.get(g))
        .unwrap_or(&cfg.default_position);

    if !cfg.enabled {
        if let Some(win) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
            let _ = win.hide();
        }
        return;
    }

    let win = if let Some(existing) = app.get_webview_window(OVERLAY_WINDOW_LABEL) {
        existing
    } else {
        let builder = WebviewWindowBuilder::new(
            app,
            OVERLAY_WINDOW_LABEL,
            WebviewUrl::App("index.html?window=overlay".into()),
        )
        .title("X20CTL HUD Overlay")
        .inner_size(logical_w, logical_h)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(true);

        match builder.build() {
            Ok(w) => w,
            Err(err) => {
                eprintln!("Overlay window build failed: {err}");
                return;
            }
        }
    };

    let scale = win.scale_factor().unwrap_or(1.0).max(1.0);
    let phys_w = (logical_w * scale).round() as u32;
    let phys_h = (logical_h * scale).round() as u32;
    let _ = win.set_size(PhysicalSize::new(phys_w, phys_h));
    let _ = win.set_position(PhysicalPosition::new(target_pos.x, target_pos.y));
    let _ = win.set_always_on_top(true);
    let _ = win.set_ignore_cursor_events(cfg.click_through);
    let _ = win.show();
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
        assert_eq!(clamped_w, (328.0_f64 * 1.35).round());
    }
}
