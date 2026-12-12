use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

use crate::discovery::Capabilities;
use crate::keylinker::{
    host_length, save_button_serial, validate_safe_write, Op, Packet, ProtocolError,
    FRAME_OVERHEAD, MAX_PACKET,
};

pub const CHANNEL_SIZE: usize = 7;
pub const STICK_MAX_PROGRESS: u8 = 100;
pub const TRIGGER_MAX_PROGRESS: u8 = 200;
pub const CURVE_AXIS_MAX: u8 = 255;

pub const FLAG_INVERT_X: u8 = 0x01;
pub const FLAG_INVERT_Y: u8 = 0x02;
pub const FLAG_SWAP: u8 = 0x04;

pub const CHANGEKEY_CHUNK_SIZE: usize = 15;
pub const CHANGEKEY_DEFAULT_SOURCES: [u8; 16] = [
    1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 15, 16, 11, 12, 93, 94,
];

pub const MACRO_CHUNK_SIZE: usize = 15;
pub const MAX_MACRO_CHUNKS: usize = 16;
pub const MAX_MACRO_PAYLOAD: usize = MAX_MACRO_CHUNKS * MACRO_CHUNK_SIZE;
pub const MACRO_STEP_SIZE: usize = 5;
pub const MAX_MACRO_ENTRIES: usize = (MAX_MACRO_PAYLOAD - 3) / MACRO_STEP_SIZE;
pub const ANALOG_IDLE_NIBBLE: u32 = 0b1000;
pub const MACRO_ANALOG_NEUTRAL: u32 = 0x88;
pub const MACRO_CLEAR: [u8; 1] = [0];

pub const X20_MACRO_KEYS: [u8; 18] = [
    18, 19, 13, 14, 15, 16, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 93, 94,
];

pub const SHUTDOWN_OFFSET: usize = 4;
pub const SHUTDOWN_WIDTH: usize = 4;
pub const SHUTDOWN_NEVER: [u8; 4] = [0xFF, 0xFF, 0xFF, 0xFF];
pub const TICKS_PER_MINUTE: u32 = 12_000;
pub const MAX_SHUTDOWN_MINUTES: u32 = 30;

pub const LIGHTING_ENTRY_SIZE: usize = 6;
pub const X20_PRO_LIGHTING_RECORD_LEN: usize = 24;
pub const KEYLINKER_ACK_OK: [u8; 3] = [0x02, 0xDF, 0xAA];

pub const X20_PRO_LIGHT_MODE_OFF: u8 = 0;
pub const X20_PRO_LIGHT_MODE_RAINBOW: u8 = 1;
pub const X20_PRO_LIGHT_MODE_SOLID: u8 = 2;
pub const X20_PRO_LIGHT_MODE_BREATHE: u8 = 3;
pub const X20_PRO_LIGHT_MODE_CYCLE: u8 = 4;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[repr(u8)]
pub enum Key {
    A = 1,
    B = 2,
    X = 3,
    Y = 4,
    LB = 5,
    RB = 6,
    LT = 7,
    RT = 8,
    SelectLegacy = 9,
    StartLegacy = 10,
    L3 = 11,
    R3 = 12,
    DpadDown = 13,
    DpadUp = 14,
    DpadRight = 15,
    DpadLeft = 16,
    Home = 17,
    LStickAnalog = 18,
    RStickAnalog = 19,
    Select = 93,
    Start = 94,
    Capture = 95,
    Turbo = 96,
    MLeft = 97,
    M2 = 104,
}

impl Key {
    pub fn from_code(code: u8) -> Option<Self> {
        match code {
            1 => Some(Self::A),
            2 => Some(Self::B),
            3 => Some(Self::X),
            4 => Some(Self::Y),
            5 => Some(Self::LB),
            6 => Some(Self::RB),
            7 => Some(Self::LT),
            8 => Some(Self::RT),
            9 => Some(Self::SelectLegacy),
            10 => Some(Self::StartLegacy),
            11 => Some(Self::L3),
            12 => Some(Self::R3),
            13 => Some(Self::DpadDown),
            14 => Some(Self::DpadUp),
            15 => Some(Self::DpadRight),
            16 => Some(Self::DpadLeft),
            17 => Some(Self::Home),
            18 => Some(Self::LStickAnalog),
            19 => Some(Self::RStickAnalog),
            93 => Some(Self::Select),
            94 => Some(Self::Start),
            95 => Some(Self::Capture),
            96 => Some(Self::Turbo),
            97 => Some(Self::MLeft),
            104 => Some(Self::M2),
            _ => None,
        }
    }

    pub fn from_ui_label(label: &str) -> Option<Self> {
        let normalized = label.trim().to_ascii_lowercase().replace(['-', ' '], "_");
        match normalized.as_str() {
            "a" => Some(Self::A),
            "b" => Some(Self::B),
            "x" => Some(Self::X),
            "y" => Some(Self::Y),
            "lb" | "l1" => Some(Self::LB),
            "rb" | "r1" => Some(Self::RB),
            "lt" | "l2" => Some(Self::LT),
            "rt" | "r2" => Some(Self::RT),
            "l3" | "ls" => Some(Self::L3),
            "r3" | "rs" => Some(Self::R3),
            "d_pad_up" | "dpad_up" | "d_up" | "up" => Some(Self::DpadUp),
            "d_pad_down" | "dpad_down" | "d_down" | "d_dn" | "down" => Some(Self::DpadDown),
            "d_pad_left" | "dpad_left" | "d_left" | "d_l" | "left" => Some(Self::DpadLeft),
            "d_pad_right" | "dpad_right" | "d_right" | "d_r" | "right" => Some(Self::DpadRight),
            "view" | "select" | "back" => Some(Self::Select),
            "menu" | "start" => Some(Self::Start),
            "home" | "guide" => Some(Self::Home),
            "capture" | "c" => Some(Self::Capture),
            "turbo" | "t" => Some(Self::Turbo),
            "ml" => Some(Self::MLeft),
            "m2" => Some(Self::M2),
            _ => None,
        }
    }

    pub fn ui_label(self) -> &'static str {
        match self {
            Self::A => "A",
            Self::B => "B",
            Self::X => "X",
            Self::Y => "Y",
            Self::LB => "LB",
            Self::RB => "RB",
            Self::LT => "LT",
            Self::RT => "RT",
            Self::SelectLegacy | Self::Select => "View",
            Self::StartLegacy | Self::Start => "Menu",
            Self::L3 => "L3",
            Self::R3 => "R3",
            Self::DpadDown => "D-pad Down",
            Self::DpadUp => "D-pad Up",
            Self::DpadRight => "D-pad Right",
            Self::DpadLeft => "D-pad Left",
            Self::Home => "Home",
            Self::LStickAnalog => "L Stick",
            Self::RStickAnalog => "R Stick",
            Self::Capture => "Capture",
            Self::Turbo => "Turbo",
            Self::MLeft => "ML",
            Self::M2 => "M2",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CurveChannel {
    pub inner_deadzone: u8,
    pub outer_raw: u8,
    pub p1x: u8,
    pub p1y: u8,
    pub p2x: u8,
    pub p2y: u8,
    pub flags: u8,
    pub max_progress: u8,
}

impl CurveChannel {
    pub fn from_ui_percent(
        inner_pct: u8,
        outer_full_pct: u8,
        p1x_pct: u8,
        p1y_pct: u8,
        p2x_pct: u8,
        p2y_pct: u8,
        invert_y: bool,
        swap_lr: bool,
        max_progress: u8,
    ) -> Self {
        let scale_prog = |pct: u8| -> u8 {
            ((u16::from(pct.min(100)) * u16::from(max_progress)) / 100) as u8
        };
        let scale_axis = |pct: u8| -> u8 {
            ((u16::from(pct.min(100)) * u16::from(CURVE_AXIS_MAX)) / 100) as u8
        };
        let inner = scale_prog(inner_pct);
        let outer_raw = scale_prog(100u8.saturating_sub(outer_full_pct.min(100)));
        let mut p1x = scale_axis(p1x_pct);
        let p1y = scale_axis(p1y_pct);
        let mut p2x = scale_axis(p2x_pct);
        let p2y = scale_axis(p2y_pct);
        if p1x > p2x {
            core::mem::swap(&mut p1x, &mut p2x);
        }
        let mut flags = 0u8;
        if invert_y {
            flags |= FLAG_INVERT_Y;
        }
        if swap_lr {
            flags |= FLAG_SWAP;
        }
        Self {
            inner_deadzone: inner.min(max_progress.saturating_sub(outer_raw).saturating_sub(1)),
            outer_raw,
            p1x,
            p1y,
            p2x,
            p2y,
            flags,
            max_progress,
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        let outer_deadzone = self.max_progress.saturating_sub(self.outer_raw);
        if self.inner_deadzone > self.max_progress {
            return Err(format!(
                "inner deadzone {} outside 0..={}",
                self.inner_deadzone, self.max_progress
            ));
        }
        if self.outer_raw > self.max_progress {
            return Err(format!(
                "outer raw {} outside 0..={}",
                self.outer_raw, self.max_progress
            ));
        }
        if self.inner_deadzone >= outer_deadzone {
            return Err(format!(
                "inner deadzone {} must be below outer deadzone {}",
                self.inner_deadzone, outer_deadzone
            ));
        }
        if self.p1x > self.p2x {
            return Err(format!(
                "curve point1.x {} must precede point2.x {}",
                self.p1x, self.p2x
            ));
        }
        Ok(())
    }

    pub fn to_bytes(&self) -> [u8; CHANNEL_SIZE] {
        [
            self.inner_deadzone,
            self.outer_raw,
            self.p1x,
            self.p1y,
            self.p2x,
            self.p2y,
            self.flags,
        ]
    }

    pub fn parse(raw: &[u8], max_progress: u8) -> Result<Self, String> {
        if raw.len() != CHANNEL_SIZE {
            return Err(format!(
                "curve channel must be {CHANNEL_SIZE} bytes, got {}",
                raw.len()
            ));
        }
        Ok(Self {
            inner_deadzone: raw[0],
            outer_raw: raw[1],
            p1x: raw[2],
            p1y: raw[3],
            p2x: raw[4],
            p2y: raw[5],
            flags: raw[6],
            max_progress,
        })
    }
}

pub fn encode_curves_payload(channels: &[CurveChannel]) -> Result<Vec<u8>, String> {
    let mut data = Vec::with_capacity(1 + channels.len() * CHANNEL_SIZE);
    let body_len = channels.len() * CHANNEL_SIZE;
    data.push(body_len as u8);
    for ch in channels {
        ch.validate()?;
        data.extend_from_slice(&ch.to_bytes());
    }
    if data.len() + FRAME_OVERHEAD > MAX_PACKET {
        return Err(format!(
            "curve payload {} bytes exceeds KeyLinker {}-byte frame cap",
            data.len(),
            MAX_PACKET - FRAME_OVERHEAD
        ));
    }
    Ok(data)
}

pub fn decode_curves_payload(payload_with_len: &[u8], max_progress: u8) -> Result<Vec<CurveChannel>, String> {
    if payload_with_len.is_empty() {
        return Err("empty curve payload".into());
    }
    let declared = payload_with_len[0] as usize;
    let body = &payload_with_len[1..];
    if body.len() < declared || declared % CHANNEL_SIZE != 0 {
        return Err(format!(
            "invalid curve payload: declared={declared}, actual={}",
            body.len()
        ));
    }
    body[..declared]
        .chunks_exact(CHANNEL_SIZE)
        .map(|chunk| CurveChannel::parse(chunk, max_progress))
        .collect()
}

pub fn build_stick_write(
    channels: &[CurveChannel],
    slot: u8,
    save_counter: u8,
    host_counter: u8,
    nonce: u8,
) -> Result<Vec<u8>, ProtocolError> {
    let payload = encode_curves_payload(channels).map_err(|_| ProtocolError::PacketTooLong(20))?;
    validate_safe_write(Op::WriteStick as u8, &payload)?;
    Packet::build(
        Op::WriteStick as u8,
        &payload,
        save_button_serial(slot, save_counter),
        Some(host_length(payload.len(), host_counter)),
        nonce,
    )
}

pub fn build_trigger_write(
    channels: &[CurveChannel],
    slot: u8,
    save_counter: u8,
    host_counter: u8,
    nonce: u8,
) -> Result<Vec<u8>, ProtocolError> {
    let payload = encode_curves_payload(channels).map_err(|_| ProtocolError::PacketTooLong(20))?;
    validate_safe_write(Op::WriteTrigger as u8, &payload)?;
    Packet::build(
        Op::WriteTrigger as u8,
        &payload,
        save_button_serial(slot, save_counter),
        Some(host_length(payload.len(), host_counter)),
        nonce,
    )
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MotorSettings {
    pub left_grip: u8,
    pub right_grip: u8,
    pub left_trigger: u8,
    pub right_trigger: u8,
    pub shutdown_minutes: Option<u32>,
}

impl MotorSettings {
    pub fn from_percents(
        left_grip_pct: u8,
        right_grip_pct: u8,
        left_trigger_pct: u8,
        right_trigger_pct: u8,
        master_pct: u8,
        shutdown_minutes: Option<u32>,
    ) -> Self {
        let scale = |v: u8| -> u8 {
            let scaled = (u32::from(v.min(100)) * u32::from(master_pct.min(100)) * 255) / 10_000;
            scaled.min(255) as u8
        };
        Self {
            left_grip: scale(left_grip_pct),
            right_grip: scale(right_grip_pct),
            left_trigger: scale(left_trigger_pct),
            right_trigger: scale(right_trigger_pct),
            shutdown_minutes: shutdown_minutes.map(|m| m.clamp(1, MAX_SHUTDOWN_MINUTES)),
        }
    }
}

pub fn encode_motor_payload(motor: &MotorSettings) -> Vec<u8> {
    let mut out = Vec::with_capacity(9);
    out.push(8); // length prefix matching Q9 in HostActivity
    out.push(motor.left_grip);
    out.push(motor.right_grip);
    out.push(motor.left_trigger);
    out.push(motor.right_trigger);
    match motor.shutdown_minutes {
        None => out.extend_from_slice(&SHUTDOWN_NEVER),
        Some(mins) => {
            let clamped = mins.clamp(1, MAX_SHUTDOWN_MINUTES);
            let ticks = clamped * TICKS_PER_MINUTE;
            out.extend_from_slice(&ticks.to_le_bytes());
        }
    }
    out
}

pub fn decode_motor_payload(payload_with_len: &[u8]) -> Result<MotorSettings, String> {
    if payload_with_len.len() < 5 {
        return Err("motor payload too short".into());
    }
    let body = &payload_with_len[1..];
    if body.len() < 4 {
        return Err("motor record needs at least 4 motor bytes".into());
    }
    let shutdown_minutes = if body.len() >= SHUTDOWN_OFFSET + SHUTDOWN_WIDTH {
        let raw: [u8; 4] = body[SHUTDOWN_OFFSET..SHUTDOWN_OFFSET + SHUTDOWN_WIDTH]
            .try_into()
            .unwrap();
        if raw == SHUTDOWN_NEVER {
            None
        } else {
            Some(u32::from_le_bytes(raw) / TICKS_PER_MINUTE)
        }
    } else {
        None
    };
    Ok(MotorSettings {
        left_grip: body[0],
        right_grip: body[1],
        left_trigger: body[2],
        right_trigger: body[3],
        shutdown_minutes,
    })
}

pub fn build_motor_write(
    motor: &MotorSettings,
    save_counter: u8,
    host_counter: u8,
    nonce: u8,
) -> Result<Vec<u8>, ProtocolError> {
    let payload = encode_motor_payload(motor);
    validate_safe_write(Op::WriteMotor as u8, &payload)?;
    Packet::build(
        Op::WriteMotor as u8,
        &payload,
        save_button_serial(0, save_counter),
        Some(host_length(payload.len(), host_counter)),
        nonce,
    )
}

pub fn decode_rle_key_list(data: &[u8]) -> Result<Vec<u8>, String> {
    if data.is_empty() {
        return Ok(Vec::new());
    }
    let expected = data[0] as usize;
    let mut keys: Vec<u8> = Vec::with_capacity(expected);
    for &byte in &data[1..] {
        if keys.len() >= expected {
            break;
        }
        if byte & 0x80 != 0 {
            let run = (byte & 0x7F) as usize;
            let last = *keys
                .last()
                .ok_or_else(|| "run-length marker with no preceding literal".to_string())?;
            for step in 1..run {
                keys.push(last.wrapping_add(step as u8));
            }
        } else {
            keys.push(byte);
        }
    }
    if keys.len() != expected {
        return Err(format!(
            "key list declared {expected} keys, decoded {}",
            keys.len()
        ));
    }
    Ok(keys)
}

pub fn encode_changekey_payload(sources: &[u8], targets: &[u8]) -> Result<Vec<u8>, String> {
    if sources.len() != targets.len() {
        return Err("sources and targets length mismatch".into());
    }
    let mut out = Vec::with_capacity(1 + sources.len());
    out.push(sources.len() as u8);
    for (&src, &tgt) in sources.iter().zip(targets.iter()) {
        out.push(if src == tgt { 0 } else { tgt });
    }
    Ok(out)
}

pub fn decode_changekey_payload(
    sources: &[u8],
    payload_with_len: &[u8],
) -> Result<BTreeMap<u8, u8>, String> {
    if payload_with_len.is_empty() {
        return Ok(BTreeMap::new());
    }
    let declared = payload_with_len[0] as usize;
    let body = &payload_with_len[1..];
    if declared == 0 {
        return Ok(BTreeMap::new());
    }
    if body.len() < sources.len() {
        return Err(format!(
            "changekey payload has {} targets for {} sources",
            body.len(),
            sources.len()
        ));
    }
    let mut map = BTreeMap::new();
    for (idx, &src) in sources.iter().enumerate() {
        let tgt = body[idx];
        if tgt != 0 && tgt != src {
            map.insert(src, tgt);
        }
    }
    Ok(map)
}

pub fn build_changekey_writes(
    sources: &[u8],
    remaps: &BTreeMap<u8, u8>,
    start_save_counter: u8,
    start_host_counter: u8,
    nonce: u8,
) -> Result<Vec<Vec<u8>>, ProtocolError> {
    let targets: Vec<u8> = sources
        .iter()
        .map(|src| remaps.get(src).copied().unwrap_or(*src))
        .collect();
    let payload = encode_changekey_payload(sources, &targets)
        .map_err(|_| ProtocolError::PacketTooLong(CHANGEKEY_CHUNK_SIZE))?;
    validate_safe_write(Op::WriteChangeKey as u8, &payload)?;

    let mut out = Vec::new();
    for (chunk_idx, chunk) in payload.chunks(CHANGEKEY_CHUNK_SIZE).enumerate() {
        let save_c = start_save_counter.wrapping_add(chunk_idx as u8);
        let host_c = if start_host_counter == 0 {
            (chunk_idx as u8).wrapping_add(1)
        } else {
            start_host_counter.wrapping_add(chunk_idx as u8)
        };
        out.push(Packet::build(
            Op::WriteChangeKey as u8,
            chunk,
            save_button_serial(chunk_idx as u8, save_c),
            Some(host_length(chunk.len(), host_c)),
            nonce,
        )?);
    }
    Ok(out)
}

/// Maps UI RGB mode labels to hardware-verified X20 Pro (firmware 1.44) native lighting modes.
pub fn lighting_mode_byte_x20_pro(mode_label: &str) -> u8 {
    let lower = mode_label.trim().to_ascii_lowercase();
    if lower == "off" || lower.contains("disabled") {
        X20_PRO_LIGHT_MODE_OFF
    } else if lower.contains("rainbow") || lower.contains("prism") || lower.contains("wave") {
        X20_PRO_LIGHT_MODE_RAINBOW
    } else if lower.contains("breath") || lower.contains("pulse") {
        X20_PRO_LIGHT_MODE_BREATHE
    } else if lower.contains("cycle") || lower.contains("spectrum") {
        X20_PRO_LIGHT_MODE_CYCLE
    } else {
        X20_PRO_LIGHT_MODE_SOLID
    }
}

/// Patches a 24-byte X20 Pro baseline lighting record in place while preserving bytes 3 and 7..24.
/// Matches Voltgeist `LightingRecord.WithFrame` byte-for-byte.
pub fn apply_lighting_to_24byte_record(
    baseline: &[u8],
    hex_color: &str,
    mode_label: &str,
    brightness_pct: u8,
) -> Result<[u8; X20_PRO_LIGHTING_RECORD_LEN], String> {
    if baseline.len() != X20_PRO_LIGHTING_RECORD_LEN {
        return Err(format!(
            "Expected {X20_PRO_LIGHTING_RECORD_LEN}-byte lighting baseline, got {}",
            baseline.len()
        ));
    }
    let mut out = [0u8; X20_PRO_LIGHTING_RECORD_LEN];
    out.copy_from_slice(baseline);

    let cleaned = hex_color.trim().trim_start_matches('#');
    let (r, g, b) = if cleaned.len() == 6 {
        (
            u8::from_str_radix(&cleaned[0..2], 16).unwrap_or(0x3D),
            u8::from_str_radix(&cleaned[2..4], 16).unwrap_or(0x8B),
            u8::from_str_radix(&cleaned[4..6], 16).unwrap_or(0xFF),
        )
    } else {
        (0x3D, 0x8B, 0xFF)
    };
    let brightness_byte = ((u16::from(brightness_pct.min(100)) * 255 + 50) / 100) as u8;
    let mode_byte = lighting_mode_byte_x20_pro(mode_label);

    out[0] = r;
    out[1] = g;
    out[2] = b;
    out[4] = 0; // Reset single-color CLR selector when applying RGB triplet
    out[5] = brightness_byte;
    out[6] = mode_byte;
    Ok(out)
}

/// Patches an on-pad 15-byte stick or trigger curve record while preserving unknown upper flag bits.
/// Matches Voltgeist `ControllerRecords.BuildCurves` byte-for-byte.
pub fn patch_curves_record(
    baseline: &[u8],
    first: &CurveChannel,
    second: &CurveChannel,
) -> Result<[u8; 15], String> {
    if baseline.len() != 15 || baseline[0] != 14 {
        return Err(format!(
            "Expected 15-byte curve record starting with 14, got len={}",
            baseline.len()
        ));
    }
    let mut out = [0u8; 15];
    out.copy_from_slice(baseline);
    for (idx, ch) in [first, second].iter().enumerate() {
        let at = 1 + idx * CHANNEL_SIZE;
        let enc = ch.to_bytes();
        out[at..at + 6].copy_from_slice(&enc[0..6]);
        // Preserve unknown upper 5 flag bits from controller record
        out[at + 6] = (out[at + 6] & !0x07) | (enc[6] & 0x07);
    }
    Ok(out)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MaskLayout {
    pub digital_bits: BTreeMap<u8, u8>,
    pub analog_shifts: BTreeMap<u8, u8>,
}

impl MaskLayout {
    pub fn from_key_list(keys: &[u8]) -> Self {
        let mut digital_bits = BTreeMap::new();
        let mut analog_shifts = BTreeMap::new();
        let mut pos = 0u8;
        for &code in keys {
            if code == Key::LStickAnalog as u8 || code == Key::RStickAnalog as u8 {
                analog_shifts.insert(code, pos);
                pos += 4;
            } else {
                if Key::from_code(code).is_some() {
                    digital_bits.insert(code, pos);
                }
                pos += 1;
            }
        }
        Self {
            digital_bits,
            analog_shifts,
        }
    }

    pub fn neutral_mask(&self) -> u32 {
        let mut mask = 0u32;
        for &shift in self.analog_shifts.values() {
            mask |= ANALOG_IDLE_NIBBLE << shift;
        }
        mask
    }

    pub fn mask_for_keys(&self, keys: &[Key]) -> u32 {
        let mut mask = self.neutral_mask();
        for &k in keys {
            if let Some(&bit) = self.digital_bits.get(&(k as u8)) {
                mask |= 1u32 << bit;
            }
        }
        mask
    }

    pub fn keys_for_mask(&self, mask: u32) -> Vec<Key> {
        let mut out = Vec::new();
        for (&code, &bit) in &self.digital_bits {
            if (mask & (1u32 << bit)) != 0 {
                if let Some(key) = Key::from_code(code) {
                    out.push(key);
                }
            }
        }
        out
    }

    pub fn decode_stick_labels(&self, mask: u32) -> Vec<String> {
        const DIRS: [&str; 8] = ["Up", "Up-Right", "Right", "Down-Right", "Down", "Down-Left", "Left", "Up-Left"];
        let mut out = Vec::new();
        for (&code, &shift) in &self.analog_shifts {
            let nibble = (mask >> shift) & 0x0F;
            if nibble < 8 {
                let prefix = if code == Key::LStickAnalog as u8 { "LS" } else { "RS" };
                out.push(format!("{prefix} {}", DIRS[nibble as usize]));
            }
        }
        out
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MacroWireStep {
    pub mask: u32,
    pub duration_ms: u16,
}

impl MacroWireStep {
    pub fn released(duration_ms: u16) -> Self {
        Self {
            mask: MACRO_ANALOG_NEUTRAL,
            duration_ms: duration_ms.max(5),
        }
    }

    pub fn to_bytes(&self) -> Result<[u8; MACRO_STEP_SIZE], String> {
        if self.duration_ms % 5 != 0 {
            return Err("macro duration must be a multiple of 5 ms".into());
        }
        let ticks = self.duration_ms / 5;
        if self.mask >= (1 << 24) {
            return Err("macro mask must fit in 24 bits".into());
        }
        Ok([
            (self.mask & 0xFF) as u8,
            ((self.mask >> 8) & 0xFF) as u8,
            ((self.mask >> 16) & 0xFF) as u8,
            (ticks & 0xFF) as u8,
            ((ticks >> 8) & 0xFF) as u8,
        ])
    }

    pub fn parse(raw: &[u8]) -> Result<Self, String> {
        if raw.len() != MACRO_STEP_SIZE {
            return Err(format!("macro step must be {MACRO_STEP_SIZE} bytes"));
        }
        let mask = u32::from(raw[0]) | (u32::from(raw[1]) << 8) | (u32::from(raw[2]) << 16);
        let ticks = u16::from(raw[3]) | (u16::from(raw[4]) << 8);
        Ok(Self {
            mask,
            duration_ms: ticks.saturating_mul(5),
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MacroProgram {
    pub steps: Vec<MacroWireStep>,
    pub loop_interval_ms: u16,
    pub trigger: u8,
}

pub fn encode_macro_payload(program: &MacroProgram) -> Result<Vec<u8>, String> {
    if program.steps.is_empty() {
        return Ok(MACRO_CLEAR.to_vec());
    }
    if program.loop_interval_ms % 5 != 0 {
        return Err("macro loop interval must be a multiple of 5 ms".into());
    }
    let loop_ticks = program.loop_interval_ms / 5;
    if usize::from(loop_ticks) >= (1 << 12) {
        return Err("macro loop interval exceeds 12-bit tick cap".into());
    }
    if program.steps.len() > MAX_MACRO_ENTRIES {
        return Err(format!(
            "macro has {} steps, max allowed is {MAX_MACRO_ENTRIES}",
            program.steps.len()
        ));
    }
    let mut out = Vec::with_capacity(3 + program.steps.len() * MACRO_STEP_SIZE);
    out.push((program.steps.len() * MACRO_STEP_SIZE + 2) as u8);
    out.push((loop_ticks & 0xFF) as u8);
    out.push((((program.trigger & 1) << 7) | ((loop_ticks >> 8) as u8 & 0x0F)) as u8);
    for step in &program.steps {
        out.extend_from_slice(&step.to_bytes()?);
    }
    Ok(out)
}

pub fn decode_macro_payload(payload_with_len: &[u8]) -> Result<Option<MacroProgram>, String> {
    decode_macro_host_record(payload_with_len, false)
}

/// Decodes a reassembled KeyLinker macro record (0xB5).
/// When `count_entries` is true (after querying 0xB0 [0, 6] MacroLimits), byte 0 holds the entry count.
/// When `count_entries` is false, byte 0 holds `steps.len() * 5 + 2` (wire write format).
pub fn decode_macro_host_record(
    payload_with_len: &[u8],
    count_entries: bool,
) -> Result<Option<MacroProgram>, String> {
    if payload_with_len.is_empty() || payload_with_len[0] == 0 {
        return Ok(None);
    }
    if payload_with_len.len() < 3 {
        return Err("macro payload too short".into());
    }
    let declared = payload_with_len[0] as usize;
    let loop_ticks = u16::from(payload_with_len[1])
        | (u16::from(payload_with_len[2] & 0x0F) << 8);
    let trigger = (payload_with_len[2] >> 7) & 1;
    let step_bytes = if count_entries {
        declared.saturating_mul(MACRO_STEP_SIZE)
    } else {
        declared.saturating_sub(2)
    };
    let mut steps = Vec::new();
    let mut offset = 3usize;
    while offset + MACRO_STEP_SIZE <= payload_with_len.len()
        && steps.len() * MACRO_STEP_SIZE < step_bytes
    {
        steps.push(MacroWireStep::parse(
            &payload_with_len[offset..offset + MACRO_STEP_SIZE],
        )?);
        offset += MACRO_STEP_SIZE;
    }
    Ok(Some(MacroProgram {
        steps,
        loop_interval_ms: loop_ticks.saturating_mul(5),
        trigger,
    }))
}

pub fn build_macro_writes(
    program: &MacroProgram,
    slot: u8,
    start_counter: u8,
    nonce: u8,
) -> Result<Vec<Vec<u8>>, ProtocolError> {
    if slot > 7 {
        return Err(ProtocolError::InvalidMacroSlot(slot));
    }
    let payload = encode_macro_payload(program)
        .map_err(|_| ProtocolError::PacketTooLong(MAX_MACRO_PAYLOAD))?;
    validate_safe_write(Op::WriteMacro as u8, &payload)?;
    let mut out = Vec::new();
    for (chunk_idx, chunk) in payload.chunks(MACRO_CHUNK_SIZE).enumerate() {
        out.push(Packet::build_macro_write(
            chunk,
            slot,
            chunk_idx as u8,
            start_counter.wrapping_add(chunk_idx as u8),
            nonce,
        )?);
    }
    Ok(out)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LightingEntry {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub data4: u8,
    pub data5: u8,
    pub light: u8,
}

impl LightingEntry {
    pub fn from_hex(hex: &str, mode_code: u8, speed: u8, brightness: u8) -> Self {
        let cleaned = hex.trim().trim_start_matches('#');
        let parse_byte = |range: core::ops::Range<usize>, fallback: u8| -> u8 {
            cleaned
                .get(range)
                .and_then(|s| u8::from_str_radix(s, 16).ok())
                .unwrap_or(fallback)
        };
        Self {
            r: parse_byte(0..2, 0x3D),
            g: parse_byte(2..4, 0x8B),
            b: parse_byte(4..6, 0xFF),
            data4: mode_code,
            data5: speed.min(100),
            light: brightness.min(100),
        }
    }

    pub fn to_bytes(&self) -> [u8; LIGHTING_ENTRY_SIZE] {
        [
            self.r,
            self.g,
            self.b,
            self.data4,
            self.data5,
            self.light,
        ]
    }
}

pub fn encode_lighting_payload(entries: &[LightingEntry]) -> Vec<u8> {
    let mut out = Vec::with_capacity(1 + entries.len() * LIGHTING_ENTRY_SIZE);
    out.push((entries.len() * LIGHTING_ENTRY_SIZE) as u8);
    for entry in entries {
        out.extend_from_slice(&entry.to_bytes());
    }
    out
}

pub fn decode_lighting_payload(payload_with_len: &[u8]) -> Result<Vec<LightingEntry>, String> {
    if payload_with_len.is_empty() {
        return Ok(Vec::new());
    }
    let declared = payload_with_len[0] as usize;
    let body = &payload_with_len[1..];
    if body.len() < declared || declared % LIGHTING_ENTRY_SIZE != 0 {
        return Err("invalid lighting payload".into());
    }
    Ok(body[..declared]
        .chunks_exact(LIGHTING_ENTRY_SIZE)
        .map(|g| LightingEntry {
            r: g[0],
            g: g[1],
            b: g[2],
            data4: g[3],
            data5: g[4],
            light: g[5],
        })
        .collect())
}

pub fn build_lighting_write(
    entries: &[LightingEntry],
    save_counter: u8,
    host_counter: u8,
    nonce: u8,
) -> Result<Vec<u8>, ProtocolError> {
    let payload = encode_lighting_payload(entries);
    if payload.len() + FRAME_OVERHEAD > MAX_PACKET {
        return Err(ProtocolError::PacketTooLong(payload.len()));
    }
    validate_safe_write(Op::WriteLighting as u8, &payload)?;
    Packet::build(
        Op::WriteLighting as u8,
        &payload,
        save_button_serial(0, save_counter),
        Some(host_length(payload.len(), host_counter)),
        nonce,
    )
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TurboRecord {
    pub rate_hz: u8,
    pub key_mask: u32,
}

pub fn build_turbo_write(
    turbo: &TurboRecord,
    save_counter: u8,
    host_counter: u8,
    nonce: u8,
) -> Result<Vec<u8>, ProtocolError> {
    let payload = [
        5u8,
        turbo.rate_hz,
        (turbo.key_mask & 0xFF) as u8,
        ((turbo.key_mask >> 8) & 0xFF) as u8,
        ((turbo.key_mask >> 16) & 0xFF) as u8,
        0u8,
    ];
    validate_safe_write(Op::WriteTurbo as u8, &payload)?;
    Packet::build(
        Op::WriteTurbo as u8,
        &payload,
        save_button_serial(0, save_counter),
        Some(host_length(payload.len(), host_counter)),
        nonce,
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudioCurveInput {
    pub inner_deadzone: u8,
    pub outer_full: u8,
    pub p1x: u8,
    pub p1y: u8,
    pub p2x: u8,
    pub p2y: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudioMacroStepInput {
    pub keys: Vec<String>,
    pub duration_ms: u16,
    pub is_pause: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudioMacroSlotInput {
    pub slot_name: String,
    pub loop_interval_ms: u16,
    pub trigger_mode: u8,
    pub steps: Vec<StudioMacroStepInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StudioApplyPayload {
    pub remaps: BTreeMap<String, String>,
    pub turbo_hz: BTreeMap<String, u8>,
    pub left_stick: StudioCurveInput,
    pub right_stick: StudioCurveInput,
    pub left_trigger: StudioCurveInput,
    pub right_trigger: StudioCurveInput,
    pub invert_y: bool,
    pub swap_sticks: bool,
    pub left_grip_pct: u8,
    pub right_grip_pct: u8,
    pub left_trigger_pct: u8,
    pub right_trigger_pct: u8,
    pub master_intensity_pct: u8,
    pub rgb_color_hex: String,
    pub rgb_mode: String,
    pub rgb_brightness: u8,
    pub rgb_speed: u8,
    pub macros: Vec<StudioMacroSlotInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompiledPacket {
    pub section: String,
    pub opcode_hex: String,
    pub scrambled_hex: String,
    pub crc_valid: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApplyConfigReport {
    pub slot_index: u8,
    pub packet_count: usize,
    pub packets: Vec<CompiledPacket>,
    pub backup_snapshot_id: Option<String>,
    pub skipped_eco_sections: Vec<String>,
    pub write_unlocked: bool,
    pub ota_writes_blocked: bool,
    pub summary: String,
}

fn push_compiled(
    out: &mut Vec<CompiledPacket>,
    section: &str,
    opcode: Op,
    scrambled: Vec<u8>,
) -> Result<(), ProtocolError> {
    let parsed = Packet::parse(&scrambled, true)?;
    out.push(CompiledPacket {
        section: section.to_string(),
        opcode_hex: format!("0x{:02X}", opcode as u8),
        scrambled_hex: scrambled.iter().map(|b| format!("{b:02x}")).collect(),
        crc_valid: parsed.crc_valid(),
    });
    Ok(())
}

pub fn compile_studio_packets(
    slot_index: u8,
    payload: &StudioApplyPayload,
    caps: &Capabilities,
    eco_mode: bool,
    generic_write_unlocked: bool,
    backup_snapshot_id: Option<String>,
) -> Result<ApplyConfigReport, ProtocolError> {
    let mut packets = Vec::new();
    let mut skipped_eco = Vec::new();
    let mut save_counter = 1u8;
    let mut host_counter = 8u8;
    let nonce = 0x42u8;

    let next_host = |hc: &mut u8| -> u8 {
        if *hc == 0 {
            *hc = 8;
        }
        *hc -= 1;
        *hc
    };

    if caps.changekey != 0 {
        let mut remap_codes = BTreeMap::new();
        for (src_label, tgt_label) in &payload.remaps {
            if let (Some(src), Some(tgt)) =
                (Key::from_ui_label(src_label), Key::from_ui_label(tgt_label))
            {
                remap_codes.insert(src as u8, tgt as u8);
            }
        }
        let writes = build_changekey_writes(
            &CHANGEKEY_DEFAULT_SOURCES,
            &remap_codes,
            save_counter,
            next_host(&mut host_counter),
            nonce,
        )?;
        save_counter = save_counter.wrapping_add(writes.len() as u8);
        for pkt in writes {
            push_compiled(&mut packets, "Buttons", Op::WriteChangeKey, pkt)?;
        }
    }

    if caps.turbo != 0 {
        let mut turbo_mask = 0u32;
        let mut max_rate = 0u8;
        for (idx, &code) in CHANGEKEY_DEFAULT_SOURCES.iter().enumerate() {
            if let Some(key) = Key::from_code(code) {
                let rate = payload.turbo_hz.get(key.ui_label()).copied().unwrap_or(0);
                if rate > 0 {
                    turbo_mask |= 1u32 << idx;
                    max_rate = max_rate.max(rate);
                }
            }
        }
        let turbo_pkt = build_turbo_write(
            &TurboRecord {
                rate_hz: max_rate,
                key_mask: turbo_mask,
            },
            save_counter,
            next_host(&mut host_counter),
            nonce,
        )?;
        save_counter = save_counter.wrapping_add(1);
        push_compiled(&mut packets, "Turbo", Op::WriteTurbo, turbo_pkt)?;
    }

    if caps.sticks != 0 {
        let ls = CurveChannel::from_ui_percent(
            payload.left_stick.inner_deadzone,
            payload.left_stick.outer_full,
            payload.left_stick.p1x,
            payload.left_stick.p1y,
            payload.left_stick.p2x,
            payload.left_stick.p2y,
            payload.invert_y,
            payload.swap_sticks,
            STICK_MAX_PROGRESS,
        );
        let rs = CurveChannel::from_ui_percent(
            payload.right_stick.inner_deadzone,
            payload.right_stick.outer_full,
            payload.right_stick.p1x,
            payload.right_stick.p1y,
            payload.right_stick.p2x,
            payload.right_stick.p2y,
            payload.invert_y,
            payload.swap_sticks,
            STICK_MAX_PROGRESS,
        );
        let stick_pkt = build_stick_write(
            &[ls, rs],
            0,
            save_counter,
            next_host(&mut host_counter),
            nonce,
        )?;
        save_counter = save_counter.wrapping_add(1);
        push_compiled(&mut packets, "Stick Curves", Op::WriteStick, stick_pkt)?;
    }

    if caps.triggers != 0 {
        let lt = CurveChannel::from_ui_percent(
            payload.left_trigger.inner_deadzone,
            payload.left_trigger.outer_full,
            payload.left_trigger.p1x,
            payload.left_trigger.p1y,
            payload.left_trigger.p2x,
            payload.left_trigger.p2y,
            false,
            false,
            TRIGGER_MAX_PROGRESS,
        );
        let rt = CurveChannel::from_ui_percent(
            payload.right_trigger.inner_deadzone,
            payload.right_trigger.outer_full,
            payload.right_trigger.p1x,
            payload.right_trigger.p1y,
            payload.right_trigger.p2x,
            payload.right_trigger.p2y,
            false,
            false,
            TRIGGER_MAX_PROGRESS,
        );
        let trig_pkt = build_trigger_write(
            &[lt, rt],
            0,
            save_counter,
            next_host(&mut host_counter),
            nonce,
        )?;
        save_counter = save_counter.wrapping_add(1);
        push_compiled(&mut packets, "Trigger Curves", Op::WriteTrigger, trig_pkt)?;
    }

    if caps.motors != 0 {
        if eco_mode {
            skipped_eco.push("Vibration (Eco Saver active)".into());
        } else {
            let motor = MotorSettings::from_percents(
                payload.left_grip_pct,
                payload.right_grip_pct,
                payload.left_trigger_pct,
                payload.right_trigger_pct,
                payload.master_intensity_pct,
                Some(10),
            );
            let motor_pkt = build_motor_write(&motor, save_counter, next_host(&mut host_counter), nonce)?;
            save_counter = save_counter.wrapping_add(1);
            push_compiled(&mut packets, "Vibration", Op::WriteMotor, motor_pkt)?;
        }
    }

    if caps.lighting != 0 {
        if eco_mode {
            skipped_eco.push("RGB Lighting (Eco Saver active)".into());
        } else {
            let mode_code = match payload.rgb_mode.as_str() {
                "Prism Wave" => 1,
                "Breathing" => 2,
                "Static Solid" => 3,
                "Trigger Reactive" => 4,
                _ => 0,
            };
            let entry = LightingEntry::from_hex(
                &payload.rgb_color_hex,
                mode_code,
                payload.rgb_speed,
                payload.rgb_brightness,
            );
            let light_pkt = build_lighting_write(
                &[entry],
                save_counter,
                next_host(&mut host_counter),
                nonce,
            )?;
            save_counter = save_counter.wrapping_add(1);
            push_compiled(&mut packets, "RGB Lighting", Op::WriteLighting, light_pkt)?;
        }
    }

    if caps.macros != 0 {
        let layout = MaskLayout::from_key_list(&X20_MACRO_KEYS);
        for (slot_idx, slot_in) in payload.macros.iter().take(6).enumerate() {
            if caps.macros & (1 << slot_idx) == 0 || slot_in.steps.is_empty() {
                continue;
            }
            let wire_steps: Vec<MacroWireStep> = slot_in
                .steps
                .iter()
                .take(MAX_MACRO_ENTRIES)
                .map(|st| {
                    let snapped = ((st.duration_ms.max(5) + 2) / 5) * 5;
                    if st.is_pause {
                        MacroWireStep::released(snapped)
                    } else {
                        let parsed_keys: Vec<Key> = st
                            .keys
                            .iter()
                            .filter_map(|label| Key::from_ui_label(label))
                            .collect();
                        MacroWireStep {
                            mask: layout.mask_for_keys(&parsed_keys),
                            duration_ms: snapped,
                        }
                    }
                })
                .collect();
            let program = MacroProgram {
                steps: wire_steps,
                loop_interval_ms: ((slot_in.loop_interval_ms + 2) / 5) * 5,
                trigger: slot_in.trigger_mode & 1,
            };
            let writes = build_macro_writes(&program, slot_idx as u8, save_counter, nonce)?;
            save_counter = save_counter.wrapping_add(writes.len() as u8);
            for pkt in writes {
                push_compiled(&mut packets, &format!("Macro {}", slot_in.slot_name), Op::WriteMacro, pkt)?;
            }
        }
    }

    let packet_count = packets.len();
    let summary = format!(
        "Compiled {packet_count} KeyLinker packets (CRC-8 0xEB verified{})",
        if skipped_eco.is_empty() {
            String::new()
        } else {
            format!(", {} skipped by Eco Saver", skipped_eco.len())
        }
    );

    Ok(ApplyConfigReport {
        slot_index,
        packet_count,
        packets,
        backup_snapshot_id,
        skipped_eco_sections: skipped_eco,
        write_unlocked: generic_write_unlocked,
        ota_writes_blocked: true,
        summary,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn curve_channel_round_trips_and_validates_deadzones() {
        let ch = CurveChannel::from_ui_percent(5, 95, 22, 42, 56, 82, true, false, STICK_MAX_PROGRESS);
        let payload = encode_curves_payload(&[ch.clone(), ch.clone()]).expect("encode curves");
        assert_eq!(payload.len(), 15); // fits 20-byte MTU with 5-byte frame overhead
        let decoded = decode_curves_payload(&payload, STICK_MAX_PROGRESS).expect("decode curves");
        assert_eq!(decoded.len(), 2);
        assert_eq!(decoded[0], ch);
    }

    #[test]
    fn motor_payload_encodes_and_decodes_shutdown_ticks() {
        let m = MotorSettings::from_percents(60, 60, 28, 28, 100, Some(10));
        let payload = encode_motor_payload(&m);
        let decoded = decode_motor_payload(&payload).expect("decode motor");
        assert_eq!(decoded, m);

        let never = MotorSettings::from_percents(40, 40, 0, 0, 100, None);
        let decoded_never = decode_motor_payload(&encode_motor_payload(&never)).expect("decode never");
        assert_eq!(decoded_never.shutdown_minutes, None);
    }

    #[test]
    fn macro_step_preserves_analog_idle_nibble_and_chunks() {
        let layout = MaskLayout::from_key_list(&X20_MACRO_KEYS);
        let neutral_step = MacroWireStep::released(25);
        assert_eq!(neutral_step.mask, MACRO_ANALOG_NEUTRAL);

        let press_step = MacroWireStep {
            mask: layout.mask_for_keys(&[Key::B, Key::RT]),
            duration_ms: 80,
        };
        let prog = MacroProgram {
            steps: vec![press_step.clone(), neutral_step.clone(), press_step, neutral_step],
            loop_interval_ms: 40,
            trigger: 1,
        };
        let encoded = encode_macro_payload(&prog).expect("encode macro");
        let decoded = decode_macro_payload(&encoded).expect("decode macro").expect("some");
        assert_eq!(decoded.steps.len(), 4);
        assert_eq!(decoded.loop_interval_ms, 40);
        assert_eq!(decoded.trigger, 1);

        let pkts = build_macro_writes(&prog, 0, 1, 0x33).expect("chunked macro writes");
        assert_eq!(pkts.len(), 2); // 23 bytes splits into 15 + 8 bytes
        for raw in pkts {
            let p = Packet::parse(&raw, true).expect("parse chunk");
            assert_eq!(p.opcode, Op::WriteMacro as u8);
            assert!(p.crc_valid());
        }
    }

    #[test]
    fn changekey_rle_decodes_and_builds_chunked_writes() {
        let sample_rle = [6u8, 1, 0x84, 13, 0x82]; // 1,2,3,4 and 13,14
        let keys = decode_rle_key_list(&sample_rle).expect("decode RLE");
        assert_eq!(keys, vec![1, 2, 3, 4, 13, 14]);

        let mut remaps = BTreeMap::new();
        remaps.insert(Key::A as u8, Key::B as u8);
        let writes = build_changekey_writes(&CHANGEKEY_DEFAULT_SOURCES, &remaps, 1, 8, 0x21)
            .expect("changekey writes");
        assert_eq!(writes.len(), 2); // 17 bytes splits into 15 + 2
        assert!(Packet::parse(&writes[0], true).unwrap().crc_valid());
    }

    #[test]
    fn lighting_round_trips_into_valid_write_packet() {
        let entry = LightingEntry::from_hex("#3D8BFF", 1, 55, 80);
        let raw = build_lighting_write(&[entry.clone()], 1, 7, 0x42).expect("lighting pkt");
        let pkt = Packet::parse(&raw, true).expect("parse lighting");
        assert_eq!(pkt.opcode, Op::WriteLighting as u8);
        let decoded = decode_lighting_payload(&pkt.payload).expect("decode lighting");
        assert_eq!(decoded, vec![entry]);
    }

    #[test]
    fn studio_compiler_enforces_eco_mode_and_ota_safety() {
        let caps = Capabilities::full_featured_x20_pro();
        let mut remaps = BTreeMap::new();
        remaps.insert("A".into(), "B".into());
        let mut turbo_hz = BTreeMap::new();
        turbo_hz.insert("A".into(), 10);

        let payload = StudioApplyPayload {
            remaps,
            turbo_hz,
            left_stick: StudioCurveInput { inner_deadzone: 0, outer_full: 100, p1x: 33, p1y: 33, p2x: 67, p2y: 67 },
            right_stick: StudioCurveInput { inner_deadzone: 0, outer_full: 100, p1x: 33, p1y: 33, p2x: 67, p2y: 67 },
            left_trigger: StudioCurveInput { inner_deadzone: 0, outer_full: 100, p1x: 33, p1y: 33, p2x: 67, p2y: 67 },
            right_trigger: StudioCurveInput { inner_deadzone: 0, outer_full: 100, p1x: 33, p1y: 33, p2x: 67, p2y: 67 },
            invert_y: false,
            swap_sticks: false,
            left_grip_pct: 60,
            right_grip_pct: 60,
            left_trigger_pct: 28,
            right_trigger_pct: 28,
            master_intensity_pct: 75,
            rgb_color_hex: "#3D8BFF".into(),
            rgb_mode: "Prism Wave".into(),
            rgb_brightness: 80,
            rgb_speed: 55,
            macros: vec![StudioMacroSlotInput {
                slot_name: "M1".into(),
                loop_interval_ms: 0,
                trigger_mode: 0,
                steps: vec![StudioMacroStepInput {
                    keys: vec!["B".into()],
                    duration_ms: 80,
                    is_pause: false,
                }],
            }],
        };

        let eco_report = compile_studio_packets(1, &payload, &caps, true, false, Some("snap-1".into()))
            .expect("compile eco");
        assert!(eco_report.ota_writes_blocked);
        assert_eq!(eco_report.skipped_eco_sections.len(), 2);
        assert!(eco_report.packets.iter().all(|p| p.crc_valid && p.opcode_hex != "0x1D"));

        let full_report = compile_studio_packets(1, &payload, &caps, false, true, Some("snap-2".into()))
            .expect("compile full");
        assert!(full_report.skipped_eco_sections.is_empty());
        assert_eq!(full_report.packet_count, eco_report.packet_count + 2);
    }

    #[test]
    fn macro_host_record_decodes_entry_count_and_keys_for_mask() {
        let layout = MaskLayout::from_key_list(&X20_MACRO_KEYS);
        let mask_ab = layout.mask_for_keys(&[Key::A, Key::RT]);
        let step1 = MacroWireStep { mask: mask_ab, duration_ms: 85 }.to_bytes().unwrap();
        let step2 = MacroWireStep::released(40).to_bytes().unwrap();

        // Entry-count format returned by 0xB5 after querying 0xB0 [0, 6]
        let mut raw = vec![2u8, 10u8, 0x80u8]; // 2 entries, 50ms loop interval, trigger=1
        raw.extend_from_slice(&step1);
        raw.extend_from_slice(&step2);

        let prog = decode_macro_host_record(&raw, true)
            .expect("decode")
            .expect("non-empty macro");
        assert_eq!(prog.steps.len(), 2);
        assert_eq!(prog.loop_interval_ms, 50);
        assert_eq!(prog.trigger, 1);

        let decoded_keys = layout.keys_for_mask(prog.steps[0].mask);
        assert!(decoded_keys.contains(&Key::A));
        assert!(decoded_keys.contains(&Key::RT));
        assert!(layout.keys_for_mask(prog.steps[1].mask).is_empty());
    }
}
