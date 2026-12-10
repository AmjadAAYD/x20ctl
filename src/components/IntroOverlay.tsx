import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { playConsoleWakeChord } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";
import { getGpuProfile } from "../lib/gpuTier";
import {
  mountConsoleWakeScene,
  type ConsoleWakeHandle,
  type WakeStage,
} from "./ConsoleWakeScene";

export type { WakeStage };

interface IntroOverlayProps {
  muted?: boolean;
  onToggleMuted?: () => void;
  onStageChange?: (stage: WakeStage) => void;
  onFinish: () => void;
}

const CSS_WAKE_ORBS = [
  { x: 18, y: 74, size: 12, delay: 0.05, warm: true },
  { x: 31, y: 82, size: 8, delay: 0.14, warm: false },
  { x: 46, y: 68, size: 16, delay: 0.08, warm: false },
  { x: 63, y: 78, size: 11, delay: 0.18, warm: true },
  { x: 77, y: 66, size: 14, delay: 0.11, warm: false },
  { x: 86, y: 76, size: 9, delay: 0.22, warm: true },
  { x: 24, y: 54, size: 7, delay: 0.16, warm: false },
  { x: 54, y: 48, size: 10, delay: 0.12, warm: true },
  { x: 71, y: 42, size: 13, delay: 0.20, warm: false },
];

/**
 * Logo-free, text-free Console OS Wake Overlay.
 * Starts seamlessly from pure #000000 black with ZERO dark-navy flash on frame 0:
 * - Dedicated GPUs: synchronous Three.js WebGL2 twilight silk/bokeh wake, disposed on finish.
 * - Integrated GPUs: pure GPU-composited CSS silk ribbon & bokeh wake fading cleanly from #000000.
 */
export function IntroOverlay({
  onToggleMuted,
  onStageChange,
  onFinish,
}: IntroOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<ConsoleWakeHandle | null>(null);
  const finishedRef = useRef(false);
  const [cssWakeMode, setCssWakeMode] = useState(false);
  const [cssWakePhase, setCssWakePhase] = useState<"black" | "bloom" | "lift">("black");
  const [canvasReady, setCanvasReady] = useState(false);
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
      setCssWakePhase("lift");
      window.setTimeout(finishCleanly, 180);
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
      // Smooth zero-stall pure-black -> luminous twilight silk wake -> dissolve into Home UI
      setCssWakeMode(true);
      setCanvasReady(true);
      onStageChange?.("waking");
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          if (!cancelled) {
            setCssWakePhase("bloom");
            onStageChange?.("focusing");
          }
        });
      });
      const t1 = window.setTimeout(() => {
        if (!cancelled) {
          setCssWakePhase("lift");
          setPassThrough(true);
          onStageChange?.("settling");
        }
      }, reducedMotion ? 220 : 1050);
      const t2 = window.setTimeout(finishCleanly, reducedMotion ? 480 : 1650);
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
        window.removeEventListener("keydown", onKey);
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }

    const failsafe = window.setTimeout(finishCleanly, 6000);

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

    if (hostRef.current) {
      const handle = mountConsoleWakeScene({
        container: hostRef.current,
        durationSec: 4.1,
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
      if (handle) {
        handleRef.current = handle;
      } else {
        setCssWakeMode(true);
        setCanvasReady(true);
        setCssWakePhase("bloom");
        onStageChange?.("focusing");
        window.setTimeout(() => {
          if (!cancelled) {
            setCssWakePhase("lift");
            setPassThrough(true);
            onStageChange?.("settling");
          }
        }, 950);
        window.setTimeout(() => {
          if (!cancelled) finishCleanly();
        }, 1600);
      }
    }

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
      animate={{ opacity: cssWakeMode && cssWakePhase === "lift" ? 0 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: cssWakeMode ? 0.56 : 0.28, ease: [0.22, 1, 0.36, 1] }}
      onClick={passThrough ? undefined : triggerSkip}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        overflow: "hidden",
        pointerEvents: passThrough ? "none" : "auto",
        backgroundColor: cssWakeMode ? "#000000" : "transparent",
        cursor: "default",
      }}
    >
      {/* Pure OLED #000000 shield prevents any dark-navy flash before WebGL frame 0 */}
      {!cssWakeMode && (
        <div
          data-testid="wake-boot-shield"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "#000000",
            opacity: canvasReady ? 0 : 1,
            transition: "opacity 180ms ease-out",
            pointerEvents: "none",
          }}
        />
      )}

      {/* Smooth pure-black -> twilight silk & bokeh animation for integrated GPUs */}
      {cssWakeMode && (
        <div
          aria-hidden="true"
          className={`css-wake-stage phase-${cssWakePhase}`}
        >
          <div className="css-wake-ribbon ribbon-a" />
          <div className="css-wake-ribbon ribbon-b" />
          <div className="css-wake-sheen" />
          {CSS_WAKE_ORBS.map((orb, i) => (
            <span
              key={i}
              className={`css-wake-orb ${orb.warm ? "warm" : "cool"}`}
              style={{
                left: `${orb.x}%`,
                top: `${orb.y}%`,
                width: orb.size,
                height: orb.size,
                transitionDelay: `${orb.delay}s`,
              }}
            />
          ))}
        </div>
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
