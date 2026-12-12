//! Pure-Rust port of the pre-trained Voltgeist 4-motor neural audio-to-haptics pipeline:
//! - 1024-point Hann-windowed Radix-2 Mid-Side Dual-FFT (`AudioSpectrumAnalyzer`)
//! - 28-feature -> 128 ReLU -> 12 sigmoid neural classifier using embedded `HapticsModelWeights.json`
//!   trained on MUSDB18-stems + ESC-50 + SFX-supplement (`HapticsAudioClassifier`)
//! - 4-motor comfort-and-punch fusion engine driving independent Left Grip, Right Grip,
//!   Left Trigger, and Right Trigger outputs (`NeuralHapticsFusion`).

use core::f32::consts::PI;
use serde::Deserialize;
use std::sync::OnceLock;

use crate::dsp::{ComfortLevel, DspAnalysis, HapticMode, HapticsConfig, MusicMood};

const FFT_SIZE: usize = 1024;
const FEATURE_COUNT: usize = 28;
const HEAD_COUNT: usize = 12;
const MAX_HIDDEN: usize = 128;
const MAX_LOG_SPAN: f64 = 9.228_818_690_495_88; // log2(12000 / 20)
const BEAT_COOLDOWN_SEC: f64 = 0.21;

const ATTACK_TAU: [f64; HEAD_COUNT] = [
    0.022, 0.025, 0.014, 0.030, 0.008, 0.015, 0.045, 0.065, 0.040, 0.030, 0.010, 0.075,
];
const RELEASE_TAU: [f64; HEAD_COUNT] = [
    0.095, 0.130, 0.085, 0.125, 0.065, 0.240, 0.110, 0.180, 0.160, 0.105, 0.085, 0.260,
];

#[derive(Deserialize)]
struct WeightsJsonDto {
    #[serde(rename = "featureCount")]
    feature_count: usize,
    #[serde(rename = "hiddenUnits")]
    hidden_units: usize,
    w1: Vec<Vec<f32>>,
    b1: Vec<f32>,
    w2: Vec<Vec<f32>>,
    b2: Vec<f32>,
}

struct LoadedNeuralWeights {
    hidden_units: usize,
    w1_flat: Vec<f32>,
    b1: Vec<f32>,
    w2_flat: Vec<f32>,
    b2: Vec<f32>,
}

static EMBEDDED_WEIGHTS: OnceLock<Option<LoadedNeuralWeights>> = OnceLock::new();

fn load_embedded_weights() -> &'static Option<LoadedNeuralWeights> {
    EMBEDDED_WEIGHTS.get_or_init(|| {
        let raw = include_str!("../data/HapticsModelWeights.json");
        let dto: WeightsJsonDto = serde_json::from_str(raw).ok()?;
        if dto.feature_count != FEATURE_COUNT
            || dto.hidden_units == 0
            || dto.hidden_units > MAX_HIDDEN
            || dto.w1.len() != dto.hidden_units
            || dto.b1.len() != dto.hidden_units
            || dto.w2.len() != HEAD_COUNT
            || dto.b2.len() != HEAD_COUNT
        {
            return None;
        }
        let mut w1_flat = Vec::with_capacity(dto.hidden_units * FEATURE_COUNT);
        for row in &dto.w1 {
            if row.len() != FEATURE_COUNT {
                return None;
            }
            w1_flat.extend_from_slice(row);
        }
        let mut w2_flat = Vec::with_capacity(HEAD_COUNT * dto.hidden_units);
        for row in &dto.w2 {
            if row.len() != dto.hidden_units {
                return None;
            }
            w2_flat.extend_from_slice(row);
        }
        Some(LoadedNeuralWeights {
            hidden_units: dto.hidden_units,
            w1_flat,
            b1: dto.b1,
            w2_flat,
            b2: dto.b2,
        })
    })
}

#[derive(Debug, Clone, Copy, Default)]
pub struct AudioFeatureFrame {
    pub bands: [f32; 8],
    pub level: f32,
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
    pub beat_pulse: f32,
    pub treble_transient: f32,
    pub spectral_centroid: f32,
    pub energy: f32,
    pub vocal_presence: f32,
    pub vocal_warmth: f32,
    pub vocal_air: f32,
    pub instrument_energy: f32,
    pub bass_punch: f32,
    pub dynamic_contrast: f32,
    pub spectral_flatness: f32,
    pub spectral_flux: f32,
    pub mid_side_coherence: f32,
    pub high_freq_resonance: f32,
    pub crest_factor: f32,
    pub centroid_velocity: f32,
    pub raw_rms: f32,
    pub raw_peak_spike: f32,
    pub stereo_pan: f32,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct AudioClassification {
    pub vocal: f32,
    pub bass: f32,
    pub drums: f32,
    pub instruments: f32,
    pub gunshot: f32,
    pub explosion: f32,
    pub gravel_surface: f32,
    pub engine_rumble: f32,
    pub boost_surge: f32,
    pub tire_screech: f32,
    pub melee_clash: f32,
    pub dialogue: f32,
}

fn clamp01(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

fn sanitize(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(-1.0, 1.0)
    } else {
        0.0
    }
}

fn smooth(current: f32, target: f32, dt: f64, attack_sec: f64, release_sec: f64) -> f32 {
    let tau = if target > current {
        attack_sec
    } else {
        release_sec
    };
    let alpha = 1.0 - (-dt / tau.max(0.005)).exp();
    (f64::from(current) + (f64::from(target) - f64::from(current)) * alpha).clamp(0.0, 1.0) as f32
}

fn lerp_f32(current: f32, target: f32, dt: f64, tau: f64) -> f32 {
    let alpha = 1.0 - (-dt / tau.max(0.005)).exp();
    (f64::from(current) + (f64::from(target) - f64::from(current)) * alpha) as f32
}

fn decay_zero(v: f32, dt: f64, tau: f64) -> f32 {
    let next = v * (-dt / tau).exp() as f32;
    if next < 0.005 {
        0.0
    } else {
        next
    }
}

fn update_track_ref(current_ref: f32, raw_peak: f32, dt: f64, audible: bool, floor: f32) -> f32 {
    if raw_peak > current_ref {
        return smooth(current_ref, raw_peak, dt, 0.15, 0.15);
    }
    let decay_tau = if audible { 14.0 } else { 3.0 };
    smooth(current_ref, raw_peak.max(floor), dt, decay_tau, decay_tau).max(floor)
}

fn update_agc(
    current_agc: f32,
    raw_band: f32,
    dt: f64,
    audible: bool,
    floor: f32,
    decay_sec: f64,
) -> f32 {
    if raw_band > current_agc {
        return smooth(current_agc, raw_band, dt, 0.08, 0.08);
    }
    let decay_tau = if audible { decay_sec } else { 1.5 };
    smooth(current_agc, raw_band.max(floor), dt, decay_tau, decay_tau).max(floor)
}

fn sigmoid(x: f32) -> f32 {
    let c = x.clamp(-40.0, 40.0);
    1.0 / (1.0 + (-c).exp())
}

pub struct AudioSpectrumAnalyzer {
    hann: [f32; FFT_SIZE],
    bit_rev: [usize; FFT_SIZE],
    twiddle_cos: Vec<Vec<f32>>,
    twiddle_sin: Vec<Vec<f32>>,
    mono_ring: [f32; FFT_SIZE],
    side_ring: [f32; FFT_SIZE],
    fft_real: [f32; FFT_SIZE],
    fft_imag: [f32; FFT_SIZE],
    mid_mag: [f64; FFT_SIZE / 2],
    side_mag: [f64; FFT_SIZE / 2],
    ring_pos: usize,

    elapsed_sec: f64,
    last_process_sec: f64,
    last_beat_sec: f64,
    last_treble_sec: f64,

    track_ref: f32,
    mid_vocal_ref: f32,
    agc_bass: f32,
    agc_mid: f32,
    agc_treble: f32,
    agc_vocal: f32,
    agc_inst: f32,
    agc_stereo: f32,
    agc_bands: [f32; 8],
    smooth_bands: [f32; 8],
    prev_band_norm: [f32; 8],

    bass_avg: f32,
    treble_avg: f32,
    bass_floor: f32,
    level_floor: f32,
    prev_center_rms: f32,
    prev_centroid: f32,

    smooth_level: f32,
    smooth_bass: f32,
    smooth_mid: f32,
    smooth_treble: f32,
    smooth_centroid: f32,
    smooth_energy: f32,
    smooth_vocal: f32,
    smooth_vocal_warm: f32,
    smooth_vocal_air: f32,
    smooth_inst: f32,
    smooth_bass_punch: f32,
    smooth_dynamic: f32,
    smooth_flatness: f32,
    smooth_flux: f32,
    smooth_coherence: f32,
    smooth_crest: f32,
    smooth_high_res: f32,
    smooth_centroid_vel: f32,
    smooth_raw_rms: f32,
    raw_rms_floor: f32,
    smooth_raw_spike: f32,
    beat_pulse: f32,
    treble_transient: f32,
    stereo_pan: f32,
}

impl Default for AudioSpectrumAnalyzer {
    fn default() -> Self {
        Self::new()
    }
}

impl AudioSpectrumAnalyzer {
    pub fn new() -> Self {
        let mut hann = [0.0f32; FFT_SIZE];
        for (i, slot) in hann.iter_mut().enumerate() {
            *slot = 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE - 1) as f32).cos());
        }
        let bits = FFT_SIZE.trailing_zeros();
        let mut bit_rev = [0usize; FFT_SIZE];
        for (i, slot) in bit_rev.iter_mut().enumerate() {
            let mut x = i;
            let mut y = 0usize;
            for _ in 0..bits {
                y = (y << 1) | (x & 1);
                x >>= 1;
            }
            *slot = y;
        }
        let mut twiddle_cos = Vec::with_capacity(bits as usize);
        let mut twiddle_sin = Vec::with_capacity(bits as usize);
        for s in 0..bits {
            let half = 1usize << s;
            let step = half << 1;
            let mut c = Vec::with_capacity(half);
            let mut sn = Vec::with_capacity(half);
            for j in 0..half {
                let angle = -2.0 * core::f64::consts::PI * j as f64 / step as f64;
                c.push(angle.cos() as f32);
                sn.push(angle.sin() as f32);
            }
            twiddle_cos.push(c);
            twiddle_sin.push(sn);
        }

        Self {
            hann,
            bit_rev,
            twiddle_cos,
            twiddle_sin,
            mono_ring: [0.0; FFT_SIZE],
            side_ring: [0.0; FFT_SIZE],
            fft_real: [0.0; FFT_SIZE],
            fft_imag: [0.0; FFT_SIZE],
            mid_mag: [0.0; FFT_SIZE / 2],
            side_mag: [0.0; FFT_SIZE / 2],
            ring_pos: 0,
            elapsed_sec: 0.0,
            last_process_sec: -10.0,
            last_beat_sec: -10.0,
            last_treble_sec: -10.0,
            track_ref: 0.05,
            mid_vocal_ref: 0.04,
            agc_bass: 0.04,
            agc_mid: 0.04,
            agc_treble: 0.04,
            agc_vocal: 0.03,
            agc_inst: 0.035,
            agc_stereo: 0.04,
            agc_bands: [0.04, 0.04, 0.04, 0.035, 0.035, 0.03, 0.028, 0.025],
            smooth_bands: [0.0; 8],
            prev_band_norm: [0.0; 8],
            bass_avg: 0.0,
            treble_avg: 0.0,
            bass_floor: 0.0,
            level_floor: 0.0,
            prev_center_rms: 0.0,
            prev_centroid: 0.5,
            smooth_level: 0.0,
            smooth_bass: 0.0,
            smooth_mid: 0.0,
            smooth_treble: 0.0,
            smooth_centroid: 0.5,
            smooth_energy: 0.0,
            smooth_vocal: 0.0,
            smooth_vocal_warm: 0.0,
            smooth_vocal_air: 0.0,
            smooth_inst: 0.0,
            smooth_bass_punch: 0.0,
            smooth_dynamic: 0.0,
            smooth_flatness: 0.0,
            smooth_flux: 0.0,
            smooth_coherence: 0.0,
            smooth_crest: 0.0,
            smooth_high_res: 0.0,
            smooth_centroid_vel: 0.0,
            smooth_raw_rms: 0.0,
            raw_rms_floor: 0.0,
            smooth_raw_spike: 0.0,
            beat_pulse: 0.0,
            treble_transient: 0.0,
            stereo_pan: 0.0,
        }
    }

    pub fn snapshot(&self) -> AudioFeatureFrame {
        AudioFeatureFrame {
            bands: self.smooth_bands,
            level: self.smooth_level,
            bass: self.smooth_bass,
            mid: self.smooth_mid,
            treble: self.smooth_treble,
            beat_pulse: self.beat_pulse,
            treble_transient: self.treble_transient,
            spectral_centroid: self.smooth_centroid,
            energy: self.smooth_energy,
            vocal_presence: self.smooth_vocal,
            vocal_warmth: self.smooth_vocal_warm,
            vocal_air: self.smooth_vocal_air,
            instrument_energy: self.smooth_inst,
            bass_punch: self.smooth_bass_punch,
            dynamic_contrast: self.smooth_dynamic,
            spectral_flatness: self.smooth_flatness,
            spectral_flux: self.smooth_flux,
            mid_side_coherence: self.smooth_coherence,
            high_freq_resonance: self.smooth_high_res,
            crest_factor: self.smooth_crest,
            centroid_velocity: self.smooth_centroid_vel,
            raw_rms: self.smooth_raw_rms,
            raw_peak_spike: self.smooth_raw_spike,
            stereo_pan: self.stereo_pan,
        }
    }

    pub fn tick_silence(&mut self, duration_sec: f64) -> AudioFeatureFrame {
        let dt = if duration_sec.is_finite() && duration_sec > 0.0 {
            duration_sec.clamp(0.005, 0.25)
        } else {
            0.025
        };
        self.elapsed_sec += dt;
        self.last_process_sec = self.elapsed_sec;

        self.smooth_level = decay_zero(self.smooth_level, dt, 0.045);
        self.smooth_bass = decay_zero(self.smooth_bass, dt, 0.045);
        self.smooth_mid = decay_zero(self.smooth_mid, dt, 0.045);
        self.smooth_treble = decay_zero(self.smooth_treble, dt, 0.040);
        self.smooth_vocal = decay_zero(self.smooth_vocal, dt, 0.038);
        self.smooth_vocal_warm = decay_zero(self.smooth_vocal_warm, dt, 0.038);
        self.smooth_vocal_air = decay_zero(self.smooth_vocal_air, dt, 0.035);
        self.smooth_inst = decay_zero(self.smooth_inst, dt, 0.045);
        self.smooth_bass_punch = decay_zero(self.smooth_bass_punch, dt, 0.040);
        self.smooth_dynamic = decay_zero(self.smooth_dynamic, dt, 0.045);
        self.smooth_flatness = decay_zero(self.smooth_flatness, dt, 0.045);
        self.smooth_flux = decay_zero(self.smooth_flux, dt, 0.035);
        self.smooth_coherence = decay_zero(self.smooth_coherence, dt, 0.045);
        self.smooth_crest = decay_zero(self.smooth_crest, dt, 0.040);
        self.smooth_high_res = decay_zero(self.smooth_high_res, dt, 0.040);
        self.smooth_centroid_vel = decay_zero(self.smooth_centroid_vel, dt, 0.040);
        self.smooth_raw_rms = decay_zero(self.smooth_raw_rms, dt, 0.050);
        self.raw_rms_floor = decay_zero(self.raw_rms_floor, dt, 0.250);
        self.smooth_raw_spike = decay_zero(self.smooth_raw_spike, dt, 0.045);
        self.beat_pulse = decay_zero(self.beat_pulse, dt, 0.040);
        self.treble_transient = decay_zero(self.treble_transient, dt, 0.035);
        self.smooth_energy = decay_zero(self.smooth_energy, dt, 0.22);
        self.prev_center_rms = decay_zero(self.prev_center_rms, dt, 0.045);
        self.stereo_pan = decay_zero(self.stereo_pan, dt, 0.08);
        self.bass_floor = decay_zero(self.bass_floor, dt, 0.25);
        self.level_floor = decay_zero(self.level_floor, dt, 0.25);

        for i in 0..8 {
            self.smooth_bands[i] = decay_zero(self.smooth_bands[i], dt, 0.045);
            self.prev_band_norm[i] = decay_zero(self.prev_band_norm[i], dt, 0.045);
        }
        if self.smooth_level < 0.01 {
            self.mono_ring.fill(0.0);
            self.side_ring.fill(0.0);
        }
        self.snapshot()
    }

    fn run_fft(&mut self, use_side: bool) {
        let ring = if use_side {
            &self.side_ring
        } else {
            &self.mono_ring
        };
        for i in 0..FFT_SIZE {
            let src_idx = (self.ring_pos + i) & (FFT_SIZE - 1);
            let dst = self.bit_rev[i];
            self.fft_real[dst] = ring[src_idx] * self.hann[i];
            self.fft_imag[dst] = 0.0;
        }
        for stage in 0..self.twiddle_cos.len() {
            let half = 1usize << stage;
            let step = half << 1;
            let cos_tbl = &self.twiddle_cos[stage];
            let sin_tbl = &self.twiddle_sin[stage];
            let mut k = 0usize;
            while k < FFT_SIZE {
                for j in 0..half {
                    let even = k + j;
                    let odd = even + half;
                    let wr = cos_tbl[j];
                    let wi = sin_tbl[j];
                    let tr = wr * self.fft_real[odd] - wi * self.fft_imag[odd];
                    let ti = wr * self.fft_imag[odd] + wi * self.fft_real[odd];
                    self.fft_real[odd] = self.fft_real[even] - tr;
                    self.fft_imag[odd] = self.fft_imag[even] - ti;
                    self.fft_real[even] += tr;
                    self.fft_imag[even] += ti;
                }
                k += step;
            }
        }
        let scale = 4.0 / (FFT_SIZE as f64);
        let mag_out = if use_side {
            &mut self.side_mag
        } else {
            &mut self.mid_mag
        };
        mag_out[0] = 0.0;
        for bin in 1..(FFT_SIZE / 2) {
            let re = f64::from(self.fft_real[bin]) * scale;
            let im = f64::from(self.fft_imag[bin]) * scale;
            mag_out[bin] = (re * re + im * im).sqrt();
        }
    }

    pub fn process_interleaved(
        &mut self,
        interleaved: &[f32],
        channels: usize,
        sample_rate: u32,
        duration_sec: f64,
    ) -> AudioFeatureFrame {
        let ch = channels.max(1);
        let sr = sample_rate.clamp(8_000, 384_000);
        let frame_count = interleaved.len() / ch;
        if frame_count == 0 {
            return self.tick_silence(duration_sec);
        }
        let dt = if duration_sec.is_finite() && duration_sec > 0.0 {
            duration_sec.clamp(0.002, 0.25)
        } else {
            (frame_count as f64 / f64::from(sr)).clamp(0.004, 0.25)
        };
        self.elapsed_sec += dt;
        let first_or_resumed = (self.elapsed_sec - self.last_process_sec) > 0.75;
        if first_or_resumed {
            self.smooth_bands.fill(0.0);
            self.prev_band_norm.fill(0.0);
            self.smooth_level = 0.0;
            self.smooth_bass = 0.0;
            self.smooth_mid = 0.0;
            self.smooth_treble = 0.0;
            self.smooth_energy = 0.0;
            self.beat_pulse = 0.0;
            self.treble_transient = 0.0;
            self.smooth_vocal = 0.0;
            self.smooth_vocal_warm = 0.0;
            self.smooth_vocal_air = 0.0;
            self.smooth_inst = 0.0;
            self.smooth_bass_punch = 0.0;
            self.smooth_dynamic = 0.0;
            self.smooth_flatness = 0.0;
            self.smooth_flux = 0.0;
            self.smooth_coherence = 0.0;
            self.smooth_crest = 0.0;
            self.smooth_high_res = 0.0;
            self.smooth_centroid_vel = 0.0;
            self.bass_avg = 0.0;
            self.treble_avg = 0.0;
            self.bass_floor = 0.0;
            self.level_floor = 0.0;
            self.prev_center_rms = 0.0;
            self.prev_centroid = 0.5;
        }
        self.last_process_sec = self.elapsed_sec;

        let mut sum_mono_sq = 0.0f64;
        let mut sum_left_sq = 0.0f64;
        let mut sum_right_sq = 0.0f64;
        for f in 0..frame_count {
            let base = f * ch;
            let left = sanitize(interleaved[base]);
            let right = if ch >= 2 {
                sanitize(interleaved[base + 1])
            } else {
                left
            };
            let mut sum = 0.0f64;
            for c in 0..ch {
                sum += f64::from(sanitize(interleaved[base + c]));
            }
            let mono = (sum / ch as f64) as f32;
            let side = if ch >= 2 { (left - right) * 0.5 } else { 0.0 };
            self.mono_ring[self.ring_pos] = mono;
            self.side_ring[self.ring_pos] = side;
            self.ring_pos = (self.ring_pos + 1) & (FFT_SIZE - 1);

            sum_mono_sq += f64::from(mono) * f64::from(mono);
            sum_left_sq += f64::from(left) * f64::from(left);
            sum_right_sq += f64::from(right) * f64::from(right);
        }

        let raw_rms = (sum_mono_sq / frame_count as f64).sqrt() as f32;
        let left_rms = (sum_left_sq / frame_count as f64).sqrt() as f32;
        let right_rms = (sum_right_sq / frame_count as f64).sqrt() as f32;

        if ch >= 2 {
            let lr_sum = left_rms + right_rms;
            let target_pan = if lr_sum > 0.002 {
                ((right_rms - left_rms) / lr_sum).clamp(-1.0, 1.0)
            } else {
                0.0
            };
            self.stereo_pan = lerp_f32(self.stereo_pan, target_pan, dt, 0.09);
        } else {
            self.stereo_pan = 0.0;
        }

        let is_stereo = ch >= 2;
        self.run_fft(false);
        if is_stereo {
            self.run_fft(true);
        } else {
            self.side_mag.fill(0.0);
        }

        let bin_hz = f64::from(sr) / (FFT_SIZE as f64);
        let mut bass_sq = 0.0f64;
        let mut mid_sq = 0.0f64;
        let mut treble_sq = 0.0f64;
        let mut vocal_warm_sq = 0.0f64;
        let mut vocal_air_sq = 0.0f64;
        let mut center_power_sq = 0.0f64;
        let mut in_band_side_sq = 0.0f64;
        let mut inst_side_sq = 0.0f64;
        let mut inst_sparkle_sq = 0.0f64;
        let mut vocal_sum = 0.0f64;
        let mut vocal_peak = 0.0f64;
        let mut sfm_log_sum = 0.0f64;
        let mut sfm_arith_sum = 0.0f64;
        let mut total_weight_sq = 0.0f64;
        let mut log_weighted_sum = 0.0f64;
        let mut full_sfm_log_sum = 0.0f64;
        let mut full_sfm_arith_sum = 0.0f64;
        let mut full_mag_sum = 0.0f64;
        let mut full_mag_max = 0.0f64;
        let mut full_mid_sum = 0.0f64;
        let mut full_side_sum = 0.0f64;
        let mut hi_res_sum = 0.0f64;
        let mut hi_res_max = 0.0f64;

        let mut bass_n = 0usize;
        let mut mid_n = 0usize;
        let mut treble_n = 0usize;
        let mut vocal_warm_n = 0usize;
        let mut vocal_air_n = 0usize;
        let mut inst_side_n = 0usize;
        let mut inst_sparkle_n = 0usize;
        let mut full_bins_n = 0usize;
        let mut hi_res_n = 0usize;
        let mut band_sq = [0.0f64; 8];
        let mut band_n = [0usize; 8];

        for bin in 1..(FFT_SIZE / 2) {
            let freq = bin as f64 * bin_hz;
            if !(20.0..=14_000.0).contains(&freq) {
                continue;
            }
            let mm = self.mid_mag[bin];
            let sm = if is_stereo { self.side_mag[bin] } else { 0.0 };
            let mag_sq = mm * mm + sm * sm;
            let tot_mag = mag_sq.sqrt();

            if freq <= 12_000.0 {
                let log_pos = ((freq / 20.0).log2() / MAX_LOG_SPAN).clamp(0.0, 1.0);
                log_weighted_sum += log_pos * mag_sq;
                total_weight_sq += mag_sq;
                full_sfm_log_sum += (mag_sq + 1e-10).ln();
                full_sfm_arith_sum += mag_sq;
                full_mag_sum += tot_mag;
                if tot_mag > full_mag_max {
                    full_mag_max = tot_mag;
                }
                full_mid_sum += mm;
                full_side_sum += sm;
                full_bins_n += 1;
            }
            if (1800.0..=4800.0).contains(&freq) {
                hi_res_sum += tot_mag;
                if tot_mag > hi_res_max {
                    hi_res_max = tot_mag;
                }
                hi_res_n += 1;
            }

            let b_idx = if freq < 85.0 {
                0
            } else if freq < 220.0 {
                1
            } else if freq < 450.0 {
                2
            } else if freq < 1100.0 {
                3
            } else if freq < 2800.0 {
                4
            } else if freq < 5500.0 {
                5
            } else if freq < 9500.0 {
                6
            } else {
                7
            };
            band_sq[b_idx] += mag_sq;
            band_n[b_idx] += 1;

            if freq < 240.0 {
                bass_sq += mag_sq;
                bass_n += 1;
            } else if freq < 2200.0 {
                mid_sq += mag_sq;
                mid_n += 1;
            } else {
                treble_sq += mag_sq;
                treble_n += 1;
            }

            if (260.0..=3600.0).contains(&freq) {
                let ratio = if is_stereo { sm / (mm + 1e-6) } else { 0.0 };
                let center_mask = if is_stereo {
                    (1.0 - ratio * 1.18).clamp(0.0, 1.0)
                } else {
                    1.0
                };
                let center_mag = mm * center_mask;
                let center_sq = center_mag * center_mag;
                let mm_sq = mm * mm;

                vocal_sum += mm;
                if mm > vocal_peak {
                    vocal_peak = mm;
                }
                center_power_sq += center_sq;
                in_band_side_sq += sm * sm * 2.0;
                sfm_log_sum += (mm_sq + 1e-10).ln();
                sfm_arith_sum += mm_sq;

                if freq < 1150.0 {
                    vocal_warm_sq += center_sq;
                    vocal_warm_n += 1;
                } else {
                    vocal_air_sq += center_sq;
                    vocal_air_n += 1;
                }
            }

            if (160.0..=8000.0).contains(&freq) && is_stereo {
                inst_side_sq += sm * sm * 2.0;
                inst_side_n += 1;
            }
            if freq > 3400.0 {
                inst_sparkle_sq += mag_sq;
                inst_sparkle_n += 1;
            }
        }

        let band_scales = [1.45, 1.65, 1.90, 2.15, 2.40, 2.75, 3.15, 3.60];
        let mut raw_bands = [0.0f32; 8];
        for i in 0..8 {
            raw_bands[i] = if band_n[i] > 0 {
                ((band_sq[i] / band_n[i] as f64).sqrt() * band_scales[i]) as f32
            } else {
                0.0
            };
        }

        let raw_bass = if bass_n > 0 {
            ((bass_sq / bass_n as f64).sqrt() * 1.45) as f32
        } else {
            0.0
        };
        let raw_mid = if mid_n > 0 {
            ((mid_sq / mid_n as f64).sqrt() * 1.90) as f32
        } else {
            0.0
        };
        let raw_treble = if treble_n > 0 {
            ((treble_sq / treble_n as f64).sqrt() * 2.95) as f32
        } else {
            0.0
        };

        let vocal_total_n = vocal_warm_n + vocal_air_n;
        let vocal_mean = if vocal_total_n > 0 {
            vocal_sum / vocal_total_n as f64
        } else {
            0.0
        };
        let crest = if vocal_mean > 1e-6 {
            vocal_peak / vocal_mean
        } else {
            0.0
        };
        let geom_mean = if vocal_total_n > 0 {
            (sfm_log_sum / vocal_total_n as f64).exp()
        } else {
            0.0
        };
        let arith_mean = if vocal_total_n > 0 {
            sfm_arith_sum / vocal_total_n as f64
        } else {
            0.0
        };
        let sfm = if arith_mean > 1e-10 {
            (geom_mean / arith_mean).clamp(0.0, 1.0)
        } else {
            1.0
        };
        let harmonicity = ((0.34 - sfm) / 0.24).clamp(0.0, 1.0);
        let crest_score = ((crest - 2.1) / 2.2).clamp(0.0, 1.0);
        let tonality = (harmonicity * (0.45 + 0.55 * crest_score)).clamp(0.0, 1.0);

        let vocal_center_rms = if vocal_total_n > 0 {
            (center_power_sq / vocal_total_n as f64).sqrt()
        } else {
            0.0
        };
        let in_band_side_rms = if vocal_total_n > 0 {
            (in_band_side_sq / vocal_total_n as f64).sqrt()
        } else {
            0.0
        };
        let center_dom = if is_stereo {
            ((vocal_center_rms / (vocal_center_rms + in_band_side_rms + 1e-6) - 0.34) / 0.40)
                .clamp(0.0, 1.0)
        } else {
            1.0
        };
        let mod_bonus = (1.0 + (vocal_center_rms - f64::from(self.prev_center_rms)).abs() * 12.0)
            .clamp(1.0, 1.25);
        self.prev_center_rms = vocal_center_rms as f32;

        let bass_supp = if tonality < 0.35 && raw_bass > raw_mid * 3.5 {
            0.30
        } else {
            1.0
        };
        let raw_vocal_clarity = (tonality * center_dom * bass_supp * mod_bonus).clamp(0.0, 1.0) as f32;
        let raw_vocal_warm = if vocal_warm_n > 0 {
            ((vocal_warm_sq / vocal_warm_n as f64).sqrt() * 2.55) as f32
        } else {
            0.0
        };
        let raw_vocal_air = if vocal_air_n > 0 {
            ((vocal_air_sq / vocal_air_n as f64).sqrt() * 2.85) as f32
        } else {
            0.0
        };
        let raw_in_band_side = in_band_side_rms as f32;

        let inst_side_rms = if inst_side_n > 0 {
            (inst_side_sq / inst_side_n as f64).sqrt()
        } else {
            0.0
        };
        let inst_sparkle_rms = if inst_sparkle_n > 0 {
            (inst_sparkle_sq / inst_sparkle_n as f64).sqrt()
        } else {
            0.0
        };
        let raw_inst = (inst_side_rms * inst_side_rms * 1.65
            + f64::from(raw_bass) * f64::from(raw_bass) * 0.25
            + inst_sparkle_rms * inst_sparkle_rms * 1.15)
            .sqrt() as f32;

        let raw_centroid = if total_weight_sq > 1e-8 {
            (log_weighted_sum / total_weight_sq).clamp(0.0, 1.0) as f32
        } else {
            self.smooth_centroid
        };
        let full_geom = if full_bins_n > 0 {
            (full_sfm_log_sum / full_bins_n as f64).exp()
        } else {
            0.0
        };
        let full_arith = if full_bins_n > 0 {
            full_sfm_arith_sum / full_bins_n as f64
        } else {
            0.0
        };
        let raw_flatness = if full_arith > 1e-10 {
            (full_geom / full_arith).clamp(0.0, 1.0) as f32
        } else {
            0.0
        };
        let raw_coherence = if !is_stereo {
            1.0
        } else if full_mid_sum + full_side_sum > 1e-6 {
            (full_mid_sum / (full_mid_sum + full_side_sum)).clamp(0.0, 1.0) as f32
        } else {
            0.0
        };
        let full_mean_mag = if full_bins_n > 0 {
            full_mag_sum / full_bins_n as f64
        } else {
            0.0
        };
        let raw_crest = if full_mean_mag > 1e-6 {
            ((full_mag_max / full_mean_mag - 2.0) / 14.0).clamp(0.0, 1.0) as f32
        } else {
            0.0
        };
        let hi_res_mean = if hi_res_n > 0 {
            hi_res_sum / hi_res_n as f64
        } else {
            0.0
        };
        let raw_high_res = if hi_res_mean > 1e-6 {
            ((hi_res_max / hi_res_mean - 2.5) / 10.0).clamp(0.0, 1.0) as f32
        } else {
            0.0
        };

        let audible = raw_rms >= 0.0022
            || left_rms >= 0.0022
            || right_rms >= 0.0022
            || raw_bass >= 0.003
            || raw_mid >= 0.003
            || raw_treble >= 0.003;

        let un_agc_rms = if audible {
            raw_rms.max(left_rms.max(right_rms) * 0.90).clamp(0.0, 1.0)
        } else {
            0.0
        };
        if first_or_resumed {
            self.smooth_raw_rms = un_agc_rms;
            self.raw_rms_floor = un_agc_rms;
            self.smooth_raw_spike = 0.0;
        } else {
            self.smooth_raw_rms = smooth(self.smooth_raw_rms, un_agc_rms, dt, 0.015, 0.080);
            self.raw_rms_floor = lerp_f32(self.raw_rms_floor, un_agc_rms, dt, 0.65);
            let spike = (un_agc_rms - self.raw_rms_floor * 1.15).clamp(0.0, 1.0);
            self.smooth_raw_spike = smooth(self.smooth_raw_spike, spike, dt, 0.010, 0.075);
        }

        let raw_peak_band = (raw_rms * 1.25).max(raw_bass.max(raw_mid.max(raw_treble)));
        self.track_ref = update_track_ref(self.track_ref, raw_peak_band, dt, audible, 0.05);
        self.mid_vocal_ref = update_track_ref(
            self.mid_vocal_ref,
            raw_mid.max(raw_vocal_warm.max(raw_vocal_air)),
            dt,
            audible,
            0.035,
        );

        self.agc_bass = update_agc(self.agc_bass, raw_bass, dt, audible, 0.04, 9.0);
        self.agc_mid = update_agc(self.agc_mid, raw_mid, dt, audible, 0.035, 9.0);
        self.agc_treble = update_agc(self.agc_treble, raw_treble, dt, audible, 0.03, 9.0);
        self.agc_vocal = update_agc(
            self.agc_vocal,
            raw_vocal_warm.max(raw_vocal_air),
            dt,
            audible,
            0.028,
            7.0,
        );
        self.agc_inst = update_agc(self.agc_inst, raw_inst, dt, audible, 0.035, 8.5);
        self.agc_stereo = update_agc(
            self.agc_stereo,
            left_rms.max(right_rms),
            dt,
            audible,
            0.035,
            4.5,
        );

        let mut flux_accum = 0.0f32;
        for i in 0..8 {
            let floor = if i <= 2 { 0.038 } else { 0.028 };
            self.agc_bands[i] = update_agc(self.agc_bands[i], raw_bands[i], dt, audible, floor, 8.0);
            let b_denom = (self.track_ref * 0.45 + self.agc_bands[i] * 0.55).max(0.025);
            let norm_b = if audible {
                (raw_bands[i] / b_denom).clamp(0.0, 1.0)
            } else {
                0.0
            };
            let diff = norm_b - self.prev_band_norm[i];
            if diff > 0.0 {
                flux_accum += diff;
            }
            self.prev_band_norm[i] = norm_b;
            self.smooth_bands[i] = smooth(self.smooth_bands[i], norm_b, dt, 0.020, 0.10);
        }

        let raw_flux = if audible && !first_or_resumed {
            (flux_accum / 2.2).clamp(0.0, 1.0)
        } else {
            0.0
        };
        self.smooth_flux = smooth(self.smooth_flux, raw_flux, dt, 0.012, 0.070);
        self.smooth_flatness = smooth(
            self.smooth_flatness,
            if audible { raw_flatness } else { 0.0 },
            dt,
            0.025,
            0.090,
        );
        self.smooth_coherence = smooth(
            self.smooth_coherence,
            if audible { raw_coherence } else { 0.0 },
            dt,
            0.030,
            0.100,
        );
        self.smooth_crest = smooth(
            self.smooth_crest,
            if audible { raw_crest } else { 0.0 },
            dt,
            0.020,
            0.090,
        );
        self.smooth_high_res = smooth(
            self.smooth_high_res,
            if audible { raw_high_res } else { 0.0 },
            dt,
            0.018,
            0.085,
        );

        let denom_bass = (self.track_ref * 0.52 + self.agc_bass * 0.48).max(0.03);
        let denom_mid = (self.track_ref * 0.52 + self.agc_mid * 0.48).max(0.03);
        let denom_treble = (self.track_ref * 0.48 + self.agc_treble * 0.52).max(0.025);
        let denom_vocal = (self.mid_vocal_ref * 0.42 + self.agc_vocal * 0.58).max(0.025);
        let denom_inst = (self.track_ref * 0.50 + self.agc_inst * 0.50).max(0.03);

        let norm_bass = if audible {
            (raw_bass / denom_bass).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let norm_mid = if audible {
            (raw_mid / denom_mid).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let norm_treble = if audible {
            (raw_treble / denom_treble).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let norm_vocal_warm = if audible {
            (raw_vocal_warm / denom_vocal).clamp(0.0, 1.0) * raw_vocal_clarity
        } else {
            0.0
        };
        let norm_vocal_air = if audible {
            (raw_vocal_air / denom_vocal).clamp(0.0, 1.0) * raw_vocal_clarity
        } else {
            0.0
        };
        let norm_inst = if audible {
            (raw_inst / denom_inst).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let norm_in_band_side = if audible {
            (raw_in_band_side / (self.mid_vocal_ref * 0.50 + self.agc_inst * 0.50).max(0.025))
                .clamp(0.0, 1.0)
        } else {
            0.0
        };

        let target_level = (norm_bass * 0.50 + norm_mid * 0.30 + norm_treble * 0.25)
            .max(norm_bass.max(norm_mid * 0.90))
            .clamp(0.0, 1.0);
        self.bass_floor = lerp_f32(self.bass_floor, norm_bass, dt, 0.75);
        self.level_floor = lerp_f32(self.level_floor, target_level, dt, 0.80);

        self.smooth_bass = smooth(self.smooth_bass, norm_bass, dt, 0.024, 0.12);
        self.smooth_mid = smooth(self.smooth_mid, norm_mid, dt, 0.028, 0.13);
        self.smooth_treble = smooth(self.smooth_treble, norm_treble, dt, 0.022, 0.11);
        self.smooth_level = smooth(self.smooth_level, target_level, dt, 0.028, 0.13);
        self.smooth_energy = smooth(self.smooth_energy, target_level, dt, 0.45, 1.20);

        if audible {
            let next_centroid = if first_or_resumed {
                raw_centroid
            } else {
                lerp_f32(self.smooth_centroid, raw_centroid, dt, 0.05)
            }
            .clamp(0.0, 1.0);
            let raw_vel = if first_or_resumed {
                0.0
            } else {
                ((next_centroid - self.prev_centroid) / (dt as f32).max(0.015) * 0.25)
                    .clamp(-1.0, 1.0)
            };
            self.smooth_centroid = next_centroid;
            self.prev_centroid = next_centroid;
            self.smooth_centroid_vel = lerp_f32(self.smooth_centroid_vel, raw_vel, dt, 0.06);
        } else {
            self.smooth_centroid_vel = lerp_f32(self.smooth_centroid_vel, 0.0, dt, 0.06);
        }

        let bleed = norm_in_band_side * 0.22 + 0.04;
        let clean_warm = (norm_vocal_warm - bleed).max(0.0);
        let clean_air = (norm_vocal_air - bleed * 0.90).max(0.0);
        let clean_vocal = clean_warm.max(clean_air * 0.92);
        self.smooth_vocal_warm = smooth(self.smooth_vocal_warm, clean_warm, dt, 0.020, 0.085);
        self.smooth_vocal_air = smooth(self.smooth_vocal_air, clean_air, dt, 0.018, 0.080);
        self.smooth_vocal = smooth(self.smooth_vocal, clean_vocal, dt, 0.020, 0.085);
        self.smooth_inst = smooth(self.smooth_inst, norm_inst, dt, 0.028, 0.12);

        let avg_alpha = 1.0 - (-dt / 0.35).exp();
        let bass_thresh = (f64::from(self.bass_avg) * 1.38).max(0.012);
        let since_beat = self.elapsed_sec - self.last_beat_sec;
        if audible && f64::from(raw_bass) > bass_thresh && since_beat >= BEAT_COOLDOWN_SEC {
            let ratio = (f64::from(raw_bass) / bass_thresh) as f32;
            self.beat_pulse = if first_or_resumed || ratio >= 1.55 {
                1.0
            } else {
                (0.42 + (ratio - 1.0) * 1.05).clamp(0.42, 1.0)
            };
            self.last_beat_sec = self.elapsed_sec;
        } else {
            self.beat_pulse *= (-dt / 0.11).exp() as f32;
            if self.beat_pulse < 0.005 {
                self.beat_pulse = 0.0;
            }
        }
        self.bass_avg += ((f64::from(raw_bass) - f64::from(self.bass_avg)) * avg_alpha) as f32;

        let bass_excess = ((norm_bass - self.bass_floor * 0.72) * 2.1).clamp(0.0, 1.0);
        self.smooth_bass_punch = smooth(
            self.smooth_bass_punch,
            self.beat_pulse.max(bass_excess),
            dt,
            0.018,
            0.10,
        );
        let level_lift = (target_level - self.level_floor * 0.75).max(0.0);
        let target_dyn = if audible {
            (self.smooth_level * 0.42 + level_lift * 1.35 + self.beat_pulse * 0.42).clamp(0.0, 1.0)
        } else {
            0.0
        };
        self.smooth_dynamic = smooth(self.smooth_dynamic, target_dyn, dt, 0.024, 0.12);

        let treble_alpha = 1.0 - (-dt / 0.24).exp();
        let treble_thresh = (f64::from(self.treble_avg) * 1.36).max(0.009);
        let since_treble = self.elapsed_sec - self.last_treble_sec;
        if audible && f64::from(raw_treble) > treble_thresh && since_treble >= 0.09 {
            self.treble_transient = 1.0;
            self.last_treble_sec = self.elapsed_sec;
        } else {
            self.treble_transient *= (-dt / 0.085).exp() as f32;
            if self.treble_transient < 0.005 {
                self.treble_transient = 0.0;
            }
        }
        self.treble_avg += ((f64::from(raw_treble) - f64::from(self.treble_avg)) * treble_alpha) as f32;

        self.snapshot()
    }
}

pub struct HapticsAudioClassifier {
    smooth_heads: [f32; HEAD_COUNT],
}

impl Default for HapticsAudioClassifier {
    fn default() -> Self {
        Self::new()
    }
}

impl HapticsAudioClassifier {
    pub fn new() -> Self {
        let _ = load_embedded_weights();
        Self {
            smooth_heads: [0.0; HEAD_COUNT],
        }
    }

    pub fn using_embedded_weights(&self) -> bool {
        load_embedded_weights().is_some()
    }

    pub fn extract_features(f: &AudioFeatureFrame) -> [f32; FEATURE_COUNT] {
        [
            clamp01(f.bands[0]),
            clamp01(f.bands[1]),
            clamp01(f.bands[2]),
            clamp01(f.bands[3]),
            clamp01(f.bands[4]),
            clamp01(f.bands[5]),
            clamp01(f.bands[6]),
            clamp01(f.bands[7]),
            clamp01(f.level),
            clamp01(f.bass),
            clamp01(f.mid),
            clamp01(f.treble),
            clamp01(f.beat_pulse),
            clamp01(f.treble_transient),
            clamp01(f.spectral_centroid),
            clamp01(f.energy),
            clamp01(f.vocal_presence),
            clamp01(f.vocal_warmth),
            clamp01(f.vocal_air),
            clamp01(f.instrument_energy),
            clamp01(f.bass_punch),
            clamp01(f.dynamic_contrast),
            clamp01(f.spectral_flatness),
            clamp01(f.spectral_flux),
            clamp01(f.mid_side_coherence),
            clamp01(f.high_freq_resonance),
            clamp01(f.crest_factor),
            clamp01(f.centroid_velocity * 0.5 + 0.5),
        ]
    }

    pub fn classify(&mut self, frame: &AudioFeatureFrame, dt_sec: f64) -> AudioClassification {
        let dt = if dt_sec.is_finite() && dt_sec > 0.0 {
            dt_sec.clamp(0.002, 0.25)
        } else {
            0.020
        };
        let feat = Self::extract_features(frame);
        let mut raw = [0.0f32; HEAD_COUNT];

        if feat[8] >= 0.015 {
            if let Some(w) = load_embedded_weights().as_ref() {
                let h_len = w.hidden_units;
                let mut hidden = [0.0f32; MAX_HIDDEN];
                for h in 0..h_len {
                    let mut sum = w.b1[h];
                    let row = h * FEATURE_COUNT;
                    for fi in 0..FEATURE_COUNT {
                        sum += w.w1_flat[row + fi] * feat[fi];
                    }
                    hidden[h] = sum.max(0.0);
                }
                for o in 0..HEAD_COUNT {
                    let mut logit = w.b2[o];
                    let row = o * h_len;
                    for h in 0..h_len {
                        logit += w.w2_flat[row + h] * hidden[h];
                    }
                    raw[o] = sigmoid(logit);
                }
            } else {
                raw[0] = clamp01(frame.vocal_presence * 0.9);
                raw[1] = clamp01(frame.bass * 0.85);
                raw[2] = clamp01(frame.beat_pulse.max(frame.treble_transient * 0.8));
                raw[3] = clamp01(frame.instrument_energy);
                raw[4] = clamp01(frame.spectral_flux * 0.65 + frame.crest_factor * 0.45);
                raw[5] = clamp01(frame.bands[0] * 0.65 + frame.spectral_flatness * 0.35);
                raw[6] = clamp01(frame.spectral_flatness * 0.75 + frame.mid * 0.25);
                raw[7] = clamp01(frame.bands[2] * 0.7 * frame.mid_side_coherence);
                raw[8] = clamp01(frame.centroid_velocity.max(0.0) * 0.8 + frame.bands[0] * 0.25);
                raw[9] = clamp01(frame.high_freq_resonance * 0.9);
                raw[10] = clamp01(frame.high_freq_resonance * 0.5 + frame.treble_transient * 0.5);
                raw[11] = clamp01(frame.vocal_presence * (1.0 - frame.beat_pulse) * 0.7);
            }
        }

        for i in 0..HEAD_COUNT {
            let tau = if raw[i] > self.smooth_heads[i] {
                ATTACK_TAU[i]
            } else {
                RELEASE_TAU[i]
            };
            let alpha = 1.0 - (-dt / tau).exp();
            let next = (f64::from(self.smooth_heads[i])
                + (f64::from(raw[i]) - f64::from(self.smooth_heads[i])) * alpha)
                as f32;
            self.smooth_heads[i] = if next < 0.005 { 0.0 } else { next.clamp(0.0, 1.0) };
        }

        AudioClassification {
            vocal: self.smooth_heads[0],
            bass: self.smooth_heads[1],
            drums: self.smooth_heads[2],
            instruments: self.smooth_heads[3],
            gunshot: self.smooth_heads[4],
            explosion: self.smooth_heads[5],
            gravel_surface: self.smooth_heads[6],
            engine_rumble: self.smooth_heads[7],
            boost_surge: self.smooth_heads[8],
            tire_screech: self.smooth_heads[9],
            melee_clash: self.smooth_heads[10],
            dialogue: self.smooth_heads[11],
        }
    }
}

pub struct NeuralHapticsEngine {
    pub analyzer: AudioSpectrumAnalyzer,
    pub classifier: HapticsAudioClassifier,
    elapsed_sec: f64,
    music_peak_ref: f64,
    music_silence_sec: f64,
    music_bass_bed: f64,
    music_inst_bed: f64,
    music_vocal_bed: f64,
    last_lg: f64,
    last_rg: f64,
    last_lt: f64,
    last_rt: f64,
}

impl Default for NeuralHapticsEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl NeuralHapticsEngine {
    pub fn new() -> Self {
        Self {
            analyzer: AudioSpectrumAnalyzer::new(),
            classifier: HapticsAudioClassifier::new(),
            elapsed_sec: 0.0,
            music_peak_ref: 0.24,
            music_silence_sec: 0.0,
            music_bass_bed: 0.0,
            music_inst_bed: 0.0,
            music_vocal_bed: 0.0,
            last_lg: 0.0,
            last_rg: 0.0,
            last_lt: 0.0,
            last_rt: 0.0,
        }
    }

    pub fn using_embedded_model(&self) -> bool {
        self.classifier.using_embedded_weights()
    }

    fn eval_role_signal(role: &str, f: &AudioFeatureFrame, cls: &AudioClassification) -> Option<f64> {
        let low = role.trim().to_ascii_lowercase();
        if low.is_empty() || low.contains("auto") {
            return None;
        }
        if low == "off" || low.contains("muted") {
            return Some(0.0);
        }
        if low.contains("sub") || low.contains("bass") || low.contains("kick") {
            return Some(
                (f64::from(cls.bass) * 0.65 + f64::from(f.bass_punch) * 0.55 + f64::from(f.beat_pulse) * 0.45)
                    .clamp(0.0, 1.0),
            );
        }
        if low.contains("beat") || low.contains("punch") || low.contains("impact") || low.contains("drum") {
            return Some(
                (f64::from(f.beat_pulse) * 0.72 + f64::from(cls.drums) * 0.55 + f64::from(f.bass_punch) * 0.35)
                    .clamp(0.0, 1.0),
            );
        }
        if low.contains("vocal air") || low.contains("harmony") {
            return Some(
                (f64::from(cls.vocal) * 0.60 + f64::from(f.vocal_air) * 0.60 + f64::from(f.bands[5]) * 0.20)
                    .clamp(0.0, 1.0),
            );
        }
        if low.contains("vocal") || low.contains("melody") || low.contains("lead") {
            return Some(
                (f64::from(cls.vocal) * 0.70 + f64::from(f.vocal_presence) * 0.55).clamp(0.0, 1.0),
            );
        }
        if low.contains("instrument") || low.contains("percussion") || low.contains("gunfire") {
            return Some(
                (f64::from(cls.instruments) * 0.65 + f64::from(f.instrument_energy) * 0.45 + f64::from(f.treble_transient) * 0.40)
                    .clamp(0.0, 1.0),
            );
        }
        if low.contains("engine") || low.contains("rumble") {
            return Some(
                (f64::from(cls.engine_rumble) * 0.75 + f64::from(f.bands[2]) * 0.45).clamp(0.0, 1.0),
            );
        }
        if low.contains("treble") || low.contains("sparkle") || low.contains("air") {
            return Some(
                (f64::from(f.treble) * 0.60 + f64::from(f.treble_transient) * 0.60).clamp(0.0, 1.0),
            );
        }
        None
    }

    pub fn process_stereo_and_evaluate(
        &mut self,
        interleaved: &[f32],
        channels: usize,
        sample_rate: u32,
        dt_sec: f64,
        cfg: &HapticsConfig,
        eco_mode: bool,
    ) -> DspAnalysis {
        let dt = if dt_sec.is_finite() && dt_sec > 0.0 {
            dt_sec.clamp(0.005, 0.20)
        } else {
            0.020
        };
        let frame = if interleaved.is_empty() {
            self.analyzer.tick_silence(dt)
        } else {
            self.analyzer
                .process_interleaved(interleaved, channels, sample_rate, dt)
        };
        self.evaluate_frame(&frame, dt, cfg, eco_mode)
    }

    pub fn evaluate_frame(
        &mut self,
        audio: &AudioFeatureFrame,
        dt: f64,
        cfg: &HapticsConfig,
        eco_mode: bool,
    ) -> DspAnalysis {
        self.elapsed_sec += dt;
        let cls = self.classifier.classify(audio, dt);

        // Expand 8 neural bands smoothly into 16 UI spectrum bars
        let mut spectrum_bars = Vec::with_capacity(16);
        for i in 0..8 {
            let a = (audio.bands[i] * 100.0).round().clamp(0.0, 100.0) as u8;
            let next = if i + 1 < 8 {
                ((audio.bands[i] * 0.55 + audio.bands[i + 1] * 0.45) * 100.0)
                    .round()
                    .clamp(0.0, 100.0) as u8
            } else {
                a
            };
            spectrum_bars.push(a);
            spectrum_bars.push(next);
        }

        let audio_rms_pct = (f64::from(audio.level) * 100.0)
            .max(f64::from(audio.raw_rms) * 260.0)
            .round()
            .clamp(0.0, 100.0) as u8;
        let vocal_gate_pct = (f64::from(cls.vocal).max(f64::from(audio.vocal_presence)) * 100.0)
            .round()
            .clamp(0.0, 100.0) as u8;

        if eco_mode || cfg.master_intensity_pct == 0 || audio.level < 0.015 {
            self.last_lg *= (-dt / 0.05).exp();
            self.last_rg *= (-dt / 0.05).exp();
            self.last_lt *= (-dt / 0.05).exp();
            self.last_rt *= (-dt / 0.05).exp();
            if self.last_lg < 0.01 {
                self.last_lg = 0.0;
            }
            if self.last_rg < 0.01 {
                self.last_rg = 0.0;
            }
            if self.last_lt < 0.01 {
                self.last_lt = 0.0;
            }
            if self.last_rt < 0.01 {
                self.last_rt = 0.0;
            }
            return DspAnalysis {
                spectrum_bars,
                audio_rms_pct: if eco_mode { 0 } else { audio_rms_pct },
                vocal_gate_pct: if eco_mode { 0 } else { vocal_gate_pct },
                left_grip_out: if eco_mode { 0 } else { (self.last_lg * 100.0).round() as u8 },
                right_grip_out: if eco_mode { 0 } else { (self.last_rg * 100.0).round() as u8 },
                left_trig_out: if eco_mode { 0 } else { (self.last_lt * 100.0).round() as u8 },
                right_trig_out: if eco_mode { 0 } else { (self.last_rt * 100.0).round() as u8 },
                neural_active: self.using_embedded_model(),
                detected_event: if eco_mode {
                    "Eco Locked".into()
                } else {
                    "Standby".into()
                },
                vocal_prob_pct: (cls.vocal * 100.0).round().clamp(0.0, 100.0) as u8,
                bass_prob_pct: (cls.bass * 100.0).round().clamp(0.0, 100.0) as u8,
                drums_prob_pct: (cls.drums * 100.0).round().clamp(0.0, 100.0) as u8,
            };
        }

        // Dynamic loudness reference (un-AGC'd real loudness with responsive tracking so normal YouTube/Spotify volume feels strong)
        let raw_rms = f64::from(audio.raw_rms);
        let raw_spike = f64::from(audio.raw_peak_spike);
        if raw_rms < 0.006 {
            self.music_silence_sec = (self.music_silence_sec + dt).min(10.0);
            if self.music_silence_sec > 2.0 {
                self.music_peak_ref += (0.24 - self.music_peak_ref) * (1.0 - (-dt / 3.0).exp());
            }
        } else {
            self.music_silence_sec = 0.0;
            if raw_rms > self.music_peak_ref {
                self.music_peak_ref += (raw_rms - self.music_peak_ref) * (1.0 - (-dt / 0.25).exp());
            } else {
                let target_floor = raw_rms.max(0.16);
                self.music_peak_ref +=
                    (target_floor - self.music_peak_ref) * (1.0 - (-dt / 24.0).exp());
            }
        }

        let lin_loud = ((raw_rms - 0.005) / (self.music_peak_ref - 0.005).max(0.12)).clamp(0.0, 1.0);
        let eff_loud = (lin_loud.powf(0.85) + (raw_spike * 1.6).clamp(0.0, 0.25))
            .max(f64::from(audio.level) * 0.72)
            .clamp(0.0, 1.0);

        // Rolling baseline tracking for musical groove & punch
        let bass_sig = (f64::from(cls.bass) * 0.88)
            .max(f64::from(audio.bass) * 0.82)
            * 0.65
            + f64::from(audio.bass_punch).max(f64::from(cls.drums)) * 0.55;
        let bass_sig = bass_sig.clamp(0.0, 1.0);
        let inst_sig = (f64::from(cls.instruments) * 0.88)
            .max(f64::from(audio.instrument_energy) * 0.82)
            * 0.72
            + f64::from(audio.treble_transient) * 0.48;
        let inst_sig = inst_sig.clamp(0.0, 1.0);
        let vocal_sig = if cls.vocal > 0.20 || audio.vocal_presence > 0.24 {
            ((f64::from(cls.vocal) - 0.14).max(0.0) / 0.86 * (0.58 + 0.42 * f64::from(audio.vocal_presence)))
                .max(f64::from(audio.vocal_presence) * 0.72)
                .clamp(0.0, 1.0)
        } else {
            0.0
        };

        self.music_bass_bed += (bass_sig - self.music_bass_bed) * (1.0 - (-dt / 0.36).exp());
        self.music_inst_bed += (inst_sig - self.music_inst_bed) * (1.0 - (-dt / 0.42).exp());
        self.music_vocal_bed += (vocal_sig - self.music_vocal_bed) * (1.0 - (-dt / 0.30).exp());

        let bass_delta = ((bass_sig - self.music_bass_bed * 0.86 - 0.04).max(0.0) * 3.0).clamp(0.0, 1.0);
        let inst_delta = ((inst_sig - self.music_inst_bed * 0.86 - 0.04).max(0.0) * 2.8).clamp(0.0, 1.0);
        let vocal_onset = ((vocal_sig - self.music_vocal_bed * 0.82 - 0.03).max(0.0) * 2.8).clamp(0.0, 1.0);

        let bass_crest = (f64::from(audio.beat_pulse) * 0.98)
            .max(f64::from(audio.bass_punch) * 0.90)
            .max(bass_delta)
            .clamp(0.0, 1.0);
        let inst_crest = (f64::from(audio.treble_transient) * 0.92)
            .max(f64::from(audio.spectral_flux) * 0.78)
            .max(inst_delta)
            .clamp(0.0, 1.0);

        let singer_active = cls.vocal >= 0.32 || audio.vocal_presence >= 0.34;
        let vocal_conf = ((f64::from(cls.vocal) - 0.28) / 0.48)
            .max((f64::from(audio.vocal_presence) - 0.28) / 0.55)
            .clamp(0.0, 1.0);

        let surface_scale = (f64::from(cfg.app_surface_pct) / 100.0).clamp(0.0, 1.5);
        let combat_scale = (f64::from(cfg.app_combat_pct) / 100.0).clamp(0.0, 1.5);

        let (mood_bass, mood_vocal, mood_overall) = match cfg.music_mood {
            MusicMood::Chill => (0.82, 0.86, 0.86),
            MusicMood::Vocals => (0.95, 1.20, 1.02),
            MusicMood::Club => (1.22, 0.92, 1.12),
        };

        let effective_mode = match cfg.mode {
            HapticMode::AutoHybrid => {
                if cls.dialogue > 0.54 && cls.bass < 0.35 && cls.drums < 0.30 && cls.gunshot < 0.35 {
                    HapticMode::CinemaFilm
                } else if cls.tire_screech > 0.56 || cls.engine_rumble > 0.68 {
                    HapticMode::RacingDrift
                } else if cls.gunshot > 0.58 || cls.explosion > 0.58 {
                    HapticMode::FpsAction
                } else {
                    HapticMode::MusicVocals
                }
            }
            other => other,
        };

        let mut lg: f64;
        let mut rg: f64;
        let mut lt: f64;
        let mut rt: f64;
        let event_name: &str;

        match effective_mode {
            HapticMode::MusicVocals | HapticMode::AutoHybrid => {
                let vocal_wave = 0.5 + 0.5 * (self.elapsed_sec * 7.8 + f64::from(audio.spectral_centroid) * 5.0).sin();
                let vocal_fluct = 0.52
                    + 0.48
                        * (vocal_onset * 0.46 + f64::from(audio.dynamic_contrast) * 0.24 + vocal_wave * 0.42)
                            .clamp(0.0, 1.0);

                // Left Grip: strong musical sub-bass + kick drum weight
                let lg_pulse = (f64::from(audio.beat_pulse) * 1.05).max(bass_crest * 0.98).max(f64::from(cls.drums) * 0.85);
                let lg_bed = bass_sig * 0.42;
                lg = ((lg_pulse * 0.78 + lg_bed * 0.45) * eff_loud * mood_bass * mood_overall).clamp(0.0, 1.0);

                // Right Grip: crisp instruments, snare hits, hi-hat/chord shimmer
                let rg_pulse = inst_crest.max(f64::from(cls.drums) * 0.78).max(f64::from(audio.beat_pulse) * 0.65);
                let rg_bed = inst_sig * 0.46 + bass_sig * 0.22;
                rg = ((rg_pulse * 0.72 + rg_bed * 0.46) * eff_loud * mood_overall).clamp(0.0, 1.0);

                // Left & Right Triggers: expressive lyrical singing ("wasp" voice on neural vocals) + crisp instrumental sparkle
                if singer_active {
                    let vocal_loud = (0.42 + 0.58 * eff_loud.powf(0.75)).clamp(0.35, 1.0);
                    let vocal_trig = ((0.54 + 0.46 * vocal_conf) * vocal_fluct * vocal_loud * mood_vocal).clamp(0.0, 1.0);
                    lt = vocal_trig;
                    rt = (vocal_trig * (0.86 + 0.14 * f64::from(audio.vocal_air).max(f64::from(audio.vocal_presence))))
                        .clamp(0.0, 1.0);
                } else {
                    // Clean, tactile instrumental pulse on triggers even during drops/solos
                    let inst_trig = ((0.22 + 0.48 * inst_crest.max(f64::from(audio.beat_pulse) * 0.70)) * eff_loud * mood_overall)
                        .clamp(0.0, 0.72);
                    lt = (inst_trig * (0.88 + 0.12 * f64::from(audio.beat_pulse))).clamp(0.0, 0.75);
                    rt = (inst_trig * (0.88 + 0.12 * f64::from(audio.treble_transient))).clamp(0.0, 0.75);
                }

                event_name = if eff_loud >= 0.42 && (cls.bass > 0.50 || audio.beat_pulse > 0.48) {
                    "Bass Drop"
                } else if singer_active {
                    "Vocals"
                } else if cls.drums > 0.45 {
                    "Drums & Groove"
                } else {
                    "Music Flow"
                };
            }
            HapticMode::FpsAction => {
                let gun = (f64::from(cls.gunshot) * 0.95 * combat_scale * eff_loud).clamp(0.0, 1.0);
                let expl = (f64::from(cls.explosion) * 1.05 * combat_scale * eff_loud).clamp(0.0, 1.0);
                let foot = (f64::from(cls.gravel_surface) * 0.35 * surface_scale * eff_loud).clamp(0.0, 0.45);
                lg = (expl * 0.95 + gun * 0.50 + f64::from(audio.bass_punch) * 0.35 * eff_loud).clamp(0.0, 1.0);
                rg = (gun * 0.85 + expl * 0.75 + foot + f64::from(audio.treble_transient) * 0.40 * eff_loud).clamp(0.0, 1.0);
                lt = (expl * 0.65 + gun * 0.35).clamp(0.0, 1.0);
                rt = (gun * 0.98 + expl * 0.65).clamp(0.0, 1.0);
                event_name = if expl > 0.35 {
                    "Explosion"
                } else if gun > 0.30 {
                    "Gunshot"
                } else {
                    "Combat Active"
                };
            }
            HapticMode::RacingDrift => {
                let eng = (f64::from(cls.engine_rumble) * 0.55 * surface_scale * eff_loud).clamp(0.0, 0.80);
                let gravel = (f64::from(cls.gravel_surface) * 0.55 * surface_scale * eff_loud).clamp(0.0, 0.75);
                let boost = (f64::from(cls.boost_surge) * 0.88 * combat_scale * eff_loud).clamp(0.0, 1.0);
                let tire = (f64::from(cls.tire_screech) * 0.90 * combat_scale * eff_loud).clamp(0.0, 1.0);
                let crash = (f64::from(cls.explosion) * 0.95 * combat_scale * eff_loud).clamp(0.0, 1.0);
                lg = (crash + boost * 0.75 + eng * 0.65 + gravel * 0.45).clamp(0.0, 1.0);
                rg = (gravel + eng * 0.75 + boost * 0.80 + crash * 0.85).clamp(0.0, 1.0);
                lt = (tire * 0.92 + crash * 0.55).clamp(0.0, 1.0);
                rt = (boost * 0.90 + eng * 0.35 + crash * 0.55).clamp(0.0, 1.0);
                event_name = if crash > 0.35 {
                    "Impact"
                } else if tire > 0.35 {
                    "Tire Drift"
                } else if boost > 0.35 {
                    "Boost Surge"
                } else {
                    "Engine & Road"
                };
            }
            HapticMode::RpgMelee => {
                let clash = (f64::from(cls.melee_clash) * 0.92 * combat_scale * eff_loud).clamp(0.0, 1.0);
                let slam = (f64::from(cls.explosion) * 0.95 * combat_scale * eff_loud).clamp(0.0, 1.0);
                let ambient = (f64::from(audio.bass_punch) * 0.45 * surface_scale * eff_loud).clamp(0.0, 0.65);
                lg = (slam * 0.95 + clash * 0.55 + ambient).clamp(0.0, 1.0);
                rg = (clash * 0.90 + slam * 0.72 + f64::from(audio.treble_transient) * 0.45 * eff_loud).clamp(0.0, 1.0);
                lt = (clash * 0.75 + slam * 0.50).clamp(0.0, 1.0);
                rt = (clash * 0.85 + slam * 0.55).clamp(0.0, 1.0);
                event_name = if slam > 0.35 {
                    "Boss Slam"
                } else if clash > 0.30 {
                    "Melee Clash"
                } else {
                    "Adventure"
                };
            }
            HapticMode::CinemaFilm => {
                let dialogue_only = (cls.dialogue > 0.40 || cls.vocal > 0.44) && cls.explosion < 0.38 && eff_loud < 0.70;
                if dialogue_only {
                    lg = 0.0;
                    rg = 0.0;
                    lt = 0.0;
                    rt = 0.0;
                    event_name = "Dialogue Duck";
                } else {
                    let lfe = (f64::from(cls.explosion).max(f64::from(cls.bass) * 0.82) * 0.95 * combat_scale * eff_loud)
                        .clamp(0.0, 1.0);
                    let sharp = (f64::from(cls.gunshot).max(f64::from(cls.explosion) * 0.75) * 0.80 * combat_scale * eff_loud)
                        .clamp(0.0, 1.0);
                    lg = lfe;
                    rg = (lfe * 0.78 + f64::from(audio.treble_transient) * 0.35 * eff_loud).clamp(0.0, 1.0);
                    lt = (sharp * 0.72).clamp(0.0, 1.0);
                    rt = (sharp * 0.82).clamp(0.0, 1.0);
                    event_name = if lfe > 0.35 { "Cinema LFE" } else { "Cinema" };
                }
            }
        }

        // Apply custom per-motor frequency roles if user overrode from Auto (Neural AI)
        if let Some(ov) = Self::eval_role_signal(&cfg.motor_roles[0], audio, &cls) {
            lg = (ov * eff_loud * mood_overall).clamp(0.0, 1.0);
        }
        if let Some(ov) = Self::eval_role_signal(&cfg.motor_roles[1], audio, &cls) {
            rg = (ov * eff_loud * mood_overall).clamp(0.0, 1.0);
        }
        if let Some(ov) = Self::eval_role_signal(&cfg.motor_roles[2], audio, &cls) {
            lt = (ov * eff_loud * mood_overall).clamp(0.0, 1.0);
        }
        if let Some(ov) = Self::eval_role_signal(&cfg.motor_roles[3], audio, &cls) {
            rt = (ov * eff_loud * mood_overall).clamp(0.0, 1.0);
        }

        // Stereo directional cues
        if cfg.stereo_cues && audio.level > 0.04 {
            let pan = f64::from(audio.stereo_pan).clamp(-1.0, 1.0);
            let left_bias = (1.0 - pan.max(0.0) * 0.45).clamp(0.55, 1.0);
            let right_bias = (1.0 - (-pan).max(0.0) * 0.45).clamp(0.55, 1.0);
            lg *= left_bias;
            rg *= right_bias;
            lt *= left_bias;
            rt *= right_bias;
        }

        // Comfort tier + Master + Per-motor sliders (full-punch responsive curve so motors feel strong!)
        let comfort_gain = match cfg.comfort {
            ComfortLevel::Feather => 0.72,
            ComfortLevel::Balanced => 0.92,
            ComfortLevel::FullPunch => 1.15,
        };
        let master = f64::from(cfg.master_intensity_pct) / 100.0;
        // Relative motor balance: 60% = 0.82x, 85% = 1.0x, 100% = 1.15x (0% = 0.0x)
        let motor_gain = |pct: u8| -> f64 {
            if pct == 0 {
                0.0
            } else {
                (f64::from(pct) / 85.0).clamp(0.0, 1.25)
            }
        };

        let t_lg = (lg * master * comfort_gain * motor_gain(cfg.left_grip_pct)).clamp(0.0, 1.0);
        let t_rg = (rg * master * comfort_gain * motor_gain(cfg.right_grip_pct)).clamp(0.0, 1.0);
        let t_lt = (lt * master * comfort_gain * motor_gain(cfg.left_trigger_pct)).clamp(0.0, 1.0);
        let t_rt = (rt * master * comfort_gain * motor_gain(cfg.right_trigger_pct)).clamp(0.0, 1.0);

        let att = 1.0 - (-dt / 0.012).exp();
        let rel = 1.0 - (-dt / 0.055).exp();
        let step = |cur: f64, tgt: f64| -> f64 {
            let next = cur + (tgt - cur) * if tgt > cur { att } else { rel };
            if next < 0.008 {
                0.0
            } else {
                next.clamp(0.0, 1.0)
            }
        };

        self.last_lg = step(self.last_lg, t_lg);
        self.last_rg = step(self.last_rg, t_rg);
        self.last_lt = step(self.last_lt, t_lt);
        self.last_rt = step(self.last_rt, t_rt);

        DspAnalysis {
            spectrum_bars,
            audio_rms_pct,
            vocal_gate_pct,
            left_grip_out: (self.last_lg * 100.0).round().clamp(0.0, 100.0) as u8,
            right_grip_out: (self.last_rg * 100.0).round().clamp(0.0, 100.0) as u8,
            left_trig_out: (self.last_lt * 100.0).round().clamp(0.0, 100.0) as u8,
            right_trig_out: (self.last_rt * 100.0).round().clamp(0.0, 100.0) as u8,
            neural_active: self.using_embedded_model(),
            detected_event: event_name.to_string(),
            vocal_prob_pct: (cls.vocal * 100.0).round().clamp(0.0, 100.0) as u8,
            bass_prob_pct: (cls.bass * 100.0).round().clamp(0.0, 100.0) as u8,
            drums_prob_pct: (cls.drums * 100.0).round().clamp(0.0, 100.0) as u8,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_pretrained_model_loads_and_drives_all_4_motors_on_music() {
        let mut engine = NeuralHapticsEngine::new();
        assert!(engine.using_embedded_model(), "Embedded HapticsModelWeights.json must load");

        let mut cfg = HapticsConfig::default();
        cfg.mode = HapticMode::MusicVocals;
        cfg.comfort = ComfortLevel::FullPunch;
        cfg.master_intensity_pct = 85;
        cfg.left_grip_pct = 85;
        cfg.right_grip_pct = 85;
        cfg.left_trigger_pct = 75;
        cfg.right_trigger_pct = 75;
        cfg.universal_haptics = true;

        // 1. Silence must yield zero motors
        let silent = engine.process_stereo_and_evaluate(&[], 2, 48_000, 0.025, &cfg, false);
        assert_eq!(silent.left_grip_out, 0);
        assert_eq!(silent.right_grip_out, 0);
        assert_eq!(silent.left_trig_out, 0);
        assert_eq!(silent.right_trig_out, 0);

        // 2. Stereo music with 60Hz bass kick + centered 440Hz/880Hz vocal harmonics
        let sr = 48_000u32;
        let frames = 1024usize;
        let mut pcm = Vec::with_capacity(frames * 2);
        for i in 0..frames {
            let t = i as f32 / sr as f32;
            let bass = (2.0 * PI * 62.0 * t).sin() * 0.55;
            let vocal = (2.0 * PI * 440.0 * t).sin() * 0.25 + (2.0 * PI * 880.0 * t).sin() * 0.16;
            let inst_l = (2.0 * PI * 1600.0 * t).sin() * 0.12;
            let inst_r = (2.0 * PI * 2100.0 * t).sin() * 0.12;
            pcm.push((bass + vocal + inst_l).clamp(-1.0, 1.0));
            pcm.push((bass + vocal + inst_r).clamp(-1.0, 1.0));
        }

        let mut last = silent;
        for _ in 0..8 {
            last = engine.process_stereo_and_evaluate(&pcm, 2, sr, 0.021, &cfg, false);
        }
        assert!(last.neural_active);
        assert!(last.left_grip_out >= 30, "Expected strong left grip bass, got {}", last.left_grip_out);
        assert!(last.right_grip_out >= 25, "Expected strong right grip, got {}", last.right_grip_out);
        assert!(last.left_trig_out >= 20, "Expected active left trigger motor, got {}", last.left_trig_out);
        assert!(last.right_trig_out >= 20, "Expected active right trigger motor, got {}", last.right_trig_out);
    }
}
