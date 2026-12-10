import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { backend, type OverlayConfig, type PlayerSlot } from "../../bridge";
import { playCue } from "../../audio";
import { LANGUAGE_OPTIONS, tr, type AppLang } from "../../i18n";
import { useEscapeLayer } from "../../lib/escapeStack";
import { switchEdgeBank, type EdgeSlotIndex, type StudioConfigState } from "../studio/studioConfig";
import { HorizonAgentSurface } from "./HorizonAgentSpotlight";
import type { PS5StudioCategory } from "./PS5StudioWorkspace";

type DockItemId = "deck" | "docks" | "agent" | "feel" | "language" | "settings";

interface PS5ControlCenterProps {
  open: boolean;
  slots: PlayerSlot[];
  activeSlot: PlayerSlot | null;
  studioConfig: StudioConfigState;
  muted: boolean;
  language: string;
  onClose: () => void;
  onUpdateConfig: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onFocusPlayer: (slotIndex: number) => void;
  onOpenPickerForSlot: (slotIndex: number) => void;
  onScanLiveControllers: () => void;
  onToggleEco: (slotIndex: number) => void;
  onTogglePcMode: () => void;
  onToggleHaptics: () => void;
  onToggleMouseMode: () => void;
  onToggleMuted: () => void;
  onSelectLanguage: (lang: AppLang) => void;
  onOpenSettings: () => void;
  onOpenControllers: () => void;
  onOpenStudioCategory: (cat: PS5StudioCategory) => void;
  requestedDock?: DockItemId | null;
  onRequestedDockConsumed?: () => void;
  initialAgentPrompt?: string | null;
  onInitialAgentPromptConsumed?: () => void;
}

/**
 * Authentic PS5-Style Bottom Floating Circular Icon Dock + Sculptural Hovering Action Cards.
 * Triggered by Tab, top-right Control Center button, or holding the Xbox/Guide button (600ms).
 * Contains ZERO "Clean Mode" and ZERO "Couch Mouse" - only real wired controls.
 */
export function PS5ControlCenter({
  open,
  slots,
  activeSlot,
  studioConfig,
  muted,
  language,
  onClose,
  onUpdateConfig,
  onFocusPlayer,
  onOpenPickerForSlot,
  onScanLiveControllers,
  onToggleEco,
  onTogglePcMode,
  onToggleHaptics,
  onToggleMouseMode,
  onToggleMuted,
  onSelectLanguage,
  onOpenSettings,
  onOpenControllers,
  onOpenStudioCategory,
  requestedDock = null,
  onRequestedDockConsumed,
  initialAgentPrompt = null,
  onInitialAgentPromptConsumed,
}: PS5ControlCenterProps) {
  const [activeDock, setActiveDock] = useState<DockItemId>("deck");
  const [bankNotice, setBankNotice] = useState<string | null>(null);
  const [hudConfig, setHudConfig] = useState<OverlayConfig | null>(null);

  useEffect(() => {
    if (!open) return;
    void backend.getOverlayConfig().then(setHudConfig).catch(() => {});
  }, [open]);

  useEffect(() => {
    if (open && requestedDock) {
      setActiveDock(requestedDock);
      onRequestedDockConsumed?.();
    }
  }, [open, requestedDock]);

  useEscapeLayer(open, () => {
    playCue("back");
    onClose();
  });

  function activateBank(idx: EdgeSlotIndex) {
    const names = ["Bank 1 (Default)", "Bank 2 (Competitive FPS)", "Bank 3 (Sim Racing)", "Bank 4 (Endurance)"];
    playCue("enter");
    onUpdateConfig((prev) => switchEdgeBank(prev, idx));
    setBankNotice(`Active bank switched to ${names[idx - 1]} · Shortcut: Alt+${idx}`);
    if (activeSlot && !activeSlot.eco_mode) {
      void backend.sendRumblePulse(activeSlot.slot_index, 25, 35, 90).catch(() => {});
    }
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.altKey) {
        if (e.code === "Digit1" || e.key === "1") { e.preventDefault(); activateBank(1); }
        else if (e.code === "Digit2" || e.key === "2") { e.preventDefault(); activateBank(2); }
        else if (e.code === "Digit3" || e.key === "3") { e.preventDefault(); activateBank(3); }
        else if (e.code === "Digit4" || e.key === "4") { e.preventDefault(); activateBank(4); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, activeSlot?.slot_index, activeSlot?.eco_mode]);

  const dockButtons: { id: DockItemId; label: string; icon: ReactNode }[] = [
    {
      id: "deck",
      label: "Quick Deck",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <line x1="4" y1="6" x2="20" y2="6" />
          <circle cx="9" cy="6" r="2" fill="currentColor" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <circle cx="15" cy="12" r="2" fill="currentColor" />
          <line x1="4" y1="18" x2="20" y2="18" />
          <circle cx="11" cy="18" r="2" fill="currentColor" />
        </svg>
      ),
    },
    {
      id: "docks",
      label: tr(language, "controllers"),
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="6" width="20" height="12" rx="5" />
          <path d="M6 12h4M8 10v4" />
          <circle cx="16" cy="11" r="1" fill="currentColor" />
          <circle cx="18" cy="13" r="1" fill="currentColor" />
        </svg>
      ),
    },
    {
      id: "agent",
      label: "Agent XCTL",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
        </svg>
      ),
    },
    {
      id: "feel",
      label: "Sound & Feel",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </svg>
      ),
    },
    {
      id: "language",
      label: "Language",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
      ),
    },
    {
      id: "settings",
      label: tr(language, "settings"),
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
  ];

  const overlay = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="hz-control-center-backdrop"
          data-testid="ps5-control-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => {
            playCue("back");
            onClose();
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 132,
            background:
              "linear-gradient(180deg, rgba(4, 7, 16, 0.32) 0%, rgba(4, 7, 16, 0.72) 60%, rgba(3, 6, 14, 0.90) 100%)",
            backdropFilter: "blur(18px)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end",
            alignItems: "center",
            padding: "0 36px 26px",
            gap: 16,
          }}
        >
          {/* Elastic Spring Pop-Up Liquid-Glass Card Deck */}
          <motion.div
            initial={{ opacity: 0, y: 48, scale: 0.91 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 34, scale: 0.93 }}
            transition={{ type: "spring", stiffness: 400, damping: 27, mass: 0.85 }}
            onClick={(e) => e.stopPropagation()}
            className="hz-liquid-glass"
            style={{
              width: "min(900px, 100%)",
              padding: "20px 22px",
              borderRadius: 26,
              display: "flex",
              flexDirection: "column",
              gap: 14,
              overflow: "hidden",
            }}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeDock}
                initial={{ opacity: 0, y: 10, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.99 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                style={{ display: "flex", flexDirection: "column", gap: 14 }}
              >
          {activeDock === "deck" && (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD", textTransform: "uppercase" }}>
                    {tr(language, "controlCenter")} · HOLD GUIDE / TAB
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 700, color: "#FFFFFF", marginTop: 2 }}>
                      Onboard Bank &amp; Live Toggles
                    </div>
                    {activeSlot && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "3px 10px",
                          borderRadius: 999,
                          background: activeSlot.connected
                            ? "rgba(16, 185, 129, 0.18)"
                            : "rgba(255,255,255,0.08)",
                          border: activeSlot.connected
                            ? "1px solid rgba(52, 211, 153, 0.45)"
                            : "1px solid rgba(255,255,255,0.14)",
                          fontSize: 11,
                          fontWeight: 700,
                          color: activeSlot.connected ? "#6EE7B7" : "rgba(220,232,250,0.72)",
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            background: activeSlot.connected ? "#34D399" : "#94A3B8",
                          }}
                        />
                        Player {activeSlot.slot_index} - {activeSlot.connected ? "Connected" : "Offline"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Onboard Memory Bank Pills */}
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {([1, 2, 3, 4] as EdgeSlotIndex[]).map((idx) => {
                    const labels = ["Alt+1", "Alt+2", "Alt+3", "Alt+4"];
                    const active = studioConfig.activeEdgeSlot === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        data-testid={`cc-bank-${idx}`}
                        title={`Switch to Bank ${idx} (Shortcut: Alt+${idx})`}
                        onClick={() => activateBank(idx)}
                        className={active ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                        style={{ height: 32, padding: "0 13px", fontSize: 11.5 }}
                      >
                        {labels[idx - 1]}
                      </button>
                    );
                  })}
                </div>
              </div>
              {bankNotice && (
                <div data-testid="cc-bank-notice" style={{ fontSize: 12, color: "#6EE7B7", fontWeight: 600 }}>
                  {bankNotice}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                {[
                  {
                    id: "hud",
                    label: "3D HUD Overlay",
                    sub: hudConfig?.enabled
                      ? hudConfig.click_through
                        ? "Locked · On Top"
                        : "Floating · Drag"
                      : "Pad + Battery",
                    active: Boolean(hudConfig?.enabled),
                    onClick: () => {
                      playCue("enter");
                      void backend.toggleOverlayWindow().then(setHudConfig).catch(() => {});
                    },
                  },
                  {
                    id: "eco",
                    label: tr(language, "ecoSaver"),
                    sub: activeSlot?.eco_mode ? "Battery Guard" : "Full Power",
                    active: Boolean(activeSlot?.eco_mode),
                    onClick: () => activeSlot && onToggleEco(activeSlot.slot_index),
                  },
                  {
                    id: "haptics",
                    label: tr(language, "haptics"),
                    sub: studioConfig.vibration.universalHaptics ? "WASAPI Live" : "Standby",
                    active: studioConfig.vibration.universalHaptics && !activeSlot?.eco_mode,
                    onClick: onToggleHaptics,
                  },
                  {
                    id: "mouse",
                    label: tr(language, "mouseMode"),
                    sub: studioConfig.mouseMode.enabled ? "Pointer Live" : "Pointer Off",
                    active: studioConfig.mouseMode.enabled,
                    onClick: onToggleMouseMode,
                  },
                  {
                    id: "pcmode",
                    label: tr(language, "pcmode"),
                    sub: studioConfig.pcMode.enabled ? "Bridge Active" : "Native Pad",
                    active: studioConfig.pcMode.enabled,
                    onClick: onTogglePcMode,
                  },
                  {
                    id: "sound",
                    label: tr(language, "uiSounds"),
                    sub: muted ? "Muted" : "Console WAVs",
                    active: !muted,
                    onClick: onToggleMuted,
                  },
                ].map((tile, tIdx) => (
                  <motion.button
                    key={tile.id}
                    type="button"
                    data-testid={`ps5-cc-tile-${tile.id}`}
                    initial={{ opacity: 0, y: 12, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: tIdx * 0.03, type: "spring", stiffness: 460, damping: 28 }}
                    whileHover={{ y: -3, scale: 1.025 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={tile.onClick}
                    style={{
                      padding: "14px 14px",
                      borderRadius: 18,
                      textAlign: "left",
                      cursor: "pointer",
                      border: tile.active
                        ? "1px solid rgba(147, 197, 253, 0.78)"
                        : "1px solid rgba(255, 255, 255, 0.13)",
                      background: tile.active
                        ? "linear-gradient(145deg, rgba(46, 124, 246, 0.78), rgba(29, 78, 216, 0.72))"
                        : "rgba(255, 255, 255, 0.06)",
                      color: "#FFFFFF",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <span style={{ fontSize: 10, fontWeight: 700, opacity: 0.78 }}>
                      {tile.active ? "ACTIVE" : "OFF"}
                    </span>
                    <span style={{ fontSize: 13.5, fontWeight: 700 }}>{tile.label}</span>
                    <span style={{ fontSize: 11, color: "rgba(226, 236, 252, 0.76)" }}>{tile.sub}</span>
                  </motion.button>
                ))}
              </div>
            </>
          )}

          {activeDock === "docks" && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>
                    PLAYER DOCKS (P1 - P4)
                  </div>
                  <div style={{ fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 700, marginTop: 2 }}>
                    Switch Active Controller or Scan Hardware
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    onClick={onScanLiveControllers}
                    className="ps5-frosted-pill"
                    style={{ height: 34, padding: "0 14px", fontSize: 12 }}
                  >
                    {tr(language, "scanHardware")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenControllers();
                    }}
                    className="ps5-frosted-pill-primary"
                    style={{ height: 34, padding: "0 14px", fontSize: 12 }}
                  >
                    Open Docks Showcase
                  </button>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
                {[1, 2, 3, 4].map((idx) => {
                  const s = slots.find((sl) => sl.slot_index === idx) ?? null;
                  const active = activeSlot?.slot_index === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (s) onFocusPlayer(idx);
                        else {
                          onClose();
                          onOpenPickerForSlot(idx);
                        }
                      }}
                      style={{
                        padding: "12px 14px",
                        borderRadius: 18,
                        border: active
                          ? "2px solid #FFFFFF"
                          : "1px solid rgba(255,255,255,0.12)",
                        background: active
                          ? "rgba(46, 124, 246, 0.24)"
                          : "rgba(255,255,255,0.04)",
                        color: "#FFFFFF",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: "#93C5FD" }}>
                        PLAYER {idx}
                      </span>
                      {s ? (
                        <>
                          <img src={s.image_path} alt={s.display_name} style={{ height: 46, objectFit: "contain" }} />
                          <span style={{ fontSize: 12.5, fontWeight: 700 }}>{s.display_name.replace(/^EasySMX\s+/i, "")}</span>
                          <span style={{ fontSize: 10.5, color: s.connected ? "#6EE7B7" : "rgba(255,255,255,0.52)" }}>
                            {s.connected ? s.transport_label : "Offline"}
                          </span>
                        </>
                      ) : (
                        <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.58)", padding: "18px 0" }}>
                          + Assign Controller
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {activeDock === "agent" && (
            <HorizonAgentSurface
              compact
              activeSlot={activeSlot}
              studioConfig={studioConfig}
              onUpdateConfig={onUpdateConfig}
              onOpenStudioCategory={(cat) => {
                onOpenStudioCategory(cat);
                onClose();
              }}
              onSyncPcMode={() => onTogglePcMode()}
              onSyncMouseMode={() => onToggleMouseMode()}
              onSyncAudioHaptics={() => onToggleHaptics()}
              onSyncEcoMode={() => activeSlot && onToggleEco(activeSlot.slot_index)}
              initialPrompt={initialAgentPrompt}
              onInitialPromptConsumed={onInitialAgentPromptConsumed}
              onAfterNavigate={onClose}
            />
          )}

          {activeDock === "feel" && (
            <>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>
                SOUND, RUMBLE &amp; LIGHTING
              </div>
              <div style={{ display: "grid", gridTemplateColumns: activeSlot?.has_rgb ? "1fr 1fr" : "1fr", gap: 16 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span>Master Vibration</span>
                    <strong>{activeSlot?.eco_mode ? "ECO" : `${studioConfig.vibration.masterIntensity}%`}</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    disabled={Boolean(activeSlot?.eco_mode)}
                    value={studioConfig.vibration.masterIntensity}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        vibration: { ...prev.vibration, masterIntensity: Number(e.target.value) },
                      }))
                    }
                    className="ps5-slider"
                  />
                </label>

                {activeSlot?.has_rgb && (
                  <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span>RGB Strip Brightness</span>
                      <strong>{activeSlot?.eco_mode ? "ECO" : `${studioConfig.rgb.brightness}%`}</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={Boolean(activeSlot?.eco_mode)}
                      value={studioConfig.rgb.brightness}
                      onChange={(e) =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          rgb: { ...prev.rgb, brightness: Number(e.target.value) },
                        }))
                      }
                      className="ps5-slider"
                    />
                  </label>
                )}
              </div>
            </>
          )}

          {activeDock === "language" && (
            <>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>
                QUICK LANGUAGE SWITCHER
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8 }}>
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = language.toUpperCase() === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => onSelectLanguage(opt.code)}
                      className={active ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                      style={{ height: 42, fontSize: 12.5, flexDirection: "column", gap: 1 }}
                    >
                      <span>{opt.nativeName}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {activeDock === "settings" && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>
                  HORIZON SYSTEM SETTINGS
                </div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 18, fontWeight: 700, marginTop: 2 }}>
                  Diagnostics, Theme Switch, Updates &amp; Translation
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="ps5-frosted-pill-primary"
                style={{ height: 40, padding: "0 22px", fontSize: 13 }}
              >
                Open Full Settings -&gt;
              </button>
            </div>
          )}
              </motion.div>
            </AnimatePresence>
          </motion.div>

          {/* Elastic Spring Pop-Up Bottom Floating Circular Icon Dock */}
          <motion.div
            initial={{ opacity: 0, y: 56, scale: 0.88 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 42, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 430, damping: 26, mass: 0.85 }}
            onClick={(e) => e.stopPropagation()}
            className="hz-liquid-glass"
            style={{
              padding: "10px 18px",
              borderRadius: 999,
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            {dockButtons.map((btn) => {
              const active = activeDock === btn.id;
              return (
                <motion.button
                  key={btn.id}
                  type="button"
                  whileHover={{ y: -3, scale: 1.06 }}
                  whileTap={{ scale: 0.92 }}
                  data-testid={`ps5-dock-${btn.id}`}
                  title={btn.label}
                  onClick={() => {
                    playCue("nav");
                    setActiveDock(btn.id);
                  }}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 5,
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    padding: "2px 6px",
                  }}
                >
                  <span
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: "50%",
                      background: active
                        ? "linear-gradient(180deg, #FFFFFF 0%, #E2EEFF 100%)"
                        : "rgba(255, 255, 255, 0.10)",
                      color: active ? "#061024" : "#E5EEFB",
                      border: active
                        ? "2px solid #FFFFFF"
                        : "1px solid rgba(255, 255, 255, 0.18)",
                      boxShadow: active ? "0 0 24px rgba(255, 255, 255, 0.42)" : "none",
                      display: "grid",
                      placeItems: "center",
                      transform: active ? "translateY(-3px) scale(1.06)" : "none",
                      transition: "all 180ms cubic-bezier(0.34, 1.56, 0.64, 1)",
                    }}
                  >
                    {btn.icon}
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: active ? 700 : 500,
                      color: active ? "#FFFFFF" : "rgba(255, 255, 255, 0.62)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {btn.label}
                  </span>
                </motion.button>
              );
            })}

            <div style={{ width: 1, height: 34, background: "rgba(255,255,255,0.16)", margin: "0 2px" }} />

            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              data-testid="ps5-control-center-close"
              onClick={() => {
                playCue("back");
                onClose();
              }}
              className="ps5-frosted-pill"
              style={{ height: 36, padding: "0 16px", fontSize: 12 }}
            >
              {tr(language, "close")}
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== "undefined" ? createPortal(overlay, document.body) : overlay;
}
