export type CueName =
  | "nav"
  | "enter"
  | "back"
  | "button"
  | "success"
  | "error"
  | "key"
  | "keyDelete";

const POOLS: Record<CueName, string[]> = {
  button: [
    "/sounds/ui/button-1.wav",
    "/sounds/ui/button-2.wav",
    "/sounds/ui/button-3.wav",
    "/sounds/ui/button-4.wav",
  ],
  nav: [
    "/sounds/ui/nav-next-a.wav",
    "/sounds/ui/nav-next-b.wav",
    "/sounds/ui/nav-next-c.wav",
  ],
  enter: ["/sounds/ui/enter-1.wav", "/sounds/ui/enter-2.wav"],
  back: ["/sounds/ui/back.wav"],
  success: ["/sounds/ui/enter-1.wav", "/sounds/ui/enter-2.wav"],
  error: ["/sounds/ui/back.wav"],
  key: [
    "/sounds/ui/key-1.wav",
    "/sounds/ui/key-2.wav",
    "/sounds/ui/key-3.wav",
    "/sounds/ui/key-4.wav",
  ],
  keyDelete: ["/sounds/ui/key-delete.wav"],
};

const MUTE_KEY = "voltgeist_audio_muted";
const VOL_KEY = "voltgeist_audio_volume";

function readInitialMuted(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(MUTE_KEY) === "1";
}

function readInitialVolume(): number {
  if (typeof window === "undefined") return 0.55;
  const raw = Number(window.localStorage.getItem(VOL_KEY));
  return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : 0.55;
}

let audioMuted = readInitialMuted();
let audioVolume = readInitialVolume();
const lastIndex: Record<string, number> = {};
const bufferCache = new Map<string, AudioBuffer>();
const loadingUrls = new Set<string>();
let audioCtx: AudioContext | null = null;
let lastKeyMs = 0;
let listenersInstalled = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function preloadBuffer(src: string): void {
  if (bufferCache.has(src) || loadingUrls.has(src) || typeof fetch === "undefined") return;
  const ctx = getAudioContext();
  if (!ctx) return;
  loadingUrls.add(src);
  void fetch(src)
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error("bad status"))))
    .then((arr) => ctx.decodeAudioData(arr))
    .then((decoded) => {
      bufferCache.set(src, decoded);
    })
    .catch(() => {
      // Ignore audio preload failures in headless or restricted environments
    })
    .finally(() => {
      loadingUrls.delete(src);
    });
}

export function isAudioMuted(): boolean {
  return audioMuted;
}

export function setAudioMuted(muted: boolean): void {
  audioMuted = muted;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  }
}

export function getAudioVolume(): number {
  return audioVolume;
}

export function setAudioVolume(vol: number): void {
  audioVolume = Math.max(0, Math.min(1, vol));
  if (typeof window !== "undefined") {
    window.localStorage.setItem(VOL_KEY, String(audioVolume));
  }
}

function pickFromPool(group: CueName): string {
  const pool = POOLS[group];
  if (pool.length <= 1) return pool[0];
  let idx = Math.floor(Math.random() * pool.length);
  if (lastIndex[group] === idx) {
    idx = (idx + 1) % pool.length;
  }
  lastIndex[group] = idx;
  return pool[idx];
}

export function playCue(cue: CueName): void {
  if (audioMuted || audioVolume <= 0 || typeof window === "undefined") {
    return;
  }
  if (cue === "key" || cue === "keyDelete") {
    const now = performance.now();
    if (now - lastKeyMs < 45) return;
    lastKeyMs = now;
  }
  const src = pickFromPool(cue);
  const ctx = getAudioContext();
  if (!ctx) return;
  const buf = bufferCache.get(src);
  if (!buf) {
    preloadBuffer(src);
    return;
  }
  try {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buf;
    gain.gain.value = audioVolume;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore audio errors in headless environments
  }
}

/**
 * Synthesizes a calm, low-pass warm console wake chord (Cmaj9) using Web Audio.
 * Strictly dark-room gentle with zero sharp transients or impact slams.
 */
export function playConsoleWakeChord(): void {
  if (audioMuted || audioVolume <= 0 || typeof window === "undefined") {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    const lpf = ctx.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.setValueAtTime(140, now);
    lpf.frequency.exponentialRampToValueAtTime(820, now + 1.45);
    lpf.frequency.exponentialRampToValueAtTime(220, now + 4.05);
    lpf.Q.value = 0.72;

    const peakGain = Math.max(0.02, Math.min(0.16, audioVolume * 0.22));
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(peakGain, now + 0.95);
    master.gain.exponentialRampToValueAtTime(peakGain * 0.56, now + 2.45);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 4.15);

    lpf.connect(master);
    master.connect(ctx.destination);

    // Warm Cmaj9 voicing (C2, G2, D3, E3, G3) with gentle stereo detune warmth
    const voices = [
      { freq: 65.41, gain: 0.34, detune: -2.0 },
      { freq: 98.0, gain: 0.26, detune: 1.8 },
      { freq: 146.83, gain: 0.14, detune: -1.5 },
      { freq: 164.81, gain: 0.13, detune: 1.4 },
      { freq: 196.0, gain: 0.11, detune: -1.2 },
    ];

    voices.forEach((v, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(v.freq, now);
      osc.detune.setValueAtTime(v.detune, now);
      g.gain.setValueAtTime(v.gain, now);
      osc.connect(g);
      g.connect(lpf);
      osc.start(now + i * 0.055);
      osc.stop(now + 4.2);
    });
  } catch {
    // Ignore autoplay restrictions or headless audio errors
  }
}

/**
 * Installs global zero-lag Web Audio tactile feedback on buttons, tabs, switches, and inputs.
 */
export function installGlobalConsoleFeedback(): () => void {
  if (typeof window === "undefined" || listenersInstalled) return () => {};
  listenersInstalled = true;

  const warmAll = () => {
    for (const list of Object.values(POOLS)) {
      for (const src of list) {
        preloadBuffer(src);
      }
    }
  };
  // Decode core UI cues lazily after first paint so startup stays instantaneous
  const warmTimer = window.setTimeout(warmAll, 350);

  const onClick = (ev: MouseEvent) => {
    const target = ev.target as HTMLElement | null;
    const btn = target?.closest("button, [role='tab'], [role='switch']") as HTMLElement | null;
    if (!btn || (btn as HTMLButtonElement).disabled) return;
    const explicit = btn.dataset.cue as CueName | "none" | undefined;
    if (explicit === "none") return;
    if (explicit) {
      playCue(explicit);
      return;
    }
    const role = btn.getAttribute("role");
    if (role === "tab") playCue("nav");
    else playCue("button");
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const isInput =
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.isContentEditable;
    if (!isInput) return;
    if (ev.key === "Backspace" || ev.key === "Delete") {
      playCue("keyDelete");
    } else if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      playCue("key");
    }
  };

  window.addEventListener("click", onClick, true);
  window.addEventListener("keydown", onKeyDown, true);
  return () => {
    listenersInstalled = false;
    window.clearTimeout(warmTimer);
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("keydown", onKeyDown, true);
  };
}
