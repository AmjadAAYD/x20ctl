import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { PlayerSlot } from "../bridge";
import { playCue } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";
import {
  AMBIENT_VARIANTS,
  getAmbientVariantById,
  pickMashupPair,
  useAmbientSettings,
  type AmbientMode,
} from "../lib/ambientEngine";
import type { StudioConfigState } from "../views/studio/studioConfig";

interface ControllerPopoverProps {
  open: boolean;
  anchorRef?: RefObject<HTMLElement | null>;
  slots: PlayerSlot[];
  activeSlot: PlayerSlot | null;
  studioConfig: StudioConfigState;
  muted: boolean;
  surpriseFeedback?: string | null;
  onClose: () => void;
  onSelectSlot: (slotIndex: number) => void;
  onOpenPickerForSlot: (slotIndex: number) => void;
  onRemoveSlot: (slotIndex: number) => void;
  onChangeFinish: (slotIndex: number) => void;
  onRefreshLive: () => void;
  onToggleEco: (slotIndex: number) => void;
  onTogglePcMode: () => void;
  onToggleHaptics: () => void;
  onToggleMouseMode: () => void;
  onOpenControllers: () => void;
  onToggleMuted: () => void;
  onChangeMasterVibration: (val: number) => void;
  onChangeRgbBrightness: (val: number) => void;
  onVibrateTest: () => void;
  onSurpriseMe: () => void;
}

/**
 * Clickable top-right Controller Quick Panel.
 * Dynamically anchored flush beneath the top-right Controller Pill.
 */
export function ControllerPopover({
  open,
  anchorRef,
  slots,
  activeSlot,
  studioConfig,
  muted,
  surpriseFeedback,
  onClose,
  onSelectSlot,
  onOpenPickerForSlot,
  onRemoveSlot,
  onChangeFinish,
  onRefreshLive,
  onToggleEco,
  onTogglePcMode,
  onToggleHaptics,
  onToggleMouseMode,
  onOpenControllers,
  onToggleMuted,
  onChangeMasterVibration,
  onChangeRgbBrightness,
  onVibrateTest,
  onSurpriseMe,
}: ControllerPopoverProps) {
  useEscapeLayer(open, onClose);
  const [ambient, updateAmbient] = useAmbientSettings();
  const [motionExpanded, setMotionExpanded] = useState(false);
  const [anchorPos, setAnchorPos] = useState<{ top: number; right: number }>({
    top: 66,
    right: 120,
  });

  useEffect(() => {
    if (!open) return;
    const syncPos = () => {
      const el = anchorRef?.current;
      if (!el) {
        setAnchorPos({ top: 66, right: 120 });
        return;
      }
      const rect = el.getBoundingClientRect();
      const rightOffset = Math.max(16, Math.round(window.innerWidth - rect.right));
      const maxRight = Math.max(16, window.innerWidth - 420);
      setAnchorPos({
        top: Math.round(rect.bottom + 10),
        right: Math.min(rightOffset, maxRight),
      });
    };
    syncPos();
    window.addEventListener("resize", syncPos);
    return () => window.removeEventListener("resize", syncPos);
  }, [open, anchorRef, activeSlot?.slot_index, activeSlot?.connected]);

  if (!open) return null;

  const dockIndexes = [1, 2, 3, 4];
  const currentFinishLabel =
    activeSlot?.available_finishes.find((f) => f.id === activeSlot.finish_id)?.label ??
    "Standard";
  const activeMashup = pickMashupPair(ambient.mashupSeed);
  const fixedVariant = getAmbientVariantById(ambient.fixedVariantId);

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
      id: "docks",
      label: "Player Docks",
      kind: "action",
      active: false,
      onClick: () => {
        playCue("nav");
        onOpenControllers();
        onClose();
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

  const popoverContent = (
    <>
      <div
        onClick={() => {
          playCue("back");
          onClose();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 120 }}
      />

      <div
        data-testid="controller-pill-popover"
        role="dialog"
        aria-label="Controller Quick Panel"
        className="ps5-quick-popover fx-popover-drop scroll-clean"
        style={{
          position: "fixed",
          top: anchorPos.top,
          right: anchorPos.right,
          width: 404,
          maxHeight: `calc(100vh - ${anchorPos.top + 18}px)`,
          overflowY: "auto",
          zIndex: 125,
          padding: 15,
          display: "flex",
          flexDirection: "column",
          gap: 11,
        }}
      >
        {/* Top Active Controller Card */}
        <div
          style={{
            padding: "12px 13px",
            borderRadius: 16,
            background: "rgba(255, 255, 255, 0.06)",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {activeSlot ? (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                  <img
                    src={activeSlot.image_path}
                    alt={activeSlot.display_name}
                    style={{ width: 58, height: 42, objectFit: "contain", flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          background: activeSlot.connected ? "#34D399" : "#94A3B8",
                          boxShadow: activeSlot.connected ? "0 0 8px #34D399" : "none",
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, color: "#FFFFFF" }}>
                        {activeSlot.display_name}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.68)", marginTop: 2 }}>
                      P{activeSlot.slot_index} · {activeSlot.connected ? `${activeSlot.transport_label} · ${activeSlot.polling_hz} Hz` : "Offline (assigned locally)"}
                    </div>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.52)", marginTop: 1 }}>
                      Battery: {activeSlot.battery_label} · FW: {activeSlot.firmware || "Not reported"}
                    </div>
                  </div>
                </div>

                {activeSlot.available_finishes.length > 1 && (
                  <button
                    type="button"
                    data-testid="popover-shell-toggle"
                    title="Cycle controller shell appearance"
                    onClick={() => onChangeFinish(activeSlot.slot_index)}
                    className="ps5-chip"
                    style={{ height: 26, padding: "0 9px", fontSize: 10.5, flexShrink: 0 }}
                  >
                    Shell: {currentFinishLabel.split(" ")[0]}
                  </button>
                )}
              </div>

              {/* Fun Tactile Actions: Vibrate + Surprise Me (Replaces redundant Studio button) */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  data-testid="popover-vibrate-btn"
                  onClick={onVibrateTest}
                  disabled={Boolean(activeSlot.eco_mode)}
                  className="ps5-chip-active"
                  style={{
                    height: 31,
                    fontSize: 11.5,
                    fontWeight: 700,
                    opacity: activeSlot.eco_mode ? 0.45 : 1,
                  }}
                >
                  Vibrate Pad
                </button>
                <button
                  type="button"
                  data-testid="popover-surprise-btn"
                  onClick={onSurpriseMe}
                  className="ps5-chip"
                  style={{
                    height: 31,
                    fontSize: 11.5,
                    fontWeight: 700,
                    borderColor: "rgba(167, 139, 250, 0.45)",
                    background: "rgba(139, 92, 246, 0.22)",
                  }}
                >
                  Surprise Me
                </button>
              </div>
              {surpriseFeedback && (
                <div style={{ fontSize: 11, color: "#93C5FD", lineHeight: 1.35 }}>
                  {surpriseFeedback}
                </div>
              )}
            </>
          ) : (
            <div style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>
                  No controller connected
                </div>
                <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.6)", marginTop: 2 }}>
                  Plug in via USB / 2.4 GHz / BLE or pick a model to prepare a setup.
                </div>
              </div>
              <button
                type="button"
                data-testid="popover-add-first-btn"
                onClick={() => {
                  onOpenPickerForSlot(1);
                  onClose();
                }}
                className="ps5-chip-active"
              >
                + Add
              </button>
            </div>
          )}
        </div>

        {/* Player Slots P1-P4 Strip */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "rgba(255,255,255,0.56)", letterSpacing: "0.08em" }}>
              PLAYER SLOTS (P1-P4)
            </span>
            <button
              type="button"
              data-testid="popover-scan-live-btn"
              onClick={onRefreshLive}
              className="ps5-chip"
              style={{ height: 24, fontSize: 10.5, padding: "0 10px" }}
            >
              Scan Hardware
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {dockIndexes.map((idx) => {
              const slot = slots.find((s) => s.slot_index === idx) ?? null;
              const isActive = activeSlot?.slot_index === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  data-testid={`popover-slot-${idx}`}
                  onClick={() => {
                    if (slot) onSelectSlot(idx);
                    else {
                      onOpenPickerForSlot(idx);
                      onClose();
                    }
                  }}
                  style={{
                    padding: "7px 6px",
                    borderRadius: 12,
                    border: `1px solid ${isActive ? "#FFFFFF" : "rgba(255,255,255,0.12)"}`,
                    background: isActive ? "rgba(61, 139, 255, 0.34)" : "rgba(255,255,255,0.05)",
                    color: "#FFFFFF",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 3,
                  }}
                >
                  <span style={{ fontSize: 10, fontWeight: 700, color: isActive ? "#FFFFFF" : "rgba(255,255,255,0.55)" }}>
                    P{idx}
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 600, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {slot ? slot.display_name.replace("EasySMX ", "") : "+ Empty"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2x3 Quick Toggles & Navigation Actions */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
          {quickTiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              data-testid={`popover-tile-${tile.id}`}
              disabled={tile.disabled}
              onClick={tile.onClick}
              style={{
                height: 52,
                padding: "8px 10px",
                borderRadius: 13,
                border: `1px solid ${tile.active ? "rgba(125, 182, 255, 0.78)" : "rgba(255,255,255,0.12)"}`,
                background: tile.active
                  ? "linear-gradient(135deg, rgba(61, 139, 255, 0.85) 0%, rgba(37, 99, 235, 0.85) 100%)"
                  : "rgba(255,255,255,0.06)",
                color: "#FFFFFF",
                opacity: tile.disabled ? 0.4 : 1,
                cursor: tile.disabled ? "default" : "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                justifyContent: "space-between",
              }}
            >
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  color: tile.kind === "action" ? "#93C5FD" : "rgba(255,255,255,0.78)",
                }}
              >
                {tile.kind === "action" ? "OPEN ->" : tile.active ? "ON" : "OFF"}
              </span>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{tile.label}</span>
            </button>
          ))}
        </div>

        {/* Quick Sliders */}
        <div
          style={{
            padding: "9px 12px",
            borderRadius: 14,
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(255,255,255,0.1)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            opacity: activeSlot?.eco_mode ? 0.45 : 1,
          }}
        >
          {activeSlot?.has_rgb && (
            <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                <span style={{ color: "rgba(255,255,255,0.74)" }}>RGB Brightness</span>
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
          <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
              <span style={{ color: "rgba(255,255,255,0.74)" }}>Master Vibration</span>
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

        {/* 100-Variant Backdrop Motion Studio Controls */}
        <div
          data-testid="popover-ambient-panel"
          style={{
            padding: "10px 12px",
            borderRadius: 14,
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(137, 194, 255, 0.16)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#93C5FD" }}>
                BACKDROP MOTION · 100 VARIANTS
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.68)", marginTop: 1 }}>
                {ambient.mode === "mashup"
                  ? `${activeMashup[0].familyLabel} + ${activeMashup[1].familyLabel}`
                  : ambient.mode === "fixed"
                    ? fixedVariant.name
                    : `Auto-Cycle (${ambient.cycleMinutes}m)`}
              </div>
            </div>
            <button
              type="button"
              data-testid="popover-ambient-expand-btn"
              onClick={() => {
                playCue("nav");
                setMotionExpanded((v) => !v);
              }}
              className="ps5-chip"
              style={{ height: 24, padding: "0 9px", fontSize: 10.5 }}
            >
              {motionExpanded ? "Hide" : "Customize"}
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {(
              [
                { id: "mashup", label: "Smart Mashup", rec: true },
                { id: "cycle", label: "Auto-Cycle", rec: false },
                { id: "fixed", label: "Fixed", rec: false },
              ] as { id: AmbientMode; label: string; rec: boolean }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`ambient-mode-${opt.id}`}
                onClick={() => {
                  playCue("button");
                  updateAmbient({ mode: opt.id });
                }}
                className={ambient.mode === opt.id ? "ps5-chip-active" : "ps5-chip"}
                style={{ height: 28, fontSize: 11, padding: "0 6px" }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {ambient.mode === "mashup" && (
            <div style={{ fontSize: 10.5, color: "#6EE7B7", lineHeight: 1.3 }}>
              <strong>Recommended:</strong> Automatically blends 2 lightweight effects for richer motion while keeping CPU &amp; GPU cool.
            </div>
          )}

          {motionExpanded && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 4, borderTop: "1px solid rgba(255,255,255,0.08)" }}>
              {ambient.mode !== "fixed" && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 11, color: "rgba(255,255,255,0.72)" }}>Cycle Timer</span>
                  <div style={{ display: "flex", gap: 4 }}>
                    {([1, 2, 5, 10, 15] as const).map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          playCue("button");
                          updateAmbient({ cycleMinutes: mins });
                        }}
                        className={ambient.cycleMinutes === mins ? "ps5-chip-active" : "ps5-chip"}
                        style={{ height: 24, padding: "0 8px", fontSize: 10.5 }}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {ambient.mode === "fixed" ? (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <select
                    data-testid="ambient-variant-select"
                    value={ambient.fixedVariantId}
                    onChange={(e) => {
                      playCue("nav");
                      updateAmbient({ fixedVariantId: Number(e.target.value) });
                    }}
                    style={{
                      flex: 1,
                      height: 30,
                      padding: "0 9px",
                      borderRadius: 9,
                      background: "#0B152B",
                      border: "1px solid rgba(138,175,235,0.25)",
                      color: "#FFFFFF",
                      fontSize: 11.5,
                    }}
                  >
                    {AMBIENT_VARIANTS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.familyLabel})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      playCue("button");
                      updateAmbient({ fixedVariantId: (ambient.fixedVariantId % 100) + 1 });
                    }}
                    className="ps5-chip"
                    style={{ height: 30, padding: "0 10px", fontSize: 11 }}
                  >
                    Next
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    playCue("button");
                    updateAmbient({ mashupSeed: (ambient.mashupSeed + 1) % 100 });
                  }}
                  className="ps5-chip"
                  style={{ height: 28, fontSize: 11 }}
                >
                  Transition to Next Style Now
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer Management Row */}
        {activeSlot && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                onOpenPickerForSlot(activeSlot.slot_index);
                onClose();
              }}
              className="ps5-chip"
              style={{ flex: 1 }}
            >
              Switch Model
            </button>
            <button
              type="button"
              onClick={() => onRemoveSlot(activeSlot.slot_index)}
              className="ps5-chip"
              style={{ color: "#FDA4AF", borderColor: "rgba(255,92,122,0.35)" }}
            >
              Remove P{activeSlot.slot_index}
            </button>
          </div>
        )}
      </div>
    </>
  );

  return typeof document !== "undefined" ? createPortal(popoverContent, document.body) : popoverContent;
}
