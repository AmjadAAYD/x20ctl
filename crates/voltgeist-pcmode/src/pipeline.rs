use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use voltgeist_protocol::analog_studio::{
    evaluate_fritsch_carlson_spline, process_stick_sample, AnalogStudioChannel,
};
use voltgeist_transport::XInputSnapshot;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum VirtualTarget {
    #[serde(rename = "Xbox 360")]
    Xbox360,
    #[serde(rename = "DualSense")]
    DualSense,
    #[serde(rename = "XInput Standard")]
    XInputStandard,
}

impl Default for VirtualTarget {
    fn default() -> Self {
        Self::Xbox360
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum GyroActivation {
    #[serde(rename = "LT Hold")]
    LtHold,
    #[serde(rename = "Right-Stick Touch")]
    RightStickTouch,
    #[serde(rename = "Always On")]
    AlwaysOn,
}

impl Default for GyroActivation {
    fn default() -> Self {
        Self::LtHold
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum SocdMode {
    LastInputPriority,
    Neutral,
    FirstInputPriority,
}

impl Default for SocdMode {
    fn default() -> Self {
        Self::LastInputPriority
    }
}

fn default_polling_hz() -> u16 {
    500
}
fn default_pointer_stick() -> String {
    "Right".into()
}
fn default_accel() -> f32 {
    1.35
}
fn default_precision_pct() -> u8 {
    35
}
fn default_true() -> bool {
    true
}
fn default_outer_pct() -> u8 {
    100
}
fn default_p1() -> u8 {
    33
}
fn default_p2() -> u8 {
    67
}
fn default_chord_1() -> String {
    "View".into()
}
fn default_chord_2() -> String {
    "Y".into()
}
fn default_source_slot() -> String {
    "Automatic".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PcModeConfig {
    pub enabled: bool,
    pub virtual_target: VirtualTarget,
    #[serde(default = "default_polling_hz")]
    pub polling_hz: u16,
    pub rapid_trigger: bool,
    pub lt_actuation_mm: f32,
    pub lt_release_mm: f32,
    pub rt_actuation_mm: f32,
    pub rt_release_mm: f32,
    pub lt_stop_limit_pct: u8,
    pub rt_stop_limit_pct: u8,
    pub snap_tap: bool,
    pub socd_mode: SocdMode,
    pub auto_profile_switch: bool,
    pub hide_physical_pad: bool,
    pub gyro_to_mouse: bool,
    pub gyro_activation: GyroActivation,
    pub gyro_sensitivity_pct: u8,
    pub gyro_deadzone_pct: u8,
    pub invert_pitch: bool,
    pub mouse_enabled: bool,
    pub pointer_speed_px_s: u16,
    pub pointer_deadzone_pct: u8,
    pub scroll_speed_l_s: u8,
    pub invert_scroll_y: bool,
    #[serde(default = "default_pointer_stick")]
    pub pointer_stick: String,
    #[serde(default = "default_accel")]
    pub pointer_accel: f32,
    #[serde(default = "default_precision_pct")]
    pub precision_pct: u8,
    #[serde(default = "default_true")]
    pub scroll_enabled: bool,
    #[serde(default = "default_accel")]
    pub scroll_accel: f32,
    #[serde(default)]
    pub horizontal_scroll: bool,
    #[serde(default)]
    pub invert_scroll_x: bool,
    #[serde(default)]
    pub mouse_mappings: BTreeMap<String, String>,
    #[serde(default)]
    pub mouse_turbo_rates: BTreeMap<String, u8>,
    #[serde(default = "default_true")]
    pub mouse_chord_enabled: bool,
    #[serde(default = "default_chord_1")]
    pub mouse_chord_1: String,
    #[serde(default = "default_chord_2")]
    pub mouse_chord_2: String,
    #[serde(default = "default_source_slot")]
    pub mouse_source_slot: String,
    #[serde(default)]
    pub keyboard_bindings: BTreeMap<String, String>,
    #[serde(default)]
    pub keyboard_modes: BTreeMap<String, String>,
    #[serde(default)]
    pub keyboard_turbo_hz: BTreeMap<String, u8>,
    #[serde(default)]
    pub remaps: BTreeMap<String, String>,
    #[serde(default)]
    pub turbo_hz: BTreeMap<String, u8>,
    #[serde(default)]
    pub invert_y: bool,
    #[serde(default)]
    pub swap_sticks: bool,
    #[serde(default)]
    pub left_deadzone_pct: u8,
    #[serde(default)]
    pub right_deadzone_pct: u8,
    #[serde(default = "default_outer_pct")]
    pub left_outer_pct: u8,
    #[serde(default = "default_outer_pct")]
    pub right_outer_pct: u8,
    #[serde(default = "default_p1")]
    pub left_p1x: u8,
    #[serde(default = "default_p1")]
    pub left_p1y: u8,
    #[serde(default = "default_p2")]
    pub left_p2x: u8,
    #[serde(default = "default_p2")]
    pub left_p2y: u8,
    #[serde(default = "default_p1")]
    pub right_p1x: u8,
    #[serde(default = "default_p1")]
    pub right_p1y: u8,
    #[serde(default = "default_p2")]
    pub right_p2x: u8,
    #[serde(default = "default_p2")]
    pub right_p2y: u8,
    #[serde(default)]
    pub analog_left: Option<AnalogStudioChannel>,
    #[serde(default)]
    pub analog_right: Option<AnalogStudioChannel>,
    #[serde(default)]
    pub analog_lt: Option<AnalogStudioChannel>,
    #[serde(default)]
    pub analog_rt: Option<AnalogStudioChannel>,
    #[serde(default)]
    pub raw_bypass: bool,
}

impl Default for PcModeConfig {
    fn default() -> Self {
        let mut mouse_mappings = BTreeMap::new();
        mouse_mappings.insert("A".into(), "Left Click".into());
        mouse_mappings.insert("B".into(), "Right Click".into());
        mouse_mappings.insert("X".into(), "Middle Click".into());
        mouse_mappings.insert("Y".into(), "Play / Pause".into());
        mouse_mappings.insert("LB".into(), "Browser Back".into());
        mouse_mappings.insert("RB".into(), "Browser Forward".into());
        mouse_mappings.insert("LT".into(), "Precision Slow".into());
        mouse_mappings.insert("RT".into(), "Left Click (Hold)".into());
        mouse_mappings.insert("View".into(), "Alt + Tab".into());
        mouse_mappings.insert("Menu".into(), "Escape".into());
        mouse_mappings.insert("D-pad Up".into(), "Volume Up".into());
        mouse_mappings.insert("D-pad Down".into(), "Volume Down".into());
        mouse_mappings.insert("D-pad Left".into(), "Previous Track".into());
        mouse_mappings.insert("D-pad Right".into(), "Next Track".into());

        Self {
            enabled: false,
            virtual_target: VirtualTarget::Xbox360,
            polling_hz: 500,
            rapid_trigger: false,
            lt_actuation_mm: 1.2,
            lt_release_mm: 0.4,
            rt_actuation_mm: 0.8,
            rt_release_mm: 0.3,
            lt_stop_limit_pct: 100,
            rt_stop_limit_pct: 60,
            snap_tap: false,
            socd_mode: SocdMode::LastInputPriority,
            auto_profile_switch: true,
            hide_physical_pad: true,
            gyro_to_mouse: false,
            gyro_activation: GyroActivation::LtHold,
            gyro_sensitivity_pct: 55,
            gyro_deadzone_pct: 4,
            invert_pitch: false,
            mouse_enabled: false,
            pointer_speed_px_s: 900,
            pointer_deadzone_pct: 8,
            scroll_speed_l_s: 14,
            invert_scroll_y: false,
            pointer_stick: "Right".into(),
            pointer_accel: 1.35,
            precision_pct: 35,
            scroll_enabled: true,
            scroll_accel: 1.4,
            horizontal_scroll: true,
            invert_scroll_x: false,
            mouse_mappings,
            mouse_turbo_rates: BTreeMap::new(),
            mouse_chord_enabled: true,
            mouse_chord_1: "View".into(),
            mouse_chord_2: "Y".into(),
            mouse_source_slot: "Automatic".into(),
            keyboard_bindings: BTreeMap::new(),
            keyboard_modes: BTreeMap::new(),
            keyboard_turbo_hz: BTreeMap::new(),
            remaps: BTreeMap::new(),
            turbo_hz: BTreeMap::new(),
            invert_y: false,
            swap_sticks: false,
            left_deadzone_pct: 0,
            right_deadzone_pct: 0,
            left_outer_pct: 100,
            right_outer_pct: 100,
            left_p1x: 33,
            left_p1y: 33,
            left_p2x: 67,
            left_p2y: 67,
            right_p1x: 33,
            right_p1y: 33,
            right_p2x: 67,
            right_p2y: 67,
            analog_left: None,
            analog_right: None,
            analog_lt: None,
            analog_rt: None,
            raw_bypass: false,
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct AnalogSmoothState {
    pub prev_lx: f32,
    pub prev_ly: f32,
    pub prev_rx: f32,
    pub prev_ry: f32,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct ProcessedAnalogAxes {
    pub lx: f32,
    pub ly: f32,
    pub rx: f32,
    pub ry: f32,
    pub lt: f32,
    pub rt: f32,
    pub auto_sprint_l3: bool,
}

fn eval_legacy_bezier_curve(u: f32, p1x_u8: u8, p1y_u8: u8, p2x_u8: u8, p2y_u8: u8) -> f32 {
    let p1x = (f32::from(p1x_u8) / 100.0).clamp(0.01, 0.99);
    let p1y = (f32::from(p1y_u8) / 100.0).clamp(0.0, 1.0);
    let p2x = (f32::from(p2x_u8) / 100.0).clamp(0.01, 0.99);
    let p2y = (f32::from(p2y_u8) / 100.0).clamp(0.0, 1.0);
    let mut lo = 0.0f32;
    let mut hi = 1.0f32;
    let mut t = u;
    for _ in 0..8 {
        t = 0.5 * (lo + hi);
        let mt = 1.0 - t;
        let x = 3.0 * mt * mt * t * p1x + 3.0 * mt * t * t * p2x + t * t * t;
        if x < u {
            lo = t;
        } else {
            hi = t;
        }
    }
    let mt = 1.0 - t;
    (3.0 * mt * mt * t * p1y + 3.0 * mt * t * t * p2y + t * t * t).clamp(0.0, 1.0)
}

fn apply_legacy_stick(
    x: f32,
    y: f32,
    dz_pct: u8,
    outer_pct: u8,
    p1x: u8,
    p1y: u8,
    p2x: u8,
    p2y: u8,
) -> (f32, f32) {
    let dz = f32::from(dz_pct.min(45)) / 100.0;
    let outer = (f32::from(outer_pct.clamp(50, 100)) / 100.0).max(dz + 0.05);
    let mag = x.hypot(y);
    if mag <= dz || mag < 1e-5 {
        return (0.0, 0.0);
    }
    let norm = ((mag - dz) / (outer - dz)).clamp(0.0, 1.0);
    let curved = eval_legacy_bezier_curve(norm, p1x, p1y, p2x, p2y);
    let scale = curved / mag;
    ((x * scale).clamp(-1.0, 1.0), (y * scale).clamp(-1.0, 1.0))
}

fn apply_adaptive_velocity_smoothing(
    prev_x: f32,
    prev_y: f32,
    target_x: f32,
    target_y: f32,
    smoothing: f32,
) -> (f32, f32) {
    let s = smoothing.clamp(0.0, 1.0);
    if s <= 0.001 {
        return (target_x, target_y);
    }
    // Faster stick flicks adaptively shed smoothing so rapid flick-aim remains instant
    let velocity = (target_x - prev_x).hypot(target_y - prev_y);
    let adaptive_retain = (1.0 - (velocity / 0.42).clamp(0.0, 0.85)) * s * 0.85;
    let alpha = (1.0 - adaptive_retain).clamp(0.12, 1.0);
    (
        (prev_x + (target_x - prev_x) * alpha).clamp(-1.0, 1.0),
        (prev_y + (target_y - prev_y) * alpha).clamp(-1.0, 1.0),
    )
}

fn evaluate_trigger_channel(
    raw: f32,
    ch_opt: Option<&AnalogStudioChannel>,
    stop_limit_pct: u8,
) -> f32 {
    let cap_stop = (f32::from(stop_limit_pct.clamp(10, 100)) / 100.0).clamp(0.1, 1.0);
    let clamped = raw.clamp(0.0, cap_stop);
    let Some(ch) = ch_opt else {
        return clamped;
    };
    let dz = ch.inner_deadzone.clamp(0.0, 0.45) as f32;
    let outer = (ch.outer_cap.clamp(f64::from(dz) + 0.1, 1.0) as f32).min(cap_stop).max(dz + 0.05);
    if clamped <= dz {
        return 0.0;
    }
    let norm = ((clamped - dz) / (outer - dz)).clamp(0.0, 1.0);
    evaluate_fritsch_carlson_spline(&ch.nodes, f64::from(norm)) as f32
}

/// Evaluates the full Analog Studio DSP pipeline for sticks and triggers in real time.
pub fn evaluate_analog_studio_frame(
    snap: &XInputSnapshot,
    cfg: &PcModeConfig,
    smooth: &mut AnalogSmoothState,
) -> ProcessedAnalogAxes {
    let (raw_lx, raw_ly, raw_rx, raw_ry) = if cfg.swap_sticks {
        (
            snap.right_stick_x,
            snap.right_stick_y,
            snap.left_stick_x,
            if cfg.invert_y {
                -snap.left_stick_y
            } else {
                snap.left_stick_y
            },
        )
    } else {
        (
            snap.left_stick_x,
            snap.left_stick_y,
            snap.right_stick_x,
            if cfg.invert_y {
                -snap.right_stick_y
            } else {
                snap.right_stick_y
            },
        )
    };

    if cfg.raw_bypass {
        smooth.prev_lx = raw_lx;
        smooth.prev_ly = raw_ly;
        smooth.prev_rx = raw_rx;
        smooth.prev_ry = raw_ry;
        return ProcessedAnalogAxes {
            lx: raw_lx.clamp(-1.0, 1.0),
            ly: raw_ly.clamp(-1.0, 1.0),
            rx: raw_rx.clamp(-1.0, 1.0),
            ry: raw_ry.clamp(-1.0, 1.0),
            lt: snap.left_trigger.clamp(0.0, 1.0),
            rt: snap.right_trigger.clamp(0.0, 1.0),
            auto_sprint_l3: false,
        };
    }

    let (lx, ly, auto_sprint_l3) = if let Some(ref l_ch) = cfg.analog_left {
        let eval = process_stick_sample(f64::from(raw_lx), f64::from(raw_ly), l_ch);
        let (sx, sy) = apply_adaptive_velocity_smoothing(
            smooth.prev_lx,
            smooth.prev_ly,
            eval.out_x as f32,
            eval.out_y as f32,
            l_ch.smoothing as f32,
        );
        let sprint = l_ch.auto_sprint_threshold < 0.995
            && sx.hypot(sy) >= l_ch.auto_sprint_threshold.clamp(0.5, 1.0) as f32;
        (sx, sy, sprint)
    } else {
        let (sx, sy) = apply_legacy_stick(
            raw_lx,
            raw_ly,
            cfg.left_deadzone_pct,
            cfg.left_outer_pct,
            cfg.left_p1x,
            cfg.left_p1y,
            cfg.left_p2x,
            cfg.left_p2y,
        );
        (sx, sy, false)
    };

    let (mut rx, mut ry) = if let Some(ref r_ch) = cfg.analog_right {
        let eval = process_stick_sample(f64::from(raw_rx), f64::from(raw_ry), r_ch);
        apply_adaptive_velocity_smoothing(
            smooth.prev_rx,
            smooth.prev_ry,
            eval.out_x as f32,
            eval.out_y as f32,
            r_ch.smoothing as f32,
        )
    } else {
        apply_legacy_stick(
            raw_rx,
            raw_ry,
            cfg.right_deadzone_pct,
            cfg.right_outer_pct,
            cfg.right_p1x,
            cfg.right_p1y,
            cfg.right_p2x,
            cfg.right_p2y,
        )
    };

    // Hold-to-Aim Sniper Scale reduces right-stick sensitivity while LT is pulled past 35%
    if let Some(ref r_ch) = cfg.analog_right {
        if r_ch.sniper_scale < 0.995 && snap.left_trigger > 0.35 {
            let scale = r_ch.sniper_scale.clamp(0.15, 1.0) as f32;
            rx *= scale;
            ry *= scale;
        }
    }

    smooth.prev_lx = lx;
    smooth.prev_ly = ly;
    smooth.prev_rx = rx;
    smooth.prev_ry = ry;

    let lt = evaluate_trigger_channel(snap.left_trigger, cfg.analog_lt.as_ref(), cfg.lt_stop_limit_pct);
    let rt = evaluate_trigger_channel(snap.right_trigger, cfg.analog_rt.as_ref(), cfg.rt_stop_limit_pct);

    ProcessedAnalogAxes {
        lx,
        ly,
        rx,
        ry,
        lt,
        rt,
        auto_sprint_l3,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ViGEmDriverProbe {
    pub vigembus_installed: bool,
    pub hidhide_installed: bool,
    pub estimated_latency_ms: f32,
    pub summary: String,
}

pub fn probe_driver_environment() -> ViGEmDriverProbe {
    #[cfg(target_os = "windows")]
    {
        let sys_root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let vigem = Path::new(&sys_root).join(r"System32\drivers\ViGEmBus.sys").exists();
        let prog_files = std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into());
        let hidhide_cli = Path::new(&prog_files)
            .join(r"Nefarius Software Solutions\HidHide\x64\HidHideCLI.exe")
            .exists()
            || Path::new(&prog_files)
                .join(r"Nefarius Software Solutions\HidHide\HidHideCLI.exe")
                .exists();
        let hidhide =
            hidhide_cli || Path::new(&sys_root).join(r"System32\drivers\HidHide.sys").exists();
        let summary = match (vigem, hidhide) {
            (true, true) => "ViGEmBus + HidHide ready · 1 ms Virtual Poll".into(),
            (true, false) => "ViGEmBus ready (HidHide optional) · 1 ms Virtual Poll".into(),
            (false, true) => "HidHide detected · ViGEmBus driver missing".into(),
            (false, false) => "SendInput Mouse/Keyboard ready (install ViGEmBus for virtual Xbox 360 pad)".into(),
        };
        ViGEmDriverProbe {
            vigembus_installed: vigem,
            hidhide_installed: hidhide,
            estimated_latency_ms: 1.0,
            summary,
        }
    }
    #[cfg(target_os = "linux")]
    {
        use std::fs::OpenOptions;
        let uinput_exists = Path::new("/dev/uinput").exists();
        let uinput_writable = uinput_exists
            && OpenOptions::new().write(true).open("/dev/uinput").is_ok();
        let udev_installed = Path::new("/etc/udev/rules.d/99-voltgeist-controllers.rules").exists();
        let summary = if uinput_writable && udev_installed {
            "Linux uinput + udev rules ready · 1 ms Virtual Poll".into()
        } else if uinput_writable {
            "Linux /dev/uinput ready · 1 ms Virtual Poll (udev rules optional)".into()
        } else if uinput_exists {
            "Linux /dev/uinput present but needs user permission (install PC Mode udev rules)".into()
        } else {
            "Linux uinput kernel module not loaded (run modprobe uinput or Linux PC Mode setup)".into()
        };
        ViGEmDriverProbe {
            vigembus_installed: uinput_writable,
            hidhide_installed: udev_installed,
            estimated_latency_ms: 1.0,
            summary,
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        ViGEmDriverProbe {
            vigembus_installed: false,
            hidhide_installed: false,
            estimated_latency_ms: 1.0,
            summary: "Simulation pipeline · 1 ms Virtual Poll".into(),
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct RapidTriggerState {
    lt_active: bool,
    lt_anchor: f32,
    rt_active: bool,
    rt_anchor: f32,
}

impl RapidTriggerState {
    fn step_channel(
        active: &mut bool,
        anchor: &mut f32,
        travel_pct: f32,
        stop_limit_pct: u8,
        actuation_mm: f32,
        release_mm: f32,
        enabled: bool,
    ) -> (bool, f32) {
        let clamped_pct = travel_pct.clamp(0.0, f32::from(stop_limit_pct.max(10)));
        if !enabled {
            let pressed = clamped_pct >= 25.0;
            *active = pressed;
            *anchor = clamped_pct;
            return (pressed, clamped_pct);
        }

        let act_pct = ((actuation_mm.clamp(0.2, 7.0) / 7.0) * 100.0).min(f32::from(stop_limit_pct));
        let rel_pct = ((release_mm.clamp(0.1, 3.0) / 7.0) * 100.0).max(1.4);

        if *active {
            if clamped_pct > *anchor {
                *anchor = clamped_pct;
            } else if *anchor - clamped_pct >= rel_pct || clamped_pct < 2.0 {
                *active = false;
                *anchor = clamped_pct;
            }
        } else {
            if clamped_pct < *anchor {
                *anchor = clamped_pct;
            }
            if clamped_pct - *anchor >= act_pct || (clamped_pct >= act_pct && *anchor < 1.0) {
                *active = true;
                *anchor = clamped_pct;
            }
        }

        (*active, clamped_pct)
    }

    pub fn update(
        &mut self,
        lt_norm: f32,
        rt_norm: f32,
        cfg: &PcModeConfig,
    ) -> ((bool, f32), (bool, f32)) {
        let lt = Self::step_channel(
            &mut self.lt_active,
            &mut self.lt_anchor,
            lt_norm * 100.0,
            cfg.lt_stop_limit_pct,
            cfg.lt_actuation_mm,
            cfg.lt_release_mm,
            cfg.rapid_trigger,
        );
        let rt = Self::step_channel(
            &mut self.rt_active,
            &mut self.rt_anchor,
            rt_norm * 100.0,
            cfg.rt_stop_limit_pct,
            cfg.rt_actuation_mm,
            cfg.rt_release_mm,
            cfg.rapid_trigger,
        );
        (lt, rt)
    }
}

#[derive(Debug, Clone, Default)]
pub struct SnapTapState {
    last_horizontal: i8,
    prev_left: bool,
    prev_right: bool,
}

impl SnapTapState {
    pub fn resolve(&mut self, left: bool, right: bool, enabled: bool, mode: SocdMode) -> (bool, bool) {
        if !enabled {
            self.prev_left = left;
            self.prev_right = right;
            return (left, right);
        }

        if left && !self.prev_left {
            self.last_horizontal = -1;
        }
        if right && !self.prev_right {
            self.last_horizontal = 1;
        }
        self.prev_left = left;
        self.prev_right = right;

        match (left, right) {
            (true, true) => match mode {
                SocdMode::Neutral => (false, false),
                SocdMode::LastInputPriority => {
                    if self.last_horizontal < 0 {
                        (true, false)
                    } else {
                        (false, true)
                    }
                }
                SocdMode::FirstInputPriority => {
                    if self.last_horizontal < 0 {
                        (false, true)
                    } else {
                        (true, false)
                    }
                }
            },
            _ => (left, right),
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct GyroAimProcessor {
    bias_x: f32,
    bias_y: f32,
}

impl GyroAimProcessor {
    pub fn recenter(&mut self, raw_x: f32, raw_y: f32) {
        self.bias_x = raw_x;
        self.bias_y = raw_y;
    }

    pub fn compute_delta(
        &self,
        raw_x: f32,
        raw_y: f32,
        lt_pressed: bool,
        right_stick_mag: f32,
        cfg: &PcModeConfig,
    ) -> (f32, f32, bool) {
        if !cfg.gyro_to_mouse {
            return (0.0, 0.0, false);
        }
        let gated = match cfg.gyro_activation {
            GyroActivation::LtHold => lt_pressed,
            GyroActivation::RightStickTouch => right_stick_mag >= 0.08,
            GyroActivation::AlwaysOn => true,
        };
        if !gated {
            return (0.0, 0.0, false);
        }

        let dz = (f32::from(cfg.gyro_deadzone_pct) / 100.0) * 0.5;
        let dx_raw = raw_x - self.bias_x;
        let dy_raw = raw_y - self.bias_y;
        let dx = if dx_raw.abs() < dz { 0.0 } else { dx_raw };
        let mut dy = if dy_raw.abs() < dz { 0.0 } else { dy_raw };
        if cfg.invert_pitch {
            dy = -dy;
        }
        let sens = f32::from(cfg.gyro_sensitivity_pct.max(5)) / 50.0;
        (dx * sens * 18.0, dy * sens * 18.0, true)
    }
}

/// Computes velocity-normalized mouse pointer (px/s) and scroll (lines/s) from the configured sticks.
pub fn compute_mouse_pointer_velocity(
    snap: &XInputSnapshot,
    cfg: &PcModeConfig,
    precision_active: bool,
) -> (f32, f32, f32, f32) {
    if !cfg.mouse_enabled {
        return (0.0, 0.0, 0.0, 0.0);
    }
    let dz = f32::from(cfg.pointer_deadzone_pct.clamp(2, 45)) / 100.0;
    let apply_radial = |x: f32, y: f32, exp: f32| -> (f32, f32) {
        let mag = x.hypot(y);
        if mag <= dz || mag < 1e-5 {
            return (0.0, 0.0);
        }
        let norm = ((mag - dz) / (1.0 - dz)).clamp(0.0, 1.0);
        let curved = norm.powf(exp.clamp(1.0, 3.0));
        ((x / mag) * curved, (y / mag) * curved)
    };

    let use_left_for_pointer = cfg.pointer_stick.eq_ignore_ascii_case("left");
    let (raw_px, raw_py, raw_sx, raw_sy) = if use_left_for_pointer {
        (
            snap.left_stick_x,
            snap.left_stick_y,
            snap.right_stick_x,
            snap.right_stick_y,
        )
    } else {
        (
            snap.right_stick_x,
            snap.right_stick_y,
            snap.left_stick_x,
            snap.left_stick_y,
        )
    };

    let (px, py) = apply_radial(raw_px, raw_py, cfg.pointer_accel);
    let speed = f32::from(cfg.pointer_speed_px_s.clamp(150, 3500))
        * if precision_active {
            f32::from(cfg.precision_pct.clamp(10, 90)) / 100.0
        } else {
            1.0
        };

    let (sx, sy) = if cfg.scroll_enabled {
        apply_radial(raw_sx, raw_sy, cfg.scroll_accel)
    } else {
        (0.0, 0.0)
    };
    let scroll_speed = f32::from(cfg.scroll_speed_l_s.clamp(1, 60));
    let v_dir = if cfg.invert_scroll_y { -1.0 } else { 1.0 };
    let h_dir = if cfg.invert_scroll_x { -1.0 } else { 1.0 };

    (
        px * speed,
        -py * speed,
        if cfg.horizontal_scroll {
            sx * scroll_speed * h_dir
        } else {
            0.0
        },
        sy * scroll_speed * v_dir,
    )
}

pub fn compute_mouse_pointer_delta(snap: &XInputSnapshot, cfg: &PcModeConfig) -> (f32, f32, f32) {
    let (vx, vy, _hx, vy_scroll) = compute_mouse_pointer_velocity(snap, cfg, false);
    (vx / 60.0, vy / 60.0, vy_scroll)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VirtualControllerFrame {
    pub bridge_active: bool,
    pub virtual_target: VirtualTarget,
    pub lt_digital_active: bool,
    pub rt_digital_active: bool,
    pub lt_effective_pct: f32,
    pub rt_effective_pct: f32,
    pub dpad_left_out: bool,
    pub dpad_right_out: bool,
    pub gyro_active: bool,
    pub gyro_dx: f32,
    pub gyro_dy: f32,
    pub mouse_dx: f32,
    pub mouse_dy: f32,
    pub mouse_scroll_dy: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PcModeStatusReport {
    pub config: PcModeConfig,
    pub driver_probe: ViGEmDriverProbe,
    pub route_summary: String,
}

#[derive(Debug, Default)]
pub struct PcModeEngine {
    pub config: PcModeConfig,
    rapid_trigger: RapidTriggerState,
    snap_tap: SnapTapState,
    gyro: GyroAimProcessor,
}

impl PcModeEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_config(&mut self, cfg: PcModeConfig) -> PcModeStatusReport {
        self.config = cfg;
        self.status_report()
    }

    pub fn recenter_gyro(&mut self, raw_x: f32, raw_y: f32) {
        self.gyro.recenter(raw_x, raw_y);
    }

    pub fn status_report(&self) -> PcModeStatusReport {
        let probe = probe_driver_environment();
        let target_label = match self.config.virtual_target {
            VirtualTarget::Xbox360 => "Virtual Xbox 360",
            VirtualTarget::DualSense => "Virtual Standard HID",
            VirtualTarget::XInputStandard => "Virtual XInput Standard",
        };
        let route_summary = if self.config.enabled && self.config.mouse_enabled {
            format!("PC Mode + Mouse Live -> {target_label} ({})", probe.summary)
        } else if self.config.enabled {
            format!("Physical Pad -> Voltgeist -> {target_label} ({})", probe.summary)
        } else if self.config.mouse_enabled {
            format!("Mouse Mode Active ({} stick) · SendInput Live", self.config.pointer_stick)
        } else {
            format!("Standby · {}", probe.summary)
        };
        PcModeStatusReport {
            config: self.config.clone(),
            driver_probe: probe,
            route_summary,
        }
    }

    pub fn process_snapshot(
        &mut self,
        snap: &XInputSnapshot,
        gyro_rad_s: (f32, f32),
    ) -> VirtualControllerFrame {
        let ((lt_act, lt_pct), (rt_act, rt_pct)) =
            self.rapid_trigger
                .update(snap.left_trigger, snap.right_trigger, &self.config);
        let raw_left = snap.pressed_buttons.iter().any(|b| b == "D-pad Left");
        let raw_right = snap.pressed_buttons.iter().any(|b| b == "D-pad Right");
        let (d_left, d_right) =
            self.snap_tap
                .resolve(raw_left, raw_right, self.config.snap_tap, self.config.socd_mode);
        let rs_mag = snap.right_stick_x.hypot(snap.right_stick_y);
        let (gdx, gdy, gyro_active) = self.gyro.compute_delta(
            gyro_rad_s.0,
            gyro_rad_s.1,
            snap.left_trigger > 0.15,
            rs_mag,
            &self.config,
        );
        let (mdx, mdy, mscroll) = compute_mouse_pointer_delta(snap, &self.config);

        VirtualControllerFrame {
            bridge_active: self.config.enabled || self.config.mouse_enabled,
            virtual_target: self.config.virtual_target,
            lt_digital_active: lt_act,
            rt_digital_active: rt_act,
            lt_effective_pct: lt_pct,
            rt_effective_pct: rt_pct,
            dpad_left_out: d_left,
            dpad_right_out: d_right,
            gyro_active,
            gyro_dx: gdx,
            gyro_dy: gdy,
            mouse_dx: mdx,
            mouse_dy: mdy,
            mouse_scroll_dy: mscroll,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rapid_trigger_reactuates_on_partial_release_without_zeroing() {
        let cfg = PcModeConfig {
            rapid_trigger: true,
            rt_actuation_mm: 0.7,
            rt_release_mm: 0.35,
            rt_stop_limit_pct: 100,
            ..Default::default()
        };
        let mut rt = RapidTriggerState::default();
        let (_, r1) = rt.update(0.0, 0.20, &cfg);
        assert!(r1.0);
        let (_, r2) = rt.update(0.0, 0.50, &cfg);
        assert!(r2.0);
        let (_, r3) = rt.update(0.0, 0.43, &cfg);
        assert!(!r3.0);
        let (_, r4) = rt.update(0.0, 0.54, &cfg);
        assert!(r4.0);
    }

    #[test]
    fn snap_tap_prioritizes_latest_opposing_direction() {
        let mut st = SnapTapState::default();
        assert_eq!(
            st.resolve(true, false, true, SocdMode::LastInputPriority),
            (true, false)
        );
        assert_eq!(
            st.resolve(true, true, true, SocdMode::LastInputPriority),
            (false, true)
        );
        assert_eq!(
            st.resolve(true, true, true, SocdMode::Neutral),
            (false, false)
        );
    }

    #[test]
    fn gyro_processor_respects_gate_deadzone_and_pitch_invert() {
        let proc = GyroAimProcessor::default();
        let mut cfg = PcModeConfig {
            gyro_to_mouse: true,
            gyro_activation: GyroActivation::LtHold,
            gyro_deadzone_pct: 4,
            invert_pitch: true,
            ..Default::default()
        };
        assert_eq!(
            proc.compute_delta(0.5, 0.5, false, 0.0, &cfg),
            (0.0, 0.0, false)
        );
        let (dx, dy, active) = proc.compute_delta(0.5, 0.4, true, 0.0, &cfg);
        assert!(active && dx > 0.0 && dy < 0.0);
        cfg.invert_pitch = false;
        let (_, dy_plain, _) = proc.compute_delta(0.5, 0.4, true, 0.0, &cfg);
        assert!(dy_plain > 0.0);
    }

    #[test]
    fn engine_processes_mouse_independently_and_respects_pointer_stick() {
        let mut eng = PcModeEngine::new();
        eng.config.enabled = false;
        eng.config.mouse_enabled = true;
        eng.config.pointer_stick = "Right".into();
        let mut snap = XInputSnapshot::disconnected(1);
        snap.connected = true;
        snap.right_stick_x = 0.8;
        let frame = eng.process_snapshot(&snap, (0.0, 0.0));
        assert!(frame.bridge_active);
        assert!(frame.mouse_dx > 0.0);
    }

    #[test]
    fn analog_studio_pipeline_transforms_sticks_sniper_sprint_and_bypass() {
        use voltgeist_protocol::analog_studio::{AngleSnapMode, DeadzoneShape};
        let mut cfg = PcModeConfig::default();
        cfg.analog_left = Some(AnalogStudioChannel {
            inner_deadzone: 0.10,
            outer_cap: 0.90,
            deadzone_shape: DeadzoneShape::Radial,
            gate_morph: 1.0,
            auto_sprint_threshold: 0.85,
            ..Default::default()
        });
        cfg.analog_right = Some(AnalogStudioChannel {
            rotation_deg: 45.0,
            angle_snap: AngleSnapMode::FourWay,
            sniper_scale: 0.50,
            invert_x: true,
            ..Default::default()
        });

        let mut snap = XInputSnapshot::disconnected(1);
        snap.connected = true;
        snap.left_stick_x = 0.70;
        snap.left_stick_y = 0.70;
        snap.right_stick_x = 0.80;
        snap.right_stick_y = 0.0;
        snap.left_trigger = 0.60;

        let mut smooth = AnalogSmoothState::default();
        let out = evaluate_analog_studio_frame(&snap, &cfg, &mut smooth);
        assert!(out.auto_sprint_l3, "Auto-sprint should trigger above 85% magnitude");
        assert!(out.lx > 0.90 && out.ly > 0.90, "Square gate morph should boost diagonals");
        assert!(out.rx.hypot(out.ry) < 0.55, "Hold-to-Aim Sniper Scale should halve right stick under LT");

        cfg.raw_bypass = true;
        let bypassed = evaluate_analog_studio_frame(&snap, &cfg, &mut smooth);
        assert!(!bypassed.auto_sprint_l3);
        assert!((bypassed.rx - 0.80).abs() < 1e-4);
    }
}
