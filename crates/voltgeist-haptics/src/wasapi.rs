use serde::{Deserialize, Serialize};
use voltgeist_transport::{pulse_gamesir_rumble_hid, pulse_xinput_rumble};

use crate::dsp::{
    analyze_pcm_frame, default_ambient_pcm, synthesize_soundboard_pcm, DspAnalysis, HapticsConfig,
    SoundboardPreset,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HapticsTelemetrySnapshot {
    pub endpoint_name: String,
    pub sample_rate_hz: u32,
    pub eco_locked: bool,
    pub analysis: DspAnalysis,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SoundboardResult {
    pub preset: SoundboardPreset,
    pub dispatched_left_pct: u8,
    pub dispatched_right_pct: u8,
    pub status_message: String,
    pub analysis: DspAnalysis,
}

#[cfg(target_os = "windows")]
pub fn query_active_audio_endpoint() -> String {
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct WaveOutCapsW {
        w_mid: u16,
        w_pid: u16,
        v_driver_version: u32,
        sz_pname: [u16; 32],
        dw_formats: u32,
        w_channels: u16,
        w_reserved1: u16,
        dw_support: u32,
    }

    #[link(name = "winmm")]
    extern "system" {
        fn waveOutGetNumDevs() -> u32;
        fn waveOutGetDevCapsW(u_device_id: usize, pwoc: *mut WaveOutCapsW, cbwoc: u32) -> u32;
    }

    unsafe {
        if waveOutGetNumDevs() == 0 {
            return "Windows Audio (Muted / Standby)".into();
        }
        let mut caps = WaveOutCapsW {
            w_mid: 0,
            w_pid: 0,
            v_driver_version: 0,
            sz_pname: [0u16; 32],
            dw_formats: 0,
            w_channels: 0,
            w_reserved1: 0,
            dw_support: 0,
        };
        let rc = waveOutGetDevCapsW(
            0,
            &mut caps as *mut WaveOutCapsW,
            core::mem::size_of::<WaveOutCapsW>() as u32,
        );
        if rc != 0 {
            return "WASAPI Default Render".into();
        }
        let end = caps.sz_pname.iter().position(|&c| c == 0).unwrap_or(caps.sz_pname.len());
        let name = String::from_utf16_lossy(&caps.sz_pname[..end]).trim().to_string();
        if name.is_empty() {
            "WASAPI Default Render".into()
        } else {
            name
        }
    }
}

#[cfg(target_os = "linux")]
pub fn query_active_audio_endpoint() -> String {
    if let Ok(out) = std::process::Command::new("pactl")
        .args(["get-default-sink"])
        .output()
    {
        if out.status.success() {
            let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !name.is_empty() {
                return format!("PipeWire / PulseAudio ({name})");
            }
        }
    }
    "PipeWire / PulseAudio Monitor".into()
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
pub fn query_active_audio_endpoint() -> String {
    "System Default Audio".into()
}

pub fn compute_haptics_telemetry(cfg: &HapticsConfig, eco_mode: bool) -> HapticsTelemetrySnapshot {
    let sample_rate = 48_000;
    let pcm = default_ambient_pcm(cfg, sample_rate);
    let analysis = analyze_pcm_frame(&pcm, sample_rate, cfg, eco_mode);
    HapticsTelemetrySnapshot {
        endpoint_name: query_active_audio_endpoint(),
        sample_rate_hz: sample_rate,
        eco_locked: eco_mode,
        analysis,
    }
}

pub fn trigger_soundboard_haptic(
    slot_index: u8,
    preset: SoundboardPreset,
    cfg: &HapticsConfig,
    eco_mode: bool,
) -> Result<SoundboardResult, String> {
    if eco_mode {
        return Err("Eco Saver is active; unlock Eco Mode to fire soundboard haptics.".into());
    }
    let sample_rate = 48_000;
    let pcm = synthesize_soundboard_pcm(preset, sample_rate);
    let analysis = analyze_pcm_frame(&pcm, sample_rate, cfg, false);

    let duration_ms = match preset {
        SoundboardPreset::ImpulseTap => 120,
        SoundboardPreset::RecoilKick => 220,
        SoundboardPreset::EngineIdle => 360,
        SoundboardPreset::SubBass => 400,
        SoundboardPreset::FootstepThud => 160,
        SoundboardPreset::VictoryChime => 280,
    };

    let status_message = match pulse_xinput_rumble(
        slot_index,
        analysis.left_grip_out,
        analysis.right_grip_out,
        duration_ms,
    ) {
        Ok(msg) => msg,
        Err(preview_msg) => match pulse_gamesir_rumble_hid(
            analysis.left_grip_out,
            analysis.right_grip_out,
            u32::from(duration_ms),
        ) {
            Ok(gs_msg) => gs_msg,
            Err(_) => preview_msg,
        },
    };

    Ok(SoundboardResult {
        preset,
        dispatched_left_pct: analysis.left_grip_out,
        dispatched_right_pct: analysis.right_grip_out,
        status_message,
        analysis,
    })
}
