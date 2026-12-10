pub mod analog_studio;
pub mod artwork;
pub mod backup;
pub mod catalog800;
pub mod codec;
pub mod d10;
pub mod discovery;
pub mod gamedb;
pub mod games;
pub mod gamesir;
pub mod keylinker;
pub mod krly;
pub mod models;
pub mod screen;
pub mod updater;

pub use analog_studio::{
    decode_x20c1_code, encode_x20c1_code, evaluate_fritsch_carlson_spline, generate_archetype,
    process_stick_sample, AnalogStudioChannel, AngleSnapMode, DeadzoneShape, SplineNode,
    StickEvalOutput,
};
pub use artwork::{
    cache_and_read_artwork_data_uri, detect_local_steam_appid, evict_lru_cache_to_budget,
    get_artwork_cache_stats, prefetch_artwork_urls, read_local_build_fingerprint,
    resolve_game_art_pool, wallpaper_cache_dir, ArtworkCacheStats, GameArtPool, GameWallpaperItem,
    WallpaperSourceKind, ARTWORK_REFRESH_TTL_SECS, DEFAULT_ARTWORK_CACHE_BUDGET_BYTES,
    MAX_WALLPAPERS_PER_GAME,
};
pub use backup::{
    create_backup_snapshot, inspect_descriptor_bits, list_backups, list_backups_in_dir,
    load_backup_from_file, restore_backup, restore_backup_in_dir, save_backup,
    verify_read_back_unlock, DescriptorBitField, ReadBackVerification, SettingsBackupSnapshot,
};
pub use catalog800::{
    famous_800_games, fuzzy_match_game, pick_daily_game, today_iso_date, FamousGame,
};
pub use codec::{
    apply_lighting_to_24byte_record, build_changekey_writes, build_lighting_write,
    build_macro_writes, build_motor_write, build_stick_write, build_trigger_write,
    build_turbo_write, compile_studio_packets, decode_changekey_payload, decode_curves_payload,
    decode_lighting_payload, decode_macro_host_record, decode_macro_payload, decode_motor_payload,
    decode_rle_key_list,
    encode_changekey_payload, encode_curves_payload, encode_lighting_payload, encode_macro_payload,
    encode_motor_payload, lighting_mode_byte_x20_pro, patch_curves_record, ApplyConfigReport,
    CompiledPacket, CurveChannel, Key, LightingEntry, MacroProgram, MacroWireStep, MaskLayout,
    MotorSettings, StudioApplyPayload, StudioCurveInput, StudioMacroSlotInput,
    StudioMacroStepInput, TurboRecord, CHANGEKEY_DEFAULT_SOURCES, KEYLINKER_ACK_OK,
    MACRO_ANALOG_NEUTRAL, STICK_MAX_PROGRESS, TRIGGER_MAX_PROGRESS, X20_MACRO_KEYS,
    X20_PRO_LIGHTING_RECORD_LEN,
};
pub use d10::{
    apply_d10_vibration_guard, build_d10_hardware_insights, build_d10_rumble_packet,
    parse_d10_input_report, parse_d10_rf_special_buttons, parse_d10_wired_motion_report,
    parse_d10_wireless_motion_report, parse_d10_wireless_special_report, D10FreshnessGuard,
    D10HardwareInsights, D10ImuRawSample, D10InputFrame, D10LinkKind, D10SpecialButtons,
    D10WirelessScheduler, D10WirelessSlot, D10_EP02_RUMBLE_LEN, D10_EP81_REPORT_LEN,
    D10_EP83_HEADER, D10_EP83_REPORT_LEN, D10_RECEIVER_PID, D10_RECEIVER_VID, D10_RF_MOTION_REQ,
    D10_RF_SPECIAL_BYTE_INDEX, D10_RF_SPECIAL_REQ, D10_USB_PID, D10_USB_VID,
    D10_WINUSB_INTERFACE_GUID, D10_WIRED_INPUT_EP, D10_WIRED_MOTION_EP, D10_WIRED_RUMBLE_EP,
    D10_WIRELESS_MOTION_LEN, D10_WIRELESS_SPECIAL_LEN,
};
pub use discovery::{
    decode_macro_limits, parse_capabilities, Capabilities, CapabilitySummary, DiscoveryPreset,
    DiscoveryReport, SLOT_ORDER,
};
pub use gamedb::{
    get_gamedb_status, load_gamedb_config, lookup_launchbox_local, parse_launchbox_metadata_xml,
    query_emumovies, query_igdb, query_steam_store_search, query_steamgriddb, query_thegamesdb,
    save_gamedb_config, search_all_game_databases, search_launchbox_local_many,
    sync_launchbox_metadata_db, GameDbProviderConfig, GameDbSearchResult, GameDbStatus,
    LaunchBoxCompactEntry, EMUMOVIES_API_BASE, IGDB_API_BASE, LAUNCHBOX_IMAGES_BASE,
    LAUNCHBOX_METADATA_ZIP_URL, STEAMGRIDDB_API_BASE, THEGAMESDB_API_BASE,
};
pub use games::{
    add_custom_game_exe, add_custom_game_folder, icon_cache_dir, launch_game_entry,
    list_cached_game_icons, load_cached_games_fast, resolve_steam_store_art, save_cached_games,
    scan_installed_games, search_and_add_game_match, ResolvedGameArt,
};
pub use gamesir::{
    build_gamesir_packet, compile_gamesir_register_writes, decode_gamesir_game_profile,
    decode_gamesir_home_ring_quad, decode_gamesir_light_profile, decode_gamesir_profile_for_model,
    encode_gamesir_game_profile, encode_gamesir_home_ring_quad, encode_gamesir_light_profile,
    gamesir_bank, gamesir_calibration_packet, gamesir_cmd, gamesir_decode_battery_and_charging,
    gamesir_device_from_vid_pid, gamesir_diff_range, gamesir_heartbeat_packet,
    gamesir_keycode_from_label, gamesir_light_preset, gamesir_light_status_packet,
    gamesir_macro_record_packet, gamesir_model_has_battery, gamesir_model_profile_size,
    gamesir_read_current_profile_packet, gamesir_read_fw_packet, gamesir_read_profile_packets,
    gamesir_report_rate_code, gamesir_report_rate_hz, gamesir_switch_profile_packet,
    gamesir_vibrate_packet, gamesir_write_profile_packets, is_populated_gamesir_state_report,
    parse_gamesir_fw_version, parse_gamesir_g7pro_battery_report, parse_gamesir_state_report, GameSirAudio, GameSirAxisMapping, GameSirBackButton, GameSirCurve,
    GameSirDeadzone, GameSirDeviceDescriptor, GameSirFullApplyPayload, GameSirFunData,
    GameSirFwVersion, GameSirGameProfile, GameSirHairTrigger, GameSirHomeRingConfig,
    GameSirHomeRingQuad, GameSirKeyMapping, GameSirLightAnimation, GameSirLightFrame,
    GameSirLightProfile, GameSirLiveState, GameSirMacro, GameSirMacroStep, GameSirMotionConfig,
    GameSirMotionWrite, GameSirMotors, GameSirPacket, GameSirPaddleMacroWrite, GameSirRegWrite,
    GameSirRgb, GameSirShift, GameSirStickConfig, GameSirTransportKind, GameSirTriggerConfig,
    GAMESIR_CHUNK_SIZE, GAMESIR_CONFIG_USAGE_PAGE, GAMESIR_G7_PRO_8K_PROFILE_SIZE,
    GAMESIR_GAME_PROFILE_SIZE, GAMESIR_HID_REPORT_LEN, GAMESIR_LIGHT_PROFILE_SIZE,
    GAMESIR_OUTPUT_REPORT_ID, GAMESIR_RESPONSE_REPORT_ID, GAMESIR_STATE_REPORT_ID,
    GAMESIR_TARANTULA_8K_PROFILE_SIZE, GAMESIR_VID,
};
pub use keylinker::{
    crc8, host_length, plain_length, save_button_serial, scramble, unscramble,
    validate_safe_write, MenuKind, Op, Packet, ProtocolError, SerialCounter, CRC_POLY,
    FRAME_OVERHEAD, MAX_PACKET, SEND_DATA_KEY, SERIAL_KEY,
};
pub use krly::{
    build_krly_upload_plan, encode_krly_frame, is_krly_rear_paddle, krly_is_ack, krly_key_code,
    krly_key_name, krly_macro_step_payload, krly_motor_test_payload, krly_paddle_clear_payload,
    krly_paddle_passthrough_payload, normalize_krly_key_name, parse_krly_battery,
    parse_krly_version, studio_payload_to_krly_profile, KrlyBattery, KrlyFrameReader,
    KrlyMacroPages, KrlyMappingPages, KrlyPaddleAssignment, KrlyPaddleKind, KrlyPaddleMacroStep,
    KrlyRange, KrlySettings, KrlySettingsPages, KrlyStick, KrlyTurboEntry, KrlyVersion,
    KRLY_CHUNK_SIZE, KRLY_CMD_BEGIN_UPLOAD, KRLY_CMD_CALIBRATE, KRLY_CMD_END_UPLOAD,
    KRLY_CMD_FACTORY_RESET, KRLY_CMD_MACRO_STEP, KRLY_CMD_MAPPING, KRLY_CMD_MOTORS,
    KRLY_CMD_MOTOR_TEST, KRLY_CMD_QUERY_BATTERY, KRLY_CMD_QUERY_MACROS, KRLY_CMD_QUERY_MAPPINGS,
    KRLY_CMD_QUERY_SETTINGS, KRLY_CMD_QUERY_VERSION, KRLY_CMD_SELF_CAL_RESULT_A,
    KRLY_CMD_SELF_CAL_RESULT_B, KRLY_CMD_SELF_CAL_START, KRLY_CMD_SELF_CAL_STOP,
    KRLY_CMD_SET_MODE, KRLY_CMD_STICKS, KRLY_CMD_TRIGGERS, KRLY_CMD_TURBO, KRLY_CREDIT_AUTHOR,
    KRLY_CREDIT_REPO_URL, KRLY_MAX_MACRO_STEPS, KRLY_NOTIFY_UUID, KRLY_SERVICE_UUID,
    KRLY_WRITE_UUID,
};
pub use models::{
    controller_catalog, make_slot, make_slot_with_link, AppState, ConnectionMode,
    ControllerCatalogEntry, ControllerFinish, ControllerModelId, DailyGamePick, GameEntry,
    PlayerSlot, ProtocolSelfTestReport,
};
pub use screen::{
    build_screen_crc_query, build_screen_data_packet, build_screen_flash_query,
    build_screen_handshake, encode_animation_screen_asset_fitting, encode_rgba_frame_rgb565,
    encode_screen_metadata, encode_still_screen_asset, identify_screen_chip,
    is_supported_screen_flash, probe_screen_com_ports, rgb888_to_rgb565_be, screen_crc32,
    screen_nonce_now, validate_screen_handshake, ScreenComProbeResult, ScreenProject,
    ScreenTemplateKind, ScreenUploadReport, SCREEN_ASSET_ADDRESS, SCREEN_FRAME_BYTES,
    SCREEN_HEIGHT, SCREEN_MAX_UPLOAD_BYTES, SCREEN_METADATA_ADDRESS, SCREEN_MODEL_MAGIC,
    SCREEN_WIDTH, SCREEN_X20_PRO_MAGIC,
};
pub use updater::{
    atomic_swap_executable, check_github_updates, cleanup_previous_exe_backup, compare_versions,
    download_and_install_update, parse_releases_json, parse_sha256_sums, sha256_hex,
    UpdateCheckResult, UpdateInstallResult, UpdateRelease, CURRENT_APP_VERSION,
    GITHUB_RELEASES_API, GITHUB_RELEASES_PAGE,
};
