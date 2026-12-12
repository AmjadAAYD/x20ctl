import { memo, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  backend,
  type CommunityItem,
  type IdentityVaultProfile,
  type NewsDispatchItem,
  type NewsroomFeedResponse,
  type NewsroomPost,
  type UpdateCheckResult,
} from "../../bridge";
import { playCue } from "../../audio";
import { tr } from "../../i18n";
import { useEscapeLayer } from "../../lib/escapeStack";
import {
  GITHUB_REPO_URL,
  SUPPORT_KOFI_URL,
  SUPPORT_REFERRAL_URL,
} from "../../components/SupportPopover";

const SESSION_PHRASE_SEED_KEY = "voltgeist_session_phrase_seed_v2";

function getLaunchPhraseSeed(): number {
  if (typeof window === "undefined") return 0;
  try {
    const existing = window.sessionStorage.getItem(SESSION_PHRASE_SEED_KEY);
    if (existing !== null) {
      const parsed = Number.parseInt(existing, 10);
      if (Number.isFinite(parsed)) return parsed;
    }
    const fresh = Math.floor(Math.random() * 1000);
    window.sessionStorage.setItem(SESSION_PHRASE_SEED_KEY, String(fresh));
    return fresh;
  } catch {
    return 0;
  }
}

const GREETING_PHRASES_MORNING = [
  "Good morning, @{h}",
  "Fresh sticks this morning, @{h}",
  "Early warm-up session, @{h}",
  "Zero drift morning, @{h}",
  "Coffee and crisp aim, @{h}",
  "Rise and calibrate, @{h}",
  "Morning lobby is yours, @{h}",
  "Clean input start, @{h}",
  "Ready to roll today, @{h}",
  "Dialed in early, @{h}",
];

const GREETING_PHRASES_AFTERNOON = [
  "Good afternoon, @{h}",
  "Locked in this afternoon, @{h}",
  "Afternoon rank climb, @{h}",
  "Curves primed and ready, @{h}",
  "Queueing up next, @{h}",
  "Peak response mode, @{h}",
  "Sharp triggers this afternoon, @{h}",
  "Good to see you back, @{h}",
  "Horizon Deck is live, @{h}",
  "Time to dominate, @{h}",
];

const GREETING_PHRASES_EVENING = [
  "Good evening, @{h}",
  "Prime time gaming, @{h}",
  "Evening lobby ready, @{h}",
  "Clutch hours begin, @{h}",
  "Haptics armed for tonight, @{h}",
  "Smooth sailing tonight, @{h}",
  "Let's run a few rounds, @{h}",
  "Evening tuning deck, @{h}",
  "Full focus tonight, @{h}",
  "Ready for top frag, @{h}",
];

const GREETING_PHRASES_LATE = [
  "Late night grind, @{h}",
  "Midnight precision mode, @{h}",
  "Still chasing that win, @{h}",
  "Night owl session active, @{h}",
  "Quiet room, loud clutch, @{h}",
  "One more match, @{h}",
  "After-hours arena, @{h}",
  "Zero-latency night shift, @{h}",
  "Deep night focus, @{h}",
  "Lights low, sticks steady, @{h}",
];

function getTimeBucketPhrases(hour: number): string[] {
  if (hour >= 5 && hour < 12) return GREETING_PHRASES_MORNING;
  if (hour >= 12 && hour < 17) return GREETING_PHRASES_AFTERNOON;
  if (hour >= 17 && hour < 22) return GREETING_PHRASES_EVENING;
  return GREETING_PHRASES_LATE;
}

function parseHexLuminance(hex: string | undefined | null): number {
  const clean = (hex || "#1E3A8A").replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0.25;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function useWallpaperRegionLuminance(
  _imageSrc: string | null | undefined,
  fallbackAccentHex: string | undefined
): number {
  // Zero-cost deterministic luminance from game accent (avoids re-downloading hero artwork and
  // synchronous canvas ctx.getImageData() GPU-to-CPU pipeline stalls on every game click!)
  return useMemo(() => parseHexLuminance(fallbackAccentHex) * 0.58, [fallbackAccentHex]);
}

interface HorizonRainmeterGreetingProps {
  identity: IdentityVaultProfile | null;
  language: string;
  heroImageSrc?: string | null;
  accentHex?: string;
  onOpenClaimHandle: () => void;
}

export function HorizonRainmeterGreeting({
  identity,
  language,
  heroImageSrc,
  accentHex,
  onOpenClaimHandle,
}: HorizonRainmeterGreetingProps) {
  const [nowDate, setNowDate] = useState(() => new Date());
  const [launchSeed] = useState<number>(() => getLaunchPhraseSeed());

  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const regionLum = useWallpaperRegionLuminance(heroImageSrc, accentHex);
  const brightBackdrop = regionLum > 0.58;

  const { compactDate, weekdayUpper } = useMemo(() => {
    const locale =
      language === "FR"
        ? "fr-FR"
        : language === "ES"
          ? "es-ES"
          : language === "DE"
            ? "de-DE"
            : language === "JP"
              ? "ja-JP"
              : language === "AR"
                ? "ar-EG"
                : "en-GB";
    const dayNum = nowDate.getDate();
    const shortMonth = nowDate
      .toLocaleDateString(locale, { month: "short" })
      .replace(/\.$/, "")
      .toUpperCase();
    const yearNum = nowDate.getFullYear();
    const weekday = nowDate
      .toLocaleDateString(locale, { weekday: "long" })
      .toUpperCase();
    return {
      compactDate: `${dayNum} ${shortMonth} ${yearNum}`,
      weekdayUpper: weekday,
    };
  }, [nowDate, language]);

  const greetingText = useMemo(() => {
    const hour = nowDate.getHours();
    const pool = getTimeBucketPhrases(hour);
    const template = pool[launchSeed % pool.length];
    if (!identity?.handle) {
      return template.replace(", @{h}", "").replace("@{h}", "Player");
    }
    return template.replace("{h}", identity.handle);
  }, [identity?.handle, launchSeed, nowDate]);

  // Ambient soft contrast: harmonizes effortlessly with busy wallpapers without harsh blazing colors
  const primaryInk = brightBackdrop
    ? "rgba(18, 28, 48, 0.82)"
    : "rgba(235, 243, 255, 0.86)";
  const secondaryInk = brightBackdrop
    ? "rgba(28, 42, 68, 0.68)"
    : "rgba(210, 224, 246, 0.72)";
  const greetingInk = brightBackdrop
    ? "rgba(16, 26, 46, 0.78)"
    : "rgba(226, 236, 252, 0.82)";
  const ambientVeil = brightBackdrop
    ? "radial-gradient(ellipse at 72% 54%, rgba(240, 246, 255, 0.34) 0%, rgba(240, 246, 255, 0.12) 48%, transparent 76%)"
    : "radial-gradient(ellipse at 72% 54%, rgba(5, 10, 22, 0.48) 0%, rgba(5, 10, 22, 0.2) 50%, transparent 78%)";
  const primaryShadow = brightBackdrop
    ? "0 1px 16px rgba(255, 255, 255, 0.62), 0 0 26px rgba(255, 255, 255, 0.35)"
    : "0 4px 22px rgba(4, 8, 20, 0.62), 0 0 18px rgba(180, 210, 255, 0.14)";
  const subtleShadow = brightBackdrop
    ? "0 1px 10px rgba(255, 255, 255, 0.56)"
    : "0 2px 14px rgba(4, 8, 20, 0.58)";

  return (
    <motion.div
      data-testid="ps5-greeting-banner"
      data-contrast-mode={brightBackdrop ? "ambient-dark" : "ambient-light"}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        textAlign: "right",
        gap: 3,
        padding: "10px 4px 6px 26px",
        maxWidth: 480,
        userSelect: "none",
        pointerEvents: "none",
        background: ambientVeil,
        transition: "color 280ms ease",
      }}
    >
      {/* Line 1: 5 DEC 2026 */}
      <div
        data-testid="horizon-full-date"
        style={{
          fontFamily: "var(--font-futuristic)",
          fontSize: 12.5,
          fontWeight: 400,
          letterSpacing: "0.26em",
          textTransform: "uppercase",
          color: secondaryInk,
          textShadow: subtleShadow,
        }}
      >
        {compactDate}
      </div>

      {/* Line 2: SATURDAY (Wide Futuristic Sci-Fi Display) */}
      <div
        data-testid="horizon-weekday-hero"
        style={{
          fontFamily: "var(--font-futuristic)",
          fontSize: "clamp(30px, 3.2vw, 44px)",
          fontWeight: 700,
          letterSpacing: "0.18em",
          marginRight: "-0.18em",
          lineHeight: 1.04,
          textTransform: "uppercase",
          color: primaryInk,
          textShadow: primaryShadow,
        }}
      >
        {weekdayUpper}
      </div>

      {/* Line 3: FULL FOCUS TONIGHT, @VOLTGEIST */}
      <div
        style={{
          marginTop: 2,
          fontFamily: "var(--font-futuristic)",
          fontSize: "clamp(12px, 1.15vw, 15.5px)",
          fontWeight: 500,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          lineHeight: 1.25,
          color: greetingInk,
          textShadow: subtleShadow,
        }}
      >
        {greetingText.includes("@") ? (
          <>
            <span>{greetingText.split("@")[0]}</span>
            <strong style={{ fontWeight: 700, color: primaryInk }}>@{greetingText.split("@")[1]}</strong>
          </>
        ) : (
          <strong style={{ fontWeight: 600 }}>{greetingText}</strong>
        )}
      </div>

      {!identity?.handle && (
        <button
          type="button"
          data-testid="ps5-news-claim-handle-btn"
          onClick={() => {
            playCue("enter");
            onOpenClaimHandle();
          }}
          className="ps5-frosted-pill"
          style={{
            marginTop: 6,
            height: 28,
            padding: "0 13px",
            fontSize: 11,
            pointerEvents: "auto",
            borderColor: "rgba(251, 191, 36, 0.42)",
            color: "#FDE68A",
            background: "rgba(20, 14, 8, 0.72)",
          }}
        >
          {tr(language, "claimHandle")} · Unlock Workshop
        </button>
      )}
    </motion.div>
  );
}

interface ReviewCommentHighlight {
  author: string;
  text: string;
}

interface ParsedReviewData {
  author: string;
  source: string;
  score: string;
  pros: string[];
  cons: string[];
  gallery: string[];
  comments: ReviewCommentHighlight[];
  body: string;
}

const REVIEW_META_PREFIX = "<!--X20REVIEW:";
const REVIEW_META_SUFFIX = "-->";

function parseReviewPayload(rawBody: string | undefined, primaryImage?: string): ParsedReviewData {
  const s = String(rawBody || "").trim();
  const baseGallery =
    primaryImage && /^(https?:\/\/|\/)/i.test(primaryImage) ? [primaryImage] : [];
  if (!s.startsWith(REVIEW_META_PREFIX)) {
    return {
      author: "",
      source: "Community Review",
      score: "",
      pros: [],
      cons: [],
      gallery: baseGallery,
      comments: [],
      body: s,
    };
  }
  const endIdx = s.indexOf(REVIEW_META_SUFFIX);
  if (endIdx < 0) {
    return {
      author: "",
      source: "Community Review",
      score: "",
      pros: [],
      cons: [],
      gallery: baseGallery,
      comments: [],
      body: s,
    };
  }
  try {
    const parsed = JSON.parse(s.slice(REVIEW_META_PREFIX.length, endIdx)) as {
      author?: string;
      source?: string;
      score?: string;
      pros?: string[];
      cons?: string[];
      gallery?: string[];
      comments?: ReviewCommentHighlight[];
    };
    const extraGallery = Array.isArray(parsed.gallery)
      ? parsed.gallery.filter((u) => typeof u === "string" && /^(https?:\/\/|\/)/i.test(u))
      : [];
    const mergedGallery = Array.from(new Set([...baseGallery, ...extraGallery])).slice(0, 5);
    return {
      author: String(parsed.author || "").trim(),
      source: String(parsed.source || "Reddit · r/Controller").trim(),
      score: String(parsed.score || "").trim(),
      pros: Array.isArray(parsed.pros) ? parsed.pros.filter(Boolean).slice(0, 6) : [],
      cons: Array.isArray(parsed.cons) ? parsed.cons.filter(Boolean).slice(0, 6) : [],
      gallery: mergedGallery,
      comments: Array.isArray(parsed.comments)
        ? parsed.comments
            .filter((c) => c && typeof c.text === "string" && c.text.trim().length > 0)
            .slice(0, 5)
        : [],
      body: s.slice(endIdx + REVIEW_META_SUFFIX.length).trim(),
    };
  } catch {
    return {
      author: "",
      source: "Community Review",
      score: "",
      pros: [],
      cons: [],
      gallery: baseGallery,
      comments: [],
      body: s,
    };
  }
}

function normalizeReviewBodyText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .trim();
}

interface ReviewNoteBlock {
  kind: "lead" | "bullet" | "paragraph";
  topic?: string;
  text: string;
}

function parseReadableReviewBlocks(raw: string): ReviewNoteBlock[] {
  const normalized = normalizeReviewBodyText(raw);
  if (!normalized) return [];
  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const blocks: ReviewNoteBlock[] = [];
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const isBullet = /^[-*•]\s+/.test(line);
    if (isBullet) {
      const content = line.replace(/^[-*•]\s+/, "").trim();
      const topicMatch = content.match(/^([^:]{2,38}):\s+(.+)$/);
      if (topicMatch) {
        blocks.push({
          kind: "bullet",
          topic: topicMatch[1].trim(),
          text: topicMatch[2].trim(),
        });
      } else {
        blocks.push({ kind: "bullet", text: content });
      }
    } else if (idx === 0 && line.endsWith(":") && lines.length > 1) {
      blocks.push({ kind: "lead", text: line.replace(/:$/, "").trim() });
    } else {
      blocks.push({ kind: "paragraph", text: line });
    }
  }
  return blocks;
}

function extractYoutubeVideoId(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/i
  );
  return match ? match[1] : undefined;
}

function formatSourceButtonLabel(url: string | undefined): string {
  if (!url) return "Open Original";
  const low = url.toLowerCase();
  if (low.includes("reddit.com") || low.includes("redd.it")) return "Open on Reddit";
  if (low.includes("youtube.com") || low.includes("youtu.be")) return "Open on YouTube";
  if (low.includes("github.com")) return "Open on GitHub";
  return "Open Original Post";
}

interface NewsSlotCard {
  id: string;
  kind:
    | "youtube"
    | "image"
    | "text"
    | "announcement"
    | "review"
    | "support"
    | "changelog"
    | "empty";
  tag: string;
  title: string;
  subtitle: string;
  body?: string;
  youtubeId?: string;
  imageUrl?: string;
  linkUrl?: string;
  accent?: string;
  meta?: string;
  review?: ParsedReviewData;
  supportIcon?: "kofi" | "easysmx" | "github";
  rawPost?: NewsroomPost;
}

const NEWS_PAGES = [
  { num: 1 as const, label: "Official News", sub: "Teasers, Drops & Announcements" },
  { num: 2 as const, label: "Reviews", sub: "Community & Reddit Controller Reviews" },
  { num: 3 as const, label: "Support", sub: "Support Independent Development" },
  { num: 4 as const, label: "Updates", sub: "Visual Release Notes & Patch Highlights" },
];

interface HorizonNewsHubProps {
  news: NewsDispatchItem[];
  newsroom: NewsroomFeedResponse | null;
  spotlightItem?: CommunityItem | null;
  topCommunityItems?: CommunityItem[];
  updateInfo?: UpdateCheckResult | null;
  language: string;
  onPlayVideoNews: (item: NewsDispatchItem) => void;
  onOpenCommunity: () => void;
  onOpenUpdateModal: () => void;
  onRefreshNewsroom?: () => void;
}

function ytThumbUrl(id: string, hd = false): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/${hd ? "maxresdefault" : "hqdefault"}.jpg`;
}

function formatTagCase(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "Featured";
  if (clean.length <= 4 && clean === clean.toUpperCase()) return clean;
  return clean
    .toLowerCase()
    .split(/[\s_-]+/)
    .map((w) => {
      if (!w) return "";
      if (w === "rgb" || w === "fps" || w === "lcd" || w === "ble" || w === "pc") {
        return w.toUpperCase();
      }
      return w[0].toUpperCase() + w.slice(1);
    })
    .join(" ");
}

/**
 * Editorial Smoked-Glass Horizon Showcase Deck (PS5 Explore / Apple TV+ style).
 * Single unified obsidian surface with zero double-nested wireframe borders.
 * Page 1: Official News (teasers, videos, hardware drops & announcements).
 * Page 2: Community & Reddit Reviews (opens in-app Editorial Magazine Reader + original source link).
 * Page 3: Support Me (clean indie creator support links + optional X20ADMIN note).
 * Page 4: Visual Updates (changelog highlights with feature screenshots & live updater trigger).
 */
export const HorizonNewsHub = memo(function HorizonNewsHub({
  newsroom,
  updateInfo,
  onOpenUpdateModal,
  onRefreshNewsroom,
}: HorizonNewsHubProps) {
  const [page, setPage] = useState<1 | 2 | 3 | 4>(1);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [activeYoutube, setActiveYoutube] = useState<NewsSlotCard | null>(null);
  const [readerCard, setReaderCard] = useState<NewsSlotCard | null>(null);
  const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);

  useEscapeLayer(Boolean(activeYoutube), () => setActiveYoutube(null));
  useEscapeLayer(Boolean(readerCard), () => setReaderCard(null));

  useEffect(() => {
    setActiveGalleryIdx(0);
  }, [readerCard?.id]);

  const postsByPage = useMemo(() => {
    const map: Record<number, NewsroomPost[]> = { 1: [], 2: [], 3: [], 4: [] };
    for (const p of newsroom?.posts ?? []) {
      if (!p.published) continue;
      const bucket = p.pageNumber >= 1 && p.pageNumber <= 4 ? p.pageNumber : 1;
      map[bucket].push(p);
    }
    for (const k of [1, 2, 3, 4]) {
      map[k].sort((a, b) => a.slotOrder - b.slotOrder);
    }
    return map;
  }, [newsroom]);

  const page1OfficialNews = useMemo<NewsSlotCard[]>(() => {
    const items = postsByPage[1].slice(0, 3);
    if (items.length === 0) {
      return [
        {
          id: "empty-p1",
          kind: "empty",
          tag: "Official News",
          title: "No official news published yet",
          subtitle: "Publish a teaser video, hardware drop, or announcement on Page 1 in X20ADMIN.",
          accent: "#38BDF8",
        },
      ];
    }
    return items.map((p) => {
      const cardKind: NewsSlotCard["kind"] = p.youtubeId
        ? "youtube"
        : p.kind === "announcement"
          ? "announcement"
          : p.imageUrl
            ? "image"
            : "text";
      return {
        id: p.id,
        kind: cardKind,
        tag: formatTagCase(p.tag || (cardKind === "announcement" ? "Announcement" : "Official News")),
        title: p.title,
        subtitle: p.subtitle || p.body || "Open official dispatch",
        body: p.body,
        youtubeId: p.youtubeId || undefined,
        imageUrl: p.imageUrl || undefined,
        linkUrl: p.linkUrl || undefined,
        accent: cardKind === "announcement" ? "#F59E0B" : "#38BDF8",
        rawPost: p,
      };
    });
  }, [postsByPage]);

  useEffect(() => {
    if (featuredIndex >= page1OfficialNews.length) {
      setFeaturedIndex(0);
    }
  }, [featuredIndex, page1OfficialNews.length]);

  const currentCards = useMemo<NewsSlotCard[]>(() => {
    if (page === 1) return page1OfficialNews;

    // Page 2: Community & Reddit Reviews (Editorial Magazine Reader)
    if (page === 2) {
      const reviews = postsByPage[2].slice(0, 3);
      if (reviews.length === 0) {
        return [
          {
            id: "empty-p2",
            kind: "empty",
            tag: "Reviews",
            title: "No community reviews published yet",
            subtitle: "Add Reddit or YouTube controller reviews on Page 2 in X20ADMIN to read them here.",
            accent: "#818CF8",
          },
        ];
      }
      return reviews.map((p) => {
        const parsed = parseReviewPayload(p.body, p.imageUrl || undefined);
        const cleanBody = normalizeReviewBodyText(parsed.body || p.body || "");
        const bylineParts = [parsed.source, parsed.author].filter(Boolean);
        const byline = bylineParts.join(" · ");
        const firstReadableLine =
          cleanBody
            .split("\n")
            .map((l) => l.replace(/^[-*•]\s+/, "").trim())
            .find((l) => l.length > 0 && !l.endsWith(":")) ||
          p.subtitle ||
          "Open in-app review";
        const previewSnippet = firstReadableLine;
        const resolvedYoutubeId =
          extractYoutubeVideoId(p.youtubeId) || extractYoutubeVideoId(p.linkUrl);
        return {
          id: p.id,
          kind: "review",
          tag: formatTagCase(parsed.source || p.tag || "Review"),
          meta: [parsed.author, parsed.score].filter(Boolean).join(" · ") || undefined,
          title: p.title,
          subtitle: byline && !parsed.author ? `${byline} · ${previewSnippet}` : previewSnippet,
          body: cleanBody,
          youtubeId: resolvedYoutubeId,
          imageUrl:
            parsed.gallery[0] ||
            p.imageUrl ||
            (resolvedYoutubeId ? `https://i.ytimg.com/vi/${resolvedYoutubeId}/maxresdefault.jpg` : undefined),
          linkUrl: p.linkUrl || undefined,
          accent: "#818CF8",
          review: parsed,
          rawPost: p,
        };
      });
    }

    // Page 3: Support Me (Independent Creator Support Deck)
    if (page === 3) {
      const list: NewsSlotCard[] = [];
      for (const p of postsByPage[3].slice(0, 1)) {
        list.push({
          id: p.id,
          kind: p.imageUrl ? "image" : "announcement",
          tag: formatTagCase(p.tag || "Creator Note"),
          title: p.title,
          subtitle: p.subtitle || p.body || "Support Voltgeist development",
          body: p.body,
          imageUrl: p.imageUrl || undefined,
          linkUrl: p.linkUrl || undefined,
          accent: "#FB7185",
          rawPost: p,
        });
      }
      list.push(
        {
          id: "support-kofi",
          kind: "support",
          supportIcon: "kofi",
          tag: "Ko-fi",
          meta: "Direct Support",
          title: "Buy Me a Coffee on Ko-fi",
          subtitle: "Voltgeist is 100% free and built independently. Back future updates on Ko-fi.",
          linkUrl: SUPPORT_KOFI_URL,
          accent: "#FB7185",
        },
        {
          id: "support-easysmx",
          kind: "support",
          supportIcon: "easysmx",
          tag: "10% Off",
          meta: "EasySMX Referral",
          title: "Save 10% on EasySMX Controllers",
          subtitle: "Use the Voltgeist referral link for 10% off EasySMX gear while supporting the project.",
          linkUrl: SUPPORT_REFERRAL_URL,
          accent: "#34D399",
        },
        {
          id: "support-github",
          kind: "support",
          supportIcon: "github",
          tag: "Open Source",
          meta: "Free Support",
          title: "Star Voltgeist on GitHub",
          subtitle: "Drop a star or share Voltgeist with friends to help more players discover it.",
          linkUrl: GITHUB_REPO_URL,
          accent: "#7DD3FC",
        }
      );
      return list.slice(0, 3);
    }

    // Page 4: Visual Updates (Release Notes with Screenshots & Images)
    const list: NewsSlotCard[] = [];
    for (const p of postsByPage[4]) {
      if (list.length >= 3) break;
      const cardKind: NewsSlotCard["kind"] = p.youtubeId
        ? "youtube"
        : p.imageUrl
          ? "image"
          : p.kind === "announcement"
            ? "announcement"
            : "text";
      list.push({
        id: p.id,
        kind: cardKind,
        tag: formatTagCase(p.tag || "Update"),
        title: p.title,
        subtitle: p.subtitle || p.body || "View visual update notes",
        body: p.body,
        youtubeId: p.youtubeId || undefined,
        imageUrl: p.imageUrl || undefined,
        linkUrl: p.linkUrl || undefined,
        accent: "#C4B5FD",
        rawPost: p,
      });
    }

    if (list.length < 3) {
      const relTitle = updateInfo?.available
        ? `Update ${updateInfo.available.version} Available`
        : "Voltgeist v0.27 Active Build";
      const relBody = updateInfo?.available
        ? updateInfo.available.changelog
        : "5-World WebGL2 Living Atmosphere, live BLE 4-level battery telemetry, global Xbox/Home Console Mode, and offline Voltgeist Phrasebook.";
      list.push({
        id: "build-changelog",
        kind: "changelog",
        tag: updateInfo?.available ? `Update ${updateInfo.available.tag}` : "Current Build",
        title: relTitle,
        subtitle: relBody.split("\n")[0].replace(/^#+\s*/, ""),
        body: relBody,
        meta: updateInfo?.available ? updateInfo.available.tag : "v0.27",
        accent: "#A78BFA",
      });
    }

    for (const note of newsroom?.notes ?? []) {
      if (list.length >= 3) break;
      list.push({
        id: `note-${note.id}`,
        kind: "text",
        tag: "Patch Note",
        title: note.title,
        subtitle: note.body,
        body: note.body,
        accent: "#93C5FD",
      });
    }
    return list.slice(0, 3);
  }, [page, page1OfficialNews, postsByPage, newsroom, updateInfo]);

  function handleActivate(card: NewsSlotCard) {
    playCue("enter");
    if (card.kind === "empty") return;
    if (card.kind === "support" && card.linkUrl) {
      void backend.openExternalUrl(card.linkUrl).catch(() => {});
      return;
    }
    if (card.kind === "youtube" && card.youtubeId) {
      setActiveYoutube(card);
    } else if (card.kind === "changelog" && updateInfo?.available) {
      onOpenUpdateModal();
    } else {
      setReaderCard(card);
    }
  }

  const featuredCard = page === 1 ? currentCards[featuredIndex] ?? currentCards[0] : null;
  const isHeroMediaPage =
    page === 1 &&
    featuredCard &&
    (featuredCard.kind === "youtube" || featuredCard.kind === "image");

  return (
    <div
      data-testid="ps5-news-greeting-hub"
      style={{
        width: "min(468px, 100%)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Single Smoked-Obsidian Editorial Monolith (zero per-frame blur overhead over hero dissolves) */}
      <div
        style={{
          borderRadius: 20,
          background: "rgba(8, 12, 22, 0.88)",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          boxShadow: "0 20px 46px rgba(0, 0, 0, 0.60), inset 0 1px 0 rgba(255, 255, 255, 0.12)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          contain: "layout style paint",
        }}
      >
        {/* Minimalist Editorial Top Tab Rail */}
        <div
          data-testid="horizon-news-pager"
          style={{
            height: 38,
            padding: "0 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid rgba(255, 255, 255, 0.07)",
            background: "rgba(255, 255, 255, 0.02)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 18, height: "100%" }}>
            {NEWS_PAGES.map((pg) => {
              const active = pg.num === page;
              return (
                <button
                  key={pg.num}
                  type="button"
                  data-testid={`news-page-btn-${pg.num}`}
                  title={`${pg.label}: ${pg.sub}`}
                  onClick={() => {
                    playCue("nav");
                    setPage(pg.num);
                    onRefreshNewsroom?.();
                  }}
                  style={{
                    position: "relative",
                    height: "100%",
                    padding: 0,
                    border: "none",
                    background: "transparent",
                    color: active ? "#F8FAFC" : "rgba(203, 213, 225, 0.56)",
                    fontSize: 12,
                    fontWeight: active ? 600 : 500,
                    letterSpacing: "-0.01em",
                    cursor: "pointer",
                    transition: "color 140ms ease",
                  }}
                >
                  <span>{pg.label}</span>
                  {active && (
                    <motion.span
                      layoutId="hz-news-tab-indicator"
                      transition={{ type: "spring", stiffness: 520, damping: 36 }}
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 0,
                        height: 2,
                        borderRadius: 2,
                        background: "#F8FAFC",
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Subtle Live Dot Indicator */}
          <span
            title="Auto-synced live with Voltgeist Newsroom"
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: "#34D399",
              opacity: 0.78,
              boxShadow: "0 0 8px rgba(52, 211, 153, 0.65)",
            }}
          />
        </div>

        {/* Content Area: Full-Bleed Cinematic Hero on Featured OR Borderless Editorial List */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`news-page-${page}-${page === 1 ? featuredIndex : 0}`}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.09, ease: [0.22, 1, 0.36, 1] }}
          >
            {isHeroMediaPage && featuredCard ? (
              <div style={{ display: "flex", flexDirection: "column" }}>
                <motion.button
                  type="button"
                  data-testid="ps5-news-play-card"
                  whileHover="hover"
                  whileTap={{ scale: 0.992 }}
                  onClick={() => handleActivate(featuredCard)}
                  style={{
                    position: "relative",
                    width: "100%",
                    height: 186,
                    padding: 0,
                    border: "none",
                    background: "#060A14",
                    cursor: "pointer",
                    textAlign: "left",
                    overflow: "hidden",
                    display: "block",
                  }}
                >
                  <motion.img
                    src={
                      featuredCard.kind === "youtube" && featuredCard.youtubeId
                        ? ytThumbUrl(featuredCard.youtubeId, true)
                        : featuredCard.imageUrl
                    }
                    onError={(e) => {
                      if (featuredCard.youtubeId) {
                        const fallback = ytThumbUrl(featuredCard.youtubeId, false);
                        if (e.currentTarget.src !== fallback) {
                          e.currentTarget.src = fallback;
                        }
                      }
                    }}
                    alt={featuredCard.title}
                    referrerPolicy="no-referrer"
                    variants={{ hover: { scale: 1.035 } }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                      willChange: "transform",
                    }}
                  />

                  {/* Cinematic bottom scrim for razor-crisp typography */}
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      background:
                        "linear-gradient(180deg, rgba(6,10,18,0.18) 0%, rgba(6,10,18,0.22) 38%, rgba(7,11,20,0.88) 76%, rgba(8,12,22,0.98) 100%)",
                    }}
                  />

                  {/* Top Row: Frosted Category Tag + Sleek Glass Watch Chip */}
                  <div
                    style={{
                      position: "absolute",
                      top: 12,
                      left: 14,
                      right: 14,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 600,
                        padding: "3px 9px",
                        borderRadius: 999,
                        background: "rgba(8, 12, 22, 0.68)",
                        backdropFilter: "blur(10px)",
                        color: "#E0F2FE",
                        letterSpacing: "0.02em",
                      }}
                    >
                      {featuredCard.tag}
                    </span>

                    {featuredCard.kind === "youtube" && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          padding: "4px 11px",
                          borderRadius: 999,
                          background: "rgba(255, 255, 255, 0.16)",
                          backdropFilter: "blur(12px)",
                          color: "#FFFFFF",
                        }}
                      >
                        <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="6,3 20,12 6,21" />
                        </svg>
                        <span>Watch</span>
                      </span>
                    )}
                  </div>

                  {/* Bottom Editorial Title & Concise Caption */}
                  <div
                    style={{
                      position: "absolute",
                      left: 16,
                      right: 16,
                      bottom: 14,
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 16,
                        fontWeight: 700,
                        color: "#FFFFFF",
                        lineHeight: 1.22,
                        letterSpacing: "-0.015em",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {featuredCard.title}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "rgba(218, 228, 242, 0.80)",
                        lineHeight: 1.35,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {featuredCard.subtitle}
                    </div>
                  </div>
                </motion.button>

                {/* Compact Filmstrip Switcher (only shown if 2-3 featured videos exist) */}
                {currentCards.length > 1 && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 14px",
                      borderTop: "1px solid rgba(255, 255, 255, 0.07)",
                      background: "rgba(6, 9, 18, 0.65)",
                    }}
                  >
                    {currentCards.map((v, idx) => {
                      const selected = idx === featuredIndex;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            playCue("nav");
                            setFeaturedIndex(idx);
                          }}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            padding: "5px 8px",
                            borderRadius: 8,
                            border: "none",
                            background: selected ? "rgba(255, 255, 255, 0.12)" : "transparent",
                            color: selected ? "#FFFFFF" : "rgba(203, 213, 225, 0.62)",
                            fontSize: 11,
                            fontWeight: selected ? 600 : 500,
                            textAlign: "left",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            cursor: "pointer",
                            transition: "background 140ms ease, color 140ms ease",
                          }}
                        >
                          {v.title}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* Clean Borderless Editorial List (Drops, Setups, Updates) */
              <div style={{ display: "flex", flexDirection: "column" }}>
                {currentCards.map((card, idx) => {
                  const hasThumb = Boolean(card.imageUrl || card.youtubeId);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      data-testid={idx === 0 ? "ps5-news-play-card" : `ps5-news-card-${idx}`}
                      onClick={() => handleActivate(card)}
                      style={{
                        position: "relative",
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: card.kind === "announcement" ? "13px 16px 13px 18px" : "12px 16px",
                        border: "none",
                        borderTop: idx > 0 ? "1px solid rgba(255, 255, 255, 0.07)" : "none",
                        background: "transparent",
                        color: "#F8FAFC",
                        textAlign: "left",
                        cursor: card.kind === "empty" && page !== 3 ? "default" : "pointer",
                        transition: "background 140ms ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "rgba(255, 255, 255, 0.045)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "transparent";
                      }}
                    >
                      {/* Subtle 3px left accent stripe for Announcements */}
                      {card.kind === "announcement" && (
                        <span
                          aria-hidden="true"
                          style={{
                            position: "absolute",
                            left: 0,
                            top: 10,
                            bottom: 10,
                            width: 3,
                            borderRadius: "0 3px 3px 0",
                            background: "#F59E0B",
                          }}
                        />
                      )}

                      {card.kind === "support" && (
                        <span
                          aria-hidden="true"
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 11,
                            flexShrink: 0,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background:
                              card.supportIcon === "kofi"
                                ? "rgba(251, 113, 133, 0.14)"
                                : card.supportIcon === "easysmx"
                                  ? "rgba(52, 211, 153, 0.14)"
                                  : "rgba(125, 211, 252, 0.14)",
                            border: `1px solid ${card.accent || "#7DD3FC"}38`,
                          }}
                        >
                          {card.supportIcon === "kofi" ? (
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="#FB7185">
                              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                            </svg>
                          ) : card.supportIcon === "easysmx" ? (
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#34D399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" />
                              <circle cx="7" cy="7" r="1.5" fill="#34D399" />
                            </svg>
                          ) : (
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="#7DD3FC">
                              <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
                            </svg>
                          )}
                        </span>
                      )}

                      {hasThumb && (
                        <img
                          src={card.youtubeId ? ytThumbUrl(card.youtubeId) : card.imageUrl}
                          alt={card.title}
                          referrerPolicy="no-referrer"
                          style={{
                            width: 92,
                            height: 54,
                            borderRadius: 10,
                            objectFit: "cover",
                            flexShrink: 0,
                            background: "#0B1120",
                            border: "1px solid rgba(255,255,255,0.08)",
                          }}
                        />
                      )}

                      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 600,
                              color: card.accent || "#93C5FD",
                            }}
                          >
                            {card.tag}
                          </span>
                          {card.meta && (
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 600,
                                color: "rgba(148, 163, 184, 0.72)",
                              }}
                            >
                              {card.meta}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontFamily: "var(--font-display)",
                            fontSize: 13.5,
                            fontWeight: 600,
                            color: "#F8FAFC",
                            lineHeight: 1.24,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {card.title}
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: "rgba(203, 213, 225, 0.72)",
                            lineHeight: 1.35,
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }}
                        >
                          {card.subtitle}
                        </div>
                      </div>

                      {card.kind !== "empty" && (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="rgba(203, 213, 225, 0.48)"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{ flexShrink: 0 }}
                        >
                          <path d="M9 18l6-6-6-6" />
                        </svg>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Discord-Style Inline YouTube Video Reader Modal */}
      {createPortal(
        <AnimatePresence>
          {activeYoutube && activeYoutube.youtubeId && (
            <motion.div
              data-testid="horizon-youtube-modal"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setActiveYoutube(null)}
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 185,
                background: "rgba(3, 7, 16, 0.8)",
                backdropFilter: "blur(20px)",
                display: "grid",
                placeItems: "center",
                padding: 28,
              }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.93, y: 16 }}
                transition={{ type: "spring", stiffness: 380, damping: 28 }}
                onClick={(e) => e.stopPropagation()}
                className="hz-liquid-glass"
                style={{
                  width: "min(860px, 94vw)",
                  borderRadius: 24,
                  padding: 18,
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        letterSpacing: "0.11em",
                        color: "#7DD3FC",
                        textTransform: "uppercase",
                      }}
                    >
                      {activeYoutube.tag} · YOUTUBE PLAYER
                    </div>
                    <h2
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 20,
                        fontWeight: 700,
                        color: "#FFFFFF",
                        marginTop: 2,
                      }}
                    >
                      {activeYoutube.title}
                    </h2>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() =>
                        void backend.openExternalUrl(
                          `https://www.youtube.com/watch?v=${encodeURIComponent(
                            activeYoutube.youtubeId || ""
                          )}`
                        )
                      }
                      className="ps5-chip"
                      style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}
                    >
                      Open on YouTube
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveYoutube(null)}
                      className="ps5-frosted-pill-primary"
                      style={{ height: 30, padding: "0 14px", fontSize: 11.5 }}
                    >
                      Close
                    </button>
                  </div>
                </div>

                {/* 16:9 Discord-style embedded YouTube Player */}
                <div
                  style={{
                    position: "relative",
                    width: "100%",
                    aspectRatio: "16 / 9",
                    borderRadius: 16,
                    overflow: "hidden",
                    background: "#040812",
                    border: "1px solid rgba(255, 255, 255, 0.18)",
                    boxShadow: "0 18px 42px rgba(0, 0, 0, 0.65)",
                  }}
                >
                  <iframe
                    key={activeYoutube.youtubeId}
                    src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                      activeYoutube.youtubeId
                    )}?autoplay=1&rel=0&modestbranding=1`}
                    title={activeYoutube.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    allowFullScreen
                    style={{
                      width: "100%",
                      height: "100%",
                      border: "none",
                      display: "block",
                    }}
                  />
                </div>

                {activeYoutube.subtitle && (
                  <p style={{ fontSize: 13, color: "rgba(222, 236, 255, 0.84)", lineHeight: 1.5 }}>
                    {activeYoutube.body || activeYoutube.subtitle}
                  </p>
                )}

                {/* Quick playlist strip if multiple Page 1 YouTube videos exist */}
                {page1OfficialNews.filter((v) => v.youtubeId).length > 1 && (
                  <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingTop: 2 }}>
                    {page1OfficialNews
                      .filter((v) => v.youtubeId)
                      .map((v) => {
                        const isCurrent = v.id === activeYoutube.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              playCue("nav");
                              setActiveYoutube(v);
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              padding: "6px 10px",
                              borderRadius: 12,
                              border: isCurrent
                                ? "1px solid rgba(125, 211, 252, 0.8)"
                                : "1px solid rgba(255, 255, 255, 0.14)",
                              background: isCurrent
                                ? "rgba(56, 189, 248, 0.18)"
                                : "rgba(255, 255, 255, 0.05)",
                              color: "#FFFFFF",
                              cursor: "pointer",
                              fontSize: 11.5,
                              fontWeight: 600,
                              whiteSpace: "nowrap",
                            }}
                          >
                            <img
                              src={ytThumbUrl(v.youtubeId!)}
                              alt=""
                              style={{ width: 42, height: 24, borderRadius: 6, objectFit: "cover" }}
                            />
                            <span>{v.title}</span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Editorial Magazine / Review Book & Visual Update Reader Modal */}
      {createPortal(
        <AnimatePresence>
          {readerCard && (() => {
            const rev = readerCard.review;
            const galleryUrls =
              rev && rev.gallery.length > 0
                ? rev.gallery
                : readerCard.imageUrl
                  ? [readerCard.imageUrl]
                  : [];
            const activePhoto = galleryUrls[activeGalleryIdx] ?? galleryUrls[0] ?? null;
            const isReview = readerCard.kind === "review" && Boolean(rev);

            return (
              <motion.div
                data-testid={isReview ? "horizon-review-reader-modal" : "horizon-article-reader-modal"}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setReaderCard(null)}
                style={{
                  position: "fixed",
                  inset: 0,
                  zIndex: 175,
                  background: "rgba(3, 6, 14, 0.80)",
                  backdropFilter: "blur(18px)",
                  display: "grid",
                  placeItems: "center",
                  padding: 24,
                }}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.93, y: 18 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 12 }}
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  onClick={(e) => e.stopPropagation()}
                  className="hz-liquid-glass scroll-clean"
                  style={{
                    width: isReview ? "min(760px, 94vw)" : "min(680px, 94vw)",
                    maxHeight: "86vh",
                    overflowY: "auto",
                    padding: "22px 24px",
                    borderRadius: 24,
                    display: "flex",
                    flexDirection: "column",
                    gap: 14,
                  }}
                >
                  {/* Editorial Header */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 12,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                            color: readerCard.accent || "#93C5FD",
                          }}
                        >
                          {readerCard.tag}
                        </span>
                        {rev?.author && (
                          <span style={{ fontSize: 11.5, fontWeight: 600, color: "rgba(226, 238, 255, 0.72)" }}>
                            by {rev.author}
                          </span>
                        )}
                        {rev?.score && (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 9px",
                              borderRadius: 999,
                              background: "rgba(52, 211, 153, 0.16)",
                              border: "1px solid rgba(52, 211, 153, 0.42)",
                              color: "#6EE7B7",
                            }}
                          >
                            {rev.score}
                          </span>
                        )}
                      </div>
                      <h2
                        style={{
                          fontFamily: "var(--font-display)",
                          fontSize: 22,
                          fontWeight: 700,
                          color: "#FFFFFF",
                          marginTop: 5,
                          lineHeight: 1.22,
                        }}
                      >
                        {readerCard.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReaderCard(null)}
                      className="ps5-chip"
                      style={{ height: 30, padding: "0 12px", flexShrink: 0 }}
                    >
                      Close
                    </button>
                  </div>

                  {/* Inline YouTube Review Video Player (flexShrink: 0 prevents collapse inside scroll modal) */}
                  {readerCard.youtubeId && (
                    <div
                      data-testid="review-youtube-embed"
                      style={{
                        position: "relative",
                        width: "100%",
                        aspectRatio: "16 / 9",
                        minHeight: 340,
                        flexShrink: 0,
                        borderRadius: 15,
                        overflow: "hidden",
                        border: "1px solid rgba(255,255,255,0.16)",
                        background: "#04070F",
                      }}
                    >
                      <iframe
                        src={`https://www.youtube.com/embed/${readerCard.youtubeId}?rel=0&modestbranding=1`}
                        title={readerCard.title}
                        referrerPolicy="strict-origin-when-cross-origin"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        style={{
                          position: "absolute",
                          inset: 0,
                          width: "100%",
                          height: "100%",
                          border: "none",
                        }}
                      />
                    </div>
                  )}

                  {/* Photo / Visual Feature Gallery (when no embedded video is primary) */}
                  {!readerCard.youtubeId && activePhoto && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, flexShrink: 0 }}>
                      <img
                        src={activePhoto}
                        alt={readerCard.title}
                        referrerPolicy="no-referrer"
                        style={{
                          width: "100%",
                          maxHeight: 320,
                          objectFit: "cover",
                          borderRadius: 15,
                          border: "1px solid rgba(255,255,255,0.14)",
                          background: "#060A14",
                        }}
                      />
                      {galleryUrls.length > 1 && (
                        <div style={{ display: "flex", gap: 8, overflowX: "auto" }}>
                          {galleryUrls.map((url, idx) => {
                            const selected = idx === activeGalleryIdx;
                            return (
                              <button
                                key={url}
                                type="button"
                                onClick={() => {
                                  playCue("nav");
                                  setActiveGalleryIdx(idx);
                                }}
                                style={{
                                  padding: 0,
                                  width: 78,
                                  height: 46,
                                  borderRadius: 9,
                                  overflow: "hidden",
                                  border: selected
                                    ? "2px solid #93C5FD"
                                    : "1px solid rgba(255,255,255,0.16)",
                                  opacity: selected ? 1 : 0.65,
                                  cursor: "pointer",
                                  flexShrink: 0,
                                  background: "#070B14",
                                }}
                              >
                                <img
                                  src={url}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pros & Cons Grid (for Community Reviews) */}
                  {isReview && rev && (rev.pros.length > 0 || rev.cons.length > 0) && (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                      {rev.pros.length > 0 && (
                        <div
                          style={{
                            padding: "11px 14px",
                            borderRadius: 14,
                            background: "rgba(16, 185, 129, 0.08)",
                            border: "1px solid rgba(52, 211, 153, 0.24)",
                          }}
                        >
                          <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#6EE7B7", textTransform: "uppercase", marginBottom: 6 }}>
                            Highlights
                          </div>
                          <ul style={{ margin: 0, paddingLeft: 16, display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, color: "#E2F8EE", lineHeight: 1.45 }}>
                            {rev.pros.map((pro, idx) => (
                              <li key={idx}>{pro}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {rev.cons.length > 0 && (
                        <div
                          style={{
                            padding: "11px 14px",
                            borderRadius: 14,
                            background: "rgba(244, 63, 94, 0.08)",
                            border: "1px solid rgba(251, 113, 133, 0.24)",
                          }}
                        >
                          <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#FDA4AF", textTransform: "uppercase", marginBottom: 6 }}>
                            Trade-offs
                          </div>
                          <ul style={{ margin: 0, paddingLeft: 16, display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, color: "#FFE4E6", lineHeight: 1.45 }}>
                            {rev.cons.map((con, idx) => (
                              <li key={idx}>{con}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Readable Magazine Article Body (scannable ADHD & dyslexia-friendly chunks) */}
                  {(() => {
                    const bodyBlocks = parseReadableReviewBlocks(
                      readerCard.body || readerCard.subtitle || ""
                    );
                    const hasStructuredBullets = bodyBlocks.some((b) => b.kind === "bullet");
                    if (!hasStructuredBullets) {
                      return (
                        <div
                          style={{
                            fontSize: 14,
                            color: "rgba(232, 241, 255, 0.92)",
                            lineHeight: 1.72,
                            letterSpacing: "0.014em",
                            wordSpacing: "0.03em",
                            whiteSpace: "pre-line",
                            padding: "16px 18px",
                            borderRadius: 15,
                            background: "rgba(255, 255, 255, 0.045)",
                            border: "1px solid rgba(255, 255, 255, 0.09)",
                          }}
                        >
                          {normalizeReviewBodyText(readerCard.body || readerCard.subtitle || "")}
                        </div>
                      );
                    }

                    const leadBlock = bodyBlocks.find((b) => b.kind === "lead");
                    const contentBlocks = bodyBlocks.filter((b) => b.kind !== "lead");

                    return (
                      <div
                        data-testid="review-reader-structured-body"
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                          padding: "16px 18px",
                          borderRadius: 16,
                          background: "rgba(10, 15, 28, 0.56)",
                          border: "1px solid rgba(255, 255, 255, 0.09)",
                        }}
                      >
                        {leadBlock && (
                          <div
                            style={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              letterSpacing: "0.07em",
                              textTransform: "uppercase",
                              color: "#93C5FD",
                              paddingBottom: 4,
                              borderBottom: "1px solid rgba(148, 163, 184, 0.14)",
                            }}
                          >
                            {leadBlock.text}
                          </div>
                        )}
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                          }}
                        >
                          {contentBlocks.map((blk, idx) => (
                            <div
                              key={idx}
                              style={{
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 11,
                                padding: "11px 14px",
                                borderRadius: 12,
                                background:
                                  idx % 2 === 0
                                    ? "rgba(255, 255, 255, 0.045)"
                                    : "rgba(255, 255, 255, 0.025)",
                                border: "1px solid rgba(255, 255, 255, 0.075)",
                              }}
                            >
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: 999,
                                  background: "#7DD3FC",
                                  marginTop: 9,
                                  flexShrink: 0,
                                  boxShadow: "0 0 8px rgba(125, 211, 252, 0.45)",
                                }}
                              />
                              <div
                                style={{
                                  fontSize: 14,
                                  lineHeight: 1.68,
                                  letterSpacing: "0.014em",
                                  wordSpacing: "0.03em",
                                  color: "rgba(232, 241, 255, 0.92)",
                                  maxWidth: "62ch",
                                }}
                              >
                                {blk.topic && (
                                  <div
                                    style={{
                                      fontSize: 12,
                                      fontWeight: 700,
                                      letterSpacing: "0.03em",
                                      color: "#BAE6FD",
                                      marginBottom: 3,
                                    }}
                                  >
                                    {blk.topic}
                                  </div>
                                )}
                                <div>{blk.text}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Curated Community Comments Box */}
                  {isReview && rev && rev.comments.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                        padding: "12px 14px",
                        borderRadius: 14,
                        background: "rgba(15, 23, 42, 0.65)",
                        border: "1px solid rgba(148, 163, 184, 0.16)",
                      }}
                    >
                      <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#93C5FD", textTransform: "uppercase" }}>
                        Curated Community Comments
                      </div>
                      {rev.comments.map((cm, idx) => (
                        <div
                          key={idx}
                          style={{
                            fontSize: 12.5,
                            color: "rgba(226, 238, 255, 0.86)",
                            lineHeight: 1.5,
                            paddingLeft: 10,
                            borderLeft: "2px solid rgba(129, 140, 248, 0.55)",
                          }}
                        >
                          <strong style={{ color: "#C7D2FE" }}>{cm.author}:</strong> {cm.text}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Footer Actions */}
                  <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10 }}>
                    {readerCard.kind === "changelog" && updateInfo?.available && (
                      <button
                        type="button"
                        onClick={() => {
                          setReaderCard(null);
                          onOpenUpdateModal();
                        }}
                        className="ps5-frosted-pill-primary"
                        style={{ height: 34, padding: "0 16px", fontSize: 12.5 }}
                      >
                        Install Update
                      </button>
                    )}
                    {readerCard.linkUrl && /^https?:\/\//i.test(readerCard.linkUrl) && (
                      <button
                        type="button"
                        onClick={() => void backend.openExternalUrl(readerCard.linkUrl!)}
                        className="ps5-frosted-pill-primary"
                        style={{ height: 34, padding: "0 16px", fontSize: 12.5 }}
                      >
                        {formatSourceButtonLabel(readerCard.linkUrl)} &#x2197;
                      </button>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            );
          })()}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
});
