import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { playConsoleWakeChord } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";
import { getGpuProfile } from "../lib/gpuTier";
import type { ConsoleWakeHandle, WakeStage } from "./ConsoleWakeScene";

export type { WakeStage };

interface IntroOverlayProps {
  muted?: boolean;
  onToggleMuted?: () => void;
  onStageChange?: (stage: WakeStage) => void;
  onFinish: () => void;
}

/**
 * Logo-free, text-free Console OS Wake Overlay (Hybrid A + B + C):
 * Lazy-loads the Three.js WebGL2 twilight/XMB/bokeh engine, plays a calm low-pass wake chord,
 * synchronizes focus-lift and UI cascade phases with App.tsx, and completely disposes the
 * WebGL context on finish so idle GPU/VRAM stays at zero.
 */
export function IntroOverlay({
  onToggleMuted,
  onStageChange,
  onFinish,
}: IntroOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<ConsoleWakeHandle | null>(null);
  const finishedRef = useRef(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  // Flip pointer-events to none the instant the dashboard tiles reveal (settling/done/skip)
  // so clicks register immediately on frame 0 with zero dead-click window!
  const [passThrough, setPassThrough] = useState(false);

  const finishCleanly = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setPassThrough(true);
    onStageChange?.("done");
    onFinish();
  };

  const triggerSkip = () => {
    if (finishedRef.current) return;
    setPassThrough(true);
    if (handleRef.current) {
      handleRef.current.skip();
    } else {
      finishCleanly();
    }
  };

  useEscapeLayer(true, triggerSkip);

  useEffect(() => {
    let cancelled = false;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const isFastGpu = getGpuProfile().effectiveTier === "fast";

    playConsoleWakeChord();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "m" || e.key === "M") {
        onToggleMuted?.();
      } else if (e.key === " " || e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        triggerSkip();
      }
    };
    window.addEventListener("keydown", onKey);

    if (reducedMotion || isFastGpu) {
      // Zero-WebGL fast wake: instant crisp twilight reveal without compiling Three.js shaders on integrated GPUs
      setFallbackMode(true);
      setCanvasReady(true);
      onStageChange?.("focusing");
      const t1 = window.setTimeout(() => {
        setPassThrough(true);
        onStageChange?.("settling");
      }, reducedMotion ? 160 : 380);
      const t2 = window.setTimeout(finishCleanly, reducedMotion ? 460 : 880);
      return () => {
        cancelled = true;
        window.removeEventListener("keydown", onKey);
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }

    // Hard safety timeout so the app can never stall on the wake screen
    const failsafe = window.setTimeout(finishCleanly, 6200);

    // Optional gamepad skip (A/B/Start after 450ms so holding Guide does not insta-skip)
    const mountedAt = performance.now();
    const gpPoll = window.setInterval(() => {
      if (cancelled || finishedRef.current || performance.now() - mountedAt < 450) return;
      const pads = navigator.getGamepads?.();
      if (!pads) return;
      for (const pad of pads) {
        if (!pad || !pad.connected) continue;
        if (pad.buttons[0]?.pressed || pad.buttons[1]?.pressed || pad.buttons[9]?.pressed) {
          triggerSkip();
          return;
        }
      }
    }, 80);

    void import("./ConsoleWakeScene")
      .then(({ mountConsoleWakeScene }) => {
        if (cancelled || !hostRef.current) return;
        const handle = mountConsoleWakeScene({
          container: hostRef.current,
          durationSec: 4.3,
          onFirstFrame: () => {
            if (!cancelled) setCanvasReady(true);
          },
          onStageChange: (stage) => {
            if (!cancelled) {
              if (stage === "settling" || stage === "done") {
                setPassThrough(true);
              }
              onStageChange?.(stage);
            }
          },
          onComplete: () => {
            if (!cancelled) finishCleanly();
          },
        });
        if (!handle) {
          // Graceful CSS twilight fallback if WebGL is unavailable
          setFallbackMode(true);
          setCanvasReady(true);
          onStageChange?.("focusing");
          window.setTimeout(() => {
            if (!cancelled) onStageChange?.("settling");
          }, 950);
          window.setTimeout(() => {
            if (!cancelled) finishCleanly();
          }, 1900);
          return;
        }
        handleRef.current = handle;
      })
      .catch(() => {
        if (!cancelled) {
          setFallbackMode(true);
          setCanvasReady(true);
          onStageChange?.("settling");
          window.setTimeout(() => {
            if (!cancelled) finishCleanly();
          }, 900);
        }
      });

    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(failsafe);
      window.clearInterval(gpPoll);
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, []);

  return (
    <motion.div
      data-testid="intro-overlay"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
      onClick={passThrough ? undefined : triggerSkip}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        overflow: "hidden",
        pointerEvents: passThrough ? "none" : "auto",
        background: fallbackMode
          ? "radial-gradient(64% 62% at 36% 42%, rgba(16, 36, 82, 0.94) 0%, rgba(3, 7, 18, 0.99) 72%)"
          : "transparent",
        cursor: "default",
      }}
    >
      {/* Opaque OLED midnight shield covers frame 0 until WebGL paints its first opaque frame, preventing any dashboard flash */}
      {!fallbackMode && (
        <div
          data-testid="wake-boot-shield"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "#030712",
            opacity: canvasReady ? 0 : 1,
            transition: "opacity 160ms ease-out",
            pointerEvents: "none",
          }}
        />
      )}

      {/* Fullscreen Three.js WebGL2 Calm Console Wake Canvas */}
      <div
        ref={hostRef}
        data-testid="console-wake-canvas-host"
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
        }}
      />
    </motion.div>
  );
}
