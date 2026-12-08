import { useId } from "react";

export type PlatformKey = "PC" | "Xbox" | "PlayStation" | "Switch" | "Android" | "iOS";

interface PlatformMedallionProps {
  platform: string;
  size?: number;
}

interface SealPalette {
  title: string;
  topArc: string;
  bottomArc: string;
  gradTop: string;
  gradMid: string;
  gradEdge: string;
  rimLight: string;
  rimDark: string;
  glow: string;
}

const SEAL_PALETTES: Record<PlatformKey, SealPalette> = {
  Xbox: {
    title: "Designed for Xbox",
    topArc: "DESIGNED FOR",
    bottomArc: "XBOX",
    gradTop: "#1DA81D",
    gradMid: "#107C10",
    gradEdge: "#074207",
    rimLight: "#6EE787",
    rimDark: "#0A4F0A",
    glow: "rgba(16, 124, 16, 0.45)",
  },
  PC: {
    title: "Windows PC",
    topArc: "DESIGNED FOR",
    bottomArc: "WINDOWS PC",
    gradTop: "#1F9AF5",
    gradMid: "#0067B8",
    gradEdge: "#00366B",
    rimLight: "#7DD3FC",
    rimDark: "#063D73",
    glow: "rgba(0, 120, 212, 0.45)",
  },
  PlayStation: {
    title: "PlayStation 4 & 5",
    topArc: "PLAYSTATION",
    bottomArc: "PS4 · PS5",
    gradTop: "#1565E8",
    gradMid: "#003791",
    gradEdge: "#00194A",
    rimLight: "#93C5FD",
    rimDark: "#042466",
    glow: "rgba(0, 55, 145, 0.48)",
  },
  Switch: {
    title: "Nintendo Switch & Switch 2",
    topArc: "COMPATIBLE",
    bottomArc: "SWITCH 1 · 2",
    gradTop: "#FF2A3B",
    gradMid: "#D90012",
    gradEdge: "#7F000A",
    rimLight: "#FDA4AF",
    rimDark: "#690008",
    glow: "rgba(230, 0, 18, 0.45)",
  },
  Android: {
    title: "Android",
    topArc: "WORKS WITH",
    bottomArc: "ANDROID",
    gradTop: "#3DDC84",
    gradMid: "#1C9B51",
    gradEdge: "#0C572C",
    rimLight: "#86EFAC",
    rimDark: "#0E522A",
    glow: "rgba(34, 197, 94, 0.42)",
  },
  iOS: {
    title: "Apple iOS",
    topArc: "WORKS WITH",
    bottomArc: "APPLE iOS",
    gradTop: "#525C6E",
    gradMid: "#232936",
    gradEdge: "#0D1017",
    rimLight: "#E2E8F0",
    rimDark: "#1E2430",
    glow: "rgba(203, 213, 225, 0.34)",
  },
};

function normalizePlatform(raw: string): PlatformKey {
  const low = raw.trim().toLowerCase();
  if (low.includes("xbox")) return "Xbox";
  if (low.includes("playstation") || low === "ps4" || low === "ps5" || low.includes("ps4")) return "PlayStation";
  if (low.includes("switch")) return "Switch";
  if (low.includes("android")) return "Android";
  if (low.includes("ios") || low.includes("apple")) return "iOS";
  return "PC";
}

function PlatformGlyph({ kind }: { kind: PlatformKey }) {
  switch (kind) {
    case "Xbox":
      return (
        <g>
          {/* Classic Xbox Sphere with Bold Curved X Ribbon Cutouts */}
          <circle cx="50" cy="50" r="18.5" fill="#FFFFFF" />
          {/* Upper crown notch */}
          <path
            d="M42.2 33.4 C45.2 35.0 47.8 37.2 50 39.6 C52.2 37.2 54.8 35.0 57.8 33.4 C55.4 32.1 52.8 31.4 50 31.4 C47.2 31.4 44.6 32.1 42.2 33.4 Z"
            fill="#107C10"
          />
          {/* Left-to-right sweeping curved diagonal */}
          <path
            d="M36.0 37.8 C41.6 41.2 46.2 46.4 50 51.4 C53.8 56.4 57.6 61.6 60.4 66.2 L64.4 62.6 C61.2 57.4 57.0 51.6 52.8 46.8 C48.4 41.8 43.2 37.2 39.2 34.8 Z"
            fill="#107C10"
          />
          {/* Right-to-left sweeping curved diagonal */}
          <path
            d="M64.0 37.8 C58.4 41.2 53.8 46.4 50 51.4 C46.2 56.4 42.4 61.6 39.6 66.2 L35.6 62.6 C38.8 57.4 43.0 51.6 47.2 46.8 C51.6 41.8 56.8 37.2 60.8 34.8 Z"
            fill="#107C10"
          />
        </g>
      );

    case "PC":
      return (
        <g fill="#FFFFFF">
          {/* Crisp 4-Pane Windows Emblem */}
          <rect x="33.5" y="34" width="15" height="14.5" rx="1.6" />
          <rect x="51.5" y="34" width="15" height="14.5" rx="1.6" />
          <rect x="33.5" y="51.5" width="15" height="14.5" rx="1.6" />
          <rect x="51.5" y="51.5" width="15" height="14.5" rx="1.6" />
        </g>
      );

    case "PlayStation":
      return (
        <g fill="#FFFFFF">
          {/* Sculpted PlayStation P + Sweeping S Floor Emblem */}
          <path d="M46.5 31.5 V65.5 L53.2 67.6 V40.2 C53.2 38.6 54.4 37.8 55.8 38.3 C57.3 38.9 57.8 40.3 57.8 42.2 V53.4 C62.5 55.2 65.6 52.8 65.6 47.0 C65.6 40.8 62.2 37.2 55.6 34.8 L46.5 31.5 Z" />
          <path d="M31.4 58.2 C29.0 59.3 29.2 62.0 33.4 63.3 C37.2 64.4 41.5 64.1 44.6 62.8 V58.4 L41.2 59.6 C39.2 60.2 37.4 60.0 37.2 59.1 C37.0 58.2 38.6 57.5 40.8 56.8 L44.6 55.5 V50.6 L36.0 53.6 C33.5 54.5 31.9 56.1 31.4 58.2 Z" />
          <path d="M55.4 57.1 L55.4 61.9 L61.6 59.8 C66.2 58.2 68.5 56.0 67.2 54.0 C65.8 52.0 61.0 51.9 56.2 53.5 L55.4 53.8 V57.1 Z" />
        </g>
      );

    case "Switch":
      return (
        <g>
          {/* Authentic Nintendo Switch Twin Joy-Con Silhouette */}
          <path
            d="M47.2 33.5 H40.5 C36.2 33.5 33 36.8 33 41.1 V58.9 C33 63.2 36.2 66.5 40.5 66.5 H47.2 V33.5 Z M43.4 62.7 H40.6 C38.5 62.7 36.8 61.0 36.8 58.9 V41.1 C36.8 39.0 38.5 37.3 40.6 37.3 H43.4 V62.7 Z"
            fill="#FFFFFF"
          />
          <circle cx="40.3" cy="44.2" r="2.7" fill="#FFFFFF" />
          <path
            d="M52.8 33.5 H59.5 C63.8 33.5 67 36.8 67 41.1 V58.9 C67 63.2 63.8 66.5 59.5 66.5 H52.8 V33.5 Z"
            fill="#FFFFFF"
          />
          <circle cx="59.7" cy="54.2" r="3.0" fill="#D90012" />
        </g>
      );

    case "Android":
      return (
        <g>
          {/* Crisp Android Robot Head Emblem */}
          <line x1="41.5" y1="35.5" x2="45.2" y2="41.6" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="58.5" y1="35.5" x2="54.8" y2="41.6" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
          <path
            d="M33.5 57.5 C33.5 46.8 40.8 39.8 50 39.8 C59.2 39.8 66.5 46.8 66.5 57.5 C66.5 59.2 65.2 60.4 63.6 60.4 H36.4 C34.8 60.4 33.5 59.2 33.5 57.5 Z"
            fill="#FFFFFF"
          />
          <circle cx="43.2" cy="51.2" r="2.3" fill="#1C9B51" />
          <circle cx="56.8" cy="51.2" r="2.3" fill="#1C9B51" />
        </g>
      );

    case "iOS":
      return (
        <g fill="#FFFFFF">
          {/* Crisp Apple Emblem Silhouette */}
          <path d="M53.4 34.4 C54.8 32.7 55.7 30.5 55.4 28.2 C53.4 28.4 50.9 29.6 49.5 31.3 C48.2 32.8 47.2 35.1 47.5 37.3 C49.8 37.5 52.0 36.1 53.4 34.4 Z" />
          <path d="M62.4 51.8 C62.3 47.1 66.2 44.8 66.4 44.7 C64.2 41.5 60.8 41.0 59.6 40.9 C56.7 40.6 53.9 42.6 52.5 42.6 C51.0 42.6 48.8 40.9 46.4 41.0 C43.3 41.0 40.4 42.8 38.8 45.6 C35.5 51.3 38.0 59.8 41.1 64.4 C42.7 66.7 44.6 69.2 47.1 69.1 C49.5 69.0 50.4 67.6 53.3 67.6 C56.2 67.6 57.0 69.1 59.5 69.0 C62.1 69.0 63.7 66.7 65.2 64.4 C67.1 61.7 67.8 59.1 67.9 59.0 C67.8 58.9 62.5 56.9 62.4 51.8 Z" />
        </g>
      );
  }
}

/**
 * High-DPI glossy circular platform certification seal medallion
 * (modeled after official "Designed for Xbox" / console compatibility seals).
 */
export function PlatformMedallion({ platform, size = 56 }: PlatformMedallionProps) {
  const kind = normalizePlatform(platform);
  const pal = SEAL_PALETTES[kind];
  const uid = useId().replace(/:/g, "");

  return (
    <div
      data-testid={`picker-platform-badge-${kind.toLowerCase()}`}
      title={pal.title}
      style={{
        width: size,
        height: size,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        filter: `drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55)) drop-shadow(0 0 10px ${pal.glow})`,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        role="img"
        aria-label={pal.title}
        style={{ display: "block", overflow: "visible" }}
      >
        <defs>
          <radialGradient id={`bg-${uid}`} cx="38%" cy="28%" r="72%">
            <stop offset="0%" stopColor={pal.gradTop} />
            <stop offset="56%" stopColor={pal.gradMid} />
            <stop offset="100%" stopColor={pal.gradEdge} />
          </radialGradient>
          <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={pal.rimLight} stopOpacity="0.95" />
            <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.35" />
            <stop offset="100%" stopColor={pal.rimDark} stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={`gloss-${uid}`} x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
            <stop offset="62%" stopColor="#FFFFFF" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
          {/* Top arc path (clockwise across upper curve) */}
          <path id={`top-arc-${uid}`} d="M 15,50 A 35,35 0 1,1 85,50" />
          {/* Bottom arc path (counter-clockwise so bottom text reads right-side-up) */}
          <path id={`bot-arc-${uid}`} d="M 14,53 A 37,37 0 0,0 86,53" />
        </defs>

        {/* Outer metallic bevel circle */}
        <circle cx="50" cy="50" r="47.5" fill={`url(#bg-${uid})`} stroke={`url(#rim-${uid})`} strokeWidth="2.4" />
        {/* Crisp inner hairline ring */}
        <circle cx="50" cy="50" r="42.5" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.9" />

        {/* Subtle glossy dome reflection across upper half */}
        <ellipse cx="50" cy="30" rx="34" ry="20" fill={`url(#gloss-${uid})`} />

        {/* Curved circular top seal label */}
        <text
          fill="#FFFFFF"
          fillOpacity="0.92"
          fontSize="7.4"
          fontWeight="800"
          letterSpacing="1.15"
          fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
        >
          <textPath href={`#top-arc-${uid}`} startOffset="50%" textAnchor="middle">
            {pal.topArc}
          </textPath>
        </text>

        {/* Curved circular bottom seal label */}
        <text
          fill="#FFFFFF"
          fillOpacity="0.94"
          fontSize="7.8"
          fontWeight="800"
          letterSpacing="1.1"
          fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
        >
          <textPath href={`#bot-arc-${uid}`} startOffset="50%" textAnchor="middle">
            {pal.bottomArc}
          </textPath>
        </text>

        {/* Center high-contrast official platform glyph */}
        <PlatformGlyph kind={kind} />
      </svg>
    </div>
  );
}
