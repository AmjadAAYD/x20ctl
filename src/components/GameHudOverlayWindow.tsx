import { useCallback, useEffect, useRef, useState } from "react";
import {
  GripHorizontal,
  Lock,
  Unlock,
  Layers,
  X,
  Zap,
  Usb,
  Bluetooth,
  Radio,
  FlipHorizontal2,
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

  // Mark document for dedicated borderless HUD overlay styling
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

  // Load initial snapshot once on boot so hidden window knows config & active slot
  useEffect(() => {
    void refreshSnapshot();
  }, [refreshSnapshot]);

  // Listen for instant config AND controller/colorway slot updates from X20CTL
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
  const activeGame = snapshot?.active_game ?? null;
  const clickThrough = Boolean(config?.click_through);
  const opacity = config?.opacity ?? 0.94;
  const tilt3d = config?.tilt_3d_chassis ?? true;
  const showRear = Boolean(config?.show_rear);

  const activeFinish =
    slot?.available_finishes.find((f) => f.id === slot.finish_id) ??
    slot?.available_finishes[0] ??
    null;

  // Seamless dual-source input: native Rust XInput first, Web Gamepad API fallback for BT/DInput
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
    if (clickThrough || e.button !== 0) return;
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

  const handleToggleRear = async () => {
    if (!config) return;
    const updated = await backend.setOverlayConfig({ ...config, show_rear: !config.show_rear });
    setSnapshot((prev) => (prev ? { ...prev, config: updated } : prev));
  };

  const handleLockClickThrough = async () => {
    const updated = await backend.toggleOverlayClickThrough();
    setSnapshot((prev) => (prev ? { ...prev, config: updated } : prev));
  };

  const handleClose = async () => {
    await backend.toggleOverlayWindow(false);
  };

  // In Tauri desktop runtime, native Win32 WS_EX_LAYERED handles true window opacity cleanly
  // without double-dimming or WebView2 compositor corruption.
  const cssOpacity = isTauriRuntime() ? 1 : opacity;

  return (
    <div
      className={`hud-overlay-shell mode-${mode} ${clickThrough ? "locked" : ""}`}
      style={{ opacity: cssOpacity }}
    >
      {/* Hover drag handle & quick controls (automatically hidden while locked click-through) */}
      {!clickThrough && (
        <div
          className="hud-overlay-topbar"
          onMouseDown={handleStartDrag}
          title="Drag anywhere on screen. Position is saved per active game."
        >
          <div className="hud-overlay-drag-pill">
            <GripHorizontal size={13} />
            <span className="hud-overlay-game-tag">
              {activeGame ? activeGame : "Desktop HUD"}
            </span>
          </div>

          <div
            className="hud-overlay-actions"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {mode !== "battery_only" && slot && (
              <button
                type="button"
                className={`hud-overlay-icon-btn ${showRear ? "active" : ""}`}
                onClick={handleToggleRear}
                title={showRear ? "Show front 3D controls" : "Flip to rear paddles"}
              >
                <FlipHorizontal2 size={12} />
              </button>
            )}
            <button
              type="button"
              className="hud-overlay-icon-btn"
              onClick={handleCycleMode}
              title={`Switch layout (${mode.replace("_", " ")})`}
            >
              <Layers size={12} />
            </button>
            <button
              type="button"
              className="hud-overlay-icon-btn"
              onClick={handleLockClickThrough}
              title="Lock click-through for gaming (unlock anytime from X20CTL)"
            >
              {clickThrough ? <Lock size={12} /> : <Unlock size={12} />}
            </button>
            <button
              type="button"
              className="hud-overlay-icon-btn danger"
              onClick={handleClose}
              title="Hide HUD Overlay"
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Compact Battery Bar (shown in Full and Battery-Only modes) */}
      {mode !== "pad_only" && (
        <div
          className="hud-overlay-battery-strip"
          onMouseDown={handleStartDrag}
        >
          <div className="hud-overlay-pad-ident">
            {mode === "battery_only" && slot?.image_path && (
              <img
                src={slot.image_path}
                alt=""
                draggable={false}
                className="hud-overlay-mini-thumb"
              />
            )}
            <div className="hud-overlay-ident-copy">
              <span className="hud-overlay-pad-name">
                {slot?.display_name ?? "No Controller Selected"}
              </span>
              <div className="hud-overlay-meta-row">
                <span className="hud-overlay-transport-pill">
                  {transport.kind === "bt" ? (
                    <Bluetooth size={10} />
                  ) : transport.kind === "rf" ? (
                    <Radio size={10} />
                  ) : (
                    <Usb size={10} />
                  )}
                  {slot ? (connected ? transport.text : "Ready") : "Pick in X20CTL"}
                </span>
                {activeFinish && (
                  <span className="hud-overlay-variant-pill">
                    <span
                      className="hud-overlay-variant-dot"
                      style={{ background: activeFinish.swatch_hex }}
                    />
                    {activeFinish.label}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="hud-overlay-bat-readout" style={{ color: tone }}>
            {charging && <Zap size={12} className="hud-overlay-bolt" />}
            <div className="hud-overlay-bat-shell" style={{ borderColor: `${tone}88` }}>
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
        </div>
      )}

      {/* Miniature 3D Interactive Controller (EXACT chosen model + colorway + rear paddles) */}
      {mode !== "battery_only" && (
        <div className="hud-overlay-pad-stage" onMouseDown={handleStartDrag}>
          {slot ? (
            <Controller3DMini
              modelId={slot.model_id}
              imagePath={slot.image_path}
              rearImagePath={slot.rear_image_path}
              showRear={showRear}
              swatchHex={activeFinish?.swatch_hex}
              macroSlots={slot.macro_slots}
              finishLabel={activeFinish?.label}
              input={padInput}
              tilt3d={tilt3d}
              compact
            />
          ) : (
            <div className="hud-overlay-empty-pad">
              <Gamepad2 size={24} style={{ color: "#38BDF8", opacity: 0.85 }} />
              <div className="hud-overlay-empty-title">No Controller Selected</div>
              <div className="hud-overlay-empty-sub">
                Choose any EasySMX, GameSir, or Xbox model in X20CTL to display its live 3D HUD.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
