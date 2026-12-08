import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import {
  backend,
  buildAnalogChannelPayload,
  buildPcModeConfigPayload,
  buildStudioApplyPayload,
  type AnalogStudioChannelPayload,
  type PlayerSlot,
} from "../bridge";
import { playCue } from "../audio";
import { useLiveGamepad } from "../hooks/useLiveGamepad";
import { useEscapeLayer } from "../lib/escapeStack";
import type {
  ChannelCurveConfig,
  CurveChannelId,
  SplinePoint,
  StudioConfigState,
} from "../views/studio/studioConfig";

type LabTab = "l_stick" | "r_stick" | "lt" | "rt" | "competitive";

const ARCHETYPES: { id: string; label: string; nodes: SplinePoint[] }[] = [
  { id: "linear", label: "Linear", nodes: [{ x: 0, y: 0 }, { x: 0.33, y: 0.33 }, { x: 0.67, y: 0.67 }, { x: 1, y: 1 }] },
  { id: "precision", label: "Precision", nodes: [{ x: 0, y: 0 }, { x: 0.3, y: 0.14 }, { x: 0.65, y: 0.44 }, { x: 1, y: 1 }] },
  { id: "aggressive", label: "Aggressive", nodes: [{ x: 0, y: 0 }, { x: 0.25, y: 0.42 }, { x: 0.6, y: 0.78 }, { x: 1, y: 1 }] },
  { id: "scurve", label: "S-Curve", nodes: [{ x: 0, y: 0 }, { x: 0.25, y: 0.14 }, { x: 0.5, y: 0.5 }, { x: 0.75, y: 0.86 }, { x: 1, y: 1 }] },
  { id: "dualzone", label: "Dual-Zone", nodes: [{ x: 0, y: 0 }, { x: 0.45, y: 0.28 }, { x: 0.78, y: 0.52 }, { x: 0.9, y: 0.84 }, { x: 1, y: 1 }] },
  { id: "exponential", label: "Exponential", nodes: [{ x: 0, y: 0 }, { x: 0.35, y: 0.12 }, { x: 0.7, y: 0.48 }, { x: 1, y: 1 }] },
];

export function evaluateSplineJS(rawNodes: SplinePoint[], xInput: number): number {
  const x = Math.max(0, Math.min(1, xInput));
  const pts = [...rawNodes].sort((a, b) => a.x - b.x);
  if (pts.length < 2) return x;
  if (pts[0].x > 0) pts.unshift({ x: 0, y: 0 });
  if (pts[pts.length - 1].x < 1) pts.push({ x: 1, y: 1 });
  const n = pts.length;
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h[i] = Math.max(1e-5, pts[i + 1].x - pts[i].x);
    d[i] = (pts[i + 1].y - pts[i].y) / h[i];
  }
  const m: number[] = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] = d[i - 1] * d[i] <= 0 ? 0 : 0.5 * (d[i - 1] + d[i]);
  }
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const norm = Math.hypot(a, b);
      if (norm > 3) {
        const tau = 3 / norm;
        m[i] = tau * a * d[i];
        m[i + 1] = tau * b * d[i];
      }
    }
  }
  let seg = 0;
  for (let i = 0; i < n - 1; i++) {
    if (x >= pts[i].x && x <= pts[i + 1].x) {
      seg = i;
      break;
    }
  }
  const t = Math.max(0, Math.min(1, (x - pts[seg].x) / h[seg]));
  const t2 = t * t;
  const t3 = t2 * t;
  const y =
    (2 * t3 - 3 * t2 + 1) * pts[seg].y +
    (t3 - 2 * t2 + t) * h[seg] * m[seg] +
    (-2 * t3 + 3 * t2) * pts[seg + 1].y +
    (t3 - t2) * h[seg] * m[seg + 1];
  return Math.max(0, Math.min(1, y));
}

/**
 * 1:1 mirror of Rust x20_protocol::analog_studio::process_stick_sample
 * plus sniper scale and adaptive velocity smoothing preview.
 */
export function evaluateStickDspJS(
  rawX: number,
  rawY: number,
  ch: ChannelCurveConfig,
  nodes: SplinePoint[],
  rawBypass: boolean,
  options?: { sniperActive?: boolean }
): { outX: number; outY: number; rawMag: number; outMag: number } {
  let x = Math.max(-1, Math.min(1, rawX));
  let y = Math.max(-1, Math.min(1, rawY));
  const rawMag = Math.min(1, Math.hypot(x, y));

  if (rawBypass) {
    return { outX: x, outY: y, rawMag, outMag: rawMag };
  }

  if (ch.invertX) x = -x;
  if (ch.invertY) y = -y;

  const rotDeg = ch.rotationDeg ?? 0;
  if (Math.abs(rotDeg) > 0.01) {
    const rad = (rotDeg * Math.PI) / 180;
    const s = Math.sin(rad);
    const c = Math.cos(rad);
    const rx = x * c - y * s;
    const ry = x * s + y * c;
    x = rx;
    y = ry;
  }

  const dz = Math.max(0, Math.min(0.45, (ch.innerDeadzone ?? 0) / 100));
  const outer = Math.max(dz + 0.1, Math.min(1, (ch.outerFull ?? 100) / 100));
  const shape = ch.deadzoneShape ?? "radial";

  if (shape === "axial") {
    x =
      Math.abs(x) <= dz
        ? 0
        : Math.sign(x) * evaluateSplineJS(nodes, Math.max(0, Math.min(1, (Math.abs(x) - dz) / (outer - dz))));
    y =
      Math.abs(y) <= dz
        ? 0
        : Math.sign(y) * evaluateSplineJS(nodes, Math.max(0, Math.min(1, (Math.abs(y) - dz) / (outer - dz))));
  } else {
    const mag = Math.hypot(x, y);
    if (mag <= dz || mag < 1e-5) {
      x = 0;
      y = 0;
    } else {
      const norm = Math.max(0, Math.min(1, (mag - dz) / (outer - dz)));
      const curved = evaluateSplineJS(nodes, norm);
      const anti = Math.max(0, Math.min(0.35, (ch.antiDeadzone ?? 0) / 100));
      const boosted = Math.max(0, Math.min(1, anti + curved * (1 - anti)));
      x = (x / mag) * boosted;
      y = (y / mag) * boosted;
      if (shape === "hybrid") {
        const ax = dz * 0.5;
        if (Math.abs(x) < ax) x = 0;
        if (Math.abs(y) < ax) y = 0;
      }
    }
  }

  const axialAnti = Math.max(0, Math.min(0.35, (ch.antiDeadzoneAxial ?? 0) / 100));
  if (axialAnti > 0) {
    if (Math.abs(x) > 1e-4) {
      x = Math.sign(x) * Math.min(1, axialAnti + Math.abs(x) * (1 - axialAnti));
    }
    if (Math.abs(y) > 1e-4) {
      y = Math.sign(y) * Math.min(1, axialAnti + Math.abs(y) * (1 - axialAnti));
    }
  }

  const gm = Math.max(0, Math.min(1, (ch.gateMorph ?? 0) / 100));
  if (gm > 0) {
    const mag = Math.hypot(x, y);
    const maxAxis = Math.max(Math.abs(x), Math.abs(y));
    if (mag > 1e-5 && maxAxis > 1e-5) {
      const squareGain = Math.min(Math.SQRT2, mag / maxAxis);
      const factor = 1 + gm * (squareGain - 1);
      x = Math.max(-1, Math.min(1, x * factor));
      y = Math.max(-1, Math.min(1, y * factor));
    }
  }

  const magAfter = Math.hypot(x, y);
  const snap = ch.angleSnap ?? "off";
  if (magAfter > 1e-4 && snap !== "off") {
    const step = snap === "four_way" ? Math.PI / 2 : Math.PI / 4;
    const angle = Math.atan2(y, x);
    const snapped = Math.round(angle / step) * step;
    if (Math.abs(angle - snapped) < 0.22) {
      x = Math.cos(snapped) * magAfter;
      y = Math.sin(snapped) * magAfter;
    }
  }

  if (options?.sniperActive && (ch.sniperScale ?? 0.55) < 0.995) {
    const scale = Math.max(0.15, Math.min(1, ch.sniperScale ?? 0.55));
    x *= scale;
    y *= scale;
  }

  const outX = Math.max(-1, Math.min(1, x));
  const outY = Math.max(-1, Math.min(1, y));
  return { outX, outY, rawMag, outMag: Math.min(1, Math.hypot(outX, outY)) };
}

interface AnalogStudioModalProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onClose: () => void;
  onApplyConfig?: () => void;
  variant?: "v027" | "ps5";
}

/**
 * Full-screen 3-Column Analog Studio:
 * Column 1: 10-Point Fritsch-Carlson Spline Designer + 6 Archetypes + Node Chips + X20C1 Code Deck
 * Column 2: Live DSP Signal Pipeline (Radial/Axial/Hybrid DZ, Anti-DZ, Gate Morph, Rotation, Angle Snap, Smoothing, Invert, SOCD, Sniper, Auto-Sprint, Trigger Rapid-Trigger & Dual-Stage)
 * Column 3: Live Hardware + Drag Dual-Dot Vector Scope / Trigger Scope + 6-Tile Telemetry Matrix + Bypass
 */
export function AnalogStudioModal({
  slot,
  config,
  onChange,
  onClose,
  onApplyConfig,
  variant = "ps5",
}: AnalogStudioModalProps) {
  const [tab, setTab] = useState<LabTab>(config.selectedCurveChannel);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [shareCode, setShareCode] = useState("");
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [busyPcMode, setBusyPcMode] = useState(false);
  const [busyApply, setBusyApply] = useState(false);
  const [simStick, setSimStick] = useState<{ x: number; y: number }>({ x: 0.42, y: -0.36 });
  const [simTrigger, setSimTrigger] = useState<number>(0.55);
  const [snapbackPeak, setSnapbackPeak] = useState<number>(0);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const prevRawStickRef = useRef<{ x: number; y: number; peakMag: number }>({
    x: 0,
    y: 0,
    peakMag: 0,
  });
  const smoothedOutRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const liveGamepad = useLiveGamepad(slot.slot_index, true, 16);

  useEscapeLayer(true, onClose);

  const activeChId: CurveChannelId = tab === "competitive" ? "r_stick" : tab;
  const isTriggerTab = tab === "lt" || tab === "rt";
  const ch: ChannelCurveConfig = config.curves[activeChId];
  const nodes: SplinePoint[] =
    ch.splineNodes && ch.splineNodes.length >= 2
      ? ch.splineNodes
      : [
          { x: 0, y: 0 },
          { x: ch.p1x / 100, y: ch.p1y / 100 },
          { x: ch.p2x / 100, y: ch.p2y / 100 },
          { x: 1, y: 1 },
        ];

  // Live-sync changes to the running PC Mode runtime immediately so sliders take real effect
  useEffect(() => {
    if (!config.pcMode.enabled) return;
    const timer = window.setTimeout(() => {
      void backend.configurePcMode(buildPcModeConfigPayload(config)).catch(() => {});
    }, 35);
    return () => window.clearTimeout(timer);
  }, [config]);

  // Track physical stick snapback peaks when releasing from high deflection
  useEffect(() => {
    if (isTriggerTab || !liveGamepad.connected) return;
    const rawX = activeChId === "l_stick" ? liveGamepad.lx : liveGamepad.rx;
    const rawY = activeChId === "l_stick" ? -liveGamepad.ly : -liveGamepad.ry;
    const mag = Math.hypot(rawX, rawY);
    const prev = prevRawStickRef.current;

    if (mag > 0.65) {
      prev.peakMag = Math.max(prev.peakMag, mag);
    } else if (prev.peakMag > 0.65) {
      const dot = prev.x * rawX + prev.y * rawY;
      if (dot < -0.005 && mag > 0.04) {
        const reboundPct = Math.round(mag * 100);
        setSnapbackPeak((cur) => Math.max(cur, reboundPct));
        prev.peakMag = 0;
      } else if (mag < 0.03) {
        prev.peakMag = 0;
      }
    }
    prev.x = rawX;
    prev.y = rawY;
  }, [liveGamepad.lx, liveGamepad.ly, liveGamepad.rx, liveGamepad.ry, liveGamepad.connected, activeChId, isTriggerTab]);

  function patchChannel(patch: Partial<ChannelCurveConfig>) {
    onChange((prev) => {
      const cur = prev.curves[activeChId];
      const next = { ...cur, ...patch };
      if (patch.splineNodes && patch.splineNodes.length >= 4) {
        const sorted = [...patch.splineNodes].sort((a, b) => a.x - b.x);
        const mid1 = sorted[1];
        const mid2 = sorted[sorted.length - 2];
        next.p1x = Math.round(mid1.x * 100);
        next.p1y = Math.round(mid1.y * 100);
        next.p2x = Math.round(mid2.x * 100);
        next.p2y = Math.round(mid2.y * 100);
      }
      return {
        ...prev,
        curves: { ...prev.curves, [activeChId]: next },
        dirtyCount: prev.dirtyCount + 1,
      };
    });
  }

  function toPayload(): AnalogStudioChannelPayload {
    return buildAnalogChannelPayload(config, activeChId);
  }

  async function handleTogglePcMode() {
    playCue("enter");
    const nextEnabled = !config.pcMode.enabled;
    const nextCfg: StudioConfigState = {
      ...config,
      pcMode: { ...config.pcMode, enabled: nextEnabled },
      dirtyCount: config.dirtyCount + 1,
    };
    onChange(() => nextCfg);
    setBusyPcMode(true);
    try {
      if (nextEnabled) {
        const res = await backend.startPcModeRuntime(
          slot.slot_index,
          buildPcModeConfigPayload(nextCfg)
        );
        setStatusBanner(
          res.vigembus_detected
            ? `PC Mode DSP live on Virtual Xbox Pad (${nextCfg.pcMode.pollingHz} Hz).`
            : res.message || "PC Mode DSP started."
        );
      } else {
        await backend.stopPcModeRuntime();
        setStatusBanner("PC Mode DSP stopped. Returned to native hardware mode.");
      }
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPcMode(false);
    }
  }

  async function handleApplyNow() {
    playCue("success");
    if (onApplyConfig) {
      onApplyConfig();
      setStatusBanner("Applied curve and DSP tuning.");
      return;
    }
    setBusyApply(true);
    try {
      const report = await backend.applyStudioConfig(
        slot.slot_index,
        buildStudioApplyPayload(config)
      );
      if (config.pcMode.enabled) {
        await backend.configurePcMode(buildPcModeConfigPayload(config));
      }
      onChange((prev) => ({ ...prev, dirtyCount: 0 }));
      setStatusBanner(report.summary || "Applied Analog Studio tuning to controller.");
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyApply(false);
    }
  }

  async function handleCopyCode() {
    playCue("enter");
    const code = await backend.encodeAnalogStudioCode(toPayload());
    setShareCode(code);
    try {
      await navigator.clipboard.writeText(code);
      setShareNote("Copied genuine X20C1 code to clipboard.");
    } catch {
      setShareNote("Generated genuine X20C1 code below.");
    }
  }

  async function handleApplyCode() {
    if (!shareCode.trim()) return;
    try {
      const decoded = await backend.decodeAnalogStudioCode(shareCode.trim());
      playCue("success");
      patchChannel({
        splineNodes: decoded.nodes,
        innerDeadzone: Math.round(decoded.inner_deadzone * 100),
        outerFull: Math.round(decoded.outer_cap * 100),
        deadzoneShape: decoded.deadzone_shape,
        antiDeadzone: Math.round(decoded.anti_deadzone_radial * 100),
        antiDeadzoneAxial: Math.round(decoded.anti_deadzone_axial * 100),
        gateMorph: Math.round(decoded.gate_morph * 100),
        rotationDeg: decoded.rotation_deg,
        angleSnap: decoded.angle_snap,
        smoothing: Math.round(decoded.smoothing * 100),
        invertX: decoded.invert_x,
        invertY: decoded.invert_y,
        sniperScale: decoded.sniper_scale,
        autoSprintThreshold: decoded.auto_sprint_threshold,
        dualStageThreshold: decoded.dual_stage_threshold,
      });
      setShareNote("Applied X20C1 curve and DSP settings cleanly.");
    } catch (err) {
      playCue("error");
      setShareNote(err instanceof Error ? err.message : "Invalid X20C1 code.");
    }
  }

  function pointerToNormalized(e: PointerEvent<SVGSVGElement>): { x: number; y: number } {
    const svg = svgRef.current;
    if (!svg) return { x: 0.5, y: 0.5 };
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 420;
    const py = ((e.clientY - rect.top) / rect.height) * 240;
    const x = Math.max(0, Math.min(1, (px - 36) / 360));
    const y = Math.max(0, Math.min(1, 1 - (py - 14) / 200));
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  }

  function handleCanvasClick(e: PointerEvent<SVGSVGElement>) {
    if (dragIdx !== null || nodes.length >= 10) return;
    const { x, y } = pointerToNormalized(e);
    if (x <= 0.04 || x >= 0.96) return;
    if (nodes.some((n) => Math.abs(n.x - x) < 0.04)) return;
    playCue("button");
    patchChannel({ splineNodes: [...nodes, { x, y }].sort((a, b) => a.x - b.x) });
  }

  function handleNodeMove(e: PointerEvent<SVGSVGElement>) {
    if (dragIdx === null) return;
    const { x, y } = pointerToNormalized(e);
    const updated = nodes.map((pt, idx) => {
      if (idx !== dragIdx) return pt;
      if (idx === 0) return { x: 0, y: 0 };
      if (idx === nodes.length - 1) return { x: 1, y: 1 };
      const minX = nodes[idx - 1].x + 0.03;
      const maxX = nodes[idx + 1].x - 0.03;
      return { x: Math.max(minX, Math.min(maxX, x)), y };
    });
    patchChannel({ splineNodes: updated });
  }

  function removeNode(idx: number) {
    if (idx === 0 || idx === nodes.length - 1 || nodes.length <= 2) return;
    playCue("back");
    patchChannel({ splineNodes: nodes.filter((_, i) => i !== idx) });
  }

  function addMidpoint() {
    if (nodes.length >= 10) return;
    let bestGap = 0;
    let bestIdx = 0;
    for (let i = 0; i < nodes.length - 1; i++) {
      const gap = nodes[i + 1].x - nodes[i].x;
      if (gap > bestGap) {
        bestGap = gap;
        bestIdx = i;
      }
    }
    const mx = Number(((nodes[bestIdx].x + nodes[bestIdx + 1].x) / 2).toFixed(2));
    const my = Number(evaluateSplineJS(nodes, mx).toFixed(2));
    patchChannel({ splineNodes: [...nodes, { x: mx, y: my }].sort((a, b) => a.x - b.x) });
  }

  function smoothNodes() {
    const smoothed = nodes.map((pt, i) => {
      if (i === 0 || i === nodes.length - 1) return pt;
      const avgY = (nodes[i - 1].y + pt.y * 2 + nodes[i + 1].y) / 4;
      return { x: pt.x, y: Number(avgY.toFixed(2)) };
    });
    patchChannel({ splineNodes: smoothed });
  }

  function mirrorToOtherStick() {
    if (activeChId !== "l_stick" && activeChId !== "r_stick") return;
    const other: CurveChannelId = activeChId === "l_stick" ? "r_stick" : "l_stick";
    onChange((prev) => ({
      ...prev,
      curves: { ...prev.curves, [other]: structuredClone(prev.curves[activeChId]) },
      dirtyCount: prev.dirtyCount + 1,
    }));
    setShareNote(`Mirrored ${activeChId === "l_stick" ? "Left" : "Right"} Stick curve to opposite stick.`);
  }

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const u = i / 60;
      const y = evaluateSplineJS(nodes, u);
      const px = 36 + u * 360;
      const py = 214 - y * 200;
      pts.push(`${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`);
    }
    return pts.join(" ");
  }, [nodes]);

  const midOut = Math.round(evaluateSplineJS(nodes, 0.5) * 100);

  // Determine live hardware stick/trigger vs interactive simulated drag input
  const physicalStickX =
    activeChId === "l_stick"
      ? config.swapSticks
        ? liveGamepad.rx
        : liveGamepad.lx
      : config.swapSticks
      ? liveGamepad.lx
      : liveGamepad.rx;
  // Screen SVG +Y is down, while XInput +Y is up -> negate physical Y for scope display
  const physicalStickY =
    activeChId === "l_stick"
      ? -(config.swapSticks ? liveGamepad.ry : liveGamepad.ly)
      : -(config.swapSticks ? liveGamepad.ly : liveGamepad.ry);
  const physicalStickActive = liveGamepad.connected && Math.hypot(physicalStickX, physicalStickY) > 0.04;

  const activeInputX = physicalStickActive ? physicalStickX : simStick.x;
  const activeInputY = physicalStickActive ? physicalStickY : simStick.y;

  const sniperActive = activeChId === "r_stick" && liveGamepad.connected && liveGamepad.lt > 0.35;
  const evalStick = evaluateStickDspJS(
    activeInputX,
    activeInputY,
    ch,
    nodes,
    Boolean(config.rawBypass),
    { sniperActive }
  );

  // Adaptive velocity smoothing visual blend (only when live stick is moving)
  const smoothFactor = Math.max(0, Math.min(1, (ch.smoothing ?? 0) / 100));
  let outX = evalStick.outX;
  let outY = evalStick.outY;
  if (physicalStickActive && !config.rawBypass && smoothFactor > 0.01) {
    const prev = smoothedOutRef.current;
    const vel = Math.hypot(outX - prev.x, outY - prev.y);
    const adaptive = (1 - Math.min(0.85, vel / 0.42)) * smoothFactor * 0.85;
    const alpha = Math.max(0.12, 1 - adaptive);
    outX = prev.x + (outX - prev.x) * alpha;
    outY = prev.y + (outY - prev.y) * alpha;
  }
  smoothedOutRef.current = { x: outX, y: outY };

  const rawMag = evalStick.rawMag;
  const outMag = Math.min(1, Math.hypot(outX, outY));
  const autoSprintActive =
    activeChId === "l_stick" &&
    !config.rawBypass &&
    (ch.autoSprintThreshold ?? 0.88) < 0.995 &&
    outMag >= (ch.autoSprintThreshold ?? 0.88);

  // Trigger evaluation for LT/RT scope
  const physicalTrig = tab === "lt" ? liveGamepad.lt : liveGamepad.rt;
  const physicalTrigActive = liveGamepad.connected && physicalTrig > 0.02;
  const activeTriggerRaw = physicalTrigActive ? physicalTrig : simTrigger;
  const trigDz = Math.max(0, Math.min(0.45, ch.innerDeadzone / 100));
  const trigOuter = Math.max(trigDz + 0.1, Math.min(1, ch.outerFull / 100));
  const trigNorm =
    activeTriggerRaw <= trigDz
      ? 0
      : Math.max(0, Math.min(1, (activeTriggerRaw - trigDz) / (trigOuter - trigDz)));
  const activeTriggerOut = config.rawBypass ? activeTriggerRaw : evaluateSplineJS(nodes, trigNorm);
  const dualStagePct = Math.round((ch.dualStageThreshold ?? 0.72) * 100);
  const dualStageEngaged = activeTriggerRaw * 100 >= dualStagePct;

  // Build morphed outer gate SVG polygon (smoothly morphs circle -> square as gateMorph goes 0 -> 100%)
  const morphedGatePoints = useMemo(() => {
    const gm = Math.max(0, Math.min(1, (ch.gateMorph ?? 0) / 100));
    const outerR = Math.max(8, (ch.outerFull / 100) * 96);
    const pts: string[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const maxAxis = Math.max(Math.abs(ux), Math.abs(uy), 1e-4);
      const squareGain = Math.min(Math.SQRT2, 1 / maxAxis);
      const factor = 1 + gm * (squareGain - 1);
      const px = 120 + Math.max(-1, Math.min(1, ux * factor)) * outerR;
      const py = 120 + Math.max(-1, Math.min(1, uy * factor)) * outerR;
      pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    }
    return pts.join(" ");
  }, [ch.gateMorph, ch.outerFull]);

  const rotRad = ((ch.rotationDeg ?? 0) * Math.PI) / 180;
  const dzPx = Math.max(2, (ch.innerDeadzone / 100) * 96);
  const dzShape = ch.deadzoneShape ?? "radial";

  const modalContent = (
    <div
      data-testid="analog-studio-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Analog Studio Advanced"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 150,
        backgroundColor: "#040814",
        background: "linear-gradient(180deg, #060C1C 0%, #03060F 100%)",
        padding: "16px 24px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
      className="fx-fwoosh-in"
    >
      {/* Top Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            data-testid="analog-studio-close"
            onClick={() => {
              playCue("back");
              onClose();
            }}
            className={variant === "ps5" ? "ps5-frosted-pill" : "x20-btn"}
            style={{ height: 36, padding: "0 16px", fontSize: 13 }}
          >
            &lt; Return to Curves
          </button>

          <span
            style={{
              padding: "5px 11px",
              borderRadius: 8,
              background: "rgba(56, 189, 248, 0.18)",
              border: "1px solid rgba(56, 189, 248, 0.52)",
              color: "#7DD3FC",
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: "0.08em",
            }}
          >
            ANALOG STUDIO
          </span>

          <span style={{ fontSize: 14.5, fontWeight: 600, color: "#FFFFFF" }}>
            {slot.display_name}
          </span>

          <div style={{ display: "flex", gap: 6 }}>
            {(
              [
                { id: "l_stick", label: "Left Stick" },
                { id: "r_stick", label: "Right Stick" },
                { id: "lt", label: "LT" },
                { id: "rt", label: "RT" },
                { id: "competitive", label: "Competitive" },
              ] as { id: LabTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                data-testid={`analog-tab-${t.id}`}
                onClick={() => {
                  playCue("nav");
                  setTab(t.id);
                }}
                className={tab === t.id ? "ps5-chip-active" : "ps5-chip"}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            data-testid="analog-pcmode-badge"
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              background: config.pcMode.enabled ? "rgba(52, 211, 153, 0.15)" : "rgba(255,255,255,0.07)",
              border: `1px solid ${config.pcMode.enabled ? "rgba(52,211,153,0.45)" : "rgba(255,255,255,0.14)"}`,
              color: config.pcMode.enabled ? "#6EE7B7" : "rgba(255,255,255,0.72)",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            {config.pcMode.enabled ? "PC Mode DSP Live" : "Native Hardware Draft"}
          </span>

          <button
            type="button"
            data-testid="analog-toggle-pcmode"
            disabled={busyPcMode}
            onClick={() => void handleTogglePcMode()}
            className={config.pcMode.enabled ? "ps5-chip" : "x20-btn-primary x20-btn-sm"}
            style={{ height: 34, padding: "0 14px", fontSize: 12 }}
          >
            {busyPcMode
              ? "Switching..."
              : config.pcMode.enabled
              ? "Stop PC Mode"
              : "Enable PC Mode"}
          </button>

          <button
            type="button"
            data-testid="analog-apply-btn"
            disabled={busyApply}
            onClick={() => void handleApplyNow()}
            className="ps5-primary-pill"
            style={{ height: 34, padding: "0 16px", fontSize: 12.5, fontWeight: 700 }}
          >
            {busyApply ? "Applying..." : "Apply Changes"}
          </button>
        </div>
      </div>

      {statusBanner && (
        <div
          data-testid="analog-status-banner"
          style={{
            padding: "6px 12px",
            borderRadius: 9,
            background: "rgba(56, 189, 248, 0.12)",
            border: "1px solid rgba(56, 189, 248, 0.34)",
            color: "#BAE6FD",
            fontSize: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            style={{
              background: "transparent",
              border: "none",
              color: "#94A3B8",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 3-Column Zero-Dead-Space Workspace */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "1.06fr 1.16fr 0.98fr",
          gap: 14,
        }}
      >
        {/* COLUMN 1: 10-POINT SPLINE DESIGNER */}
        <div
          className="ps5-blade scroll-clean"
          style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, minHeight: 0 }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#9BD0FF" }}>
              10-POINT SPLINE DESIGNER ({activeChId.toUpperCase().replace("_", " ")})
            </span>
            <span style={{ fontSize: 11, color: "#7DD3FC", fontWeight: 600 }}>
              {nodes.length} nodes · 50% -&gt; {midOut}% ({(midOut / 50).toFixed(2)}x)
            </span>
          </div>

          <div
            style={{
              background: "rgba(5, 10, 22, 0.85)",
              border: "1px solid rgba(125, 182, 255, 0.2)",
              borderRadius: 12,
              padding: 6,
            }}
          >
            <svg
              ref={svgRef}
              viewBox="0 0 420 240"
              style={{ width: "100%", height: "auto", display: "block", cursor: "crosshair" }}
              onPointerDown={handleCanvasClick}
              onPointerMove={handleNodeMove}
              onPointerUp={() => setDragIdx(null)}
              onPointerLeave={() => setDragIdx(null)}
            >
              {[0, 25, 50, 75, 100].map((v) => {
                const gx = 36 + (v / 100) * 360;
                const gy = 214 - (v / 100) * 200;
                return (
                  <g key={v}>
                    <line x1={gx} y1={14} x2={gx} y2={214} stroke="rgba(140,175,255,0.16)" strokeWidth={1} />
                    <line x1={36} y1={gy} x2={396} y2={gy} stroke="rgba(140,175,255,0.16)" strokeWidth={1} />
                    <text x={gx} y={230} textAnchor="middle" fill="rgba(180,196,226,0.62)" fontSize={10}>
                      {v}
                    </text>
                    <text x={24} y={gy + 3} textAnchor="end" fill="rgba(180,196,226,0.62)" fontSize={10}>
                      {v}
                    </text>
                  </g>
                );
              })}
              <line x1={36} y1={214} x2={396} y2={14} stroke="rgba(200,220,255,0.28)" strokeDasharray="4 4" />
              <path d={`${curvePath} L396,214 L36,214 Z`} fill="rgba(56, 189, 248, 0.16)" />
              <path d={curvePath} fill="none" stroke="#60BCFF" strokeWidth={3} strokeLinecap="round" />
              {/* Live input tracer on spline curve */}
              {(() => {
                const liveU = isTriggerTab ? activeTriggerRaw : rawMag;
                const liveY = isTriggerTab ? activeTriggerOut : outMag;
                const lx = 36 + Math.max(0, Math.min(1, liveU)) * 360;
                const ly = 214 - Math.max(0, Math.min(1, liveY)) * 200;
                return (
                  <g>
                    <line x1={lx} y1={214} x2={lx} y2={ly} stroke="rgba(56, 214, 168, 0.45)" strokeDasharray="3 3" />
                    <circle cx={lx} cy={ly} r={5.5} fill="#38D6A8" stroke="#FFFFFF" strokeWidth={1.8} />
                  </g>
                );
              })()}
              {nodes.map((pt, idx) => {
                const cx = 36 + pt.x * 360;
                const cy = 214 - pt.y * 200;
                const pinned = idx === 0 || idx === nodes.length - 1;
                return (
                  <circle
                    key={idx}
                    cx={cx}
                    cy={cy}
                    r={pinned ? 5.5 : 7.5}
                    fill={pinned ? "#94A3B8" : "#3D8BFF"}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    style={{ cursor: pinned ? "default" : "grab" }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (!pinned) setDragIdx(idx);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      removeNode(idx);
                    }}
                  />
                );
              })}
            </svg>
          </div>

          {/* 6 Curve Archetypes */}
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: "#9BD0FF", marginBottom: 6 }}>
              CURVE ARCHETYPES
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              {ARCHETYPES.map((arch) => (
                <button
                  key={arch.id}
                  type="button"
                  data-testid={`analog-archetype-${arch.id}`}
                  onClick={() => {
                    playCue("button");
                    patchChannel({ splineNodes: arch.nodes });
                  }}
                  className="ps5-subcell"
                  style={{
                    padding: "7px 8px",
                    cursor: "pointer",
                    color: "#FFFFFF",
                    fontSize: 11.5,
                    fontWeight: 600,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <svg viewBox="0 0 54 20" style={{ width: 52, height: 18 }}>
                    <line x1={0} y1={20} x2={54} y2={0} stroke="rgba(255,255,255,0.2)" strokeDasharray="2 2" />
                    <polyline
                      fill="none"
                      stroke="#60BCFF"
                      strokeWidth={1.8}
                      points={Array.from({ length: 13 }, (_, s) => {
                        const ux = s / 12;
                        const uy = evaluateSplineJS(arch.nodes, ux);
                        return `${(ux * 54).toFixed(1)},${(20 - uy * 20).toFixed(1)}`;
                      }).join(" ")}
                    />
                  </svg>
                  <span>{arch.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Active Nodes + 4 Quick Tools */}
          <div className="ps5-subcell" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5 }}>
              <span style={{ color: "#9BD0FF", fontWeight: 700 }}>ACTIVE NODES</span>
              <span style={{ color: "rgba(255,255,255,0.52)" }}>Click graph: add · Drag: shape · Right-click: remove</span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {nodes.map((pt, i) => (
                <span
                  key={i}
                  onClick={() => removeNode(i)}
                  title={i === 0 || i === nodes.length - 1 ? "Anchor endpoint" : "Click to remove node"}
                  style={{
                    padding: "2px 7px",
                    borderRadius: 6,
                    background: "rgba(61, 139, 255, 0.16)",
                    border: "1px solid rgba(125, 182, 255, 0.3)",
                    fontSize: 10.5,
                    fontFamily: "var(--font-mono)",
                    cursor: i === 0 || i === nodes.length - 1 ? "default" : "pointer",
                  }}
                >
                  {Math.round(pt.x * 100)},{Math.round(pt.y * 100)}
                </span>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 5, marginTop: 2 }}>
              <button type="button" onClick={addMidpoint} className="ps5-chip" style={{ height: 28, fontSize: 11 }}>
                + Midpoint
              </button>
              <button type="button" onClick={smoothNodes} className="ps5-chip" style={{ height: 28, fontSize: 11 }}>
                Smooth
              </button>
              <button
                type="button"
                disabled={isTriggerTab}
                onClick={mirrorToOtherStick}
                className="ps5-chip"
                style={{ height: 28, fontSize: 11, opacity: isTriggerTab ? 0.45 : 1 }}
              >
                Mirror L&lt;-&gt;R
              </button>
              <button
                type="button"
                onClick={() => patchChannel({ splineNodes: ARCHETYPES[0].nodes })}
                className="ps5-chip"
                style={{ height: 28, fontSize: 11 }}
              >
                Reset
              </button>
            </div>
          </div>

          {/* X20C1 Share & Import Deck */}
          <div className="ps5-subcell" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: "#9BD0FF" }}>
              SHARE &amp; IMPORT CODE (X20C1)
            </div>
            <input
              type="text"
              data-testid="analog-x20c1-input"
              value={shareCode}
              onChange={(e) => setShareCode(e.target.value)}
              placeholder="X20C1...."
              style={{
                height: 32,
                padding: "0 10px",
                borderRadius: 8,
                background: "rgba(6, 13, 28, 0.9)",
                border: "1px solid rgba(175, 200, 255, 0.22)",
                color: "#FFFFFF",
                fontFamily: "var(--font-mono)",
                fontSize: 11.5,
              }}
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <button type="button" data-testid="analog-copy-code" onClick={() => void handleCopyCode()} className="ps5-chip">
                Copy Code
              </button>
              <button type="button" data-testid="analog-apply-code" onClick={() => void handleApplyCode()} className="ps5-chip-active">
                Apply Code
              </button>
            </div>
            {shareNote && <div style={{ fontSize: 11, color: "#6EE7B7" }}>{shareNote}</div>}
          </div>
        </div>

        {/* COLUMN 2: LIVE DSP STUDIO · SIGNAL PIPELINE */}
        <div
          className="ps5-blade scroll-clean"
          style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, minHeight: 0 }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#9BD0FF" }}>
              LIVE DSP STUDIO · SIGNAL PIPELINE
            </span>
            <span style={{ fontSize: 10.5, color: "rgba(186,210,248,0.68)" }}>
              {config.pcMode.enabled ? "Live-synced to Virtual Pad" : "Applies via PC Mode & Hardware Curves"}
            </span>
          </div>

          {/* Deadzone Geometry */}
          {tab !== "competitive" && (
            <div className="ps5-subcell" style={{ padding: 11, display: "flex", flexDirection: "column", gap: 8 }}>
              {!isTriggerTab && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700 }}>Deadzone Shape</span>
                  <div style={{ display: "flex", gap: 5 }}>
                    {(["radial", "axial", "hybrid"] as const).map((shape) => (
                      <button
                        key={shape}
                        type="button"
                        data-testid={`analog-dz-${shape}`}
                        onClick={() => {
                          playCue("button");
                          patchChannel({ deadzoneShape: shape });
                        }}
                        className={(ch.deadzoneShape ?? "radial") === shape ? "ps5-chip-active" : "ps5-chip"}
                        style={{ height: 26, fontSize: 11, textTransform: "capitalize" }}
                      >
                        {shape}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <SliderField label="Inner Deadzone" value={ch.innerDeadzone} min={0} max={40} unit="%" onChange={(v) => patchChannel({ innerDeadzone: v })} />
              <SliderField label="Outer Full-Output Cap" value={ch.outerFull} min={60} max={100} unit="%" onChange={(v) => patchChannel({ outerFull: v })} />
              {!isTriggerTab && (
                <>
                  <SliderField label="Radial Anti-Deadzone" value={ch.antiDeadzone} min={0} max={35} unit="%" onChange={(v) => patchChannel({ antiDeadzone: v })} />
                  <SliderField label="Axial Anti-Deadzone" value={ch.antiDeadzoneAxial ?? 0} min={0} max={35} unit="%" onChange={(v) => patchChannel({ antiDeadzoneAxial: v })} />
                </>
              )}
            </div>
          )}

          {/* Stick Geometry Morphing, Rotation & Snapping */}
          {!isTriggerTab && tab !== "competitive" && (
            <div className="ps5-subcell" style={{ padding: 11, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "#9BD0FF" }}>
                GATE MORPH, ROTATION &amp; SNAP
              </div>
              <SliderField
                label="Gate Morph (Circular -> Square)"
                value={ch.gateMorph ?? 0}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => patchChannel({ gateMorph: v })}
              />
              <SliderField
                label="Axis Rotation"
                value={ch.rotationDeg ?? 0}
                min={-45}
                max={45}
                unit=" deg"
                onChange={(v) => patchChannel({ rotationDeg: v })}
              />
              <SliderField
                label="Adaptive Velocity Smoothing"
                value={ch.smoothing ?? 0}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => patchChannel({ smoothing: v })}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11.5, color: "rgba(255,255,255,0.78)" }}>Angle Snap</span>
                <div style={{ display: "flex", gap: 5 }}>
                  {(
                    [
                      { id: "off", label: "Off" },
                      { id: "four_way", label: "4-Way" },
                      { id: "eight_way", label: "8-Way" },
                    ] as const
                  ).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      data-testid={`analog-snap-${a.id}`}
                      onClick={() => {
                        playCue("button");
                        patchChannel({ angleSnap: a.id });
                      }}
                      className={(ch.angleSnap ?? "off") === a.id ? "ps5-chip-active" : "ps5-chip"}
                      style={{ height: 26, fontSize: 11 }}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  data-testid="analog-invert-x"
                  onClick={() => {
                    playCue("button");
                    patchChannel({ invertX: !ch.invertX });
                  }}
                  className={ch.invertX ? "ps5-chip-active" : "ps5-chip"}
                  style={{ height: 28, fontSize: 11 }}
                >
                  Invert X: {ch.invertX ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  data-testid="analog-invert-y"
                  onClick={() => {
                    playCue("button");
                    patchChannel({ invertY: !ch.invertY });
                  }}
                  className={ch.invertY ? "ps5-chip-active" : "ps5-chip"}
                  style={{ height: 28, fontSize: 11 }}
                >
                  Invert Y: {ch.invertY ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  data-testid="analog-swap-sticks"
                  onClick={() => {
                    playCue("button");
                    onChange((prev) => ({
                      ...prev,
                      swapSticks: !prev.swapSticks,
                      dirtyCount: prev.dirtyCount + 1,
                    }));
                  }}
                  className={config.swapSticks ? "ps5-chip-active" : "ps5-chip"}
                  style={{ height: 28, fontSize: 11 }}
                >
                  Swap L/R Sticks: {config.swapSticks ? "ON" : "OFF"}
                </button>
              </div>
            </div>
          )}

          {/* Trigger Rapid-Trigger & Dual-Stage Lab (LT / RT) */}
          {isTriggerTab && (
            <div className="ps5-subcell" style={{ padding: 11, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: "#9BD0FF" }}>
                  RAPID TRIGGER &amp; DUAL-STAGE ({tab.toUpperCase()})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playCue("button");
                    onChange((prev) => ({
                      ...prev,
                      pcMode: { ...prev.pcMode, rapidTrigger: !prev.pcMode.rapidTrigger },
                      dirtyCount: prev.dirtyCount + 1,
                    }));
                  }}
                  className={config.pcMode.rapidTrigger ? "ps5-chip-active" : "ps5-chip"}
                  style={{ height: 26, fontSize: 11 }}
                >
                  Rapid Trigger: {config.pcMode.rapidTrigger ? "ON" : "OFF"}
                </button>
              </div>
              <SliderField
                label="Actuation Point"
                value={Number(((tab === "lt" ? config.rapidTriggerMm.ltActuation : config.rapidTriggerMm.rtActuation) * 10).toFixed(0)) / 10}
                min={0.2}
                max={4.0}
                step={0.1}
                unit=" mm"
                onChange={(v) =>
                  onChange((prev) => ({
                    ...prev,
                    rapidTriggerMm: {
                      ...prev.rapidTriggerMm,
                      [tab === "lt" ? "ltActuation" : "rtActuation"]: v,
                    },
                    dirtyCount: prev.dirtyCount + 1,
                  }))
                }
              />
              <SliderField
                label="Release Reset Distance"
                value={Number(((tab === "lt" ? config.rapidTriggerMm.ltRelease : config.rapidTriggerMm.rtRelease) * 10).toFixed(0)) / 10}
                min={0.1}
                max={2.5}
                step={0.1}
                unit=" mm"
                onChange={(v) =>
                  onChange((prev) => ({
                    ...prev,
                    rapidTriggerMm: {
                      ...prev.rapidTriggerMm,
                      [tab === "lt" ? "ltRelease" : "rtRelease"]: v,
                    },
                    dirtyCount: prev.dirtyCount + 1,
                  }))
                }
              />
              <SliderField
                label="Dual-Stage Trigger Threshold"
                value={Math.round((ch.dualStageThreshold ?? 0.72) * 100)}
                min={30}
                max={95}
                unit="%"
                onChange={(v) => patchChannel({ dualStageThreshold: v / 100 })}
              />
            </div>
          )}

          {/* Competitive Assists & Trigger Lab */}
          <div className="ps5-subcell" style={{ padding: 11, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "#9BD0FF" }}>
              COMPETITIVE, SNIPER &amp; TRIGGER LAB
            </div>
            <SliderField
              label="Hold-to-Aim Sniper Scale (Right Stick on LT)"
              value={Math.round((config.curves.r_stick.sniperScale ?? 0.55) * 100)}
              min={20}
              max={100}
              unit="%"
              onChange={(v) =>
                onChange((prev) => ({
                  ...prev,
                  curves: {
                    ...prev.curves,
                    r_stick: { ...prev.curves.r_stick, sniperScale: v / 100 },
                  },
                  dirtyCount: prev.dirtyCount + 1,
                }))
              }
            />
            <SliderField
              label="Auto-Sprint Threshold (Left Stick L3)"
              value={Math.round((config.curves.l_stick.autoSprintThreshold ?? 0.88) * 100)}
              min={60}
              max={100}
              unit="%"
              onChange={(v) =>
                onChange((prev) => ({
                  ...prev,
                  curves: {
                    ...prev.curves,
                    l_stick: { ...prev.curves.l_stick, autoSprintThreshold: v / 100 },
                  },
                  dirtyCount: prev.dirtyCount + 1,
                }))
              }
            />
            {!isTriggerTab && (
              <SliderField
                label="Dual-Stage Trigger Threshold"
                value={Math.round((ch.dualStageThreshold ?? 0.72) * 100)}
                min={30}
                max={95}
                unit="%"
                onChange={(v) => patchChannel({ dualStageThreshold: v / 100 })}
              />
            )}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 11.5, color: "rgba(255,255,255,0.78)" }}>SOCD Resolution</span>
              <div style={{ display: "flex", gap: 5 }}>
                {(
                  [
                    { id: "LastInputPriority", label: "Last Input" },
                    { id: "Neutral", label: "Neutral" },
                    { id: "FirstInputPriority", label: "First Input" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      playCue("button");
                      onChange((prev) => ({
                        ...prev,
                        pcMode: { ...prev.pcMode, socdMode: m.id, snapTap: m.id === "LastInputPriority" },
                        dirtyCount: prev.dirtyCount + 1,
                      }));
                    }}
                    className={config.pcMode.socdMode === m.id ? "ps5-chip-active" : "ps5-chip"}
                    style={{ height: 26, fontSize: 11 }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* COLUMN 3: LIVE DUAL-DOT VECTOR SCOPE & TELEMETRY */}
        <div
          className="ps5-blade scroll-clean"
          style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, minHeight: 0 }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#9BD0FF" }}>
                {isTriggerTab ? `${tab.toUpperCase()} LIVE TRIGGER SCOPE` : "DUAL-DOT VECTOR SCOPE"}
              </span>
              <span
                data-testid="analog-scope-source"
                style={{
                  padding: "2px 7px",
                  borderRadius: 999,
                  fontSize: 9.5,
                  fontWeight: 700,
                  background:
                    (isTriggerTab ? physicalTrigActive : physicalStickActive)
                      ? "rgba(52, 211, 153, 0.2)"
                      : "rgba(148, 163, 184, 0.16)",
                  color:
                    (isTriggerTab ? physicalTrigActive : physicalStickActive)
                      ? "#6EE7B7"
                      : "#CBD5E1",
                }}
              >
                {(isTriggerTab ? physicalTrigActive : physicalStickActive) ? "LIVE PAD" : "DRAG TEST"}
              </span>
            </div>
            <button
              type="button"
              data-testid="analog-raw-bypass"
              onClick={() => {
                playCue("button");
                onChange((prev) => ({ ...prev, rawBypass: !prev.rawBypass, dirtyCount: prev.dirtyCount + 1 }));
              }}
              className={config.rawBypass ? "ps5-chip-active" : "ps5-chip"}
              style={{ height: 26, fontSize: 11 }}
            >
              {config.rawBypass ? "Raw Bypass ON" : "DSP Active"}
            </button>
          </div>

          {!isTriggerTab ? (
            <div
              style={{
                background: "rgba(5, 10, 22, 0.88)",
                borderRadius: 14,
                border: "1px solid rgba(125, 182, 255, 0.2)",
                padding: 10,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 6,
              }}
            >
              <svg
                data-testid="analog-vector-scope"
                viewBox="0 0 240 240"
                style={{ width: 214, height: 214, cursor: "pointer" }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
                  const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
                  setSimStick({ x: nx, y: ny });
                }}
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
                  const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
                  setSimStick({ x: nx, y: ny });
                }}
              >
                {/* Unit circle */}
                <circle cx={120} cy={120} r={96} fill="rgba(61,139,255,0.06)" stroke="rgba(140,175,255,0.34)" />

                {/* Morphed Outer Gate boundary (morphs circle -> square dynamically) */}
                <polygon
                  points={morphedGatePoints}
                  fill="none"
                  stroke="rgba(61, 214, 140, 0.72)"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />

                {/* Deadzone shape visualization: radial / axial / hybrid */}
                {(dzShape === "radial" || dzShape === "hybrid") && (
                  <circle
                    cx={120}
                    cy={120}
                    r={dzPx}
                    fill="rgba(232, 54, 79, 0.22)"
                    stroke="rgba(232, 54, 79, 0.78)"
                  />
                )}
                {dzShape === "axial" && ch.innerDeadzone > 0 && (
                  <g>
                    <rect
                      x={120 - dzPx}
                      y={24}
                      width={dzPx * 2}
                      height={192}
                      fill="rgba(232, 54, 79, 0.16)"
                      stroke="rgba(232, 54, 79, 0.62)"
                      strokeWidth={1}
                    />
                    <rect
                      x={24}
                      y={120 - dzPx}
                      width={192}
                      height={dzPx * 2}
                      fill="rgba(232, 54, 79, 0.16)"
                      stroke="rgba(232, 54, 79, 0.62)"
                      strokeWidth={1}
                    />
                  </g>
                )}
                {dzShape === "hybrid" && ch.innerDeadzone > 0 && (
                  <g>
                    <rect
                      x={120 - dzPx * 0.5}
                      y={24}
                      width={dzPx}
                      height={192}
                      fill="rgba(232, 54, 79, 0.10)"
                    />
                    <rect
                      x={24}
                      y={120 - dzPx * 0.5}
                      width={192}
                      height={dzPx}
                      fill="rgba(232, 54, 79, 0.10)"
                    />
                  </g>
                )}

                {/* Angle snap guide rays */}
                {(ch.angleSnap === "four_way" || ch.angleSnap === "eight_way") &&
                  Array.from({ length: ch.angleSnap === "four_way" ? 4 : 8 }, (_, k) => {
                    const ang = (k * Math.PI * 2) / (ch.angleSnap === "four_way" ? 4 : 8);
                    return (
                      <line
                        key={k}
                        x1={120}
                        y1={120}
                        x2={120 + Math.cos(ang) * 96}
                        y2={120 + Math.sin(ang) * 96}
                        stroke="rgba(56, 189, 248, 0.34)"
                        strokeDasharray="2 3"
                      />
                    );
                  })}

                {/* Rotated axis crosshairs */}
                <line
                  x1={120 - Math.cos(rotRad) * 96}
                  y1={120 - Math.sin(rotRad) * 96}
                  x2={120 + Math.cos(rotRad) * 96}
                  y2={120 + Math.sin(rotRad) * 96}
                  stroke={Math.abs(ch.rotationDeg ?? 0) > 0 ? "rgba(250, 204, 21, 0.55)" : "rgba(255,255,255,0.14)"}
                />
                <line
                  x1={120 + Math.sin(rotRad) * 96}
                  y1={120 - Math.cos(rotRad) * 96}
                  x2={120 - Math.sin(rotRad) * 96}
                  y2={120 + Math.cos(rotRad) * 96}
                  stroke={Math.abs(ch.rotationDeg ?? 0) > 0 ? "rgba(250, 204, 21, 0.55)" : "rgba(255,255,255,0.14)"}
                />

                {/* Vector delta tether */}
                <line
                  x1={120 + activeInputX * 96}
                  y1={120 + activeInputY * 96}
                  x2={120 + outX * 96}
                  y2={120 + outY * 96}
                  stroke="rgba(56, 214, 168, 0.55)"
                  strokeWidth={1.6}
                />

                {/* Raw input dot */}
                <circle
                  data-testid="analog-dot-raw"
                  cx={120 + activeInputX * 96}
                  cy={120 + activeInputY * 96}
                  r={5}
                  fill="#CBD5E1"
                />
                {/* Curved DSP output dot */}
                <circle
                  data-testid="analog-dot-out"
                  cx={120 + outX * 96}
                  cy={120 + outY * 96}
                  r={7}
                  fill="#38D6A8"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
              </svg>
              <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.58)", textAlign: "center" }}>
                Move physical stick or drag inside scope: Raw (grey) vs DSP Output (emerald)
              </div>
              {(autoSprintActive || sniperActive) && (
                <div style={{ display: "flex", gap: 6 }}>
                  {autoSprintActive && (
                    <span style={{ padding: "2px 8px", borderRadius: 999, background: "rgba(52,211,153,0.2)", color: "#6EE7B7", fontSize: 10.5, fontWeight: 700 }}>
                      AUTO-SPRINT L3 ENGAGED
                    </span>
                  )}
                  {sniperActive && (
                    <span style={{ padding: "2px 8px", borderRadius: 999, background: "rgba(56,189,248,0.2)", color: "#7DD3FC", fontSize: 10.5, fontWeight: 700 }}>
                      SNIPER SCALE {Math.round((ch.sniperScale ?? 0.55) * 100)}%
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="analog-trigger-scope"
              style={{
                background: "rgba(5, 10, 22, 0.88)",
                borderRadius: 14,
                border: "1px solid rgba(125, 182, 255, 0.2)",
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#E2E8F0" }}>
                  Pull {tab.toUpperCase()} or drag bar below
                </span>
                <span
                  style={{
                    padding: "2px 8px",
                    borderRadius: 999,
                    fontSize: 10.5,
                    fontWeight: 700,
                    background: dualStageEngaged ? "rgba(52,211,153,0.22)" : "rgba(56,189,248,0.16)",
                    color: dualStageEngaged ? "#6EE7B7" : "#7DD3FC",
                  }}
                >
                  {dualStageEngaged ? "STAGE 2 FULL" : "STAGE 1 SOFT"}
                </span>
              </div>

              <div
                style={{
                  position: "relative",
                  height: 44,
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(125,182,255,0.22)",
                  overflow: "hidden",
                  cursor: "ew-resize",
                }}
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setSimTrigger(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setSimTrigger(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
                }}
              >
                {/* Deadzone shade */}
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: `${ch.innerDeadzone}%`,
                    background: "rgba(232, 54, 79, 0.28)",
                  }}
                />
                {/* Raw bar */}
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 6,
                    height: 12,
                    width: `${Math.round(activeTriggerRaw * 100)}%`,
                    background: "#CBD5E1",
                    borderRadius: "0 6px 6px 0",
                  }}
                />
                {/* DSP curved output bar */}
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    bottom: 6,
                    height: 14,
                    width: `${Math.round(activeTriggerOut * 100)}%`,
                    background: "linear-gradient(90deg, #38BDF8, #38D6A8)",
                    borderRadius: "0 6px 6px 0",
                  }}
                />
                {/* Dual-stage threshold line */}
                <div
                  style={{
                    position: "absolute",
                    left: `${dualStagePct}%`,
                    top: 0,
                    bottom: 0,
                    width: 2,
                    background: "#FACC15",
                  }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "rgba(255,255,255,0.68)" }}>
                <span>Raw Pull: {Math.round(activeTriggerRaw * 100)}%</span>
                <span>Dual-Stage: {dualStagePct}%</span>
                <span style={{ color: "#6EE7B7", fontWeight: 700 }}>DSP Output: {Math.round(activeTriggerOut * 100)}%</span>
              </div>
            </div>
          )}

          {/* 6-Tile Telemetry Matrix */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
            {[
              {
                label: isTriggerTab ? "RAW PULL" : "RAW MAG",
                val: `${Math.round((isTriggerTab ? activeTriggerRaw : rawMag) * 100)}%`,
              },
              {
                label: "DSP OUTPUT",
                val: `${Math.round((isTriggerTab ? activeTriggerOut : outMag) * 100)}%`,
              },
              {
                label: "EFFECTIVE GAIN",
                val:
                  (isTriggerTab ? activeTriggerRaw : rawMag) > 0.01
                    ? `${((isTriggerTab ? activeTriggerOut : outMag) / (isTriggerTab ? activeTriggerRaw : rawMag)).toFixed(2)}x`
                    : "1.00x",
              },
              {
                label: isTriggerTab ? "DUAL STAGE" : "OUT X / Y",
                val: isTriggerTab
                  ? `${dualStagePct}%`
                  : `${Math.round(outX * 100)} / ${Math.round(-outY * 100)}`,
              },
              {
                label: "INNER / OUTER",
                val: `${ch.innerDeadzone}% / ${ch.outerFull}%`,
              },
              {
                label: "SNAPBACK PEAK",
                val: snapbackPeak > 0 ? `${snapbackPeak}%` : slot.connected ? "0% (Clean)" : "Standby",
              },
            ].map((tile) => (
              <div key={tile.label} className="ps5-subcell" style={{ padding: "8px 10px" }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, color: "#9BD0FF", letterSpacing: "0.06em" }}>
                  {tile.label}
                </div>
                <div
                  data-testid={`analog-tile-${tile.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                  style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF", marginTop: 2 }}
                >
                  {tile.val}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}

function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (val: number) => void;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
        <span style={{ color: "rgba(255,255,255,0.74)" }}>{label}</span>
        <span style={{ color: "#FFFFFF", fontWeight: 700 }}>
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ps5-slider"
      />
    </label>
  );
}
