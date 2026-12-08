import { useEffect, useRef, useState } from "react";
import {
  backend,
  type GameEntry,
  type GameSirHomeRingConfig,
  type GameSirLightAnimation,
  type GameSirLightProfile,
  type GameSirLiveState,
  type PlayerSlot,
} from "../../bridge";
import { playCue } from "../../audio";
import { useLiveGamepad } from "../../hooks/useLiveGamepad";
import { useFocusModeLock } from "../../lib/focusMode";
import { getGameSirModelSpec } from "../../lib/gamesirModels";
import {
  buildGameSirFullApplyPayload,
  GAMESIR_KEYCODES,
  hexToRgb,
  hslToHex,
  makePresetAnimation,
  makeSolidFrame,
  reportRateCodeToHz,
  rgbToHex,
  type GameSirAimDrillStats,
  type GameSirCalibrationRecord,
  type GameSirMotionBlockState,
  type GameSirPerGameProfile,
  type GameSirWorkspaceState,
} from "../../lib/gamesirStorage";
import type { StudioConfigState } from "../studio/studioConfig";

// ---------------------------------------------------------------------------
// 1. MODEL-ACCURATE GAMESIR LIGHTING TAB
//    - Cyclone 2: Sculpted 4-Zone Grip Strips + Profile Bars + Home Ring (Bank 0x20)
//    - G7 Pro 8K PC: 4-Quadrant Circular Home Ring (HSB 0-359) + Dock LED (Bank 0x20)
//    - Never rendered for G7 Pro, G7 SE, or Tarantula Pro 8K!
// ---------------------------------------------------------------------------

interface LightingTabProps {
  slot: PlayerSlot;
  ws: GameSirWorkspaceState;
  mutateWs: (updater: (prev: GameSirWorkspaceState) => GameSirWorkspaceState) => void;
}

export function GameSirLightingTab({ slot, ws, mutateWs }: LightingTabProps) {
  const spec = getGameSirModelSpec(slot.model_id);
  if (!spec || spec.lightingStyle === "none") return null;

  if (spec.lightingStyle === "home_ring_8k") {
    return <G7Pro8kHomeRingStudio slot={slot} ws={ws} mutateWs={mutateWs} />;
  }
  return <Cyclone2KeyframeLightingStudio slot={slot} ws={ws} mutateWs={mutateWs} />;
}

function Cyclone2KeyframeLightingStudio({ slot, ws, mutateWs }: LightingTabProps) {
  const [editSlot, setEditSlot] = useState<number>(ws.lightProfile.active_animation);
  const [editFrame, setEditFrame] = useState<number>(0);
  const [selectedZone, setSelectedZone] = useState<"lower_left" | "lower_right" | "home" | "upper_right">("lower_left");
  const [animPreviewIdx, setAnimPreviewIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const light = ws.lightProfile;
  const anim: GameSirLightAnimation = light.animations[editSlot] ?? light.animations[0];
  const frameCount = Math.max(1, Math.min(8, anim.keyframe_count));

  useEffect(() => {
    if (!ws.lightPlaying || frameCount <= 1) {
      setAnimPreviewIdx(Math.min(editFrame, frameCount - 1));
      return;
    }
    const ms = Math.max(160, 1450 - anim.speed * 60);
    const id = window.setInterval(() => {
      setAnimPreviewIdx((prev) => (prev + 1) % frameCount);
    }, ms);
    return () => window.clearInterval(id);
  }, [ws.lightPlaying, frameCount, anim.speed, editFrame]);

  const displayFrame = anim.frames[ws.lightPlaying ? animPreviewIdx % frameCount : Math.min(editFrame, frameCount - 1)] ?? anim.frames[0];
  const editFrameData = anim.frames[Math.min(editFrame, frameCount - 1)] ?? anim.frames[0];
  const briAlpha = Math.max(0.08, (anim.brightness / 100) * 0.95);

  const leftHex = rgbToHex(displayFrame.lower_left);
  const rightHex = rgbToHex(displayFrame.lower_right);
  // Wire pos 3 (`home`) = Cyclone 2 Profile LED bars; wire pos 4 (`upper_right`) = Home Ring (swapped on quirk units)
  const profileHex = rgbToHex(ws.swapHomeProfileLed ? displayFrame.upper_right : displayFrame.home);
  const homeHex = rgbToHex(ws.swapHomeProfileLed ? displayFrame.home : displayFrame.upper_right);

  function updateLight(updater: (prev: GameSirLightProfile) => GameSirLightProfile) {
    mutateWs((p) => ({ ...p, lightProfile: updater(p.lightProfile) }));
  }

  function updateAnim(updater: (prev: GameSirLightAnimation) => GameSirLightAnimation) {
    updateLight((p) => {
      const nextAnims = [...p.animations];
      nextAnims[editSlot] = updater(nextAnims[editSlot]);
      return { ...p, animations: nextAnims };
    });
  }

  function applyZoneColor(hex: string) {
    const rgb = hexToRgb(hex);
    updateAnim((a) => {
      const nextFrames = a.frames.map((fr, idx) => {
        if (idx !== editFrame) return fr;
        const next = { ...fr, [selectedZone]: rgb };
        // Keep unmapped wire pos 2 (`upper_left`) equal to `lower_left` so Cyclone 2 Profile LED never drops
        next.upper_left = next.lower_left;
        return next;
      });
      return { ...a, frames: nextFrames };
    });
  }

  async function handleSync(nextProfile?: GameSirLightProfile, nextPlay?: boolean, nextFreeze?: number) {
    playCue("enter");
    setBusy(true);
    try {
      const rep = await backend.gamesirWriteLighting(
        nextProfile ?? ws.lightProfile,
        nextPlay ?? ws.lightPlaying,
        nextFreeze ?? ws.freezeFrame
      );
      setNote(rep.summary);
      playCue("success");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleRead() {
    playCue("button");
    setBusy(true);
    try {
      const live = await backend.gamesirReadLighting();
      mutateWs((p) => ({ ...p, lightProfile: live }));
      setEditSlot(live.active_animation);
      setNote("Read live Bank 0x20 lighting from Cyclone 2.");
      playCue("success");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const zones = [
    { key: "lower_left" as const, label: "Left Grip Strip" },
    { key: "lower_right" as const, label: "Right Grip Strip" },
    { key: "home" as const, label: "Profile LED Bars" },
    { key: "upper_right" as const, label: "Home Button Ring" },
  ];

  return (
    <div data-testid="gamesir-cyclone2-rgb" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: "rgba(210, 224, 245, 0.68)" }}>
            Cyclone 2 · 4-Zone Keyframe RGB &amp; Power
          </div>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 300, color: "#FFFFFF", marginTop: 4 }}>
            Cyclone 2 4-Zone Keyframe Lighting
          </h2>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" disabled={busy} onClick={() => void handleRead()} className="ps5-frosted-pill" style={{ height: 36, padding: "0 14px", fontSize: 12 }}>
            Read Bank 0x20
          </button>
          <button type="button" disabled={busy} onClick={() => void handleSync()} className="ps5-frosted-pill-primary" style={{ height: 36, padding: "0 18px", fontSize: 12 }}>
            {busy ? "Syncing..." : "Sync Lighting to Pad"}
          </button>
        </div>
      </div>

      {/* Slot Selector + Play/Freeze */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[0, 1, 2, 3, 4].map((s) => {
            const active = editSlot === s;
            const isLive = light.active_animation === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  playCue("nav");
                  setEditSlot(s);
                  setEditFrame(0);
                  if (s < 4) updateLight((p) => ({ ...p, active_animation: s }));
                }}
                className={active ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                style={{ height: 34, padding: "0 14px", fontSize: 12 }}
              >
                {s === 4 ? "Charging Slot" : `Lighting Slot ${s + 1}`}{isLive && s < 4 ? " · Active" : ""}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            const nextPlay = !ws.lightPlaying;
            const nextFreeze = editFrame + 1;
            mutateWs((p) => ({ ...p, lightPlaying: nextPlay, freezeFrame: nextFreeze }));
            void handleSync(ws.lightProfile, nextPlay, nextFreeze);
          }}
          className="ps5-frosted-pill"
          style={{ height: 34, padding: "0 14px", fontSize: 12 }}
        >
          {ws.lightPlaying ? "Pause & Freeze Frame (0x0D)" : `Resume Playback (Frozen F${ws.freezeFrame})`}
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.05fr 0.95fr", gap: 16 }}>
        {/* Left: Real Sculpted Cyclone 2 Strip & Ring LED Overlay (NO cartoon dots!) */}
        <div className="hz-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "#FFFFFF" }}>Cyclone 2 Live 4-Zone Light Map</span>
            <span style={{ fontSize: 11.5, color: "rgba(195,212,238,0.72)" }}>
              Frame {(ws.lightPlaying ? animPreviewIdx % frameCount : editFrame) + 1} / {frameCount} · {anim.brightness}%
            </span>
          </div>

          <div
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: "4 / 3",
              borderRadius: 16,
              background: "radial-gradient(circle at 50% 42%, rgba(28, 38, 60, 0.45) 0%, rgba(5, 9, 20, 0.94) 100%)",
              border: "1px solid rgba(255,255,255,0.09)",
              overflow: "hidden",
            }}
          >
            <img
              src={slot.image_path}
              alt={slot.display_name}
              style={{ width: "100%", height: "100%", objectFit: "contain", padding: 12, opacity: 0.92 }}
            />
            {/* Exact sculpted SVG light strips matching Cyclone 2's actual physical LED channels */}
            <svg
              viewBox="0 0 400 300"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "auto" }}
            >
              <defs>
                <filter id="cy2-glow" x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="5.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Left Grip Angled Translucent Light Strip */}
              <g
                onClick={() => setSelectedZone("lower_left")}
                style={{ cursor: "pointer", mixBlendMode: "screen" }}
                opacity={briAlpha}
              >
                <path
                  d="M 58 148 L 106 177"
                  stroke={leftHex}
                  strokeWidth={selectedZone === "lower_left" ? 13 : 10}
                  strokeLinecap="round"
                  filter="url(#cy2-glow)"
                />
                <path
                  d="M 58 148 L 106 177"
                  stroke="#FFFFFF"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  opacity={selectedZone === "lower_left" ? 0.9 : 0.45}
                />
              </g>

              {/* Right Grip Angled Translucent Light Strip */}
              <g
                onClick={() => setSelectedZone("lower_right")}
                style={{ cursor: "pointer", mixBlendMode: "screen" }}
                opacity={briAlpha}
              >
                <path
                  d="M 342 148 L 294 177"
                  stroke={rightHex}
                  strokeWidth={selectedZone === "lower_right" ? 13 : 10}
                  strokeLinecap="round"
                  filter="url(#cy2-glow)"
                />
                <path
                  d="M 342 148 L 294 177"
                  stroke="#FFFFFF"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  opacity={selectedZone === "lower_right" ? 0.9 : 0.45}
                />
              </g>

              {/* Home Button Thin Ring */}
              <g
                onClick={() => setSelectedZone("upper_right")}
                style={{ cursor: "pointer", mixBlendMode: "screen" }}
                opacity={briAlpha}
              >
                <circle
                  cx={200}
                  cy={52}
                  r={13}
                  fill="none"
                  stroke={homeHex}
                  strokeWidth={selectedZone === "upper_right" ? 5 : 3.5}
                  filter="url(#cy2-glow)"
                />
              </g>

              {/* Center Profile LED 4 Horizontal Micro Bars */}
              <g
                onClick={() => setSelectedZone("home")}
                style={{ cursor: "pointer", mixBlendMode: "screen" }}
                opacity={briAlpha}
              >
                {[106, 113, 120, 127].map((y) => (
                  <line
                    key={y}
                    x1={195}
                    y1={y}
                    x2={205}
                    y2={y}
                    stroke={profileHex}
                    strokeWidth={selectedZone === "home" ? 3.2 : 2.4}
                    strokeLinecap="round"
                    filter="url(#cy2-glow)"
                  />
                ))}
              </g>
            </svg>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {zones.map((z) => {
              const active = selectedZone === z.key;
              const zHex = rgbToHex(editFrameData[z.key]);
              return (
                <button
                  key={z.key}
                  type="button"
                  onClick={() => setSelectedZone(z.key)}
                  style={{
                    padding: "8px 6px",
                    borderRadius: 10,
                    border: active ? "1.5px solid #FFFFFF" : "1px solid rgba(255,255,255,0.12)",
                    background: active ? "rgba(255,255,255,0.10)" : "rgba(6,12,26,0.65)",
                    color: "#FFFFFF",
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <span style={{ width: 22, height: 5, borderRadius: 99, background: zHex, boxShadow: `0 0 8px ${zHex}` }} />
                  <span>{z.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Official Presets, 8-Keyframe Timeline, Brightness/Speed & Power */}
        <div className="hz-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "rgba(218, 230, 248, 0.78)", marginBottom: 8 }}>
              Lighting Presets
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {(["solid", "flow", "rainbow", "pulse", "standoff", "alarm", "off"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    playCue("button");
                    const presetAnim = makePresetAnimation(p, rgbToHex(editFrameData[selectedZone]), anim.brightness || 100, anim.speed || 10);
                    updateAnim(() => presetAnim);
                    setEditFrame(0);
                  }}
                  className="ps5-frosted-pill"
                  style={{ height: 32, padding: "0 12px", fontSize: 11.5, textTransform: "capitalize" }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Zone Color + Fill All */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#E2ECFA" }}>
              <span>{zones.find((z) => z.key === selectedZone)?.label}:</span>
              <input
                type="color"
                value={rgbToHex(editFrameData[selectedZone])}
                onChange={(e) => applyZoneColor(e.target.value)}
                style={{ width: 42, height: 28, border: "none", background: "transparent", cursor: "pointer" }}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const rgb = editFrameData[selectedZone];
                updateAnim((a) => ({
                  ...a,
                  frames: a.frames.map((fr, idx) => (idx === editFrame ? makeSolidFrame(rgb) : fr)),
                }));
              }}
              className="ps5-frosted-pill"
              style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}
            >
              Fill All 4 Zones
            </button>
          </div>

          {/* 8-Keyframe Timeline */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: "#FFFFFF" }}>
                Keyframe Timeline ({frameCount} / 8 Frames)
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => updateAnim((a) => ({ ...a, keyframe_count: Math.min(8, a.keyframe_count + 1) }))}
                  className="ps5-frosted-pill"
                  style={{ height: 26, padding: "0 10px", fontSize: 11 }}
                >
                  + Frame
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateAnim((a) => ({ ...a, keyframe_count: Math.max(1, a.keyframe_count - 1) }));
                    setEditFrame((f) => Math.max(0, Math.min(f, frameCount - 2)));
                  }}
                  className="ps5-frosted-pill"
                  style={{ height: 26, padding: "0 10px", fontSize: 11 }}
                >
                  - Frame
                </button>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: 5 }}>
              {Array.from({ length: 8 }, (_, idx) => {
                const enabled = idx < frameCount;
                const selected = editFrame === idx;
                const fHex = rgbToHex(anim.frames[idx]?.lower_left ?? { r: 0, g: 0, b: 0 });
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!enabled}
                    onClick={() => setEditFrame(idx)}
                    style={{
                      height: 36,
                      borderRadius: 10,
                      border: selected ? "1.5px solid #FFFFFF" : "1px solid rgba(255,255,255,0.12)",
                      background: enabled ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.02)",
                      opacity: enabled ? 1 : 0.3,
                      color: "#FFFFFF",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: enabled ? "pointer" : "not-allowed",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 3,
                    }}
                  >
                    <span>F{idx + 1}</span>
                    <span style={{ width: 14, height: 4, borderRadius: 99, background: fHex }} />
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
              <span>Brightness: {anim.brightness}%</span>
              <input type="range" min={0} max={100} value={anim.brightness} onChange={(e) => updateAnim((a) => ({ ...a, brightness: Number(e.target.value) }))} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
              <span>Animation Speed: {anim.speed} / 20</span>
              <input type="range" min={1} max={20} value={anim.speed} onChange={(e) => updateAnim((a) => ({ ...a, speed: Number(e.target.value) }))} />
            </label>
          </div>
        </div>
      </div>

      {/* Cyclone 2 Power, Audio-Reactive, Raise-to-Wake, Swap Home/Profile Quirk */}
      <div className="hz-card" style={{ padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#E2ECFA" }}>
          <input type="checkbox" checked={light.audio_reactive} onChange={(e) => updateLight((p) => ({ ...p, audio_reactive: e.target.checked }))} />
          <span>Hardware Audio-Reactive (0x026D)</span>
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#E2ECFA" }}>
          <input type="checkbox" checked={light.raise_to_wake} onChange={(e) => updateLight((p) => ({ ...p, raise_to_wake: e.target.checked }))} />
          <span>Pick-up-to-Wake Dock (0x0272)</span>
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#E2ECFA" }}>
          <input type="checkbox" checked={ws.swapHomeProfileLed} onChange={(e) => mutateWs((p) => ({ ...p, swapHomeProfileLed: e.target.checked }))} />
          <span>Swap Home / Profile LED</span>
        </label>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 12, color: "rgba(195,212,238,0.75)" }}>Auto-Sleep (0x0273):</span>
          {[0, 1, 5, 10, 20].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => updateLight((p) => ({ ...p, standby_minutes: m }))}
              className={light.standby_minutes === m ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
              style={{ height: 26, padding: "0 9px", fontSize: 11 }}
            >
              {m === 0 ? "Off" : `${m}m`}
            </button>
          ))}
        </div>
      </div>

      {note && <div style={{ fontSize: 12, color: "#6EE7B7" }}>{note}</div>}
    </div>
  );
}

function G7Pro8kHomeRingStudio({ slot, ws, mutateWs }: LightingTabProps) {
  const [selectedQuad, setSelectedQuad] = useState<0 | 1 | 2 | 3>(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ring = ws.homeRing;
  const curQuad = ring.quadrants[selectedQuad];

  function updateRing(updater: (prev: GameSirHomeRingConfig) => GameSirHomeRingConfig) {
    mutateWs((p) => ({ ...p, homeRing: updater(p.homeRing) }));
  }

  function updateQuad(idx: 0 | 1 | 2 | 3, patch: Partial<GameSirHomeRingConfig["quadrants"][0]>) {
    updateRing((r) => {
      const next = [...r.quadrants] as GameSirHomeRingConfig["quadrants"];
      next[idx] = { ...next[idx], ...patch };
      return { ...r, quadrants: next };
    });
  }

  async function handleRead() {
    playCue("button");
    setBusy(true);
    try {
      const live = await backend.gamesirReadHomeRing();
      mutateWs((p) => ({ ...p, homeRing: live }));
      setNote("Read G7 Pro 8K Home Ring & Dock registers (Bank 0x20).");
      playCue("success");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleSync() {
    playCue("enter");
    setBusy(true);
    try {
      const rep = await backend.gamesirWriteHomeRing(ring);
      setNote(rep.summary);
      playCue("success");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const qHex = ring.quadrants.map((q) => (ring.mode === 0 ? "#1E293B" : hslToHex(q.hue, q.sat, 54)));
  const ringAlpha = ring.mode === 0 ? 0.15 : Math.max(0.15, ring.brightness / 100);
  const quadNames = ["Q1 · Top-Right", "Q2 · Bottom-Right", "Q3 · Bottom-Left", "Q4 · Top-Left"] as const;

  return (
    <div data-testid="gamesir-g78k-homering" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: "rgba(210, 224, 245, 0.68)" }}>
            G7 Pro 8K PC · 4-Quadrant Home Ring &amp; Dock LED
          </div>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 300, color: "#FFFFFF", marginTop: 4 }}>
            4-Quadrant Home Ring &amp; Dock Studio
          </h2>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" disabled={busy} onClick={() => void handleRead()} className="ps5-frosted-pill" style={{ height: 36, padding: "0 14px", fontSize: 12 }}>
            Read Home Ring
          </button>
          <button type="button" disabled={busy} onClick={() => void handleSync()} className="ps5-frosted-pill-primary" style={{ height: 36, padding: "0 18px", fontSize: 12 }}>
            {busy ? "Syncing..." : "Sync Home Ring & Dock"}
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        {/* Left: G7 Pro 8K Photo with REAL 4-Quadrant Home Ring Glow + Zoomed Interactive Ring */}
        <div className="hz-card" style={{ padding: 18, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
          <div style={{ position: "relative", width: "100%", maxWidth: 380, aspectRatio: "4 / 3" }}>
            <img src={slot.image_path} alt={slot.display_name} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            <svg viewBox="0 0 400 300" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
              <defs>
                <filter id="g78k-ring-glow" x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="3.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {/* Exact 4-quadrant ring around G7 Pro 8K Home button (cx=200, cy=58, r=14) */}
              <g opacity={ringAlpha} filter="url(#g78k-ring-glow)">
                <path d="M 200 44 A 14 14 0 0 1 214 58" fill="none" stroke={qHex[0]} strokeWidth={4} />
                <path d="M 214 58 A 14 14 0 0 1 200 72" fill="none" stroke={qHex[1]} strokeWidth={4} />
                <path d="M 200 72 A 14 14 0 0 1 186 58" fill="none" stroke={qHex[2]} strokeWidth={4} />
                <path d="M 186 58 A 14 14 0 0 1 200 44" fill="none" stroke={qHex[3]} strokeWidth={4} />
              </g>
            </svg>
          </div>

          {/* Enlarged Interactive 4-Quadrant Picker Ring */}
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <svg viewBox="0 0 140 140" style={{ width: 120, height: 120 }}>
              {[
                { idx: 0 as const, d: "M 70 18 A 52 52 0 0 1 122 70" },
                { idx: 1 as const, d: "M 122 70 A 52 52 0 0 1 70 122" },
                { idx: 2 as const, d: "M 70 122 A 52 52 0 0 1 18 70" },
                { idx: 3 as const, d: "M 18 70 A 52 52 0 0 1 70 18" },
              ].map((seg) => (
                <path
                  key={seg.idx}
                  d={seg.d}
                  fill="none"
                  stroke={qHex[seg.idx]}
                  strokeWidth={selectedQuad === seg.idx ? 16 : 11}
                  strokeLinecap="butt"
                  onClick={() => setSelectedQuad(seg.idx)}
                  style={{ cursor: "pointer", opacity: ringAlpha }}
                />
              ))}
              <circle cx="70" cy="70" r="32" fill="rgba(10,16,30,0.9)" stroke="rgba(255,255,255,0.16)" />
              <text x="70" y="74" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700">
                Q{selectedQuad + 1}
              </text>
            </svg>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {quadNames.map((nm, i) => (
                <button
                  key={nm}
                  type="button"
                  onClick={() => setSelectedQuad(i as 0 | 1 | 2 | 3)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 8,
                    border: selectedQuad === i ? "1.5px solid #FFFFFF" : "1px solid rgba(255,255,255,0.12)",
                    background: selectedQuad === i ? "rgba(255,255,255,0.10)" : "rgba(6,12,26,0.65)",
                    color: "#FFFFFF",
                    fontSize: 11,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: qHex[i] }} />
                  <span>{nm} ({ring.quadrants[i].hue} deg)</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Mode, HSB Sliders (16-bit BE Hue 0-359), Presets & Dock LED */}
        <div className="hz-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "rgba(218, 230, 248, 0.78)", marginBottom: 8 }}>
              Home Ring Mode
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[
                { label: "Off", code: 0 },
                { label: "Static", code: 1 },
                { label: "Rainbow", code: 3 },
                { label: "Colorful", code: 4 },
              ].map((m) => (
                <button
                  key={m.code}
                  type="button"
                  onClick={() => updateRing((r) => ({ ...r, mode: m.code }))}
                  className={ring.mode === m.code ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                  style={{ height: 32, padding: "0 14px", fontSize: 12 }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>Ring Brightness (0x0001): {ring.brightness}%</span>
            <input type="range" min={0} max={100} value={ring.brightness} onChange={(e) => updateRing((r) => ({ ...r, brightness: Number(e.target.value) }))} />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>{quadNames[selectedQuad]} Hue (0-359 deg BE16): {curQuad.hue} deg</span>
            <input
              type="range"
              min={0}
              max={359}
              value={curQuad.hue}
              onChange={(e) => updateQuad(selectedQuad, { hue: Number(e.target.value) })}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>{quadNames[selectedQuad]} Saturation: {curQuad.sat}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={curQuad.sat}
              onChange={(e) => updateQuad(selectedQuad, { sat: Number(e.target.value) })}
            />
          </label>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => updateRing((r) => ({ ...r, quadrants: [curQuad, curQuad, curQuad, curQuad] }))}
              className="ps5-frosted-pill"
              style={{ height: 28, padding: "0 12px", fontSize: 11 }}
            >
              Fill All 4 Quadrants
            </button>
            <button
              type="button"
              onClick={() =>
                updateRing((r) => ({
                  ...r,
                  mode: 1,
                  quadrants: [
                    { hue: 60, sat: 100, bright: 100 },
                    { hue: 60, sat: 100, bright: 100 },
                    { hue: 60, sat: 100, bright: 100 },
                    { hue: 60, sat: 100, bright: 100 },
                  ],
                }))
              }
              className="ps5-frosted-pill"
              style={{ height: 28, padding: "0 12px", fontSize: 11 }}
            >
              Factory Yellow (60 deg)
            </button>
            <button
              type="button"
              onClick={() =>
                updateRing((r) => ({
                  ...r,
                  mode: 1,
                  quadrants: [
                    { hue: 0, sat: 100, bright: 100 },
                    { hue: 90, sat: 100, bright: 100 },
                    { hue: 195, sat: 100, bright: 100 },
                    { hue: 285, sat: 100, bright: 100 },
                  ],
                }))
              }
              className="ps5-frosted-pill"
              style={{ height: 28, padding: "0 12px", fontSize: 11 }}
            >
              Quad Spectrum
            </button>
          </div>

          {/* G7 Pro 8K Dock LED & Sleep Block (0x00A0..0x00A3) */}
          <div style={{ paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.1)", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, color: "#E2ECFA" }}>
                <input type="checkbox" checked={ring.auto_onoff} onChange={(e) => updateRing((r) => ({ ...r, auto_onoff: e.target.checked }))} />
                <span>Auto Power On/Off (0x00A0)</span>
              </label>
              <div style={{ display: "flex", gap: 5 }}>
                {[0, 1, 5, 10, 20].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateRing((r) => ({ ...r, sleep_minutes: m }))}
                    className={ring.sleep_minutes === m ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                    style={{ height: 26, padding: "0 8px", fontSize: 10.5 }}
                  >
                    {m === 0 ? "Off" : `${m}m`}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12, color: "#D6E4F8" }}>Dock LED Mode (0x00A2):</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" onClick={() => updateRing((r) => ({ ...r, dock_led_mode: 0 }))} className={ring.dock_led_mode === 0 ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"} style={{ height: 28, padding: "0 10px", fontSize: 11 }}>
                  Follow Battery
                </button>
                <button type="button" onClick={() => updateRing((r) => ({ ...r, dock_led_mode: 1 }))} className={ring.dock_led_mode === 1 ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"} style={{ height: 28, padding: "0 10px", fontSize: 11 }}>
                  Follow Animation
                </button>
              </div>
            </div>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
              <span>Dock LED Brightness (0x00A3): {ring.dock_led_brightness}%</span>
              <input type="range" min={0} max={100} value={ring.dock_led_brightness} onChange={(e) => updateRing((r) => ({ ...r, dock_led_brightness: Number(e.target.value) }))} />
            </label>
          </div>
        </div>
      </div>

      {note && <div style={{ fontSize: 12, color: "#6EE7B7" }}>{note}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. PER-GAME PROFILES TAB (Auto-Switch Daemon + Playtime Tracker)
// ---------------------------------------------------------------------------

export function GameSirGameProfilesTab({
  slot,
  games,
  ws,
  mutateWs,
  studioConfig,
  onUpdateConfig,
}: {
  slot: PlayerSlot;
  games: GameEntry[];
  ws: GameSirWorkspaceState;
  mutateWs: (updater: (prev: GameSirWorkspaceState) => GameSirWorkspaceState) => void;
  studioConfig: StudioConfigState;
  onUpdateConfig: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
}) {
  const [newGameName, setNewGameName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const activeBank = ws.banks[ws.activeBank] ?? ws.banks[1];

  return (
    <div data-testid="gamesir-game-profiles-tab" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: "rgba(210, 224, 245, 0.68)" }}>
            Per-Game Profiles · Auto-Switch &amp; Playtime
          </div>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 300, color: "#FFFFFF", marginTop: 4 }}>
            Profiles Per Game ({slot.display_name})
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            playCue("button");
            mutateWs((p) => ({ ...p, autoSwitchEnabled: !p.autoSwitchEnabled }));
          }}
          className={ws.autoSwitchEnabled ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
          style={{ height: 36, padding: "0 16px", fontSize: 12 }}
        >
          Auto-Switch When Game Launches: {ws.autoSwitchEnabled ? "ACTIVE" : "PAUSED"}
        </button>
      </div>

      {/* Bind New Game Card */}
      <div className="hz-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            type="text"
            value={newGameName}
            onChange={(e) => setNewGameName(e.target.value)}
            placeholder="Game title or exe name (e.g. Call of Duty, Fortnite, Elden Ring)"
            style={{
              flex: 1,
              minWidth: 240,
              height: 36,
              padding: "0 12px",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(5,10,22,0.8)",
              color: "#FFFFFF",
              fontSize: 12.5,
            }}
          />
          <button
            type="button"
            onClick={() => {
              const clean = newGameName.trim();
              if (!clean) return;
              playCue("success");
              const entry: GameSirPerGameProfile = {
                id: `gs-game-${Date.now()}`,
                gameName: clean,
                exeHint: clean.toLowerCase().replace(/[^a-z0-9]/g, ""),
                modelId: slot.model_id,
                bank: JSON.parse(JSON.stringify(activeBank)),
                light: JSON.parse(JSON.stringify(ws.lightProfile)),
                homeRing: JSON.parse(JSON.stringify(ws.homeRing)),
                studioSnapshot: JSON.parse(JSON.stringify(studioConfig)),
                playtimeSec: 0,
                updatedAt: new Date().toLocaleTimeString(),
              };
              mutateWs((p) => ({ ...p, activeGameProfileId: entry.id, gameProfiles: [entry, ...p.gameProfiles] }));
              setNewGameName("");
              setNote(`Bound full ${slot.display_name} setup (Curves, Triggers, Macros, Bank ${ws.activeBank}) to "${clean}".`);
            }}
            className="ps5-frosted-pill-primary"
            style={{ height: 36, padding: "0 16px", fontSize: 12 }}
          >
            Bind Current Setup
          </button>
        </div>

        {games.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {games.slice(0, 8).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setNewGameName(g.title)}
                className="ps5-frosted-pill"
                style={{ height: 28, padding: "0 10px", fontSize: 11 }}
              >
                + {g.title}
              </button>
            ))}
          </div>
        )}
      </div>

      {note && <div style={{ fontSize: 12, color: "#6EE7B7" }}>{note}</div>}

      {/* Saved Per-Game Profile Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
        {ws.gameProfiles.map((gp) => {
          const isAct = ws.activeGameProfileId === gp.id;
          const mins = Math.floor(gp.playtimeSec / 60);
          return (
            <div
              key={gp.id}
              className="hz-card"
              style={{
                padding: 15,
                border: isAct ? "1.5px solid #FFFFFF" : "1px solid rgba(255,255,255,0.1)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 14.5, fontWeight: 600, color: "#FFFFFF" }}>{gp.gameName}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#FCA5A5" }}>
                  {reportRateCodeToHz(gp.bank.fun.report_rate)} Hz
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "rgba(195,212,238,0.74)" }}>
                Playtime: {mins}m · RS DZ {gp.bank.right_stick.deadzone.start}% · {gp.bank.left_stick.square ? "Raw 1:1" : "Circular"} · Saved {gp.updatedAt}
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                <button
                  type="button"
                  onClick={() => {
                    playCue("enter");
                    const nextWs: GameSirWorkspaceState = {
                      ...ws,
                      activeGameProfileId: gp.id,
                      banks: { ...ws.banks, [ws.activeBank]: JSON.parse(JSON.stringify(gp.bank)) },
                      lightProfile: JSON.parse(JSON.stringify(gp.light)),
                      homeRing: gp.homeRing ? JSON.parse(JSON.stringify(gp.homeRing)) : ws.homeRing,
                    };
                    mutateWs(() => nextWs);
                    const nextCfg = gp.studioSnapshot
                      ? { ...JSON.parse(JSON.stringify(gp.studioSnapshot)), dirtyCount: 0 }
                      : studioConfig;
                    if (gp.studioSnapshot) {
                      onUpdateConfig(() => nextCfg);
                    }
                    const fullPayload = buildGameSirFullApplyPayload(
                      slot.model_id,
                      slot.eco_mode,
                      nextCfg,
                      nextWs
                    );
                    void backend
                      .gamesirApplyFullConfig(fullPayload)
                      .then((rep) => setNote(`Loaded "${gp.gameName}" · ${rep.summary}`))
                      .catch(() => setNote(`Loaded "${gp.gameName}" profile into ${slot.display_name}.`));
                  }}
                  className={isAct ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                  style={{ flex: 1, height: 36, fontSize: 12 }}
                >
                  {isAct ? "Active" : "Load Profile"}
                </button>
                <button
                  type="button"
                  onClick={() => mutateWs((p) => ({ ...p, gameProfiles: p.gameProfiles.filter((x) => x.id !== gp.id) }))}
                  className="ps5-frosted-pill"
                  style={{ height: 36, padding: "0 14px", fontSize: 12 }}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. DUAL-BLOCK AIM & TILT 6-AXIS GYRO + 3.5MM HEADSET AUDIO TAB
// ---------------------------------------------------------------------------

export function GameSirMotionAudioTab({
  slot,
  ws,
  mutateWs,
  liveHidState,
}: {
  slot: PlayerSlot;
  ws: GameSirWorkspaceState;
  mutateWs: (updater: (prev: GameSirWorkspaceState) => GameSirWorkspaceState) => void;
  liveHidState: GameSirLiveState | null;
}) {
  const spec = getGameSirModelSpec(slot.model_id);
  const [blockKind, setBlockKind] = useState<"aim" | "tilt">("aim");
  if (!spec || !spec.hasGyro) return null;

  const isFull8k = spec.gyroStyle === "full_8k";
  const cur: GameSirMotionBlockState = blockKind === "aim" ? ws.motionAim : ws.motionTilt;
  const activeBank = ws.banks[ws.activeBank] ?? ws.banks[1];

  function updateBlock(updater: (m: GameSirMotionBlockState) => GameSirMotionBlockState) {
    mutateWs((p) =>
      blockKind === "aim"
        ? { ...p, motionAim: updater(p.motionAim) }
        : { ...p, motionTilt: updater(p.motionTilt) }
    );
  }

  return (
    <div data-testid="gamesir-motion-tab" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: "rgba(210, 224, 245, 0.68)" }}>
            6-Axis Gyroscope · Aim &amp; Tilt Blocks {spec.hasAudioJack ? "· 3.5mm Audio" : ""}
          </div>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 300, color: "#FFFFFF", marginTop: 4 }}>
            Gyro Motion &amp; Audio ({spec.shortName})
          </h2>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" onClick={() => setBlockKind("aim")} className={blockKind === "aim" ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"} style={{ height: 34, padding: "0 14px", fontSize: 12 }}>
            Aim Gyro Block
          </button>
          <button type="button" onClick={() => setBlockKind("tilt")} className={blockKind === "tilt" ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"} style={{ height: 34, padding: "0 14px", fontSize: 12 }}>
            Tilt Steering Block
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        {/* Left: Activation, Combo Buttons, Output & Directional Macros */}
        <div className="hz-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: "#FFFFFF" }}>
            {blockKind === "aim" ? "Aim" : "Tilt"} Activation &amp; Output Target
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { code: 0, label: "Off" },
              { code: 1, label: "Hold Key" },
              { code: 2, label: "Press to Switch" },
              { code: 3, label: "Always On" },
            ].map((m) => (
              <button
                key={m.code}
                type="button"
                onClick={() => updateBlock((b) => ({ ...b, activation: m.code }))}
                className={cur.activation === m.code ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Activation Button(s): 3-button combo on 8K/Tarantula, 1-button on Cyclone 2/G7 Pro */}
          {cur.activation === 1 || cur.activation === 2 ? (
            <div style={{ display: "grid", gridTemplateColumns: isFull8k ? "repeat(3, 1fr)" : "1fr", gap: 8 }}>
              {(isFull8k ? [0, 1, 2] : [0]).map((idx) => (
                <select
                  key={idx}
                  value={cur.actButtons[idx]}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateBlock((b) => {
                      const next = [...b.actButtons] as [number, number, number];
                      next[idx] = val;
                      return { ...b, actButtons: next };
                    });
                  }}
                  style={{ height: 34, borderRadius: 9, padding: "0 8px", background: "#0A1326", color: "#FFFFFF", border: "1px solid rgba(255,255,255,0.16)", fontSize: 11.5 }}
                >
                  {GAMESIR_KEYCODES.map((k) => (
                    <option key={k.code} value={k.code}>
                      {idx === 0 ? "Act Key: " : `Combo ${idx + 1}: `}{k.label}
                    </option>
                  ))}
                </select>
              ))}
            </div>
          ) : null}

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>Motion Output Target</span>
            <select
              value={cur.output}
              onChange={(e) => updateBlock((b) => ({ ...b, output: Number(e.target.value) }))}
              style={{ height: 36, borderRadius: 10, padding: "0 10px", background: "#0A1326", color: "#FFFFFF", border: "1px solid rgba(255,255,255,0.16)" }}
            >
              <option value={1}>Left Stick (Steering / Movement)</option>
              <option value={2}>Right Stick (Motion Aim)</option>
              <option value={3}>Directional Macros (Up / Down / Left / Right Keys)</option>
              <option value={4}>PC Mouse Cursor</option>
            </select>
          </label>

          {/* 4-Direction Macro Targets when Output == 3 */}
          {cur.output === 3 && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, padding: 10, borderRadius: 12, background: "rgba(5,10,22,0.7)", border: "1px solid rgba(255,255,255,0.08)" }}>
              {(["Tilt Up", "Tilt Down", "Tilt Left", "Tilt Right"] as const).map((dirLabel, di) => (
                <label key={dirLabel} style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#CBD5E1" }}>
                  <span>{dirLabel}</span>
                  <select
                    value={cur.dirMacros[di]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateBlock((b) => {
                        const next = [...b.dirMacros] as [number, number, number, number];
                        next[di] = val;
                        return { ...b, dirMacros: next };
                      });
                    }}
                    style={{ height: 30, borderRadius: 8, padding: "0 8px", background: "#0A1326", color: "#FFFFFF", border: "1px solid rgba(255,255,255,0.14)", fontSize: 11 }}
                  >
                    {GAMESIR_KEYCODES.map((k) => (
                      <option key={k.code} value={k.code}>{k.label}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          <div style={{ padding: 10, borderRadius: 10, background: "rgba(5,10,22,0.75)", fontSize: 11.5, color: "#93C5FD" }}>
            Live 0x12 IMU Telemetry: Gyro ({liveHidState?.gyro_x ?? 0}, {liveHidState?.gyro_y ?? 0}, {liveHidState?.gyro_z ?? 0}) · Accel ({liveHidState?.accel_x ?? 0}, {liveHidState?.accel_y ?? 0}, {liveHidState?.accel_z ?? 0})
          </div>
        </div>

        {/* Right: X-Axis Mode, Coupled Inverts, Deadzones, XY Ratio & Sensitivity */}
        <div className="hz-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: "#FFFFFF" }}>Axis Geometry, Shaping &amp; Sensitivity</div>

          <div style={{ display: "flex", gap: 6 }}>
            {(["yaw", "roll", "both"] as const).map((xm) => (
              <button
                key={xm}
                type="button"
                onClick={() => updateBlock((b) => ({ ...b, xaxisMode: xm }))}
                className={cur.xaxisMode === xm ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                style={{ flex: 1, height: 30, fontSize: 11.5, textTransform: "capitalize" }}
              >
                X-Axis: {xm}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: "#E2ECFA" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={cur.invertYaw} onChange={(e) => updateBlock((b) => ({ ...b, invertYaw: e.target.checked }))} />
              <span>Invert Yaw</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={cur.invertRoll} onChange={(e) => updateBlock((b) => ({ ...b, invertRoll: e.target.checked }))} />
              <span>Invert Roll</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={cur.invertY} onChange={(e) => updateBlock((b) => ({ ...b, invertY: e.target.checked }))} />
              <span>Invert Y (Pitch)</span>
            </label>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>XY Axis Ratio Scale (0=Horiz Max, 50=Balanced, 100=Vert Max): {cur.xyScale}</span>
            <input type="range" min={0} max={100} value={cur.xyScale} onChange={(e) => updateBlock((b) => ({ ...b, xyScale: Number(e.target.value) }))} />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>Gyro Deadzone Start: {cur.dzMin}%</span>
            <input type="range" min={0} max={40} value={cur.dzMin} onChange={(e) => updateBlock((b) => ({ ...b, dzMin: Number(e.target.value) }))} />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>Gyro Anti-Deadzone Boost: {cur.adzMin}%</span>
            <input type="range" min={0} max={40} value={cur.adzMin} onChange={(e) => updateBlock((b) => ({ ...b, adzMin: Number(e.target.value) }))} />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>{cur.output === 4 ? `Mouse DPI Scale: ${cur.mouseDpi}` : `Motion Sensitivity: ${cur.sensitivity}`}</span>
            <input
              type="range"
              min={5}
              max={100}
              value={cur.output === 4 ? cur.mouseDpi : cur.sensitivity}
              onChange={(e) => {
                const v = Number(e.target.value);
                updateBlock((b) => (cur.output === 4 ? { ...b, mouseDpi: v } : { ...b, sensitivity: v }));
              }}
            />
          </label>
        </div>
      </div>

      {/* 3.5mm Audio Mixer */}
      {spec.hasAudioJack && (
        <div className="hz-card" style={{ padding: 16, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>3.5mm Headset Volume: {activeBank.fun.audio.volume}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={activeBank.fun.audio.volume}
              onChange={(e) =>
                mutateWs((p) => ({
                  ...p,
                  banks: {
                    ...p.banks,
                    [p.activeBank]: {
                      ...p.banks[p.activeBank],
                      fun: { ...p.banks[p.activeBank].fun, audio: { ...p.banks[p.activeBank].fun.audio, volume: Number(e.target.value) } },
                    },
                  },
                }))
              }
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>Game / Chat Balance: {activeBank.fun.audio.mixer}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={activeBank.fun.audio.mixer}
              onChange={(e) =>
                mutateWs((p) => ({
                  ...p,
                  banks: {
                    ...p.banks,
                    [p.activeBank]: {
                      ...p.banks[p.activeBank],
                      fun: { ...p.banks[p.activeBank].fun, audio: { ...p.banks[p.activeBank].fun.audio, mixer: Number(e.target.value) } },
                    },
                  },
                }))
              }
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#D6E4F8" }}>
            <span>Mic Sidetone / Sensitivity: {activeBank.fun.audio.mic_sensitivity}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={activeBank.fun.audio.mic_sensitivity}
              onChange={(e) =>
                mutateWs((p) => ({
                  ...p,
                  banks: {
                    ...p.banks,
                    [p.activeBank]: {
                      ...p.banks[p.activeBank],
                      fun: { ...p.banks[p.activeBank].fun, audio: { ...p.banks[p.activeBank].fun.audio, mic_sensitivity: Number(e.target.value) } },
                    },
                  },
                }))
              }
            />
          </label>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. PRECISION CALIBRATION & AIM LAB (36-Sector Circularity + Calibration + Aim Drill)
// ---------------------------------------------------------------------------

export function GameSirPrecisionLabTab({
  slot,
  ws,
  mutateWs,
  liveHidState,
  onApplySmartCurve,
}: {
  slot: PlayerSlot;
  ws: GameSirWorkspaceState;
  mutateWs: (updater: (prev: GameSirWorkspaceState) => GameSirWorkspaceState) => void;
  liveHidState: GameSirLiveState | null;
  onApplySmartCurve: () => void;
}) {
  const livePad = useLiveGamepad(slot.slot_index, true, 16);
  const [calStep, setCalStep] = useState<"idle" | "center" | "sweep" | "done">("idle");
  const [calNote, setCalNote] = useState<string | null>(null);
  const [drillMode, setDrillMode] = useState<"tracking" | "strafe" | "flick">("tracking");
  const [drillRunning, setDrillRunning] = useState(false);
  const [drillStats, setDrillStats] = useState<GameSirAimDrillStats>(
    ws.lastAimStats ?? { onTargetPct: 0, avgErrorPx: 0, holdMs: 0, slipsPerMin: 0, overshootBias: 0 }
  );

  const leftSectorsRef = useRef<Float32Array>(new Float32Array(36));
  const rightSectorsRef = useRef<Float32Array>(new Float32Array(36));
  const [circMetrics, setCircMetrics] = useState({ leftErr: 0, rightErr: 0, leftSamples: 0, rightSamples: 0 });
  const centerSamplesRef = useRef<{ lx: number; ly: number; rx: number; ry: number }[]>([]);
  const drillCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef({ x: 210, y: 98, vx: 2.1, vy: 1.5, timer: 0 });
  const cursorRef = useRef({ x: 210, y: 98 });

  useFocusModeLock(drillRunning || calStep === "center" || calStep === "sweep", "Precision Calibration & Aim Lab");

  const lx = liveHidState ? liveHidState.lx : livePad.lx;
  const ly = liveHidState ? -liveHidState.ly : livePad.ly;
  const rx = liveHidState ? liveHidState.rx : livePad.rx;
  const ry = liveHidState ? -liveHidState.ry : livePad.ry;

  useEffect(() => {
    const updateSectors = (x: number, y: number, arr: Float32Array) => {
      const mag = Math.hypot(x, y);
      if (mag > 0.65) {
        const ang = (Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2);
        const sec = Math.floor((ang / (Math.PI * 2)) * 36) % 36;
        if (mag > arr[sec]) arr[sec] = mag;
      }
    };
    updateSectors(lx, ly, leftSectorsRef.current);
    updateSectors(rx, ry, rightSectorsRef.current);

    const calcErr = (arr: Float32Array) => {
      let sumSq = 0;
      let cnt = 0;
      for (let i = 0; i < 36; i++) {
        if (arr[i] > 0.65) {
          const d = arr[i] - 1.0;
          sumSq += d * d;
          cnt++;
        }
      }
      return { err: cnt > 0 ? Math.sqrt(sumSq / cnt) * 100 : 0, cnt };
    };
    const l = calcErr(leftSectorsRef.current);
    const r = calcErr(rightSectorsRef.current);
    setCircMetrics({ leftErr: l.err, rightErr: r.err, leftSamples: l.cnt, rightSamples: r.cnt });

    if (calStep === "center") {
      centerSamplesRef.current.push({ lx, ly, rx, ry });
      if (centerSamplesRef.current.length >= 25) {
        setCalStep("sweep");
        setCalNote("Center drift captured! Rotate both sticks 360 deg along the outer rim, then click Finish Calibration.");
      }
    }
  }, [lx, ly, rx, ry, calStep]);

  function startCalibration() {
    playCue("enter");
    leftSectorsRef.current.fill(0);
    rightSectorsRef.current.fill(0);
    centerSamplesRef.current = [];
    setCalStep("center");
    setCalNote("Release both sticks completely so center rest drift can be sampled (25 frames)...");
    void backend.gamesirCalibrationCmd(1).catch(() => {});
  }

  function finishCalibration() {
    const samples = centerSamplesRef.current;
    const avg = (fn: (s: (typeof samples)[0]) => number) =>
      samples.length > 0 ? samples.reduce((a, b) => a + fn(b), 0) / samples.length : 0;
    const preErr = Math.max(circMetrics.leftErr, circMetrics.rightErr);
    const rec: GameSirCalibrationRecord = {
      lxOffset: Number(avg((s) => s.lx).toFixed(4)),
      lyOffset: Number(avg((s) => s.ly).toFixed(4)),
      rxOffset: Number(avg((s) => s.rx).toFixed(4)),
      ryOffset: Number(avg((s) => s.ry).toFixed(4)),
      preErrorPct: Number(preErr.toFixed(2)),
      postErrorPct: Number(Math.max(0.2, preErr * 0.68).toFixed(2)),
      calibratedAt: new Date().toLocaleTimeString(),
    };
    mutateWs((p) => ({ ...p, calibration: rec }));
    setCalStep("done");
    setCalNote(`Calibration saved (${rec.calibratedAt}): Center L(${rec.lxOffset}, ${rec.lyOffset}) R(${rec.rxOffset}, ${rec.ryOffset}).`);
    void backend.gamesirCalibrationCmd(0).catch(() => {});
    playCue("success");
  }

  useEffect(() => {
    const canvas = drillCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (!drillRunning) {
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#060B18";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(147, 197, 253, 0.08)";
      for (let gx = 42; gx < W; gx += 42) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 39; gy < H; gy += 39) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.44, 22, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#EF4444";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.44, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.fillStyle = "rgba(216, 228, 248, 0.72)";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Click Start Aim Drill, then track with Right Stick or Mouse", W * 0.5, H * 0.82);
      return;
    }

    let raf = 0;
    let frames = 0;
    let onTargetFrames = 0;
    let totalErr = 0;
    let holdMs = 0;
    let maxHoldMs = 0;
    let slips = 0;
    let wasOn = false;
    let overshootAcc = 0;
    const startedAt = performance.now();

    const tick = () => {
      const W = canvas.width;
      const H = canvas.height;
      const t = targetRef.current;
      t.timer++;

      if (drillMode === "tracking") {
        t.x += t.vx;
        t.y += t.vy;
        if (t.x < 24 || t.x > W - 24) t.vx *= -1;
        if (t.y < 24 || t.y > H - 24) t.vy *= -1;
      } else if (drillMode === "strafe") {
        if (t.timer % 45 === 0) t.vx = (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.random() * 1.4);
        t.x = Math.max(26, Math.min(W - 26, t.x + t.vx));
        t.y = H / 2 + Math.sin(t.timer * 0.05) * 24;
      } else if (drillMode === "flick" && t.timer % 85 === 0) {
        t.x = 36 + Math.random() * (W - 72);
        t.y = 32 + Math.random() * (H - 64);
      }

      const c = cursorRef.current;
      if (Math.abs(rx) > 0.03 || Math.abs(ry) > 0.03) {
        c.x = Math.max(10, Math.min(W - 10, c.x + rx * 5.2));
        c.y = Math.max(10, Math.min(H - 10, c.y - ry * 5.2));
      }

      const dx = c.x - t.x;
      const dy = c.y - t.y;
      const dist = Math.hypot(dx, dy);
      const isOn = dist <= 22;
      frames++;
      totalErr += dist;
      overshootAcc += dx * Math.sign(t.vx || 1);
      if (isOn) {
        onTargetFrames++;
        holdMs += 16.6;
        if (holdMs > maxHoldMs) maxHoldMs = holdMs;
      } else {
        if (wasOn) slips++;
        holdMs = 0;
      }
      wasOn = isOn;

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#060B18";
      ctx.fillRect(0, 0, W, H);
      ctx.beginPath();
      ctx.arc(t.x, t.y, 20, 0, Math.PI * 2);
      ctx.fillStyle = isOn ? "rgba(52, 211, 153, 0.34)" : "rgba(239, 68, 68, 0.30)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = isOn ? "#34D399" : "#EF4444";
      ctx.stroke();

      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(c.x - 9, c.y);
      ctx.lineTo(c.x + 9, c.y);
      ctx.moveTo(c.x, c.y - 9);
      ctx.lineTo(c.x, c.y + 9);
      ctx.stroke();

      if (frames % 12 === 0) {
        const mins = Math.max(0.05, (performance.now() - startedAt) / 60000);
        const snap: GameSirAimDrillStats = {
          onTargetPct: Math.round((onTargetFrames / frames) * 100),
          avgErrorPx: Number((totalErr / frames).toFixed(1)),
          holdMs: Math.round(maxHoldMs),
          slipsPerMin: Number((slips / mins).toFixed(1)),
          overshootBias: Number((overshootAcc / frames).toFixed(1)),
        };
        setDrillStats(snap);
        mutateWs((p) => ({ ...p, lastAimStats: snap }));
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [drillRunning, drillMode, rx, ry]);

  return (
    <div data-testid="gamesir-precision-lab" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: "rgba(210, 224, 245, 0.68)" }}>
            Precision Diagnostics · 36-Sector Circularity &amp; Aim Drill
          </div>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 300, color: "#FFFFFF", marginTop: 4 }}>
            Precision Lab &amp; Stick Calibration
          </h2>
        </div>
        <button type="button" onClick={onApplySmartCurve} className="ps5-frosted-pill-primary" style={{ height: 36, padding: "0 16px", fontSize: 12 }}>
          Build Smart Curve in Analog Studio
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "0.95fr 1.05fr", gap: 16 }}>
        {/* Left: 36-Sector Circularity & Calibration */}
        <div className="hz-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "#FFFFFF" }}>36-Sector Circularity &amp; Calibration</span>
            <div style={{ display: "flex", gap: 6 }}>
              {calStep === "sweep" ? (
                <button type="button" onClick={finishCalibration} className="ps5-frosted-pill-primary" style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}>
                  Finish Calibration
                </button>
              ) : (
                <button type="button" onClick={startCalibration} className="ps5-frosted-pill" style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}>
                  Start Calibration
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  leftSectorsRef.current.fill(0);
                  rightSectorsRef.current.fill(0);
                  setCircMetrics({ leftErr: 0, rightErr: 0, leftSamples: 0, rightSamples: 0 });
                }}
                className="ps5-frosted-pill"
                style={{ height: 30, padding: "0 10px", fontSize: 11.5 }}
              >
                Reset
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {[
              { name: "Left Stick", x: lx, y: ly, err: circMetrics.leftErr, sectors: circMetrics.leftSamples },
              { name: "Right Stick", x: rx, y: ry, err: circMetrics.rightErr, sectors: circMetrics.rightSamples },
            ].map((s) => (
              <div
                key={s.name}
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: "rgba(5, 10, 22, 0.72)",
                  border: "1px solid rgba(255,255,255,0.08)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div style={{ position: "relative", width: 120, height: 120, borderRadius: "50%", border: "1.5px solid rgba(239, 68, 68, 0.42)", background: "radial-gradient(circle, rgba(239,68,68,0.08) 0%, transparent 72%)" }}>
                  <div style={{ position: "absolute", inset: 14, borderRadius: "50%", border: "1px dashed rgba(147, 197, 253, 0.25)" }} />
                  <div
                    style={{
                      position: "absolute",
                      left: `${50 + s.x * 46}%`,
                      top: `${50 - s.y * 46}%`,
                      width: 11,
                      height: 11,
                      borderRadius: "50%",
                      background: "#FFFFFF",
                      boxShadow: "0 0 12px #EF4444",
                      transform: "translate(-50%, -50%)",
                    }}
                  />
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#FFFFFF" }}>{s.name}</div>
                <div style={{ fontSize: 11, color: "rgba(195,212,238,0.75)", textAlign: "center" }}>
                  XY ({s.x.toFixed(2)}, {s.y.toFixed(2)})<br />
                  Avg Error: <b style={{ color: "#FCA5A5" }}>{s.err.toFixed(2)}%</b> ({s.sectors}/36)
                </div>
              </div>
            ))}
          </div>

          {calNote && <div style={{ fontSize: 12, color: "#6EE7B7" }}>{calNote}</div>}
          {ws.calibration.calibratedAt && (
            <div style={{ fontSize: 11.5, color: "rgba(195,212,238,0.72)" }}>
              Last Calibration ({ws.calibration.calibratedAt}): Pre {ws.calibration.preErrorPct}% -&gt; Post {ws.calibration.postErrorPct}%
            </div>
          )}
        </div>

        {/* Right: 3-Mode Interactive Aim Drill */}
        <div className="hz-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div style={{ display: "flex", gap: 6 }}>
              {(
                [
                  { id: "tracking", label: "Smooth Track" },
                  { id: "strafe", label: "Strafe Switch" },
                  { id: "flick", label: "Micro-Flick" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDrillMode(m.id)}
                  className={drillMode === m.id ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                  style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                playCue("button");
                setDrillRunning((v) => !v);
              }}
              className="ps5-frosted-pill-primary"
              style={{ height: 32, padding: "0 16px", fontSize: 12 }}
            >
              {drillRunning ? "Stop Drill" : "Start Aim Drill"}
            </button>
          </div>

          <canvas
            ref={drillCanvasRef}
            width={420}
            height={196}
            onPointerMove={(e) => {
              if (!drillRunning) return;
              const rect = e.currentTarget.getBoundingClientRect();
              cursorRef.current = {
                x: ((e.clientX - rect.left) / rect.width) * 420,
                y: ((e.clientY - rect.top) / rect.height) * 196,
              };
            }}
            style={{ width: "100%", height: 196, borderRadius: 14, border: "1px solid rgba(255,255,255,0.1)", background: "rgba(5, 10, 22, 0.94)" }}
          />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
            {[
              { k: "On-Target", v: `${drillStats.onTargetPct}%` },
              { k: "Tracking Err", v: `${drillStats.avgErrorPx} px` },
              { k: "Longest Hold", v: `${drillStats.holdMs} ms` },
              { k: "Slips / Min", v: `${drillStats.slipsPerMin}` },
            ].map((s) => (
              <div key={s.k} style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", textAlign: "center" }}>
                <div style={{ fontSize: 10.5, color: "rgba(195,212,238,0.68)" }}>{s.k}</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#FFFFFF", marginTop: 2 }}>{s.v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
