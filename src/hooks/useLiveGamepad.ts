import { useEffect, useRef, useState } from "react";
import { backend, isTauriRuntime, type XInputSnapshot } from "../bridge";

export interface LiveGamepadState {
  connected: boolean;
  source: "xinput" | "web-gamepad" | "none";
  slotIndex: number;
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  lt: number;
  rt: number;
  pressedButtons: string[];
  batteryPct: number | null;
  packetNumber: number;
}

const EMPTY_STATE: LiveGamepadState = {
  connected: false,
  source: "none",
  slotIndex: 1,
  lx: 0,
  ly: 0,
  rx: 0,
  ry: 0,
  lt: 0,
  rt: 0,
  pressedButtons: [],
  batteryPct: null,
  packetNumber: 0,
};

const WEB_BUTTON_NAMES: Array<[number, string]> = [
  [0, "A"],
  [1, "B"],
  [2, "X"],
  [3, "Y"],
  [4, "LB"],
  [5, "RB"],
  [6, "LT"],
  [7, "RT"],
  [8, "View"],
  [9, "Menu"],
  [10, "L3"],
  [11, "R3"],
  [12, "D-pad Up"],
  [13, "D-pad Down"],
  [14, "D-pad Left"],
  [15, "D-pad Right"],
  [16, "Home"],
];

function clampUnit(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

export function readWebGamepad(slotIndex: number): LiveGamepadState | null {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
    return null;
  }
  const pads = navigator.getGamepads();
  if (!pads) return null;
  const preferred = pads[Math.max(0, slotIndex - 1)];
  const pad =
    preferred && preferred.connected
      ? preferred
      : Array.from(pads).find((p) => p && p.connected) ?? null;
  if (!pad) return null;

  const pressedButtons: string[] = [];
  for (const [idx, name] of WEB_BUTTON_NAMES) {
    const btn = pad.buttons[idx];
    if (btn && (btn.pressed || btn.value > 0.5)) {
      pressedButtons.push(name);
    }
  }
  const lt = pad.buttons[6]?.value ?? 0;
  const rt = pad.buttons[7]?.value ?? 0;

  return {
    connected: true,
    source: "web-gamepad",
    slotIndex: (pad.index ?? 0) + 1,
    lx: clampUnit(pad.axes[0] ?? 0),
    ly: clampUnit(-(pad.axes[1] ?? 0)),
    rx: clampUnit(pad.axes[2] ?? 0),
    ry: clampUnit(-(pad.axes[3] ?? 0)),
    lt: Math.max(0, Math.min(1, lt)),
    rt: Math.max(0, Math.min(1, rt)),
    pressedButtons,
    batteryPct: null,
    packetNumber: Math.round(pad.timestamp),
  };
}

function fromXInput(snap: XInputSnapshot): LiveGamepadState {
  return {
    connected: snap.connected,
    source: snap.connected ? "xinput" : "none",
    slotIndex: snap.slot_index,
    lx: clampUnit(snap.left_stick_x),
    ly: clampUnit(snap.left_stick_y),
    rx: clampUnit(snap.right_stick_x),
    ry: clampUnit(snap.right_stick_y),
    lt: Math.max(0, Math.min(1, snap.left_trigger)),
    rt: Math.max(0, Math.min(1, snap.right_trigger)),
    pressedButtons: snap.pressed_buttons ?? [],
    batteryPct: snap.battery_pct ?? null,
    packetNumber: snap.packet_number ?? 0,
  };
}

/**
 * Streams real-time physical gamepad telemetry from native Tauri XInput (with Web Gamepad API fallback)
 * so Studio scopes, stick vectors, trigger gauges, macro recording, and diagnostics respond live.
 */
export function useLiveGamepad(slotIndex = 1, active = true, intervalMs = 45): LiveGamepadState {
  const [state, setState] = useState<LiveGamepadState>(EMPTY_STATE);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!active) {
      setState(EMPTY_STATE);
      return;
    }

    let cancelled = false;
    const tauri = isTauriRuntime();

    const tick = async () => {
      if (cancelled || inFlightRef.current || (typeof document !== "undefined" && document.hidden)) return;
      inFlightRef.current = true;
      try {
        let next: LiveGamepadState;
        if (tauri) {
          const snap = await backend.pollXinputState(slotIndex);
          if (cancelled) return;
          if (snap.connected) {
            next = fromXInput(snap);
          } else {
            const web = readWebGamepad(slotIndex);
            next = web ?? fromXInput(snap);
          }
        } else {
          const web = readWebGamepad(slotIndex);
          if (cancelled) return;
          next = web ?? EMPTY_STATE;
        }
        setState((prev) => {
          if (
            prev.connected === next.connected &&
            prev.source === next.source &&
            prev.slotIndex === next.slotIndex &&
            prev.batteryPct === next.batteryPct &&
            Math.abs(prev.lx - next.lx) < 0.002 &&
            Math.abs(prev.ly - next.ly) < 0.002 &&
            Math.abs(prev.rx - next.rx) < 0.002 &&
            Math.abs(prev.ry - next.ry) < 0.002 &&
            Math.abs(prev.lt - next.lt) < 0.002 &&
            Math.abs(prev.rt - next.rt) < 0.002 &&
            prev.pressedButtons.length === next.pressedButtons.length &&
            prev.pressedButtons.every((b, idx) => b === next.pressedButtons[idx])
          ) {
            return prev;
          }
          return next;
        });
      } catch {
        // Keep previous sample if polling briefly fails
      } finally {
        inFlightRef.current = false;
      }
    };

    void tick();
    const id = window.setInterval(() => {
      void tick();
    }, Math.max(24, intervalMs));

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [slotIndex, active, intervalMs]);

  return state;
}
