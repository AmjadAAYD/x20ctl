import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  backend,
  isGameSirModel,
  type DiscoveryPreset,
  type GameEntry,
  type GameSirLiveState,
  type PlayerSlot,
} from "../../bridge";
import { playCue } from "../../audio";
import { formatSlotTransport } from "../../components/HardwareRender";
import { useFocusModeLock } from "../../lib/focusMode";
import { tr } from "../../i18n";
import { getGameSirModelSpec } from "../../lib/gamesirModels";
import {
  buildGameSirFullApplyPayload,
  loadGameSirWorkspace,
  matchGameSirProfileForRunningGame,
  reportRateCodeToHz,
  saveGameSirWorkspace,
  type GameSirWorkspaceState,
} from "../../lib/gamesirStorage";
import type { StudioConfigState } from "../studio/studioConfig";
import {
  PS5ButtonsView,
  PS5CurvesView,
  PS5QuickProfilesView,
  PS5TriggerStopsView,
} from "./PS5ControlsAndCurves";
import {
  PS5HapticsView,
  PS5MacrosView,
  PS5RgbView,
  PS5ScreenView,
} from "./PS5MacrosAndHaptics";
import {
  PS5HardwareView,
  PS5MouseView,
  PS5PcModeView,
  PS5SetupsView,
} from "./PS5SystemViews";
import { PS5KeyboardView } from "./PS5KeyboardView";
import {
  GameSirButtonsExtension,
  GameSirCurvesExtension,
  GameSirDeviceExtension,
  GameSirOverviewExtension,
  GameSirTriggersExtension,
  GameSirVibrationExtension,
} from "./GameSirModules";
import {
  GameSirGameProfilesTab,
  GameSirLightingTab,
  GameSirMotionAudioTab,
  GameSirPrecisionLabTab,
} from "./GameSirAdvancedTabs";

export type PS5StudioCategory =
  | "profiles"
  | "game_profiles"
  | "buttons"
  | "curves"
  | "triggers"
  | "macros"
  | "haptics"
  | "rgb"
  | "motion"
  | "precision_lab"
  | "screen"
  | "pcmode"
  | "keyboard"
  | "mouse"
  | "hardware"
  | "setups";

interface PS5StudioWorkspaceProps {
  slot: PlayerSlot;
  featuredGame: GameEntry | null;
  games?: GameEntry[];
  currentlyPlayingGame?: string | null;
  category: PS5StudioCategory;
  language?: string;
  onSelectCategory: (cat: PS5StudioCategory) => void;
  onOpenCommunity: () => void;
  presets: DiscoveryPreset[];
  studioConfig: StudioConfigState;
  onUpdateConfig: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onApplyConfig?: () => void;
  onToggleEco: () => void;
  onOpenEcoDetails?: () => void;
}

const RIBBON_TABS: { id: PS5StudioCategory; labelKey: string; customLabel?: string; ecoLockable?: boolean; gamesirOnly?: boolean }[] = [
  { id: "profiles", labelKey: "overview" },
  { id: "game_profiles", labelKey: "game_profiles", gamesirOnly: true },
  { id: "buttons", labelKey: "buttons" },
  { id: "curves", labelKey: "curves" },
  { id: "triggers", labelKey: "triggers" },
  { id: "macros", labelKey: "macros" },
  { id: "haptics", labelKey: "vibration", ecoLockable: true },
  { id: "rgb", labelKey: "rgb", ecoLockable: true },
  { id: "motion", labelKey: "motion", gamesirOnly: true },
  { id: "precision_lab", labelKey: "precision_lab", gamesirOnly: true },
  { id: "screen", labelKey: "screen", ecoLockable: true },
  { id: "pcmode", labelKey: "pcmode" },
  { id: "keyboard", labelKey: "keyboard" },
  { id: "mouse", labelKey: "mouse" },
  { id: "hardware", labelKey: "device" },
  { id: "setups", labelKey: "setups" },
];

export function getVisiblePs5StudioTabs(
  slot: PlayerSlot | null | undefined,
  pcModeEnabled = false
) {
  const gs = isGameSirModel(slot?.model_id);
  const gsSpec = gs ? getGameSirModelSpec(slot?.model_id) : null;
  return RIBBON_TABS.filter((tab) => {
    if (tab.gamesirOnly && !gs) return false;
    if (tab.id === "rgb") {
      if (gsSpec) return gsSpec.lightingStyle !== "none";
      if (slot && !slot.has_rgb) return false;
    }
    if (tab.id === "motion" && gsSpec && !gsSpec.hasGyro) return false;
    if (tab.id === "screen" && slot && !slot.has_screen) return false;
    if (tab.id === "keyboard" && !pcModeEnabled) return false;
    return true;
  });
}

function RailCategoryIcon({ id, active }: { id: PS5StudioCategory; active: boolean }) {
  const stroke = active ? "#FFFFFF" : "rgba(186, 206, 238, 0.72)";
  const common = {
    width: 17,
    height: 17,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke,
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    style: { flexShrink: 0 },
  };
  switch (id) {
    case "profiles":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
        </svg>
      );
    case "game_profiles":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="M7 10h4M9 8v4M15 11h.01M17 9h.01" />
        </svg>
      );
    case "buttons":
      return (
        <svg {...common}>
          <circle cx="12" cy="6" r="2.2" />
          <circle cx="12" cy="18" r="2.2" />
          <circle cx="6" cy="12" r="2.2" />
          <circle cx="18" cy="12" r="2.2" />
        </svg>
      );
    case "curves":
      return (
        <svg {...common}>
          <path d="M4 19V5" />
          <path d="M4 19H20" />
          <path d="M5 18C9 17 11 9 19 6" />
        </svg>
      );
    case "triggers":
      return (
        <svg {...common}>
          <path d="M5 7h14v5a7 7 0 0 1-7 7H8a3 3 0 0 1-3-3V7Z" />
          <path d="M9 11h6" />
        </svg>
      );
    case "macros":
      return (
        <svg {...common}>
          <path d="M4 7h6" />
          <path d="M4 12h12" />
          <path d="M4 17h9" />
          <circle cx="18" cy="17" r="2.5" />
        </svg>
      );
    case "haptics":
      return (
        <svg {...common}>
          <path d="M4 12h2l2-5 3 10 2-6 2 3h5" />
        </svg>
      );
    case "rgb":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="7" />
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      );
    case "motion":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <ellipse cx="12" cy="12" rx="8" ry="3.2" />
          <path d="M12 4v16" />
        </svg>
      );
    case "precision_lab":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
      );
    case "screen":
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="12" rx="3" />
          <path d="M8 12h8" />
        </svg>
      );
    case "pcmode":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="12" rx="2.5" />
          <path d="M8 20h8" />
          <path d="M12 16v4" />
        </svg>
      );
    case "keyboard":
      return (
        <svg {...common}>
          <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
          <path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01" />
          <path d="M7.5 14h9" />
        </svg>
      );
    case "mouse":
      return (
        <svg {...common}>
          <rect x="7" y="3" width="10" height="18" rx="5" />
          <path d="M12 7v3" />
        </svg>
      );
    case "hardware":
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "setups":
      return (
        <svg {...common}>
          <path d="M6 4h9l4 4v12H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
          <path d="M9 14h6" />
        </svg>
      );
  }
}

function getCategorySummary(
  id: PS5StudioCategory,
  slot: PlayerSlot,
  cfg: StudioConfigState,
  gsWs: GameSirWorkspaceState | null
): string {
  const gsSpec = getGameSirModelSpec(slot.model_id);
  const bankName = cfg.edgeSlotNames[cfg.activeEdgeSlot] ?? `Bank ${cfg.activeEdgeSlot}`;
  const remapCount = Object.entries(cfg.remaps).filter(([k, v]) => k !== v).length;
  const macroTotalSteps = Object.values(cfg.macros).reduce((a, m) => a + m.length, 0);
  switch (id) {
    case "profiles":
      return gsWs && gsSpec
        ? `Bank ${gsWs.activeBank} · ${reportRateCodeToHz(gsWs.banks[gsWs.activeBank].fun.report_rate)} Hz`
        : `Bank ${cfg.activeEdgeSlot} · ${bankName}`;
    case "game_profiles":
      return gsWs
        ? `${gsWs.gameProfiles.length} games · ${gsWs.autoSwitchEnabled ? "Auto-Switch ON" : "Manual"}`
        : "Per-game profiles";
    case "buttons":
      return gsSpec?.hasRotatingAbxy
        ? `${gsSpec.macroSlots.length} extra · ${gsWs?.tarantulaAbxyLayout === "switch" ? "Switch" : "Xbox"}`
        : remapCount > 0
          ? `${remapCount} remapped`
          : "Native layout";
    case "curves":
      return gsSpec
        ? `${gsWs ? reportRateCodeToHz(gsWs.banks[gsWs.activeBank].fun.report_rate) : Math.max(...gsSpec.pollRates)} Hz · ${cfg.curves.r_stick.preset}`
        : `${cfg.curves.l_stick.preset} · ${cfg.curves.l_stick.innerDeadzone}% DZ`;
    case "triggers":
      return `LT ${cfg.triggerStopLevel.lt} · RT ${cfg.triggerStopLevel.rt}`;
    case "macros":
      return `${slot.macro_slots.length} paddles · ${macroTotalSteps} steps`;
    case "haptics":
      return slot.eco_mode ? "Eco locked" : `${slot.motor_count}M · ${cfg.vibration.masterIntensity}%`;
    case "rgb":
      if (slot.eco_mode) return "Eco locked";
      if (gsSpec?.lightingStyle === "home_ring_8k" && gsWs) {
        return `4-Quad Home Ring · ${gsWs.homeRing.brightness}%`;
      }
      if (gsSpec?.lightingStyle === "cyclone_4zone" && gsWs) {
        return `4-Zone Slot ${gsWs.lightProfile.active_animation + 1}`;
      }
      return `${cfg.rgb.mode} · ${cfg.rgb.brightness}%`;
    case "motion":
      return gsWs
        ? `Aim ${gsWs.motionAim.activation === 0 ? "Off" : "Active"} · ${gsSpec?.hasAudioJack ? "3.5mm Audio" : "6-Axis IMU"}`
        : "6-Axis IMU";
    case "precision_lab":
      return "36-Sector Cal · Aim Drill";
    case "screen":
      return slot.eco_mode
        ? "Eco locked"
        : cfg.screen.customImageUrl
          ? cfg.screen.labelText || "Custom Artwork"
          : cfg.screen.template.replace(/_/g, " ");
    case "pcmode":
      return cfg.pcMode.enabled ? `Live · ${cfg.pcMode.pollingHz} Hz` : "Standby";
    case "keyboard": {
      const bound = Object.values(cfg.pcMode.keyboardBindings ?? {}).filter(Boolean).length;
      return bound > 0 ? `${bound} key${bound === 1 ? "" : "s"} bound` : "Ready to map";
    }
    case "mouse":
      return cfg.mouseMode.enabled ? `Live · ${cfg.mouseMode.pointerSpeed} px/s` : "Off";
    case "hardware":
      return slot.connected ? formatSlotTransport(slot) : "Offline";
    case "setups":
      return `${cfg.setups.length} saved`;
  }
}

export function PS5StudioWorkspace({
  slot,
  featuredGame,
  games = [],
  currentlyPlayingGame = null,
  category,
  language = "EN",
  onSelectCategory,
  onOpenCommunity,
  presets,
  studioConfig,
  onUpdateConfig,
  onApplyConfig,
  onToggleEco,
  onOpenEcoDetails,
}: PS5StudioWorkspaceProps) {
  const isGs = isGameSirModel(slot.model_id);
  const gsSpec = isGs ? getGameSirModelSpec(slot.model_id) : null;
  const visibleTabs = getVisiblePs5StudioTabs(slot, studioConfig.pcMode.enabled);

  const [gsWs, setGsWs] = useState<GameSirWorkspaceState>(() =>
    loadGameSirWorkspace(slot.model_id)
  );
  const [liveHidState, setLiveHidState] = useState<GameSirLiveState | null>(null);
  const lastAutoSwitchedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isGs) return;
    setGsWs(loadGameSirWorkspace(slot.model_id));
    const onExternalUpdate = () => setGsWs(loadGameSirWorkspace(slot.model_id));
    window.addEventListener("x20-gamesir-workspace-updated", onExternalUpdate);
    return () => window.removeEventListener("x20-gamesir-workspace-updated", onExternalUpdate);
  }, [isGs, slot.model_id]);

  function mutateGsWs(updater: (prev: GameSirWorkspaceState) => GameSirWorkspaceState) {
    setGsWs((prev) => {
      const next = updater(prev);
      saveGameSirWorkspace(slot.model_id, next);
      return next;
    });
  }

  // Poll live GameSir 0x12 IMU/telemetry when on Motion or Precision Lab tabs
  useEffect(() => {
    if (!isGs || (category !== "motion" && category !== "precision_lab")) return;
    let alive = true;
    const poll = () => {
      void backend
        .gamesirProbeHid()
        .then((rep) => {
          if (alive) setLiveHidState(rep.live_state ?? null);
        })
        .catch(() => {});
    };
    poll();
    const id = window.setInterval(poll, 3500);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [isGs, category, slot.model_id]);

  // Live Per-Game Auto-Switch Daemon + Session Playtime Tracker (GameSir ONLY!)
  useEffect(() => {
    if (!isGs || !gsWs.autoSwitchEnabled || !currentlyPlayingGame) return;
    const matched = matchGameSirProfileForRunningGame(gsWs.gameProfiles, currentlyPlayingGame);
    if (!matched) return;

    const matchKey = `${slot.model_id}:${matched.id}:${currentlyPlayingGame}`;
    if (lastAutoSwitchedRef.current !== matchKey) {
      lastAutoSwitchedRef.current = matchKey;
      const nextWs: GameSirWorkspaceState = {
        ...gsWs,
        activeGameProfileId: matched.id,
        banks: { ...gsWs.banks, [gsWs.activeBank]: JSON.parse(JSON.stringify(matched.bank)) },
        lightProfile: JSON.parse(JSON.stringify(matched.light)),
        homeRing: matched.homeRing ? JSON.parse(JSON.stringify(matched.homeRing)) : gsWs.homeRing,
      };
      mutateGsWs(() => nextWs);
      const nextCfg = matched.studioSnapshot
        ? { ...JSON.parse(JSON.stringify(matched.studioSnapshot)), dirtyCount: 0 }
        : studioConfig;
      if (matched.studioSnapshot) {
        onUpdateConfig(() => nextCfg);
      }
      const fullPayload = buildGameSirFullApplyPayload(
        slot.model_id,
        slot.eco_mode,
        nextCfg,
        nextWs
      );
      void backend.gamesirApplyFullConfig(fullPayload).catch(() => {});
    }

    const timer = window.setInterval(() => {
      mutateGsWs((p) => ({
        ...p,
        gameProfiles: p.gameProfiles.map((gp) =>
          gp.id === matched.id ? { ...gp, playtimeSec: gp.playtimeSec + 15 } : gp
        ),
      }));
    }, 15000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGs, slot.model_id, gsWs.autoSwitchEnabled, currentlyPlayingGame]);

  const inputFocusTabs: PS5StudioCategory[] = [
    "buttons",
    "curves",
    "triggers",
    "macros",
    "pcmode",
    "keyboard",
    "mouse",
    "hardware",
    "precision_lab",
  ];
  useFocusModeLock(
    inputFocusTabs.includes(category),
    `Studio ${category.charAt(0).toUpperCase() + category.slice(1)}`
  );

  useEffect(() => {
    if (!visibleTabs.some((t) => t.id === category)) {
      onSelectCategory(category === "keyboard" ? "pcmode" : "profiles");
    }
  }, [
    slot.model_id,
    slot.has_rgb,
    slot.has_screen,
    studioConfig.pcMode.enabled,
    category,
    visibleTabs,
    onSelectCategory,
  ]);

  const gsModuleProps = {
    slot,
    ws: gsWs,
    mutateWs: mutateGsWs,
    studioConfig,
    onUpdateConfig,
  };

  return (
    <div
      data-testid="ps5-studio-workspace"
      style={{
        flex: 1,
        minHeight: 0,
        padding: "6px 40px 10px",
        display: "grid",
        gridTemplateColumns: "292px minmax(0, 1fr)",
        gap: 0,
        overflow: "hidden",
      }}
    >
      {/* Left Authentic Spatial Vertical Menu Rail */}
      <aside
        style={{
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
          paddingRight: 20,
          borderRight: "1px solid rgba(255, 255, 255, 0.10)",
          gap: 10,
        }}
      >
        {/* Controller Identity + Eco Switch Header */}
        <div
          style={{
            paddingBottom: 9,
            borderBottom: "1px solid rgba(255, 255, 255, 0.09)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <img
              src={slot.image_path}
              alt={slot.display_name}
              style={{
                width: 48,
                height: 34,
                objectFit: "contain",
                filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.65))",
                flexShrink: 0,
              }}
            />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 17,
                  fontWeight: 500,
                  color: "#FFFFFF",
                  letterSpacing: "-0.015em",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {slot.display_name}
              </div>
              <div
                data-testid="studio-rail-connection-status"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: slot.connected ? "#6EE7B7" : isGs ? "#FCA5A5" : "rgba(176, 206, 250, 0.72)",
                  marginTop: 2,
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: slot.connected ? "#34D399" : isGs ? "#EF4444" : "#94A3B8",
                    boxShadow: slot.connected ? "0 0 8px rgba(52, 211, 153, 0.9)" : undefined,
                  }}
                />
                <span>
                  Player {slot.slot_index} · {slot.connected ? "Connected" : "Offline"}
                  {isGs ? " · Isolated" : ""}
                </span>
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              padding: "9px 11px",
              borderRadius: 13,
              background: slot.eco_mode ? "rgba(16, 185, 129, 0.14)" : "rgba(255, 255, 255, 0.045)",
              border: `1px solid ${slot.eco_mode ? "rgba(52, 211, 153, 0.42)" : "rgba(255, 255, 255, 0.10)"}`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#FFFFFF" }}>Eco Battery Saver</div>
                <div style={{ fontSize: 10.5, color: slot.eco_mode ? "#6EE7B7" : "rgba(195,212,238,0.62)" }}>
                  {slot.eco_mode
                    ? isGs
                      ? "250 Hz · LEDs & Motors off"
                      : "Lighting & Haptics paused"
                    : "Full performance active"}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={slot.eco_mode}
                aria-label="Toggle Eco Saver"
                onClick={onToggleEco}
                className="ps5-switch"
              >
                <span className="ps5-switch-thumb" />
              </button>
            </div>
            {onOpenEcoDetails && (
              <button
                type="button"
                data-testid="eco-what-does-it-do-btn"
                onClick={() => {
                  playCue("nav");
                  onOpenEcoDetails();
                }}
                style={{
                  alignSelf: "flex-start",
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  color: "rgba(186, 214, 255, 0.86)",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  textDecoration: "underline",
                  textUnderlineOffset: 3,
                }}
              >
                {tr(language, "eco_what_does_it_do")}
              </button>
            )}
          </div>
        </div>

        {/* Vertical Spatial Category List */}
        <nav
          className="scroll-clean"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 3,
            padding: "2px 2px 6px",
          }}
        >
          <AnimatePresence initial={false}>
            {visibleTabs.map((item) => {
              const active = category === item.id;
              const ecoLocked = Boolean(slot.eco_mode && item.ecoLockable);
              const summary = getCategorySummary(item.id, slot, studioConfig, isGs ? gsWs : null);
              const tabLabel = item.customLabel
                ? item.customLabel
                : item.id === "rgb" && gsSpec?.lightingStyle === "home_ring_8k"
                  ? "Home Ring & Dock"
                  : tr(language, item.labelKey);
              return (
                <motion.button
                  key={item.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                  type="button"
                  data-testid={`ps5-cat-${item.id}`}
                  onClick={() => {
                    playCue("nav");
                    onSelectCategory(item.id);
                  }}
                  className={`hz-rail-item ${active ? "hz-rail-item-active" : ""}`}
                  style={{ position: "relative" }}
                >
                  {active && (
                    <motion.span
                      layoutId="hz-rail-active-bg"
                      transition={{ type: "spring", stiffness: 480, damping: 34 }}
                      style={{
                        position: "absolute",
                        inset: 0,
                        borderRadius: 12,
                        background:
                          "linear-gradient(150deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.08) 100%)",
                        border: "1.5px solid rgba(255, 255, 255, 0.88)",
                        boxShadow:
                          "0 8px 24px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255,255,255,0.34)",
                        pointerEvents: "none",
                        zIndex: 0,
                      }}
                    />
                  )}
                  <div style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: 11, width: "100%", minWidth: 0 }}>
                    <RailCategoryIcon id={item.id} active={active} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                        }}
                      >
                        <span
                          style={{
                            fontFamily: "var(--font-display)",
                            fontSize: 14,
                            fontWeight: active ? 600 : 400,
                            color: active ? "#FFFFFF" : "rgba(232, 240, 255, 0.88)",
                            letterSpacing: "-0.005em",
                          }}
                        >
                          {tabLabel}
                        </span>
                        {ecoLocked && (
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 700,
                              padding: "1px 6px",
                              borderRadius: 999,
                              background: "rgba(52, 211, 153, 0.22)",
                              color: "#6EE7B7",
                            }}
                          >
                            ECO
                          </span>
                        )}
                        {item.id === "keyboard" && (
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 700,
                              padding: "1px 6px",
                              borderRadius: 999,
                              background: "rgba(56, 189, 248, 0.22)",
                              color: "#7DD3FC",
                            }}
                          >
                            PC
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: 10.5,
                          color: active ? "rgba(219, 234, 254, 0.85)" : "rgba(176, 196, 228, 0.56)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          marginTop: 1,
                        }}
                      >
                        {summary}
                      </div>
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </AnimatePresence>
        </nav>
      </aside>

      {/* Right Open Spatial Detail Stage (instant zero-exit-delay tab switching) */}
      <section
        key={`${slot.model_id}-${category}`}
        className="scroll-clean"
        style={{
          minWidth: 0,
          minHeight: 0,
          overflowY: "auto",
          padding: "2px 6px 14px 28px",
          display: "flex",
          flexDirection: "column",
        }}
      >
          {category === "profiles" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {isGs && <GameSirOverviewExtension {...gsModuleProps} />}
              <PS5QuickProfilesView
                slot={slot}
                featuredGame={featuredGame}
                config={studioConfig}
                onChange={onUpdateConfig}
                onJumpCategory={onSelectCategory}
              />
            </div>
          )}

          {category === "game_profiles" && isGs && (
            <GameSirGameProfilesTab
              slot={slot}
              games={games}
              ws={gsWs}
              mutateWs={mutateGsWs}
              studioConfig={studioConfig}
              onUpdateConfig={onUpdateConfig}
            />
          )}

          {category === "buttons" && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {isGs && <GameSirButtonsExtension {...gsModuleProps} />}
              <PS5ButtonsView
                slot={slot}
                config={studioConfig}
                onChange={onUpdateConfig}
                onOpenMacroSlot={(macroSlot) => {
                  onUpdateConfig((prev) => ({ ...prev, selectedMacroSlot: macroSlot }));
                  onSelectCategory("macros");
                }}
              />
            </div>
          )}

          {category === "curves" && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {isGs && <GameSirCurvesExtension {...gsModuleProps} />}
              <PS5CurvesView
                slot={slot}
                featuredGame={featuredGame}
                config={studioConfig}
                onChange={onUpdateConfig}
                onApplyConfig={onApplyConfig}
              />
            </div>
          )}

          {category === "triggers" && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {isGs && <GameSirTriggersExtension {...gsModuleProps} />}
              <PS5TriggerStopsView
                slot={slot}
                config={studioConfig}
                onChange={onUpdateConfig}
                onApplyConfig={onApplyConfig}
              />
            </div>
          )}

          {category === "macros" && (
            <PS5MacrosView
              slot={slot}
              config={studioConfig}
              onChange={onUpdateConfig}
            />
          )}

          {category === "haptics" && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {isGs && <GameSirVibrationExtension {...gsModuleProps} />}
              <PS5HapticsView
                slot={slot}
                config={studioConfig}
                onChange={onUpdateConfig}
                onToggleEco={onToggleEco}
              />
            </div>
          )}

          {category === "rgb" &&
            (isGs && gsSpec && gsSpec.lightingStyle !== "none" ? (
              <GameSirLightingTab slot={slot} ws={gsWs} mutateWs={mutateGsWs} />
            ) : !isGs && slot.has_rgb ? (
              <PS5RgbView
                slot={slot}
                featuredGame={featuredGame}
                config={studioConfig}
                onChange={onUpdateConfig}
                onToggleEco={onToggleEco}
              />
            ) : null)}

          {category === "motion" && isGs && gsSpec?.hasGyro && (
            <GameSirMotionAudioTab
              slot={slot}
              ws={gsWs}
              mutateWs={mutateGsWs}
              liveHidState={liveHidState}
            />
          )}

          {category === "precision_lab" && isGs && (
            <GameSirPrecisionLabTab
              slot={slot}
              ws={gsWs}
              mutateWs={mutateGsWs}
              liveHidState={liveHidState}
              onApplySmartCurve={() => {
                playCue("success");
                const stats = gsWs.lastAimStats;
                const overshoot = (stats?.overshootBias ?? 0) > 2;
                const p1x = overshoot ? 34 : 26;
                const p1y = overshoot ? 18 : 28;
                const p2x = overshoot ? 72 : 66;
                const p2y = overshoot ? 58 : 74;
                onUpdateConfig((prev) => ({
                  ...prev,
                  selectedCurveChannel: "r_stick",
                  curves: {
                    ...prev.curves,
                    r_stick: {
                      ...prev.curves.r_stick,
                      preset: overshoot ? "fine" : "quick",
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
                    },
                  },
                  dirtyCount: prev.dirtyCount + 1,
                }));
                onSelectCategory("curves");
              }}
            />
          )}

          {category === "screen" && slot.has_screen && (
            <PS5ScreenView
              slot={slot}
              featuredGame={featuredGame}
              config={studioConfig}
              onChange={onUpdateConfig}
              onToggleEco={onToggleEco}
            />
          )}

          {category === "pcmode" && (
            <PS5PcModeView
              slot={slot}
              config={studioConfig}
              onChange={onUpdateConfig}
              onOpenKeyboard={() => onSelectCategory("keyboard")}
            />
          )}

          {category === "keyboard" && studioConfig.pcMode.enabled && (
            <PS5KeyboardView
              slot={slot}
              config={studioConfig}
              onChange={onUpdateConfig}
            />
          )}

          {category === "mouse" && (
            <PS5MouseView
              slot={slot}
              config={studioConfig}
              onChange={onUpdateConfig}
            />
          )}

          {category === "hardware" && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {isGs && <GameSirDeviceExtension {...gsModuleProps} />}
              <PS5HardwareView
                slot={slot}
                presets={presets}
                config={studioConfig}
              />
            </div>
          )}

          {category === "setups" && (
            <PS5SetupsView
              slot={slot}
              config={studioConfig}
              onChange={onUpdateConfig}
              onOpenCommunity={onOpenCommunity}
              onLoadToButtons={() => onSelectCategory("buttons")}
            />
          )}
      </section>
    </div>
  );
}
