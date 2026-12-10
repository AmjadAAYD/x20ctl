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
} from "lucide-react";
import {
  backend,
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
  const [saving, setSaving] = useState(false);

  const livePad = useLiveGamepad(activeSlot?.slot_index ?? 1, true, 32);

  useEffect(() => {
    let active = true;
    void backend.getOverlayConfig().then((cfg) => {
      if (active) setConfig(cfg);
    });
    return () => {
      active = false;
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

  if (!config) {
    return (
      <div className="ps5-card" style={{ padding: 20, opacity: 0.7 }}>
        Loading HUD Overlay configuration...
      </div>
    );
  }

  const savedGames = Object.entries(config.per_game_positions ?? {});

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Hero Toggle + Live Interactive 3D Miniature Preview */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.15fr) minmax(240px, 0.85fr)",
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
              Floats cleanly over borderless games and your desktop. Drag it to any corner
              and X20CTL automatically remembers a separate screen placement for each game you play.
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

        {/* Live 3D Miniature Preview Stage */}
        <div
          style={{
            background: "radial-gradient(circle at 50% 25%, rgba(56,189,248,0.12), rgba(7,11,20,0.82))",
            border: "1px solid rgba(255,255,255,0.10)",
            borderRadius: 16,
            padding: "12px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: "rgba(226,232,240,0.72)" }}>
            <span style={{ fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase" }}>
              Live 3D Preview
            </span>
            <span style={{ color: livePad.connected ? "#34D399" : "#94A3B8" }}>
              {livePad.connected ? "Move sticks or pull LT / RT" : "Connect controller to test live"}
            </span>
          </div>
          <div style={{ opacity: config.opacity }}>
            <Controller3DMini
              modelId={activeSlot?.model_id ?? "generic_xinput"}
              imagePath={activeSlot?.image_path ?? "/controllers/xbox_series_x/front-full.webp"}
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
