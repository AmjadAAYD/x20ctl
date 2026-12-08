pub mod ambient;
pub mod dsp;
pub mod loopback;
pub mod neural;
pub mod patterns;
pub mod wasapi;

pub use ambient::{sample_screen_ambient_rgb, AmbientRgbSample};
pub use dsp::{
    analyze_pcm_frame, default_ambient_pcm, synthesize_soundboard_pcm, ComfortLevel, DspAnalysis,
    HapticMode, HapticsConfig, MusicMood, SoundboardPreset, SPECTRUM_BANDS_HZ,
};
pub use loopback::{WasapiHapticsRuntime, WasapiLoopbackStatus};
pub use neural::{
    AudioClassification, AudioFeatureFrame, AudioSpectrumAnalyzer, HapticsAudioClassifier,
    NeuralHapticsEngine,
};
pub use patterns::{
    builtin_vibration_patterns, export_x20hap_json, import_x20hap_json, HapticsProfileExport,
    VibrationPattern, WeaponRecoilPreset,
};
pub use wasapi::{
    compute_haptics_telemetry, query_active_audio_endpoint, trigger_soundboard_haptic,
    HapticsTelemetrySnapshot, SoundboardResult,
};
