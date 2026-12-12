use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const PFP_MAX_WIDTH: u32 = 64;
pub const PFP_MAX_HEIGHT: u32 = 64;
pub const PFP_MAX_FRAMES: u32 = 40;
pub const PFP_MAX_BYTES: usize = 1_000_000;

const PNG_SIG: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
const GIF87_SIG: &[u8; 6] = b"GIF87a";
const GIF89_SIG: &[u8; 6] = b"GIF89a";

#[derive(Debug, Error)]
pub enum ModerationError {
    #[error("Private messages are disabled; Voltgeist Community supports Public Chat only.")]
    PrivateMessagesDisabled,
    #[error("{0}")]
    InvalidAvatar(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AvatarValidationResult {
    pub ok: bool,
    pub format: Option<String>,
    pub width: u32,
    pub height: u32,
    pub frames: u32,
    pub message: String,
}

pub fn reject_private_message() -> Result<(), ModerationError> {
    Err(ModerationError::PrivateMessagesDisabled)
}

fn has_disallowed_markup(bytes: &[u8]) -> bool {
    let prefix_len = bytes.len().min(512);
    let sample = String::from_utf8_lossy(&bytes[..prefix_len]).to_ascii_lowercase();
    sample.contains("<svg")
        || sample.contains("<?xml")
        || sample.contains("<script")
        || sample.contains("<html")
}

fn count_gif_frames(bytes: &[u8]) -> Result<(u32, u32, u32), String> {
    if bytes.len() < 14 {
        return Err("GIF header is truncated".into());
    }
    let width = u32::from(u16::from_le_bytes([bytes[6], bytes[7]]));
    let height = u32::from(u16::from_le_bytes([bytes[8], bytes[9]]));
    if width == 0 || height == 0 || width > PFP_MAX_WIDTH || height > PFP_MAX_HEIGHT {
        return Err(format!(
            "GIF dimensions {width}x{height} exceed {PFP_MAX_WIDTH}x{PFP_MAX_HEIGHT}"
        ));
    }

    let packed = bytes[10];
    let mut pos = 13usize;
    if (packed & 0x80) != 0 {
        let gct_len = 3usize * (1usize << ((packed & 0x07) + 1));
        pos = pos.saturating_add(gct_len);
    }

    let mut frames: u32 = 0;
    while pos < bytes.len() {
        match bytes[pos] {
            0x3B => break, // GIF Trailer
            0x2C => {
                // Image Descriptor: 10 bytes header
                if pos + 10 > bytes.len() {
                    return Err("Malformed GIF image descriptor".into());
                }
                frames = frames.saturating_add(1);
                if frames > PFP_MAX_FRAMES {
                    return Err(format!(
                        "GIF animation exceeds {PFP_MAX_FRAMES} frame cap ({frames} frames found)"
                    ));
                }
                let local_packed = bytes[pos + 9];
                pos += 10;
                if (local_packed & 0x80) != 0 {
                    let lct_len = 3usize * (1usize << ((local_packed & 0x07) + 1));
                    pos = pos.saturating_add(lct_len);
                }
                if pos >= bytes.len() {
                    return Err("Truncated GIF image LZW stream".into());
                }
                pos += 1; // LZW minimum code size
                while pos < bytes.len() {
                    let sub_len = usize::from(bytes[pos]);
                    pos += 1;
                    if sub_len == 0 {
                        break;
                    }
                    pos = pos.saturating_add(sub_len);
                }
            }
            0x21 => {
                // Extension block: introducer (0x21), label, then sub-blocks
                if pos + 2 >= bytes.len() {
                    return Err("Truncated GIF extension block".into());
                }
                pos += 2;
                while pos < bytes.len() {
                    let sub_len = usize::from(bytes[pos]);
                    pos += 1;
                    if sub_len == 0 {
                        break;
                    }
                    pos = pos.saturating_add(sub_len);
                }
            }
            _ => {
                pos += 1;
            }
        }
    }

    if frames == 0 {
        return Err("GIF contains 0 image frames".into());
    }

    Ok((width, height, frames))
}

pub fn validate_avatar_bytes(bytes: &[u8]) -> AvatarValidationResult {
    if bytes.len() < 16 {
        return AvatarValidationResult {
            ok: false,
            format: None,
            width: 0,
            height: 0,
            frames: 0,
            message: "Avatar payload is empty or too short".into(),
        };
    }
    if bytes.len() > PFP_MAX_BYTES {
        return AvatarValidationResult {
            ok: false,
            format: None,
            width: 0,
            height: 0,
            frames: 0,
            message: format!("Avatar exceeds {} byte limit", PFP_MAX_BYTES),
        };
    }
    if has_disallowed_markup(bytes) {
        return AvatarValidationResult {
            ok: false,
            format: None,
            width: 0,
            height: 0,
            frames: 0,
            message: "Blocked active markup/SVG in creator avatar".into(),
        };
    }

    if bytes.starts_with(PNG_SIG) {
        if bytes.len() < 33 || &bytes[12..16] != b"IHDR" {
            return AvatarValidationResult {
                ok: false,
                format: Some("png".into()),
                width: 0,
                height: 0,
                frames: 0,
                message: "Malformed PNG IHDR header".into(),
            };
        }
        let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        if width == 0 || height == 0 || width > PFP_MAX_WIDTH || height > PFP_MAX_HEIGHT {
            return AvatarValidationResult {
                ok: false,
                format: Some("png".into()),
                width,
                height,
                frames: 1,
                message: format!(
                    "PNG dimensions {width}x{height} exceed {PFP_MAX_WIDTH}x{PFP_MAX_HEIGHT}"
                ),
            };
        }
        return AvatarValidationResult {
            ok: true,
            format: Some("png".into()),
            width,
            height,
            frames: 1,
            message: format!("Valid PNG avatar ({width}x{height})"),
        };
    }

    if bytes.starts_with(GIF87_SIG) || bytes.starts_with(GIF89_SIG) {
        return match count_gif_frames(bytes) {
            Ok((width, height, frames)) => AvatarValidationResult {
                ok: true,
                format: Some("gif".into()),
                width,
                height,
                frames,
                message: format!("Valid GIF avatar ({width}x{height}, {frames} frame(s))"),
            },
            Err(err) => AvatarValidationResult {
                ok: false,
                format: Some("gif".into()),
                width: 0,
                height: 0,
                frames: 0,
                message: err,
            },
        };
    }

    AvatarValidationResult {
        ok: false,
        format: None,
        width: 0,
        height: 0,
        frames: 0,
        message: "Only 64x64 PNG or GIF (<= 40 frames) avatars are allowed".into(),
    }
}
