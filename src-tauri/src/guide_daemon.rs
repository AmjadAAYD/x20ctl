//! Global Windows Xbox / Home Button Dual-Action Daemon (PS5-style).
//! - Hold Home (~750ms) anywhere in Windows: gentle grip pulse + toggles Fullscreen Horizon Console Mode.
//! - Quick Blade combo (Home + RB default, or Home + Start / Double-Tap Home): toggles Always-On-Top Quick Blade.
//! Polls Win32 XInputGetStateEx (ordinal 100) globally at ~22 Hz idle and 60 Hz while Home is pressed.

use serde::{Deserialize, Serialize};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use voltgeist_transport::{
    poll_xinput_buttons_fast, pulse_xinput_rumble, XINPUT_BTN_GUIDE, XINPUT_BTN_RB,
    XINPUT_BTN_START,
};

use crate::tray::{
    enter_console_mode, exit_console_mode_to_tray, hide_popover_to_tray, show_quick_tray_popover,
    TrayController,
};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GuideDaemonConfig {
    pub enabled: bool,
    pub hold_ms: u32,
    /// "home_rb" | "home_start" | "double_tap" | "disabled"
    pub quick_combo: String,
    pub fullscreen_on_wake: bool,
}

impl Default for GuideDaemonConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            hold_ms: 750,
            quick_combo: "home_rb".into(),
            fullscreen_on_wake: true,
        }
    }
}

impl GuideDaemonConfig {
    pub fn sanitized(mut self) -> Self {
        self.hold_ms = self.hold_ms.clamp(350, 2000);
        self.quick_combo = match self.quick_combo.trim().to_ascii_lowercase().as_str() {
            "home_rb" => "home_rb".into(),
            "home_start" => "home_start".into(),
            "double_tap" => "double_tap".into(),
            "disabled" => "disabled".into(),
            _ => "home_rb".into(),
        };
        self
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GuideAction {
    ToggleConsoleMode,
    ToggleQuickBlade,
}

/// Pure deterministic state machine for Xbox/Home hold + quick blade combo detection.
#[derive(Debug, Default)]
pub struct GuideDetector {
    home_down_at: Option<u64>,
    hold_fired: bool,
    combo_fired: bool,
    last_short_tap_release: Option<u64>,
    last_action_at: Option<u64>,
}

impl GuideDetector {
    pub fn reset(&mut self) {
        self.home_down_at = None;
        self.hold_fired = false;
        self.combo_fired = false;
        self.last_short_tap_release = None;
    }

    pub fn is_home_held(&self) -> bool {
        self.home_down_at.is_some()
    }

    pub fn tick(&mut self, now_ms: u64, buttons: u16, cfg: &GuideDaemonConfig) -> Option<GuideAction> {
        if !cfg.enabled {
            self.reset();
            return None;
        }

        const ACTION_COOLDOWN_MS: u64 = 450;
        const SHORT_TAP_MAX_MS: u64 = 320;
        const DOUBLE_TAP_WINDOW_MS: u64 = 380;

        let home_pressed = (buttons & XINPUT_BTN_GUIDE) != 0;
        let in_cooldown = self
            .last_action_at
            .map(|t| now_ms.saturating_sub(t) < ACTION_COOLDOWN_MS)
            .unwrap_or(false);

        if home_pressed {
            if self.home_down_at.is_none() {
                self.home_down_at = Some(now_ms);
                self.hold_fired = false;
                self.combo_fired = false;

                if cfg.quick_combo == "double_tap" && !in_cooldown {
                    if let Some(prev_rel) = self.last_short_tap_release {
                        if now_ms.saturating_sub(prev_rel) <= DOUBLE_TAP_WINDOW_MS {
                            self.combo_fired = true;
                            self.last_short_tap_release = None;
                            self.last_action_at = Some(now_ms);
                            return Some(GuideAction::ToggleQuickBlade);
                        }
                    }
                }
            }

            if !self.combo_fired && !self.hold_fired && !in_cooldown {
                let combo_hit = match cfg.quick_combo.as_str() {
                    "home_rb" => (buttons & XINPUT_BTN_RB) != 0,
                    "home_start" => (buttons & XINPUT_BTN_START) != 0,
                    _ => false,
                };
                if combo_hit {
                    self.combo_fired = true;
                    self.last_short_tap_release = None;
                    self.last_action_at = Some(now_ms);
                    return Some(GuideAction::ToggleQuickBlade);
                }

                if let Some(down_at) = self.home_down_at {
                    if now_ms.saturating_sub(down_at) >= u64::from(cfg.hold_ms.clamp(350, 2000)) {
                        self.hold_fired = true;
                        self.last_short_tap_release = None;
                        self.last_action_at = Some(now_ms);
                        return Some(GuideAction::ToggleConsoleMode);
                    }
                }
            }
        } else if let Some(down_at) = self.home_down_at.take() {
            let held_for = now_ms.saturating_sub(down_at);
            if !self.hold_fired && !self.combo_fired && held_for <= SHORT_TAP_MAX_MS {
                self.last_short_tap_release = Some(now_ms);
            } else {
                self.last_short_tap_release = None;
            }
            self.hold_fired = false;
            self.combo_fired = false;
        }

        None
    }
}

pub struct GuideDaemonManager {
    config: Arc<Mutex<GuideDaemonConfig>>,
}

impl GuideDaemonManager {
    pub fn new() -> Self {
        Self {
            config: Arc::new(Mutex::new(GuideDaemonConfig::default())),
        }
    }

    pub fn get_config(&self) -> GuideDaemonConfig {
        self.config
            .lock()
            .map(|c| c.clone())
            .unwrap_or_default()
    }

    pub fn set_config(&self, next: GuideDaemonConfig) -> GuideDaemonConfig {
        let clean = next.sanitized();
        if let Ok(mut guard) = self.config.lock() {
            *guard = clean.clone();
        }
        clean
    }

    pub fn start_background_loop(&self, app: AppHandle, tray_ctrl: Arc<TrayController>) {
        let cfg_arc = Arc::clone(&self.config);
        std::thread::spawn(move || {
            let start = Instant::now();
            let mut detector = GuideDetector::default();

            loop {
                let cfg = cfg_arc.lock().map(|c| c.clone()).unwrap_or_default();
                if !cfg.enabled {
                    detector.reset();
                    std::thread::sleep(Duration::from_millis(250));
                    continue;
                }

                let mut combined_buttons: u16 = 0;
                let mut active_slot: u8 = 1;
                let mut any_connected = false;
                for slot in 1..=4u8 {
                    if let Some(mask) = poll_xinput_buttons_fast(slot) {
                        if !any_connected {
                            active_slot = slot;
                            any_connected = true;
                        }
                        if (mask & XINPUT_BTN_GUIDE) != 0 {
                            active_slot = slot;
                        }
                        combined_buttons |= mask;
                    }
                }

                let now_ms = start.elapsed().as_millis() as u64;
                if let Some(action) = detector.tick(now_ms, combined_buttons, &cfg) {
                    dispatch_guide_action(&app, &tray_ctrl, active_slot, action, &cfg);
                }

                let sleep_ms = if detector.is_home_held() {
                    16
                } else if any_connected {
                    45
                } else {
                    180
                };
                std::thread::sleep(Duration::from_millis(sleep_ms));
            }
        });
    }
}

fn dispatch_guide_action(
    app: &AppHandle,
    tray_ctrl: &Arc<TrayController>,
    slot: u8,
    action: GuideAction,
    cfg: &GuideDaemonConfig,
) {
    match action {
        GuideAction::ToggleConsoleMode => {
            let _ = pulse_xinput_rumble(slot, 32, 42, 95);
            let should_exit = app
                .get_webview_window("main")
                .map(|win| {
                    let visible = win.is_visible().unwrap_or(false);
                    let focused = win.is_focused().unwrap_or(false);
                    let in_popover = tray_ctrl.currently_in_popover.load(Ordering::SeqCst);
                    let in_console = tray_ctrl.currently_in_console_mode.load(Ordering::SeqCst)
                        || win.is_fullscreen().unwrap_or(false);
                    visible && focused && !in_popover && in_console
                })
                .unwrap_or(false);

            if should_exit {
                exit_console_mode_to_tray(app, tray_ctrl);
            } else {
                enter_console_mode(app, tray_ctrl, cfg.fullscreen_on_wake);
            }
        }
        GuideAction::ToggleQuickBlade => {
            let _ = pulse_xinput_rumble(slot, 18, 28, 65);
            let popover_open = tray_ctrl.currently_in_popover.load(Ordering::SeqCst)
                && app
                    .get_webview_window("main")
                    .and_then(|w| w.is_visible().ok())
                    .unwrap_or(false);
            if popover_open {
                hide_popover_to_tray(app, tray_ctrl);
            } else {
                show_quick_tray_popover(app, tray_ctrl);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hold_home_triggers_console_mode_once_per_press() {
        let cfg = GuideDaemonConfig::default();
        let mut det = GuideDetector::default();

        assert_eq!(det.tick(1000, XINPUT_BTN_GUIDE, &cfg), None);
        assert_eq!(det.tick(1600, XINPUT_BTN_GUIDE, &cfg), None);
        assert_eq!(
            det.tick(1750, XINPUT_BTN_GUIDE, &cfg),
            Some(GuideAction::ToggleConsoleMode)
        );
        // Holding longer does not double-fire
        assert_eq!(det.tick(2500, XINPUT_BTN_GUIDE, &cfg), None);
        // Release resets state cleanly
        assert_eq!(det.tick(2600, 0, &cfg), None);
        // Next hold fires again after cooldown
        assert_eq!(det.tick(3100, XINPUT_BTN_GUIDE, &cfg), None);
        assert_eq!(
            det.tick(3850, XINPUT_BTN_GUIDE, &cfg),
            Some(GuideAction::ToggleConsoleMode)
        );
    }

    #[test]
    fn home_plus_rb_triggers_quick_blade_and_cancels_console_hold() {
        let cfg = GuideDaemonConfig::default();
        let mut det = GuideDetector::default();

        assert_eq!(det.tick(1000, XINPUT_BTN_GUIDE, &cfg), None);
        assert_eq!(
            det.tick(1120, XINPUT_BTN_GUIDE | XINPUT_BTN_RB, &cfg),
            Some(GuideAction::ToggleQuickBlade)
        );
        // Continuing to hold Home past 750ms after combo MUST NOT also trigger Console Mode
        assert_eq!(det.tick(2200, XINPUT_BTN_GUIDE, &cfg), None);
        assert_eq!(det.tick(2300, 0, &cfg), None);
    }

    #[test]
    fn double_tap_home_triggers_quick_blade_when_configured() {
        let cfg = GuideDaemonConfig {
            quick_combo: "double_tap".into(),
            ..GuideDaemonConfig::default()
        };
        let mut det = GuideDetector::default();

        assert_eq!(det.tick(1000, XINPUT_BTN_GUIDE, &cfg), None);
        assert_eq!(det.tick(1120, 0, &cfg), None);
        assert_eq!(
            det.tick(1320, XINPUT_BTN_GUIDE, &cfg),
            Some(GuideAction::ToggleQuickBlade)
        );
    }

    #[test]
    fn disabled_daemon_never_emits_actions() {
        let cfg = GuideDaemonConfig {
            enabled: false,
            ..GuideDaemonConfig::default()
        };
        let mut det = GuideDetector::default();
        assert_eq!(det.tick(1000, XINPUT_BTN_GUIDE, &cfg), None);
        assert_eq!(det.tick(2500, XINPUT_BTN_GUIDE | XINPUT_BTN_RB, &cfg), None);
    }
}
