import * as THREE from "three";

export type WakeStage = "waking" | "focusing" | "settling" | "done";

export interface ConsoleWakeOptions {
  container: HTMLElement;
  durationSec?: number;
  onFirstFrame?: () => void;
  onStageChange?: (stage: WakeStage) => void;
  onComplete?: () => void;
}

export interface ConsoleWakeHandle {
  skip: () => void;
  dispose: () => void;
}

/**
 * Calm, dark-room-safe WebGL2 Console Wake Engine (Hybrid A + B + C):
 * - Deep midnight sapphire twilight + warm amber dusk wash (true linear color values)
 * - Soft matte-translucent XMB silk ribbons gliding gently across center
 * - Subtle macOS smoked-glass diagonal reflection veil lifting into focus
 * - Soft out-of-focus PS5 twilight bokeh dust drifting & settling over the awakened Home UI
 * - Complete GPU context & buffer disposal once the wake finishes (0% idle GPU/VRAM)
 */
export function mountConsoleWakeScene(options: ConsoleWakeOptions): ConsoleWakeHandle | null {
  const { container, durationSec = 4.3, onFirstFrame, onStageChange, onComplete } = options;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      // Keep laptop Optimus dGPUs asleep on boot while still running silky smooth on iGPU/dGPU
      powerPreference: "default",
    });
  } catch {
    return null;
  }

  const rawW = Math.max(320, container.clientWidth || window.innerWidth);
  const rawH = Math.max(240, container.clientHeight || window.innerHeight);
  // Cap soft twilight wake shader backing store to 960px wide so laptops compile & run at locked 60 FPS with zero stall
  const wakeScale = Math.min(1.0, 960 / rawW);
  const width = Math.max(320, Math.round(rawW * wakeScale));
  const height = Math.max(240, Math.round(rawH * wakeScale));

  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 40);
  camera.position.set(0, 0, 5.1);

  const uniforms = {
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uSkipFade: { value: 1 },
    uSeed: { value: Math.random() * 100.0 + 1.7 },
    uResolution: { value: new THREE.Vector2(width, height) },
  };

  // =========================================================================
  // Layer 1: Randomized 3D Domain-Warped Twilight Vapor + Smoked-Glass Lift
  // =========================================================================
  const veilGeo = new THREE.PlaneGeometry(20, 12, 1, 1);
  const veilMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uSkipFade;
      uniform float uSeed;
      varying vec2 vUv;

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
        return mix(
          mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
          mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
          u.z
        );
      }

      const mat2 ROT = mat2(0.80, -0.60, 0.60, 0.80);

      float fbm2(vec3 p) {
        float v = 0.56 * noise3(p);
        p.xy = ROT * p.xy * 2.04 + vec2(11.7, 23.1);
        p.z = p.z * 1.92 + 7.3;
        v += 0.28 * noise3(p);
        return v;
      }

      float fbm3(vec3 p) {
        float v = 0.0;
        float a = 0.54;
        for (int i = 0; i < 3; i++) {
          v += a * noise3(p);
          p.xy = ROT * p.xy * 2.04 + vec2(11.7, 23.1);
          p.z = p.z * 1.92 + 7.3;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 c = vUv - 0.5;
        float driftX = sin(uTime * 0.22 + uSeed) * 0.06;
        float driftY = cos(uTime * 0.17 - uSeed * 0.7) * 0.04;

        // True linear values for deep OLED twilight sapphire + warm dusk wash
        float navyWash = exp(-length((c - vec2(-0.14 + driftX, 0.08 + driftY)) * vec2(1.08, 1.42)) * 2.15);
        float warmWash = exp(-length((c - vec2(0.22 - driftX, -0.08 + driftY)) * vec2(1.22, 1.62)) * 2.45);

        vec3 base = vec3(0.0016, 0.0032, 0.0102) * smoothstep(0.0, 0.20, uProgress);
        float introBreath = smoothstep(0.0, 0.24, uProgress);
        vec3 sapphire = vec3(0.014, 0.044, 0.145) * navyWash * introBreath;
        vec3 warmDusk = vec3(0.078, 0.046, 0.016) * warmWash * smoothstep(0.06, 0.42, uProgress);

        // Organic 3D domain-warped twilight vapor (fast 2-octave warp + 3-octave silk ridge for instant shader compile)
        vec2 p = c * vec2(2.3, 1.5);
        vec3 st = vec3(p, uTime * 0.14 + uSeed * 0.23);
        vec2 q = vec2(fbm2(st), fbm2(st + vec3(5.2, 1.3, 2.7)));
        float f = fbm3(vec3(p + 1.95 * q, uTime * 0.11 + uSeed * 0.13));
        float ridge = pow(clamp(1.0 - abs(f * 2.0 - 1.0), 0.0, 1.0), 2.5);
        float vaporBody = smoothstep(0.25, 0.85, f);

        float vaporEnv = smoothstep(0.03, 0.28, uProgress) * (1.0 - smoothstep(0.56, 0.86, uProgress));
        vec3 deepAzure = vec3(0.040, 0.135, 0.37);
        vec3 softSilk = vec3(0.18, 0.30, 0.56);
        vec3 amberBloom = vec3(0.22, 0.13, 0.05);

        // Subtle macOS smoked-glass diagonal reflection passing calmly as the glass clears
        float sheenPos = mix(-0.88, 0.94, smoothstep(0.18, 0.78, uProgress));
        float diag = c.x * 0.76 + c.y * 0.65;
        float glassSheen = exp(-pow((diag - sheenPos) * 3.6, 2.0)) * 0.024 * (1.0 - smoothstep(0.62, 0.88, uProgress));

        vec3 col = base + sapphire + warmDusk;
        col += deepAzure * vaporBody * 0.22 * vaporEnv;
        col += softSilk * ridge * 0.24 * vaporEnv;
        col += amberBloom * ridge * smoothstep(0.35, 0.85, q.x) * 0.18 * vaporEnv;
        col += vec3(0.24, 0.38, 0.66) * glassSheen;

        // Micro-dither prevents 8-bit gradient banding in dark rooms
        float dither = (fract(sin(dot(vUv * 512.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.0022;
        col += dither;

        // Hold calm twilight through 46% (~2.0s), then smoothly lift the veil through 84% (~3.6s)
        float veilAlpha = (1.0 - smoothstep(0.46, 0.84, uProgress)) * uSkipFade;

        gl_FragColor = vec4(col, veilAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const veilMesh = new THREE.Mesh(veilGeo, veilMat);
  veilMesh.position.z = -2.2;
  scene.add(veilMesh);

  // =========================================================================
  // Layer 2: Soft PS5 Out-of-Focus Twilight Bokeh Dust Settling Into Home UI
  // =========================================================================
  const moteCount = 165;
  const motePos = new Float32Array(moteCount * 3);
  const moteMeta = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 10.6;
    motePos[i * 3 + 1] = (Math.random() - 0.5) * 5.8;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 4.2;
    moteMeta[i * 3] = Math.random(); // warm gold vs pale sapphire tint
    moteMeta[i * 3 + 1] = 0.25 + Math.random() * 0.65; // calm upward drift speed
    moteMeta[i * 3 + 2] = 0.45 + Math.random() * 1.15; // soft bokeh orb size
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute("aMeta", new THREE.BufferAttribute(moteMeta, 3));

  const moteMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      uniform float uTime;
      uniform float uProgress;
      uniform float uSkipFade;
      varying float vAlpha;
      varying float vWarm;
      varying float vBlur;

      void main() {
        vec3 p = position;
        // Weightless twilight drift that gently decelerates as the Home UI settles
        float settleSlow = 1.0 - smoothstep(0.62, 1.0, uProgress) * 0.45;
        p.y += mod(uTime * 0.135 * aMeta.y * settleSlow + aMeta.x * 5.8, 5.8) - 2.9;
        p.x += sin(uTime * 0.22 + aMeta.x * 9.2) * 0.24;
        p.z += uProgress * 0.48;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float depthDist = abs(-mv.z - 4.4);
        vBlur = clamp(depthDist * 0.45, 0.14, 0.95);
        gl_PointSize = clamp((104.0 / max(1.4, -mv.z * 5.2)) * aMeta.z * (0.76 + vBlur * 1.12), 4.0, 32.0);

        float breathe = 0.56 + 0.44 * sin(uTime * 0.82 * aMeta.y + aMeta.x * 16.0);
        float enter = smoothstep(0.05, 0.28, uProgress);
        // Dust lingers gracefully past the veil lift and settles into the Home UI by 1.0
        float exit = 1.0 - smoothstep(0.76, 1.0, uProgress);
        vAlpha = breathe * enter * exit * (0.58 - vBlur * 0.25) * uSkipFade;
        vWarm = aMeta.x;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vWarm;
      varying float vBlur;

      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;

        // Soft camera-lens bokeh disc with gentle warm twilight center (zero harsh white glare)
        float softness = mix(0.24, 0.48, vBlur);
        float disc = 1.0 - smoothstep(0.5 - softness, 0.5, d);
        float core = exp(-d * d * 10.0) * 0.42;

        vec3 warmGold = vec3(0.74, 0.48, 0.17);
        vec3 coolSapphire = vec3(0.18, 0.38, 0.80);
        vec3 col = mix(coolSapphire, warmGold, smoothstep(0.24, 0.72, vWarm));

        gl_FragColor = vec4(col * (0.84 + core), disc * vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motePoints = new THREE.Points(moteGeo, moteMat);
  scene.add(motePoints);

  const timer = new THREE.Timer();
  timer.connect(document);

  let disposed = false;
  let skipping = false;
  let skipAlpha = 1;
  let currentStage: WakeStage = "waking";
  let completed = false;
  let firstFramePainted = false;

  const emitStage = (next: WakeStage) => {
    if (next === currentStage) return;
    currentStage = next;
    onStageChange?.(next);
  };

  const onResize = () => {
    if (disposed) return;
    const cw = Math.max(320, container.clientWidth || window.innerWidth);
    const ch = Math.max(240, container.clientHeight || window.innerHeight);
    const s = Math.min(1.0, 960 / cw);
    const w = Math.max(320, Math.round(cw * s));
    const h = Math.max(240, Math.round(ch * s));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    uniforms.uResolution.value.set(w, h);
  };
  window.addEventListener("resize", onResize);

  const finishOnce = () => {
    if (completed) return;
    completed = true;
    emitStage("done");
    onComplete?.();
  };

  const MIN_FRAME_MS = 1000 / 60;
  let lastRenderMs = 0;

  const animate = (nowMs: number) => {
    if (disposed || document.hidden) return;
    if (lastRenderMs > 0 && nowMs - lastRenderMs < MIN_FRAME_MS) return;
    lastRenderMs = nowMs;
    timer.update();
    const delta = Math.min(0.05, timer.getDelta());
    const elapsed = timer.getElapsed();
    const progress = Math.min(1, elapsed / durationSec);

    if (skipping) {
      skipAlpha = Math.max(0, skipAlpha - delta * 5.5);
      uniforms.uSkipFade.value = skipAlpha;
      if (skipAlpha <= 0.005) {
        finishOnce();
        return;
      }
    } else {
      if (progress >= 0.44 && currentStage === "waking") {
        emitStage("focusing");
      }
      if (progress >= 0.74 && (currentStage === "waking" || currentStage === "focusing")) {
        emitStage("settling");
      }
      if (progress >= 1.0) {
        finishOnce();
        return;
      }
    }

    // Gentle damped dolly glide for subtle 3D parallax
    const targetZ = 5.1 - progress * 0.55;
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 3.6, delta);

    uniforms.uTime.value = elapsed;
    uniforms.uProgress.value = progress;
    renderer.render(scene, camera);

    if (!firstFramePainted) {
      firstFramePainted = true;
      onFirstFrame?.();
    }
  };

  onStageChange?.("waking");
  // Paint frame 0 synchronously before handing over to the RAF loop so there is zero blank flash
  renderer.render(scene, camera);
  // Reset timer AFTER initial shader compile so cold GPU startup never cuts into the 4.3s calm wake
  timer.reset();
  firstFramePainted = true;
  onFirstFrame?.();
  renderer.setAnimationLoop(animate);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener("resize", onResize);
    renderer.setAnimationLoop(null);
    timer.disconnect();
    veilGeo.dispose();
    veilMat.dispose();
    moteGeo.dispose();
    moteMat.dispose();
    renderer.dispose();
    // Avoid synchronous WEBGL_lose_context.loseContext() which stalls ANGLE D3D11 for 2-3s on main thread;
    // shrinking the backing store to 1x1 before removal frees VRAM immediately with 0ms freeze.
    renderer.domElement.width = 1;
    renderer.domElement.height = 1;
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return {
    skip: () => {
      if (disposed || completed) return;
      skipping = true;
      emitStage("settling");
    },
    dispose,
  };
}
