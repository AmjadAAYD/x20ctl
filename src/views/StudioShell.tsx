import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  backend,
  type AgentRecommendation,
  type AgentResponse,
  type DailyGamePick,
  type DiscoveryPreset,
  type ForegroundGameMatch,
  type GameEntry,
  type PlayerSlot,
  type UpdateCheckResult,
} from "../bridge";
import { playCue } from "../audio";
import { applyAgentPatchToStudioConfig } from "../lib/agentPatch";
import { useEscapeLayer } from "../lib/escapeStack";
import { toggleManualFocusMode, useFocusModeState } from "../lib/focusMode";
import { KeyBadge, WindowChromeControls } from "./ControllerZone";
import { UpdateBanner } from "../components/UpdateBanner";
import { UnsavedChangesModal } from "../components/UnsavedChangesModal";
import { DashboardView } from "./DashboardView";
import { DeviceView } from "./DeviceView";
import {
  countStudioConfigDiffs,
  switchEdgeBank,
  type EdgeSlotIndex,
  type StudioConfigState,
} from "./studio/studioConfig";
import { ButtonsPage } from "./studio/ButtonsPage";
import { CurvesPage } from "./studio/CurvesPage";
import { MacrosPage } from "./studio/MacrosPage";
import { VibrationPage } from "./studio/VibrationPage";
import { PcModePage, RgbPage, ScreenPage } from "./studio/HardwarePages";
import { CommunityPage, SetupsPage } from "./studio/SetupsCommunityMousePages";
import { MousePage } from "./studio/MousePage";

export type StudioTabId =
  | "dashboard"
  | "buttons"
  | "curves"
  | "macros"
  | "vibration"
  | "pcmode"
  | "rgb"
  | "screen"
  | "device"
  | "setups"
  | "community"
  | "mouse";

export const STUDIO_TABS: {
  id: StudioTabId;
  label: string;
  ecoLocked?: boolean;
}[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "buttons", label: "Buttons" },
  { id: "curves", label: "Curves" },
  { id: "macros", label: "Macros" },
  { id: "vibration", label: "Vibration", ecoLocked: true },
  { id: "pcmode", label: "PC mode" },
  { id: "rgb", label: "RGB", ecoLocked: true },
  { id: "screen", label: "Screen", ecoLocked: true },
  { id: "device", label: "Device" },
  { id: "setups", label: "Setups" },
  { id: "community", label: "Community" },
  { id: "mouse", label: "Mouse" },
];

export function getVisibleStudioTabs(slot: PlayerSlot | null | undefined) {
  return STUDIO_TABS.filter((tab) => {
    if (tab.id === "rgb" && slot && !slot.has_rgb) return false;
    if (tab.id === "screen" && slot && !slot.has_screen) return false;
    return true;
  });
}

interface StudioShellProps {
  slot: PlayerSlot;
  activeTab: StudioTabId;
  flipped: boolean;
  clock: string;
  games: GameEntry[];
  currentlyPlaying?: ForegroundGameMatch | null;
  dailyPick: DailyGamePick | null;
  presets: DiscoveryPreset[];
  studioConfig: StudioConfigState;
  updateInfo?: UpdateCheckResult | null;
  onOpenUpdateModal?: () => void;
  onUpdateConfig: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onApplyConfig: () => void;
  onSelectTab: (tab: StudioTabId) => void;
  onShoulderStep: (dir: -1 | 1) => void;
  onToggleFlip: () => void;
  onBackToZone: () => void;
  onToggleEco: (slotIndex: number) => void;
  onOpenEcoDetails: () => void;
  onRescanGames: () => void;
  onAddGameExe: (exePath: string, title?: string) => Promise<void>;
  onAddGameFolder: (folderPath: string) => Promise<void>;
  onRollDaily: () => void;
  onFuzzyAddGame: (query: string) => Promise<void>;
  onOpenTools?: () => void;
  applyFeedback?: string | null;
}

export function StudioShell({
  slot,
  activeTab,
  flipped,
  clock,
  games,
  currentlyPlaying = null,
  dailyPick,
  presets,
  studioConfig,
  updateInfo,
  onOpenUpdateModal,
  onUpdateConfig,
  onApplyConfig,
  onSelectTab,
  onShoulderStep,
  onToggleFlip,
  onBackToZone,
  onToggleEco,
  onOpenEcoDetails,
  onRescanGames,
  onAddGameExe,
  onAddGameFolder,
  onRollDaily,
  onFuzzyAddGame,
  onOpenTools,
  applyFeedback,
}: StudioShellProps) {
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentPrompt, setAgentPrompt] = useState("");
  const [agentResp, setAgentResp] = useState<AgentResponse | null>(null);
  const [agentApplied, setAgentApplied] = useState<string | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentUndo, setAgentUndo] = useState<StudioConfigState | null>(null);
  const [pendingNav, setPendingNav] = useState<{
    tabLabel: string;
    tabEditCount: number;
    run: () => void;
  } | null>(null);
  const tabEntryConfigRef = useRef<StudioConfigState>(structuredClone(studioConfig));
  const focusMode = useFocusModeState();

  const visibleTabs = getVisibleStudioTabs(slot);

  useEffect(() => {
    if (studioConfig.dirtyCount === 0) {
      tabEntryConfigRef.current = structuredClone(studioConfig);
    }
  }, [studioConfig]);

  function guardTabSwitch(run: () => void) {
    const tabDiffs = countStudioConfigDiffs(studioConfig, tabEntryConfigRef.current);
    if (tabDiffs <= 0) {
      tabEntryConfigRef.current = structuredClone(studioConfig);
      run();
      return;
    }
    const label = STUDIO_TABS.find((t) => t.id === activeTab)?.label ?? "Studio";
    playCue("nav");
    setPendingNav({ tabLabel: label, tabEditCount: tabDiffs, run });
  }

  useEffect(() => {
    if (!visibleTabs.some((t) => t.id === activeTab)) {
      onSelectTab("dashboard");
    }
  }, [slot.model_id, slot.has_rgb, slot.has_screen, activeTab, visibleTabs, onSelectTab]);

  useEscapeLayer(agentOpen, () => setAgentOpen(false));

  // Global Alt+1..4 keyboard bank switching in Apex theme (matches Horizon OS, no Fn required)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.altKey) {
        const digitMap: Record<string, EdgeSlotIndex> = {
          Digit1: 1,
          Digit2: 2,
          Digit3: 3,
          Digit4: 4,
          "1": 1,
          "2": 2,
          "3": 3,
          "4": 4,
        };
        const idx = digitMap[e.code] ?? digitMap[e.key];
        if (idx) {
          e.preventDefault();
          playCue("enter");
          onUpdateConfig((prev) => switchEdgeBank(prev, idx));
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onUpdateConfig]);

  async function runAgent(promptText: string) {
    playCue("button");
    setAgentApplied(null);
    setAgentError(null);
    try {
      const resp = await backend.askX20Agent(slot.slot_index, promptText);
      setAgentResp(resp);
    } catch (err) {
      setAgentError(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Voltgeist failed to process that request."
      );
    }
  }

  function applyAgentRecommendation(rec: AgentRecommendation) {
    playCue("enter");
    setAgentError(null);
    const before = studioConfig;
    const applied = applyAgentPatchToStudioConfig(studioConfig, rec.patch);
    setAgentUndo(before);
    onUpdateConfig(() => applied.next);
    if (applied.rgbChanged && slot.connected && slot.has_rgb && !slot.eco_mode) {
      void backend
        .bleApplyLightingFast(
          applied.next.rgb.colorHex,
          applied.next.rgb.mode,
          applied.next.rgb.brightness
        )
        .catch(() => {});
    }
    setAgentApplied(`Staged "${rec.title}" into working draft`);
  }

  async function handleAgentSubmit(e: FormEvent) {
    e.preventDefault();
    await runAgent(agentPrompt || "Recommend safe tuning presets");
  }

  const shortModel = slot.display_name.replace(/^EasySMX\s+/i, "");
  const isConnected = Boolean(slot.connected);

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
      {/* Header (56px, frameless drag region + Apex badge + PC Mode & Focus Mode status pills) */}
      <header
        data-tauri-drag-region
        className="x20-drag-region wake-ui-part wake-ui-d1"
        style={{
          height: 56,
          padding: "0 20px",
          display: "grid",
          gridTemplateColumns: "1fr auto 1fr",
          alignItems: "center",
          borderBottom: "1px solid rgba(154, 186, 240, 0.14)",
          background: "rgba(7, 13, 30, 0.56)",
          backdropFilter: "blur(12px)",
          flexShrink: 0,
        }}
      >
        <div className="x20-no-drag" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img
            src="/brand/voltgeist-icon.png"
            alt="Voltgeist"
            style={{ width: 28, height: 28, borderRadius: 7 }}
          />
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 18.5,
              fontWeight: 700,
              color: "#EDF2F8",
              letterSpacing: "-0.02em",
            }}
          >
            Voltgeist
          </span>

          <span
            style={{
              padding: "2px 8px",
              borderRadius: 999,
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#93C5FD",
              background: "rgba(59, 130, 246, 0.14)",
              border: "1px solid rgba(125, 182, 255, 0.28)",
            }}
          >
            Apex
          </span>

          <button
            type="button"
            onClick={() => setAgentOpen((v) => !v)}
            className="x20-btn-primary"
            style={{
              minHeight: 30,
              height: 30,
              padding: "0 13px",
              fontSize: 12,
              marginLeft: 2,
            }}
          >
            <AgentBotIcon />
            <span>Voltgeist</span>
          </button>

          <button
            type="button"
            data-testid="apex-pcmode-pill"
            onClick={() => onSelectTab("pcmode")}
            className="x20-btn x20-btn-sm"
            style={{
              minHeight: 28,
              height: 28,
              padding: "0 11px",
              fontSize: 11.5,
              borderColor: studioConfig.pcMode.enabled
                ? "rgba(52, 211, 153, 0.45)"
                : "rgba(154, 186, 240, 0.22)",
              color: studioConfig.pcMode.enabled ? "#6EE7B7" : "#CBD8EE",
              background: studioConfig.pcMode.enabled
                ? "rgba(16, 185, 129, 0.14)"
                : "rgba(18, 29, 58, 0.65)",
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                backgroundColor: studioConfig.pcMode.enabled ? "#34D399" : "#64748B",
              }}
            />
            <span>PC Mode: {studioConfig.pcMode.enabled ? "ON" : "OFF"}</span>
          </button>

          {currentlyPlaying?.matched_game_title && (
            <span
              data-testid="apex-currently-playing-pill"
              style={{
                minHeight: 28,
                height: 28,
                padding: "0 11px",
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 700,
                border: "1px solid rgba(52, 211, 153, 0.52)",
                color: "#A7F3D0",
                background: "rgba(16, 185, 129, 0.16)",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                maxWidth: 240,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  backgroundColor: "#34D399",
                  boxShadow: "0 0 8px #34D399",
                  flexShrink: 0,
                }}
              />
              <span>Playing: {currentlyPlaying.matched_game_title}</span>
            </span>
          )}

          {focusMode.active && (
            <button
              type="button"
              data-testid="apex-focus-mode-pill"
              onClick={() => {
                playCue("button");
                toggleManualFocusMode();
              }}
              title={`Gamepad menu controls paused (${focusMode.reason || "editing"}). Click to toggle.`}
              className="x20-btn x20-btn-sm"
              style={{
                minHeight: 28,
                height: 28,
                padding: "0 11px",
                fontSize: 11.5,
                borderColor: "rgba(52, 211, 153, 0.48)",
                color: "#6EE7B7",
                background: "rgba(16, 185, 129, 0.15)",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  backgroundColor: "#34D399",
                }}
              />
              <span>Focus Mode</span>
            </button>
          )}
        </div>

        <div className="x20-no-drag" style={{ display: "flex", justifyContent: "center", alignSelf: "flex-start" }}>
          {updateInfo?.available && onOpenUpdateModal && (
            <UpdateBanner
              release={updateInfo.available}
              onClick={onOpenUpdateModal}
              variant="v027"
            />
          )}
        </div>

        <div className="x20-no-drag" style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12.5,
              color: "#A9B6C8",
            }}
          >
            <PadMiniIcon />
            <span style={{ color: "#EDF2F8", fontWeight: 600 }}>{shortModel}</span>
            <span>·</span>
            <span style={{ color: isConnected ? "#78C39D" : "#D9B675", fontWeight: 600 }}>
              {isConnected ? "Connected" : "Offline"}
            </span>
          </span>

          {onOpenTools && (
            <button
              type="button"
              onClick={onOpenTools}
              title="Open Tools Hub"
              className="x20-btn x20-btn-sm"
              style={{ minHeight: 28, height: 28, padding: "0 11px", fontSize: 12 }}
            >
              Tools
            </button>
          )}

          <button
            type="button"
            onClick={onBackToZone}
            data-testid="studio-back-to-zone"
            className="x20-btn x20-btn-sm"
            style={{
              minHeight: 30,
              height: 30,
              padding: "0 13px",
              fontSize: 12.5,
              background: "transparent",
              borderColor: "rgba(175, 200, 255, 0.16)",
              boxShadow: "none",
            }}
          >
            <span>&#x2190; Controller Zone</span>
          </button>

          <span
            style={{
              fontSize: 12.5,
              color: "#A9B6C8",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {clock}
          </span>

          <WindowChromeControls />
        </div>
      </header>

      <AnimatePresence>
        {agentOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -4 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="ds-glass"
            style={{
              position: "absolute",
              top: 60,
              left: 140,
              width: 390,
              borderRadius: 18,
              padding: "16px 18px",
              zIndex: 60,
              transformOrigin: "top left",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "#EDF2F8" }}>
                Voltgeist Assistant
              </div>
              <span style={{ fontSize: 10.5, color: "#78C39D", fontWeight: 600 }}>Safe Write Policy</span>
            </div>

          <div style={{ fontSize: 11.5, color: "#A9B6C8", lineHeight: 1.4 }}>
            Player {slot.slot_index} ({slot.display_name}) · {studioConfig.dirtyCount} unsent change(s)
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { lbl: "FPS Hair-Trigger", q: "Competitive FPS hair trigger" },
              { lbl: "Sim Racing", q: "Linear Forza racing throttle" },
              { lbl: "Fix Drift", q: "Stick drift deadzone calibration" },
              { lbl: "Eco Battery", q: "Eco battery saving" },
            ].map((chip) => (
              <button
                key={chip.lbl}
                type="button"
                onClick={() => void runAgent(chip.q)}
                className="x20-btn x20-btn-sm"
                style={{ minHeight: 24, height: 24, padding: "0 9px", fontSize: 11 }}
              >
                {chip.lbl}
              </button>
            ))}
          </div>

          <form onSubmit={handleAgentSubmit} style={{ display: "flex", gap: 6 }}>
            <input
              type="text"
              value={agentPrompt}
              onChange={(e) => setAgentPrompt(e.target.value)}
              placeholder="Ask for a game or hardware tune..."
              style={{
                flex: 1,
                height: 30,
                padding: "0 10px",
                borderRadius: 999,
                border: "1px solid rgba(175,200,255,0.24)",
                backgroundColor: "rgba(6, 11, 24, 0.78)",
                color: "#FFFFFF",
                fontSize: 12,
              }}
            />
            <button type="submit" className="x20-btn-primary x20-btn-sm" style={{ minHeight: 30, height: 30, padding: "0 12px" }}>
              Ask
            </button>
          </form>

          {agentResp && (
            <div className="ds-inner-cell" style={{ padding: "9px 11px", display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 11.5, color: "#DCEBFF", lineHeight: 1.4 }}>{agentResp.reply}</div>
              {agentResp.recommendations.slice(0, 1).map((rec) => (
                <div key={rec.id} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#FFFFFF" }}>{rec.title}</div>
                  <div style={{ fontSize: 11, color: "#9AA9C4" }}>{rec.summary}</div>
                  <div style={{ fontSize: 10.5, color: "#78C39D" }}>{rec.safety_checks.join(" · ")}</div>
                  <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
                    <button
                      type="button"
                      onClick={() => applyAgentRecommendation(rec)}
                      className="x20-btn-primary x20-btn-sm"
                      style={{ minHeight: 26, height: 26, fontSize: 11 }}
                    >
                      Apply Safe Patch
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAgentOpen(false);
                        onSelectTab(rec.patch.recommended_tab as StudioTabId);
                      }}
                      className="x20-btn x20-btn-sm"
                      style={{ minHeight: 26, height: 26, fontSize: 11 }}
                    >
                      Open {rec.patch.recommended_tab}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {agentError && <div style={{ fontSize: 11.5, color: "#FCA5A5", fontWeight: 600 }}>{agentError}</div>}
          {agentApplied && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 11.5, color: "#78C39D", fontWeight: 600 }}>{agentApplied}</span>
              {agentUndo && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateConfig(() => agentUndo);
                    setAgentUndo(null);
                    setAgentApplied("Undid last patch");
                  }}
                  className="x20-btn x20-btn-sm"
                  style={{ minHeight: 22, height: 22, fontSize: 10.5 }}
                >
                  Undo
                </button>
              )}
            </div>
          )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                onClick={() => setAgentOpen(false)}
                className="x20-btn x20-btn-sm"
                style={{ minHeight: 26, height: 26, fontSize: 11 }}
              >
                Close
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Balanced Frosted Navigation Rail (56px) */}
      <nav
        className="wake-ui-part wake-ui-d1"
        style={{
          height: 56,
          padding: "0 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={() => guardTabSwitch(() => onShoulderStep(-1))}
          data-testid="nav-lb"
          className="x20-btn x20-btn-sm"
          style={{ minHeight: 32, height: 32, padding: "0 13px", fontSize: 12 }}
        >
          <span>&lt; LB</span>
        </button>

        <div className="apex-tab-rail" style={{ flex: 1, justifyContent: "center" }}>
          {visibleTabs.map((tab) => {
            const active = activeTab === tab.id;
            const ecoDisabled = Boolean(slot.eco_mode && tab.ecoLocked);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === activeTab) return;
                  guardTabSwitch(() => onSelectTab(tab.id));
                }}
                data-testid={`studio-tab-${tab.id}`}
                className="apex-tab-btn"
                style={{
                  color: active ? "#FFFFFF" : ecoDisabled ? "#63708A" : "#9EB0CE",
                  fontWeight: active ? 600 : 500,
                  opacity: ecoDisabled ? 0.55 : 1,
                }}
              >
                {active && (
                  <motion.span
                    layoutId="apex-studio-active-tab"
                    transition={{ type: "spring", duration: 0.26, bounce: 0 }}
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: 999,
                      background: "linear-gradient(135deg, rgba(61, 139, 255, 0.34), rgba(125, 182, 255, 0.16))",
                      border: "1px solid rgba(138, 185, 255, 0.48)",
                      boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.20), 0 4px 12px rgba(32, 96, 212, 0.25)",
                      pointerEvents: "none",
                    }}
                  />
                )}
                <span style={{ position: "relative", zIndex: 1 }}>{tab.label}</span>
                {ecoDisabled && (
                  <span
                    style={{
                      position: "relative",
                      zIndex: 1,
                      fontSize: 9.5,
                      fontWeight: 700,
                      padding: "1px 5px",
                      borderRadius: 999,
                      backgroundColor: "rgba(52, 211, 153, 0.2)",
                      color: "#6EE7B7",
                    }}
                  >
                    ECO
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => guardTabSwitch(() => onShoulderStep(1))}
            data-testid="nav-rb"
            className="x20-btn x20-btn-sm"
            style={{ minHeight: 30, height: 30, padding: "0 13px", fontSize: 12 }}
          >
            <span>RB &gt;</span>
          </button>

          {activeTab === "dashboard" && (
            <button
              type="button"
              onClick={onToggleFlip}
              data-testid="studio-flip-btn"
              className={flipped ? "x20-btn-primary x20-btn-sm" : "x20-btn x20-btn-sm"}
              style={{ minHeight: 30, height: 30, padding: "0 14px", fontSize: 12.5 }}
            >
              <span>{flipped ? "Front view" : "Flip controller"}</span>
            </button>
          )}
        </div>
      </nav>

      {activeTab === "setups" && (
        <div
          style={{
            padding: "2px 28px 6px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            fontSize: 12.5,
            flexShrink: 0,
          }}
        >
          <span style={{ fontWeight: 700, color: "#EDF2F8", fontSize: 14 }}>Working Draft</span>
          <span style={{ color: isConnected ? "#78C39D" : "#E59D5C", fontWeight: 600 }}>
            ● {isConnected ? "Controller ready" : "No input"}
          </span>
          <span style={{ color: "#9AA9C4" }}>My setups</span>
        </div>
      )}

      {/* Main Studio Body - All 12 Complete Interactive Tabs */}
      <main
        key={activeTab}
        className="fx-tab-enter wake-ui-part wake-ui-d2"
        style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}
      >
        {activeTab === "dashboard" && (
          <DashboardView
            slot={slot}
            flipped={flipped}
            games={games}
            dailyPick={dailyPick}
            onToggleEco={onToggleEco}
            onOpenEcoDetails={onOpenEcoDetails}
            onEditSetup={() => onSelectTab("buttons")}
            onOpenCommunity={() => onSelectTab("community")}
            onRescanGames={onRescanGames}
            onAddGameExe={onAddGameExe}
            onAddGameFolder={onAddGameFolder}
            onRollDaily={onRollDaily}
            onFuzzyAddGame={onFuzzyAddGame}
          />
        )}
        {activeTab === "buttons" && (
          <ButtonsPage
            slot={slot}
            config={studioConfig}
            variant="v027"
            onChange={onUpdateConfig}
            onOpenMacroSlot={(slotName) => {
              onUpdateConfig((prev) => ({ ...prev, selectedMacroSlot: slotName }));
              onSelectTab("macros");
            }}
          />
        )}
        {activeTab === "curves" && (
          <CurvesPage
            slot={slot}
            config={studioConfig}
            variant="v027"
            onChange={onUpdateConfig}
            onApplyConfig={onApplyConfig}
          />
        )}
        {activeTab === "macros" && (
          <MacrosPage slot={slot} config={studioConfig} variant="v027" onChange={onUpdateConfig} />
        )}
        {activeTab === "vibration" && (
          <VibrationPage
            slot={slot}
            config={studioConfig}
            variant="v027"
            onChange={onUpdateConfig}
            onToggleEco={() => onToggleEco(slot.slot_index)}
          />
        )}
        {activeTab === "pcmode" && (
          <PcModePage
            slot={slot}
            config={studioConfig}
            variant="v027"
            onChange={onUpdateConfig}
            onToggleEco={() => onToggleEco(slot.slot_index)}
          />
        )}
        {activeTab === "rgb" && slot.has_rgb && (
          <RgbPage
            slot={slot}
            config={studioConfig}
            variant="v027"
            onChange={onUpdateConfig}
            onToggleEco={() => onToggleEco(slot.slot_index)}
          />
        )}
        {activeTab === "screen" && slot.has_screen && (
          <ScreenPage
            slot={slot}
            config={studioConfig}
            variant="v027"
            onChange={onUpdateConfig}
            onToggleEco={() => onToggleEco(slot.slot_index)}
          />
        )}
        {activeTab === "device" && <DeviceView slot={slot} presets={presets} />}
        {activeTab === "setups" && (
          <SetupsPage
            slot={slot}
            config={studioConfig}
            variant="v027"
            onChange={onUpdateConfig}
            onJumpTab={(t) => onSelectTab(t)}
          />
        )}
        {activeTab === "community" && (
          <CommunityPage slot={slot} config={studioConfig} variant="v027" onChange={onUpdateConfig} />
        )}
        {activeTab === "mouse" && (
          <MousePage slot={slot} config={studioConfig} variant="v027" onChange={onUpdateConfig} />
        )}
      </main>

      {/* Studio Footer */}
      <footer
        className="wake-ui-part wake-ui-d3"
        style={{
          minHeight: 54,
          padding: "6px 28px",
          borderTop: "1px solid rgba(175, 200, 255, 0.10)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {activeTab !== "dashboard" && (
            <div style={{ fontSize: 12, fontWeight: 600, color: "#EDF2F8" }}>
              {activeTab === "buttons"
                ? studioConfig.dirtyCount === 0
                  ? "No unsent changes"
                  : `${studioConfig.dirtyCount} unsent changes`
                : activeTab === "curves"
                ? `Curve preview · ${studioConfig.dirtyCount === 0 ? "No local changes" : `${studioConfig.dirtyCount} local changes`}`
                : activeTab === "macros"
                ? `${Object.values(studioConfig.macros).filter((s) => s.length > 0).length} local sequences · ${slot.macro_slots.length} hardware macro slots`
                : activeTab === "vibration"
                ? "Vibration · Test on the controller"
                : activeTab === "pcmode"
                ? studioConfig.pcMode.enabled
                  ? "PC mode is active · Games see virtual controller"
                  : "PC mode is off · Switch it on so games get this controller's settings"
                : activeTab === "rgb"
                ? "RGB lighting · Dual 18-segment LED preview"
                : activeTab === "screen"
                ? "Screen · 160x80 RGB565 LCD (VID_EEEF&PID_268A)"
                : activeTab === "device"
                ? "Assigned model · Gameplay and configuration remain separate"
                : activeTab === "setups"
                ? "Local setup library · Hardware application unavailable"
                : activeTab === "mouse"
                ? "Controller as mouse · Saved on this PC"
                : "Community Hub"}
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
            <KeyBadge
              glyph="A"
              label={
                activeTab === "curves"
                  ? "Adjust"
                  : activeTab === "macros"
                  ? "Edit"
                  : activeTab === "device" || activeTab === "setups"
                  ? "Open"
                  : "Select"
              }
              color="#78C39D"
            />
            <KeyBadge
              glyph="B"
              label={activeTab === "dashboard" ? "Controller Zone" : "Back"}
              color="#D78286"
              onClick={
                activeTab === "dashboard"
                  ? onBackToZone
                  : () => guardTabSwitch(() => onSelectTab("dashboard"))
              }
            />
            {activeTab === "dashboard" && (
              <>
                <KeyBadge glyph="X" label="Configure" color="#6BA7F7" onClick={() => onSelectTab("buttons")} />
                <KeyBadge glyph="Y" label="Rescan games" color="#D9B675" onClick={onRescanGames} />
                <KeyBadge glyph="LT/RT" label="Scroll games" color="#A9B6C8" />
              </>
            )}
            {activeTab === "buttons" && (
              <>
                <KeyBadge glyph="X" label="Try it" color="#6BA7F7" />
                <KeyBadge glyph="Y" label="All assignments" color="#D9B675" />
                <KeyBadge glyph="LT/RT" label="Front / Back" color="#A9B6C8" />
                <KeyBadge glyph="R3" label="Listen" color="#A9B6C8" />
              </>
            )}
            {activeTab === "curves" && (
              <>
                <KeyBadge glyph="X" label="Reset curve" color="#6BA7F7" />
                <KeyBadge glyph="Y" label="Next preset" color="#D9B675" />
                <KeyBadge glyph="LT/RT" label="Channel" color="#A9B6C8" />
              </>
            )}
            {activeTab === "macros" && (
              <>
                <KeyBadge glyph="X" label="Add event" color="#6BA7F7" />
                <KeyBadge glyph="Y" label="Preview" color="#D9B675" />
                <KeyBadge glyph="LT/RT" label="Slot" color="#A9B6C8" />
              </>
            )}
            {activeTab === "vibration" && (
              <>
                <KeyBadge glyph="X" label="Reset" color="#6BA7F7" />
                <KeyBadge glyph="LT/RT" label="Strength" color="#A9B6C8" />
              </>
            )}
            {activeTab === "setups" && (
              <KeyBadge glyph="Y" label="New setup" color="#D9B675" />
            )}
            <KeyBadge
              glyph="LB/RB"
              label="Tabs"
              color="#A9B6C8"
              onClick={() => guardTabSwitch(() => onShoulderStep(1))}
            />
          </div>
        </div>

        {activeTab !== "dashboard" && (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {applyFeedback && studioConfig.dirtyCount === 0 && (
              <span style={{ fontSize: 12, color: "#78C39D" }}>{applyFeedback}</span>
            )}
            <button
              type="button"
              disabled={studioConfig.dirtyCount === 0}
              onClick={onApplyConfig}
              className="x20-btn-primary x20-btn-sm"
              style={{ minHeight: 34, padding: "0 18px" }}
            >
              Apply Changes
            </button>
          </div>
        )}
      </footer>

      <UnsavedChangesModal
        open={pendingNav !== null}
        tabLabel={pendingNav?.tabLabel ?? "Studio"}
        tabEditCount={pendingNav?.tabEditCount ?? 1}
        totalUnsavedCount={studioConfig.dirtyCount}
        onYes={() => {
          const action = pendingNav;
          setPendingNav(null);
          onApplyConfig();
          tabEntryConfigRef.current = { ...structuredClone(studioConfig), dirtyCount: 0 };
          action?.run();
        }}
        onNotNow={() => {
          const action = pendingNav;
          setPendingNav(null);
          tabEntryConfigRef.current = structuredClone(studioConfig);
          action?.run();
        }}
        onNo={() => {
          const action = pendingNav;
          setPendingNav(null);
          const reverted = structuredClone(tabEntryConfigRef.current);
          onUpdateConfig(() => reverted);
          action?.run();
        }}
        onCancel={() => setPendingNav(null)}
      />
    </div>
  );
}

function AgentBotIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3" y="4.5" width="10" height="8" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="6.2" cy="8.5" r="1" fill="currentColor" />
      <circle cx="9.8" cy="8.5" r="1" fill="currentColor" />
      <path d="M8 2V4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function PadMiniIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="4.5" width="12" height="7" rx="3.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M5 8H7M6 7V9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="10.8" cy="8" r="0.9" fill="currentColor" />
    </svg>
  );
}
