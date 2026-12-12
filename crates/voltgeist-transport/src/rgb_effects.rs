//! Pure-Rust deterministic RGB effect frame synthesizer for X20 Pro persistent BLE streaming.
//! Drives all 12 live custom effects over 0ms-gap 24-byte KeyLinker `0x37` frames.

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU32, Ordering};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RgbEffectStreamConfig {
    pub effect: String,
    pub color_hex: String,
    pub palette: Vec<String>,
    pub brightness: u8,
    pub speed: u8,
    pub write_cap_hz: u8,
    pub idle_timeout_sec: u16,
    pub audio_style: String,
    pub audio_sensitivity: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LiveRgbFrame {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub brightness_byte: u8,
    pub mode_byte: u8,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct LivePadTelemetry {
    pub stick_mag: f32,
    pub trigger_mag: f32,
    pub any_button_pressed: bool,
    pub idle_secs: f32,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct LiveAudioRgbMetrics {
    pub rms: f32,
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
}

// Lock-free atomic bridge so WASAPI haptics or screen sampler can feed the BLE RGB streamer
static LIVE_AUDIO_PACKED: AtomicU32 = AtomicU32::new(0);
static LIVE_SCREEN_RGB_PACKED: AtomicU32 = AtomicU32::new(0x0038_BDF8);

pub fn publish_live_audio_rgb_metrics(rms: f32, bass: f32, mid: f32, treble: f32) {
    let q = |v: f32| -> u32 { (v.clamp(0.0, 1.0) * 255.0).round() as u32 };
    let packed = q(rms) | (q(bass) << 8) | (q(mid) << 16) | (q(treble) << 24);
    LIVE_AUDIO_PACKED.store(packed, Ordering::Relaxed);
}

pub fn read_live_audio_rgb_metrics() -> LiveAudioRgbMetrics {
    let p = LIVE_AUDIO_PACKED.load(Ordering::Relaxed);
    LiveAudioRgbMetrics {
        rms: (p & 0xFF) as f32 / 255.0,
        bass: ((p >> 8) & 0xFF) as f32 / 255.0,
        mid: ((p >> 16) & 0xFF) as f32 / 255.0,
        treble: ((p >> 24) & 0xFF) as f32 / 255.0,
    }
}

pub fn publish_live_screen_rgb(r: u8, g: u8, b: u8) {
    let packed = (u32::from(r) << 16) | (u32::from(g) << 8) | u32::from(b);
    LIVE_SCREEN_RGB_PACKED.store(packed, Ordering::Relaxed);
}

pub fn read_live_screen_rgb() -> (u8, u8, u8) {
    let p = LIVE_SCREEN_RGB_PACKED.load(Ordering::Relaxed);
    (((p >> 16) & 0xFF) as u8, ((p >> 8) & 0xFF) as u8, (p & 0xFF) as u8)
}

pub fn parse_hex_rgb(hex: &str) -> (u8, u8, u8) {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 {
        let r = u8::from_str_radix(&clean[0..2], 16).unwrap_or(0x3D);
        let g = u8::from_str_radix(&clean[2..4], 16).unwrap_or(0x8B);
        let b = u8::from_str_radix(&clean[4..6], 16).unwrap_or(0xFF);
        (r, g, b)
    } else {
        (0x3D, 0x8B, 0xFF)
    }
}

pub fn hsv_to_rgb(h_deg: f32, s: f32, v: f32) -> (u8, u8, u8) {
    let h = ((h_deg % 360.0) + 360.0) % 360.0;
    let c = v * s;
    let x = c * (1.0 - (((h / 60.0) % 2.0) - 1.0).abs());
    let m = v - c;
    let (r1, g1, b1) = if h < 60.0 {
        (c, x, 0.0)
    } else if h < 120.0 {
        (x, c, 0.0)
    } else if h < 180.0 {
        (0.0, c, x)
    } else if h < 240.0 {
        (0.0, x, c)
    } else if h < 300.0 {
        (x, 0.0, c)
    } else {
        (c, 0.0, x)
    };
    (
        ((r1 + m).clamp(0.0, 1.0) * 255.0).round() as u8,
        ((g1 + m).clamp(0.0, 1.0) * 255.0).round() as u8,
        ((b1 + m).clamp(0.0, 1.0) * 255.0).round() as u8,
    )
}

fn lerp_rgb(a: (u8, u8, u8), b: (u8, u8, u8), t: f32) -> (u8, u8, u8) {
    let u = t.clamp(0.0, 1.0);
    (
        (a.0 as f32 + (b.0 as f32 - a.0 as f32) * u).round() as u8,
        (a.1 as f32 + (b.1 as f32 - a.1 as f32) * u).round() as u8,
        (a.2 as f32 + (b.2 as f32 - a.2 as f32) * u).round() as u8,
    )
}

pub fn evaluate_rgb_effect_frame(
    cfg: &RgbEffectStreamConfig,
    elapsed_sec: f32,
    pad: LivePadTelemetry,
    audio: LiveAudioRgbMetrics,
    screen_rgb: (u8, u8, u8),
) -> LiveRgbFrame {
    let max_b = ((u16::from(cfg.brightness.min(100)) * 255 + 50) / 100) as u8;
    let speed_mul = 0.25 + (f32::from(cfg.speed.clamp(10, 100)) / 100.0) * 2.25;
    let palette: Vec<(u8, u8, u8)> = if cfg.palette.is_empty() {
        vec![parse_hex_rgb(&cfg.color_hex), (0xEC, 0x48, 0x99), (0x38, 0xBD, 0xF8)]
    } else {
        cfg.palette.iter().map(|h| parse_hex_rgb(h)).collect()
    };
    let p0 = palette[0];
    let p1 = palette.get(1).copied().unwrap_or((0xFF, 0x2E, 0x00));

    let effect_key = cfg.effect.trim().to_ascii_lowercase();
    let (r, g, b, br) = match effect_key.as_str() {
        "rainbow_wave" | "smooth_hue_wave" => {
            let hue = (elapsed_sec * 52.0 * speed_mul) % 360.0;
            let (r, g, b) = hsv_to_rgb(hue, 1.0, 1.0);
            (r, g, b, max_b)
        }
        "color_fade" | "palette_fade" => {
            let pos = (elapsed_sec * 0.45 * speed_mul) % (palette.len() as f32);
            let idx = pos.floor() as usize % palette.len();
            let next = (idx + 1) % palette.len();
            let frac = pos - pos.floor();
            let (r, g, b) = lerp_rgb(palette[idx], palette[next], frac);
            (r, g, b, max_b)
        }
        "color_step" | "color_jump" | "palette_step" => {
            let idx = (elapsed_sec * 1.15 * speed_mul).floor() as usize % palette.len();
            let (r, g, b) = palette[idx];
            (r, g, b, max_b)
        }
        "moonlight_pulse" => {
            let wave = 0.5 - 0.5 * (elapsed_sec * 1.2 * speed_mul).cos();
            let br = (1.0 + wave * f32::from(max_b.max(1).saturating_sub(1))).round() as u8;
            let (r, g, b) = lerp_rgb(p0, p1, wave);
            (r, g, b, br.max(1))
        }
        "dual_strobe" => {
            let phase = (elapsed_sec * 4.5 * speed_mul).floor() as usize % 2;
            let (r, g, b) = if phase == 0 { p0 } else { p1 };
            (r, g, b, max_b)
        }
        "ember_shimmer" => {
            let flicker = 0.52
                + 0.28 * (elapsed_sec * 4.7 * speed_mul).sin()
                + 0.20 * (elapsed_sec * 11.3 * speed_mul).cos();
            let u = flicker.clamp(0.0, 1.0);
            let (r, g, b) = lerp_rgb((0xFF, 0x22, 0x00), (0xFF, 0x9E, 0x10), u);
            let br = ((0.35 + 0.65 * u) * f32::from(max_b)).round() as u8;
            (r, g, b, br.max(1))
        }
        "trigger_glow" => {
            let u = pad.trigger_mag.clamp(0.0, 1.0);
            let (r, g, b) = lerp_rgb(p0, p1, u);
            let br = ((0.22 + 0.78 * u) * f32::from(max_b)).round() as u8;
            (r, g, b, br.max(1))
        }
        "stick_heat" => {
            let u = pad.stick_mag.clamp(0.0, 1.0);
            let (r, g, b) = lerp_rgb((0x1E, 0x64, 0xFF), (0xFF, 0x28, 0x18), u);
            let br = ((0.22 + 0.78 * u) * f32::from(max_b)).round() as u8;
            (r, g, b, br.max(1))
        }
        "button_flash" => {
            if pad.any_button_pressed {
                (0xFF, 0xFF, 0xFF, max_b.max(0xC0))
            } else {
                (p0.0, p0.1, p0.2, (f32::from(max_b) * 0.28).round().max(1.0) as u8)
            }
        }
        "idle_sleep_dim" => {
            let timeout = f32::from(cfg.idle_timeout_sec.max(10));
            if pad.idle_secs >= timeout {
                (p0.0, p0.1, p0.2, 1) // True hardware moonlight 0x01
            } else {
                (p0.0, p0.1, p0.2, max_b)
            }
        }
        "screen_ambient" => (screen_rgb.0, screen_rgb.1, screen_rgb.2, max_b),
        "audio_reactive" => {
            let sens = f32::from(cfg.audio_sensitivity.clamp(10, 100)) / 65.0;
            let live_energy = (audio.rms.max(audio.bass) * sens).clamp(0.0, 1.0);
            let energy = if live_energy > 0.02 {
                live_energy
            } else {
                // Smooth gentle ambient pulse while waiting for audio playback
                0.28 + 0.22 * (0.5 + 0.5 * (elapsed_sec * 2.2 * speed_mul).sin())
            };
            let hue = ((elapsed_sec * 30.0 * speed_mul) + audio.treble * 160.0 + audio.bass * 90.0) % 360.0;
            let (r, g, b) = if cfg.audio_style.eq_ignore_ascii_case("Bass Fire") {
                lerp_rgb((0xFF, 0x22, 0x00), (0xFF, 0xD0, 0x20), energy)
            } else if cfg.audio_style.eq_ignore_ascii_case("Aurora") {
                lerp_rgb((0x10, 0xB9, 0x81), (0xA8, 0x55, 0xF7), energy)
            } else {
                hsv_to_rgb(hue, 0.95, 1.0)
            };
            let br = ((0.18 + 0.82 * energy) * f32::from(max_b)).round() as u8;
            (r, g, b, br.max(1))
        }
        _ => {
            let (r, g, b) = parse_hex_rgb(&cfg.color_hex);
            (r, g, b, max_b)
        }
    };

    LiveRgbFrame {
        r,
        g,
        b,
        brightness_byte: br,
        mode_byte: voltgeist_protocol::codec::X20_PRO_LIGHT_MODE_SOLID,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evaluates_all_live_rgb_effects_within_valid_byte_ranges() {
        let effects = [
            "rainbow_wave",
            "color_fade",
            "color_step",
            "moonlight_pulse",
            "dual_strobe",
            "ember_shimmer",
            "trigger_glow",
            "stick_heat",
            "button_flash",
            "idle_sleep_dim",
            "screen_ambient",
            "audio_reactive",
        ];
        for ef in effects {
            let cfg = RgbEffectStreamConfig {
                effect: ef.into(),
                color_hex: "#38BDF8".into(),
                palette: vec!["#38BDF8".into(), "#EC4899".into()],
                brightness: 80,
                speed: 65,
                write_cap_hz: 8,
                idle_timeout_sec: 30,
                audio_style: "Auto".into(),
                audio_sensitivity: 70,
            };
            let f = evaluate_rgb_effect_frame(
                &cfg,
                1.25,
                LivePadTelemetry {
                    stick_mag: 0.7,
                    trigger_mag: 0.9,
                    any_button_pressed: true,
                    idle_secs: 45.0,
                },
                LiveAudioRgbMetrics {
                    rms: 0.6,
                    bass: 0.8,
                    mid: 0.5,
                    treble: 0.4,
                },
                (12, 220, 180),
            );
            assert_eq!(f.mode_byte, 2);
            if ef == "idle_sleep_dim" {
                assert_eq!(f.brightness_byte, 1);
            }
            if ef == "screen_ambient" {
                assert_eq!((f.r, f.g, f.b), (12, 220, 180));
            }
        }
    }
}
