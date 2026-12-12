pub mod colors;
pub mod phrasebook;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use voltgeist_protocol::catalog800::{famous_800_games, normalize_title, FamousGame};
use voltgeist_protocol::models::make_slot_with_link;
use voltgeist_protocol::{validate_safe_write, ConnectionMode, ControllerModelId, Op, PlayerSlot};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct AgentProfilePatch {
    pub left_deadzone: Option<u8>,
    pub right_deadzone: Option<u8>,
    pub lt_deadzone: Option<u8>,
    pub rt_deadzone: Option<u8>,
    pub left_outer_full: Option<u8>,
    pub right_outer_full: Option<u8>,
    pub lt_outer_full: Option<u8>,
    pub rt_outer_full: Option<u8>,
    pub left_anti_deadzone: Option<u8>,
    pub right_anti_deadzone: Option<u8>,
    pub left_curve_points: Option<[u8; 4]>,
    pub right_curve_points: Option<[u8; 4]>,
    pub lt_curve_points: Option<[u8; 4]>,
    pub rt_curve_points: Option<[u8; 4]>,
    pub curve_preset: Option<String>,
    pub gate: Option<String>,
    pub remaps: BTreeMap<String, String>,
    pub turbo_hz: BTreeMap<String, u8>,
    pub rapid_trigger: Option<bool>,
    pub snap_tap: Option<bool>,
    pub gyro_to_mouse: Option<bool>,
    pub pc_mode_enabled: Option<bool>,
    pub mouse_mode_enabled: Option<bool>,
    pub audio_haptics_enabled: Option<bool>,
    pub vibration_pct: Option<u8>,
    pub eco_mode: Option<bool>,
    pub rgb_mode: Option<String>,
    pub rgb_effect: Option<String>,
    pub rgb_color_hex: Option<String>,
    pub rgb_brightness: Option<u8>,
    pub reset_curves: bool,
    pub reset_all: bool,
    pub open_tab: Option<String>,
    pub recommended_tab: String,
    pub diff_badges: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AgentRecommendation {
    pub id: String,
    pub title: String,
    pub summary: String,
    pub rationale: String,
    pub safety_checks: Vec<String>,
    pub patch: AgentProfilePatch,
    pub target_game: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AgentResponse {
    pub reply: String,
    pub recap: String,
    pub intent: String,
    pub matched_source: String,
    pub recommendations: Vec<AgentRecommendation>,
    pub suggestions: Vec<String>,
    pub ota_guard_enforced: bool,
    pub eco_restricted: bool,
    pub standby_mode: bool,
}

fn ota_guard_active() -> bool {
    validate_safe_write(Op::SetMode as u8, &[0x02, 0xDF, 0xAB]).is_err()
}

fn build_diff_badges(p: &AgentProfilePatch) -> Vec<String> {
    let mut badges = Vec::new();
    if p.reset_all {
        badges.push("Reset All Settings".into());
    } else if p.reset_curves {
        badges.push("Reset Stick & Trigger Curves".into());
    }
    if let (Some(l), Some(r)) = (p.left_deadzone, p.right_deadzone) {
        if l == r {
            badges.push(format!("Stick Deadzones {l}%"));
        } else {
            badges.push(format!("LS DZ {l}%"));
            badges.push(format!("RS DZ {r}%"));
        }
    } else {
        if let Some(l) = p.left_deadzone {
            badges.push(format!("L-Stick DZ {l}%"));
        }
        if let Some(r) = p.right_deadzone {
            badges.push(format!("R-Stick DZ {r}%"));
        }
    }
    if let (Some(lt), Some(rt)) = (p.lt_deadzone, p.rt_deadzone) {
        if lt == rt {
            badges.push(format!("Trigger DZ {lt}%"));
        } else {
            badges.push(format!("LT DZ {lt}%"));
            badges.push(format!("RT DZ {rt}%"));
        }
    } else {
        if let Some(lt) = p.lt_deadzone {
            badges.push(format!("LT DZ {lt}%"));
        }
        if let Some(rt) = p.rt_deadzone {
            badges.push(format!("RT DZ {rt}%"));
        }
    }
    if let Some(v) = p.left_outer_full {
        badges.push(format!("L-Stick Full {v}%"));
    }
    if let Some(v) = p.right_outer_full {
        badges.push(format!("R-Stick Full {v}%"));
    }
    if let Some(v) = p.lt_outer_full {
        badges.push(format!("LT Full {v}%"));
    }
    if let Some(v) = p.rt_outer_full {
        badges.push(format!("RT Full {v}%"));
    }
    if let Some(v) = p.left_anti_deadzone {
        badges.push(format!("L-Stick Anti-DZ {v}%"));
    }
    if let Some(v) = p.right_anti_deadzone {
        badges.push(format!("R-Stick Anti-DZ {v}%"));
    }
    if let Some(ref preset) = p.curve_preset {
        badges.push(format!("Curve: {}", title_case(preset)));
    } else {
        if let Some([x1, y1, x2, y2]) = p.left_curve_points {
            badges.push(format!("L-Curve {x1},{y1},{x2},{y2}"));
        }
        if let Some([x1, y1, x2, y2]) = p.right_curve_points {
            badges.push(format!("R-Curve {x1},{y1},{x2},{y2}"));
        }
        if let Some([x1, y1, x2, y2]) = p.lt_curve_points {
            badges.push(format!("LT Curve {x1},{y1},{x2},{y2}"));
        }
        if let Some([x1, y1, x2, y2]) = p.rt_curve_points {
            badges.push(format!("RT Curve {x1},{y1},{x2},{y2}"));
        }
    }
    if let Some(ref gate) = p.gate {
        badges.push(format!("{gate} Gate"));
    }
    for (from, to) in &p.remaps {
        badges.push(format!("{from} -> {to}"));
    }
    for (btn, hz) in &p.turbo_hz {
        if *hz == 0 {
            badges.push(format!("Turbo {btn}: Off"));
        } else {
            badges.push(format!("Turbo {btn}: {hz} Hz"));
        }
    }
    if let Some(rt) = p.rapid_trigger {
        badges.push(if rt { "Rapid Trigger ON".into() } else { "Rapid Trigger OFF".into() });
    }
    if let Some(st) = p.snap_tap {
        badges.push(if st { "Snap Tap ON".into() } else { "Snap Tap OFF".into() });
    }
    if let Some(gm) = p.gyro_to_mouse {
        badges.push(if gm { "Gyro-to-Mouse ON".into() } else { "Gyro-to-Mouse OFF".into() });
    }
    if let Some(pc) = p.pc_mode_enabled {
        badges.push(if pc { "PC Mode ON".into() } else { "PC Mode OFF".into() });
    }
    if let Some(mm) = p.mouse_mode_enabled {
        badges.push(if mm { "Mouse Mode ON".into() } else { "Mouse Mode OFF".into() });
    }
    if let Some(ah) = p.audio_haptics_enabled {
        badges.push(if ah { "Audio Haptics ON".into() } else { "Audio Haptics OFF".into() });
    }
    if let Some(vib) = p.vibration_pct {
        badges.push(format!("Vibration {vib}%"));
    }
    if let Some(eco) = p.eco_mode {
        badges.push(if eco { "Eco Saver ON".into() } else { "Eco Saver OFF".into() });
    }
    if let Some(ref mode) = p.rgb_mode {
        if let Some(ref hex) = p.rgb_color_hex {
            badges.push(format!("RGB {mode} {hex}"));
        } else {
            badges.push(format!("RGB {mode}"));
        }
    } else if let Some(ref hex) = p.rgb_color_hex {
        badges.push(format!("RGB {hex}"));
    }
    if let Some(ref eff) = p.rgb_effect {
        if eff != "none" {
            badges.push(format!("Effect: {}", eff.replace('_', " ")));
        }
    }
    if let Some(ref tab) = p.open_tab {
        badges.push(format!("Open {}", title_case(tab)));
    }
    badges
}

fn title_case(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        None => String::new(),
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
    }
}

fn clamp_for_slot(
    mut patch: AgentProfilePatch,
    slot: &PlayerSlot,
    standby_mode: bool,
) -> (AgentProfilePatch, Vec<String>) {
    let mut checks = vec!["OTA SET_MODE (0x1D) permanently blocked".to_string()];

    if slot.eco_mode {
        if patch.vibration_pct.is_some() {
            patch.vibration_pct = Some(0);
        }
        if patch.rgb_mode.is_some() || patch.rgb_color_hex.is_some() || patch.rgb_effect.is_some() {
            patch.rgb_mode = Some("Off".to_string());
            patch.rgb_effect = Some("none".to_string());
            patch.rgb_brightness = Some(0);
        }
        checks.push("Eco Saver active: rumble and RGB clamped to 0%".to_string());
    } else if standby_mode {
        checks.push("Standby draft: ready to sync once controller connects".to_string());
    } else if slot.capabilities.motors == 0 && patch.vibration_pct.is_some() {
        patch.vibration_pct = Some(0);
        checks.push("Capability check: no rumble motors reported".to_string());
    } else {
        checks.push(format!(
            "Hardware check: {} at {} Hz",
            slot.display_name, slot.polling_hz
        ));
    }

    if !standby_mode && slot.capabilities.lighting == 0 && (patch.rgb_mode.is_some() || patch.rgb_color_hex.is_some()) {
        patch.rgb_mode = Some("Off".to_string());
        patch.rgb_effect = Some("none".to_string());
        checks.push("Lighting check: controller has no BLE RGB zones".to_string());
    }

    patch.diff_badges = build_diff_badges(&patch);
    (patch, checks)
}

fn default_suggestions() -> Vec<String> {
    vec![
        "Tune for Rocket League".into(),
        "Make my lights neon purple".into(),
        "Hair triggers for shooting".into(),
        "Swap A and B".into(),
        "Fix my stick drift".into(),
        "Turbo on X at 12".into(),
    ]
}

fn build_fps_rec(slot: &PlayerSlot, game: Option<&FamousGame>, standby: bool) -> AgentRecommendation {
    let accent = game.map(|g| g.accent_hex.clone()).unwrap_or_else(|| "#38BDF8".into());
    let base = AgentProfilePatch {
        left_deadzone: Some(2),
        right_deadzone: Some(2),
        lt_deadzone: Some(0),
        rt_deadzone: Some(0),
        lt_outer_full: Some(45),
        rt_outer_full: Some(40),
        curve_preset: Some("quick".into()),
        rapid_trigger: Some(true),
        snap_tap: Some(true),
        gyro_to_mouse: Some(true),
        vibration_pct: Some(35),
        rgb_mode: Some("Solid".into()),
        rgb_effect: Some("none".into()),
        rgb_color_hex: Some(accent),
        rgb_brightness: Some(80),
        recommended_tab: "curves".into(),
        ..Default::default()
    };
    let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
    let title = game
        .map(|g| format!("{} - Competitive FPS Tune", g.title))
        .unwrap_or_else(|| "Competitive FPS Hair-Trigger".into());
    AgentRecommendation {
        id: "agent-fps".into(),
        title,
        summary: "2% stick deadzones, 40% hair triggers, Quick response curve, Rapid Trigger + Snap Tap.".into(),
        rationale: format!(
            "Minimizes stick initiation delay and trigger travel on {} ({} Hz).",
            slot.display_name, slot.polling_hz
        ),
        safety_checks,
        patch,
        target_game: game.map(|g| g.title.clone()).or_else(|| Some("Competitive FPS".into())),
    }
}

fn build_racing_rec(slot: &PlayerSlot, game: Option<&FamousGame>, standby: bool) -> AgentRecommendation {
    let accent = game.map(|g| g.accent_hex.clone()).unwrap_or_else(|| "#F59E0B".into());
    let base = AgentProfilePatch {
        left_deadzone: Some(3),
        right_deadzone: Some(5),
        lt_deadzone: Some(0),
        rt_deadzone: Some(0),
        lt_outer_full: Some(100),
        rt_outer_full: Some(100),
        lt_curve_points: Some([30, 23, 72, 65]),
        rt_curve_points: Some([30, 23, 72, 65]),
        curve_preset: Some("smooth".into()),
        rapid_trigger: Some(false),
        snap_tap: Some(false),
        gyro_to_mouse: Some(false),
        vibration_pct: Some(85),
        rgb_mode: Some("Solid".into()),
        rgb_effect: Some("trigger_glow".into()),
        rgb_color_hex: Some(accent),
        rgb_brightness: Some(85),
        recommended_tab: "curves".into(),
        ..Default::default()
    };
    let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
    let title = game
        .map(|g| format!("{} - Precision Throttle & Steering", g.title))
        .unwrap_or_else(|| "Linear Sim Racing & Throttle".into());
    AgentRecommendation {
        id: "agent-racing".into(),
        title,
        summary: "Smooth steering curve with progressive 0-100% throttle/brake modulation and strong grip rumble.".into(),
        rationale: format!(
            "Preserves full Hall trigger stroke on {} for smooth corner exits and braking.",
            slot.display_name
        ),
        safety_checks,
        patch,
        target_game: game.map(|g| g.title.clone()).or_else(|| Some("Racing / Sim".into())),
    }
}

fn build_rocket_league_rec(slot: &PlayerSlot, game: Option<&FamousGame>, standby: bool) -> AgentRecommendation {
    let accent = game.map(|g| g.accent_hex.clone()).unwrap_or_else(|| "#38BDF8".into());
    let base = AgentProfilePatch {
        left_deadzone: Some(5),
        right_deadzone: Some(6),
        lt_deadzone: Some(1),
        rt_deadzone: Some(1),
        left_outer_full: Some(92),
        lt_outer_full: Some(95),
        rt_outer_full: Some(95),
        curve_preset: Some("quick".into()),
        gate: Some("Square".into()),
        rapid_trigger: Some(false),
        snap_tap: Some(false),
        vibration_pct: Some(45),
        rgb_mode: Some("Solid".into()),
        rgb_effect: Some("trigger_glow".into()),
        rgb_color_hex: Some(accent),
        rgb_brightness: Some(85),
        recommended_tab: "curves".into(),
        ..Default::default()
    };
    let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
    AgentRecommendation {
        id: "agent-rocket-league".into(),
        title: "Rocket League - Aerial & Square Gate Tune".into(),
        summary: "5% left stick deadzone, Square gate for full diagonal aerial rotation, crisp throttle modulation.".into(),
        rationale: format!(
            "Gives full diagonal speed-flip authority and clean boost/throttle feel on {}.",
            slot.display_name
        ),
        safety_checks,
        patch,
        target_game: game.map(|g| g.title.clone()).or_else(|| Some("Rocket League".into())),
    }
}

fn build_rpg_rec(slot: &PlayerSlot, game: Option<&FamousGame>, standby: bool) -> AgentRecommendation {
    let accent = game.map(|g| g.accent_hex.clone()).unwrap_or_else(|| "#A855F7".into());
    let base = AgentProfilePatch {
        left_deadzone: Some(5),
        right_deadzone: Some(4),
        lt_deadzone: Some(4),
        rt_deadzone: Some(4),
        curve_preset: Some("smooth".into()),
        rapid_trigger: Some(false),
        snap_tap: Some(false),
        vibration_pct: Some(75),
        rgb_mode: Some("Breathe".into()),
        rgb_effect: Some("none".into()),
        rgb_color_hex: Some(accent),
        rgb_brightness: Some(72),
        recommended_tab: "buttons".into(),
        ..Default::default()
    };
    let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
    let title = game
        .map(|g| format!("{} - Action RPG Balanced", g.title))
        .unwrap_or_else(|| "Action RPG Balanced".into());
    AgentRecommendation {
        id: "agent-rpg".into(),
        title,
        summary: "Smooth camera sweep, comfortable 5% stick deadzones, rich grip haptics, breathing accent RGB.".into(),
        rationale: format!(
            "Built for third-person combat, camera panning, and dodge timing on {}.",
            slot.display_name
        ),
        safety_checks,
        patch,
        target_game: game.map(|g| g.title.clone()),
    }
}

fn build_fighting_rec(slot: &PlayerSlot, game: Option<&FamousGame>, standby: bool) -> AgentRecommendation {
    let accent = game.map(|g| g.accent_hex.clone()).unwrap_or_else(|| "#F43F5E".into());
    let base = AgentProfilePatch {
        left_deadzone: Some(4),
        right_deadzone: Some(8),
        lt_deadzone: Some(0),
        rt_deadzone: Some(0),
        lt_outer_full: Some(35),
        rt_outer_full: Some(35),
        curve_preset: Some("quick".into()),
        snap_tap: Some(true),
        vibration_pct: Some(55),
        rgb_mode: Some("Solid".into()),
        rgb_effect: Some("button_flash".into()),
        rgb_color_hex: Some(accent),
        rgb_brightness: Some(85),
        recommended_tab: "buttons".into(),
        ..Default::default()
    };
    let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
    let title = game
        .map(|g| format!("{} - Fighting & Combo Precision", g.title))
        .unwrap_or_else(|| "Fighting & Combo Precision".into());
    AgentRecommendation {
        id: "agent-fighting".into(),
        title,
        summary: "Instant trigger actuation (35%), Snap Tap clean directional SOCD, button flash feedback.".into(),
        rationale: format!(
            "Tightens directional reversals and EX/drive trigger timing on {}.",
            slot.display_name
        ),
        safety_checks,
        patch,
        target_game: game.map(|g| g.title.clone()),
    }
}

fn build_drift_rec(slot: &PlayerSlot, sticks: &[&str], standby: bool) -> AgentRecommendation {
    let use_left = sticks.is_empty() || sticks.contains(&"LeftStick");
    let use_right = sticks.is_empty() || sticks.contains(&"RightStick");
    let base = AgentProfilePatch {
        left_deadzone: if use_left { Some(8) } else { None },
        right_deadzone: if use_right { Some(8) } else { None },
        recommended_tab: "device".into(),
        ..Default::default()
    };
    let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
    AgentRecommendation {
        id: "agent-drift".into(),
        title: "Drift Guard & Center Calibration".into(),
        summary: "Raises inner deadzone to 8% to eliminate idle creep without touching outer range.".into(),
        rationale: "Stabilizes stick rest center and pairs cleanly with Hardware Diagnostics calibration.".into(),
        safety_checks,
        patch,
        target_game: None,
    }
}

fn build_eco_rec(slot: &PlayerSlot, enable: bool, standby: bool) -> AgentRecommendation {
    let base = if enable {
        AgentProfilePatch {
            vibration_pct: Some(0),
            rgb_mode: Some("Off".into()),
            rgb_effect: Some("none".into()),
            rgb_brightness: Some(0),
            audio_haptics_enabled: Some(false),
            eco_mode: Some(true),
            recommended_tab: "dashboard".into(),
            ..Default::default()
        }
    } else {
        AgentProfilePatch {
            vibration_pct: Some(65),
            rgb_mode: Some("Solid".into()),
            rgb_brightness: Some(75),
            eco_mode: Some(false),
            recommended_tab: "dashboard".into(),
            ..Default::default()
        }
    };
    let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
    AgentRecommendation {
        id: if enable { "agent-eco-on" } else { "agent-eco-off" }.into(),
        title: if enable {
            "Eco Saver Endurance"
        } else {
            "Disable Eco Saver"
        }
        .into(),
        summary: if enable {
            "Disables rumble motors, audio haptics, and RGB lighting to maximize wireless battery life."
        } else {
            "Restores standard vibration (65%) and RGB lighting."
        }
        .into(),
        rationale: "Best for long wireless sessions on 2.4 GHz or Bluetooth.".into(),
        safety_checks,
        patch,
        target_game: None,
    }
}

pub fn quick_presets_for_slot(slot: &PlayerSlot) -> Vec<AgentRecommendation> {
    vec![
        build_fps_rec(slot, None, false),
        build_rocket_league_rec(slot, None, false),
        build_racing_rec(slot, None, false),
        build_rpg_rec(slot, None, false),
    ]
}

fn contains_phrase_bounded(haystack: &str, needle: &str) -> bool {
    if needle.is_empty() {
        return false;
    }
    let h_bytes = haystack.as_bytes();
    let n_bytes = needle.as_bytes();
    if n_bytes.len() > h_bytes.len() {
        return false;
    }
    let mut start = 0;
    while let Some(pos) = haystack[start..].find(needle) {
        let abs = start + pos;
        let left_ok = abs == 0 || !h_bytes[abs - 1].is_ascii_alphanumeric();
        let right_end = abs + n_bytes.len();
        let right_ok = right_end == h_bytes.len() || !h_bytes[right_end].is_ascii_alphanumeric();
        if left_ok && right_ok {
            return true;
        }
        start = abs + 1;
    }
    false
}

fn find_catalog_game_in_prompt(prompt: &str) -> Option<&'static FamousGame> {
    let norm_prompt = normalize_title(prompt);
    if norm_prompt.len() < 3 {
        return None;
    }
    let mut best: Option<(&'static FamousGame, usize)> = None;
    for game in famous_800_games() {
        let norm_title = normalize_title(&game.title);
        if norm_title.len() >= 4 && contains_phrase_bounded(&norm_prompt, &norm_title) {
            let score = norm_title.len();
            if best.map_or(true, |(_, s)| score > s) {
                best = Some((game, score));
            }
        }
        for alias in &game.aliases {
            let norm_alias = normalize_title(alias);
            if norm_alias.len() >= 4 && contains_phrase_bounded(&norm_prompt, &norm_alias) {
                let score = norm_alias.len();
                if best.map_or(true, |(_, s)| score > s) {
                    best = Some((game, score));
                }
            }
        }
    }
    best.map(|(g, _)| g)
}

fn parse_four_curve_points(prompt: &str) -> Option<[u8; 4]> {
    for chunk in prompt.split_whitespace() {
        let cleaned = chunk.trim_matches(|c: char| !c.is_ascii_digit() && c != ',');
        let nums: Vec<u8> = cleaned
            .split(',')
            .filter_map(|p| p.trim().parse::<u16>().ok())
            .filter(|&v| v <= 100)
            .map(|v| v as u8)
            .collect();
        if nums.len() == 4 {
            return Some([nums[0], nums[1], nums[2], nums[3]]);
        }
    }
    None
}

fn is_question_prompt(lower: &str) -> bool {
    let trimmed = lower.trim();
    let starts_q = [
        "what ",
        "what's ",
        "whats ",
        "why ",
        "explain ",
        "tell me about ",
        "is it ",
        "does ",
        "do i need ",
        "should i ",
        "how does ",
        "how do ",
        "how is ",
    ]
    .iter()
    .any(|p| trimmed.starts_with(p));
    let asks_to_change = [
        "make ", "set ", "change ", "fix ", "turn ", "swap ", "remap ", "tune ",
    ]
    .iter()
    .any(|w| trimmed.contains(w));
    starts_q && !asks_to_change
}

fn answer_knowledge_question(lower: &str, ota_ok: bool, eco: bool, standby: bool) -> Option<AgentResponse> {
    let trimmed = lower.trim().trim_matches(|c: char| matches!(c, '!' | '?' | '.'));
    if matches!(trimmed, "help" | "help me" | "commands" | "what can i say" | "what do i say" | "?") {
        return Some(AgentResponse {
            reply: "Voltgeist runs 100% offline with 3,000+ phrasebook patterns, 800-game profiles, and natural RGB color parsing. Pick any command chip or type naturally.".into(),
            recap: "Try game tunes ('Tune for Rocket League'), lighting ('Make my lights dark teal'), curves ('My aim feels too twitchy'), remaps ('Swap A and B'), turbo ('Turbo on X at 12'), or modes ('Turn on PC mode').".into(),
            intent: "help".into(),
            matched_source: "knowledge".into(),
            recommendations: vec![],
            suggestions: default_suggestions(),
            ota_guard_enforced: ota_ok,
            eco_restricted: eco,
            standby_mode: standby,
        });
    }

    if lower.contains("dongle") || lower.contains("2.4") || lower.contains("keylinker") || lower.contains("unpaired") {
        return Some(AgentResponse {
            reply: "The 2.4 GHz dongle handles 1000 Hz gameplay input only. Settings, curves, and RGB write through the controller's simultaneous KeyLinker BLE service (d7f010e0).".into(),
            recap: "Keep PC Bluetooth turned ON while using the 2.4 GHz dongle; no manual Windows Bluetooth pairing is required.".into(),
            intent: "knowledge_dongle".into(),
            matched_source: "knowledge".into(),
            recommendations: vec![],
            suggestions: vec!["Open Diagnostics".into(), "Make my lights cyan".into(), "Turn on PC mode".into()],
            ota_guard_enforced: ota_ok,
            eco_restricted: eco,
            standby_mode: standby,
        });
    }

    if lower.contains("not detected") || lower.contains("can't find") || lower.contains("not connecting") {
        return Some(AgentResponse {
            reply: "Check that the rear mode switch is in XInput/2.4 GHz (or USB wired), keep PC Bluetooth ON for live RGB/config sync, then click the bottom-right dock pill or Scan Hardware.".into(),
            recap: "You can also open Hardware Diagnostics to inspect live XInput slots, USB receivers, and KeyLinker BLE visibility.".into(),
            intent: "troubleshoot_detect".into(),
            matched_source: "knowledge".into(),
            recommendations: vec![AgentRecommendation {
                id: "open-hardware".into(),
                title: "Open Hardware Diagnostics".into(),
                summary: "Inspect XInput slots, USB links, and KeyLinker BLE scanner.".into(),
                rationale: "Verifies real transport status without writing anything to hardware.".into(),
                safety_checks: vec!["Read-only diagnostics view".into()],
                patch: AgentProfilePatch {
                    open_tab: Some("hardware".into()),
                    recommended_tab: "hardware".into(),
                    diff_badges: vec!["Open Hardware Diagnostics".into()],
                    ..Default::default()
                },
                target_game: None,
            }],
            suggestions: vec!["Open Hardware".into(), "Why do I need Bluetooth with the dongle?".into()],
            ota_guard_enforced: ota_ok,
            eco_restricted: eco,
            standby_mode: standby,
        });
    }

    if lower.contains("double input") || lower.contains("two controllers") {
        return Some(AgentResponse {
            reply: "Double input happens when a game reads both the physical pad and PC Mode's virtual Xbox controller at the same time.".into(),
            recap: "Enable HidHide / Hide Physical Pad in PC Mode settings, or turn PC Mode off when using hardware-stored profiles only.".into(),
            intent: "troubleshoot_double_input".into(),
            matched_source: "knowledge".into(),
            recommendations: vec![],
            suggestions: vec!["Turn off PC mode".into(), "Open PC mode".into()],
            ota_guard_enforced: ota_ok,
            eco_restricted: eco,
            standby_mode: standby,
        });
    }

    if !is_question_prompt(lower) {
        return None;
    }

    let answer = if lower.contains("anti") && lower.contains("dead") {
        "Anti-Deadzone boosts tiny stick deflections past a game's built-in deadzone so micro-aim corrections register immediately. Start around 8-12%; too high makes aim feel twitchy."
    } else if lower.contains("deadzone") || lower.contains("dead zone") {
        "Inner Deadzone ignores tiny center stick movement to stop stick drift. Lower (2-4%) gives faster reaction; higher (7-10%) hides drift."
    } else if lower.contains("hair trigger") || lower.contains("rapid trigger") {
        "Hair Trigger lowers the full-press threshold (e.g. 40%) so shots fire on a shallow pull; Rapid Trigger resets actuation the instant you lift your finger. Great for FPS, avoid in racing games that need gradual throttle."
    } else if lower.contains("snap tap") || lower.contains("socd") {
        "Snap Tap (Last Input Priority) lets opposing movement directions switch instantly without releasing the previous key, sharpening counter-strafing."
    } else if lower.contains("square gate") {
        "Square Gate scales diagonal stick values to reach full 100% X and Y at corners, prized in Rocket League for faster diagonal aerial turns."
    } else if lower.contains("pc mode") {
        "PC Mode processes your custom curves, Rapid Trigger, Snap Tap, Gyro-to-Mouse, and macros live in software and outputs a virtual Xbox 360 / DualSense pad at up to 1000 Hz."
    } else if lower.contains("internet") || lower.contains("offline") {
        "Voltgeist runs 100% locally on your PC using the embedded 3,000+ phrase offline phrasebook and 800-game catalog. Zero cloud calls or internet required."
    } else if lower.contains("eco") {
        "Eco Saver zeros grip rumble motors, audio haptics, and LED strips to dramatically extend wireless battery life."
    } else {
        return None;
    };

    Some(AgentResponse {
        reply: answer.into(),
        recap: "Ask to apply any of these settings whenever you are ready.".into(),
        intent: "knowledge_qa".into(),
        matched_source: "knowledge".into(),
        recommendations: vec![],
        suggestions: default_suggestions(),
        ota_guard_enforced: ota_ok,
        eco_restricted: eco,
        standby_mode: standby,
    })
}

fn parse_open_tab_request(lower: &str) -> Option<(&'static str, &'static str)> {
    let wants_nav = lower.starts_with("open ")
        || lower.starts_with("show ")
        || lower.starts_with("go to ")
        || lower.starts_with("take me to ")
        || lower.starts_with("switch to ");
    if !wants_nav {
        return None;
    }
    if lower.contains("diagnostic") || lower.contains("hardware") || lower.contains("device") || lower.contains("calibrat") {
        Some(("hardware", "Hardware Diagnostics"))
    } else if lower.contains("curve") || lower.contains("stick") || lower.contains("trigger") {
        Some(("curves", "Stick & Trigger Curves"))
    } else if lower.contains("macro") || lower.contains("paddle") {
        Some(("macros", "Paddles & Macros"))
    } else if lower.contains("rgb") || lower.contains("light") || lower.contains("led") {
        Some(("rgb", "RGB Lighting Studio"))
    } else if lower.contains("haptic") || lower.contains("vibrat") || lower.contains("rumble") {
        Some(("haptics", "Vibration & Audio Haptics"))
    } else if lower.contains("screen") || lower.contains("lcd") {
        Some(("screen", "Screen Studio"))
    } else if lower.contains("mouse") {
        Some(("mouse", "Mouse Mode"))
    } else if lower.contains("pc mode") || lower.contains("pcmode") {
        Some(("pcmode", "PC Mode"))
    } else if lower.contains("button") || lower.contains("remap") {
        Some(("buttons", "Buttons & Remaps"))
    } else {
        None
    }
}

fn detect_stick_speed_intent(lower: &str) -> Option<bool> {
    let mentions_motion = [
        "stick", "sticks", "aim", "aiming", "camera", "look", "looking", "turn", "turning",
        "movement", "sensitivity", "crosshair", "speed",
    ]
    .iter()
    .any(|w| lower.contains(w));
    if !mentions_motion
        || lower.contains("trigger")
        || lower.contains("mouse")
        || lower.contains("turbo")
        || lower.contains("drift")
        || lower.contains("deadzone")
        || lower.contains("dead zone")
        || lower.chars().any(|c| c.is_ascii_digit())
    {
        return None;
    }
    let slower = lower.contains("too fast")
        || lower.contains("too quick")
        || lower.contains("too sensitive")
        || lower.contains("too twitchy")
        || lower.contains("too jumpy")
        || lower.contains("slower")
        || lower.contains("slow down")
        || lower.contains("less sensitive")
        || lower.contains("reduce sensitivity")
        || lower.contains("lower sensitivity");
    let faster = lower.contains("too slow")
        || lower.contains("sluggish")
        || lower.contains("faster")
        || lower.contains("quicker")
        || lower.contains("speed up")
        || lower.contains("more sensitive")
        || lower.contains("more responsive")
        || lower.contains("increase sensitivity");
    if slower == faster {
        None
    } else {
        Some(slower)
    }
}

fn single_response(
    reply: String,
    recap: String,
    intent: &str,
    source: &str,
    rec: AgentRecommendation,
    suggestions: Vec<String>,
    ota_ok: bool,
    eco: bool,
    standby: bool,
) -> AgentResponse {
    AgentResponse {
        reply,
        recap,
        intent: intent.to_string(),
        matched_source: source.to_string(),
        recommendations: vec![rec],
        suggestions,
        ota_guard_enforced: ota_ok,
        eco_restricted: eco,
        standby_mode: standby,
    }
}

pub fn recommend_for_prompt_with_standby(prompt: &str, slot: Option<&PlayerSlot>) -> AgentResponse {
    let standby_slot;
    let (active_slot, standby_mode) = match slot {
        Some(s) => (s, !s.connected),
        None => {
            standby_slot = make_slot_with_link(
                1,
                ControllerModelId::X20Pro,
                None,
                ConnectionMode::Dongle24G,
                false,
                None,
                Some("Standby".to_string()),
            );
            (&standby_slot, true)
        }
    };
    recommend_for_prompt_inner(prompt, active_slot, standby_mode)
}

pub fn recommend_for_prompt(prompt: &str, slot: &PlayerSlot) -> AgentResponse {
    recommend_for_prompt_inner(prompt, slot, !slot.connected)
}

fn recommend_for_prompt_inner(
    prompt: &str,
    slot: &PlayerSlot,
    standby_mode: bool,
) -> AgentResponse {
    let raw_trimmed = prompt.trim();
    let ota_ok = ota_guard_active();
    let eco = slot.eco_mode;

    if raw_trimmed.is_empty() {
        return AgentResponse {
            reply: format!(
                "Voltgeist is ready for {} with {} offline phrasebook patterns. Pick a tune or type what feels off.",
                slot.display_name,
                phrasebook::index().phrase_count()
            ),
            recap: "Every change previews its exact diff before applying and supports instant Undo.".into(),
            intent: "greeting".into(),
            matched_source: "direct".into(),
            recommendations: quick_presets_for_slot(slot),
            suggestions: default_suggestions(),
            ota_guard_enforced: ota_ok,
            eco_restricted: eco,
            standby_mode,
        };
    }

    let corrected = phrasebook::fix_spelling(raw_trimmed);
    let lower = corrected.to_ascii_lowercase();

    // 1. Permanent OTA 0x1D & Firmware Flash Safety Guard
    if contains_phrase_bounded(&lower, "firmware")
        || contains_phrase_bounded(&lower, "bootloader")
        || contains_phrase_bounded(&lower, "ota")
        || lower.contains("0x1d")
        || (contains_phrase_bounded(&lower, "flash")
            && !lower.contains("button flash")
            && !lower.contains("dual flash")
            && !lower.contains("flash lights"))
    {
        return AgentResponse {
            reply: "Firmware flashing and OTA SET_MODE (0x1D) writes are permanently blocked by the Voltgeist safety guard. I can safely tune sticks, triggers, remaps, turbo, RGB, haptics, and PC mode instead.".into(),
            recap: "Safe Write Policy guarantees config-only framing and blocks destructive bootloader opcodes.".into(),
            intent: "ota_blocked".into(),
            matched_source: "safety".into(),
            recommendations: vec![build_drift_rec(slot, &[], standby_mode)],
            suggestions: default_suggestions(),
            ota_guard_enforced: ota_ok,
            eco_restricted: eco,
            standby_mode,
        };
    }

    // 2. Knowledge Q&A, Troubleshooting, and HELP
    if let Some(qa) = answer_knowledge_question(&lower, ota_ok, eco, standby_mode) {
        return qa;
    }

    // 3. Direct Navigation ("open diagnostics", "show curves", etc.)
    if let Some((tab_id, tab_label)) = parse_open_tab_request(&lower) {
        let base = AgentProfilePatch {
            open_tab: Some(tab_id.into()),
            recommended_tab: tab_id.into(),
            ..Default::default()
        };
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: format!("nav-{tab_id}"),
            title: format!("Open {tab_label}"),
            summary: format!("Jumps straight to {tab_label} in Horizon Studio."),
            rationale: "Direct navigation command from Voltgeist.".into(),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            format!("Ready to jump straight to {tab_label}."),
            "Click Apply / Open to switch views immediately.".into(),
            "open_page",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    // 4. Natural RGB Lighting Effects (checked before solid colors so "moonlight pulse blue" keeps its effect!)
    if let Some(effect) = colors::parse_lighting_effect_request(raw_trimmed) {
        let base = AgentProfilePatch {
            rgb_mode: Some(effect.rgb_mode.clone()),
            rgb_effect: Some(effect.rgb_effect.clone()),
            rgb_color_hex: effect.color_hex.clone(),
            rgb_brightness: Some(effect.brightness),
            recommended_tab: "rgb".into(),
            ..Default::default()
        };
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: format!("rgb-effect-{}", effect.rgb_effect),
            title: format!("Lighting: {}", effect.summary),
            summary: format!(
                "Sets RGB mode to {} ({}% brightness){}.",
                patch.rgb_mode.as_deref().unwrap_or("Solid"),
                patch.rgb_brightness.unwrap_or(effect.brightness),
                patch
                    .rgb_color_hex
                    .as_deref()
                    .map(|h| format!(" with {h}"))
                    .unwrap_or_default()
            ),
            rationale: format!("Applies safely to {} RGB strips over KeyLinker BLE.", slot.display_name),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            format!("Prepared {} for {}.", effect.summary, slot.display_name),
            "Apply to update your controller LEDs and live Horizon dock glow immediately.".into(),
            "led_effect_set",
            "lighting",
            rec,
            vec![
                "Make my lights neon purple".into(),
                "Set lights to ambient screen sync".into(),
                "Turn off my rgb lights".into(),
            ],
            ota_ok,
            eco,
            standby_mode,
        );
    }

    // 5. Natural RGB Solid Color Parser ("dark teal", "blueish yellow", "warm white", "#FF8800")
    if let Some(col) = colors::parse_lighting_color_request(raw_trimmed) {
        let hex = col.hex();
        let base = AgentProfilePatch {
            rgb_mode: Some("Solid".into()),
            rgb_effect: Some("none".into()),
            rgb_color_hex: Some(hex.clone()),
            rgb_brightness: Some(85),
            recommended_tab: "rgb".into(),
            ..Default::default()
        };
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: format!("rgb-color-{}", hex.trim_start_matches('#')),
            title: format!("RGB Color: {} ({hex})", title_case(&col.name)),
            summary: format!("Sets solid controller lighting to {} ({hex}) at 85% brightness.", col.name),
            rationale: format!("Deterministic color mix ready for {} lighting zones.", slot.display_name),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            format!("I'll light up {} ({hex}) on {}.", col.name, slot.display_name),
            "Apply to sync the RGB strips and update the bottom-right dock glow.".into(),
            "led_color_set",
            "lighting",
            rec,
            vec![
                "Set lights to moonlight pulse cyan".into(),
                "Put rainbow effect on my lights".into(),
                "Turn off my rgb lights".into(),
            ],
            ota_ok,
            eco,
            standby_mode,
        );
    }

    let slots = phrasebook::extract_slots(&corrected);
    let target_sticks: Vec<&'static str> = if !slots.sticks.is_empty() {
        slots.sticks.clone()
    } else if let Some(imp) = slots.implied_stick {
        vec![imp]
    } else {
        vec!["LeftStick", "RightStick"]
    };
    let target_triggers: Vec<&'static str> = if !slots.triggers.is_empty() {
        slots.triggers.clone()
    } else {
        vec!["LeftTrigger", "RightTrigger"]
    };

    // 6. Direct Custom 4-Point Curve ("30,23,72,65")
    if let Some(pts) = parse_four_curve_points(raw_trimmed) {
        let for_triggers = !slots.triggers.is_empty() || lower.contains("trigger");
        let mut base = AgentProfilePatch {
            recommended_tab: "curves".into(),
            ..Default::default()
        };
        if for_triggers {
            if target_triggers.contains(&"LeftTrigger") {
                base.lt_curve_points = Some(pts);
            }
            if target_triggers.contains(&"RightTrigger") {
                base.rt_curve_points = Some(pts);
            }
        } else {
            if target_sticks.contains(&"LeftStick") {
                base.left_curve_points = Some(pts);
            }
            if target_sticks.contains(&"RightStick") {
                base.right_curve_points = Some(pts);
            }
        }
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: "direct-curve-points".into(),
            title: format!("Custom Curve ({},{},{},{})", pts[0], pts[1], pts[2], pts[3]),
            summary: format!(
                "Shapes {} response with exact Bezier control points {},{},{},{}.",
                if for_triggers { "trigger" } else { "stick" },
                pts[0],
                pts[1],
                pts[2],
                pts[3]
            ),
            rationale: "Applies your exact custom response points without altering deadzones or buttons.".into(),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            format!("Prepared exact curve points {},{},{},{}.", pts[0], pts[1], pts[2], pts[3]),
            "Open Stick & Trigger Curves after applying to inspect the live spline.".into(),
            "custom_curve_points",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    // 7. Direct Square Gate / Vibration / Audio Haptics / Eco / Mouse Mode
    if lower.contains("square gate") {
        let off = lower.contains("off") || lower.contains("disable") || lower.contains("circular");
        let gate_name = if off { "Circular" } else { "Square" };
        let base = AgentProfilePatch {
            gate: Some(gate_name.into()),
            recommended_tab: "curves".into(),
            ..Default::default()
        };
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: format!("direct-gate-{}", gate_name.to_ascii_lowercase()),
            title: format!("{gate_name} Stick Gate"),
            summary: if off {
                "Restores standard Circular radial stick gate."
            } else {
                "Enables Square Gate so diagonal stick inputs reach full 100% corner output."
            }
            .into(),
            rationale: "Ideal for Rocket League diagonal flips and fast aerial rotation.".into(),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            format!("I'll switch the stick gate to {gate_name}."),
            "Only the outer gate geometry changes; deadzones and remaps stay intact.".into(),
            "stick_square_gate",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    if lower.contains("audio haptic") || lower.contains("universal haptic") || lower.contains("music haptic") {
        let off = lower.contains("off") || lower.contains("disable") || lower.contains("stop");
        let base = AgentProfilePatch {
            audio_haptics_enabled: Some(!off),
            recommended_tab: "haptics".into(),
            ..Default::default()
        };
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: if off { "haptics-off" } else { "haptics-on" }.into(),
            title: if off { "Disable Audio Haptics" } else { "Enable Audio Haptics" }.into(),
            summary: if off {
                "Stops live audio-to-rumble feedback."
            } else {
                "Turns on real-time WASAPI Audio Haptics synced to your PC audio."
            }
            .into(),
            rationale: "Translates bass, impacts, and gunfire directly into grip vibration.".into(),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            format!("I'll switch Audio Haptics {}.", if off { "off" } else { "on" }),
            "Open Vibration & Audio Haptics to fine-tune mood and per-motor balance.".into(),
            "audio_haptics",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    if lower.contains("vibrat") || lower.contains("rumble") {
        let off = lower.contains("off") || lower.contains("disable") || lower.contains("zero") || lower.contains("no ");
        let pct = if off {
            0u8
        } else if let Some(&n) = slots.numbers.first() {
            n.round().clamp(0.0, 100.0) as u8
        } else if lower.contains("max") || lower.contains("full") || lower.contains("strong") {
            100u8
        } else if lower.contains("soft") || lower.contains("light") || lower.contains("low") {
            35u8
        } else {
            70u8
        };
        let base = AgentProfilePatch {
            vibration_pct: Some(pct),
            recommended_tab: "haptics".into(),
            ..Default::default()
        };
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: format!("vibration-{pct}"),
            title: format!("Master Vibration {pct}%"),
            summary: format!("Sets master grip and trigger vibration intensity to {pct}%."),
            rationale: "Directly scales rumble without changing curves or button layouts.".into(),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            format!("I'll set master vibration to {pct}%."),
            "Eco Saver still overrides vibration to 0% if enabled.".into(),
            "vibration_set",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    if contains_phrase_bounded(&lower, "eco")
        || contains_phrase_bounded(&lower, "battery")
        || contains_phrase_bounded(&lower, "quiet")
    {
        let disable = contains_phrase_bounded(&lower, "off")
            || contains_phrase_bounded(&lower, "disable");
        let rec = build_eco_rec(slot, !disable, standby_mode);
        return single_response(
            if disable {
                format!("Ready to disable Eco Saver and restore haptics + RGB on {}.", slot.display_name)
            } else {
                format!("Eco Saver Endurance zeroes motors and RGB on {} for maximum wireless battery.", slot.display_name)
            },
            "You can also toggle Eco Saver anytime from the bottom-right dock pill.".into(),
            "eco_battery",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    if lower.contains("mouse mode") || lower.contains("as a mouse") || lower.contains("mouse pointer") {
        let off = lower.contains("off") || lower.contains("disable") || lower.contains("stop");
        let base = AgentProfilePatch {
            mouse_mode_enabled: Some(!off),
            recommended_tab: "mouse".into(),
            ..Default::default()
        };
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: if off { "mouse-off" } else { "mouse-on" }.into(),
            title: if off { "Disable Mouse Mode" } else { "Enable Controller Mouse Mode" }.into(),
            summary: if off {
                "Stops controller-to-cursor emulation."
            } else {
                "Turns on stick cursor movement, scroll wheel, and click bindings."
            }
            .into(),
            rationale: "Lets you control the Windows desktop cleanly from your couch.".into(),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            format!("I'll switch Mouse Mode {}.", if off { "off" } else { "on" }),
            "Configure pointer speed and shortcut chords inside Mouse Mode.".into(),
            if off { "mouse_mode_off" } else { "mouse_mode_on" },
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    if lower.contains("reset curves") || lower.contains("reset all curves") || lower.contains("reset the curves") {
        let base = AgentProfilePatch {
            reset_curves: true,
            left_deadzone: Some(5),
            right_deadzone: Some(5),
            lt_deadzone: Some(2),
            rt_deadzone: Some(2),
            left_outer_full: Some(100),
            right_outer_full: Some(100),
            lt_outer_full: Some(100),
            rt_outer_full: Some(100),
            curve_preset: Some("default".into()),
            recommended_tab: "curves".into(),
            ..Default::default()
        };
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: "reset-curves".into(),
            title: "Reset Stick & Trigger Curves".into(),
            summary: "Restores linear default curves and standard deadzones without changing button remaps or RGB.".into(),
            rationale: "Clean slate for analog feel while preserving your remaps and lighting.".into(),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            "I'll reset stick and trigger curves back to linear defaults.".into(),
            "Buttons, turbo, and RGB remain untouched.".into(),
            "reset_curves",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    // 7b. Direct Fast-Path for Turbo, Paddles, and Button Swaps / Remaps
    if lower.contains("turbo") || lower.contains("rapid fire") || lower.contains("auto fire") {
        let is_off = lower.contains("off")
            || lower.contains("disable")
            || lower.contains("stop")
            || lower.contains("remove")
            || lower.contains("no more")
            || lower.contains("kill");
        if let Some(resp) = build_phrasebook_intent_response(
            if is_off { "turbo_off" } else { "turbo_on" },
            &slots,
            &target_sticks,
            &target_triggers,
            slot,
            ota_ok,
            eco,
            standby_mode,
        ) {
            return resp;
        }
    }

    if !slots.paddles.is_empty() {
        if let Some(resp) = build_phrasebook_intent_response(
            "paddle_set",
            &slots,
            &target_sticks,
            &target_triggers,
            slot,
            ota_ok,
            eco,
            standby_mode,
        ) {
            return resp;
        }
    }

    if (lower.contains("swap") || lower.contains("exchange") || lower.contains("flip"))
        && (slots.buttons.len() >= 2 || lower.contains("bumper"))
    {
        if let Some(resp) = build_phrasebook_intent_response(
            "remap_swap",
            &slots,
            &target_sticks,
            &target_triggers,
            slot,
            ota_ok,
            eco,
            standby_mode,
        ) {
            return resp;
        }
    }

    if (lower.contains("remap") || lower.contains("map ") || lower.contains("bind ") || lower.contains("act like") || lower.contains("send "))
        && slots.buttons.len() >= 2
    {
        if let Some(resp) = build_phrasebook_intent_response(
            "remap_to",
            &slots,
            &target_sticks,
            &target_triggers,
            slot,
            ota_ok,
            eco,
            standby_mode,
        ) {
            return resp;
        }
    }

    // 8. 800-Game Catalog Smart Lookup (e.g. "Rocket League", "Valorant", "Forza Horizon 5", "Elden Ring")
    if let Some(game) = find_catalog_game_in_prompt(raw_trimmed) {
        let genre_l = game.genre.to_ascii_lowercase();
        let title_l = game.title.to_ascii_lowercase();
        let rec = if title_l.contains("rocket league") {
            build_rocket_league_rec(slot, Some(game), standby_mode)
        } else if genre_l.contains("racing") || genre_l.contains("sim") || title_l.contains("forza") || title_l.contains("f1") {
            build_racing_rec(slot, Some(game), standby_mode)
        } else if genre_l.contains("fighting") || title_l.contains("tekken") || title_l.contains("street fighter") || title_l.contains("mortal kombat") {
            build_fighting_rec(slot, Some(game), standby_mode)
        } else if genre_l.contains("fps") || genre_l.contains("shooter") || genre_l.contains("battle royale") || genre_l.contains("tactical") {
            build_fps_rec(slot, Some(game), standby_mode)
        } else {
            build_rpg_rec(slot, Some(game), standby_mode)
        };
        return single_response(
            format!(
                "Matched {} ({}) from the 800-game catalog for {}.",
                game.title, game.genre, slot.display_name
            ),
            format!(
                "Recommended profile: {} with {} accent lighting.",
                game.recommended_profile, game.accent_hex
            ),
            "catalog_game_tune",
            "catalog800",
            rec,
            vec![
                "Make my triggers faster".into(),
                "Make my aim smoother".into(),
                "Turn on PC mode".into(),
            ],
            ota_ok,
            eco,
            standby_mode,
        );
    }

    // 9. Genre / Generic Stick Speed Shortcuts
    if contains_phrase_bounded(&lower, "fps")
        || contains_phrase_bounded(&lower, "shooter")
        || lower.contains("rapid trigger")
    {
        let rec = build_fps_rec(slot, None, standby_mode);
        return single_response(
            format!(
                "Prepared Competitive FPS Hair-Trigger for {} ({} Hz).",
                slot.display_name, slot.polling_hz
            ),
            "Stages tight 2% deadzones, 40% hair triggers, Rapid Trigger, and Snap Tap.".into(),
            "fps_tuning",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    if lower.contains("racing") || lower.contains("throttle") || lower.contains("sim race") {
        let rec = build_racing_rec(slot, None, standby_mode);
        return single_response(
            format!("Prepared Linear Sim Racing & Throttle for {}.", slot.display_name),
            "Full 0-100% progressive trigger pull with smooth steering.".into(),
            "racing_tuning",
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    if let Some(slower) = detect_stick_speed_intent(&lower) {
        let pts = if slower { [30, 23, 72, 65] } else { [25, 33, 70, 79] };
        let preset = if slower { "slow" } else { "quick" };
        let use_right = target_sticks.contains(&"RightStick") || lower.contains("camera") || lower.contains("aim") || lower.contains("turn");
        let use_left = target_sticks.contains(&"LeftStick") && !(lower.contains("camera") || lower.contains("aim"));
        let mut base = AgentProfilePatch {
            curve_preset: Some(preset.into()),
            recommended_tab: "curves".into(),
            ..Default::default()
        };
        if use_left {
            base.left_curve_points = Some(pts);
        }
        if use_right || !use_left {
            base.right_curve_points = Some(pts);
        }
        let (patch, safety_checks) = clamp_for_slot(base, slot, standby_mode);
        let rec = AgentRecommendation {
            id: if slower { "stick-slower" } else { "stick-faster" }.into(),
            title: if slower { "Steadier, Slower Aim Curve" } else { "Faster, Snappier Turn Curve" }.into(),
            summary: if slower {
                "Softens small-to-mid deflection so fine aim tracking stops overshooting."
            } else {
                "Boosts initial ramp for quicker flicks and camera rotation."
            }
            .into(),
            rationale: "Applies directly to the stick response curve without altering deadzones.".into(),
            safety_checks,
            patch,
            target_game: None,
        };
        return single_response(
            if slower {
                "I'll soften your stick response for steadier precision.".into()
            } else {
                "I'll make your stick response quicker and more responsive.".into()
            },
            "You can test live stick feel immediately or hit Undo in one click.".into(),
            if slower { "stick_twitchy" } else { "stick_fast" },
            "direct",
            rec,
            default_suggestions(),
            ota_ok,
            eco,
            standby_mode,
        );
    }

    // 10. Full 3,048-Phrase Offline TF-IDF Phrasebook Classification
    if let Some((intent_id, _score)) = phrasebook::index().classify(&corrected) {
        if let Some(resp) = build_phrasebook_intent_response(
            &intent_id,
            &slots,
            &target_sticks,
            &target_triggers,
            slot,
            ota_ok,
            eco,
            standby_mode,
        ) {
            return resp;
        }
    }

    // 11. Graceful Fallback with Actionable Presets & Phrasebook Examples
    AgentResponse {
        reply: format!(
            "I didn't match an exact command for \"{}\", so nothing changed. Pick a verified tune below or try one of the phrasebook examples.",
            raw_trimmed
        ),
        recap: "Try naming a game ('Tune for Rocket League'), a color ('Make my lights dark teal'), a button ('Swap A and B'), or a feel ('My aim feels too twitchy').".into(),
        intent: "general_presets".into(),
        matched_source: "phrasebook".into(),
        recommendations: quick_presets_for_slot(slot),
        suggestions: default_suggestions(),
        ota_guard_enforced: ota_ok,
        eco_restricted: eco,
        standby_mode,
    }
}

#[allow(clippy::too_many_arguments)]
fn build_phrasebook_intent_response(
    intent_id: &str,
    slots: &phrasebook::ExtractedSlots,
    target_sticks: &[&str],
    target_triggers: &[&str],
    slot: &PlayerSlot,
    ota_ok: bool,
    eco: bool,
    standby: bool,
) -> Option<AgentResponse> {
    let first_num = slots.numbers.first().copied();
    let use_l = target_sticks.contains(&"LeftStick");
    let use_r = target_sticks.contains(&"RightStick");
    let use_lt = target_triggers.contains(&"LeftTrigger");
    let use_rt = target_triggers.contains(&"RightTrigger");

    match intent_id {
        "greeting" => Some(AgentResponse {
            reply: format!(
                "Voltgeist is online in offline phrasebook mode for {}. Tell me what feels off, name any game, or ask for any RGB color or remap.",
                slot.display_name
            ),
            recap: "Powered by 3,048 local phrases + 800-game catalog + deterministic color mixing.".into(),
            intent: "greeting".into(),
            matched_source: "phrasebook".into(),
            recommendations: quick_presets_for_slot(slot),
            suggestions: default_suggestions(),
            ota_guard_enforced: ota_ok,
            eco_restricted: eco,
            standby_mode: standby,
        }),

        "stick_sniping" | "stick_twitchy" => {
            let pts = [30, 23, 72, 65];
            let mut base = AgentProfilePatch {
                curve_preset: Some("slow".into()),
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if slots.sticks.contains(&"LeftStick") {
                base.left_curve_points = Some(pts);
            }
            if slots.sticks.contains(&"RightStick") || slots.sticks.is_empty() {
                base.right_curve_points = Some(pts);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-{intent_id}"),
                title: "Precision Sniping & Calm Aim Curve".into(),
                summary: "Applies a precision micro-aim ramp (30,23,72,65) to tame twitchy overshooting.".into(),
                rationale: "Gives finer low-speed control while preserving full turn speed at outer deflection.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                "I'll tune your aiming stick for calmer precision and steadier long-range tracking.".into(),
                "Deadzones and button remaps remain unchanged.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "stick_smooth" => {
            let pts = [30, 25, 72, 73];
            let mut base = AgentProfilePatch {
                curve_preset: Some("smooth".into()),
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_l {
                base.left_curve_points = Some(pts);
            }
            if use_r {
                base.right_curve_points = Some(pts);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: "pb-stick-smooth".into(),
                title: "Smooth Tracking Stick Curve".into(),
                summary: "Applies a steady S-curve (30,25,72,73) for smooth camera and movement sweeps.".into(),
                rationale: "Reduces choppy micro-jitters during sustained tracking.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                "I'll smooth out your stick response curves.".into(),
                "Great for steady tracking and fluid camera panning.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "stick_fast" => {
            let pts = [25, 33, 70, 79];
            let mut base = AgentProfilePatch {
                curve_preset: Some("quick".into()),
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_l {
                base.left_curve_points = Some(pts);
            }
            if use_r {
                base.right_curve_points = Some(pts);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: "pb-stick-fast".into(),
                title: "Quick Responsive Stick Curve".into(),
                summary: "Boosts early stick ramp (25,33,70,79) for faster flicks and snappy turning.".into(),
                rationale: "Eliminates sluggish turn-in while staying controllable.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                "I'll speed up your stick response for quicker turning.".into(),
                "Applies the Quick response curve without touching deadzones.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "stick_curve_set" => {
            let preset = slots.curve_preset.clone().unwrap_or_else(|| "smooth".into());
            let base = AgentProfilePatch {
                curve_preset: Some(preset.clone()),
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-stick-curve-{preset}"),
                title: format!("Stick Curve: {}", title_case(&preset)),
                summary: format!("Switches stick response preset to {}.", title_case(&preset)),
                rationale: "Applies the chosen curve shape directly in Curves Studio.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll set your stick curve to {}.", preset),
                "Available presets: default, quick, slow, smooth, fine.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "stick_drift" => {
            let rec = build_drift_rec(slot, target_sticks, standby);
            Some(single_response(
                format!(
                    "Staged a Drift Guard buffer (8% deadzone) for {}. Apply it or open Hardware Diagnostics to verify stick centering.",
                    slot.display_name
                ),
                "Eliminates idle stick drift while keeping full outer reach.".into(),
                "drift_calibration",
                "phrasebook",
                rec,
                vec!["Open Hardware".into(), "Set left stick deadzone to 6".into()],
                ota_ok,
                eco,
                standby,
            ))
        }

        "stick_deadzone_set" | "stick_deadzone_remove" => {
            let val = if intent_id == "stick_deadzone_remove" {
                0u8
            } else if let Some(n) = first_num {
                if !(0.0..=40.0).contains(&n) {
                    return Some(AgentResponse {
                        reply: format!("Stick deadzone must be between 0% and 40% (you asked for {n}%). Nothing changed."),
                        recap: "Try a value like 2% for tight FPS aim or 8% to mask slight drift.".into(),
                        intent: "validation_rejected".into(),
                        matched_source: "phrasebook".into(),
                        recommendations: vec![],
                        suggestions: vec!["Set left stick deadzone to 5".into(), "Set right stick deadzone to 3".into()],
                        ota_guard_enforced: ota_ok,
                        eco_restricted: eco,
                        standby_mode: standby,
                    });
                }
                n.round() as u8
            } else {
                5u8
            };
            let mut base = AgentProfilePatch {
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_l {
                base.left_deadzone = Some(val);
            }
            if use_r {
                base.right_deadzone = Some(val);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-stick-dz-{val}"),
                title: format!("Stick Deadzone: {val}%"),
                summary: format!("Sets inner deadzone to {val}% on the selected stick(s)."),
                rationale: "Validated within the safe 0-40% stick deadzone range.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll set your stick deadzone to {val}%."),
                "Higher hides drift; lower gives faster initial stick pickup.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "stick_full_at_set" => {
            let val = match first_num {
                Some(n) if (60.0..=100.0).contains(&n) => n.round() as u8,
                Some(n) => {
                    return Some(AgentResponse {
                        reply: format!("Stick outer full-speed threshold must be between 60% and 100% (you asked for {n}%). Nothing changed."),
                        recap: "Try 85% for quicker max-turn reach or 100% for full stick range.".into(),
                        intent: "validation_rejected".into(),
                        matched_source: "phrasebook".into(),
                        recommendations: vec![],
                        suggestions: vec!["Right stick full speed at 85".into()],
                        ota_guard_enforced: ota_ok,
                        eco_restricted: eco,
                        standby_mode: standby,
                    });
                }
                None => 85,
            };
            let mut base = AgentProfilePatch {
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_l {
                base.left_outer_full = Some(val);
            }
            if use_r {
                base.right_outer_full = Some(val);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-stick-full-{val}"),
                title: format!("Stick Full Speed at {val}%"),
                summary: format!("Reaches 100% output at {val}% stick deflection."),
                rationale: "Shortens throw to full turn/sprint speed.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll set outer full-speed reach to {val}%."),
                "Only the outer threshold changes.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "stick_small_moves" => {
            let val = first_num
                .map(|n| n.round().clamp(1.0, 30.0) as u8)
                .unwrap_or(10);
            let mut base = AgentProfilePatch {
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_l {
                base.left_anti_deadzone = Some(val);
            }
            if use_r {
                base.right_anti_deadzone = Some(val);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-antidz-{val}"),
                title: format!("Anti-Deadzone {val}% (Micro-Aim Pickup)"),
                summary: format!("Adds {val}% anti-deadzone boost so tiny stick movements register inside games with large built-in deadzones."),
                rationale: "Cancels out sluggish in-game deadzones without over-boosting outer sensitivity.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll add a {val}% anti-deadzone so small stick adjustments register cleanly."),
                "Lower this if idle aim starts to feel jumpy.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "trigger_fast" => {
            let mut base = AgentProfilePatch {
                rapid_trigger: Some(true),
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_lt {
                base.lt_deadzone = Some(0);
                base.lt_outer_full = Some(40);
            }
            if use_rt || !use_lt {
                base.rt_deadzone = Some(0);
                base.rt_outer_full = Some(40);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: "pb-trigger-fast".into(),
                title: "Hair Triggers (40% Full Press)".into(),
                summary: "Zero trigger deadzone, 40% instant actuation, and Rapid Trigger enabled.".into(),
                rationale: "Fires shots on a shallow pull for FPS and competitive shooters.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                "I'll set hair triggers (0% deadzone, 40% full press) with Rapid Trigger.".into(),
                "Switch back to linear triggers for racing games.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "trigger_slow" => {
            let mut base = AgentProfilePatch {
                rapid_trigger: Some(false),
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_lt {
                base.lt_outer_full = Some(100);
                base.lt_curve_points = Some([30, 23, 72, 65]);
            }
            if use_rt {
                base.rt_outer_full = Some(100);
                base.rt_curve_points = Some([30, 23, 72, 65]);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: "pb-trigger-slow".into(),
                title: "Progressive Racing Triggers".into(),
                summary: "Full 0-100% trigger travel with progressive throttle and brake curve (30,23,72,65).".into(),
                rationale: "Prevents wheelspin and brake lockups in racing sims.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                "I'll switch your triggers to a progressive 0-100% racing curve.".into(),
                "Rapid Trigger is disabled so throttle modulation stays smooth.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "trigger_curve_set" => {
            let preset = slots.curve_preset.clone().unwrap_or_else(|| "quick".into());
            let base = AgentProfilePatch {
                curve_preset: Some(preset.clone()),
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-trigger-curve-{preset}"),
                title: format!("Trigger Curve: {}", title_case(&preset)),
                summary: format!("Applies the {} curve preset for trigger response.", title_case(&preset)),
                rationale: "Tunes trigger ramp without changing button remaps.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll set your trigger curve to {preset}."),
                "Open Curves Studio to preview live LT/RT actuation.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "trigger_deadzone_set" | "trigger_deadzone_remove" => {
            let val = if intent_id == "trigger_deadzone_remove" {
                0u8
            } else {
                first_num.map(|n| n.round().clamp(0.0, 40.0) as u8).unwrap_or(2)
            };
            let mut base = AgentProfilePatch {
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_lt {
                base.lt_deadzone = Some(val);
            }
            if use_rt {
                base.rt_deadzone = Some(val);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-trigger-dz-{val}"),
                title: format!("Trigger Deadzone: {val}%"),
                summary: format!("Sets trigger deadzone to {val}%."),
                rationale: "Validated within the safe 0-40% trigger deadzone range.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll set your trigger deadzone to {val}%."),
                "Zero deadzone gives instant pickup; 3-5% prevents resting-finger triggers.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "trigger_full_at_set" => {
            let val = match first_num {
                Some(n) if (10.0..=100.0).contains(&n) => n.round() as u8,
                Some(n) => {
                    return Some(AgentResponse {
                        reply: format!("Trigger full-press threshold must be between 10% and 100% (you asked for {n}%). Nothing changed."),
                        recap: "Try 40% for hair triggers or 100% for full analog travel.".into(),
                        intent: "validation_rejected".into(),
                        matched_source: "phrasebook".into(),
                        recommendations: vec![],
                        suggestions: vec!["Right trigger full at 45".into()],
                        ota_guard_enforced: ota_ok,
                        eco_restricted: eco,
                        standby_mode: standby,
                    });
                }
                None => 45,
            };
            let mut base = AgentProfilePatch {
                recommended_tab: "curves".into(),
                ..Default::default()
            };
            if use_lt {
                base.lt_outer_full = Some(val);
            }
            if use_rt {
                base.rt_outer_full = Some(val);
            }
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-trigger-full-{val}"),
                title: format!("Trigger Full Press at {val}%"),
                summary: format!("Trigger counts as 100% pressed at {val}% pull depth."),
                rationale: "Shortens trigger throw cleanly in hardware/PC mode.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll set trigger full press to {val}%."),
                "Lower percentages fire sooner on light pulls.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "turbo_on" | "turbo_off" => {
            if slots.buttons.is_empty() {
                return Some(AgentResponse {
                    reply: if intent_id == "turbo_off" {
                        "Which button's turbo should I turn off? For example: 'Turn off turbo on X'.".into()
                    } else {
                        "Which button should get turbo? For example: 'Turbo on X at 12'.".into()
                    },
                    recap: "No changes were staged until you name a button.".into(),
                    intent: "clarification_needed".into(),
                    matched_source: "phrasebook".into(),
                    recommendations: vec![],
                    suggestions: vec!["Turbo on X at 12".into(), "Turn off turbo on X".into()],
                    ota_guard_enforced: ota_ok,
                    eco_restricted: eco,
                    standby_mode: standby,
                });
            }
            let hz = if intent_id == "turbo_off" {
                0u8
            } else {
                first_num.map(|n| n.round().clamp(1.0, 25.0) as u8).unwrap_or(10)
            };
            let mut turbo_hz = BTreeMap::new();
            for b in &slots.buttons {
                turbo_hz.insert(b.clone(), hz);
            }
            let btn_list = slots.buttons.join(", ");
            let base = AgentProfilePatch {
                turbo_hz,
                recommended_tab: "buttons".into(),
                ..Default::default()
            };
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-turbo-{hz}"),
                title: if hz == 0 {
                    format!("Disable Turbo on {btn_list}")
                } else {
                    format!("Turbo on {btn_list} ({hz} Hz)")
                },
                summary: if hz == 0 {
                    format!("Turns off rapid-fire turbo on {btn_list}.")
                } else {
                    format!("Enables rapid-fire turbo on {btn_list} at {hz} presses/second.")
                },
                rationale: "Validated within the safe 1-25 Hz hardware turbo range.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                if hz == 0 {
                    format!("I'll turn turbo off on {btn_list}.")
                } else {
                    format!("I'll set turbo on {btn_list} at {hz} presses per second.")
                },
                "Open Buttons Studio to inspect all active turbo badges.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "remap_swap" => {
            let pair = if slots.buttons.len() >= 2 {
                Some((slots.buttons[0].clone(), slots.buttons[1].clone()))
            } else if slots.text.contains("bumper") {
                Some(("LB".into(), "RB".into()))
            } else {
                None
            };
            let Some((a, b)) = pair else {
                return Some(AgentResponse {
                    reply: "Which two buttons should I swap? For example: 'Swap A and B' or 'Swap LB and RB'.".into(),
                    recap: "Nothing changed yet.".into(),
                    intent: "clarification_needed".into(),
                    matched_source: "phrasebook".into(),
                    recommendations: vec![],
                    suggestions: vec!["Swap A and B".into(), "Swap LB and RB".into()],
                    ota_guard_enforced: ota_ok,
                    eco_restricted: eco,
                    standby_mode: standby,
                });
            };
            let mut remaps = BTreeMap::new();
            remaps.insert(a.clone(), b.clone());
            remaps.insert(b.clone(), a.clone());
            let base = AgentProfilePatch {
                remaps,
                recommended_tab: "buttons".into(),
                ..Default::default()
            };
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-swap-{a}-{b}"),
                title: format!("Swap {a} <-> {b}"),
                summary: format!("{a} sends {b}, and {b} sends {a}."),
                rationale: "Clean symmetric button swap without altering curves or lighting.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll swap {a} and {b}."),
                "Click Apply to stage the swap, or Undo anytime.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "remap_to" => {
            if slots.buttons.len() < 2 {
                return Some(AgentResponse {
                    reply: "Which button should be remapped, and what should it send? For example: 'Map LB to RB'.".into(),
                    recap: "Nothing changed yet.".into(),
                    intent: "clarification_needed".into(),
                    matched_source: "phrasebook".into(),
                    recommendations: vec![],
                    suggestions: vec!["Map LB to RB".into(), "Swap A and B".into()],
                    ota_guard_enforced: ota_ok,
                    eco_restricted: eco,
                    standby_mode: standby,
                });
            }
            let from = slots.buttons[0].clone();
            let to = slots.buttons[1].clone();
            let mut remaps = BTreeMap::new();
            remaps.insert(from.clone(), to.clone());
            let base = AgentProfilePatch {
                remaps,
                recommended_tab: "buttons".into(),
                ..Default::default()
            };
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-remap-{from}-{to}"),
                title: format!("Remap {from} -> {to}"),
                summary: format!("Pressing {from} will send {to}."),
                rationale: "Direct single-button remap staged safely in Buttons Studio.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll make {from} send {to}."),
                "Other buttons stay at their current assignments.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "paddle_set" => {
            if slots.paddles.is_empty() {
                return Some(AgentResponse {
                    reply: "Which rear paddle (M1 to M6) should I bind? For example: 'Put jump on M1'.".into(),
                    recap: "Nothing changed yet.".into(),
                    intent: "clarification_needed".into(),
                    matched_source: "phrasebook".into(),
                    recommendations: vec![],
                    suggestions: vec!["Put jump on M1".into(), "Set M2 to B".into()],
                    ota_guard_enforced: ota_ok,
                    eco_restricted: eco,
                    standby_mode: standby,
                });
            }
            let target_btn = slots
                .buttons
                .first()
                .cloned()
                .unwrap_or_else(|| "A".into());
            let mut remaps = BTreeMap::new();
            for p in &slots.paddles {
                remaps.insert(p.clone(), target_btn.clone());
            }
            let paddle_list = slots.paddles.join(", ");
            let base = AgentProfilePatch {
                remaps,
                recommended_tab: "macros".into(),
                ..Default::default()
            };
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: format!("pb-paddle-{paddle_list}"),
                title: format!("Bind {paddle_list} -> {target_btn}"),
                summary: format!("Maps rear paddle {paddle_list} to send {target_btn}."),
                rationale: if slots.assumed_notes.is_empty() {
                    "Keeps your right thumb on the aiming stick during jumps and dodges.".into()
                } else {
                    slots.assumed_notes.join(" ")
                },
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll put {target_btn} on rear paddle {paddle_list}."),
                "Open Paddles & Macros to build timed combos on M1-M6.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "pc_mode_on" | "pc_mode_off" => {
            let on = intent_id == "pc_mode_on";
            let base = AgentProfilePatch {
                pc_mode_enabled: Some(on),
                recommended_tab: "pcmode".into(),
                ..Default::default()
            };
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: if on { "pb-pcmode-on" } else { "pb-pcmode-off" }.into(),
                title: if on { "Enable PC Mode Runtime" } else { "Disable PC Mode Runtime" }.into(),
                summary: if on {
                    "Routes custom curves, Rapid Trigger, Snap Tap, and macros live to PC games."
                } else {
                    "Stops virtual controller emulation and returns to direct hardware input."
                }
                .into(),
                rationale: "Required when tuning curves or Rapid Trigger in software for PC games.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                format!("I'll switch PC Mode {}.", if on { "on" } else { "off" }),
                "Open PC Mode settings to pick Xbox 360 or DualSense virtual output.".into(),
                intent_id,
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        "reset_all" | "reset_target" => {
            if intent_id == "reset_target" && (!slots.buttons.is_empty() && slots.sticks.is_empty() && slots.triggers.is_empty()) {
                let mut remaps = BTreeMap::new();
                let mut turbo_hz = BTreeMap::new();
                for b in &slots.buttons {
                    remaps.insert(b.clone(), b.clone());
                    turbo_hz.insert(b.clone(), 0);
                }
                let btn_list = slots.buttons.join(", ");
                let base = AgentProfilePatch {
                    remaps,
                    turbo_hz,
                    recommended_tab: "buttons".into(),
                    ..Default::default()
                };
                let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
                let rec = AgentRecommendation {
                    id: format!("pb-reset-btn-{btn_list}"),
                    title: format!("Reset {btn_list} to Default"),
                    summary: format!("Clears remap and turbo on {btn_list}."),
                    rationale: "Restores only the named button(s).".into(),
                    safety_checks,
                    patch,
                    target_game: None,
                };
                return Some(single_response(
                    format!("I'll put {btn_list} back to default."),
                    "All other buttons and curves stay intact.".into(),
                    intent_id,
                    "phrasebook",
                    rec,
                    default_suggestions(),
                    ota_ok,
                    eco,
                    standby,
                ));
            }

            let base = AgentProfilePatch {
                reset_all: true,
                recommended_tab: "dashboard".into(),
                ..Default::default()
            };
            let (patch, safety_checks) = clamp_for_slot(base, slot, standby);
            let rec = AgentRecommendation {
                id: "pb-reset-all".into(),
                title: "Reset All Settings to Default".into(),
                summary: "Restores default curves, clears remaps and turbo, and resets lighting/haptics.".into(),
                rationale: "Gives you a clean baseline with one-click Undo still available.".into(),
                safety_checks,
                patch,
                target_game: None,
            };
            Some(single_response(
                "I'll reset all working settings back to factory defaults.".into(),
                "You can undo right after applying if you change your mind.".into(),
                "reset_all",
                "phrasebook",
                rec,
                default_suggestions(),
                ota_ok,
                eco,
                standby,
            ))
        }

        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use voltgeist_protocol::models::make_slot;

    #[test]
    fn loads_full_embedded_phrasebook() {
        assert!(phrasebook::index().phrase_count() > 2500);
    }

    #[test]
    fn works_in_standby_when_no_controller_slot_exists() {
        let resp = recommend_for_prompt_with_standby("Swap A and B", None);
        assert!(resp.standby_mode);
        assert_eq!(resp.intent, "remap_swap");
        assert_eq!(resp.recommendations[0].patch.remaps.get("A").map(String::as_str), Some("B"));
        assert_eq!(resp.recommendations[0].patch.remaps.get("B").map(String::as_str), Some("A"));
    }

    #[test]
    fn rejects_ota_and_firmware_flash_prompts() {
        let slot = make_slot(1, ControllerModelId::X20, None, ConnectionMode::Dongle24G);
        let resp = recommend_for_prompt("Please flash bootloader OTA 0x1D firmware", &slot);
        assert_eq!(resp.intent, "ota_blocked");
        assert!(resp.ota_guard_enforced);
        assert!(resp.reply.contains("permanently blocked"));
    }

    #[test]
    fn enforces_eco_mode_clamping_on_recommendations() {
        let mut slot = make_slot(1, ControllerModelId::X20Pro, None, ConnectionMode::Dongle24G);
        slot.eco_mode = true;
        let resp = recommend_for_prompt("Tune for Forza Horizon 5", &slot);
        assert!(resp.eco_restricted);
        let rec = &resp.recommendations[0];
        assert_eq!(rec.patch.vibration_pct, Some(0));
        assert_eq!(rec.patch.rgb_mode.as_deref(), Some("Off"));
    }

    #[test]
    fn parses_natural_rgb_colors_and_effects() {
        let slot = make_slot(1, ControllerModelId::X20Pro, None, ConnectionMode::Dongle24G);
        let color_resp = recommend_for_prompt("Make my lights dark teal", &slot);
        assert_eq!(color_resp.intent, "led_color_set");
        assert!(color_resp.recommendations[0].patch.rgb_color_hex.is_some());

        let fx_resp = recommend_for_prompt("Set my lights to moonlight pulse cyan", &slot);
        assert_eq!(fx_resp.intent, "led_effect_set");
        assert_eq!(fx_resp.recommendations[0].patch.rgb_effect.as_deref(), Some("moonlight_pulse"));

        let off_resp = recommend_for_prompt("Turn off my rgb lights", &slot);
        assert_eq!(off_resp.recommendations[0].patch.rgb_mode.as_deref(), Some("Off"));
    }

    #[test]
    fn matches_800_catalog_games_like_rocket_league_and_valorant() {
        let slot = make_slot(1, ControllerModelId::X20, None, ConnectionMode::Dongle24G);
        let rl = recommend_for_prompt("Tune my controller for Rocket League", &slot);
        assert_eq!(rl.matched_source, "catalog800");
        assert_eq!(rl.recommendations[0].patch.gate.as_deref(), Some("Square"));
        assert_eq!(rl.recommendations[0].target_game.as_deref(), Some("Rocket League"));

        let val = recommend_for_prompt("Best Valorant setup", &slot);
        assert_eq!(val.matched_source, "catalog800");
        assert_eq!(val.recommendations[0].patch.rapid_trigger, Some(true));
    }

    #[test]
    fn phrasebook_handles_natural_phrasing_typos_turbo_and_paddles() {
        let slot = make_slot(1, ControllerModelId::X20Pro, None, ConnectionMode::Dongle24G);

        let twitchy = recommend_for_prompt("My aim feels way too twitchy and jumpy", &slot);
        assert_eq!(twitchy.recommendations[0].patch.curve_preset.as_deref(), Some("slow"));

        let turbo = recommend_for_prompt("Put turbo on X at 14 presses a second", &slot);
        assert_eq!(turbo.recommendations[0].patch.turbo_hz.get("X"), Some(&14));

        let paddle = recommend_for_prompt("Put jump on M1 please", &slot);
        assert_eq!(paddle.recommendations[0].patch.remaps.get("M1").map(String::as_str), Some("A"));

        let drift = recommend_for_prompt("My left stick is drifting slightly", &slot);
        assert_eq!(drift.recommendations[0].patch.left_deadzone, Some(8));
        assert_eq!(drift.recommendations[0].patch.right_deadzone, None);
    }
}
