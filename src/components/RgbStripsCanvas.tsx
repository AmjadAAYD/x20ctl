import { useEffect, useRef } from "react";
import type { RgbEffectKind, RgbHardwareMode } from "../views/studio/studioConfig";

interface RgbStripsCanvasProps {
  colorHex: string;
  brightness: number; // 0..100
  hardwareMode: RgbHardwareMode;
  effect: RgbEffectKind;
  palette?: string[];
  ambientLeftRgb?: [number, number, number];
  ambientRightRgb?: [number, number, number];
  off?: boolean;
  height?: number;
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return [61, 139, 255];
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [61, 139, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/**
 * Direct port of Voltgeist V0.027 RgbStripsVisual.cs:
 * Dual 18-segment optical LED diffuser strips (LEFT LED STRIP & RIGHT LED STRIP)
 * with radial ambient glow, aluminum housing channel, and frosted acrylic diffuser core.
 */
export function RgbStripsCanvas({
  colorHex,
  brightness,
  hardwareMode,
  effect,
  palette = ["#00FFFF", "#FF00AA", "#3D8BFF"],
  ambientLeftRgb,
  ambientRightRgb,
  off = false,
  height = 230,
}: RgbStripsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    colorHex,
    brightness,
    hardwareMode,
    effect,
    palette,
    ambientLeftRgb,
    ambientRightRgb,
    off,
  });

  stateRef.current = {
    colorHex,
    brightness,
    hardwareMode,
    effect,
    palette,
    ambientLeftRgb,
    ambientRightRgb,
    off,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let curR = 61;
    let curG = 139;
    let curB = 255;
    let curBr = 0.7;

    const sampleLed = (
      u: number,
      side: 0 | 1,
      tSec: number
    ): [number, number, number, number] => {
      const s = stateRef.current;
      const isOff = s.off || s.brightness <= 0 || (s.effect === "none" && s.hardwareMode === "Off");
      if (isOff) return [36, 44, 62, 0.14];

      const pal = (s.palette.length > 0 ? s.palette : [s.colorHex]).map(parseHex);
      let r = curR;
      let g = curG;
      let b = curB;
      let mul = 1.0;

      const activeEffect = s.effect;
      if (activeEffect === "screen_ambient") {
        const src = side === 0 ? s.ambientLeftRgb : s.ambientRightRgb;
        if (src) [r, g, b] = src;
        mul = 0.85 + 0.15 * Math.sin(tSec * 2 + u * 3);
      } else if (activeEffect === "audio_reactive") {
        const idx = (u * pal.length + tSec * 1.4) % pal.length;
        const i0 = Math.floor(idx);
        const i1 = (i0 + 1) % pal.length;
        [r, g, b] = lerpRgb(pal[i0], pal[i1], idx - i0);
        const pulse = 0.45 + 0.55 * Math.abs(Math.sin(tSec * 6.5 - u * 8 + side * 1.5));
        mul = pulse;
      } else if (
        activeEffect === "rainbow_wave" ||
        (activeEffect === "none" && s.hardwareMode === "Rainbow")
      ) {
        [r, g, b] = hsvToRgb((u * 260 + tSec * 120 + side * 90) % 360, 0.92, 1.0);
      } else if (
        activeEffect === "color_fade" ||
        (activeEffect === "none" && s.hardwareMode === "Cycle")
      ) {
        const pos = (tSec * 0.45) % pal.length;
        const i0 = Math.floor(pos);
        const i1 = (i0 + 1) % pal.length;
        [r, g, b] = lerpRgb(pal[i0], pal[i1], pos - i0);
      } else if (activeEffect === "color_jump") {
        const i0 = Math.floor(tSec * 1.6) % pal.length;
        [r, g, b] = pal[i0];
      } else if (
        activeEffect === "moonlight_pulse" ||
        (activeEffect === "none" && s.hardwareMode === "Breathe")
      ) {
        mul = 0.22 + 0.78 * (0.5 + 0.5 * Math.sin(tSec * 2.4));
      } else if (activeEffect === "ember_shimmer") {
        const flicker = 0.55 + 0.45 * Math.sin(tSec * 8 + u * 15 + side * 2);
        [r, g, b] = lerpRgb([255, 48, 0], [255, 196, 20], flicker);
        mul = 0.7 + 0.3 * flicker;
      } else if (activeEffect === "dual_strobe") {
        const phase = Math.floor(tSec * 7) % 2;
        [r, g, b] = pal[phase % pal.length];
        mul = phase === side ? 1.0 : 0.16;
      } else if (
        activeEffect === "trigger_glow" ||
        activeEffect === "stick_heat" ||
        activeEffect === "button_flash"
      ) {
        const wave = 0.45 + 0.55 * Math.sin(u * 10 - tSec * 5.2 + side);
        mul = wave;
      } else if (activeEffect === "idle_sleep_dim") {
        mul = 0.18 + 0.12 * Math.sin(tSec * 1.2);
      }

      const br = Math.max(0.08, Math.min(1.0, curBr)) * mul;
      return [Math.round(r), Math.round(g), Math.round(b), br];
    };

    const drawStrip = (
      x: number,
      y: number,
      w: number,
      h: number,
      side: 0 | 1,
      tSec: number,
      label: string
    ) => {
      const leds = 18;
      const mid = sampleLed(0.5, side, tSec);

      // Ambient radial aura behind diffuser
      ctx.save();
      ctx.globalAlpha = mid[3] * 0.45;
      const grad = ctx.createRadialGradient(
        x + w * 0.5,
        y + h * 0.5,
        6,
        x + w * 0.5,
        y + h * 0.5,
        w * 0.58
      );
      grad.addColorStop(0, `rgb(${mid[0]},${mid[1]},${mid[2]})`);
      grad.addColorStop(1, "transparent");
      ctx.fillStyle = grad;
      ctx.fillRect(x - 20, y - 24, w + 40, h + 48);
      ctx.restore();

      // Housing channel
      ctx.fillStyle = "rgba(8, 13, 26, 0.85)";
      ctx.strokeStyle = "rgba(148, 178, 232, 0.24)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fill();
      ctx.stroke();

      // 18 addressable LED diodes
      const pad = 6;
      const gap = 3;
      const segW = (w - pad * 2 - gap * (leds - 1)) / leds;
      for (let i = 0; i < leds; i++) {
        const u = i / (leds - 1);
        const [r, g, b, alpha] = sampleLed(u, side, tSec);
        ctx.fillStyle = `rgba(${r},${g},${b},${Math.min(1, 0.22 + alpha * 0.78)})`;
        ctx.beginPath();
        ctx.roundRect(x + pad + i * (segW + gap), y + 5, Math.max(3, segW), h - 10, 3.5);
        ctx.fill();
      }

      // Frosted acrylic optical diffuser bar overlay
      const c0 = sampleLed(0, side, tSec);
      const c1 = sampleLed(0.5, side, tSec);
      const c2 = sampleLed(1, side, tSec);
      const diff = ctx.createLinearGradient(x, y, x + w, y);
      diff.addColorStop(0, `rgba(${c0[0]},${c0[1]},${c0[2]},${c0[3] * 0.34})`);
      diff.addColorStop(0.5, `rgba(${c1[0]},${c1[1]},${c1[2]},${c1[3] * 0.44})`);
      diff.addColorStop(1, `rgba(${c2[0]},${c2[1]},${c2[2]},${c2[3] * 0.34})`);
      ctx.fillStyle = diff;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 6);
      ctx.fill();

      // Label
      ctx.fillStyle = "rgba(180, 198, 228, 0.85)";
      ctx.font = "700 10.5px Consolas, monospace";
      ctx.fillText(label, x + 2, y - 9);
    };

    let lastRenderMs = 0;
    const MIN_FRAME_MS = 1000 / 300;
    let cachedW = Math.max(1, canvas.clientWidth || 360);
    let cachedH = Math.max(1, canvas.clientHeight || 160);
    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        cachedW = rect.width;
        cachedH = rect.height;
      }
    };
    syncSize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncSize) : null;
    ro?.observe(canvas);

    const render = (ms: number) => {
      raf = requestAnimationFrame(render);
      if (document.hidden || (lastRenderMs > 0 && ms - lastRenderMs < MIN_FRAME_MS)) return;
      lastRenderMs = ms;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.max(1, Math.round(cachedW * dpr));
      const targetH = Math.max(1, Math.round(cachedH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = cachedW;
      const H = cachedH;

      const [tr, tg, tb] = parseHex(stateRef.current.colorHex);
      curR += (tr - curR) * 0.2;
      curG += (tg - curG) * 0.2;
      curB += (tb - curB) * 0.2;
      curBr += (stateRef.current.brightness / 100 - curBr) * 0.2;

      ctx.clearRect(0, 0, W, H);
      const tSec = ms * 0.001;
      const m = 18;
      const stripH = Math.max(30, Math.min(44, (H - 76) / 2));
      const y1 = Math.max(28, H * 0.30 - stripH * 0.5);
      const y2 = Math.max(y1 + stripH + 34, H * 0.72 - stripH * 0.5);

      drawStrip(m, y1, W - m * 2, stripH, 0, tSec, "LEFT LED STRIP · 18-SEGMENT OPTICAL DIFFUSER");
      drawStrip(m, y2, W - m * 2, stripH, 1, tSec, "RIGHT LED STRIP · 18-SEGMENT OPTICAL DIFFUSER");
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, []);

  return (
    <div
      data-testid="rgb-dual-led-strips"
      style={{
        width: "100%",
        height,
        borderRadius: 16,
        background: "linear-gradient(180deg, rgba(6, 10, 22, 0.92) 0%, rgba(4, 7, 16, 0.96) 100%)",
        border: "1px solid rgba(175, 200, 255, 0.16)",
        overflow: "hidden",
      }}
    >
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
    </div>
  );
}
