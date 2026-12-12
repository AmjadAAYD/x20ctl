import { useEffect, useState } from "react";
import { LIVING_WORLDS, type LivingWorldId } from "./livingShader";

export type { LivingWorldId };
export { LIVING_WORLDS };

export type LivingBackdropMode = "evolve" | "fixed" | "still";

export type AmbientFamily =
  | "silk"
  | "aurora"
  | "starlight"
  | "velvet"
  | "horizon"
  | "bokeh"
  | "nebula"
  | "orbital"
  | "plasma"
  | "zen";

export type AmbientMode = "mashup" | "cycle" | "fixed";

export interface AmbientVariant {
  id: number; // 1..100
  name: string;
  family: AmbientFamily;
  familyLabel: string;
  tier: "base" | "accent";
  hueOffset: number;
  secondaryHueOffset: number;
  speed: number;
  scale: number;
  angle: number;
  seed: number;
}

export interface AmbientEngineSettings {
  mode: AmbientMode;
  fixedVariantId: number; // 1..100 (legacy compat)
  cycleMinutes: 1 | 2 | 5 | 10 | 15;
  mashupSeed: number;
  livingMode: LivingBackdropMode;
  livingWorldId: LivingWorldId;
  livingSeed: number;
  dashboardArt: boolean;
}

const STORAGE_KEY = "voltgeist_ambient_engine_v1";
const CHANGE_EVENT = "voltgeist-ambient-settings-changed";

const FAMILY_META: {
  id: AmbientFamily;
  label: string;
  tier: "base" | "accent";
  names: [string, string, string, string, string, string, string, string, string, string];
}[] = [
  {
    id: "silk",
    label: "Silk Ribbons",
    tier: "base",
    names: [
      "Cobalt Satin",
      "Twin Horizon Fold",
      "Silver Drift",
      "Prism Wave",
      "Velvet Shear",
      "Midnight Silk",
      "Arctic Flow",
      "Golden Seam",
      "Twilight Ribbon",
      "Sapphire Current",
    ],
  },
  {
    id: "aurora",
    label: "Aurora Curtains",
    tier: "base",
    names: [
      "Nordic Veil",
      "Emerald Shimmer",
      "Polar Flare",
      "Violet Curtain",
      "Ice Crown",
      "Glacier Glow",
      "Solstice Band",
      "Tundra Mist",
      "Boreal Crest",
      "Ionized Sky",
    ],
  },
  {
    id: "starlight",
    label: "Starlight Caustics",
    tier: "accent",
    names: [
      "Deep Constellation",
      "Parallax Dust",
      "Warp Embers",
      "Orbital Motes",
      "Glacial Glint",
      "Astral Rain",
      "Vega Drift",
      "Pulsar Sparks",
      "Comet Trail",
      "Crystal Field",
    ],
  },
  {
    id: "velvet",
    label: "Liquid Velvet",
    tier: "base",
    names: [
      "Obsidian Swell",
      "Mercury Pool",
      "Dusk Tide",
      "Indigo Lagoon",
      "Thermal Silk",
      "Glass Undertow",
      "Amber Melt",
      "Abyssal Bloom",
      "Chrome Wash",
      "Calm Estuary",
    ],
  },
  {
    id: "horizon",
    label: "Prism Horizon",
    tier: "accent",
    names: [
      "Perspective Grid",
      "Synth Dusk",
      "Wireframe Dunes",
      "Radar Sweep",
      "Vector Runway",
      "Neon Meridian",
      "Tactical Lattice",
      "Cyber Equator",
      "Holo Floor",
      "Altitude Lines",
    ],
  },
  {
    id: "bokeh",
    label: "Chromatic Bokeh",
    tier: "accent",
    names: [
      "Cinema Lens",
      "Raindrop Halo",
      "Amber Glass",
      "Frost Orbs",
      "Stage Flare",
      "Soft Aperture",
      "Nocturne Lights",
      "Prism Discs",
      "Studio Depth",
      "Moonlit Drops",
    ],
  },
  {
    id: "nebula",
    label: "Nebula Clouds",
    tier: "base",
    names: [
      "Orion Drift",
      "Deep Dust",
      "Solar Corona",
      "Eclipse Veil",
      "Carina Glow",
      "Void Bloom",
      "Ion Cloud",
      "Stardust Basin",
      "Supernova Haze",
      "Helix Mist",
    ],
  },
  {
    id: "orbital",
    label: "Orbital Rings",
    tier: "accent",
    names: [
      "Astrolabe Arcs",
      "Gyro Halos",
      "Sonar Echoes",
      "Harmonic Orbits",
      "Telemetry Rings",
      "Compass Sweep",
      "Lunar Track",
      "Resonance Disc",
      "Focus Reticle",
      "Eclipse Bands",
    ],
  },
  {
    id: "plasma",
    label: "Plasma Currents",
    tier: "base",
    names: [
      "Magnetic Flux",
      "Sine Filaments",
      "Topography Flow",
      "Arc Streams",
      "Charge Threads",
      "Kinetic Lines",
      "Voltage Drift",
      "Harmonic Waves",
      "Spectral Strands",
      "Pulse Contour",
    ],
  },
  {
    id: "zen",
    label: "Zen Ripples",
    tier: "accent",
    names: [
      "Still Water",
      "Dawn Shafts",
      "Soft Breath",
      "Caustic Rings",
      "Pebble Echo",
      "Glass Beams",
      "Quiet Horizon",
      "Prism Rays",
      "Mirror Calm",
      "Ambient Pulse",
    ],
  },
];

export const AMBIENT_VARIANTS: AmbientVariant[] = FAMILY_META.flatMap((fam, famIdx) =>
  fam.names.map((subName, subIdx) => {
    const id = famIdx * 10 + subIdx + 1;
    const hueTable = [0, 18, -22, 36, -38, 52, -14, 28, -46, 12];
    const secTable = [24, -30, 48, -18, 60, -45, 32, -26, 40, -12];
    return {
      id,
      name: `${String(id).padStart(2, "0")} · ${subName}`,
      family: fam.id,
      familyLabel: fam.label,
      tier: fam.tier,
      hueOffset: hueTable[subIdx],
      secondaryHueOffset: secTable[(subIdx + famIdx) % secTable.length],
      speed: 0.72 + ((subIdx * 7 + famIdx * 3) % 9) * 0.08,
      scale: 0.84 + ((subIdx * 5 + famIdx) % 7) * 0.07,
      angle: ((subIdx * 19 + famIdx * 37) % 120) - 60,
      seed: id * 1.6180339887,
    };
  })
);

export const BASE_VARIANTS = AMBIENT_VARIANTS.filter((v) => v.tier === "base");
export const ACCENT_VARIANTS = AMBIENT_VARIANTS.filter((v) => v.tier === "accent");

export function getAmbientVariantById(id: number): AmbientVariant {
  const clamped = Math.max(1, Math.min(100, Math.round(id)));
  return AMBIENT_VARIANTS[clamped - 1] ?? AMBIENT_VARIANTS[0];
}

export function pickMashupPair(stepSeed: number): [AmbientVariant, AmbientVariant] {
  const safeSeed = Math.abs(Math.floor(stepSeed));
  const base = BASE_VARIANTS[safeSeed % BASE_VARIANTS.length];
  const accent = ACCENT_VARIANTS[(safeSeed * 7 + 3) % ACCENT_VARIANTS.length];
  return [base, accent];
}

const SESSION_LIVING_SEED = Math.floor(Math.random() * 10_000) + 1;

export const DEFAULT_AMBIENT_SETTINGS: AmbientEngineSettings = {
  mode: "mashup",
  fixedVariantId: 1,
  cycleMinutes: 2,
  mashupSeed: Math.floor(Math.random() * 100),
  livingMode: "evolve",
  livingWorldId: LIVING_WORLDS[SESSION_LIVING_SEED % LIVING_WORLDS.length]?.id ?? "vapor",
  livingSeed: SESSION_LIVING_SEED,
  dashboardArt: true,
};

function sanitizeLivingWorldId(raw: unknown): LivingWorldId {
  if (
    raw === "vapor" ||
    raw === "bokeh" ||
    raw === "caustics" ||
    raw === "nebula" ||
    raw === "aurora"
  ) {
    return raw;
  }
  return DEFAULT_AMBIENT_SETTINGS.livingWorldId;
}

function sanitizeSettings(raw: Partial<AmbientEngineSettings> | null | undefined): AmbientEngineSettings {
  const mode: AmbientMode =
    raw?.mode === "fixed" || raw?.mode === "cycle" || raw?.mode === "mashup"
      ? raw.mode
      : "mashup";
  const validMins = [1, 2, 5, 10, 15] as const;
  const cycleMinutes = validMins.includes(raw?.cycleMinutes as 1 | 2 | 5 | 10 | 15)
    ? (raw!.cycleMinutes as 1 | 2 | 5 | 10 | 15)
    : 2;
  const fixedVariantId =
    typeof raw?.fixedVariantId === "number" && Number.isFinite(raw.fixedVariantId)
      ? Math.max(1, Math.min(100, Math.round(raw.fixedVariantId)))
      : 1;
  const mashupSeed =
    typeof raw?.mashupSeed === "number" && Number.isFinite(raw.mashupSeed)
      ? Math.abs(Math.floor(raw.mashupSeed)) % 1000
      : DEFAULT_AMBIENT_SETTINGS.mashupSeed;
  const livingMode: LivingBackdropMode =
    raw?.livingMode === "evolve" || raw?.livingMode === "fixed" || raw?.livingMode === "still"
      ? raw.livingMode
      : "evolve";
  const livingWorldId = sanitizeLivingWorldId(raw?.livingWorldId);
  const livingSeed =
    typeof raw?.livingSeed === "number" && Number.isFinite(raw.livingSeed) && raw.livingSeed > 0
      ? Math.floor(raw.livingSeed)
      : SESSION_LIVING_SEED;
  const dashboardArt = typeof raw?.dashboardArt === "boolean" ? raw.dashboardArt : true;
  return { mode, fixedVariantId, cycleMinutes, mashupSeed, livingMode, livingWorldId, livingSeed, dashboardArt };
}

export function loadAmbientSettings(): AmbientEngineSettings {
  if (typeof window === "undefined") return DEFAULT_AMBIENT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AMBIENT_SETTINGS;
    return sanitizeSettings(JSON.parse(raw) as Partial<AmbientEngineSettings>);
  } catch {
    return DEFAULT_AMBIENT_SETTINGS;
  }
}

export function saveAmbientSettings(patch: Partial<AmbientEngineSettings>): AmbientEngineSettings {
  const next = sanitizeSettings({ ...loadAmbientSettings(), ...patch });
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
  }
  return next;
}

export function useAmbientSettings(): [
  AmbientEngineSettings,
  (patch: Partial<AmbientEngineSettings>) => void,
] {
  const [settings, setSettings] = useState<AmbientEngineSettings>(() => loadAmbientSettings());

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<AmbientEngineSettings>).detail;
      setSettings(detail ? sanitizeSettings(detail) : loadAmbientSettings());
    };
    window.addEventListener(CHANGE_EVENT, handler);
    return () => window.removeEventListener(CHANGE_EVENT, handler);
  }, []);

  const update = (patch: Partial<AmbientEngineSettings>) => {
    const next = saveAmbientSettings(patch);
    setSettings(next);
  };

  return [settings, update];
}

// Fast RGB <-> HSL hue rotation for palette coherence without per-frame allocation bloat
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function shiftedColor(baseRgb: [number, number, number], deg: number, lightBoost = 0): string {
  const [h, s, l] = rgbToHsl(baseRgb[0], baseRgb[1], baseRgb[2]);
  const [r, g, b] = hslToRgb(h + deg, Math.min(0.92, Math.max(0.42, s)), Math.min(0.76, Math.max(0.32, l + lightBoost)));
  return `${r}, ${g}, ${b}`;
}

/**
 * Renders one lightweight procedural motion layer directly onto a 2D canvas.
 * Guaranteed bounded draw calls (<= 16 per layer) for low CPU/GPU thermal load.
 */
export function drawAmbientVariantLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  baseRgb: [number, number, number],
  variant: AmbientVariant,
  alphaWeight: number
): void {
  if (alphaWeight <= 0.005) return;
  const t = timeSec * variant.speed;
  const s = variant.seed;
  const c1 = shiftedColor(baseRgb, variant.hueOffset, 0.04);
  const c2 = shiftedColor(baseRgb, variant.secondaryHueOffset, 0.14);
  const cEdge = shiftedColor(baseRgb, variant.hueOffset * 0.4, 0.28);

  ctx.save();
  ctx.globalCompositeOperation = "screen";

  switch (variant.family) {
    case "silk": {
      const ribbons = 3;
      const steps = 28;
      for (let rIdx = 0; rIdx < ribbons; rIdx++) {
        const baseY = 0.62 + rIdx * 0.11;
        const slope = -0.34 - (variant.angle / 260) - rIdx * 0.05;
        const thick = (118 - rIdx * 24) * variant.scale;
        const freq = (1.7 + rIdx * 0.42) * variant.scale;
        const phase = s + rIdx * 1.65;
        const color = rIdx === 0 ? c1 : rIdx === 1 ? c2 : cEdge;
        const a = (0.21 - rIdx * 0.04) * alphaWeight;

        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = -60 + u * (width + 120);
          const wave =
            Math.sin(u * Math.PI * freq + t * 0.95 + phase) * (34 * variant.scale) +
            Math.cos(u * Math.PI * freq * 1.6 - t * 0.6 + phase) * 16;
          const yc = height * (baseY + u * slope) + wave;
          const lt = thick * (0.62 + 0.4 * Math.sin(u * Math.PI + t * 0.4 + phase));
          if (i === 0) ctx.moveTo(x, yc - lt * 0.5);
          else ctx.lineTo(x, yc - lt * 0.5);
        }
        for (let i = steps; i >= 0; i--) {
          const u = i / steps;
          const x = -60 + u * (width + 120);
          const wave =
            Math.sin(u * Math.PI * freq + t * 0.95 + phase) * (34 * variant.scale) +
            Math.cos(u * Math.PI * freq * 1.6 - t * 0.6 + phase) * 16;
          const yc = height * (baseY + u * slope) + wave;
          const lt = thick * (0.62 + 0.4 * Math.sin(u * Math.PI + t * 0.4 + phase));
          ctx.lineTo(x, yc + lt * 0.5);
        }
        ctx.closePath();
        const g = ctx.createLinearGradient(0, height, width, 0);
        g.addColorStop(0, `rgba(${color}, 0)`);
        g.addColorStop(0.32, `rgba(${color}, ${a.toFixed(3)})`);
        g.addColorStop(0.7, `rgba(${cEdge}, ${(a * 0.72).toFixed(3)})`);
        g.addColorStop(1, `rgba(${color}, 0)`);
        ctx.fillStyle = g;
        ctx.fill();
      }
      break;
    }

    case "aurora": {
      const bands = 5;
      for (let b = 0; b < bands; b++) {
        const u = (b + 0.5) / bands;
        const x = width * (0.12 + u * 0.76) + Math.sin(t * 0.5 + b + s) * 68;
        const w = width * (0.14 + 0.05 * Math.sin(t * 0.35 + b)) * variant.scale;
        const topY = height * (0.04 + 0.08 * Math.cos(t * 0.45 + b * 1.3));
        const botY = height * (0.72 + 0.1 * Math.sin(t * 0.38 + b));
        const g = ctx.createLinearGradient(x, topY, x + Math.sin(variant.angle * 0.02) * 80, botY);
        const col = b % 2 === 0 ? c1 : c2;
        g.addColorStop(0, `rgba(${col}, 0)`);
        g.addColorStop(0.28, `rgba(${col}, ${(0.17 * alphaWeight).toFixed(3)})`);
        g.addColorStop(0.62, `rgba(${cEdge}, ${(0.11 * alphaWeight).toFixed(3)})`);
        g.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, (topY + botY) * 0.5, w, (botY - topY) * 0.52, variant.angle * 0.005, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case "starlight": {
      const count = 34;
      for (let i = 0; i < count; i++) {
        const px = ((Math.sin(i * 12.9898 + s) * 43758.5453) % 1 + 1) % 1;
        const py = ((Math.cos(i * 78.233 + s * 1.7) * 23421.631) % 1 + 1) % 1;
        const driftX = (px * width + t * (8 + (i % 5) * 4)) % (width + 40) - 20;
        const driftY = (py * height - t * (4 + (i % 3) * 3) + height * 4) % (height + 40) - 20;
        const twinkle = 0.35 + 0.65 * Math.sin(t * (1.4 + (i % 4) * 0.5) + i * 2.1);
        const rad = (1.1 + (i % 3) * 0.95) * variant.scale;
        const col = i % 3 === 0 ? cEdge : i % 2 === 0 ? c1 : c2;
        ctx.fillStyle = `rgba(${col}, ${(twinkle * 0.42 * alphaWeight).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(driftX, driftY, rad, 0, Math.PI * 2);
        ctx.fill();
        if (i % 7 === 0) {
          ctx.strokeStyle = `rgba(${cEdge}, ${(twinkle * 0.22 * alphaWeight).toFixed(3)})`;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(driftX - rad * 4, driftY);
          ctx.lineTo(driftX + rad * 4, driftY);
          ctx.moveTo(driftX, driftY - rad * 4);
          ctx.lineTo(driftX, driftY + rad * 4);
          ctx.stroke();
        }
      }
      break;
    }

    case "velvet": {
      const pools = 4;
      for (let p = 0; p < pools; p++) {
        const cx = width * (0.2 + p * 0.21 + 0.08 * Math.sin(t * 0.42 + p * 1.9 + s));
        const cy = height * (0.28 + (p % 2) * 0.42 + 0.09 * Math.cos(t * 0.36 + p * 1.4));
        const rad = width * (0.28 + (p % 2) * 0.09) * variant.scale;
        const col = p % 2 === 0 ? c1 : c2;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, `rgba(${col}, ${(0.2 * alphaWeight).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(${cEdge}, ${(0.07 * alphaWeight).toFixed(3)})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }
      break;
    }

    case "horizon": {
      const horizonY = height * (0.64 + 0.03 * Math.sin(t * 0.35 + s));
      ctx.strokeStyle = `rgba(${c1}, ${(0.22 * alphaWeight).toFixed(3)})`;
      ctx.lineWidth = 1;
      for (let i = 1; i <= 8; i++) {
        const prog = ((i / 8) + ((t * 0.14) % (1 / 8)));
        const y = horizonY + Math.pow(prog, 2.15) * (height - horizonY + 40);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(${c2}, ${(0.14 * alphaWeight).toFixed(3)})`;
      const cx = width * 0.5;
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 36, horizonY);
        ctx.lineTo(cx + i * 240, height + 20);
        ctx.stroke();
      }
      const glow = ctx.createLinearGradient(0, horizonY - 36, 0, horizonY + 48);
      glow.addColorStop(0, "rgba(0,0,0,0)");
      glow.addColorStop(0.5, `rgba(${cEdge}, ${(0.18 * alphaWeight).toFixed(3)})`);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, horizonY - 36, width, 84);
      break;
    }

    case "bokeh": {
      const orbs = 11;
      for (let i = 0; i < orbs; i++) {
        const u = ((i * 0.37 + s * 0.13) % 1);
        const v = ((i * 0.61 + s * 0.27) % 1);
        const x = width * (0.08 + u * 0.84) + Math.sin(t * (0.28 + (i % 3) * 0.12) + i) * 44;
        const y = height * (0.1 + v * 0.8) + Math.cos(t * (0.24 + (i % 4) * 0.09) + i * 1.4) * 34;
        const r = (24 + (i % 4) * 20) * variant.scale;
        const col = i % 3 === 0 ? cEdge : i % 2 === 0 ? c1 : c2;
        const g = ctx.createRadialGradient(x, y, r * 0.12, x, y, r);
        g.addColorStop(0, `rgba(${col}, ${(0.14 * alphaWeight).toFixed(3)})`);
        g.addColorStop(0.75, `rgba(${col}, ${(0.09 * alphaWeight).toFixed(3)})`);
        g.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case "nebula": {
      const clouds = 4;
      for (let i = 0; i < clouds; i++) {
        const cx = width * (0.22 + i * 0.19) + Math.cos(t * 0.25 + i * 2.1 + s) * 90;
        const cy = height * (0.3 + ((i * 37) % 100) * 0.004) + Math.sin(t * 0.22 + i * 1.6) * 58;
        const r = width * (0.34 - i * 0.03) * variant.scale;
        const col = i % 2 === 0 ? c1 : c2;
        const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
        g.addColorStop(0, `rgba(${col}, ${(0.2 * alphaWeight).toFixed(3)})`);
        g.addColorStop(0.45, `rgba(${cEdge}, ${(0.08 * alphaWeight).toFixed(3)})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }
      break;
    }

    case "orbital": {
      const cx = width * (0.54 + 0.08 * Math.sin(s));
      const cy = height * (0.48 + 0.06 * Math.cos(s));
      const rings = 5;
      for (let i = 0; i < rings; i++) {
        const rad = (110 + i * 86) * variant.scale;
        const start = t * (0.28 * (i % 2 === 0 ? 1 : -1)) + i * 1.1 + s;
        const span = Math.PI * (0.65 + (i % 3) * 0.32);
        ctx.strokeStyle = `rgba(${i % 2 === 0 ? c1 : cEdge}, ${((0.24 - i * 0.03) * alphaWeight).toFixed(3)})`;
        ctx.lineWidth = i === 0 ? 2 : 1.25;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, start, start + span);
        ctx.stroke();
      }
      break;
    }

    case "plasma": {
      const strands = 5;
      const steps = 30;
      for (let k = 0; k < strands; k++) {
        ctx.beginPath();
        const baseY = height * (0.24 + k * 0.14);
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = u * width;
          const y =
            baseY +
            Math.sin(u * Math.PI * (2.2 + k * 0.45) + t * (0.9 + k * 0.15) + s) * (36 * variant.scale) +
            Math.cos(u * Math.PI * 4.1 - t * 0.7 + k) * 14;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${k % 2 === 0 ? c1 : c2}, ${((0.26 - k * 0.03) * alphaWeight).toFixed(3)})`;
        ctx.lineWidth = 2.2 - k * 0.22;
        ctx.stroke();
      }
      break;
    }

    case "zen": {
      const cx = width * (0.35 + 0.3 * ((Math.sin(s) + 1) * 0.5));
      const cy = height * (0.42 + 0.2 * ((Math.cos(s) + 1) * 0.5));
      for (let i = 0; i < 5; i++) {
        const phase = ((t * 0.18 + i * 0.2) % 1);
        const rad = (40 + phase * width * 0.55) * variant.scale;
        const a = Math.sin(phase * Math.PI) * 0.2 * alphaWeight;
        ctx.strokeStyle = `rgba(${i % 2 === 0 ? cEdge : c1}, ${a.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
  }

  ctx.restore();
}
