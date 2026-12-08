import { useEffect, useRef, useState, type PointerEvent } from "react";
import { backend, type PlayerSlot } from "../../bridge";
import { playCue } from "../../audio";
import { AnalogStudioModal } from "../../components/AnalogStudioModal";
import {
  CURVE_PRESETS,
  type CurveChannelId,
  type CurvePresetId,
  type StudioConfigState,
  type StudioVariant,
} from "./studioConfig";

interface CurvesPageProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  variant: StudioVariant;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onApplyConfig?: () => void;
}

const CHANNELS: { id: CurveChannelId; label: string; heading: string }[] = [
  { id: "l_stick", label: "L Stick", heading: "Left stick" },
  { id: "r_stick", label: "R Stick", heading: "Right stick" },
  { id: "lt", label: "LT", heading: "Left trigger" },
  { id: "rt", label: "RT", heading: "Right trigger" },
];

const CURVE_FIVE_PRESETS: { id: CurvePresetId; label: string; path: string }[] = [
  { id: "default", label: "Default", path: "M2 14 L18 2" },
  { id: "quick", label: "Quick", path: "M2 14 Q6 3 18 2" },
  { id: "slow", label: "Slow", path: "M2 14 Q14 13 18 2" },
  { id: "smooth", label: "Smooth", path: "M2 14 C7 14 11 2 18 2" },
  { id: "fine", label: "Fine", path: "M2 14 C10 13 13 7 18 2" },
];

const QUICK_PROFILES: {
  id: string;
  title: string;
  subtitle: string;
  preset: CurvePresetId;
  dz: number;
  outer: number;
  gate: "Circular" | "Square";
  rawBypass: boolean;
}[] = [
  { id: "fps", title: "FPS Precision", subtitle: "Fine · 4% DZ · Circular", preset: "fine", dz: 4, outer: 98, gate: "Circular", rawBypass: false },
  { id: "rl", title: "Rocket League", subtitle: "Quick · 5% DZ · Square", preset: "quick", dz: 5, outer: 96, gate: "Square", rawBypass: false },
  { id: "racing", title: "Racing Smooth", subtitle: "Smooth · 2% DZ · Circular", preset: "smooth", dz: 2, outer: 100, gate: "Circular", rawBypass: false },
  { id: "raw", title: "Raw Linear 1:1", subtitle: "Default · 0% DZ · Bypass", preset: "default", dz: 0, outer: 100, gate: "Circular", rawBypass: true },
];

type DragHandle = "p1" | "p2" | "innerDz" | "outerFull" | "antiDz" | "maxCap";

const PLOT_L = 44;
const PLOT_R = 446;
const PLOT_T = 22;
const PLOT_B = 258;
const PLOT_W = PLOT_R - PLOT_L;
const PLOT_H = PLOT_B - PLOT_T;

function pxX(pct: number): number {
  return PLOT_L + (Math.max(0, Math.min(100, pct)) / 100) * PLOT_W;
}

function pxY(pct: number): number {
  return PLOT_B - (Math.max(0, Math.min(100, pct)) / 100) * PLOT_H;
}

export function CurvesPage({ slot, config, variant, onChange, onApplyConfig }: CurvesPageProps) {
  const [dragging, setDragging] = useState<DragHandle | null>(null);
  const [analogStudioOpen, setAnalogStudioOpen] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [verticalLookSpeed, setVerticalLookSpeed] = useState(100);
  const [autoFixDrift, setAutoFixDrift] = useState(false);
  const [liveAxes, setLiveAxes] = useState({ lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, active: false });
  const [traceL, setTraceL] = useState<[number, number][]>([]);
  const [traceR, setTraceR] = useState<[number, number][]>([]);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  const ch = config.selectedCurveChannel;
  const curve = config.curves[ch];
  const chMeta = CHANNELS.find((c) => c.id === ch) ?? CHANNELS[0];

  useEffect(() => {
    let raf = 0;
    const poll = () => {
      const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p) => p !== null);
      if (pad) {
        const lx = pad.axes[0] ?? 0;
        const ly = pad.axes[1] ?? 0;
        const rx = pad.axes[2] ?? 0;
        const ry = pad.axes[3] ?? 0;
        const lt = pad.buttons[6]?.value ?? 0;
        const rt = pad.buttons[7]?.value ?? 0;
        setLiveAxes({ lx, ly, rx, ry, lt, rt, active: true });
        if (Math.hypot(lx, ly) > 0.12) {
          setTraceL((prev) => [...prev.slice(-60), [lx, ly]]);
        }
        if (Math.hypot(rx, ry) > 0.12) {
          setTraceR((prev) => [...prev.slice(-60), [rx, ry]]);
        }
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, []);

  function updateCurve(patch: Partial<typeof curve>) {
    onChange((prev) => {
      const nextCurve = { ...prev.curves[ch], ...patch };
      nextCurve.splineNodes = [
        { x: 0, y: 0 },
        { x: nextCurve.p1x / 100, y: nextCurve.p1y / 100 },
        { x: nextCurve.p2x / 100, y: nextCurve.p2y / 100 },
        { x: 1, y: 1 },
      ];
      const nextCurves = { ...prev.curves, [ch]: nextCurve };
      if (prev.linkSticks && (ch === "l_stick" || ch === "r_stick")) {
        nextCurves.l_stick = { ...nextCurve };
        nextCurves.r_stick = { ...nextCurve };
      }
      return {
        ...prev,
        curves: nextCurves,
        dirtyCount: prev.dirtyCount + 1,
      };
    });
  }

  function applyPreset(presetId: CurvePresetId) {
    playCue("button");
    if (presetId === "slow") {
      updateCurve({ preset: "slow", p1x: 42, p1y: 22, p2x: 76, p2y: 56 });
      return;
    }
    const p = CURVE_PRESETS[presetId] ?? CURVE_PRESETS.default;
    updateCurve({ preset: presetId, p1x: p.p1x, p1y: p.p1y, p2x: p.p2x, p2y: p.p2y });
  }

  function evalResponse(inputPct: number): number {
    if (config.rawBypass) return inputPct;
    const dz = curve.innerDeadzone;
    const outer = Math.max(dz + 10, curve.outerFull);
    if (inputPct <= dz) return 0;
    if (inputPct >= outer) return curve.maxCap;
    const norm = ((inputPct - dz) / (outer - dz)) * 100;
    const pts: [number, number][] = [
      [0, curve.antiDeadzone],
      [curve.p1x, curve.p1y],
      [curve.p2x, curve.p2y],
      [100, curve.maxCap],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      if (norm >= x0 && norm <= x1) {
        const t = x1 === x0 ? 0 : (norm - x0) / (x1 - x0);
        return Math.round(y0 + t * (y1 - y0));
      }
    }
    return Math.round(norm);
  }

  function beginDrag(handle: DragHandle, e: PointerEvent<Element>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(handle);
  }

  function applyPointerCoord(clientX: number, clientY: number) {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * 484;
    const svgY = ((clientY - rect.top) / rect.height) * 290;
    const pctX = Math.round(Math.max(0, Math.min(100, ((svgX - PLOT_L) / PLOT_W) * 100)));
    const pctY = Math.round(Math.max(0, Math.min(100, ((PLOT_B - svgY) / PLOT_H) * 100)));

    if (dragging === "innerDz") {
      const clamped = Math.max(0, Math.min(40, Math.min(pctX, curve.outerFull - 20)));
      updateCurve({ innerDeadzone: clamped });
    } else if (dragging === "outerFull") {
      const clamped = Math.max(60, Math.min(100, Math.max(pctX, curve.innerDeadzone + 20)));
      updateCurve({ outerFull: clamped });
    } else if (dragging === "antiDz") {
      updateCurve({ antiDeadzone: Math.max(0, Math.min(35, pctY)) });
    } else if (dragging === "maxCap") {
      updateCurve({ maxCap: Math.max(50, Math.min(100, pctY)) });
    } else if (dragging === "p1") {
      const x = Math.max(5, Math.min(curve.p2x - 6, pctX));
      updateCurve({ preset: "fine", p1x: x, p1y: pctY });
    } else if (dragging === "p2") {
      const x = Math.max(curve.p1x + 6, Math.min(95, pctX));
      updateCurve({ preset: "fine", p2x: x, p2y: pctY });
    }
  }

  function handlePointerMove(e: PointerEvent<SVGSVGElement>) {
    applyPointerCoord(e.clientX, e.clientY);
  }

  function endDrag() {
    if (dragging) {
      playCue("button");
      setDragging(null);
    }
  }

  useEffect(() => {
    if (!dragging) return;
    const onWinMove = (ev: globalThis.PointerEvent) => {
      applyPointerCoord(ev.clientX, ev.clientY);
    };
    const onWinUp = () => {
      playCue("button");
      setDragging(null);
    };
    window.addEventListener("pointermove", onWinMove);
    window.addEventListener("pointerup", onWinUp);
    window.addEventListener("pointercancel", onWinUp);
    return () => {
      window.removeEventListener("pointermove", onWinMove);
      window.removeEventListener("pointerup", onWinUp);
      window.removeEventListener("pointercancel", onWinUp);
    };
  }, [dragging, curve, ch]);

  async function handleShareCurve() {
    playCue("enter");
    const code = await backend.encodeAnalogStudioCode({
      nodes: curve.splineNodes,
      inner_deadzone: curve.innerDeadzone,
      outer_cap: curve.outerFull,
      deadzone_shape: curve.deadzoneShape,
      anti_deadzone_radial: curve.antiDeadzone,
      anti_deadzone_axial: curve.antiDeadzoneAxial,
      gate_morph: curve.gateMorph,
      rotation_deg: curve.rotationDeg,
      angle_snap: curve.angleSnap,
      smoothing: curve.smoothing,
      invert_x: curve.invertX,
      invert_y: curve.invertY,
      sniper_scale: curve.sniperScale,
      auto_sprint_threshold: curve.autoSprintThreshold,
      rapid_trigger_actuation_mm: config.rapidTriggerMm.rtActuation,
      rapid_trigger_reset_mm: config.rapidTriggerMm.rtRelease,
      dual_stage_threshold: curve.dualStageThreshold,
    });
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    setShareNote(`Copied X20C1 code (${code.slice(0, 18)}...)`);
  }

  const samplePoints: string[] = [];
  for (let x = 0; x <= 100; x += 2) {
    samplePoints.push(`${pxX(x).toFixed(1)},${pxY(evalResponse(x)).toFixed(1)}`);
  }
  const polyLinePts = samplePoints.join(" ");
  const areaPts = `${pxX(0)},${PLOT_B} ${polyLinePts} ${pxX(100)},${PLOT_B}`;

  const span = Math.max(10, curve.outerFull - curve.innerDeadzone);
  const p1PlotX = pxX(curve.innerDeadzone + (curve.p1x / 100) * span);
  const p1PlotY = pxY(curve.p1y);
  const p2PlotX = pxX(curve.innerDeadzone + (curve.p2x / 100) * span);
  const p2PlotY = pxY(curve.p2y);
  const dzX = pxX(curve.innerDeadzone);
  const outerX = pxX(curve.outerFull);
  const antiY = pxY(curve.antiDeadzone);
  const maxCapY = pxY(curve.maxCap);

  return (
    <div
      data-testid="curves-workbench"
      style={{
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "6px 28px 10px",
        display: "grid",
        gridTemplateColumns: "1.06fr 0.94fr",
        gap: 14,
      }}
    >
      {/* LEFT CARD: Curve Editor matching V0.027 Image 8 */}
      <section
        className={cardCls}
        style={{
          borderRadius: 18,
          padding: "16px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          minHeight: 0,
        }}
      >
        {/* Header Row */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 19, fontWeight: 700, color: "#FFFFFF" }}>{chMeta.heading}</div>
            <div style={{ fontSize: 11.5, color: "rgba(182, 200, 228, 0.78)" }}>
              {CURVE_PRESETS[curve.preset]?.label ?? "Custom"} curve · {curve.innerDeadzone > 0 || curve.outerFull < 100 ? "Modified" : "Unmodified"}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              onClick={() => void handleShareCurve()}
              className={chipCls}
              style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}
            >
              Share Curve
            </button>
            <button
              type="button"
              onClick={() =>
                updateCurve({
                  preset: "default",
                  p1x: 33,
                  p1y: 33,
                  p2x: 67,
                  p2y: 67,
                  innerDeadzone: 0,
                  outerFull: 100,
                  antiDeadzone: 0,
                  maxCap: 100,
                })
              }
              className={chipCls}
              style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}
            >
              Reset curve
            </button>
          </div>
        </div>

        {/* 4 Channel Tabs */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
          {CHANNELS.map((c) => (
            <button
              key={c.id}
              type="button"
              data-testid={`curve-channel-${c.id}`}
              onClick={() => {
                playCue("nav");
                onChange((prev) => ({ ...prev, selectedCurveChannel: c.id }));
              }}
              className={ch === c.id ? activeChipCls : chipCls}
              style={{ height: 32, fontSize: 12.5, borderRadius: 9 }}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* 5 Curve Preset Buttons with Mini SVG Curves */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
          {CURVE_FIVE_PRESETS.map((p) => {
            const active = curve.preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={active ? activeChipCls : chipCls}
                style={{ height: 30, fontSize: 11.5, borderRadius: 8, gap: 6 }}
              >
                <svg width="20" height="16" viewBox="0 0 20 16" fill="none">
                  <path d={p.path} stroke={active ? "#FFFFFF" : "#7DB6FF"} strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>

        {/* Interactive Graph SVG with Red DZ, Green Outer Cap, 2 Orange Y Handles, P1 & P2 */}
        <div
          className={subCls}
          style={{
            flex: 1,
            minHeight: 225,
            borderRadius: 14,
            padding: "8px 10px 4px",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <svg
            ref={svgRef}
            viewBox="0 0 484 290"
            data-testid="curve-svg-graph"
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{ width: "100%", height: "100%", touchAction: "none", userSelect: "none" }}
          >
            {[0, 25, 50, 75, 100].map((v) => (
              <g key={v}>
                <line x1={PLOT_L} y1={pxY(v)} x2={PLOT_R} y2={pxY(v)} stroke="rgba(148,180,224,0.14)" strokeWidth="1" />
                <line x1={pxX(v)} y1={PLOT_T} x2={pxX(v)} y2={PLOT_B} stroke="rgba(148,180,224,0.12)" strokeWidth="1" />
                <text x={PLOT_L - 8} y={pxY(v) + 4} textAnchor="end" fill="#9EB0CE" fontSize="10">{v}</text>
                <text x={pxX(v)} y={PLOT_B + 16} textAnchor="middle" fill="#9EB0CE" fontSize="10">{v}</text>
              </g>
            ))}

            <text x={PLOT_L} y={13} fill="#C4D5EE" fontSize="9.5" fontWeight="700">OUTPUT %</text>
            <text x={(PLOT_L + PLOT_R) / 2} y={286} textAnchor="middle" fill="#C4D5EE" fontSize="9.5" fontWeight="700">INPUT %</text>

            <line x1={PLOT_L} y1={PLOT_B} x2={PLOT_R} y2={PLOT_T} stroke="rgba(164,186,220,0.3)" strokeDasharray="5 5" strokeWidth="1.2" />

            {curve.innerDeadzone > 0 && (
              <rect x={PLOT_L} y={PLOT_T} width={Math.max(0, dzX - PLOT_L)} height={PLOT_H} fill="rgba(248, 113, 113, 0.16)" />
            )}
            {curve.outerFull < 100 && (
              <rect x={outerX} y={PLOT_T} width={Math.max(0, PLOT_R - outerX)} height={PLOT_H} fill="rgba(52, 211, 153, 0.14)" />
            )}

            <polygon points={areaPts} fill="rgba(78, 156, 255, 0.16)" />
            <polyline
              points={polyLinePts}
              fill="none"
              stroke={config.rawBypass ? "#94A3B8" : "#67B5FF"}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* P1 & P2 Nodes */}
            <g data-testid="curve-handle-p1" onPointerDown={(e) => beginDrag("p1", e)} style={{ cursor: "grab" }}>
              <circle cx={p1PlotX} cy={p1PlotY} r="15" fill="transparent" />
              <circle cx={p1PlotX} cy={p1PlotY} r={dragging === "p1" ? 9 : 7.5} fill="#8CC5FF" stroke="#FFFFFF" strokeWidth="2.5" />
            </g>
            <g data-testid="curve-handle-p2" onPointerDown={(e) => beginDrag("p2", e)} style={{ cursor: "grab" }}>
              <circle cx={p2PlotX} cy={p2PlotY} r="15" fill="transparent" />
              <circle cx={p2PlotX} cy={p2PlotY} r={dragging === "p2" ? 9 : 7.5} fill="#FFFFFF" stroke="#8CC5FF" strokeWidth="2.5" />
            </g>

            {/* Draggable RED Inner Deadzone Handle (full-height hit strip + bottom pill) */}
            <g data-testid="dz-handle-inner" onPointerDown={(e) => beginDrag("innerDz", e)} style={{ cursor: "ew-resize" }}>
              <rect x={dzX - 14} y={PLOT_T} width="28" height={PLOT_H + 14} fill="transparent" />
              <line x1={dzX} y1={PLOT_T} x2={dzX} y2={PLOT_B} stroke="rgba(248, 113, 113, 0.65)" strokeDasharray="3 3" strokeWidth="1.4" />
              <rect x={dzX - 5} y={PLOT_B - 10} width="10" height="20" rx="5" fill="#F87171" stroke="#FFFFFF" strokeWidth="1.6" />
            </g>

            {/* Draggable GREEN Outer Cap Handle (full-height hit strip + bottom pill) */}
            <g data-testid="dz-handle-outer" onPointerDown={(e) => beginDrag("outerFull", e)} style={{ cursor: "ew-resize" }}>
              <rect x={outerX - 14} y={PLOT_T} width="28" height={PLOT_H + 14} fill="transparent" />
              <line x1={outerX} y1={PLOT_T} x2={outerX} y2={PLOT_B} stroke="rgba(52, 211, 153, 0.65)" strokeDasharray="3 3" strokeWidth="1.4" />
              <rect x={outerX - 5} y={PLOT_B - 10} width="10" height="20" rx="5" fill="#34D399" stroke="#FFFFFF" strokeWidth="1.6" />
            </g>

            {/* Draggable ORANGE Y-Cap & Anti-Deadzone Handles on Right Edge (V0.027 Image 8) */}
            <g data-testid="dz-handle-maxcap" onPointerDown={(e) => beginDrag("maxCap", e)} style={{ cursor: "ns-resize" }}>
              <rect x={PLOT_R + 4} y={maxCapY - 10} width="24" height="20" fill="transparent" />
              <rect x={PLOT_R + 8} y={maxCapY - 4} width="16" height="8" rx="4" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.4" />
            </g>
            <g data-testid="dz-handle-antidz" onPointerDown={(e) => beginDrag("antiDz", e)} style={{ cursor: "ns-resize" }}>
              <rect x={PLOT_R + 4} y={antiY - 10} width="24" height="20" fill="transparent" />
              <rect x={PLOT_R + 8} y={antiY - 4} width="16" height="8" rx="4" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.4" />
            </g>
          </svg>
        </div>

        {/* Summary Line */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: "#A9B6C8" }}>
          <span>
            P1 ({curve.p1x}% &#x2192; {curve.p1y}%) · P2 ({curve.p2x}% &#x2192; {curve.p2y}%) · 50% Push = {evalResponse(50)}% Out
          </span>
          <span style={{ color: "#93C5FD", fontWeight: 600 }}>
            {shareNote ?? (liveAxes.active ? "Live trace active" : "Live trace ready")}
          </span>
        </div>

        {/* 2x2 Precision Sliders matching V0.027 Image 8 */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 16px" }}>
          <CurveSlider label="Inner deadzone" value={curve.innerDeadzone} min={0} max={40} unit="%" accent="#60A5FA" testId="curve-dz-readout" onChange={(v) => updateCurve({ innerDeadzone: v })} />
          <CurveSlider label="Outer full output" value={curve.outerFull} min={60} max={100} unit="%" accent="#60A5FA" testId="curve-outer-readout" onChange={(v) => updateCurve({ outerFull: v })} />
          <CurveSlider label="Anti-deadzone" value={curve.antiDeadzone} min={0} max={35} unit="%" accent="#60A5FA" onChange={(v) => updateCurve({ antiDeadzone: v })} />
          <CurveSlider label="Max output cap" value={curve.maxCap} min={50} max={100} unit="%" accent="#60A5FA" onChange={(v) => updateCurve({ maxCap: v })} />
        </div>
      </section>

      {/* RIGHT COLUMN: Top LIVE ANALOG TELEMETRY + Bottom ANALOG QUICK TUNING (1:1 V0.027 Image 8) */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
        {/* Top Card: LIVE ANALOG TELEMETRY */}
        <section
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
              LIVE ANALOG TELEMETRY
            </span>
            <button
              type="button"
              onClick={() => {
                setTraceL([]);
                setTraceR([]);
              }}
              className={chipCls}
              style={{ height: 24, padding: "0 10px", fontSize: 11 }}
            >
              Clear Trace
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 0.72fr", gap: 10 }}>
            <StickScope label="LEFT STICK" x={liveAxes.lx} y={liveAxes.ly} trace={traceL} subCls={subCls} />
            <StickScope label="RIGHT STICK" x={liveAxes.rx} y={liveAxes.ry} trace={traceR} subCls={subCls} />
            <div className={subCls} style={{ borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#93B4E8" }}>TRIGGERS</div>
              <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, alignItems: "end", padding: "4px 6px" }}>
                {[
                  { lbl: "LT", val: liveAxes.lt },
                  { lbl: "RT", val: liveAxes.rt },
                ].map((tr) => (
                  <div key={tr.lbl} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%" }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: "#CBD8EE" }}>{tr.lbl}</span>
                    <div style={{ flex: 1, width: 22, minHeight: 80, borderRadius: 6, background: "rgba(5, 10, 22, 0.72)", border: "1px solid rgba(138, 175, 235, 0.18)", display: "flex", alignItems: "flex-end", overflow: "hidden" }}>
                      <div style={{ width: "100%", height: `${Math.round(tr.val * 100)}%`, background: "#3B82F6" }} />
                    </div>
                    <span style={{ fontSize: 10, color: "#8DA4C7" }}>
                      {tr.val > 0.02 ? `${Math.round(tr.val * 100)}%` : "Idle"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
            {[
              { k: "SOURCE", v: liveAxes.active ? "XInput Live" : "Standby · Ready" },
              { k: "L / R DRIFT", v: liveAxes.active ? `${(Math.hypot(liveAxes.lx, liveAxes.ly) * 100).toFixed(1)}%` : "Release to read" },
              { k: "CIRCULARITY", v: `L ${Math.min(100, traceL.length * 2)}% swept` },
              { k: "SNAPBACK PEAK", v: "0.0% (0)" },
            ].map((cell) => (
              <div key={cell.k} className={subCls} style={{ borderRadius: 10, padding: "7px 10px" }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, color: "#7AA8E8" }}>{cell.k}</div>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: "#EDF2F8", marginTop: 2 }}>{cell.v}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom Card: ANALOG QUICK TUNING + Analog Studio Go Advanced > */}
        <section
          className={cardCls}
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 18,
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 10,
            overflowY: "auto",
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.04em", color: "#EDF2F8" }}>
            ANALOG QUICK TUNING
          </div>

          {/* Gate & Shape pills */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.25fr", gap: 8 }}>
            <div className={subCls} style={{ borderRadius: 10, padding: "6px 10px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 11.5, color: "#A9B6C8" }}>Gate</span>
              <div style={{ display: "flex", gap: 4 }}>
                {(["Circular", "Square"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, gate: g, dirtyCount: prev.dirtyCount + 1 }))}
                    className={config.gate === g ? activeChipCls : chipCls}
                    style={{ height: 24, padding: "0 10px", fontSize: 11 }}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className={subCls} style={{ borderRadius: 10, padding: "6px 10px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 11.5, color: "#A9B6C8" }}>Shape</span>
              <div style={{ display: "flex", gap: 4 }}>
                {(["Radial", "Axial", "Hybrid"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => updateCurve({ deadzoneShape: s.toLowerCase() as typeof curve.deadzoneShape })}
                    className={curve.deadzoneShape === s.toLowerCase() ? activeChipCls : chipCls}
                    style={{ height: 24, padding: "0 9px", fontSize: 11 }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Vertical look speed + Velocity smoothing */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <CurveSlider label="Vertical look speed" value={verticalLookSpeed} min={50} max={150} unit="%" accent="#60A5FA" onChange={setVerticalLookSpeed} />
            <CurveSlider label="Velocity smoothing" value={Math.round(curve.smoothing * 100)} min={0} max={100} unit="%" accent="#60A5FA" onChange={(v) => updateCurve({ smoothing: v / 100 })} />
          </div>

          {/* 5 Toggles matching V0.027 Image 8 */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            <QuickSwitch label="Auto-fix drift" checked={autoFixDrift} onToggle={() => setAutoFixDrift((v) => !v)} />
            <QuickSwitch label="Link L & R" checked={config.linkSticks} onToggle={() => onChange((prev) => ({ ...prev, linkSticks: !prev.linkSticks }))} />
            <QuickSwitch label="Raw 1:1 bypass" checked={config.rawBypass} onToggle={() => onChange((prev) => ({ ...prev, rawBypass: !prev.rawBypass, dirtyCount: prev.dirtyCount + 1 }))} />
            <QuickSwitch label="Invert Y" checked={config.invertY} onToggle={() => onChange((prev) => ({ ...prev, invertY: !prev.invertY, dirtyCount: prev.dirtyCount + 1 }))} />
            <QuickSwitch label="Swap L/R" checked={config.swapSticks} onToggle={() => onChange((prev) => ({ ...prev, swapSticks: !prev.swapSticks, dirtyCount: prev.dirtyCount + 1 }))} />
          </div>

          {/* 4 Quick Profile Buttons */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
            {QUICK_PROFILES.map((qp) => (
              <button
                key={qp.id}
                type="button"
                onClick={() => {
                  playCue("enter");
                  const p = CURVE_PRESETS[qp.preset];
                  onChange((prev) => ({
                    ...prev,
                    gate: qp.gate,
                    rawBypass: qp.rawBypass,
                    curves: {
                      ...prev.curves,
                      [ch]: {
                        ...prev.curves[ch],
                        preset: qp.preset,
                        p1x: p.p1x,
                        p1y: p.p1y,
                        p2x: p.p2x,
                        p2y: p.p2y,
                        innerDeadzone: qp.dz,
                        outerFull: qp.outer,
                      },
                    },
                    dirtyCount: prev.dirtyCount + 1,
                  }));
                }}
                className={subCls}
                style={{
                  padding: "8px 11px",
                  borderRadius: 10,
                  textAlign: "left",
                  cursor: "pointer",
                  border: "1px solid rgba(138, 175, 235, 0.18)",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: "#FFFFFF" }}>{qp.title}</div>
                <div style={{ fontSize: 10.5, color: "#9BB0CC", marginTop: 1 }}>{qp.subtitle}</div>
              </button>
            ))}
          </div>

          {/* Analog Studio Go Advanced > Footer Bar */}
          <div
            className={subCls}
            style={{
              borderRadius: 12,
              padding: "9px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              borderLeft: "3px solid #3B82F6",
            }}
          >
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#FFFFFF" }}>Analog Studio</div>
              <div style={{ fontSize: 10.5, color: "#9BB0CC" }}>
                10-pt splines · Gate morph · Rapid-trigger · SOCD · X20C1 codes
              </div>
            </div>
            <button
              type="button"
              data-testid="open-analog-studio-btn"
              onClick={() => {
                playCue("enter");
                setAnalogStudioOpen(true);
              }}
              className="x20-btn-primary x20-btn-sm"
              style={{ height: 30, padding: "0 14px", fontSize: 11.5 }}
            >
              Go Advanced &gt;
            </button>
          </div>
        </section>
      </div>

      {/* Full 3-Column Analog Studio Modal */}
      {analogStudioOpen && (
        <AnalogStudioModal
          slot={slot}
          config={config}
          variant={variant}
          onChange={onChange}
          onApplyConfig={onApplyConfig}
          onClose={() => setAnalogStudioOpen(false)}
        />
      )}
    </div>
  );
}

function StickScope({
  label,
  x,
  y,
  trace,
  subCls,
}: {
  label: string;
  x: number;
  y: number;
  trace: [number, number][];
  subCls: string;
}) {
  return (
    <div className={subCls} style={{ borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <div style={{ alignSelf: "flex-start", fontSize: 10, fontWeight: 700, color: "#93B4E8" }}>{label}</div>
      <svg viewBox="0 0 110 110" style={{ width: 92, height: 92 }}>
        <circle cx="55" cy="55" r="46" fill="rgba(5, 10, 22, 0.72)" stroke="rgba(138, 175, 235, 0.25)" strokeWidth="1.2" />
        <line x1="9" y1="55" x2="101" y2="55" stroke="rgba(138, 175, 235, 0.14)" />
        <line x1="55" y1="9" x2="55" y2="101" stroke="rgba(138, 175, 235, 0.14)" />
        {trace.map(([tx, ty], i) => (
          <circle key={i} cx={55 + tx * 44} cy={55 + ty * 44} r="1.5" fill="#60A5FA" opacity="0.55" />
        ))}
        <circle cx={55 + x * 44} cy={55 + y * 44} r="4.5" fill="#60A5FA" stroke="#FFFFFF" strokeWidth="1.5" />
      </svg>
      <div style={{ fontSize: 10.5, color: "#8DA4C7" }}>
        {Math.hypot(x, y) > 0.05
          ? `X ${(x * 100).toFixed(0)}% · Y ${(y * 100).toFixed(0)}%`
          : "Ready · Move stick around edge"}
      </div>
    </div>
  );
}

function QuickSwitch({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        playCue("button");
        onToggle();
      }}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        background: "transparent",
        border: "none",
        color: "#DCEBFF",
        fontSize: 11.5,
        cursor: "pointer",
        padding: "2px 0",
      }}
    >
      <span
        style={{
          width: 30,
          height: 17,
          borderRadius: 999,
          padding: 2,
          background: checked ? "#3B82F6" : "rgba(255, 255, 255, 0.16)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: checked ? "flex-end" : "flex-start",
          flexShrink: 0,
        }}
      >
        <span style={{ width: 13, height: 13, borderRadius: "50%", background: "#FFFFFF" }} />
      </span>
      <span style={{ whiteSpace: "nowrap" }}>{label}</span>
    </button>
  );
}

function CurveSlider({
  label,
  value,
  min,
  max,
  unit,
  accent,
  testId,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  accent: string;
  testId?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
        <span style={{ color: "#CBD8EE" }}>{label}</span>
        <strong data-testid={testId} style={{ color: "#FFFFFF" }}>{value}{unit}</strong>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ accentColor: accent, width: "100%", cursor: "pointer" }}
      />
    </label>
  );
}
