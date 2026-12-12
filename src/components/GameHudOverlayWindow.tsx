import { useCallback, useEffect, useRef, useState } from "react";
import {
  GripHorizontal,
  Layers,
  Minus,
  Plus,
  X,
  Zap,
  Usb,
  Bluetooth,
  Radio,
  Gamepad2,
} from "lucide-react";
import {
  backend,
  isTauriRuntime,
  type OverlayConfig,
  type OverlayDisplayMode,
  type OverlayLiveSnapshot,
  type PlayerSlot,
} from "../bridge";
import { readWebGamepad } from "../hooks/useLiveGamepad";
import { Controller3DMini } from "./Controller3DMini";

const MODE_ORDER: OverlayDisplayMode[] = ["full", "battery_only", "pad_only"];

function batteryTone(pct: number | null, charging: boolean, wiredOnly: boolean): string {
  if (wiredOnly) return "#94A3B8";
  if (charging) return "#38BDF8";
  if (pct === null) return "#94A3B8";
  if (pct <= 20) return "#EF4444";
  if (pct <= 45) return "#FBBF24";
  return "#34D399";
}

function isWiredOnlyLabel(slot: PlayerSlot | null): boolean {
  if (!slot) return false;
  if (slot.battery_pct !== null) return false;
  const lbl = (slot.battery_label || "").toLowerCase();
  return lbl.includes("wired") || lbl.includes("usb");
}

function isChargingSlot(slot: PlayerSlot | null): boolean {
  if (!slot) return false;
  return (slot.battery_label || "").toLowerCase().includes("charg");
}

function shortTransport(slot: PlayerSlot | null): { text: string; kind: "bt" | "rf" | "usb" } {
  const raw = (slot?.transport_label || slot?.connection || "").toLowerCase();
  if (raw.includes("blue") || raw.includes("ble")) return { text: "BT", kind: "bt" };
  if (raw.includes("2.4") || raw.includes("dongle") || raw.includes("receiver")) {
    return {
      text: slot && slot.polling_hz >= 4000 ? `${Math.round(slot.polling_hz / 1000)}K` : "2.4G",
      kind: "rf",
    };
  }
  return {
    text: slot && slot.polling_hz >= 4000 ? `${Math.round(slot.polling_hz / 1000)}K USB` : "USB",
    kind: "usb",
  };
}

export function GameHudOverlayWindow() {
  const [snapshot, setSnapshot] = useState<OverlayLiveSnapshot | null>(null);
  const activeGameRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);

  // Mark document fully transparent so ONLY the frosted macOS/console pill bar & 3D pad appear
  useEffect(() => {
    document.documentElement.classList.add("hud-overlay-doc");
    document.body.classList.add("hud-overlay-doc");
    return () => {
      document.documentElement.classList.remove("hud-overlay-doc");
      document.body.classList.remove("hud-overlay-doc");
    };
  }, []);

  const refreshSnapshot = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const next = await backend.getOverlayLiveSnapshot();
      activeGameRef.current = next.active_game ?? null;
      setSnapshot(next);
    } catch {
      // Keep last good frame
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void refreshSnapshot();
  }, [refreshSnapshot]);

  // Listen for instant config AND controller/colorway updates from Voltgeist
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlistenConfig: (() => void) | null = null;
    let unlistenSlots: (() => void) | null = null;
    let unlistenMoved: (() => void) | null = null;
    let cancelled = false;

    void (async () => {
      try {
        const [{ listen }, { getCurrentWindow }] = await Promise.all([
          import("@tauri-apps/api/event"),
          import("@tauri-apps/api/window"),
        ]);
        if (cancelled) return;

        unlistenConfig = await listen<OverlayConfig>("overlay-config-updated", (ev) => {
          setSnapshot((prev) => (prev ? { ...prev, config: ev.payload } : prev));
          if (ev.payload?.enabled) {
            void refreshSnapshot();
          }
        });

        unlistenSlots = await listen("app-state-slots-updated", () => {
          void refreshSnapshot();
        });

        const win = getCurrentWindow();
        unlistenMoved = await win.onMoved(({ payload }) => {
          if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
          }
          const nextX = payload.x;
          const nextY = payload.y;
          saveTimerRef.current = window.setTimeout(() => {
            void backend.saveOverlayPosition(nextX, nextY, activeGameRef.current);
          }, 220);
        });
      } catch {
        // Fallback outside Tauri
      }
    })();

    return () => {
      cancelled = true;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      unlistenConfig?.();
      unlistenSlots?.();
      unlistenMoved?.();
    };
  }, [refreshSnapshot]);

  // Live telemetry & 3D input loop: 0% CPU/GPU while hidden, smooth ~45-50 Hz when visible
  const enabled = Boolean(snapshot?.config.enabled);
  const mode = snapshot?.config.mode ?? "full";
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const intervalMs = mode === "battery_only" ? 260 : 22;

    const tick = async () => {
      if (cancelled || inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const next = await backend.getOverlayLiveSnapshot();
        if (cancelled) return;
        activeGameRef.current = next.active_game ?? null;
        setSnapshot(next);
      } catch {
        // Keep last good frame
      } finally {
        inFlightRef.current = false;
      }
    };

    void tick();
    const id = window.setInterval(() => {
      void tick();
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [enabled, mode]);

  const config = snapshot?.config;
  const slot = snapshot?.slot ?? null;
  const input = snapshot?.input;
  const opacity = config?.opacity ?? 0.96;
  const tilt3d = config?.tilt_3d_chassis ?? true;

  const activeFinish =
    slot?.available_finishes.find((f) => f.id === slot.finish_id) ??
    slot?.available_finishes[0] ??
    null;

  // Dual-source input: native Rust XInput first, Web Gamepad API fallback for BT/DInput
  const webFallback = !input?.connected ? readWebGamepad(slot?.slot_index ?? 1) : null;
  const padInput = input?.connected
    ? {
        lx: input.left_stick_x ?? 0,
        ly: input.left_stick_y ?? 0,
        rx: input.right_stick_x ?? 0,
        ry: input.right_stick_y ?? 0,
        lt: input.left_trigger ?? 0,
        rt: input.right_trigger ?? 0,
        pressedButtons: input.pressed_buttons ?? [],
      }
    : webFallback
      ? {
          lx: webFallback.lx,
          ly: webFallback.ly,
          rx: webFallback.rx,
          ry: webFallback.ry,
          lt: webFallback.lt,
          rt: webFallback.rt,
          pressedButtons: webFallback.pressedButtons,
        }
      : {
          lx: 0,
          ly: 0,
          rx: 0,
          ry: 0,
          lt: 0,
          rt: 0,
          pressedButtons: [],
        };

  const pct = slot?.battery_pct ?? null;
  const wiredOnly = isWiredOnlyLabel(slot);
  const charging = isChargingSlot(slot);
  const tone = batteryTone(pct, charging, wiredOnly);
  const transport = shortTransport(slot);
  const connected = Boolean(slot?.connected || input?.connected || webFallback?.connected);

  const batteryText = wiredOnly
    ? "USB"
    : pct !== null
      ? `${pct}%`
      : connected
        ? "--"
        : "OFF";

  const handleStartDrag = async (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (!isTauriRuntime()) return;
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().startDragging();
    } catch {
      // Ignore drag cancellation
    }
  };

  const handleCycleMode = async () => {
    if (!config) return;
    const idx = MODE_ORDER.indexOf(config.mode);
    const nextMode = MODE_ORDER[(idx + 1) % MODE_ORDER.length];
    const updated = await backend.setOverlayConfig({ ...config, mode: nextMode });
    setSnapshot((prev) => (prev ? { ...prev, config: updated } : prev));
  };

  const handleStepScale = async (delta: number) => {
    if (!config) return;
    const nextScale = Math.max(0.65, Math.min(1.5, Math.round((config.scale + delta) * 20) / 20));
    const updated = await backend.setOverlayConfig({ ...config, scale: nextScale });
    setSnapshot((prev) => (prev ? { ...prev, config: updated } : prev));
  };

  const handleClose = async () => {
    await backend.toggleOverlayWindow(false);
  };

  const shortPadName = slot
    ? slot.display_name.replace(/^EasySMX\s+/i, "").replace(/^GameSir\s+/i, "")
    : "No Controller";

  return (
    <div
      className={`hud-overlay-shell mode-${mode}`}
      style={{ opacity }}
    >
      {/* Sleek macOS / Console Frosted Pill Bar (ONLY element with glass fill; rest is transparent) */}
      {mode !== "pad_only" ? (
        <div
          className="hud-mac-bar"
          onMouseDown={handleStartDrag}
          title="Drag anywhere on screen. Position is saved per active game."
        >
          <div className="hud-mac-bar-left">
            <GripHorizontal size={12} className="hud-mac-grip" />
            {activeFinish && (
              <span
                className="hud-overlay-variant-dot"
                style={{ background: activeFinish.swatch_hex }}
                title={activeFinish.label}
              />
            )}
            <div className="hud-overlay-ident-copy">
              <span className="hud-overlay-pad-name">{shortPadName}</span>
              <span className="hud-overlay-transport-pill">
                {transport.kind === "bt" ? (
                  <Bluetooth size={9} />
                ) : transport.kind === "rf" ? (
                  <Radio size={9} />
                ) : (
                  <Usb size={9} />
                )}
                {slot ? (connected ? transport.text : activeFinish?.label ?? "Ready") : "Pick in Voltgeist"}
              </span>
            </div>
          </div>

          <div className="hud-mac-bar-right">
            <div className="hud-overlay-bat-readout" style={{ color: tone }}>
              {charging && <Zap size={11} className="hud-overlay-bolt" />}
              <div className="hud-overlay-bat-shell" style={{ borderColor: `${tone}99` }}>
                <div
                  className="hud-overlay-bat-fill"
                  style={{
                    width: wiredOnly ? "100%" : `${pct ?? 0}%`,
                    background: tone,
                  }}
                />
              </div>
              <span className="hud-overlay-bat-pct">{batteryText}</span>
            </div>

            <div className="hud-mac-divider" />

            <div
              className="hud-overlay-actions"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="hud-overlay-icon-btn"
                onClick={() => void handleStepScale(-0.1)}
                title="Scale down"
              >
                <Minus size={11} />
              </button>
              <button
                type="button"
                className="hud-overlay-icon-btn"
                onClick={() => void handleStepScale(0.1)}
                title="Scale up"
              >
                <Plus size={11} />
              </button>
              <button
                type="button"
                className="hud-overlay-icon-btn"
                onClick={handleCycleMode}
                title={`Switch layout (${mode.replace("_", " ")})`}
              >
                <Layers size={11} />
              </button>
              <button
                type="button"
                className="hud-overlay-icon-btn danger"
                onClick={handleClose}
                title="Hide HUD Overlay"
              >
                <X size={11} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* In Pad-Only mode, show a sleek hover-only floating mini glass pill for drag / zoom / switch / close */
        <div
          className="hud-mac-mini-pill"
          onMouseDown={handleStartDrag}
          title="Drag anywhere on screen"
        >
          <GripHorizontal size={11} className="hud-mac-grip" />
          <div className="hud-overlay-actions" onMouseDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="hud-overlay-icon-btn"
              onClick={() => void handleStepScale(-0.1)}
              title="Scale down"
            >
              <Minus size={10} />
            </button>
            <button
              type="button"
              className="hud-overlay-icon-btn"
              onClick={() => void handleStepScale(0.1)}
              title="Scale up"
            >
              <Plus size={10} />
            </button>
            <button
              type="button"
              className="hud-overlay-icon-btn"
              onClick={handleCycleMode}
              title="Switch layout"
            >
              <Layers size={10} />
            </button>
            <button
              type="button"
              className="hud-overlay-icon-btn danger"
              onClick={handleClose}
              title="Hide HUD Overlay"
            >
              <X size={10} />
            </button>
          </div>
        </div>
      )}

      {/* Pure Transparent Floating Front-Only 3D Interactive Controller */}
      {mode !== "battery_only" && (
        <div className="hud-overlay-pad-stage" onMouseDown={handleStartDrag}>
          {slot ? (
            <Controller3DMini
              modelId={slot.model_id}
              imagePath={slot.image_path}
              showRear={false}
              swatchHex={activeFinish?.swatch_hex}
              finishLabel={activeFinish?.label}
              input={padInput}
              tilt3d={tilt3d}
              compact
            />
          ) : (
            <div className="hud-overlay-empty-pad">
              <Gamepad2 size={22} style={{ color: "#38BDF8" }} />
              <div className="hud-overlay-empty-title">No Controller Selected</div>
              <div className="hud-overlay-empty-sub">
                Pick any controller in Voltgeist to show its live 3D HUD.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
