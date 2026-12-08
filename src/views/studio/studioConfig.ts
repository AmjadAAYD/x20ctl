export type StudioVariant = "v027" | "ps5";

export type CurveChannelId = "l_stick" | "r_stick" | "lt" | "rt";
export type CurvePresetId = "default" | "quick" | "slow" | "smooth" | "fine";
export type MacroSlotId =
  | "M1"
  | "M2"
  | "M3"
  | "M4"
  | "M5"
  | "M6"
  | "L4"
  | "R4"
  | "L5"
  | "R5"
  | "C1"
  | "C2"
  | "C3"
  | "C4"
  | "T1"
  | "T2"
  | "T3";

export interface SplinePoint {
  x: number;
  y: number;
}

export interface ChannelCurveConfig {
  preset: CurvePresetId;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  innerDeadzone: number;
  outerFull: number;
  antiDeadzone: number;
  maxCap: number;
  splineNodes: SplinePoint[];
  deadzoneShape: "radial" | "axial" | "hybrid";
  antiDeadzoneAxial: number;
  gateMorph: number;
  rotationDeg: number;
  angleSnap: "off" | "four_way" | "eight_way";
  smoothing: number;
  invertX: boolean;
  invertY: boolean;
  sniperScale: number;
  autoSprintThreshold: number;
  dualStageThreshold: number;
}

export interface MacroStep {
  id: string;
  track: "Buttons" | "Left stick" | "Right stick" | "Triggers" | "Pause";
  action: string;
  startMs: number;
  durationMs: number;
  pauseMs?: number;
  eventKind?: "down" | "up" | "pause" | "tap";
  segment?: "press" | "hold" | "release";
  buttons?: string[];
  stickDir?: string;
  stickX?: number;
  stickY?: number;
  triggerDepth?: number;
}

export interface MacroSlotSettings {
  playbackMode:
    | "Once"
    | "Hold Loop"
    | "Toggle Loop"
    | "Segmented"
    | "Toggle Hold"
    | "Repeat N";
  repeatCount: number;
  speed: number;
  cooldownMs: number;
  humanJitterMs: number;
  interruptOnRelease: boolean;
  pcTriggerButton: string;
}

export interface SavedSetupEntry {
  id: string;
  name: string;
  author: string;
  gameTag: string;
  updatedAt: string;
}

export type EdgeSlotIndex = 1 | 2 | 3 | 4;
export type TriggerStopStage = "Full" | "Medium" | "Hair";

export type RgbHardwareMode = "Solid" | "Rainbow" | "Breathe" | "Cycle" | "Off" | "Battery";
export type RgbEffectKind =
  | "none"
  | "screen_ambient"
  | "audio_reactive"
  | "rainbow_wave"
  | "color_fade"
  | "color_jump"
  | "moonlight_pulse"
  | "ember_shimmer"
  | "dual_strobe"
  | "trigger_glow"
  | "stick_heat"
  | "button_flash"
  | "idle_sleep_dim";

export type ScreenTemplateId =
  | "obsidian_tag"
  | "cyber_horizon"
  | "pulse_wave"
  | "studio_ring"
  | "starfield_warp"
  | "plasma_halo";

export interface SavedRgbPreset {
  id: string;
  name: string;
  colorHex: string;
  effect: RgbEffectKind;
  brightness: number;
  palette: string[];
}

export interface RgbGameRule {
  gameExe: string;
  presetName: string;
}

export interface EdgeBankSnapshot {
  remaps?: StudioConfigState["remaps"];
  turboHz?: StudioConfigState["turboHz"];
  curves: StudioConfigState["curves"];
  gate?: StudioConfigState["gate"];
  shape?: StudioConfigState["shape"];
  invertY?: boolean;
  swapSticks?: boolean;
  macros?: StudioConfigState["macros"];
  macroSettings?: StudioConfigState["macroSettings"];
  vibration: StudioConfigState["vibration"];
  rgb: StudioConfigState["rgb"];
  triggerStopLevel: StudioConfigState["triggerStopLevel"];
  rapidTriggerMm: StudioConfigState["rapidTriggerMm"];
}

export interface StudioConfigState {
  remaps: Record<string, string>;
  turboHz: Record<string, number>;
  selectedCurveChannel: CurveChannelId;
  curves: Record<CurveChannelId, ChannelCurveConfig>;
  gate: "Circular" | "Square";
  shape: "Radial" | "Axial" | "Hybrid";
  verticalLookSpeed: number;
  velocitySmoothing: number;
  autoFixDrift: boolean;
  linkSticks: boolean;
  rawBypass: boolean;
  invertY: boolean;
  swapSticks: boolean;
  selectedMacroSlot: MacroSlotId;
  macros: Record<MacroSlotId, MacroStep[]>;
  macroSettings: Record<MacroSlotId, MacroSlotSettings>;
  vibration: {
    mode:
      | "Auto Hybrid"
      | "Music & Vocals"
      | "FPS & Action"
      | "Racing & Drift"
      | "RPG & Melee"
      | "Cinema & Film";
    musicMood: "Chill" | "Vocals" | "Club";
    comfort: "Feather" | "Balanced" | "Full Punch";
    masterIntensity: number;
    leftGrip: number;
    rightGrip: number;
    leftTrigger: number;
    rightTrigger: number;
    universalHaptics: boolean;
    blendMode: "Smart Blend" | "Audio Only" | "Game Only" | "Dual Layer";
    pcRumbleBoostPct: number;
    weaponRecoil: "Default" | "Pistol" | "SMG" | "Shotgun" | "Sniper";
    stereoCues: boolean;
    menuMute: boolean;
    autoDetectGames: boolean;
    askUnknownApps: boolean;
    appSurfacePct: number;
    appCombatPct: number;
    motorRoles: [string, string, string, string];
    selectedPatternId: string;
    patternStepMs: number;
    patternStrength: number;
    patternLoop: boolean;
    patternRamp: boolean;
    patternMatrix: number[][];
  };
  pcMode: {
    enabled: boolean;
    virtualTarget: "Xbox 360" | "DualSense" | "XInput Standard";
    pollingHz: 250 | 500 | 750 | 1000;
    rapidTrigger: boolean;
    snapTap: boolean;
    socdMode: "LastInputPriority" | "Neutral" | "FirstInputPriority";
    autoProfileSwitch: boolean;
    hidePhysicalPad: boolean;
    coPilotMirror: boolean;
    autoPauseOnDisconnect: boolean;
    tournamentMode: boolean;
    obsOverlay: boolean;
    radialWheel: boolean;
    gyroToMouse: boolean;
    gyroSensitivity: number;
    antiCheatAccepted: boolean;
    keyboardBindings: Record<string, string>;
    keyboardModes: Record<string, "Hold" | "Tap" | "Toggle" | "Turbo">;
    keyboardTurboHz: Record<string, number>;
  };
  rgb: {
    zone: "All Zones" | "Left Ring" | "Right Ring" | "Grip Strips";
    mode: RgbHardwareMode;
    effect: RgbEffectKind;
    colorHex: string;
    brightness: number;
    minBrightness: number;
    speed: number;
    cyclePeriodMs: number;
    stepIntervalMs: number;
    idleTimeoutSec: number;
    writeCap: number;
    palette: string[];
    audioStyle: "Auto" | "Spectrum" | "Beat Shift" | "Bass Fire" | "Aurora" | "Drop Strobe";
    audioSensitivity: number;
    beatFlashBoost: boolean;
    batteryColors: [string, string, string, string];
    matchAppTheme: boolean;
    playerColorSync: boolean;
    savedPresets: SavedRgbPreset[];
    gameRules: RgbGameRule[];
  };
  screen: {
    mode: "Telemetry Card" | "Custom Artwork" | "Clock & Battery" | "Off";
    template: ScreenTemplateId;
    labelText: string;
    accentHex: string;
    fitMode: "fill" | "fit";
    rotationDeg: 0 | 90 | 180 | 270;
    zoom: number;
    panX: number;
    panY: number;
    brightness: number;
    contrast: number;
    animated: boolean;
    fps: number;
    frameLimit: number;
    caption: string;
    customImageUrl: string | null;
  };
  mouseMode: {
    enabled: boolean;
    pointerSpeed: number;
    scrollSpeed: number;
    mappings: Record<string, string>;
    pointerStick: "Left" | "Right";
    acceleration: number;
    deadzone: number;
    precisionPct: number;
    scrollEnabled: boolean;
    scrollAccel: number;
    horizontalScroll: boolean;
    invertV: boolean;
    invertH: boolean;
    shortcutEnabled: boolean;
    chord1: string;
    chord2: string;
    holdMs: number;
    sourceSlot: "Automatic" | "XInput 1" | "XInput 2" | "XInput 3" | "XInput 4";
    turboRates: Record<string, number>;
  };
  setups: SavedSetupEntry[];
  dirtyCount: number;
  activeEdgeSlot: EdgeSlotIndex;
  edgeSlotNames: Record<EdgeSlotIndex, string>;
  edgeBankSnapshots?: Partial<Record<EdgeSlotIndex, EdgeBankSnapshot>>;
  triggerStopLevel: {
    lt: TriggerStopStage;
    rt: TriggerStopStage;
  };
  rapidTriggerMm: {
    ltActuation: number;
    ltRelease: number;
    rtActuation: number;
    rtRelease: number;
  };
  ambilightSync: boolean;
}

export const CURVE_PRESETS: Record<
  CurvePresetId,
  { label: string; p1x: number; p1y: number; p2x: number; p2y: number }
> = {
  default: { label: "Default", p1x: 33, p1y: 33, p2x: 67, p2y: 67 },
  quick: { label: "Quick", p1x: 22, p1y: 42, p2x: 56, p2y: 82 },
  slow: { label: "Slow", p1x: 42, p1y: 22, p2x: 78, p2y: 54 },
  smooth: { label: "Smooth", p1x: 38, p1y: 26, p2x: 64, p2y: 74 },
  fine: { label: "Fine", p1x: 46, p1y: 28, p2x: 74, p2y: 64 },
};

export function createDefaultStudioConfig(): StudioConfigState {
  const defaultCurve = (preset: CurvePresetId = "default"): ChannelCurveConfig => {
    const p = CURVE_PRESETS[preset];
    return {
      preset,
      ...p,
      innerDeadzone: 0,
      outerFull: 100,
      antiDeadzone: 0,
      maxCap: 100,
      splineNodes: [
        { x: 0, y: 0 },
        { x: p.p1x / 100, y: p.p1y / 100 },
        { x: p.p2x / 100, y: p.p2y / 100 },
        { x: 1, y: 1 },
      ],
      deadzoneShape: "radial",
      antiDeadzoneAxial: 0,
      gateMorph: 0,
      rotationDeg: 0,
      angleSnap: "off",
      smoothing: 0,
      invertX: false,
      invertY: false,
      sniperScale: 0.55,
      autoSprintThreshold: 0.88,
      dualStageThreshold: 0.72,
    };
  };

  const defaultMacroSettings = (): MacroSlotSettings => ({
    playbackMode: "Once",
    repeatCount: 2,
    speed: 1.0,
    cooldownMs: 40,
    humanJitterMs: 0,
    interruptOnRelease: false,
    pcTriggerButton: "",
  });

  return {
    remaps: {
      A: "A",
      B: "B",
      X: "X",
      Y: "Y",
      LB: "LB",
      RB: "RB",
      LT: "LT",
      RT: "RT",
      L3: "L3",
      R3: "R3",
      View: "View",
      Menu: "Menu",
      "D-pad Up": "D-pad Up",
      "D-pad Down": "D-pad Down",
      "D-pad Left": "D-pad Left",
      "D-pad Right": "D-pad Right",
    },
    turboHz: {},
    selectedCurveChannel: "l_stick",
    curves: {
      l_stick: defaultCurve("default"),
      r_stick: defaultCurve("default"),
      lt: defaultCurve("default"),
      rt: defaultCurve("default"),
    },
    gate: "Circular",
    shape: "Radial",
    verticalLookSpeed: 100,
    velocitySmoothing: 0,
    autoFixDrift: true,
    linkSticks: false,
    rawBypass: false,
    invertY: false,
    swapSticks: false,
    selectedMacroSlot: "M1",
    macros: {
      M1: [],
      M2: [],
      M3: [],
      M4: [],
      M5: [],
      M6: [],
      L4: [],
      R4: [],
      L5: [],
      R5: [],
      C1: [],
      C2: [],
      C3: [],
      C4: [],
      T1: [],
      T2: [],
      T3: [],
    },
    macroSettings: {
      M1: defaultMacroSettings(),
      M2: defaultMacroSettings(),
      M3: defaultMacroSettings(),
      M4: defaultMacroSettings(),
      M5: defaultMacroSettings(),
      M6: defaultMacroSettings(),
      L4: defaultMacroSettings(),
      R4: defaultMacroSettings(),
      L5: defaultMacroSettings(),
      R5: defaultMacroSettings(),
      C1: defaultMacroSettings(),
      C2: defaultMacroSettings(),
      C3: defaultMacroSettings(),
      C4: defaultMacroSettings(),
      T1: defaultMacroSettings(),
      T2: defaultMacroSettings(),
      T3: defaultMacroSettings(),
    },
    vibration: {
      mode: "Auto Hybrid",
      musicMood: "Vocals",
      comfort: "Balanced",
      masterIntensity: 85,
      leftGrip: 85,
      rightGrip: 85,
      leftTrigger: 75,
      rightTrigger: 75,
      universalHaptics: false,
      blendMode: "Smart Blend",
      pcRumbleBoostPct: 100,
      weaponRecoil: "Default",
      stereoCues: true,
      menuMute: true,
      autoDetectGames: true,
      askUnknownApps: false,
      appSurfacePct: 100,
      appCombatPct: 100,
      motorRoles: [
        "Auto (Neural AI)",
        "Auto (Neural AI)",
        "Auto (Neural AI)",
        "Auto (Neural AI)",
      ],
      selectedPatternId: "pat-heartbeat",
      patternStepMs: 115,
      patternStrength: 85,
      patternLoop: true,
      patternRamp: false,
      patternMatrix: [
        [85, 25, 65, 0, 0, 0, 0, 0],
        [85, 25, 65, 0, 0, 0, 0, 0],
        [0, 35, 0, 25, 0, 0, 0, 0],
        [0, 35, 0, 25, 0, 0, 0, 0],
      ],
    },
    pcMode: {
      enabled: false,
      virtualTarget: "Xbox 360",
      pollingHz: 1000,
      rapidTrigger: false,
      snapTap: false,
      socdMode: "LastInputPriority",
      autoProfileSwitch: true,
      hidePhysicalPad: true,
      coPilotMirror: false,
      autoPauseOnDisconnect: true,
      tournamentMode: false,
      obsOverlay: false,
      radialWheel: true,
      gyroToMouse: false,
      gyroSensitivity: 55,
      antiCheatAccepted: false,
      keyboardBindings: {},
      keyboardModes: {},
      keyboardTurboHz: {},
    },
    rgb: {
      zone: "All Zones",
      mode: "Solid",
      effect: "rainbow_wave",
      colorHex: "#3D8BFF",
      brightness: 70,
      minBrightness: 5,
      speed: 55,
      cyclePeriodMs: 4200,
      stepIntervalMs: 80,
      idleTimeoutSec: 60,
      writeCap: 0,
      palette: ["#00FFFF", "#FF00AA", "#3D8BFF"],
      audioStyle: "Auto",
      audioSensitivity: 65,
      beatFlashBoost: true,
      batteryColors: ["#EF4444", "#F59E0B", "#3B82F6", "#22C55E"],
      matchAppTheme: false,
      playerColorSync: false,
      savedPresets: [
        {
          id: "preset-cyber",
          name: "Cyberpunk Pulse",
          colorHex: "#00F0FF",
          effect: "rainbow_wave",
          brightness: 80,
          palette: ["#00FFFF", "#FF00FF", "#3A6CFF"],
        },
        {
          id: "preset-ember",
          name: "Ember Shimmer",
          colorHex: "#FF5500",
          effect: "ember_shimmer",
          brightness: 75,
          palette: ["#FF2200", "#FF8C00", "#FFB800"],
        },
      ],
      gameRules: [],
    },
    screen: {
      mode: "Custom Artwork",
      template: "obsidian_tag",
      labelText: "X20 PRO",
      accentHex: "#3D8BFF",
      fitMode: "fill",
      rotationDeg: 0,
      zoom: 1.0,
      panX: 0,
      panY: 0,
      brightness: 0,
      contrast: 1.0,
      animated: true,
      fps: 10,
      frameLimit: 24,
      caption: "X20 PRO",
      customImageUrl: null,
    },
    mouseMode: {
      enabled: false,
      pointerSpeed: 540,
      scrollSpeed: 12,
      pointerStick: "Right",
      acceleration: 1.35,
      deadzone: 8,
      precisionPct: 35,
      scrollEnabled: true,
      scrollAccel: 1.4,
      horizontalScroll: true,
      invertV: false,
      invertH: false,
      shortcutEnabled: true,
      chord1: "View",
      chord2: "Y",
      holdMs: 450,
      sourceSlot: "Automatic",
      turboRates: {
        A: 0,
        B: 0,
        X: 0,
        Y: 0,
      },
      mappings: {
        A: "Left Click",
        B: "Right Click",
        X: "Middle Click",
        Y: "Play / Pause",
        LB: "Browser Back",
        RB: "Browser Forward",
        LT: "Precision Slow",
        RT: "Left Click (Hold)",
        L3: "Mic Mute",
        R3: "Instant Replay",
        View: "Alt + Tab",
        Menu: "Escape",
        "D-pad Up": "Volume Up",
        "D-pad Down": "Volume Down",
        "D-pad Left": "Previous Track",
        "D-pad Right": "Next Track",
      },
    },
    setups: [],
    dirtyCount: 0,
    activeEdgeSlot: 1,
    edgeSlotNames: {
      1: "Default Tuning",
      2: "Competitive FPS",
      3: "Sim Racing",
      4: "Endurance",
    },
    triggerStopLevel: {
      lt: "Full",
      rt: "Full",
    },
    rapidTriggerMm: {
      ltActuation: 1.0,
      ltRelease: 0.4,
      rtActuation: 0.8,
      rtRelease: 0.3,
    },
    ambilightSync: false,
  };
}

const MACRO_PADDLE_KEYS = new Set(["M1", "M2", "M3", "M4", "M5", "M6"]);

/** Sanitizes a loaded StudioConfigState against defaults and strips invalid M1-M6 remap keys. */
export function sanitizeStudioConfig(raw: Partial<StudioConfigState> | null | undefined): StudioConfigState {
  const def = createDefaultStudioConfig();
  if (!raw || typeof raw !== "object") return def;
  const mergedRemaps: Record<string, string> = { ...def.remaps };
  if (raw.remaps && typeof raw.remaps === "object") {
    for (const [k, v] of Object.entries(raw.remaps)) {
      if (!MACRO_PADDLE_KEYS.has(k) && typeof v === "string") {
        mergedRemaps[k] = v;
      }
    }
  }
  const mergedTurbo: Record<string, number> = {};
  if (raw.turboHz && typeof raw.turboHz === "object") {
    for (const [k, v] of Object.entries(raw.turboHz)) {
      if (!MACRO_PADDLE_KEYS.has(k) && typeof v === "number" && v > 0) {
        mergedTurbo[k] = v;
      }
    }
  }
  return {
    ...def,
    ...raw,
    remaps: mergedRemaps,
    turboHz: mergedTurbo,
    curves: {
      l_stick: { ...def.curves.l_stick, ...(raw.curves?.l_stick ?? {}) },
      r_stick: { ...def.curves.r_stick, ...(raw.curves?.r_stick ?? {}) },
      lt: { ...def.curves.lt, ...(raw.curves?.lt ?? {}) },
      rt: { ...def.curves.rt, ...(raw.curves?.rt ?? {}) },
    },
    macros: { ...def.macros, ...(raw.macros ?? {}) },
    macroSettings: { ...def.macroSettings, ...(raw.macroSettings ?? {}) },
    vibration: { ...def.vibration, ...(raw.vibration ?? {}) },
    pcMode: {
      ...def.pcMode,
      ...(raw.pcMode ?? {}),
      keyboardBindings: { ...(raw.pcMode?.keyboardBindings ?? {}) },
      keyboardModes: { ...(raw.pcMode?.keyboardModes ?? {}) },
      keyboardTurboHz: { ...(raw.pcMode?.keyboardTurboHz ?? {}) },
    },
    rgb: { ...def.rgb, ...(raw.rgb ?? {}) },
    screen: { ...def.screen, ...(raw.screen ?? {}) },
    mouseMode: { ...def.mouseMode, ...(raw.mouseMode ?? {}) },
    edgeSlotNames: { ...def.edgeSlotNames, ...(raw.edgeSlotNames ?? {}) },
    triggerStopLevel: { ...def.triggerStopLevel, ...(raw.triggerStopLevel ?? {}) },
    rapidTriggerMm: { ...def.rapidTriggerMm, ...(raw.rapidTriggerMm ?? {}) },
    dirtyCount: 0,
  };
}

/**
 * Counts real semantic field changes between the working draft and the saved local baseline.
 * Never counts UI-only navigation selections or repeated slider drag ticks.
 */
export function countStudioConfigDiffs(
  current: StudioConfigState,
  baseline: StudioConfigState
): number {
  let diffs = 0;

  const remapKeys = new Set([...Object.keys(current.remaps), ...Object.keys(baseline.remaps)]);
  for (const k of remapKeys) {
    if ((current.remaps[k] ?? k) !== (baseline.remaps[k] ?? k)) diffs += 1;
  }
  const turboKeys = new Set([...Object.keys(current.turboHz), ...Object.keys(baseline.turboHz)]);
  for (const k of turboKeys) {
    if ((current.turboHz[k] ?? 0) !== (baseline.turboHz[k] ?? 0)) diffs += 1;
  }
  for (const ch of ["l_stick", "r_stick", "lt", "rt"] as const) {
    if (JSON.stringify(current.curves[ch]) !== JSON.stringify(baseline.curves[ch])) diffs += 1;
  }
  if (
    current.gate !== baseline.gate ||
    current.shape !== baseline.shape ||
    current.rawBypass !== baseline.rawBypass ||
    current.invertY !== baseline.invertY ||
    current.swapSticks !== baseline.swapSticks ||
    current.linkSticks !== baseline.linkSticks
  ) {
    diffs += 1;
  }
  for (const slot of ["M1", "M2", "M3", "M4", "M5", "M6"] as const) {
    if (
      JSON.stringify(current.macros[slot]) !== JSON.stringify(baseline.macros[slot]) ||
      JSON.stringify(current.macroSettings[slot]) !== JSON.stringify(baseline.macroSettings[slot])
    ) {
      diffs += 1;
    }
  }
  if (JSON.stringify(current.vibration) !== JSON.stringify(baseline.vibration)) diffs += 1;
  if (JSON.stringify(current.pcMode) !== JSON.stringify(baseline.pcMode)) diffs += 1;
  if (JSON.stringify(current.rgb) !== JSON.stringify(baseline.rgb)) diffs += 1;
  if (JSON.stringify(current.screen) !== JSON.stringify(baseline.screen)) diffs += 1;
  if (JSON.stringify(current.mouseMode) !== JSON.stringify(baseline.mouseMode)) diffs += 1;
  if (
    JSON.stringify(current.triggerStopLevel) !== JSON.stringify(baseline.triggerStopLevel) ||
    JSON.stringify(current.rapidTriggerMm) !== JSON.stringify(baseline.rapidTriggerMm)
  ) {
    diffs += 1;
  }
  if (
    current.activeEdgeSlot !== baseline.activeEdgeSlot ||
    JSON.stringify(current.edgeSlotNames) !== JSON.stringify(baseline.edgeSlotNames)
  ) {
    diffs += 1;
  }

  return diffs;
}

/**
 * Switches between memory banks 1-4 (keyboard shortcuts Alt+1..Alt+4),
 * saving the outgoing bank's tuning snapshot and loading distinct presets for each bank.
 */
export function switchEdgeBank(
  prev: StudioConfigState,
  targetBank: EdgeSlotIndex
): StudioConfigState {
  if (prev.activeEdgeSlot === targetBank) return prev;
  const snapshots: Partial<Record<EdgeSlotIndex, EdgeBankSnapshot>> = {
    ...(prev.edgeBankSnapshots ?? {}),
    [prev.activeEdgeSlot]: {
      remaps: { ...prev.remaps },
      turboHz: { ...prev.turboHz },
      curves: JSON.parse(JSON.stringify(prev.curves)),
      gate: prev.gate,
      shape: prev.shape,
      invertY: prev.invertY,
      swapSticks: prev.swapSticks,
      macros: JSON.parse(JSON.stringify(prev.macros)),
      macroSettings: JSON.parse(JSON.stringify(prev.macroSettings)),
      vibration: JSON.parse(JSON.stringify(prev.vibration)),
      rgb: JSON.parse(JSON.stringify(prev.rgb)),
      triggerStopLevel: { ...prev.triggerStopLevel },
      rapidTriggerMm: { ...prev.rapidTriggerMm },
    },
  };

  const existing = snapshots[targetBank];
  if (existing) {
    return {
      ...prev,
      activeEdgeSlot: targetBank,
      edgeBankSnapshots: snapshots,
      remaps: existing.remaps ? { ...existing.remaps } : prev.remaps,
      turboHz: existing.turboHz ? { ...existing.turboHz } : prev.turboHz,
      curves: JSON.parse(JSON.stringify(existing.curves)),
      gate: existing.gate ?? prev.gate,
      shape: existing.shape ?? prev.shape,
      invertY: existing.invertY ?? prev.invertY,
      swapSticks: existing.swapSticks ?? prev.swapSticks,
      macros: existing.macros ? JSON.parse(JSON.stringify(existing.macros)) : prev.macros,
      macroSettings: existing.macroSettings
        ? JSON.parse(JSON.stringify(existing.macroSettings))
        : prev.macroSettings,
      vibration: JSON.parse(JSON.stringify(existing.vibration)),
      rgb: JSON.parse(JSON.stringify(existing.rgb)),
      triggerStopLevel: { ...existing.triggerStopLevel },
      rapidTriggerMm: { ...existing.rapidTriggerMm },
      dirtyCount: prev.dirtyCount + 1,
    };
  }

  // Distinct first-visit starter tuning for each bank so switching with Alt+1..4 visibly works
  const mkNodes = (p1x: number, p1y: number, p2x: number, p2y: number) => [
    { x: 0, y: 0 },
    { x: p1x / 100, y: p1y / 100 },
    { x: p2x / 100, y: p2y / 100 },
    { x: 1, y: 1 },
  ];
  const bankStarter =
    targetBank === 2
      ? {
          curves: {
            ...prev.curves,
            l_stick: { ...prev.curves.l_stick, preset: "quick" as CurvePresetId, innerDeadzone: 3, p1x: 24, p1y: 44, p2x: 62, p2y: 84, splineNodes: mkNodes(24, 44, 62, 84) },
            r_stick: { ...prev.curves.r_stick, preset: "quick" as CurvePresetId, innerDeadzone: 2, p1x: 24, p1y: 44, p2x: 62, p2y: 84, splineNodes: mkNodes(24, 44, 62, 84) },
          },
          triggerStopLevel: { lt: "Hair" as TriggerStopStage, rt: "Hair" as TriggerStopStage },
          rapidTriggerMm: { ltActuation: 0.35, ltRelease: 0.15, rtActuation: 0.3, rtRelease: 0.12 },
          vibration: { ...prev.vibration, mode: "FPS & Action" as const, masterIntensity: 55, leftGrip: 55, rightGrip: 55 },
          rgb: { ...prev.rgb, colorHex: "#EF4444" },
        }
      : targetBank === 3
        ? {
            curves: {
              ...prev.curves,
              l_stick: { ...prev.curves.l_stick, preset: "default" as CurvePresetId, innerDeadzone: 1, p1x: 33, p1y: 33, p2x: 67, p2y: 67, splineNodes: mkNodes(33, 33, 67, 67) },
              r_stick: { ...prev.curves.r_stick, preset: "smooth" as CurvePresetId, innerDeadzone: 2, p1x: 28, p1y: 20, p2x: 72, p2y: 84, splineNodes: mkNodes(28, 20, 72, 84) },
            },
            triggerStopLevel: { lt: "Full" as TriggerStopStage, rt: "Full" as TriggerStopStage },
            rapidTriggerMm: { ltActuation: 1.0, ltRelease: 0.4, rtActuation: 1.0, rtRelease: 0.4 },
            vibration: { ...prev.vibration, mode: "Racing & Drift" as const, masterIntensity: 85, leftGrip: 85, rightGrip: 85 },
            rgb: { ...prev.rgb, colorHex: "#F59E0B" },
          }
        : targetBank === 4
          ? {
              curves: {
                ...prev.curves,
                l_stick: { ...prev.curves.l_stick, preset: "fine" as CurvePresetId, innerDeadzone: 4, p1x: 30, p1y: 16, p2x: 78, p2y: 62, splineNodes: mkNodes(30, 16, 78, 62) },
                r_stick: { ...prev.curves.r_stick, preset: "fine" as CurvePresetId, innerDeadzone: 4, p1x: 30, p1y: 16, p2x: 78, p2y: 62, splineNodes: mkNodes(30, 16, 78, 62) },
              },
              triggerStopLevel: { lt: "Medium" as TriggerStopStage, rt: "Medium" as TriggerStopStage },
              rapidTriggerMm: { ltActuation: 0.65, ltRelease: 0.25, rtActuation: 0.65, rtRelease: 0.25 },
              vibration: { ...prev.vibration, mode: "Music & Vocals" as const, masterIntensity: 70, leftGrip: 70, rightGrip: 70 },
              rgb: { ...prev.rgb, colorHex: "#A855F7" },
            }
          : {
              curves: prev.curves,
              triggerStopLevel: prev.triggerStopLevel,
              rapidTriggerMm: prev.rapidTriggerMm,
              vibration: prev.vibration,
              rgb: prev.rgb,
            };

  return {
    ...prev,
    activeEdgeSlot: targetBank,
    edgeBankSnapshots: snapshots,
    ...bankStarter,
    dirtyCount: prev.dirtyCount + 1,
  };
}
