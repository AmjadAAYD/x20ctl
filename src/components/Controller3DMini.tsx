import { useEffect, useMemo, useRef, useState } from "react";
import { isGameSirModel, type ControllerModelId } from "../bridge";

export interface Controller3DInput {
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  lt: number;
  rt: number;
  pressedButtons: string[];
}

interface Pt {
  x: number;
  y: number;
}

interface ControllerGeometrySpec {
  aspect: "3 / 2" | "4 / 3";
  ls: Pt;
  rs: Pt;
  stickRadius: number;
  dpad: Pt;
  dpadRadius: number;
  a: Pt;
  b: Pt;
  x: Pt;
  y: Pt;
  faceRadius: number;
  view: Pt;
  menu: Pt;
  home: Pt;
  lbX: number;
  rbX: number;
  shoulderTopPct: number;
  accentHex: string;
}

const GEOMETRY_BY_MODEL: Record<ControllerModelId, ControllerGeometrySpec> = {
  x20: {
    aspect: "3 / 2",
    ls: { x: 0.26, y: 0.30 },
    rs: { x: 0.61, y: 0.49 },
    stickRadius: 0.072,
    dpad: { x: 0.38, y: 0.51 },
    dpadRadius: 0.068,
    y: { x: 0.725, y: 0.22 },
    x: { x: 0.665, y: 0.305 },
    b: { x: 0.785, y: 0.305 },
    a: { x: 0.725, y: 0.39 },
    faceRadius: 0.032,
    view: { x: 0.36, y: 0.18 },
    menu: { x: 0.64, y: 0.18 },
    home: { x: 0.50, y: 0.30 },
    lbX: 25,
    rbX: 75,
    shoulderTopPct: 1,
    accentHex: "#38BDF8",
  },
  x20_pro: {
    aspect: "3 / 2",
    ls: { x: 0.28, y: 0.31 },
    rs: { x: 0.61, y: 0.47 },
    stickRadius: 0.070,
    dpad: { x: 0.38, y: 0.49 },
    dpadRadius: 0.066,
    y: { x: 0.72, y: 0.22 },
    x: { x: 0.66, y: 0.30 },
    b: { x: 0.78, y: 0.30 },
    a: { x: 0.72, y: 0.38 },
    faceRadius: 0.031,
    view: { x: 0.39, y: 0.28 },
    menu: { x: 0.60, y: 0.28 },
    home: { x: 0.495, y: 0.33 },
    lbX: 28,
    rbX: 72,
    shoulderTopPct: 3,
    accentHex: "#F59E0B",
  },
  x15: {
    aspect: "3 / 2",
    ls: { x: 0.29, y: 0.30 },
    rs: { x: 0.61, y: 0.50 },
    stickRadius: 0.068,
    dpad: { x: 0.39, y: 0.50 },
    dpadRadius: 0.066,
    y: { x: 0.72, y: 0.23 },
    x: { x: 0.66, y: 0.31 },
    b: { x: 0.77, y: 0.31 },
    a: { x: 0.72, y: 0.39 },
    faceRadius: 0.030,
    view: { x: 0.38, y: 0.24 },
    menu: { x: 0.62, y: 0.24 },
    home: { x: 0.50, y: 0.18 },
    lbX: 28,
    rbX: 72,
    shoulderTopPct: 2,
    accentHex: "#C084FC",
  },
  x10: {
    aspect: "3 / 2",
    ls: { x: 0.27, y: 0.35 },
    rs: { x: 0.62, y: 0.55 },
    stickRadius: 0.070,
    dpad: { x: 0.38, y: 0.56 },
    dpadRadius: 0.066,
    y: { x: 0.72, y: 0.27 },
    x: { x: 0.66, y: 0.35 },
    b: { x: 0.78, y: 0.35 },
    a: { x: 0.72, y: 0.43 },
    faceRadius: 0.031,
    view: { x: 0.43, y: 0.33 },
    menu: { x: 0.57, y: 0.33 },
    home: { x: 0.50, y: 0.21 },
    lbX: 28,
    rbX: 72,
    shoulderTopPct: 2,
    accentHex: "#60A5FA",
  },
  x05_pro: {
    aspect: "3 / 2",
    ls: { x: 0.27, y: 0.32 },
    rs: { x: 0.62, y: 0.50 },
    stickRadius: 0.069,
    dpad: { x: 0.38, y: 0.50 },
    dpadRadius: 0.068,
    y: { x: 0.72, y: 0.24 },
    x: { x: 0.66, y: 0.32 },
    b: { x: 0.78, y: 0.32 },
    a: { x: 0.72, y: 0.40 },
    faceRadius: 0.030,
    view: { x: 0.43, y: 0.30 },
    menu: { x: 0.56, y: 0.30 },
    home: { x: 0.50, y: 0.18 },
    lbX: 28,
    rbX: 72,
    shoulderTopPct: 2,
    accentHex: "#34D399",
  },
  d10: {
    aspect: "3 / 2",
    ls: { x: 0.28, y: 0.35 },
    rs: { x: 0.62, y: 0.54 },
    stickRadius: 0.069,
    dpad: { x: 0.39, y: 0.56 },
    dpadRadius: 0.067,
    y: { x: 0.73, y: 0.27 },
    x: { x: 0.66, y: 0.36 },
    b: { x: 0.79, y: 0.36 },
    a: { x: 0.73, y: 0.45 },
    faceRadius: 0.031,
    view: { x: 0.44, y: 0.35 },
    menu: { x: 0.56, y: 0.35 },
    home: { x: 0.50, y: 0.24 },
    lbX: 29,
    rbX: 71,
    shoulderTopPct: 3,
    accentHex: "#F472B6",
  },
  dune: {
    aspect: "3 / 2",
    ls: { x: 0.32, y: 0.28 },
    rs: { x: 0.59, y: 0.44 },
    stickRadius: 0.060,
    dpad: { x: 0.41, y: 0.44 },
    dpadRadius: 0.058,
    y: { x: 0.68, y: 0.21 },
    x: { x: 0.63, y: 0.28 },
    b: { x: 0.72, y: 0.28 },
    a: { x: 0.68, y: 0.35 },
    faceRadius: 0.027,
    view: { x: 0.41, y: 0.24 },
    menu: { x: 0.59, y: 0.24 },
    home: { x: 0.50, y: 0.26 },
    lbX: 33,
    rbX: 67,
    shoulderTopPct: 4,
    accentHex: "#FBBF24",
  },
  gamesir_g7_pro_8k: {
    aspect: "4 / 3",
    ls: { x: 0.25, y: 0.23 },
    rs: { x: 0.62, y: 0.40 },
    stickRadius: 0.072,
    dpad: { x: 0.37, y: 0.42 },
    dpadRadius: 0.070,
    y: { x: 0.74, y: 0.15 },
    x: { x: 0.68, y: 0.23 },
    b: { x: 0.81, y: 0.23 },
    a: { x: 0.74, y: 0.31 },
    faceRadius: 0.031,
    view: { x: 0.38, y: 0.14 },
    menu: { x: 0.61, y: 0.14 },
    home: { x: 0.50, y: 0.17 },
    lbX: 24,
    rbX: 76,
    shoulderTopPct: 0,
    accentHex: "#F43F5E",
  },
  gamesir_g7_pro: {
    aspect: "4 / 3",
    ls: { x: 0.26, y: 0.23 },
    rs: { x: 0.62, y: 0.39 },
    stickRadius: 0.071,
    dpad: { x: 0.37, y: 0.40 },
    dpadRadius: 0.070,
    y: { x: 0.74, y: 0.15 },
    x: { x: 0.68, y: 0.23 },
    b: { x: 0.80, y: 0.23 },
    a: { x: 0.74, y: 0.31 },
    faceRadius: 0.031,
    view: { x: 0.38, y: 0.14 },
    menu: { x: 0.61, y: 0.14 },
    home: { x: 0.50, y: 0.17 },
    lbX: 25,
    rbX: 75,
    shoulderTopPct: 0,
    accentHex: "#F43F5E",
  },
  gamesir_cyclone_2: {
    aspect: "4 / 3",
    ls: { x: 0.27, y: 0.24 },
    rs: { x: 0.62, y: 0.41 },
    stickRadius: 0.068,
    dpad: { x: 0.38, y: 0.41 },
    dpadRadius: 0.066,
    y: { x: 0.73, y: 0.17 },
    x: { x: 0.67, y: 0.24 },
    b: { x: 0.78, y: 0.24 },
    a: { x: 0.73, y: 0.31 },
    faceRadius: 0.030,
    view: { x: 0.41, y: 0.17 },
    menu: { x: 0.59, y: 0.17 },
    home: { x: 0.50, y: 0.14 },
    lbX: 26,
    rbX: 74,
    shoulderTopPct: 1,
    accentHex: "#EF4444",
  },
  gamesir_tarantula_pro_8k: {
    aspect: "4 / 3",
    ls: { x: 0.37, y: 0.51 },
    rs: { x: 0.63, y: 0.51 },
    stickRadius: 0.066,
    dpad: { x: 0.25, y: 0.38 },
    dpadRadius: 0.066,
    y: { x: 0.75, y: 0.32 },
    x: { x: 0.70, y: 0.38 },
    b: { x: 0.81, y: 0.38 },
    a: { x: 0.75, y: 0.44 },
    faceRadius: 0.028,
    view: { x: 0.42, y: 0.33 },
    menu: { x: 0.58, y: 0.33 },
    home: { x: 0.50, y: 0.49 },
    lbX: 25,
    rbX: 75,
    shoulderTopPct: 14,
    accentHex: "#FB923C",
  },
  gamesir_g7_se: {
    aspect: "4 / 3",
    ls: { x: 0.29, y: 0.39 },
    rs: { x: 0.61, y: 0.56 },
    stickRadius: 0.064,
    dpad: { x: 0.38, y: 0.56 },
    dpadRadius: 0.062,
    y: { x: 0.71, y: 0.32 },
    x: { x: 0.66, y: 0.39 },
    b: { x: 0.77, y: 0.39 },
    a: { x: 0.71, y: 0.46 },
    faceRadius: 0.028,
    view: { x: 0.40, y: 0.32 },
    menu: { x: 0.59, y: 0.32 },
    home: { x: 0.50, y: 0.34 },
    lbX: 29,
    rbX: 71,
    shoulderTopPct: 15,
    accentHex: "#38BDF8",
  },
  generic_keylinker: {
    aspect: "3 / 2",
    ls: { x: 0.26, y: 0.30 },
    rs: { x: 0.61, y: 0.49 },
    stickRadius: 0.072,
    dpad: { x: 0.38, y: 0.51 },
    dpadRadius: 0.068,
    y: { x: 0.725, y: 0.22 },
    x: { x: 0.665, y: 0.305 },
    b: { x: 0.785, y: 0.305 },
    a: { x: 0.725, y: 0.39 },
    faceRadius: 0.032,
    view: { x: 0.36, y: 0.18 },
    menu: { x: 0.64, y: 0.18 },
    home: { x: 0.50, y: 0.30 },
    lbX: 25,
    rbX: 75,
    shoulderTopPct: 1,
    accentHex: "#38BDF8",
  },
  generic_xinput: {
    aspect: "3 / 2",
    ls: { x: 0.30, y: 0.28 },
    rs: { x: 0.65, y: 0.51 },
    stickRadius: 0.065,
    dpad: { x: 0.41, y: 0.52 },
    dpadRadius: 0.065,
    y: { x: 0.75, y: 0.23 },
    x: { x: 0.695, y: 0.315 },
    b: { x: 0.81, y: 0.32 },
    a: { x: 0.755, y: 0.40 },
    faceRadius: 0.030,
    view: { x: 0.47, y: 0.31 },
    menu: { x: 0.60, y: 0.31 },
    home: { x: 0.535, y: 0.18 },
    lbX: 30,
    rbX: 74,
    shoulderTopPct: 2,
    accentHex: "#22C55E",
  },
};

const FACE_BUTTON_COLORS = {
  A: { core: "#22C55E", rim: "#86EFAC", glow: "rgba(34,197,94,0.85)" },
  B: { core: "#EF4444", rim: "#FCA5A5", glow: "rgba(239,68,68,0.85)" },
  X: { core: "#38BDF8", rim: "#BAE6FD", glow: "rgba(56,189,248,0.85)" },
  Y: { core: "#FACC15", rim: "#FEF08A", glow: "rgba(250,204,21,0.85)" },
};

interface RearPaddleAnchor {
  x: number;
  y: number;
  w: number;
  h: number;
  tiltDeg: number;
}

function getRearPaddleAnchors(count: number): RearPaddleAnchor[] {
  if (count >= 6) {
    return [
      { x: 0.30, y: 0.44, w: 0.13, h: 0.095, tiltDeg: -14 },
      { x: 0.70, y: 0.44, w: 0.13, h: 0.095, tiltDeg: 14 },
      { x: 0.33, y: 0.56, w: 0.13, h: 0.095, tiltDeg: -10 },
      { x: 0.67, y: 0.56, w: 0.13, h: 0.095, tiltDeg: 10 },
      { x: 0.37, y: 0.68, w: 0.12, h: 0.09, tiltDeg: -6 },
      { x: 0.63, y: 0.68, w: 0.12, h: 0.09, tiltDeg: 6 },
    ];
  }
  if (count >= 4) {
    return [
      { x: 0.32, y: 0.47, w: 0.14, h: 0.10, tiltDeg: -14 },
      { x: 0.68, y: 0.47, w: 0.14, h: 0.10, tiltDeg: 14 },
      { x: 0.36, y: 0.61, w: 0.135, h: 0.095, tiltDeg: -8 },
      { x: 0.64, y: 0.61, w: 0.135, h: 0.095, tiltDeg: 8 },
    ];
  }
  if (count >= 2) {
    return [
      { x: 0.33, y: 0.53, w: 0.15, h: 0.105, tiltDeg: -12 },
      { x: 0.67, y: 0.53, w: 0.15, h: 0.105, tiltDeg: 12 },
    ];
  }
  return [];
}

function resolveVariantAccent(
  swatchHex: string | undefined,
  finishLabel: string | undefined,
  fallbackHex: string
): string {
  const lbl = (finishLabel || "").toLowerCase();
  if (lbl.includes("elite")) return "#F59E0B";
  if (!swatchHex || !/^#[0-9a-f]{6}$/i.test(swatchHex.trim())) {
    return fallbackHex;
  }
  const clean = swatchHex.trim();
  const r = parseInt(clean.slice(1, 3), 16) / 255;
  const g = parseInt(clean.slice(3, 5), 16) / 255;
  const b = parseInt(clean.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;

  // Bright pure-white editions get a crisp ice-platinum rim
  if (max >= 0.86 && sat < 0.16) {
    return "#E2E8F0";
  }
  // Low-saturation dark shells keep the model's signature neon accent
  if (sat < 0.22 || max < 0.26) {
    return fallbackHex;
  }
  // Lift dark saturated colors slightly so canvas glows stay vivid against dark HUD glass
  const lift = max < 0.68 ? 0.72 / max : 1.0;
  const nr = Math.min(255, Math.round(r * lift * 255));
  const ng = Math.min(255, Math.round(g * lift * 255));
  const nb = Math.min(255, Math.round(b * lift * 255));
  return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb
    .toString(16)
    .padStart(2, "0")}`;
}

function draw3DRearPaddles(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  macroSlots: string[],
  pressedSet: Set<string>,
  accentHex: string
) {
  const labels = macroSlots.length > 0 ? macroSlots : ["P1", "P2", "P3", "P4"];
  const anchors = getRearPaddleAnchors(labels.length);
  const count = Math.min(labels.length, anchors.length);

  for (let i = 0; i < count; i++) {
    const label = labels[i];
    const a = anchors[i];
    const cx = cssW * a.x;
    const cy = cssH * a.y;
    const w = cssW * a.w;
    const h = cssH * a.h;
    const pressed = pressedSet.has(label.toLowerCase());

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((a.tiltDeg * Math.PI) / 180);

    // Metallic bevel shadow
    ctx.shadowColor = pressed ? accentHex : "rgba(0, 0, 0, 0.75)";
    ctx.shadowBlur = pressed ? 14 : 6;
    ctx.shadowOffsetY = pressed ? 0 : 2;

    const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    if (pressed) {
      grad.addColorStop(0, "#FFFFFF");
      grad.addColorStop(0.45, accentHex);
      grad.addColorStop(1, "#0F172A");
    } else {
      grad.addColorStop(0, "rgba(226, 232, 240, 0.34)");
      grad.addColorStop(0.48, "rgba(30, 41, 59, 0.88)");
      grad.addColorStop(1, "rgba(9, 13, 22, 0.94)");
    }

    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(5, h * 0.36));
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = pressed ? 1.5 : 1.05;
    ctx.strokeStyle = pressed ? "#FFFFFF" : `${accentHex}CC`;
    ctx.stroke();

    ctx.fillStyle = pressed ? "#060911" : "#F8FAFC";
    ctx.font = `800 ${Math.max(8, Math.round(h * 0.56))}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }
}

function draw3DThumbstick(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  socketR: number,
  nx: number,
  ny: number,
  clicked: boolean,
  accentHex: string
) {
  // Clamp magnitude inside unit circle so corner motion never clips the metallic well
  const rawMag = Math.hypot(nx, ny);
  const mag = Math.min(1, rawMag);
  const ux = rawMag > 0.0001 ? (nx / rawMag) * mag : 0;
  const uy = rawMag > 0.0001 ? (-ny / rawMag) * mag : 0; // Canvas Y grows downward

  // 1. Recessed circular socket well + metallic anti-friction ring
  const ringGrad = ctx.createLinearGradient(
    cx - socketR,
    cy - socketR,
    cx + socketR,
    cy + socketR
  );
  ringGrad.addColorStop(0, clicked ? accentHex : "rgba(226, 232, 240, 0.58)");
  ringGrad.addColorStop(0.5, "rgba(71, 85, 105, 0.55)");
  ringGrad.addColorStop(1, clicked ? accentHex : "rgba(15, 23, 42, 0.92)");

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, socketR * 1.07, 0, Math.PI * 2);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  const wellGrad = ctx.createRadialGradient(
    cx - socketR * 0.2,
    cy - socketR * 0.2,
    socketR * 0.1,
    cx,
    cy,
    socketR * 0.96
  );
  wellGrad.addColorStop(0, "#141923");
  wellGrad.addColorStop(0.7, "#090C12");
  wellGrad.addColorStop(1, "#030508");
  ctx.beginPath();
  ctx.arc(cx, cy, socketR * 0.95, 0, Math.PI * 2);
  ctx.fillStyle = wellGrad;
  ctx.fill();

  // Subtle vector ring pulse when active or clicked
  if (clicked || mag > 0.12) {
    ctx.beginPath();
    ctx.arc(cx, cy, socketR * 1.03, 0, Math.PI * 2);
    ctx.strokeStyle = clicked ? accentHex : `${accentHex}99`;
    ctx.lineWidth = clicked ? 2.4 : 1.3;
    ctx.stroke();
  }

  // 2. 3D spherical projection of stem + elevated concave cap
  const maxTiltRad = 0.62; // ~35 deg physical gimbal travel
  const tiltAngle = mag * maxTiltRad;
  const stemHeight = clicked ? socketR * 0.58 : socketR * 0.88;
  const travel = Math.sin(tiltAngle) * stemHeight * 1.22;
  const dirAngle = Math.atan2(uy, ux);
  const dx = mag > 0.001 ? Math.cos(dirAngle) * travel : 0;
  const dy = mag > 0.001 ? Math.sin(dirAngle) * travel : 0;
  const capX = cx + dx;
  const capY = cy + dy;

  // Dynamic cast shadow inside the gimbal socket
  ctx.beginPath();
  ctx.ellipse(
    cx + dx * 0.52 + socketR * 0.1,
    cy + dy * 0.52 + socketR * 0.14,
    socketR * 0.62,
    socketR * 0.54,
    dirAngle,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
  ctx.fill();

  // Tilted 3D cylindrical stem connecting socket pivot to cap underside
  if (mag > 0.03) {
    const stemGrad = ctx.createLinearGradient(cx, cy, capX, capY);
    stemGrad.addColorStop(0, "#1E293B");
    stemGrad.addColorStop(0.55, "#475569");
    stemGrad.addColorStop(1, "#0F172A");
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(capX, capY);
    ctx.strokeStyle = stemGrad;
    ctx.lineWidth = socketR * 0.42;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // 3. 3D Cap Skirt (side thickness visible when stick tilts in 3D)
  const capR = socketR * (clicked ? 0.72 : 0.78);
  const foreshorten = Math.cos(tiltAngle * 0.92); // Real perspective squeeze along tilt axis
  const skirtOffset = clicked ? socketR * 0.08 : socketR * 0.17;
  const skirtX = capX - ux * skirtOffset * 0.85;
  const skirtY = capY - uy * skirtOffset * 0.85 + skirtOffset * 0.5;

  ctx.save();
  ctx.translate(skirtX, skirtY);
  ctx.rotate(dirAngle);
  ctx.beginPath();
  ctx.ellipse(0, 0, capR * foreshorten, capR, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#111620";
  ctx.fill();
  ctx.restore();

  // 4. 3D Sculpted Top Cap + Knurled Outer Grip Rim + Concave Inner Bowl
  ctx.save();
  ctx.translate(capX, capY);
  ctx.rotate(dirAngle);

  // Outer rubber bevel ring with directional key-light specular
  const outerGrad = ctx.createLinearGradient(-capR, -capR, capR, capR);
  outerGrad.addColorStop(0, clicked ? "#64748B" : "#526074");
  outerGrad.addColorStop(0.45, "#232B38");
  outerGrad.addColorStop(1, "#0D1119");
  ctx.beginPath();
  ctx.ellipse(0, 0, capR * foreshorten, capR, 0, 0, Math.PI * 2);
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // Micro-knurled lip highlight
  ctx.strokeStyle = clicked ? accentHex : "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = clicked ? 1.8 : 1.1;
  ctx.stroke();

  // Concave recessed dome bowl (specular shifts oppositely to surface tilt!)
  const bowlRx = capR * 0.74 * foreshorten;
  const bowlRy = capR * 0.74;
  const specShiftX = -Math.sin(tiltAngle) * bowlRx * 0.45 - bowlRx * 0.22;
  const specShiftY = -bowlRy * 0.25;
  const bowlGrad = ctx.createRadialGradient(
    specShiftX,
    specShiftY,
    bowlRy * 0.08,
    0,
    0,
    bowlRy * 1.05
  );
  bowlGrad.addColorStop(0, clicked ? "#475569" : "#374151");
  bowlGrad.addColorStop(0.55, "#171D28");
  bowlGrad.addColorStop(1, "#0B0E16");

  ctx.beginPath();
  ctx.ellipse(0, 0, bowlRx, bowlRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = bowlGrad;
  ctx.fill();

  // Inner grip ring groove
  ctx.beginPath();
  ctx.ellipse(0, 0, bowlRx * 0.76, bowlRy * 0.76, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Specular Phong glint crescent on the top-left rim of the dome
  ctx.beginPath();
  ctx.ellipse(-bowlRx * 0.22, -bowlRy * 0.26, bowlRx * 0.32, bowlRy * 0.16, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = clicked ? "rgba(255, 255, 255, 0.34)" : "rgba(255, 255, 255, 0.18)";
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

function draw3DFaceButton(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  label: "A" | "B" | "X" | "Y",
  pressed: boolean
) {
  if (!pressed) return;
  const spec = FACE_BUTTON_COLORS[label];
  ctx.save();
  // Outer emissive bloom
  ctx.shadowColor = spec.glow;
  ctx.shadowBlur = r * 1.9;
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.12, cx, cy, r);
  grad.addColorStop(0, spec.rim);
  grad.addColorStop(0.55, spec.core);
  grad.addColorStop(1, "#0F172A");

  ctx.beginPath();
  ctx.arc(cx, cy + 1.1, r * 1.04, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = "#FFFFFF";
  ctx.stroke();

  // Crisp legend
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#080C12";
  ctx.font = `800 ${Math.max(8, Math.round(r * 1.18))}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx, cy + 1.5);
  ctx.restore();
}

function draw3DDpadPress(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  up: boolean,
  down: boolean,
  left: boolean,
  right: boolean,
  accentHex: string
) {
  if (!up && !down && !left && !right) return;
  const armW = r * 0.52;
  const armL = r * 0.96;

  const paintArm = (dx: number, dy: number, w: number, h: number) => {
    ctx.save();
    ctx.shadowColor = accentHex;
    ctx.shadowBlur = 10;
    const grad = ctx.createLinearGradient(dx, dy, dx + w, dy + h);
    grad.addColorStop(0, "#FFFFFF");
    grad.addColorStop(0.5, accentHex);
    grad.addColorStop(1, "rgba(15, 23, 42, 0.85)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(dx, dy, w, h, 3);
    ctx.fill();
    ctx.restore();
  };

  if (up) paintArm(cx - armW / 2, cy - armL, armW, armL * 0.72);
  if (down) paintArm(cx - armW / 2, cy + armL * 0.28, armW, armL * 0.72);
  if (left) paintArm(cx - armL, cy - armW / 2, armL * 0.72, armW);
  if (right) paintArm(cx + armL * 0.28, cy - armW / 2, armL * 0.72, armW);
}

function drawSystemPulse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  accentHex: string
) {
  ctx.save();
  ctx.shadowColor = accentHex;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fill();
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

export interface Controller3DMiniProps {
  modelId: ControllerModelId;
  imagePath: string;
  rearImagePath?: string;
  showRear?: boolean;
  swatchHex?: string;
  macroSlots?: string[];
  finishLabel?: string;
  input: Controller3DInput;
  tilt3d?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Miniature real-time 3D interactive controller widget (zero SVG).
 * Renders the exact connected controller colorway cutout inside a 3D perspective stage with
 * hinged 3D analog triggers (LT/RT), depressed 3D bumpers (LB/RB), rear paddle inspection,
 * and a high-DPI 3D-projected canvas layer for sculpted concave thumbsticks, face buttons,
 * D-pad, and metallic rear paddles.
 */
export function Controller3DMini({
  modelId,
  imagePath,
  rearImagePath,
  showRear = false,
  swatchHex,
  macroSlots = [],
  finishLabel,
  input,
  tilt3d = true,
  compact = false,
  className = "",
}: Controller3DMiniProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastDrawSigRef = useRef<string>("");
  const [resizeTick, setResizeTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      setResizeTick((t) => t + 1);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  const geom = useMemo(
    () => GEOMETRY_BY_MODEL[modelId] ?? GEOMETRY_BY_MODEL.x20,
    [modelId]
  );

  const activeAccent = useMemo(
    () => resolveVariantAccent(swatchHex, finishLabel, geom.accentHex),
    [swatchHex, finishLabel, geom.accentHex]
  );

  const fallbackImg = isGameSirModel(modelId)
    ? "/controllers/gamesir_g7_pro_8k/front-full.webp"
    : modelId === "generic_xinput"
      ? "/controllers/xbox_series_x/front-full.webp"
      : "/controllers/x20/front-full.webp";

  const fallbackRearImg = isGameSirModel(modelId)
    ? "/controllers/gamesir_g7_pro_8k/rear-full.webp"
    : modelId === "generic_xinput"
      ? "/controllers/xbox_series_x/rear-full.webp"
      : "/controllers/x20/rear-full.webp";

  const resolvedSrc = showRear
    ? rearImagePath || imagePath || fallbackRearImg
    : imagePath || fallbackImg;
  const macroKey = macroSlots.join(",");

  const pressedSet = useMemo(
    () => new Set(input.pressedButtons.map((b) => b.trim().toLowerCase())),
    [input.pressedButtons]
  );

  const isPressed = (name: string) => pressedSet.has(name.toLowerCase());
  const lbPressed = isPressed("lb");
  const rbPressed = isPressed("rb");
  const l3Pressed = isPressed("l3");
  const r3Pressed = isPressed("r3");
  const aPressed = isPressed("a");
  const bPressed = isPressed("b");
  const xPressed = isPressed("x");
  const yPressed = isPressed("y");
  const dpUp = isPressed("d-pad up") || isPressed("up");
  const dpDown = isPressed("d-pad down") || isPressed("down");
  const dpLeft = isPressed("d-pad left") || isPressed("left");
  const dpRight = isPressed("d-pad right") || isPressed("right");
  const viewPressed = isPressed("view") || isPressed("back") || isPressed("select");
  const menuPressed = isPressed("menu") || isPressed("start");
  const homePressed = isPressed("home") || isPressed("guide");

  const lt = Math.max(0, Math.min(1, input.lt || 0));
  const rt = Math.max(0, Math.min(1, input.rt || 0));

  // Subtle physical 3D chassis pitch & roll responsive to sticks and triggers
  const chassisRollY = tilt3d
    ? Math.max(-7.5, Math.min(7.5, (input.lx * 0.55 + input.rx * 0.45) * 6.5 + (rt - lt) * 3.2))
    : 0;
  const chassisPitchX = tilt3d
    ? Math.max(-6.5, Math.min(6.5, (input.ly * 0.55 + input.ry * 0.45) * 5.2 - (lt + rt) * 2.4))
    : 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width));
    const cssH = Math.max(80, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const drawSig = [
      modelId,
      resolvedSrc,
      showRear ? 1 : 0,
      activeAccent,
      macroKey,
      cssW,
      cssH,
      dpr,
      Math.round(input.lx * 250),
      Math.round(input.ly * 250),
      Math.round(input.rx * 250),
      Math.round(input.ry * 250),
      l3Pressed ? 1 : 0,
      r3Pressed ? 1 : 0,
      aPressed ? 1 : 0,
      bPressed ? 1 : 0,
      xPressed ? 1 : 0,
      yPressed ? 1 : 0,
      dpUp ? 1 : 0,
      dpDown ? 1 : 0,
      dpLeft ? 1 : 0,
      dpRight ? 1 : 0,
      viewPressed ? 1 : 0,
      menuPressed ? 1 : 0,
      homePressed ? 1 : 0,
      input.pressedButtons.join(","),
    ].join("|");

    if (drawSig === lastDrawSigRef.current) return;
    lastDrawSigRef.current = drawSig;

    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    if (showRear) {
      draw3DRearPaddles(ctx, cssW, cssH, macroSlots, pressedSet, activeAccent);
      return;
    }

    // Draw 3D sculpted thumbsticks directly over physical gimbal sockets
    const stickR = cssW * geom.stickRadius;
    draw3DThumbstick(
      ctx,
      cssW * geom.ls.x,
      cssH * geom.ls.y,
      stickR,
      input.lx,
      input.ly,
      l3Pressed,
      activeAccent
    );
    draw3DThumbstick(
      ctx,
      cssW * geom.rs.x,
      cssH * geom.rs.y,
      stickR,
      input.rx,
      input.ry,
      r3Pressed,
      activeAccent
    );

    // Draw 3D face button presses
    const faceR = cssW * geom.faceRadius;
    draw3DFaceButton(ctx, cssW * geom.a.x, cssH * geom.a.y, faceR, "A", aPressed);
    draw3DFaceButton(ctx, cssW * geom.b.x, cssH * geom.b.y, faceR, "B", bPressed);
    draw3DFaceButton(ctx, cssW * geom.x.x, cssH * geom.x.y, faceR, "X", xPressed);
    draw3DFaceButton(ctx, cssW * geom.y.x, cssH * geom.y.y, faceR, "Y", yPressed);

    // Draw 3D D-pad tilt highlights
    draw3DDpadPress(
      ctx,
      cssW * geom.dpad.x,
      cssH * geom.dpad.y,
      cssW * geom.dpadRadius,
      dpUp,
      dpDown,
      dpLeft,
      dpRight,
      activeAccent
    );

    // System buttons
    if (viewPressed) {
      drawSystemPulse(ctx, cssW * geom.view.x, cssH * geom.view.y, cssW * 0.018, activeAccent);
    }
    if (menuPressed) {
      drawSystemPulse(ctx, cssW * geom.menu.x, cssH * geom.menu.y, cssW * 0.018, activeAccent);
    }
    if (homePressed) {
      drawSystemPulse(ctx, cssW * geom.home.x, cssH * geom.home.y, cssW * 0.030, activeAccent);
    }
  }, [
    modelId,
    resolvedSrc,
    showRear,
    activeAccent,
    macroKey,
    macroSlots,
    pressedSet,
    geom,
    input.lx,
    input.ly,
    input.rx,
    input.ry,
    input.pressedButtons,
    l3Pressed,
    r3Pressed,
    aPressed,
    bPressed,
    xPressed,
    yPressed,
    dpUp,
    dpDown,
    dpLeft,
    dpRight,
    viewPressed,
    menuPressed,
    homePressed,
    resizeTick,
  ]);

  const ltPct = Math.round(lt * 100);
  const rtPct = Math.round(rt * 100);

  const leftTriggerBlock = (
    <div className="ctrl3d-shoulder-group left">
      <div
        className={`ctrl3d-trigger ${lt > 0.04 ? "active" : ""}`}
        style={{
          transform: `perspective(160px) rotateX(${(lt * 46).toFixed(1)}deg) translateY(${(lt * 2.6).toFixed(1)}px)`,
        }}
      >
        <div className="ctrl3d-trigger-fill" style={{ width: `${ltPct}%` }} />
        <span className="ctrl3d-shoulder-label">LT</span>
        <span className="ctrl3d-trigger-pct">{ltPct}%</span>
      </div>
      <div className={`ctrl3d-bumper ${lbPressed ? "pressed" : ""}`}>LB</div>
    </div>
  );

  const rightTriggerBlock = (
    <div className="ctrl3d-shoulder-group right">
      <div className={`ctrl3d-bumper ${rbPressed ? "pressed" : ""}`}>RB</div>
      <div
        className={`ctrl3d-trigger ${rt > 0.04 ? "active" : ""}`}
        style={{
          transform: `perspective(160px) rotateX(${(rt * 46).toFixed(1)}deg) translateY(${(rt * 2.6).toFixed(1)}px)`,
        }}
      >
        <div className="ctrl3d-trigger-fill right" style={{ width: `${rtPct}%` }} />
        <span className="ctrl3d-shoulder-label">RT</span>
        <span className="ctrl3d-trigger-pct">{rtPct}%</span>
      </div>
    </div>
  );

  return (
    <div
      className={`ctrl3d-stage ${compact ? "compact" : ""} ${showRear ? "rear" : ""} ${className}`}
      style={{ ["--ctrl3d-accent" as string]: activeAccent }}
    >
      {/* Top 3D Hinged Triggers (LT / RT) and 3D Depressing Bumpers (LB / RB); mirrors naturally in rear view */}
      <div className="ctrl3d-shoulder-rail">
        {showRear ? (
          <>
            {rightTriggerBlock}
            {leftTriggerBlock}
          </>
        ) : (
          <>
            {leftTriggerBlock}
            {rightTriggerBlock}
          </>
        )}
      </div>

      {/* 3D Perspective Miniature Controller Chassis */}
      <div
        className="ctrl3d-chassis-wrap"
        style={{
          aspectRatio: geom.aspect,
          transform: `scale(${compact ? 1.12 : 1.04}) rotateX(${chassisPitchX.toFixed(2)}deg) rotateY(${(showRear ? -chassisRollY : chassisRollY).toFixed(2)}deg)`,
        }}
      >
        <img
          key={resolvedSrc}
          src={resolvedSrc}
          alt={modelId}
          draggable={false}
          className={`ctrl3d-body-img ${showRear ? "rear" : ""}`}
        />
        <canvas ref={canvasRef} className="ctrl3d-canvas" />
      </div>
    </div>
  );
}
