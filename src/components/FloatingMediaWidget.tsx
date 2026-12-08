import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { backend, type LiveMediaSession } from "../bridge";
import { playCue } from "../audio";

interface FloatingMediaWidgetProps {
  open: boolean;
}

function formatMediaTime(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return "0:00";
  const whole = Math.floor(secs);
  const hours = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const rem = whole % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

function getSourceAccent(sourceApp: string, mediaType: string): {
  color: string;
  badge: string;
} {
  const lower = sourceApp.toLowerCase();
  if (lower.includes("spotify")) {
    return { color: "#1ED760", badge: "SPOTIFY" };
  }
  if (lower.includes("apple")) {
    return { color: "#FA2D48", badge: "APPLE MUSIC" };
  }
  if (lower.includes("vlc")) {
    return { color: "#FB923C", badge: "VLC MEDIA" };
  }
  if (lower.includes("tidal")) {
    return { color: "#38BDF8", badge: "TIDAL" };
  }
  if (lower.includes("brave") || lower.includes("chrome") || lower.includes("edge") || lower.includes("firefox") || lower.includes("opera")) {
    return {
      color: "#FB7185",
      badge: `${mediaType.toUpperCase()} · ${sourceApp.toUpperCase()}`,
    };
  }
  if (sourceApp) {
    return {
      color: "#7DD3FC",
      badge: sourceApp.toUpperCase(),
    };
  }
  return { color: "#7DD3FC", badge: "NOW PLAYING" };
}

/**
 * Detached macOS / Rainmeter-inspired floating obsidian media pod.
 * Appears right above the expanded Bottom Controller Quick Panel with a crisp 10px gap
 * so it feels visually paired without being fused into the controller tab.
 * Powered live by Windows Global System Media Transport Controls (Spotify, YouTube, Brave,
 * Chrome, Edge, Firefox, Apple Music, VLC, Discord, etc.).
 */
export function FloatingMediaWidget({ open }: FloatingMediaWidgetProps) {
  const [session, setSession] = useState<LiveMediaSession | null>(null);
  const [displayPos, setDisplayPos] = useState(0);
  const [thumbFailed, setThumbFailed] = useState(false);
  const timelineAnchorRef = useRef<{
    basePos: number;
    syncedAtMs: number;
    rate: number;
    durationSecs: number;
    playing: boolean;
  }>({
    basePos: 0,
    syncedAtMs: 0,
    rate: 1,
    durationSecs: 0,
    playing: false,
  });

  const syncFromSession = (next: LiveMediaSession) => {
    const rate =
      typeof next.playback_rate === "number" &&
      Number.isFinite(next.playback_rate) &&
      next.playback_rate >= 0.1
        ? next.playback_rate
        : 1.0;
    const clampedPos =
      next.duration_secs > 0
        ? Math.max(0, Math.min(next.duration_secs, next.position_secs))
        : Math.max(0, next.position_secs);
    timelineAnchorRef.current = {
      basePos: clampedPos,
      syncedAtMs: performance.now(),
      rate,
      durationSecs: next.duration_secs,
      playing: Boolean(next.active && next.playing),
    };
    setDisplayPos(clampedPos);
  };

  // Poll Windows SMTC every 1s only while the Quick Panel is expanded and the window is visible
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const poll = () => {
      if (!alive || (typeof document !== "undefined" && document.hidden)) return;
      void backend
        .getLiveMediaSession()
        .then((next) => {
          if (!alive) return;
          setSession((prev) => {
            if (prev?.thumbnail_data_uri !== next.thumbnail_data_uri) {
              setThumbFailed(false);
            }
            return next;
          });
          syncFromSession(next);
        })
        .catch(() => {});
    };
    poll();
    const id = window.setInterval(poll, 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [open]);

  // Monotonic high-precision local interpolation between SMTC polls (exact 1:1 lockstep with YouTube/Spotify)
  useEffect(() => {
    if (!open || !session?.active || !session.playing) return;
    const id = window.setInterval(() => {
      const anchor = timelineAnchorRef.current;
      if (!anchor.playing) return;
      const elapsedSecs = Math.max(0, (performance.now() - anchor.syncedAtMs) / 1000);
      const nextPos = anchor.basePos + elapsedSecs * anchor.rate;
      setDisplayPos(
        anchor.durationSecs > 0 ? Math.min(anchor.durationSecs, nextPos) : nextPos
      );
    }, 250);
    return () => window.clearInterval(id);
  }, [open, session?.active, session?.playing]);

  const handleControl = (action: "prev" | "play_pause" | "next") => {
    playCue("button");
    if (action === "play_pause" && session?.active) {
      const nextPlaying = !session.playing;
      timelineAnchorRef.current = {
        ...timelineAnchorRef.current,
        basePos: displayPos,
        syncedAtMs: performance.now(),
        playing: nextPlaying,
      };
      setSession((prev) => (prev ? { ...prev, playing: nextPlaying } : prev));
    }
    void backend
      .controlLiveMedia(action)
      .then(() => {
        window.setTimeout(() => {
          void backend
            .getLiveMediaSession()
            .then((next) => {
              setSession(next);
              syncFromSession(next);
            })
            .catch(() => {});
        }, 180);
      })
      .catch(() => {});
  };

  const active = Boolean(session?.active);
  const playing = Boolean(session?.active && session?.playing);
  const accent = getSourceAccent(session?.source_app ?? "", session?.media_type ?? "Media");
  const hasDuration = active && (session?.duration_secs ?? 0) > 1;
  const progressPct = hasDuration
    ? Math.max(0, Math.min(100, (displayPos / (session?.duration_secs || 1)) * 100))
    : playing
      ? 38
      : 0;
  const showThumb = Boolean(active && session?.thumbnail_data_uri && !thumbFailed);

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="detached-media-widget"
          data-testid="detached-media-widget"
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 400, damping: 33 }}
          style={{
            width: 408,
            pointerEvents: "auto",
            transformOrigin: "bottom right",
          }}
        >
          <div
            style={{
              position: "relative",
              overflow: "hidden",
              borderRadius: 19,
              padding: active ? "9px 13px 8px" : "9px 13px",
              background:
                "linear-gradient(180deg, rgba(28, 31, 38, 0.96) 0%, rgba(16, 18, 24, 0.98) 58%, rgba(11, 13, 18, 0.99) 100%)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              boxShadow:
                "0 18px 42px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
              display: "flex",
              flexDirection: "column",
              gap: active ? 7 : 0,
            }}
          >
            {/* Subtle macOS ambient artwork aura wash along the left side */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                background: `radial-gradient(circle at 12% 45%, ${accent.color}${active ? "24" : "12"} 0%, transparent 58%)`,
                pointerEvents: "none",
              }}
            />

            <div
              style={{
                position: "relative",
                zIndex: 1,
                display: "flex",
                alignItems: "center",
                gap: 11,
              }}
            >
              {/* Album Art / YouTube Video Thumbnail or Machined Vinyl Crest */}
              <div
                style={{
                  position: "relative",
                  width: active ? 54 : 44,
                  height: active ? 54 : 44,
                  borderRadius: 13,
                  overflow: "hidden",
                  flexShrink: 0,
                  background:
                    "linear-gradient(145deg, rgba(255,255,255,0.08) 0%, rgba(10,12,18,0.94) 100%)",
                  border: "1px solid rgba(255, 255, 255, 0.16)",
                  boxShadow: "0 8px 18px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255,255,255,0.14)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {showThumb ? (
                  <img
                    src={session!.thumbnail_data_uri!}
                    alt={session!.title || "Media cover"}
                    onError={() => setThumbFailed(true)}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                ) : (
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke={active ? accent.color : "rgba(203, 213, 225, 0.62)"}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="2.6" />
                    <path d="M12 3a9 9 0 0 1 6.36 2.64" opacity="0.55" />
                  </svg>
                )}
              </div>

              {/* Track / Browser Video Info */}
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      fontSize: 9,
                      fontWeight: 700,
                      letterSpacing: "0.09em",
                      color: active ? accent.color : "rgba(186, 198, 214, 0.68)",
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <span
                      style={{
                        width: 5.5,
                        height: 5.5,
                        borderRadius: "50%",
                        backgroundColor: active ? accent.color : "rgba(148, 163, 184, 0.5)",
                        boxShadow: playing ? `0 0 8px ${accent.color}` : "none",
                      }}
                    />
                    {accent.badge}
                  </span>

                  {/* Kinetic 3-bar Rainmeter equalizer when playing */}
                  {playing && (
                    <span
                      aria-hidden="true"
                      style={{
                        display: "inline-flex",
                        alignItems: "flex-end",
                        gap: 2,
                        height: 10,
                        marginLeft: 2,
                      }}
                    >
                      <span
                        className="hz-media-eq-bar"
                        style={{
                          width: 2.2,
                          height: 10,
                          borderRadius: 2,
                          backgroundColor: accent.color,
                        }}
                      />
                      <span
                        className="hz-media-eq-bar hz-media-eq-bar-2"
                        style={{
                          width: 2.2,
                          height: 10,
                          borderRadius: 2,
                          backgroundColor: accent.color,
                        }}
                      />
                      <span
                        className="hz-media-eq-bar hz-media-eq-bar-3"
                        style={{
                          width: 2.2,
                          height: 10,
                          borderRadius: 2,
                          backgroundColor: accent.color,
                        }}
                      />
                    </span>
                  )}
                </div>

                <div
                  data-testid="media-widget-title"
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: active ? "#F8FAFC" : "rgba(226, 232, 240, 0.84)",
                    letterSpacing: "-0.01em",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    lineHeight: 1.22,
                  }}
                >
                  {active ? session!.title || "Playing Media" : "Media Standby"}
                </div>

                <div
                  style={{
                    fontSize: 11,
                    color: "rgba(196, 208, 224, 0.64)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    lineHeight: 1.2,
                  }}
                >
                  {active
                    ? session!.artist || session!.album || `${session!.source_app} · ${session!.status}`
                    : "Play Spotify, YouTube, or any browser video"}
                </div>
              </div>

              {/* Machined Titanium Transport Controls */}
              <div style={{ display: "inline-flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                <button
                  type="button"
                  data-testid="media-prev-btn"
                  aria-label="Previous track"
                  disabled={!active}
                  onClick={() => handleControl("prev")}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    border: "1px solid rgba(255,255,255,0.12)",
                    background: "rgba(255,255,255,0.05)",
                    color: active ? "#E2E8F0" : "rgba(148,163,184,0.34)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: active ? "pointer" : "default",
                  }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                  </svg>
                </button>
                <button
                  type="button"
                  data-testid="media-play-pause-btn"
                  aria-label={playing ? "Pause media" : "Play media"}
                  disabled={!active}
                  onClick={() => handleControl("play_pause")}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: "50%",
                    border: active
                      ? "1px solid rgba(255,255,255,0.42)"
                      : "1px solid rgba(255,255,255,0.12)",
                    background: active
                      ? "linear-gradient(180deg, #F8FAFC 0%, #D6DFE9 100%)"
                      : "rgba(255,255,255,0.06)",
                    color: active ? "#0B0E14" : "rgba(148,163,184,0.38)",
                    boxShadow: active ? "0 4px 14px rgba(0,0,0,0.45)" : "none",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: active ? "pointer" : "default",
                  }}
                >
                  {playing ? (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="5" width="4" height="14" rx="1.2" />
                      <rect x="14" y="5" width="4" height="14" rx="1.2" />
                    </svg>
                  ) : (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5.5v13l11-6.5z" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="media-next-btn"
                  aria-label="Next track"
                  disabled={!active}
                  onClick={() => handleControl("next")}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    border: "1px solid rgba(255,255,255,0.12)",
                    background: "rgba(255,255,255,0.05)",
                    color: active ? "#E2E8F0" : "rgba(148,163,184,0.34)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: active ? "pointer" : "default",
                  }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Rainmeter-Style Sleek Progress Scrubber & Monospace Timestamps */}
            {active && (
              <div
                style={{
                  position: "relative",
                  zIndex: 1,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span
                  data-testid="media-pos-time"
                  style={{
                    fontFamily: "var(--font-futuristic)",
                    fontSize: 9.5,
                    color: "rgba(203, 213, 225, 0.78)",
                    minWidth: displayPos >= 3600 ? 44 : 32,
                  }}
                >
                  {formatMediaTime(displayPos)}
                </span>
                <div
                  style={{
                    flex: 1,
                    height: 3.5,
                    borderRadius: 999,
                    background: "rgba(255, 255, 255, 0.11)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${progressPct}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: `linear-gradient(90deg, ${accent.color}, #F8FAFC)`,
                      boxShadow: `0 0 8px ${accent.color}99`,
                      transition: "width 240ms linear",
                    }}
                  />
                </div>
                <span
                  data-testid="media-dur-time"
                  style={{
                    fontFamily: "var(--font-futuristic)",
                    fontSize: 9.5,
                    color: "rgba(186, 198, 214, 0.62)",
                    minWidth: (session?.duration_secs ?? 0) >= 3600 ? 44 : 32,
                    textAlign: "right",
                  }}
                >
                  {hasDuration ? formatMediaTime(session!.duration_secs) : "LIVE"}
                </span>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
