// SPDX-License-Identifier: GPL-3.0-or-later
// EasySMX X10 KRLY / QMacro BLE GATT protocol codec.
// Reverse-engineered and documented by Edgard Messias in EasyGamepad
// (https://github.com/edgardmessias/easygamepad, GPL-3.0-or-later).
// Note: KRLY is completely separate from KeyLinker (different GATT UUIDs, no CRC, no scrambling).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

use crate::codec::StudioApplyPayload;

pub const KRLY_SERVICE_UUID: &str = "0000ff00-0000-1000-8000-00805f9b34fb";
pub const KRLY_WRITE_UUID: &str = "0000ff01-0000-1000-8000-00805f9b34fb";
pub const KRLY_NOTIFY_UUID: &str = "0000ff02-0000-1000-8000-00805f9b34fb";

pub const KRLY_CHUNK_SIZE: usize = 20;
pub const KRLY_MAX_MACRO_STEPS: usize = 32;

pub const KRLY_CMD_SET_MODE: u8 = 0x01;
pub const KRLY_CMD_FACTORY_RESET: u8 = 0x05;
pub const KRLY_CMD_QUERY_BATTERY: u8 = 0x31;
pub const KRLY_CMD_END_UPLOAD: u8 = 0x34;
pub const KRLY_CMD_MOTORS: u8 = 0x35;
pub const KRLY_CMD_BEGIN_UPLOAD: u8 = 0x36;
pub const KRLY_CMD_TURBO: u8 = 0x37;
pub const KRLY_CMD_TRIGGERS: u8 = 0x39;
pub const KRLY_CMD_MACRO_STEP: u8 = 0x3A;
pub const KRLY_CMD_MAPPING: u8 = 0x3D;
pub const KRLY_CMD_STICKS: u8 = 0x3E;
pub const KRLY_CMD_SELF_CAL_START: u8 = 0x41;
pub const KRLY_CMD_SELF_CAL_STOP: u8 = 0x42;
pub const KRLY_CMD_SELF_CAL_RESULT_A: u8 = 0x43;
pub const KRLY_CMD_MOTOR_TEST: u8 = 0x45;
pub const KRLY_CMD_SELF_CAL_RESULT_B: u8 = 0x49;
pub const KRLY_CMD_QUERY_MAPPINGS: u8 = 0x50;
pub const KRLY_CMD_QUERY_SETTINGS: u8 = 0x77;
pub const KRLY_CMD_CALIBRATE: u8 = 0x78;
pub const KRLY_CMD_QUERY_MACROS: u8 = 0x79;
pub const KRLY_CMD_QUERY_VERSION: u8 = 0x84;

pub const KRLY_CREDIT_AUTHOR: &str = "Edgard Messias (EasyGamepad)";
pub const KRLY_CREDIT_REPO_URL: &str = "https://github.com/edgardmessias/easygamepad";

const KRLY_KEYS: &[(&str, u8)] = &[
    ("A", 0xA0),
    ("B", 0xA1),
    ("X", 0xA2),
    ("Y", 0xA3),
    ("LB", 0xA4),
    ("LT", 0xA5),
    ("L3", 0xA6),
    ("RB", 0xA7),
    ("RT", 0xA8),
    ("R3", 0xA9),
    ("SELECT", 0xAA),
    ("START", 0xAB),
    ("DPAD_LEFT", 0xD1),
    ("DPAD_RIGHT", 0xD2),
    ("DPAD_UP", 0xD3),
    ("DPAD_DOWN", 0xD4),
    ("M1", 0x01),
    ("M2", 0x02),
    ("M3", 0x03),
    ("M4", 0x04),
];

pub fn normalize_krly_key_name(name: &str) -> Option<&'static str> {
    let up = name.trim().to_ascii_uppercase();
    match up.as_str() {
        "A" => Some("A"),
        "B" => Some("B"),
        "X" => Some("X"),
        "Y" => Some("Y"),
        "LB" => Some("LB"),
        "LT" => Some("LT"),
        "L3" => Some("L3"),
        "RB" => Some("RB"),
        "RT" => Some("RT"),
        "R3" => Some("R3"),
        "VIEW" | "BACK" | "SELECT" => Some("SELECT"),
        "MENU" | "START" => Some("START"),
        "D-PAD LEFT" | "DPAD_LEFT" | "LEFT" => Some("DPAD_LEFT"),
        "D-PAD RIGHT" | "DPAD_RIGHT" | "RIGHT" => Some("DPAD_RIGHT"),
        "D-PAD UP" | "DPAD_UP" | "UP" => Some("DPAD_UP"),
        "D-PAD DOWN" | "DPAD_DOWN" | "DOWN" => Some("DPAD_DOWN"),
        "M1" => Some("M1"),
        "M2" => Some("M2"),
        "M3" => Some("M3"),
        "M4" => Some("M4"),
        _ => None,
    }
}

pub fn krly_key_code(name: &str) -> Option<u8> {
    let norm = normalize_krly_key_name(name)?;
    KRLY_KEYS.iter().find(|(k, _)| *k == norm).map(|(_, code)| *code)
}

pub fn krly_key_name(code: u8) -> Option<&'static str> {
    KRLY_KEYS.iter().find(|(_, c)| *c == code).map(|(k, _)| *k)
}

pub fn is_krly_rear_paddle(name: &str) -> bool {
    matches!(
        normalize_krly_key_name(name),
        Some("M1" | "M2" | "M3" | "M4")
    )
}

pub fn encode_krly_frame(command: u8, payload: &[u8], sequence: u8) -> Result<Vec<u8>, String> {
    if payload.len() > 252 {
        return Err(format!(
            "KRLY payload exceeds 252 bytes ({} bytes)",
            payload.len()
        ));
    }
    let mut out = Vec::with_capacity(payload.len() + 3);
    out.push((payload.len() + 3) as u8);
    out.push(command);
    out.extend_from_slice(payload);
    out.push(sequence);
    Ok(out)
}

pub fn krly_is_ack(raw: &[u8], command: u8) -> bool {
    raw.len() >= 3 && raw[1] == command && raw[2] == 0
}

#[derive(Debug, Clone, Default)]
pub struct KrlyFrameReader {
    buffer: Vec<u8>,
}

impl KrlyFrameReader {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn feed(&mut self, chunk: &[u8]) -> Vec<Vec<u8>> {
        self.buffer.extend_from_slice(chunk);
        let mut frames = Vec::new();
        while !self.buffer.is_empty() {
            let len = usize::from(self.buffer[0]);
            if len < 3 {
                self.buffer.remove(0);
                continue;
            }
            if self.buffer.len() < len {
                break;
            }
            frames.push(self.buffer.drain(..len).collect());
        }
        frames
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct KrlyBattery {
    pub percent: u8,
    pub charging: bool,
    pub low: bool,
}

/// Decodes KRLY 0x31 battery reply: byte 5 = percentage (0..=100), byte 3 = charging, byte 6 = low.
pub fn parse_krly_battery(raw: &[u8]) -> Option<KrlyBattery> {
    if raw.len() >= 7 && raw[1] == KRLY_CMD_QUERY_BATTERY && raw[5] <= 100 {
        Some(KrlyBattery {
            percent: raw[5],
            charging: raw[3] != 0,
            low: raw[6] != 0,
        })
    } else {
        None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct KrlyVersion {
    pub project: String,
    pub protocol: String,
    pub firmware: String,
    pub hardware: String,
}

fn hex_slice(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02X}")).collect()
}

pub fn parse_krly_version(raw: &[u8]) -> Option<KrlyVersion> {
    if raw.len() < 2 {
        return None;
    }
    match raw[1] {
        KRLY_CMD_QUERY_VERSION if raw.len() >= 17 => Some(KrlyVersion {
            project: hex_slice(&raw[4..7]),
            protocol: hex_slice(&raw[7..10]),
            firmware: hex_slice(&raw[10..14]),
            hardware: hex_slice(&raw[14..17]),
        }),
        0x09 if raw.len() >= 11 => Some(KrlyVersion {
            project: hex_slice(&raw[2..5]),
            protocol: hex_slice(&raw[5..8]),
            firmware: hex_slice(&raw[8..11]),
            hardware: if raw.len() >= 15 {
                hex_slice(&raw[11..14])
            } else {
                "-".into()
            },
        }),
        _ => None,
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct KrlyRange {
    pub min: u8,
    pub max: u8,
}

impl KrlyRange {
    pub fn validate(&self) -> Result<(), String> {
        if self.min > 99 || self.max == 0 || self.max > 100 || self.min >= self.max {
            return Err(format!("KRLY range {}..{} is out of bounds", self.min, self.max));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct KrlyStick {
    pub min: u8,
    pub max: u8,
    pub invert_x: bool,
    pub invert_y: bool,
}

impl KrlyStick {
    pub fn validate(&self) -> Result<(), String> {
        KrlyRange {
            min: self.min,
            max: self.max,
        }
        .validate()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct KrlyTurboEntry {
    pub key: String,
    pub automatic: bool,
    pub rate: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct KrlySettings {
    pub left_trigger: KrlyRange,
    pub right_trigger: KrlyRange,
    pub left_stick: KrlyStick,
    pub right_stick: KrlyStick,
    pub left_motor: u8,
    pub right_motor: u8,
    pub turbo: Vec<KrlyTurboEntry>,
}

impl KrlySettings {
    pub fn validate(&self) -> Result<(), String> {
        self.left_trigger.validate()?;
        self.right_trigger.validate()?;
        self.left_stick.validate()?;
        self.right_stick.validate()?;
        if self.left_motor > 100 || self.right_motor > 100 {
            return Err("KRLY motor strength must be 0..=100".into());
        }
        for t in &self.turbo {
            if t.rate == 0 || t.rate > 20 {
                return Err(format!("KRLY turbo rate {} must be 1..=20", t.rate));
            }
        }
        Ok(())
    }

    pub fn decode(content: &[u8]) -> Result<Self, String> {
        let mut offset = 0usize;
        let mut next_section = || -> Result<&[u8], String> {
            if offset >= content.len() {
                return Err("Missing KRLY settings section".into());
            }
            let len = usize::from(content[offset]);
            offset += 1;
            if offset + len > content.len() {
                return Err("Truncated KRLY settings section".into());
            }
            let part = &content[offset..offset + len];
            offset += len;
            Ok(part)
        };

        let turbo_raw = next_section()?;
        let triggers = next_section()?;
        let sticks = next_section()?;
        let motors = next_section()?;

        if offset != content.len()
            || turbo_raw.len() % 3 != 0
            || triggers.len() != 4
            || sticks.len() != 9
            || motors.len() != 2
        {
            return Err("Unexpected KRLY settings payload layout".into());
        }

        let mut turbo = Vec::new();
        for chunk in turbo_raw.chunks_exact(3) {
            if chunk[1] > 1 {
                return Err("Invalid KRLY turbo automatic flag".into());
            }
            let key = krly_key_name(chunk[0])
                .ok_or_else(|| format!("Unknown KRLY turbo key 0x{:02X}", chunk[0]))?;
            turbo.push(KrlyTurboEntry {
                key: key.to_string(),
                automatic: chunk[1] == 1,
                rate: chunk[2],
            });
        }

        let settings = Self {
            left_trigger: KrlyRange {
                min: triggers[0],
                max: triggers[1],
            },
            right_trigger: KrlyRange {
                min: triggers[2],
                max: triggers[3],
            },
            left_stick: KrlyStick {
                min: sticks[0],
                max: sticks[1],
                invert_x: sticks[2] == 1,
                invert_y: sticks[3] == 1,
            },
            right_stick: KrlyStick {
                min: sticks[4],
                max: sticks[5],
                invert_x: sticks[6] == 1,
                invert_y: sticks[7] == 1,
            },
            left_motor: motors[0],
            right_motor: motors[1],
            turbo,
        };
        settings.validate()?;
        Ok(settings)
    }
}

#[derive(Debug, Default)]
pub struct KrlySettingsPages {
    next: Option<u8>,
    total: Option<u8>,
    content: Vec<u8>,
}

impl KrlySettingsPages {
    pub fn accept(&mut self, raw: &[u8]) -> Result<Option<KrlySettings>, String> {
        if raw.len() < 6 || usize::from(raw[0]) != raw.len() || raw[1] != KRLY_CMD_QUERY_SETTINGS || raw[2] != 2 {
            return Err("Not a KRLY settings page".into());
        }
        let pages = raw[3];
        let page = raw[4];
        let expected_ok = match self.next {
            None => page <= 1,
            Some(n) => page == n,
        };
        if pages > 64 || page > pages || !expected_ok || self.total.is_some_and(|t| t != pages) {
            return Err("KRLY settings pages arrived out of order".into());
        }
        self.total = Some(pages);
        self.next = Some(page.saturating_add(1));
        self.content.extend_from_slice(&raw[5..raw.len() - 1]);
        if self.content.len() > 4096 {
            return Err("KRLY settings buffer exceeded 4096 bytes".into());
        }
        if page == pages {
            KrlySettings::decode(&self.content).map(Some)
        } else {
            Ok(None)
        }
    }
}

#[derive(Debug, Default)]
pub struct KrlyMappingPages {
    next: Option<u8>,
    total: Option<u8>,
    content: Vec<u8>,
}

impl KrlyMappingPages {
    pub fn accept(&mut self, raw: &[u8]) -> Result<Option<BTreeMap<String, String>>, String> {
        if raw.len() < 5 || raw[1] != KRLY_CMD_QUERY_MAPPINGS {
            return Err("Not a KRLY mapping page".into());
        }
        let pages = raw[2];
        let page = raw[3];
        let expected_ok = match self.next {
            None => page <= 1,
            Some(n) => page == n,
        };
        if pages > 64 || page > pages || !expected_ok || self.total.is_some_and(|t| t != pages) {
            return Err("KRLY mapping pages arrived out of order".into());
        }
        self.total = Some(pages);
        self.next = Some(page.saturating_add(1));
        self.content.extend_from_slice(&raw[4..raw.len() - 1]);
        if self.content.len() > 1024 {
            return Err("KRLY mapping buffer exceeded 1024 bytes".into());
        }
        if page < pages {
            return Ok(None);
        }
        if self.content.is_empty() {
            return Err("Empty KRLY mapping reply".into());
        }
        let count = usize::from(self.content[0]);
        if count % 3 != 0 || self.content.len() < count + 1 {
            return Err("Truncated KRLY mapping list".into());
        }
        let mut map = BTreeMap::new();
        let mut i = 1usize;
        while i + 2 <= count {
            if self.content[i] == 0 {
                if let (Some(src), Some(dst)) = (
                    krly_key_name(self.content[i + 1]),
                    krly_key_name(self.content[i + 2]),
                ) {
                    map.insert(src.to_string(), dst.to_string());
                }
            }
            i += 3;
        }
        Ok(Some(map))
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum KrlyPaddleKind {
    Default,
    Disabled,
    Passthrough,
    Macro,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct KrlyPaddleMacroStep {
    pub hold_ms: u16,
    pub wait_ms: u16,
    pub key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct KrlyPaddleAssignment {
    pub paddle: String,
    pub kind: KrlyPaddleKind,
    pub target_key: Option<String>,
    pub repeat: bool,
    pub steps: Vec<KrlyPaddleMacroStep>,
}

#[derive(Debug, Default)]
pub struct KrlyMacroPages {
    next: Option<u8>,
    total: Option<u8>,
    content: Vec<u8>,
}

impl KrlyMacroPages {
    pub fn accept(&mut self, raw: &[u8]) -> Result<Option<BTreeMap<String, KrlyPaddleAssignment>>, String> {
        if raw.len() < 5 || raw[1] != KRLY_CMD_QUERY_MACROS {
            return Err("Not a KRLY macro page".into());
        }
        let pages = raw[2];
        let page = raw[3];
        let expected_ok = match self.next {
            None => page <= 1,
            Some(n) => page == n,
        };
        if pages > 64 || page > pages || !expected_ok || self.total.is_some_and(|t| t != pages) {
            return Err("KRLY macro pages arrived out of order".into());
        }
        self.total = Some(pages);
        self.next = Some(page.saturating_add(1));
        self.content.extend_from_slice(&raw[4..raw.len() - 1]);
        if self.content.len() > 4096 {
            return Err("KRLY macro buffer exceeded 4096 bytes".into());
        }
        if page == pages {
            Ok(Some(Self::decode_slots(&self.content)))
        } else {
            Ok(None)
        }
    }

    pub fn decode_slots(blob: &[u8]) -> BTreeMap<String, KrlyPaddleAssignment> {
        let mut result = BTreeMap::new();
        let mut offset = 0usize;
        while offset + 7 <= blob.len() {
            let trigger_code = blob[offset];
            let Some(trigger) = krly_key_name(trigger_code) else {
                offset += 1;
                continue;
            };
            if !is_krly_rear_paddle(trigger) {
                offset += 1;
                continue;
            }
            let repeat = blob[offset + 1] == 0;
            let step_count = usize::from(blob[offset + 6]);
            let mut cursor = offset + 7;
            if step_count == 0 {
                result.insert(
                    trigger.to_string(),
                    KrlyPaddleAssignment {
                        paddle: trigger.to_string(),
                        kind: KrlyPaddleKind::Disabled,
                        target_key: None,
                        repeat: false,
                        steps: Vec::new(),
                    },
                );
                offset = cursor;
                continue;
            }

            let mut steps = Vec::with_capacity(step_count);
            let mut parsed_all = true;
            for _ in 0..step_count {
                if cursor + 6 > blob.len() {
                    parsed_all = false;
                    break;
                }
                let hold_ms = u16::from_be_bytes([blob[cursor + 1], blob[cursor + 2]]);
                let wait_ms = u16::from_be_bytes([blob[cursor + 3], blob[cursor + 4]]);
                let count_or_key = blob[cursor + 5];
                cursor += 6;

                let mut step_key: Option<&str> = None;
                if count_or_key == 0 {
                    step_key = None;
                } else if usize::from(count_or_key) <= 8 && cursor + usize::from(count_or_key) <= blob.len() {
                    for k in 0..usize::from(count_or_key) {
                        if step_key.is_none() {
                            step_key = krly_key_name(blob[cursor + k]);
                        }
                    }
                    cursor += usize::from(count_or_key);
                } else {
                    step_key = krly_key_name(count_or_key);
                }

                if let Some(k) = step_key {
                    steps.push(KrlyPaddleMacroStep {
                        hold_ms,
                        wait_ms,
                        key: k.to_string(),
                    });
                }
            }
            if !parsed_all {
                break;
            }

            let assignment = if steps.is_empty() {
                KrlyPaddleAssignment {
                    paddle: trigger.to_string(),
                    kind: KrlyPaddleKind::Disabled,
                    target_key: None,
                    repeat: false,
                    steps: Vec::new(),
                }
            } else if steps.len() == 1 && steps[0].hold_ms == 0 && steps[0].wait_ms <= 1 {
                KrlyPaddleAssignment {
                    paddle: trigger.to_string(),
                    kind: KrlyPaddleKind::Passthrough,
                    target_key: Some(steps[0].key.clone()),
                    repeat: false,
                    steps: Vec::new(),
                }
            } else {
                KrlyPaddleAssignment {
                    paddle: trigger.to_string(),
                    kind: KrlyPaddleKind::Macro,
                    target_key: None,
                    repeat,
                    steps,
                }
            };
            result.insert(trigger.to_string(), assignment);
            offset = cursor;
        }
        result
    }
}

pub fn krly_motor_test_payload(left: u8, right: u8, channel: u8) -> [u8; 3] {
    [left.min(100), right.min(100), channel.min(2)]
}

pub fn krly_macro_step_payload(
    trigger: &str,
    repeat: bool,
    index: usize,
    hold_ms: u16,
    wait_ms: u16,
    key: &str,
) -> Result<Vec<u8>, String> {
    if !is_krly_rear_paddle(trigger) {
        return Err(format!("'{trigger}' is not a KRLY rear paddle slot"));
    }
    if index >= KRLY_MAX_MACRO_STEPS {
        return Err(format!("KRLY macro step index {index} exceeds {KRLY_MAX_MACRO_STEPS}"));
    }
    let trig_code = krly_key_code(trigger).ok_or_else(|| format!("Unknown paddle '{trigger}'"))?;
    let key_code = krly_key_code(key).ok_or_else(|| format!("Unsupported X10 key '{key}'"))?;
    let safe_hold = hold_ms.max(1);
    Ok(vec![
        trig_code,
        if repeat { 0x00 } else { 0x01 },
        index as u8,
        (safe_hold >> 8) as u8,
        (safe_hold & 0xFF) as u8,
        (wait_ms >> 8) as u8,
        (wait_ms & 0xFF) as u8,
        key_code,
    ])
}

pub fn krly_paddle_passthrough_payload(paddle: &str, target_key: &str) -> Result<Vec<u8>, String> {
    if !is_krly_rear_paddle(paddle) {
        return Err(format!("'{paddle}' is not a KRLY rear paddle slot"));
    }
    if is_krly_rear_paddle(target_key) {
        return Err("Rear paddle cannot map to another rear paddle".into());
    }
    let p_code = krly_key_code(paddle).ok_or_else(|| format!("Unknown paddle '{paddle}'"))?;
    let t_code = krly_key_code(target_key).ok_or_else(|| format!("Unknown key '{target_key}'"))?;
    Ok(vec![p_code, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, t_code])
}

pub fn krly_paddle_clear_payload(paddle: &str) -> Result<Vec<u8>, String> {
    if !is_krly_rear_paddle(paddle) {
        return Err(format!("'{paddle}' is not a KRLY rear paddle slot"));
    }
    let p_code = krly_key_code(paddle).ok_or_else(|| format!("Unknown paddle '{paddle}'"))?;
    Ok(vec![p_code, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00])
}

/// Ordered X10 KRLY upload sequence:
/// 0x01(10) -> 0x36 -> 0x3A (M1/M2 paddles/macros) -> 0x37 (turbo) -> 0x39 (triggers)
/// -> 0x3E (sticks) -> 0x3D (face remaps) -> 0x35 (motors) -> 0x34 -> 0x01(00).
pub fn build_krly_upload_plan(
    settings: &KrlySettings,
    face_mappings: &BTreeMap<String, String>,
    paddles: &[KrlyPaddleAssignment],
) -> Result<Vec<(u8, Vec<u8>)>, String> {
    settings.validate()?;
    let mut plan: Vec<(u8, Vec<u8>)> = vec![
        (KRLY_CMD_SET_MODE, vec![0x10]),
        (KRLY_CMD_BEGIN_UPLOAD, vec![0x00, 0x00]),
    ];

    for paddle in paddles {
        if !is_krly_rear_paddle(&paddle.paddle) {
            continue;
        }
        match paddle.kind {
            KrlyPaddleKind::Macro => {
                for (idx, step) in paddle.steps.iter().take(KRLY_MAX_MACRO_STEPS).enumerate() {
                    plan.push((
                        KRLY_CMD_MACRO_STEP,
                        krly_macro_step_payload(
                            &paddle.paddle,
                            paddle.repeat,
                            idx,
                            step.hold_ms,
                            step.wait_ms,
                            &step.key,
                        )?,
                    ));
                }
            }
            KrlyPaddleKind::Passthrough => {
                if let Some(ref target) = paddle.target_key {
                    plan.push((
                        KRLY_CMD_MACRO_STEP,
                        krly_paddle_passthrough_payload(&paddle.paddle, target)?,
                    ));
                }
            }
            KrlyPaddleKind::Disabled => {
                plan.push((KRLY_CMD_MACRO_STEP, krly_paddle_clear_payload(&paddle.paddle)?));
            }
            KrlyPaddleKind::Default => {}
        }
    }

    for t in &settings.turbo {
        if let Some(code) = krly_key_code(&t.key) {
            plan.push((
                KRLY_CMD_TURBO,
                vec![code, u8::from(t.automatic), t.rate.clamp(1, 20)],
            ));
        }
    }

    plan.push((
        KRLY_CMD_TRIGGERS,
        vec![
            settings.left_trigger.min,
            settings.left_trigger.max,
            settings.right_trigger.min,
            settings.right_trigger.max,
        ],
    ));

    plan.push((
        KRLY_CMD_STICKS,
        vec![
            settings.left_stick.min,
            settings.left_stick.max,
            u8::from(settings.left_stick.invert_x),
            u8::from(settings.left_stick.invert_y),
            settings.right_stick.min,
            settings.right_stick.max,
            u8::from(settings.right_stick.invert_x),
            u8::from(settings.right_stick.invert_y),
        ],
    ));

    for (src, dst) in face_mappings {
        if is_krly_rear_paddle(src) || is_krly_rear_paddle(dst) {
            continue;
        }
        if let (Some(sc), Some(dc)) = (krly_key_code(src), krly_key_code(dst)) {
            plan.push((KRLY_CMD_MAPPING, vec![sc, dc]));
        }
    }

    plan.push((KRLY_CMD_MOTORS, vec![settings.left_motor, settings.right_motor]));
    plan.push((KRLY_CMD_END_UPLOAD, Vec::new()));
    plan.push((KRLY_CMD_SET_MODE, vec![0x00]));
    Ok(plan)
}

/// Converts a generic StudioApplyPayload into a verified X10 KRLY settings/mappings/paddles profile.
pub fn studio_payload_to_krly_profile(
    payload: &StudioApplyPayload,
    eco_mode: bool,
) -> (KrlySettings, BTreeMap<String, String>, Vec<KrlyPaddleAssignment>) {
    let clamp_range = |min_v: u8, max_v: u8| -> KrlyRange {
        let min_c = min_v.min(90);
        let max_c = max_v.clamp(min_c + 1, 100);
        KrlyRange { min: min_c, max: max_c }
    };

    let lt = clamp_range(payload.left_trigger.inner_deadzone, payload.left_trigger.outer_full);
    let rt = clamp_range(payload.right_trigger.inner_deadzone, payload.right_trigger.outer_full);
    let ls_r = clamp_range(payload.left_stick.inner_deadzone, payload.left_stick.outer_full);
    let rs_r = clamp_range(payload.right_stick.inner_deadzone, payload.right_stick.outer_full);

    let scale_motor = |pct: u8| -> u8 {
        if eco_mode {
            0
        } else {
            ((u16::from(pct.min(100)) * u16::from(payload.master_intensity_pct.min(100))) / 100) as u8
        }
    };

    let mut turbo = Vec::new();
    for (btn, hz) in &payload.turbo_hz {
        if *hz > 0 {
            if let Some(norm) = normalize_krly_key_name(btn) {
                if !is_krly_rear_paddle(norm) {
                    turbo.push(KrlyTurboEntry {
                        key: norm.to_string(),
                        automatic: false,
                        rate: (*hz).clamp(1, 20),
                    });
                }
            }
        }
    }

    let settings = KrlySettings {
        left_trigger: lt,
        right_trigger: rt,
        left_stick: KrlyStick {
            min: ls_r.min,
            max: ls_r.max,
            invert_x: false,
            invert_y: false,
        },
        right_stick: KrlyStick {
            min: rs_r.min,
            max: rs_r.max,
            invert_x: false,
            invert_y: payload.invert_y,
        },
        left_motor: scale_motor(payload.left_grip_pct),
        right_motor: scale_motor(payload.right_grip_pct),
        turbo,
    };

    let mut face_mappings = BTreeMap::new();
    for (src, dst) in &payload.remaps {
        if let (Some(sn), Some(dn)) = (normalize_krly_key_name(src), normalize_krly_key_name(dst)) {
            if !is_krly_rear_paddle(sn) && !is_krly_rear_paddle(dn) && sn != dn {
                face_mappings.insert(sn.to_string(), dn.to_string());
            }
        }
    }

    let mut paddles = Vec::new();
    for slot in &payload.macros {
        let Some(norm_slot) = normalize_krly_key_name(&slot.slot_name) else {
            continue;
        };
        if !matches!(norm_slot, "M1" | "M2") {
            continue;
        }
        let mut steps: Vec<KrlyPaddleMacroStep> = Vec::new();
        for st in &slot.steps {
            if st.is_pause {
                if let Some(prev) = steps.last_mut() {
                    prev.wait_ms = prev.wait_ms.saturating_add(st.duration_ms).min(60_000);
                }
                continue;
            }
            let Some(first_key) = st.keys.first() else {
                continue;
            };
            let Some(key) = normalize_krly_key_name(first_key) else {
                continue;
            };
            if is_krly_rear_paddle(key) {
                continue;
            }
            steps.push(KrlyPaddleMacroStep {
                hold_ms: st.duration_ms.clamp(1, 60_000),
                wait_ms: 0,
                key: key.to_string(),
            });
            if steps.len() >= KRLY_MAX_MACRO_STEPS {
                break;
            }
        }

        if steps.is_empty() {
            paddles.push(KrlyPaddleAssignment {
                paddle: norm_slot.to_string(),
                kind: KrlyPaddleKind::Disabled,
                target_key: None,
                repeat: false,
                steps: Vec::new(),
            });
        } else {
            paddles.push(KrlyPaddleAssignment {
                paddle: norm_slot.to_string(),
                kind: KrlyPaddleKind::Macro,
                target_key: None,
                repeat: slot.trigger_mode != 0,
                steps,
            });
        }
    }

    (settings, face_mappings, paddles)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_and_reassembles_krly_frames_across_chunks() {
        let f1 = encode_krly_frame(KRLY_CMD_QUERY_BATTERY, &[], 0).unwrap();
        let f2 = encode_krly_frame(KRLY_CMD_QUERY_VERSION, &[0x01, 0x00], 1).unwrap();
        let mut wire = Vec::new();
        wire.extend_from_slice(&f1);
        wire.extend_from_slice(&f2);

        let mut reader = KrlyFrameReader::new();
        let mut parsed = Vec::new();
        for chunk in wire.chunks(2) {
            parsed.extend(reader.feed(chunk));
        }
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0], f1);
        assert_eq!(parsed[1], f2);
    }

    #[test]
    fn decodes_x10_battery_and_version_replies() {
        let bat_frame = [0x08, KRLY_CMD_QUERY_BATTERY, 0x03, 0x01, 0x04, 86, 0x00, 0x02];
        let bat = parse_krly_battery(&bat_frame).expect("valid 0x31 reply");
        assert_eq!(bat.percent, 86);
        assert!(bat.charging);
        assert!(!bat.low);

        let ver_frame = [
            18,
            KRLY_CMD_QUERY_VERSION,
            0x01,
            0x00,
            0x10,
            0x20,
            0x30,
            0x01,
            0x00,
            0x02,
            0x20,
            0x26,
            0x04,
            0x12,
            0xAA,
            0xBB,
            0xCC,
            0x05,
        ];
        let ver = parse_krly_version(&ver_frame).expect("valid 0x84 reply");
        assert_eq!(ver.project, "102030");
        assert_eq!(ver.firmware, "20260412");
        assert_eq!(ver.hardware, "AABBCC");
    }

    #[test]
    fn builds_ordered_krly_upload_plan_with_m1_macro_and_face_remap() {
        let settings = KrlySettings {
            left_trigger: KrlyRange { min: 5, max: 95 },
            right_trigger: KrlyRange { min: 5, max: 95 },
            left_stick: KrlyStick {
                min: 4,
                max: 100,
                invert_x: false,
                invert_y: false,
            },
            right_stick: KrlyStick {
                min: 4,
                max: 100,
                invert_x: false,
                invert_y: true,
            },
            left_motor: 70,
            right_motor: 60,
            turbo: vec![KrlyTurboEntry {
                key: "A".into(),
                automatic: false,
                rate: 12,
            }],
        };
        let mut face = BTreeMap::new();
        face.insert("A".into(), "B".into());
        let paddles = vec![KrlyPaddleAssignment {
            paddle: "M1".into(),
            kind: KrlyPaddleKind::Passthrough,
            target_key: Some("X".into()),
            repeat: false,
            steps: Vec::new(),
        }];

        let plan = build_krly_upload_plan(&settings, &face, &paddles).unwrap();
        assert_eq!(plan.first().unwrap().0, KRLY_CMD_SET_MODE);
        assert_eq!(plan.first().unwrap().1, vec![0x10]);
        assert_eq!(plan[1].0, KRLY_CMD_BEGIN_UPLOAD);
        assert!(plan.iter().any(|(c, _)| *c == KRLY_CMD_MACRO_STEP));
        assert!(plan.iter().any(|(c, _)| *c == KRLY_CMD_MAPPING));
        assert_eq!(plan[plan.len() - 2].0, KRLY_CMD_END_UPLOAD);
        assert_eq!(plan.last().unwrap(), &(KRLY_CMD_SET_MODE, vec![0x00]));
    }
}
