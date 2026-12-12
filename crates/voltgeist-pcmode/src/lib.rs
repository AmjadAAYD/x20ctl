pub mod foreground;
pub mod macros;
pub mod pipeline;
pub mod runtime;

pub use foreground::{
    clean_process_stem, detect_currently_playing_game, detect_foreground_game,
    detect_live_catalog800_game, match_currently_playing_game, match_foreground_window,
    match_live_catalog800_game, query_foreground_window_info, query_running_processes,
    ForegroundGameMatch,
};
pub use macros::{
    MacroPlaybackMode, MacroRunner, MacroStep, MacroTickOutput, PcMacroOptions,
};
pub use pipeline::{
    compute_mouse_pointer_delta, probe_driver_environment, GyroActivation, GyroAimProcessor,
    PcModeConfig, PcModeEngine, PcModeStatusReport, RapidTriggerState, SnapTapState, SocdMode,
    ViGEmDriverProbe, VirtualControllerFrame, VirtualTarget,
};
pub use runtime::{
    inject_mouse_button, inject_mouse_motion, PcModeRuntime, PcModeRuntimeStatus,
};
