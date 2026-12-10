import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { backend, type DiscordRpcStatus, type OverlayConfig, type PlayerSlot } from "../bridge";
import { playCue } from "../audio";
import { formatSlotTransport } from "./HardwareRender";
import type { EdgeSlotIndex, StudioConfigState } from "../views/studio/studioConfig";

interface TrayQuickPopoverProps {
  activeSlot: PlayerSlot | null;
  studioConfig: StudioConfigState;
  discordEnabled: boolean;
  discordStatus: DiscordRpcStatus | null;
  onSelectProfileBank: (bank: EdgeSlotIndex) => void;
  onToggleRgb: () => void;
  onChangeRgbBrightness: (pct: number) => void;
  onChangeMasterVibration: (pct: number) => void;
  onToggleEco: () => void;
  onTogglePcMode: () => void;
  onToggleMouseMode: () => void;
  onToggleHaptics: () => void;
  onToggleDiscord: () => void;
  onVibrateTest: () => void;
  onSleepController: () => void;
  onExpandFullApp: () => void;
  onHidePopover: () => void;
  onQuitApp?: () => void;
}

/**
 * Compact System-Tray Quick Blade / Popover.
 * Anchored right above the Windows taskbar on single left-click or Quick Blade combo; hides automatically on click-away.
 */
export function TrayQuickPopover({
  activeSlot,
  studioConfig,
  discordEnabled,
  discordStatus,
  onSelectProfileBank,
  onToggleRgb,
  onChangeRgbBrightness,
  onChangeMasterVibration,
  onToggleEco,
  onTogglePcMode,
  onToggleMouseMode,
  onToggleHaptics,
  onToggleDiscord,
  onVibrateTest,
  onSleepController,
  onExpandFullApp,
  onHidePopover,
  onQuitApp,
}: TrayQuickPopoverProps) {
  // Tell the native Tauri host to reveal the popover window ONLY AFTER this DOM has painted,
  // eliminating any split-second flash of the full desktop app when clicking the tray icon!
  useEffect(() => {
    let f2 = 0;
    const f1 = window.requestAnimationFrame(() => {
      f2 = window.requestAnimationFrame(() => {
        void backend.trayRevealPopover().catch(() => {});
      });
    });
    return () => {
      window.cancelAnimationFrame(f1);
      if (f2) window.cancelAnimationFrame(f2);
    };
  }, []);

  const connected = Boolean(activeSlot?.connected);
  const batteryPct = activeSlot?.battery_pct;
  const batteryLabel = activeSlot?.battery_label ?? "";
  const isCharging = batteryLabel.toLowerCase().includes("charg");
  const isWiredOnly =
    connected &&
    (batteryPct === null || batteryPct === undefined) &&
    (batteryLabel.toLowerCase().includes("wired") || batteryLabel.toLowerCase().includes("usb"));
  const rgbOn = studioConfig.rgb.mode !== "Off" && !activeSlot?.eco_mode;
  const bankNames = studioConfig.edgeSlotNames;

  const [overlayCfg, setOverlayCfg] = useState<OverlayConfig | null>(null);
  useEffect(() => {
    let active = true;
    void backend.getOverlayConfig().then((cfg) => {
      if (active) setOverlayCfg(cfg);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleToggleHud = () => {
    playCue("enter");
    void backend.toggleOverlayWindow().then((cfg) => setOverlayCfg(cfg)).catch(() => {});
  };

  const handleToggleHudLock = () => {
    playCue("nav");
    void backend.toggleOverlayClickThrough().then((cfg) => setOverlayCfg(cfg)).catch(() => {});
  };

  // Full Gamepad & Keyboard focus navigation for Always-On-Top Quick Blade
  // Rows: 0 = Banks (4 cols), 1 = Toggles top (3 cols), 2 = Toggles bottom (3 cols),
  // 3 = RGB slider (1 col), 4 = Vibration slider (1 col), 5 = Footer actions (3 cols)
  const ROW_SIZES = [4, 3, 3, 1, 1, 3];
  const [navCursor, setNavCursor] = useState<{ row: number; col: number } | null>(null);
  const navCursorRef = useRef<{ row: number; col: number } | null>(null);
  navCursorRef.current = navCursor;

  const actionsRef = useRef({
    onSelectProfileBank,
    onToggleRgb,
    onChangeRgbBrightness,
    onChangeMasterVibration,
    onToggleEco,
    onTogglePcMode,
    onToggleMouseMode,
    onToggleHaptics,
    onToggleDiscord,
    onVibrateTest,
    onSleepController,
    onExpandFullApp,
    onHidePopover,
    activeSlot,
    studioConfig,
  });
  actionsRef.current = {
    onSelectProfileBank,
    onToggleRgb,
    onChangeRgbBrightness,
    onChangeMasterVibration,
    onToggleEco,
    onTogglePcMode,
    onToggleMouseMode,
    onToggleHaptics,
    onToggleDiscord,
    onVibrateTest,
    onSleepController,
    onExpandFullApp,
    onHidePopover,
    activeSlot,
    studioConfig,
  };

  useEffect(() => {
    const moveCursor = (dRow: number, dCol: number) => {
      const cur = navCursorRef.current ?? { row: 0, col: 0 };
      const act = actionsRef.current;

      // On slider rows (3 = RGB brightness, 4 = Master vibration), Left/Right adjusts value by 10%
      if (dRow === 0 && dCol !== 0 && (cur.row === 3 || cur.row === 4)) {
        if (!act.activeSlot?.eco_mode) {
          playCue("nav");
          if (cur.row === 3) {
            const nextVal = Math.max(0, Math.min(100, act.studioConfig.rgb.brightness + dCol * 10));
            act.onChangeRgbBrightness(nextVal);
          } else {
            const nextVal = Math.max(
              0,
              Math.min(100, act.studioConfig.vibration.masterIntensity + dCol * 10)
            );
            act.onChangeMasterVibration(nextVal);
          }
        }
        return;
      }

      const nextRow = (cur.row + dRow + ROW_SIZES.length) % ROW_SIZES.length;
      const maxCol = ROW_SIZES[nextRow] - 1;
      const nextCol =
        dRow !== 0
          ? Math.min(cur.col, maxCol)
          : (cur.col + dCol + ROW_SIZES[nextRow]) % ROW_SIZES[nextRow];
      playCue("nav");
      setNavCursor({ row: nextRow, col: nextCol });
    };

    const activateCurrent = () => {
      const cur = navCursorRef.current ?? { row: 0, col: 0 };
      const act = actionsRef.current;
      playCue("enter");
      if (cur.row === 0) {
        act.onSelectProfileBank((cur.col + 1) as EdgeSlotIndex);
      } else if (cur.row === 1) {
        if (cur.col === 0 && !act.activeSlot?.eco_mode) act.onToggleRgb();
        else if (cur.col === 1 && act.activeSlot) act.onToggleEco();
        else if (cur.col === 2) act.onTogglePcMode();
      } else if (cur.row === 2) {
        if (cur.col === 0) act.onToggleMouseMode();
        else if (cur.col === 1 && !act.activeSlot?.eco_mode) act.onToggleHaptics();
        else if (cur.col === 2) act.onToggleDiscord();
      } else if (cur.row === 5) {
        if (cur.col === 0 && act.activeSlot && !act.activeSlot.eco_mode) act.onVibrateTest();
        else if (cur.col === 1) act.onExpandFullApp();
        else if (cur.col === 2) act.onSleepController();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        playCue("back");
        actionsRef.current.onHidePopover();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        moveCursor(-1, 0);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        moveCursor(1, 0);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveCursor(0, -1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        moveCursor(0, 1);
      } else if (e.key === "Enter" || e.key === " ") {
        if (navCursorRef.current) {
          e.preventDefault();
          activateCurrent();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);

    // Lightweight Web Gamepad poller while the Quick Blade is open (capped <= 300Hz, paused when hidden)
    const prev: Record<string, boolean> = {};
    let lastDirAt = 0;
    let lastPollMs = 0;
    const MIN_FRAME_MS = 1000 / 300;
    let rafId = 0;
    const poll = (now: number) => {
      rafId = window.requestAnimationFrame(poll);
      if (document.hidden || now - lastPollMs < MIN_FRAME_MS) return;
      lastPollMs = now;
      const pads = navigator.getGamepads?.();
      if (pads) {
        for (const pad of pads) {
          if (!pad || !pad.connected) continue;
          const ax = pad.axes[0] ?? 0;
          const ay = pad.axes[1] ?? 0;
          const up = Boolean(pad.buttons[12]?.pressed || ay < -0.58);
          const down = Boolean(pad.buttons[13]?.pressed || ay > 0.58);
          const left = Boolean(pad.buttons[14]?.pressed || ax < -0.58);
          const right = Boolean(pad.buttons[15]?.pressed || ax > 0.58);
          const btnA = Boolean(pad.buttons[0]?.pressed);
          const btnB = Boolean(pad.buttons[1]?.pressed);

          if (btnB && !prev.b) {
            playCue("back");
            actionsRef.current.onHidePopover();
          } else if (btnA && !prev.a) {
            if (!navCursorRef.current) setNavCursor({ row: 0, col: 0 });
            else activateCurrent();
          } else if (up && (!prev.up || now - lastDirAt > 190)) {
            lastDirAt = now;
            moveCursor(-1, 0);
          } else if (down && (!prev.down || now - lastDirAt > 190)) {
            lastDirAt = now;
            moveCursor(1, 0);
          } else if (left && (!prev.left || now - lastDirAt > 170)) {
            lastDirAt = now;
            moveCursor(0, -1);
          } else if (right && (!prev.right || now - lastDirAt > 170)) {
            lastDirAt = now;
            moveCursor(0, 1);
          }

          prev.up = up;
          prev.down = down;
          prev.left = left;
          prev.right = right;
          prev.a = btnA;
          prev.b = btnB;
          break;
        }
      }
    };
    rafId = window.requestAnimationFrame(poll);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const focusRing = (row: number, col: number) =>
    navCursor?.row === row && navCursor?.col === col
      ? "0 0 0 2px rgba(255, 255, 255, 0.92), 0 6px 18px rgba(0, 0, 0, 0.45)"
      : undefined;

  const batteryColor =
    isWiredOnly
      ? "#94A3B8"
      : isCharging
        ? "#38BDF8"
        : !connected || batteryPct === null || batteryPct === undefined
          ? "#94A3B8"
          : batteryPct <= 20
            ? "#EF4444"
            : batteryPct <= 40
              ? "#FBBF24"
              : "#34D399";

  return (
    <motion.div
      data-testid="quick-tray-popover"
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      style={{
        width: "100vw",
        height: "100vh",
        background:
          "linear-gradient(180deg, #16181E 0%, #101218 52%, #0C0E13 100%)",
        color: "#F8FAFC",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "14px 16px 14px",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        boxSizing: "border-box",
        overflow: "hidden",
        userSelect: "none",
      }}
    >
      {/* Top Bar: New X20CTL Logo + Live Status + Expand / Hide */}
      <header
        data-tauri-drag-region
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingBottom: 11,
          borderBottom: "1px solid rgba(255, 255, 255, 0.09)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img
            src="/brand/x20ctl-icon.png"
            alt="X20CTL"
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
            }}
          />
          <div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em" }}>
              X20CTL
            </div>
            <div style={{ fontSize: 10.5, color: connected ? "#6EE7B7" : "rgba(196, 206, 220, 0.62)" }}>
              {connected ? "Connected · Ready" : "Standby · Offline"}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            data-testid="tray-expand-full-btn"
            onClick={() => {
              playCue("enter");
              onExpandFullApp();
            }}
            style={{
              height: 28,
              padding: "0 11px",
              borderRadius: 8,
              background: "linear-gradient(180deg, rgba(248,250,252,0.96) 0%, rgba(214,222,232,0.94) 100%)",
              border: "none",
              color: "#0F172A",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Full App
          </button>
          <button
            type="button"
            data-testid="tray-hide-btn"
            onClick={() => {
              playCue("back");
              onHidePopover();
            }}
            title="Hide to tray"
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              background: "rgba(255, 255, 255, 0.07)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              color: "#E2E8F0",
              fontSize: 15,
              cursor: "pointer",
            }}
          >
            &#x2013;
          </button>
          {onQuitApp && (
            <button
              type="button"
              data-testid="tray-quit-btn"
              onClick={onQuitApp}
              title="Quit X20CTL"
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: "rgba(239, 68, 68, 0.14)",
                border: "1px solid rgba(239, 68, 68, 0.32)",
                color: "#FCA5A5",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              &#x2715;
            </button>
          )}
        </div>
      </header>

      {/* Active Controller Hero Card + Live Battery Readout */}
      <section
        style={{
          marginTop: 12,
          padding: "14px 15px",
          borderRadius: 15,
          background: "linear-gradient(180deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.025) 100%)",
          border: "1px solid rgba(255, 255, 255, 0.10)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          {activeSlot ? (
            <img
              src={activeSlot.image_path}
              alt={activeSlot.display_name}
              style={{ width: 76, height: 54, objectFit: "contain", flexShrink: 0 }}
            />
          ) : (
            <div
              style={{
                width: 64,
                height: 48,
                borderRadius: 11,
                background: "rgba(255,255,255,0.05)",
                display: "grid",
                placeItems: "center",
                fontSize: 20,
                color: "#94A3B8",
              }}
            >
              +
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {activeSlot ? activeSlot.display_name : "No Controller"}
            </div>
            <div style={{ fontSize: 11.5, color: "rgba(206, 216, 230, 0.72)", marginTop: 2 }}>
              {activeSlot ? formatSlotTransport(activeSlot) : "Wake pad or open Full App"}
            </div>
          </div>
        </div>

        {/* Battery Badge */}
        <div
          style={{
            padding: "6px 10px",
            borderRadius: 10,
            background: "rgba(10, 12, 16, 0.74)",
            border: `1px solid ${batteryColor}55`,
            textAlign: "right",
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: "0.08em", color: "rgba(203, 213, 225, 0.65)" }}>
            {isCharging ? "CHARGING" : isWiredOnly ? "POWER" : "BATTERY"}
          </div>
          <div style={{ fontFamily: "var(--font-futuristic)", fontSize: 14, fontWeight: 700, color: batteryColor }}>
            {isWiredOnly
              ? "USB"
              : connected && batteryPct !== null && batteryPct !== undefined
                ? `${isCharging ? "+ " : ""}${batteryPct}%`
                : "--"}
          </div>
        </div>
      </section>

      {/* Always-On-Top 3D Controller & Battery HUD Quick Strip */}
      <section
        style={{
          marginTop: 8,
          padding: "7px 10px",
          borderRadius: 11,
          background: overlayCfg?.enabled
            ? "rgba(56, 189, 248, 0.12)"
            : "rgba(255, 255, 255, 0.035)",
          border: overlayCfg?.enabled
            ? "1px solid rgba(56, 189, 248, 0.36)"
            : "1px solid rgba(255, 255, 255, 0.09)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#F8FAFC" }}>
            3D HUD Overlay
          </div>
          <div style={{ fontSize: 10, color: "rgba(203, 213, 225, 0.68)" }}>
            {overlayCfg?.enabled
              ? overlayCfg.click_through
                ? "Active · Click-Through Locked"
                : "Active · Drag to place per game"
              : "Floating 3D pad + battery widget"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          {overlayCfg?.enabled && (
            <button
              type="button"
              data-testid="tray-hud-lock-btn"
              onClick={handleToggleHudLock}
              style={{
                padding: "5px 9px",
                borderRadius: 8,
                border: overlayCfg.click_through
                  ? "1px solid rgba(251, 191, 36, 0.55)"
                  : "1px solid rgba(255, 255, 255, 0.14)",
                background: overlayCfg.click_through
                  ? "rgba(245, 158, 11, 0.22)"
                  : "rgba(255, 255, 255, 0.06)",
                color: "#F8FAFC",
                fontSize: 10.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {overlayCfg.click_through ? "Unlock" : "Lock"}
            </button>
          )}
          <button
            type="button"
            data-testid="tray-hud-toggle-btn"
            onClick={handleToggleHud}
            style={{
              padding: "5px 10px",
              borderRadius: 8,
              border: overlayCfg?.enabled
                ? "1px solid rgba(56, 189, 248, 0.6)"
                : "1px solid rgba(255, 255, 255, 0.16)",
              background: overlayCfg?.enabled
                ? "rgba(56, 189, 248, 0.24)"
                : "rgba(255, 255, 255, 0.08)",
              color: "#FFFFFF",
              fontSize: 10.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {overlayCfg?.enabled ? "Hide" : "Show"}
          </button>
        </div>
      </section>

      {/* Instant 4-Profile Bank Switcher */}
      <section style={{ marginTop: 11, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: "rgba(203, 213, 225, 0.64)" }}>
          QUICK PROFILE SWITCHER
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
          {([1, 2, 3, 4] as EdgeSlotIndex[]).map((bank) => {
            const active = studioConfig.activeEdgeSlot === bank;
            return (
              <button
                key={bank}
                type="button"
                data-testid={`tray-profile-bank-${bank}`}
                onClick={() => {
                  playCue("nav");
                  onSelectProfileBank(bank);
                }}
                style={{
                  padding: "8px 6px",
                  borderRadius: 11,
                  border: active
                    ? "1px solid rgba(232, 54, 30, 0.78)"
                    : "1px solid rgba(255, 255, 255, 0.10)",
                  background: active
                    ? "linear-gradient(180deg, rgba(232, 54, 30, 0.24) 0%, rgba(232, 54, 30, 0.10) 100%)"
                    : "rgba(255, 255, 255, 0.04)",
                  color: "#FFFFFF",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 2,
                  boxShadow: focusRing(0, bank - 1),
                }}
              >
                <span style={{ fontSize: 9.5, fontWeight: 700, color: active ? "#FCA5A5" : "rgba(203,213,225,0.56)" }}>
                  BANK {bank}
                </span>
                <span style={{ fontSize: 11.5, fontWeight: 600, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {bankNames[bank] || `Bank ${bank}`}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Hardware & Feature Switches (strictly gated per controller) */}
      <section style={{ marginTop: 11, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
        {[
          ...(activeSlot?.has_rgb
            ? [{ id: "rgb", label: "RGB Lights", active: rgbOn, onClick: onToggleRgb, disabled: Boolean(activeSlot?.eco_mode) }]
            : []),
          { id: "eco", label: "Eco Saver", active: Boolean(activeSlot?.eco_mode), onClick: onToggleEco, disabled: !activeSlot },
          { id: "pcmode", label: "PC Mode", active: studioConfig.pcMode.enabled, onClick: onTogglePcMode, disabled: false },
          { id: "mouse", label: "Mouse Mode", active: studioConfig.mouseMode.enabled, onClick: onToggleMouseMode, disabled: false },
          { id: "haptics", label: "Audio Haptics", active: studioConfig.vibration.universalHaptics, onClick: onToggleHaptics, disabled: Boolean(activeSlot?.eco_mode) },
          { id: "discord", label: "Discord RPC", active: discordEnabled, onClick: onToggleDiscord, disabled: false },
        ].map((tile, idx) => (
          <button
            key={tile.id}
            type="button"
            data-testid={`tray-tile-${tile.id}`}
            disabled={tile.disabled}
            onClick={tile.onClick}
            style={{
              height: 58,
              padding: "9px 11px",
              borderRadius: 13,
              border: tile.active
                ? "1px solid rgba(255, 255, 255, 0.34)"
                : "1px solid rgba(255, 255, 255, 0.09)",
              background: tile.active
                ? "linear-gradient(180deg, rgba(244, 246, 250, 0.96) 0%, rgba(212, 220, 230, 0.92) 100%)"
                : "rgba(255, 255, 255, 0.045)",
              color: tile.active ? "#0E1117" : "#F1F5F9",
              opacity: tile.disabled ? 0.38 : 1,
              cursor: tile.disabled ? "default" : "pointer",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              justifyContent: "space-between",
              textAlign: "left",
              boxShadow: focusRing(idx < 3 ? 1 : 2, idx % 3),
            }}
          >
            <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.08em", opacity: 0.72 }}>
              {tile.active ? "ON" : "OFF"}
            </span>
            <span style={{ fontSize: 11.5, fontWeight: 600 }}>{tile.label}</span>
          </button>
        ))}
      </section>

      {/* RGB Brightness & Master Vibration Sliders */}
      <section
        style={{
          marginTop: 12,
          padding: "12px 13px",
          borderRadius: 13,
          background: "rgba(255, 255, 255, 0.04)",
          border: "1px solid rgba(255, 255, 255, 0.09)",
          display: "flex",
          flexDirection: "column",
          gap: 11,
          opacity: activeSlot?.eco_mode ? 0.45 : 1,
        }}
      >
        {activeSlot?.has_rgb && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 5,
              padding: "4px 6px",
              borderRadius: 9,
              boxShadow: focusRing(3, 0),
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
              <span style={{ color: "rgba(218, 226, 236, 0.8)" }}>RGB Brightness</span>
              <strong>{activeSlot?.eco_mode ? "ECO" : `${studioConfig.rgb.brightness}%`}</strong>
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
          </div>
        )}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 5,
            padding: "4px 6px",
            borderRadius: 9,
            boxShadow: focusRing(4, 0),
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
            <span style={{ color: "rgba(218, 226, 236, 0.8)" }}>Master Vibration</span>
            <strong>{activeSlot?.eco_mode ? "ECO" : `${studioConfig.vibration.masterIntensity}%`}</strong>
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
        </div>
      </section>

      {/* Discord Presence Live Line + Quick Hardware Actions */}
      <footer style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
        <div
          style={{
            padding: "8px 11px",
            borderRadius: 11,
            background: "rgba(88, 101, 242, 0.12)",
            border: "1px solid rgba(114, 137, 218, 0.28)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: 11,
          }}
        >
          <span style={{ color: "#C7D2FE", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            <strong>Discord:</strong>{" "}
            {discordEnabled
              ? discordStatus?.connected_to_discord
                ? `${discordStatus.details} · ${discordStatus.state}`
                : discordStatus?.status_message || "Ready for Discord"
              : "Paused"}
          </span>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background:
                discordEnabled && discordStatus?.connected_to_discord
                  ? "#34D399"
                  : discordEnabled
                    ? "#818CF8"
                    : "#64748B",
              flexShrink: 0,
            }}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 7 }}>
          <button
            type="button"
            disabled={!activeSlot || activeSlot.eco_mode}
            onClick={onVibrateTest}
            style={{
              height: 34,
              borderRadius: 10,
              background: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              color: "#FFFFFF",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
              opacity: !activeSlot || activeSlot.eco_mode ? 0.4 : 1,
              boxShadow: focusRing(5, 0),
            }}
          >
            Vibrate Pad
          </button>
          <button
            type="button"
            onClick={() => {
              playCue("enter");
              onExpandFullApp();
            }}
            style={{
              height: 34,
              borderRadius: 10,
              background: "rgba(248, 250, 252, 0.92)",
              border: "none",
              color: "#0F172A",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: focusRing(5, 1),
            }}
          >
            Full Console
          </button>
          <button
            type="button"
            onClick={onSleepController}
            style={{
              height: 34,
              borderRadius: 10,
              background: "rgba(232, 54, 30, 0.14)",
              border: "1px solid rgba(232, 54, 30, 0.4)",
              color: "#FCA5A5",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: focusRing(5, 2),
            }}
          >
            Sleep Pad
          </button>
        </div>

        <div
          data-testid="tray-gamepad-hints"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            fontSize: 10,
            color: "rgba(196, 208, 224, 0.62)",
            letterSpacing: "0.03em",
          }}
        >
          <span>D-Pad Move</span>
          <span>·</span>
          <span>A Select</span>
          <span>·</span>
          <span>L/R Adjust</span>
          <span>·</span>
          <span>B Close</span>
        </div>
      </footer>
    </motion.div>
  );
}
