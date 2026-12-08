import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { playCue } from "../audio";

export type MiniGuideTopic =
  | "overview"
  | "buttons"
  | "curves"
  | "triggers"
  | "macros"
  | "rgb"
  | "screen"
  | "pcmode"
  | "mouse"
  | "device"
  | "setups";

interface GuideMeta {
  eyebrow: string;
  accent: string;
  tips: Array<{ title: string; text: string }>;
}

const GUIDE_DATA: Record<MiniGuideTopic, GuideMeta> = {
  overview: {
    eyebrow: "QUICK TOUR · MEMORY BANKS",
    accent: "#38BDF8",
    tips: [
      {
        title: "4 Instant Memory Banks (Alt + 1..4)",
        text: "Swap between Default, Competitive FPS, Sim Racing, and Endurance tuning on the fly using simple keyboard binds Alt+1 through Alt+4.",
      },
      {
        title: "Every Tile Jumps Straight to Its Workbench",
        text: "Click any module card above to fine-tune curves, paddles, lighting, or PC Mode without digging through menus.",
      },
      {
        title: "Zero-Friction Local & Cloud Sync",
        text: "Edits save directly to your local vault when you hit Apply Changes, and you can publish setups to the Workshop anytime.",
      },
    ],
  },
  buttons: {
    eyebrow: "PRO TIP · REMAPPING & TURBO",
    accent: "#60A5FA",
    tips: [
      {
        title: "Rear Paddles Are Macro Slots, Not Static Buttons",
        text: "Click any M1-M6 pill below the controller to jump straight into the G HUB Macro Studio for full Down/Hold/Up combos.",
      },
      {
        title: "Tap Once on the Pad, Click Output on the Right",
        text: "Select any input button on the left matrix or directly on the controller artwork, then pick its target output or Turbo Hz.",
      },
      {
        title: "Swap Sticks & Invert Y Instantly",
        text: "Left-handed or southpaw player? Flip sticks or invert camera pitch in one toggle without touching in-game menus.",
      },
    ],
  },
  curves: {
    eyebrow: "AIM LAB · RESPONSE CURVES",
    accent: "#34D399",
    tips: [
      {
        title: "Drag Any Node to Shape Micro-Aim",
        text: "Keep the early slope gentle for tiny sniper corrections, then steepen the outer ramp for snappy 180-degree turns.",
      },
      {
        title: "Watch the Dual-Dot Scope Live",
        text: "Move your real sticks to see raw physical input versus curved output in real time, then dial inner deadzone to kill drift.",
      },
      {
        title: "Share Exact Curves with X20C1 Codes",
        text: "Copy an X20C1 curve code to share your aim profile with friends or paste a pro curve right into this channel.",
      },
    ],
  },
  triggers: {
    eyebrow: "TRIGGER LAB · RAPID TRIGGER",
    accent: "#F59E0B",
    tips: [
      {
        title: "Hair-Trigger Fires at a Feather Touch",
        text: "Switch LT/RT stops to Hair and drop actuation to 0.3 mm for instant semi-auto fire in competitive shooters.",
      },
      {
        title: "Independent Reset Distance",
        text: "Rapid Trigger releases the instant your finger lifts by 0.2 mm, letting you re-fire faster than full-travel pulls.",
      },
      {
        title: "Full Travel for Sim Racing",
        text: "Flip back to Full travel on Bank 3 so you keep smooth 0-100% throttle and brake feathering through every corner.",
      },
    ],
  },
  macros: {
    eyebrow: "MACRO STUDIO · HOLD TIMING",
    accent: "#A78BFA",
    tips: [
      {
        title: "Hold Longer = Exact Hold Milliseconds",
        text: "Hit Start Recording and hold any key or pad button. Releasing automatically logs Down -> Hold ms -> Up (Release).",
      },
      {
        title: "Pick the Right Trigger Behavior",
        text: "Use Run Once for drop-shots, Loop While Held for rapid bursts, or Segmented Trigger for separate press/hold/release combos.",
      },
      {
        title: "Fine-Tune Every Millisecond",
        text: "Use the dark +/- steppers on any Hold or Wait row to tighten combo timings down to 5 ms precision.",
      },
    ],
  },
  rgb: {
    eyebrow: "LIGHTING · DUAL OPTICAL STRIPS",
    accent: "#F472B6",
    tips: [
      {
        title: "Live Ambilight & Audio Sync",
        text: "Match your controller's 18-LED dual optical strips to your screen edge colors or pulse them to your game's sub-bass.",
      },
      {
        title: "Click Any Palette Swatch to Paint",
        text: "Build custom 3-stop gradients and save presets per game so your desk shifts color the moment you launch a new title.",
      },
      {
        title: "Eco Saver Pauses LEDs Automatically",
        text: "Need extra wireless hours? Flip Eco Battery Saver in the left rail to pause RGB strips without losing your saved preset.",
      },
    ],
  },
  screen: {
    eyebrow: "SMART DISPLAY · 160x80 LCD",
    accent: "#38BDF8",
    tips: [
      {
        title: "Enter White Flash Mode Before Flashing",
        text: "Power off your X20 Pro, hold the center M button, and plug in USB-C until the white indicator LED lights up.",
      },
      {
        title: "Pan, Zoom & Rotate Any Artwork or GIF",
        text: "Drop a PNG, JPG, or animated GIF onto the canvas, frame it cleanly inside the 160x80 screen, and flash at up to 24 frames.",
      },
      {
        title: "Zero-Setup Live Telemetry Templates",
        text: "Pick Obsidian Tag, Pulse Wave, or Plasma Halo for crisp built-in display cards with your custom tag and accent color.",
      },
    ],
  },
  pcmode: {
    eyebrow: "PC MODE · VIRTUAL BRIDGE",
    accent: "#34D399",
    tips: [
      {
        title: "Unlocks the Dedicated Keyboard Tab",
        text: "Turn PC Mode LIVE to reveal the Keyboard tab right underneath in the left rail for full pad-to-keyboard bindings.",
      },
      {
        title: "Real ViGEmBus + Snap Tap + Rapid Trigger",
        text: "Runs your curves, SOCD Last-Input Priority, and rapid triggers over a clean virtual Xbox 360 controller at up to 1000 Hz.",
      },
      {
        title: "Instant Emergency Pause Chord",
        text: "Press View + Menu together on your controller anytime to pause or resume PC Mode without alt-tabbing.",
      },
    ],
  },
  mouse: {
    eyebrow: "MOUSE MODE · DESKTOP POINTER",
    accent: "#60A5FA",
    tips: [
      {
        title: "Works Independently of PC Mode",
        text: "Toggle Mouse Mode ON to glide your cursor across your desktop with right-stick aim, left-stick scroll, and A/B clicks.",
      },
      {
        title: "Hold LT for Pixel-Accurate Precision",
        text: "Squeeze LT anytime to slow pointer speed down to 35% so tiny buttons and video scrubbers feel effortless.",
      },
      {
        title: "Controller Shortcut Toggle (View + Y)",
        text: "Hold View + Y on your pad to toggle Mouse Mode on or off from anywhere without touching your mouse.",
      },
    ],
  },
  device: {
    eyebrow: "HARDWARE LAB · UNPAIRED BLE",
    accent: "#38BDF8",
    tips: [
      {
        title: "No Bluetooth Pairing Required for Tuning",
        text: "Keep your 2.4 GHz dongle plugged in and Bluetooth radio ON. KeyLinker GATT connects directly over unpaired BLE!",
      },
      {
        title: "Live Stick Circularity & Center Check",
        text: "Rotate both sticks in a smooth circle to watch live circularity error and verify zero drift after calibrating.",
      },
      {
        title: "Hard OTA Write Guard Always Active",
        text: "Firmware flashing service 2de516f0 and opcode 0x1D are permanently blocked at the transport layer to keep your pad safe.",
      },
    ],
  },
  setups: {
    eyebrow: "VAULT · SETUPS & BACKUPS",
    accent: "#A78BFA",
    tips: [
      {
        title: "One-Click Snapshot Before Experimenting",
        text: "Save named setups for each game so you can tweak aggressively and roll back to your tournament profile in one click.",
      },
      {
        title: "Portable JSON Export & Import",
        text: "Export any setup to share directly with teammates or import a .json config file right into your active draft.",
      },
      {
        title: "Publish Straight to Community Workshop",
        text: "Happy with your tuning? Share it to the live Cloudflare Workshop so other EasySMX players can upvote and install it.",
      },
    ],
  },
};

function GuideMicroVisual({ topic, accent }: { topic: MiniGuideTopic; accent: string }) {
  switch (topic) {
    case "overview":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          {[0, 1, 2, 3].map((i) => (
            <motion.rect
              key={i}
              x={6 + (i % 2) * 24}
              y={6 + Math.floor(i / 2) * 20}
              width="20"
              height="16"
              rx="5"
              stroke={accent}
              strokeWidth="1.6"
              animate={{
                fill: [
                  "rgba(56,189,248,0.06)",
                  i === 0 ? "rgba(56,189,248,0.42)" : "rgba(56,189,248,0.12)",
                  "rgba(56,189,248,0.06)",
                ],
                scale: [1, 1.06, 1],
              }}
              transition={{ repeat: Infinity, duration: 2.6, delay: i * 0.55 }}
            />
          ))}
        </svg>
      );
    case "buttons":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <motion.circle
            cx="16"
            cy="24"
            r="9"
            stroke="#60A5FA"
            strokeWidth="1.8"
            animate={{ scale: [1, 1.15, 1], fill: ["rgba(96,165,250,0.12)", "rgba(96,165,250,0.45)", "rgba(96,165,250,0.12)"] }}
            transition={{ repeat: Infinity, duration: 2.2 }}
          />
          <motion.circle
            cx="40"
            cy="24"
            r="9"
            stroke="#34D399"
            strokeWidth="1.8"
            animate={{ scale: [1, 1.15, 1], fill: ["rgba(52,211,153,0.12)", "rgba(52,211,153,0.42)", "rgba(52,211,153,0.12)"] }}
            transition={{ repeat: Infinity, duration: 2.2, delay: 0.7 }}
          />
          <motion.path
            d="M21 15 C26 10, 30 10, 35 15"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinecap="round"
            animate={{ pathLength: [0.2, 1, 0.2], opacity: [0.4, 1, 0.4] }}
            transition={{ repeat: Infinity, duration: 2.2 }}
          />
          <text x="13" y="28" fill="#FFF" fontSize="10" fontWeight="700">A</text>
          <text x="37" y="28" fill="#FFF" fontSize="10" fontWeight="700">B</text>
        </svg>
      );
    case "curves":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <path d="M8 40V8M8 40H48" stroke="rgba(255,255,255,0.24)" strokeWidth="1.4" strokeLinecap="round" />
          <motion.path
            d="M8 40 C22 39, 26 15, 48 9"
            stroke={accent}
            strokeWidth="2.2"
            strokeLinecap="round"
            animate={{ pathLength: [0.35, 1, 0.35] }}
            transition={{ repeat: Infinity, duration: 2.8, ease: "easeInOut" }}
          />
          <motion.circle
            r="3.8"
            fill="#FFFFFF"
            animate={{ cx: [12, 27, 45, 27, 12], cy: [39, 25, 10, 25, 39] }}
            transition={{ repeat: Infinity, duration: 2.8, ease: "easeInOut" }}
          />
        </svg>
      );
    case "triggers":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <rect x="8" y="10" width="40" height="10" rx="5" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.18)" />
          <motion.rect
            x="8"
            y="10"
            height="10"
            rx="5"
            fill={accent}
            animate={{ width: [8, 38, 12, 34, 8] }}
            transition={{ repeat: Infinity, duration: 2.4, ease: "easeInOut" }}
          />
          <line x1="20" y1="6" x2="20" y2="24" stroke="#34D399" strokeWidth="1.8" strokeDasharray="2 2" />
          <rect x="8" y="29" width="40" height="9" rx="4.5" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.18)" />
          <motion.rect
            x="8"
            y="29"
            height="9"
            rx="4.5"
            fill="#38BDF8"
            animate={{ width: [14, 24, 38, 10, 14] }}
            transition={{ repeat: Infinity, duration: 2.4, delay: 0.4, ease: "easeInOut" }}
          />
        </svg>
      );
    case "macros":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <motion.path
            d="M6 34 H14 V14 H34 V34 H50"
            stroke={accent}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            animate={{ pathLength: [0.15, 1, 1] }}
            transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
          />
          <motion.circle
            cx="14"
            cy="14"
            r="3"
            fill="#60A5FA"
            animate={{ opacity: [0.3, 1, 0.3] }}
            transition={{ repeat: Infinity, duration: 2.5 }}
          />
          <motion.circle
            cx="34"
            cy="34"
            r="3"
            fill="#34D399"
            animate={{ opacity: [0.3, 1, 0.3] }}
            transition={{ repeat: Infinity, duration: 2.5, delay: 0.8 }}
          />
        </svg>
      );
    case "rgb":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          {[0, 1, 2, 3, 4].map((i) => (
            <motion.circle
              key={i}
              cx={10 + i * 9}
              cy={24 + Math.sin(i * 0.9) * 8}
              r="3.8"
              animate={{
                fill: ["#38BDF8", "#F472B6", "#A78BFA", "#34D399", "#38BDF8"],
                scale: [0.9, 1.25, 0.9],
              }}
              transition={{ repeat: Infinity, duration: 2.8, delay: i * 0.25 }}
            />
          ))}
        </svg>
      );
    case "screen":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <rect x="6" y="10" width="44" height="28" rx="6" stroke={accent} strokeWidth="1.8" fill="rgba(56,189,248,0.1)" />
          <motion.rect
            x="12"
            y="16"
            width="14"
            height="16"
            rx="3"
            fill="rgba(255,255,255,0.22)"
            animate={{ opacity: [0.35, 0.9, 0.35] }}
            transition={{ repeat: Infinity, duration: 2.2 }}
          />
          <motion.line
            x1="31"
            y1="20"
            x2="44"
            y2="20"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            animate={{ x2: [36, 44, 39, 44] }}
            transition={{ repeat: Infinity, duration: 2.2 }}
          />
          <line x1="31" y1="27" x2="41" y2="27" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "pcmode":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <rect x="6" y="14" width="16" height="20" rx="5" stroke="#60A5FA" strokeWidth="1.6" />
          <rect x="34" y="12" width="16" height="24" rx="4" stroke={accent} strokeWidth="1.6" />
          <motion.circle
            cy="24"
            r="3"
            fill="#6EE7B7"
            animate={{ cx: [22, 34, 22] }}
            transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }}
          />
        </svg>
      );
    case "mouse":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <circle cx="18" cy="24" r="10" stroke="rgba(255,255,255,0.24)" strokeWidth="1.5" />
          <motion.circle
            r="4.2"
            fill="#60A5FA"
            animate={{ cx: [18, 23, 15, 18], cy: [24, 20, 27, 24] }}
            transition={{ repeat: Infinity, duration: 2.6, ease: "easeInOut" }}
          />
          <motion.path
            d="M36 14 L47 22 L41 24 L44 31 L40 33 L37 26 L34 30 Z"
            fill="#FFFFFF"
            animate={{ x: [0, 4, -2, 0], y: [0, -3, 3, 0] }}
            transition={{ repeat: Infinity, duration: 2.6, ease: "easeInOut" }}
          />
        </svg>
      );
    case "device":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <circle cx="28" cy="24" r="16" stroke="rgba(56,189,248,0.28)" strokeWidth="1.4" />
          <motion.circle
            cx="28"
            cy="24"
            r="10"
            stroke={accent}
            strokeWidth="1.6"
            animate={{ scale: [0.85, 1.35], opacity: [0.85, 0] }}
            transition={{ repeat: Infinity, duration: 2.0, ease: "easeOut" }}
          />
          <circle cx="28" cy="24" r="4" fill="#6EE7B7" />
        </svg>
      );
    case "setups":
      return (
        <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
          <rect x="10" y="16" width="36" height="22" rx="6" stroke="rgba(255,255,255,0.24)" strokeWidth="1.6" />
          <motion.rect
            x="16"
            width="24"
            height="14"
            rx="4"
            fill="rgba(167,139,250,0.32)"
            stroke={accent}
            strokeWidth="1.6"
            animate={{ y: [7, 19, 7] }}
            transition={{ repeat: Infinity, duration: 2.4, ease: "easeInOut" }}
          />
        </svg>
      );
  }
}

export function HorizonMiniGuide({
  topic,
  compact = false,
}: {
  topic: MiniGuideTopic;
  compact?: boolean;
}) {
  const data = GUIDE_DATA[topic];
  const [tipIdx, setTipIdx] = useState(0);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    setTipIdx(0);
  }, [topic]);

  useEffect(() => {
    if (hovered) return;
    const id = window.setInterval(() => {
      setTipIdx((i) => (i + 1) % data.tips.length);
    }, 7800);
    return () => window.clearInterval(id);
  }, [hovered, data.tips.length]);

  const tip = data.tips[tipIdx % data.tips.length];

  return (
    <motion.div
      data-testid={`studio-mini-guide-${topic}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="hz-liquid-glass"
      style={{
        borderRadius: 16,
        padding: compact ? "10px 13px" : "12px 15px",
        display: "flex",
        alignItems: "center",
        gap: 13,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Animated Looping Micro Visual */}
      <div
        style={{
          width: compact ? 52 : 58,
          height: compact ? 44 : 50,
          borderRadius: 12,
          background: "rgba(6, 12, 26, 0.56)",
          border: `1px solid ${data.accent}44`,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
        }}
      >
        <GuideMicroVisual topic={topic} accent={data.accent} />
      </div>

      {/* Concise Fun Tip Copy */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginBottom: 3,
          }}
        >
          <span
            style={{
              fontSize: 9.5,
              fontWeight: 800,
              letterSpacing: "0.1em",
              color: data.accent,
              textTransform: "uppercase",
            }}
          >
            {data.eyebrow}
          </span>

          <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            {data.tips.map((t, i) => (
              <button
                key={t.title}
                type="button"
                aria-label={`Tip ${i + 1}`}
                onClick={() => {
                  playCue("nav");
                  setTipIdx(i);
                }}
                style={{
                  width: i === tipIdx ? 15 : 6,
                  height: 6,
                  borderRadius: 999,
                  border: "none",
                  background: i === tipIdx ? data.accent : "rgba(255,255,255,0.22)",
                  cursor: "pointer",
                  transition: "all 180ms ease",
                  padding: 0,
                }}
              />
            ))}
            <button
              type="button"
              onClick={() => {
                playCue("nav");
                setTipIdx((i) => (i + 1) % data.tips.length);
              }}
              className="ps5-chip"
              style={{ height: 22, padding: "0 8px", fontSize: 10, marginLeft: 3 }}
            >
              Next
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={`${topic}-${tipIdx}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#FFFFFF", lineHeight: 1.25 }}>
              {tip.title}
            </div>
            <div style={{ fontSize: 11.2, color: "rgba(212, 228, 250, 0.78)", marginTop: 2, lineHeight: 1.4 }}>
              {tip.text}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
