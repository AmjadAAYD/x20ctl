import type {
  ControllerModelId,
  GameSirBackButton,
  GameSirFullApplyPayload,
  GameSirGameProfile,
  GameSirHomeRingConfig,
  GameSirKeyMapping,
  GameSirLightAnimation,
  GameSirLightFrame,
  GameSirLightProfile,
  GameSirMacroStep,
  GameSirMotionWrite,
  GameSirPaddleMacroWrite,
  GameSirRgb,
} from "../bridge";
import { evaluateSplineJS } from "../components/AnalogStudioModal";
import {
  createDefaultStudioConfig,
  sanitizeStudioConfig,
  type MacroSlotId,
  type StudioConfigState,
} from "../views/studio/studioConfig";
import { getGameSirModelSpec } from "./gamesirModels";

export type GameSirBankNumber = 1 | 2 | 3 | 4 | 5;

export interface GameSirPerGameProfile {
  id: string;
  gameName: string;
  exeHint: string;
  modelId: string;
  bank: GameSirGameProfile;
  light: GameSirLightProfile;
  homeRing: GameSirHomeRingConfig;
  studioSnapshot?: StudioConfigState;
  playtimeSec: number;
  updatedAt: string;
}

export interface GameSirCalibrationRecord {
  lxOffset: number;
  lyOffset: number;
  rxOffset: number;
  ryOffset: number;
  preErrorPct: number;
  postErrorPct: number;
  calibratedAt: string | null;
}

export interface GameSirAimDrillStats {
  onTargetPct: number;
  avgErrorPx: number;
  holdMs: number;
  slipsPerMin: number;
  overshootBias: number;
}

export interface GameSirMotionBlockState {
  activation: number; // 0=Off, 1=Hold, 2=Toggle, 3=Always On
  actButtons: [number, number, number];
  xaxisMode: "yaw" | "roll" | "both";
  invertRoll: boolean;
  invertYaw: boolean;
  invertY: boolean;
  output: number; // 1=LS, 2=RS, 3=Directional Macros, 4=Mouse
  dirMacros: [number, number, number, number]; // Up, Down, Left, Right target codes
  dzMin: number;
  dzMax: number;
  adzMin: number;
  adzMax: number;
  curveType: number;
  xyScale: number;
  sensitivity: number;
  mouseDpi: number;
}

export interface GameSirDockSettings {
  autoPower: boolean;
  sleepMinutes: number;
  dockBrightness: number;
}

export interface GameSirTriggerSyncFlags {
  leftForce: boolean;
  leftSyncGrip: boolean;
  rightForce: boolean;
  rightSyncGrip: boolean;
}

export interface GameSirPreciseDeadzones {
  lsStart: number;
  lsEnd: number;
  lsAntiStart: number;
  rsStart: number;
  rsEnd: number;
  rsAntiStart: number;
  ltStart: number;
  ltEnd: number;
  rtStart: number;
  rtEnd: number;
}

export interface GameSirWorkspaceState {
  activeBank: GameSirBankNumber;
  banks: Record<GameSirBankNumber, GameSirGameProfile>;
  extraPaddles: Record<string, GameSirBackButton>;
  lightProfile: GameSirLightProfile;
  homeRing: GameSirHomeRingConfig;
  lightPlaying: boolean;
  freezeFrame: number;
  swapHomeProfileLed: boolean;
  dockSettings: GameSirDockSettings;
  triggerSync: GameSirTriggerSyncFlags;
  stickResolutionShared: 10 | 11 | 12;
  stickResolutionLeft: 10 | 11 | 12;
  stickResolutionRight: 10 | 11 | 12;
  stickSensitivityLeft: number;
  stickSensitivityRight: number;
  dzPrecise: GameSirPreciseDeadzones;
  tarantulaAbxyLayout: "xbox" | "switch";
  motionAim: GameSirMotionBlockState;
  motionTilt: GameSirMotionBlockState;
  autoSwitchEnabled: boolean;
  activeGameProfileId: string | null;
  gameProfiles: GameSirPerGameProfile[];
  calibration: GameSirCalibrationRecord;
  lastAimStats: GameSirAimDrillStats | null;
}

export const GAMESIR_BUTTON_NAMES = [
  "D-Pad Up",
  "D-Pad Down",
  "D-Pad Left",
  "D-Pad Right",
  "LB",
  "RB",
  "L3",
  "R3",
  "A",
  "B",
  "X",
  "Y",
  "Home",
  "View",
  "Menu",
  "Capture",
] as const;

export const GAMESIR_KEYCODES: { code: number; label: string; group: string }[] = [
  { code: 0, label: "Default (None)", group: "None" },
  { code: 1, label: "D-Pad Up", group: "Gamepad" },
  { code: 2, label: "D-Pad Down", group: "Gamepad" },
  { code: 3, label: "D-Pad Left", group: "Gamepad" },
  { code: 4, label: "D-Pad Right", group: "Gamepad" },
  { code: 5, label: "LB", group: "Gamepad" },
  { code: 6, label: "RB", group: "Gamepad" },
  { code: 7, label: "L3 (LS)", group: "Gamepad" },
  { code: 8, label: "R3 (RS)", group: "Gamepad" },
  { code: 9, label: "A", group: "Gamepad" },
  { code: 10, label: "B", group: "Gamepad" },
  { code: 11, label: "X", group: "Gamepad" },
  { code: 12, label: "Y", group: "Gamepad" },
  { code: 14, label: "View", group: "Gamepad" },
  { code: 15, label: "Menu", group: "Gamepad" },
  { code: 16, label: "Screenshot", group: "Gamepad" },
  { code: 17, label: "L4", group: "Extra" },
  { code: 18, label: "R4", group: "Extra" },
  { code: 19, label: "LT", group: "Gamepad" },
  { code: 20, label: "RT", group: "Gamepad" },
  { code: 31, label: "L5 / C1", group: "Extra" },
  { code: 32, label: "R5 / C2", group: "Extra" },
  { code: 33, label: "C3", group: "Extra" },
  { code: 34, label: "C4", group: "Extra" },
  { code: 35, label: "T1", group: "Extra" },
  { code: 36, label: "T2", group: "Extra" },
  { code: 37, label: "T3", group: "Extra" },
  { code: 21, label: "L-Stick Up", group: "Stick Macro" },
  { code: 22, label: "L-Stick Down", group: "Stick Macro" },
  { code: 23, label: "L-Stick Left", group: "Stick Macro" },
  { code: 24, label: "L-Stick Right", group: "Stick Macro" },
  { code: 44, label: "L-Stick Up-Left", group: "Stick Macro" },
  { code: 45, label: "L-Stick Up-Right", group: "Stick Macro" },
  { code: 200, label: "Mouse Left Click", group: "Mouse" },
  { code: 201, label: "Mouse Right Click", group: "Mouse" },
  { code: 202, label: "Mouse Middle Click", group: "Mouse" },
  { code: 203, label: "Mouse Scroll Up", group: "Mouse" },
  { code: 204, label: "Mouse Scroll Down", group: "Mouse" },
  { code: 72, label: "Key W", group: "Keyboard" },
  { code: 50, label: "Key A", group: "Keyboard" },
  { code: 68, label: "Key S", group: "Keyboard" },
  { code: 53, label: "Key D", group: "Keyboard" },
  { code: 54, label: "Key E", group: "Keyboard" },
  { code: 55, label: "Key F", group: "Keyboard" },
  { code: 67, label: "Key R", group: "Keyboard" },
  { code: 91, label: "Space", group: "Keyboard" },
  { code: 87, label: "Enter", group: "Keyboard" },
  { code: 88, label: "Escape", group: "Keyboard" },
  { code: 90, label: "Tab", group: "Keyboard" },
  { code: 193, label: "Left Shift", group: "Keyboard" },
  { code: 192, label: "Left Ctrl", group: "Keyboard" },
  { code: 194, label: "Left Alt", group: "Keyboard" },
  { code: 149, label: "Media Play/Pause", group: "Media" },
  { code: 151, label: "Media Next", group: "Media" },
  { code: 152, label: "Media Previous", group: "Media" },
  { code: 153, label: "Volume Up", group: "Media" },
  { code: 154, label: "Volume Down", group: "Media" },
  { code: 155, label: "Volume Mute", group: "Media" },
  { code: 231, label: "Shift Layer Key", group: "Special" },
  { code: 255, label: "Disabled (Unmapped)", group: "None" },
];

export function keycodeLabel(code: number): string {
  return GAMESIR_KEYCODES.find((k) => k.code === code)?.label ?? `Code 0x${code.toString(16).toUpperCase()}`;
}

export function reportRateCodeToHz(code: number): number {
  const table = [250, 500, 1000, 2000, 4000, 8000];
  return table[code] ?? 1000;
}

export function hzToReportRateCode(hz: number): number {
  if (hz <= 250) return 0;
  if (hz <= 500) return 1;
  if (hz <= 1000) return 2;
  if (hz <= 2000) return 3;
  if (hz <= 4000) return 4;
  return 5;
}

export function createDefaultKeyMapping(): GameSirKeyMapping {
  return {
    turbo_enabled: false,
    turbo_speed: 0,
    map_enabled: false,
    map_to: [0, 0, 0],
    toggle: false,
  };
}

export function createDefaultBackButton(): GameSirBackButton {
  return {
    mapping: createDefaultKeyMapping(),
    macro_cfg: {
      enabled: false,
      hold_to_trigger: false,
      loop_enabled: false,
      loop_ms: 0,
      steps: [],
    },
  };
}

export function createDefaultMotionBlock(output = 2): GameSirMotionBlockState {
  return {
    activation: 0,
    actButtons: [19, 0, 0], // LT default hold
    xaxisMode: "yaw",
    invertRoll: false,
    invertYaw: false,
    invertY: false,
    output,
    dirMacros: [9, 10, 11, 12], // A, B, X, Y
    dzMin: 5,
    dzMax: 100,
    adzMin: 0,
    adzMax: 100,
    curveType: 0,
    xyScale: 50,
    sensitivity: 50,
    mouseDpi: 50,
  };
}

export function createDefaultGameSirProfile(name = "Default", hz = 1000): GameSirGameProfile {
  const defaultMotion = {
    activation: 0,
    activation_key: 0,
    active_axis: 2,
    deadzone: { enabled: true, start: 5, end: 100, anti_start: 0, anti_end: 100 },
    curve: { enabled: false, curve_type: 0, curvature: 100, points: [[0, 0], [64, 64], [128, 128], [192, 192], [255, 255]] as [number, number][] },
    map: { enabled: false, flip_x: false, flip_y: false, axis_ratio: 50, mouse_dpi: 50, output: 2, cross: 0, up: 0, down: 0, left: 0, right: 0, outline: 0 },
  };
  return {
    name,
    fun: {
      motors: { left: 75, right: 75, left_trigger: 75, right_trigger: 75 },
      audio: { enabled: true, volume: 80, mixer: 50, mic_mute: 0, mic_sensitivity: 50 },
      shift: { enabled: false, value: 0 },
      dpad_diagonal_lock: false,
      xinput_abxy_swap: false,
      switch_abxy_swap: false,
      report_rate: hzToReportRateCode(hz),
      reserved: new Array(17).fill(0),
    },
    buttons: Array.from({ length: 16 }, () => createDefaultKeyMapping()),
    l4: createDefaultBackButton(),
    r4: createDefaultBackButton(),
    lt: {
      mapping: createDefaultKeyMapping(),
      deadzone: { enabled: true, start: 5, end: 95, anti_start: 0, anti_end: 100 },
      hair_trigger: { enabled: false, mode: 1, start: 5, end: 95 },
      curve: { enabled: false, curve_type: 0, curvature: 100, points: [[0, 0], [64, 64], [128, 128], [192, 192], [255, 255]] },
    },
    rt: {
      mapping: createDefaultKeyMapping(),
      deadzone: { enabled: true, start: 5, end: 95, anti_start: 0, anti_end: 100 },
      hair_trigger: { enabled: false, mode: 1, start: 5, end: 95 },
      curve: { enabled: false, curve_type: 0, curvature: 100, points: [[0, 0], [64, 64], [128, 128], [192, 192], [255, 255]] },
    },
    left_stick: {
      enabled: true,
      square: 0,
      deadzone: { enabled: true, start: 5, end: 100, anti_start: 0, anti_end: 100 },
      curve: { enabled: false, curve_type: 0, curvature: 100, points: [[0, 0], [64, 64], [128, 128], [192, 192], [255, 255]] },
      map: { enabled: false, flip_x: false, flip_y: false, axis_ratio: 50, mouse_dpi: 50, output: 1, cross: 0, up: 0, down: 0, left: 0, right: 0, outline: 0 },
    },
    right_stick: {
      enabled: true,
      square: 0,
      deadzone: { enabled: true, start: 5, end: 100, anti_start: 0, anti_end: 100 },
      curve: { enabled: false, curve_type: 0, curvature: 100, points: [[0, 0], [64, 64], [128, 128], [192, 192], [255, 255]] },
      map: { enabled: false, flip_x: false, flip_y: false, axis_ratio: 50, mouse_dpi: 50, output: 2, cross: 0, up: 0, down: 0, left: 0, right: 0, outline: 0 },
    },
    gyro_aim: defaultMotion,
    gyro_tilt: { ...defaultMotion, map: { ...defaultMotion.map } },
  };
}

export function hexToRgb(hex: string): GameSirRgb {
  const clean = hex.replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return { r: 239, g: 68, b: 68 };
}

export function rgbToHex(c: GameSirRgb): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`.toUpperCase();
}

export function hslToHex(hue: number, sat: number, light = 50): string {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, sat)) / 100;
  const l = Math.max(0, Math.min(100, light)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}

export function makeSolidFrame(c: GameSirRgb): GameSirLightFrame {
  return {
    lower_left: { ...c },
    lower_right: { ...c },
    upper_left: { ...c },
    home: { ...c },
    upper_right: { ...c },
  };
}

export function makePresetAnimation(
  preset: "solid" | "flow" | "rainbow" | "pulse" | "standoff" | "alarm" | "off",
  hex = "#EF4444",
  brightness = 100,
  speed = 10
): GameSirLightAnimation {
  const c = hexToRgb(hex);
  const black: GameSirRgb = { r: 0, g: 0, b: 0 };
  const frames: GameSirLightFrame[] = Array.from({ length: 8 }, () => makeSolidFrame(black));
  let keyframe_count = 1;
  let finalBri = brightness;
  let finalSpeed = speed;

  if (preset === "off") {
    finalBri = 0;
  } else if (preset === "solid") {
    frames[0] = makeSolidFrame(c);
  } else if (preset === "pulse") {
    keyframe_count = 2;
    frames[0] = makeSolidFrame(c);
    frames[1] = makeSolidFrame(black);
    finalSpeed = speed || 6;
  } else if (preset === "rainbow") {
    keyframe_count = 8;
    const pal: GameSirRgb[] = [
      { r: 255, g: 0, b: 0 },
      { r: 255, g: 140, b: 0 },
      { r: 255, g: 255, b: 0 },
      { r: 0, g: 255, b: 80 },
      { r: 0, g: 220, b: 255 },
      { r: 0, g: 80, b: 255 },
      { r: 170, g: 0, b: 255 },
      { r: 255, g: 0, b: 140 },
    ];
    for (let i = 0; i < 8; i++) frames[i] = makeSolidFrame(pal[i]);
  } else if (preset === "flow") {
    keyframe_count = 5;
    const pal: GameSirRgb[] = [
      { r: 56, g: 189, b: 248 },
      { r: 99, g: 102, b: 241 },
      { r: 236, g: 72, b: 153 },
      { r: 239, g: 68, b: 68 },
      { r: 16, g: 185, b: 129 },
    ];
    for (let i = 0; i < 5; i++) {
      frames[i] = {
        lower_left: pal[i % 5],
        lower_right: pal[(i + 1) % 5],
        upper_left: pal[i % 5], // pos 2 mirrors left grip so Profile LED never drops
        home: pal[(i + 2) % 5], // pos 3 = Cyclone 2 Profile LED bars
        upper_right: pal[(i + 3) % 5], // pos 4 = Cyclone 2 Home Ring
      };
    }
    finalSpeed = speed || 14;
  } else if (preset === "standoff") {
    frames[0] = {
      lower_left: { r: 0, g: 110, b: 255 },
      lower_right: { r: 255, g: 25, b: 25 },
      upper_left: { r: 0, g: 110, b: 255 },
      home: { r: 255, g: 255, b: 255 },
      upper_right: { r: 255, g: 25, b: 25 },
    };
  } else if (preset === "alarm") {
    keyframe_count = 6;
    const red = { r: 255, g: 0, b: 0 };
    frames[0] = makeSolidFrame(red);
    frames[1] = makeSolidFrame(black);
    frames[2] = makeSolidFrame(red);
    frames[3] = makeSolidFrame(black);
    frames[4] = makeSolidFrame(red);
    frames[5] = makeSolidFrame(black);
    finalSpeed = speed || 18;
  }
  return { keyframe_count, effect_count: 5, speed: finalSpeed, brightness: finalBri, frames };
}

export function createDefaultLightProfile(): GameSirLightProfile {
  return {
    active_animation: 0,
    animations: [
      makePresetAnimation("flow", "#38BDF8", 100, 14),
      makePresetAnimation("pulse", "#EF4444", 100, 8),
      makePresetAnimation("standoff", "#FFFFFF", 100, 10),
      makePresetAnimation("rainbow", "#38BDF8", 100, 10),
      makePresetAnimation("pulse", "#34D399", 80, 4),
    ],
    audio_reactive: false,
    user_effect_index: 0,
    profile_led: { r: 239, g: 68, b: 68 },
    raise_to_wake: true,
    standby_minutes: 10,
    reserved: [1, 0, 0, 0, 0, 0, 0],
  };
}

export function createDefaultHomeRingConfig(): GameSirHomeRingConfig {
  return {
    mode: 1, // Static
    brightness: 85,
    quadrants: [
      { hue: 195, sat: 100, bright: 100 },
      { hue: 355, sat: 95, bright: 100 },
      { hue: 355, sat: 95, bright: 100 },
      { hue: 195, sat: 100, bright: 100 },
    ],
    auto_onoff: true,
    sleep_minutes: 10,
    dock_led_mode: 0,
    dock_led_brightness: 80,
  };
}

export function maxPollingForGameSir(modelId: string): number {
  const spec = getGameSirModelSpec(modelId);
  if (spec) return Math.max(...spec.pollRates);
  return modelId.includes("8k") ? 8000 : 1000;
}

export function createDefaultWorkspace(modelId: string): GameSirWorkspaceState {
  const spec = getGameSirModelSpec(modelId);
  const maxHz = maxPollingForGameSir(modelId);
  const b1 = createDefaultGameSirProfile("Bank 1 · Esports", maxHz);
  const b2 = createDefaultGameSirProfile("Apex Linear 4-3", maxHz);
  b2.right_stick.deadzone.start = 2;
  b2.lt.hair_trigger = { enabled: true, mode: 1, start: 5, end: 95 };
  b2.rt.hair_trigger = { enabled: true, mode: 1, start: 5, end: 95 };

  const b3 = createDefaultGameSirProfile("Valorant Precision", Math.min(maxHz, 4000));
  b3.right_stick.deadzone.start = 1;
  b3.right_stick.curve = {
    enabled: true,
    curve_type: 2,
    curvature: 100,
    points: [[0, 0], [72, 42], [136, 102], [198, 180], [255, 255]],
  };

  const b4 = createDefaultGameSirProfile("Rocket League Raw", maxHz);
  b4.left_stick.square = 1;
  b4.right_stick.square = 1;

  const b5 = createDefaultGameSirProfile("Shift Layer", maxHz);

  const defaultLight = createDefaultLightProfile();
  const defaultRing = createDefaultHomeRingConfig();

  const seededGames: GameSirPerGameProfile[] = [
    {
      id: "gs-apex",
      gameName: "Apex Legends",
      exeHint: "r5apex",
      modelId,
      bank: JSON.parse(JSON.stringify(b2)),
      light: JSON.parse(JSON.stringify(defaultLight)),
      homeRing: JSON.parse(JSON.stringify(defaultRing)),
      playtimeSec: 0,
      updatedAt: "Preset",
    },
    {
      id: "gs-val",
      gameName: "Valorant",
      exeHint: "valorant",
      modelId,
      bank: JSON.parse(JSON.stringify(b3)),
      light: JSON.parse(JSON.stringify(defaultLight)),
      homeRing: JSON.parse(JSON.stringify(defaultRing)),
      playtimeSec: 0,
      updatedAt: "Preset",
    },
    {
      id: "gs-rl",
      gameName: "Rocket League",
      exeHint: "rocketleague",
      modelId,
      bank: JSON.parse(JSON.stringify(b4)),
      light: JSON.parse(JSON.stringify(defaultLight)),
      homeRing: JSON.parse(JSON.stringify(defaultRing)),
      playtimeSec: 0,
      updatedAt: "Preset",
    },
  ];

  return {
    activeBank: 1,
    banks: { 1: b1, 2: b2, 3: b3, 4: b4, 5: b5 },
    extraPaddles: {
      L5: createDefaultBackButton(),
      R5: createDefaultBackButton(),
      C1: createDefaultBackButton(),
      C2: createDefaultBackButton(),
      C3: createDefaultBackButton(),
      C4: createDefaultBackButton(),
      T1: createDefaultBackButton(),
      T2: createDefaultBackButton(),
      T3: createDefaultBackButton(),
    },
    lightProfile: defaultLight,
    homeRing: defaultRing,
    lightPlaying: true,
    freezeFrame: 1,
    swapHomeProfileLed: false,
    dockSettings: {
      autoPower: true,
      sleepMinutes: 10,
      dockBrightness: 80,
    },
    triggerSync: {
      leftForce: false,
      leftSyncGrip: false,
      rightForce: false,
      rightSyncGrip: false,
    },
    stickResolutionShared: 12,
    stickResolutionLeft: 12,
    stickResolutionRight: 12,
    stickSensitivityLeft: 50,
    stickSensitivityRight: 50,
    dzPrecise: {
      lsStart: 5.0,
      lsEnd: 100.0,
      lsAntiStart: 0.0,
      rsStart: 5.0,
      rsEnd: 100.0,
      rsAntiStart: 0.0,
      ltStart: 5.0,
      ltEnd: 95.0,
      rtStart: 5.0,
      rtEnd: 95.0,
    },
    tarantulaAbxyLayout: "xbox",
    motionAim: createDefaultMotionBlock(2),
    motionTilt: createDefaultMotionBlock(1),
    autoSwitchEnabled: true,
    activeGameProfileId: null,
    gameProfiles: seededGames,
    calibration: {
      lxOffset: 0,
      lyOffset: 0,
      rxOffset: 0,
      ryOffset: 0,
      preErrorPct: 0,
      postErrorPct: 0,
      calibratedAt: null,
    },
    lastAimStats: null,
    ...(spec && spec.profileBankCount === 3 ? { activeBank: 1 } : {}),
  };
}

// ---------------------------------------------------------------------------
// Strictly Isolated Per-Model GameSir Storage (NEVER touches EasySMX!)
// ---------------------------------------------------------------------------

function hwStorageKey(modelId: string): string {
  return `voltgeist.gamesir.hw.v3.${modelId}`;
}

function studioStorageKey(modelId: string): string {
  return `voltgeist.gamesir.studio.v3.${modelId}`;
}

export function loadGameSirWorkspace(modelId: string): GameSirWorkspaceState {
  const def = createDefaultWorkspace(modelId);
  try {
    const raw = localStorage.getItem(hwStorageKey(modelId));
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<GameSirWorkspaceState>;
    return {
      ...def,
      ...parsed,
      banks: { ...def.banks, ...(parsed.banks ?? {}) },
      extraPaddles: { ...def.extraPaddles, ...(parsed.extraPaddles ?? {}) },
      lightProfile: parsed.lightProfile ? { ...def.lightProfile, ...parsed.lightProfile } : def.lightProfile,
      homeRing: parsed.homeRing ? { ...def.homeRing, ...parsed.homeRing } : def.homeRing,
      dockSettings: { ...def.dockSettings, ...(parsed.dockSettings ?? {}) },
      triggerSync: { ...def.triggerSync, ...(parsed.triggerSync ?? {}) },
      dzPrecise: { ...def.dzPrecise, ...(parsed.dzPrecise ?? {}) },
      motionAim: { ...def.motionAim, ...(parsed.motionAim ?? {}) },
      motionTilt: { ...def.motionTilt, ...(parsed.motionTilt ?? {}) },
      calibration: { ...def.calibration, ...(parsed.calibration ?? {}) },
    };
  } catch {
    return def;
  }
}

export function saveGameSirWorkspace(modelId: string, state: GameSirWorkspaceState): void {
  try {
    localStorage.setItem(hwStorageKey(modelId), JSON.stringify(state));
  } catch {
    // ignore storage quota
  }
}

export function loadGameSirStudioConfig(modelId: string): StudioConfigState {
  try {
    const raw = localStorage.getItem(studioStorageKey(modelId));
    if (raw) {
      return sanitizeStudioConfig(JSON.parse(raw));
    }
  } catch {
    // ignore
  }
  const base = createDefaultStudioConfig();
  const spec = getGameSirModelSpec(modelId);
  if (spec) {
    base.selectedMacroSlot = (spec.macroSlots[0] as StudioConfigState["selectedMacroSlot"]) ?? "L4";
    const maxHz = Math.max(...spec.pollRates);
    base.pcMode.pollingHz = maxHz >= 1000 ? 1000 : maxHz >= 750 ? 750 : maxHz >= 500 ? 500 : 250;
  }
  return base;
}

export function saveGameSirStudioConfig(modelId: string, config: StudioConfigState): void {
  try {
    localStorage.setItem(studioStorageKey(modelId), JSON.stringify(config));
  } catch {
    // ignore storage quota
  }
}

export function matchGameSirProfileForRunningGame(
  profiles: GameSirPerGameProfile[],
  runningTitleOrExe: string | null | undefined
): GameSirPerGameProfile | null {
  if (!runningTitleOrExe) return null;
  const hay = runningTitleOrExe.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!hay) return null;
  for (const p of profiles) {
    const nameKey = p.gameName.toLowerCase().replace(/[^a-z0-9]/g, "");
    const exeKey = p.exeHint.toLowerCase().replace(/[^a-z0-9]/g, "");
    if ((nameKey && hay.includes(nameKey)) || (exeKey && hay.includes(exeKey))) {
      return p;
    }
  }
  return null;
}

function keycodeFromLabel(label: string): number {
  const norm = label.trim().toLowerCase();
  const map: Record<string, number> = {
    "d-pad up": 1, "dpad up": 1, up: 1,
    "d-pad down": 2, "dpad down": 2, down: 2,
    "d-pad left": 3, "dpad left": 3, left: 3,
    "d-pad right": 4, "dpad right": 4, right: 4,
    lb: 5, l1: 5, rb: 6, r1: 6,
    l3: 7, ls: 7, r3: 8, rs: 8,
    a: 9, b: 10, x: 11, y: 12,
    home: 13, view: 14, back: 14, menu: 15, start: 15, capture: 16, share: 16,
    l4: 17, r4: 18, lt: 19, l2: 19, rt: 20, r2: 20,
    l5: 31, r5: 32,
  };
  return map[norm] ?? 0;
}

function sampleStudioCurvePoints(
  nodes: { x: number; y: number }[],
  npts: number
): [number, number][] {
  const xs = npts === 5 ? [0.165, 0.333, 0.5, 0.667, 0.835] : [0.16, 0.5, 0.84];
  return xs.map((xNorm) => {
    const yNorm = Math.max(0, Math.min(1, evaluateSplineJS(nodes, xNorm)));
    return [Math.round(xNorm * 255), Math.round(yNorm * 255)];
  });
}

function convertStudioMacroSteps(steps: StudioConfigState["macros"][MacroSlotId]): GameSirMacroStep[] {
  const out: GameSirMacroStep[] = [];
  if (!steps || steps.length === 0) return out;
  let i = 0;
  while (i < steps.length) {
    const s = steps[i];
    const kind = s.eventKind ?? (s.track === "Pause" || s.action === "Pause" ? "pause" : "tap");
    if (kind === "pause" || kind === "up") {
      i += 1;
      continue;
    }
    const code = keycodeFromLabel(s.action);
    if (code > 0) {
      let holdMs = Math.max(15, Math.min(5000, Math.round(s.durationMs || 50)));
      let delayMs = Math.max(0, Math.min(5000, Math.round(s.pauseMs || 40)));
      // Pair explicit Down -> Pause (hold) -> Up sequences cleanly
      if (kind === "down" && i + 1 < steps.length) {
        const next = steps[i + 1];
        const nextKind = next.eventKind ?? (next.track === "Pause" ? "pause" : "tap");
        if (nextKind === "pause") {
          holdMs = Math.max(15, Math.min(5000, Math.round(next.durationMs || holdMs)));
          i += 1;
        }
      }
      out.push({ key: code, hold_ms: holdMs, delay_ms: delayMs });
    }
    i += 1;
  }
  return out;
}

function toMotionWrite(b: GameSirMotionBlockState): GameSirMotionWrite {
  const xaxisCode = b.xaxisMode === "yaw" ? 1 : b.xaxisMode === "roll" ? 2 : 3;
  return {
    activation: b.activation,
    act_keys: [b.actButtons[0] ?? 0, b.actButtons[1] ?? 0, b.actButtons[2] ?? 0],
    x_axis_mode: xaxisCode,
    dz_start: Math.round(b.dzMin),
    dz_end: Math.round(b.dzMax),
    adz_start: Math.round(b.adzMin),
    adz_end: Math.round(b.adzMax),
    invert_roll: b.invertRoll,
    invert_y: b.invertY,
    invert_yaw: b.invertYaw,
    xy_scale: Math.round(b.xyScale),
    output: b.output,
    sensitivity: Math.round(b.sensitivity),
  };
}

/**
 * Merges 100% of every Studio tab (Overview, Buttons, Curves, Triggers, Macros, Vibration,
 * Home Ring / 4-Zone RGB, Gyro & Audio, Device) into one verified per-model GameSir hardware payload.
 */
export function buildGameSirFullApplyPayload(
  modelId: ControllerModelId,
  ecoMode: boolean,
  studioConfig: StudioConfigState,
  ws: GameSirWorkspaceState
): GameSirFullApplyPayload {
  const spec = getGameSirModelSpec(modelId);
  const bankNum = ws.activeBank;
  const activeBank = ws.banks[bankNum] ?? ws.banks[1];
  const stickNpts = spec?.stickCurvePoints ?? 3;
  const scale = Math.max(0, Math.min(100, studioConfig.vibration.masterIntensity)) / 100;

  // Merge remaps & 3-key chords from BOTH PS5ButtonsView (studioConfig.remaps) AND GameSirButtonsExtension
  const remapMap = new Map<string, [number, number, number]>();
  for (const [src, dst] of Object.entries(studioConfig.remaps)) {
    const code = src.toLowerCase() === dst.toLowerCase() ? 0 : keycodeFromLabel(dst);
    remapMap.set(src, [code, 0, 0]);
  }
  GAMESIR_BUTTON_NAMES.forEach((btnName, idx) => {
    const bm = activeBank.buttons[idx];
    if (bm && bm.map_enabled && bm.map_to[0] > 0) {
      remapMap.set(btnName, [bm.map_to[0], bm.map_to[1] ?? 0, bm.map_to[2] ?? 0]);
    }
  });

  // Merge turbo from BOTH studioConfig.turboHz AND GameSir hardware button slots
  const turboMap = new Map<string, number>();
  for (const [src, hz] of Object.entries(studioConfig.turboHz)) {
    if (hz > 0) turboMap.set(src, Math.min(30, Math.round(hz)));
  }
  GAMESIR_BUTTON_NAMES.forEach((btnName, idx) => {
    const bm = activeBank.buttons[idx];
    if (bm && bm.turbo_enabled && bm.turbo_speed > 0) {
      turboMap.set(btnName, Math.min(30, Math.round(bm.turbo_speed)));
    }
  });

  // Merge hardware macros across ALL extra buttons supported by this model
  const slotNames = spec?.macroSlots ?? ["L4", "R4"];
  const macros: GameSirPaddleMacroWrite[] = slotNames.map((slotName) => {
    const sSteps = convertStudioMacroSteps(studioConfig.macros[slotName as MacroSlotId] ?? []);
    const sMeta = studioConfig.macroSettings[slotName as MacroSlotId];
    const mode = sMeta?.playbackMode ?? "Once";
    return {
      slot_name: slotName,
      enabled: sSteps.length > 0,
      hold_to_trigger: mode === "Hold Loop" || Boolean(sMeta?.interruptOnRelease),
      loop_enabled: mode === "Hold Loop" || mode === "Toggle Loop",
      loop_ms: Math.max(0, Math.min(25500, Math.round(sMeta?.cooldownMs ?? 40))),
      steps: sSteps.slice(0, spec?.macroMaxSteps ?? 30),
    };
  });

  // Compute deadzones in tenths of % (0..1000): use 0.1% precision state on dzStep === 0.1 models (G7 Pro 8K / Tarantula),
  // otherwise take live Analog Studio values.
  const dzX10 = (pct: number) => Math.max(0, Math.min(1000, Math.round(pct * 10)));
  const isDzWide = spec?.dzStep === 0.1;
  const lsDzMin = isDzWide ? dzX10(ws.dzPrecise.lsStart) : dzX10(studioConfig.curves.l_stick.innerDeadzone);
  const lsDzMax = isDzWide ? dzX10(ws.dzPrecise.lsEnd) : dzX10(studioConfig.curves.l_stick.outerFull);
  const rsDzMin = isDzWide ? dzX10(ws.dzPrecise.rsStart) : dzX10(studioConfig.curves.r_stick.innerDeadzone);
  const rsDzMax = isDzWide ? dzX10(ws.dzPrecise.rsEnd) : dzX10(studioConfig.curves.r_stick.outerFull);
  const ltDzMin = isDzWide ? dzX10(ws.dzPrecise.ltStart) : dzX10(studioConfig.curves.lt.innerDeadzone);
  const ltDzMax = isDzWide ? dzX10(ws.dzPrecise.ltEnd) : dzX10(studioConfig.curves.lt.outerFull);
  const rtDzMin = isDzWide ? dzX10(ws.dzPrecise.rtStart) : dzX10(studioConfig.curves.rt.innerDeadzone);
  const rtDzMax = isDzWide ? dzX10(ws.dzPrecise.rtEnd) : dzX10(studioConfig.curves.rt.outerFull);

  // Merge Hair Trigger mode: honor GameSirTriggersExtension explicitly, or auto-enable Fixed hair trigger if PS5TriggerStopsView is on "Hair"
  const ltHairMode = activeBank.lt.hair_trigger.enabled
    ? activeBank.lt.hair_trigger.mode === 2 ? 2 : 1
    : studioConfig.triggerStopLevel.lt === "Hair" ? 2 : 0;
  const rtHairMode = activeBank.rt.hair_trigger.enabled
    ? activeBank.rt.hair_trigger.mode === 2 ? 2 : 1
    : studioConfig.triggerStopLevel.rt === "Hair" ? 2 : 0;

  return {
    model_id: modelId,
    bank: bankNum,
    eco_mode: ecoMode,
    polling_hz: reportRateCodeToHz(activeBank.fun.report_rate),
    stick_resolution_shared: spec?.stickResolutionMode === "shared" ? ws.stickResolutionShared : null,
    stick_resolution_l: spec?.stickResolutionMode === "independent" ? ws.stickResolutionLeft : null,
    stick_resolution_r: spec?.stickResolutionMode === "independent" ? ws.stickResolutionRight : null,
    stick_sens_l: spec?.hasStickSensitivity ? ws.stickSensitivityLeft : null,
    stick_sens_r: spec?.hasStickSensitivity ? ws.stickSensitivityRight : null,
    vib_left: Math.round(studioConfig.vibration.leftGrip * scale),
    vib_right: Math.round(studioConfig.vibration.rightGrip * scale),
    vib_trig_left: Math.round(studioConfig.vibration.leftTrigger * scale),
    vib_trig_right: Math.round(studioConfig.vibration.rightTrigger * scale),
    trig_force_l: ws.triggerSync.leftForce,
    trig_sync_l: ws.triggerSync.leftSyncGrip,
    trig_force_r: ws.triggerSync.rightForce,
    trig_sync_r: ws.triggerSync.rightSyncGrip,
    left_stick_raw: activeBank.left_stick.square === 1 || studioConfig.gate === "Square",
    right_stick_raw: activeBank.right_stick.square === 1 || studioConfig.gate === "Square",
    ls_invert_x: studioConfig.curves.l_stick.invertX,
    ls_invert_y: studioConfig.curves.l_stick.invertY,
    rs_invert_x: studioConfig.curves.r_stick.invertX,
    rs_invert_y: studioConfig.invertY || studioConfig.curves.r_stick.invertY,
    ls_dz_min_x10: lsDzMin,
    ls_dz_max_x10: lsDzMax,
    ls_adz_min_x10: dzX10(studioConfig.curves.l_stick.antiDeadzone || ws.dzPrecise.lsAntiStart || activeBank.left_stick.deadzone.anti_start),
    ls_adz_max_x10: 1000,
    rs_dz_min_x10: rsDzMin,
    rs_dz_max_x10: rsDzMax,
    rs_adz_min_x10: dzX10(studioConfig.curves.r_stick.antiDeadzone || ws.dzPrecise.rsAntiStart || activeBank.right_stick.deadzone.anti_start),
    rs_adz_max_x10: 1000,
    lt_dz_min_x10: ltDzMin,
    lt_dz_max_x10: ltDzMax,
    lt_adz_min_x10: dzX10(activeBank.lt.deadzone.anti_start),
    lt_adz_max_x10: 1000,
    rt_dz_min_x10: rtDzMin,
    rt_dz_max_x10: rtDzMax,
    rt_adz_min_x10: dzX10(activeBank.rt.deadzone.anti_start),
    rt_adz_max_x10: 1000,
    ls_curve_pts: sampleStudioCurvePoints(studioConfig.curves.l_stick.splineNodes, stickNpts),
    rs_curve_pts: sampleStudioCurvePoints(studioConfig.curves.r_stick.splineNodes, stickNpts),
    lt_curve_pts: sampleStudioCurvePoints(studioConfig.curves.lt.splineNodes, 3),
    rt_curve_pts: sampleStudioCurvePoints(studioConfig.curves.rt.splineNodes, 3),
    lt_hair_mode: ltHairMode,
    lt_hair_start: activeBank.lt.hair_trigger.start,
    lt_hair_end: activeBank.lt.hair_trigger.end,
    rt_hair_mode: rtHairMode,
    rt_hair_start: activeBank.rt.hair_trigger.start,
    rt_hair_end: activeBank.rt.hair_trigger.end,
    dpad_diagonal_lock: activeBank.fun.dpad_diagonal_lock,
    xinput_abxy_swap: activeBank.fun.xinput_abxy_swap,
    switch_abxy_swap: activeBank.fun.switch_abxy_swap || ws.tarantulaAbxyLayout === "switch",
    remaps: Array.from(remapMap.entries()),
    turbo_hz: Array.from(turboMap.entries()),
    macros,
    gyro_aim: spec?.hasGyro ? toMotionWrite(ws.motionAim) : null,
    gyro_tilt: spec?.hasGyro ? toMotionWrite(ws.motionTilt) : null,
    cyclone_light: spec?.lightingStyle === "cyclone_4zone" ? ws.lightProfile : null,
    cyclone_light_playing: ws.lightPlaying,
    cyclone_freeze_frame: ws.freezeFrame,
    home_ring: spec?.lightingStyle === "home_ring_8k" ? ws.homeRing : null,
    dock_auto_onoff: spec?.hasDockSettings && spec.lightingStyle === "none" ? ws.dockSettings.autoPower : null,
    dock_sleep_minutes: spec?.hasDockSettings && spec.lightingStyle === "none" ? ws.dockSettings.sleepMinutes : null,
    dock_led_brightness: spec?.hasDockSettings && spec.lightingStyle === "none" ? ws.dockSettings.dockBrightness : null,
  };
}
