import { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  Lock,
  Unlock,
  RotateCcw,
  Gamepad2,
  BatteryCharging,
  Layers,
  Move,
  FlipHorizontal2,
} from "lucide-react";
import {
  backend,
  isTauriRuntime,
  type ControllerCatalogEntry,
  type OverlayConfig,
  type OverlayDisplayMode,
  type PlayerSlot,
} from "../bridge";
import { useLiveGamepad } from "../hooks/useLiveGamepad";
import { Controller3DMini } from "./Controller3DMini";

interface OverlaySettingsPanelProps {
  activeSlot: PlayerSlot | null;
  onStatusMessage?: (msg: string) => void;
}

const MODE_OPTIONS: Array<{
  id: OverlayDisplayMode;
  title: string;
  desc: string;
}> = [
  {
    id: "full",
    title: "3D Pad + Battery",
    desc: "Miniature 3D controller with live sticks, triggers, buttons, and battery bar.",
  },
  {
    id: "battery_only",
    title: "Battery Pill",
    desc: "Ultra-compact draggable battery widget for minimal screen footprint.",
  },
  {
    id: "pad_only",
    title: "3D Pad Only",
    desc: "Floating 3D live input viewer without the battery header strip.",
  },
];

export function OverlaySettingsPanel({
  activeSlot,
  onStatusMessage,
}: OverlaySettingsPanelProps) {
  const [config, setConfig] = useState<OverlayConfig | null>(null);
  const [catalog, setCatalog] = useState<ControllerCatalogEntry[]>([]);
  const [saving, setSaving] = useState(false);

  const livePad = useLiveGamepad(activeSlot?.slot_index ?? 1, true, 32);

  useEffect(() => {
    let active = true;
    void backend.getOverlayConfig().then((cfg) => {
      if (active) setConfig(cfg);
    });
    void backend.getControllerCatalog().then((items) => {
      if (active) setCatalog(items);
    });

    if (!isTauriRuntime()) {
      return () => {
        active = false;
      };
    }

    let unlistenCfg: (() => void) | null = null;
    void (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        if (!active) return;
        unlistenCfg = await listen<OverlayConfig>("overlay-config-updated", (ev) => {
          if (active && ev.payload) setConfig(ev.payload);
        });
      } catch {
        // Ignore outside Tauri
      }
    })();

    return () => {
      active = false;
      unlistenCfg?.();
    };
  }, []);

  const applyConfig = async (next: OverlayConfig, note?: string) => {
    setSaving(true);
    try {
      const updated = await backend.setOverlayConfig(next);
      setConfig(updated);
      if (note && onStatusMessage) onStatusMessage(note);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async () => {
    setSaving(true);
    try {
      const updated = await backend.toggleOverlayWindow();
      setConfig(updated);
      onStatusMessage?.(
        updated.enabled
          ? "Desktop & In-Game HUD Overlay launched. Drag it anywhere to save placement."
          : "HUD Overlay hidden."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLock = async () => {
    setSaving(true);
    try {
      const updated = await backend.toggleOverlayClickThrough();
      setConfig(updated);
      onStatusMessage?.(
        updated.click_through
          ? "HUD Overlay locked click-through. Unlock anytime here or from the System Tray."
          : "HUD Overlay unlocked for dragging."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearGamePositions = async () => {
    setSaving(true);
    try {
      const updated = await backend.clearOverlayGamePositions();
      setConfig(updated);
      onStatusMessage?.("Cleared saved per-game HUD overlay positions.");
    } finally {
      setSaving(false);
    }
  };

  const handleSelectFinish = async (finishId: string) => {
    if (!activeSlot) return;
    setSaving(true);
    try {
      await backend.setSlotFinish(activeSlot.slot_index, finishId);
      onStatusMessage?.("Updated controller colorway across X20CTL and HUD Overlay.");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAssign = async (item: ControllerCatalogEntry) => {
    setSaving(true);
    try {
      await backend.addControllerToSlot(1, item.id, null, "usb_wired");
      onStatusMessage?.(`Assigned ${item.name} to Player 1 and synced HUD Overlay.`);
    } finally {
      setSaving(false);
    }
  };

  if (!config) {
    return (
      <div className="ps5-card" style={{ padding: 20, opacity: 0.7 }}>
        Loading HUD Overlay configuration...
      </div>
    );
  }

  const savedGames = Object.entries(config.per_game_positions ?? {});
  const activeFinish =
    activeSlot?.available_finishes.find((f) => f.id === activeSlot.finish_id) ??
    activeSlot?.available_finishes[0] ??
    null;
  const showRear = Boolean(config.show_rear);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Hero Toggle + Live Interactive 3D Miniature Preview */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.05fr) minmax(280px, 0.95fr)",
          gap: 16,
          alignItems: "stretch",
        }}
      >
        <div
          style={{
            background: "rgba(255,255,255,0.035)",
            border: "1px solid rgba(255,255,255,0.09)",
            borderRadius: 16,
            padding: 18,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 6 }}>
              <Gamepad2 size={18} style={{ color: "#38BDF8" }} />
              <span style={{ fontSize: 15, fontWeight: 700, color: "#F8FAFC" }}>
                Always-On-Top 3D Controller & Battery HUD
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: "rgba(226,232,240,0.74)" }}>
              Mirrors your exact active controller, color edition, and rear paddles over borderless
              games and your desktop. Drag it to any corner and X20CTL remembers a separate screen
              placement for each game you play.
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button
              type="button"
              disabled={saving}
              onClick={handleToggleEnabled}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 16px",
                borderRadius: 10,
                border: config.enabled
                  ? "1px solid rgba(56,189,248,0.55)"
                  : "1px solid rgba(255,255,255,0.16)",
                background: config.enabled
                  ? "linear-gradient(135deg, rgba(14,165,233,0.28), rgba(37,99,235,0.24))"
                  : "rgba(255,255,255,0.08)",
                color: "#FFFFFF",
                fontWeight: 600,
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              {config.enabled ? <EyeOff size={15} /> : <Eye size={15} />}
              {config.enabled ? "Hide HUD Overlay" : "Launch HUD Overlay"}
            </button>

            <button
              type="button"
              disabled={saving || !config.enabled}
              onClick={handleToggleLock}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "9px 14px",
                borderRadius: 10,
                border: config.click_through
                  ? "1px solid rgba(251,191,36,0.55)"
                  : "1px solid rgba(255,255,255,0.12)",
                background: config.click_through
                  ? "rgba(245,158,11,0.18)"
                  : "rgba(255,255,255,0.05)",
                color: config.enabled ? "#F8FAFC" : "rgba(255,255,255,0.38)",
                fontWeight: 600,
                fontSize: 12.5,
                cursor: config.enabled ? "pointer" : "not-allowed",
              }}
            >
              {config.click_through ? <Lock size={14} /> : <Unlock size={14} />}
              {config.click_through ? "Click-Through Locked" : "Lock Click-Through"}
            </button>
          </div>
        </div>

        {/* Live 3D Miniature Preview Stage (EXACT Active Controller + Colorway + Rear Paddles) */}
        <div
          style={{
            background: "radial-gradient(circle at 50% 25%, rgba(56,189,248,0.12), rgba(7,11,20,0.86))",
            border: "1px solid rgba(255,255,255,0.10)",
            borderRadius: 16,
            padding: "12px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              fontSize: 11,
              color: "rgba(226,232,240,0.78)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <span style={{ fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase" }}>
                {activeSlot ? activeSlot.display_name : "Live 3D Preview"}
              </span>
              {activeFinish && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "2px 7px",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.08)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    fontSize: 10,
                    color: "#E2E8F0",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: activeFinish.swatch_hex,
                      border: "1px solid rgba(255,255,255,0.4)",
                    }}
                  />
                  {activeFinish.label}
                </span>
              )}
            </div>

            {activeSlot ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void applyConfig({ ...config, show_rear: !showRear })}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "3px 8px",
                  borderRadius: 7,
                  border: showRear
                    ? "1px solid rgba(56,189,248,0.65)"
                    : "1px solid rgba(255,255,255,0.14)",
                  background: showRear ? "rgba(56,189,248,0.22)" : "rgba(255,255,255,0.06)",
                  color: "#F8FAFC",
                  fontSize: 10.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <FlipHorizontal2 size={11} />
                {showRear ? "Rear Paddles" : "Front 3D"}
              </button>
            ) : (
              <span style={{ color: "#94A3B8" }}>No active controller</span>
            )}
          </div>

          {activeSlot ? (
            <>
              <div style={{ opacity: config.opacity }}>
                <Controller3DMini
                  modelId={activeSlot.model_id}
                  imagePath={activeSlot.image_path}
                  rearImagePath={activeSlot.rear_image_path}
                  showRear={showRear}
                  swatchHex={activeFinish?.swatch_hex}
                  macroSlots={activeSlot.macro_slots}
                  finishLabel={activeFinish?.label}
                  input={{
                    lx: livePad.lx,
                    ly: livePad.ly,
                    rx: livePad.rx,
                    ry: livePad.ry,
                    lt: livePad.lt,
                    rt: livePad.rt,
                    pressedButtons: livePad.pressedButtons,
                  }}
                  tilt3d={config.tilt_3d_chassis}
                />
              </div>

              {/* Live Color Variant Switcher (syncs immediately to floating HUD Overlay) */}
              {activeSlot.available_finishes.length > 1 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                  {activeSlot.available_finishes.map((fin) => {
                    const selected = fin.id === activeSlot.finish_id;
                    return (
                      <button
                        key={fin.id}
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSelectFinish(fin.id)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "4px 9px",
                          borderRadius: 999,
                          border: selected
                            ? "1px solid rgba(255,255,255,0.75)"
                            : "1px solid rgba(255,255,255,0.12)",
                          background: selected
                            ? "rgba(255,255,255,0.16)"
                            : "rgba(255,255,255,0.04)",
                          color: selected ? "#FFFFFF" : "rgba(226,232,240,0.78)",
                          fontSize: 10.5,
                          fontWeight: selected ? 700 : 500,
                          cursor: "pointer",
                        }}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            background: fin.swatch_hex,
                            border: "1px solid rgba(255,255,255,0.42)",
                          }}
                        />
                        {fin.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 10.5,
                  color: "rgba(148,163,184,0.88)",
                }}
              >
                <span>
                  {activeSlot.macro_slots.length > 0
                    ? `Rear Paddles: ${activeSlot.macro_slots.join(" / ")}`
                    : "Standard Layout"}
                </span>
                <span style={{ color: livePad.connected ? "#34D399" : "#94A3B8" }}>
                  {livePad.connected ? "Live input active" : "Connect controller to test live"}
                </span>
              </div>
            </>
          ) : (
            <div
              style={{
                flex: 1,
                minHeight: 150,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                textAlign: "center",
                padding: "10px 8px",
              }}
            >
              <Gamepad2 size={28} style={{ color: "#38BDF8", opacity: 0.85 }} />
              <div style={{ fontSize: 13, fontWeight: 700, color: "#F8FAFC" }}>
                Pick Your Controller First
              </div>
              <div style={{ fontSize: 11.5, color: "rgba(203,213,225,0.72)", maxWidth: 260 }}>
                The HUD overlay always renders your exact chosen controller and color edition.
                Quick-assign one below or open the Controller Picker:
              </div>
              {catalog.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                  {catalog
                    .filter((c) =>
                      ["x20_pro", "gamesir_g7_pro_8k", "gamesir_g7_se", "generic_xinput"].includes(
                        c.id
                      )
                    )
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={saving}
                        onClick={() => void handleQuickAssign(item)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: "1px solid rgba(56,189,248,0.38)",
                          background: "rgba(56,189,248,0.12)",
                          color: "#F8FAFC",
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        + {item.name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Layout Mode Selector */}
      <div
        style={{
          background: "rgba(255,255,255,0.03)",
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: 14,
          padding: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, fontSize: 13, fontWeight: 700, color: "#F1F5F9" }}>
          <Layers size={15} style={{ color: "#38BDF8" }} />
          Overlay Layout Mode
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
          {MODE_OPTIONS.map((opt) => {
            const selected = config.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={saving}
                onClick={() => void applyConfig({ ...config, mode: opt.id })}
                style={{
                  textAlign: "left",
                  padding: "11px 12px",
                  borderRadius: 11,
                  border: selected
                    ? "1px solid rgba(56,189,248,0.65)"
                    : "1px solid rgba(255,255,255,0.08)",
                  background: selected
                    ? "rgba(56,189,248,0.14)"
                    : "rgba(255,255,255,0.025)",
                  color: "#F8FAFC",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>{opt.title}</div>
                <div style={{ fontSize: 11, lineHeight: 1.4, color: "rgba(203,213,225,0.72)" }}>
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Appearance & Motion Sliders */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 12,
        }}
      >
        <label
          style={{
            background: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 13,
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, color: "#E2E8F0" }}>
            <span>Opacity</span>
            <span style={{ color: "#38BDF8" }}>{Math.round(config.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={45}
            max={100}
            step={1}
            value={Math.round(config.opacity * 100)}
            onChange={(e) =>
              void applyConfig({ ...config, opacity: Number(e.target.value) / 100 })
            }
          />
        </label>

        <label
          style={{
            background: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 13,
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, color: "#E2E8F0" }}>
            <span>Widget Size</span>
            <span style={{ color: "#38BDF8" }}>{Math.round(config.scale * 100)}%</span>
          </div>
          <input
            type="range"
            min={75}
            max={135}
            step={5}
            value={Math.round(config.scale * 100)}
            onChange={(e) =>
              void applyConfig({ ...config, scale: Number(e.target.value) / 100 })
            }
          />
        </label>

        <div
          style={{
            background: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 13,
            padding: 14,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#E2E8F0" }}>3D Chassis Tilt</div>
            <div style={{ fontSize: 11, color: "rgba(203,213,225,0.68)" }}>
              Subtle physical body lean on stick input
            </div>
          </div>
          <input
            type="checkbox"
            checked={config.tilt_3d_chassis}
            onChange={(e) =>
              void applyConfig({ ...config, tilt_3d_chassis: e.target.checked })
            }
          />
        </div>
      </div>

      {/* Saved Per-Game Screen Placements */}
      <div
        style={{
          background: "rgba(255,255,255,0.03)",
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: 14,
          padding: 16,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#F1F5F9" }}>
            <Move size={15} style={{ color: "#34D399" }} />
            Saved Per-Game Placements ({savedGames.length})
          </div>
          {savedGames.length > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleClearGamePositions}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 10px",
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.12)",
                background: "rgba(255,255,255,0.05)",
                color: "#E2E8F0",
                fontSize: 11.5,
                cursor: "pointer",
              }}
            >
              <RotateCcw size={12} />
              Reset Per-Game Positions
            </button>
          )}
        </div>

        {savedGames.length === 0 ? (
          <div style={{ fontSize: 12, color: "rgba(203,213,225,0.68)", display: "flex", alignItems: "center", gap: 8 }}>
            <BatteryCharging size={14} style={{ color: "#38BDF8" }} />
            Default desktop position: ({config.default_position.x}, {config.default_position.y}). Drag the overlay while a game is running to remember a dedicated spot for that game.
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {savedGames.map(([game, pos]) => (
              <div
                key={game}
                style={{
                  padding: "6px 10px",
                  borderRadius: 9,
                  background: "rgba(15,23,42,0.7)",
                  border: "1px solid rgba(255,255,255,0.09)",
                  fontSize: 11.5,
                  color: "#E2E8F0",
                }}
              >
                <strong style={{ color: "#FFFFFF" }}>{game}</strong>{" "}
                <span style={{ color: "rgba(148,163,184,0.85)" }}>
                  ({pos.x}, {pos.y})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
