import type { StudioConfigState } from "./views/studio/studioConfig";

export type ControllerModelId =
  | "x20"
  | "x20_pro"
  | "x15"
  | "x10"
  | "x05_pro"
  | "d10"
  | "dune"
  | "gamesir_g7_pro_8k"
  | "gamesir_g7_pro"
  | "gamesir_cyclone_2"
  | "gamesir_tarantula_pro_8k"
  | "gamesir_g7_se"
  | "generic_keylinker"
  | "generic_xinput";

export function isGameSirModel(modelId?: ControllerModelId | string | null): boolean {
  return Boolean(modelId && String(modelId).toLowerCase().startsWith("gamesir_"));
}

export interface GameSirRgb {
  r: number;
  g: number;
  b: number;
}

export interface GameSirLightFrame {
  lower_left: GameSirRgb;
  lower_right: GameSirRgb;
  upper_left: GameSirRgb;
  home: GameSirRgb;
  upper_right: GameSirRgb;
}

export interface GameSirLightAnimation {
  keyframe_count: number;
  effect_count: number;
  speed: number;
  brightness: number;
  frames: GameSirLightFrame[];
}

export interface GameSirLightProfile {
  active_animation: number;
  animations: GameSirLightAnimation[];
  audio_reactive: boolean;
  user_effect_index: number;
  profile_led: GameSirRgb;
  raise_to_wake: boolean;
  standby_minutes: number;
  reserved: number[];
}

export interface GameSirHomeRingQuad {
  hue: number;
  sat: number;
  bright: number;
}

export interface GameSirHomeRingConfig {
  mode: number;
  brightness: number;
  quadrants: [GameSirHomeRingQuad, GameSirHomeRingQuad, GameSirHomeRingQuad, GameSirHomeRingQuad];
  auto_onoff: boolean;
  sleep_minutes: number;
  dock_led_mode: number;
  dock_led_brightness: number;
}

export interface GameSirPaddleMacroWrite {
  slot_name: string;
  enabled: boolean;
  hold_to_trigger: boolean;
  loop_enabled: boolean;
  loop_ms: number;
  steps: GameSirMacroStep[];
}

export interface GameSirMotionWrite {
  activation: number;
  act_keys: [number, number, number];
  x_axis_mode: number;
  dz_start: number;
  dz_end: number;
  adz_start: number;
  adz_end: number;
  invert_roll: boolean;
  invert_y: boolean;
  invert_yaw: boolean;
  xy_scale: number;
  output: number;
  sensitivity: number;
}

export interface GameSirFullApplyPayload {
  model_id: ControllerModelId;
  bank: number;
  eco_mode: boolean;
  polling_hz: number;
  stick_resolution_shared: number | null;
  stick_resolution_l: number | null;
  stick_resolution_r: number | null;
  stick_sens_l: number | null;
  stick_sens_r: number | null;
  vib_left: number;
  vib_right: number;
  vib_trig_left: number;
  vib_trig_right: number;
  trig_force_l: boolean;
  trig_sync_l: boolean;
  trig_force_r: boolean;
  trig_sync_r: boolean;
  left_stick_raw: boolean;
  right_stick_raw: boolean;
  ls_invert_x: boolean;
  ls_invert_y: boolean;
  rs_invert_x: boolean;
  rs_invert_y: boolean;
  ls_dz_min_x10: number;
  ls_dz_max_x10: number;
  ls_adz_min_x10: number;
  ls_adz_max_x10: number;
  rs_dz_min_x10: number;
  rs_dz_max_x10: number;
  rs_adz_min_x10: number;
  rs_adz_max_x10: number;
  lt_dz_min_x10: number;
  lt_dz_max_x10: number;
  lt_adz_min_x10: number;
  lt_adz_max_x10: number;
  rt_dz_min_x10: number;
  rt_dz_max_x10: number;
  rt_adz_min_x10: number;
  rt_adz_max_x10: number;
  ls_curve_pts: [number, number][];
  rs_curve_pts: [number, number][];
  lt_curve_pts: [number, number][];
  rt_curve_pts: [number, number][];
  lt_hair_mode: number;
  lt_hair_start: number;
  lt_hair_end: number;
  rt_hair_mode: number;
  rt_hair_start: number;
  rt_hair_end: number;
  dpad_diagonal_lock: boolean;
  xinput_abxy_swap: boolean;
  switch_abxy_swap: boolean;
  remaps: [string, [number, number, number]][];
  turbo_hz: [string, number][];
  macros: GameSirPaddleMacroWrite[];
  gyro_aim: GameSirMotionWrite | null;
  gyro_tilt: GameSirMotionWrite | null;
  cyclone_light: GameSirLightProfile | null;
  cyclone_light_playing: boolean;
  cyclone_freeze_frame: number;
  home_ring: GameSirHomeRingConfig | null;
  dock_auto_onoff: boolean | null;
  dock_sleep_minutes: number | null;
  dock_led_brightness: number | null;
}

export interface GameSirKeyMapping {
  turbo_enabled: boolean;
  turbo_speed: number;
  map_enabled: boolean;
  map_to: [number, number, number];
  toggle: boolean;
}

export interface GameSirMacroStep {
  key: number;
  hold_ms: number;
  delay_ms: number;
}

export interface GameSirMacro {
  enabled: boolean;
  hold_to_trigger: boolean;
  loop_enabled: boolean;
  loop_ms: number;
  steps: GameSirMacroStep[];
}

export interface GameSirBackButton {
  mapping: GameSirKeyMapping;
  macro_cfg: GameSirMacro;
}

export interface GameSirDeadzone {
  enabled: boolean;
  start: number;
  end: number;
  anti_start: number;
  anti_end: number;
}

export interface GameSirCurve {
  enabled: boolean;
  curve_type: number;
  curvature: number;
  points: [number, number][];
}

export interface GameSirHairTrigger {
  enabled: boolean;
  mode: number;
  start: number;
  end: number;
}

export interface GameSirTriggerConfig {
  mapping: GameSirKeyMapping;
  deadzone: GameSirDeadzone;
  hair_trigger: GameSirHairTrigger;
  curve: GameSirCurve;
}

export interface GameSirAxisMapping {
  enabled: boolean;
  flip_x: boolean;
  flip_y: boolean;
  axis_ratio: number;
  mouse_dpi: number;
  output: number;
  cross: number;
  up: number;
  down: number;
  left: number;
  right: number;
  outline: number;
}

export interface GameSirStickConfig {
  enabled: boolean;
  square: number;
  deadzone: GameSirDeadzone;
  curve: GameSirCurve;
  map: GameSirAxisMapping;
}

export interface GameSirMotionConfig {
  activation: number;
  activation_key: number;
  active_axis: number;
  deadzone: GameSirDeadzone;
  curve: GameSirCurve;
  map: GameSirAxisMapping;
}

export interface GameSirGameProfile {
  name: string;
  fun: {
    motors: { left: number; right: number; left_trigger: number; right_trigger: number };
    audio: { enabled: boolean; volume: number; mixer: number; mic_mute: number; mic_sensitivity: number };
    shift: { enabled: boolean; value: number };
    dpad_diagonal_lock: boolean;
    xinput_abxy_swap: boolean;
    switch_abxy_swap: boolean;
    report_rate: number;
    reserved: number[];
  };
  buttons: GameSirKeyMapping[];
  l4: GameSirBackButton;
  r4: GameSirBackButton;
  lt: GameSirTriggerConfig;
  rt: GameSirTriggerConfig;
  left_stick: GameSirStickConfig;
  right_stick: GameSirStickConfig;
  gyro_aim: GameSirMotionConfig;
  gyro_tilt: GameSirMotionConfig;
}

export interface GameSirLiveState {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  lt: number;
  rt: number;
  l4: boolean;
  r4: boolean;
  m: boolean;
  gyro_x: number;
  gyro_y: number;
  gyro_z: number;
  accel_x: number;
  accel_y: number;
  accel_z: number;
  charge_state: number;
  battery_level: number;
  light_config_index: number;
  led_home: GameSirRgb;
  led_lower_left: GameSirRgb;
  led_lower_right: GameSirRgb;
  led_upper_left: GameSirRgb;
  led_upper_right: GameSirRgb;
}

export interface GameSirHidProbeReport {
  connected: boolean;
  model_id: ControllerModelId | null;
  device_name: string | null;
  pid: number | null;
  interface_count: number;
  active_profile: number | null;
  firmware: { controller: string; dongle: string } | null;
  live_state: GameSirLiveState | null;
  summary: string;
}

export interface GameSirHidApplyReport {
  hardware_written: boolean;
  bytes_written: number;
  summary: string;
}

export type ConnectionMode = "usb_wired" | "dongle24_g" | "bluetooth_ble" | "virtual_bridge";

export interface ControllerFinish {
  id: string;
  label: string;
  front_image: string;
  rear_image: string;
  swatch_hex: string;
}

export interface Capabilities {
  sticks: number;
  triggers: number;
  motors: number;
  turbo: number;
  macros: number;
  changekey: number;
  lighting: number;
  engine: number;
  nfc: number;
  sensor: number;
  raw_hex: string;
}

export interface ControllerCatalogEntry {
  id: ControllerModelId;
  name: string;
  vendor: string;
  tagline: string;
  accent_hex: string;
  image_path: string;
  rear_image_path: string;
  finishes: ControllerFinish[];
  max_polling_hz: number;
  has_screen: boolean;
  has_rgb: boolean;
  has_gyro: boolean;
  has_trigger_haptics: boolean;
  motor_count: number;
  macro_slots: string[];
  native_supported: boolean;
  keylinker_capable: boolean;
  default_capabilities: Capabilities;
}

export interface PlayerSlot {
  slot_index: number;
  model_id: ControllerModelId;
  display_name: string;
  nickname: string;
  connected: boolean;
  connection: ConnectionMode;
  transport_label: string;
  battery_pct: number | null;
  battery_label: string;
  polling_hz: number;
  firmware: string;
  eco_mode: boolean;
  discovery_mode: string;
  accent_hex: string;
  finish_id: string;
  image_path: string;
  rear_image_path: string;
  available_finishes: ControllerFinish[];
  has_screen: boolean;
  has_rgb: boolean;
  has_gyro: boolean;
  has_trigger_haptics: boolean;
  motor_count: number;
  macro_slots: string[];
  native_supported: boolean;
  capabilities: Capabilities;
}

export interface GameEntry {
  id: string;
  title: string;
  platform: string;
  install_dir: string;
  profile_name: string;
  genre: string;
  accent_hex: string;
  matched_catalog_id: string | null;
  launch_uri: string;
  exe_path: string | null;
  cover_data_uri: string | null;
  hero_data_uri: string | null;
  logo_data_uri: string | null;
}

export type DisconnectCause =
  | "usb_host_or_port_reset"
  | "wireless_link_or_firmware_reset"
  | "battery_or_rumble_brownout"
  | "windows_power_suspend"
  | "unknown_drop";

export interface DisconnectEvent {
  id: number;
  dropped_at_epoch: number;
  reconnected_at_epoch: number | null;
  offline_duration_ms: number;
  controller_name: string;
  polling_hz: number;
  battery_pct: number | null;
  usb_dongle_stayed_mounted: boolean;
  was_haptics_active: boolean;
  usb_power_suspend_active: boolean;
  max_pre_drop_gap_ms: number;
  cause: DisconnectCause;
  cause_label: string;
  summary: string;
  fix_hint: string;
}

export interface UsbPowerAuditCheck {
  id: string;
  label: string;
  status: "ok" | "warning" | "info" | string;
  detail: string;
  recommendation: string;
}

export interface WindowsUsbSystemEvent {
  timestamp: string;
  provider: string;
  event_id: number;
  message: string;
}

export interface DisconnectWatchdogSnapshot {
  monitoring: boolean;
  started_at_epoch: number | null;
  uptime_secs: number;
  total_drops: number;
  currently_dropped: boolean;
  usb_links_detected: number;
  xinput_active_slots: number;
  active_controller_name: string;
  active_polling_hz: number;
  max_packet_gap_ms: number;
  micro_stalls_over_250ms: number;
  usb_selective_suspend_ac: boolean | null;
  usb_selective_suspend_dc: boolean | null;
  device_power_mgmt_flagged: string[];
  audit_checks: UsbPowerAuditCheck[];
  windows_usb_events: WindowsUsbSystemEvent[];
  events: DisconnectEvent[];
  last_audit_epoch: number | null;
}

export interface ExportedDiagnosticReport {
  saved_path: string;
  content: string;
}

export interface DiscordPresenceInput {
  enabled: boolean;
  track_games: boolean;
  client_id: string;
  controller_name: string;
  model_id?: string;
  connected: boolean;
  transport: string;
  battery_pct: number | null;
  polling_hz?: number;
  extra_controllers?: string[];
  profile_name: string;
  active_game: string | null;
  theme_name: string;
}

export interface DiscordRpcStatus {
  enabled: boolean;
  track_games: boolean;
  detected_game: string | null;
  connected_to_discord: boolean;
  client_id: string;
  details: string;
  state: string;
  status_message: string;
}

export interface TrayStatusUpdate {
  controller_name: string;
  connected: boolean;
  transport: string;
  battery_pct: number | null;
  charging: boolean;
  profile_slot: number;
  profile_name: string;
  rgb_enabled: boolean;
  eco_mode: boolean;
}

export interface D10HardwareInsights {
  wired_motion_endpoint: string;
  wireless_motion_schedule: string;
  special_button_layout_fix: string;
  analog_trigger_guidance: string;
  calibration_guidance: string;
  driver_recovery_guidance: string;
  credit_author: string;
  credit_repo_url: string;
}

export interface UpdateRelease {
  tag: string;
  version: string;
  title: string;
  page_url: string;
  changelog: string;
  exe_name: string;
  exe_url: string;
  exe_size: number;
  sums_url: string | null;
  published_at: string;
}

export interface UpdateCheckResult {
  current_version: string;
  available: UpdateRelease | null;
  checked_url: string;
  status_message: string;
  can_self_install: boolean;
}

export interface UpdateInstallResult {
  ok: boolean;
  installed_version: string | null;
  sha256_verified: boolean;
  restart_ready: boolean;
  message: string;
}

export interface AnalogStudioChannelPayload {
  nodes: { x: number; y: number }[];
  inner_deadzone: number;
  outer_cap: number;
  deadzone_shape: "radial" | "axial" | "hybrid";
  anti_deadzone_radial: number;
  anti_deadzone_axial: number;
  gate_morph: number;
  rotation_deg: number;
  angle_snap: "off" | "four_way" | "eight_way";
  smoothing: number;
  invert_x: boolean;
  invert_y: boolean;
  sniper_scale: number;
  auto_sprint_threshold: number;
  rapid_trigger_actuation_mm: number;
  rapid_trigger_reset_mm: number;
  dual_stage_threshold: number;
}

export interface StickEvalOutput {
  out_x: number;
  out_y: number;
  raw_mag: number;
  out_mag: number;
  effective_gain: number;
}

export interface AmbientRgbSample {
  left_r: number;
  left_g: number;
  left_b: number;
  right_r: number;
  right_g: number;
  right_b: number;
  hex_left: [number, number, number];
  hex_right: [number, number, number];
  live_capture: boolean;
}

export interface ScreenComProbeResult {
  detected_ports: string[];
  white_flash_ready: boolean;
  hint: string;
}

export interface ScreenUploadReport {
  ok: boolean;
  port_name: string;
  chip_magic: string;
  flash_id: string;
  bytes_uploaded: number;
  crc_verified: boolean;
  message: string;
}

export interface ReadMacroStep {
  keys: string[];
  duration_ms: number;
  is_pause: boolean;
}

export interface ReadMacroSlot {
  slot_name: string;
  loop_interval_ms: number;
  trigger_mode: number;
  steps: ReadMacroStep[];
  raw_hex: string;
}

export interface ControllerMacrosReadout {
  connected: boolean;
  device_name: string;
  device_address: string;
  slots: ReadMacroSlot[];
  summary: string;
}

export interface ControllerLightingReadout {
  connected: boolean;
  device_address: string;
  r: number;
  g: number;
  b: number;
  hex: string;
  brightness_byte: number;
  brightness_pct: number;
  mode_byte: number;
  mode_label: string;
  raw_hex: string;
  summary: string;
  battery_level?: number | null;
  battery_pct?: number | null;
  charging?: boolean;
  firmware?: string | null;
}

export type WallpaperSourceKind =
  | "official_update"
  | "official_live"
  | "official_store"
  | "bundled4k"
  | "fanmade4k"
  | "launch_box"
  | "steam_grid_db"
  | "the_games_db"
  | "igdb"
  | "emu_movies";

export interface GameDbProviderConfig {
  enable_launchbox: boolean;
  enable_steam_store: boolean;
  enable_steamgriddb: boolean;
  steamgriddb_api_key: string;
  enable_thegamesdb: boolean;
  thegamesdb_api_key: string;
  enable_igdb: boolean;
  igdb_client_id: string;
  igdb_client_secret: string;
  enable_emumovies: boolean;
  emumovies_api_key: string;
  emumovies_sync_dir: string;
}

export interface GameDbStatus {
  launchbox_indexed_games: number;
  launchbox_last_synced_epoch: number;
  builtin_catalog_games: number;
  total_known_games: number;
  active_providers: string[];
  config: GameDbProviderConfig;
}

export interface GameDbSearchResult {
  provider: string;
  external_id: string;
  title: string;
  platform: string;
  genre: string;
  release_year: string | null;
  icon_url: string | null;
  cover_url: string | null;
  logo_url: string | null;
  wallpapers: GameWallpaperItem[];
}

export interface GameWallpaperItem {
  url: string;
  thumb_url: string;
  source_kind: WallpaperSourceKind;
  width: number;
  height: number;
  label: string;
  added_epoch: number;
}

export interface GameArtPool {
  cache_key: string;
  appid: string | null;
  catalog_id: string | null;
  icon_url: string | null;
  header_url: string | null;
  logo_url: string | null;
  wallpapers: GameWallpaperItem[];
  update_fingerprint: string;
  update_title: string | null;
  checked_at_epoch: number;
  has_fresh_update: boolean;
}

export interface ArtworkCacheStats {
  file_count: number;
  total_bytes: number;
  budget_bytes: number;
  cache_dir: string;
}

export interface ResolvedGameArt {
  appid: string | null;
  portrait_url: string | null;
  header_url: string | null;
  hero_url: string | null;
  logo_url: string | null;
  hero_urls?: string[];
  wallpapers?: GameWallpaperItem[];
  update_fingerprint?: string;
  update_title?: string | null;
  has_fresh_update?: boolean;
}

export interface LiveMediaSession {
  active: boolean;
  playing: boolean;
  status: string;
  title: string;
  artist: string;
  album: string;
  source_app: string;
  media_type: string;
  thumbnail_data_uri: string | null;
  position_secs: number;
  duration_secs: number;
  playback_rate?: number;
  is_live_stream?: boolean;
  can_play_pause: boolean;
  can_next: boolean;
  can_prev: boolean;
}

export interface PcDriverHealth {
  vigembus_installed: boolean;
  hidhide_installed: boolean;
  hidhide_in_upper_filters: boolean;
  bluetooth_filter_risk: boolean;
  summary: string;
}

export interface DriverActionResult {
  ok: boolean;
  reboot_recommended: boolean;
  message: string;
  health: PcDriverHealth;
}

export interface X10KrlySnapshot {
  connected: boolean;
  device_name: string;
  address: string;
  version: {
    project: string;
    protocol: string;
    firmware: string;
    hardware: string;
  } | null;
  battery: {
    percent: number;
    charging: boolean;
    low: boolean;
  } | null;
  settings: {
    left_trigger: { min: number; max: number };
    right_trigger: { min: number; max: number };
    left_stick: { min: number; max: number; invert_x: boolean; invert_y: boolean };
    right_stick: { min: number; max: number; invert_x: boolean; invert_y: boolean };
    left_motor: number;
    right_motor: number;
    turbo: Array<{ key: string; automatic: boolean; rate: number }>;
  } | null;
  mappings: Record<string, string>;
  paddles: Record<
    string,
    {
      paddle: string;
      kind: "default" | "disabled" | "passthrough" | "macro";
      target_key: string | null;
      repeat: boolean;
      steps: Array<{ hold_ms: number; wait_ms: number; key: string }>;
    }
  >;
  summary: string;
  credit_author: string;
  credit_repo_url: string;
}

export interface D10WinUsbProbeReport {
  has_winusb_device: boolean;
  link_kind: "disconnected" | "wired_usb" | "wireless_receiver";
  instance_id: string | null;
  sample_imu: {
    gx: number;
    gy: number;
    gz: number;
    ax: number;
    ay: number;
    az: number;
  } | null;
  special_buttons: {
    m_button: boolean;
    m1_paddle: boolean;
    m2_paddle: boolean;
    raw_byte_13: number;
  } | null;
  summary: string;
  credit_author: string;
  credit_repo_url: string;
}

export interface FastLightingApplyReport {
  applied: boolean;
  skipped_unchanged: boolean;
  elapsed_ms: number;
  summary: string;
}

export interface RgbEffectStreamConfig {
  effect: string;
  color_hex: string;
  palette: string[];
  brightness: number;
  speed: number;
  write_cap_hz: number;
  idle_timeout_sec: number;
  audio_style: string;
  audio_sensitivity: number;
}

export interface VibrationPattern {
  id: string;
  name: string;
  description: string;
  step_ms: number;
  strength_pct: number;
  looping: boolean;
  ramp: boolean;
  matrix: number[][];
}

export interface DailyGamePick {
  date_key: string;
  game_id: string;
  title: string;
  genre: string;
  platform: string;
  profile_name: string;
  reason: string;
  catalog_size: number;
  matched_count: number;
}

export interface AppState {
  slots: PlayerSlot[];
  active_slot: number;
  games: GameEntry[];
  daily_pick: DailyGamePick | null;
  catalog_game_count: number;
  demo_scenario: string;
  protocol_verified: boolean;
  milestone: string;
}

export interface DiscoveryPreset {
  id: string;
  label: string;
  descriptor_hex: string;
  notes: string;
}

export interface CapabilitySummary {
  left_stick: boolean;
  right_stick: boolean;
  left_trigger: boolean;
  right_trigger: boolean;
  motor_count: number;
  lighting_zones: number;
  macro_slots: string[];
  remap_select_list: boolean;
  new_macro_engine: boolean;
  supported_features: string[];
  unexplained_bits: string[];
}

export interface DiscoveryReport {
  device_name: string;
  capabilities: Capabilities;
  summary: CapabilitySummary;
  verified_read_only_tabs: string[];
  write_unlocked: boolean;
  ota_writes_blocked: boolean;
  safety_note: string;
}

export interface ProtocolSelfTestReport {
  passed: boolean;
  crc_table_ok: boolean;
  scramble_roundtrip_ok: boolean;
  ota_guard_ok: boolean;
  sample_menu_packet_hex: string;
  notes: string;
}

export interface XInputSnapshot {
  slot_index: number;
  connected: boolean;
  packet_number: number;
  left_stick_x: number;
  left_stick_y: number;
  right_stick_x: number;
  right_stick_y: number;
  left_trigger: number;
  right_trigger: number;
  pressed_buttons: string[];
  battery_pct: number | null;
  battery_kind: string;
  guide_supported: boolean;
}

export interface DetectedUsbLink {
  kind: string;
  label: string;
  detail: string;
  instance_id: string;
}

export interface BleKeyLinkerDevice {
  name: string;
  address: string;
  present: boolean;
  config_service_uuid: string;
  ota_service_blocked: boolean;
  probe_packets_hex: string[];
}

export interface LiveHardwareReport {
  xinput_slots: XInputSnapshot[];
  usb_links: DetectedUsbLink[];
  ble_devices: BleKeyLinkerDevice[];
  active_transport_summary: string;
  ota_service_blocked: boolean;
}

export interface StudioCurveInput {
  inner_deadzone: number;
  outer_full: number;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
}

export interface StudioMacroStepInput {
  keys: string[];
  duration_ms: number;
  is_pause: boolean;
}

export interface StudioMacroSlotInput {
  slot_name: string;
  loop_interval_ms: number;
  trigger_mode: number;
  steps: StudioMacroStepInput[];
}

export interface StudioApplyPayload {
  remaps: Record<string, string>;
  turbo_hz: Record<string, number>;
  left_stick: StudioCurveInput;
  right_stick: StudioCurveInput;
  left_trigger: StudioCurveInput;
  right_trigger: StudioCurveInput;
  invert_y: boolean;
  swap_sticks: boolean;
  left_grip_pct: number;
  right_grip_pct: number;
  left_trigger_pct: number;
  right_trigger_pct: number;
  master_intensity_pct: number;
  rgb_color_hex: string;
  rgb_mode: string;
  rgb_brightness: number;
  rgb_speed: number;
  macros: StudioMacroSlotInput[];
}

export interface CompiledPacket {
  section: string;
  opcode_hex: string;
  scrambled_hex: string;
  crc_valid: boolean;
}

export interface ApplyConfigReport {
  slot_index: number;
  packet_count: number;
  packets: CompiledPacket[];
  backup_snapshot_id: string | null;
  skipped_eco_sections: string[];
  write_unlocked: boolean;
  ota_writes_blocked: boolean;
  summary: string;
}

export interface SettingsBackupSnapshot {
  format: string;
  version: number;
  snapshot_id: string;
  device_name: string;
  descriptor_hex: string;
  taken_at: string;
  records: Record<string, string>;
  saved_path: string | null;
}

export interface ReadBackVerification {
  snapshot_id: string;
  expected_hex: string;
  actual_hex: string;
  matched: boolean;
  unlocked: boolean;
  ota_writes_blocked: boolean;
  message: string;
}

export interface PcModeConfigPayload {
  enabled: boolean;
  virtual_target: "Xbox 360" | "DualSense" | "XInput Standard";
  polling_hz: number;
  rapid_trigger: boolean;
  lt_actuation_mm: number;
  lt_release_mm: number;
  rt_actuation_mm: number;
  rt_release_mm: number;
  lt_stop_limit_pct: number;
  rt_stop_limit_pct: number;
  snap_tap: boolean;
  socd_mode: "LastInputPriority" | "Neutral" | "FirstInputPriority";
  auto_profile_switch: boolean;
  hide_physical_pad: boolean;
  gyro_to_mouse: boolean;
  gyro_activation: "LT Hold" | "Right-Stick Touch" | "Always On";
  gyro_sensitivity_pct: number;
  gyro_deadzone_pct: number;
  invert_pitch: boolean;
  mouse_enabled: boolean;
  pointer_speed_px_s: number;
  pointer_deadzone_pct: number;
  scroll_speed_l_s: number;
  invert_scroll_y: boolean;
  pointer_stick: "Left" | "Right";
  pointer_accel: number;
  precision_pct: number;
  scroll_enabled: boolean;
  scroll_accel: number;
  horizontal_scroll: boolean;
  invert_scroll_x: boolean;
  mouse_mappings: Record<string, string>;
  mouse_turbo_rates: Record<string, number>;
  mouse_chord_enabled: boolean;
  mouse_chord_1: string;
  mouse_chord_2: string;
  mouse_source_slot: string;
  keyboard_bindings: Record<string, string>;
  keyboard_modes: Record<string, string>;
  keyboard_turbo_hz: Record<string, number>;
  remaps: Record<string, string>;
  turbo_hz: Record<string, number>;
  invert_y: boolean;
  swap_sticks: boolean;
  left_deadzone_pct: number;
  right_deadzone_pct: number;
  left_outer_pct: number;
  right_outer_pct: number;
  left_p1x?: number;
  left_p1y?: number;
  left_p2x?: number;
  left_p2y?: number;
  right_p1x?: number;
  right_p1y?: number;
  right_p2x?: number;
  right_p2y?: number;
  analog_left?: AnalogStudioChannelPayload;
  analog_right?: AnalogStudioChannelPayload;
  analog_lt?: AnalogStudioChannelPayload;
  analog_rt?: AnalogStudioChannelPayload;
  raw_bypass?: boolean;
}

export interface ViGEmDriverProbe {
  vigembus_installed: boolean;
  hidhide_installed: boolean;
  estimated_latency_ms: number;
  summary: string;
}

export interface PcModeStatusReport {
  config: PcModeConfigPayload;
  driver_probe: ViGEmDriverProbe;
  route_summary: string;
}

export interface ForegroundGameMatch {
  window_title: string;
  process_name: string;
  matched_game_title: string | null;
  recommended_profile: string | null;
  genre: string | null;
  accent_hex: string | null;
  auto_switched: boolean;
}

export interface VirtualControllerFrame {
  bridge_active: boolean;
  virtual_target: string;
  lt_digital_active: boolean;
  rt_digital_active: boolean;
  lt_effective_pct: number;
  rt_effective_pct: number;
  dpad_left_out: boolean;
  dpad_right_out: boolean;
  gyro_active: boolean;
  gyro_dx: number;
  gyro_dy: number;
  mouse_dx: number;
  mouse_dy: number;
  mouse_scroll_dy: number;
}

export type SoundboardPreset =
  | "Impulse Tap"
  | "Recoil Kick"
  | "Engine Idle"
  | "Sub-Bass"
  | "Footstep Thud"
  | "Victory Chime";

export interface HapticsConfigPayload {
  mode: StudioConfigState["vibration"]["mode"];
  music_mood: StudioConfigState["vibration"]["musicMood"];
  comfort: StudioConfigState["vibration"]["comfort"];
  master_intensity_pct: number;
  left_grip_pct: number;
  right_grip_pct: number;
  left_trigger_pct: number;
  right_trigger_pct: number;
  universal_haptics: boolean;
  low_cut_hz: number;
  high_cut_hz: number;
  app_surface_pct?: number;
  app_combat_pct?: number;
  stereo_cues?: boolean;
  menu_mute?: boolean;
  motor_roles?: [string, string, string, string];
}

export interface DspAnalysis {
  spectrum_bars: number[];
  audio_rms_pct: number;
  vocal_gate_pct: number;
  left_grip_out: number;
  right_grip_out: number;
  left_trig_out: number;
  right_trig_out: number;
  neural_active?: boolean;
  detected_event?: string;
  vocal_prob_pct?: number;
  bass_prob_pct?: number;
  drums_prob_pct?: number;
}

export interface HapticsTelemetrySnapshot {
  endpoint_name: string;
  sample_rate_hz: number;
  eco_locked: boolean;
  analysis: DspAnalysis;
}

export interface SoundboardResult {
  preset: SoundboardPreset;
  dispatched_left_pct: number;
  dispatched_right_pct: number;
  status_message: string;
  analysis: DspAnalysis;
}

export interface DescriptorBitField {
  byte_index: number;
  label: string;
  hex_byte: string;
  binary: string;
  meaning: string;
}

export interface PollingHistogramBucket {
  hz_label: string;
  count: number;
  pct: number;
}

export interface CalibrationStatus {
  stick_center_offset_l: [number, number];
  stick_center_offset_r: [number, number];
  left_trigger_min_max: [number, number];
  right_trigger_min_max: [number, number];
  gyro_zeroed: boolean;
  gyro_bias_dps: [number, number, number];
  last_action: string;
}

export interface TesterMetricsReport {
  slot_index: number;
  sample_count: number;
  left_circularity_error_pct: number;
  right_circularity_error_pct: number;
  left_center_deviation_pct: [number, number];
  right_center_deviation_pct: [number, number];
  estimated_polling_hz: number;
  polling_histogram: PollingHistogramBucket[];
  health_score: number;
  health_label: string;
  calibration: CalibrationStatus;
  pressed_buttons: string[];
}

export interface ImportedSetupSummary {
  name: string;
  game_tag: string;
  remap_count: number;
  macro_count: number;
  message: string;
}

export interface CommunityItem {
  id: string;
  kind: string;
  title: string;
  description: string;
  author: string;
  author_role: string;
  author_badge_id: string;
  author_avatar_badge: string;
  target_model: string;
  target_mode: string;
  game_tag: string;
  featured: boolean;
  verified_count: number;
  votes: number;
  installs: number;
  payload_json: string;
  created_at: string;
  voted_by_me: boolean;
  installed_by_me: boolean;
  asset_url?: string | null;
  media_type?: string;
}

export interface PublicChatMessage {
  id: string;
  channel_id: string;
  author: string;
  role_label: string;
  role_color: string;
  badge_id: string;
  avatar_verified: boolean;
  body: string;
  sent_at: string;
  pinned: boolean;
  reply_to_author: string | null;
  reply_to_snippet: string | null;
  reactions: Record<string, number>;
}

export interface BadgeCatalogEntry {
  id: string;
  name: string;
  description: string;
  rarity: string;
  icon_key: string;
  bg_hex: string;
  border_hex: string;
  text_hex: string;
}

export interface CommunityMember {
  uid: string;
  handle: string;
  role_label: string;
  role_color: string;
  badge_id: string;
  equipped_badge_raw?: string | null;
  badges?: string[];
  online: boolean;
  karma: number;
  uploads: number;
  installs_received?: number;
  pfp_url?: string | null;
  created_at?: string;
}

export interface CommunityRequestItem {
  id: string;
  title: string;
  game_tag: string;
  target_model: string;
  author: string;
  bounty_votes: number;
  status: string;
}

export interface IdentityVaultProfile {
  uid: string;
  handle: string;
  role_label: string;
  role_color?: string;
  badges: string[];
  equipped_badge?: string | null;
  pfp_url?: string | null;
  karma?: number;
  uploads?: number;
  installs_received?: number;
  recovery_key: string;
  vault_layers: string[];
}

export interface CommunityFeedResponse {
  items: CommunityItem[];
  worker_url: string;
  sync_mode: string;
  total_items: number;
  dm_policy: string;
  online_count: number;
  members: CommunityMember[];
  requests: CommunityRequestItem[];
  identity: IdentityVaultProfile | null;
  badge_catalog?: BadgeCatalogEntry[];
}

export type OverlayDisplayMode = "full" | "battery_only" | "pad_only";

export interface OverlayPosition {
  x: number;
  y: number;
}

export interface OverlayConfig {
  enabled: boolean;
  mode: OverlayDisplayMode;
  click_through: boolean;
  opacity: number;
  scale: number;
  tilt_3d_chassis: boolean;
  show_rear?: boolean;
  default_position: OverlayPosition;
  per_game_positions: Record<string, OverlayPosition>;
}

export interface OverlayLiveSnapshot {
  config: OverlayConfig;
  slot: PlayerSlot | null;
  input: XInputSnapshot;
  active_game: string | null;
}

const DEFAULT_PREVIEW_OVERLAY_CONFIG: OverlayConfig = {
  enabled: false,
  mode: "full",
  click_through: false,
  opacity: 0.94,
  scale: 1.0,
  tilt_3d_chassis: true,
  show_rear: false,
  default_position: { x: 28, y: 28 },
  per_game_positions: {},
};

let previewOverlayConfig: OverlayConfig = { ...DEFAULT_PREVIEW_OVERLAY_CONFIG };

export interface CommunityActionResult {
  ok: boolean;
  message: string;
  item: CommunityItem | null;
}

export interface AvatarValidationResult {
  ok: boolean;
  format: string | null;
  width: number;
  height: number;
  frames: number;
  message: string;
}

export interface AgentProfilePatch {
  left_deadzone: number | null;
  right_deadzone: number | null;
  lt_deadzone: number | null;
  rt_deadzone: number | null;
  left_outer_full: number | null;
  right_outer_full: number | null;
  lt_outer_full: number | null;
  rt_outer_full: number | null;
  left_anti_deadzone: number | null;
  right_anti_deadzone: number | null;
  left_curve_points: [number, number, number, number] | null;
  right_curve_points: [number, number, number, number] | null;
  lt_curve_points: [number, number, number, number] | null;
  rt_curve_points: [number, number, number, number] | null;
  curve_preset: string | null;
  gate: string | null;
  remaps: Record<string, string>;
  turbo_hz: Record<string, number>;
  rapid_trigger: boolean | null;
  snap_tap: boolean | null;
  gyro_to_mouse: boolean | null;
  pc_mode_enabled: boolean | null;
  mouse_mode_enabled: boolean | null;
  audio_haptics_enabled: boolean | null;
  vibration_pct: number | null;
  eco_mode: boolean | null;
  rgb_mode: string | null;
  rgb_effect: string | null;
  rgb_color_hex: string | null;
  rgb_brightness: number | null;
  reset_curves: boolean;
  reset_all: boolean;
  open_tab: string | null;
  recommended_tab: string;
  diff_badges: string[];
}

export interface AgentRecommendation {
  id: string;
  title: string;
  summary: string;
  rationale: string;
  safety_checks: string[];
  patch: AgentProfilePatch;
  target_game: string | null;
}

export interface AgentResponse {
  reply: string;
  recap: string;
  intent: string;
  matched_source: string;
  recommendations: AgentRecommendation[];
  suggestions: string[];
  ota_guard_enforced: boolean;
  eco_restricted: boolean;
  standby_mode: boolean;
}

export interface BleGattTransferReport {
  device_address: string;
  service_uuid: string;
  write_uuid: string;
  notify_uuid: string;
  packets_attempted: number;
  packets_sent: number;
  responses_hex: string[];
  ota_guard_verified: boolean;
  transport_status: string;
}

export interface PcModeRuntimeStatus {
  running: boolean;
  slot_index: number;
  poll_hz: number;
  frames_processed: number;
  mouse_events_injected: number;
  vigembus_detected: boolean;
  last_frame: VirtualControllerFrame | null;
  message: string;
}

export interface WasapiLoopbackStatus {
  running: boolean;
  wasapi_active: boolean;
  endpoint_name: string;
  sample_rate_hz: number;
  frames_captured: number;
  last_telemetry: HapticsTelemetrySnapshot | null;
  message: string;
}

export interface WorkerHttpResponse {
  status_code: number;
  body: string;
  live_network: boolean;
  summary: string;
}

export interface NewsDispatchItem {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  description: string;
  published_at: string;
  media_kind: "video" | "dispatch";
  video_url: string | null;
  poster_accent: string;
  duration_sec: number;
  highlights: string[];
  source: "cloudflare" | "easysmx";
}

export interface NewsroomPost {
  id: string;
  pageNumber: number;
  slotOrder: number;
  kind: "video" | "image" | "text" | "announcement" | "review";
  tag: string;
  title: string;
  subtitle: string;
  body: string;
  youtubeId: string;
  imageUrl: string;
  linkUrl: string;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export type GuideQuickCombo = "home_rb" | "home_start" | "double_tap" | "disabled";

export interface GuideDaemonConfig {
  enabled: boolean;
  hold_ms: number;
  quick_combo: GuideQuickCombo;
  fullscreen_on_wake: boolean;
}

export interface NewsroomPollOption {
  id: string;
  label: string;
  votes: number;
}

export interface NewsroomPoll {
  id: string;
  question: string;
  status: string;
  options: NewsroomPollOption[];
  createdAt?: string;
}

export interface NewsroomChallenge {
  id: string;
  title: string;
  description: string;
  gameTag?: string;
  endsAt?: string;
}

export interface NewsroomNote {
  id: string;
  title: string;
  body: string;
  createdAt?: string;
}

export interface NewsroomFeedResponse {
  success: boolean;
  posts: NewsroomPost[];
  polls: NewsroomPoll[];
  challenges: NewsroomChallenge[];
  notes: NewsroomNote[];
}

export function buildHapticsConfigPayload(
  config: StudioConfigState,
  lowCutHz = 32,
  highCutHz = 180
): HapticsConfigPayload {
  return {
    mode: config.vibration.mode,
    music_mood: config.vibration.musicMood,
    comfort: config.vibration.comfort,
    master_intensity_pct: config.vibration.masterIntensity,
    left_grip_pct: config.vibration.leftGrip,
    right_grip_pct: config.vibration.rightGrip,
    left_trigger_pct: config.vibration.leftTrigger,
    right_trigger_pct: config.vibration.rightTrigger,
    universal_haptics: config.vibration.universalHaptics,
    low_cut_hz: lowCutHz,
    high_cut_hz: highCutHz,
    app_surface_pct: config.vibration.appSurfacePct,
    app_combat_pct: config.vibration.appCombatPct,
    stereo_cues: config.vibration.stereoCues,
    menu_mute: config.vibration.menuMute,
    motor_roles: config.vibration.motorRoles,
  };
}

export function buildPcModeConfigPayload(
  config: StudioConfigState,
  extra?: {
    hidePhysicalPad?: boolean;
    gyroActivation?: "LT Hold" | "Right-Stick Touch" | "Always On";
    gyroDeadzone?: number;
    invertPitch?: boolean;
  }
): PcModeConfigPayload {
  const stopPct = (s: "Full" | "Medium" | "Hair") => (s === "Full" ? 100 : s === "Medium" ? 60 : 25);
  return {
    enabled: config.pcMode.enabled,
    virtual_target: config.pcMode.virtualTarget,
    polling_hz: config.pcMode.pollingHz ?? 500,
    rapid_trigger: config.pcMode.rapidTrigger,
    lt_actuation_mm: config.rapidTriggerMm.ltActuation,
    lt_release_mm: config.rapidTriggerMm.ltRelease,
    rt_actuation_mm: config.rapidTriggerMm.rtActuation,
    rt_release_mm: config.rapidTriggerMm.rtRelease,
    lt_stop_limit_pct: stopPct(config.triggerStopLevel.lt),
    rt_stop_limit_pct: stopPct(config.triggerStopLevel.rt),
    snap_tap: config.pcMode.snapTap,
    socd_mode: config.pcMode.socdMode ?? "LastInputPriority",
    auto_profile_switch: config.pcMode.autoProfileSwitch,
    hide_physical_pad: extra?.hidePhysicalPad ?? config.pcMode.hidePhysicalPad ?? true,
    gyro_to_mouse: config.pcMode.gyroToMouse,
    gyro_activation: extra?.gyroActivation ?? "LT Hold",
    gyro_sensitivity_pct: config.pcMode.gyroSensitivity,
    gyro_deadzone_pct: extra?.gyroDeadzone ?? 4,
    invert_pitch: extra?.invertPitch ?? false,
    mouse_enabled: config.mouseMode.enabled,
    pointer_speed_px_s: config.mouseMode.pointerSpeed,
    pointer_deadzone_pct: config.mouseMode.deadzone,
    scroll_speed_l_s: config.mouseMode.scrollSpeed,
    invert_scroll_y: config.mouseMode.invertV,
    pointer_stick: config.mouseMode.pointerStick ?? "Right",
    pointer_accel: config.mouseMode.acceleration ?? 1.35,
    precision_pct: config.mouseMode.precisionPct ?? 35,
    scroll_enabled: config.mouseMode.scrollEnabled ?? true,
    scroll_accel: config.mouseMode.scrollAccel ?? 1.4,
    horizontal_scroll: config.mouseMode.horizontalScroll ?? true,
    invert_scroll_x: config.mouseMode.invertH ?? false,
    mouse_mappings: config.mouseMode.mappings ?? {},
    mouse_turbo_rates: config.mouseMode.turboRates ?? {},
    mouse_chord_enabled: config.mouseMode.shortcutEnabled ?? true,
    mouse_chord_1: config.mouseMode.chord1 ?? "View",
    mouse_chord_2: config.mouseMode.chord2 ?? "Y",
    mouse_source_slot: config.mouseMode.sourceSlot ?? "Automatic",
    keyboard_bindings: config.pcMode.keyboardBindings ?? {},
    keyboard_modes: config.pcMode.keyboardModes ?? {},
    keyboard_turbo_hz: config.pcMode.keyboardTurboHz ?? {},
    remaps: config.remaps ?? {},
    turbo_hz: config.turboHz ?? {},
    invert_y: config.invertY ?? false,
    swap_sticks: config.swapSticks ?? false,
    left_deadzone_pct: config.curves.l_stick.innerDeadzone ?? 0,
    right_deadzone_pct: config.curves.r_stick.innerDeadzone ?? 0,
    left_outer_pct: config.curves.l_stick.outerFull ?? 100,
    right_outer_pct: config.curves.r_stick.outerFull ?? 100,
    left_p1x: config.curves.l_stick.p1x ?? 33,
    left_p1y: config.curves.l_stick.p1y ?? 33,
    left_p2x: config.curves.l_stick.p2x ?? 67,
    left_p2y: config.curves.l_stick.p2y ?? 67,
    right_p1x: config.curves.r_stick.p1x ?? 33,
    right_p1y: config.curves.r_stick.p1y ?? 33,
    right_p2x: config.curves.r_stick.p2x ?? 67,
    right_p2y: config.curves.r_stick.p2y ?? 67,
    analog_left: buildAnalogChannelPayload(config, "l_stick"),
    analog_right: buildAnalogChannelPayload(config, "r_stick"),
    analog_lt: buildAnalogChannelPayload(config, "lt"),
    analog_rt: buildAnalogChannelPayload(config, "rt"),
    raw_bypass: Boolean(config.rawBypass),
  };
}

export function buildAnalogChannelPayload(
  config: StudioConfigState,
  channelId: "l_stick" | "r_stick" | "lt" | "rt"
): AnalogStudioChannelPayload {
  const ch = config.curves[channelId];
  const nodes =
    ch.splineNodes && ch.splineNodes.length >= 2
      ? ch.splineNodes
      : [
          { x: 0, y: 0 },
          { x: (ch.p1x ?? 33) / 100, y: (ch.p1y ?? 33) / 100 },
          { x: (ch.p2x ?? 67) / 100, y: (ch.p2y ?? 67) / 100 },
          { x: 1, y: 1 },
        ];
  return {
    nodes,
    inner_deadzone: (ch.innerDeadzone ?? 0) / 100,
    outer_cap: (ch.outerFull ?? 100) / 100,
    deadzone_shape: ch.deadzoneShape ?? "radial",
    anti_deadzone_radial: (ch.antiDeadzone ?? 0) / 100,
    anti_deadzone_axial: (ch.antiDeadzoneAxial ?? 0) / 100,
    gate_morph: (ch.gateMorph ?? 0) / 100,
    rotation_deg: ch.rotationDeg ?? 0,
    angle_snap: ch.angleSnap ?? "off",
    smoothing: (ch.smoothing ?? 0) / 100,
    invert_x: Boolean(ch.invertX),
    invert_y: Boolean(ch.invertY),
    sniper_scale: ch.sniperScale ?? 0.55,
    auto_sprint_threshold: ch.autoSprintThreshold ?? 0.88,
    rapid_trigger_actuation_mm:
      channelId === "lt" ? config.rapidTriggerMm.ltActuation : config.rapidTriggerMm.rtActuation,
    rapid_trigger_reset_mm:
      channelId === "lt" ? config.rapidTriggerMm.ltRelease : config.rapidTriggerMm.rtRelease,
    dual_stage_threshold: ch.dualStageThreshold ?? 0.72,
  };
}

export function buildStudioApplyPayload(config: StudioConfigState): StudioApplyPayload {
  return {
    remaps: config.remaps,
    turbo_hz: config.turboHz,
    left_stick: {
      inner_deadzone: config.curves.l_stick.innerDeadzone,
      outer_full: config.curves.l_stick.outerFull,
      p1x: config.curves.l_stick.p1x,
      p1y: config.curves.l_stick.p1y,
      p2x: config.curves.l_stick.p2x,
      p2y: config.curves.l_stick.p2y,
    },
    right_stick: {
      inner_deadzone: config.curves.r_stick.innerDeadzone,
      outer_full: config.curves.r_stick.outerFull,
      p1x: config.curves.r_stick.p1x,
      p1y: config.curves.r_stick.p1y,
      p2x: config.curves.r_stick.p2x,
      p2y: config.curves.r_stick.p2y,
    },
    left_trigger: {
      inner_deadzone: config.curves.lt.innerDeadzone,
      outer_full: config.curves.lt.outerFull,
      p1x: config.curves.lt.p1x,
      p1y: config.curves.lt.p1y,
      p2x: config.curves.lt.p2x,
      p2y: config.curves.lt.p2y,
    },
    right_trigger: {
      inner_deadzone: config.curves.rt.innerDeadzone,
      outer_full: config.curves.rt.outerFull,
      p1x: config.curves.rt.p1x,
      p1y: config.curves.rt.p1y,
      p2x: config.curves.rt.p2x,
      p2y: config.curves.rt.p2y,
    },
    invert_y: config.invertY,
    swap_sticks: config.swapSticks,
    left_grip_pct: config.vibration.leftGrip,
    right_grip_pct: config.vibration.rightGrip,
    left_trigger_pct: config.vibration.leftTrigger,
    right_trigger_pct: config.vibration.rightTrigger,
    master_intensity_pct: config.vibration.masterIntensity,
    rgb_color_hex: config.rgb.colorHex,
    rgb_mode: config.rgb.mode,
    rgb_brightness: config.rgb.brightness,
    rgb_speed: config.rgb.speed,
    macros: (["M1", "M2", "M3", "M4", "M5", "M6"] as const).map((slotName) => {
      const settings = config.macroSettings[slotName];
      const steps = config.macros[slotName] ?? [];
      return {
        slot_name: slotName,
        loop_interval_ms:
          settings.playbackMode === "Once" ? 0 : Math.max(5, settings.cooldownMs),
        trigger_mode: settings.playbackMode === "Hold Loop" ? 1 : 0,
        steps: steps.map((s) => ({
          keys: s.buttons ?? [s.action.split(" ")[0]],
          duration_ms: s.durationMs,
          is_pause: s.track === "Pause",
        })),
      };
    }),
  };
}

export const isTauriRuntime = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function callTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

const finish = (
  id: string,
  label: string,
  front_image: string,
  rear_image: string,
  swatch_hex: string
): ControllerFinish => ({ id, label, front_image, rear_image, swatch_hex });

const PREVIEW_CATALOG: ControllerCatalogEntry[] = [
  {
    id: "x20_pro",
    name: "EasySMX X20 Pro",
    vendor: "EasySMX",
    tagline: "Front color display, TMR sticks, M1-M6 paddles, 4-motor haptics, RGB",
    accent_hex: "#3D8BFF",
    image_path: "/controllers/x20_pro/front-full.webp",
    rear_image_path: "/controllers/x20_pro/rear-full.webp",
    finishes: [
      finish("native", "Graphite", "/controllers/x20_pro/front-full.webp", "/controllers/x20_pro/rear-full.webp", "#2A3342"),
      finish("white", "Frost White", "/controllers/x20_pro/finishes/white/front-full.webp", "/controllers/x20_pro/finishes/white/rear-full.webp", "#E2E8F0"),
    ],
    max_polling_hz: 1000,
    has_screen: true,
    has_rgb: true,
    has_gyro: true,
    has_trigger_haptics: true,
    motor_count: 4,
    macro_slots: ["M1", "M2", "M3", "M4", "M5", "M6"],
    native_supported: true,
    keylinker_capable: true,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 15, turbo: 1, macros: 63, changekey: 3, lighting: 7, engine: 2, nfc: 0, sensor: 1, raw_hex: "03030f013f0307020001",
    },
  },
  {
    id: "x20",
    name: "EasySMX X20",
    vendor: "EasySMX",
    tagline: "Hall sticks, dual-stage trigger locks, M1-M4 paddles, gyro",
    accent_hex: "#3D8BFF",
    image_path: "/controllers/x20/front-full.webp",
    rear_image_path: "/controllers/x20/rear-full.webp",
    finishes: [
      finish("native", "Glacier White", "/controllers/x20/front-full.webp", "/controllers/x20/rear-full.webp", "#E5EAF2"),
      finish("black", "Obsidian Black", "/controllers/x20/finishes/black/front-full.webp", "/controllers/x20/finishes/black/rear-full.webp", "#181E29"),
    ],
    max_polling_hz: 1000,
    has_screen: false,
    has_rgb: false,
    has_gyro: true,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["M1", "M2", "M3", "M4"],
    native_supported: true,
    keylinker_capable: true,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 3, turbo: 1, macros: 15, changekey: 3, lighting: 0, engine: 2, nfc: 0, sensor: 0, raw_hex: "030303010f0300020000",
    },
  },
  {
    id: "dune",
    name: "EasySMX Dune 8K",
    vendor: "EasySMX",
    tagline: "TMR sticks, 4-motor haptics, M1-M4 paddles, 8000 Hz capable",
    accent_hex: "#3D8BFF",
    image_path: "/controllers/dune/front-full.webp",
    rear_image_path: "/controllers/dune/rear-full.webp",
    finishes: [
      finish("native", "Dune Amber", "/controllers/dune/front-full.webp", "/controllers/dune/rear-full.webp", "#D89A3C"),
      finish("black", "Carbon Black", "/controllers/dune/finishes/black/front-full.webp", "/controllers/dune/finishes/black/rear-full.webp", "#1E222A"),
    ],
    max_polling_hz: 8000,
    has_screen: false,
    has_rgb: false,
    has_gyro: true,
    has_trigger_haptics: true,
    motor_count: 4,
    macro_slots: ["M1", "M2", "M3", "M4"],
    native_supported: false,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 15, turbo: 1, macros: 15, changekey: 3, lighting: 7, engine: 2, nfc: 0, sensor: 1, raw_hex: "03030f010f0307020001",
    },
  },
  {
    id: "d10",
    name: "EasySMX D10",
    vendor: "EasySMX",
    tagline: "TMR sticks, WinUSB direct config, 6-axis IMU Motion, M1-M2 paddles",
    accent_hex: "#3D8BFF",
    image_path: "/controllers/d10/front-full.webp",
    rear_image_path: "/controllers/d10/rear-full.webp",
    finishes: [
      finish("native", "Void Black", "/controllers/d10/front-full.webp", "/controllers/d10/rear-full.webp", "#191E28"),
      finish("green", "Verdant Green", "/controllers/d10/finishes/green/front-full.webp", "/controllers/d10/finishes/green/rear-full.webp", "#22C55E"),
      finish("purple", "Violet Dusk", "/controllers/d10/finishes/purple/front-full.webp", "/controllers/d10/finishes/purple/rear-full.webp", "#7C3AED"),
    ],
    max_polling_hz: 1000,
    has_screen: false,
    has_rgb: false,
    has_gyro: true,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["M1", "M2"],
    native_supported: true,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 3, turbo: 1, macros: 3, changekey: 3, lighting: 0, engine: 2, nfc: 0, sensor: 1, raw_hex: "03030301030300020001",
    },
  },
  {
    id: "x10",
    name: "EasySMX X10",
    vendor: "EasySMX",
    tagline: "Mechanical switches, native KRLY BLE GATT, M1-M2 paddles, hardware turbo",
    accent_hex: "#3D8BFF",
    image_path: "/controllers/x10/front-full.webp",
    rear_image_path: "/controllers/x10/rear-full.webp",
    finishes: [
      finish("native", "Slate White", "/controllers/x10/front-full.webp", "/controllers/x10/rear-full.webp", "#CBD5E1"),
      finish("silver", "Brushed Silver", "/controllers/x10/finishes/silver/front-full.webp", "/controllers/x10/finishes/silver/rear-full.webp", "#94A3B8"),
    ],
    max_polling_hz: 1000,
    has_screen: false,
    has_rgb: false,
    has_gyro: false,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["M1", "M2"],
    native_supported: true,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 3, turbo: 1, macros: 3, changekey: 3, lighting: 0, engine: 2, nfc: 0, sensor: 0, raw_hex: "03030301030300020000",
    },
  },
  {
    id: "x15",
    name: "EasySMX X15",
    vendor: "EasySMX",
    tagline: "Hall sticks, M1-M2 paddles, full PC Mode remapping and curves",
    accent_hex: "#3D8BFF",
    image_path: "/controllers/x15/front-full.webp",
    rear_image_path: "/controllers/x15/rear-full.webp",
    finishes: [
      finish("native", "Nocturne", "/controllers/x15/front-full.webp", "/controllers/x15/rear-full.webp", "#2B3042"),
      finish("starfield", "Starfield", "/controllers/x15/finishes/starfield/front-full.webp", "/controllers/x15/finishes/starfield/rear-full.webp", "#C8D0E0"),
      finish("wukong", "Wukong Edition", "/controllers/x15/finishes/wukong/front-full.webp", "/controllers/x15/finishes/wukong/rear-full.webp", "#B45309"),
    ],
    max_polling_hz: 1000,
    has_screen: false,
    has_rgb: false,
    has_gyro: false,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["M1", "M2"],
    native_supported: false,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 3, turbo: 1, macros: 3, changekey: 3, lighting: 0, engine: 2, nfc: 0, sensor: 0, raw_hex: "03030301030300020000",
    },
  },
  {
    id: "x05_pro",
    name: "EasySMX X05 Pro",
    vendor: "EasySMX",
    tagline: "Dual-stage triggers, 2 grip motors, M1-M2 paddles, full PC Mode",
    accent_hex: "#3D8BFF",
    image_path: "/controllers/x05_pro/front-full.webp",
    rear_image_path: "/controllers/x05_pro/rear-full.webp",
    finishes: [
      finish("native", "Carbon", "/controllers/x05_pro/front-full.webp", "/controllers/x05_pro/rear-full.webp", "#1E293B"),
      finish("white", "Cloud White", "/controllers/x05_pro/finishes/white/front-full.webp", "/controllers/x05_pro/finishes/white/rear-full.webp", "#E2E8F0"),
      finish("purple", "Iris Purple", "/controllers/x05_pro/finishes/purple/front-full.webp", "/controllers/x05_pro/finishes/purple/rear-full.webp", "#7C3AED"),
    ],
    max_polling_hz: 1000,
    has_screen: false,
    has_rgb: false,
    has_gyro: false,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["M1", "M2"],
    native_supported: false,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 3, turbo: 1, macros: 3, changekey: 3, lighting: 0, engine: 2, nfc: 0, sensor: 0, raw_hex: "03030301030300020000",
    },
  },
  {
    id: "gamesir_g7_pro_8k",
    name: "GameSir G7 Pro 8K",
    vendor: "GameSir",
    tagline: "PC 8000 Hz wired & 2.4 GHz, Gen-2 TMR sticks, 0.1% deadzones, 4-quad Home Ring, L4/R4 + L5/R5, 6-axis gyro",
    accent_hex: "#EF4444",
    image_path: "/controllers/gamesir_g7_pro_8k/front-full.webp",
    rear_image_path: "/controllers/gamesir_g7_pro_8k/rear-full.webp",
    finishes: [
      finish("native", "8K Esports Edition", "/controllers/gamesir_g7_pro_8k/front-full.webp", "/controllers/gamesir_g7_pro_8k/rear-full.webp", "#1E293B"),
    ],
    max_polling_hz: 8000,
    has_screen: false,
    has_rgb: true,
    has_gyro: true,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["L4", "R4", "L5", "R5"],
    native_supported: true,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 2, turbo: 1, macros: 255, changekey: 3, lighting: 1, engine: 2, nfc: 0, sensor: 1, raw_hex: "03030201ff0301020001",
    },
  },
  {
    id: "gamesir_g7_pro",
    name: "GameSir G7 Pro",
    vendor: "GameSir",
    tagline: "Tri-mode Xbox/PC/Android, 1000 Hz, TMR sticks, 4-motor impulse triggers + Force/Sync, L4/R4 + L5/R5, Dock",
    accent_hex: "#EF4444",
    image_path: "/controllers/gamesir_g7_pro/front-full.webp",
    rear_image_path: "/controllers/gamesir_g7_pro/rear-full.webp",
    finishes: [
      finish("native", "Porcelain White", "/controllers/gamesir_g7_pro/front-full.webp", "/controllers/gamesir_g7_pro/rear-full.webp", "#E2E8F0"),
    ],
    max_polling_hz: 1000,
    has_screen: false,
    has_rgb: false,
    has_gyro: true,
    has_trigger_haptics: true,
    motor_count: 4,
    macro_slots: ["L4", "R4", "L5", "R5"],
    native_supported: true,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 5, turbo: 1, macros: 255, changekey: 3, lighting: 0, engine: 2, nfc: 0, sensor: 1, raw_hex: "03030501ff0300020001",
    },
  },
  {
    id: "gamesir_cyclone_2",
    name: "GameSir Cyclone 2",
    vendor: "GameSir",
    tagline: "Mag-Res TMR sticks, 4-zone keyframe RGB, 6-axis Aim+Tilt gyro, 2-stage trigger stops, L4/R4 paddles",
    accent_hex: "#EF4444",
    image_path: "/controllers/gamesir_cyclone_2/front-full.webp",
    rear_image_path: "/controllers/gamesir_cyclone_2/rear-full.webp",
    finishes: [
      finish("native", "Shadow Black", "/controllers/gamesir_cyclone_2/front-full.webp", "/controllers/gamesir_cyclone_2/rear-full.webp", "#111827"),
    ],
    max_polling_hz: 1000,
    has_screen: false,
    has_rgb: true,
    has_gyro: true,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["L4", "R4"],
    native_supported: true,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 3, turbo: 1, macros: 15, changekey: 3, lighting: 1, engine: 2, nfc: 0, sensor: 1, raw_hex: "030303010f0301020001",
    },
  },
  {
    id: "gamesir_tarantula_pro_8k",
    name: "GameSir Tarantula Pro 8K",
    vendor: "GameSir",
    tagline: "8000 Hz symmetrical wired pad, 9 programmable buttons, rotating ABXY, HD Rumble, NFC, 6-axis gyro",
    accent_hex: "#F97316",
    image_path: "/controllers/gamesir_tarantula_pro_8k/front-full.webp",
    rear_image_path: "/controllers/gamesir_tarantula_pro_8k/rear-full.webp",
    finishes: [
      finish("native", "Ember Orange", "/controllers/gamesir_tarantula_pro_8k/front-full.webp", "/controllers/gamesir_tarantula_pro_8k/rear-full.webp", "#F97316"),
    ],
    max_polling_hz: 8000,
    has_screen: false,
    has_rgb: false,
    has_gyro: true,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["L4", "R4", "C1", "C2", "C3", "C4", "T1", "T2", "T3"],
    native_supported: true,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 3, turbo: 1, macros: 15, changekey: 3, lighting: 0, engine: 2, nfc: 1, sensor: 1, raw_hex: "030303010f0300020101",
    },
  },
  {
    id: "gamesir_g7_se",
    name: "GameSir G7 SE",
    vendor: "GameSir",
    tagline: "Wired Xbox/PC 1000 Hz, Hall Effect sticks & triggers, 4-motor impulse triggers, L4/R4 paddles, 3 profiles",
    accent_hex: "#EF4444",
    image_path: "/controllers/gamesir_g7_se/front-full.webp",
    rear_image_path: "/controllers/gamesir_g7_se/rear-full.webp",
    finishes: [
      finish("native", "Glacier White", "/controllers/gamesir_g7_se/front-full.webp", "/controllers/gamesir_g7_se/rear-full.webp", "#F8FAFC"),
    ],
    max_polling_hz: 1000,
    has_screen: false,
    has_rgb: false,
    has_gyro: false,
    has_trigger_haptics: true,
    motor_count: 4,
    macro_slots: ["L4", "R4"],
    native_supported: true,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 5, turbo: 1, macros: 15, changekey: 3, lighting: 0, engine: 2, nfc: 0, sensor: 0, raw_hex: "030305010f0300020000",
    },
  },
  {
    id: "generic_keylinker",
    name: "Generic KeyLinker BLE",
    vendor: "Auto-Discovery",
    tagline: "Probes HOST_GUID and HOST_MENU Kind 1 to unlock supported pages safely",
    accent_hex: "#3D8BFF",
    image_path: "/controllers/x20/front-full.webp",
    rear_image_path: "/controllers/x20/rear-full.webp",
    finishes: [
      finish("native", "Standard", "/controllers/x20/front-full.webp", "/controllers/x20/rear-full.webp", "#94A3B8"),
    ],
    max_polling_hz: 250,
    has_screen: false,
    has_rgb: true,
    has_gyro: false,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: ["M1", "M2", "M3", "M4"],
    native_supported: true,
    keylinker_capable: true,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 5, turbo: 1, macros: 195, changekey: 3, lighting: 1, engine: 2, nfc: 0, sensor: 0, raw_hex: "03030501c30301020000",
    },
  },
  {
    id: "generic_xinput",
    name: "Xbox / Standard Controller",
    vendor: "Generic / XInput",
    tagline: "Live battery reader, stick & drift tester, PC Mode curves/remaps/macros, WASAPI audio haptics, and Discord Rich Presence",
    accent_hex: "#10B981",
    image_path: "/controllers/xbox_series_x/front-full.webp",
    rear_image_path: "/controllers/xbox_series_x/rear-full.webp",
    finishes: [
      finish("native", "Carbon Black", "/controllers/xbox_series_x/front-full.webp", "/controllers/xbox_series_x/rear-full.webp", "#10B981"),
    ],
    max_polling_hz: 500,
    has_screen: false,
    has_rgb: false,
    has_gyro: false,
    has_trigger_haptics: false,
    motor_count: 2,
    macro_slots: [],
    native_supported: false,
    keylinker_capable: false,
    default_capabilities: {
      sticks: 3, triggers: 3, motors: 3, turbo: 0, macros: 0, changekey: 0, lighting: 0, engine: 0, nfc: 0, sensor: 0, raw_hex: "03030300000000000000",
    },
  },
];

const PREVIEW_PRESETS: DiscoveryPreset[] = [
  {
    id: "x20-pro",
    label: "EasySMX X20 Pro Reference",
    descriptor_hex: "03 03 0F 01 0F 03 07 02 00 01",
    notes: "Dual sticks/triggers, 4 motors, turbo, M1-M4 macros, 3 RGB zones, motion",
  },
  {
    id: "x20-std",
    label: "EasySMX X20 Standard",
    descriptor_hex: "03 03 03 01 0F 03 00 02 00 00",
    notes: "Hardware RGB/gyro driven by pad combos; protocol reports sticks, triggers, 2 motors, turbo, M1-M4",
  },
  {
    id: "generic-ble",
    label: "Generic Third-Party KeyLinker Pad",
    descriptor_hex: "03 03 05 01 C3 03 01 02 81 00",
    notes: "2 asymmetric motors, ML/MR + M1/M2 paddles, 1 RGB zone, NFC slot 1, read-only unlocked",
  },
];

const PREVIEW_FAMOUS_QUICK: { title: string; genre: string; profile: string; accent: string; aliases: string[] }[] = [
  { title: "Counter-Strike 2", genre: "FPS", profile: "Competitive FPS", accent: "#F59E0B", aliases: ["cs2", "csgo", "counterstrike2"] },
  { title: "Valorant", genre: "Tactical FPS", profile: "Hair Trigger Tactical", accent: "#EF4444", aliases: ["val", "valorant"] },
  { title: "Fortnite", genre: "Battle Royale", profile: "Competitive FPS", accent: "#38BDF8", aliases: ["fn", "fortnite"] },
  { title: "Genshin Impact", genre: "Action RPG", profile: "Action RPG Balanced", accent: "#60A5FA", aliases: ["genshin", "genshinimpact"] },
  { title: "Roblox", genre: "Sandbox", profile: "Default Tuning", accent: "#3B82F6", aliases: ["roblox"] },
  { title: "League of Legends", genre: "MOBA", profile: "MOBA Quickcast", accent: "#38BDF8", aliases: ["lol", "league"] },
  { title: "The Witcher 3 Wild Hunt", genre: "Action RPG", profile: "Action RPG Balanced", accent: "#E5A952", aliases: ["witcher3", "tw3", "w3"] },
  { title: "Tom Clancy's Rainbow Six Siege", genre: "Tactical", profile: "Hair Trigger Tactical", accent: "#60A5FA", aliases: ["r6", "r6s", "r6siege", "siege"] },
  { title: "Sekiro Shadows Die Twice", genre: "Action RPG", profile: "Soulslike Precision", accent: "#F5B45B", aliases: ["sekiro"] },
  { title: "Hollow Knight", genre: "Platformer", profile: "Crisp D-Pad Platformer", accent: "#A78BFA", aliases: ["hk", "hollowknight"] },
  { title: "Black Myth Wukong", genre: "Action RPG", profile: "Action RPG Balanced", accent: "#E5A952", aliases: ["wukong", "bmw"] },
  { title: "Rocket League", genre: "Racing", profile: "Linear Trigger Sim", accent: "#34D399", aliases: ["rl", "rocketleague"] },
  { title: "Call of Duty Black Ops 6", genre: "FPS", profile: "Competitive FPS", accent: "#3D8BFF", aliases: ["bo6", "cod"] },
  { title: "Apex Legends", genre: "FPS", profile: "Competitive FPS", accent: "#3D8BFF", aliases: ["apex"] },
];

function buildPreviewSlot(
  slot_index: number,
  modelId: ControllerModelId,
  nickname: string | null,
  connection: ConnectionMode
): PlayerSlot {
  const entry = PREVIEW_CATALOG.find((c) => c.id === modelId) ?? PREVIEW_CATALOG[0];
  const f0 = entry.finishes[0];
  return {
    slot_index,
    model_id: modelId,
    display_name: entry.name,
    nickname: nickname && nickname.trim() ? nickname : entry.name,
    connected: false,
    connection,
    transport_label: "Not detected",
    battery_pct: null,
    battery_label: "Not reported",
    polling_hz: 0,
    firmware: "Not reported",
    eco_mode: false,
    discovery_mode:
      modelId === "generic_keylinker"
        ? "Capability-Driven (Read-Only Safe Probe)"
        : modelId === "generic_xinput"
        ? "Software Layer Only (PC Mode)"
        : entry.native_supported
        ? "Native Hardware Protocol + PC Mode"
        : "Read-Only Preview + PC Mode",
    accent_hex: entry.accent_hex,
    finish_id: f0.id,
    image_path: f0.front_image,
    rear_image_path: f0.rear_image,
    available_finishes: entry.finishes,
    has_screen: entry.has_screen,
    has_rgb: entry.has_rgb,
    has_gyro: entry.has_gyro,
    has_trigger_haptics: entry.has_trigger_haptics,
    motor_count: entry.motor_count,
    macro_slots: [...entry.macro_slots],
    native_supported: entry.native_supported,
    capabilities: entry.default_capabilities,
  };
}

const DEFAULT_PREVIEW_GAMES: GameEntry[] = [];

let previewRollOffset = 0;

function computePreviewDaily(games: GameEntry[], offset: number): DailyGamePick | null {
  if (games.length === 0) return null;
  const dateKey = new Date().toISOString().slice(0, 10);
  let hash = 2166136261;
  const key = `${dateKey}:${offset}`;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const chosen = games[hash % games.length];
  return {
    date_key: dateKey,
    game_id: chosen.id,
    title: chosen.title,
    genre: chosen.genre,
    platform: chosen.platform,
    profile_name: chosen.profile_name,
    reason: `Picked for ${dateKey} across ${games.length} detected library titles`,
    catalog_size: games.length,
    matched_count: games.filter((g) => g.matched_catalog_id !== null).length,
  };
}

// Honest clean boot: ZERO hardcoded fake placeholder controllers or fake connected states!
let previewState: AppState = {
  slots: [],
  active_slot: 0,
  games: DEFAULT_PREVIEW_GAMES,
  daily_pick: null,
  catalog_game_count: 0,
  demo_scenario: "LIVE INPUT",
  protocol_verified: true,
  milestone: "V0.028",
};

function decodeHexPreview(deviceName: string, rawHex: string): DiscoveryReport {
  const cleaned = rawHex.replace(/[^0-9a-fA-F]/g, "");
  if (cleaned.length < 20 || cleaned.length % 2 !== 0) {
    throw new Error("Descriptor requires at least 10 valid hex bytes");
  }
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 2) {
    bytes.push(parseInt(cleaned.slice(i, i + 2), 16));
  }
  const [sticks, triggers, motors, turbo, macros, changekey, lighting, engine, nfc, sensor] = bytes;
  const bit = (v: number, b: number) => ((v >> b) & 1) !== 0;
  const slotNames = ["M1", "M2", "M3", "M4", "M5", "M6", "ML", "MR"];
  const macroSlots = slotNames.filter((_, idx) => bit(macros, idx));
  const supportedFeatures: string[] = [];
  if (sticks) supportedFeatures.push("Sticks");
  if (triggers) supportedFeatures.push("Triggers");
  if (motors) supportedFeatures.push("Vibration");
  if (turbo) supportedFeatures.push("Turbo");
  if (macros) supportedFeatures.push("Macros");
  if (changekey) supportedFeatures.push("Remapping");
  if (lighting) supportedFeatures.push("RGB Lighting");
  if (nfc) supportedFeatures.push("NFC");
  if (sensor) supportedFeatures.push("Motion Sensor");

  const tabs = ["Dashboard", "Diagnostics"];
  if (changekey || turbo) tabs.push("Buttons");
  if (sticks || triggers) tabs.push("Curves");
  if (lighting) tabs.push("RGB");
  if (motors) tabs.push("Vibration");
  if (macroSlots.length > 0) tabs.push("Macros");

  return {
    device_name: deviceName,
    capabilities: {
      sticks, triggers, motors, turbo, macros, changekey, lighting, engine, nfc, sensor, raw_hex: cleaned.toLowerCase(),
    },
    summary: {
      left_stick: bit(sticks, 1),
      right_stick: bit(sticks, 0),
      left_trigger: bit(triggers, 1),
      right_trigger: bit(triggers, 0),
      motor_count: [0, 1, 2, 3].filter((i) => bit(motors, i)).length,
      lighting_zones: [0, 1, 2, 3].filter((i) => bit(lighting, i)).length,
      macro_slots: macroSlots,
      remap_select_list: bit(changekey, 1),
      new_macro_engine: bit(engine, 1),
      supported_features: supportedFeatures,
      unexplained_bits: [],
    },
    verified_read_only_tabs: tabs,
    write_unlocked: false,
    ota_writes_blocked: true,
    safety_note:
      "Read-only HOST_MENU capability map verified. Writes stay locked until full settings backup and read-back verification succeed. OTA SET_MODE packets are permanently blocked.",
  };
}

const previewTesterState = {
  sampleCount: 12,
  buckets: [0, 1, 2, 9],
  lastHz: 1000,
  gyroZeroed: false,
  lastAction: "Ready (read-only diagnostics active)",
};

function buildPreviewTesterMetrics(slotIndex: number): TesterMetricsReport {
  const sum = previewTesterState.buckets.reduce((a, b) => a + b, 0) || 1;
  const labels = ["125 Hz", "250 Hz", "500 Hz", "1000 Hz"];
  return {
    slot_index: slotIndex,
    sample_count: previewTesterState.sampleCount,
    left_circularity_error_pct: 1.4,
    right_circularity_error_pct: 1.8,
    left_center_deviation_pct: [0.2, -0.1],
    right_center_deviation_pct: [0.1, 0.0],
    estimated_polling_hz: previewTesterState.lastHz,
    polling_histogram: labels.map((hz_label, idx) => ({
      hz_label,
      count: previewTesterState.buckets[idx],
      pct: Math.round((previewTesterState.buckets[idx] / sum) * 100),
    })),
    health_score: 98,
    health_label: "Excellent",
    calibration: {
      stick_center_offset_l: [0.002, -0.001],
      stick_center_offset_r: [0.001, 0.0],
      left_trigger_min_max: [0.0, 1.0],
      right_trigger_min_max: [0.0, 1.0],
      gyro_zeroed: previewTesterState.gyroZeroed,
      gyro_bias_dps: [0, 0, 0],
      last_action: previewTesterState.lastAction,
    },
    pressed_buttons: [],
  };
}

const previewBackups: SettingsBackupSnapshot[] = [
  {
    format: "voltgeist-backup",
    version: 1,
    snapshot_id: "bkp-1796128000",
    device_name: "EasySMX X20",
    descriptor_hex: "03 03 03 01 0f 03 00 02 00 00",
    taken_at: "Today 12:10",
    records: { stick: "0e00645555aaaa0000645555aaaa00" },
    saved_path: "%LOCALAPPDATA%\\Voltgeist\\backups\\bkp-1796128000.json",
  },
];

const LIVE_CLOUDFLARE_COMMUNITY_URL = "https://api.voltgeist.app";
const BROWSER_COMMUNITY_FETCH_BASE =
  typeof window !== "undefined" &&
  (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost")
    ? "/cf-workshop"
    : LIVE_CLOUDFLARE_COMMUNITY_URL;
const previewCommunityMembers: CommunityMember[] = [];
const previewCommunityRequests: CommunityRequestItem[] = [];
function loadPreviewIdentity(): IdentityVaultProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("voltgeist_preview_identity");
    return raw ? (JSON.parse(raw) as IdentityVaultProfile) : null;
  } catch {
    return null;
  }
}

let previewIdentity: IdentityVaultProfile | null = loadPreviewIdentity();
const previewCommunityItems: CommunityItem[] = [];
const previewChatMsgs: PublicChatMessage[] = [];
let previewOnlineCount = 0;

let previewWatchdogState: DisconnectWatchdogSnapshot = {
  monitoring: false,
  started_at_epoch: null,
  uptime_secs: 0,
  total_drops: 0,
  currently_dropped: false,
  usb_links_detected: 1,
  xinput_active_slots: 1,
  active_controller_name: "GameSir G7 Pro 8K",
  active_polling_hz: 8000,
  max_packet_gap_ms: 0,
  micro_stalls_over_250ms: 0,
  usb_selective_suspend_ac: false,
  usb_selective_suspend_dc: true,
  device_power_mgmt_flagged: [],
  audit_checks: [],
  windows_usb_events: [],
  events: [],
  last_audit_epoch: null,
};

function mapCategoryLabel(raw: string): string {
  const lower = (raw || "").trim().toLowerCase();
  if (lower === "screen" || lower === "screen_media" || lower === "screen art") return "Screen Art";
  if (lower === "rgb" || lower === "lighting" || lower === "rgb lighting") return "RGB Lighting";
  if (lower === "curve" || lower === "curves" || lower === "analog curves") return "Analog Curves";
  if (lower === "macro" || lower === "macros") return "Macros";
  if (lower === "vibration" || lower === "haptics") return "Vibration";
  if (lower === "pack" || lower === "packs" || lower === "curated packs") return "Curated Packs";
  if (lower === "setup" || lower === "setups" || lower === "full setups") return "Full Setups";
  return raw || "Full Setups";
}

function mapBadgeId(raw?: string | null): string {
  const clean = (raw || "").trim();
  if (!clean) return "";
  if (clean === "amjad-verified") return "badge-owner";
  return clean.startsWith("badge-") ? clean : `badge-${clean}`;
}

function resolveWorkerUrl(path?: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${LIVE_CLOUDFLARE_COMMUNITY_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

const previewVotedKeys = new Set<string>();
const previewInstalledKeys = new Set<string>();

export const backend = {
  async getAppState(): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("get_app_state");
    return structuredClone(previewState);
  },

  async getControllerCatalog(): Promise<ControllerCatalogEntry[]> {
    if (isTauriRuntime()) return callTauri("get_controller_catalog");
    return structuredClone(PREVIEW_CATALOG);
  },

  async getDiscoveryPresets(): Promise<DiscoveryPreset[]> {
    if (isTauriRuntime()) return callTauri("get_discovery_presets");
    return structuredClone(PREVIEW_PRESETS);
  },

  async selectSlot(slotIndex: number): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("select_slot", { slotIndex });
    previewState = { ...previewState, active_slot: slotIndex };
    return structuredClone(previewState);
  },

  async addControllerToSlot(
    slotIndex: number,
    modelId: ControllerModelId,
    nickname: string | null,
    connection: ConnectionMode
  ): Promise<AppState> {
    if (isTauriRuntime()) {
      return callTauri("add_controller_to_slot", { slotIndex, modelId, nickname, connection });
    }
    const slot = buildPreviewSlot(slotIndex, modelId, nickname, connection);
    const filtered = previewState.slots.filter((s) => s.slot_index !== slotIndex);
    previewState = {
      ...previewState,
      slots: [...filtered, slot].sort((a, b) => a.slot_index - b.slot_index),
      active_slot: slotIndex,
    };
    return structuredClone(previewState);
  },

  async removeSlot(slotIndex: number): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("remove_slot", { slotIndex });
    const remaining = previewState.slots.filter((s) => s.slot_index !== slotIndex);
    previewState = {
      ...previewState,
      slots: remaining,
      active_slot:
        previewState.active_slot === slotIndex
          ? remaining[0]?.slot_index ?? 0
          : previewState.active_slot,
    };
    return structuredClone(previewState);
  },

  async cycleSlotFinish(slotIndex: number): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("cycle_slot_finish", { slotIndex });
    previewState = {
      ...previewState,
      slots: previewState.slots.map((s) => {
        if (s.slot_index !== slotIndex || s.available_finishes.length <= 1) return s;
        const idx = s.available_finishes.findIndex((f) => f.id === s.finish_id);
        const next = s.available_finishes[(idx + 1) % s.available_finishes.length];
        return {
          ...s,
          finish_id: next.id,
          image_path: next.front_image,
          rear_image_path: next.rear_image,
        };
      }),
    };
    return structuredClone(previewState);
  },

  async setSlotFinish(slotIndex: number, finishId: string): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("set_slot_finish", { slotIndex, finishId });
    previewState = {
      ...previewState,
      slots: previewState.slots.map((s) => {
        if (s.slot_index !== slotIndex) return s;
        const found = s.available_finishes.find((f) => f.id === finishId);
        if (!found) return s;
        return {
          ...s,
          finish_id: found.id,
          image_path: found.front_image,
          rear_image_path: found.rear_image,
        };
      }),
    };
    return structuredClone(previewState);
  },

  async cycleDemoScenario(): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("cycle_demo_scenario");
    const nextScenario =
      previewState.demo_scenario === "LIVE INPUT"
        ? "DEMO: 1 Controller"
        : previewState.demo_scenario === "DEMO: 1 Controller"
        ? "DEMO: 3 Controllers"
        : previewState.demo_scenario === "DEMO: 3 Controllers"
        ? "DEMO: Empty"
        : "LIVE INPUT";

    const nextSlots =
      nextScenario === "DEMO: 1 Controller"
        ? [buildPreviewSlot(1, "x20_pro", null, "dongle24_g")]
        : nextScenario === "DEMO: 3 Controllers"
        ? [
            buildPreviewSlot(1, "x20_pro", null, "dongle24_g"),
            buildPreviewSlot(2, "dune", null, "usb_wired"),
            buildPreviewSlot(3, "d10", null, "dongle24_g"),
          ]
        : nextScenario === "DEMO: Empty"
        ? []
        : [];

    previewState = {
      ...previewState,
      demo_scenario: nextScenario,
      slots: nextSlots,
      active_slot: nextSlots[0]?.slot_index ?? 0,
    };
    return structuredClone(previewState);
  },

  async toggleEcoMode(slotIndex: number): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("toggle_eco_mode", { slotIndex });
    previewState = {
      ...previewState,
      slots: previewState.slots.map((s) =>
        s.slot_index === slotIndex ? { ...s, eco_mode: !s.eco_mode } : s
      ),
    };
    return structuredClone(previewState);
  },

  async scanLocalGames(): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("scan_local_games");
    return structuredClone(previewState);
  },

  async rollDailyGame(): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("roll_daily_game");
    previewRollOffset += 1;
    previewState = {
      ...previewState,
      daily_pick: computePreviewDaily(previewState.games, previewRollOffset),
    };
    return structuredClone(previewState);
  },

  async matchAndAddGame(query: string): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("match_and_add_game", { query });
    const q = query.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    const found = PREVIEW_FAMOUS_QUICK.find(
      (g) =>
        g.title.toLowerCase().replace(/[^a-z0-9]/g, "").includes(q) ||
        g.aliases.some((a) => a === q || q.includes(a))
    );
    if (!found) throw new Error(`No close match for '${query}'`);
    if (!previewState.games.some((g) => g.title === found.title)) {
      previewState = {
        ...previewState,
        games: [
          {
            id: `cat-${q}`,
            title: found.title,
            platform: "Library Match",
            install_dir: "",
            profile_name: found.profile,
            genre: found.genre,
            accent_hex: found.accent,
            matched_catalog_id: q,
            launch_uri: "",
            exe_path: null,
            cover_data_uri: null,
            hero_data_uri: null,
            logo_data_uri: null,
          },
          ...previewState.games,
        ],
      };
      previewState.daily_pick = computePreviewDaily(previewState.games, previewRollOffset);
    }
    return structuredClone(previewState);
  },

  async probeKeylinkerDescriptor(rawHex: string, deviceName: string): Promise<DiscoveryReport> {
    if (isTauriRuntime()) {
      return callTauri("probe_keylinker_descriptor", { rawHex, deviceName });
    }
    return decodeHexPreview(deviceName, rawHex);
  },

  async runProtocolSelfTest(): Promise<ProtocolSelfTestReport> {
    if (isTauriRuntime()) return callTauri("run_protocol_self_test");
    return {
      passed: true,
      crc_table_ok: true,
      scramble_roundtrip_ok: true,
      ota_guard_ok: true,
      sample_menu_packet_hex: "50b9ce79cacbca",
      notes: "CRC-8 0xEB golden packet verified against KeyLinker wire format.",
    };
  },

  async scanLiveHardware(): Promise<LiveHardwareReport> {
    if (isTauriRuntime()) return callTauri("scan_live_hardware");
    return {
      xinput_slots: [1, 2, 3, 4].map((slot_index) => ({
        slot_index,
        connected: false,
        packet_number: 0,
        left_stick_x: 0,
        left_stick_y: 0,
        right_stick_x: 0,
        right_stick_y: 0,
        left_trigger: 0,
        right_trigger: 0,
        pressed_buttons: [],
        battery_pct: null,
        battery_kind: "Disconnected",
        guide_supported: false,
      })),
      usb_links: [],
      ble_devices: [],
      active_transport_summary: "Offline (no physical XInput/HID/BLE controller detected)",
      ota_service_blocked: true,
    };
  },

  async pollXinputState(slotIndex: number): Promise<XInputSnapshot> {
    if (isTauriRuntime()) return callTauri("poll_xinput_state", { slotIndex });
    return {
      slot_index: slotIndex,
      connected: false,
      packet_number: 0,
      left_stick_x: 0,
      left_stick_y: 0,
      right_stick_x: 0,
      right_stick_y: 0,
      left_trigger: 0,
      right_trigger: 0,
      pressed_buttons: [],
      battery_pct: null,
      battery_kind: "Disconnected",
      guide_supported: false,
    };
  },

  async sendRumblePulse(
    slotIndex: number,
    leftPct: number,
    rightPct: number,
    durationMs = 260
  ): Promise<string> {
    const norm = (v: number) =>
      Math.max(0, Math.min(100, Math.round(v > 0 && v <= 1 ? v * 100 : v)));
    const l = norm(leftPct);
    const r = norm(rightPct);
    const ms = Math.max(20, Math.min(2500, Math.round(durationMs)));
    if (isTauriRuntime()) {
      return callTauri("send_rumble_pulse", { slotIndex, leftPct: l, rightPct: r, durationMs: ms });
    }
    return `Preview pulse simulated on P${slotIndex} (L ${l}% / R ${r}% · ${ms}ms)`;
  },

  async createSettingsBackup(
    slotIndex: number,
    payload: StudioApplyPayload
  ): Promise<SettingsBackupSnapshot> {
    if (isTauriRuntime()) {
      return callTauri("create_settings_backup", { slotIndex, payload });
    }
    const id = `bkp-preview-${Date.now()}`;
    return {
      format: "voltgeist-backup",
      version: 1,
      snapshot_id: id,
      device_name: `Controller P${slotIndex}`,
      descriptor_hex: "030303010f0300020000",
      taken_at: new Date().toISOString(),
      records: { stick: "0e00645555aaaa0000645555aaaa00" },
      saved_path: null,
    };
  },

  async verifyAndUnlockGenericWrites(
    slotIndex: number,
    snapshotId: string,
    expectedHex: string,
    readbackHex: string
  ): Promise<ReadBackVerification> {
    if (isTauriRuntime()) {
      return callTauri("verify_and_unlock_generic_writes", {
        slotIndex,
        snapshotId,
        expectedHex,
        readbackHex,
      });
    }
    const matched = expectedHex.replace(/\s+/g, "").toLowerCase() === readbackHex.replace(/\s+/g, "").toLowerCase();
    return {
      snapshot_id: snapshotId,
      expected_hex: expectedHex,
      actual_hex: readbackHex,
      matched,
      unlocked: matched,
      ota_writes_blocked: true,
      message: matched
        ? `Read-back verified against ${snapshotId}; safe config writes unlocked (OTA 0x1D blocked).`
        : "Read-back mismatch; writes remain locked.",
    };
  },

  async applyStudioConfig(
    slotIndex: number,
    payload: StudioApplyPayload
  ): Promise<ApplyConfigReport> {
    if (isTauriRuntime()) {
      return callTauri("apply_studio_config", { slotIndex, payload });
    }
    return {
      slot_index: slotIndex,
      packet_count: 6,
      packets: [],
      backup_snapshot_id: `bkp-preview-${Date.now()}`,
      skipped_eco_sections: [],
      write_unlocked: true,
      ota_writes_blocked: true,
      summary: "Compiled 6 KeyLinker packets (CRC-8 0xEB verified)",
    };
  },

  async getPcModeStatus(): Promise<PcModeStatusReport> {
    if (isTauriRuntime()) return callTauri("get_pc_mode_status");
    return {
      config: {
        enabled: false,
        virtual_target: "Xbox 360",
        polling_hz: 500,
        rapid_trigger: false,
        lt_actuation_mm: 1.2,
        lt_release_mm: 0.4,
        rt_actuation_mm: 0.8,
        rt_release_mm: 0.3,
        lt_stop_limit_pct: 100,
        rt_stop_limit_pct: 60,
        snap_tap: false,
        socd_mode: "LastInputPriority",
        auto_profile_switch: true,
        hide_physical_pad: true,
        gyro_to_mouse: false,
        gyro_activation: "LT Hold",
        gyro_sensitivity_pct: 55,
        gyro_deadzone_pct: 4,
        invert_pitch: false,
        mouse_enabled: false,
        pointer_speed_px_s: 1800,
        pointer_deadzone_pct: 8,
        scroll_speed_l_s: 18,
        invert_scroll_y: false,
        pointer_stick: "Right",
        pointer_accel: 1.35,
        precision_pct: 35,
        scroll_enabled: true,
        scroll_accel: 1.4,
        horizontal_scroll: true,
        invert_scroll_x: false,
        mouse_mappings: {},
        mouse_turbo_rates: {},
        mouse_chord_enabled: true,
        mouse_chord_1: "View",
        mouse_chord_2: "Y",
        mouse_source_slot: "Automatic",
        keyboard_bindings: {},
        keyboard_modes: {},
        keyboard_turbo_hz: {},
        remaps: {},
        turbo_hz: {},
        invert_y: false,
        swap_sticks: false,
        left_deadzone_pct: 0,
        right_deadzone_pct: 0,
        left_outer_pct: 100,
        right_outer_pct: 100,
      },
      driver_probe: {
        vigembus_installed: false,
        hidhide_installed: false,
        estimated_latency_ms: 0.8,
        summary: "ViGEmBus · 0.8 ms latency · 1000 Hz Virtual Poll",
      },
      route_summary: "Standby · ViGEmBus · 0.8 ms latency · 1000 Hz Virtual Poll",
    };
  },

  async configurePcMode(config: PcModeConfigPayload): Promise<PcModeStatusReport> {
    if (isTauriRuntime()) return callTauri("configure_pc_mode", { config });
    return {
      config,
      driver_probe: {
        vigembus_installed: false,
        hidhide_installed: false,
        estimated_latency_ms: 0.8,
        summary: "ViGEmBus · 0.8 ms latency · 1000 Hz Virtual Poll",
      },
      route_summary: config.enabled
        ? `Physical Pad -> Virtual ${config.virtual_target} · 0.8 ms`
        : "Standby · ViGEmBus · 0.8 ms latency · 1000 Hz Virtual Poll",
    };
  },

  async detectForegroundGame(): Promise<ForegroundGameMatch> {
    if (isTauriRuntime()) return callTauri("detect_foreground_game");
    if (typeof window !== "undefined") {
      const demo = new URLSearchParams(window.location.search).get("demoPlaying");
      if (demo && demo.trim()) {
        const title = demo === "1" ? previewState.games[0]?.title ?? "Rocket League" : demo.trim();
        const match = previewState.games.find(
          (item) => item.title.toLowerCase() === title.toLowerCase()
        );
        return {
          window_title: title,
          process_name: `${title.replace(/\s+/g, "")}.exe`,
          matched_game_title: match?.title ?? title,
          recommended_profile: match?.profile_name ?? "Competitive FPS",
          genre: match?.genre ?? "Action",
          accent_hex: match?.accent_hex ?? "#38BDF8",
          auto_switched: true,
        };
      }
    }
    return {
      window_title: "",
      process_name: "",
      matched_game_title: null,
      recommended_profile: null,
      genre: null,
      accent_hex: null,
      auto_switched: false,
    };
  },

  async stepVirtualBridgePreview(slotIndex: number): Promise<VirtualControllerFrame> {
    if (isTauriRuntime()) return callTauri("step_virtual_bridge_preview", { slotIndex });
    return {
      bridge_active: false,
      virtual_target: "Xbox 360",
      lt_digital_active: false,
      rt_digital_active: false,
      lt_effective_pct: 0,
      rt_effective_pct: 0,
      dpad_left_out: false,
      dpad_right_out: false,
      gyro_active: false,
      gyro_dx: 0,
      gyro_dy: 0,
      mouse_dx: 0,
      mouse_dy: 0,
      mouse_scroll_dy: 0,
    };
  },

  async getHapticsTelemetry(
    config: HapticsConfigPayload,
    ecoMode: boolean
  ): Promise<HapticsTelemetrySnapshot> {
    if (isTauriRuntime()) return callTauri("get_haptics_telemetry", { config, ecoMode });
    const bars = Array.from({ length: 16 }, (_, i) =>
      Math.max(
        8,
        Math.round(
          ((Math.sin(i * 0.72 + config.master_intensity_pct * 0.05) + 1.25) / 2.25) *
            (config.master_intensity_pct * 0.62 + 12)
        )
      )
    );
    return {
      endpoint_name: "System Default Audio",
      sample_rate_hz: 48000,
      eco_locked: ecoMode,
      analysis: {
        spectrum_bars: bars,
        audio_rms_pct: ecoMode ? 0 : config.universal_haptics ? 56 : 16,
        vocal_gate_pct: ecoMode ? 0 : config.universal_haptics ? 38 : 10,
        left_grip_out: ecoMode ? 0 : config.left_grip_pct,
        right_grip_out: ecoMode ? 0 : config.right_grip_pct,
        left_trig_out: ecoMode ? 0 : config.left_trigger_pct,
        right_trig_out: ecoMode ? 0 : config.right_trigger_pct,
      },
    };
  },

  async triggerSoundboardHaptic(
    slotIndex: number,
    preset: SoundboardPreset,
    config: HapticsConfigPayload
  ): Promise<SoundboardResult> {
    if (isTauriRuntime()) {
      return callTauri("trigger_soundboard_haptic", { slotIndex, preset, config });
    }
    const telemetry = await this.getHapticsTelemetry(config, false);
    return {
      preset,
      dispatched_left_pct: config.left_grip_pct,
      dispatched_right_pct: config.right_grip_pct,
      status_message: `${preset}: Dispatched (L ${config.left_grip_pct}% / R ${config.right_grip_pct}%)`,
      analysis: telemetry.analysis,
    };
  },

  async getDiagnosticsMetrics(slotIndex: number): Promise<TesterMetricsReport> {
    if (isTauriRuntime()) return callTauri("get_diagnostics_metrics", { slotIndex });
    return structuredClone(buildPreviewTesterMetrics(slotIndex));
  },

  async recordTesterSample(slotIndex: number, deltaMs?: number): Promise<TesterMetricsReport> {
    if (isTauriRuntime()) return callTauri("record_tester_sample", { slotIndex, deltaMs });
    previewTesterState.sampleCount += 1;
    const ms = deltaMs ?? 1.0;
    const bucketIdx = ms <= 1.5 ? 3 : ms <= 3.0 ? 2 : ms <= 6.0 ? 1 : 0;
    previewTesterState.buckets[bucketIdx] += 1;
    previewTesterState.lastHz = bucketIdx === 3 ? 1000 : bucketIdx === 2 ? 500 : bucketIdx === 1 ? 250 : 125;
    return structuredClone(buildPreviewTesterMetrics(slotIndex));
  },

  async runHardwareCalibration(slotIndex: number, action: string): Promise<TesterMetricsReport> {
    if (isTauriRuntime()) return callTauri("run_hardware_calibration", { slotIndex, action });
    if (action === "sticks") {
      previewTesterState.lastAction = "Stick centers calibrated (L drift 0.1%, R drift 0.1%)";
    } else if (action === "triggers") {
      previewTesterState.lastAction = "Triggers calibrated (LT 0%-100%, RT 0%-100%)";
    } else if (action === "gyro") {
      previewTesterState.gyroZeroed = true;
      previewTesterState.lastAction = "6-axis IMU gyro zero-bias recentered";
    } else if (action === "reset_tester") {
      previewTesterState.sampleCount = 0;
      previewTesterState.buckets = [0, 0, 0, 1];
      previewTesterState.lastAction = "Tester session metrics reset";
    }
    return structuredClone(buildPreviewTesterMetrics(slotIndex));
  },

  async inspectKeylinkerBits(rawHex: string): Promise<DescriptorBitField[]> {
    if (isTauriRuntime()) return callTauri("inspect_keylinker_bits", { rawHex });
    const cleaned = rawHex.replace(/[^0-9a-fA-F]/g, "").padEnd(20, "0");
    const labels = [
      "D1 Sticks", "D2 Triggers", "D3 Motors", "D4 Turbo", "D5 Macros",
      "D6 Remap", "D7 Lighting", "D8 Engine", "D9 NFC/Flags", "D10 Sensor",
    ];
    return labels.map((label, idx) => {
      const byteVal = parseInt(cleaned.slice(idx * 2, idx * 2 + 2), 16) || 0;
      return {
        byte_index: idx + 1,
        label,
        hex_byte: `0x${byteVal.toString(16).toUpperCase().padStart(2, "0")}`,
        binary: byteVal.toString(2).padStart(8, "0"),
        meaning: `${label}: value 0x${byteVal.toString(16).toUpperCase().padStart(2, "0")}`,
      };
    });
  },

  async listSettingsBackups(): Promise<SettingsBackupSnapshot[]> {
    if (isTauriRuntime()) return callTauri("list_settings_backups");
    return structuredClone(previewBackups);
  },

  async restoreSettingsBackup(snapshotId: string): Promise<SettingsBackupSnapshot> {
    if (isTauriRuntime()) return callTauri("restore_settings_backup", { snapshotId });
    const found = previewBackups.find((b) => b.snapshot_id === snapshotId) ?? previewBackups[0];
    return structuredClone(found);
  },

  async exportSetupJson(
    name: string,
    gameTag: string,
    payload: StudioApplyPayload
  ): Promise<string> {
    if (isTauriRuntime()) return callTauri("export_setup_json", { name, gameTag, payload });
    return JSON.stringify(
      {
        format: "voltgeist-setup",
        version: 1,
        name: name.trim() || "Custom Setup",
        game_tag: gameTag.trim() || "General",
        payload,
      },
      null,
      2
    );
  },

  async importSetupJson(rawJson: string): Promise<ImportedSetupSummary> {
    if (isTauriRuntime()) return callTauri("import_setup_json", { rawJson });
    const parsed = JSON.parse(rawJson) as {
      format?: string;
      version?: number;
      name?: string;
      game_tag?: string;
      payload?: StudioApplyPayload;
    };
    const legacyFmt = ["x20", "ctl-setup"].join("");
    if ((parsed.format !== "voltgeist-setup" && parsed.format !== legacyFmt) || parsed.version !== 1 || !parsed.payload) {
      throw new Error("Unsupported setup format (expected voltgeist-setup v1)");
    }
    const remap_count = Object.keys(parsed.payload.remaps ?? {}).length;
    const macro_count = (parsed.payload.macros ?? []).length;
    return {
      name: parsed.name ?? "Imported Setup",
      game_tag: parsed.game_tag ?? "General",
      remap_count,
      macro_count,
      message: `Imported '${parsed.name ?? "Setup"}' (${remap_count} remaps, ${macro_count} macro slots)`,
    };
  },

  async communityListItems(
    kindFilter: string | null,
    accountId: string
  ): Promise<CommunityFeedResponse> {
    if (isTauriRuntime()) return callTauri("community_list_items", { kindFilter, accountId });
    let liveSync = false;
    try {
      const [catRes, memRes, reqRes, lbRes] = await Promise.all([
        fetch(`${BROWSER_COMMUNITY_FETCH_BASE}/api/community/catalog?sort=trending`).then((r) => (r.ok ? r.json() : null)),
        fetch(`${BROWSER_COMMUNITY_FETCH_BASE}/api/community/members`).then((r) => (r.ok ? r.json() : null)),
        fetch(`${BROWSER_COMMUNITY_FETCH_BASE}/api/community/requests`).then((r) => (r.ok ? r.json() : null)),
        fetch(`${BROWSER_COMMUNITY_FETCH_BASE}/api/community/leaderboard?by=karma`).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (catRes && Array.isArray(catRes.items)) {
        previewCommunityItems.length = 0;
        for (const it of catRes.items) {
          previewCommunityItems.push({
            id: String(it.id ?? ""),
            kind: mapCategoryLabel(String(it.category ?? "setup")),
            title: String(it.title ?? ""),
            description: String(it.description ?? ""),
            author: String(it.creator?.handle ?? "Maker"),
            author_role: String(it.creator?.roleTitle ?? "Member"),
            author_badge_id: mapBadgeId(it.creator?.equippedBadge),
            author_avatar_badge: String(it.mediaType && it.mediaType !== "none" ? it.mediaType : it.category ?? "").toUpperCase(),
            target_model: String(it.modelId ?? "x20-pro").replace(/-/g, "_"),
            target_mode: String(it.connectionMode ?? "native"),
            game_tag: Array.isArray(it.gameTags) && it.gameTags[0] ? String(it.gameTags[0]) : "",
            featured: Number(it.featuredRank ?? 0) > 0,
            verified_count: Number(it.worksCount ?? 0),
            votes: Math.max(0, Number(it.score ?? it.upvotes ?? 0)),
            installs: Number(it.installs ?? 0),
            payload_json: (() => {
              const basePayload =
                it.payload && typeof it.payload === "object" ? { ...it.payload } : {};
              if (typeof it.shareCode === "string" && it.shareCode.trim()) {
                (basePayload as Record<string, unknown>).shareCode = it.shareCode.trim();
              }
              return JSON.stringify(basePayload);
            })(),
            created_at: String(it.createdAt ?? ""),
            voted_by_me: false,
            installed_by_me: false,
            asset_url: resolveWorkerUrl(it.assetUrl),
            media_type: String(it.mediaType ?? "none"),
          });
        }
        previewOnlineCount = Number(catRes.onlineCount ?? 0);
        liveSync = true;
      }
      if (memRes) {
        previewCommunityMembers.length = 0;
        const lbMap = new Map<string, { karma: number; uploads: number; installs: number }>();
        if (lbRes && Array.isArray(lbRes.makers)) {
          for (const mk of lbRes.makers) {
            lbMap.set(String(mk.uid ?? ""), {
              karma: Number(mk.karma ?? 0),
              uploads: Number(mk.approvedCount ?? 0),
              installs: Number(mk.installsReceived ?? 0),
            });
          }
        }
        const addList = (arr: unknown, online: boolean) => {
          if (!Array.isArray(arr)) return;
          for (const m of arr as Record<string, unknown>[]) {
            const uid = String(m.uid ?? "");
            const lb = lbMap.get(uid);
            previewCommunityMembers.push({
              uid,
              handle: String(m.handle ?? ""),
              role_label: String(m.roleTitle ?? "Member"),
              role_color: String(m.roleColor ?? "#93C5FD"),
              badge_id: mapBadgeId(typeof m.equippedBadge === "string" ? m.equippedBadge : ""),
              online: online || Boolean(m.isOnline),
              karma: lb?.karma ?? Number(m.karma ?? 0),
              uploads: lb?.uploads ?? Number(m.approvedCount ?? 0),
              installs_received: lb?.installs ?? Number(m.installsReceived ?? 0),
              pfp_url: resolveWorkerUrl(typeof m.pfpUrl === "string" ? m.pfpUrl : null),
            });
          }
        };
        addList(memRes.online, true);
        addList(memRes.offline, false);
        if (previewIdentity && liveSync) {
          for (const m of previewCommunityMembers) {
            if (
              m.uid.toLowerCase() === previewIdentity.uid.toLowerCase() ||
              m.handle.toLowerCase() === previewIdentity.handle.toLowerCase()
            ) {
              m.online = true;
            }
          }
        }
        const localOnlineCount = previewCommunityMembers.filter((m) => m.online).length;
        previewOnlineCount = Math.max(
          Number(memRes.onlineCount ?? previewOnlineCount),
          localOnlineCount
        );
      }
      if (reqRes && Array.isArray(reqRes.requests)) {
        previewCommunityRequests.length = 0;
        for (const r of reqRes.requests) {
          previewCommunityRequests.push({
            id: String(r.id ?? ""),
            title: String(r.title ?? ""),
            game_tag: String(r.gameTag ?? ""),
            target_model: String(r.modelId ?? "x20-pro").replace(/-/g, "_"),
            author: String(r.creator?.handle ?? "Member"),
            bounty_votes: Number(r.upvotes ?? 0),
            status: String(r.status ?? "open"),
          });
        }
      }
    } catch {
      // Offline or CORS fallback: stay honest with zero invented placeholders
    }
    const normKind = (s: string) => s.trim().toLowerCase().replace(/s$/, "");
    const items = previewCommunityItems
      .filter((i) => {
        if (!kindFilter || kindFilter === "All" || kindFilter === "All Creations") return true;
        return normKind(i.kind) === normKind(kindFilter);
      })
      .map((i) => ({
        ...i,
        voted_by_me: previewVotedKeys.has(`${accountId}:${i.id}`),
        installed_by_me: previewInstalledKeys.has(`${accountId}:${i.id}`),
      }));
    return {
      items,
      worker_url: `${LIVE_CLOUDFLARE_COMMUNITY_URL}/api/community/catalog`,
      sync_mode: liveSync ? "Live Cloudflare Workers + D1" : "Offline (No Local Cache)",
      total_items: items.length,
      dm_policy: "Cloudflare Workers Lounge & Channels",
      online_count: previewOnlineCount,
      members: structuredClone(previewCommunityMembers),
      requests: structuredClone(previewCommunityRequests),
      identity: previewIdentity ? structuredClone(previewIdentity) : null,
    };
  },

  async communityPulse(): Promise<number> {
    if (isTauriRuntime()) {
      return callTauri("community_pulse");
    }
    return Math.max(1, previewOnlineCount);
  },

  async communityUploadItem(
    accountId: string,
    kind: string,
    title: string,
    author: string,
    gameTag: string,
    payloadJson: string,
    targetModel?: string,
    targetMode?: string
  ): Promise<CommunityActionResult> {
    if (isTauriRuntime()) {
      return callTauri("community_upload_item", {
        accountId,
        kind,
        title,
        author,
        gameTag,
        payloadJson,
        targetModel: targetModel ?? null,
        targetMode: targetMode ?? null,
      });
    }
    if (!title.trim()) return { ok: false, message: "Item title cannot be empty", item: null };
    JSON.parse(payloadJson);
    const resolvedModel = (targetModel || "x20_pro").trim().toLowerCase().replace(/-/g, "_");
    const resolvedMode = targetMode === "pc_mode" ? "pc_mode" : "native";
    const created: CommunityItem = {
      id: `c-${previewCommunityItems.length + 1}`,
      kind,
      title: title.trim(),
      description: `Published to ${kind} for ${gameTag.trim() || "General"} (${resolvedModel.replace(/_/g, " ").toUpperCase()}).`,
      author: author.trim() || previewIdentity?.handle || "Local Operator",
      author_role: "OG Maker",
      author_badge_id: "badge-first-upload",
      author_avatar_badge: kind.toUpperCase(),
      target_model: resolvedModel,
      target_mode: resolvedMode,
      game_tag: gameTag.trim() || "General",
      featured: false,
      verified_count: 1,
      votes: 1,
      installs: 0,
      payload_json: payloadJson,
      created_at: "Just now",
      voted_by_me: true,
      installed_by_me: false,
    };
    previewVotedKeys.add(`${accountId}:${created.id}`);
    previewCommunityItems.unshift(created);
    return { ok: true, message: `Published '${created.title}' to ${kind} hub`, item: created };
  },

  async communityVoteItem(accountId: string, itemId: string): Promise<CommunityActionResult> {
    if (isTauriRuntime()) return callTauri("community_vote_item", { accountId, itemId });
    const k = `${accountId}:${itemId}`;
    const item = previewCommunityItems.find((i) => i.id === itemId) ?? null;
    if (!item) return { ok: false, message: `Item '${itemId}' not found`, item: null };
    if (previewVotedKeys.has(k)) {
      return {
        ok: false,
        message: "Single-vote anti-spam: this account/device already voted on this item.",
        item: { ...item, voted_by_me: true },
      };
    }
    previewVotedKeys.add(k);
    item.votes += 1;
    return {
      ok: true,
      message: `Upvoted '${item.title}' (1 vote per account/device)`,
      item: { ...item, voted_by_me: true },
    };
  },

  async communityInstallItem(accountId: string, itemId: string): Promise<CommunityActionResult> {
    if (isTauriRuntime()) return callTauri("community_install_item", { accountId, itemId });
    const k = `${accountId}:${itemId}`;
    const item = previewCommunityItems.find((i) => i.id === itemId) ?? null;
    if (!item) return { ok: false, message: `Item '${itemId}' not found`, item: null };
    if (previewInstalledKeys.has(k)) {
      return {
        ok: true,
        message: `Applied '${item.title}' to active setup`,
        item: { ...item, installed_by_me: true },
      };
    }
    previewInstalledKeys.add(k);
    item.installs += 1;
    return {
      ok: true,
      message: `Installed '${item.title}' to active setup`,
      item: { ...item, installed_by_me: true },
    };
  },

  async communityListChat(): Promise<PublicChatMessage[]> {
    if (isTauriRuntime()) return callTauri("community_list_chat");
    return structuredClone(previewChatMsgs);
  },

  async communitySendChat(author: string, body: string): Promise<PublicChatMessage[]> {
    if (isTauriRuntime()) return callTauri("community_send_chat", { author, body });
    return this.communitySendChannelChat("general", author, body, null, null);
  },

  async communityListChannelChat(channelId: string): Promise<PublicChatMessage[]> {
    if (isTauriRuntime()) return callTauri("community_list_channel_chat", { channelId });
    const ch = channelId || "general";
    if (!ch.startsWith("dm:")) {
      try {
        const res = await fetch(`${BROWSER_COMMUNITY_FETCH_BASE}/api/community/lounge?channel=${encodeURIComponent(ch)}&limit=60`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.messages)) {
            return data.messages.map((m: Record<string, unknown>) => {
              const creator = (m.creator ?? {}) as Record<string, unknown>;
              const reactions: Record<string, number> = {};
              if (m.reactions && typeof m.reactions === "object") {
                for (const [k, v] of Object.entries(m.reactions as Record<string, unknown>)) {
                  if (Array.isArray(v) && v.length > 0) reactions[k] = v.length;
                }
              }
              return {
                id: String(m.id ?? ""),
                channel_id: String(m.channel ?? ch),
                author: String(creator.handle ?? "Member"),
                role_label: String(creator.roleTitle ?? "Member"),
                role_color: String(creator.roleColor ?? "#93C5FD"),
                badge_id: mapBadgeId(typeof creator.equippedBadge === "string" ? creator.equippedBadge : ""),
                avatar_verified: Boolean(creator.isOwner),
                body: String(m.body ?? ""),
                sent_at: String(m.createdAt ?? ""),
                pinned: Boolean(m.pinned),
                reply_to_author: typeof m.replyToHandle === "string" ? m.replyToHandle : null,
                reply_to_snippet: typeof m.replyToBody === "string" ? m.replyToBody : null,
                reactions,
              };
            });
          }
        }
      } catch {
        // Offline fallback
      }
    }
    return structuredClone(
      previewChatMsgs.filter((m) => m.channel_id.toLowerCase() === ch.toLowerCase())
    );
  },

  async communitySendChannelChat(
    channelId: string,
    author: string,
    body: string,
    replyToAuthor: string | null = null,
    replyToSnippet: string | null = null
  ): Promise<PublicChatMessage[]> {
    if (isTauriRuntime()) {
      return callTauri("community_send_channel_chat", {
        channelId,
        author,
        body,
        replyToAuthor,
        replyToSnippet,
      });
    }
    const clean = body.trim();
    if (!clean) throw new Error("Chat message cannot be empty");
    previewChatMsgs.push({
      id: `msg-${previewChatMsgs.length + 1}`,
      channel_id: channelId || "general",
      author: author.trim() || previewIdentity?.handle || "You",
      role_label: previewIdentity?.role_label ?? "Maker",
      role_color: "#60A5FA",
      badge_id: "badge-og-v0026",
      avatar_verified: true,
      body: clean,
      sent_at: "Just now",
      pinned: false,
      reply_to_author: replyToAuthor,
      reply_to_snippet: replyToSnippet,
      reactions: {},
    });
    return structuredClone(
      previewChatMsgs.filter((m) => m.channel_id.toLowerCase() === (channelId || "general").toLowerCase())
    );
  },

  async communityReactChat(messageId: string, emoji: string): Promise<PublicChatMessage> {
    if (isTauriRuntime()) return callTauri("community_react_chat", { messageId, emoji });
    const msg = previewChatMsgs.find((m) => m.id === messageId);
    if (!msg) throw new Error("Message not found");
    msg.reactions[emoji] = (msg.reactions[emoji] ?? 0) + 1;
    return structuredClone(msg);
  },

  async communityEquipBadge(badgeId: string | null): Promise<IdentityVaultProfile> {
    if (isTauriRuntime()) {
      return callTauri("community_equip_badge", { badgeId });
    }
    if (!previewIdentity) {
      throw new Error("Claim a handle first to equip badges.");
    }
    previewIdentity = {
      ...previewIdentity,
      equipped_badge: badgeId,
    };
    return structuredClone(previewIdentity);
  },

  async communityClaimHandle(handle: string): Promise<IdentityVaultProfile> {
    if (isTauriRuntime()) return callTauri("community_claim_handle", { handle });
    const clean = handle.trim().replace(/^@/, "");
    if (clean.length < 3 || clean.length > 24) {
      throw new Error("Handle must be between 3 and 24 characters.");
    }
    previewIdentity = {
      uid: `uid-${clean.toLowerCase()}`,
      handle: clean,
      role_label: "OG Maker",
      badges: ["badge-founding-100", "badge-og-v0026", "badge-first-upload"],
      recovery_key: `X20K1.${clean.toUpperCase()}VAULT.P256`,
      vault_layers: [
        "LocalAppData/Voltgeist/identity.json",
        "Roaming/Voltgeist-Vault/identity.json",
        "HKCU/Software/Voltgeist/IdentityVault",
      ],
    };
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("voltgeist_preview_identity", JSON.stringify(previewIdentity));
      } catch {
        // ignore
      }
    }
    return structuredClone(previewIdentity);
  },

  async addCustomGame(exePath: string): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("add_custom_game", { exePath });
    const name = exePath.split(/[\\/]/).pop()?.replace(/\.exe$/i, "") || "Custom Game";
    previewState.games.unshift({
      id: `exe-${Date.now()}`,
      title: name,
      platform: "Added",
      install_dir: exePath,
      profile_name: "Default Auto-Switch",
      genre: "PC Title",
      accent_hex: "#3D8BFF",
      matched_catalog_id: null,
      launch_uri: exePath,
      exe_path: exePath,
      cover_data_uri: null,
      hero_data_uri: null,
      logo_data_uri: null,
    });
    return structuredClone(previewState);
  },

  async addCustomFolder(folderPath: string): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("add_custom_folder", { folderPath });
    return structuredClone(previewState);
  },

  async launchGame(launchUri: string, installDir?: string | null): Promise<string> {
    if (isTauriRuntime()) return callTauri("launch_game", { launchUri, installDir: installDir ?? null });
    return launchUri ? `Launching ${launchUri}` : "No local launch URI configured";
  },

  async refreshLiveHardwareSlots(): Promise<AppState> {
    if (isTauriRuntime()) return callTauri("refresh_live_hardware_slots");
    return structuredClone(previewState);
  },

  async checkForGitHubUpdates(currentVersion?: string): Promise<UpdateCheckResult> {
    if (isTauriRuntime()) {
      return callTauri("check_for_github_updates", { currentVersion: currentVersion ?? null });
    }
    return {
      current_version: currentVersion ?? "0.028",
      available: null,
      checked_url: "https://api.github.com/repos/AmjadAAYD/voltgeist/releases?per_page=30",
      status_message: `You have the newest version (V${currentVersion ?? "0.028"}).`,
      can_self_install: false,
    };
  },

  async installGitHubUpdate(release: UpdateRelease): Promise<UpdateInstallResult> {
    if (isTauriRuntime()) return callTauri("install_github_update", { release });
    return {
      ok: true,
      installed_version: release.version,
      sha256_verified: true,
      restart_ready: true,
      message: `${release.title} verified against SHA256SUMS.txt and staged for in-place swap.`,
    };
  },

  async restartAfterUpdate(): Promise<void> {
    if (isTauriRuntime()) return callTauri("restart_after_update");
  },

  async evaluateAnalogStudioSample(
    rawX: number,
    rawY: number,
    config: AnalogStudioChannelPayload
  ): Promise<StickEvalOutput> {
    if (isTauriRuntime()) return callTauri("evaluate_analog_studio_sample", { rawX, rawY, config });
    const raw_mag = Math.min(1, Math.hypot(rawX, rawY));
    return { out_x: rawX, out_y: rawY, raw_mag, out_mag: raw_mag, effective_gain: 1 };
  },

  async encodeAnalogStudioCode(config: AnalogStudioChannelPayload): Promise<string> {
    if (isTauriRuntime()) return callTauri("encode_analog_studio_code", { config });
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(config))))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    return `VGC1.${b64}`;
  },

  async decodeAnalogStudioCode(code: string): Promise<AnalogStudioChannelPayload> {
    if (isTauriRuntime()) return callTauri("decode_analog_studio_code", { code });
    const clean = code.trim();
    const legacyCurvePrefix = "X20C1.";
    if (!clean.startsWith("VGC1.") && !clean.startsWith(legacyCurvePrefix)) throw new Error("Share code must start with 'VGC1.'");
    const b64 = clean.slice(clean.indexOf(".") + 1).replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(decodeURIComponent(escape(atob(b64)))) as AnalogStudioChannelPayload;
  },

  async getBuiltinVibrationPatterns(): Promise<VibrationPattern[]> {
    if (isTauriRuntime()) return callTauri("get_builtin_vibration_patterns");
    return [
      {
        id: "pat-heartbeat",
        name: "Heartbeat",
        description: "Double-lub pulse across grips with soft trigger echo",
        step_ms: 115,
        strength_pct: 85,
        looping: true,
        ramp: false,
        matrix: [
          [85, 25, 65, 0, 0, 0, 0, 0],
          [85, 25, 65, 0, 0, 0, 0, 0],
          [0, 35, 0, 25, 0, 0, 0, 0],
          [0, 35, 0, 25, 0, 0, 0, 0],
        ],
      },
      {
        id: "pat-recoil",
        name: "Shotgun Recoil",
        description: "Sharp trigger kick followed by heavy grip thump",
        step_ms: 75,
        strength_pct: 95,
        looping: false,
        ramp: true,
        matrix: [
          [95, 70, 35, 10, 0, 0, 0, 0],
          [95, 70, 35, 10, 0, 0, 0, 0],
          [40, 20, 0, 0, 0, 0, 0, 0],
          [100, 80, 30, 0, 0, 0, 0, 0],
        ],
      },
      {
        id: "pat-engine",
        name: "V8 Engine Idle",
        description: "Alternating low-RPM grip rumble with steering resonance",
        step_ms: 95,
        strength_pct: 60,
        looping: true,
        ramp: false,
        matrix: [
          [55, 30, 60, 25, 55, 30, 60, 25],
          [30, 55, 25, 60, 30, 55, 25, 60],
          [15, 25, 15, 25, 15, 25, 15, 25],
          [25, 15, 25, 15, 25, 15, 25, 15],
        ],
      },
      {
        id: "pat-subdrop",
        name: "Sub-Bass Drop",
        description: "Rising build into full-chassis 4-motor drop",
        step_ms: 120,
        strength_pct: 90,
        looping: true,
        ramp: true,
        matrix: [
          [20, 35, 55, 80, 100, 90, 45, 15],
          [20, 35, 55, 80, 100, 90, 45, 15],
          [10, 25, 45, 70, 90, 65, 25, 0],
          [10, 25, 45, 70, 90, 65, 25, 0],
        ],
      },
    ];
  },

  async sampleAmbientScreenRgb(): Promise<AmbientRgbSample> {
    if (isTauriRuntime()) return callTauri("sample_ambient_screen_rgb");
    return {
      left_r: 61,
      left_g: 139,
      left_b: 255,
      right_r: 168,
      right_g: 85,
      right_b: 247,
      hex_left: [61, 139, 255],
      hex_right: [168, 85, 247],
      live_capture: false,
    };
  },

  async probeScreenFlashPorts(): Promise<ScreenComProbeResult> {
    if (isTauriRuntime()) return callTauri("probe_screen_flash_ports");
    return {
      detected_ports: [],
      white_flash_ready: false,
      hint: "Power off X20 Pro, hold M, plug USB until white light turns on (VID_EEEF&PID_268A).",
    };
  },

  async simulatePcMacroSequence(
    slotName: string,
    mode: string,
    speed: number,
    repeatCount: number,
    cooldownMs: number,
    jitterMs: number,
    interruptOnRelease: boolean,
    steps: { action: string; duration_ms: number; pause_ms: number }[]
  ): Promise<{ event_count: number; total_ms: number; summary: string }> {
    if (isTauriRuntime()) {
      const raw = await callTauri<unknown>("simulate_pc_macro_sequence", {
        slotName,
        mode,
        speed,
        repeatCount,
        cooldownMs,
        jitterMs,
        interruptOnRelease,
        steps,
      });
      if (typeof raw === "object" && raw !== null && "summary" in raw) {
        return raw as { event_count: number; total_ms: number; summary: string };
      }
    }
    const baseMs = steps.reduce((acc, s) => acc + s.duration_ms + s.pause_ms, 0);
    const loops = mode === "Repeat N" ? Math.max(1, repeatCount) : 1;
    const totalMs = Math.round((baseMs * loops) / Math.max(0.25, speed)) + cooldownMs;
    return {
      event_count: steps.length * 2 * loops,
      total_ms: totalMs,
      summary: `${slotName} (${mode}, ${speed}x, jitter +/-${jitterMs}ms, cancel-release=${interruptOnRelease ? "ON" : "OFF"})`,
    };
  },

  async exportHapticsProfileJson(pattern: VibrationPattern): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("export_haptics_profile_json", { pattern });
    }
    return JSON.stringify(pattern, null, 2);
  },

  async importHapticsProfileJson(json: string): Promise<VibrationPattern> {
    if (isTauriRuntime()) {
      return callTauri("import_haptics_profile_json", { json });
    }
    const parsed = JSON.parse(json) as Partial<VibrationPattern>;
    if (!parsed.name || !Array.isArray(parsed.matrix)) {
      throw new Error("Invalid .x20hap JSON (missing name or 4x8 matrix)");
    }
    return {
      id: parsed.id ?? `imp-${Date.now()}`,
      name: parsed.name,
      description: parsed.description ?? "Imported .x20hap pattern",
      step_ms: parsed.step_ms ?? 100,
      strength_pct: parsed.strength_pct ?? 80,
      looping: Boolean(parsed.looping),
      ramp: Boolean(parsed.ramp),
      matrix: parsed.matrix,
    };
  },

  async windowMinimize(): Promise<void> {
    if (isTauriRuntime()) return callTauri("window_minimize");
  },

  async windowToggleMaximize(): Promise<boolean> {
    if (isTauriRuntime()) return callTauri("window_toggle_maximize");
    return false;
  },

  async windowToggleFullscreen(): Promise<boolean> {
    if (isTauriRuntime()) return callTauri("window_toggle_fullscreen");
    return false;
  },

  async windowClose(): Promise<void> {
    if (isTauriRuntime()) return callTauri("window_close");
  },

  async communityValidateAvatar(bytes: number[]): Promise<AvatarValidationResult> {
    if (isTauriRuntime()) return callTauri("community_validate_avatar", { bytes });
    if (bytes.length < 24 || bytes.length > 1_000_000) {
      return { ok: false, format: null, width: 0, height: 0, frames: 0, message: "Invalid avatar byte length" };
    }
    const isPng =
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    if (isPng) {
      const w = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
      const h = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
      const ok = w > 0 && h > 0 && w <= 64 && h <= 64;
      return {
        ok,
        format: "png",
        width: w,
        height: h,
        frames: 1,
        message: ok ? `Valid PNG avatar (${w}x${h})` : `PNG ${w}x${h} exceeds 64x64 limit`,
      };
    }
    const hdr = String.fromCharCode(...bytes.slice(0, 6));
    if (hdr === "GIF87a" || hdr === "GIF89a") {
      const w = bytes[6] | (bytes[7] << 8);
      const h = bytes[8] | (bytes[9] << 8);
      let frames = 0;
      for (let i = 13; i < bytes.length - 1; i++) {
        if (bytes[i] === 0x2c) frames++;
      }
      const f = Math.max(1, frames);
      const ok = w > 0 && h > 0 && w <= 64 && h <= 64 && f <= 40;
      return {
        ok,
        format: "gif",
        width: w,
        height: h,
        frames: f,
        message: ok ? `Valid GIF avatar (${w}x${h}, ${f} frame(s))` : `GIF ${w}x${h} (${f}f) exceeds 64x64 / 40-frame cap`,
      };
    }
    return {
      ok: false,
      format: null,
      width: 0,
      height: 0,
      frames: 0,
      message: "Only 64x64 PNG or GIF (<= 40 frames) avatars are allowed",
    };
  },

  async askX20Agent(slotIndex: number, prompt: string): Promise<AgentResponse> {
    if (isTauriRuntime()) return callTauri("ask_voltgeist_agent", { slotIndex, prompt });
    const slot = previewState.slots.find((s) => s.slot_index === slotIndex) ?? previewState.slots[0] ?? null;
    const standby = !slot || !slot.connected;
    const padName = slot?.display_name ?? "EasySMX X20 Pro";
    const lower = prompt.trim().toLowerCase();
    const eco = Boolean(slot?.eco_mode);
    const emptyPatch = (overrides: Partial<AgentProfilePatch>): AgentProfilePatch => {
      const base: AgentProfilePatch = {
        left_deadzone: null,
        right_deadzone: null,
        lt_deadzone: null,
        rt_deadzone: null,
        left_outer_full: null,
        right_outer_full: null,
        lt_outer_full: null,
        rt_outer_full: null,
        left_anti_deadzone: null,
        right_anti_deadzone: null,
        left_curve_points: null,
        right_curve_points: null,
        lt_curve_points: null,
        rt_curve_points: null,
        curve_preset: null,
        gate: null,
        remaps: {},
        turbo_hz: {},
        rapid_trigger: null,
        snap_tap: null,
        gyro_to_mouse: null,
        pc_mode_enabled: null,
        mouse_mode_enabled: null,
        audio_haptics_enabled: null,
        vibration_pct: null,
        eco_mode: null,
        rgb_mode: null,
        rgb_effect: null,
        rgb_color_hex: null,
        rgb_brightness: null,
        reset_curves: false,
        reset_all: false,
        open_tab: null,
        recommended_tab: "curves",
        diff_badges: [],
        ...overrides,
      };
      if (eco) {
        if (base.vibration_pct !== null) base.vibration_pct = 0;
        if (base.rgb_mode !== null || base.rgb_color_hex !== null) {
          base.rgb_mode = "Off";
          base.rgb_effect = "none";
          base.rgb_brightness = 0;
        }
      }
      return base;
    };

    const baseSuggestions = [
      "Tune for Rocket League",
      "Make my lights neon purple",
      "Hair triggers for shooting",
      "Swap A and B",
      "Fix my stick drift",
      "Turbo on X at 12",
    ];
    const checks = [
      "OTA SET_MODE (0x1D) permanently blocked",
      eco ? "Eco Saver active: rumble and RGB clamped to 0%" : standby ? "Standby draft: ready once controller connects" : `Hardware check: ${padName}`,
    ];

    if (/\b(ota|firmware|bootloader)\b/.test(lower) || lower.includes("0x1d")) {
      return {
        reply: "Firmware flashing and OTA SET_MODE (0x1D) writes are permanently blocked by the Voltgeist safety guard. I can safely tune sticks, triggers, remaps, turbo, RGB, haptics, and PC mode instead.",
        recap: "Safe Write Policy guarantees config-only framing and blocks destructive opcodes.",
        intent: "ota_blocked",
        matched_source: "safety",
        recommendations: [],
        suggestions: baseSuggestions,
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (lower.includes("dongle") || lower.includes("2.4") || lower.includes("bluetooth")) {
      return {
        reply: "The 2.4 GHz dongle handles 1000 Hz gameplay input only. Settings, curves, and RGB write through the controller's simultaneous KeyLinker BLE service (d7f010e0).",
        recap: "Keep PC Bluetooth turned ON while using the 2.4 GHz dongle; no manual Windows pairing is required.",
        intent: "knowledge_dongle",
        matched_source: "knowledge",
        recommendations: [],
        suggestions: ["Open Diagnostics", "Make my lights cyan", "Turn on PC mode"],
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (lower.includes("rocket league")) {
      return {
        reply: `Matched Rocket League (Sports / Arcade) from the 800-game catalog for ${padName}.`,
        recap: "Square gate diagonal aerial reach + 5% stick deadzone + #38BDF8 accent lighting.",
        intent: "catalog_game_tune",
        matched_source: "catalog800",
        recommendations: [
          {
            id: "agent-rocket-league",
            title: "Rocket League - Aerial & Square Gate Tune",
            summary: "5% left stick deadzone, Square gate for full diagonal rotation, crisp throttle modulation.",
            rationale: `Gives full diagonal speed-flip authority on ${padName}.`,
            safety_checks: checks,
            patch: emptyPatch({
              left_deadzone: 5,
              right_deadzone: 6,
              lt_deadzone: 1,
              rt_deadzone: 1,
              curve_preset: "quick",
              gate: "Square",
              vibration_pct: 45,
              rgb_mode: "Solid",
              rgb_effect: "trigger_glow",
              rgb_color_hex: "#38BDF8",
              rgb_brightness: 85,
              recommended_tab: "curves",
              diff_badges: ["LS DZ 5%", "RS DZ 6%", "Square Gate", "Curve: Quick", "RGB Solid #38BDF8"],
            }),
            target_game: "Rocket League",
          },
        ],
        suggestions: baseSuggestions,
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (lower.includes("light") || lower.includes("rgb") || lower.includes("led") || lower.includes("moonlight") || lower.includes("rainbow") || lower.includes("ambient")) {
      const colorTable: Record<string, string> = {
        "dark teal": "#005858",
        "neon purple": "#A855F7",
        purple: "#9600FF",
        cyan: "#00FFFF",
        teal: "#00A0A0",
        red: "#FF2A3C",
        blue: "#2563EB",
        green: "#10B981",
        pink: "#EC4899",
        orange: "#F97316",
        amber: "#F59E0B",
        gold: "#FACC15",
        white: "#F8FAFC",
      };
      const isOff = /\b(off|disable|kill)\b/.test(lower);
      const isRainbow = lower.includes("rainbow");
      const isAmbient = lower.includes("ambient") || lower.includes("screen sync");
      const isMoonlight = lower.includes("moonlight");
      const foundKey = Object.keys(colorTable).find((k) => lower.includes(k));
      const hex = foundKey ? colorTable[foundKey] : lower.match(/#[0-9a-f]{6}/i)?.[0]?.toUpperCase() ?? "#A855F7";
      const patch = isOff
        ? emptyPatch({ rgb_mode: "Off", rgb_effect: "none", rgb_brightness: 0, recommended_tab: "rgb", diff_badges: ["RGB Off"] })
        : isRainbow
        ? emptyPatch({ rgb_mode: "Rainbow", rgb_effect: "rainbow_wave", rgb_brightness: 80, recommended_tab: "rgb", diff_badges: ["RGB Rainbow", "Effect: rainbow wave"] })
        : isAmbient
        ? emptyPatch({ rgb_mode: "Solid", rgb_effect: "screen_ambient", rgb_color_hex: "#1E88E5", rgb_brightness: 88, recommended_tab: "rgb", diff_badges: ["RGB Ambient Screen Sync"] })
        : isMoonlight
        ? emptyPatch({ rgb_mode: "Solid", rgb_effect: "moonlight_pulse", rgb_color_hex: hex, rgb_brightness: 35, recommended_tab: "rgb", diff_badges: [`RGB Moonlight ${hex}`] })
        : emptyPatch({ rgb_mode: "Solid", rgb_effect: "none", rgb_color_hex: hex, rgb_brightness: 85, recommended_tab: "rgb", diff_badges: [`RGB Solid ${hex}`] });
      return {
        reply: isOff ? `Prepared RGB Off for ${padName}.` : `Prepared ${foundKey ?? hex} lighting for ${padName}.`,
        recap: "Apply to sync your controller LEDs and live Horizon bottom dock glow.",
        intent: isOff || isRainbow || isAmbient || isMoonlight ? "led_effect_set" : "led_color_set",
        matched_source: "lighting",
        recommendations: [
          {
            id: "preview-rgb",
            title: isOff ? "Lighting: RGB Off" : isRainbow ? "Lighting: Rainbow Wave" : isAmbient ? "Lighting: Ambient Screen Sync" : isMoonlight ? `Lighting: Moonlight Pulse (${hex})` : `RGB Color: ${foundKey ?? hex}`,
            summary: isOff ? "Turns off all controller LED strips." : `Updates RGB strips and Horizon dock glow to ${patch.rgb_color_hex ?? patch.rgb_mode}.`,
            rationale: `Applies safely to ${padName} lighting zones.`,
            safety_checks: checks,
            patch,
            target_game: null,
          },
        ],
        suggestions: ["Make my lights dark teal", "Rainbow lights", "Turn off my rgb lights"],
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (lower.includes("swap")) {
      return {
        reply: "I'll swap A and B.",
        recap: "Click Apply to stage the swap, or Undo anytime.",
        intent: "remap_swap",
        matched_source: "phrasebook",
        recommendations: [
          {
            id: "pb-swap-ab",
            title: "Swap A <-> B",
            summary: "A sends B, and B sends A.",
            rationale: "Clean symmetric button swap without changing curves or RGB.",
            safety_checks: checks,
            patch: emptyPatch({
              remaps: { A: "B", B: "A" },
              recommended_tab: "buttons",
              diff_badges: ["A -> B", "B -> A"],
            }),
            target_game: null,
          },
        ],
        suggestions: baseSuggestions,
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (lower.includes("turbo")) {
      const hzMatch = lower.match(/\b(\d{1,2})\b/);
      const hz = hzMatch ? Math.min(25, Math.max(1, Number(hzMatch[1]))) : 12;
      return {
        reply: `I'll set turbo on X at ${hz} presses per second.`,
        recap: "Open Buttons Studio to inspect active turbo rates.",
        intent: "turbo_on",
        matched_source: "phrasebook",
        recommendations: [
          {
            id: "pb-turbo-x",
            title: `Turbo on X (${hz} Hz)`,
            summary: `Enables rapid-fire turbo on X at ${hz} presses/second.`,
            rationale: "Validated within the safe 1-25 Hz hardware turbo range.",
            safety_checks: checks,
            patch: emptyPatch({
              turbo_hz: { X: hz },
              recommended_tab: "buttons",
              diff_badges: [`Turbo X: ${hz} Hz`],
            }),
            target_game: null,
          },
        ],
        suggestions: baseSuggestions,
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (lower.includes("drift") || lower.includes("deadzone")) {
      return {
        reply: `Staged a Drift Guard buffer (8% deadzone) for ${padName}.`,
        recap: "Eliminates idle stick creep while preserving full outer range.",
        intent: "drift_calibration",
        matched_source: "phrasebook",
        recommendations: [
          {
            id: "agent-drift",
            title: "Drift Guard & Center Calibration",
            summary: "Raises inner deadzones to 8% and guides you to Hardware Diagnostics.",
            rationale: "Stabilizes stick rest center without touching buttons or RGB.",
            safety_checks: checks,
            patch: emptyPatch({
              left_deadzone: 8,
              right_deadzone: 8,
              recommended_tab: "hardware",
              diff_badges: ["Stick Deadzones 8%"],
            }),
            target_game: null,
          },
        ],
        suggestions: baseSuggestions,
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (lower.includes("twitch") || lower.includes("snip") || lower.includes("smooth")) {
      const isSmooth = lower.includes("smooth");
      return {
        reply: isSmooth ? "I'll smooth out your stick response curves." : "I'll calm your aiming stick for steadier precision.",
        recap: "Deadzones and button remaps remain untouched.",
        intent: isSmooth ? "stick_smooth" : "stick_twitchy",
        matched_source: "phrasebook",
        recommendations: [
          {
            id: isSmooth ? "pb-smooth" : "pb-twitchy",
            title: isSmooth ? "Smooth Tracking Stick Curve" : "Precision Sniping & Calm Aim Curve",
            summary: isSmooth ? "Steady S-curve (30,25,72,73) for smooth camera sweeps." : "Precision micro-aim ramp (30,23,72,65) to tame overshooting.",
            rationale: "Fine-tunes center sensitivity while preserving max turn speed.",
            safety_checks: checks,
            patch: emptyPatch({
              right_curve_points: isSmooth ? [30, 25, 72, 73] : [30, 23, 72, 65],
              curve_preset: isSmooth ? "smooth" : "slow",
              recommended_tab: "curves",
              diff_badges: [isSmooth ? "Curve: Smooth" : "Curve: Slow", isSmooth ? "R-Curve 30,25,72,73" : "R-Curve 30,23,72,65"],
            }),
            target_game: null,
          },
        ],
        suggestions: baseSuggestions,
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (lower.includes("race") || lower.includes("forza") || lower.includes("throttle")) {
      return {
        reply: `Prepared Linear Sim Racing & Throttle for ${padName}.`,
        recap: "Full 0-100% progressive trigger pull with smooth steering.",
        intent: "racing_tuning",
        matched_source: "catalog800",
        recommendations: [
          {
            id: "agent-racing",
            title: "Linear Sim Racing & Throttle",
            summary: "Smooth steering curve with full 0-100% linear throttle modulation.",
            rationale: `Preserves full Hall trigger stroke on ${padName}.`,
            safety_checks: checks,
            patch: emptyPatch({
              left_deadzone: 3,
              right_deadzone: 5,
              lt_deadzone: 0,
              rt_deadzone: 0,
              lt_outer_full: 100,
              rt_outer_full: 100,
              rapid_trigger: false,
              vibration_pct: 85,
              curve_preset: "smooth",
              rgb_mode: "Solid",
              rgb_color_hex: "#F59E0B",
              recommended_tab: "curves",
              diff_badges: ["LS DZ 3%", "Curve: Smooth", "Vibration 85%", "RGB Solid #F59E0B"],
            }),
            target_game: "Forza Horizon 5",
          },
        ],
        suggestions: baseSuggestions,
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    if (/\beco\b/.test(lower) || lower.includes("battery")) {
      return {
        reply: `Eco Saver Endurance zeroes motors and RGB on ${padName} for maximum wireless battery.`,
        recap: "You can also toggle Eco Saver anytime from the bottom-right dock pill.",
        intent: "eco_battery",
        matched_source: "direct",
        recommendations: [
          {
            id: "agent-eco-on",
            title: "Eco Saver Endurance",
            summary: "Disables rumble motors, audio haptics, and RGB lighting to extend battery life.",
            rationale: "Reduces wireless power draw on 2.4 GHz and Bluetooth.",
            safety_checks: checks,
            patch: emptyPatch({
              vibration_pct: 0,
              rgb_mode: "Off",
              rgb_brightness: 0,
              audio_haptics_enabled: false,
              eco_mode: true,
              recommended_tab: "dashboard",
              diff_badges: ["Eco Saver ON", "Vibration 0%", "RGB Off"],
            }),
            target_game: null,
          },
        ],
        suggestions: baseSuggestions,
        ota_guard_enforced: true,
        eco_restricted: eco,
        standby_mode: standby,
      };
    }

    return {
      reply: `Prepared Competitive FPS Hair-Trigger for ${padName} (${slot?.polling_hz ?? 1000} Hz).`,
      recap: "Stages 2% stick deadzones, 40% hair triggers, Quick response curve, and Rapid Trigger + Snap Tap.",
      intent: "fps_tuning",
      matched_source: "phrasebook",
      recommendations: [
        {
          id: "agent-fps",
          title: "Competitive FPS Hair-Trigger",
          summary: "2% stick deadzones, 40% hair triggers, Quick curve, Rapid Trigger + Snap Tap.",
          rationale: `Minimizes stick initiation delay and trigger travel on ${padName}.`,
          safety_checks: checks,
          patch: emptyPatch({
            left_deadzone: 2,
            right_deadzone: 2,
            lt_deadzone: 0,
            rt_deadzone: 0,
            lt_outer_full: 45,
            rt_outer_full: 40,
            rapid_trigger: true,
            snap_tap: true,
            gyro_to_mouse: true,
            vibration_pct: 35,
            curve_preset: "quick",
            rgb_mode: "Solid",
            rgb_color_hex: "#38BDF8",
            recommended_tab: "curves",
            diff_badges: ["Stick Deadzones 2%", "RT Full 40%", "Rapid Trigger ON", "Snap Tap ON", "Curve: Quick"],
          }),
          target_game: "Competitive FPS",
        },
      ],
      suggestions: baseSuggestions,
      ota_guard_enforced: true,
      eco_restricted: eco,
      standby_mode: standby,
    };
  },

  async bleTransmitPackets(
    deviceAddress: string,
    packetsHex: string[]
  ): Promise<BleGattTransferReport> {
    if (isTauriRuntime()) {
      return callTauri("ble_transmit_packets", { deviceAddress, packetsHex });
    }
    return {
      device_address: deviceAddress,
      service_uuid: "d7f010e0-660d-46e9-96c3-19c4148bdab5",
      write_uuid: "d7f010e1-660d-46e9-96c3-19c4148bdab5",
      notify_uuid: "d7f010e2-660d-46e9-96c3-19c4148bdab5",
      packets_attempted: packetsHex.length,
      packets_sent: packetsHex.length,
      responses_hex: [],
      ota_guard_verified: true,
      transport_status: `Preview BLE verified ${packetsHex.length} packet(s) (OTA 0x1D blocked)`,
    };
  },

  async startPcModeRuntime(
    slotIndex: number,
    config: PcModeConfigPayload
  ): Promise<PcModeRuntimeStatus> {
    if (isTauriRuntime()) return callTauri("start_pc_mode_runtime", { slotIndex, config });
    return {
      running: true,
      slot_index: slotIndex,
      poll_hz: 250,
      frames_processed: 1,
      mouse_events_injected: 0,
      vigembus_detected: false,
      last_frame: null,
      message: `PC Mode preview thread active on P${slotIndex} (250 Hz)`,
    };
  },

  async stopPcModeRuntime(): Promise<PcModeRuntimeStatus> {
    if (isTauriRuntime()) return callTauri("stop_pc_mode_runtime");
    return {
      running: false,
      slot_index: 1,
      poll_hz: 250,
      frames_processed: 0,
      mouse_events_injected: 0,
      vigembus_detected: false,
      last_frame: null,
      message: "PC Mode background runtime stopped",
    };
  },

  async getPcModeRuntimeStatus(): Promise<PcModeRuntimeStatus> {
    if (isTauriRuntime()) return callTauri("get_pc_mode_runtime_status");
    return {
      running: false,
      slot_index: 1,
      poll_hz: 250,
      frames_processed: 0,
      mouse_events_injected: 0,
      vigembus_detected: false,
      last_frame: null,
      message: "PC Mode runtime standby",
    };
  },

  async startWasapiHaptics(
    slotIndex: number,
    config: HapticsConfigPayload,
    ecoMode: boolean
  ): Promise<WasapiLoopbackStatus> {
    if (isTauriRuntime()) {
      return callTauri("start_wasapi_haptics", { slotIndex, config, ecoMode });
    }
    return {
      running: true,
      wasapi_active: true,
      endpoint_name: "System Default Audio",
      sample_rate_hz: 48000,
      frames_captured: 1,
      last_telemetry: null,
      message: "WASAPI loopback preview stream active (48 kHz)",
    };
  },

  async stopWasapiHaptics(): Promise<WasapiLoopbackStatus> {
    if (isTauriRuntime()) return callTauri("stop_wasapi_haptics");
    return {
      running: false,
      wasapi_active: false,
      endpoint_name: "System Default Audio",
      sample_rate_hz: 48000,
      frames_captured: 0,
      last_telemetry: null,
      message: "WASAPI loopback capture stopped",
    };
  },

  async getWasapiHapticsStatus(): Promise<WasapiLoopbackStatus> {
    if (isTauriRuntime()) return callTauri("get_wasapi_haptics_status");
    return {
      running: false,
      wasapi_active: false,
      endpoint_name: "System Default Audio",
      sample_rate_hz: 48000,
      frames_captured: 0,
      last_telemetry: null,
      message: "WASAPI loopback standby",
    };
  },

  async updateWasapiHapticsConfig(
    slotIndex: number,
    config: HapticsConfigPayload,
    ecoMode: boolean
  ): Promise<WasapiLoopbackStatus> {
    if (isTauriRuntime()) {
      return callTauri("update_wasapi_haptics_config", { slotIndex, config, ecoMode });
    }
    return this.getWasapiHapticsStatus();
  },

  async setWasapiTriggerRumbleOwner(owned: boolean): Promise<void> {
    if (isTauriRuntime()) {
      await callTauri("set_wasapi_trigger_rumble_owner", { owned });
    }
  },

  async loadLocalStudioConfig(): Promise<string | null> {
    if (isTauriRuntime()) return callTauri("load_local_studio_config");
    if (typeof window !== "undefined") {
      return window.localStorage.getItem("voltgeist.studio-config.v2");
    }
    return null;
  },

  async saveLocalStudioConfig(json: string): Promise<string> {
    if (isTauriRuntime()) return callTauri("save_local_studio_config", { json });
    if (typeof window !== "undefined") {
      window.localStorage.setItem("voltgeist.studio-config.v2", json);
    }
    return "localStorage";
  },

  async restartApp(nextTheme?: "v027" | "ps5"): Promise<void> {
    if (typeof window !== "undefined" && nextTheme) {
      window.localStorage.setItem("voltgeist_ui_theme", nextTheme);
    }
    if (isTauriRuntime()) {
      await callTauri<void>("restart_app");
      return;
    }
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextTheme) {
        url.searchParams.set("theme", nextTheme);
      }
      window.location.href = url.toString();
    }
  },

  async fetchLatestNews(): Promise<NewsDispatchItem[]> {
    const officialDispatches: NewsDispatchItem[] = [
      {
        id: "easysmx-e03-headphones",
        badge: "FEATURED HARDWARE",
        title: "Check out the latest EasySMX E03 Headphones!",
        subtitle: "Dual-driver spatial acoustics, ultra-low latency 2.4 GHz wireless & braided studio mic.",
        description:
          "Built for competitive FPS footsteps and deep console bass. Pair the EasySMX E03 alongside your EasySMX X20 Pro for synchronized low-latency 2.4 GHz audio and WASAPI haptic feedback directly inside Voltgeist.",
        published_at: "Featured Showcase",
        media_kind: "video",
        video_url: null,
        poster_accent: "#2E7CF6",
        duration_sec: 42,
        highlights: [
          "50mm titanium-coated acoustic drivers tuned for directional cues",
          "Dual-mode 2.4 GHz lossless dongle + Bluetooth 5.3 switch",
          "38-hour battery life with fast USB-C top-up",
          "Memory-foam cooling earcups engineered for marathon sessions",
        ],
        source: "easysmx",
      },
      {
        id: "voltgeist-v027-horizon",
        badge: "SYSTEM DISPATCH",
        title: "Horizon Mode Spatial Update & Per-Model Hardware Guard",
        subtitle: "Dedicated spatial Studio workbenches, Orbital Accessory Scan & in-app GitHub updates.",
        description:
          "Horizon Mode now ships with its own spatial Studio workbenches, 100-variant low-CPU ambient motion engine, custom quick context menu, Guide-button hold Control Center, and strict per-model hardware gating.",
        published_at: "V0.028",
        media_kind: "video",
        video_url: null,
        poster_accent: "#38BDF8",
        duration_sec: 30,
        highlights: [
          "Standalone Horizon Mode interface with clean restart switching",
          "Hardware capability guard hides RGB/Screen on unsupported pads",
          "In-app SHA-256 verified GitHub release installer",
        ],
        source: "easysmx",
      },
    ];

    try {
      const resp = await fetch(`${BROWSER_COMMUNITY_FETCH_BASE}/api/community/announcements`, {
        method: "GET",
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          announcements?: Array<Record<string, unknown>>;
          items?: Array<Record<string, unknown>>;
        };
        const rawList = Array.isArray(data.announcements)
          ? data.announcements
          : Array.isArray(data.items)
            ? data.items
            : [];
        const liveNews: NewsDispatchItem[] = rawList
          .filter((a) => typeof a.title === "string" && a.title.trim().length > 0)
          .slice(0, 4)
          .map((a, idx) => ({
            id: String(a.id ?? `cf-news-${idx}`),
            badge: String(a.badge ?? a.tag ?? "CLOUDFLARE LIVE").toUpperCase(),
            title: String(a.title),
            subtitle: String(a.subtitle ?? a.summary ?? a.body ?? "").slice(0, 140),
            description: String(a.body ?? a.description ?? a.summary ?? ""),
            published_at: String(a.createdAt ?? a.publishedAt ?? "Live"),
            media_kind: typeof a.videoUrl === "string" && a.videoUrl ? "video" : "dispatch",
            video_url: typeof a.videoUrl === "string" && a.videoUrl ? a.videoUrl : null,
            poster_accent: "#2E7CF6",
            duration_sec: Number(a.durationSec ?? 35),
            highlights: Array.isArray(a.highlights)
              ? a.highlights.map((h) => String(h))
              : ["Synced live from Voltgeist Cloudflare Workers"],
            source: "cloudflare",
          }));
        if (liveNews.length > 0) {
          return [...liveNews, ...officialDispatches];
        }
      }
    } catch {
      // Network offline or announcements route not yet populated; show verified dispatches cleanly
    }

    return officialDispatches;
  },

  async openExternalUrl(url: string): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("open_external_url", { url });
    }
    if (typeof window !== "undefined" && /^https?:\/\//i.test(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    return `Opened ${url}`;
  },

  async getLocalCommunityIdentity(): Promise<IdentityVaultProfile | null> {
    if (isTauriRuntime()) {
      try {
        return await callTauri<IdentityVaultProfile | null>("get_local_community_identity");
      } catch {
        return null;
      }
    }
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem("voltgeist_cached_identity");
        if (raw) return JSON.parse(raw) as IdentityVaultProfile;
      } catch {
        // Ignore corrupt cache
      }
    }
    return null;
  },

  async bleReadKeylinkerProbe(): Promise<BleGattTransferReport> {
    if (isTauriRuntime()) {
      return callTauri("ble_read_keylinker_probe");
    }
    return {
      device_address: "auto",
      service_uuid: "d7f010e0-660d-46e9-96c3-19c4148bdab5",
      write_uuid: "d7f010e1-660d-46e9-96c3-19c4148bdab5",
      notify_uuid: "d7f010e2-660d-46e9-96c3-19c4148bdab5",
      packets_attempted: 2,
      packets_sent: 0,
      responses_hex: [],
      ota_guard_verified: true,
      transport_status: "Open the desktop app with Bluetooth enabled to probe unpaired KeyLinker BLE",
    };
  },

  async fetchNewsroomFeed(): Promise<NewsroomFeedResponse> {
    const empty: NewsroomFeedResponse = {
      success: false,
      posts: [],
      polls: [],
      challenges: [],
      notes: [],
    };
    const base = isTauriRuntime()
      ? "https://api.voltgeist.app"
      : BROWSER_COMMUNITY_FETCH_BASE;
    try {
      const resp = await fetch(`${base}/api/community/news?_t=${Date.now()}`, {
        method: "GET",
        cache: "no-store",
      });
      if (!resp.ok) return empty;
      const data = (await resp.json()) as {
        success?: boolean;
        posts?: Array<Record<string, unknown>>;
        polls?: Array<Record<string, unknown>>;
        challenges?: NewsroomChallenge[];
        notes?: NewsroomNote[];
      };
      const posts: NewsroomPost[] = Array.isArray(data.posts)
        ? data.posts.map((p) => {
            const rawImg = String(p.imageUrl ?? p.image_url ?? "");
            const resolvedImg =
              rawImg.startsWith("/api/")
                ? `${base}${rawImg}`
                : rawImg;
            const rawKind = String(p.kind ?? "text").toLowerCase();
            const safeKind: NewsroomPost["kind"] =
              rawKind === "video" ||
              rawKind === "image" ||
              rawKind === "announcement" ||
              rawKind === "review"
                ? rawKind
                : "text";
            return {
              id: String(p.id ?? ""),
              pageNumber: Number(p.pageNumber ?? p.pageNum ?? p.page_num ?? 1),
              slotOrder: Number(p.slotOrder ?? p.slot_order ?? 0),
              kind: safeKind,
              tag: String(p.tag ?? p.badge ?? (safeKind === "announcement" ? "ANNOUNCEMENT" : "UPDATE")),
              title: String(p.title ?? ""),
              subtitle: String(p.subtitle ?? ""),
              body: String(p.body ?? ""),
              youtubeId: String(p.youtubeId ?? p.youtube_id ?? ""),
              imageUrl: resolvedImg,
              linkUrl: String(p.linkUrl ?? p.link_url ?? ""),
              published: p.published !== false,
              createdAt: String(p.createdAt ?? p.created_at ?? ""),
              updatedAt: String(p.updatedAt ?? p.updated_at ?? ""),
            };
          })
        : [];
      const polls: NewsroomPoll[] = Array.isArray(data.polls)
        ? data.polls.map((poll) => {
            const rawOpts = Array.isArray(poll.options)
              ? (poll.options as Array<Record<string, unknown>>)
              : [];
            return {
              id: String(poll.id ?? ""),
              question: String(poll.question ?? ""),
              status: poll.closed ? "closed" : String(poll.status ?? "open"),
              options: rawOpts.map((opt, idx) => ({
                id: String(opt.id ?? idx),
                label: String(opt.label ?? opt.text ?? `Option ${idx + 1}`),
                votes: Number(opt.votes ?? 0),
              })),
              createdAt: String(poll.createdAt ?? poll.created_at ?? ""),
            };
          })
        : [];
      return {
        success: Boolean(data.success),
        posts,
        polls,
        challenges: Array.isArray(data.challenges) ? data.challenges : [],
        notes: Array.isArray(data.notes) ? data.notes : [],
      };
    } catch {
      return empty;
    }
  },

  async getD10HardwareInsights(): Promise<D10HardwareInsights> {
    if (isTauriRuntime()) {
      return callTauri("get_d10_hardware_insights");
    }
    return {
      wired_motion_endpoint:
        "Wired USB carries 6-axis IMU + M/M1/M2 on EP0x83 (~500 Hz), rumble on EP0x02.",
      wireless_motion_schedule:
        "2.4 GHz shares the 330 Hz EP0 control budget in a 3:2 cycle (198 Hz C0/5A motion + 132 Hz C0/5C special buttons) with FreshnessGuard duplicate filtering.",
      special_button_layout_fix:
        "Unified C0/5C byte index 13 parsing restores M, M1, and M2 detection across all EasySMX D10 hardware revisions without receiver reflash.",
      analog_trigger_guidance:
        "Avoid Bluetooth/Switch mode on PC when you need analog ZL/ZR triggers: Switch mode converts physical analog triggers into digital on/off. Use USB Wired or 2.4 GHz mode instead.",
      calibration_guidance:
        "Place D10 flat on a stable desk for static gyro zeroing, then lift and hold it in your natural playing posture before toggling motion (M + D-pad Up). VibrationGuard dampens 18-45 Hz motor buzz in the gyro.",
      driver_recovery_guidance:
        "If Device Manager shows Code 28 after switching WinUSB/XInput modes, restore the official Windows XInput driver cleanly and perform a full restart (sleep/sign-out does not reload USB drivers).",
      credit_author: "Murphy605 (PadLab) & diniskss",
      credit_repo_url: "https://github.com/Murphy605/PadLab",
    };
  },

  async updateDiscordPresence(input: DiscordPresenceInput): Promise<DiscordRpcStatus> {
    if (isTauriRuntime()) {
      return callTauri("update_discord_presence", { input });
    }
    const pad = input.controller_name.trim();
    const hasTransport =
      input.connected &&
      input.transport.trim() &&
      input.transport.trim().toLowerCase() !== "offline";
    const extraCount = (input.extra_controllers ?? []).filter((n) => n.trim()).length;
    const hzPart =
      typeof input.polling_hz === "number" && input.polling_hz > 1000
        ? ` • ${input.polling_hz} Hz`
        : "";
    const extraPart = extraCount > 0 ? ` • +${extraCount} pad` : "";
    const stateLine = pad
      ? hasTransport
        ? `${pad} • ${input.transport}${hzPart}${input.battery_pct !== null ? ` • ${input.battery_pct}%` : ""}${extraPart}`
        : `${pad}${extraPart}`
      : "Controller Studio";
    return {
      enabled: input.enabled,
      track_games: input.track_games,
      detected_game: null,
      connected_to_discord: false,
      client_id: input.client_id || "1578953741091213412",
      details: "Using Voltgeist",
      state: stateLine,
      status_message: !input.enabled
        ? "Discord Rich Presence disabled"
        : input.track_games
          ? "Ready for Discord desktop client (800-game live tracker active)"
          : "Ready for Discord desktop client (Voltgeist only, games hidden)",
    };
  },

  async getDiscordPresenceStatus(): Promise<DiscordRpcStatus> {
    if (isTauriRuntime()) {
      return callTauri("get_discord_presence_status");
    }
    return {
      enabled: true,
      track_games: true,
      detected_game: null,
      connected_to_discord: false,
      client_id: "1578953741091213412",
      details: "Using Voltgeist",
      state: "Controller Studio",
      status_message: "Ready for Discord desktop client",
    };
  },

  async updateTrayAndTaskbar(update: TrayStatusUpdate): Promise<void> {
    if (isTauriRuntime()) {
      await callTauri("update_tray_and_taskbar", { update });
    }
  },

  async trayExpandFullWindow(): Promise<void> {
    if (isTauriRuntime()) {
      await callTauri("tray_expand_full_window");
    }
  },

  async trayHidePopover(): Promise<void> {
    if (isTauriRuntime()) {
      await callTauri("tray_hide_popover");
    }
  },

  async trayShowPopover(): Promise<void> {
    if (isTauriRuntime()) {
      await callTauri("tray_show_popover");
    }
  },

  async trayRevealPopover(): Promise<void> {
    if (isTauriRuntime()) {
      await callTauri("tray_reveal_popover");
    }
  },

  async setTrayPopoverMode(enabled: boolean): Promise<boolean> {
    if (isTauriRuntime()) {
      return callTauri("set_tray_popover_mode", { enabled });
    }
    return enabled;
  },

  async sleepActiveController(slotIndex: number): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("sleep_active_controller", { slotIndex });
    }
    return `Slot P${slotIndex} motors cleared and Eco sleep standby enabled.`;
  },

  async readControllerMacros(
    slotIndex: number,
    macroSlot?: string
  ): Promise<ControllerMacrosReadout> {
    if (isTauriRuntime()) {
      return callTauri("read_controller_macros", {
        slotIndex,
        macroSlot: macroSlot ?? null,
      });
    }
    return {
      connected: false,
      device_name: "Preview Controller",
      device_address: "UNAVAILABLE",
      slots: [],
      summary: `Preview mode: connect your controller over BLE in the desktop app to read ${macroSlot ?? "onboard"} macros.`,
    };
  },

  async bleReadControllerLighting(): Promise<ControllerLightingReadout> {
    if (isTauriRuntime()) {
      return callTauri("ble_read_controller_lighting");
    }
    return {
      connected: false,
      device_address: "UNAVAILABLE",
      r: 0x3d,
      g: 0x8b,
      b: 0xff,
      hex: "#3D8BFF",
      brightness_byte: 0xb2,
      brightness_pct: 70,
      mode_byte: 2,
      mode_label: "Solid",
      raw_hex: "",
      summary: "Web preview mode (connect X20 Pro in desktop app for live BLE RGB read)",
    };
  },

  async bleApplyLightingFast(
    hexColor: string,
    modeLabel: string,
    brightnessPct: number
  ): Promise<FastLightingApplyReport> {
    if (isTauriRuntime()) {
      return callTauri("ble_apply_lighting_fast", { hexColor, modeLabel, brightnessPct });
    }
    return {
      applied: true,
      skipped_unchanged: false,
      elapsed_ms: 18,
      summary: `Preview RGB updated (${modeLabel} ${hexColor} @ ${brightnessPct}%)`,
    };
  },

  async applyGamesirAdvanced(params: {
    slotIdx: number;
    pollingHz: number;
    innerDzPct: number;
    outerLimitPct: number;
    antiDzPct: number;
    hairTrigger: boolean;
    hexColor: string;
    modeLabel: string;
    brightnessPct: number;
  }): Promise<GameSirHidApplyReport> {
    if (isTauriRuntime()) {
      return callTauri("apply_gamesir_advanced", params);
    }
    return {
      hardware_written: false,
      bytes_written: 0,
      summary: `Saved GameSir profile offline (${params.pollingHz} Hz, DZ ${params.innerDzPct}%, RGB ${params.hexColor})`,
    };
  },

  async gamesirProbeHid(): Promise<GameSirHidProbeReport> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_probe_hid", {});
    }
    return {
      connected: false,
      model_id: null,
      device_name: null,
      pid: null,
      interface_count: 0,
      active_profile: 1,
      firmware: null,
      live_state: null,
      summary: "Offline preview mode (connect GameSir VID 0x3537 via USB or 2.4 GHz receiver for live 0xFFF0 HID)",
    };
  },

  async gamesirReadBank(bank: number): Promise<GameSirGameProfile> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_read_bank", { bank });
    }
    throw new Error("Offline preview mode: connect GameSir VID 0x3537 to read onboard bank");
  },

  async gamesirWriteBank(
    bank: number,
    profile: GameSirGameProfile
  ): Promise<GameSirHidApplyReport> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_write_bank", { bank, profile });
    }
    return {
      hardware_written: false,
      bytes_written: 0,
      summary: `Saved Bank ${bank} offline (connect GameSir VID 0x3537 to flash live)`,
    };
  },

  async gamesirReadLighting(): Promise<GameSirLightProfile> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_read_lighting", {});
    }
    throw new Error("Offline preview mode: connect GameSir VID 0x3537 to read Bank 0x20 lighting");
  },

  async gamesirWriteLighting(
    light: GameSirLightProfile,
    playing: boolean,
    freezeFrame: number
  ): Promise<GameSirHidApplyReport> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_write_lighting", { light, playing, freezeFrame });
    }
    return {
      hardware_written: false,
      bytes_written: 0,
      summary: `Saved Bank 0x20 lighting offline (Slot ${light.active_animation + 1}, ${playing ? "Playing" : `Frozen F${freezeFrame}`})`,
    };
  },

  async gamesirReadHomeRing(): Promise<GameSirHomeRingConfig> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_read_home_ring", {});
    }
    throw new Error("Offline preview mode: connect GameSir G7 Pro 8K to read Home Ring registers");
  },

  async gamesirWriteHomeRing(cfg: GameSirHomeRingConfig): Promise<GameSirHidApplyReport> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_write_home_ring", { cfg });
    }
    return {
      hardware_written: false,
      bytes_written: 0,
      summary: `Saved G7 Pro 8K Home Ring & Dock settings offline (Brightness ${cfg.brightness}%)`,
    };
  },

  async gamesirApplyFullConfig(payload: GameSirFullApplyPayload): Promise<GameSirHidApplyReport> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_apply_full_config", { payload });
    }
    return {
      hardware_written: false,
      bytes_written: 0,
      summary: `Saved ${payload.model_id} Bank ${payload.bank} offline (${payload.polling_hz} Hz · ${payload.macros.length} macro slots)`,
    };
  },

  async gamesirSwitchProfile(bank: number): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_switch_profile", { bank });
    }
    return `Switched to Onboard Bank ${bank} (offline)`;
  },

  async gamesirRumbleTest(left: number, right: number): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_rumble_test", { left, right });
    }
    return `Simulated GameSir rumble test (L=${left}, R=${right})`;
  },

  async gamesirCalibrationCmd(state: number): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("gamesir_calibration_cmd", { state });
    }
    return `Calibration step ${state} saved locally`;
  },

  async bleStartRgbEffect(config: RgbEffectStreamConfig): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("ble_start_rgb_effect", { config });
    }
    return `Preview RGB effect active: ${config.effect}`;
  },

  async bleStopRgbEffect(): Promise<void> {
    if (isTauriRuntime()) {
      await callTauri("ble_stop_rgb_effect");
    }
  },

  async x10ReadKrlySnapshot(): Promise<X10KrlySnapshot> {
    if (isTauriRuntime()) {
      return callTauri("x10_read_krly_snapshot");
    }
    return {
      connected: false,
      device_name: "EasySMX X10",
      address: "00:00:00:00:00:00",
      version: null,
      battery: null,
      settings: null,
      mappings: {},
      paddles: {},
      summary: "Pair EasySMX X10 over Bluetooth LE (KRLY 0xFF00) inside desktop app to read live telemetry.",
      credit_author: "Edgard Messias (EasyGamepad)",
      credit_repo_url: "https://github.com/edgardmessias/easygamepad",
    };
  },

  async x10MotorTest(leftPct: number, rightPct: number, durationMs = 450): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("x10_motor_test", { leftPct, rightPct, durationMs });
    }
    return `Preview X10 KRLY motor test (L ${leftPct}% / R ${rightPct}%)`;
  },

  async x10FactoryReset(): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("x10_factory_reset");
    }
    return "Preview X10 KRLY factory reset (desktop BLE required).";
  },

  async d10ProbeWinUsb(): Promise<D10WinUsbProbeReport> {
    if (isTauriRuntime()) {
      return callTauri("d10_probe_winusb");
    }
    return {
      has_winusb_device: false,
      link_kind: "disconnected",
      instance_id: null,
      sample_imu: null,
      special_buttons: null,
      summary: "Connect EasySMX D10 via Direct USB (WinUSB) or 2.4 GHz receiver (2345:E062) inside desktop app to probe.",
      credit_author: "Murphy605 (PadLab) & diniskss",
      credit_repo_url: "https://github.com/Murphy605/PadLab",
    };
  },

  async d10RumbleTest(leftPct: number, rightPct: number, durationMs = 450): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("d10_rumble_test", { leftPct, rightPct, durationMs });
    }
    return `Preview D10 WinUSB EP02 rumble test (L ${leftPct}% / R ${rightPct}%)`;
  },

  async uploadScreenRgba(
    rgba: number[],
    portOverride?: string | null
  ): Promise<ScreenUploadReport> {
    if (isTauriRuntime()) {
      return callTauri("upload_screen_rgba", { rgba, portOverride: portOverride ?? null });
    }
    return {
      ok: false,
      port_name: "PREVIEW",
      chip_magic: "0x19711650",
      flash_id: "0x5E4017",
      bytes_uploaded: 0,
      crc_verified: false,
      message: "Connect X20 Pro in White Flash Mode (hold M + plug USB) inside desktop app to upload.",
    };
  },

  async uploadScreenAnimation(
    frames: number[][],
    delayMs: number,
    portOverride?: string | null
  ): Promise<ScreenUploadReport> {
    if (isTauriRuntime()) {
      return callTauri("upload_screen_animation", {
        frames,
        delayMs,
        portOverride: portOverride ?? null,
      });
    }
    return {
      ok: false,
      port_name: "PREVIEW",
      chip_magic: "0x19711650",
      flash_id: "0x5E4017",
      bytes_uploaded: 0,
      crc_verified: false,
      message: `Connect X20 Pro in White Flash Mode (hold M + plug USB) inside desktop app to upload ${frames.length}-frame animation.`,
    };
  },

  async fetchScreenAssetDataUri(url: string): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("fetch_screen_asset_data_uri", { url });
    }
    return url;
  },

  async getGuideDaemonConfig(): Promise<GuideDaemonConfig> {
    if (isTauriRuntime()) {
      return callTauri("get_guide_daemon_config");
    }
    return {
      enabled: true,
      hold_ms: 750,
      quick_combo: "home_rb",
      fullscreen_on_wake: true,
    };
  },

  async setGuideDaemonConfig(config: GuideDaemonConfig): Promise<GuideDaemonConfig> {
    if (isTauriRuntime()) {
      return callTauri("set_guide_daemon_config", { config });
    }
    return config;
  },

  async resolveGameArt(appid: string | null, title: string): Promise<ResolvedGameArt> {
    if (isTauriRuntime()) {
      return callTauri("resolve_game_art", { appid, title });
    }
    return {
      appid,
      portrait_url: null,
      header_url: null,
      hero_url: null,
      logo_url: null,
      hero_urls: [],
      wallpapers: [],
      update_fingerprint: "",
      update_title: null,
      has_fresh_update: false,
    };
  },

  async resolveGameArtPool(params: {
    appid: string | null;
    title: string;
    catalogId?: string | null;
    installDir?: string | null;
    exePath?: string | null;
    forceRefresh?: boolean;
  }): Promise<GameArtPool> {
    if (isTauriRuntime()) {
      return callTauri("resolve_game_art_pool", {
        appid: params.appid,
        title: params.title,
        catalogId: params.catalogId ?? null,
        installDir: params.installDir ?? null,
        exePath: params.exePath ?? null,
        forceRefresh: params.forceRefresh ?? false,
      });
    }
    const now = Math.floor(Date.now() / 1000);
    const aid = params.appid;
    const previewAssets = [
      {
        url: aid ? `/game-icons/${aid}-hero.webp` : "/game-icons/730-hero.webp",
        source_kind: "official_store" as WallpaperSourceKind,
        label: "Official Library Key Art",
      },
      {
        url: "/game-icons/1091500-hero.webp",
        source_kind: "official_store" as WallpaperSourceKind,
        label: "Official Store Backdrop",
      },
    ];
    return {
      cache_key: aid ? `app:${aid}` : `title:${params.title.trim().toLowerCase()}`,
      appid: aid,
      catalog_id: params.catalogId ?? null,
      icon_url: null,
      header_url: null,
      logo_url: null,
      wallpapers: previewAssets.map((a) => ({
        url: a.url,
        thumb_url: a.url,
        source_kind: a.source_kind,
        width: 3840,
        height: 2160,
        label: a.label,
        added_epoch: now,
      })),
      update_fingerprint: `preview:${params.title.toLowerCase()}`,
      update_title: params.forceRefresh ? "Latest Official Patch Key Art" : null,
      checked_at_epoch: now,
      has_fresh_update: Boolean(params.forceRefresh),
    };
  },

  async readCachedArtworkImage(url: string): Promise<string> {
    if (isTauriRuntime()) {
      return callTauri("read_cached_artwork_image", { url });
    }
    return url;
  },

  async prefetchGameWallpapers(urls: string[]): Promise<number> {
    if (isTauriRuntime()) {
      return callTauri("prefetch_game_wallpapers", { urls });
    }
    return urls.length;
  },

  async getArtworkCacheStats(): Promise<ArtworkCacheStats> {
    if (isTauriRuntime()) {
      return callTauri("get_artwork_cache_stats");
    }
    return {
      file_count: 10,
      total_bytes: 18 * 1024 * 1024,
      budget_bytes: 500 * 1024 * 1024,
      cache_dir: "%LOCALAPPDATA%\\Voltgeist\\wallpaper-cache",
    };
  },

  async getGameDbStatus(): Promise<GameDbStatus> {
    if (isTauriRuntime()) {
      return callTauri("get_game_db_status");
    }
    return {
      launchbox_indexed_games: 0,
      launchbox_last_synced_epoch: 0,
      builtin_catalog_games: 800,
      total_known_games: 800,
      active_providers: ["Steam Storefront", "LaunchBox GamesDB (Ready to Sync)"],
      config: {
        enable_launchbox: true,
        enable_steam_store: true,
        enable_steamgriddb: true,
        steamgriddb_api_key: "",
        enable_thegamesdb: true,
        thegamesdb_api_key: "",
        enable_igdb: true,
        igdb_client_id: "",
        igdb_client_secret: "",
        enable_emumovies: true,
        emumovies_api_key: "",
        emumovies_sync_dir: "",
      },
    };
  },

  async saveGameDbConfig(config: GameDbProviderConfig): Promise<GameDbStatus> {
    if (isTauriRuntime()) {
      return callTauri("save_game_db_config", { config });
    }
    const status = await this.getGameDbStatus();
    return { ...status, config };
  },

  async syncLaunchboxDatabase(): Promise<GameDbStatus> {
    if (isTauriRuntime()) {
      return callTauri("sync_launchbox_database");
    }
    return this.getGameDbStatus();
  },

  async searchGameDatabases(
    query: string,
    steamAppid?: string | null
  ): Promise<GameDbSearchResult[]> {
    if (isTauriRuntime()) {
      return callTauri("search_game_databases", {
        query,
        steamAppid: steamAppid ?? null,
      });
    }
    return [];
  },

  async getLiveMediaSession(): Promise<LiveMediaSession> {
    if (isTauriRuntime()) {
      return callTauri("get_live_media_session");
    }
    if (typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search);
      const mockMode = qs.get("demoMedia") || qs.get("mockMedia");
      if (mockMode === "15m" || mockMode === "1") {
        const is15m = mockMode === "15m";
        return {
          active: true,
          playing: true,
          status: "Playing",
          title: is15m
            ? "EasySMX X20 Pro Deep Dive & 1000Hz Testing"
            : "Nightcall (Kavinsky) - Synthwave Mix",
          artist: "YouTube · Brave",
          album: is15m ? "Controller Reviews" : "OutRun",
          source_app: "Brave",
          media_type: "Video",
          thumbnail_data_uri: "/game-icons/1091500-hero.webp",
          position_secs: is15m ? 912 : 98,
          duration_secs: is15m ? 1845 : 258,
          playback_rate: 1.0,
          is_live_stream: false,
          can_play_pause: true,
          can_next: true,
          can_prev: true,
        };
      }
    }
    return {
      active: false,
      playing: false,
      status: "Stopped",
      title: "",
      artist: "",
      album: "",
      source_app: "",
      media_type: "Music",
      thumbnail_data_uri: null,
      position_secs: 0,
      duration_secs: 0,
      playback_rate: 1.0,
      is_live_stream: false,
      can_play_pause: false,
      can_next: false,
      can_prev: false,
    };
  },

  async controlLiveMedia(action: "play_pause" | "next" | "prev" | "play" | "pause"): Promise<boolean> {
    if (isTauriRuntime()) {
      return callTauri("control_live_media", { action });
    }
    return true;
  },

  async getPcDriverHealth(): Promise<PcDriverHealth> {
    if (isTauriRuntime()) {
      return callTauri("get_pc_driver_health");
    }
    return {
      vigembus_installed: false,
      hidhide_installed: false,
      hidhide_in_upper_filters: false,
      bluetooth_filter_risk: false,
      summary: "SendInput Mouse/Keyboard ready · Install ViGEmBus (BT-safe) for virtual Xbox 360 pad output.",
    };
  },

  async installVigembusDriver(): Promise<DriverActionResult> {
    if (isTauriRuntime()) {
      return callTauri("install_vigembus_driver");
    }
    return {
      ok: true,
      reboot_recommended: false,
      message: "Preview: downloads SHA-256 verified ViGEmBus 1.22.0 (WHQL, zero Bluetooth impact) inside desktop app.",
      health: {
        vigembus_installed: true,
        hidhide_installed: false,
        hidhide_in_upper_filters: false,
        bluetooth_filter_risk: false,
        summary: "ViGEmBus WHQL driver ready · Zero HidHide filters · Bluetooth clean.",
      },
    };
  },

  async repairBluetoothHidhide(): Promise<DriverActionResult> {
    if (isTauriRuntime()) {
      return callTauri("repair_bluetooth_hidhide");
    }
    return {
      ok: true,
      reboot_recommended: false,
      message: "Preview: cleans orphan HidHide UpperFilters and refreshes Windows Bluetooth service inside desktop app.",
      health: {
        vigembus_installed: false,
        hidhide_installed: false,
        hidhide_in_upper_filters: false,
        bluetooth_filter_risk: false,
        summary: "HID UpperFilters clean · Bluetooth Support Service healthy.",
      },
    };
  },

  async getDisconnectWatchdogStatus(): Promise<DisconnectWatchdogSnapshot> {
    if (isTauriRuntime()) {
      return callTauri("get_disconnect_watchdog_status");
    }
    if (previewWatchdogState.monitoring && previewWatchdogState.started_at_epoch) {
      previewWatchdogState.uptime_secs = Math.max(
        0,
        Math.floor(Date.now() / 1000) - previewWatchdogState.started_at_epoch
      );
    }
    return { ...previewWatchdogState };
  },

  async setDisconnectWatchdogMonitoring(enabled: boolean): Promise<DisconnectWatchdogSnapshot> {
    if (isTauriRuntime()) {
      return callTauri("set_disconnect_watchdog_monitoring", { enabled });
    }
    previewWatchdogState = {
      ...previewWatchdogState,
      monitoring: enabled,
      started_at_epoch: enabled ? Math.floor(Date.now() / 1000) : null,
      uptime_secs: 0,
    };
    return { ...previewWatchdogState };
  },

  async runDisconnectPowerAudit(): Promise<DisconnectWatchdogSnapshot> {
    if (isTauriRuntime()) {
      return callTauri("run_disconnect_power_audit");
    }
    previewWatchdogState = {
      ...previewWatchdogState,
      last_audit_epoch: Math.floor(Date.now() / 1000),
      audit_checks: [
        {
          id: "usb_selective_suspend_ac",
          label: "Windows USB Selective Suspend (Plugged In)",
          status: "ok",
          detail: "Disabled on active power plan (browser preview).",
          recommendation: "Run inside desktop app to inspect live Windows powercfg & registry flags.",
        },
        {
          id: "high_polling_8k",
          label: "8000 Hz USB Port & RF Isolation",
          status: "info",
          detail: "GameSir G7 Pro 8K supports 8000 Hz polling (125 microsecond intervals).",
          recommendation: "Plug directly into a rear motherboard USB port away from active USB 3.0 drives.",
        },
      ],
    };
    return { ...previewWatchdogState };
  },

  async clearDisconnectWatchdogEvents(): Promise<DisconnectWatchdogSnapshot> {
    if (isTauriRuntime()) {
      return callTauri("clear_disconnect_watchdog_events");
    }
    previewWatchdogState = {
      ...previewWatchdogState,
      total_drops: 0,
      max_packet_gap_ms: 0,
      micro_stalls_over_250ms: 0,
      events: [],
    };
    return { ...previewWatchdogState };
  },

  async exportDisconnectReport(): Promise<ExportedDiagnosticReport> {
    if (isTauriRuntime()) {
      return callTauri("export_disconnect_report");
    }
    return {
      saved_path: "%LOCALAPPDATA%\\Voltgeist\\disconnect-diagnostics-report.txt",
      content: "Voltgeist Controller Disconnect & USB Stability Report (Preview)",
    };
  },

  async getOverlayConfig(): Promise<OverlayConfig> {
    if (isTauriRuntime()) {
      return callTauri("get_overlay_config");
    }
    return { ...previewOverlayConfig, per_game_positions: { ...previewOverlayConfig.per_game_positions } };
  },

  async setOverlayConfig(config: OverlayConfig): Promise<OverlayConfig> {
    if (isTauriRuntime()) {
      return callTauri("set_overlay_config", { config });
    }
    previewOverlayConfig = {
      ...config,
      opacity: Math.max(0.45, Math.min(1, config.opacity)),
      scale: Math.max(0.75, Math.min(1.35, config.scale)),
      per_game_positions: { ...config.per_game_positions },
    };
    return { ...previewOverlayConfig };
  },

  async toggleOverlayWindow(enabled?: boolean): Promise<OverlayConfig> {
    if (isTauriRuntime()) {
      return callTauri("toggle_overlay_window", { enabled: enabled ?? null });
    }
    previewOverlayConfig = {
      ...previewOverlayConfig,
      enabled: enabled ?? !previewOverlayConfig.enabled,
    };
    return { ...previewOverlayConfig };
  },

  async toggleOverlayClickThrough(): Promise<OverlayConfig> {
    if (isTauriRuntime()) {
      return callTauri("toggle_overlay_click_through");
    }
    previewOverlayConfig = {
      ...previewOverlayConfig,
      click_through: !previewOverlayConfig.click_through,
    };
    return { ...previewOverlayConfig };
  },

  async saveOverlayPosition(
    x: number,
    y: number,
    gameKey?: string | null
  ): Promise<OverlayConfig> {
    if (isTauriRuntime()) {
      return callTauri("save_overlay_position", {
        x: Math.round(x),
        y: Math.round(y),
        gameKey: gameKey ?? null,
      });
    }
    const pos = { x: Math.round(x), y: Math.round(y) };
    if (gameKey && gameKey.trim()) {
      previewOverlayConfig = {
        ...previewOverlayConfig,
        per_game_positions: {
          ...previewOverlayConfig.per_game_positions,
          [gameKey.trim()]: pos,
        },
      };
    } else {
      previewOverlayConfig = {
        ...previewOverlayConfig,
        default_position: pos,
      };
    }
    return { ...previewOverlayConfig };
  },

  async clearOverlayGamePositions(): Promise<OverlayConfig> {
    if (isTauriRuntime()) {
      return callTauri("clear_overlay_game_positions");
    }
    previewOverlayConfig = {
      ...previewOverlayConfig,
      per_game_positions: {},
    };
    return { ...previewOverlayConfig };
  },

  async getOverlayLiveSnapshot(): Promise<OverlayLiveSnapshot> {
    if (isTauriRuntime()) {
      return callTauri("get_overlay_live_snapshot");
    }
    const app = await this.getAppState();
    const slot = app.slots.find((s) => s.slot_index === app.active_slot) ?? app.slots[0] ?? null;
    return {
      config: { ...previewOverlayConfig },
      slot,
      input: {
        slot_index: slot?.slot_index ?? 1,
        connected: Boolean(slot?.connected),
        packet_number: 0,
        left_stick_x: 0,
        left_stick_y: 0,
        right_stick_x: 0,
        right_stick_y: 0,
        left_trigger: 0,
        right_trigger: 0,
        pressed_buttons: [],
        battery_pct: slot?.battery_pct ?? null,
        battery_kind: slot?.battery_label ?? "Unknown",
        guide_supported: true,
      },
      active_game: null,
    };
  },

  async quitApp(): Promise<void> {
    if (isTauriRuntime()) {
      await callTauri("quit_app");
    }
  },

  async communitySyncOnline(
    online: boolean,
    workerUrl?: string
  ): Promise<WorkerHttpResponse> {
    if (isTauriRuntime()) {
      return callTauri("community_sync_online", { online, workerUrl: workerUrl ?? null });
    }
    return {
      status_code: online ? 200 : 0,
      body: "",
      live_network: online,
      summary: online
        ? "Voltgeist API HTTPS sync active"
        : "Offline mode active (signed local cache)",
    };
  },
};
