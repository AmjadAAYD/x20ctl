import { useEffect, useState } from "react";

export type PerformancePreference = "auto" | "fast" | "balanced" | "ultra";
export type EffectiveGpuTier = "fast" | "balanced" | "ultra";

export interface GpuProfile {
  renderer: string;
  isIntegratedOrSoftware: boolean;
  detectedTier: EffectiveGpuTier;
  preference: PerformancePreference;
  effectiveTier: EffectiveGpuTier;
}

const PERF_PREF_KEY = "voltgeist_perf_mode_v1";
const GPU_CACHE_KEY = "voltgeist_gpu_detect_v1";
const CHANGE_EVENT = "voltgeist-gpu-tier-changed";

const INTEGRATED_OR_LOW_POWER_RE =
  /intel|uhd|hd graphics|iris|arc\(tm\) graphics|vega|radeon\(tm\) graphics|radeon graphics|780m|760m|740m|680m|660m|610m|swiftshader|microsoft basic|basic render|llvmpipe|softpipe|mesa|vmware|virtualbox|parallels|angle \(microsoft|mali|adreno|powervr/i;

const HIGH_END_DISCRETE_RE =
  /rtx\s*[2-9]\d{3}|gtx\s*(10[678]0|16[56]0|9[78]0)|rx\s*[6-9]\d{3}|radeon rx\s*[5-9]\d{3}|arc\s*a[57]\d{2}|quadro rtx|rtx a\d+/i;

let cachedHardware: { renderer: string; isIntegratedOrSoftware: boolean; detectedTier: EffectiveGpuTier } | null = null;

function probeHardwareOnce(): {
  renderer: string;
  isIntegratedOrSoftware: boolean;
  detectedTier: EffectiveGpuTier;
} {
  if (cachedHardware) return cachedHardware;
  if (typeof window === "undefined") {
    cachedHardware = { renderer: "Unknown GPU", isIntegratedOrSoftware: true, detectedTier: "fast" };
    return cachedHardware;
  }

  try {
    const raw = window.sessionStorage.getItem(GPU_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        renderer?: string;
        isIntegratedOrSoftware?: boolean;
        detectedTier?: EffectiveGpuTier;
      };
      if (parsed.renderer && parsed.detectedTier) {
        cachedHardware = {
          renderer: parsed.renderer,
          isIntegratedOrSoftware: Boolean(parsed.isIntegratedOrSoftware),
          detectedTier: parsed.detectedTier,
        };
        return cachedHardware;
      }
    }
  } catch {
    // ignore storage errors
  }

  let renderer = "Integrated / Standard Graphics";
  let glDetected = false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const gl =
      (canvas.getContext("webgl2", { powerPreference: "default" }) as WebGL2RenderingContext | null) ||
      (canvas.getContext("webgl", { powerPreference: "default" }) as WebGLRenderingContext | null);
    if (gl) {
      glDetected = true;
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        const rawRenderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        if (typeof rawRenderer === "string" && rawRenderer.trim()) {
          renderer = rawRenderer.trim();
        }
      } else {
        const fallback = gl.getParameter(gl.RENDERER);
        if (typeof fallback === "string" && fallback.trim()) {
          renderer = fallback.trim();
        }
      }
      // Clean up throwaway 1x1 canvas without calling blocking loseContext()
      canvas.width = 0;
      canvas.height = 0;
    }
  } catch {
    glDetected = false;
  }

  const reducedMotion = Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
  const lowCores =
    typeof navigator !== "undefined" &&
    typeof navigator.hardwareConcurrency === "number" &&
    navigator.hardwareConcurrency <= 4;

  const matchesIntegrated = !glDetected || INTEGRATED_OR_LOW_POWER_RE.test(renderer);
  const matchesHighDiscrete = !matchesIntegrated && HIGH_END_DISCRETE_RE.test(renderer);

  let detectedTier: EffectiveGpuTier;
  if (reducedMotion || matchesIntegrated || lowCores) {
    detectedTier = "fast";
  } else if (matchesHighDiscrete) {
    detectedTier = "ultra";
  } else {
    detectedTier = "balanced";
  }

  cachedHardware = {
    renderer,
    isIntegratedOrSoftware: matchesIntegrated || !glDetected,
    detectedTier,
  };

  try {
    window.sessionStorage.setItem(GPU_CACHE_KEY, JSON.stringify(cachedHardware));
  } catch {
    // ignore
  }
  return cachedHardware;
}

export function loadPerformancePreference(): PerformancePreference {
  if (typeof window === "undefined") return "auto";
  try {
    const raw = window.localStorage.getItem(PERF_PREF_KEY);
    if (raw === "fast" || raw === "balanced" || raw === "ultra" || raw === "auto") {
      return raw;
    }
  } catch {
    // ignore
  }
  return "auto";
}

function formatGpuDisplayName(raw: string): string {
  // Strip verbose Chromium ANGLE wrapper e.g. "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)"
  const angleInner = raw.match(/^ANGLE\s*\(([^,]+),\s*([^,]+?)(?:\s+Direct3D|\s+OpenGL|\s+Vulkan|\s*\(0x|\s*,|$)/i);
  if (angleInner && angleInner[2]) {
    return angleInner[2].trim();
  }
  return raw.replace(/\s*\(0x[0-9a-fA-F]+\)/g, "").trim();
}

export function getGpuProfile(): GpuProfile {
  const hw = probeHardwareOnce();
  const preference = loadPerformancePreference();
  const effectiveTier: EffectiveGpuTier =
    preference === "auto" ? hw.detectedTier : preference;
  return {
    renderer: formatGpuDisplayName(hw.renderer),
    isIntegratedOrSoftware: hw.isIntegratedOrSoftware,
    detectedTier: hw.detectedTier,
    preference,
    effectiveTier,
  };
}

export function applyGpuTierClass(tier: EffectiveGpuTier): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("x20-gpu-lite", tier === "fast");
  root.classList.toggle("x20-gpu-balanced", tier === "balanced");
  root.setAttribute("data-gpu-tier", tier);
}

export function initGpuTier(): GpuProfile {
  const profile = getGpuProfile();
  applyGpuTierClass(profile.effectiveTier);
  return profile;
}

export function setPerformancePreference(pref: PerformancePreference): GpuProfile {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PERF_PREF_KEY, pref);
    } catch {
      // ignore
    }
  }
  const profile = getGpuProfile();
  applyGpuTierClass(profile.effectiveTier);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: profile }));
  }
  return profile;
}

export function useGpuProfile(): [GpuProfile, (pref: PerformancePreference) => void] {
  const [profile, setProfile] = useState<GpuProfile>(() => initGpuTier());

  useEffect(() => {
    const sync = () => setProfile(getGpuProfile());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return [
    profile,
    (pref: PerformancePreference) => {
      setProfile(setPerformancePreference(pref));
    },
  ];
}
