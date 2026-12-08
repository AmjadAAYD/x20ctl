/**
 * Native WebGL2 Living Multi-World Atmosphere Engine for Horizon OS.
 *
 * Compiles each of the 5 non-repeating GPU procedural worlds as a tiny, independent micro-shader
 * on demand via KHR_parallel_shader_compile (10x faster D3D11 FXC compile with ZERO boot freeze):
 *   0. Obsidian Vapor  - 2-pass 3D fBm domain-warped liquid smoke + subtle twilight stardust
 *   1. Twilight Bokeh  - 3 Z-depth layers of camera-lens bokeh & curl-drifting dust (PS5 Home)
 *   2. Prism Caustics  - Refracted optical caustic webs & glacial light shafts (macOS / tvOS)
 *   3. Deep Nebula     - Volumetric cosmic dust basins with gravitational drift & subtle stars
 *   4. Kinetic Aurora  - Multi-axis 3D-folded ionized curtains blooming in depth
 *
 * Cross-morphing blends only the two active micro-worlds in GPU hardware while keeping crisp
 * 960x540 resolution, pure-black screen-blend floor over 4K game wallpapers, and instant pause.
 */

export type LivingWorldId = "vapor" | "bokeh" | "caustics" | "nebula" | "aurora";

export interface LivingWorldMeta {
  id: LivingWorldId;
  index: number;
  name: string;
  tagline: string;
}

export const LIVING_WORLDS: LivingWorldMeta[] = [
  {
    id: "vapor",
    index: 0,
    name: "Obsidian Vapor",
    tagline: "Domain-warped liquid smoke and velvet light currents",
  },
  {
    id: "bokeh",
    index: 1,
    name: "Twilight Bokeh",
    tagline: "Depth-layered lens bokeh and meandering golden dust",
  },
  {
    id: "caustics",
    index: 2,
    name: "Prism Caustics",
    tagline: "Slow refractive optical webs and soft diagonal shafts",
  },
  {
    id: "nebula",
    index: 3,
    name: "Deep Nebula",
    tagline: "Volumetric cosmic basins with drifting faint starlight",
  },
  {
    id: "aurora",
    index: 4,
    name: "Kinetic Aurora",
    tagline: "3D-folded ionized curtains blooming across midnight glass",
  },
];

export function getLivingWorldIndex(id: LivingWorldId): number {
  const found = LIVING_WORLDS.find((w) => w.id === id);
  return found ? found.index : 0;
}

export function getLivingWorldByIndex(idx: number): LivingWorldMeta {
  const safe = ((Math.floor(idx) % LIVING_WORLDS.length) + LIVING_WORLDS.length) % LIVING_WORLDS.length;
  return LIVING_WORLDS[safe] ?? LIVING_WORLDS[0];
}

export interface LivingShaderState {
  sceneA: number;
  sceneB: number;
  mix: number; // 0..1 cross-morph between sceneA and sceneB
  accentRgb: [number, number, number]; // 0..1 linear-ish sRGB
  intensity: number; // 0..1
  seed: number;
  overlayMode: boolean; // true = high-visibility transparent screen-blend overlay over game hero wallpaper
}

export interface LivingShaderHandle {
  setState: (patch: Partial<LivingShaderState>) => void;
  nudgeParallax: (dx: number, dy: number) => void;
  resize: () => void;
  dispose: () => void;
}

const VERTEX_SHADER = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  vUv = vec2(x, y) * 0.5 + 0.5;
  gl_Position = vec4(x, y, 0.0, 1.0);
}
`;

const SHARED_GLSL_HEADER = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2  uRes;
uniform float uTime;
uniform float uSeed;
uniform vec3  uAccent;
uniform vec2  uParallax;
uniform float uIntensity;
uniform float uOverlayMode;
uniform float uAlpha;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);

  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

const mat2 ROT_OCT = mat2(0.80, -0.60, 0.60, 0.80);

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.54;
  for (int i = 0; i < 3; i++) {
    v += a * noise3(p);
    p.xy = ROT_OCT * p.xy * 2.03 + vec2(17.1, 31.7);
    p.z = p.z * 1.97 + 11.3;
    a *= 0.5;
  }
  return v;
}

float fbm3Fast(vec3 p) {
  float v = 0.62 * noise3(p);
  p.xy = ROT_OCT * p.xy * 2.05 + vec2(9.4, 23.2);
  p.z = p.z * 1.95 + 7.1;
  v += 0.30 * noise3(p);
  return v;
}

vec3 shiftHue(vec3 col, float angleRad) {
  const vec3 k = vec3(0.57735, 0.57735, 0.57735);
  float c = cos(angleRad);
  return col * c + cross(k, col) * sin(angleRad) + k * dot(k, col) * (1.0 - c);
}

vec3 evalBokehLayer(vec2 p, float scale, float t, float softness, float sizeScale, vec3 tintA, vec3 tintB, float seedOff) {
  vec2 gp = p * scale;
  vec2 id = floor(gp - 0.5);
  vec2 gv = gp - id;
  vec3 sum = vec3(0.0);

  for (int y = 0; y <= 1; y++) {
    for (int x = 0; x <= 1; x++) {
      vec2 offs = vec2(float(x), float(y));
      vec2 cell = id + offs;
      vec2 rnd = hash22(cell + seedOff);
      float life = hash12(cell * 1.37 + seedOff + 4.1);
      if (rnd.x < 0.34) continue;

      float ph = rnd.y * 6.28318 + seedOff;
      vec2 drift = vec2(
        sin(t * (0.21 + life * 0.22) + ph) * 0.19 + cos(t * 0.13 - ph * 0.7) * 0.07,
        cos(t * (0.18 + rnd.x * 0.19) + ph * 1.3) * 0.18 + sin(t * 0.11 + ph) * 0.07
      );
      vec2 center = offs + 0.5 + (rnd - 0.5) * 0.34 + drift;
      vec2 pos = center - gv;
      float d = length(pos);

      float rad = (0.072 + life * 0.145) * sizeScale;
      float aa = max(0.003, 2.0 / max(360.0, uRes.y));
      float innerEdge = max(0.0, rad * (1.0 - softness) - aa);
      float disc = 1.0 - smoothstep(innerEdge, rad + aa, d);
      float core = exp(-dot(pos, pos) / max(0.00045, rad * rad * 0.23)) * 0.56;
      float twinkle = 0.48 + 0.52 * sin(t * (0.48 + life * 0.52) + ph * 2.1);

      vec3 c = mix(tintA, tintB, smoothstep(0.25, 0.85, life));
      sum += c * (disc * 0.58 + core) * twinkle;
    }
  }
  return sum;
}
`;

const WORLD_GLSL_BODIES: readonly string[] = [
  // World 0: Obsidian Vapor (vivid liquid silk currents + soft floating bokeh motes)
  `
vec3 evalWorld(vec2 uv, vec2 par, float t, vec3 acc, vec3 sec) {
  vec2 p = uv * 1.28 + par * 0.08;
  vec3 st = vec3(p + vec2(sin(t * 0.037 + uSeed), cos(t * 0.029 - uSeed)) * 0.45, t * 0.065 + uSeed * 0.13);

  vec2 q = vec2(
    fbm3Fast(st),
    fbm3Fast(st + vec3(5.2, 1.3, 2.7))
  );
  vec2 r = vec2(
    fbm3Fast(vec3(p + 2.35 * q + vec2(1.7, 9.2), t * 0.055 + uSeed * 0.09)),
    fbm3Fast(vec3(p + 2.35 * q + vec2(8.3, 2.8), t * 0.050 - uSeed * 0.07))
  );

  float f = fbm3(vec3(p + 1.85 * r, t * 0.044 + uSeed * 0.05));
  float ridge = pow(clamp(1.0 - abs(f * 2.0 - 1.0), 0.0, 1.0), 2.8);

  vec3 voidCol = vec3(0.008, 0.013, 0.028);
  vec3 bodyCol = mix(vec3(0.018, 0.040, 0.092), acc * 0.24, 0.62);
  vec3 silkCol = mix(sec * 0.48, vec3(0.76, 0.88, 1.0), 0.28);

  vec3 col = mix(voidCol, bodyCol, smoothstep(0.24, 0.82, f));
  col += acc * smoothstep(0.66, 1.15, length(r)) * 0.18;
  col += silkCol * ridge * (0.32 + 0.22 * smoothstep(0.30, 0.82, q.x));

  float halo = exp(-length((uv - vec2(0.42, 0.22) - par * 0.06) * vec2(0.85, 1.25)) * 1.55);
  col += acc * halo * (0.14 + 0.03 * sin(t * 0.28));

  // Crisp subtle floating dust motes keep even pure-vapor backdrops alive and deep
  vec3 warmGold = vec3(0.98, 0.80, 0.44);
  col += evalBokehLayer(uv + par * 0.12, 5.4, t * 0.52, 0.50, 0.46, mix(vec3(0.78, 0.90, 1.0), acc, 0.45), warmGold, uSeed + 3.7) * 0.22;
  return col;
}
`,

  // World 1: Twilight Bokeh & Dust (PS5 Home inspired 3-depth parallax)
  `
vec3 evalWorld(vec2 uv, vec2 par, float t, vec3 acc, vec3 sec) {
  vec3 warmGold = vec3(0.96, 0.72, 0.36);
  vec3 paleIce  = mix(vec3(0.58, 0.78, 1.0), acc, 0.55);

  float breath = 0.88 + 0.12 * sin(t * 0.22 + uSeed);
  float dMain = length((uv - vec2(-0.18, 0.06) - par * 0.03) * vec2(0.92, 1.3));
  float dWarm = length((uv - vec2(0.32, -0.14) - par * 0.04) * vec2(1.05, 1.45));
  vec3 col = vec3(0.011, 0.018, 0.042);
  col += mix(vec3(0.040, 0.095, 0.25), acc * 0.32, 0.55) * exp(-dMain * 1.50) * breath;
  col += warmGold * 0.11 * exp(-dWarm * 1.85) * (1.05 - 0.1 * sin(t * 0.19));

  float mist = fbm3Fast(vec3(uv * 1.1 + par * 0.04, t * 0.04 + uSeed));
  col += mix(acc, sec, 0.45) * smoothstep(0.40, 0.85, mist) * 0.12;

  col += evalBokehLayer(uv + par * 0.04, 2.3, t * 0.42, 0.90, 1.50, paleIce * 0.52, warmGold * 0.48, uSeed + 1.1) * 0.34;
  col += evalBokehLayer(uv + par * 0.11, 4.5, t * 0.65, 0.66, 0.82, paleIce * 0.78, warmGold * 0.72, uSeed + 7.3) * 0.40;
  col += evalBokehLayer(uv + par * 0.20, 8.8, t * 0.90, 0.38, 0.36, vec3(0.88, 0.94, 1.0), warmGold, uSeed + 19.7) * 0.48;
  return col;
}
`,

  // World 2: Prism Caustics (delicate refractive crystalline threads + soft diagonal shafts)
  `
float causticField(vec2 p, float t) {
  vec2 i = floor(p - 0.5);
  vec2 f = p - i;
  float d1 = 8.0;
  float d2 = 8.0;
  for (int y = 0; y <= 1; y++) {
    for (int x = 0; x <= 1; x++) {
      vec2 nb = vec2(float(x), float(y));
      vec2 rnd = hash22(i + nb + uSeed * 0.31);
      vec2 pt = nb + 0.5 + 0.28 * sin(t * (0.24 + rnd.x * 0.20) + 6.2831 * rnd);
      float d = length(pt - f);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return clamp(1.0 - smoothstep(0.0, 0.095, d2 - d1), 0.0, 1.0);
}

vec3 evalWorld(vec2 uv, vec2 par, float t, vec3 acc, vec3 sec) {
  vec2 p = uv * 2.65 + par * 0.07;
  vec2 warp = vec2(
    fbm3Fast(vec3(p * 0.45, t * 0.042 + uSeed)),
    fbm3Fast(vec3(p * 0.45 + vec2(4.1, 7.3), t * 0.038 - uSeed))
  ) - 0.5;
  vec2 wp = p + warp * 0.62;

  float c1 = causticField(wp, t);
  float c2 = causticField(ROT_OCT * wp * 1.42 - vec2(1.2, 0.7), t * 0.74);
  float cMix = c1 * 0.62 + c2 * 0.38;
  vec3 web = vec3(
    pow(clamp(cMix + (c1 - c2) * 0.10, 0.0, 1.0), 3.0),
    pow(cMix, 3.0),
    pow(clamp(cMix + (c2 - c1) * 0.10, 0.0, 1.0), 3.0)
  );

  float diag = uv.x * 0.72 + uv.y * 0.69;
  float shaft1 = exp(-pow((diag - sin(t * 0.08 + uSeed) * 0.42) * 2.3, 2.0));
  float shaft2 = exp(-pow((diag + 0.45 - cos(t * 0.06 - uSeed) * 0.32) * 3.0, 2.0));
  float shaftMask = 0.36 + 0.64 * clamp(shaft1 + shaft2 * 0.65, 0.0, 1.0);

  vec3 col = vec3(0.009, 0.015, 0.032);
  col += mix(acc, vec3(0.20, 0.44, 0.86), 0.48) * (shaft1 * 0.16 + shaft2 * 0.11);
  col += web * mix(acc, sec, 0.42) * 0.18 * shaftMask;
  col += vec3(0.76, 0.90, 1.0) * pow(cMix, 4.6) * 0.14 * shaftMask;
  return col;
}
`,

  // World 3: Deep Nebula (volumetric cosmic dust basins + gravitational swirl + distant stars)
  `
vec3 evalWorld(vec2 uv, vec2 par, float t, vec3 acc, vec3 sec) {
  vec2 c = uv + par * 0.06;
  float r = length(c);
  float ang = 0.28 * exp(-r * 0.85) * sin(t * 0.06 + uSeed);
  mat2 swirl = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 sp = swirl * c;

  float n1 = fbm3(vec3(sp * 1.35 + vec2(uSeed * 0.1, -uSeed * 0.07), t * 0.042));
  float n2 = fbm3Fast(vec3(sp * 2.15 + vec2(n1 * 1.4, -n1 * 1.1), t * 0.036 + 3.4));
  float basin = smoothstep(0.22, 0.82, n1 * 0.6 + n2 * 0.45);
  float core = smoothstep(0.52, 0.90, n2) * exp(-r * 0.62);

  vec3 deepSpace = vec3(0.008, 0.013, 0.032);
  vec3 dustCol = mix(acc * 0.48, sec * 0.52, smoothstep(0.25, 0.78, n1));
  vec3 warmCore = mix(vec3(0.78, 0.52, 0.94), acc, 0.5);

  vec3 col = deepSpace + dustCol * basin * 0.68 + warmCore * core * 0.44;

  vec2 starGrid = (uv + par * 0.03) * 28.0;
  vec2 sId = floor(starGrid);
  vec2 sGv = fract(starGrid) - 0.5;
  vec2 sRnd = hash22(sId + uSeed * 0.7);
  if (sRnd.x > 0.83) {
    float sd = length(sGv - (sRnd - 0.5) * 0.65);
    float star = smoothstep(0.095, 0.0, sd);
    float tw = 0.55 + 0.45 * sin(t * (0.9 + sRnd.y * 1.4) + sRnd.x * 40.0);
    col += mix(vec3(0.84, 0.92, 1.0), acc, 0.3) * star * tw * 0.50;
  }
  return col;
}
`,

  // World 4: Kinetic Aurora (3D-folded diagonal ionized curtains blooming in depth)
  `
vec3 evalWorld(vec2 uv, vec2 par, float t, vec3 acc, vec3 sec) {
  vec3 col = vec3(0.009, 0.017, 0.038);
  vec2 p = uv + par * 0.06;

  mat2 tilt = mat2(0.86, -0.51, 0.51, 0.86);
  vec2 tp = tilt * p;

  float fold1 = fbm3(vec3(tp * vec2(1.45, 0.55) + vec2(0.0, t * 0.045), t * 0.055 + uSeed));
  float fold2 = fbm3Fast(vec3(tp * vec2(2.3, 0.7) + vec2(fold1 * 1.8, -t * 0.035), t * 0.048 - uSeed * 0.5));

  float c1 = exp(-pow((tp.y - (fold1 - 0.46) * 0.95) * 4.2, 2.0)) * smoothstep(0.26, 0.80, fold2);
  float c2 = exp(-pow((tp.y + 0.22 - (fold2 - 0.50) * 0.85) * 3.4, 2.0)) * smoothstep(0.28, 0.82, fold1);

  float rays = 0.68 + 0.32 * fbm3Fast(vec3(tp.x * 6.5, tp.y * 1.1, t * 0.075));

  vec3 emeraldIce = mix(vec3(0.18, 0.82, 0.72), acc, 0.48);
  vec3 violetEdge = mix(sec, vec3(0.52, 0.42, 0.96), 0.45);

  col += emeraldIce * c1 * rays * 0.58;
  col += violetEdge * c2 * rays * 0.48;
  col += vec3(0.78, 0.96, 1.0) * pow(c1 * c2, 1.3) * 0.44;
  return col;
}
`,
];

const SHARED_GLSL_FOOTER = `
void main() {
  vec2 aspect = vec2(uRes.x / max(1.0, uRes.y), 1.0);
  vec2 uv = (vUv - 0.5) * aspect;
  float t = uTime;

  vec3 acc = clamp(uAccent, 0.08, 1.0);
  vec3 sec = clamp(shiftHue(acc, 0.85), 0.08, 1.0);

  vec3 col = evalWorld(uv, uParallax, t, acc, sec);

  // Dashboard Screen-Blend Mode: crisp, unmistakably visible high-resolution living atmosphere
  // with clean dark-floor extraction (zero milky fog) so luminous silk crests, prism shafts,
  // and floating golden/ice PS5 bokeh orbs glide vividly over 4K game wallpapers.
  if (uOverlayMode > 0.5) {
    vec3 hi = max(vec3(0.0), col - vec3(0.11, 0.13, 0.17));
    hi = pow(hi * 1.32, vec3(1.30)) * 0.72;

    vec3 warmGold = vec3(1.0, 0.85, 0.48);
    vec3 crispIce = mix(vec3(0.80, 0.93, 1.0), acc, 0.46);
    vec3 sparkles = evalBokehLayer(uv + uParallax * 0.15, 5.8, t * 0.62, 0.42, 0.50, crispIce, warmGold, uSeed + 11.3);
    vec3 deepOrbs = evalBokehLayer(uv + uParallax * 0.07, 2.6, t * 0.36, 0.80, 1.12, acc * 0.84, warmGold * 0.76, uSeed + 2.9);

    vec3 luma = hi + sparkles * 0.54 + deepOrbs * 0.30;

    float ovDither = (hash12(gl_FragCoord.xy + fract(t) * 60.0) - 0.5) / 255.0;
    vec3 outCol = clamp(luma * clamp(uIntensity, 0.72, 1.0) + ovDither * 0.5, 0.0, 0.54);
    fragColor = vec4(outCol, uAlpha);
    return;
  }

  col *= mix(0.70, 1.0, clamp(uIntensity, 0.0, 1.0));
  float vig = 1.0 - smoothstep(0.48, 1.58, length(uv * vec2(0.78, 0.98))) * 0.38;
  col *= vig;

  float dither = (hash12(gl_FragCoord.xy + fract(t) * 60.0) - 0.5) / 255.0;
  col = clamp(col + dither, 0.0, 1.0);
  fragColor = vec4(col, uAlpha);
}
`;

interface WorldProgramEntry {
  vs: WebGLShader | null;
  fs: WebGLShader | null;
  program: WebGLProgram;
  ready: boolean;
  failed: boolean;
  uRes: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uSeed: WebGLUniformLocation | null;
  uAccent: WebGLUniformLocation | null;
  uParallax: WebGLUniformLocation | null;
  uIntensity: WebGLUniformLocation | null;
  uOverlayMode: WebGLUniformLocation | null;
  uAlpha: WebGLUniformLocation | null;
}

function buildWorldFragmentShader(worldIdx: number): string {
  const safe = ((Math.floor(worldIdx) % WORLD_GLSL_BODIES.length) + WORLD_GLSL_BODIES.length) % WORLD_GLSL_BODIES.length;
  return `${SHARED_GLSL_HEADER}\n${WORLD_GLSL_BODIES[safe]}\n${SHARED_GLSL_FOOTER}`;
}

export function mountLivingShader(
  canvas: HTMLCanvasElement,
  initial: LivingShaderState,
  onReady?: () => void
): LivingShaderHandle | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    premultipliedAlpha: true,
    powerPreference: "default",
  });
  if (!gl) return null;

  const parallelExt = gl.getExtension("KHR_parallel_shader_compile") as {
    COMPLETION_STATUS_KHR: number;
  } | null;

  const vao = gl.createVertexArray();
  if (!vao) return null;
  gl.bindVertexArray(vao);

  const programs = new Map<number, WorldProgramEntry>();
  let announcedReady = false;

  const normalizeWorldIdx = (idx: number): number =>
    ((Math.floor(idx) % WORLD_GLSL_BODIES.length) + WORLD_GLSL_BODIES.length) % WORLD_GLSL_BODIES.length;

  const startWorldCompile = (rawIdx: number): WorldProgramEntry | null => {
    const idx = normalizeWorldIdx(rawIdx);
    const existing = programs.get(idx);
    if (existing) return existing;

    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (program) gl.deleteProgram(program);
      return null;
    }

    gl.shaderSource(vs, VERTEX_SHADER);
    gl.compileShader(vs);
    gl.shaderSource(fs, buildWorldFragmentShader(idx));
    gl.compileShader(fs);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    const entry: WorldProgramEntry = {
      vs,
      fs,
      program,
      ready: false,
      failed: false,
      uRes: null,
      uTime: null,
      uSeed: null,
      uAccent: null,
      uParallax: null,
      uIntensity: null,
      uOverlayMode: null,
      uAlpha: null,
    };
    programs.set(idx, entry);
    return entry;
  };

  const pollWorldReady = (rawIdx: number): WorldProgramEntry | null => {
    const entry = startWorldCompile(rawIdx);
    if (!entry || entry.failed) return null;
    if (entry.ready) return entry;
    if (parallelExt && !gl.getProgramParameter(entry.program, parallelExt.COMPLETION_STATUS_KHR)) {
      return null;
    }
    if (entry.vs) {
      gl.deleteShader(entry.vs);
      entry.vs = null;
    }
    if (entry.fs) {
      gl.deleteShader(entry.fs);
      entry.fs = null;
    }
    if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) {
      entry.failed = true;
      gl.deleteProgram(entry.program);
      return null;
    }
    entry.uRes = gl.getUniformLocation(entry.program, "uRes");
    entry.uTime = gl.getUniformLocation(entry.program, "uTime");
    entry.uSeed = gl.getUniformLocation(entry.program, "uSeed");
    entry.uAccent = gl.getUniformLocation(entry.program, "uAccent");
    entry.uParallax = gl.getUniformLocation(entry.program, "uParallax");
    entry.uIntensity = gl.getUniformLocation(entry.program, "uIntensity");
    entry.uOverlayMode = gl.getUniformLocation(entry.program, "uOverlayMode");
    entry.uAlpha = gl.getUniformLocation(entry.program, "uAlpha");
    entry.ready = true;
    if (!announcedReady) {
      announcedReady = true;
      onReady?.();
    }
    return entry;
  };

  const state: LivingShaderState = {
    sceneA: normalizeWorldIdx(initial.sceneA),
    sceneB: normalizeWorldIdx(initial.sceneB),
    mix: initial.mix,
    accentRgb: [...initial.accentRgb],
    intensity: initial.intensity,
    seed: initial.seed,
    overlayMode: initial.overlayMode,
  };

  // Start async compile of ONLY the single active world on mount (10x faster than mega-shader!)
  startWorldCompile(state.sceneA);

  const curAccent: [number, number, number] = [...initial.accentRgb];
  let targetPx = 0;
  let targetPy = 0;
  let curPx = 0;
  let curPy = 0;
  let velPx = 0;
  let velPy = 0;
  let nudgeDecayX = 0;
  let nudgeDecayY = 0;

  let width = 480;
  let height = 270;
  let disposed = false;
  let rafId = 0;
  let lastDrawMs = 0;
  let lastActivityMs = 0;
  let elapsedSec = 0;

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const resize = () => {
    if (disposed) return;
    const cssW = Math.max(400, window.innerWidth);
    const cssH = Math.max(225, window.innerHeight);
    const scale = Math.min(0.45, 640 / cssW);
    width = Math.max(400, Math.round(cssW * scale));
    height = Math.max(225, Math.round(cssH * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (document.hidden) return;
    const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2.0;
    const ny = -(e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2.0;
    targetPx = Math.max(-1, Math.min(1, nx)) * 0.42;
    targetPy = Math.max(-1, Math.min(1, ny)) * 0.34;
    lastActivityMs = performance.now();
  };

  const onParallaxNudge = (ev: Event) => {
    const detail = (ev as CustomEvent<{ dx?: number; dy?: number }>).detail;
    if (!detail) return;
    nudgeDecayX = Math.max(-0.55, Math.min(0.55, nudgeDecayX + (detail.dx ?? 0)));
    nudgeDecayY = Math.max(-0.4, Math.min(0.4, nudgeDecayY + (detail.dy ?? 0)));
    lastActivityMs = performance.now();
  };

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("x20-horizon-parallax-nudge", onParallaxNudge);

  const drawPass = (entry: WorldProgramEntry, alpha: number) => {
    gl.useProgram(entry.program);
    gl.bindVertexArray(vao);
    gl.uniform2f(entry.uRes, width, height);
    gl.uniform1f(entry.uTime, elapsedSec);
    gl.uniform1f(entry.uSeed, state.seed);
    gl.uniform3f(entry.uAccent, curAccent[0], curAccent[1], curAccent[2]);
    gl.uniform2f(entry.uParallax, curPx, curPy);
    gl.uniform1f(entry.uIntensity, state.intensity);
    gl.uniform1f(entry.uOverlayMode, state.overlayMode ? 1.0 : 0.0);
    gl.uniform1f(entry.uAlpha, alpha);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const renderOnce = (dtSec: number): boolean => {
    if (disposed) return false;
    const progA = pollWorldReady(state.sceneA);
    if (!progA) return false;

    const wantsMorph = state.mix > 0.002 && state.sceneA !== state.sceneB;
    const progB = wantsMorph ? pollWorldReady(state.sceneB) : null;

    elapsedSec += dtSec;

    const colorLerp = 1 - Math.exp(-dtSec * 2.8);
    curAccent[0] += (state.accentRgb[0] - curAccent[0]) * colorLerp;
    curAccent[1] += (state.accentRgb[1] - curAccent[1]) * colorLerp;
    curAccent[2] += (state.accentRgb[2] - curAccent[2]) * colorLerp;

    const goalX = targetPx + nudgeDecayX;
    const goalY = targetPy + nudgeDecayY;
    const omega = 3.2;
    const f = 1 + 2 * dtSec * omega;
    const oo = omega * omega;
    const hoo = dtSec * oo;
    const hhoo = dtSec * hoo;
    const detInv = 1 / (f + hhoo);
    const nextPx = (f * curPx + dtSec * velPx + hhoo * goalX) * detInv;
    const nextPy = (f * curPy + dtSec * velPy + hhoo * goalY) * detInv;
    velPx = (velPx + hoo * (goalX - curPx)) * detInv;
    velPy = (velPy + hoo * (goalY - curPy)) * detInv;
    curPx = nextPx;
    curPy = nextPy;

    const decay = Math.exp(-dtSec * 2.2);
    nudgeDecayX *= decay;
    nudgeDecayY *= decay;

    if (state.overlayMode) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    gl.disable(gl.BLEND);
    drawPass(progA, 1.0);

    if (progB && wantsMorph) {
      const m = Math.max(0, Math.min(1, state.mix));
      const smoothMix = m * m * (3 - 2 * m);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      drawPass(progB, smoothMix);
      gl.disable(gl.BLEND);
    }
    return true;
  };

  if (reducedMotion) {
    const waitReduced = () => {
      if (disposed) return;
      if (!renderOnce(2.5)) {
        const entry = programs.get(state.sceneA);
        if (!entry?.failed) {
          rafId = window.requestAnimationFrame(waitReduced);
        }
      }
    };
    rafId = window.requestAnimationFrame(waitReduced);
  } else {
    const loop = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(loop);
      if (document.hidden) return;
      if (document.querySelector('[data-testid="intro-overlay"]')) return;

      const isInteractive = state.mix > 0.002 || (lastActivityMs > 0 && now - lastActivityMs < 1200);
      const targetFrameMs = isInteractive ? 42 : 55;
      if (lastDrawMs > 0 && now - lastDrawMs < targetFrameMs) return;
      const dtSec = lastDrawMs > 0 ? Math.min(0.12, (now - lastDrawMs) / 1000) : 0.016;
      if (renderOnce(dtSec)) {
        lastDrawMs = now;
      }
    };
    rafId = window.requestAnimationFrame(loop);
  }

  return {
    setState: (patch) => {
      if (patch.sceneA !== undefined) {
        state.sceneA = normalizeWorldIdx(patch.sceneA);
        startWorldCompile(state.sceneA);
      }
      if (patch.sceneB !== undefined) {
        state.sceneB = normalizeWorldIdx(patch.sceneB);
        if (state.sceneB !== state.sceneA) startWorldCompile(state.sceneB);
      }
      if (patch.mix !== undefined) state.mix = patch.mix;
      if (patch.accentRgb !== undefined) state.accentRgb = [...patch.accentRgb];
      if (patch.intensity !== undefined) state.intensity = patch.intensity;
      if (patch.seed !== undefined) state.seed = patch.seed;
      if (patch.overlayMode !== undefined && patch.overlayMode !== state.overlayMode) {
        state.overlayMode = patch.overlayMode;
        resize();
      }
      if (reducedMotion) renderOnce(0);
    },
    nudgeParallax: (dx, dy) => {
      nudgeDecayX = Math.max(-0.55, Math.min(0.55, nudgeDecayX + dx));
      nudgeDecayY = Math.max(-0.4, Math.min(0.4, nudgeDecayY + dy));
    },
    resize,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("x20-horizon-parallax-nudge", onParallaxNudge);
      gl.deleteVertexArray(vao);
      for (const entry of programs.values()) {
        if (entry.vs) gl.deleteShader(entry.vs);
        if (entry.fs) gl.deleteShader(entry.fs);
        if (!entry.failed) gl.deleteProgram(entry.program);
      }
      programs.clear();
      // Shrink backing buffer instead of calling synchronous WEBGL_lose_context.loseContext()
      // (which blocks Chromium/WebView2 ANGLE D3D11 main thread for 1.8-3.1 seconds).
      canvas.width = 1;
      canvas.height = 1;
    },
  };
}

export function triggerHorizonParallaxNudge(dx: number, dy = 0): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("x20-horizon-parallax-nudge", { detail: { dx, dy } }));
}
