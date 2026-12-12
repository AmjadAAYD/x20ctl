use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

pub const SCREEN_WIDTH: u32 = 160;
pub const SCREEN_HEIGHT: u32 = 80;
pub const SCREEN_FRAME_BYTES: usize = (SCREEN_WIDTH as usize) * (SCREEN_HEIGHT as usize) * 2;
pub const SCREEN_MAX_UPLOAD_BYTES: usize = 3_145_728;

pub const SCREEN_ASSET_ADDRESS: u32 = 0x0041_0000;
pub const SCREEN_METADATA_ADDRESS: u32 = 0x0040_0000;
pub const SCREEN_MODEL_MAGIC: u32 = 0x1971_7589;
pub const SCREEN_X20_PRO_MAGIC: u32 = 0x1971_1650;

/// DIYTool chip table (`DAT_00431080`) matching Voltgeist `ScreenProtocol.KnownChips`.
pub const SCREEN_KNOWN_CHIPS: &[u32] = &[
    0x1971_7589,
    0x1971_1650,
    0x1971_0680,
    0x1971_1630,
    0x1971_3630,
    0x1971_168a,
    0x1971_168b,
    0x1971_168c,
    0x1971_168d,
    0x1971_268a,
    0x1971_268b,
    0x1971_2690,
    0x1971_268c,
    0x1971_268d,
    0x1971_7689,
    0x1971_2650,
    0x1971_7790,
];

/// Verified >= 8 MiB NOR flash IDs including X20 Pro ZB25VQ64 (`0x5E4017`) and W25Q128 (`0xEF4018`).
pub const SCREEN_SUPPORTED_FLASH: &[u32] = &[
    0xef4017, 0xba3217, 0xf83217, 0xef6017, 0x856017, 0x5e4017, 0x684017, 0xef4018, 0xef6018,
    0x856018, 0x5e4018, 0xc84018, 0x0b4018, 0x852018, 0x201985, 0x684018, 0x522217, 0x522118,
    0x1c7018, 0xef4019, 0xc84019, 0xef4020, 0x0b4019, 0xc22019,
];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ScreenTemplateKind {
    ObsidianTag,
    CyberHorizon,
    PulseWave,
    StudioRing,
    StarfieldWarp,
    PlasmaHalo,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ScreenProject {
    pub version: u8,
    pub source_name: String,
    pub template: ScreenTemplateKind,
    pub label_text: String,
    pub accent_hex: String,
    pub fit_mode: String,
    pub rotation_deg: u16,
    pub zoom: f32,
    pub pan_x: f32,
    pub pan_y: f32,
    pub brightness: f32,
    pub contrast: f32,
    pub animated: bool,
    pub fps: u8,
    pub max_frames: u16,
}

impl Default for ScreenProject {
    fn default() -> Self {
        Self {
            version: 1,
            source_name: "Obsidian Tag".into(),
            template: ScreenTemplateKind::ObsidianTag,
            label_text: "X20 PRO".into(),
            accent_hex: "#3D8BFF".into(),
            fit_mode: "fill".into(),
            rotation_deg: 0,
            zoom: 1.0,
            pan_x: 0.0,
            pan_y: 0.0,
            brightness: 0.0,
            contrast: 1.0,
            animated: true,
            fps: 10,
            max_frames: 24,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenComProbeResult {
    pub detected_ports: Vec<String>,
    pub white_flash_ready: bool,
    pub hint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenUploadReport {
    pub ok: bool,
    pub port_name: String,
    pub chip_magic: String,
    pub flash_id: String,
    pub bytes_uploaded: usize,
    pub crc_verified: bool,
    pub message: String,
}

/// Exact LT165 / DIYTool CRC-32 (`0xEDB88320`, initial `0`, no final XOR) matching `ScreenCodec.Crc`.
pub fn screen_crc32(data: &[u8]) -> u32 {
    let mut crc: u32 = 0;
    for &b in data {
        crc ^= u32::from(b);
        for _ in 0..8 {
            crc = (crc >> 1) ^ if (crc & 1) != 0 { 0xEDB8_8320 } else { 0 };
        }
    }
    crc
}

pub fn screen_nonce_now() -> u32 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| (d.as_secs() as u32).wrapping_add(d.subsec_millis().wrapping_mul(26)))
        .unwrap_or(0x1234_5678)
}

/// Converts 8-bit RGB888 to big-endian RGB565 matching X20 Pro 160x80 front color display format.
pub fn rgb888_to_rgb565_be(r: u8, g: u8, b: u8) -> [u8; 2] {
    let v: u16 = (((r as u16) & 0xF8) << 8) | (((g as u16) & 0xFC) << 3) | ((b as u16) >> 3);
    v.to_be_bytes()
}

pub fn encode_rgba_frame_rgb565(rgba: &[u8]) -> Result<Vec<u8>, String> {
    let expected = (SCREEN_WIDTH as usize) * (SCREEN_HEIGHT as usize) * 4;
    if rgba.len() != expected {
        return Err(format!(
            "Expected {} RGBA bytes for {}x{} frame, got {}",
            expected,
            SCREEN_WIDTH,
            SCREEN_HEIGHT,
            rgba.len()
        ));
    }
    let mut out = Vec::with_capacity(SCREEN_FRAME_BYTES);
    for px in rgba.chunks_exact(4) {
        out.extend_from_slice(&rgb888_to_rgb565_be(px[0], px[1], px[2]));
    }
    Ok(out)
}

/// Encodes a still 160x80 RGBA frame into the exact X20 Pro LT165 asset blob (`ScreenCodec.EncodeStill`):
/// 90-degree column-major orientation + 12-byte header `[offset=12, height, width, byte_len(u24), 0]`.
pub fn encode_still_screen_asset(rgba: &[u8], width: usize, height: usize) -> Result<Vec<u8>, String> {
    let expected = width
        .checked_mul(height)
        .and_then(|n| n.checked_mul(4))
        .ok_or_else(|| "Invalid screen dimensions".to_string())?;
    if rgba.len() != expected {
        return Err(format!(
            "Expected {expected} RGBA bytes for {width}x{height} image, got {}",
            rgba.len()
        ));
    }
    let pixel_bytes = width * height * 2;
    if pixel_bytes + 12 > SCREEN_MAX_UPLOAD_BYTES {
        return Err("Image exceeds 3 MiB screen limit".into());
    }
    let mut out = vec![0u8; pixel_bytes + 12];
    out[0..4].copy_from_slice(&12u32.to_le_bytes());
    out[4..6].copy_from_slice(&(height as u16).to_le_bytes());
    out[6..8].copy_from_slice(&(width as u16).to_le_bytes());
    out[8] = (pixel_bytes & 0xFF) as u8;
    out[9] = ((pixel_bytes >> 8) & 0xFF) as u8;
    out[10] = ((pixel_bytes >> 16) & 0xFF) as u8;
    out[11] = 0;

    let mut pos = 12usize;
    for y in 0..width {
        for x in 0..height {
            let idx = (x * width + (width - 1 - y)) * 4;
            let be = rgb888_to_rgb565_be(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
            out[pos] = be[0];
            out[pos + 1] = be[1];
            pos += 2;
        }
    }
    Ok(out)
}

fn rgba_to_rotated_words(rgba: &[u8], width: usize, height: usize) -> Result<Vec<u16>, String> {
    let expected = width
        .checked_mul(height)
        .and_then(|n| n.checked_mul(4))
        .ok_or_else(|| "Invalid screen dimensions".to_string())?;
    if rgba.len() != expected {
        return Err(format!(
            "Expected {expected} RGBA bytes for {width}x{height} image, got {}",
            rgba.len()
        ));
    }
    let mut words = Vec::with_capacity(width * height);
    for y in 0..width {
        for x in 0..height {
            let idx = (x * width + (width - 1 - y)) * 4;
            let w: u16 = (((rgba[idx] as u16) & 0xF8) << 8)
                | (((rgba[idx + 1] as u16) & 0xFC) << 3)
                | ((rgba[idx + 2] as u16) >> 3);
            words.push(w);
        }
    }
    Ok(words)
}

fn compress_lt_frame(words: &[u16], rotated_width: usize, rotated_height: usize) -> (Vec<u8>, u8) {
    let mut raw = vec![0u8; words.len() * 2];
    for (i, &w) in words.iter().enumerate() {
        raw[i * 2..i * 2 + 2].copy_from_slice(&w.to_le_bytes());
    }

    let mut blocks: Vec<(Vec<u16>, u8, Vec<u8>)> = Vec::new();
    let mut start = 0usize;
    while start < words.len() {
        let mut palette: Vec<u16> = vec![words[start]];
        let mut lookup: std::collections::HashMap<u16, u8> = std::collections::HashMap::with_capacity(64);
        lookup.insert(words[start], 0);
        let mut end = start + 1;
        while end < words.len() {
            let val = words[end];
            if !lookup.contains_key(&val) {
                if palette.len() >= 256 {
                    break;
                }
                lookup.insert(val, palette.len() as u8);
                palette.push(val);
            }
            end += 1;
        }
        let mut indices = Vec::with_capacity(end - start);
        for &w in &words[start..end] {
            indices.push(*lookup.get(&w).unwrap_or(&0));
        }
        let mut runs: Vec<u8> = Vec::new();
        let mut i = 0usize;
        while i < indices.len() {
            let mut n = 1usize;
            while n < 256 && i + n < indices.len() && indices[i + n] == indices[i] {
                n += 1;
            }
            runs.push((n - 1) as u8);
            runs.push(indices[i]);
            i += n;
        }
        let mode = if runs.len() < indices.len() { 1u8 } else { 0u8 };
        let stream = if mode == 1 { runs } else { indices };
        blocks.push((palette, mode, stream));
        start = end;
        if blocks.len() > 255 {
            return (raw, 0);
        }
    }

    let total_stream: usize = blocks.iter().map(|b| b.2.len()).sum();
    if total_stream >= raw.len() * 7 / 10 {
        return (raw, 0);
    }
    let size = 12 + blocks.len() * 516 + total_stream;
    if (size & 1) != 0 && size >= raw.len() {
        return (raw, 0);
    }
    let mut result = vec![0u8; (size + 1) & !1];
    result[0] = 0x4C;
    result[1] = 0x54;
    result[2..4].copy_from_slice(&(rotated_width as u16).to_le_bytes());
    result[4..6].copy_from_slice(&(rotated_height as u16).to_le_bytes());
    result[6] = blocks.len() as u8;
    result[7] = 3;
    result[8..12].copy_from_slice(&(size as u32).to_le_bytes());

    let mut row = 12usize;
    let mut offset = 12 + 516 * blocks.len();
    for (palette, mode, stream) in &blocks {
        let len = stream.len();
        result[row] = (len & 0xFF) as u8;
        result[row + 1] = ((len >> 8) & 0xFF) as u8;
        result[row + 2] = ((len >> 16) & 0xFF) as u8;
        result[row + 3] = *mode;
        for (pi, &pw) in palette.iter().enumerate() {
            result[row + 4 + pi * 2..row + 6 + pi * 2].copy_from_slice(&pw.to_le_bytes());
        }
        row += 516;
        result[offset..offset + len].copy_from_slice(stream);
        offset += len;
    }
    if (size & 1) != 0 && size < raw.len() {
        result[size] = raw[size];
    }
    (result, 3)
}

fn assemble_animation_parts(parts: &[&(Vec<u8>, u8)], width: usize, height: usize) -> Vec<u8> {
    let payload_size: usize = parts.iter().map(|p| p.0.len()).sum();
    let total = 2 + parts.len() * 16 + payload_size;
    let mut result = vec![0u8; total];
    result[0..2].copy_from_slice(&(parts.len() as u16).to_le_bytes());
    let mut offset = 2 + parts.len() * 16;
    for (i, part) in parts.iter().enumerate() {
        let row = 2 + i * 16;
        result[row..row + 4].copy_from_slice(&(offset as u32).to_le_bytes());
        result[row + 8..row + 10].copy_from_slice(&(height as u16).to_le_bytes());
        result[row + 10..row + 12].copy_from_slice(&(width as u16).to_le_bytes());
        let len = part.0.len();
        result[row + 12] = (len & 0xFF) as u8;
        result[row + 13] = ((len >> 8) & 0xFF) as u8;
        result[row + 14] = ((len >> 16) & 0xFF) as u8;
        result[row + 15] = part.1;
        result[offset..offset + len].copy_from_slice(&part.0);
        offset += len;
    }
    result
}

/// Encodes a sequence of 160x80 RGBA animation frames into the exact LT165 animated asset blob
/// matching `ScreenCodec.EncodeAnimationFitting`, fitting cleanly within the 3 MiB NOR flash limit.
/// Returns `(asset_bytes, frames_used, effective_delay_ms)`.
pub fn encode_animation_screen_asset_fitting(
    frames: &[Vec<u8>],
    delay_ms: u32,
    width: usize,
    height: usize,
) -> Result<(Vec<u8>, usize, u32), String> {
    if frames.is_empty() || frames.len() > 65535 {
        return Err("Animation must contain 1 to 65535 frames".into());
    }
    let mut compressed: Vec<(Vec<u8>, u8)> = Vec::with_capacity(frames.len());
    for f in frames {
        let words = rgba_to_rotated_words(f, width, height)?;
        compressed.push(compress_lt_frame(&words, height, width));
    }
    let base_delay = delay_ms.clamp(20, 2550);
    for step in 1..=frames.len() {
        let kept: Vec<&(Vec<u8>, u8)> = compressed.iter().step_by(step).collect();
        let total = 2 + kept.len() * 16 + kept.iter().map(|p| p.0.len()).sum::<usize>();
        if total > SCREEN_MAX_UPLOAD_BYTES {
            continue;
        }
        let eff_delay = base_delay.saturating_mul(step as u32).clamp(10, 2550);
        return Ok((assemble_animation_parts(&kept, width, height), kept.len(), eff_delay));
    }
    Err("Not even one animation frame fits the 3 MiB screen flash limit.".into())
}

/// Builds the 4096-byte NOR metadata sector written at `0x400000` (`ScreenCodec.Metadata`).
pub fn encode_screen_metadata(asset: &[u8], animation: bool, delay_ms: u32) -> Result<Vec<u8>, String> {
    if asset.is_empty() || asset.len() > SCREEN_MAX_UPLOAD_BYTES {
        return Err("Invalid screen asset size".into());
    }
    let mut block = vec![0xFFu8; 4096];
    block[0..4].copy_from_slice(&[0x68, 0x45, 0x71, 0x19]);
    let kind: u32 = if animation { 5 } else { 3 };
    block[4..8].copy_from_slice(&kind.to_le_bytes());
    block[8..12].copy_from_slice(&(asset.len() as u32).to_le_bytes());
    block[12..16].copy_from_slice(&screen_crc32(asset).to_le_bytes());
    let header_crc = screen_crc32(&block[0..16]);
    block[16..20].copy_from_slice(&header_crc.to_le_bytes());
    if animation {
        block[20] = (delay_ms / 10).clamp(1, 255) as u8;
    }
    Ok(block)
}

pub fn build_screen_handshake(command: u8, nonce: u32, baud_index: u8, magic: u32) -> [u8; 64] {
    let mut b = [0u8; 64];
    b[0] = 0x4B;
    b[1] = command;
    b[2] = 0x4C;
    b[3] = 0x54;
    b[4..8].copy_from_slice(&nonce.to_le_bytes());
    b[8..12].copy_from_slice(&magic.to_le_bytes());
    let c1 = screen_crc32(&b[0..12]);
    b[8..12].copy_from_slice(&c1.to_le_bytes());
    b[12..16].copy_from_slice(&0x17E8u32.to_le_bytes());
    b[16] = baud_index;
    let c2 = screen_crc32(&b[0..32]);
    b[32..36].copy_from_slice(&c2.to_le_bytes());
    b
}

pub fn validate_screen_handshake(request: &[u8], reply: &[u8], magic: u32) -> bool {
    if request.len() < 16 || reply.len() < 32 || reply[0] != 0x4B {
        return false;
    }
    let mut check = [0u8; 16];
    check.copy_from_slice(&request[0..16]);
    check[8..12].copy_from_slice(&magic.to_le_bytes());
    check[12..16].copy_from_slice(&0x4C54_4F50u32.to_le_bytes());
    let observed = u32::from_le_bytes([reply[1], reply[2], reply[3], reply[4]]);
    observed == screen_crc32(&check)
}

pub fn identify_screen_chip(request: &[u8], reply: &[u8]) -> Option<u32> {
    SCREEN_KNOWN_CHIPS
        .iter()
        .copied()
        .find(|&magic| validate_screen_handshake(request, reply, magic))
}

pub fn build_screen_flash_query() -> [u8; 64] {
    let mut b = [0u8; 64];
    b[0] = 0x6D;
    b[1] = 1;
    b
}

pub fn build_screen_data_packet(address: u32, payload: &[u8], mode: u8) -> Result<Vec<u8>, String> {
    if payload.is_empty() || payload.len() > 2048 || mode > 2 {
        return Err("Invalid screen data packet arguments".into());
    }
    let mut b = vec![0u8; payload.len() + 12];
    b[0] = 0x6C;
    b[1..5].copy_from_slice(&address.to_le_bytes());
    b[5] = mode;
    b[6..8].copy_from_slice(&(payload.len() as u16).to_le_bytes());
    b[8..8 + payload.len()].copy_from_slice(payload);
    let crc = screen_crc32(&b[..b.len() - 4]);
    let end = b.len();
    b[end - 4..end].copy_from_slice(&crc.to_le_bytes());
    Ok(b)
}

pub fn build_screen_crc_query(address: u32, data: &[u8]) -> [u8; 64] {
    let mut b = [0u8; 64];
    b[0] = 0x6E;
    b[1..5].copy_from_slice(&address.to_le_bytes());
    b[5..9].copy_from_slice(&(data.len() as u32).to_le_bytes());
    b[9..13].copy_from_slice(&screen_crc32(data).to_le_bytes());
    let hdr_crc = screen_crc32(&b[0..13]);
    b[13..17].copy_from_slice(&hdr_crc.to_le_bytes());
    b
}

pub fn is_supported_screen_flash(flash_id: u32) -> bool {
    SCREEN_SUPPORTED_FLASH.contains(&flash_id)
}

pub fn probe_screen_com_ports(pnp_ids: &[String]) -> ScreenComProbeResult {
    let mut ports = Vec::new();
    for id in pnp_ids {
        let upper = id.to_ascii_uppercase();
        if upper.contains("VID_EEEF") && upper.contains("PID_268A") {
            ports.push(id.clone());
        }
    }
    let ready = !ports.is_empty();
    let hint = if ready {
        "X20 Pro White Flash Mode (VID_EEEF&PID_268A) detected and ready for transfer.".into()
    } else {
        "Power off X20 Pro, hold M, plug USB until white light turns on (VID_EEEF&PID_268A).".into()
    };
    ScreenComProbeResult {
        detected_ports: ports,
        white_flash_ready: ready,
        hint,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rgb565_encoding_produces_exact_25600_byte_frame() {
        assert_eq!(rgb888_to_rgb565_be(255, 0, 0), [0xF8, 0x00]);
        assert_eq!(rgb888_to_rgb565_be(0, 255, 0), [0x07, 0xE0]);
        assert_eq!(rgb888_to_rgb565_be(0, 0, 255), [0x00, 0x1F]);
        let rgba = vec![0x3Du8; (SCREEN_WIDTH * SCREEN_HEIGHT * 4) as usize];
        let encoded = encode_rgba_frame_rgb565(&rgba).unwrap();
        assert_eq!(encoded.len(), SCREEN_FRAME_BYTES);
    }

    #[test]
    fn still_asset_and_metadata_match_x20_pro_lt165_layout() {
        let rgba = vec![0x80u8; 160 * 80 * 4];
        let asset = encode_still_screen_asset(&rgba, 160, 80).unwrap();
        assert_eq!(asset.len(), 12 + 25_600);
        assert_eq!(&asset[0..4], &12u32.to_le_bytes());
        assert_eq!(&asset[4..6], &80u16.to_le_bytes());
        assert_eq!(&asset[6..8], &160u16.to_le_bytes());

        let meta = encode_screen_metadata(&asset, false, 100).unwrap();
        assert_eq!(meta.len(), 4096);
        assert_eq!(&meta[0..4], &[0x68, 0x45, 0x71, 0x19]);
        assert_eq!(&meta[4..8], &3u32.to_le_bytes());
        assert_eq!(&meta[8..12], &(asset.len() as u32).to_le_bytes());

        let req = build_screen_handshake(0x30, 0x01020304, 9, SCREEN_X20_PRO_MAGIC);
        let mut fake_reply = [0u8; 63];
        fake_reply[0] = 0x4B;
        let mut check = [0u8; 16];
        check.copy_from_slice(&req[0..16]);
        check[8..12].copy_from_slice(&SCREEN_X20_PRO_MAGIC.to_le_bytes());
        check[12..16].copy_from_slice(&0x4C54_4F50u32.to_le_bytes());
        fake_reply[1..5].copy_from_slice(&screen_crc32(&check).to_le_bytes());
        assert_eq!(identify_screen_chip(&req, &fake_reply), Some(SCREEN_X20_PRO_MAGIC));
        assert!(is_supported_screen_flash(0x5E4017));
    }
}
