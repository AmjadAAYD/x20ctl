import type { ControllerModelId } from "../bridge";

export type GameSirLightingStyle = "cyclone_4zone" | "home_ring_8k" | "none";
export type GameSirMotorLayout = "dual_grip" | "quad_impulse" | "hd_rumble";
export type GameSirGyroStyle = "full_8k" | "compact_cyclone" | "nexus_pc" | "none";
export type GameSirStickResMode = "shared" | "independent" | "none";

export interface GameSirModelSpec {
  id: ControllerModelId;
  displayName: string;
  shortName: string;
  officialApp: "GameSir Connect" | "GameSir Nexus";
  platforms: string[];
  layoutStyle: "asymmetric" | "symmetrical";
  lightingStyle: GameSirLightingStyle;
  lightingSpecLabel: string;
  motorLayout: GameSirMotorLayout;
  motorCount: 2 | 4;
  hasTriggerMotors: boolean;
  hasTriggerSyncFlags: boolean;
  hasGyro: boolean;
  gyroStyle: GameSirGyroStyle;
  hasShiftLayer: boolean;
  profileBankCount: 3 | 4;
  pollRates: number[];
  dzStep: 0.1 | 1;
  stickCurvePoints: 3 | 5;
  stickResolutionMode: GameSirStickResMode;
  hasStickSensitivity: boolean;
  hasHairTriggerThresholds: boolean;
  hasPhysicalTriggerStops: boolean;
  hasDpadSwapAndLock: boolean;
  hasHardwareMacros: boolean;
  macroMaxSteps: number;
  supportsStickDirMacros: boolean;
  macroSlots: string[];
  hasDockSettings: boolean;
  hasBattery: boolean;
  hasAudioJack: boolean;
  hasNfc: boolean;
  hasRotatingAbxy: boolean;
  transportSummary: string;
  identityBadges: string[];
  notes: string;
}

export const GAMESIR_MODEL_SPECS: Record<string, GameSirModelSpec> = {
  gamesir_g7_pro_8k: {
    id: "gamesir_g7_pro_8k",
    displayName: "GameSir G7 Pro 8K",
    shortName: "G7 Pro 8K PC",
    officialApp: "GameSir Connect",
    platforms: ["PC"],
    layoutStyle: "asymmetric",
    lightingStyle: "home_ring_8k",
    lightingSpecLabel: "4-Quadrant Home Ring + Dock LED",
    motorLayout: "dual_grip",
    motorCount: 2,
    hasTriggerMotors: false,
    hasTriggerSyncFlags: false,
    hasGyro: true,
    gyroStyle: "full_8k",
    hasShiftLayer: true,
    profileBankCount: 4,
    pollRates: [250, 500, 1000, 2000, 4000, 8000],
    dzStep: 0.1,
    stickCurvePoints: 5,
    stickResolutionMode: "shared",
    hasStickSensitivity: false,
    hasHairTriggerThresholds: true,
    hasPhysicalTriggerStops: true,
    hasDpadSwapAndLock: true,
    hasHardwareMacros: true,
    macroMaxSteps: 31,
    supportsStickDirMacros: true,
    macroSlots: ["L4", "R4", "L5", "R5"],
    hasDockSettings: true,
    hasBattery: true,
    hasAudioJack: true,
    hasNfc: false,
    hasRotatingAbxy: false,
    transportSummary: "USB Wired · 2.4 GHz Receiver (up to 8000 Hz)",
    identityBadges: [
      "PC Esports 8000 Hz",
      "0.1% 16-Bit Deadzones",
      "4-Quad Home Ring + Dock",
      "L4/R4 + L5/R5 · 6-Axis Aim+Tilt",
    ],
    notes: "High-rate PC esports engine with 16-bit 0.1% analog deadzones, 5-point hardware curves, shared stick resolution, Aim+Tilt 3-button gyro, and 4-quadrant Home Ring.",
  },
  gamesir_g7_pro: {
    id: "gamesir_g7_pro",
    displayName: "GameSir G7 Pro",
    shortName: "G7 Pro Tri-Mode",
    officialApp: "GameSir Nexus",
    platforms: ["PC", "Xbox", "Android"],
    layoutStyle: "asymmetric",
    lightingStyle: "none",
    lightingSpecLabel: "No Controller RGB (Dock Status LED)",
    motorLayout: "quad_impulse",
    motorCount: 4,
    hasTriggerMotors: true,
    hasTriggerSyncFlags: true,
    hasGyro: true,
    gyroStyle: "nexus_pc",
    hasShiftLayer: false,
    profileBankCount: 4,
    pollRates: [250, 500, 1000],
    dzStep: 1,
    stickCurvePoints: 3,
    stickResolutionMode: "independent",
    hasStickSensitivity: true,
    hasHairTriggerThresholds: false,
    hasPhysicalTriggerStops: true,
    hasDpadSwapAndLock: true,
    hasHardwareMacros: false,
    macroMaxSteps: 32,
    supportsStickDirMacros: false,
    macroSlots: ["L4", "R4", "L5", "R5"],
    hasDockSettings: true,
    hasBattery: true,
    hasAudioJack: true,
    hasNfc: false,
    hasRotatingAbxy: false,
    transportSummary: "USB Wired · 2.4 GHz Receiver · Bluetooth (Android)",
    identityBadges: [
      "Xbox + PC Tri-Mode",
      "4-Motor Impulse Triggers + Sync",
      "Independent L/R Resolution & Sens",
      "Charging Dock Power & Brightness",
    ],
    notes: "Tri-mode Xbox/PC controller with 4 independent grip + impulse trigger motors, Force/Sync trigger rumble flags, independent L/R stick resolution and sensitivity, and dock brightness controls.",
  },
  gamesir_cyclone_2: {
    id: "gamesir_cyclone_2",
    displayName: "GameSir Cyclone 2",
    shortName: "Cyclone 2",
    officialApp: "GameSir Connect",
    platforms: ["PC", "Switch", "Android", "iOS"],
    layoutStyle: "asymmetric",
    lightingStyle: "cyclone_4zone",
    lightingSpecLabel: "4-Zone Keyframe RGB (Grips, Profile, Home)",
    motorLayout: "dual_grip",
    motorCount: 2,
    hasTriggerMotors: false,
    hasTriggerSyncFlags: false,
    hasGyro: true,
    gyroStyle: "compact_cyclone",
    hasShiftLayer: true,
    profileBankCount: 4,
    pollRates: [250, 500, 1000],
    dzStep: 1,
    stickCurvePoints: 3,
    stickResolutionMode: "none",
    hasStickSensitivity: false,
    hasHairTriggerThresholds: true,
    hasPhysicalTriggerStops: true,
    hasDpadSwapAndLock: true,
    hasHardwareMacros: true,
    macroMaxSteps: 30,
    supportsStickDirMacros: false,
    macroSlots: ["L4", "R4"],
    hasDockSettings: true,
    hasBattery: true,
    hasAudioJack: true,
    hasNfc: false,
    hasRotatingAbxy: false,
    transportSummary: "USB Wired · 2.4 GHz Receiver · Bluetooth",
    identityBadges: [
      "4-Zone 8-Keyframe RGB Engine",
      "Audio-Reactive + Raise-to-Wake",
      "Mag-Res TMR + 2-Stage Stops",
      "Shift Layer (Bank 5) · 30-Step Macros",
    ],
    notes: "Full 4-zone Bank 0x20 keyframe lighting (Left Grip, Right Grip, Profile, Home), audio-reactive LEDs, Shift Layer (Bank 5), Aim+Tilt gyro with directional macros, and 30-step L4/R4 macros.",
  },
  gamesir_tarantula_pro_8k: {
    id: "gamesir_tarantula_pro_8k",
    displayName: "GameSir Tarantula Pro 8K",
    shortName: "Tarantula Pro 8K",
    officialApp: "GameSir Connect",
    platforms: ["PC", "Switch", "Android", "iOS"],
    layoutStyle: "symmetrical",
    lightingStyle: "none",
    lightingSpecLabel: "Chassis LED (Hardware Controlled)",
    motorLayout: "hd_rumble",
    motorCount: 2,
    hasTriggerMotors: false,
    hasTriggerSyncFlags: false,
    hasGyro: true,
    gyroStyle: "full_8k",
    hasShiftLayer: true,
    profileBankCount: 4,
    pollRates: [250, 500, 1000, 2000, 4000, 8000],
    dzStep: 0.1,
    stickCurvePoints: 5,
    stickResolutionMode: "none",
    hasStickSensitivity: false,
    hasHairTriggerThresholds: true,
    hasPhysicalTriggerStops: true,
    hasDpadSwapAndLock: true,
    hasHardwareMacros: true,
    macroMaxSteps: 32,
    supportsStickDirMacros: true,
    macroSlots: ["L4", "R4", "C1", "C2", "C3", "C4", "T1", "T2", "T3"],
    hasDockSettings: false,
    hasBattery: false,
    hasAudioJack: false,
    hasNfc: true,
    hasRotatingAbxy: true,
    transportSummary: "USB Wired Esports (8000 Hz PC/Xbox Mode 0x103D)",
    identityBadges: [
      "Symmetrical PS Layout · 8000 Hz",
      "9 Extra Buttons (L4/R4/C1-C4/T1-T3)",
      "Rotating Xbox/Switch ABXY Gear",
      "HD Rumble + Built-in Switch NFC",
    ],
    notes: "Symmetrical wired esports controller with 9 programmable macro buttons (32 steps + stick directions), rotating Xbox/Switch ABXY mechanism, HD Rumble, Switch NFC, and 0.1% 16-bit analog shaping.",
  },
  gamesir_g7_se: {
    id: "gamesir_g7_se",
    displayName: "GameSir G7 SE",
    shortName: "G7 SE",
    officialApp: "GameSir Nexus",
    platforms: ["PC", "Xbox"],
    layoutStyle: "asymmetric",
    lightingStyle: "none",
    lightingSpecLabel: "No RGB Equipped",
    motorLayout: "quad_impulse",
    motorCount: 4,
    hasTriggerMotors: true,
    hasTriggerSyncFlags: false,
    hasGyro: false,
    gyroStyle: "none",
    hasShiftLayer: false,
    profileBankCount: 3,
    pollRates: [250, 500, 1000],
    dzStep: 1,
    stickCurvePoints: 3,
    stickResolutionMode: "none",
    hasStickSensitivity: true,
    hasHairTriggerThresholds: false,
    hasPhysicalTriggerStops: false,
    hasDpadSwapAndLock: false,
    hasHardwareMacros: false,
    macroMaxSteps: 32,
    supportsStickDirMacros: false,
    macroSlots: ["L4", "R4"],
    hasDockSettings: false,
    hasBattery: false,
    hasAudioJack: true,
    hasNfc: false,
    hasRotatingAbxy: false,
    transportSummary: "USB Wired Only (Xbox GIP / PC 1000 Hz)",
    identityBadges: [
      "Wired Xbox + PC · 1000 Hz",
      "Hall Effect Sticks (Raw Mode)",
      "4-Motor Impulse Triggers",
      "3 Onboard Profiles · L4/R4 Locks",
    ],
    notes: "Wired Xbox/PC controller featuring 3 onboard profiles, 0% deadzone Raw Hall Effect sticks, Hair Trigger mode, 4-motor impulse vibration, L4/R4 lockable paddles, and 3.5mm headset audio.",
  },
};

export function getGameSirModelSpec(modelId: string | undefined | null): GameSirModelSpec | null {
  if (!modelId) return null;
  return GAMESIR_MODEL_SPECS[modelId] ?? null;
}
