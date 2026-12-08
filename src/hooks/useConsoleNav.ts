import { useEffect, useRef } from "react";
import { dispatchEscapeLayer } from "../lib/escapeStack";
import { playCue } from "../audio";

interface NavHandlers {
  onLeft?: () => void;
  onRight?: () => void;
  onEnter?: () => void;
  onBack?: () => void;
  onShoulderLeft?: () => void;
  onShoulderRight?: () => void;
  onToggleEco?: () => void;
  onFlipController?: () => void;
  onRescanGames?: () => void;
  onChangeColor?: () => void;
  onSwitchController?: () => void;
  onDemoScenario?: () => void;
  onToggleFullscreen?: () => void;
  onGuideHold?: () => void;
  disabled?: boolean;
  /** Pauses controller menu navigation (Focus Mode) while still tracking button edges cleanly. */
  gamepadDisabled?: boolean;
}

export function useConsoleNav(handlers: NavHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const triggerBack = () => {
      if (dispatchEscapeLayer()) {
        playCue("back");
        return;
      }
      ref.current.onBack?.();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (ref.current.disabled) return;
      if (e.key === "F11") {
        e.preventDefault();
        ref.current.onToggleFullscreen?.();
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        if (e.key === "Escape") {
          e.preventDefault();
          target.blur();
          triggerBack();
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          ref.current.onLeft?.();
          break;
        case "ArrowRight":
          e.preventDefault();
          ref.current.onRight?.();
          break;
        case "Enter":
          // Let focused native buttons receive their normal click without double-triggering
          if (target && target.tagName === "BUTTON") return;
          e.preventDefault();
          ref.current.onEnter?.();
          break;
        case "Escape":
          e.preventDefault();
          triggerBack();
          break;
        case "[":
          e.preventDefault();
          ref.current.onShoulderLeft?.();
          break;
        case "]":
          e.preventDefault();
          ref.current.onShoulderRight?.();
          break;
        case "e":
        case "E":
          e.preventDefault();
          ref.current.onToggleEco?.();
          break;
        case "f":
        case "F":
          e.preventDefault();
          ref.current.onFlipController?.();
          break;
        case "y":
        case "Y":
          e.preventDefault();
          ref.current.onRescanGames?.();
          break;
        case "c":
        case "C":
          e.preventDefault();
          ref.current.onChangeColor?.();
          break;
        case "x":
        case "X":
          e.preventDefault();
          ref.current.onSwitchController?.();
          break;
        case "F8":
          e.preventDefault();
          ref.current.onDemoScenario?.();
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    let raf = 0;
    let activeLoop = false;
    let lastPollMs = 0;
    const MIN_FRAME_MS = 1000 / 300;
    const prev = new Map<number, boolean[]>();
    const guideHoldStart = new Map<number, number>();
    const guideFired = new Map<number, boolean>();

    const hasConnectedGamepad = (): boolean => {
      if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
        return false;
      }
      const pads = navigator.getGamepads();
      if (!pads) return false;
      for (const pad of pads) {
        if (pad && pad.connected) return true;
      }
      return false;
    };

    const stopLoop = () => {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      activeLoop = false;
    };

    const poll = (now: number) => {
      if (!activeLoop) return;
      if (document.hidden) {
        stopLoop();
        return;
      }
      if (now - lastPollMs >= MIN_FRAME_MS) {
        lastPollMs = now;
        if (!ref.current.disabled && typeof navigator.getGamepads === "function") {
          const pads = navigator.getGamepads();
          let anyPad = false;
          for (const pad of pads) {
            if (!pad || !pad.connected) continue;
            anyPad = true;
            let old = prev.get(pad.index);
            if (!old || old.length !== pad.buttons.length) {
              old = new Array<boolean>(pad.buttons.length).fill(false);
              prev.set(pad.index, old);
            }
            const pressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
            const edge = (idx: number) => pressed(idx) && !old![idx];

            // When Focus Mode is active, record button state so releasing Focus Mode never fires a stale edge,
            // but do NOT trigger any menu navigation (A/B/X/Y/LB/RB/D-Pad/Guide).
            if (!ref.current.gamepadDisabled) {
              if (edge(14)) ref.current.onLeft?.();
              if (edge(15)) ref.current.onRight?.();
              if (edge(0)) ref.current.onEnter?.();
              if (edge(1)) {
                if (dispatchEscapeLayer()) {
                  playCue("back");
                } else {
                  ref.current.onBack?.();
                }
              }
              if (edge(2)) ref.current.onSwitchController?.();
              if (edge(3)) ref.current.onRescanGames?.();
              if (edge(4)) ref.current.onShoulderLeft?.();
              if (edge(5)) ref.current.onShoulderRight?.();

              // Holding Xbox / Home / Guide button (button 16) for >= 600ms opens Control Center / System Hub
              const guideDown = pressed(16);
              if (guideDown) {
                const started = guideHoldStart.get(pad.index);
                if (started === undefined) {
                  guideHoldStart.set(pad.index, now);
                  guideFired.set(pad.index, false);
                } else if (!guideFired.get(pad.index) && now - started >= 600) {
                  guideFired.set(pad.index, true);
                  playCue("enter");
                  ref.current.onGuideHold?.();
                }
              } else {
                guideHoldStart.delete(pad.index);
                guideFired.delete(pad.index);
              }
            } else {
              guideHoldStart.delete(pad.index);
              guideFired.delete(pad.index);
            }

            for (let i = 0; i < pad.buttons.length; i++) {
              old[i] = Boolean(pad.buttons[i]?.pressed);
            }
          }
          if (!anyPad) {
            stopLoop();
            return;
          }
        }
      }
      raf = requestAnimationFrame(poll);
    };

    const startLoopIfReady = () => {
      if (activeLoop || document.hidden) return;
      if (!hasConnectedGamepad()) return;
      activeLoop = true;
      raf = requestAnimationFrame(poll);
    };

    const onGamepadConnected = () => startLoopIfReady();
    const onGamepadDisconnected = () => {
      if (!hasConnectedGamepad()) stopLoop();
    };
    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoopIfReady();
    };

    window.addEventListener("gamepadconnected", onGamepadConnected);
    window.addEventListener("gamepaddisconnected", onGamepadDisconnected);
    document.addEventListener("visibilitychange", onVisibilityChange);
    // Low-cost presence probe so controllers already plugged in before launch start polling automatically
    const idleProbe = window.setInterval(startLoopIfReady, 1500);
    startLoopIfReady();

    return () => {
      stopLoop();
      window.clearInterval(idleProbe);
      window.removeEventListener("gamepadconnected", onGamepadConnected);
      window.removeEventListener("gamepaddisconnected", onGamepadDisconnected);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);
}
