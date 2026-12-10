import { memo, useEffect, useRef, useState } from "react";
import type { GameEntry, PlayerSlot } from "../bridge";
import {
  getGameArtPool,
  getOrderedHeroCandidates,
  isImagePredecoded,
  preloadAndDecodeImage,
  requestGameArtPool,
  useCustomWallpaperVersion,
} from "../lib/gameCovers";
import { useAmbientSettings, type AmbientEngineSettings } from "../lib/ambientEngine";
import { useGpuProfile } from "../lib/gpuTier";
import {
  getLivingWorldIndex,
  LIVING_WORLDS,
  mountLivingShader,
  triggerHorizonParallaxNudge,
  type LivingShaderHandle,
} from "../lib/livingShader";

export type PS5BackdropMode = "games" | "controllers" | "studio" | "tools";

interface PS5BackdropProps {
  mode: PS5BackdropMode;
  featuredGame: GameEntry | null;
  games?: GameEntry[];
  activeSlot: PlayerSlot | null;
  onHeroSrcResolved?: (src: string | null) => void;
}

function parseHexNormRgb(hex: string | undefined | null): [number, number, number] {
  const clean = (hex || "#2E7CF6").replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }
  return [46 / 255, 124 / 255, 246 / 255];
}

// Session-scoped set of broken/404 hero URLs so candidate selection is synchronous on frame 0
// with ZERO stale-index double renders or repeated 404 retries.
const failedHeroUrls = new Set<string>();

/**
 * Ultra-Light 2-Layer Cinema Dissolve Hero.
 * Mounts AT MOST 2 <img> layers (opaque underlay + active crossfade) instead of 10-16 simultaneous
 * full-screen compositor textures, cutting iGPU RAM/bandwidth by ~85% while keeping zero-flash
 * smooth transitions across every computer (integrated Intel/AMD graphics and dedicated GPUs).
 */
const CrossfadeGameHero = memo(function CrossfadeGameHero({
  game,
  wakeReady,
  fastMode,
  onResolvedSrc,
}: {
  game: GameEntry;
  games?: GameEntry[];
  wakeReady: boolean;
  fastMode: boolean;
  onResolvedSrc?: (src: string | null) => void;
}) {
  const customVer = useCustomWallpaperVersion();
  const [, setFailTick] = useState(0);
  const candidates = getOrderedHeroCandidates(game);
  const targetSrc = candidates.find((u) => !failedHeroUrls.has(u)) ?? candidates[0] ?? null;

  const [activeUrl, setActiveUrl] = useState<string | null>(() => targetSrc);
  const [underlayUrl, setUnderlayUrl] = useState<string | null>(() => targetSrc);
  const [fadingIn, setFadingIn] = useState<boolean>(false);

  const activeUrlRef = useRef<string | null>(activeUrl);
  const settleTimerRef = useRef<number | null>(null);
  const transitionSeqRef = useRef<number>(0);

  activeUrlRef.current = activeUrl;

  // Lazy-fetch official art pool only after wake settles if not already cached
  useEffect(() => {
    if (!wakeReady) return;
    if (getGameArtPool(game)) return;
    const timer = window.setTimeout(() => {
      void requestGameArtPool(game, false);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [game.id, wakeReady]);

  const fadeMs = fastMode ? 180 : 320;

  useEffect(() => {
    if (!targetSrc) return;
    if (targetSrc === activeUrlRef.current) return;

    const seq = ++transitionSeqRef.current;

    const commitSwap = (readyUrl: string) => {
      if (transitionSeqRef.current !== seq) return;
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }

      const prev = activeUrlRef.current;
      if (!prev || prev === readyUrl) {
        setUnderlayUrl(readyUrl);
        setActiveUrl(readyUrl);
        setFadingIn(false);
        return;
      }

      // Pin previous image opaque underneath, mount new image at opacity 0, then fade in next frame
      setUnderlayUrl(prev);
      setActiveUrl(readyUrl);
      setFadingIn(true);

      window.requestAnimationFrame(() => {
        if (transitionSeqRef.current !== seq) return;
        setFadingIn(false);
        settleTimerRef.current = window.setTimeout(() => {
          if (transitionSeqRef.current !== seq) return;
          setUnderlayUrl(readyUrl);
          settleTimerRef.current = null;
        }, fadeMs + 60);
      });
    };

    if (isImagePredecoded(targetSrc) || targetSrc.startsWith("data:") || targetSrc.startsWith("/")) {
      commitSwap(targetSrc);
      return;
    }

    void preloadAndDecodeImage(targetSrc).then((ok) => {
      if (transitionSeqRef.current !== seq) return;
      if (ok) {
        commitSwap(targetSrc);
      } else {
        failedHeroUrls.add(targetSrc);
        setFailTick((n) => n + 1);
      }
    });
  }, [targetSrc, customVer, fadeMs]);

  useEffect(() => {
    return () => {
      transitionSeqRef.current += 1;
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    onResolvedSrc?.(activeUrl ?? underlayUrl ?? null);
  }, [activeUrl, underlayUrl, onResolvedSrc]);

  const hasSeparateUnderlay = Boolean(underlayUrl && underlayUrl !== activeUrl);

  return (
    <div
      data-testid="ps5-crossfade-hero"
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: "#050812",
        contain: "strict",
      }}
    >
      {hasSeparateUnderlay && underlayUrl && (
        <img
          key={`underlay:${underlayUrl}`}
          src={underlayUrl}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            display: "block",
            objectFit: "cover",
            zIndex: 1,
            opacity: 0.96,
            pointerEvents: "none",
          }}
        />
      )}

      {activeUrl && (
        <img
          key={`active:${activeUrl}`}
          src={activeUrl}
          alt={game.title}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (!failedHeroUrls.has(activeUrl)) {
              failedHeroUrls.add(activeUrl);
              setFailTick((n) => n + 1);
            }
          }}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            display: "block",
            objectFit: "cover",
            zIndex: 2,
            opacity: fadingIn ? 0 : 0.96,
            pointerEvents: "none",
            transition: hasSeparateUnderlay
              ? `opacity ${fadeMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
              : "none",
          }}
        />
      )}

      {/* Clean Legibility Scrims (preserve crisp center wallpaper while anchoring HUD contrast) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 3,
          background:
            "linear-gradient(96deg, rgba(4, 7, 14, 0.56) 0%, rgba(5, 9, 18, 0.26) 42%, rgba(4, 7, 14, 0.08) 74%, rgba(4, 7, 14, 0.24) 100%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 3,
          background:
            "linear-gradient(180deg, rgba(4, 7, 14, 0.42) 0%, rgba(4, 7, 14, 0.05) 26%, rgba(4, 7, 14, 0.14) 68%, rgba(4, 7, 14, 0.68) 100%)",
          pointerEvents: "none",
        }}
      />
    </div>
  );
});

/**
 * Native WebGL2 Living Multi-World Atmosphere Canvas.
 * Runs 5 non-repeating procedural GPU worlds (Obsidian Vapor, Twilight Bokeh, Prism Caustics,
 * Deep Nebula, Kinetic Aurora) at crisp HD/Retina resolution with smooth cross-morphing and
 * spring parallax, or a whisper-subtle high-res dust sheen over full-bleed game hero wallpapers.
 */
function LivingAtmosphereCanvas({
  accentHex,
  intensity,
  settings,
  overlayMode,
}: {
  accentHex: string;
  intensity: number;
  settings: AmbientEngineSettings;
  overlayMode: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<LivingShaderHandle | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [shaderReady, setShaderReady] = useState(false);

  const morphRef = useRef<{
    sceneA: number;
    sceneB: number;
    mix: number;
    morphing: boolean;
    morphStartMs: number;
    morphDurationMs: number;
    lastAutoSwapMs: number;
    lastSettingsKey: string;
  }>({
    sceneA: getLivingWorldIndex(settings.livingWorldId),
    sceneB: getLivingWorldIndex(settings.livingWorldId),
    mix: 0,
    morphing: false,
    morphStartMs: 0,
    morphDurationMs: 1600,
    lastAutoSwapMs: typeof performance !== "undefined" ? performance.now() : 0,
    lastSettingsKey: `${settings.livingMode}:${settings.livingWorldId}:${settings.livingSeed}`,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const initWorldIdx =
      settings.livingMode === "fixed"
        ? getLivingWorldIndex(settings.livingWorldId)
        : settings.livingSeed % LIVING_WORLDS.length;

    morphRef.current.sceneA = initWorldIdx;
    morphRef.current.sceneB = initWorldIdx;
    morphRef.current.mix = 0;
    morphRef.current.morphing = false;
    morphRef.current.lastAutoSwapMs = performance.now();
    morphRef.current.lastSettingsKey = `${settings.livingMode}:${settings.livingWorldId}:${settings.livingSeed}`;

    const handle = mountLivingShader(
      canvas,
      {
        sceneA: initWorldIdx,
        sceneB: initWorldIdx,
        mix: 0,
        accentRgb: parseHexNormRgb(accentHex),
        intensity,
        seed: (settings.livingSeed % 997) + 1.37,
        overlayMode,
      },
      () => setShaderReady(true)
    );
    if (!handle) {
      setWebglUnavailable(true);
      return;
    }
    handleRef.current = handle;
    return () => {
      handle.dispose();
      handleRef.current = null;
    };
  }, []);

  useEffect(() => {
    handleRef.current?.setState({
      accentRgb: parseHexNormRgb(accentHex),
      intensity,
      overlayMode,
      seed: (settings.livingSeed % 997) + 1.37,
    });
  }, [accentHex, intensity, overlayMode, settings.livingSeed]);

  useEffect(() => {
    const key = `${settings.livingMode}:${settings.livingWorldId}:${settings.livingSeed}`;
    const m = morphRef.current;
    if (key === m.lastSettingsKey) return;
    m.lastSettingsKey = key;

    const targetIdx =
      settings.livingMode === "fixed"
        ? getLivingWorldIndex(settings.livingWorldId)
        : settings.livingSeed % LIVING_WORLDS.length;

    const currentEffective = m.morphing && m.mix > 0.5 ? m.sceneB : m.sceneA;
    if (targetIdx === currentEffective) {
      m.sceneA = targetIdx;
      m.sceneB = targetIdx;
      m.mix = 0;
      m.morphing = false;
      handleRef.current?.setState({ sceneA: targetIdx, sceneB: targetIdx, mix: 0 });
      return;
    }

    m.sceneA = currentEffective;
    m.sceneB = targetIdx;
    m.mix = 0;
    m.morphing = true;
    m.morphStartMs = performance.now();
    m.morphDurationMs = 1600;
    m.lastAutoSwapMs = performance.now();
  }, [settings.livingMode, settings.livingWorldId, settings.livingSeed]);

  useEffect(() => {
    const AUTO_MORPH_MS = 7500;
    const evolveMs = Math.max(60_000, settings.cycleMinutes * 60_000);
    const id = window.setInterval(() => {
      if (document.hidden || !handleRef.current) return;
      const now = performance.now();
      const m = morphRef.current;

      if (
        settings.livingMode === "evolve" &&
        !m.morphing &&
        now - m.lastAutoSwapMs >= evolveMs
      ) {
        const nextIdx = (m.sceneA + 1) % LIVING_WORLDS.length;
        m.sceneB = nextIdx;
        m.mix = 0;
        m.morphing = true;
        m.morphStartMs = now;
        m.morphDurationMs = AUTO_MORPH_MS;
        m.lastAutoSwapMs = now;
      }

      if (m.morphing) {
        const prog = Math.min(1, (now - m.morphStartMs) / Math.max(250, m.morphDurationMs));
        if (prog >= 1) {
          m.sceneA = m.sceneB;
          m.mix = 0;
          m.morphing = false;
          handleRef.current.setState({ sceneA: m.sceneA, sceneB: m.sceneA, mix: 0 });
        } else {
          m.mix = prog;
          handleRef.current.setState({ sceneA: m.sceneA, sceneB: m.sceneB, mix: prog });
        }
      }
    }, 90);
    return () => window.clearInterval(id);
  }, [settings.livingMode, settings.cycleMinutes, overlayMode]);

  if (webglUnavailable) {
    return (
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(58% 54% at 74% 22%, ${accentHex}28 0%, rgba(5, 9, 20, 0.94) 68%, #03060E 100%)`,
          opacity: overlayMode ? 0.14 : 1,
          pointerEvents: "none",
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      data-testid="ps5-volumetric-canvas"
      data-living-mode={overlayMode ? "dashboard-blend" : settings.livingMode}
      data-living-world={
        settings.livingMode === "fixed"
          ? settings.livingWorldId
          : LIVING_WORLDS[settings.livingSeed % LIVING_WORLDS.length]?.id ?? "vapor"
      }
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 1,
        mixBlendMode: overlayMode ? "screen" : undefined,
        opacity: shaderReady ? 1 : 0,
        transition: "opacity 650ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
    />
  );
}

export const PS5Backdrop = memo(function PS5Backdrop({
  mode,
  featuredGame,
  games = [],
  activeSlot,
  onHeroSrcResolved,
}: PS5BackdropProps) {
  const [ambientSettings] = useAmbientSettings();
  const [gpuProfile] = useGpuProfile();
  const isFastGpuMode = gpuProfile.effectiveTier === "fast";
  // Always wait until post-commit DOM inspection confirms the wake intro is done
  const [wakeReady, setWakeReady] = useState<boolean>(false);

  useEffect(() => {
    if (wakeReady || typeof document === "undefined") return;
    let settleTimer: number | null = null;
    let observer: MutationObserver | null = null;

    const isWakeDone = () => {
      const stageEl = document.querySelector("[data-wake-phase]");
      const phase = stageEl?.getAttribute("data-wake-phase");
      const hasIntro = Boolean(document.querySelector('[data-testid="intro-overlay"]'));
      return !hasIntro && (!phase || phase === "done");
    };

    const scheduleReady = (delayMs: number) => {
      if (settleTimer !== null) return;
      settleTimer = window.setTimeout(() => {
        settleTimer = null;
        if (isWakeDone()) {
          setWakeReady(true);
        }
      }, delayMs);
    };

    if (isWakeDone()) {
      // Intro skipped or disabled: mount immediately on next frame
      scheduleReady(16);
    }

    const stageEl = document.querySelector("[data-wake-phase]");
    if (stageEl && typeof MutationObserver !== "undefined") {
      observer = new MutationObserver(() => {
        if (isWakeDone()) {
          scheduleReady(140);
        }
      });
      observer.observe(stageEl, { attributes: true, attributeFilter: ["data-wake-phase"] });
    }

    const pollId = window.setInterval(() => {
      if (isWakeDone()) {
        window.clearInterval(pollId);
        scheduleReady(140);
      }
    }, 150);

    return () => {
      window.clearInterval(pollId);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      observer?.disconnect();
    };
  }, [wakeReady]);

  const isGameSirSlot = Boolean(activeSlot?.model_id?.startsWith("gamesir_"));
  const isGenericSlot = activeSlot?.model_id === "generic_xinput";
  const isEasySmxSlot = Boolean(activeSlot && !isGameSirSlot && !isGenericSlot);

  const brandStudioAccentHex = isGameSirSlot
    ? "#DC2626"
    : isEasySmxSlot
      ? "#D99B26"
      : isGenericSlot
        ? "#10B981"
        : activeSlot?.accent_hex || "#2E7CF6";

  const accentHex =
    (mode === "games" && featuredGame?.accent_hex) ||
    (mode === "studio" || mode === "controllers" ? brandStudioAccentHex : activeSlot?.accent_hex) ||
    "#2E7CF6";

  const hasGameHero = mode === "games" && Boolean(featuredGame);
  const showGameHero = hasGameHero && ambientSettings.dashboardArt;
  const isStill = ambientSettings.livingMode === "still";
  const activeWorldId =
    ambientSettings.livingMode === "fixed"
      ? ambientSettings.livingWorldId
      : LIVING_WORLDS[ambientSettings.livingSeed % LIVING_WORLDS.length]?.id ?? "vapor";
  // Run WebGL2 on non-iGPU systems; run vivid zero-lag GPU-composited living atmosphere on iGPU and over game wallpapers
  const shouldMountWebGl = wakeReady && !isStill && !isFastGpuMode && !showGameHero;
  const shouldShowVividAtmosphere = !isStill && (isFastGpuMode || showGameHero);
  const motionIntensity = showGameHero
    ? 0.96
    : mode === "games"
      ? 0.98
      : mode === "studio"
        ? 0.98
        : mode === "controllers"
          ? 1.0
          : 0.98;

  const prevModeRef = useRef<PS5BackdropMode>(mode);
  useEffect(() => {
    if (mode !== prevModeRef.current) {
      prevModeRef.current = mode;
      triggerHorizonParallaxNudge(-0.18, 0.06);
    }
  }, [mode]);

  return (
    <>
      <div
        className="wake-backdrop-layer"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 0,
          overflow: "hidden",
          pointerEvents: "none",
          backgroundColor: "#04070E",
        }}
      >
        {/* 1. Ultra-Light 2-Layer Cinema Dissolve Hero (0ms input stall on integrated GPUs) */}
        {showGameHero && featuredGame && (
          <CrossfadeGameHero
            game={featuredGame}
            games={games}
            wakeReady={wakeReady}
            fastMode={isFastGpuMode}
            onResolvedSrc={onHeroSrcResolved}
          />
        )}

        {/* Lightweight Zero-GPU Architectural Obsidian Base (active on integrated GPUs & Still mode) */}
        {!showGameHero && isStill && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(62% 56% at 78% 18%, ${accentHex}2A 0%, rgba(6, 10, 22, 0.96) 66%, #03060D 100%), radial-gradient(48% 52% at 14% 84%, ${accentHex}18 0%, transparent 68%)`,
            }}
          />
        )}

        {/* 2. Subtle Brand Studio Aura (Reddish for GameSir, Goldish for EasySMX, Emerald for Xbox/Generic) */}
        {(mode === "studio" || mode === "controllers") && activeSlot && (
          <div
            data-testid="studio-brand-aura"
            data-brand-aura={isGameSirSlot ? "gamesir-crimson" : isEasySmxSlot ? "easysmx-gold" : "generic-emerald"}
            style={{
              position: "absolute",
              inset: 0,
              background: isGameSirSlot
                ? "radial-gradient(66% 56% at 16% 16%, rgba(220, 38, 38, 0.30) 0%, transparent 66%), radial-gradient(60% 56% at 86% 84%, rgba(185, 28, 28, 0.22) 0%, transparent 68%)"
                : isEasySmxSlot
                  ? "radial-gradient(66% 56% at 16% 16%, rgba(234, 168, 42, 0.26) 0%, transparent 66%), radial-gradient(60% 56% at 86% 84%, rgba(217, 119, 6, 0.18) 0%, transparent 68%)"
                  : "radial-gradient(66% 56% at 16% 16%, rgba(16, 185, 129, 0.22) 0%, transparent 66%), radial-gradient(60% 56% at 86% 84%, rgba(5, 150, 105, 0.15) 0%, transparent 68%)",
              transition: "background 450ms ease",
            }}
          />
        )}

        {/* 3. Subtle Micro Optical Sheen */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(circle at 50% 0%, rgba(255,255,255,0.025) 0%, transparent 56%)",
          }}
        />

        {/* 4. High-Visibility GPU-Composited Living Atmosphere Layer (works smoothly on EVERY GPU including iGPUs & visibly over game wallpapers!) */}
        {shouldShowVividAtmosphere && (
          <div
            key={`atmo-${activeWorldId}-${ambientSettings.livingSeed}`}
            data-testid="ps5-living-atmosphere-overlay"
            data-living-world={activeWorldId}
            className={`hz-living-atmo world-${activeWorldId} ${showGameHero ? "over-hero" : "full-stage"}`}
            style={{
              ["--atmo-accent" as string]: accentHex,
              zIndex: 4,
            }}
          >
            <div className="hz-atmo-layer hz-atmo-layer-1" />
            <div className="hz-atmo-layer hz-atmo-layer-2" />
            <div className="hz-atmo-layer hz-atmo-layer-3" />
            {(activeWorldId === "bokeh" || activeWorldId === "nebula") && (
              <div className="hz-atmo-particles" aria-hidden="true">
                {[
                  { x: 12, y: 26, s: 54, d: 0 },
                  { x: 28, y: 68, s: 38, d: 1.4 },
                  { x: 48, y: 34, s: 64, d: 0.8 },
                  { x: 67, y: 74, s: 44, d: 2.1 },
                  { x: 82, y: 28, s: 58, d: 0.4 },
                  { x: 90, y: 62, s: 34, d: 1.8 },
                  { x: 38, y: 18, s: 30, d: 2.6 },
                  { x: 60, y: 50, s: 46, d: 1.1 },
                ].map((pt, i) => (
                  <span
                    key={i}
                    className="hz-atmo-orb"
                    style={{
                      left: `${pt.x}%`,
                      top: `${pt.y}%`,
                      width: pt.s,
                      height: pt.s,
                      animationDelay: `${pt.d}s`,
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. WebGL2 Living Atmosphere Canvas (only mounted on dedicated GPUs when not behind a full-bleed game hero) */}
      {shouldMountWebGl && (
        <LivingAtmosphereCanvas
          accentHex={accentHex}
          intensity={motionIntensity}
          settings={ambientSettings}
          overlayMode={false}
        />
      )}
    </>
  );
});
