use serde::{Deserialize, Serialize};

/// EasySMX D10 wireless & wired hardware protocol helpers.
///
/// Informed by community EasySMX D10 reverse-engineering and compatibility research
/// from Murphy605's PadLab project (https://github.com/Murphy605/PadLab, GPL-3.0) and contributor
/// diniskss (PadLab Issue #1: unified byte index 13 parsing for C0/5C M/M1/M2 buttons).
pub const D10_USB_VID: u16 = 0x045E;
pub const D10_USB_PID: u16 = 0x028E;
pub const D10_RECEIVER_VID: u16 = 0x2345;
pub const D10_RECEIVER_PID: u16 = 0xE062;
pub const D10_WINUSB_INTERFACE_GUID: &str = "B4A83950-1347-42CE-847E-5543B3718BC8";

pub const D10_WIRED_INPUT_EP: u8 = 0x81;
pub const D10_WIRED_MOTION_EP: u8 = 0x83;
pub const D10_WIRED_RUMBLE_EP: u8 = 0x02;
pub const D10_RF_MOTION_REQ: u8 = 0x5A;
pub const D10_RF_SPECIAL_REQ: u8 = 0x5C;
pub const D10_RF_SPECIAL_BYTE_INDEX: usize = 13;

pub const D10_EP81_REPORT_LEN: usize = 20;
pub const D10_EP83_REPORT_LEN: usize = 64;
pub const D10_WIRELESS_MOTION_LEN: usize = 12;
pub const D10_WIRELESS_SPECIAL_LEN: usize = 64;
pub const D10_EP02_RUMBLE_LEN: usize = 8;
pub const D10_EP83_HEADER: [u8; 4] = [0x04, 0x1B, 0x74, 0x06];

pub const D10_WIRED_TARGET_HZ: u16 = 500;
pub const D10_WIRELESS_BUDGET_HZ: u16 = 330;
pub const D10_WIRELESS_MOTION_HZ: u16 = 198;
pub const D10_WIRELESS_SPECIAL_HZ: u16 = 132;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum D10LinkKind {
    Disconnected,
    WiredUsb,
    WirelessReceiver,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct D10InputFrame {
    pub buttons: u16,
    pub left_trigger: u8,
    pub right_trigger: u8,
    pub left_x: i16,
    pub left_y: i16,
    pub right_x: i16,
    pub right_y: i16,
}

/// Parses 20-byte D10 IF0/EP81 wired/wireless input frame (`0x00, 0x14, ...`).
pub fn parse_d10_input_report(report: &[u8]) -> Option<D10InputFrame> {
    if report.len() < D10_EP81_REPORT_LEN || report[0] != 0x00 || report[1] != 0x14 {
        return None;
    }
    Some(D10InputFrame {
        buttons: u16::from_le_bytes([report[2], report[3]]),
        left_trigger: report[4],
        right_trigger: report[5],
        left_x: i16::from_le_bytes([report[6], report[7]]),
        left_y: i16::from_le_bytes([report[8], report[9]]),
        right_x: i16::from_le_bytes([report[10], report[11]]),
        right_y: i16::from_le_bytes([report[12], report[13]]),
    })
}

/// Parses 64-byte wired D10 IF2/EP83 motion + M/M1/M2 report (header `04 1B 74 06`).
pub fn parse_d10_wired_motion_report(report: &[u8]) -> Option<(D10ImuRawSample, D10SpecialButtons)> {
    if report.len() != D10_EP83_REPORT_LEN || report[..4] != D10_EP83_HEADER {
        return None;
    }
    let extra = D10SpecialButtons {
        m_button: (report[7] & 0x80) != 0 && (report[8] & 0x04) != 0,
        m1_paddle: (report[5] & 0x01) != 0,
        m2_paddle: (report[5] & 0x02) != 0,
        raw_byte_13: report[5],
    };
    let imu = D10ImuRawSample {
        ax: i16::from_le_bytes([report[15], report[16]]),
        ay: i16::from_le_bytes([report[17], report[18]]),
        az: i16::from_le_bytes([report[19], report[20]]),
        gx: i16::from_le_bytes([report[21], report[22]]),
        gy: i16::from_le_bytes([report[23], report[24]]),
        gz: i16::from_le_bytes([report[25], report[26]]),
    };
    Some((imu, extra))
}

/// Parses 12-byte wireless D10 C0/5A vendor control motion report (Gyro XYZ then Accel XYZ).
pub fn parse_d10_wireless_motion_report(report: &[u8]) -> Option<D10ImuRawSample> {
    if report.len() != D10_WIRELESS_MOTION_LEN {
        return None;
    }
    Some(D10ImuRawSample {
        gx: i16::from_le_bytes([report[0], report[1]]),
        gy: i16::from_le_bytes([report[2], report[3]]),
        gz: i16::from_le_bytes([report[4], report[5]]),
        ax: i16::from_le_bytes([report[6], report[7]]),
        ay: i16::from_le_bytes([report[8], report[9]]),
        az: i16::from_le_bytes([report[10], report[11]]),
    })
}

/// Parses 64-byte wireless D10 C0/5C special report (unified across PadLab byte 19/21-22 and Issue #1 byte 13 revisions).
pub fn parse_d10_wireless_special_report(report: &[u8]) -> Option<(D10SpecialButtons, u8)> {
    if report.len() != D10_WIRELESS_SPECIAL_LEN {
        return None;
    }
    let m_21 = (report[21] & 0x80) != 0 && (report[22] & 0x04) != 0;
    let m1_19 = (report[19] & 0x01) != 0;
    let m2_19 = (report[19] & 0x02) != 0;
    let b13 = report[D10_RF_SPECIAL_BYTE_INDEX];
    let special = D10SpecialButtons {
        m_button: m_21 || (b13 & 0x01) != 0,
        m1_paddle: m1_19 || (b13 & 0x02) != 0,
        m2_paddle: m2_19 || (b13 & 0x04) != 0,
        raw_byte_13: b13,
    };
    Some((special, report[62]))
}

/// Builds the 8-byte EP02 rumble output packet for D10 WinUSB (`00 08 00 L R 00 00 00`).
pub fn build_d10_rumble_packet(left_motor: u8, right_motor: u8) -> [u8; D10_EP02_RUMBLE_LEN] {
    [0x00, 0x08, 0x00, left_motor, right_motor, 0x00, 0x00, 0x00]
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct D10SpecialButtons {
    pub m_button: bool,
    pub m1_paddle: bool,
    pub m2_paddle: bool,
    pub raw_byte_13: u8,
}

/// Parses EasySMX D10 M, M1, and M2 states from byte index 13 (zero-based) of the
/// 2.4 GHz C0/5C RF mirror report so all known D10 hardware revisions work without
/// requiring a manual layout selector or receiver reflash.
pub fn parse_d10_rf_special_buttons(rf_report: &[u8]) -> Option<D10SpecialButtons> {
    let b = *rf_report.get(D10_RF_SPECIAL_BYTE_INDEX)?;
    Some(D10SpecialButtons {
        m_button: (b & 0x01) != 0,
        m1_paddle: (b & 0x02) != 0,
        m2_paddle: (b & 0x04) != 0,
        raw_byte_13: b,
    })
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum D10WirelessSlot {
    MotionC05A,
    SpecialC05C,
}

/// Fixed 3:2 wireless polling scheduler across the 330 Hz EP0 control budget:
/// [Motion, Special, Motion, Special, Motion] * 66 cycles/s = 198 Hz motion + 132 Hz special.
#[derive(Debug, Clone, Default)]
pub struct D10WirelessScheduler {
    step: usize,
}

impl D10WirelessScheduler {
    const PATTERN: [D10WirelessSlot; 5] = [
        D10WirelessSlot::MotionC05A,
        D10WirelessSlot::SpecialC05C,
        D10WirelessSlot::MotionC05A,
        D10WirelessSlot::SpecialC05C,
        D10WirelessSlot::MotionC05A,
    ];

    pub fn new() -> Self {
        Self { step: 0 }
    }

    pub fn next_slot(&mut self) -> D10WirelessSlot {
        let slot = Self::PATTERN[self.step % Self::PATTERN.len()];
        self.step = self.step.wrapping_add(1);
        slot
    }

    pub fn cycle_rates() -> (u16, u16) {
        (D10_WIRELESS_MOTION_HZ, D10_WIRELESS_SPECIAL_HZ)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct D10ImuRawSample {
    pub gx: i16,
    pub gy: i16,
    pub gz: i16,
    pub ax: i16,
    pub ay: i16,
    pub az: i16,
}

/// FreshnessGuard: over 2.4 GHz RF, back-to-back EP0 reads can return the exact same
/// buffered sensor packet. Deduplicates repeated identical samples so motion fusion never
/// double-counts stale frames as fresh angular velocity.
#[derive(Debug, Clone, Default)]
pub struct D10FreshnessGuard {
    last_sample: Option<D10ImuRawSample>,
    duplicate_streak: u32,
}

impl D10FreshnessGuard {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn accept(&mut self, sample: D10ImuRawSample) -> bool {
        if self.last_sample == Some(sample) {
            self.duplicate_streak = self.duplicate_streak.saturating_add(1);
            return false;
        }
        self.last_sample = Some(sample);
        self.duplicate_streak = 0;
        true
    }

    pub fn duplicate_streak(&self) -> u32 {
        self.duplicate_streak
    }
}

/// VibrationGuard: attenuates rumble-induced gyroscope noise (18-45 Hz motor vibration)
/// when motors are active, while automatically yielding when deliberate hand rotation
/// exceeds the human motion threshold.
pub fn apply_d10_vibration_guard(
    gyro_dps: (f32, f32, f32),
    rumble_intensity_01: f32,
) -> (f32, f32, f32) {
    let rumble = rumble_intensity_01.clamp(0.0, 1.0);
    if rumble <= 0.02 {
        return gyro_dps;
    }
    let mag = (gyro_dps.0 * gyro_dps.0 + gyro_dps.1 * gyro_dps.1 + gyro_dps.2 * gyro_dps.2).sqrt();
    // Deliberate fast player hand movement pauses vibration suppression so steering stays responsive
    let human_motion_threshold = 28.0 + rumble * 18.0;
    if mag >= human_motion_threshold {
        return gyro_dps;
    }
    let deadband = 2.4 + rumble * 6.5;
    if mag <= deadband {
        return (0.0, 0.0, 0.0);
    }
    let scale = ((mag - deadband) / (human_motion_threshold - deadband)).clamp(0.0, 1.0);
    let factor = 0.28 + 0.72 * scale;
    (gyro_dps.0 * factor, gyro_dps.1 * factor, gyro_dps.2 * factor)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct D10HardwareInsights {
    pub wired_motion_endpoint: String,
    pub wireless_motion_schedule: String,
    pub special_button_layout_fix: String,
    pub analog_trigger_guidance: String,
    pub calibration_guidance: String,
    pub driver_recovery_guidance: String,
    pub credit_author: String,
    pub credit_repo_url: String,
}

pub fn build_d10_hardware_insights() -> D10HardwareInsights {
    D10HardwareInsights {
        wired_motion_endpoint: format!(
            "Wired USB carries 6-axis IMU + M/M1/M2 on EP0x{:02X} (~{} Hz), rumble on EP0x{:02X}.",
            D10_WIRED_MOTION_EP, D10_WIRED_TARGET_HZ, D10_WIRED_RUMBLE_EP
        ),
        wireless_motion_schedule: format!(
            "2.4 GHz shares the {} Hz EP0 control budget in a 3:2 cycle ({} Hz C0/5A motion + {} Hz C0/5C special buttons) with FreshnessGuard duplicate filtering.",
            D10_WIRELESS_BUDGET_HZ, D10_WIRELESS_MOTION_HZ, D10_WIRELESS_SPECIAL_HZ
        ),
        special_button_layout_fix: format!(
            "Unified C0/5C byte index {} parsing restores M, M1, and M2 detection across all EasySMX D10 hardware revisions without receiver reflash.",
            D10_RF_SPECIAL_BYTE_INDEX
        ),
        analog_trigger_guidance:
            "Avoid Bluetooth/Switch mode on PC when you need analog ZL/ZR triggers: Switch mode converts physical analog triggers into digital on/off. Use USB Wired or 2.4 GHz mode instead."
                .into(),
        calibration_guidance:
            "Place D10 flat on a stable desk for static gyro zeroing, then lift and hold it in your natural playing posture before toggling motion (M + D-pad Up). VibrationGuard dampens 18-45 Hz motor buzz in the gyro."
                .into(),
        driver_recovery_guidance:
            "If Device Manager shows Code 28 after switching WinUSB/XInput modes, restore the official Windows XInput driver cleanly and perform a full restart (sleep/sign-out does not reload USB drivers)."
                .into(),
        credit_author: "Murphy605 (PadLab) & diniskss".into(),
        credit_repo_url: "https://github.com/Murphy605/PadLab".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_d10_rf_byte_13_special_buttons_across_revisions() {
        let mut pkt = [0u8; 20];
        pkt[D10_RF_SPECIAL_BYTE_INDEX] = 0b0000_0101; // M + M2 held
        let parsed = parse_d10_rf_special_buttons(&pkt).expect("valid C0/5C length");
        assert!(parsed.m_button);
        assert!(!parsed.m1_paddle);
        assert!(parsed.m2_paddle);
        assert!(parse_d10_rf_special_buttons(&[0u8; 10]).is_none());
    }

    #[test]
    fn wireless_scheduler_enforces_exact_3_to_2_ratio() {
        let mut sched = D10WirelessScheduler::new();
        let mut motion_count = 0;
        let mut special_count = 0;
        for _ in 0..330 {
            match sched.next_slot() {
                D10WirelessSlot::MotionC05A => motion_count += 1,
                D10WirelessSlot::SpecialC05C => special_count += 1,
            }
        }
        assert_eq!(motion_count, D10_WIRELESS_MOTION_HZ as usize);
        assert_eq!(special_count, D10_WIRELESS_SPECIAL_HZ as usize);
    }

    #[test]
    fn freshness_guard_rejects_repeated_rf_packets_and_accepts_new_ones() {
        let mut guard = D10FreshnessGuard::new();
        let s1 = D10ImuRawSample { gx: 12, gy: -4, gz: 8, ax: 0, ay: 0, az: 16384 };
        let s2 = D10ImuRawSample { gx: 15, gy: -4, gz: 8, ax: 0, ay: 0, az: 16384 };
        assert!(guard.accept(s1));
        assert!(!guard.accept(s1));
        assert_eq!(guard.duplicate_streak(), 1);
        assert!(guard.accept(s2));
        assert_eq!(guard.duplicate_streak(), 0);
    }

    #[test]
    fn vibration_guard_filters_small_motor_buzz_but_preserves_hand_motion() {
        let muted = apply_d10_vibration_guard((1.8, -1.5, 0.9), 0.9);
        assert_eq!(muted, (0.0, 0.0, 0.0));
        let deliberate = apply_d10_vibration_guard((65.0, 10.0, -5.0), 0.9);
        assert_eq!(deliberate, (65.0, 10.0, -5.0));
    }

    #[test]
    fn parses_d10_wired_ep83_wireless_c05a_c05c_and_rumble_packet() {
        let mut ep83 = [0u8; D10_EP83_REPORT_LEN];
        ep83[..4].copy_from_slice(&D10_EP83_HEADER);
        ep83[5] = 0x03; // M1 + M2
        ep83[7] = 0x80;
        ep83[8] = 0x04; // M button
        ep83[15..17].copy_from_slice(&100i16.to_le_bytes());
        ep83[21..23].copy_from_slice(&(-42i16).to_le_bytes());
        let (imu, extra) = parse_d10_wired_motion_report(&ep83).expect("valid EP83 report");
        assert_eq!(imu.ax, 100);
        assert_eq!(imu.gx, -42);
        assert!(extra.m_button && extra.m1_paddle && extra.m2_paddle);

        let mut c05a = [0u8; D10_WIRELESS_MOTION_LEN];
        c05a[0..2].copy_from_slice(&25i16.to_le_bytes());
        c05a[6..8].copy_from_slice(&16384i16.to_le_bytes());
        let w_imu = parse_d10_wireless_motion_report(&c05a).expect("valid C0/5A report");
        assert_eq!(w_imu.gx, 25);
        assert_eq!(w_imu.ax, 16384);

        let mut c05c = [0u8; D10_WIRELESS_SPECIAL_LEN];
        c05c[19] = 0x02; // M2
        c05c[62] = 0x7B; // rolling counter
        let (w_sp, ctr) = parse_d10_wireless_special_report(&c05c).expect("valid C0/5C report");
        assert!(w_sp.m2_paddle && !w_sp.m1_paddle);
        assert_eq!(ctr, 0x7B);

        assert_eq!(build_d10_rumble_packet(128, 64), [0x00, 0x08, 0x00, 128, 64, 0, 0, 0]);
    }
}
