import { useState } from "react";
import type { PlayerSlot } from "../../bridge";
import { HardwareRender } from "../../components/HardwareRender";
import type { StudioConfigState, StudioVariant } from "./studioConfig";

interface MousePageProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  variant: StudioVariant;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
}

// Physical button coords inside the 1536x1024 controller artwork, mapped into centered SVG 0..760 x 0..250
// Centered pad box inside SVG: x = 230..530 (w=300), y = 25..225 (h=200) -> 1.5:1!
const PAD_X0 = 230;
const PAD_W = 300;
const PAD_Y0 = 25;
const PAD_H = 200;

const LEFT_ROWS: { btn: string; px: number; py: number; pillY: number }[] = [
  { btn: "LT", px: 30.0, py: 5.5, pillY: 16 },
  { btn: "LB", px: 26.0, py: 10.0, pillY: 46 },
  { btn: "View", px: 35.8, py: 18.1, pillY: 76 },
  { btn: "L3", px: 26.1, py: 30.1, pillY: 106 },
  { btn: "D-pad Up", px: 37.8, py: 45.2, pillY: 136 },
  { btn: "D-pad Left", px: 33.7, py: 51.3, pillY: 166 },
  { btn: "D-pad Right", px: 41.8, py: 51.3, pillY: 196 },
  { btn: "D-pad Down", px: 37.8, py: 57.3, pillY: 226 },
];

const RIGHT_ROWS: { btn: string; px: number; py: number; pillY: number }[] = [
  { btn: "RT", px: 70.0, py: 5.5, pillY: 16 },
  { btn: "RB", px: 74.0, py: 10.0, pillY: 46 },
  { btn: "Menu", px: 64.5, py: 18.1, pillY: 76 },
  { btn: "Y", px: 72.8, py: 21.7, pillY: 106 },
  { btn: "X", px: 66.7, py: 30.8, pillY: 136 },
  { btn: "B", px: 78.3, py: 30.8, pillY: 166 },
  { btn: "A", px: 72.8, py: 39.6, pillY: 196 },
  { btn: "R3", px: 60.7, py: 49.9, pillY: 226 },
];

const ACTION_CHIPS = [
  { id: "M1 · Left click", short: "M1 Left" },
  { id: "M2 · Right click", short: "M2 Right" },
  { id: "M3 · Wheel click", short: "M3 Wheel" },
  { id: "M4 · Back", short: "M4 Back" },
  { id: "M5 · Forward", short: "M5 Forward" },
  { id: "M6 · Tilt left", short: "M6 Tilt L" },
  { id: "M7 · Tilt right", short: "M7 Tilt R" },
  { id: "Slow pointer", short: "Slow Pointer" },
  { id: "Enter", short: "Enter" },
  { id: "Space", short: "Space" },
  { id: "Escape", short: "Esc" },
  { id: "Task View", short: "Task View" },
  { id: "Start menu", short: "Start Menu" },
  { id: "Play / Pause", short: "Play/Pause" },
  { id: "Unbound", short: "Unbound" },
];

const CHORD_KEYS = ["View", "Menu", "LB", "RB", "L3", "R3", "Y", "X", "B", "A"];
const TURBO_RATES = [0, 5, 8, 10, 15, 20, 30];

export function MousePage({ slot, config, variant, onChange }: MousePageProps) {
  const [selectedInput, setSelectedInput] = useState("A");
  const [testPointerOn, setTestPointerOn] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: 52, y: 50 });
  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const mm = config.mouseMode;
  const currentAction = mm.mappings[selectedInput] ?? "Unbound";
  const currentTurbo = mm.turboRates[selectedInput] ?? 0;

  function patchMouse(patch: Partial<typeof mm>) {
    onChange((prev) => ({
      ...prev,
      mouseMode: { ...prev.mouseMode, ...patch },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function assignAction(action: string) {
    patchMouse({ mappings: { ...mm.mappings, [selectedInput]: action } });
  }

  function applyMousePreset(mode: "default" | "couch" | "precision" | "reset") {
    if (mode === "default" || mode === "reset") {
      patchMouse({
        pointerStick: "Left",
        pointerSpeed: 1800,
        acceleration: 1.6,
        deadzone: 8,
        precisionPct: 40,
        scrollEnabled: true,
        scrollSpeed: 18,
        scrollAccel: 1.8,
        mappings: {
          ...mm.mappings,
          A: "M1 · Left click",
          B: "M2 · Right click",
          X: "M3 · Wheel click",
          LB: "M4 · Back",
          RB: "M5 · Forward",
          LT: "Slow pointer",
          RT: "M1 · Left click",
        },
      });
    } else if (mode === "couch") {
      patchMouse({
        pointerSpeed: 2400,
        scrollSpeed: 28,
        mappings: {
          ...mm.mappings,
          A: "M1 · Left click",
          B: "Escape",
          X: "Play / Pause",
          Y: "Space",
        },
      });
    } else {
      patchMouse({
        pointerSpeed: 950,
        acceleration: 1.2,
        precisionPct: 25,
      });
    }
  }

  const mappedSourcesOf = (prefix: string) => {
    const matches = Object.entries(mm.mappings)
      .filter(([, val]) => val.startsWith(prefix))
      .map(([k]) => k);
    return matches.length > 0 ? `From ${matches.join(", ")}` : "Not mapped";
  };

  return (
    <div
      data-testid="studio-mouse-page"
      style={{
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "4px 0 0" : "4px 28px 10px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      {/* Top Header + Quick Presets + Main Power Switch */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap" }}>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: 24, fontWeight: 700 }}>
            Mouse
          </h2>
          <span style={{ fontSize: 12, color: "#9AA9C4" }}>
            Player {slot.slot_index} · {slot.display_name} · Hold {mm.chord1} + {mm.chord2} (
            {(mm.holdMs / 1000).toFixed(1)}s) to switch from pad
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 11.5, color: "#8E9DB8" }}>Start from:</span>
          <button type="button" onClick={() => applyMousePreset("default")} className="x20-btn x20-btn-sm" style={{ minHeight: 28, padding: "0 11px", fontSize: 11.5 }}>
            Desktop
          </button>
          <button type="button" onClick={() => applyMousePreset("couch")} className="x20-btn x20-btn-sm" style={{ minHeight: 28, padding: "0 11px", fontSize: 11.5 }}>
            Media Remote
          </button>
          <button type="button" onClick={() => applyMousePreset("precision")} className="x20-btn x20-btn-sm" style={{ minHeight: 28, padding: "0 11px", fontSize: 11.5 }}>
            Precision
          </button>
          <button type="button" onClick={() => applyMousePreset("reset")} className="x20-btn x20-btn-sm" style={{ minHeight: 28, padding: "0 11px", fontSize: 11.5 }}>
            Reset
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: 8 }}>
            <span style={{ fontSize: 12.5, color: mm.enabled ? "#34D399" : "#9AA9C4", fontWeight: 700 }}>
              {mm.enabled ? "On" : "Off"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={mm.enabled}
              onClick={() => patchMouse({ enabled: !mm.enabled })}
              className="x20-toggle"
            >
              <span className="x20-toggle-thumb" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 1: Tight Callout Diagrams (Zero Empty Space Above/Below) */}
      <div
        style={{
          height: 292,
          flexShrink: 0,
          display: "grid",
          gridTemplateColumns: "1.18fr 0.82fr",
          gap: 14,
        }}
      >
        {/* Left Controller + Real SVG Callout Lines + Calibrated Nodes */}
        <section
          className={cardCls}
          style={{
            borderRadius: 16,
            padding: "10px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            minHeight: 0,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#8E9DB8", letterSpacing: "0.06em" }}>
              CONTROLLER CALLOUTS · {Object.values(mm.mappings).filter((v) => v !== "Unbound").length}{" "}
              ACTIVE
            </span>
            <span style={{ fontSize: 11, color: "#9AA9C4" }}>
              Click any label, node, or mouse button to map
            </span>
          </div>

          <div style={{ position: "relative", flex: 1, minHeight: 0 }}>
            <svg
              viewBox="0 0 760 245"
              preserveAspectRatio="xMidYMid meet"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
            >
              {LEFT_ROWS.map((r) => {
                const tx = PAD_X0 + (r.px / 100) * PAD_W;
                const ty = PAD_Y0 + (r.py / 100) * PAD_H;
                const sel = selectedInput === r.btn;
                return (
                  <g key={r.btn}>
                    <line
                      x1={164}
                      y1={r.pillY}
                      x2={tx}
                      y2={ty}
                      stroke={sel ? "#7DB6FF" : "rgba(52, 211, 153, 0.52)"}
                      strokeWidth={sel ? 1.8 : 1}
                    />
                    <circle
                      cx={tx}
                      cy={ty}
                      r={sel ? 5.5 : 3.2}
                      fill={sel ? "#3D8BFF" : "#34D399"}
                      stroke="#FFFFFF"
                      strokeWidth="1"
                    />
                  </g>
                );
              })}

              {RIGHT_ROWS.map((r) => {
                const tx = PAD_X0 + (r.px / 100) * PAD_W;
                const ty = PAD_Y0 + (r.py / 100) * PAD_H;
                const sel = selectedInput === r.btn;
                return (
                  <g key={r.btn}>
                    <line
                      x1={596}
                      y1={r.pillY}
                      x2={tx}
                      y2={ty}
                      stroke={sel ? "#7DB6FF" : "rgba(52, 211, 153, 0.52)"}
                      strokeWidth={sel ? 1.8 : 1}
                    />
                    <circle
                      cx={tx}
                      cy={ty}
                      r={sel ? 5.5 : 3.2}
                      fill={sel ? "#3D8BFF" : "#34D399"}
                      stroke="#FFFFFF"
                      strokeWidth="1"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Centered Controller Artwork */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
              }}
            >
              <HardwareRender
                src={slot.image_path}
                alt={slot.display_name}
                facing="front"
                showShadow={false}
                style={{ width: 295, height: 196 }}
              />
            </div>

            {/* Left Pill Column */}
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                bottom: 0,
                width: 164,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "3px 0",
              }}
            >
              {LEFT_ROWS.map((r) => {
                const act = mm.mappings[r.btn] ?? "Pointer";
                const sel = selectedInput === r.btn;
                return (
                  <button
                    key={r.btn}
                    type="button"
                    onClick={() => setSelectedInput(r.btn)}
                    style={{
                      height: 24,
                      padding: "0 10px",
                      borderRadius: 999,
                      backgroundColor: sel ? "rgba(61,139,255,0.34)" : "rgba(14, 42, 52, 0.78)",
                      border: sel ? "1.5px solid #8AB9FF" : "1px solid rgba(52, 211, 153, 0.48)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 10.5,
                      cursor: "pointer",
                      color: "#FFFFFF",
                    }}
                  >
                    <span style={{ fontWeight: 700 }}>{r.btn.replace("D-pad ", "D ")}</span>
                    <span style={{ color: sel ? "#BAE6FD" : "#6EE7B7" }}>{act.split(" · ")[0]}</span>
                  </button>
                );
              })}
            </div>

            {/* Right Pill Column */}
            <div
              style={{
                position: "absolute",
                right: 0,
                top: 0,
                bottom: 0,
                width: 164,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "3px 0",
              }}
            >
              {RIGHT_ROWS.map((r) => {
                const act = mm.mappings[r.btn] ?? "Unbound";
                const sel = selectedInput === r.btn;
                return (
                  <button
                    key={r.btn}
                    type="button"
                    onClick={() => setSelectedInput(r.btn)}
                    style={{
                      height: 24,
                      padding: "0 10px",
                      borderRadius: 999,
                      backgroundColor: sel ? "rgba(61,139,255,0.34)" : "rgba(14, 42, 52, 0.78)",
                      border: sel ? "1.5px solid #8AB9FF" : "1px solid rgba(52, 211, 153, 0.48)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 10.5,
                      cursor: "pointer",
                      color: "#FFFFFF",
                    }}
                  >
                    <span style={{ fontWeight: 700 }}>{r.btn}</span>
                    <span style={{ color: sel ? "#BAE6FD" : "#6EE7B7" }}>{act.split(" · ")[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right: Green Mouse Diagram + M1-M7 Callouts + Interactive Cursor Test Pad */}
        <section
          className={cardCls}
          style={{
            borderRadius: 16,
            padding: "10px 14px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 6,
            minHeight: 0,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#8E9DB8", letterSpacing: "0.06em" }}>
              MOUSE TARGETS &amp; POINTER SANDBOX
            </span>
            <span style={{ fontSize: 11, color: "#6EE7B7" }}>Click mouse part to map {selectedInput}</span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 104px 1fr", gap: 6, alignItems: "center" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {[
                { id: "M1 · Left click", label: "M1 · Left click", src: mappedSourcesOf("M1") },
                { id: "M6 · Tilt left", label: "M6 · Tilt left", src: mappedSourcesOf("M6") },
                { id: "M5 · Forward", label: "M5 · Forward", src: mappedSourcesOf("M5") },
                { id: "M4 · Back", label: "M4 · Back", src: mappedSourcesOf("M4") },
              ].map((m) => {
                const mapped = m.src !== "Not mapped";
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => assignAction(m.id)}
                    className="ds-inner-cell"
                    style={{
                      padding: "4px 8px",
                      textAlign: "left",
                      cursor: "pointer",
                      border: mapped ? "1px solid rgba(52,211,153,0.45)" : "1px solid transparent",
                      backgroundColor: mapped ? "rgba(16,48,56,0.65)" : undefined,
                    }}
                  >
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: mapped ? "#FFFFFF" : "#9AA9C4" }}>
                      {m.label}
                    </div>
                    <div style={{ fontSize: 9.5, color: mapped ? "#6EE7B7" : "#7B8BA6" }}>{m.src}</div>
                  </button>
                );
              })}
            </div>

            <svg viewBox="0 0 120 185" style={{ width: "100%", maxHeight: 155 }}>
              <rect x="18" y="6" width="84" height="172" rx="42" fill="#172235" stroke="#465C82" strokeWidth="1.5" />
              <path d="M 18 48 A 42 42 0 0 1 59 6 L 59 78 L 18 78 Z" fill="#2AA87B" opacity="0.92" style={{ cursor: "pointer" }} onClick={() => assignAction("M1 · Left click")} />
              <path d="M 61 6 A 42 42 0 0 1 102 48 L 102 78 L 61 78 Z" fill="#2AA87B" opacity="0.92" style={{ cursor: "pointer" }} onClick={() => assignAction("M2 · Right click")} />
              <rect x="52" y="26" width="16" height="34" rx="8" fill="#1E6F5C" stroke="#6EE7B7" strokeWidth="1.2" style={{ cursor: "pointer" }} onClick={() => assignAction("M3 · Wheel click")} />
              <rect x="12" y="66" width="6" height="22" rx="3" fill="#34D399" style={{ cursor: "pointer" }} onClick={() => assignAction("M5 · Forward")} />
              <rect x="12" y="94" width="6" height="22" rx="3" fill="#34D399" style={{ cursor: "pointer" }} onClick={() => assignAction("M4 · Back")} />
            </svg>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {[
                { id: "M2 · Right click", label: "M2 · Right click", src: mappedSourcesOf("M2") },
                { id: "M3 · Wheel click", label: "M3 · Wheel click", src: mappedSourcesOf("M3") },
                { id: "M7 · Tilt right", label: "M7 · Tilt right", src: mappedSourcesOf("M7") },
              ].map((m) => {
                const mapped = m.src !== "Not mapped";
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => assignAction(m.id)}
                    className="ds-inner-cell"
                    style={{
                      padding: "4px 8px",
                      textAlign: "left",
                      cursor: "pointer",
                      border: mapped ? "1px solid rgba(52,211,153,0.45)" : "1px solid transparent",
                      backgroundColor: mapped ? "rgba(16,48,56,0.65)" : undefined,
                    }}
                  >
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: mapped ? "#FFFFFF" : "#9AA9C4" }}>
                      {m.label}
                    </div>
                    <div style={{ fontSize: 9.5, color: mapped ? "#6EE7B7" : "#7B8BA6" }}>{m.src}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center" }}>
            <div
              onPointerMove={(e) => {
                if (!testPointerOn) return;
                const r = e.currentTarget.getBoundingClientRect();
                setCursorPos({
                  x: Math.round(((e.clientX - r.left) / r.width) * 100),
                  y: Math.round(((e.clientY - r.top) / r.height) * 100),
                });
              }}
              className="ds-inner-cell"
              style={{
                height: 46,
                position: "relative",
                backgroundColor: "rgba(5, 10, 22, 0.72)",
                overflow: "hidden",
              }}
            >
              <span
                style={{
                  position: "absolute",
                  left: `${cursorPos.x}%`,
                  top: `${cursorPos.y}%`,
                  transform: "translate(-30%, -20%)",
                  fontSize: 13,
                  color: "#FFFFFF",
                  pointerEvents: "none",
                }}
              >
                &#x27A4;
              </span>
              <span style={{ position: "absolute", left: 10, bottom: 5, fontSize: 10, color: "#8E9DB8" }}>
                {testPointerOn ? `Cursor (${cursorPos.x}%, ${cursorPos.y}%)` : "Pointer sandbox"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTestPointerOn((v) => !v)}
              className={testPointerOn ? "x20-btn-primary x20-btn-sm" : "x20-btn x20-btn-sm"}
              style={{ minHeight: 36, padding: "0 14px" }}
            >
              {testPointerOn ? "Stop test" : "Test pointer"}
            </button>
          </div>
        </section>
      </div>

      {/* Row 2: Selected Button Assignment Palette + Per-Button Turbo Strip */}
      <section
        className={cardCls}
        style={{
          borderRadius: 14,
          padding: "9px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 7,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                padding: "2px 10px",
                borderRadius: 8,
                backgroundColor: "#3D8BFF",
                color: "#FFFFFF",
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              {selectedInput}
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: "#EDF2F8" }}>
              sends <span style={{ color: "#6EE7B7" }}>{currentAction}</span>
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#8E9DB8", marginRight: 4 }}>
              TURBO RATE:
            </span>
            {TURBO_RATES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() =>
                  patchMouse({ turboRates: { ...mm.turboRates, [selectedInput]: r } })
                }
                className={currentTurbo === r ? "x20-btn-primary x20-btn-sm" : "x20-btn x20-btn-sm"}
                style={{ minHeight: 24, padding: "0 9px", fontSize: 11 }}
              >
                {r === 0 ? "Off" : `${r}/s`}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {ACTION_CHIPS.map((c) => {
            const active = currentAction === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => assignAction(c.id)}
                style={{
                  height: 25,
                  padding: "0 10px",
                  borderRadius: 7,
                  border: active ? "1.5px solid #8AB9FF" : "1px solid rgba(175,200,255,0.16)",
                  backgroundColor: active ? "rgba(61,139,255,0.32)" : "rgba(255,255,255,0.05)",
                  color: "#EDF2F8",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {c.short}
              </button>
            );
          })}
        </div>
      </section>

      {/* Row 3: 3 Full Feature Cards from MouseWorkbench.cs (POINTER / SCROLL / SHORTCUT & INPUT) */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 14,
        }}
      >
        {/* Card 1: POINTER */}
        <section
          className={cardCls}
          style={{
            borderRadius: 16,
            padding: "12px 16px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: "#7DB6FF", letterSpacing: "0.06em" }}>
              POINTER
            </span>
            <div style={{ display: "flex", gap: 4 }}>
              {(["Left", "Right"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => patchMouse({ pointerStick: st })}
                  className={mm.pointerStick === st ? "x20-btn-primary x20-btn-sm" : "x20-btn x20-btn-sm"}
                  style={{ minHeight: 23, padding: "0 9px", fontSize: 11 }}
                >
                  {st} stick
                </button>
              ))}
            </div>
          </div>

          <MouseSlider
            label="Speed"
            readout={`${mm.pointerSpeed} px/s`}
            value={mm.pointerSpeed}
            min={200}
            max={5000}
            step={100}
            onChange={(v) => patchMouse({ pointerSpeed: v })}
          />
          <MouseSlider
            label="Acceleration"
            readout={`${mm.acceleration.toFixed(1)}`}
            value={Math.round(mm.acceleration * 10)}
            min={10}
            max={30}
            onChange={(v) => patchMouse({ acceleration: v / 10 })}
          />
          <MouseSlider
            label="Dead zone"
            readout={`${mm.deadzone}%`}
            value={mm.deadzone}
            min={0}
            max={40}
            onChange={(v) => patchMouse({ deadzone: v })}
          />
          <MouseSlider
            label="Precision slow speed"
            readout={`${mm.precisionPct}%`}
            value={mm.precisionPct}
            min={10}
            max={90}
            onChange={(v) => patchMouse({ precisionPct: v })}
          />
        </section>

        {/* Card 2: SCROLL */}
        <section
          className={cardCls}
          style={{
            borderRadius: 16,
            padding: "12px 16px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: "#7DB6FF", letterSpacing: "0.06em" }}>
              SCROLL ({mm.pointerStick === "Left" ? "Right stick" : "Left stick"})
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={mm.scrollEnabled}
              onClick={() => patchMouse({ scrollEnabled: !mm.scrollEnabled })}
              className="x20-toggle"
              style={{ transform: "scale(0.86)" }}
            >
              <span className="x20-toggle-thumb" />
            </button>
          </div>

          <MouseSlider
            label="Scroll speed"
            readout={`${mm.scrollSpeed} lines/s`}
            value={mm.scrollSpeed}
            min={1}
            max={60}
            onChange={(v) => patchMouse({ scrollSpeed: v })}
          />
          <MouseSlider
            label="Scroll accel"
            readout={`${mm.scrollAccel.toFixed(1)}x`}
            value={Math.round(mm.scrollAccel * 10)}
            min={10}
            max={35}
            onChange={(v) => patchMouse({ scrollAccel: v / 10 })}
          />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {[
              { label: "Sideways scroll", key: "horizontalScroll" as const },
              { label: "Invert vertical", key: "invertV" as const },
              { label: "Invert sideways", key: "invertH" as const },
            ].map((t) => (
              <div key={t.key} className="ds-inner-cell" style={{ padding: "5px 8px", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11 }}>
                <span>{t.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={mm[t.key]}
                  onClick={() => patchMouse({ [t.key]: !mm[t.key] })}
                  className="x20-toggle"
                  style={{ transform: "scale(0.76)" }}
                >
                  <span className="x20-toggle-thumb" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Card 3: SWITCH FROM THE CONTROLLER & SOURCE */}
        <section
          className={cardCls}
          style={{
            borderRadius: 16,
            padding: "12px 16px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: "#7DB6FF", letterSpacing: "0.06em" }}>
              CONTROLLER SHORTCUT
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={mm.shortcutEnabled}
              onClick={() => patchMouse({ shortcutEnabled: !mm.shortcutEnabled })}
              className="x20-toggle"
              style={{ transform: "scale(0.86)" }}
            >
              <span className="x20-toggle-thumb" />
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 18px 1fr", gap: 6, alignItems: "center" }}>
            <select
              value={mm.chord1}
              onChange={(e) => patchMouse({ chord1: e.target.value })}
              aria-label="Shortcut Chord 1"
              style={{
                height: 30,
                borderRadius: 8,
                backgroundColor: "#081022",
                border: "1px solid rgba(175,200,255,0.24)",
                color: "#EDF2F8",
                padding: "0 8px",
                fontSize: 12,
              }}
            >
              {CHORD_KEYS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <span style={{ textAlign: "center", fontWeight: 700, color: "#7DB6FF" }}>+</span>
            <select
              value={mm.chord2}
              onChange={(e) => patchMouse({ chord2: e.target.value })}
              aria-label="Shortcut Chord 2"
              style={{
                height: 30,
                borderRadius: 8,
                backgroundColor: "#081022",
                border: "1px solid rgba(175,200,255,0.24)",
                color: "#EDF2F8",
                padding: "0 8px",
                fontSize: 12,
              }}
            >
              {CHORD_KEYS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
            <span style={{ fontSize: 11, color: "#9AA9C4" }}>Hold:</span>
            {[500, 1000, 1500, 2000].map((ms) => (
              <button
                key={ms}
                type="button"
                onClick={() => patchMouse({ holdMs: ms })}
                className={mm.holdMs === ms ? "x20-btn-primary x20-btn-sm" : "x20-btn x20-btn-sm"}
                style={{ minHeight: 24, padding: "0 8px", fontSize: 11 }}
              >
                {(ms / 1000).toFixed(1)}s
              </button>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#8E9DB8" }}>INPUT SOURCE</span>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {(["Automatic", "XInput 1", "XInput 2", "XInput 3", "XInput 4"] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => patchMouse({ sourceSlot: src })}
                  className={mm.sourceSlot === src ? "x20-btn-primary x20-btn-sm" : "x20-btn x20-btn-sm"}
                  style={{ minHeight: 24, padding: "0 8px", fontSize: 10.5 }}
                >
                  {src}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function MouseSlider({
  label,
  readout,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  readout: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
        <span style={{ color: "#C4D1E6" }}>{label}</span>
        <span style={{ color: "#FFFFFF", fontWeight: 600 }}>{readout}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ accentColor: "#34D399", cursor: "pointer" }}
      />
    </label>
  );
}
