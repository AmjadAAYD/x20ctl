import type { AgentProfilePatch } from "../bridge";
import {
  CURVE_PRESETS,
  createDefaultStudioConfig,
  type ChannelCurveConfig,
  type CurvePresetId,
  type RgbEffectKind,
  type RgbHardwareMode,
  type StudioConfigState,
} from "../views/studio/studioConfig";

export interface PhrasebookCategory {
  id: string;
  label: string;
  items: { label: string; prompt: string; hint: string }[];
}

export const HORIZON_PHRASEBOOK_GROUPS: PhrasebookCategory[] = [
  {
    id: "games",
    label: "Game Tunes",
    items: [
      { label: "Rocket League", prompt: "Tune for Rocket League", hint: "Square gate, 5% DZ, aerial snap" },
      { label: "Valorant / FPS", prompt: "Best Valorant setup", hint: "2% DZ, hair triggers, Rapid Trigger" },
      { label: "Forza Horizon 5", prompt: "Tune for Forza Horizon 5", hint: "Progressive throttle, smooth steering" },
      { label: "Elden Ring", prompt: "Tune for Elden Ring", hint: "Balanced camera curve, rich haptics" },
      { label: "Fighting Combos", prompt: "Tune for Street Fighter 6", hint: "Snap Tap SOCD, 35% trigger snap" },
    ],
  },
  {
    id: "sticks",
    label: "Aim & Sticks",
    items: [
      { label: "Tame Twitchy Aim", prompt: "My aim feels too twitchy", hint: "Precision curve (30,23,72,65)" },
      { label: "Smooth Tracking", prompt: "Make my sticks smooth", hint: "Fluid S-curve for camera sweeps" },
      { label: "Faster Turning", prompt: "Make my sticks faster", hint: "Snappy early response ramp" },
      { label: "Fix Stick Drift", prompt: "Fix my stick drift", hint: "8% drift guard + Diagnostics link" },
      { label: "Small Moves Ignored", prompt: "Small stick movements don't register", hint: "Adds 10% anti-deadzone pickup" },
      { label: "Square Gate On", prompt: "Turn square gate on", hint: "Full 100% diagonal corner output" },
    ],
  },
  {
    id: "triggers",
    label: "Triggers",
    items: [
      { label: "Hair Triggers", prompt: "Hair triggers for shooting", hint: "0% DZ, 40% full press + Rapid Trigger" },
      { label: "Racing Throttle", prompt: "Slow progressive triggers for racing", hint: "Full 0-100% analog pedal travel" },
      { label: "Zero Trigger DZ", prompt: "Remove dead zone on both triggers", hint: "Instant Hall trigger pickup" },
      { label: "RT Full at 45%", prompt: "Set right trigger full at 45", hint: "Shallow shooter pull on RT only" },
    ],
  },
  {
    id: "rgb",
    label: "RGB Lights",
    items: [
      { label: "Neon Purple", prompt: "Make my lights neon purple", hint: "Vibrant solid violet strips" },
      { label: "Dark Teal", prompt: "Make my lights dark teal", hint: "Deep oceanic teal glow" },
      { label: "Moonlight Pulse", prompt: "Set lights to moonlight pulse cyan", hint: "Ultra-dim midnight breathing glow" },
      { label: "Ambient Sync", prompt: "Turn on ambient screen sync", hint: "Matches live display colors" },
      { label: "Rainbow Wave", prompt: "Put rainbow wave on my lights", hint: "Smooth RGB spectrum sweep" },
      { label: "Lights Off", prompt: "Turn off my rgb lights", hint: "Blackout stealth mode" },
    ],
  },
  {
    id: "buttons",
    label: "Buttons & Turbo",
    items: [
      { label: "Swap A & B", prompt: "Swap A and B", hint: "Nintendo-style face swap" },
      { label: "Swap Bumpers", prompt: "Swap LB and RB", hint: "Exchange left and right shoulders" },
      { label: "Turbo X (12 Hz)", prompt: "Turbo on X at 12", hint: "Rapid-fire X at 12 presses/sec" },
      { label: "Jump on M1", prompt: "Put jump on M1", hint: "Binds rear paddle M1 to A" },
      { label: "Reset Curves", prompt: "Reset curves", hint: "Linear defaults, keep remaps" },
    ],
  },
  {
    id: "modes",
    label: "Modes & Help",
    items: [
      { label: "PC Mode On", prompt: "Turn on PC mode", hint: "Live 1000 Hz virtual pad runtime" },
      { label: "Mouse Mode On", prompt: "Turn mouse mode on", hint: "Control desktop pointer from couch" },
      { label: "Eco Battery Saver", prompt: "Eco battery saving", hint: "Zeroes rumble and RGB for endurance" },
      { label: "2.4 GHz + BLE Info", prompt: "Why do I need Bluetooth with the 2.4 GHz dongle?", hint: "How KeyLinker BLE sync works" },
      { label: "Open Diagnostics", prompt: "Open Diagnostics", hint: "Inspect live sticks, USB, and BLE" },
    ],
  },
];

const GHOST_COMPLETIONS: string[] = [
  "Tune for Rocket League",
  "Tune for Forza Horizon 5",
  "Tune for Elden Ring",
  "Best Valorant setup",
  "Make my lights neon purple",
  "Make my lights dark teal",
  "Make my lights warm white",
  "Make my sticks smooth",
  "Make my sticks faster",
  "My aim feels too twitchy",
  "My left stick drifts a little",
  "Hair triggers for shooting",
  "Slow progressive triggers for racing",
  "Set left stick deadzone to 5",
  "Set right stick deadzone to 4",
  "Set right trigger full at 45",
  "Set lights to moonlight pulse cyan",
  "Set lights to ambient screen sync",
  "Put rainbow wave on my lights",
  "Turn off my rgb lights",
  "Turn on PC mode",
  "Turn off PC mode",
  "Turn mouse mode on",
  "Turn square gate on",
  "Swap A and B",
  "Swap LB and RB",
  "Turbo on X at 12",
  "Turn off turbo on X",
  "Put jump on M1",
  "Small stick movements don't register",
  "Reset curves",
  "Reset everything",
  "Open Diagnostics",
  "Eco battery saving",
  "Why do I need Bluetooth with the 2.4 GHz dongle?",
];

export function suggestAgentGhostSuffix(typed: string): string {
  const clean = typed.trimStart();
  if (clean.length < 2 || clean.length > 90) return "";
  const lower = clean.toLowerCase();
  const match = GHOST_COMPLETIONS.find(
    (c) => c.toLowerCase().startsWith(lower) && c.length > clean.length
  );
  return match ? match.slice(clean.length) : "";
}

function normalizeCurvePreset(raw: string | null | undefined): CurvePresetId | null {
  if (!raw) return null;
  const k = raw.toLowerCase();
  if (k === "default" || k === "linear") return "default";
  if (k === "quick" || k === "instant" || k === "fast") return "quick";
  if (k === "slow" || k === "precision") return "slow";
  if (k === "smooth" || k === "balanced") return "smooth";
  if (k === "fine") return "fine";
  return null;
}

function applyCurvePoints(
  ch: ChannelCurveConfig,
  pts: [number, number, number, number]
): ChannelCurveConfig {
  const [p1x, p1y, p2x, p2y] = pts;
  return {
    ...ch,
    p1x,
    p1y,
    p2x,
    p2y,
    splineNodes: [
      { x: 0, y: 0 },
      { x: p1x / 100, y: p1y / 100 },
      { x: p2x / 100, y: p2y / 100 },
      { x: 1, y: 1 },
    ],
  };
}

function applyCurvePreset(ch: ChannelCurveConfig, preset: CurvePresetId): ChannelCurveConfig {
  const p = CURVE_PRESETS[preset];
  return applyCurvePoints({ ...ch, preset }, [p.p1x, p.p1y, p.p2x, p.p2y]);
}

function normalizeRgbMode(raw: string | null | undefined): RgbHardwareMode | null {
  if (!raw) return null;
  const k = raw.toLowerCase();
  if (k === "solid" || k === "static") return "Solid";
  if (k === "rainbow") return "Rainbow";
  if (k === "breathe" || k === "pulse") return "Breathe";
  if (k === "cycle") return "Cycle";
  if (k === "off") return "Off";
  if (k === "battery") return "Battery";
  return null;
}

const VALID_RGB_EFFECTS = new Set<RgbEffectKind>([
  "none",
  "screen_ambient",
  "audio_reactive",
  "rainbow_wave",
  "color_fade",
  "color_jump",
  "moonlight_pulse",
  "ember_shimmer",
  "dual_strobe",
  "trigger_glow",
  "stick_heat",
  "button_flash",
  "idle_sleep_dim",
]);

export interface AppliedPatchResult {
  next: StudioConfigState;
  rgbChanged: boolean;
  sideEffects: {
    pcMode?: boolean;
    mouseMode?: boolean;
    audioHaptics?: boolean;
    ecoMode?: boolean;
    openTab?: string;
  };
}

export function applyAgentPatchToStudioConfig(
  prev: StudioConfigState,
  patch: AgentProfilePatch
): AppliedPatchResult {
  const base: StudioConfigState = patch.reset_all ? createDefaultStudioConfig() : prev;
  const defaults = createDefaultStudioConfig();

  let lStick = patch.reset_curves ? defaults.curves.l_stick : base.curves.l_stick;
  let rStick = patch.reset_curves ? defaults.curves.r_stick : base.curves.r_stick;
  let lt = patch.reset_curves ? defaults.curves.lt : base.curves.lt;
  let rt = patch.reset_curves ? defaults.curves.rt : base.curves.rt;

  const presetId = normalizeCurvePreset(patch.curve_preset);
  if (presetId) {
    if (patch.left_curve_points || (!patch.right_curve_points && !patch.lt_curve_points && !patch.rt_curve_points)) {
      lStick = applyCurvePreset(lStick, presetId);
    }
    if (patch.right_curve_points || (!patch.left_curve_points && !patch.lt_curve_points && !patch.rt_curve_points)) {
      rStick = applyCurvePreset(rStick, presetId);
    }
  }

  if (patch.left_curve_points) lStick = applyCurvePoints(lStick, patch.left_curve_points);
  if (patch.right_curve_points) rStick = applyCurvePoints(rStick, patch.right_curve_points);
  if (patch.lt_curve_points) lt = applyCurvePoints(lt, patch.lt_curve_points);
  if (patch.rt_curve_points) rt = applyCurvePoints(rt, patch.rt_curve_points);

  if (patch.left_deadzone !== null && patch.left_deadzone !== undefined) {
    lStick = { ...lStick, innerDeadzone: patch.left_deadzone };
  }
  if (patch.right_deadzone !== null && patch.right_deadzone !== undefined) {
    rStick = { ...rStick, innerDeadzone: patch.right_deadzone };
  }
  if (patch.lt_deadzone !== null && patch.lt_deadzone !== undefined) {
    lt = { ...lt, innerDeadzone: patch.lt_deadzone };
  }
  if (patch.rt_deadzone !== null && patch.rt_deadzone !== undefined) {
    rt = { ...rt, innerDeadzone: patch.rt_deadzone };
  }
  if (patch.left_outer_full !== null && patch.left_outer_full !== undefined) {
    lStick = { ...lStick, outerFull: patch.left_outer_full };
  }
  if (patch.right_outer_full !== null && patch.right_outer_full !== undefined) {
    rStick = { ...rStick, outerFull: patch.right_outer_full };
  }
  if (patch.lt_outer_full !== null && patch.lt_outer_full !== undefined) {
    lt = { ...lt, outerFull: patch.lt_outer_full };
  }
  if (patch.rt_outer_full !== null && patch.rt_outer_full !== undefined) {
    rt = { ...rt, outerFull: patch.rt_outer_full };
  }
  if (patch.left_anti_deadzone !== null && patch.left_anti_deadzone !== undefined) {
    lStick = { ...lStick, antiDeadzone: patch.left_anti_deadzone };
  }
  if (patch.right_anti_deadzone !== null && patch.right_anti_deadzone !== undefined) {
    rStick = { ...rStick, antiDeadzone: patch.right_anti_deadzone };
  }

  const nextRemaps = { ...base.remaps, ...(patch.remaps ?? {}) };
  const nextTurbo = { ...base.turboHz };
  for (const [btn, hz] of Object.entries(patch.turbo_hz ?? {})) {
    if (hz <= 0) {
      delete nextTurbo[btn];
    } else {
      nextTurbo[btn] = hz;
    }
  }

  const mappedRgbMode = normalizeRgbMode(patch.rgb_mode);
  const mappedRgbEffect =
    patch.rgb_effect && VALID_RGB_EFFECTS.has(patch.rgb_effect as RgbEffectKind)
      ? (patch.rgb_effect as RgbEffectKind)
      : null;
  const rgbChanged = Boolean(
    mappedRgbMode !== null ||
      mappedRgbEffect !== null ||
      patch.rgb_color_hex !== null ||
      patch.rgb_brightness !== null ||
      patch.reset_all
  );

  const nextRgb = rgbChanged
    ? {
        ...base.rgb,
        mode: mappedRgbMode ?? base.rgb.mode,
        effect: mappedRgbEffect ?? base.rgb.effect,
        colorHex: patch.rgb_color_hex ?? base.rgb.colorHex,
        brightness:
          patch.rgb_brightness !== null && patch.rgb_brightness !== undefined
            ? patch.rgb_brightness
            : base.rgb.brightness,
      }
    : base.rgb;

  const next: StudioConfigState = {
    ...base,
    gate: patch.gate === "Square" ? "Square" : patch.gate === "Circular" ? "Circular" : base.gate,
    remaps: nextRemaps,
    turboHz: nextTurbo,
    curves: {
      l_stick: lStick,
      r_stick: rStick,
      lt,
      rt,
    },
    pcMode: {
      ...base.pcMode,
      enabled:
        patch.pc_mode_enabled !== null && patch.pc_mode_enabled !== undefined
          ? patch.pc_mode_enabled
          : base.pcMode.enabled,
      rapidTrigger:
        patch.rapid_trigger !== null && patch.rapid_trigger !== undefined
          ? patch.rapid_trigger
          : base.pcMode.rapidTrigger,
      snapTap:
        patch.snap_tap !== null && patch.snap_tap !== undefined
          ? patch.snap_tap
          : base.pcMode.snapTap,
      gyroToMouse:
        patch.gyro_to_mouse !== null && patch.gyro_to_mouse !== undefined
          ? patch.gyro_to_mouse
          : base.pcMode.gyroToMouse,
    },
    mouseMode: {
      ...base.mouseMode,
      enabled:
        patch.mouse_mode_enabled !== null && patch.mouse_mode_enabled !== undefined
          ? patch.mouse_mode_enabled
          : base.mouseMode.enabled,
    },
    vibration: {
      ...base.vibration,
      masterIntensity:
        patch.vibration_pct !== null && patch.vibration_pct !== undefined
          ? patch.vibration_pct
          : base.vibration.masterIntensity,
      universalHaptics:
        patch.audio_haptics_enabled !== null && patch.audio_haptics_enabled !== undefined
          ? patch.audio_haptics_enabled
          : base.vibration.universalHaptics,
    },
    rgb: nextRgb,
    dirtyCount: base.dirtyCount + 1,
  };

  return {
    next,
    rgbChanged,
    sideEffects: {
      pcMode:
        patch.pc_mode_enabled !== null && patch.pc_mode_enabled !== undefined
          ? patch.pc_mode_enabled
          : undefined,
      mouseMode:
        patch.mouse_mode_enabled !== null && patch.mouse_mode_enabled !== undefined
          ? patch.mouse_mode_enabled
          : undefined,
      audioHaptics:
        patch.audio_haptics_enabled !== null && patch.audio_haptics_enabled !== undefined
          ? patch.audio_haptics_enabled
          : undefined,
      ecoMode:
        patch.eco_mode !== null && patch.eco_mode !== undefined ? patch.eco_mode : undefined,
      openTab: patch.open_tab ?? undefined,
    },
  };
}
