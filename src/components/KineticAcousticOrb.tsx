import { useEffect, useRef } from "react";

interface KineticAcousticOrbProps {
  active: boolean;
  masterPct: number;
  leftGrip: number;
  rightGrip: number;
  leftTrigger: number;
  rightTrigger: number;
  hasTriggers: boolean;
  spectrumBars: number[];
  ecoLocked?: boolean;
}

interface Shockwave {
  r: number;
  alpha: number;
  hue: number;
}

/**
 * 3D Holographic Acoustic Reactor Visualizer + 32-Bar Radial Equalizer Ring +
 * 4-Corner Motor Halo Telemetry + Segmented VU Meters.
 */
export function KineticAcousticOrb({
  active,
  masterPct,
  leftGrip,
  rightGrip,
  leftTrigger,
  rightTrigger,
  hasTriggers,
  spectrumBars,
  ecoLocked = false,
}: KineticAcousticOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    active,
    masterPct,
    leftGrip,
    rightGrip,
    leftTrigger,
    rightTrigger,
    hasTriggers,
    spectrumBars,
    ecoLocked,
  });
  propsRef.current = {
    active,
    masterPct,
    leftGrip,
    rightGrip,
    leftTrigger,
    rightTrigger,
    hasTriggers,
    spectrumBars,
    ecoLocked,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Precompute 68 Fibonacci sphere points for authentic 3D holographic core
    const pts: Array<{ x: number; y: number; z: number }> = [];
    const N = 68;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts.push({ x: Math.cos(theta) * rad, y, z: Math.sin(theta) * rad });
    }

    const shockwaves: Shockwave[] = [];
    let lastWaveAt = 0;
    let lastRenderMs = 0;
    const MIN_FRAME_MS = 1000 / 300;
    let cachedW = Math.max(1, canvas.clientWidth || 240);
    let cachedH = Math.max(1, canvas.clientHeight || 220);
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
    let raf = 0;

    const render = (ms: number) => {
      raf = requestAnimationFrame(render);
      if (document.hidden || (lastRenderMs > 0 && ms - lastRenderMs < MIN_FRAME_MS)) return;
      lastRenderMs = ms;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(cachedW * dpr));
      const h = Math.max(1, Math.round(cachedH * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = cachedW;
      const H = cachedH;
      ctx.clearRect(0, 0, W, H);

      const s = propsRef.current;
      const t = ms * 0.001;
      const isLive = s.active && !s.ecoLocked;
      const avgSpec =
        s.spectrumBars.length > 0
          ? s.spectrumBars.reduce((a, b) => a + b, 0) / (s.spectrumBars.length * 100)
          : 0;
      const energy = s.ecoLocked
        ? 0
        : isLive
          ? Math.max(0.24, Math.min(1, (s.masterPct / 100) * 0.65 + avgSpec * 0.55))
          : 0.08;

      const cx = W * 0.5;
      const cy = H * 0.5;
      const coreR = Math.min(W, H) * 0.255;

      // Subtle holographic radial radar grid rings
      ctx.save();
      for (let g = 1; g <= 3; g++) {
        ctx.beginPath();
        ctx.arc(cx, cy, coreR * (0.9 + g * 0.36), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(125, 211, 252, ${0.07 + (g === 2 ? 0.04 : 0)})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(cx - coreR * 2.1, cy);
      ctx.lineTo(cx + coreR * 2.1, cy);
      ctx.moveTo(cx, cy - coreR * 1.9);
      ctx.lineTo(cx, cy + coreR * 1.9);
      ctx.strokeStyle = "rgba(147, 197, 253, 0.06)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Volumetric multi-stop plasma glow behind sphere
      const bloom = ctx.createRadialGradient(cx, cy, 4, cx, cy, coreR * 2.15);
      bloom.addColorStop(0, `rgba(56, 189, 248, ${0.26 + energy * 0.42})`);
      bloom.addColorStop(0.45, `rgba(99, 102, 241, ${0.12 + energy * 0.22})`);
      bloom.addColorStop(0.78, `rgba(244, 63, 94, ${0.04 + energy * 0.12})`);
      bloom.addColorStop(1, "transparent");
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, W, H);

      // Periodic shockwaves on live signal
      if (isLive && ms - lastWaveAt > Math.max(360, 1100 - energy * 720)) {
        lastWaveAt = ms;
        shockwaves.push({ r: coreR * 0.92, alpha: 0.55 * energy, hue: 198 + energy * 40 });
      }
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += 0.9 + energy * 1.4;
        sw.alpha *= 0.962;
        if (sw.alpha < 0.015 || sw.r > Math.max(W, H) * 0.65) {
          shockwaves.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(cx, cy, sw.r, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${sw.hue}, 92%, 68%, ${sw.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // 32-Bar Circular Radial Equalizer Ring around the holographic sphere
      const barCount = 32;
      const ringBase = coreR * 1.18;
      for (let i = 0; i < barCount; i++) {
        const angle = (i / barCount) * Math.PI * 2 + t * 0.22;
        const specIdx = i % Math.max(1, s.spectrumBars.length);
        const rawSpec = isLive ? (s.spectrumBars[specIdx] ?? 24) / 100 : 0;
        const idleRipple = 0.08 + 0.07 * Math.sin(t * 2.2 + i * 0.45);
        const barMag = isLive
          ? Math.max(0.14, rawSpec * 0.85 + 0.2 * Math.sin(t * 6.5 + i * 0.7)) * energy
          : idleRipple;
        const barLen = 6 + barMag * coreR * 0.78;
        const x1 = cx + Math.cos(angle) * ringBase;
        const y1 = cy + Math.sin(angle) * ringBase;
        const x2 = cx + Math.cos(angle) * (ringBase + barLen);
        const y2 = cy + Math.sin(angle) * (ringBase + barLen);

        const hue = 195 + (i / barCount) * 115;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = `hsla(${hue}, 94%, 66%, ${(0.34 + barMag * 0.66).toFixed(2)})`;
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      // Dual gyroscopic holographic orbital arcs
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * (0.42 + energy * 0.85));
      ctx.strokeStyle = `rgba(244, 114, 182, ${0.32 + energy * 0.56})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, coreR * 1.12, coreR * 0.46, 0.45, 0, Math.PI * 1.55);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-t * (0.34 + energy * 0.72));
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 + energy * 0.52})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, coreR * 1.06, coreR * 0.52, -0.55, 0.4, Math.PI * 1.85);
      ctx.stroke();
      ctx.restore();

      // 3D Projected Rotating Holographic Geodesic Core
      const rotY = t * (0.55 + energy * 1.1);
      const rotX = Math.sin(t * 0.5) * 0.45;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const projected: Array<{ px: number; py: number; z: number; depth: number }> = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const pulse =
          1 + (isLive ? Math.sin(t * 7 + i * 0.5) * 0.08 * energy : Math.sin(t * 2 + i * 0.3) * 0.02);
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.x * sinY + p.z * cosY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = p.y * sinX + z1 * cosX;
        const persp = 2.6 / (2.6 - z2);
        projected.push({
          px: cx + x1 * coreR * 0.92 * pulse * persp,
          py: cy + y2 * coreR * 0.92 * pulse * persp,
          z: z2,
          depth: (z2 + 1) * 0.5,
        });
      }

      // Connect nearby front-facing vertices for crystalline mesh feel
      ctx.lineWidth = 0.85;
      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        if (a.z < -0.15) continue;
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          if (b.z < -0.15) continue;
          const dist = Math.hypot(a.px - b.px, a.py - b.py);
          if (dist < coreR * 0.58) {
            const alpha = (1 - dist / (coreR * 0.58)) * (0.18 + energy * 0.42) * a.depth;
            ctx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.px, a.py);
            ctx.lineTo(b.px, b.py);
            ctx.stroke();
          }
        }
      }

      // Draw luminous glowing nodes back-to-front
      projected.sort((a, b) => a.z - b.z);
      for (const p of projected) {
        const radius = 1.1 + p.depth * (1.7 + energy * 1.4);
        ctx.beginPath();
        ctx.arc(p.px, p.py, radius, 0, Math.PI * 2);
        ctx.fillStyle =
          p.depth > 0.65
            ? `rgba(224, 242, 254, ${(0.45 + p.depth * 0.55).toFixed(2)})`
            : `rgba(56, 189, 248, ${(0.22 + p.depth * 0.5).toFixed(2)})`;
        ctx.fill();
      }

      // Inner glass lens highlight
      const coreLens = ctx.createRadialGradient(
        cx - coreR * 0.28,
        cy - coreR * 0.3,
        2,
        cx,
        cy,
        coreR * 0.96
      );
      coreLens.addColorStop(0, `rgba(255, 255, 255, ${0.24 + energy * 0.2})`);
      coreLens.addColorStop(0.55, "rgba(56, 189, 248, 0.04)");
      coreLens.addColorStop(1, "rgba(56, 189, 248, 0.16)");
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = coreLens;
      ctx.fill();
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, []);

  const meters = [
    { label: "L GRIP", value: ecoLocked ? 0 : active ? leftGrip : 0, color: "#38BDF8" },
    { label: "R GRIP", value: ecoLocked ? 0 : active ? rightGrip : 0, color: "#818CF8" },
    ...(hasTriggers
      ? [
          { label: "L TRIG", value: ecoLocked ? 0 : active ? leftTrigger : 0, color: "#F472B6" },
          { label: "R TRIG", value: ecoLocked ? 0 : active ? rightTrigger : 0, color: "#34D399" },
        ]
      : []),
  ];

  return (
    <div
      data-testid="kinetic-acoustic-orb"
      className="hz-liquid-glass"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: 14,
        borderRadius: 20,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Top Status Telemetry Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: "0.06em",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            color: active && !ecoLocked ? "#6EE7B7" : "#93C5FD",
            whiteSpace: "nowrap",
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: ecoLocked ? "#F59E0B" : active ? "#34D399" : "#60A5FA",
              boxShadow: active && !ecoLocked ? "0 0 10px #34D399" : "0 0 8px #60A5FA",
              flexShrink: 0,
            }}
          />
          {ecoLocked ? "ECO · 0%" : active ? `LIVE · ${masterPct}%` : "STANDBY"}
        </span>
        <span style={{ color: "rgba(210, 228, 252, 0.64)", whiteSpace: "nowrap" }}>
          {hasTriggers ? "4-MOTOR REACTOR" : "2-MOTOR REACTOR"}
        </span>
      </div>

      {/* Holographic Stage with Floating Corner Motor Pills */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height: 196,
          borderRadius: 16,
          background:
            "radial-gradient(ellipse at center, rgba(16, 30, 62, 0.72) 0%, rgba(4, 9, 22, 0.92) 78%)",
          border: "1px solid rgba(147, 197, 253, 0.16)",
          overflow: "hidden",
        }}
      >
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />

        {/* Corner Motor Telemetry Badges */}
        {meters.map((m, idx) => {
          const pos =
            idx === 0
              ? { top: 9, left: 10 }
              : idx === 1
                ? { top: 9, right: 10 }
                : idx === 2
                  ? { bottom: 9, left: 10 }
                  : { bottom: 9, right: 10 };
          return (
            <div
              key={m.label}
              style={{
                position: "absolute",
                ...pos,
                padding: "4px 9px",
                borderRadius: 9,
                background: "rgba(6, 12, 26, 0.76)",
                border: `1px solid ${m.value > 0 ? `${m.color}77` : "rgba(255,255,255,0.10)"}`,
                backdropFilter: "blur(10px)",
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 10,
                fontWeight: 700,
                pointerEvents: "none",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: m.color,
                  boxShadow: m.value > 0 ? `0 0 8px ${m.color}` : "none",
                }}
              />
              <span style={{ color: "rgba(210,226,248,0.72)" }}>{m.label}</span>
              <span style={{ color: "#FFFFFF", fontFamily: "monospace" }}>{m.value}%</span>
            </div>
          );
        })}
      </div>

      {/* 4 Sleek Segmented VU Equalizer Columns */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${meters.length}, minmax(0, 1fr))`,
          gap: 6,
        }}
      >
        {meters.map((m) => {
          const lit = Math.round((m.value / 100) * 10);
          return (
            <div
              key={m.label}
              style={{
                padding: "7px 6px 6px",
                borderRadius: 11,
                background: "rgba(8, 15, 32, 0.72)",
                border: "1px solid rgba(255,255,255,0.10)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 5,
                minWidth: 0,
              }}
            >
              <div style={{ width: "100%", display: "flex", flexDirection: "column-reverse", gap: 2.5 }}>
                {Array.from({ length: 10 }, (_, idx) => {
                  const on = idx < lit;
                  return (
                    <div
                      key={idx}
                      style={{
                        height: 4,
                        borderRadius: 999,
                        background: on
                          ? `linear-gradient(90deg, ${m.color}, #FFFFFF)`
                          : "rgba(255,255,255,0.08)",
                        boxShadow: on ? `0 0 8px ${m.color}99` : "none",
                        transition: "background 120ms ease",
                      }}
                    />
                  );
                })}
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  width: "100%",
                  alignItems: "center",
                  gap: 1,
                }}
              >
                <span
                  style={{
                    fontSize: 8.5,
                    fontWeight: 700,
                    color: "rgba(210,226,248,0.68)",
                    letterSpacing: "0.04em",
                    whiteSpace: "nowrap",
                  }}
                >
                  {m.label}
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: "#FFFFFF", fontFamily: "monospace" }}>
                  {m.value}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
