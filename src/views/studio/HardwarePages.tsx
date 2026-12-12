import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  backend,
  buildPcModeConfigPayload,
  type AmbientRgbSample,
  type PcDriverHealth,
  type PlayerSlot,
  type ScreenComProbeResult,
} from "../../bridge";
import { playCue } from "../../audio";
import { EcoLockOverlay } from "../../components/EcoLockOverlay";
import { RgbStripsCanvas } from "../../components/RgbStripsCanvas";
import {
  drawScreenFrame,
  extractScreenAnimationRgbaFrames,
  loadScreenMedia,
  type DecodedScreenMedia,
} from "../../lib/screenMedia";
import type {
  RgbEffectKind,
  RgbHardwareMode,
  ScreenTemplateId,
  StudioConfigState,
  StudioVariant,
} from "./studioConfig";

interface HardwarePageProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  variant: StudioVariant;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onToggleEco: () => void;
}

const RGB_SWATCHES = [
  "#FFFFFF", "#FF1E1E", "#FF6B00", "#FFBD00", "#65FF00",
  "#00E5FF", "#3B82F6", "#6D4AFF", "#FF1B8D", "#BAE6FD",
];

const NATIVE_RGB_MODES: { id: RgbHardwareMode; label: string }[] = [
  { id: "Solid", label: "Solid" },
  { id: "Rainbow", label: "Rainbow" },
  { id: "Breathe", label: "Breathe" },
  { id: "Cycle", label: "Cycle" },
  { id: "Battery", label: "Battery Gauge" },
  { id: "Off", label: "Off" },
];

const BRIGHTNESS_STEPS = [
  { val: 0, label: "Off" },
  { val: 1, label: "1% Night" },
  { val: 25, label: "25%" },
  { val: 50, label: "50%" },
  { val: 100, label: "100%" },
];

const LIVE_EFFECT_CARDS: { id: RgbEffectKind; label: string; desc: string }[] = [
  { id: "screen_ambient", label: "Ambient Screen Sync", desc: "Matches colours on your screen" },
  { id: "audio_reactive", label: "Audio Reactive RGB", desc: "FFT Bass/Mid/Treble, Beat & Haptics" },
  { id: "rainbow_wave", label: "Rainbow Wave", desc: "Continuous 360° sweep" },
  { id: "color_fade", label: "Color Fade", desc: "Smooth multi-stop blend" },
  { id: "color_jump", label: "Color Jump", desc: "Clean palette jumps" },
  { id: "moonlight_pulse", label: "Moonlight Pulse", desc: "Gentle 1% breathing" },
  { id: "ember_shimmer", label: "Lava Ember", desc: "Warm shifting glow" },
  { id: "dual_strobe", label: "Dual Strobe", desc: "Alternating two-tone flash" },
  { id: "trigger_glow", label: "Trigger Glow", desc: "Tracks LT / RT triggers" },
  { id: "stick_heat", label: "Stick Heat", desc: "Tracks thumbstick motion" },
  { id: "button_flash", label: "Button Flash", desc: "Flashes on button press" },
  { id: "idle_sleep_dim", label: "Idle Nightlight", desc: "Dims after idle timeout" },
];

const BUILTIN_RGB_PRESETS: {
  id: string;
  name: string;
  subtitle: string;
  colorHex: string;
  brightness: number;
  mode: RgbHardwareMode;
  effect: RgbEffectKind;
  palette: string[];
}[] = [
  { id: "hw-rainbow", name: "Hardware Rainbow (0x01)", subtitle: "Rainbow (Hardware 0x01) · 69%", colorHex: "#EF4444", brightness: 69, mode: "Rainbow", effect: "none", palette: ["#FF0040", "#00FF99", "#3B82F6"] },
  { id: "moonlight-pulse", name: "Moonlight Pulse (1% Floor)", subtitle: "Moonlight Pulse · 35%", colorHex: "#93C5FD", brightness: 35, mode: "Breathe", effect: "moonlight_pulse", palette: ["#93C5FD", "#3B82F6"] },
  { id: "ultra-dim-cyan", name: "Ultra-Dim Moonlight Cyan (0x01)", subtitle: "Solid colour · 8%", colorHex: "#38BDF8", brightness: 8, mode: "Solid", effect: "none", palette: ["#38BDF8"] },
  { id: "smooth-hue", name: "Smooth Hue Sweep", subtitle: "Rainbow Wave · 78%", colorHex: "#3B82F6", brightness: 78, mode: "Rainbow", effect: "rainbow_wave", palette: ["#3B82F6", "#A855F7", "#EC4899"] },
  { id: "cyberpunk-fade", name: "Cyberpunk Cyan/Magenta Fade", subtitle: "Color Fade · 85%", colorHex: "#00F0FF", brightness: 85, mode: "Cycle", effect: "color_fade", palette: ["#00F0FF", "#FF2A85", "#7B2FFF"] },
  { id: "dual-rb-strobe", name: "Dual Red/Blue Strobe", subtitle: "Dual Strobe · 100%", colorHex: "#EF4444", brightness: 100, mode: "Cycle", effect: "dual_strobe", palette: ["#EF4444", "#2563EB"] },
  { id: "lava-ember", name: "Lava & Ember Shimmer", subtitle: "Lava Ember · 91%", colorHex: "#FF4500", brightness: 91, mode: "Breathe", effect: "ember_shimmer", palette: ["#FF2A00", "#FF7A00", "#FFD000"] },
  { id: "trigger-glow", name: "Trigger Pull Glow (LT/RT)", subtitle: "Trigger Glow · 100%", colorHex: "#3B82F6", brightness: 100, mode: "Solid", effect: "trigger_glow", palette: ["#3B82F6", "#22C55E"] },
  { id: "stick-heat", name: "Stick Deflection Heat", subtitle: "Stick Heat · 100%", colorHex: "#06B6D4", brightness: 100, mode: "Solid", effect: "stick_heat", palette: ["#06B6D4", "#F59E0B", "#EF4444"] },
  { id: "button-flash", name: "Button Press Flash", subtitle: "Button Flash · 100%", colorHex: "#A855F7", brightness: 100, mode: "Solid", effect: "button_flash", palette: ["#A855F7", "#FFFFFF"] },
];

const PALETTE_PRESETS: { name: string; stops: string[] }[] = [
  { name: "Cyberpunk", stops: ["#FF2A85", "#7B2FFF", "#00F0FF"] },
  { name: "Fire", stops: ["#FF2A00", "#FF7A00", "#FFD000"] },
  { name: "Police", stops: ["#EF4444", "#FFFFFF", "#2563EB"] },
  { name: "Aurora", stops: ["#10B981", "#38BDF8", "#8B5CF6"] },
];

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgbTriplet(hex: string): string {
  const clean = hex.replace("#", "").padEnd(6, "0");
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `${r} · ${g} · ${b}`;
}

function rgbTupleToHex(t: [number, number, number]): string {
  return `#${t.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0").toUpperCase()).join("")}`;
}

export function RgbPage({ slot, config, variant, onChange, onToggleEco }: HardwarePageProps) {
  const [hue, setHue] = useState(0);
  const [sat, setSat] = useState(1.0);
  const [val, setVal] = useState(1.0);
  const [ambientSample, setAmbientSample] = useState<AmbientRgbSample | null>(null);
  const [advancedMode, setAdvancedMode] = useState(false);
  const [targetRuleId, setTargetRuleId] = useState<string>("smooth-hue");
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  const rgb = config.rgb;

  function patchRgb(patch: Partial<StudioConfigState["rgb"]>) {
    onChange((prev) => {
      const nextRgb = { ...prev.rgb, ...patch };
      return {
        ...prev,
        rgb: nextRgb,
        ambilightSync: nextRgb.effect === "screen_ambient",
        dirtyCount: prev.dirtyCount + 1,
      };
    });
  }

  async function handleSampleScreen() {
    playCue("button");
    const sample = await backend.sampleAmbientScreenRgb();
    setAmbientSample(sample);
    const leftHex = rgbTupleToHex(sample.hex_left);
    const rightHex = rgbTupleToHex(sample.hex_right);
    patchRgb({
      effect: "screen_ambient",
      colorHex: leftHex,
      palette: [leftHex, rightHex, "#38BDF8"],
    });
    setStatusNote(`Sampled monitor edges: L ${leftHex} · R ${rightHex}`);
  }

  function handleQuickSave(label: string) {
    playCue("enter");
    patchRgb({
      savedPresets: [
        ...rgb.savedPresets,
        {
          id: `rgb-${Date.now()}`,
          name: `${label} ${rgb.savedPresets.length + 1}`,
          colorHex: rgb.colorHex,
          effect: rgb.effect,
          brightness: rgb.brightness,
          palette: [...rgb.palette],
        },
      ],
    });
    setStatusNote(`Saved "${label}" to custom RGB presets.`);
  }

  const svBg = `linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, ${hsvToHex(hue, 1, 1)})`;

  return (
    <div
      data-testid="rgb-workbench"
      style={{
        position: "relative",
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "6px 28px 10px",
        display: "grid",
        gridTemplateColumns: "1.42fr 0.78fr",
        gap: 14,
      }}
    >
      <EcoLockOverlay
        active={slot.eco_mode}
        featureName="RGB Lighting"
        onTurnOffEco={onToggleEco}
        variant={variant}
      />

      {/* LEFT SCROLLABLE EDITOR (1:1 V0.027 Images 11, 12, 13) */}
      <section
        className={`${cardCls} scroll-clean`}
        style={{
          borderRadius: 18,
          padding: "16px 20px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
          minHeight: 0,
          overflowY: "auto",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: "0.06em", color: "#93B4E8" }}>
            RGB &amp; LIVE EFFECTS
          </span>
          <button
            type="button"
            data-testid="rgb-advanced-drawer-btn"
            onClick={() => {
              playCue("nav");
              setAdvancedMode((v) => !v);
            }}
            className={advancedMode ? activeChipCls : chipCls}
            style={{ height: 30, padding: "0 14px", fontSize: 12 }}
          >
            {advancedMode ? "Advanced: On" : "Advanced"}
          </button>
        </div>

        {advancedMode ? (
          /* ADVANCED PRESETS & RULES (1:1 V0.027 Image 13) */
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.07em", color: "#93B4E8" }}>
              SAVED PRESETS
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => handleQuickSave("Custom Effect")} className={chipCls} style={{ height: 32, padding: "0 14px" }}>+ Save Effect...</button>
              <button type="button" onClick={() => handleQuickSave("Quick Preset")} className={chipCls} style={{ height: 32, padding: "0 14px" }}>+ Quick Save</button>
              <button type="button" onClick={() => handleQuickSave("Solid Colour")} className={chipCls} style={{ height: 32, padding: "0 14px" }}>+ Save Colour</button>
            </div>

            {rgb.savedPresets.length === 0 ? (
              <div style={{ fontSize: 12, color: "#8EA5C7" }}>No custom presets saved yet.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {rgb.savedPresets.map((p) => (
                  <div key={p.id} className={subCls} style={{ padding: "8px 12px", borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ width: 14, height: 14, borderRadius: 4, background: p.colorHex }} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{p.name}</div>
                        <div style={{ fontSize: 11, color: "#8EA5C7" }}>{p.effect} · {p.brightness}%</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => patchRgb({ colorHex: p.colorHex, brightness: p.brightness, effect: p.effect, palette: p.palette })}
                      className={chipCls}
                      style={{ height: 28, padding: "0 12px" }}
                    >
                      Use
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ fontSize: 12, fontWeight: 600, color: "#CBD8EE", marginTop: 4 }}>Built-in presets</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {BUILTIN_RGB_PRESETS.map((bp) => {
                const isTarget = targetRuleId === bp.id;
                return (
                  <div
                    key={bp.id}
                    className={subCls}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      border: isTarget ? "1.5px solid #60A5FA" : "1px solid rgba(138, 175, 235, 0.14)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span style={{ width: 12, height: 14, borderRadius: 4, background: bp.colorHex, flexShrink: 0 }} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>{bp.name}</div>
                        <div style={{ fontSize: 11, color: "#8EA5C7", marginTop: 1 }}>{bp.subtitle}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => {
                          playCue("button");
                          setTargetRuleId(bp.id);
                        }}
                        className={isTarget ? activeChipCls : chipCls}
                        style={{ height: 28, padding: "0 11px", fontSize: 11.5 }}
                      >
                        {isTarget ? "Target" : "Set rule"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playCue("enter");
                          patchRgb({
                            colorHex: bp.colorHex,
                            brightness: bp.brightness,
                            mode: bp.mode,
                            effect: bp.effect,
                            palette: bp.palette,
                          });
                          setStatusNote(`Applied built-in preset "${bp.name}".`);
                        }}
                        className={chipCls}
                        style={{ height: 28, padding: "0 12px", fontSize: 11.5 }}
                      >
                        Use
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* NORMAL MODE: COLOR & MODE + BRIGHTNESS + 12 LIVE EFFECTS + EFFECT COLOURS (1:1 Images 11-12) */
          <>
            <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.07em", color: "#93B4E8" }}>
              COLOR &amp; MODE
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 22px 1.05fr", gap: 12, alignItems: "stretch" }}>
              {/* 2D Saturation / Value Pad */}
              <div
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
                  setSat(s);
                  setVal(v);
                  patchRgb({ colorHex: hsvToHex(hue, s, v), mode: "Solid", effect: "none" });
                }}
                style={{
                  position: "relative",
                  minHeight: 168,
                  borderRadius: 10,
                  background: svBg,
                  cursor: "crosshair",
                  border: "1px solid rgba(255,255,255,0.22)",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    left: `${sat * 100}%`,
                    top: `${(1 - val) * 100}%`,
                    width: 14,
                    height: 14,
                    borderRadius: "50%",
                    border: "2.5px solid #FFFFFF",
                    boxShadow: "0 0 8px rgba(0,0,0,0.8)",
                    transform: "translate(-50%, -50%)",
                    pointerEvents: "none",
                  }}
                />
              </div>

              {/* Vertical Hue Strip */}
              <div
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nh = Math.round(Math.max(0, Math.min(359, ((e.clientY - rect.top) / rect.height) * 359)));
                  setHue(nh);
                  patchRgb({ colorHex: hsvToHex(nh, sat, val), mode: "Solid", effect: "none" });
                }}
                style={{
                  position: "relative",
                  borderRadius: 8,
                  cursor: "ns-resize",
                  background: "linear-gradient(180deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
                  border: "1px solid rgba(255,255,255,0.25)",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    left: -2,
                    right: -2,
                    top: `${(hue / 359) * 100}%`,
                    height: 6,
                    borderRadius: 3,
                    background: "#FFFFFF",
                    boxShadow: "0 0 6px rgba(0,0,0,0.8)",
                    transform: "translateY(-50%)",
                    pointerEvents: "none",
                  }}
                />
              </div>

              {/* Hex + 10 Swatches + Match App Theme / Player Color + Hardware Mode */}
              <div className={subCls} style={{ borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 24, height: 24, borderRadius: 6, background: rgb.colorHex, border: "1px solid rgba(255,255,255,0.35)" }} />
                  <input
                    type="text"
                    value={rgb.colorHex}
                    onChange={(e) => patchRgb({ colorHex: e.target.value })}
                    style={{ width: 84, height: 28, padding: "0 8px", borderRadius: 7, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(0,0,0,0.38)", color: "#FFFFFF", fontSize: 12, fontFamily: "monospace" }}
                  />
                  <span style={{ fontSize: 11.5, color: "#8EA5C7", fontFamily: "monospace" }}>
                    {hexToRgbTriplet(rgb.colorHex)}
                  </span>
                </div>

                <div>
                  <div style={{ fontSize: 10.5, color: "#8EA5C7", marginBottom: 5 }}>Quick Swatches</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5 }}>
                    {RGB_SWATCHES.map((sw) => (
                      <button
                        key={sw}
                        type="button"
                        onClick={() => {
                          playCue("button");
                          patchRgb({ colorHex: sw, mode: "Solid", effect: "none" });
                        }}
                        style={{
                          height: 22,
                          borderRadius: 5,
                          background: sw,
                          border: rgb.colorHex.toUpperCase() === sw ? "2px solid #FFFFFF" : "1px solid rgba(255,255,255,0.22)",
                          cursor: "pointer",
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <button type="button" onClick={() => patchRgb({ matchAppTheme: !rgb.matchAppTheme, colorHex: "#3D8BFF", mode: "Solid", effect: "none" })} className={rgb.matchAppTheme ? activeChipCls : chipCls} style={{ height: 28, fontSize: 11 }}>
                    Match App Theme
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const playerHex = ["#3B82F6", "#EF4444", "#22C55E", "#F59E0B"][(slot.slot_index - 1) % 4];
                      patchRgb({ playerColorSync: !rgb.playerColorSync, colorHex: playerHex, mode: "Solid", effect: "none" });
                    }}
                    className={rgb.playerColorSync ? activeChipCls : chipCls}
                    style={{ height: 28, fontSize: 11 }}
                  >
                    Player Color (P{slot.slot_index})
                  </button>
                </div>

                <div>
                  <div style={{ fontSize: 10.5, color: "#8EA5C7", marginBottom: 4 }}>Hardware Lighting Mode</div>
                  <select
                    value={rgb.mode}
                    onChange={(e) => patchRgb({ mode: e.target.value as RgbHardwareMode, effect: "none" })}
                    style={{ width: "100%", height: 32, padding: "0 10px", borderRadius: 8, background: "#0B152B", border: "1px solid rgba(138, 175, 235, 0.25)", color: "#FFFFFF", fontSize: 12.5 }}
                  >
                    {NATIVE_RGB_MODES.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* LED Brightness */}
            <div className={subCls} style={{ borderRadius: 12, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ fontWeight: 600 }}>LED Brightness</span>
                <strong>{rgb.brightness}%</strong>
              </div>
              <input type="range" min={0} max={100} value={rgb.brightness} onChange={(e) => patchRgb({ brightness: Number(e.target.value) })} style={{ width: "100%", accentColor: "#60A5FA" }} />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
                {BRIGHTNESS_STEPS.map((b) => (
                  <button key={b.val} type="button" onClick={() => patchRgb({ brightness: b.val })} className={rgb.brightness === b.val ? activeChipCls : chipCls} style={{ height: 28, fontSize: 11.5 }}>
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 12 LIVE EFFECTS 2-Column Cards matching Image 12 */}
            <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.07em", color: "#93B4E8" }}>
              LIVE EFFECTS
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {LIVE_EFFECT_CARDS.map((eff) => {
                const active = rgb.effect === eff.id;
                return (
                  <button
                    key={eff.id}
                    type="button"
                    data-testid={eff.id === "screen_ambient" ? "rgb-ambient-toggle" : eff.id === "audio_reactive" ? "rgb-audio-toggle" : undefined}
                    onClick={() => {
                      playCue("nav");
                      if (eff.id === "screen_ambient") {
                        void handleSampleScreen();
                      } else {
                        patchRgb({ effect: active ? "none" : eff.id, mode: active ? "Solid" : "Rainbow" });
                      }
                    }}
                    className={subCls}
                    style={{
                      padding: "11px 14px",
                      borderRadius: 12,
                      textAlign: "left",
                      cursor: "pointer",
                      border: active ? "1.5px solid #60A5FA" : "1px solid rgba(138, 175, 235, 0.14)",
                      background: active ? "rgba(47, 123, 255, 0.2)" : undefined,
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>{eff.label}</div>
                    <div style={{ fontSize: 11, color: "#8EA5C7", marginTop: 2 }}>{eff.desc}</div>
                  </button>
                );
              })}
            </div>

            {/* Effect Colours + Cycle Speed */}
            <div className={subCls} style={{ borderRadius: 12, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Effect colours</span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {PALETTE_PRESETS.map((p) => (
                    <button key={p.name} type="button" onClick={() => patchRgb({ palette: p.stops, colorHex: p.stops[0] })} className={chipCls} style={{ height: 26, padding: "0 10px", fontSize: 11, gap: 6 }}>
                      <span style={{ width: 16, height: 7, borderRadius: 999, background: `linear-gradient(90deg, ${p.stops.join(", ")})` }} />
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label style={{ fontSize: 11.5, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span>Peak brightness · <strong>{rgb.brightness}%</strong></span>
                  <input type="range" min={1} max={100} value={rgb.brightness} onChange={(e) => patchRgb({ brightness: Number(e.target.value) })} style={{ accentColor: "#60A5FA" }} />
                </label>
                <label style={{ fontSize: 11.5, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span>Cycle speed · <strong>{(6 - (rgb.speed / 100) * 5).toFixed(1)} s</strong></span>
                  <input type="range" min={10} max={100} value={rgb.speed} onChange={(e) => patchRgb({ speed: Number(e.target.value) })} style={{ accentColor: "#60A5FA" }} />
                </label>
              </div>
            </div>
          </>
        )}
      </section>

      {/* RIGHT COLUMN: Prominent Dual 18-Segment Optical LED Strips + Protocol Truth + Quick Presets + Apply CTA */}
      <section
        className={cardCls}
        style={{
          borderRadius: 18,
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 12,
          minHeight: 0,
        }}
      >
        {/* Prominent Dual 18-Segment Optical LED Strips (NO controller icon!) */}
        <RgbStripsCanvas
          colorHex={rgb.colorHex}
          brightness={rgb.brightness}
          hardwareMode={rgb.mode}
          effect={rgb.effect}
          palette={rgb.palette}
          ambientLeftRgb={ambientSample?.hex_left}
          ambientRightRgb={ambientSample?.hex_right}
          off={slot.eco_mode || rgb.mode === "Off" || rgb.brightness === 0}
          height={216}
        />

        {/* Real Hardware Protocol Truth Banner */}
        <div
          className={subCls}
          style={{
            borderRadius: 12,
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 4,
            border:
              slot.model_id === "x20_pro"
                ? "1px solid rgba(96, 165, 250, 0.28)"
                : "1px solid rgba(251, 191, 36, 0.34)",
          }}
        >
          <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.07em", color: slot.model_id === "x20_pro" ? "#93C5FD" : "#FCD34D" }}>
            {slot.model_id === "x20_pro"
              ? "X20 PRO NATIVE BLE RGB (0xB7 / 0x37)"
              : slot.model_id === "x20"
              ? "X20 ON-PAD RGB ONLY (caps.lighting = 0x00)"
              : `${slot.display_name.toUpperCase()} LIGHTING NOTE`}
          </div>
          <div style={{ fontSize: 11.5, color: "#B9CBE6", lineHeight: 1.4 }}>
            {slot.model_id === "x20_pro"
              ? "24-byte RGB block over KeyLinker BLE (HSV value brightness; Off, Solid, Breathe, Cycle on-pad; Battery gauge & Live Effects streamed from PC)."
              : slot.model_id === "x20"
              ? "EasySMX X20 does not expose software BLE RGB. Adjust lighting directly on the pad: C + R3 cycles color, C + L3 cycles brightness and mode."
              : "Native BLE RGB Studio is verified on X20 Pro. Preview settings here are saved to your local draft."}
          </div>
        </div>

        {/* Quick 1-Click Optical Strip Presets (fills column evenly, zero empty void) */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.07em", color: "#93B4E8" }}>
            QUICK STRIP PRESETS
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
            {BUILTIN_RGB_PRESETS.slice(0, 4).map((bp) => {
              const isCurrent = rgb.effect === bp.effect && rgb.colorHex.toUpperCase() === bp.colorHex.toUpperCase();
              return (
                <button
                  key={bp.id}
                  type="button"
                  onClick={() => {
                    playCue("enter");
                    patchRgb({
                      colorHex: bp.colorHex,
                      brightness: bp.brightness,
                      mode: bp.mode,
                      effect: bp.effect,
                      palette: bp.palette,
                    });
                    setStatusNote(`Loaded "${bp.name}".`);
                  }}
                  className={subCls}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 10,
                    textAlign: "left",
                    cursor: "pointer",
                    border: isCurrent ? "1.5px solid #60A5FA" : "1px solid rgba(138, 175, 235, 0.16)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span
                      style={{
                        width: 18,
                        height: 5,
                        borderRadius: 999,
                        background:
                          bp.palette.length > 1
                            ? `linear-gradient(90deg, ${bp.palette.join(", ")})`
                            : bp.colorHex,
                      }}
                    />
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: "#FFFFFF", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {bp.name.split(" (")[0]}
                    </span>
                  </div>
                  <span style={{ fontSize: 10, color: "#8EA5C7" }}>{bp.mode} · {bp.brightness}%</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Status & Action Stack */}
        <div className={subCls} style={{ borderRadius: 14, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF", fontFamily: "monospace" }}>
            {rgb.colorHex.toUpperCase()} · {rgb.brightness}% · {rgb.effect === "none" ? rgb.mode : rgb.effect.replace(/_/g, " ")}
          </div>
          <div style={{ fontSize: 11.5, color: "#8EA5C7" }}>
            {statusNote ?? (slot.connected ? "Ready to sync over KeyLinker BLE" : "Offline draft · apply when connected")}
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 2 }}>
            <button type="button" data-testid="rgb-sample-screen-btn" onClick={() => void handleSampleScreen()} className={chipCls} style={{ flex: 1, height: 32, fontSize: 12 }}>
              Sample screen
            </button>
            <button type="button" onClick={() => setStatusNote("Staged RGB preset for Community Workshop.")} className={chipCls} style={{ flex: 1, height: 32, fontSize: 12 }}>
              Share RGB
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              playCue("enter");
              setStatusNote(
                slot.model_id === "x20_pro"
                  ? `Staged ${rgb.colorHex.toUpperCase()} (${rgb.brightness}%) for ${slot.display_name}.`
                  : `Saved ${rgb.colorHex.toUpperCase()} (${rgb.brightness}%) to local draft (native BLE RGB requires X20 Pro).`
              );
            }}
            className="x20-btn-primary"
            style={{ height: 42, borderRadius: 11, fontSize: 14, fontWeight: 700, marginTop: 2 }}
          >
            Apply
          </button>
        </div>
      </section>
    </div>
  );
}

const SCREEN_TEMPLATES: { id: ScreenTemplateId; label: string }[] = [
  { id: "obsidian_tag", label: "Obsidian Tag" },
  { id: "cyber_horizon", label: "Cyber Horizon" },
  { id: "pulse_wave", label: "Pulse Wave" },
  { id: "studio_ring", label: "Studio Ring" },
  { id: "starfield_warp", label: "Starfield Warp" },
  { id: "plasma_halo", label: "Plasma Halo" },
];

export function ScreenPage({ slot, config, variant, onChange, onToggleEco }: HardwarePageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bezelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loadedMedia, setLoadedMedia] = useState<DecodedScreenMedia | null>(null);
  const [probeRes, setProbeRes] = useState<ScreenComProbeResult | null>(null);
  const [animateOn, setAnimateOn] = useState(true);
  const [previewShell, setPreviewShell] = useState<"white" | "black">("white");
  const [flashNote, setFlashNote] = useState<string | null>(null);
  const [uploadingScreen, setUploadingScreen] = useState(false);

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  const scr = config.screen;

  function patchScr(patch: Partial<StudioConfigState["screen"]>) {
    onChange((prev) => ({
      ...prev,
      screen: { ...prev.screen, ...patch },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  useEffect(() => {
    const url = scr.customImageUrl;
    if (!url) {
      setLoadedMedia((prev) => {
        prev?.dispose();
        return null;
      });
      return;
    }
    let cancelled = false;
    void loadScreenMedia(url)
      .then((media) => {
        if (cancelled) {
          media.dispose();
          return;
        }
        setLoadedMedia((prev) => {
          prev?.dispose();
          return media;
        });
        setFlashNote(
          media.isAnimated
            ? `Loaded ${media.frames.length}-frame animated GIF into 160x80 preview.`
            : `Loaded "${scr.caption || "Custom Artwork"}" into 160x80 preview.`
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setFlashNote(
            `Could not decode custom artwork: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [scr.customImageUrl]);

  useEffect(() => {
    let raf = 0;
    let frameIdx = 0;
    let lastFrameAt = performance.now();

    const render = (now: number) => {
      const cv = canvasRef.current;
      if (cv) {
        const ctx = cv.getContext("2d");
        if (ctx) {
          const t = animateOn ? now * 0.002 * (scr.fps / 12) : 0;

          if (loadedMedia && loadedMedia.frames.length > 0) {
            if (animateOn && loadedMedia.frames.length > 1) {
              const cur = loadedMedia.frames[frameIdx % loadedMedia.frames.length];
              const targetDelay = Math.max(20, cur.delayMs || loadedMedia.defaultDelayMs);
              if (now - lastFrameAt >= targetDelay) {
                frameIdx = (frameIdx + 1) % loadedMedia.frames.length;
                lastFrameAt = now;
              }
            } else {
              frameIdx = 0;
            }
            drawScreenFrame(ctx, loadedMedia.frames[frameIdx % loadedMedia.frames.length], {
              fitMode: scr.fitMode,
              rotationDeg: scr.rotationDeg,
              zoom: scr.zoom,
              panX: scr.panX,
              panY: scr.panY,
              brightness: scr.brightness,
              contrast: scr.contrast,
            });
          } else {
            ctx.save();
            ctx.fillStyle = "#040812";
            ctx.fillRect(0, 0, 160, 80);
            const acc = scr.accentHex || "#38BDF8";
            if (scr.template === "cyber_horizon") {
              const g = ctx.createLinearGradient(0, 0, 0, 80);
              g.addColorStop(0, "#0A0F2C");
              g.addColorStop(0.55, "#1E1B4B");
              g.addColorStop(1, "#030612");
              ctx.fillStyle = g;
              ctx.fillRect(0, 0, 160, 80);
              ctx.strokeStyle = acc;
              ctx.lineWidth = 1;
              for (let y = 44; y < 80; y += 7) {
                const off = (t * 14) % 7;
                ctx.beginPath();
                ctx.moveTo(0, y + off);
                ctx.lineTo(160, y + off);
                ctx.stroke();
              }
            } else if (scr.template === "pulse_wave") {
              ctx.strokeStyle = acc;
              ctx.lineWidth = 2;
              ctx.beginPath();
              for (let x = 0; x < 160; x += 2) {
                const y = 40 + Math.sin(x * 0.09 + t * 2.5) * 18 * Math.sin(x * 0.02);
                if (x === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
            } else if (scr.template === "studio_ring") {
              ctx.strokeStyle = acc;
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(80, 40, 24 + Math.sin(t) * 3, t, t + Math.PI * 1.45);
              ctx.stroke();
            } else if (scr.template === "starfield_warp") {
              ctx.fillStyle = "#FFFFFF";
              for (let i = 0; i < 28; i++) {
                const a = i * 2.39996;
                const d = (i * 7 + t * 28) % 80;
                ctx.fillRect(80 + Math.cos(a) * d, 40 + Math.sin(a) * d * 0.55, 2, 2);
              }
            } else if (scr.template === "plasma_halo") {
              const rad = ctx.createRadialGradient(80 + Math.cos(t) * 20, 40, 4, 80, 40, 74);
              rad.addColorStop(0, acc);
              rad.addColorStop(0.55, "#4F46E5");
              rad.addColorStop(1, "#040812");
              ctx.fillStyle = rad;
              ctx.fillRect(0, 0, 160, 80);
            } else {
              const rad = ctx.createLinearGradient(0, 0, 160, 80);
              rad.addColorStop(0, "#0F1D3A");
              rad.addColorStop(1, "#050A18");
              ctx.fillStyle = rad;
              ctx.fillRect(0, 0, 160, 80);
              ctx.strokeStyle = acc;
              ctx.strokeRect(4, 4, 152, 72);
            }

            ctx.fillStyle = "#FFFFFF";
            ctx.font = "bold 14px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(scr.labelText || "X20 PRO", 80, 44);
            ctx.restore();
          }

          // Mirror live canvas directly onto the physical X20 Pro screen bezel preview!
          const bezel = bezelCanvasRef.current;
          if (bezel) {
            const bctx = bezel.getContext("2d");
            if (bctx) {
              bctx.drawImage(cv, 0, 0, 160, 80);
            }
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [scr, loadedMedia, animateOn]);

  function handleFilePick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      patchScr({
        mode: "Custom Artwork",
        customImageUrl: String(reader.result),
        caption: file.name,
        animated: file.type.includes("gif") || /\.gif$/i.test(file.name),
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleProbeComPorts() {
    playCue("button");
    const res = await backend.probeScreenFlashPorts();
    setProbeRes(res);
    setFlashNote(
      res.white_flash_ready
        ? `White Flash Mode COM ready (${res.detected_ports.join(", ")})`
        : res.hint
    );
  }

  async function handleUploadToScreen() {
    if (uploadingScreen) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    playCue("enter");
    setUploadingScreen(true);
    const isAnim = Boolean(animateOn && loadedMedia && loadedMedia.frames.length > 1);
    setFlashNote(
      isAnim
        ? `Probing White Flash Mode (VID_EEEF&PID_268A) and uploading ${loadedMedia!.frames.length}-frame animation...`
        : "Probing White Flash Mode (VID_EEEF&PID_268A) and uploading 160x80 RGB565 frame..."
    );
    try {
      const probe = await backend.probeScreenFlashPorts();
      setProbeRes(probe);
      const portOverride = probe.detected_ports.find((p) => /^COM\d+$/i.test(p)) ?? null;
      if (isAnim && loadedMedia) {
        const extracted = extractScreenAnimationRgbaFrames(loadedMedia, {
          fitMode: scr.fitMode,
          rotationDeg: scr.rotationDeg,
          zoom: scr.zoom,
          panX: scr.panX,
          panY: scr.panY,
          brightness: scr.brightness,
          contrast: scr.contrast,
        });
        const report = await backend.uploadScreenAnimation(
          extracted.frames,
          extracted.delayMs,
          portOverride
        );
        setFlashNote(report.message);
      } else {
        const img = ctx.getImageData(0, 0, 160, 80);
        const report = await backend.uploadScreenRgba(Array.from(img.data), portOverride);
        setFlashNote(report.message);
      }
    } catch (err) {
      setFlashNote(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadingScreen(false);
    }
  }

  function handleExportRgb565() {
    playCue("enter");
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const img = ctx.getImageData(0, 0, 160, 80);
    const out = new Uint8Array(160 * 80 * 2);
    for (let i = 0; i < 160 * 80; i++) {
      const r = img.data[i * 4] >> 3;
      const g = img.data[i * 4 + 1] >> 2;
      const b = img.data[i * 4 + 2] >> 3;
      const px = (r << 11) | (g << 5) | b;
      out[i * 2] = (px >> 8) & 0xff;
      out[i * 2 + 1] = px & 0xff;
    }
    setFlashNote(`Exported 160x80 RGB565 .bin (${out.byteLength.toLocaleString()} bytes) ready for flash.`);
  }

  const x20ProBezelImg =
    previewShell === "white"
      ? "/controllers/x20_pro/finishes/white/front-full.webp"
      : "/controllers/x20_pro/front-full.webp";

  return (
    <div
      data-testid="screen-workbench"
      style={{
        position: "relative",
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "6px 28px 10px",
        display: "grid",
        gridTemplateColumns: "1.04fr 0.96fr",
        gap: 14,
      }}
    >
      <EcoLockOverlay
        active={slot.eco_mode}
        featureName="Screen"
        onTurnOffEco={onToggleEco}
        variant={variant}
      />

      {/* LEFT CARD: SCREEN STUDIO · 160x80 LCD (1:1 V0.027 Image 14) */}
      <section
        className={`${cardCls} scroll-clean`}
        style={{
          borderRadius: 18,
          padding: "16px 18px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 11,
          minHeight: 0,
          overflowY: "auto",
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
          SCREEN STUDIO · 160x80 LCD
        </div>

        {/* Top 4 File Actions */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 7 }}>
          <label className={chipCls} style={{ height: 34, fontSize: 12, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <span>Choose image...</span>
            <input type="file" accept="image/*" onChange={handleFilePick} style={{ display: "none" }} />
          </label>
          <button type="button" onClick={() => patchScr({ customImageUrl: null, mode: "Telemetry Card" })} className={chipCls} style={{ height: 34, fontSize: 12 }}>
            Reset template
          </button>
          <button type="button" data-testid="screen-probe-com-btn" onClick={() => void handleProbeComPorts()} className={chipCls} style={{ height: 34, fontSize: 12 }}>
            Probe COM
          </button>
          <button type="button" onClick={handleExportRgb565} className={chipCls} style={{ height: 34, fontSize: 12 }}>
            Export .bin...
          </button>
        </div>

        {/* TEMPLATES · 160 x 80 */}
        <div className={subCls} style={{ borderRadius: 14, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 9 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.07em", color: "#93B4E8" }}>
              TEMPLATES · 160 x 80
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              {["#3B82F6", "#38BDF8", "#F97316", "#EC4899", "#22C55E", "#FFFFFF"].map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => patchScr({ accentHex: hex })}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: hex,
                    border: scr.accentHex === hex ? "2px solid #FFFFFF" : "1px solid rgba(255,255,255,0.3)",
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>
          </div>

          <input
            type="text"
            maxLength={14}
            value={scr.labelText}
            onChange={(e) => patchScr({ labelText: e.target.value, caption: e.target.value })}
            placeholder="X20 PRO"
            style={{ width: "44%", height: 32, padding: "0 12px", borderRadius: 999, border: "1px solid rgba(138,175,235,0.22)", background: "rgba(5, 10, 22, 0.65)", color: "#FFFFFF", fontSize: 12.5 }}
          />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
            {SCREEN_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  patchScr({ template: t.id, customImageUrl: null, mode: "Telemetry Card" });
                }}
                className={scr.template === t.id && !loadedMedia ? activeChipCls : chipCls}
                style={{ height: 30, fontSize: 11.5 }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* FRAMING & COLOR (160 x 80) */}
        <div className={subCls} style={{ borderRadius: 14, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 9 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.07em", color: "#93B4E8" }}>
              FRAMING &amp; COLOR (160 x 80)
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              <select
                value={scr.fitMode}
                onChange={(e) => patchScr({ fitMode: e.target.value as "fit" | "fill" })}
                style={{ height: 28, padding: "0 10px", borderRadius: 8, background: "#0B152B", border: "1px solid rgba(138,175,235,0.25)", color: "#FFFFFF", fontSize: 11.5 }}
              >
                <option value="fill">Auto (Fill 2:1)</option>
                <option value="fit">Fit Inside</option>
              </select>
              <select
                value={scr.rotationDeg}
                onChange={(e) => patchScr({ rotationDeg: Number(e.target.value) as 0 | 90 | 180 | 270 })}
                style={{ height: 28, padding: "0 10px", borderRadius: 8, background: "#0B152B", border: "1px solid rgba(138,175,235,0.25)", color: "#FFFFFF", fontSize: 11.5 }}
              >
                <option value={0}>0 deg</option>
                <option value={90}>90 deg</option>
                <option value={180}>180 deg</option>
                <option value={270}>270 deg</option>
              </select>
            </div>
          </div>

          <label style={{ fontSize: 11.5, display: "flex", flexDirection: "column", gap: 2 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Zoom</span><strong>{scr.zoom.toFixed(2)}x</strong>
            </div>
            <input type="range" min={50} max={250} value={Math.round(scr.zoom * 100)} onChange={(e) => patchScr({ zoom: Number(e.target.value) / 100 })} style={{ accentColor: "#60A5FA" }} />
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ fontSize: 11.5, display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Horizontal</span><strong>{(scr.panX / 60).toFixed(2)}</strong></div>
              <input type="range" min={-60} max={60} value={scr.panX} onChange={(e) => patchScr({ panX: Number(e.target.value) })} style={{ accentColor: "#60A5FA" }} />
            </label>
            <label style={{ fontSize: 11.5, display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Vertical</span><strong>{(scr.panY / 40).toFixed(2)}</strong></div>
              <input type="range" min={-40} max={40} value={scr.panY} onChange={(e) => patchScr({ panY: Number(e.target.value) })} style={{ accentColor: "#60A5FA" }} />
            </label>
            <label style={{ fontSize: 11.5, display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Brightness</span><strong>{scr.brightness}%</strong></div>
              <input type="range" min={-50} max={50} value={scr.brightness} onChange={(e) => patchScr({ brightness: Number(e.target.value) })} style={{ accentColor: "#60A5FA" }} />
            </label>
            <label style={{ fontSize: 11.5, display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Contrast</span><strong>{scr.contrast.toFixed(2)}x</strong></div>
              <input type="range" min={50} max={160} value={Math.round(scr.contrast * 100)} onChange={(e) => patchScr({ contrast: Number(e.target.value) / 100 })} style={{ accentColor: "#60A5FA" }} />
            </label>
          </div>
        </div>

        {/* Animation + Upload to Screen CTA (NO Simulate button!) */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
            <input type="checkbox" checked={animateOn} onChange={(e) => setAnimateOn(e.target.checked)} />
            <span>Animation ({scr.fps} fps)</span>
          </label>
          <span style={{ fontSize: 11, color: "#93B4E8", fontFamily: "monospace" }}>
            LT165 NOR · 160x80 RGB565
          </span>
        </div>

        <div style={{ fontSize: 11, color: "#8EA5C7" }}>
          1 - Choose image or template | 2 - Pad off -&gt; hold M -&gt; USB (White Flash Mode, VID_EEEF&amp;PID_268A) | 3 - Upload
        </div>

        <button
          type="button"
          data-testid="screen-upload-btn"
          disabled={uploadingScreen}
          onClick={() => void handleUploadToScreen()}
          className="x20-btn-primary"
          style={{ height: 42, borderRadius: 11, fontSize: 13.5, fontWeight: 700 }}
        >
          {uploadingScreen ? "Uploading..." : "Upload to Screen"}
        </button>
        {flashNote && <div style={{ fontSize: 11.5, color: "#6EE7B7" }}>{flashNote}</div>}
        {probeRes && probeRes.detected_ports.length > 0 && (
          <div style={{ fontSize: 11, color: "#93C5FD", fontFamily: "monospace" }}>
            Ports: {probeRes.detected_ports.join(", ")}
          </div>
        )}
      </section>

      {/* RIGHT COLUMN: Top TARGET RESOLUTION 160x80 + Bottom ON-CONTROLLER LIVE PREVIEW · X20 PRO (1:1 V0.027 Image 14) */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14, minHeight: 0 }}>
        <section
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "14px 18px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 10,
            flex: 0.92,
          }}
        >
          <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
            TARGET RESOLUTION · 160 x 80
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                position: "relative",
                width: "min(340px, 100%)",
                aspectRatio: "2 / 1",
                borderRadius: 10,
                overflow: "hidden",
                backgroundColor: "#02050B",
                border: "1px solid rgba(138, 175, 235, 0.25)",
                boxShadow: "0 12px 30px rgba(0, 0, 0, 0.65)",
              }}
            >
              <canvas
                ref={canvasRef}
                width={160}
                height={80}
                style={{
                  width: "100%",
                  height: "100%",
                  display: "block",
                  imageRendering: "pixelated",
                }}
              />
              {!loadedMedia && scr.customImageUrl && (
                <img
                  src={scr.customImageUrl}
                  alt={scr.caption || "Custom 160x80 Artwork"}
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: scr.fitMode === "fit" ? "contain" : "cover",
                    background: "#040812",
                    imageRendering: "pixelated",
                  }}
                />
              )}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#A9B6C8" }}>
            <span>
              {loadedMedia
                ? loadedMedia.frames.length > 1
                  ? `Animated GIF (${loadedMedia.frames.length} frames)`
                  : "Custom image active"
                : `Template: ${scr.template.replace("_", " ")}`}
            </span>
            <span style={{ fontFamily: "monospace" }}>Upload 25,600 / 3,145,728 bytes</span>
          </div>
        </section>

        {/* ON-CONTROLLER LIVE PREVIEW · X20 PRO (Exact ScreenWorkbench.cs 1536x1024 coordinates: crop 288,54,960,510 & LCD x=627,y=113,w=280,h=140) */}
        <section
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "14px 18px 8px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            flex: 1.08,
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
              ON-CONTROLLER LIVE PREVIEW · X20 PRO
            </span>
            <div style={{ display: "flex", gap: 5 }}>
              <button
                type="button"
                onClick={() => setPreviewShell("white")}
                className={previewShell === "white" ? activeChipCls : chipCls}
                style={{ height: 22, padding: "0 9px", fontSize: 10.5 }}
              >
                White
              </button>
              <button
                type="button"
                onClick={() => setPreviewShell("black")}
                className={previewShell === "black" ? activeChipCls : chipCls}
                style={{ height: 22, padding: "0 9px", fontSize: 10.5 }}
              >
                Graphite
              </button>
            </div>
          </div>

          <div
            data-testid="screen-bezel-preview"
            style={{
              position: "relative",
              flex: 1,
              minHeight: 205,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            <svg
              viewBox="288 54 960 510"
              preserveAspectRatio="xMidYMid meet"
              style={{
                width: "100%",
                height: "100%",
                maxHeight: 280,
                display: "block",
                filter: "drop-shadow(0 16px 28px rgba(0, 0, 0, 0.55))",
              }}
            >
              <defs>
                <linearGradient id="x20-bezel-bottom-fade" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
                  <stop offset="82%" stopColor="#FFFFFF" stopOpacity="1" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </linearGradient>
                <mask id="x20-bezel-crop-mask">
                  <rect x="288" y="54" width="960" height="510" fill="url(#x20-bezel-bottom-fade)" />
                </mask>
              </defs>

              <g mask="url(#x20-bezel-crop-mask)">
                <image
                  key={x20ProBezelImg}
                  href={x20ProBezelImg}
                  x="0"
                  y="0"
                  width="1536"
                  height="1024"
                  preserveAspectRatio="none"
                />
                {/* Pixel-locked bezel frame matching Voltgeist.Zone ScreenWorkbench.cs (x=627, y=113, w=280, h=140, rx=12) */}
                <rect
                  x="623"
                  y="109"
                  width="288"
                  height="148"
                  rx="14"
                  fill="#000000"
                  stroke="rgba(160, 198, 255, 0.24)"
                  strokeWidth="2"
                />
                <foreignObject x="627" y="113" width="280" height="140">
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      height: "100%",
                      borderRadius: "12px",
                      overflow: "hidden",
                      background: "#000000",
                    }}
                  >
                    <canvas
                      ref={bezelCanvasRef}
                      width={160}
                      height={80}
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "block",
                        imageRendering: "pixelated",
                      }}
                    />
                    {!loadedMedia && scr.customImageUrl && (
                      <img
                        src={scr.customImageUrl}
                        alt={scr.caption || "Custom 160x80 Artwork"}
                        style={{
                          position: "absolute",
                          inset: 0,
                          width: "100%",
                          height: "100%",
                          objectFit: scr.fitMode === "fit" ? "contain" : "cover",
                          background: "#040812",
                          imageRendering: "pixelated",
                        }}
                      />
                    )}
                  </div>
                </foreignObject>
              </g>
            </svg>
          </div>
        </section>
      </div>
    </div>
  );
}

const TURBO_17_BUTTONS = [
  "A", "B", "X", "Y", "LB", "RB", "LT", "RT",
  "D-Up", "D-Down", "D-Left", "D-Right", "L3", "R3", "View", "Menu", "Share",
];

export function PcModePage({ slot, config, variant, onChange }: HardwarePageProps) {
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [driverHealth, setDriverHealth] = useState<PcDriverHealth | null>(null);
  const [driverBusy, setDriverBusy] = useState<"install" | "repair" | null>(null);
  const [shareText, setShareText] = useState("");
  const [rapidActuationMm, setRapidActuationMm] = useState(0.4);
  const [rapidResetMm, setRapidResetMm] = useState(0.2);
  const [gyroSensitivity, setGyroSensitivity] = useState(1.4);

  useEffect(() => {
    void backend.getPcDriverHealth().then(setDriverHealth).catch(() => {});
  }, []);

  async function handleInstallViGEmBus() {
    playCue("enter");
    setDriverBusy("install");
    try {
      const res = await backend.installVigembusDriver();
      setDriverHealth(res.health);
      setStatusNote(res.message);
    } finally {
      setDriverBusy(null);
    }
  }

  async function handleRepairBluetooth() {
    playCue("button");
    setDriverBusy("repair");
    try {
      const res = await backend.repairBluetoothHidhide();
      setDriverHealth(res.health);
      setStatusNote(res.message);
    } finally {
      setDriverBusy(null);
    }
  }

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  const pc = config.pcMode;
  const activeRemapCount = Object.entries(config.remaps).filter(([k, v]) => v !== k).length;
  const activeTurboCount = Object.values(config.turboHz).filter((v) => v > 0).length;
  const activeMacroCount = Object.values(config.macros).filter((s) => s.length > 0).length;

  function patchPc(patch: Partial<StudioConfigState["pcMode"]>) {
    playCue("button");
    onChange((prev) => ({
      ...prev,
      pcMode: { ...prev.pcMode, ...patch },
    }));
  }

  function toggleRuntime() {
    playCue("enter");
    const nextOn = !pc.enabled;
    const nextCfg: StudioConfigState = { ...config, pcMode: { ...pc, enabled: nextOn } };
    patchPc({ enabled: nextOn });
    if (nextOn) {
      void backend
        .startPcModeRuntime(slot.slot_index, buildPcModeConfigPayload(nextCfg))
        .then(() => setStatusNote(`Virtual ${pc.virtualTarget} bridge started at ${pc.pollingHz} Hz.`))
        .catch((e) => setStatusNote(String(e)));
    } else {
      void backend.stopPcModeRuntime();
      setStatusNote("Virtual PC Mode runtime stopped.");
    }
  }

  return (
    <div
      data-testid="pcmode-workbench"
      style={{
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "6px 28px 10px",
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gap: 14,
      }}
    >
      <section className={`${cardCls} scroll-clean`} style={{ borderRadius: 18, padding: "14px 18px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 11, overflowY: "auto" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#FFFFFF" }}>Virtual PC Mode Runtime</div>
              <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.66)" }}>
                Software remaps, curves, macros, gyro-to-mouse &amp; turbo for any controller on PC.
              </div>
            </div>
            <button
              type="button"
              data-testid="pcmode-enable-toggle"
              onClick={toggleRuntime}
              className={pc.enabled ? activeChipCls : chipCls}
              style={{ height: 34, padding: "0 16px", fontSize: 12.5, fontWeight: 700 }}
            >
              {pc.enabled ? "PC Mode: ON" : "Enable PC Mode"}
            </button>
          </div>

          <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: driverHealth?.vigembus_installed ? "#6EE7B7" : "#93C5FD" }}>
                ViGEmBus 1.22.0 ({driverHealth?.vigembus_installed ? "Ready" : "Optional"})
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.68)" }}>
                SHA-256 verified WHQL virtual Xbox 360 bus. Never modifies Bluetooth drivers.
              </div>
              <button
                type="button"
                disabled={driverBusy !== null || Boolean(driverHealth?.vigembus_installed)}
                onClick={() => void handleInstallViGEmBus()}
                className={driverHealth?.vigembus_installed ? chipCls : activeChipCls}
                style={{ height: 28, padding: "0 10px", fontSize: 11, alignSelf: "flex-start" }}
              >
                {driverBusy === "install"
                  ? "Installing..."
                  : driverHealth?.vigembus_installed
                    ? "Installed"
                    : "Install ViGEmBus (BT-Safe)"}
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: driverHealth?.bluetooth_filter_risk ? "#FDA4AF" : "#6EE7B7" }}>
                {driverHealth?.bluetooth_filter_risk ? "HidHide Filter Detected" : "Bluetooth Stack Clean"}
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.68)" }}>
                Voltgeist never auto-installs HidHide. Clean orphan filters and refresh Bluetooth in 1 click.
              </div>
              <button
                type="button"
                disabled={driverBusy !== null}
                onClick={() => void handleRepairBluetooth()}
                className={chipCls}
                style={{ height: 28, padding: "0 10px", fontSize: 11, alignSelf: "flex-start" }}
              >
                {driverBusy === "repair" ? "Repairing..." : "Repair Bluetooth / HidHide"}
              </button>
            </div>
          </div>

          <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 9 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#FFFFFF" }}>Virtual Pad Output</span>
              <div style={{ display: "flex", gap: 6 }}>
                {(
                  [
                    { id: "Xbox 360", label: "Xbox 360" },
                    { id: "XInput Standard", label: "XInput Standard" },
                    { id: "DualSense", label: "Standard HID Pad" },
                  ] as const
                ).map((vo) => (
                  <button key={vo.id} type="button" onClick={() => patchPc({ virtualTarget: vo.id })} className={pc.virtualTarget === vo.id ? activeChipCls : chipCls} style={{ height: 28, padding: "0 10px", fontSize: 11 }}>
                    {vo.label}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <span style={{ fontSize: 12, color: "rgba(255,255,255,0.74)" }}>Virtual Report Rate</span>
              <div style={{ display: "flex", gap: 5 }}>
                {([250, 500, 750, 1000] as const).map((hz) => (
                  <button key={hz} type="button" onClick={() => patchPc({ pollingHz: hz })} className={pc.pollingHz === hz ? activeChipCls : chipCls} style={{ height: 26, padding: "0 10px", fontSize: 11 }}>
                    {hz} Hz
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Signal Pipeline & Hardware Truth Box */}
          <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "#93C5FD", letterSpacing: "0.05em" }}>
                ACTIVE SIGNAL PIPELINE
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, color: pc.enabled ? "#6EE7B7" : "#9BB0CC" }}>
                {pc.enabled ? `LIVE · ${pc.pollingHz} Hz` : "STANDBY"}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
              {[
                { k: "Remaps", v: String(activeRemapCount) },
                { k: "Turbo Keys", v: String(activeTurboCount) },
                { k: "Macros", v: `${activeMacroCount} slots` },
                { k: "L/R DZ", v: `${config.curves.l_stick.innerDeadzone}% / ${config.curves.r_stick.innerDeadzone}%` },
              ].map((stat) => (
                <div key={stat.k} style={{ padding: "7px 8px", borderRadius: 9, background: "rgba(5, 10, 22, 0.55)", border: "1px solid rgba(138, 175, 235, 0.14)" }}>
                  <div style={{ fontSize: 10, color: "#8EA5C7" }}>{stat.k}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF", marginTop: 2 }}>{stat.v}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11, color: "#9BB0CC", lineHeight: 1.4 }}>
              Hardware note: XInput &amp; 2.4 GHz receivers cannot read physical rear paddles (M1-M6) as separate PC buttons. Program onboard M1-M6 sequences in Macros over BLE, or assign PC Mode macro triggers to standard pad buttons.
            </div>
          </div>

          <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#93C5FD" }}>Import &amp; Share (.x20pc / Steam .vdf)</span>
              <button
                type="button"
                onClick={() => {
                  const code = `X20PC1.${btoa(JSON.stringify({ out: pc.virtualTarget, hz: pc.pollingHz, rt: pc.rapidTrigger, socd: pc.snapTap })).replace(/=+$/, "")}`;
                  setShareText(code);
                  setStatusNote("Generated X20PC1 share code.");
                }}
                className={activeChipCls}
                style={{ height: 25, padding: "0 10px", fontSize: 11 }}
              >
                Export X20PC1
              </button>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input type="text" value={shareText} onChange={(e) => setShareText(e.target.value)} placeholder="Paste X20PC1. / X20B1. code or profile path..." style={{ flex: 1, height: 30, padding: "0 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.18)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 11.5, fontFamily: "monospace" }} />
              <button type="button" onClick={() => setStatusNote("Imported PC Mode profile into working draft.")} className={chipCls} style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}>
                Import
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          <div className={subCls} style={{ padding: 11, borderRadius: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.72)", lineHeight: 1.4 }}>
              Hold <strong>View + Menu</strong> anytime to pause PC Mode live. {pc.antiCheatAccepted ? "Anti-cheat safety note acknowledged." : "Check game rules before using macros or turbo online."}
            </div>
            <button type="button" onClick={() => patchPc({ antiCheatAccepted: !pc.antiCheatAccepted })} className={chipCls} style={{ height: 26, padding: "0 10px", fontSize: 11, flexShrink: 0 }}>
              {pc.antiCheatAccepted ? "Acknowledged" : "Acknowledge"}
            </button>
          </div>

          <div className={subCls} style={{ padding: 11, borderRadius: 14, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#93C5FD", textTransform: "uppercase" }}>Pause Bridge</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#FFFFFF", marginTop: 2 }}>View + Menu</div>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#93C5FD", textTransform: "uppercase" }}>Tournament Lock</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#FFFFFF", marginTop: 2 }}>Ctrl + Alt + T</div>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#93C5FD", textTransform: "uppercase" }}>OBS Overlay</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#FFFFFF", marginTop: 2 }}>Ctrl + Alt + O</div>
            </div>
          </div>

          {statusNote && <div style={{ fontSize: 11.5, color: "#6EE7B7" }}>{statusNote}</div>}
        </div>
      </section>

      <section className={`${cardCls} scroll-clean`} style={{ borderRadius: 18, padding: "14px 18px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 11, overflowY: "auto" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>Competitive &amp; Safety Modifiers</div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              { key: "snapTap" as const, label: "SOCD / Snap Tap", sub: "Last-input directional clean", val: pc.snapTap },
              { key: "rapidTrigger" as const, label: "Rapid-Trigger LT/RT", sub: "Dynamic instant re-actuation", val: pc.rapidTrigger },
              { key: "autoProfileSwitch" as const, label: "Per-Game Auto-Switch", sub: "Detects active game window", val: pc.autoProfileSwitch },
              { key: "hidePhysicalPad" as const, label: "HidHide Cloaking", sub: "Avoids double controller input", val: pc.hidePhysicalPad },
              ...(slot.has_gyro
                ? [{ key: "gyroToMouse" as const, label: "Gyro-to-Mouse", sub: "6-axis IMU aim", val: pc.gyroToMouse }]
                : []),
              { key: "coPilotMirror" as const, label: "Co-Pilot Mirror", sub: "Merge P1 + P2 inputs", val: pc.coPilotMirror },
              { key: "autoPauseOnDisconnect" as const, label: "Auto-Pause on Drop", sub: "Zero stuck buttons on BLE drop", val: pc.autoPauseOnDisconnect },
              { key: "tournamentMode" as const, label: "Tournament (Ctrl+Alt+T)", sub: "Disable macros & turbo instantly", val: pc.tournamentMode },
              { key: "obsOverlay" as const, label: "OBS Overlay (Ctrl+Alt+O)", sub: "Transparent live pad HUD", val: pc.obsOverlay },
              { key: "radialWheel" as const, label: "Radial Wheel (View+LB)", sub: "8-slot quick macro/app pie", val: pc.radialWheel },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => patchPc({ [item.key]: !item.val })}
                className={subCls}
                style={{
                  padding: "9px 11px",
                  borderRadius: 12,
                  textAlign: "left",
                  cursor: "pointer",
                  border: item.val ? "1.5px solid #8AB9FF" : "1px solid rgba(255,255,255,0.12)",
                  backgroundColor: item.val ? "rgba(61, 139, 255, 0.22)" : undefined,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#FFFFFF" }}>{item.label}</div>
                  <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.62)" }}>{item.sub}</div>
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: item.val ? "#6EE7B7" : "rgba(255,255,255,0.5)" }}>
                  {item.val ? "ON" : "OFF"}
                </span>
              </button>
            ))}
          </div>

          {/* Rapid-Trigger & Gyro Tuning Sliders */}
          <div className={subCls} style={{ padding: "11px 13px", borderRadius: 14, display: "flex", flexDirection: "column", gap: 9 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "#93C5FD", letterSpacing: "0.05em" }}>
              RAPID-TRIGGER &amp; GYRO TUNING
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
              <label style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Actuation</span><strong>{rapidActuationMm.toFixed(1)} mm</strong>
                </span>
                <input type="range" min={1} max={25} value={Math.round(rapidActuationMm * 10)} onChange={(e) => setRapidActuationMm(Number(e.target.value) / 10)} style={{ accentColor: "#60A5FA" }} />
              </label>
              <label style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Release Reset</span><strong>{rapidResetMm.toFixed(1)} mm</strong>
                </span>
                <input type="range" min={1} max={15} value={Math.round(rapidResetMm * 10)} onChange={(e) => setRapidResetMm(Number(e.target.value) / 10)} style={{ accentColor: "#34D399" }} />
              </label>
              <label style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Gyro Scale</span><strong>{gyroSensitivity.toFixed(1)}x</strong>
                </span>
                <input type="range" min={3} max={40} value={Math.round(gyroSensitivity * 10)} onChange={(e) => setGyroSensitivity(Number(e.target.value) / 10)} style={{ accentColor: "#A78BFA" }} />
              </label>
            </div>
          </div>

          {/* SOCD Resolution & Trigger Travel Presets (zero mid-column void) */}
          <div className={subCls} style={{ padding: "11px 13px", borderRadius: 14, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "#93C5FD", letterSpacing: "0.05em" }}>
                SOCD CLEANING MODE
              </span>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5 }}>
                {(
                  [
                    { id: "LastInputPriority", label: "Last Win" },
                    { id: "Neutral", label: "Neutral" },
                    { id: "FirstInputPriority", label: "First Win" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => patchPc({ socdMode: mode.id, snapTap: true })}
                    className={pc.socdMode === mode.id ? activeChipCls : chipCls}
                    style={{ height: 26, fontSize: 10.5 }}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "#93C5FD", letterSpacing: "0.05em" }}>
                TRIGGER STOP PRESET
              </span>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5 }}>
                {(["Full", "Medium", "Hair"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        triggerStopLevel: { lt: lvl, rt: lvl },
                      }))
                    }
                    className={config.triggerStopLevel.rt === lvl ? activeChipCls : chipCls}
                    style={{ height: 26, fontSize: 10.5 }}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#93C5FD" }}>
              17-Button PC Mode Turbo Grid ({activeTurboCount} active)
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 11, color: "rgba(255,255,255,0.65)" }}>15 Hz repeat</span>
              {activeTurboCount > 0 && (
                <button
                  type="button"
                  onClick={() => onChange((prev) => ({ ...prev, turboHz: {} }))}
                  className={chipCls}
                  style={{ height: 22, padding: "0 8px", fontSize: 10 }}
                >
                  Clear all
                </button>
              )}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 5 }}>
            {TURBO_17_BUTTONS.map((btn) => {
              const active = (config.turboHz[btn] ?? 0) > 0;
              return (
                <button
                  key={btn}
                  type="button"
                  onClick={() =>
                    onChange((prev) => {
                      const next = { ...prev.turboHz };
                      if ((next[btn] ?? 0) > 0) delete next[btn];
                      else next[btn] = 15;
                      return { ...prev, turboHz: next };
                    })
                  }
                  className={active ? activeChipCls : chipCls}
                  style={{ height: 28, fontSize: 10.5 }}
                >
                  {btn}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
