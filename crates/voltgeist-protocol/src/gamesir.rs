//! Verified GameSir `VID 0x3537` vendor HID configuration protocol (`0x0F` out / `0x10` in / `0x12` state).
//!
//! Protocol structure, register maps, 635-byte Bank `0x20` lighting codec, and 680-byte Banks `1..=5`
//! profile codec verified against MIT-licensed open-source reverse-engineering projects:
//! `iitzrohan/ucon`, `broroeror/gamesir-linux-tools` (Deadband), and `pedrosegato/gamesir-reverse-engineering`.

use serde::{Deserialize, Serialize};

use crate::models::ControllerModelId;

/// Official GameSir USB Vendor ID (`0x3537` / `VID_3537`).
pub const GAMESIR_VID: u16 = 0x3537;

/// Vendor HID usage page carrying the `0x0F` / `0x10` / `0x12` configuration channel.
pub const GAMESIR_CONFIG_USAGE_PAGE: u16 = 0xFFF0;

pub const GAMESIR_OUTPUT_REPORT_ID: u8 = 0x0F;
pub const GAMESIR_RESPONSE_REPORT_ID: u8 = 0x10;
pub const GAMESIR_STATE_REPORT_ID: u8 = 0x12;

pub const GAMESIR_HID_REPORT_LEN: usize = 64;
pub const GAMESIR_CHUNK_SIZE: usize = 58;
pub const GAMESIR_GAME_PROFILE_SIZE: usize = 680;
pub const GAMESIR_G7_PRO_8K_PROFILE_SIZE: usize = 0x0430;
pub const GAMESIR_TARANTULA_8K_PROFILE_SIZE: usize = 0x0780;
pub const GAMESIR_LIGHT_PROFILE_SIZE: usize = 635;

/// Returns the hardware profile bank byte length needed to decode a specific GameSir model.
pub fn gamesir_model_profile_size(model: ControllerModelId) -> usize {
    match model {
        ControllerModelId::GamesirG7Pro8k => GAMESIR_G7_PRO_8K_PROFILE_SIZE,
        ControllerModelId::GamesirTarantulaPro8k => GAMESIR_TARANTULA_8K_PROFILE_SIZE,
        _ => GAMESIR_GAME_PROFILE_SIZE,
    }
}

pub mod gamesir_bank {
    pub const P1: u8 = 1;
    pub const P2: u8 = 2;
    pub const P3: u8 = 3;
    pub const P4: u8 = 4;
    pub const SHIFT: u8 = 5;
    pub const LIGHT: u8 = 32; // 0x20
}

pub mod gamesir_cmd {
    pub const WRITE_PROFILE: u8 = 0x03;
    pub const READ_PROFILE: u8 = 0x04;
    pub const READ_PROFILE_ACK: u8 = 0x05;
    pub const ACK: u8 = 0x06;
    pub const SWITCH_PROFILE: u8 = 0x07;
    pub const READ_FW_VERSION: u8 = 0x09;
    pub const READ_FW_VERSION_ACK: u8 = 0x0A;
    pub const READ_CURRENT_PROFILE: u8 = 0x0B;
    pub const READ_CURRENT_PROFILE_ACK: u8 = 0x0C;
    pub const LIGHT_STATUS: u8 = 0x0D;
    pub const READ_RGB_ACK: u8 = 0x0E;
    pub const PROFILE_CHANGED: u8 = 0x0F;
    pub const MACRO_RECORD: u8 = 0x16;
    pub const VIBRATE: u8 = 0x20;
    pub const HEARTBEAT: u8 = 0xF2;
    pub const CALIBRATION: u8 = 0xFD;
}

const VIBRATE_MAGIC: [u8; 2] = [0x66, 0x55];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum GameSirTransportKind {
    UsbWired,
    Dongle24G,
    XboxGip,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GameSirDeviceDescriptor {
    pub vid: u16,
    pub pid: u16,
    pub model_id: ControllerModelId,
    pub name: String,
    pub transport: GameSirTransportKind,
    pub max_polling_hz: u16,
    pub is_idle_dongle: bool,
}

/// Maps verified GameSir `VID_3537` Product IDs to Voltgeist native models.
pub fn gamesir_device_from_vid_pid(vid: u16, pid: u16) -> Option<GameSirDeviceDescriptor> {
    if vid != GAMESIR_VID {
        return None;
    }
    let (model_id, name, transport, max_polling_hz, is_idle_dongle) = match pid {
        // Cyclone 2 (verified: 1053 wired FW3, 101D wired FW1, 100B dongle connected, 102A wireless, 0575 idle/extras)
        0x1053 | 0x101D => (
            ControllerModelId::GamesirCyclone2,
            "GameSir Cyclone 2",
            GameSirTransportKind::UsbWired,
            1000,
            false,
        ),
        0x100B | 0x102A | 0x100C => (
            ControllerModelId::GamesirCyclone2,
            "GameSir Cyclone 2",
            GameSirTransportKind::Dongle24G,
            1000,
            false,
        ),
        0x0575 => (
            ControllerModelId::GamesirCyclone2,
            "GameSir Cyclone 2 (2.4 GHz Dongle)",
            GameSirTransportKind::Dongle24G,
            1000,
            true,
        ),
        // G7 Pro 8K PC (verified: Nioh 10C7/10C8, Aimlabs 10C5/10C6, Royal2 1032/1033,
        // Championship 10B7/10B9, Plain Black 1034/1035/10B8, Plain White 0913/0914)
        0x10C5 | 0x10C7 | 0x1032 | 0x10B7 | 0x1034 | 0x0913 | 0x10B8 => (
            ControllerModelId::GamesirG7Pro8k,
            "GameSir G7 Pro 8K",
            GameSirTransportKind::UsbWired,
            8000,
            false,
        ),
        0x10C6 | 0x10C8 | 0x1033 | 0x10B9 | 0x1035 | 0x0914 => (
            ControllerModelId::GamesirG7Pro8k,
            "GameSir G7 Pro 8K",
            GameSirTransportKind::Dongle24G,
            8000,
            false,
        ),
        // G7 Pro (verified: 109B/109C Shadow Ember, 10BA/10BB Amazon, 1003/1004 White, 105D/105E ZZZ, 106A/106B, 1022 GIP, 100A)
        0x109B | 0x10BA | 0x1003 | 0x105D | 0x106A | 0x10A7 | 0x100A => (
            ControllerModelId::GamesirG7Pro,
            "GameSir G7 Pro",
            GameSirTransportKind::UsbWired,
            1000,
            false,
        ),
        0x109C | 0x10BB | 0x1004 | 0x105E | 0x106B | 0x10A8 => (
            ControllerModelId::GamesirG7Pro,
            "GameSir G7 Pro",
            GameSirTransportKind::Dongle24G,
            1000,
            false,
        ),
        0x1022 => (
            ControllerModelId::GamesirG7Pro,
            "GameSir G7 Pro (GIP)",
            GameSirTransportKind::XboxGip,
            1000,
            false,
        ),
        // Tarantula Pro 8K (verified: 103D PC/XBOX config mode, 103C non-PC mode)
        0x103D | 0x103C | 0x10B5 => (
            ControllerModelId::GamesirTarantulaPro8k,
            "GameSir Tarantula Pro 8K",
            GameSirTransportKind::UsbWired,
            8000,
            false,
        ),
        0x10B6 => (
            ControllerModelId::GamesirTarantulaPro8k,
            "GameSir Tarantula Pro 8K",
            GameSirTransportKind::Dongle24G,
            8000,
            false,
        ),
        // G7 SE (verified: 1010 descriptor 6.30, 1069/10A0 firmware 6.64)
        0x1010 | 0x1069 | 0x10A0 | 0x1005 | 0x1006 => (
            ControllerModelId::GamesirG7Se,
            "GameSir G7 SE",
            GameSirTransportKind::XboxGip,
            1000,
            false,
        ),
        _ => return None,
    };

    Some(GameSirDeviceDescriptor {
        vid,
        pid,
        model_id,
        name: name.to_string(),
        transport,
        max_polling_hz,
        is_idle_dongle,
    })
}

pub type GameSirPacket = [u8; GAMESIR_HID_REPORT_LEN];

pub fn build_gamesir_packet(command: u8, args: &[u8]) -> GameSirPacket {
    let mut out = [0u8; GAMESIR_HID_REPORT_LEN];
    out[0] = GAMESIR_OUTPUT_REPORT_ID;
    out[1] = command;
    let copy_len = args.len().min(GAMESIR_HID_REPORT_LEN - 2);
    out[2..2 + copy_len].copy_from_slice(&args[..copy_len]);
    out
}

pub fn gamesir_heartbeat_packet(test_mode: bool) -> GameSirPacket {
    build_gamesir_packet(gamesir_cmd::HEARTBEAT, &[u8::from(test_mode)])
}

pub fn gamesir_read_fw_packet() -> GameSirPacket {
    build_gamesir_packet(gamesir_cmd::READ_FW_VERSION, &[])
}

pub fn gamesir_read_current_profile_packet() -> GameSirPacket {
    build_gamesir_packet(gamesir_cmd::READ_CURRENT_PROFILE, &[])
}

pub fn gamesir_switch_profile_packet(profile_num: u8) -> GameSirPacket {
    build_gamesir_packet(gamesir_cmd::SWITCH_PROFILE, &[profile_num.clamp(1, 4)])
}

pub fn gamesir_read_profile_packets(bank: u8, profile_size: usize) -> Vec<GameSirPacket> {
    let mut packets = Vec::new();
    let mut offset = 0usize;
    while offset < profile_size {
        let size = GAMESIR_CHUNK_SIZE.min(profile_size - offset);
        packets.push(build_gamesir_packet(
            gamesir_cmd::READ_PROFILE,
            &[
                bank,
                (offset >> 8) as u8,
                (offset & 0xFF) as u8,
                size as u8,
            ],
        ));
        offset += size;
    }
    packets
}

pub fn gamesir_write_profile_packets(
    bank: u8,
    offset: usize,
    data: &[u8],
) -> Vec<GameSirPacket> {
    let mut packets = Vec::new();
    let mut idx = 0usize;
    while idx < data.len() {
        let size = GAMESIR_CHUNK_SIZE.min(data.len() - idx);
        let cur_off = offset + idx;
        let mut args = Vec::with_capacity(4 + size);
        args.push(bank);
        args.push((cur_off >> 8) as u8);
        args.push((cur_off & 0xFF) as u8);
        args.push(size as u8);
        args.extend_from_slice(&data[idx..idx + size]);
        packets.push(build_gamesir_packet(gamesir_cmd::WRITE_PROFILE, &args));
        idx += size;
    }
    packets
}

pub fn gamesir_light_status_packet(playing: bool, frame_index: u8) -> GameSirPacket {
    build_gamesir_packet(gamesir_cmd::LIGHT_STATUS, &[u8::from(playing), frame_index])
}

pub fn gamesir_vibrate_packet(left: u8, right: u8) -> GameSirPacket {
    build_gamesir_packet(
        gamesir_cmd::VIBRATE,
        &[VIBRATE_MAGIC[0], VIBRATE_MAGIC[1], left, right],
    )
}

pub fn gamesir_calibration_packet(state: u8) -> GameSirPacket {
    build_gamesir_packet(gamesir_cmd::CALIBRATION, &[state])
}

pub fn gamesir_macro_record_packet(target: u8, state: u8) -> GameSirPacket {
    build_gamesir_packet(gamesir_cmd::MACRO_RECORD, &[target, state])
}

pub fn gamesir_diff_range(before: &[u8], after: &[u8]) -> Option<(usize, usize)> {
    let len = before.len().min(after.len());
    let start = (0..len).find(|&i| before[i] != after[i])?;
    let end = (start..len).rev().find(|&i| before[i] != after[i])?;
    Some((start, end))
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirFwVersion {
    pub controller: String,
    pub dongle: String,
}

fn decode_utf16le_version(bytes: &[u8]) -> String {
    let mut digits = String::new();
    for pair in bytes.chunks_exact(2) {
        let ch = u16::from_le_bytes([pair[0], pair[1]]);
        if let Some(c) = char::from_u32(u32::from(ch)) {
            if c.is_ascii_alphanumeric() {
                digits.push(c);
            }
        }
    }
    let trimmed = digits.strip_prefix('0').unwrap_or(&digits);
    if trimmed.is_empty() {
        return String::new();
    }
    trimmed
        .chars()
        .map(|c| c.to_string())
        .collect::<Vec<_>>()
        .join(".")
}

pub fn parse_gamesir_fw_version(raw: &[u8]) -> GameSirFwVersion {
    let controller = if raw.len() >= 10 {
        decode_utf16le_version(&raw[2..10])
    } else {
        String::new()
    };
    let dongle = if raw.len() >= 18 {
        decode_utf16le_version(&raw[10..18])
    } else {
        String::new()
    };
    GameSirFwVersion { controller, dongle }
}

pub fn gamesir_keycode_from_label(label: &str) -> u8 {
    match label.trim().to_ascii_uppercase().as_str() {
        "" | "DEFAULT" => 0,
        "DISABLED" | "NONE" => 255,
        "UP" | "D-PAD UP" | "DPAD_UP" | "D-UP" => 1,
        "DOWN" | "D-PAD DOWN" | "DPAD_DOWN" | "D-DOWN" => 2,
        "LEFT" | "D-PAD LEFT" | "DPAD_LEFT" | "D-LEFT" => 3,
        "RIGHT" | "D-PAD RIGHT" | "DPAD_RIGHT" | "D-RIGHT" => 4,
        "LB" | "L1" => 5,
        "RB" | "R1" => 6,
        "LS" | "L3" => 7,
        "RS" | "R3" => 8,
        "A" => 9,
        "B" => 10,
        "X" => 11,
        "Y" => 12,
        "HOME" | "GUIDE" => 13,
        "VIEW" | "BACK" | "SELECT" => 14,
        "MENU" | "START" => 15,
        "CAPTURE" | "SHARE" => 16,
        "L4" => 17,
        "R4" => 18,
        "LT" | "L2" => 19,
        "RT" | "R2" => 20,
        "LS UP" | "L-STICK UP" => 21,
        "LS DOWN" | "L-STICK DOWN" => 22,
        "LS LEFT" | "L-STICK LEFT" => 23,
        "LS RIGHT" | "L-STICK RIGHT" => 24,
        "RS UP" | "R-STICK UP" => 25,
        "RS DOWN" | "R-STICK DOWN" => 26,
        "RS LEFT" | "R-STICK LEFT" => 27,
        "RS RIGHT" | "R-STICK RIGHT" => 28,
        "MUTE" => 230,
        "SHIFT" | "SHIFT LAYER" => 231,
        "MOUSE LEFT" => 200,
        "MOUSE MIDDLE" => 201,
        "MOUSE RIGHT" => 202,
        "SCROLL UP" => 205,
        "SCROLL DOWN" => 206,
        _ => 0,
    }
}

// ---------------------------------------------------------------------------
// 635-byte Bank 0x20 Lighting & Power Profile Codec
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirRgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl GameSirRgb {
    pub const BLACK: Self = Self { r: 0, g: 0, b: 0 };
    pub const fn new(r: u8, g: u8, b: u8) -> Self {
        Self { r, g, b }
    }
    pub fn from_hex(s: &str) -> Self {
        let h = s.trim().trim_start_matches('#');
        if h.len() == 6 {
            let r = u8::from_str_radix(&h[0..2], 16).unwrap_or(0);
            let g = u8::from_str_radix(&h[2..4], 16).unwrap_or(0);
            let b = u8::from_str_radix(&h[4..6], 16).unwrap_or(0);
            return Self { r, g, b };
        }
        Self::new(56, 189, 248)
    }
    pub fn to_hex(self) -> String {
        format!("#{:02X}{:02X}{:02X}", self.r, self.g, self.b)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirLightFrame {
    pub lower_left: GameSirRgb,
    pub lower_right: GameSirRgb,
    pub upper_left: GameSirRgb,
    pub home: GameSirRgb,
    pub upper_right: GameSirRgb,
}

impl GameSirLightFrame {
    pub const fn solid(c: GameSirRgb) -> Self {
        Self {
            lower_left: c,
            lower_right: c,
            upper_left: c,
            home: c,
            upper_right: c,
        }
    }
    fn wire_zones(&self) -> [GameSirRgb; 5] {
        [
            self.lower_left,
            self.lower_right,
            self.upper_left,
            self.home,
            self.upper_right,
        ]
    }
    fn from_wire_zones(z: [GameSirRgb; 5]) -> Self {
        Self {
            lower_left: z[0],
            lower_right: z[1],
            upper_left: z[2],
            home: z[3],
            upper_right: z[4],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirLightAnimation {
    pub keyframe_count: u8,
    pub effect_count: u8,
    pub speed: u8,
    pub brightness: u8,
    pub frames: [GameSirLightFrame; 8],
}

impl Default for GameSirLightAnimation {
    fn default() -> Self {
        Self {
            keyframe_count: 1,
            effect_count: 5,
            speed: 10,
            brightness: 100,
            frames: [GameSirLightFrame::default(); 8],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirLightProfile {
    pub active_animation: u8,
    pub animations: [GameSirLightAnimation; 5],
    pub audio_reactive: bool,
    pub user_effect_index: u8,
    pub profile_led: GameSirRgb,
    pub raise_to_wake: bool,
    pub standby_minutes: u8,
    pub reserved: [u8; 7],
}

pub fn gamesir_light_preset(name: &str, color_hex: &str, brightness: u8, speed: u8) -> GameSirLightAnimation {
    let hx = |s: &str| GameSirRgb::from_hex(s);
    let mk = |home: &str, ul: &str, ll: &str, lr: &str, ur: &str| GameSirLightFrame {
        home: hx(home),
        upper_left: hx(ul),
        lower_left: hx(ll),
        lower_right: hx(lr),
        upper_right: hx(ur),
    };
    let (def_speed, src): (u8, Vec<GameSirLightFrame>) = match name.trim().to_ascii_lowercase().as_str() {
        "flow" => (
            17,
            vec![
                mk("#FF0000", "#0000FF", "#00FF00", "#FFFF00", "#FF0000"),
                mk("#FF8000", "#FF0000", "#0000FF", "#00FF80", "#FFFF00"),
                mk("#FFFF00", "#FF80FF", "#800080", "#0000FF", "#00FF00"),
                mk("#14FF01", "#808000", "#FF0000", "#FF0000", "#0000FF"),
                mk("#000FFF", "#008000", "#FF0000", "#808000", "#FF0080"),
            ],
        ),
        "rainbow" | "cycle" => (
            10,
            ["#FF0000", "#FFA500", "#FFFF00", "#00FF00", "#00FFFF", "#0000FF", "#FF00FF", "#FF0000"]
                .into_iter()
                .map(|c| GameSirLightFrame::solid(hx(c)))
                .collect(),
        ),
        "pulse" | "breathe" => {
            let c = hx(color_hex);
            (
                6,
                vec![
                    GameSirLightFrame::solid(c),
                    GameSirLightFrame::solid(GameSirRgb::BLACK),
                ],
            )
        }
        "standoff" => (
            10,
            vec![mk("#FFFFFF", "#00B3FF", "#0040FF", "#FF0500", "#FF0500")],
        ),
        "alarm" => (
            18,
            ["#FF0000", "#000000", "#FF0000", "#000000", "#000000", "#000000"]
                .into_iter()
                .map(|c| GameSirLightFrame::solid(hx(c)))
                .collect(),
        ),
        "off" => (10, vec![GameSirLightFrame::solid(GameSirRgb::BLACK)]),
        _ => (10, vec![GameSirLightFrame::solid(hx(color_hex))]),
    };

    let mut frames = [GameSirLightFrame::default(); 8];
    for (i, f) in src.iter().enumerate().take(8) {
        frames[i] = *f;
    }
    GameSirLightAnimation {
        keyframe_count: src.len().clamp(1, 8) as u8,
        effect_count: 5,
        speed: if speed == 0 { def_speed } else { speed.min(20) },
        brightness: brightness.min(100),
        frames,
    }
}

impl Default for GameSirLightProfile {
    fn default() -> Self {
        Self {
            active_animation: 0,
            animations: [
                gamesir_light_preset("flow", "#38BDF8", 100, 17),
                gamesir_light_preset("pulse", "#EF4444", 100, 6),
                gamesir_light_preset("standoff", "#FFFFFF", 100, 10),
                gamesir_light_preset("rainbow", "#38BDF8", 100, 10),
                gamesir_light_preset("pulse", "#34D399", 100, 2),
            ],
            audio_reactive: false,
            user_effect_index: 0,
            profile_led: GameSirRgb::BLACK,
            raise_to_wake: false,
            standby_minutes: 10,
            reserved: [1, 0, 0, 0, 0, 0, 0],
        }
    }
}

pub fn decode_gamesir_light_profile(bytes: &[u8]) -> Result<GameSirLightProfile, String> {
    if bytes.len() != GAMESIR_LIGHT_PROFILE_SIZE {
        return Err(format!(
            "GameSir light profile must be {} bytes, got {}",
            GAMESIR_LIGHT_PROFILE_SIZE,
            bytes.len()
        ));
    }
    let rgb_at = |o: usize| GameSirRgb::new(bytes[o], bytes[o + 1], bytes[o + 2]);
    let animations = std::array::from_fn(|a| {
        let base = 1 + a * 124;
        let frames = std::array::from_fn(|f| {
            let fb = base + 4 + f * 15;
            GameSirLightFrame::from_wire_zones([
                rgb_at(fb),
                rgb_at(fb + 3),
                rgb_at(fb + 6),
                rgb_at(fb + 9),
                rgb_at(fb + 12),
            ])
        });
        GameSirLightAnimation {
            keyframe_count: bytes[base].clamp(1, 8),
            effect_count: bytes[base + 1],
            speed: 20u8.saturating_sub(bytes[base + 2].min(20)),
            brightness: bytes[base + 3].min(100),
            frames,
        }
    });
    let trailer = 621;
    let mut reserved = [0u8; 7];
    reserved.copy_from_slice(&bytes[trailer + 7..trailer + 14]);
    Ok(GameSirLightProfile {
        active_animation: bytes[0].min(3),
        animations,
        audio_reactive: (bytes[trailer] & 1) == 1,
        user_effect_index: bytes[trailer + 1],
        profile_led: rgb_at(trailer + 2),
        raise_to_wake: (bytes[trailer + 5] & 1) == 1,
        standby_minutes: bytes[trailer + 6],
        reserved,
    })
}

pub fn encode_gamesir_light_profile(p: &GameSirLightProfile) -> [u8; GAMESIR_LIGHT_PROFILE_SIZE] {
    let mut out = [0u8; GAMESIR_LIGHT_PROFILE_SIZE];
    let put_rgb = |buf: &mut [u8], o: usize, c: GameSirRgb| {
        buf[o] = c.r;
        buf[o + 1] = c.g;
        buf[o + 2] = c.b;
    };
    out[0] = p.active_animation.min(3);
    for (a_idx, anim) in p.animations.iter().enumerate() {
        let base = 1 + a_idx * 124;
        out[base] = anim.keyframe_count.clamp(1, 8);
        out[base + 1] = if anim.effect_count == 0 { 5 } else { anim.effect_count };
        out[base + 2] = 20u8.saturating_sub(anim.speed.min(20));
        out[base + 3] = anim.brightness.min(100);
        for (f_idx, fr) in anim.frames.iter().enumerate() {
            let fb = base + 4 + f_idx * 15;
            for (z_idx, c) in fr.wire_zones().into_iter().enumerate() {
                put_rgb(&mut out, fb + z_idx * 3, c);
            }
        }
    }
    let trailer = 621;
    out[trailer] = u8::from(p.audio_reactive);
    out[trailer + 1] = p.user_effect_index;
    put_rgb(&mut out, trailer + 2, p.profile_led);
    out[trailer + 5] = u8::from(p.raise_to_wake);
    out[trailer + 6] = p.standby_minutes;
    out[trailer + 7..trailer + 14].copy_from_slice(&p.reserved);
    out
}

// ---------------------------------------------------------------------------
// 680-byte Banks 1..=5 Game Profile Codec
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirKeyMapping {
    pub turbo_enabled: bool,
    pub turbo_speed: u8,
    pub map_enabled: bool,
    pub map_to: [u8; 3],
    pub toggle: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirMacroStep {
    pub key: u8,
    pub hold_ms: u16,
    pub delay_ms: u16,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirMacro {
    pub enabled: bool,
    pub hold_to_trigger: bool,
    pub loop_enabled: bool,
    pub loop_ms: u16,
    pub steps: Vec<GameSirMacroStep>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirBackButton {
    pub mapping: GameSirKeyMapping,
    pub macro_cfg: GameSirMacro,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirDeadzone {
    pub enabled: bool,
    pub start: u8,
    pub end: u8,
    pub anti_start: u8,
    pub anti_end: u8,
}

impl Default for GameSirDeadzone {
    fn default() -> Self {
        Self {
            enabled: true,
            start: 10,
            end: 100,
            anti_start: 0,
            anti_end: 100,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirCurve {
    pub enabled: bool,
    pub curve_type: u8,
    pub curvature: u8,
    pub points: [[u8; 2]; 5],
}

impl Default for GameSirCurve {
    fn default() -> Self {
        Self {
            enabled: false,
            curve_type: 0,
            curvature: 100,
            points: [[0, 0], [64, 64], [128, 128], [192, 192], [255, 255]],
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirHairTrigger {
    pub enabled: bool,
    pub mode: u8, // 1 = Rapid, 2 = Fixed
    pub start: u8,
    pub end: u8,
}

impl Default for GameSirHairTrigger {
    fn default() -> Self {
        Self {
            enabled: false,
            mode: 1,
            start: 1,
            end: 100,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirTriggerConfig {
    pub mapping: GameSirKeyMapping,
    pub deadzone: GameSirDeadzone,
    pub hair_trigger: GameSirHairTrigger,
    pub curve: GameSirCurve,
}

impl Default for GameSirTriggerConfig {
    fn default() -> Self {
        Self {
            mapping: GameSirKeyMapping::default(),
            deadzone: GameSirDeadzone {
                enabled: true,
                start: 5,
                end: 95,
                anti_start: 0,
                anti_end: 100,
            },
            hair_trigger: GameSirHairTrigger::default(),
            curve: GameSirCurve::default(),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirAxisMapping {
    pub enabled: bool,
    pub flip_x: bool,
    pub flip_y: bool,
    pub axis_ratio: u8,
    pub mouse_dpi: u8,
    pub output: u8,
    pub cross: u8,
    pub up: u8,
    pub down: u8,
    pub left: u8,
    pub right: u8,
    pub outline: u8,
}

impl GameSirAxisMapping {
    pub fn for_output(output: u8) -> Self {
        Self {
            enabled: false,
            flip_x: false,
            flip_y: false,
            axis_ratio: 50,
            mouse_dpi: 50,
            output,
            cross: 0,
            up: 0,
            down: 0,
            left: 0,
            right: 0,
            outline: 0,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirStickConfig {
    pub enabled: bool,
    pub square: u8, // 0 = Circular/Radial, 1 = Raw/Square
    pub deadzone: GameSirDeadzone,
    pub curve: GameSirCurve,
    pub map: GameSirAxisMapping,
}

impl GameSirStickConfig {
    pub fn for_output(output: u8) -> Self {
        Self {
            enabled: true,
            square: 0,
            deadzone: GameSirDeadzone::default(),
            curve: GameSirCurve::default(),
            map: GameSirAxisMapping::for_output(output),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirMotionConfig {
    pub activation: u8, // 0=Off, 1=Hold, 2=Toggle, 3=Always
    pub activation_key: u8,
    pub active_axis: u8,
    pub deadzone: GameSirDeadzone,
    pub curve: GameSirCurve,
    pub map: GameSirAxisMapping,
}

impl GameSirMotionConfig {
    pub fn for_output(output: u8) -> Self {
        Self {
            activation: 0,
            activation_key: 0,
            active_axis: 2,
            deadzone: GameSirDeadzone::default(),
            curve: GameSirCurve::default(),
            map: GameSirAxisMapping::for_output(output),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirMotors {
    pub left: u8,
    pub right: u8,
    pub left_trigger: u8,
    pub right_trigger: u8,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirAudio {
    pub enabled: bool,
    pub volume: u8,
    pub mixer: u8,
    pub mic_mute: u8,
    pub mic_sensitivity: u8,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirShift {
    pub enabled: bool,
    pub value: u8,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirFunData {
    pub motors: GameSirMotors,
    pub audio: GameSirAudio,
    pub shift: GameSirShift,
    pub dpad_diagonal_lock: bool,
    pub xinput_abxy_swap: bool,
    pub switch_abxy_swap: bool,
    pub report_rate: u8, // 0=250, 1=500, 2=1000, 3=2000, 4=4000, 5=8000
    pub reserved: [u8; 17],
}

impl Default for GameSirFunData {
    fn default() -> Self {
        Self {
            motors: GameSirMotors {
                left: 75,
                right: 75,
                left_trigger: 75,
                right_trigger: 75,
            },
            audio: GameSirAudio::default(),
            shift: GameSirShift::default(),
            dpad_diagonal_lock: false,
            xinput_abxy_swap: false,
            switch_abxy_swap: false,
            report_rate: 2,
            reserved: [0u8; 17],
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameSirGameProfile {
    pub name: String,
    pub fun: GameSirFunData,
    pub buttons: [GameSirKeyMapping; 16],
    pub l4: GameSirBackButton,
    pub r4: GameSirBackButton,
    pub lt: GameSirTriggerConfig,
    pub rt: GameSirTriggerConfig,
    pub left_stick: GameSirStickConfig,
    pub right_stick: GameSirStickConfig,
    pub gyro_aim: GameSirMotionConfig,
    pub gyro_tilt: GameSirMotionConfig,
}

impl Default for GameSirGameProfile {
    fn default() -> Self {
        Self {
            name: String::new(),
            fun: GameSirFunData::default(),
            buttons: std::array::from_fn(|_| GameSirKeyMapping::default()),
            l4: GameSirBackButton::default(),
            r4: GameSirBackButton::default(),
            lt: GameSirTriggerConfig::default(),
            rt: GameSirTriggerConfig::default(),
            left_stick: GameSirStickConfig::for_output(1),
            right_stick: GameSirStickConfig::for_output(2),
            gyro_aim: GameSirMotionConfig::for_output(1),
            gyro_tilt: GameSirMotionConfig::for_output(2),
        }
    }
}

pub fn gamesir_report_rate_code(hz: u16) -> u8 {
    match hz {
        8000..=u16::MAX => 5,
        4000..=7999 => 4,
        2000..=3999 => 3,
        1000..=1999 => 2,
        500..=999 => 1,
        _ => 0,
    }
}

pub fn gamesir_report_rate_hz(code: u8) -> u16 {
    match code {
        5 => 8000,
        4 => 4000,
        3 => 2000,
        2 => 1000,
        1 => 500,
        _ => 250,
    }
}

struct BinReader<'a> {
    buf: &'a [u8],
    pos: usize,
}
impl<'a> BinReader<'a> {
    fn u8(&mut self) -> u8 {
        let v = self.buf[self.pos];
        self.pos += 1;
        v
    }
    fn flag(&mut self) -> bool {
        (self.u8() & 1) != 0
    }
    fn u16be(&mut self) -> u16 {
        u16::from_be_bytes([self.u8(), self.u8()])
    }
    fn slice(&mut self, n: usize) -> &'a [u8] {
        let s = &self.buf[self.pos..self.pos + n];
        self.pos += n;
        s
    }
}

struct BinWriter {
    buf: Vec<u8>,
}
impl BinWriter {
    fn u8(&mut self, v: u8) {
        self.buf.push(v);
    }
    fn flag(&mut self, v: bool) {
        self.buf.push(u8::from(v));
    }
    fn u16be(&mut self, v: u16) {
        self.buf.extend_from_slice(&v.to_be_bytes());
    }
    fn bytes_padded(&mut self, data: &[u8], len: usize) {
        let n = data.len().min(len);
        self.buf.extend_from_slice(&data[..n]);
        self.buf.resize(self.buf.len() + (len - n), 0);
    }
}

fn read_km(r: &mut BinReader<'_>) -> GameSirKeyMapping {
    GameSirKeyMapping {
        turbo_enabled: r.flag(),
        turbo_speed: r.u8(),
        map_enabled: r.flag(),
        map_to: [r.u8(), r.u8(), r.u8()],
        toggle: r.flag(),
    }
}
fn write_km(w: &mut BinWriter, k: &GameSirKeyMapping) {
    w.flag(k.turbo_enabled);
    w.u8(k.turbo_speed.min(30));
    w.flag(k.map_enabled);
    w.bytes_padded(&k.map_to, 3);
    w.flag(k.toggle);
}
fn read_macro(r: &mut BinReader<'_>) -> GameSirMacro {
    let flags = r.u8();
    let loop_ms = r.u16be();
    let count = (r.u8() as usize).min(30);
    let mut steps = Vec::with_capacity(count);
    for i in 0..30 {
        let key = r.u8();
        let hold_ms = r.u16be();
        let delay_ms = if i < 29 { r.u16be() } else { 0 };
        if i < count {
            steps.push(GameSirMacroStep {
                key,
                hold_ms,
                delay_ms,
            });
        }
    }
    GameSirMacro {
        enabled: (flags & 1) != 0,
        hold_to_trigger: (flags & 2) != 0,
        loop_enabled: (flags & 4) != 0,
        loop_ms,
        steps,
    }
}
fn write_macro(w: &mut BinWriter, m: &GameSirMacro) {
    let flags = u8::from(m.enabled)
        | (if m.hold_to_trigger { 2 } else { 0 })
        | (if m.loop_enabled { 4 } else { 0 });
    let count = m.steps.len().min(30);
    w.u8(flags);
    w.u16be(m.loop_ms);
    w.u8(count as u8);
    for i in 0..30 {
        let s = m.steps.get(i).copied().unwrap_or_default();
        w.u8(s.key);
        w.u16be(s.hold_ms);
        if i < 29 {
            w.u16be(s.delay_ms);
        }
    }
}
fn read_dz(r: &mut BinReader<'_>) -> GameSirDeadzone {
    GameSirDeadzone {
        enabled: r.flag(),
        start: r.u8(),
        end: r.u8(),
        anti_start: r.u8(),
        anti_end: r.u8(),
    }
}
fn write_dz(w: &mut BinWriter, d: &GameSirDeadzone) {
    w.flag(d.enabled);
    w.u8(d.start.min(100));
    w.u8(d.end.min(100));
    w.u8(d.anti_start.min(100));
    w.u8(d.anti_end.min(100));
}
fn read_curve(r: &mut BinReader<'_>) -> GameSirCurve {
    GameSirCurve {
        enabled: r.flag(),
        curve_type: r.u8(),
        curvature: r.u8(),
        points: std::array::from_fn(|_| [r.u8(), r.u8()]),
    }
}
fn write_curve(w: &mut BinWriter, c: &GameSirCurve) {
    w.flag(c.enabled);
    w.u8(c.curve_type);
    w.u8(c.curvature.min(100));
    for pt in c.points {
        w.u8(pt[0]);
        w.u8(pt[1]);
    }
}
fn read_trig(r: &mut BinReader<'_>) -> GameSirTriggerConfig {
    let turbo_enabled = r.flag();
    let turbo_speed = r.u8();
    let deadzone = read_dz(r);
    let map_enabled = r.flag();
    let map_to = [r.u8(), r.u8(), r.u8()];
    let toggle = r.flag();
    let status = r.u8();
    let hair_trigger = GameSirHairTrigger {
        enabled: (status & 0x80) != 0,
        mode: status & 0x03,
        start: r.u8(),
        end: r.u8(),
    };
    let curve = read_curve(r);
    GameSirTriggerConfig {
        mapping: GameSirKeyMapping {
            turbo_enabled,
            turbo_speed,
            map_enabled,
            map_to,
            toggle,
        },
        deadzone,
        hair_trigger,
        curve,
    }
}
fn write_trig(w: &mut BinWriter, t: &GameSirTriggerConfig) {
    w.flag(t.mapping.turbo_enabled);
    w.u8(t.mapping.turbo_speed.min(30));
    write_dz(w, &t.deadzone);
    w.flag(t.mapping.map_enabled);
    w.bytes_padded(&t.mapping.map_to, 3);
    w.flag(t.mapping.toggle);
    let status = (if t.hair_trigger.enabled { 0x80 } else { 0 }) | (t.hair_trigger.mode & 0x03);
    w.u8(status);
    w.u8(t.hair_trigger.start.clamp(1, 100));
    w.u8(t.hair_trigger.end.clamp(1, 100));
    write_curve(w, &t.curve);
}
fn read_axis(r: &mut BinReader<'_>) -> GameSirAxisMapping {
    GameSirAxisMapping {
        enabled: r.flag(),
        flip_x: r.flag(),
        flip_y: r.flag(),
        axis_ratio: r.u8(),
        mouse_dpi: r.u8(),
        output: r.u8(),
        cross: r.u8(),
        up: r.u8(),
        down: r.u8(),
        left: r.u8(),
        right: r.u8(),
        outline: r.u8(),
    }
}
fn write_axis(w: &mut BinWriter, a: &GameSirAxisMapping) {
    w.flag(a.enabled);
    w.flag(a.flip_x);
    w.flag(a.flip_y);
    w.u8(a.axis_ratio);
    w.u8(a.mouse_dpi);
    w.u8(a.output);
    w.u8(a.cross);
    w.u8(a.up);
    w.u8(a.down);
    w.u8(a.left);
    w.u8(a.right);
    w.u8(a.outline);
}
fn read_stick(r: &mut BinReader<'_>) -> GameSirStickConfig {
    GameSirStickConfig {
        enabled: r.flag(),
        square: r.u8(),
        deadzone: read_dz(r),
        curve: read_curve(r),
        map: read_axis(r),
    }
}
fn write_stick(w: &mut BinWriter, s: &GameSirStickConfig) {
    w.flag(s.enabled);
    w.u8(s.square);
    write_dz(w, &s.deadzone);
    write_curve(w, &s.curve);
    write_axis(w, &s.map);
}
fn read_motion(r: &mut BinReader<'_>) -> GameSirMotionConfig {
    GameSirMotionConfig {
        activation: r.u8(),
        activation_key: r.u8(),
        active_axis: r.u8(),
        deadzone: read_dz(r),
        curve: read_curve(r),
        map: read_axis(r),
    }
}
fn write_motion(w: &mut BinWriter, m: &GameSirMotionConfig) {
    w.u8(m.activation);
    w.u8(m.activation_key);
    w.u8(m.active_axis);
    write_dz(w, &m.deadzone);
    write_curve(w, &m.curve);
    write_axis(w, &m.map);
}

pub fn decode_gamesir_game_profile(bytes: &[u8]) -> Result<GameSirGameProfile, String> {
    if bytes.len() != GAMESIR_GAME_PROFILE_SIZE {
        return Err(format!(
            "GameSir game profile must be {} bytes, got {}",
            GAMESIR_GAME_PROFILE_SIZE,
            bytes.len()
        ));
    }
    let mut r = BinReader { buf: bytes, pos: 0 };
    let name_raw = r.slice(32);
    let end = name_raw.iter().position(|&b| b == 0).unwrap_or(32);
    let name = String::from_utf8_lossy(&name_raw[..end]).trim().to_string();
    let motors = GameSirMotors {
        left: r.u8(),
        right: r.u8(),
        left_trigger: r.u8(),
        right_trigger: r.u8(),
    };
    let audio = GameSirAudio {
        enabled: r.flag(),
        volume: r.u8(),
        mixer: r.u8(),
        mic_mute: r.u8(),
        mic_sensitivity: r.u8(),
    };
    let shift = GameSirShift {
        enabled: r.flag(),
        value: r.u8(),
    };
    let dpad_diagonal_lock = r.flag();
    let xinput_abxy_swap = r.flag();
    let switch_abxy_swap = r.flag();
    let report_rate = r.u8();
    let mut reserved = [0u8; 17];
    reserved.copy_from_slice(r.slice(17));
    let fun = GameSirFunData {
        motors,
        audio,
        shift,
        dpad_diagonal_lock,
        xinput_abxy_swap,
        switch_abxy_swap,
        report_rate,
        reserved,
    };
    let buttons = std::array::from_fn(|_| read_km(&mut r));
    let l4 = GameSirBackButton {
        mapping: read_km(&mut r),
        macro_cfg: read_macro(&mut r),
    };
    let r4 = GameSirBackButton {
        mapping: read_km(&mut r),
        macro_cfg: read_macro(&mut r),
    };
    let lt = read_trig(&mut r);
    let rt = read_trig(&mut r);
    let left_stick = read_stick(&mut r);
    let right_stick = read_stick(&mut r);
    let gyro_aim = read_motion(&mut r);
    let gyro_tilt = read_motion(&mut r);
    debug_assert_eq!(r.pos, GAMESIR_GAME_PROFILE_SIZE);
    Ok(GameSirGameProfile {
        name,
        fun,
        buttons,
        l4,
        r4,
        lt,
        rt,
        left_stick,
        right_stick,
        gyro_aim,
        gyro_tilt,
    })
}

pub fn encode_gamesir_game_profile(p: &GameSirGameProfile) -> [u8; GAMESIR_GAME_PROFILE_SIZE] {
    let mut w = BinWriter {
        buf: Vec::with_capacity(GAMESIR_GAME_PROFILE_SIZE),
    };
    let nb = p.name.as_bytes();
    w.bytes_padded(&nb[..nb.len().min(31)], 32);
    w.u8(p.fun.motors.left);
    w.u8(p.fun.motors.right);
    w.u8(p.fun.motors.left_trigger);
    w.u8(p.fun.motors.right_trigger);
    w.flag(p.fun.audio.enabled);
    w.u8(p.fun.audio.volume);
    w.u8(p.fun.audio.mixer);
    w.u8(p.fun.audio.mic_mute);
    w.u8(p.fun.audio.mic_sensitivity);
    w.flag(p.fun.shift.enabled);
    w.u8(p.fun.shift.value);
    w.flag(p.fun.dpad_diagonal_lock);
    w.flag(p.fun.xinput_abxy_swap);
    w.flag(p.fun.switch_abxy_swap);
    w.u8(p.fun.report_rate);
    w.bytes_padded(&p.fun.reserved, 17);
    for b in &p.buttons {
        write_km(&mut w, b);
    }
    write_km(&mut w, &p.l4.mapping);
    write_macro(&mut w, &p.l4.macro_cfg);
    write_km(&mut w, &p.r4.mapping);
    write_macro(&mut w, &p.r4.macro_cfg);
    write_trig(&mut w, &p.lt);
    write_trig(&mut w, &p.rt);
    write_stick(&mut w, &p.left_stick);
    write_stick(&mut w, &p.right_stick);
    write_motion(&mut w, &p.gyro_aim);
    write_motion(&mut w, &p.gyro_tilt);
    let mut out = [0u8; GAMESIR_GAME_PROFILE_SIZE];
    out.copy_from_slice(&w.buf[..GAMESIR_GAME_PROFILE_SIZE]);
    out
}

// ---------------------------------------------------------------------------
// 0x12 Live Telemetry State Report Parser
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct GameSirLiveState {
    pub lx: f32,
    pub ly: f32,
    pub rx: f32,
    pub ry: f32,
    pub lt: u8,
    pub rt: u8,
    pub l4: bool,
    pub r4: bool,
    pub m: bool,
    pub gyro_x: i16,
    pub gyro_y: i16,
    pub gyro_z: i16,
    pub accel_x: i16,
    pub accel_y: i16,
    pub accel_z: i16,
    pub charge_state: u8,
    pub battery_level: u8,
    pub light_config_index: u8,
    pub led_home: GameSirRgb,
    pub led_lower_left: GameSirRgb,
    pub led_lower_right: GameSirRgb,
    pub led_upper_left: GameSirRgb,
    pub led_upper_right: GameSirRgb,
}

fn norm_u8_axis(v: u8) -> f32 {
    let d = v as i16 - 128;
    let denom = if d > 0 { 127.0 } else { 128.0 };
    (d as f32 / denom).clamp(-1.0, 1.0)
}

pub fn gamesir_model_has_battery(model: ControllerModelId) -> bool {
    !matches!(
        model,
        ControllerModelId::GamesirG7Se | ControllerModelId::GamesirTarantulaPro8k
    )
}

/// Returns true only when a 0x12 GameSir state report carries real controller telemetry
/// rather than an all-zero placeholder frame from an idle dongle or silent secondary HID endpoint.
pub fn is_populated_gamesir_state_report(d: &[u8]) -> bool {
    if d.len() < 63 || d[0] != GAMESIR_STATE_REPORT_ID {
        return false;
    }
    // At rest, analog sticks sit near 128 (~0x80). An unpopulated 0x12 frame has all-zero sticks
    // and zero battery/charge/buttons.
    let sticks_live = d[1..=4].iter().any(|&b| b != 0);
    let power_live = d[35] != 0 || d[36] != 0;
    let buttons_live = d[5] != 0 || d[6] != 0 || d[58] != 0 || d[59] != 0 || d[60] != 0;
    sticks_live || power_live || buttons_live
}

/// Parses a GameSir G7 Pro vendor telemetry frame (`0x10`, marker `0xA2`, input `0xE0`)
/// extracting `(battery_percent, charging)` from bytes 33 and 32.
pub fn parse_gamesir_g7pro_battery_report(d: &[u8]) -> Option<(u8, bool)> {
    if d.len() <= 60 || d[0] != GAMESIR_RESPONSE_REPORT_ID || d[3] != 0xA2 || d[4] != 0xE0 {
        return None;
    }
    let charging = (d[32] & 0x01) != 0;
    let raw_bat = d[33];
    if raw_bat == 0 && !charging && d[5..9].iter().all(|&b| b == 0) {
        return None;
    }
    Some((raw_bat.min(100), charging))
}

/// Decodes verified GameSir Report `0x12` battery percentage (direct 0..=100 byte at offset 36)
/// and charge state flags (offset 35: bit 0 = actively charging, value 2 = fully charged).
pub fn gamesir_decode_battery_and_charging(
    model: Option<ControllerModelId>,
    charge_state: u8,
    battery_level: u8,
) -> (Option<u8>, bool) {
    if model.map(|m| !gamesir_model_has_battery(m)).unwrap_or(false) {
        return (None, false);
    }
    // Some GameSir models (Nova 2 Lite / Super Nova) encode 0xFF when actively charging on cable.
    if battery_level == 0xFF {
        return (None, true);
    }
    let charging = (charge_state & 0x01) != 0;
    let full = charge_state == 2;
    let pct = if full && (battery_level == 0 || battery_level >= 95) {
        Some(100)
    } else if battery_level == 0 {
        // 0 on an actively charging pad or unpopulated report should not show a bogus 0% bar.
        None
    } else {
        Some(battery_level.min(100))
    };
    (pct, charging)
}

pub fn parse_gamesir_state_report(d: &[u8]) -> Option<GameSirLiveState> {
    if !is_populated_gamesir_state_report(d) {
        return None;
    }
    let back = d[60];
    let rgb = |off: usize| GameSirRgb::new(d[off], d[off + 1], d[off + 2]);
    Some(GameSirLiveState {
        lx: norm_u8_axis(d[1]),
        ly: norm_u8_axis(d[2]),
        rx: norm_u8_axis(d[3]),
        ry: norm_u8_axis(d[4]),
        lt: d[8],
        rt: d[9],
        l4: (back & (1 << 3)) != 0,
        r4: (back & (1 << 4)) != 0,
        m: (back & (1 << 5)) != 0,
        gyro_x: i16::from_le_bytes([d[13], d[14]]),
        gyro_y: i16::from_le_bytes([d[15], d[16]]),
        gyro_z: i16::from_le_bytes([d[17], d[18]]),
        accel_x: i16::from_le_bytes([d[19], d[20]]),
        accel_y: i16::from_le_bytes([d[21], d[22]]),
        accel_z: i16::from_le_bytes([d[23], d[24]]),
        charge_state: d[35],
        battery_level: d[36],
        light_config_index: d[37],
        led_home: rgb(38),
        led_lower_left: rgb(41),
        led_lower_right: rgb(44),
        led_upper_left: rgb(47),
        led_upper_right: rgb(50),
    })
}

/// GameSir G7 Pro 8K PC Bank `0x20` 4-quadrant Home Ring + Dock LED configuration.
/// Registers verified against Deadband (`models/g7_8k/led.py`):
/// - `0x0000`: mode (`0=Off`, `1=Static`, `3=Rainbow`, `4=Colorful`)
/// - `0x0001`: ring brightness (`0..=100`)
/// - `0x000C`, `0x0010`, `0x0014`, `0x0018`: Q1..Q4 `[hue_hi, hue_lo, sat, bright]` (hue `0..=359` BE16)
/// - `0x00A0`: auto power on/off (`0/1`)
/// - `0x00A1`: sleep timer in minutes (`0, 1, 5, 10, 20`)
/// - `0x00A2`: dock LED mode (`0=Follow battery`, `1=Follow animation`)
/// - `0x00A3`: dock LED brightness (`0..=100`)
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct GameSirHomeRingQuad {
    pub hue: u16,
    pub sat: u8,
    pub bright: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GameSirHomeRingConfig {
    pub mode: u8,
    pub brightness: u8,
    pub quadrants: [GameSirHomeRingQuad; 4],
    pub auto_onoff: bool,
    pub sleep_minutes: u8,
    pub dock_led_mode: u8,
    pub dock_led_brightness: u8,
}

impl Default for GameSirHomeRingConfig {
    fn default() -> Self {
        let q = GameSirHomeRingQuad {
            hue: 60,
            sat: 100,
            bright: 100,
        };
        Self {
            mode: 1, // Static
            brightness: 80,
            quadrants: [q, q, q, q],
            auto_onoff: true,
            sleep_minutes: 10,
            dock_led_mode: 0,
            dock_led_brightness: 80,
        }
    }
}

pub fn encode_gamesir_home_ring_quad(q: GameSirHomeRingQuad) -> [u8; 4] {
    let h = q.hue.min(359);
    [(h >> 8) as u8, (h & 0xFF) as u8, q.sat.min(100), q.bright.min(100)]
}

pub fn decode_gamesir_home_ring_quad(bytes: &[u8]) -> GameSirHomeRingQuad {
    if bytes.len() < 3 {
        return GameSirHomeRingQuad { hue: 60, sat: 100, bright: 100 };
    }
    let hue = (u16::from(bytes[0]) << 8) | u16::from(bytes[1]);
    GameSirHomeRingQuad {
        hue: hue.min(359),
        sat: bytes[2].min(100),
        bright: bytes.get(3).copied().unwrap_or(100).min(100),
    }
}

/// One surgical `(bank, address, bytes)` register write compiled for a specific GameSir model.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GameSirRegWrite {
    pub bank: u8,
    pub addr: u16,
    pub data: Vec<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GameSirPaddleMacroWrite {
    pub slot_name: String,
    pub enabled: bool,
    pub hold_to_trigger: bool,
    pub loop_enabled: bool,
    pub loop_ms: u16,
    pub steps: Vec<GameSirMacroStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GameSirMotionWrite {
    pub activation: u8,
    pub act_keys: [u8; 3],
    pub x_axis_mode: u8,
    pub dz_start: u16,
    pub dz_end: u16,
    pub adz_start: u16,
    pub adz_end: u16,
    pub invert_roll: bool,
    pub invert_y: bool,
    pub invert_yaw: bool,
    pub xy_scale: u8,
    pub output: u8,
    pub sensitivity: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameSirFullApplyPayload {
    pub model_id: ControllerModelId,
    pub bank: u8,
    pub eco_mode: bool,
    pub polling_hz: u16,
    pub stick_resolution_shared: Option<u8>,
    pub stick_resolution_l: Option<u8>,
    pub stick_resolution_r: Option<u8>,
    pub stick_sens_l: Option<u8>,
    pub stick_sens_r: Option<u8>,
    pub vib_left: u8,
    pub vib_right: u8,
    pub vib_trig_left: u8,
    pub vib_trig_right: u8,
    pub trig_force_l: bool,
    pub trig_sync_l: bool,
    pub trig_force_r: bool,
    pub trig_sync_r: bool,
    pub left_stick_raw: bool,
    pub right_stick_raw: bool,
    pub ls_invert_x: bool,
    pub ls_invert_y: bool,
    pub rs_invert_x: bool,
    pub rs_invert_y: bool,
    /// Deadzones & anti-deadzones in tenths of percent (`0..=1000`, e.g., `50` = `5.0%`).
    pub ls_dz_min_x10: u16,
    pub ls_dz_max_x10: u16,
    pub ls_adz_min_x10: u16,
    pub ls_adz_max_x10: u16,
    pub rs_dz_min_x10: u16,
    pub rs_dz_max_x10: u16,
    pub rs_adz_min_x10: u16,
    pub rs_adz_max_x10: u16,
    pub lt_dz_min_x10: u16,
    pub lt_dz_max_x10: u16,
    pub lt_adz_min_x10: u16,
    pub lt_adz_max_x10: u16,
    pub rt_dz_min_x10: u16,
    pub rt_dz_max_x10: u16,
    pub rt_adz_min_x10: u16,
    pub rt_adz_max_x10: u16,
    /// Control points `(x, y)` in `0..=255` (3 points for Cyclone/G7 Pro/triggers, 5 for 8K sticks).
    pub ls_curve_pts: Vec<[u8; 2]>,
    pub rs_curve_pts: Vec<[u8; 2]>,
    pub lt_curve_pts: Vec<[u8; 2]>,
    pub rt_curve_pts: Vec<[u8; 2]>,
    /// Hair trigger mode: `0=Off`, `1=Adaptive (0x81)`, `2=Fixed (0x82)`.
    pub lt_hair_mode: u8,
    pub lt_hair_start: u8,
    pub lt_hair_end: u8,
    pub rt_hair_mode: u8,
    pub rt_hair_start: u8,
    pub rt_hair_end: u8,
    pub dpad_diagonal_lock: bool,
    pub xinput_abxy_swap: bool,
    pub switch_abxy_swap: bool,
    /// Button remaps & 3-key chords: `(source_label, [code1, code2, code3])`.
    pub remaps: Vec<(String, [u8; 3])>,
    /// Hardware turbo rates: `(source_label, hz_0_to_30)`.
    pub turbo_hz: Vec<(String, u8)>,
    /// Per-paddle macros (`L4/R4/L5/R5/C1..C4/T1..T3`).
    pub macros: Vec<GameSirPaddleMacroWrite>,
    pub gyro_aim: Option<GameSirMotionWrite>,
    pub gyro_tilt: Option<GameSirMotionWrite>,
    /// Cyclone 2 Bank `0x20` keyframe lighting (ignored for non-Cyclone models).
    pub cyclone_light: Option<GameSirLightProfile>,
    pub cyclone_light_playing: bool,
    pub cyclone_freeze_frame: u8,
    /// G7 Pro 8K Bank `0x20` Home Ring + Dock LED (ignored for non-8K models).
    pub home_ring: Option<GameSirHomeRingConfig>,
    /// G7 Pro Bank `0x20` Charging Dock settings (`0x01F6`, `0x01F7`, `0x01F9`).
    pub dock_auto_onoff: Option<bool>,
    pub dock_sleep_minutes: Option<u8>,
    pub dock_led_brightness: Option<u8>,
}

fn encode_curve_block(pts: &[[u8; 2]], npts: usize) -> Vec<u8> {
    let mut out = Vec::with_capacity(if npts == 3 { 10 } else { 2 + npts * 2 });
    let is_linear = pts.is_empty()
        || pts
            .iter()
            .all(|&[x, y]| (i16::from(x) - i16::from(y)).abs() <= 2);
    out.push(if is_linear { 0x00 } else { 0x03 });
    out.push(0x64);
    if npts == 3 {
        out.push(0x00);
        out.push(0x00);
    }
    let defaults_3: [[u8; 2]; 3] = [[0x28, 0x29], [0x80, 0x80], [0xD7, 0xD6]];
    let defaults_5: [[u8; 2]; 5] = [[42, 42], [85, 85], [128, 128], [170, 170], [213, 213]];
    for i in 0..npts {
        let [x, y] = if pts.len() >= npts {
            pts[i]
        } else if npts == 3 {
            defaults_3[i]
        } else {
            defaults_5[i]
        };
        out.push(x);
        out.push(y);
    }
    out
}

fn encode_hair_block(mode: u8, start: u8, end: u8, include_thresholds: bool) -> Vec<u8> {
    let code = match mode {
        1 => 0x81,
        2 => 0x82,
        _ => 0x00,
    };
    if !include_thresholds {
        return vec![code];
    }
    match mode {
        0 => vec![0x00, 0x0A, 0x5A],
        1 => vec![0x81, start.clamp(1, 95), end.clamp(5, 100)],
        _ => vec![0x82, start.clamp(1, 95), end.clamp(5, 100)],
    }
}

fn encode_be16_dz(x10: u16) -> [u8; 2] {
    let v = x10.min(1000);
    [(v >> 8) as u8, (v & 0xFF) as u8]
}

fn encode_u8_dz(x10: u16) -> u8 {
    ((x10.min(1000) + 5) / 10).min(100) as u8
}

fn remap_slot_addr(model: ControllerModelId, label: &str) -> Option<u16> {
    let norm = label.trim().to_ascii_uppercase();
    match norm.as_str() {
        "D-PAD UP" | "DPAD UP" | "UP" => Some(0x0042),
        "D-PAD DOWN" | "DPAD DOWN" | "DOWN" => Some(0x0049),
        "D-PAD LEFT" | "DPAD LEFT" | "LEFT" => Some(0x0050),
        "D-PAD RIGHT" | "DPAD RIGHT" | "RIGHT" => Some(0x0057),
        "LB" => Some(0x005E),
        "RB" => Some(0x0065),
        "L3" | "LS" => Some(0x006C),
        "R3" | "RS" => Some(0x0073),
        "A" => Some(0x007A),
        "B" => Some(0x0081),
        "X" => Some(0x0088),
        "Y" => Some(0x008F),
        "VIEW" | "BACK" => Some(0x009D),
        "MENU" | "START" => Some(0x00A4),
        "CAPTURE" | "SHARE" => {
            if model == ControllerModelId::GamesirG7Se {
                None
            } else {
                Some(0x00AB)
            }
        }
        "L4" => Some(match model {
            ControllerModelId::GamesirG7Se => 0x00B3,
            _ => 0x00B2,
        }),
        "R4" => Some(match model {
            ControllerModelId::GamesirCyclone2 => 0x0151,
            ControllerModelId::GamesirG7Pro8k | ControllerModelId::GamesirTarantulaPro8k => 0x015B,
            ControllerModelId::GamesirG7Pro => 0x00C0,
            ControllerModelId::GamesirG7Se => 0x00C1,
            _ => return None,
        }),
        "L5" => match model {
            ControllerModelId::GamesirG7Pro8k => Some(0x0204),
            ControllerModelId::GamesirG7Pro => Some(0x00B9),
            _ => None,
        },
        "R5" => match model {
            ControllerModelId::GamesirG7Pro8k => Some(0x02AD),
            ControllerModelId::GamesirG7Pro => Some(0x00C7),
            _ => None,
        },
        "C1" if model == ControllerModelId::GamesirTarantulaPro8k => Some(0x0204),
        "C2" if model == ControllerModelId::GamesirTarantulaPro8k => Some(0x02AD),
        "C3" if model == ControllerModelId::GamesirTarantulaPro8k => Some(0x0356),
        "C4" if model == ControllerModelId::GamesirTarantulaPro8k => Some(0x03FF),
        "T1" if model == ControllerModelId::GamesirTarantulaPro8k => Some(0x04A8),
        "T2" if model == ControllerModelId::GamesirTarantulaPro8k => Some(0x0551),
        "T3" if model == ControllerModelId::GamesirTarantulaPro8k => Some(0x05FA),
        "LT" => match model {
            ControllerModelId::GamesirCyclone2 => Some(0x01F5),
            ControllerModelId::GamesirTarantulaPro8k => Some(0x035F + 0x034D),
            ControllerModelId::GamesirG7Pro | ControllerModelId::GamesirG7Se => Some(0x00D3),
            _ => None,
        },
        "RT" => match model {
            ControllerModelId::GamesirCyclone2 => Some(0x0211),
            ControllerModelId::GamesirTarantulaPro8k => Some(0x037F + 0x034D),
            ControllerModelId::GamesirG7Pro | ControllerModelId::GamesirG7Se => Some(0x00EF),
            _ => None,
        },
        _ => None,
    }
}

fn paddle_macro_block_addr(model: ControllerModelId, slot_name: &str) -> Option<(u16, usize)> {
    let norm = slot_name.trim().to_ascii_uppercase();
    match (model, norm.as_str()) {
        (ControllerModelId::GamesirCyclone2, "L4") => Some((0x00B2, 30)),
        (ControllerModelId::GamesirCyclone2, "R4") => Some((0x0151, 30)),
        (ControllerModelId::GamesirG7Pro8k, "L4") => Some((0x00B2, 31)),
        (ControllerModelId::GamesirG7Pro8k, "R4") => Some((0x015B, 31)),
        (ControllerModelId::GamesirG7Pro8k, "L5") => Some((0x0204, 31)),
        (ControllerModelId::GamesirG7Pro8k, "R5") => Some((0x02AD, 31)),
        (ControllerModelId::GamesirTarantulaPro8k, "L4") => Some((0x00B2, 32)),
        (ControllerModelId::GamesirTarantulaPro8k, "R4") => Some((0x015B, 32)),
        (ControllerModelId::GamesirTarantulaPro8k, "C1") => Some((0x0204, 32)),
        (ControllerModelId::GamesirTarantulaPro8k, "C2") => Some((0x02AD, 32)),
        (ControllerModelId::GamesirTarantulaPro8k, "C3") => Some((0x0356, 32)),
        (ControllerModelId::GamesirTarantulaPro8k, "C4") => Some((0x03FF, 32)),
        (ControllerModelId::GamesirTarantulaPro8k, "T1") => Some((0x04A8, 32)),
        (ControllerModelId::GamesirTarantulaPro8k, "T2") => Some((0x0551, 32)),
        (ControllerModelId::GamesirTarantulaPro8k, "T3") => Some((0x05FA, 32)),
        _ => None,
    }
}

/// Compiles a complete, model-accurate set of `(bank, addr, bytes)` register writes for any of the
/// 5 supported GameSir models (`Cyclone 2`, `G7 Pro 8K PC`, `Tarantula Pro 8K`, `G7 Pro`, `G7 SE`)
/// using hardware-verified Deadband register maps. Never mixes Cyclone 2 offsets into 8K/Tarantula/G7 Pro.
pub fn compile_gamesir_register_writes(
    model: ControllerModelId,
    p: &GameSirFullApplyPayload,
) -> Vec<GameSirRegWrite> {
    let mut writes: Vec<GameSirRegWrite> = Vec::new();
    let max_bank = if model == ControllerModelId::GamesirG7Se { 3 } else { 5 };
    let bank = p.bank.clamp(1, max_bank);

    let vib_l = if p.eco_mode { 0 } else { p.vib_left.min(100) };
    let vib_r = if p.eco_mode { 0 } else { p.vib_right.min(100) };
    let vib_tl = if p.eco_mode { 0 } else { p.vib_trig_left.min(100) };
    let vib_tr = if p.eco_mode { 0 } else { p.vib_trig_right.min(100) };

    // 1. Vibration motors (all 5 models start at 0x0020/0x0021; G7 Pro/SE have trigger motors at 0x22/0x23)
    match model {
        ControllerModelId::GamesirG7Pro => {
            let mode_l = u8::from(p.trig_force_l) | (u8::from(p.trig_sync_l) << 1);
            let mode_r = u8::from(p.trig_force_r) | (u8::from(p.trig_sync_r) << 1);
            writes.push(GameSirRegWrite {
                bank,
                addr: 0x0020,
                data: vec![vib_l, vib_r, vib_tl, vib_tr, mode_l, mode_r],
            });
        }
        ControllerModelId::GamesirG7Se => {
            writes.push(GameSirRegWrite {
                bank,
                addr: 0x0020,
                data: vec![vib_l, vib_r, vib_tl, vib_tr],
            });
        }
        _ => {
            writes.push(GameSirRegWrite {
                bank,
                addr: 0x0020,
                data: vec![vib_l, vib_r],
            });
        }
    }

    // 2. Polling rate & stick resolution
    match model {
        ControllerModelId::GamesirCyclone2 => {
            let rate = gamesir_report_rate_code(p.polling_hz.min(1000));
            writes.push(GameSirRegWrite { bank, addr: 0x002E, data: vec![rate] });
            writes.push(GameSirRegWrite {
                bank,
                addr: 0x0033,
                data: vec![u8::from(p.dpad_diagonal_lock), u8::from(p.xinput_abxy_swap), u8::from(p.switch_abxy_swap)],
            });
        }
        ControllerModelId::GamesirG7Pro8k => {
            let rate = gamesir_report_rate_code(p.polling_hz);
            writes.push(GameSirRegWrite { bank, addr: 0x002E, data: vec![rate] });
            if let Some(bits) = p.stick_resolution_shared {
                let code = 12u8.saturating_sub(bits.clamp(10, 12));
                writes.push(GameSirRegWrite { bank, addr: 0x0030, data: vec![code] });
            }
        }
        ControllerModelId::GamesirTarantulaPro8k => {
            let rate = gamesir_report_rate_code(p.polling_hz);
            writes.push(GameSirRegWrite { bank, addr: 0x002E, data: vec![rate] });
        }
        ControllerModelId::GamesirG7Pro => {
            let rate = gamesir_report_rate_code(p.polling_hz.min(1000));
            writes.push(GameSirRegWrite { bank, addr: 0x002D, data: vec![u8::from(p.dpad_diagonal_lock)] });
            writes.push(GameSirRegWrite { bank, addr: 0x0030, data: vec![rate] });
            if let Some(bits) = p.stick_resolution_l {
                writes.push(GameSirRegWrite { bank, addr: 0x0032, data: vec![12u8.saturating_sub(bits.clamp(8, 12))] });
            }
            if let Some(bits) = p.stick_resolution_r {
                writes.push(GameSirRegWrite { bank, addr: 0x0052, data: vec![12u8.saturating_sub(bits.clamp(8, 12))] });
            }
        }
        ControllerModelId::GamesirG7Se => {
            let rate = gamesir_report_rate_code(p.polling_hz.min(1000)).clamp(1, 2);
            writes.push(GameSirRegWrite { bank, addr: 0x0030, data: vec![rate] });
        }
        _ => {}
    }

    // 3. Button Remaps & 3-Key Simultaneous Chords
    let is_cyclone_family = matches!(
        model,
        ControllerModelId::GamesirCyclone2
            | ControllerModelId::GamesirG7Pro8k
            | ControllerModelId::GamesirTarantulaPro8k
    );
    for (src, codes) in &p.remaps {
        if let Some(addr) = remap_slot_addr(model, src) {
            let enabled = codes[0] != 0;
            if is_cyclone_family {
                writes.push(GameSirRegWrite {
                    bank,
                    addr,
                    data: if enabled {
                        vec![0x01, codes[0], codes[1], codes[2]]
                    } else {
                        vec![0x00, 0x00, 0x00, 0x00]
                    },
                });
            } else {
                writes.push(GameSirRegWrite {
                    bank,
                    addr,
                    data: if enabled { vec![0x01, codes[0]] } else { vec![0x00, 0x00] },
                });
            }
        }
    }

    // 4. Hardware Turbo (Cyclone 2 / G7 Pro 8K / Tarantula Pro 8K: record+4/5 in Cyclone layout)
    if is_cyclone_family {
        for (src, hz) in &p.turbo_hz {
            if let Some(addr) = remap_slot_addr(model, src) {
                let speed = (*hz).min(30);
                // Byte +4 is turbo enable (0/1), byte +5 is speed (0..30 Hz) on standard 7-byte button slots
                if addr <= 0x00AB {
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: addr + 4,
                        data: vec![u8::from(speed > 0), speed],
                    });
                }
            }
        }
    }

    // 5. Hardware Paddle Macros (Cyclone 2 L4/R4; G7 Pro 8K L4/R4/L5/R5; Tarantula 9 buttons L4..T3)
    for m in &p.macros {
        if let Some((base, max_steps)) = paddle_macro_block_addr(model, &m.slot_name) {
            let count = m.steps.len().min(max_steps);
            let active = m.enabled && count > 0;
            let mut block = Vec::with_capacity(4 + count * 5);
            // Offset +0x05 inside 0xA9/0x9F paddle block:
            // +0x05: macro enable (0/1)
            // +0x06: hold_to_trigger / loop flags
            // +0x07: loop_ms / 100
            // +0x08: step count
            // +0x09..: 5 bytes per step [keycode, hold_ms_hi, hold_ms_lo, delay_ms_hi, delay_ms_lo]
            block.push(u8::from(active));
            let flags = u8::from(m.hold_to_trigger) | (u8::from(m.loop_enabled) << 1);
            block.push(flags);
            block.push(((m.loop_ms / 100).min(255)) as u8);
            block.push(count as u8);
            for st in m.steps.iter().take(count) {
                let hold = st.hold_ms.clamp(10, 10_000);
                let delay = st.delay_ms.min(10_000);
                block.push(st.key);
                block.push((hold >> 8) as u8);
                block.push((hold & 0xFF) as u8);
                block.push((delay >> 8) as u8);
                block.push((delay & 0xFF) as u8);
            }
            writes.push(GameSirRegWrite {
                bank,
                addr: base + 5,
                data: block,
            });
        }
    }

    // 6. Trigger & Stick Analog Shaping (EXACT model addresses & 8-bit vs 16-bit BE encoding!)
    match model {
        ControllerModelId::GamesirCyclone2 => {
            // LT @ 0x01F1, RT @ LT + 0x1C (0x020D)
            for (off, dz_min, dz_max, adz_min, adz_max, h_mode, h_s, h_e, curve) in [
                (0x0000u16, p.lt_dz_min_x10, p.lt_dz_max_x10, p.lt_adz_min_x10, p.lt_adz_max_x10, p.lt_hair_mode, p.lt_hair_start, p.lt_hair_end, &p.lt_curve_pts),
                (0x001Cu16, p.rt_dz_min_x10, p.rt_dz_max_x10, p.rt_adz_min_x10, p.rt_adz_max_x10, p.rt_hair_mode, p.rt_hair_start, p.rt_hair_end, &p.rt_curve_pts),
            ] {
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x01F1 + off,
                    data: vec![encode_u8_dz(dz_min), encode_u8_dz(dz_max), encode_u8_dz(adz_min), encode_u8_dz(adz_max)],
                });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x01FA + off,
                    data: encode_hair_block(h_mode, h_s, h_e, true),
                });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x01FE + off,
                    data: encode_curve_block(curve, 3),
                });
            }
            // LS @ 0x0227, RS @ LS + 0x20 (0x0247)
            for (off, raw_mode, dz_min, dz_max, adz_min, adz_max, curve) in [
                (0x0000u16, p.left_stick_raw, p.ls_dz_min_x10, p.ls_dz_max_x10, p.ls_adz_min_x10, p.ls_adz_max_x10, &p.ls_curve_pts),
                (0x0020u16, p.right_stick_raw, p.rs_dz_min_x10, p.rs_dz_max_x10, p.rs_adz_min_x10, p.rs_adz_max_x10, &p.rs_curve_pts),
            ] {
                writes.push(GameSirRegWrite { bank, addr: 0x0227 + off, data: vec![u8::from(raw_mode)] });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x0229 + off,
                    data: vec![encode_u8_dz(dz_min), encode_u8_dz(dz_max), encode_u8_dz(adz_min), encode_u8_dz(adz_max)],
                });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x022E + off,
                    data: encode_curve_block(curve, 3),
                });
            }
        }
        ControllerModelId::GamesirG7Pro8k | ControllerModelId::GamesirTarantulaPro8k => {
            // G7 Pro 8K base; Tarantula Pro 8K shifts all analog + motion registers by +5 * 0xA9 = +0x34D!
            let shift: u16 = if model == ControllerModelId::GamesirTarantulaPro8k { 0x034D } else { 0 };
            // LT @ 0x0357 + shift, RT @ +0x20 (16-bit BE x10 deadzones, 3-pt trigger curve)
            for (off, dz_min, dz_max, adz_min, adz_max, h_mode, h_s, h_e, curve) in [
                (0x0000u16, p.lt_dz_min_x10, p.lt_dz_max_x10, p.lt_adz_min_x10, p.lt_adz_max_x10, p.lt_hair_mode, p.lt_hair_start, p.lt_hair_end, &p.lt_curve_pts),
                (0x0020u16, p.rt_dz_min_x10, p.rt_dz_max_x10, p.rt_adz_min_x10, p.rt_adz_max_x10, p.rt_hair_mode, p.rt_hair_start, p.rt_hair_end, &p.rt_curve_pts),
            ] {
                let mut dz = Vec::with_capacity(8);
                dz.extend_from_slice(&encode_be16_dz(dz_min));
                dz.extend_from_slice(&encode_be16_dz(dz_max));
                dz.extend_from_slice(&encode_be16_dz(adz_min));
                dz.extend_from_slice(&encode_be16_dz(adz_max));
                writes.push(GameSirRegWrite { bank, addr: 0x0357 + shift + off, data: dz });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x0364 + shift + off,
                    data: encode_hair_block(h_mode, h_s, h_e, true),
                });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x0368 + shift + off,
                    data: encode_curve_block(curve, 3),
                });
            }
            // LS @ 0x0395 + shift, RS @ +0x24 (16-bit BE x10 deadzones, 12-byte 5-pt stick curve!)
            for (off, raw_mode, dz_min, dz_max, adz_min, adz_max, curve) in [
                (0x0000u16, p.left_stick_raw, p.ls_dz_min_x10, p.ls_dz_max_x10, p.ls_adz_min_x10, p.ls_adz_max_x10, &p.ls_curve_pts),
                (0x0024u16, p.right_stick_raw, p.rs_dz_min_x10, p.rs_dz_max_x10, p.rs_adz_min_x10, p.rs_adz_max_x10, &p.rs_curve_pts),
            ] {
                writes.push(GameSirRegWrite { bank, addr: 0x0395 + shift + off, data: vec![u8::from(raw_mode)] });
                let mut dz = Vec::with_capacity(8);
                dz.extend_from_slice(&encode_be16_dz(dz_min));
                dz.extend_from_slice(&encode_be16_dz(dz_max));
                dz.extend_from_slice(&encode_be16_dz(adz_min));
                dz.extend_from_slice(&encode_be16_dz(adz_max));
                writes.push(GameSirRegWrite { bank, addr: 0x0397 + shift + off, data: dz });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x03A0 + shift + off,
                    data: encode_curve_block(curve, 5),
                });
            }
        }
        ControllerModelId::GamesirG7Pro | ControllerModelId::GamesirG7Se => {
            // G7 Pro & G7 SE 6.64 share 0x00CF (LT, +0x1C RT) and 0x013D (LS, +0x20 RS)
            for (off, dz_min, dz_max, adz_min, adz_max, h_mode, h_s, h_e, curve) in [
                (0x0000u16, p.lt_dz_min_x10, p.lt_dz_max_x10, p.lt_adz_min_x10, p.lt_adz_max_x10, p.lt_hair_mode, p.lt_hair_start, p.lt_hair_end, &p.lt_curve_pts),
                (0x001Cu16, p.rt_dz_min_x10, p.rt_dz_max_x10, p.rt_adz_min_x10, p.rt_adz_max_x10, p.rt_hair_mode, p.rt_hair_start, p.rt_hair_end, &p.rt_curve_pts),
            ] {
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x00CF + off,
                    data: vec![encode_u8_dz(dz_min), encode_u8_dz(dz_max), encode_u8_dz(adz_min), encode_u8_dz(adz_max)],
                });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x00D8 + off,
                    data: encode_hair_block(h_mode, h_s, h_e, false),
                });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x00DC + off,
                    data: encode_curve_block(curve, 3),
                });
            }
            for (off, raw_mode, dz_min, dz_max, adz_min, adz_max, inv_x, inv_y, sens, curve) in [
                (0x0000u16, p.left_stick_raw, p.ls_dz_min_x10, p.ls_dz_max_x10, p.ls_adz_min_x10, p.ls_adz_max_x10, p.ls_invert_x, p.ls_invert_y, p.stick_sens_l, &p.ls_curve_pts),
                (0x0020u16, p.right_stick_raw, p.rs_dz_min_x10, p.rs_dz_max_x10, p.rs_adz_min_x10, p.rs_adz_max_x10, p.rs_invert_x, p.rs_invert_y, p.stick_sens_r, &p.rs_curve_pts),
            ] {
                writes.push(GameSirRegWrite { bank, addr: 0x013D + off, data: vec![u8::from(raw_mode)] });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x013F + off,
                    data: vec![encode_u8_dz(dz_min), encode_u8_dz(dz_max), encode_u8_dz(adz_min), encode_u8_dz(adz_max)],
                });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x0144 + off,
                    data: encode_curve_block(curve, 3),
                });
                writes.push(GameSirRegWrite {
                    bank,
                    addr: 0x0151 + off,
                    data: vec![u8::from(inv_x), u8::from(inv_y), sens.unwrap_or(50).min(100)],
                });
            }
        }
        _ => {}
    }

    // 7. Dual-Block Aim + Tilt Gyro Motion (omitted completely for G7 SE which lacks a gyro!)
    if model != ControllerModelId::GamesirG7Se {
        for (is_tilt, motion_opt) in [(false, &p.gyro_aim), (true, &p.gyro_tilt)] {
            let Some(m) = motion_opt else { continue };
            match model {
                ControllerModelId::GamesirCyclone2 => {
                    let base: u16 = if is_tilt { 0x0266 + 0x21 } else { 0x0266 };
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base,
                        data: vec![m.activation.min(3), m.act_keys[0], m.x_axis_mode.clamp(1, 3)],
                    });
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base + 4,
                        data: vec![
                            (m.dz_start.min(100)) as u8,
                            (m.dz_end.min(100)) as u8,
                            (m.adz_start.min(100)) as u8,
                            (m.adz_end.min(100)) as u8,
                        ],
                    });
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base + 0x16,
                        data: vec![u8::from(m.invert_yaw), u8::from(m.invert_y), m.xy_scale.min(100)],
                    });
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base + 0x1A,
                        data: vec![m.output.clamp(1, 4)],
                    });
                }
                ControllerModelId::GamesirG7Pro8k | ControllerModelId::GamesirTarantulaPro8k => {
                    let shift: u16 = if model == ControllerModelId::GamesirTarantulaPro8k { 0x034D } else { 0 };
                    let base: u16 = 0x03DC + shift + if is_tilt { 0x29 } else { 0 };
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base,
                        data: vec![m.activation.min(3), m.act_keys[0], m.act_keys[1], m.act_keys[2], m.x_axis_mode.clamp(1, 3)],
                    });
                    let dz_end_be = encode_be16_dz(m.dz_end.min(100) * 10);
                    let adz_end_be = encode_be16_dz(m.adz_end.min(100) * 10);
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base + 0x07,
                        data: vec![m.dz_start.min(100) as u8, dz_end_be[0], dz_end_be[1]],
                    });
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base + 0x0B,
                        data: vec![m.adz_start.min(100) as u8, adz_end_be[0], adz_end_be[1]],
                    });
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base + 0x1C,
                        data: vec![u8::from(m.invert_roll), u8::from(m.invert_y), u8::from(m.invert_yaw), m.xy_scale.min(100)],
                    });
                    writes.push(GameSirRegWrite { bank, addr: base + 0x21, data: vec![m.output.clamp(1, 4)] });
                    writes.push(GameSirRegWrite { bank, addr: base + 0x28, data: vec![m.sensitivity.min(100)] });
                }
                ControllerModelId::GamesirG7Pro => {
                    let base: u16 = 0x019C + if is_tilt { 0x22 } else { 0 };
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base,
                        data: vec![m.activation.min(3), m.act_keys[0], m.x_axis_mode.clamp(1, 3)],
                    });
                    writes.push(GameSirRegWrite {
                        bank,
                        addr: base + 4,
                        data: vec![
                            m.dz_start.min(100) as u8,
                            m.dz_end.min(100) as u8,
                            m.adz_start.min(100) as u8,
                            m.adz_end.min(100) as u8,
                        ],
                    });
                    writes.push(GameSirRegWrite { bank, addr: base + 0x19, data: vec![m.xy_scale.min(100)] });
                    writes.push(GameSirRegWrite { bank, addr: base + 0x1B, data: vec![m.output.clamp(1, 4)] });
                }
                _ => {}
            }
        }
    }

    // 8. Model-Specific Bank 0x20 Lighting & Charging Dock Registers (ZERO cross-model leakage!)
    match model {
        ControllerModelId::GamesirG7Pro8k => {
            if let Some(hr) = &p.home_ring {
                let bri = if p.eco_mode { 0 } else { hr.brightness.min(100) };
                let mode = if p.eco_mode { 0 } else { hr.mode };
                writes.push(GameSirRegWrite {
                    bank: gamesir_bank::LIGHT,
                    addr: 0x0000,
                    data: vec![mode, bri],
                });
                let mut qbuf = Vec::with_capacity(16);
                for q in hr.quadrants {
                    qbuf.extend_from_slice(&encode_gamesir_home_ring_quad(q));
                }
                writes.push(GameSirRegWrite {
                    bank: gamesir_bank::LIGHT,
                    addr: 0x000C,
                    data: qbuf,
                });
                writes.push(GameSirRegWrite {
                    bank: gamesir_bank::LIGHT,
                    addr: 0x00A0,
                    data: vec![
                        u8::from(hr.auto_onoff),
                        hr.sleep_minutes,
                        hr.dock_led_mode,
                        if p.eco_mode { 0 } else { hr.dock_led_brightness.min(100) },
                    ],
                });
            }
        }
        ControllerModelId::GamesirG7Pro => {
            if let Some(auto) = p.dock_auto_onoff {
                writes.push(GameSirRegWrite {
                    bank: gamesir_bank::LIGHT,
                    addr: 0x01F6,
                    data: vec![u8::from(auto), p.dock_sleep_minutes.unwrap_or(10)],
                });
            }
            if let Some(bri) = p.dock_led_brightness {
                writes.push(GameSirRegWrite {
                    bank: gamesir_bank::LIGHT,
                    addr: 0x01F9,
                    data: vec![if p.eco_mode { 0 } else { bri.min(100) }],
                });
            }
        }
        _ => {}
    }

    writes
}

/// Decodes an onboard profile bank buffer for any native GameSir `0xFFF0` HID controller
/// (`Cyclone 2`, `G7 Pro 8K PC`, `Tarantula Pro 8K`) using each model's exact verified register map.
pub fn decode_gamesir_profile_for_model(
    model: ControllerModelId,
    raw: &[u8],
) -> Result<GameSirGameProfile, String> {
    if !matches!(
        model,
        ControllerModelId::GamesirG7Pro8k | ControllerModelId::GamesirTarantulaPro8k
    ) {
        return decode_gamesir_game_profile(raw);
    }

    let shift: usize = if model == ControllerModelId::GamesirTarantulaPro8k {
        0x034D
    } else {
        0
    };
    let min_needed = 0x0410 + shift;
    if raw.len() < min_needed {
        return Err(format!(
            "GameSir 8K bank buffer too short: need at least {min_needed} bytes, got {}",
            raw.len()
        ));
    }

    let mut prof = GameSirGameProfile::default();
    let name_raw = &raw[0..32];
    let end = name_raw.iter().position(|&b| b == 0).unwrap_or(32);
    prof.name = String::from_utf8_lossy(&name_raw[..end]).trim().to_string();

    prof.fun.motors.left = raw[0x0020].min(100);
    prof.fun.motors.right = raw[0x0021].min(100);
    prof.fun.report_rate = raw[0x002E].min(5);

    let read_be16_pct = |off: usize| -> u8 {
        let v = u16::from_be_bytes([raw[off], raw[off + 1]]).min(1000);
        ((v + 5) / 10).min(100) as u8
    };

    // Decode 16 standard button slots (same 7-byte header layout at 0x0042..0x00B1)
    let btn_addrs: [usize; 16] = [
        0x0042, 0x0049, 0x0050, 0x0057, 0x005E, 0x0065, 0x006C, 0x0073, 0x007A, 0x0081, 0x0088,
        0x008F, 0x0096, 0x009D, 0x00A4, 0x00AB,
    ];
    for (idx, addr) in btn_addrs.into_iter().enumerate() {
        prof.buttons[idx] = GameSirKeyMapping {
            map_enabled: (raw[addr] & 1) != 0,
            map_to: [raw[addr + 1], raw[addr + 2], raw[addr + 3]],
            turbo_enabled: (raw[addr + 4] & 1) != 0,
            turbo_speed: raw[addr + 5].min(30),
            toggle: (raw[addr + 6] & 1) != 0,
        };
    }

    // Decode L4 (0x00B2) and R4 (0x015B) back-button remap + macro headers
    let decode_paddle = |base: usize| -> GameSirBackButton {
        let mapping = GameSirKeyMapping {
            map_enabled: (raw[base] & 1) != 0,
            map_to: [raw[base + 1], raw[base + 2], raw[base + 3]],
            turbo_enabled: false,
            turbo_speed: 0,
            toggle: (raw[base + 4] & 1) != 0,
        };
        let m_base = base + 5;
        let enabled = (raw[m_base] & 1) != 0;
        let flags = raw[m_base + 1];
        let loop_ms = u16::from(raw[m_base + 2]) * 100;
        let count = usize::from(raw[m_base + 3]).min(30);
        let mut steps = Vec::with_capacity(count);
        for i in 0..count {
            let s_off = m_base + 4 + i * 5;
            if s_off + 4 < raw.len() {
                steps.push(GameSirMacroStep {
                    key: raw[s_off],
                    hold_ms: u16::from_be_bytes([raw[s_off + 1], raw[s_off + 2]]),
                    delay_ms: u16::from_be_bytes([raw[s_off + 3], raw[s_off + 4]]),
                });
            }
        }
        GameSirBackButton {
            mapping,
            macro_cfg: GameSirMacro {
                enabled,
                hold_to_trigger: (flags & 1) != 0,
                loop_enabled: (flags & 2) != 0,
                loop_ms,
                steps,
            },
        }
    };
    prof.l4 = decode_paddle(0x00B2);
    prof.r4 = decode_paddle(0x015B);

    // Decode LT @ 0x0357 + shift and RT @ +0x20 (16-bit BE x10 deadzones, hair trigger, 3-pt curve)
    let decode_trig_8k = |base: usize| -> GameSirTriggerConfig {
        let hair_status = raw[base + 0x0D];
        let c_off = base + 0x11;
        GameSirTriggerConfig {
            mapping: GameSirKeyMapping::default(),
            deadzone: GameSirDeadzone {
                enabled: true,
                start: read_be16_pct(base),
                end: read_be16_pct(base + 2),
                anti_start: read_be16_pct(base + 4),
                anti_end: read_be16_pct(base + 6),
            },
            hair_trigger: GameSirHairTrigger {
                enabled: (hair_status & 0x80) != 0,
                mode: hair_status & 0x03,
                start: raw[base + 0x0E].clamp(1, 100),
                end: raw[base + 0x0F].clamp(1, 100),
            },
            curve: GameSirCurve {
                enabled: (raw[c_off] & 1) != 0,
                curve_type: raw[c_off + 1],
                curvature: 50,
                points: [
                    [raw[c_off + 2], raw[c_off + 3]],
                    [raw[c_off + 4], raw[c_off + 5]],
                    [raw[c_off + 6], raw[c_off + 7]],
                    [210, 210],
                    [255, 255],
                ],
            },
        }
    };
    prof.lt = decode_trig_8k(0x0357 + shift);
    prof.rt = decode_trig_8k(0x0377 + shift);

    // Decode LS @ 0x0395 + shift and RS @ +0x24 (raw mode, 16-bit BE x10 DZ, full 5-pt curve)
    let decode_stick_8k = |base: usize, output: u8| -> GameSirStickConfig {
        let c_off = base + 0x0B; // 0x03A0 when base == 0x0395
        GameSirStickConfig {
            enabled: true,
            square: raw[base] & 1,
            deadzone: GameSirDeadzone {
                enabled: true,
                start: read_be16_pct(base + 2),
                end: read_be16_pct(base + 4),
                anti_start: read_be16_pct(base + 6),
                anti_end: read_be16_pct(base + 8),
            },
            curve: GameSirCurve {
                enabled: (raw[c_off] & 1) != 0,
                curve_type: raw[c_off + 1],
                curvature: 50,
                points: [
                    [raw[c_off + 2], raw[c_off + 3]],
                    [raw[c_off + 4], raw[c_off + 5]],
                    [raw[c_off + 6], raw[c_off + 7]],
                    [raw[c_off + 8], raw[c_off + 9]],
                    [raw[c_off + 10], raw[c_off + 11]],
                ],
            },
            map: GameSirAxisMapping::for_output(output),
        }
    };
    prof.left_stick = decode_stick_8k(0x0395 + shift, 1);
    prof.right_stick = decode_stick_8k(0x03B9 + shift, 2);

    // Decode Aim Gyro @ 0x03DC + shift and Tilt Gyro @ 0x0405 + shift (stride 0x29)
    let decode_gyro_8k = |base: usize, default_out: u8| -> GameSirMotionConfig {
        let mut cfg = GameSirMotionConfig::for_output(default_out);
        if base + 0x28 < raw.len() {
            cfg.activation = raw[base].min(3);
            cfg.activation_key = raw[base + 1];
            cfg.active_axis = raw[base + 4];
            cfg.deadzone.start = raw[base + 0x07].min(100);
            cfg.deadzone.end = read_be16_pct(base + 0x08);
            cfg.deadzone.anti_start = raw[base + 0x0B].min(100);
            cfg.deadzone.anti_end = read_be16_pct(base + 0x0C);
            cfg.map.flip_x = (raw[base + 0x1E] & 1) != 0;
            cfg.map.flip_y = (raw[base + 0x1D] & 1) != 0;
            cfg.map.axis_ratio = raw[base + 0x1F].min(100);
            cfg.map.output = raw[base + 0x21].clamp(1, 4);
            cfg.map.mouse_dpi = raw[base + 0x28].min(100);
        }
        cfg
    };
    prof.gyro_aim = decode_gyro_8k(0x03DC + shift, 1);
    prof.gyro_tilt = decode_gyro_8k(0x03DC + 0x29 + shift, 2);

    Ok(prof)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_full_payload(model: ControllerModelId) -> GameSirFullApplyPayload {
        GameSirFullApplyPayload {
            model_id: model,
            bank: 2,
            eco_mode: false,
            polling_hz: 8000,
            stick_resolution_shared: Some(11),
            stick_resolution_l: Some(10),
            stick_resolution_r: Some(12),
            stick_sens_l: Some(60),
            stick_sens_r: Some(70),
            vib_left: 80,
            vib_right: 65,
            vib_trig_left: 50,
            vib_trig_right: 55,
            trig_force_l: true,
            trig_sync_l: false,
            trig_force_r: false,
            trig_sync_r: true,
            left_stick_raw: true,
            right_stick_raw: false,
            ls_invert_x: false,
            ls_invert_y: false,
            rs_invert_x: false,
            rs_invert_y: true,
            ls_dz_min_x10: 35, // 3.5%
            ls_dz_max_x10: 1000,
            ls_adz_min_x10: 25,
            ls_adz_max_x10: 1000,
            rs_dz_min_x10: 20, // 2.0%
            rs_dz_max_x10: 1000,
            rs_adz_min_x10: 15,
            rs_adz_max_x10: 1000,
            lt_dz_min_x10: 50,
            lt_dz_max_x10: 950,
            lt_adz_min_x10: 0,
            lt_adz_max_x10: 1000,
            rt_dz_min_x10: 40,
            rt_dz_max_x10: 920,
            rt_adz_min_x10: 0,
            rt_adz_max_x10: 1000,
            ls_curve_pts: vec![[40, 20], [85, 65], [128, 128], [175, 195], [220, 240]],
            rs_curve_pts: vec![[40, 30], [85, 75], [128, 128], [175, 190], [220, 235]],
            lt_curve_pts: vec![[40, 50], [128, 150], [215, 240]],
            rt_curve_pts: vec![[40, 55], [128, 160], [215, 245]],
            lt_hair_mode: 1,
            lt_hair_start: 5,
            lt_hair_end: 95,
            rt_hair_mode: 2,
            rt_hair_start: 10,
            rt_hair_end: 80,
            dpad_diagonal_lock: true,
            xinput_abxy_swap: false,
            switch_abxy_swap: true,
            remaps: vec![("A".into(), [10, 0, 0]), ("R4".into(), [9, 10, 0])],
            turbo_hz: vec![("A".into(), 15)],
            macros: vec![
                GameSirPaddleMacroWrite {
                    slot_name: "L4".into(),
                    enabled: true,
                    hold_to_trigger: false,
                    loop_enabled: false,
                    loop_ms: 0,
                    steps: vec![GameSirMacroStep { key: 9, hold_ms: 45, delay_ms: 60 }],
                },
                GameSirPaddleMacroWrite {
                    slot_name: "L5".into(),
                    enabled: true,
                    hold_to_trigger: true,
                    loop_enabled: false,
                    loop_ms: 0,
                    steps: vec![GameSirMacroStep { key: 10, hold_ms: 30, delay_ms: 50 }],
                },
                GameSirPaddleMacroWrite {
                    slot_name: "T3".into(),
                    enabled: true,
                    hold_to_trigger: false,
                    loop_enabled: true,
                    loop_ms: 200,
                    steps: vec![GameSirMacroStep { key: 11, hold_ms: 40, delay_ms: 40 }],
                },
            ],
            gyro_aim: Some(GameSirMotionWrite {
                activation: 1,
                act_keys: [0x13, 0, 0],
                x_axis_mode: 1,
                dz_start: 5,
                dz_end: 100,
                adz_start: 0,
                adz_end: 100,
                invert_roll: false,
                invert_y: true,
                invert_yaw: false,
                xy_scale: 55,
                output: 2,
                sensitivity: 65,
            }),
            gyro_tilt: None,
            cyclone_light: None,
            cyclone_light_playing: true,
            cyclone_freeze_frame: 1,
            home_ring: Some(GameSirHomeRingConfig::default()),
            dock_auto_onoff: Some(true),
            dock_sleep_minutes: Some(15),
            dock_led_brightness: Some(75),
        }
    }

    #[test]
    fn compiles_exact_g7_pro_8k_high_rate_and_home_ring_registers() {
        let p = sample_full_payload(ControllerModelId::GamesirG7Pro8k);
        let ws = compile_gamesir_register_writes(ControllerModelId::GamesirG7Pro8k, &p);
        // 8000 Hz poll @ 0x002E = code 5, shared resolution 11-bit -> 12-11=1 @ 0x0030
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x002E && w.data == [5]));
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x0030 && w.data == [1]));
        // 16-bit BE LS deadzone 3.5% (35 = 0x0023) @ 0x0397 (NOT Cyclone 0x0229!)
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x0397 && w.data[0..2] == [0x00, 0x23]));
        // 12-byte 5-point LS curve @ 0x03A0
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x03A0 && w.data.len() == 12));
        // L5 macro @ 0x0204 + 5 = 0x0209
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x0209 && w.data[0] == 1 && w.data[3] == 1));
        // Aim gyro @ 0x03DC
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x03DC && w.data[0] == 1));
        // Home Ring Bank 0x20 @ 0x000C (16 bytes) & Dock @ 0x00A0 (4 bytes)
        assert!(ws.iter().any(|w| w.bank == 0x20 && w.addr == 0x000C && w.data.len() == 16));
        assert!(ws.iter().any(|w| w.bank == 0x20 && w.addr == 0x00A0 && w.data.len() == 4));
    }

    #[test]
    fn compiles_exact_tarantula_pro_8k_shifted_registers_and_9_buttons() {
        let p = sample_full_payload(ControllerModelId::GamesirTarantulaPro8k);
        let ws = compile_gamesir_register_writes(ControllerModelId::GamesirTarantulaPro8k, &p);
        // Shifted +0x34D: LS DZ @ 0x0397 + 0x34D = 0x06E4, Aim gyro @ 0x03DC + 0x34D = 0x0729
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x06E4 && w.data[0..2] == [0x00, 0x23]));
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x0729 && w.data[0] == 1));
        // T3 macro @ 0x05FA + 5 = 0x05FF
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x05FF && w.data[0] == 1));
        // ZERO Bank 0x20 RGB writes!
        assert!(ws.iter().all(|w| w.bank != 0x20));
    }

    #[test]
    fn compiles_exact_g7_pro_and_g7_se_without_rgb_or_wrong_gyro() {
        let p_pro = sample_full_payload(ControllerModelId::GamesirG7Pro);
        let ws_pro = compile_gamesir_register_writes(ControllerModelId::GamesirG7Pro, &p_pro);
        // 4 motors + trigger Force/Sync flags @ 0x0020 (6 bytes)
        assert!(ws_pro.iter().any(|w| w.bank == 2 && w.addr == 0x0020 && w.data == [80, 65, 50, 55, 1, 2]));
        // Independent stick resolution L/R @ 0x0032 / 0x0052
        assert!(ws_pro.iter().any(|w| w.bank == 2 && w.addr == 0x0032 && w.data == [2]));
        assert!(ws_pro.iter().any(|w| w.bank == 2 && w.addr == 0x0052 && w.data == [0]));
        // Dock Bank 0x20 @ 0x01F6 & 0x01F9 (NO RGB at 0x0000!)
        assert!(ws_pro.iter().any(|w| w.bank == 0x20 && w.addr == 0x01F6 && w.data == [1, 15]));
        assert!(ws_pro.iter().any(|w| w.bank == 0x20 && w.addr == 0x01F9 && w.data == [75]));
        assert!(ws_pro.iter().all(|w| !(w.bank == 0x20 && w.addr < 0x01F0)));

        let mut p_se = sample_full_payload(ControllerModelId::GamesirG7Se);
        p_se.bank = 4; // Must clamp to 3!
        let ws_se = compile_gamesir_register_writes(ControllerModelId::GamesirG7Se, &p_se);
        assert!(ws_se.iter().all(|w| w.bank == 3)); // Clamped to bank 3, ZERO Bank 0x20!
        assert!(ws_se.iter().all(|w| w.addr < 0x0190)); // ZERO Gyro writes!
    }

    #[test]
    fn compiles_exact_cyclone2_8bit_registers_and_3pt_curves() {
        let mut p = sample_full_payload(ControllerModelId::GamesirCyclone2);
        p.polling_hz = 1000;
        let ws = compile_gamesir_register_writes(ControllerModelId::GamesirCyclone2, &p);
        // 1000 Hz poll @ 0x002E = code 2
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x002E && w.data == [2]));
        // 8-bit LT deadzone @ 0x01F1 (5%, 95%, 0%, 100%) & 10-byte 3-pt curve @ 0x01FE
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x01F1 && w.data == [5, 95, 0, 100]));
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x01FE && w.data.len() == 10));
        // 8-bit LS deadzone @ 0x0229 (3.5% -> rounded 4%) & 10-byte 3-pt curve @ 0x022E
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x0229 && w.data[0] == 4));
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x022E && w.data.len() == 10));
        // L4 macro @ 0x00B2 + 5 = 0x00B7 (L5 & T3 ignored on Cyclone 2)
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x00B7 && w.data[0] == 1));
        assert!(ws.iter().all(|w| w.addr != 0x0209 && w.addr != 0x05FF));
        // Aim gyro @ 0x0266
        assert!(ws.iter().any(|w| w.bank == 2 && w.addr == 0x0266 && w.data[0] == 1));
    }

    #[test]
    fn maps_verified_gamesir_pids() {
        assert_eq!(
            gamesir_device_from_vid_pid(GAMESIR_VID, 0x1053).unwrap().model_id,
            ControllerModelId::GamesirCyclone2
        );
        assert_eq!(
            gamesir_device_from_vid_pid(GAMESIR_VID, 0x100B).unwrap().model_id,
            ControllerModelId::GamesirCyclone2
        );
        assert_eq!(
            gamesir_device_from_vid_pid(GAMESIR_VID, 0x10C6).unwrap().model_id,
            ControllerModelId::GamesirG7Pro8k
        );
        assert_eq!(
            gamesir_device_from_vid_pid(GAMESIR_VID, 0x109B).unwrap().model_id,
            ControllerModelId::GamesirG7Pro
        );
        assert_eq!(
            gamesir_device_from_vid_pid(GAMESIR_VID, 0x103D).unwrap().model_id,
            ControllerModelId::GamesirTarantulaPro8k
        );
        assert_eq!(
            gamesir_device_from_vid_pid(GAMESIR_VID, 0x1010).unwrap().model_id,
            ControllerModelId::GamesirG7Se
        );
    }

    #[test]
    fn roundtrips_635_byte_light_profile() {
        let mut p = GameSirLightProfile::default();
        p.active_animation = 2;
        p.raise_to_wake = true;
        p.standby_minutes = 5;
        p.animations[1] = gamesir_light_preset("rainbow", "#EF4444", 80, 12);
        let raw = encode_gamesir_light_profile(&p);
        assert_eq!(raw.len(), GAMESIR_LIGHT_PROFILE_SIZE);
        let dec = decode_gamesir_light_profile(&raw).expect("decode light");
        assert_eq!(p, dec);
    }

    #[test]
    fn roundtrips_680_byte_game_profile() {
        let mut p = GameSirGameProfile::default();
        p.name = "Apex 8K".into();
        p.fun.report_rate = gamesir_report_rate_code(8000);
        p.fun.dpad_diagonal_lock = true;
        p.buttons[8].map_enabled = true;
        p.buttons[8].map_to = [10, 0, 0];
        p.l4.macro_cfg.enabled = true;
        p.l4.macro_cfg.steps = vec![GameSirMacroStep {
            key: 9,
            hold_ms: 45,
            delay_ms: 60,
        }];
        p.lt.hair_trigger = GameSirHairTrigger {
            enabled: true,
            mode: 1,
            start: 10,
            end: 15,
        };
        let raw = encode_gamesir_game_profile(&p);
        assert_eq!(raw.len(), GAMESIR_GAME_PROFILE_SIZE);
        let dec = decode_gamesir_game_profile(&raw).expect("decode game");
        assert_eq!(p, dec);
    }

    #[test]
    fn roundtrips_g7_8k_home_ring_quad_be16_hue() {
        let q = GameSirHomeRingQuad { hue: 359, sat: 88, bright: 100 };
        let enc = encode_gamesir_home_ring_quad(q);
        assert_eq!(enc, [0x01, 0x67, 88, 100]);
        assert_eq!(decode_gamesir_home_ring_quad(&enc), q);
    }

    #[test]
    fn roundtrips_g7_pro_8k_and_tarantula_pro_8k_read_bank_decoders() {
        for model in [
            ControllerModelId::GamesirG7Pro8k,
            ControllerModelId::GamesirTarantulaPro8k,
        ] {
            let p = sample_full_payload(model);
            let writes = compile_gamesir_register_writes(model, &p);
            let mut buf = vec![0u8; gamesir_model_profile_size(model)];
            for w in writes {
                if w.bank == p.bank {
                    let s = usize::from(w.addr);
                    let e = s + w.data.len();
                    if e <= buf.len() {
                        buf[s..e].copy_from_slice(&w.data);
                    }
                }
            }
            let dec = decode_gamesir_profile_for_model(model, &buf).expect("decode 8K bank");
            assert_eq!(dec.fun.motors.left, 80);
            assert_eq!(dec.fun.motors.right, 65);
            assert_eq!(gamesir_report_rate_hz(dec.fun.report_rate), 8000);
            assert_eq!(dec.left_stick.square, 1);
            assert_eq!(dec.left_stick.deadzone.start, 4); // 3.5% -> 4% rounded
            assert_eq!(dec.lt.deadzone.start, 5);
            assert_eq!(dec.lt.deadzone.end, 95);
            assert!(dec.lt.hair_trigger.enabled);
            assert_eq!(dec.gyro_aim.activation, 1);
            assert_eq!(dec.gyro_aim.map.mouse_dpi, 65);
        }
    }

    #[test]
    fn parses_utf16le_firmware_version() {
        let raw = [
            0x10, 0x0A, 0x30, 0x00, 0x33, 0x00, 0x35, 0x00, 0x36, 0x00, 0x30, 0x00, 0x31, 0x00,
            0x32, 0x00, 0x31, 0x00,
        ];
        let v = parse_gamesir_fw_version(&raw);
        assert_eq!(v.controller, "3.5.6");
        assert_eq!(v.dongle, "1.2.1");
    }

    #[test]
    fn decodes_gamesir_0x12_and_g7pro_battery_accurately_and_rejects_empty_frames() {
        let mut empty = [0u8; 64];
        empty[0] = GAMESIR_STATE_REPORT_ID;
        assert!(!is_populated_gamesir_state_report(&empty));
        assert!(parse_gamesir_state_report(&empty).is_none());

        let mut live = [0u8; 64];
        live[0] = GAMESIR_STATE_REPORT_ID;
        live[1] = 128;
        live[2] = 128;
        live[3] = 128;
        live[4] = 128;
        live[35] = 0x01; // charging bit 0
        live[36] = 4; // true 4% battery, must NOT be multiplied by 20 into 80%
        let st = parse_gamesir_state_report(&live).expect("populated 0x12 report");
        assert_eq!(
            gamesir_decode_battery_and_charging(
                Some(ControllerModelId::GamesirCyclone2),
                st.charge_state,
                st.battery_level
            ),
            (Some(4), true)
        );
        assert_eq!(
            gamesir_decode_battery_and_charging(
                Some(ControllerModelId::GamesirCyclone2),
                0x00,
                83
            ),
            (Some(83), false)
        );
        assert_eq!(
            gamesir_decode_battery_and_charging(
                Some(ControllerModelId::GamesirG7Se),
                0x00,
                100
            ),
            (None, false)
        );

        let mut g7p = [0u8; 64];
        g7p[0] = GAMESIR_RESPONSE_REPORT_ID;
        g7p[3] = 0xA2;
        g7p[4] = 0xE0;
        g7p[5] = 128;
        g7p[32] = 1;
        g7p[33] = 67;
        assert_eq!(parse_gamesir_g7pro_battery_report(&g7p), Some((67, true)));
    }
}
