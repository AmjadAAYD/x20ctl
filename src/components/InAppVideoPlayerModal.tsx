import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import type { NewsDispatchItem } from "../bridge";
import { playCue } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";

interface InAppVideoPlayerModalProps {
  item: NewsDispatchItem;
  onClose: () => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.25, 1.5, 2] as const;

function formatTimecode(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

/**
 * Full Console-Grade In-App Video Player Modal.
 * Plays Cloudflare-hosted video URLs via native HTML5 <video> OR renders a rich 60fps
 * interactive motion showcase canvas (for featured hardware teasers like EasySMX E03 Headphones)
 * with Play/Pause, Scrubbing Timeline, Volume/Mute, Speed (0.5x-2x), Loop, Theater Mode, and Keyboard shortcuts.
 */
export function InAppVideoPlayerModal({ item, onClose }: InAppVideoPlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [playing, setPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(Math.max(10, item.duration_sec || 42));
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [loop, setLoop] = useState(true);
  const [theater, setTheater] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);

  const useNativeVideo = Boolean(item.video_url && !videoFailed);

  useEscapeLayer(true, () => {
    playCue("back");
    onClose();
  });

  // Sync HTML5 video element properties
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !useNativeVideo) return;
    v.volume = muted ? 0 : volume;
    v.playbackRate = speed;
    v.loop = loop;
    if (playing) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [playing, volume, muted, speed, loop, useNativeVideo]);

  // Interactive Canvas motion showcase playback loop when rendering bundled EasySMX showcase
  useEffect(() => {
    if (useNativeVideo) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let lastTs = performance.now();
    let lastDrawMs = 0;
    const MIN_FRAME_MS = 1000 / 300;
    let localTime = currentTime;

    const render = (now: number) => {
      raf = window.requestAnimationFrame(render);
      if (document.hidden || (lastDrawMs > 0 && now - lastDrawMs < MIN_FRAME_MS)) return;
      lastDrawMs = now;
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      if (playing) {
        localTime += dt * speed;
        if (localTime >= duration) {
          if (loop) {
            localTime = 0;
          } else {
            localTime = duration;
            setPlaying(false);
          }
        }
        setCurrentTime(localTime);
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Deep cinematic obsidian backdrop
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, w * 0.65);
      bg.addColorStop(0, "#14274E");
      bg.addColorStop(0.5, "#091124");
      bg.addColorStop(1, "#04070F");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Sweeping studio light beam
      const sweepX = w * (0.2 + 0.6 * ((Math.sin(localTime * 0.65) + 1) * 0.5));
      const beam = ctx.createRadialGradient(sweepX, h * 0.25, 10, sweepX, h * 0.45, w * 0.42);
      beam.addColorStop(0, "rgba(46, 124, 246, 0.34)");
      beam.addColorStop(1, "rgba(46, 124, 246, 0)");
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, w, h);

      // Acoustic concentric spatial rings (reactive to playback time & volume)
      const amp = playing && !muted ? 0.35 + volume * 0.65 : 0.18;
      const cx = w * 0.5;
      const cy = h * 0.46;
      for (let i = 0; i < 5; i++) {
        const phase = ((localTime * 0.75 + i * 0.2) % 1);
        const radius = 64 + phase * 220;
        const alpha = (1 - phase) * 0.32 * amp;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(110, 182, 255, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Stylized sculptural EasySMX E03 Headphones vector render with breathing glow
      ctx.save();
      ctx.translate(cx, cy + Math.sin(localTime * 1.8) * 6);

      // Headband arch
      ctx.beginPath();
      ctx.arc(0, 8, 92, Math.PI * 1.06, Math.PI * 1.94, false);
      ctx.strokeStyle = "#DCE8FF";
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 8, 92, Math.PI * 1.08, Math.PI * 1.92, false);
      ctx.strokeStyle = "#2E7CF6";
      ctx.lineWidth = 4;
      ctx.stroke();

      // Left & Right earcups
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.translate(dir * 86, 26);
        ctx.rotate(dir * -0.1);
        ctx.fillStyle = "#162038";
        ctx.strokeStyle = "#7DB6FF";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-24, -46, 48, 92, 22);
        ctx.fill();
        ctx.stroke();

        // Acoustic LED ring on earcup
        ctx.strokeStyle = `rgba(56, 189, 248, ${(0.55 + 0.45 * Math.sin(localTime * 3 + dir)).toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-14, -30, 28, 60, 14);
        ctx.stroke();
        ctx.restore();
      }

      // Boom mic sweep on left earcup
      ctx.beginPath();
      ctx.moveTo(-78, 56);
      ctx.quadraticCurveTo(-56, 94, -14, 92);
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-10, 92, 6, 0, Math.PI * 2);
      ctx.fillStyle = "#38BDF8";
      ctx.fill();

      ctx.restore();

      // Dynamic chapter subtitle callouts synced to timeline
      const chapterIdx = Math.min(
        Math.max(0, item.highlights.length - 1),
        Math.floor((localTime / Math.max(1, duration)) * Math.max(1, item.highlights.length))
      );
      const chapterText = item.highlights[chapterIdx] || item.subtitle;

      // Audio spectrum equalizer bars along lower stage
      const barCount = 36;
      const barSpan = w * 0.56;
      const barStartX = (w - barSpan) / 2;
      const barStep = barSpan / barCount;
      for (let i = 0; i < barCount; i++) {
        const wave =
          Math.abs(Math.sin(localTime * 4.2 + i * 0.42)) *
          Math.abs(Math.cos(localTime * 2.1 - i * 0.18));
        const bh = 6 + wave * 34 * amp;
        const bx = barStartX + i * barStep;
        ctx.fillStyle = `rgba(96, 165, 250, ${(0.35 + wave * 0.5).toFixed(2)})`;
        ctx.fillRect(bx, h - 98 - bh, Math.max(3, barStep - 4), bh);
      }

      // Lower-third broadcast overlay text
      ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
      ctx.font = "700 22px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(item.title, cx, h - 54);

      ctx.fillStyle = "rgba(186, 212, 248, 0.86)";
      ctx.font = "500 14px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(chapterText, cx, h - 28);
    };

    raf = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(raf);
  }, [useNativeVideo, playing, speed, loop, volume, muted, duration, item]);

  // Keyboard shortcuts (Space, M, F, ArrowLeft, ArrowRight)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        setMuted((m) => !m);
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        setTheater((t) => !t);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekTo(Math.max(0, currentTime - 5));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekTo(Math.min(duration, currentTime + 5));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [currentTime, duration]);

  function seekTo(nextSec: number) {
    const clamped = Math.max(0, Math.min(duration, nextSec));
    setCurrentTime(clamped);
    if (videoRef.current && useNativeVideo) {
      videoRef.current.currentTime = clamped;
    }
  }

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const modal = (
    <div
      data-testid="in-app-video-player-modal"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onClick={() => {
        playCue("back");
        onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 170,
        backgroundColor: "rgba(2, 5, 14, 0.88)",
        backdropFilter: "blur(18px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: theater ? 12 : 28,
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: theater ? "min(1440px, 100%)" : "min(1160px, 100%)",
          maxHeight: "94vh",
          borderRadius: 24,
          background: "linear-gradient(165deg, #0D1426 0%, #050914 100%)",
          border: "1px solid rgba(155, 195, 255, 0.24)",
          boxShadow: "0 32px 96px rgba(0, 0, 0, 0.82)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Top Chrome Bar */}
        <div
          style={{
            height: 56,
            padding: "0 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid rgba(255, 255, 255, 0.09)",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <span
              style={{
                padding: "3px 10px",
                borderRadius: 999,
                background: "rgba(46, 124, 246, 0.24)",
                border: "1px solid rgba(96, 165, 250, 0.4)",
                fontSize: 10.5,
                fontWeight: 700,
                letterSpacing: "0.08em",
                color: "#93C5FD",
              }}
            >
              {item.badge}
            </span>
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 16,
                fontWeight: 700,
                color: "#FFFFFF",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {item.title}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              onClick={() => setShowInfo((s) => !s)}
              className="ps5-chip"
              style={{ height: 30, fontSize: 11.5 }}
            >
              {showInfo ? "Hide Notes" : "Show Notes"}
            </button>
            <button
              type="button"
              data-testid="video-player-theater-btn"
              onClick={() => setTheater((t) => !t)}
              className="ps5-chip"
              style={{ height: 30, fontSize: 11.5 }}
            >
              {theater ? "Standard" : "Theater (F)"}
            </button>
            <button
              type="button"
              data-testid="video-player-close-btn"
              onClick={() => {
                playCue("back");
                onClose();
              }}
              className="ps5-frosted-pill"
              style={{ height: 32, padding: "0 14px", fontSize: 12 }}
            >
              Close
            </button>
          </div>
        </div>

        {/* Video Stage + Optional Notes Rail */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: showInfo && !theater ? "1fr 310px" : "1fr",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            {/* Viewport */}
            <div
              onClick={() => setPlaying((p) => !p)}
              style={{
                position: "relative",
                aspectRatio: "16 / 9",
                width: "100%",
                maxHeight: theater ? "74vh" : "58vh",
                backgroundColor: "#03060E",
                cursor: "pointer",
                overflow: "hidden",
              }}
            >
              {useNativeVideo && item.video_url ? (
                <video
                  ref={videoRef}
                  src={item.video_url}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => {
                    if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
                      setDuration(e.currentTarget.duration);
                    }
                  }}
                  onError={() => setVideoFailed(true)}
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
              ) : (
                <canvas
                  ref={canvasRef}
                  width={960}
                  height={540}
                  style={{ width: "100%", height: "100%", display: "block" }}
                />
              )}

              {!playing && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "grid",
                    placeItems: "center",
                    background: "rgba(3, 6, 15, 0.36)",
                  }}
                >
                  <div
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: "50%",
                      background: "rgba(255, 255, 255, 0.94)",
                      color: "#061024",
                      display: "grid",
                      placeItems: "center",
                      boxShadow: "0 16px 40px rgba(0, 0, 0, 0.55)",
                    }}
                  >
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="7,4 20,12 7,20" />
                    </svg>
                  </div>
                </div>
              )}
            </div>

            {/* Full Transport Controls Bar */}
            <div
              style={{
                padding: "12px 18px 16px",
                background: "rgba(6, 10, 22, 0.95)",
                borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              {/* Seek Scrubber */}
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  data-testid="video-player-timecode"
                  style={{
                    fontSize: 11.5,
                    color: "#CBD8EE",
                    fontVariantNumeric: "tabular-nums",
                    minWidth: 36,
                  }}
                >
                  {formatTimecode(currentTime)}
                </span>
                <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
                  <input
                    type="range"
                    aria-label="Seek timeline"
                    data-testid="video-player-seek"
                    min={0}
                    max={duration}
                    step={0.1}
                    value={currentTime}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    className="ps5-slider"
                    style={{
                      width: "100%",
                      background: `linear-gradient(90deg, #2E7CF6 ${pct}%, rgba(255,255,255,0.18) ${pct}%)`,
                    }}
                  />
                </div>
                <span
                  style={{
                    fontSize: 11.5,
                    color: "rgba(255,255,255,0.56)",
                    fontVariantNumeric: "tabular-nums",
                    minWidth: 36,
                    textAlign: "right",
                  }}
                >
                  {formatTimecode(duration)}
                </span>
              </div>

              {/* Action Row */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    data-testid="video-player-playpause"
                    onClick={() => {
                      playCue("button");
                      setPlaying((p) => !p);
                    }}
                    className="ps5-frosted-pill-primary"
                    style={{ height: 34, padding: "0 16px", fontSize: 12.5 }}
                  >
                    {playing ? "Pause" : "Play"}
                  </button>
                  <button
                    type="button"
                    onClick={() => seekTo(Math.max(0, currentTime - 5))}
                    className="ps5-chip"
                    style={{ height: 32, fontSize: 11.5 }}
                  >
                    -5s
                  </button>
                  <button
                    type="button"
                    onClick={() => seekTo(Math.min(duration, currentTime + 5))}
                    className="ps5-chip"
                    style={{ height: 32, fontSize: 11.5 }}
                  >
                    +5s
                  </button>

                  {/* Volume + Mute */}
                  <button
                    type="button"
                    data-testid="video-player-mute"
                    onClick={() => setMuted((m) => !m)}
                    className="ps5-chip"
                    style={{ height: 32, fontSize: 11.5, marginLeft: 4 }}
                  >
                    {muted || volume === 0 ? "Muted" : `Vol ${Math.round(volume * 100)}%`}
                  </button>
                  <input
                    type="range"
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setVolume(val);
                      if (val > 0 && muted) setMuted(false);
                    }}
                    className="ps5-slider"
                    style={{ width: 84 }}
                  />
                </div>

                {/* Speed & Loop */}
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {SPEED_OPTIONS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      data-testid={`video-speed-${sp}`}
                      onClick={() => setSpeed(sp)}
                      className={speed === sp ? "ps5-chip-active" : "ps5-chip"}
                      style={{ height: 28, padding: "0 9px", fontSize: 11 }}
                    >
                      {sp}x
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid="video-loop-btn"
                    onClick={() => setLoop((l) => !l)}
                    className={loop ? "ps5-chip-active" : "ps5-chip"}
                    style={{ height: 28, padding: "0 10px", fontSize: 11, marginLeft: 4 }}
                  >
                    Loop {loop ? "ON" : "OFF"}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Dispatch Notes & Highlights Drawer */}
          {showInfo && !theater && (
            <aside
              className="scroll-clean"
              style={{
                borderLeft: "1px solid rgba(255, 255, 255, 0.08)",
                padding: "18px 18px 20px",
                background: "rgba(8, 13, 25, 0.78)",
                display: "flex",
                flexDirection: "column",
                gap: 14,
                overflowY: "auto",
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: "0.09em",
                    color: "#93C5FD",
                    textTransform: "uppercase",
                  }}
                >
                  {item.source === "cloudflare" ? "Cloudflare Live Dispatch" : "EasySMX Showcase"} ·{" "}
                  {item.published_at}
                </div>
                <p
                  style={{
                    marginTop: 8,
                    fontSize: 13,
                    color: "rgba(220, 232, 248, 0.84)",
                    lineHeight: 1.55,
                  }}
                >
                  {item.description}
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: "rgba(255,255,255,0.58)",
                    textTransform: "uppercase",
                  }}
                >
                  Key Highlights
                </div>
                {item.highlights.map((hl, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: "9px 11px",
                      borderRadius: 12,
                      background: "rgba(255, 255, 255, 0.05)",
                      border: "1px solid rgba(255, 255, 255, 0.09)",
                      fontSize: 12,
                      color: "#E4EEFC",
                      lineHeight: 1.45,
                    }}
                  >
                    {hl}
                  </div>
                ))}
              </div>

              <div
                style={{
                  marginTop: "auto",
                  paddingTop: 12,
                  borderTop: "1px solid rgba(255,255,255,0.08)",
                  fontSize: 11,
                  color: "rgba(255,255,255,0.52)",
                  lineHeight: 1.5,
                }}
              >
                Shortcuts: Space Play/Pause · Left/Right +/-5s · M Mute · F Theater · Esc Close
              </div>
            </aside>
          )}
        </div>
      </motion.div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
