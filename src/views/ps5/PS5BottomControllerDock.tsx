import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { backend, isTauriRuntime, type OverlayConfig, type PlayerSlot } from "../../bridge";
import { playCue } from "../../audio";
import { FloatingMediaWidget } from "../../components/FloatingMediaWidget";
import { useEscapeLayer } from "../../lib/escapeStack";
import {
  LIVING_WORLDS,
  useAmbientSettings,
  type LivingBackdropMode,
  type LivingWorldId,
} from "../../lib/ambientEngine";
import type { StudioConfigState } from "../studio/studioConfig";

interface PS5BottomControllerDockProps {
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  slots: PlayerSlot[];
  activeSlot: PlayerSlot | null;
  studioConfig: StudioConfigState;
  cardFlipped: boolean;
  onToggleCardFlip: () => void;
  muted: boolean;
  surpriseFeedback?: string | null;
  pistonHeader?: ReactNode;
  onSelectSlot: (slotIndex: number) => void;
  onOpenPickerForSlot: (slotIndex: number) => void;
  onRemoveSlot: (slotIndex: number) => void;
  onChangeFinish: (slotIndex: number) => void;
  onRefreshLive: () => void;
  onToggleEco: (slotIndex: number) => void;
  onTogglePcMode: () => void;
  onToggleHaptics: () => void;
  onToggleMouseMode: () => void;
  onOpenControllers?: () => void;
  onOpenStudio: () => void;
  onToggleMuted: () => void;
  onChangeMasterVibration: (val: number) => void;
  onChangeRgbBrightness: (val: number) => void;
  onVibrateTest: () => void;
  onSurpriseMe: () => void;
}

const DOCK_RANDOM_RGB_PALETTE = [
  "#38BDF8",
  "#A855F7",
  "#34D399",
  "#F43F5E",
  "#F59E0B",
  "#6366F1",
  "#2DD4BF",
  "#EC4899",
];

function pickRandomDockRgb(previous?: string): string {
  const pool = previous
    ? DOCK_RANDOM_RGB_PALETTE.filter((c) => c !== previous)
    : DOCK_RANDOM_RGB_PALETTE;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] ?? "#38BDF8";
}

function parseHexToRgb(hex: string | null | undefined): [number, number, number] | null {
  if (!hex) return null;
  const cleaned = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  const n = Number.parseInt(cleaned, 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function isUsableGlowColor(hex: string | null | undefined): boolean {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  return r + g + b >= 52;
}

function computeBatteryRing(pct: number | null | undefined, connected: boolean): {
  level: 0 | 1 | 2 | 3 | 4;
  fillRatio: number;
  displayNum: string;
  color: string;
} {
  if (!connected || pct === null || pct === undefined || !Number.isFinite(pct)) {
    return { level: 0, fillRatio: 0, displayNum: "--", color: "rgba(198, 206, 218, 0.44)" };
  }
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const fillRatio = clamped / 100;
  if (clamped >= 88) return { level: 4, fillRatio, displayNum: String(clamped), color: "#34D399" };
  if (clamped >= 63) return { level: 3, fillRatio, displayNum: String(clamped), color: "#34D399" };
  if (clamped >= 38) return { level: 2, fillRatio, displayNum: String(clamped), color: "#FBBF24" };
  if (clamped > 0) return { level: 1, fillRatio, displayNum: String(clamped), color: "#FB7185" };
  return { level: 0, fillRatio: 0, displayNum: "0", color: "#FB7185" };
}

/**
 * Circular live battery indicator:
 * Displays numeric percentage inside a machined dark metallic gauge ring
 * (4-level BLE on KeyLinker X20/X20 Pro; exact 0-100% KRLY 0x31 on X10).
 */
function BatteryLevelCircle({
  pct,
  connected,
  batteryLabel,
  modelId,
  nativeSupported,
}: {
  pct: number | null | undefined;
  connected: boolean;
  batteryLabel?: string | null;
  modelId?: string | null;
  nativeSupported?: boolean;
}) {
  const { level, fillRatio, displayNum, color } = computeBatteryRing(pct, connected);
  const charging = Boolean(connected && batteryLabel && /charging/i.test(batteryLabel));
  const isWired = Boolean(connected && (pct === null || pct === undefined) && batteryLabel && /^wired$/i.test(batteryLabel.trim()));
  const isGameSir = Boolean(modelId?.startsWith("gamesir_"));
  const r = 13.5;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - fillRatio);

  const tooltip =
    connected && pct !== null && pct !== undefined
      ? `${
          isGameSir
            ? "GameSir HID Battery"
            : modelId === "x10"
              ? "EasySMX X10 KRLY BLE Battery"
              : modelId === "x20" || modelId === "x20_pro" || modelId === "generic_keylinker"
                ? "EasySMX KeyLinker BLE Battery"
                : "Controller Battery"
        } (${displayNum}%)${charging ? " · Charging" : ""}`
      : isWired
        ? "USB Wired Power (no internal battery)"
        : charging
          ? "Charging via USB"
          : connected
            ? isGameSir
              ? "Reading GameSir HID battery telemetry..."
              : nativeSupported === false
                ? "Connected (use Bluetooth or native HID/BLE for live battery %)"
                : modelId === "x10"
                  ? "Reading X10 battery via KRLY BLE (keep PC Bluetooth ON)"
                  : "Reading controller battery over BLE (keep PC Bluetooth ON)"
            : "Battery level not reported";

  return (
    <div
      data-testid="bottom-pill-battery-ring"
      data-battery-level={level}
      title={tooltip}
      style={{
        position: "relative",
        width: 38,
        height: 38,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <svg width="38" height="38" viewBox="0 0 34 34" style={{ transform: "rotate(-90deg)" }}>
        <circle
          cx="17"
          cy="17"
          r={r}
          fill="rgba(10, 12, 16, 0.72)"
          stroke={isWired ? "rgba(56, 189, 248, 0.45)" : "rgba(255, 255, 255, 0.14)"}
          strokeWidth="2.3"
        />
        {level > 0 && (
          <circle
            cx="17"
            cy="17"
            r={r}
            fill="none"
            stroke={charging ? "#34D399" : color}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dashOffset}
            style={{
              transition: "stroke-dashoffset 280ms cubic-bezier(0.22, 1, 0.36, 1), stroke 220ms ease",
            }}
          />
        )}
      </svg>
      <span
        style={{
          position: "absolute",
          fontFamily: "var(--font-futuristic)",
          fontSize: isWired ? 8 : displayNum.length >= 3 ? 8.5 : 9.5,
          fontWeight: 700,
          color: isWired ? "#7DD3FC" : level > 0 ? "#F8FAFC" : "rgba(218, 224, 234, 0.56)",
          lineHeight: 1,
          letterSpacing: "0.01em",
        }}
      >
        {isWired ? "USB" : displayNum}
      </span>
      {charging && (
        <span
          aria-label="Charging"
          style={{
            position: "absolute",
            top: -1,
            right: -1,
            width: 13,
            height: 13,
            borderRadius: "50%",
            background: "#0B111C",
            border: "1px solid rgba(52, 211, 153, 0.72)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 8px rgba(52, 211, 153, 0.65)",
          }}
        >
          <svg width="8" height="8" viewBox="0 0 24 24" fill="#34D399">
            <path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" />
          </svg>
        </span>
      )}
    </div>
  );
}

/**
 * Bottom-Right Metallic Dark-Grey Controller Dock + No-Blur No-Scroll Quick Panel
 * + Clean Right-Side Controller Render (above Date/Greeting when collapsed, smoothly hides when expanded).
 */
export const PS5BottomControllerDock = memo(function PS5BottomControllerDock({
  open,
  onToggleOpen,
  onClose,
  slots,
  activeSlot,
  studioConfig,
  cardFlipped,
  onToggleCardFlip,
  muted,
  surpriseFeedback,
  pistonHeader,
  onSelectSlot,
  onOpenPickerForSlot,
  onRemoveSlot,
  onChangeFinish,
  onRefreshLive,
  onToggleEco,
  onTogglePcMode,
  onToggleHaptics,
  onToggleMouseMode,
  onOpenStudio,
  onToggleMuted,
  onChangeMasterVibration,
  onChangeRgbBrightness,
  onVibrateTest,
  onSurpriseMe,
}: PS5BottomControllerDockProps) {
  useEscapeLayer(open, onClose);
  const [ambient, updateAmbient] = useAmbientSettings();
  const [motionExpanded, setMotionExpanded] = useState(false);
  const [overlayCfg, setOverlayCfg] = useState<OverlayConfig | null>(null);
  const isConnected = Boolean(activeSlot?.connected);

  useEffect(() => {
    let active = true;
    void backend.getOverlayConfig().then((cfg) => {
      if (active) setOverlayCfg(cfg);
    });
    if (!isTauriRuntime()) {
      return () => {
        active = false;
      };
    }
    let unlisten: (() => void) | null = null;
    void (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        if (!active) return;
        unlisten = await listen<OverlayConfig>("overlay-config-updated", (ev) => {
          if (active && ev.payload) setOverlayCfg(ev.payload);
        });
      } catch {
        // Ignore outside Tauri
      }
    })();
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);
  const prevConnectedRef = useRef<boolean>(isConnected);
  const [fallbackGlowHex, setFallbackGlowHex] = useState<string>(() => pickRandomDockRgb());
  const [justConnected, setJustConnected] = useState<boolean>(isConnected);
  const [connectBurstId, setConnectBurstId] = useState<number>(isConnected ? 1 : 0);

  useEffect(() => {
    let timer: number | undefined;
    if (isConnected && !prevConnectedRef.current) {
      setFallbackGlowHex((prev) => pickRandomDockRgb(prev));
      setJustConnected(true);
      setConnectBurstId((n) => n + 1);
      timer = window.setTimeout(() => setJustConnected(false), 2400);
    } else if (!isConnected) {
      setJustConnected(false);
    }
    prevConnectedRef.current = isConnected;
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isConnected]);

  // Brief arrival bloom when mounted already connected
  useEffect(() => {
    if (!isConnected) return;
    const timer = window.setTimeout(() => setJustConnected(false), 1800);
    return () => window.clearTimeout(timer);
  }, []);

  const isRainbowRgb =
    isConnected &&
    Boolean(activeSlot?.has_rgb) &&
    !activeSlot?.eco_mode &&
    (studioConfig.rgb.mode === "Rainbow" ||
      studioConfig.rgb.mode === "Cycle" ||
      studioConfig.rgb.effect === "rainbow_wave" ||
      studioConfig.rgb.effect === "color_fade");

  const useExplicitControllerRgb =
    isConnected &&
    Boolean(activeSlot?.has_rgb) &&
    !activeSlot?.eco_mode &&
    studioConfig.rgb.mode !== "Off" &&
    !isRainbowRgb &&
    isUsableGlowColor(studioConfig.rgb.colorHex);

  const activeGlowHex = useExplicitControllerRgb ? studioConfig.rgb.colorHex : fallbackGlowHex;
  const [glowR, glowG, glowB] = parseHexToRgb(activeGlowHex) ?? [56, 189, 248];
  const isAutoScanning = !isConnected;

  const currentFinishLabel =
    activeSlot?.available_finishes.find((f) => f.id === activeSlot.finish_id)?.label ??
    "Standard";
  const shortPadName = activeSlot
    ? activeSlot.display_name.replace(/^EasySMX\s+/i, "")
    : "Connect Controller";
  const activeLivingWorld =
    ambient.livingMode === "fixed"
      ? LIVING_WORLDS.find((w) => w.id === ambient.livingWorldId) ?? LIVING_WORLDS[0]
      : LIVING_WORLDS[ambient.livingSeed % LIVING_WORLDS.length] ?? LIVING_WORLDS[0];

  const quickTiles: {
    id: string;
    label: string;
    kind: "toggle" | "action";
    active: boolean;
    disabled: boolean;
    onClick: () => void;
  }[] = [
    {
      id: "eco",
      label: "Eco Saver",
      kind: "toggle",
      active: Boolean(activeSlot?.eco_mode),
      onClick: () => activeSlot && onToggleEco(activeSlot.slot_index),
      disabled: !activeSlot,
    },
    {
      id: "pcmode",
      label: "PC Mode",
      kind: "toggle",
      active: studioConfig.pcMode.enabled,
      onClick: onTogglePcMode,
      disabled: false,
    },
    {
      id: "haptics",
      label: "Haptics",
      kind: "toggle",
      active: studioConfig.vibration.universalHaptics && !activeSlot?.eco_mode,
      onClick: onToggleHaptics,
      disabled: Boolean(activeSlot?.eco_mode),
    },
    {
      id: "mouse",
      label: "Mouse Mode",
      kind: "toggle",
      active: studioConfig.mouseMode.enabled,
      onClick: onToggleMouseMode,
      disabled: false,
    },
    {
      id: "overlay",
      label: "HUD Overlay",
      kind: "toggle",
      active: Boolean(overlayCfg?.enabled),
      onClick: () => {
        playCue("enter");
        void backend.toggleOverlayWindow().then(setOverlayCfg);
      },
      disabled: false,
    },
    {
      id: "sound",
      label: muted ? "UI Muted" : "UI Sounds",
      kind: "toggle",
      active: !muted,
      onClick: onToggleMuted,
      disabled: false,
    },
  ];

  return (
    <>
      {/* Transparent Click-Away Listener ONLY (Zero blur, zero screen dimming!) */}
      {open && (
        <div
          data-testid="dock-clickaway-layer"
          onClick={() => {
            playCue("back");
            onClose();
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 118,
            background: "transparent",
          }}
        />
      )}

      {/* Bottom-Right Anchored Stack:
          [Right-Side Frameless Controller (hides when expanded)]
          -> [Piston Date/Greeting Header]
          -> [No-Scroll Metallic Quick Panel (when expanded)]
          -> [Sculpted Metallic Dark-Grey Controller Pill] */}
      <div
        data-testid="horizon-bottom-dock-stack"
        className="wake-ui-part wake-ui-d3"
        style={{
          position: "fixed",
          right: 36,
          bottom: 14,
          zIndex: 124,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          gap: 10,
          pointerEvents: "none",
        }}
      >
        {/* Clean Right-Side Controller right above the date/greeting (No glow; smoothly hides on expand and returns on collapse) */}
        <AnimatePresence initial={false}>
          {!open && activeSlot && (
            <motion.div
              key={`right-side-pad-${activeSlot.model_id}-${activeSlot.finish_id}`}
              data-testid="horizon-right-side-controller"
              initial={{ opacity: 0, y: 12, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.9 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              style={{
                pointerEvents: "auto",
                display: "flex",
                justifyContent: "flex-end",
                paddingRight: 10,
                marginBottom: -4,
              }}
            >
              <img
                src={cardFlipped ? activeSlot.rear_image_path : activeSlot.image_path}
                alt={activeSlot.display_name}
                title={`${activeSlot.display_name} (click to flip front/rear)`}
                onClick={onToggleCardFlip}
                style={{
                  width: 246,
                  maxHeight: 160,
                  objectFit: "contain",
                  cursor: "pointer",
                  filter: "drop-shadow(0 18px 26px rgba(0, 0, 0, 0.72))",
                  transition: "transform 180ms ease",
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Piston Greeting Header: Rides smoothly upward above the detached Media Pod & Quick Panel */}
        {pistonHeader && (
          <motion.div
            layout="position"
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            style={{ pointerEvents: "auto" }}
          >
            {pistonHeader}
          </motion.div>
        )}

        {/* Detached macOS / Rainmeter Floating Media Pod (10px air gap above Quick Panel, matching dark obsidian finish) */}
        <FloatingMediaWidget open={open} />

        {/* Upward Expanding Quick Panel (Tall enough to fit EVERY control cleanly with ZERO scrollbar!) */}
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="bottom-quick-panel"
              data-testid="controller-pill-popover"
              role="dialog"
              aria-label="Controller Quick Panel"
              initial={{ opacity: 0, height: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, height: "auto", y: 0, scale: 1 }}
              exit={{ opacity: 0, height: 0, y: 10, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 400, damping: 34 }}
              style={{
                width: 408,
                overflow: "hidden",
                transformOrigin: "bottom right",
                pointerEvents: "auto",
              }}
            >
              <div
                style={{
                  borderRadius: 20,
                  padding: "11px 13px",
                  background:
                    "linear-gradient(180deg, rgba(31, 34, 41, 0.96) 0%, rgba(19, 21, 27, 0.98) 54%, rgba(14, 16, 21, 0.99) 100%)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  boxShadow:
                    "0 24px 56px rgba(0, 0, 0, 0.76), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 7,
                }}
              >
                {/* Header Telemetry + Quick Actions */}
                <div
                  style={{
                    padding: "9px 11px",
                    borderRadius: 13,
                    background: "rgba(255, 255, 255, 0.04)",
                    border: "1px solid rgba(255, 255, 255, 0.09)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  {activeSlot ? (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontFamily: "var(--font-display)", fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>
                            {activeSlot.display_name}
                          </div>
                          <div style={{ fontSize: 11, color: "rgba(216, 224, 234, 0.68)", marginTop: 2 }}>
                            Player {activeSlot.slot_index} ·{" "}
                            {activeSlot.connected
                              ? `${activeSlot.transport_label} · ${activeSlot.polling_hz} Hz`
                              : "Offline (local profile)"}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                          <button
                            type="button"
                            data-testid="popover-scan-live-btn"
                            onClick={onRefreshLive}
                            style={metallicChipStyle}
                          >
                            Scan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              playCue("enter");
                              onClose();
                              onOpenStudio();
                            }}
                            style={metallicPrimaryChipStyle}
                          >
                            Studio
                          </button>
                        </div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        <button
                          type="button"
                          data-testid="popover-vibrate-btn"
                          onClick={onVibrateTest}
                          disabled={Boolean(activeSlot.eco_mode)}
                          style={{
                            ...metallicPrimaryChipStyle,
                            height: 30,
                            fontSize: 11.5,
                            opacity: activeSlot.eco_mode ? 0.42 : 1,
                          }}
                        >
                          Vibrate Pad
                        </button>
                        <button
                          type="button"
                          data-testid="popover-surprise-btn"
                          onClick={onSurpriseMe}
                          style={{
                            ...metallicChipStyle,
                            height: 30,
                            fontSize: 11.5,
                          }}
                        >
                          Surprise Me
                        </button>
                      </div>
                      {surpriseFeedback && (
                        <div style={{ fontSize: 11, color: "#CBD5E1", lineHeight: 1.3 }}>
                          {surpriseFeedback}
                        </div>
                      )}
                    </>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: "#FFFFFF" }}>No controller assigned</div>
                        <div style={{ fontSize: 11, color: "rgba(216, 224, 234, 0.62)", marginTop: 2 }}>
                          Connect via USB / 2.4 GHz / BLE or pick a model.
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="popover-add-first-btn"
                        onClick={() => {
                          onOpenPickerForSlot(1);
                          onClose();
                        }}
                        style={metallicPrimaryChipStyle}
                      >
                        + Add
                      </button>
                    </div>
                  )}
                </div>

                {/* Player Slots P1-P4 */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                  {[1, 2, 3, 4].map((idx) => {
                    const s = slots.find((item) => item.slot_index === idx) ?? null;
                    const isActive = activeSlot?.slot_index === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        data-testid={`popover-slot-${idx}`}
                        onClick={() => {
                          if (s) onSelectSlot(idx);
                          else {
                            onOpenPickerForSlot(idx);
                            onClose();
                          }
                        }}
                        style={{
                          padding: "6px 5px",
                          borderRadius: 11,
                          border: `1px solid ${isActive ? "rgba(255, 255, 255, 0.42)" : "rgba(255,255,255,0.10)"}`,
                          background: isActive
                            ? "linear-gradient(180deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.09) 100%)"
                            : "rgba(255,255,255,0.04)",
                          color: "#FFFFFF",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 2,
                        }}
                      >
                        <span style={{ fontSize: 9.5, fontWeight: 700, color: isActive ? "#FFFFFF" : "rgba(210,218,228,0.56)" }}>
                          P{idx}
                        </span>
                        <span style={{ fontSize: 10.5, fontWeight: 600, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {s ? s.display_name.replace(/^EasySMX\s+/i, "") : "+ Empty"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* 2x3 Quick Toggles */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {quickTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      data-testid={`popover-tile-${tile.id}`}
                      disabled={tile.disabled}
                      onClick={tile.onClick}
                      style={{
                        height: 44,
                        padding: "6px 9px",
                        borderRadius: 11,
                        border: `1px solid ${tile.active ? "rgba(255, 255, 255, 0.36)" : "rgba(255,255,255,0.10)"}`,
                        background: tile.active
                          ? "linear-gradient(180deg, rgba(240, 244, 248, 0.95) 0%, rgba(210, 218, 228, 0.92) 100%)"
                          : "rgba(255,255,255,0.045)",
                        color: tile.active ? "#0E1117" : "#F1F5F9",
                        opacity: tile.disabled ? 0.38 : 1,
                        cursor: tile.disabled ? "default" : "pointer",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 8.5,
                          fontWeight: 700,
                          letterSpacing: "0.07em",
                          color: tile.active
                            ? "#334155"
                            : tile.kind === "action"
                              ? "#94A3B8"
                              : "rgba(203, 213, 225, 0.62)",
                        }}
                      >
                        {tile.kind === "action" ? "OPEN ->" : tile.active ? "ON" : "OFF"}
                      </span>
                      <span style={{ fontSize: 11.5, fontWeight: 600 }}>{tile.label}</span>
                    </button>
                  ))}
                </div>

                {/* Compact Sliders */}
                <div
                  style={{
                    padding: "8px 11px",
                    borderRadius: 11,
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(255,255,255,0.09)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    opacity: activeSlot?.eco_mode ? 0.45 : 1,
                  }}
                >
                  {activeSlot?.has_rgb && (
                    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                        <span style={{ color: "rgba(218, 226, 236, 0.78)" }}>RGB Brightness</span>
                        <span style={{ fontWeight: 700 }}>{activeSlot?.eco_mode ? "ECO" : `${studioConfig.rgb.brightness}%`}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        disabled={Boolean(activeSlot?.eco_mode)}
                        value={studioConfig.rgb.brightness}
                        onChange={(e) => onChangeRgbBrightness(Number(e.target.value))}
                        className="ps5-slider"
                      />
                    </label>
                  )}
                  <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                      <span style={{ color: "rgba(218, 226, 236, 0.78)" }}>Master Vibration</span>
                      <span style={{ fontWeight: 700 }}>{activeSlot?.eco_mode ? "ECO" : `${studioConfig.vibration.masterIntensity}%`}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={Boolean(activeSlot?.eco_mode)}
                      value={studioConfig.vibration.masterIntensity}
                      onChange={(e) => onChangeMasterVibration(Number(e.target.value))}
                      className="ps5-slider"
                    />
                  </label>
                </div>

                {/* Backdrop Motion Compact Row */}
                <div
                  data-testid="popover-ambient-panel"
                  style={{
                    padding: "7px 11px",
                    borderRadius: 11,
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(255,255,255,0.09)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div style={{ fontSize: 11, color: "rgba(226, 232, 240, 0.82)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <strong>Atmosphere:</strong>{" "}
                      {ambient.livingMode === "still"
                        ? "Still (0% GPU)"
                        : ambient.livingMode === "fixed"
                          ? activeLivingWorld.name
                          : `Evolve · ${activeLivingWorld.name}`}
                    </div>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                      {ambient.livingMode === "evolve" && (
                        <button
                          type="button"
                          data-testid="popover-ambient-next-btn"
                          title="Morph smoothly to next living shader world"
                          onClick={() => {
                            playCue("nav");
                            updateAmbient({ livingSeed: ambient.livingSeed + 1 });
                          }}
                          style={{ ...metallicChipStyle, height: 22, padding: "0 8px", fontSize: 10 }}
                        >
                          Next
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="popover-ambient-expand-btn"
                        onClick={() => {
                          playCue("nav");
                          setMotionExpanded((v) => !v);
                        }}
                        style={{ ...metallicChipStyle, height: 22, padding: "0 9px", fontSize: 10 }}
                      >
                        {motionExpanded ? "Hide" : "Tune"}
                      </button>
                    </div>
                  </div>
                  {motionExpanded && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5 }}>
                        {(
                          [
                            { id: "evolve", label: "Evolve" },
                            { id: "fixed", label: "Fixed" },
                            { id: "still", label: "Still" },
                          ] as { id: LivingBackdropMode; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`living-mode-${opt.id}`}
                            onClick={() => {
                              playCue("nav");
                              updateAmbient({ livingMode: opt.id });
                            }}
                            style={
                              ambient.livingMode === opt.id
                                ? { ...metallicPrimaryChipStyle, height: 24, fontSize: 10.5 }
                                : { ...metallicChipStyle, height: 24, fontSize: 10.5 }
                            }
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      {ambient.livingMode === "fixed" && (
                        <select
                          data-testid="living-world-select"
                          value={ambient.livingWorldId}
                          onChange={(e) => {
                            playCue("nav");
                            updateAmbient({ livingWorldId: e.target.value as LivingWorldId });
                          }}
                          className="hz-select"
                          style={{ height: 28, fontSize: 11 }}
                        >
                          {LIVING_WORLDS.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name} - {w.tagline}
                            </option>
                          ))}
                        </select>
                      )}
                      {ambient.livingMode !== "still" && (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 5 }}>
                          <button
                            type="button"
                            data-testid="living-dashboard-art-on"
                            onClick={() => {
                              playCue("nav");
                              updateAmbient({ dashboardArt: true });
                            }}
                            style={
                              ambient.dashboardArt
                                ? { ...metallicPrimaryChipStyle, height: 23, fontSize: 10 }
                                : { ...metallicChipStyle, height: 23, fontSize: 10 }
                            }
                          >
                            Game Art + Worlds
                          </button>
                          <button
                            type="button"
                            data-testid="living-dashboard-art-off"
                            onClick={() => {
                              playCue("nav");
                              updateAmbient({ dashboardArt: false });
                            }}
                            style={
                              !ambient.dashboardArt
                                ? { ...metallicPrimaryChipStyle, height: 23, fontSize: 10 }
                                : { ...metallicChipStyle, height: 23, fontSize: 10 }
                            }
                          >
                            Pure Worlds
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Clean Footer Action Row */}
                {activeSlot && (
                  <div style={{ display: "flex", gap: 6 }}>
                    {activeSlot.available_finishes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onChangeFinish(activeSlot.slot_index)}
                        style={{ ...metallicChipStyle, height: 29, padding: "0 10px", fontSize: 11 }}
                      >
                        {currentFinishLabel}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onOpenPickerForSlot(activeSlot.slot_index);
                        onClose();
                      }}
                      style={{ ...metallicChipStyle, flex: 1, height: 29, fontSize: 11 }}
                    >
                      Switch Model
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSlot(activeSlot.slot_index)}
                      style={{
                        ...metallicChipStyle,
                        height: 29,
                        padding: "0 11px",
                        fontSize: 11,
                        color: "#FDA4AF",
                        borderColor: "rgba(251, 113, 133, 0.3)",
                      }}
                    >
                      Remove P{activeSlot.slot_index}
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* High-Craft Modern Metallic Dark-Grey Sculpted Controller Pill (Compositor-Only Racing Outline + RGB Connect Glow) */}
        <motion.button
          type="button"
          data-testid="horizon-bottom-controller-pill"
          data-scan-state={isAutoScanning ? "scanning" : "connected"}
          data-glow-color={isConnected ? (isRainbowRgb ? "rainbow" : activeGlowHex) : "scanning"}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.985 }}
          transition={{ duration: 0.14 }}
          onClick={() => {
            playCue(open ? "back" : "enter");
            onToggleOpen();
          }}
          style={{
            pointerEvents: "auto",
            position: "relative",
            width: 396,
            maxWidth: "calc(100vw - 48px)",
            height: 68,
            padding: "7px 14px 7px 9px",
            borderRadius: 21,
            background:
              "linear-gradient(180deg, rgba(50, 55, 65, 0.97) 0%, rgba(28, 31, 38, 0.99) 46%, rgba(16, 18, 24, 1) 100%)",
            border: open
              ? "1px solid rgba(255, 255, 255, 0.30)"
              : "1px solid rgba(255, 255, 255, 0.16)",
            boxShadow: isConnected
              ? justConnected
                ? `0 0 24px rgba(${glowR}, ${glowG}, ${glowB}, 0.42), 0 16px 36px rgba(0, 0, 0, 0.74), inset 0 1px 0 rgba(255, 255, 255, 0.30)`
                : `0 0 14px rgba(${glowR}, ${glowG}, ${glowB}, 0.22), 0 14px 32px rgba(0, 0, 0, 0.66), inset 0 1px 0 rgba(255, 255, 255, 0.24)`
              : open
                ? "0 18px 40px rgba(0, 0, 0, 0.76), inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 0 -1px 0 rgba(0, 0, 0, 0.65)"
                : "0 14px 32px rgba(0, 0, 0, 0.64), inset 0 1px 0 rgba(255, 255, 255, 0.20), inset 0 -1px 0 rgba(0, 0, 0, 0.62)",
            color: "#F8FAFC",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            cursor: "pointer",
            whiteSpace: "nowrap",
            contain: "layout style",
            transition: "box-shadow 420ms cubic-bezier(0.22, 1, 0.36, 1), border-color 360ms ease",
          }}
        >
          {/* Full-Pill Perimeter Rim: 100% GPU-Composited Rotating Conic Ring (0 Blink Repaints, Silky up to 300 FPS) */}
          {isAutoScanning ? (
            <span
              aria-hidden="true"
              data-testid="dock-pill-scan-outline"
              className="hz-pill-border-mask"
            >
              <span className="hz-pill-conic-spinner" />
            </span>
          ) : (
            <span
              key={connectBurstId}
              aria-hidden="true"
              data-testid="dock-pill-rgb-glow"
              className={`hz-pill-border-mask ${justConnected ? "hz-pill-connect-surge" : ""}`}
            >
              {isRainbowRgb ? (
                <span className="hz-pill-rainbow-spinner" />
              ) : (
                <span
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: `linear-gradient(90deg, ${activeGlowHex} 0%, rgba(255,255,255,0.68) 50%, ${activeGlowHex} 100%)`,
                    opacity: justConnected ? 0.85 : 0.24,
                  }}
                />
              )}
            </span>
          )}

          <span style={{ display: "inline-flex", alignItems: "center", gap: 12, minWidth: 0, position: "relative", zIndex: 3 }}>
          {/* Recessed Machined Dark Titanium Controller Bay */}
          <span
            style={{
              width: 62,
              height: 52,
              borderRadius: 14,
              background: "linear-gradient(180deg, #0D1015 0%, #191D25 100%)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              boxShadow: "inset 0 2px 7px rgba(0, 0, 0, 0.72), 0 1px 0 rgba(255, 255, 255, 0.08)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
              flexShrink: 0,
            }}
          >
            {activeSlot ? (
              <img
                src={activeSlot.image_path}
                alt={activeSlot.display_name}
                style={{ width: 52, height: 40, objectFit: "contain" }}
              />
            ) : (
              <span style={{ fontSize: 19, fontWeight: 700, color: "#94A3B8" }}>+</span>
            )}
          </span>

          {/* Subtle Vertical Machined Groove */}
          <span
            style={{
              width: 1,
              height: 32,
              background:
                "linear-gradient(180deg, transparent 0%, rgba(255,255,255,0.16) 50%, transparent 100%)",
              flexShrink: 0,
            }}
          />

          {/* Connection LED Dot + Circular 4-Level Battery Ring */}
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <span
              className={isAutoScanning ? "hz-scan-dot-pulse" : undefined}
              style={{
                width: 8.5,
                height: 8.5,
                borderRadius: "50%",
                backgroundColor: isConnected ? "#34D399" : "#7DD3FC",
                boxShadow: isConnected
                  ? `0 0 9px rgba(${glowR}, ${glowG}, ${glowB}, 0.9), 0 0 6px rgba(52, 211, 153, 0.85)`
                  : "0 0 8px rgba(125, 211, 252, 0.75)",
                flexShrink: 0,
              }}
            />
            <BatteryLevelCircle
              pct={activeSlot?.battery_pct}
              connected={isConnected}
              batteryLabel={activeSlot?.battery_label}
              modelId={activeSlot?.model_id}
              nativeSupported={activeSlot?.native_supported}
            />
          </span>

          {/* Model + Finish Stack */}
          <span
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              lineHeight: 1.18,
              minWidth: 0,
              overflow: "hidden",
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 14.5,
                fontWeight: 600,
                color: "#F8FAFC",
                letterSpacing: "-0.01em",
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: 195,
              }}
            >
              {activeSlot ? `${shortPadName} · ${currentFinishLabel}` : shortPadName}
            </span>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 500,
                color: isConnected ? "#6EE7B7" : "rgba(186, 230, 253, 0.78)",
                marginTop: 2,
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: 195,
              }}
            >
              {activeSlot
                ? activeSlot.connected
                  ? `Player ${activeSlot.slot_index} · Connected`
                  : `Player ${activeSlot.slot_index} · Auto-scanning`
                : "Auto-scanning · Click to assign"}
            </span>
          </span>
          </span>

          {/* Recessed Circular Metallic Chevron Well */}
          <span
            style={{
              position: "relative",
              zIndex: 3,
              width: 34,
              height: 34,
              borderRadius: 11,
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.11)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <motion.svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="rgba(232, 238, 246, 0.88)"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              animate={{ rotate: open ? 180 : 0 }}
              transition={{ duration: 0.18 }}
            >
              <path d="M18 15l-6-6-6 6" />
            </motion.svg>
          </span>
        </motion.button>
      </div>
    </>
  );
});

const metallicChipStyle: React.CSSProperties = {
  height: 26,
  padding: "0 11px",
  borderRadius: 9,
  background: "linear-gradient(180deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.04) 100%)",
  border: "1px solid rgba(255, 255, 255, 0.13)",
  color: "#E2E8F0",
  fontSize: 11,
  fontWeight: 600,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
};

const metallicPrimaryChipStyle: React.CSSProperties = {
  height: 26,
  padding: "0 12px",
  borderRadius: 9,
  background: "linear-gradient(180deg, rgba(248, 250, 252, 0.96) 0%, rgba(214, 222, 232, 0.94) 100%)",
  border: "1px solid rgba(255, 255, 255, 0.45)",
  color: "#0F172A",
  fontSize: 11,
  fontWeight: 700,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
};
