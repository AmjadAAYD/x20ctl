import { useEffect, useState } from "react";

interface FocusModeSnapshot {
  active: boolean;
  manual: boolean;
  reason: string | null;
  lockCount: number;
}

const activeLocks = new Map<string, string>();
let manualOverride = false;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

export function getFocusModeSnapshot(): FocusModeSnapshot {
  const firstReason = activeLocks.values().next().value ?? null;
  const active = manualOverride || activeLocks.size > 0;
  return {
    active,
    manual: manualOverride,
    reason: manualOverride ? "Manual Focus Mode" : firstReason,
    lockCount: activeLocks.size,
  };
}

export function setManualFocusMode(enabled: boolean): void {
  if (manualOverride === enabled) return;
  manualOverride = enabled;
  notify();
}

export function toggleManualFocusMode(): boolean {
  manualOverride = !manualOverride;
  notify();
  return manualOverride;
}

export function acquireFocusLock(token: string, reason: string): () => void {
  activeLocks.set(token, reason);
  notify();
  return () => {
    if (activeLocks.delete(token)) {
      notify();
    }
  };
}

/**
 * Automatically pauses controller menu navigation (Focus Mode) while `active` is true,
 * so pressing B or any controller button during Macros, Button Remapping, Curves, Triggers,
 * PC Mode, Keyboard, Mouse, or Diagnostics never navigates back to the menu.
 */
export function useFocusModeLock(active: boolean, reason: string): void {
  useEffect(() => {
    if (!active) return;
    const token = `lock_${Math.random().toString(36).slice(2)}_${Date.now()}`;
    return acquireFocusLock(token, reason);
  }, [active, reason]);
}

export function useFocusModeState(): FocusModeSnapshot {
  const [snap, setSnap] = useState<FocusModeSnapshot>(() => getFocusModeSnapshot());
  useEffect(() => {
    const sync = () => setSnap(getFocusModeSnapshot());
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);
  return snap;
}
