use core::f32::consts::PI;
use serde::{Deserialize, Serialize};

pub const SPECTRUM_BANDS_HZ: [f32; 16] = [
    22.0, 28.0, 36.0, 46.0, 58.0, 72.0, 88.0, 108.0, 130.0, 156.0, 185.0, 215.0, 245.0, 275.0,
    305.0, 340.0,
];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum HapticMode {
    #[serde(rename = "Auto Hybrid")]
    AutoHybrid,
    #[serde(rename = "Music & Vocals")]
    MusicVocals,
    #[serde(rename = "FPS & Action")]
    FpsAction,
    #[serde(rename = "Racing & Drift")]
    RacingDrift,
    #[serde(rename = "RPG & Melee")]
    RpgMelee,
    #[serde(rename = "Cinema & Film")]
    CinemaFilm,
}

impl Default for HapticMode {
    fn default() -> Self {
        Self::AutoHybrid
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum MusicMood {
    Chill,
    Vocals,
    Club,
}

impl Default for MusicMood {
    fn default() -> Self {
        Self::Vocals
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum ComfortLevel {
    Feather,
    Balanced,
    #[serde(rename = "Full Punch")]
    FullPunch,
}

impl Default for ComfortLevel {
    fn default() -> Self {
        Self::Feather
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum SoundboardPreset {
    #[serde(rename = "Impulse Tap")]
    ImpulseTap,
    #[serde(rename = "Recoil Kick")]
    RecoilKick,
    #[serde(rename = "Engine Idle")]
    EngineIdle,
    #[serde(rename = "Sub-Bass")]
    SubBass,
    #[serde(rename = "Footstep Thud")]
    FootstepThud,
    #[serde(rename = "Victory Chime")]
    VictoryChime,
}

fn default_pct_100() -> u8 {
    100
}

fn default_true() -> bool {
    true
}

fn default_motor_roles() -> [String; 4] {
    [
        "Auto (Neural AI)".into(),
        "Auto (Neural AI)".into(),
        "Auto (Neural AI)".into(),
        "Auto (Neural AI)".into(),
    ]
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HapticsConfig {
    pub mode: HapticMode,
    pub music_mood: MusicMood,
    pub comfort: ComfortLevel,
    pub master_intensity_pct: u8,
    pub left_grip_pct: u8,
    pub right_grip_pct: u8,
    pub left_trigger_pct: u8,
    pub right_trigger_pct: u8,
    pub universal_haptics: bool,
    pub low_cut_hz: u16,
    pub high_cut_hz: u16,
    #[serde(default = "default_pct_100")]
    pub app_surface_pct: u8,
    #[serde(default = "default_pct_100")]
    pub app_combat_pct: u8,
    #[serde(default = "default_true")]
    pub stereo_cues: bool,
    #[serde(default = "default_true")]
    pub menu_mute: bool,
    #[serde(default = "default_motor_roles")]
    pub motor_roles: [String; 4],
}

impl Default for HapticsConfig {
    fn default() -> Self {
        Self {
            mode: HapticMode::AutoHybrid,
            music_mood: MusicMood::Vocals,
            comfort: ComfortLevel::Balanced,
            master_intensity_pct: 85,
            left_grip_pct: 85,
            right_grip_pct: 85,
            left_trigger_pct: 75,
            right_trigger_pct: 75,
            universal_haptics: false,
            low_cut_hz: 32,
            high_cut_hz: 180,
            app_surface_pct: 100,
            app_combat_pct: 100,
            stereo_cues: true,
            menu_mute: true,
            motor_roles: default_motor_roles(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DspAnalysis {
    pub spectrum_bars: Vec<u8>,
    pub audio_rms_pct: u8,
    pub vocal_gate_pct: u8,
    pub left_grip_out: u8,
    pub right_grip_out: u8,
    pub left_trig_out: u8,
    pub right_trig_out: u8,
    #[serde(default)]
    pub neural_active: bool,
    #[serde(default)]
    pub detected_event: String,
    #[serde(default)]
    pub vocal_prob_pct: u8,
    #[serde(default)]
    pub bass_prob_pct: u8,
    #[serde(default)]
    pub drums_prob_pct: u8,
}

fn goertzel_magnitude(samples: &[f32], sample_rate: f32, target_hz: f32) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let n = samples.len() as f32;
    let k = (n * target_hz / sample_rate).round();
    let omega = (2.0 * PI * k) / n;
    let coeff = 2.0 * omega.cos();
    let mut s_prev = 0.0f32;
    let mut s_prev2 = 0.0f32;
    for &x in samples {
        let s = x + coeff * s_prev - s_prev2;
        s_prev2 = s_prev;
        s_prev = s;
    }
    let power = (s_prev2 * s_prev2 + s_prev * s_prev - coeff * s_prev * s_prev2).max(0.0);
    (power.sqrt() / (n * 0.5)).min(1.5)
}

pub fn synthesize_soundboard_pcm(preset: SoundboardPreset, sample_rate: u32) -> Vec<f32> {
    let n = (sample_rate / 10).max(512) as usize; // 100ms frame
    let sr = sample_rate as f32;
    (0..n)
        .map(|i| {
            let t = i as f32 / sr;
            let env_decay = (-t * 14.0).exp();
            match preset {
                SoundboardPreset::ImpulseTap => {
                    (2.0 * PI * 90.0 * t).sin() * (-t * 28.0).exp() * 0.9
                }
                SoundboardPreset::RecoilKick => {
                    ((2.0 * PI * 42.0 * t).sin() * 0.75 + (2.0 * PI * 140.0 * t).sin() * 0.35)
                        * env_decay
                }
                SoundboardPreset::EngineIdle => {
                    (2.0 * PI * 38.0 * t).sin() * 0.55
                        + (2.0 * PI * 76.0 * t).sin() * 0.30
                        + (2.0 * PI * 114.0 * t).sin() * 0.15
                }
                SoundboardPreset::SubBass => (2.0 * PI * 28.0 * t).sin() * 0.92,
                SoundboardPreset::FootstepThud => {
                    (2.0 * PI * 54.0 * t).sin() * (-t * 22.0).exp() * 0.85
                }
                SoundboardPreset::VictoryChime => {
                    ((2.0 * PI * 185.0 * t).sin() * 0.5 + (2.0 * PI * 275.0 * t).sin() * 0.5)
                        * (-t * 8.0).exp()
                }
            }
        })
        .collect()
}

pub fn default_ambient_pcm(cfg: &HapticsConfig, sample_rate: u32) -> Vec<f32> {
    let n = (sample_rate / 10).max(512) as usize;
    let sr = sample_rate as f32;
    let level = if cfg.universal_haptics { 0.82 } else { 0.34 };
    let (bass_hz, vocal_hz) = match cfg.mode {
        HapticMode::RacingDrift => (38.0, 125.0),
        HapticMode::FpsAction => (52.0, 210.0),
        HapticMode::MusicVocals => (60.0, 245.0),
        _ => (46.0, 185.0),
    };
    (0..n)
        .map(|i| {
            let t = i as f32 / sr;
            let s = (2.0 * PI * bass_hz * t).sin() * 0.65
                + (2.0 * PI * (bass_hz * 1.55) * t).sin() * 0.30
                + (2.0 * PI * vocal_hz * t).sin() * 0.42;
            s * level
        })
        .collect()
}

pub fn analyze_pcm_frame(
    samples: &[f32],
    sample_rate: u32,
    cfg: &HapticsConfig,
    eco_mode: bool,
) -> DspAnalysis {
    let sr = sample_rate.max(8_000) as f32;
    let master = f32::from(cfg.master_intensity_pct) / 100.0;
    let bars: Vec<u8> = SPECTRUM_BANDS_HZ
        .iter()
        .map(|&hz| {
            let mag = goertzel_magnitude(samples, sr, hz);
            ((mag * 100.0 * master.max(0.15)).round() as u8).clamp(4, 100)
        })
        .collect();

    if eco_mode {
        return DspAnalysis {
            spectrum_bars: bars,
            audio_rms_pct: 0,
            vocal_gate_pct: 0,
            left_grip_out: 0,
            right_grip_out: 0,
            left_trig_out: 0,
            right_trig_out: 0,
            neural_active: false,
            detected_event: "Eco Locked".into(),
            vocal_prob_pct: 0,
            bass_prob_pct: 0,
            drums_prob_pct: 0,
        };
    }

    let rms = if samples.is_empty() {
        0.0
    } else {
        (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt()
    };
    let low_band: f32 = SPECTRUM_BANDS_HZ
        .iter()
        .zip(bars.iter())
        .filter(|(&hz, _)| hz >= f32::from(cfg.low_cut_hz) && hz <= f32::from(cfg.high_cut_hz))
        .map(|(_, &b)| f32::from(b))
        .sum::<f32>()
        / 6.0;
    let high_band: f32 = SPECTRUM_BANDS_HZ
        .iter()
        .zip(bars.iter())
        .filter(|(&hz, _)| hz >= f32::from(cfg.high_cut_hz))
        .map(|(_, &b)| f32::from(b))
        .sum::<f32>()
        / 4.0;

    let comfort_mul = match cfg.comfort {
        ComfortLevel::Feather => 0.65,
        ComfortLevel::Balanced => 0.85,
        ComfortLevel::FullPunch => 1.0,
    };
    let mood_mul = match cfg.music_mood {
        MusicMood::Chill => 0.72,
        MusicMood::Vocals => 0.90,
        MusicMood::Club => 1.05,
    };
    let gain = master * comfort_mul * mood_mul;
    let scale = |pct: u8, energy: f32| -> u8 {
        let energy_boost = 0.55 + (energy / 100.0).min(0.8);
        ((f32::from(pct) * gain * energy_boost).round() as u8).min(100)
    };

    let audio_rms_pct = ((rms * 140.0 * master.max(0.2)).round() as u8).min(100);
    let vocal_gate_pct = match cfg.mode {
        HapticMode::CinemaFilm => ((high_band * 0.25).round() as u8).min(100), // dialogue attenuation
        _ => ((high_band * 0.85).round() as u8).min(100),
    };

    DspAnalysis {
        spectrum_bars: bars,
        audio_rms_pct,
        vocal_gate_pct,
        left_grip_out: scale(cfg.left_grip_pct, low_band),
        right_grip_out: scale(cfg.right_grip_pct, low_band),
        left_trig_out: scale(cfg.left_trigger_pct, high_band),
        right_trig_out: scale(cfg.right_trigger_pct, high_band),
        neural_active: false,
        detected_event: "Soundboard".into(),
        vocal_prob_pct: vocal_gate_pct,
        bass_prob_pct: (low_band.round() as u8).min(100),
        drums_prob_pct: 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eco_mode_zeros_all_motor_and_rms_outputs() {
        let cfg = HapticsConfig::default();
        let pcm = synthesize_soundboard_pcm(SoundboardPreset::RecoilKick, 48_000);
        let res = analyze_pcm_frame(&pcm, 48_000, &cfg, true);
        assert_eq!(res.audio_rms_pct, 0);
        assert_eq!(res.left_grip_out, 0);
        assert_eq!(res.right_grip_out, 0);
        assert_eq!(res.left_trig_out, 0);
        assert_eq!(res.right_trig_out, 0);
    }

    #[test]
    fn goertzel_spectrum_distinguishes_sub_bass_from_vocal_bands() {
        let cfg = HapticsConfig {
            comfort: ComfortLevel::FullPunch,
            master_intensity_pct: 100,
            ..Default::default()
        };
        let sub_pcm = synthesize_soundboard_pcm(SoundboardPreset::SubBass, 48_000);
        let sub_res = analyze_pcm_frame(&sub_pcm, 48_000, &cfg, false);
        assert_eq!(sub_res.spectrum_bars.len(), 16);
        assert!(sub_res.spectrum_bars[1] > sub_res.spectrum_bars[14]);

        let chime_pcm = synthesize_soundboard_pcm(SoundboardPreset::VictoryChime, 48_000);
        let chime_res = analyze_pcm_frame(&chime_pcm, 48_000, &cfg, false);
        assert!(chime_res.spectrum_bars[10] + chime_res.spectrum_bars[13] > chime_res.spectrum_bars[0]);
    }

    #[test]
    fn comfort_level_scales_motor_output_monotonically() {
        let pcm = synthesize_soundboard_pcm(SoundboardPreset::EngineIdle, 48_000);
        let feather = HapticsConfig { comfort: ComfortLevel::Feather, ..Default::default() };
        let full = HapticsConfig { comfort: ComfortLevel::FullPunch, ..Default::default() };
        let a = analyze_pcm_frame(&pcm, 48_000, &feather, false);
        let b = analyze_pcm_frame(&pcm, 48_000, &full, false);
        assert!(b.left_grip_out >= a.left_grip_out);
    }
}
