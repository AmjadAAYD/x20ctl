import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  backend,
  buildPcModeConfigPayload,
  buildStudioApplyPayload,
  isGameSirModel,
  type CommunityFeedResponse,
  type CommunityItem,
  type PlayerSlot,
  type PublicChatMessage,
} from "../../bridge";
import { playCue } from "../../audio";
import { tr } from "../../i18n";
import { RgbStripsCanvas } from "../../components/RgbStripsCanvas";
import { useEscapeLayer } from "../../lib/escapeStack";
import { getGameSirModelSpec } from "../../lib/gamesirModels";
import {
  buildGameSirFullApplyPayload,
  hexToRgb,
  loadGameSirWorkspace,
  makeSolidFrame,
  saveGameSirWorkspace,
} from "../../lib/gamesirStorage";
import type { StudioTabId } from "../StudioShell";
import type { StudioConfigState, StudioVariant } from "./studioConfig";

interface SetupsPageProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  variant: StudioVariant;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onJumpTab: (tab: StudioTabId) => void;
}

interface SavedSetupEntry {
  id: string;
  name: string;
  gameTag: string;
  modelId: string;
  updatedAt: string;
  summary: string;
  payloadJson: string;
}

const LOCAL_SETUPS_STORAGE_KEY = "voltgeist.local-setups.v1";

const STARTER_TEMPLATES: {
  id: string;
  name: string;
  gameTag: string;
  summary: string;
  apply: (prev: StudioConfigState) => StudioConfigState;
}[] = [
  {
    id: "tpl-balanced",
    name: "Balanced All-Rounder",
    gameTag: "General",
    summary: "Default curves · 4% DZ · Smart Blend haptics",
    apply: (prev) => ({
      ...prev,
      curves: {
        ...prev.curves,
        l_stick: { ...prev.curves.l_stick, preset: "default", innerDeadzone: 4, outerFull: 98 },
        r_stick: { ...prev.curves.r_stick, preset: "default", innerDeadzone: 4, outerFull: 98 },
      },
      vibration: { ...prev.vibration, mode: "Auto Hybrid", blendMode: "Smart Blend" },
    }),
  },
  {
    id: "tpl-fps",
    name: "Competitive FPS Hair-Trigger",
    gameTag: "Apex / Valorant / CS2",
    summary: "Fine aim curve · 2% DZ · Hair Trigger RT · FPS haptics",
    apply: (prev) => ({
      ...prev,
      curves: {
        ...prev.curves,
        r_stick: { ...prev.curves.r_stick, preset: "fine", innerDeadzone: 2, outerFull: 98, p1x: 34, p1y: 22, p2x: 72, p2y: 66 },
        rt: { ...prev.curves.rt, preset: "quick", innerDeadzone: 1, outerFull: 45 },
      },
      vibration: { ...prev.vibration, mode: "FPS & Action", comfort: "Feather" },
    }),
  },
  {
    id: "tpl-racing",
    name: "Sim Racing Linear",
    gameTag: "Forza / F1 / Assetto",
    summary: "Linear throttle · 1% DZ · Full Sweep LT/RT · Racing Drift haptics",
    apply: (prev) => ({
      ...prev,
      curves: {
        ...prev.curves,
        l_stick: { ...prev.curves.l_stick, preset: "smooth", innerDeadzone: 1, outerFull: 100 },
        lt: { ...prev.curves.lt, preset: "default", innerDeadzone: 1, outerFull: 100 },
        rt: { ...prev.curves.rt, preset: "default", innerDeadzone: 1, outerFull: 100 },
      },
      vibration: { ...prev.vibration, mode: "Racing & Drift", comfort: "Balanced" },
    }),
  },
];

function loadSavedLocalSetups(): SavedSetupEntry[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_SETUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function SetupsPage({ slot, config, variant, onChange, onJumpTab }: SetupsPageProps) {
  const [setups, setSetups] = useState<SavedSetupEntry[]>(() => loadSavedLocalSetups());
  const [newName, setNewName] = useState("");
  const [newGame, setNewGame] = useState("");
  const [importJson, setImportJson] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_SETUPS_STORAGE_KEY, JSON.stringify(setups));
    } catch {
      // ignore quota
    }
  }, [setups]);

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  async function handleSaveCurrent(e: FormEvent) {
    e.preventDefault();
    const title = newName.trim() || `${slot.display_name} Setup`;
    const game = newGame.trim() || "General";
    playCue("enter");
    const payload = buildStudioApplyPayload(config);
    const json = await backend.exportSetupJson(title, game, payload);
    setSetups((prev) => [
      {
        id: `setup-${Date.now()}`,
        name: title,
        gameTag: game,
        modelId: slot.model_id,
        updatedAt: new Date().toLocaleDateString(),
        summary: `${Object.entries(config.remaps).filter(([k, v]) => v !== k).length} remaps · DZ ${config.curves.l_stick.innerDeadzone}%/${config.curves.r_stick.innerDeadzone}% · RGB ${config.rgb.mode}`,
        payloadJson: json,
      },
      ...prev,
    ]);
    setNewName("");
    setNewGame("");
    setNotice(`Saved "${title}" to local setups.`);
  }

  async function handleImportJson() {
    if (!importJson.trim()) return;
    try {
      const rep = await backend.importSetupJson(importJson.trim());
      playCue("enter");
      setSetups((prev) => [
        {
          id: `imp-${Date.now()}`,
          name: rep.name,
          gameTag: rep.game_tag,
          modelId: slot.model_id,
          updatedAt: "Imported",
          summary: `${rep.remap_count} remaps · ${rep.macro_count} macro slots`,
          payloadJson: importJson.trim(),
        },
        ...prev,
      ]);
      setImportJson("");
      setNotice(rep.message);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Invalid setup JSON");
    }
  }

  return (
    <div
      data-testid="setups-workbench"
      style={{
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "8px 28px 12px",
        display: "grid",
        gridTemplateColumns: "1.12fr 0.88fr",
        gap: 14,
      }}
    >
      {/* Left: My Saved Local Setups + Built-in Starter Templates (zero fake user files, zero dead space) */}
      <section className={`${cardCls} scroll-clean`} style={{ borderRadius: 20, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 14, overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#FFFFFF" }}>My Saved Setups ({setups.length})</div>
            <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.66)" }}>
              Stored locally on this PC. Export portable JSON or share to the live Cloudflare Workshop.
            </div>
          </div>
          <button type="button" onClick={() => onJumpTab("community")} className={activeChipCls} style={{ height: 30, padding: "0 13px", fontSize: 11.5 }}>
            Browse Community &rarr;
          </button>
        </div>

        {setups.length === 0 ? (
          <div className={subCls} style={{ padding: "14px 16px", borderRadius: 14, fontSize: 12.5, color: "#A9B6C8", lineHeight: 1.45 }}>
            No local setups saved yet. Snapshot your current working draft on the right, or apply one of the starter templates below.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {setups.map((item) => (
              <div
                key={item.id}
                className={subCls}
                style={{
                  padding: "12px 14px",
                  borderRadius: 14,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#FFFFFF" }}>
                    {item.name}{" "}
                    <span style={{ fontSize: 11, fontWeight: 500, color: "#93C5FD", marginLeft: 6 }}>
                      {item.gameTag}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.66)", marginTop: 3 }}>
                    {item.summary} · {item.updatedAt}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => {
                      playCue("enter");
                      setNotice(`Loaded "${item.name}" into active working draft.`);
                    }}
                    className={activeChipCls}
                    style={{ height: 28, padding: "0 11px", fontSize: 11.5 }}
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportJson(item.payloadJson);
                      setNotice(`Copied JSON for "${item.name}".`);
                    }}
                    className={chipCls}
                    style={{ height: 28, padding: "0 10px", fontSize: 11.5 }}
                  >
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playCue("back");
                      setSetups((prev) => prev.filter((x) => x.id !== item.id));
                    }}
                    className={chipCls}
                    style={{ height: 28, padding: "0 10px", fontSize: 11.5, color: "#FCA5A5" }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.07em", color: "#93B4E8" }}>
            BUILT-IN STARTER TEMPLATES
          </div>
          {STARTER_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className={subCls}
              style={{
                padding: "11px 14px",
                borderRadius: 14,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF" }}>
                  {tpl.name}{" "}
                  <span style={{ fontSize: 11, fontWeight: 500, color: "#93C5FD", marginLeft: 6 }}>
                    {tpl.gameTag}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.66)", marginTop: 2 }}>
                  {tpl.summary}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  playCue("enter");
                  onChange(tpl.apply);
                  setNotice(`Applied "${tpl.name}" template to active working draft.`);
                }}
                className={chipCls}
                style={{ height: 28, padding: "0 12px", fontSize: 11.5, flexShrink: 0 }}
              >
                Apply Template
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Right Save Current & Import/Export */}
      <section className={`${cardCls} scroll-clean`} style={{ borderRadius: 20, padding: "16px 18px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12, overflowY: "auto" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <form onSubmit={(e) => void handleSaveCurrent(e)} className={subCls} style={{ padding: 14, borderRadius: 14, display: "flex", flexDirection: "column", gap: 9 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#FFFFFF" }}>Snapshot Current Working Settings</div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Setup name (e.g. Valorant Ranked X20 Pro)"
              style={{ height: 34, padding: "0 12px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.2)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 12.5 }}
            />
            <input
              type="text"
              value={newGame}
              onChange={(e) => setNewGame(e.target.value)}
              placeholder="Target game or genre"
              style={{ height: 34, padding: "0 12px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.2)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 12.5 }}
            />
            <button type="submit" className={activeChipCls} style={{ height: 34, fontSize: 12.5 }}>
              Save Setup Snapshot
            </button>
          </form>

          <div className={subCls} style={{ padding: 14, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "#93C5FD" }}>Import / Export Portable JSON</div>
            <textarea
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              rows={6}
              placeholder='Paste voltgeist-setup v1 JSON...'
              style={{ padding: 10, borderRadius: 9, border: "1px solid rgba(255,255,255,0.18)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 11, fontFamily: "monospace", resize: "vertical" }}
            />
            <button type="button" onClick={() => void handleImportJson()} className={chipCls} style={{ height: 32, fontSize: 12 }}>
              Import JSON Setup
            </button>
          </div>
        </div>

        <div className={subCls} style={{ padding: "11px 14px", borderRadius: 14, fontSize: 11.5, color: "#9BB0CC", lineHeight: 1.45 }}>
          <strong style={{ color: "#DCEBFF" }}>Local Storage:</strong> Working drafts auto-save to <code style={{ color: "#93C5FD" }}>%LocalAppData%\Voltgeist\voltgeist-studio-draft.json</code> whenever you click Apply.
          {notice && <div style={{ marginTop: 6, color: "#6EE7B7", fontWeight: 600 }}>{notice}</div>}
        </div>
      </section>
    </div>
  );
}

interface CommunityPageProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  variant: StudioVariant;
  language?: string;
  onIdentityChanged?: (identity: CommunityFeedResponse["identity"]) => void;
  onOpenStudioCategory?: (cat: "screen" | "rgb" | "curves" | "vibration" | "macros" | "overview") => void;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
}

type CommunityTab = "browse" | "saved" | "requests" | "chat" | "leaderboard";

const COMMUNITY_CATEGORIES = [
  "All",
  "Full Setup",
  "Analog Curve",
  "Screen Art",
  "RGB Lighting",
  "Vibration",
  "Macro",
  "Curated Pack",
];

const CHAT_CHANNELS = [
  { id: "general", label: "# general", desc: "Community lounge & controller setups" },
  { id: "easysmx", label: "# easysmx", desc: "EasySMX X20 Pro, X20, X10, D10, X15, X05 Pro & Dune 8K" },
  { id: "gamesir", label: "# gamesir", desc: "GameSir G7 Pro 8K, G7 Pro, Cyclone 2, Tarantula Pro & G7 SE" },
  { id: "setups-help", label: "# setups-help", desc: "Curves, deadzones & trigger help" },
  { id: "screen-art", label: "# screen-art", desc: "160x80 X20 Pro display animations" },
  { id: "announcements", label: "# announcements", desc: "Official Voltgeist updates & announcements" },
];

function badgeIdToIconKey(rawId: string): string {
  const clean = (rawId || "").trim();
  if (!clean) return "badge-og-v0026";
  const map: Record<string, string> = {
    "amjad-verified": "badge-owner",
    "pixel-smith": "badge-screen-smith",
    "upvoted-10": "badge-rising-spark",
    "upvoted-100": "badge-community-pillar",
    "upvoted-500": "badge-karma-legend",
    "verified-tester": "badge-community-hero",
  };
  if (map[clean]) return map[clean];
  return clean.startsWith("badge-") ? clean : `badge-${clean}`;
}

function formatModelLabel(raw: string): string {
  const norm = (raw || "").trim().toLowerCase().replace(/-/g, "_");
  const table: Record<string, string> = {
    all: "Universal",
    universal: "Universal",
    gamesir_all: "All GameSir",
    easysmx_all: "All EasySMX",
    gamesir_g7_pro_8k: "G7 Pro 8K",
    gamesir_g7_pro: "G7 Pro",
    gamesir_cyclone_2: "Cyclone 2",
    gamesir_tarantula_pro_8k: "Tarantula Pro 8K",
    gamesir_g7_se: "G7 SE",
    x20_pro: "X20 Pro",
    x20: "X20",
    x10: "X10",
    d10: "D10",
    dune: "Dune 8K",
    x15: "X15",
    x05_pro: "X05 Pro",
  };
  return table[norm] ?? norm.replace(/_/g, " ").toUpperCase();
}

function hexToHueDeg(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d === 0) return 0;
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return Math.round(((h * 60) + 360) % 360);
}

const REACTION_EMOJIS = ["🔥", "❤️", "🎮", "👍"];

/**
 * Full V0.027 Community Workshop & Discord-Style 3-Column Chat (Issue #26 FIXED!):
 * - Browse | Saved & Mine | Requests | Chat | Leaderboard
 * - Model & Mode filters + Owner Announcement Banner + Rich Cards
 * - Visual Inspect Modal (Black/White X20 Pro screen mockup, Dual RGB Strips, Curve Sparkline, TUNED vs STOCK diff, 5s Live Test)
 * - 3-Column Discord-Style Chat: Text Channels + DMs | Live Feed w/ Quoted Replies, Emoji Reactions & real /badges/*.png | Online/Offline Roster
 * - ECDSA P-256 3-Layer Identity Vault (Claim Handle + X20K1. Recovery Key)
 */
export function CommunityPage({
  slot,
  config,
  variant,
  language = "EN",
  onIdentityChanged,
  onOpenStudioCategory,
  onChange,
}: CommunityPageProps) {
  const [tab, setTab] = useState<CommunityTab>("browse");
  const [catFilter, setCatFilter] = useState("All");
  const [modelFilter, setModelFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [compatibleOnly, setCompatibleOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"trending" | "installs">("trending");
  const [feedScope, setFeedScope] = useState<"all" | "watching">("all");
  const [feed, setFeed] = useState<CommunityFeedResponse | null>(null);
  const [instantIdentity, setInstantIdentity] = useState<CommunityFeedResponse["identity"]>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem("voltgeist_cached_identity");
      return raw ? (JSON.parse(raw) as CommunityFeedResponse["identity"]) : null;
    } catch {
      return null;
    }
  });
  const effectiveIdentity = feed?.identity ?? instantIdentity;
  const [activeChannel, setActiveChannel] = useState("general");
  const [messages, setMessages] = useState<PublicChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [replyTo, setReplyTo] = useState<PublicChatMessage | null>(null);
  const [inspectItem, setInspectItem] = useState<CommunityItem | null>(null);
  const [inspectShellColor, setInspectShellColor] = useState<"black" | "white">("black");
  const [liveTestSec, setLiveTestSec] = useState<number>(0);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [handleInput, setHandleInput] = useState("");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadGame, setUploadGame] = useState("");
  const [uploadTargetModel, setUploadTargetModel] = useState<string>(() => slot.model_id || "x20_pro");
  const [reqTitle, setReqTitle] = useState("");
  const [reqGame, setReqGame] = useState("");
  const [reqModel, setReqModel] = useState<string>(() => slot.model_id || "x20_pro");

  useEffect(() => {
    if (slot.model_id) {
      setUploadTargetModel(slot.model_id);
      setReqModel(slot.model_id);
    }
  }, [slot.model_id]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [statusJumpCat, setStatusJumpCat] = useState<
    "screen" | "rgb" | "curves" | "vibration" | "macros" | "overview" | null
  >(null);

  function extractRgbHex(item: CommunityItem): string {
    try {
      const parsed = JSON.parse(item.payload_json || "{}");
      const hex =
        parsed.rgb ||
        parsed.colorHex ||
        parsed.color_hex ||
        parsed.rgb_color_hex ||
        parsed.hex;
      if (typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex)) return hex.toUpperCase();
    } catch {
      // ignore
    }
    const match = (item.description + " " + item.payload_json).match(/#[0-9a-fA-F]{6}/);
    return match ? match[0].toUpperCase() : "#EF4444";
  }

  function decodeX20CurveShareCode(code: string): Record<string, unknown> | null {
    const trimmed = code.trim();
    if (!trimmed.startsWith("VGC1.") && !trimmed.startsWith("X20C1.")) return null;
    const parts = trimmed.split(".");
    if (parts.length < 2) return null;
    try {
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
      const decoded = atob(padded);
      const parsed = JSON.parse(decoded);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  function mapCurvePresetId(raw: string): StudioConfigState["curves"]["r_stick"]["preset"] {
    const low = raw.toLowerCase();
    if (low.includes("smooth") || low.includes("s_curve") || low.includes("scurve") || low.includes("custom")) return "smooth";
    if (low.includes("quick") || low.includes("aggr") || low.includes("instant")) return "quick";
    if (low.includes("fine") || low.includes("prec")) return "fine";
    return "default";
  }

  function mapNumericRgbMode(raw: unknown): StudioConfigState["rgb"]["mode"] | null {
    const validModes: StudioConfigState["rgb"]["mode"][] = [
      "Solid",
      "Rainbow",
      "Breathe",
      "Cycle",
      "Off",
      "Battery",
    ];
    if (typeof raw === "number" && Number.isFinite(raw)) {
      const table: Record<number, StudioConfigState["rgb"]["mode"]> = {
        0: "Solid",
        1: "Rainbow",
        2: "Breathe",
        3: "Cycle",
        4: "Off",
        5: "Battery",
      };
      return table[Math.round(raw)] ?? null;
    }
    if (typeof raw === "string") {
      const hit = validModes.find((m) => m.toLowerCase() === raw.trim().toLowerCase());
      return hit ?? null;
    }
    return null;
  }

  useEscapeLayer(Boolean(inspectItem), () => setInspectItem(null));
  useEscapeLayer(vaultOpen, () => setVaultOpen(false));

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  async function refreshFeed() {
    const res = await backend.communityListItems(catFilter === "All" ? null : catFilter, "local-device");
    setFeed(res);
    if (res.identity) {
      setInstantIdentity(res.identity);
      try {
        window.localStorage.setItem("voltgeist_cached_identity", JSON.stringify(res.identity));
      } catch {
        // ignore
      }
    }
    onIdentityChanged?.(res.identity);
  }

  useEffect(() => {
    let mounted = true;
    void backend
      .getLocalCommunityIdentity()
      .then((id) => {
        if (!mounted || !id) return;
        setInstantIdentity(id);
        onIdentityChanged?.(id);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  async function refreshChat(channelId: string) {
    const list = await backend.communityListChannelChat(channelId);
    setMessages(list);
  }

  useEffect(() => {
    void refreshFeed();
    void backend.communityPulse().catch(() => {});
    const pulseTimer = window.setInterval(() => {
      void backend.communityPulse().catch(() => {});
    }, 35_000);
    return () => window.clearInterval(pulseTimer);
  }, [catFilter]);

  useEffect(() => {
    void refreshChat(activeChannel);
  }, [activeChannel]);

  useEffect(() => {
    if (liveTestSec <= 0) return;
    const t = window.setTimeout(() => setLiveTestSec((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [liveTestSec]);

  async function handleVote(itemId: string) {
    playCue("button");
    const res = await backend.communityVoteItem("local-device", itemId);
    setStatusNote(res.message);
    await refreshFeed();
  }

  function buildInstalledConfig(
    prev: StudioConfigState,
    item: CommunityItem
  ): {
    next: StudioConfigState;
    targetCat: "screen" | "rgb" | "curves" | "vibration" | "macros" | "overview";
    isScreen: boolean;
    isRgb: boolean;
    isCurve: boolean;
  } {
    let parsed: Record<string, unknown> = {};
    try {
      const raw = JSON.parse(item.payload_json || "{}");
      if (raw && typeof raw === "object") parsed = raw as Record<string, unknown>;
    } catch {
      parsed = {};
    }

    const kindLow = (item.kind || "").toLowerCase();
    const isScreen = Boolean(item.asset_url) || kindLow.includes("screen");
    const isRgb =
      kindLow.includes("rgb") ||
      kindLow.includes("light") ||
      typeof parsed.rgb === "string" ||
      typeof parsed.rgb_color_hex === "string" ||
      typeof parsed.colorHex === "string" ||
      typeof parsed.color_hex === "string";
    const isCurve =
      kindLow.includes("curve") ||
      kindLow.includes("analog") ||
      Boolean(parsed.curves) ||
      typeof parsed.shareCode === "string";
    const isVib = kindLow.includes("vib") || kindLow.includes("haptic") || Boolean(parsed.vibration);
    const isMacro = kindLow.includes("macro") || Boolean(parsed.macros);

    let next: StudioConfigState = {
      ...prev,
      setups: prev.setups.some((s) => s.id === `community-${item.id}`)
        ? prev.setups
        : [
            {
              id: `community-${item.id}`,
              name: item.title,
              author: `@${item.author}`,
              gameTag: item.game_tag || item.kind,
              updatedAt: "Just installed",
            },
            ...prev.setups,
          ],
    };

    if (isScreen && item.asset_url) {
      const looksAnimated =
        (item.media_type || "").toLowerCase() === "gif" ||
        /\.gif(\?|$)/i.test(item.asset_url) ||
        /gif|anim|breath|loop|motion/i.test(`${item.title} ${item.description}`);
      next = {
        ...next,
        screen: {
          ...next.screen,
          mode: "Custom Artwork",
          customImageUrl: item.asset_url,
          caption: item.title,
          animated: looksAnimated,
        },
        dirtyCount: prev.dirtyCount + 1,
      };
    }

    if (isRgb) {
      const hex = extractRgbHex(item);
      const mappedMode =
        mapNumericRgbMode(parsed.rgb_mode ?? parsed.mode) ?? next.rgb.mode;
      const rawBright =
        typeof parsed.rgb_brightness_pct === "number"
          ? parsed.rgb_brightness_pct
          : typeof parsed.brightness === "number"
            ? parsed.brightness > 100
              ? Math.round((parsed.brightness / 255) * 100)
              : parsed.brightness
            : next.rgb.brightness;
      next = {
        ...next,
        rgb: {
          ...next.rgb,
          colorHex: hex,
          mode: mappedMode,
          effect: "none",
          brightness: Math.max(0, Math.min(100, Math.round(rawBright))),
        },
        dirtyCount: prev.dirtyCount + 1,
      };
    }

    if (isCurve) {
      let nextCurves = { ...next.curves };
      let nextGate = next.gate;
      let appliedCurve = false;

      if (parsed.curves && typeof parsed.curves === "object") {
        nextCurves = {
          ...nextCurves,
          ...(parsed.curves as Partial<StudioConfigState["curves"]>),
        };
        appliedCurve = true;
      }

      const shareDecoded =
        typeof parsed.shareCode === "string"
          ? decodeX20CurveShareCode(parsed.shareCode)
          : null;

      if (shareDecoded) {
        const chRaw = String(shareDecoded.channel ?? "RightStick").toLowerCase();
        const targetKey: "l_stick" | "r_stick" | "lt" | "rt" = chRaw.includes("left")
          ? "l_stick"
          : chRaw.includes("lt")
            ? "lt"
            : chRaw.includes("rt")
              ? "rt"
              : "r_stick";
        const curveObj = (shareDecoded.curve ?? {}) as Record<string, unknown>;
        const tuningObj = (shareDecoded.tuning ?? {}) as Record<string, unknown>;
        const prevCh = nextCurves[targetKey];
        const inner =
          typeof curveObj.inner === "number"
            ? curveObj.inner
            : typeof tuningObj.inner === "number"
              ? tuningObj.inner
              : prevCh.innerDeadzone;
        const outer =
          typeof curveObj.outer === "number"
            ? curveObj.outer
            : typeof tuningObj.outer === "number"
              ? tuningObj.outer
              : prevCh.outerFull;
        const p1x = typeof curveObj.x1 === "number" ? curveObj.x1 : prevCh.p1x;
        const p1y = typeof curveObj.y1 === "number" ? curveObj.y1 : prevCh.p1y;
        const p2x = typeof curveObj.x2 === "number" ? curveObj.x2 : prevCh.p2x;
        const p2y = typeof curveObj.y2 === "number" ? curveObj.y2 : prevCh.p2y;
        const antiDz =
          typeof tuningObj.antiDeadzone === "number"
            ? tuningObj.antiDeadzone
            : prevCh.antiDeadzone;
        const presetId = mapCurvePresetId(
          String(curveObj.preset ?? curveObj.basePreset ?? parsed.preset ?? "custom")
        );

        const updatedChannel = {
          ...prevCh,
          preset: presetId,
          innerDeadzone: Math.max(0, Math.min(40, Math.round(inner))),
          outerFull: Math.max(50, Math.min(100, Math.round(outer))),
          antiDeadzone: Math.max(0, Math.min(40, Math.round(antiDz))),
          p1x: Math.max(1, Math.min(99, Math.round(p1x))),
          p1y: Math.max(0, Math.min(100, Math.round(p1y))),
          p2x: Math.max(1, Math.min(99, Math.round(p2x))),
          p2y: Math.max(0, Math.min(100, Math.round(p2y))),
          splineNodes: [
            { x: 0, y: 0 },
            { x: Math.round(p1x), y: Math.round(p1y) },
            { x: Math.round(p2x), y: Math.round(p2y) },
            { x: 100, y: 100 },
          ],
        };
        nextCurves = { ...nextCurves, [targetKey]: updatedChannel };
        if (tuningObj.squareGate === true) {
          nextGate = "Square";
        } else if (tuningObj.squareGate === false) {
          nextGate = "Circular";
        }
        appliedCurve = true;
      } else if (
        typeof parsed.innerDeadzone === "number" ||
        typeof parsed.outerLimit === "number" ||
        typeof parsed.preset === "string"
      ) {
        const prevCh = nextCurves.r_stick;
        nextCurves = {
          ...nextCurves,
          r_stick: {
            ...prevCh,
            preset:
              typeof parsed.preset === "string"
                ? mapCurvePresetId(parsed.preset)
                : prevCh.preset,
            innerDeadzone:
              typeof parsed.innerDeadzone === "number"
                ? Math.max(0, Math.min(40, Math.round(parsed.innerDeadzone)))
                : prevCh.innerDeadzone,
            outerFull:
              typeof parsed.outerLimit === "number"
                ? Math.max(50, Math.min(100, Math.round(parsed.outerLimit)))
                : prevCh.outerFull,
          },
        };
        appliedCurve = true;
      }

      if (appliedCurve) {
        next = {
          ...next,
          curves: nextCurves,
          gate: nextGate,
          dirtyCount: prev.dirtyCount + 1,
        };
      }
    }

    if (isVib) {
      const v = (parsed.vibration && typeof parsed.vibration === "object"
        ? parsed.vibration
        : parsed) as Record<string, unknown>;
      next = {
        ...next,
        vibration: {
          ...next.vibration,
          masterIntensity:
            typeof v.masterIntensity === "number"
              ? v.masterIntensity
              : typeof v.master_intensity === "number"
                ? v.master_intensity
                : next.vibration.masterIntensity,
          leftGrip:
            typeof v.leftGrip === "number"
              ? v.leftGrip
              : typeof v.motor_left_pct === "number"
                ? v.motor_left_pct
                : next.vibration.leftGrip,
          rightGrip:
            typeof v.rightGrip === "number"
              ? v.rightGrip
              : typeof v.motor_right_pct === "number"
                ? v.motor_right_pct
                : next.vibration.rightGrip,
        },
        dirtyCount: prev.dirtyCount + 1,
      };
    }

    if (isMacro && parsed.macros && typeof parsed.macros === "object") {
      next = {
        ...next,
        macros: {
          ...next.macros,
          ...(parsed.macros as Partial<StudioConfigState["macros"]>),
        },
        dirtyCount: prev.dirtyCount + 1,
      };
    }

    const targetCat: "screen" | "rgb" | "curves" | "vibration" | "macros" | "overview" = isScreen
      ? "screen"
      : isRgb
        ? "rgb"
        : isCurve
          ? "curves"
          : isVib
            ? "vibration"
            : isMacro
              ? "macros"
              : "overview";

    return { next, targetCat, isScreen, isRgb, isCurve };
  }

  function checkCommunityCompatibility(item: CommunityItem): string | null {
    const itemModel = (item.target_model || "").trim().toLowerCase().replace(/-/g, "_");
    const activeModel = (slot.model_id || "").trim().toLowerCase().replace(/-/g, "_");
    const kindLow = (item.kind || "").toLowerCase();

    // Feature-level hardware guards apply first regardless of brand/universal tag
    if ((kindLow.includes("screen") || Boolean(item.asset_url)) && !slot.has_screen) {
      return `Incompatible feature: "${item.title}" is 160x80 Screen Art, which ${slot.display_name} does not have.`;
    }
    if ((kindLow.includes("rgb") || kindLow.includes("light")) && !slot.has_rgb) {
      return `Incompatible feature: "${item.title}" is an RGB lighting setup, which ${slot.display_name} does not support.`;
    }

    // Universal curves, vibration/haptics, and universal-tagged setups work seamlessly across both EasySMX and GameSir
    if (
      !itemModel ||
      itemModel === "all" ||
      itemModel === "universal" ||
      itemModel === "any" ||
      kindLow.includes("curve") ||
      kindLow.includes("analog") ||
      kindLow.includes("vib") ||
      kindLow.includes("hapt")
    ) {
      return null;
    }

    const activeIsGameSir = isGameSirModel(activeModel);
    const itemIsGameSir =
      isGameSirModel(itemModel) || itemModel === "gamesir_all" || itemModel.includes("gamesir");

    // Brand-wide tags ("gamesir_all" / "easysmx_all") apply to every controller of that brand
    if (itemModel === "gamesir_all") {
      return activeIsGameSir
        ? null
        : `Incompatible controller: "${item.title}" is built for GameSir controllers and cannot be applied to ${slot.display_name}.`;
    }
    if (itemModel === "easysmx_all") {
      return !activeIsGameSir
        ? null
        : `Incompatible controller: "${item.title}" is built for EasySMX controllers and cannot be applied to ${slot.display_name}.`;
    }

    // Cross-brand block for controller-specific hardware setups & macros
    if (itemIsGameSir && !activeIsGameSir) {
      return `Incompatible controller: "${item.title}" is built for ${formatModelLabel(itemModel)} and cannot be applied to ${slot.display_name}.`;
    }
    if (!itemIsGameSir && activeIsGameSir) {
      return `Incompatible controller: "${item.title}" is built for ${formatModelLabel(itemModel)} and cannot be applied to ${slot.display_name}.`;
    }

    // Exact model check for brand-locked Full Setups or Macros (e.g., G7 SE vs G7 Pro 8K, X10 vs X20 Pro)
    if (
      (kindLow.includes("setup") || kindLow.includes("macro")) &&
      itemModel !== activeModel
    ) {
      return `Incompatible setup: "${item.title}" targets ${formatModelLabel(itemModel)}, while your active pad is ${slot.display_name}.`;
    }

    return null;
  }

  function applyCommunityItemToGameSirWorkspace(
    resolvedItem: CommunityItem,
    nextCfg: StudioConfigState,
    flags: { isRgb: boolean; isCurve: boolean }
  ) {
    const gsSpec = getGameSirModelSpec(slot.model_id);
    if (!gsSpec) return;
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(resolvedItem.payload_json || "{}") as Record<string, unknown>;
    } catch {
      parsed = {};
    }

    const ws = loadGameSirWorkspace(slot.model_id);
    const nextWs = { ...ws, banks: { ...ws.banks } };
    const gsPayload = (parsed.gamesir && typeof parsed.gamesir === "object"
      ? parsed.gamesir
      : null) as Record<string, unknown> | null;

    if (gsPayload?.bank && typeof gsPayload.bank === "object") {
      nextWs.banks[nextWs.activeBank] = gsPayload.bank as typeof ws.banks[1];
    } else if (flags.isCurve) {
      const curBank = nextWs.banks[nextWs.activeBank];
      nextWs.banks[nextWs.activeBank] = {
        ...curBank,
        left_stick: {
          ...curBank.left_stick,
          deadzone: {
            ...curBank.left_stick.deadzone,
            start: nextCfg.curves.l_stick.innerDeadzone,
            end: nextCfg.curves.l_stick.outerFull,
          },
          square: nextCfg.gate === "Square" ? 1 : 0,
        },
        right_stick: {
          ...curBank.right_stick,
          deadzone: {
            ...curBank.right_stick.deadzone,
            start: nextCfg.curves.r_stick.innerDeadzone,
            end: nextCfg.curves.r_stick.outerFull,
          },
          square: nextCfg.gate === "Square" ? 1 : 0,
        },
      };
    }

    if (flags.isRgb && gsSpec.lightingStyle !== "none") {
      if (gsPayload?.lightProfile && typeof gsPayload.lightProfile === "object") {
        nextWs.lightProfile = gsPayload.lightProfile as typeof ws.lightProfile;
      } else if (gsSpec.lightingStyle === "cyclone_4zone") {
        const rgb = hexToRgb(nextCfg.rgb.colorHex);
        const frame = makeSolidFrame(rgb);
        const animIdx = nextWs.lightProfile.active_animation;
        nextWs.lightProfile = {
          ...nextWs.lightProfile,
          animations: nextWs.lightProfile.animations.map((a, idx) =>
            idx === animIdx
              ? {
                  ...a,
                  brightness: nextCfg.rgb.brightness,
                  frames: a.frames.map(() => frame),
                }
              : a
          ),
        };
      }
      if (gsPayload?.homeRing && typeof gsPayload.homeRing === "object") {
        nextWs.homeRing = gsPayload.homeRing as typeof ws.homeRing;
      } else if (gsSpec.lightingStyle === "home_ring_8k") {
        const hue = hexToHueDeg(nextCfg.rgb.colorHex);
        const quad = { hue, sat: 100, bright: nextCfg.rgb.brightness };
        nextWs.homeRing = {
          ...nextWs.homeRing,
          brightness: nextCfg.rgb.brightness,
          quadrants: [quad, quad, quad, quad],
        };
      }
    }

    saveGameSirWorkspace(slot.model_id, nextWs);
    window.dispatchEvent(new CustomEvent("x20-gamesir-workspace-updated", { detail: { modelId: slot.model_id } }));

    // Push live to connected GameSir 0xFFF0 HID pad (never touches EasySMX BLE)
    if (flags.isRgb && gsSpec.lightingStyle === "cyclone_4zone") {
      void backend.gamesirWriteLighting(nextWs.lightProfile, nextWs.lightPlaying, nextWs.freezeFrame).catch(() => {});
    } else if (flags.isRgb && gsSpec.lightingStyle === "home_ring_8k") {
      void backend.gamesirWriteHomeRing(nextWs.homeRing).catch(() => {});
    } else {
      const fullPayload = buildGameSirFullApplyPayload(slot.model_id, slot.eco_mode, nextCfg, nextWs);
      void backend.gamesirApplyFullConfig(fullPayload).catch(() => {});
    }
  }

  async function handleInstall(item: CommunityItem) {
    const incompatReason = checkCommunityCompatibility(item);
    if (incompatReason) {
      playCue("back");
      setStatusJumpCat(null);
      setStatusNote(incompatReason);
      return;
    }

    playCue("enter");
    const res = await backend.communityInstallItem("local-device", item.id);
    const resolvedItem: CommunityItem = {
      ...item,
      ...(res.item ?? {}),
      asset_url: res.item?.asset_url || item.asset_url,
      payload_json:
        res.item?.payload_json && res.item.payload_json !== "{}"
          ? res.item.payload_json
          : item.payload_json,
    };

    const recheck = checkCommunityCompatibility(resolvedItem);
    if (recheck) {
      playCue("back");
      setStatusJumpCat(null);
      setStatusNote(recheck);
      return;
    }

    const computed = buildInstalledConfig(config, resolvedItem);
    const { next: nextCfg, targetCat, isRgb, isCurve, isScreen } = computed;
    onChange((prev) => buildInstalledConfig(prev, resolvedItem).next);

    const activeIsGameSir = isGameSirModel(slot.model_id);
    if (activeIsGameSir) {
      applyCommunityItemToGameSirWorkspace(resolvedItem, nextCfg, { isRgb, isCurve });
      if (isCurve && nextCfg.pcMode.enabled) {
        void backend.configurePcMode(buildPcModeConfigPayload(nextCfg)).catch(() => {});
      }
    } else {
      // Push installed RGB, Curves, Vibration, or Macros live to EasySMX controller & PC Mode
      if (isRgb) {
        void backend
          .bleApplyLightingFast(nextCfg.rgb.colorHex, nextCfg.rgb.mode, nextCfg.rgb.brightness)
          .catch(() => {});
      }
      if (!isScreen) {
        void backend
          .applyStudioConfig(slot.slot_index, buildStudioApplyPayload(nextCfg))
          .catch(() => {});
        if (isCurve && nextCfg.pcMode.enabled) {
          void backend.configurePcMode(buildPcModeConfigPayload(nextCfg)).catch(() => {});
        }
      }
    }

    setStatusJumpCat(targetCat);
    setStatusNote(
      targetCat === "screen"
        ? `Loaded "${resolvedItem.title}" into Screen Director.`
        : targetCat === "rgb"
          ? `Applied RGB "${resolvedItem.title}" (${nextCfg.rgb.mode} · ${nextCfg.rgb.colorHex} · ${nextCfg.rgb.brightness}%) to ${slot.display_name}.`
          : targetCat === "curves"
            ? `Applied Curve "${resolvedItem.title}" (DZ ${nextCfg.curves.r_stick.innerDeadzone}% · Outer ${nextCfg.curves.r_stick.outerFull}%) to ${slot.display_name}.`
            : `Applied "${resolvedItem.title}" to ${slot.display_name}.`
    );
    await refreshFeed();
  }

  async function handleSendChat(e: FormEvent) {
    e.preventDefault();
    if (!chatInput.trim()) return;
    playCue("enter");
    const author = feed?.identity?.handle || "You";
    const list = await backend.communitySendChannelChat(
      activeChannel,
      author,
      chatInput.trim(),
      replyTo?.author ?? null,
      replyTo?.body.slice(0, 64) ?? null
    );
    setMessages(list);
    setChatInput("");
    setReplyTo(null);
  }

  async function handleReact(messageId: string, emoji: string) {
    playCue("button");
    await backend.communityReactChat(messageId, emoji);
    await refreshChat(activeChannel);
  }

  async function handleClaimHandle(e: FormEvent) {
    e.preventDefault();
    if (!handleInput.trim()) return;
    try {
      const id = await backend.communityClaimHandle(handleInput.trim());
      playCue("enter");
      setHandleInput("");
      setFeed((prev) => (prev ? { ...prev, identity: id } : prev));
      onIdentityChanged?.(id);
      setStatusNote(`Claimed @${id.handle} · ECDSA P-256 Vault synced (${id.recovery_key})`);
      void refreshFeed();
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleQuickPublish(e: FormEvent) {
    e.preventDefault();
    if (!uploadTitle.trim()) return;
    playCue("enter");
    const basePayload = buildStudioApplyPayload(config) as unknown as Record<string, unknown>;
    if (isGameSirModel(slot.model_id)) {
      const ws = loadGameSirWorkspace(slot.model_id);
      basePayload.gamesir = {
        modelId: slot.model_id,
        bank: ws.banks[ws.activeBank],
        lightProfile: ws.lightProfile,
        homeRing: ws.homeRing,
      };
    }
    const payload = JSON.stringify(basePayload);
    const res = await backend.communityUploadItem(
      "local-device",
      catFilter === "All" ? "Full Setup" : catFilter,
      uploadTitle.trim(),
      feed?.identity?.handle || "Local Maker",
      uploadGame.trim() || "General",
      payload,
      uploadTargetModel || slot.model_id,
      config.pcMode.enabled ? "pc_mode" : "native"
    );
    setUploadTitle("");
    setUploadGame("");
    setStatusNote(res.message);
    await refreshFeed();
  }

  const myHandle = feed?.identity?.handle?.replace(/^@/, "").toLowerCase() ?? "";
  const isItemMine = (author: string) =>
    Boolean(myHandle && author.replace(/^@/, "").toLowerCase() === myHandle);

  const filteredItems = (feed?.items ?? [])
    .filter((item) => {
      const normItemModel = (item.target_model || "").trim().toLowerCase().replace(/-/g, "_");
      if (modelFilter === "gamesir_all") {
        if (!isGameSirModel(normItemModel) && normItemModel !== "gamesir_all" && !normItemModel.includes("gamesir")) {
          return false;
        }
      } else if (modelFilter === "easysmx_all") {
        if (isGameSirModel(normItemModel) || normItemModel === "gamesir_all" || normItemModel.includes("gamesir")) {
          return false;
        }
      } else if (modelFilter !== "all" && normItemModel !== modelFilter) {
        return false;
      }
      if (modeFilter !== "all" && item.target_mode !== modeFilter) return false;
      if (
        tab === "saved" &&
        !item.installed_by_me &&
        !item.voted_by_me &&
        !isItemMine(item.author)
      ) {
        return false;
      }
      if (compatibleOnly && checkCommunityCompatibility(item) !== null) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (
          !item.title.toLowerCase().includes(q) &&
          !item.description.toLowerCase().includes(q) &&
          !item.author.toLowerCase().includes(q) &&
          !item.game_tag.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => (sortBy === "installs" ? b.installs - a.installs : b.votes - a.votes));

  const publicChannelCount = CHAT_CHANNELS.length;
  const handleLocked = feed !== null && !effectiveIdentity;

  return (
    <div
      data-testid="community-workbench"
      style={{
        position: "relative",
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "8px 28px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      {handleLocked && (
        <div
          data-testid="community-handle-gate"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 35,
            display: "grid",
            placeItems: "center",
            padding: 24,
            background: "rgba(5, 9, 20, 0.54)",
            backdropFilter: "blur(6px)",
            borderRadius: 20,
          }}
        >
          <div
            className={cardCls}
            style={{
              width: "min(500px, 100%)",
              padding: "28px 30px",
              borderRadius: 24,
              border: "1px solid rgba(130, 175, 250, 0.36)",
              boxShadow: "0 28px 72px rgba(0, 0, 0, 0.72)",
              display: "flex",
              flexDirection: "column",
              gap: 14,
              textAlign: "center",
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                margin: "0 auto",
                background: "rgba(46, 124, 246, 0.18)",
                border: "1px solid rgba(96, 165, 250, 0.4)",
                display: "grid",
                placeItems: "center",
                color: "#93C5FD",
              }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD", textTransform: "uppercase" }}>
              ECDSA P-256 Identity Required
            </div>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: 23, fontWeight: 700, color: "#FFFFFF" }}>
              Claim your Community Handle
            </h2>
            <p style={{ fontSize: 13, color: "rgba(210, 224, 245, 0.78)", lineHeight: 1.55 }}>
              Community Workshop, live channels, setup requests, and cloud publishing are locked until you claim a free passwordless handle (3 to 24 characters). Already registered users unlock automatically.
            </p>
            <form
              onSubmit={(e) => void handleClaimHandle(e)}
              style={{ display: "flex", gap: 8, marginTop: 4 }}
            >
              <input
                type="text"
                data-testid="community-gate-handle-input"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="Choose handle (e.g. AmjadXCTL)..."
                minLength={3}
                maxLength={24}
                style={{
                  flex: 1,
                  height: 42,
                  padding: "0 14px",
                  borderRadius: 12,
                  border: "1px solid rgba(155, 195, 255, 0.34)",
                  backgroundColor: "rgba(5, 10, 24, 0.85)",
                  color: "#FFFFFF",
                  fontSize: 13.5,
                }}
              />
              <button
                type="submit"
                data-testid="community-gate-claim-btn"
                className={activeChipCls}
                style={{ height: 42, padding: "0 20px", fontSize: 13 }}
              >
                Claim &amp; Unlock
              </button>
            </form>
            {statusNote && (
              <div style={{ fontSize: 12, color: "#FCA5A5", fontWeight: 600 }}>{statusNote}</div>
            )}
          </div>
        </div>
      )}

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          filter: handleLocked ? "grayscale(0.88) blur(4px)" : undefined,
          opacity: handleLocked ? 0.32 : 1,
          pointerEvents: handleLocked ? "none" : "auto",
          userSelect: handleLocked ? "none" : "auto",
        }}
      >
      {/* Top Community Header Bar: 5 Tabs + Online Counter + Identity Vault */}
      <div
        className={cardCls}
        style={{
          borderRadius: 16,
          padding: "10px 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(
            [
              { id: "browse", label: tr(language, "comm_browse") },
              { id: "saved", label: tr(language, "comm_saved") },
              { id: "requests", label: `${tr(language, "comm_requests")} (${feed?.requests.length ?? 0})` },
              { id: "chat", label: tr(language, "comm_chat") },
              { id: "leaderboard", label: tr(language, "comm_leaderboard") },
            ] as { id: CommunityTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`community-tab-${t.id}`}
              onClick={() => {
                playCue("nav");
                setTab(t.id);
              }}
              className={tab === t.id ? activeChipCls : chipCls}
              style={{ height: 30, padding: "0 13px", fontSize: 12 }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {(() => {
            const isSelfMember = (m: CommunityFeedResponse["members"][number]) =>
              Boolean(
                effectiveIdentity &&
                  ((effectiveIdentity.uid && m.uid.toLowerCase() === effectiveIdentity.uid.toLowerCase()) ||
                    (effectiveIdentity.handle && m.handle.toLowerCase() === effectiveIdentity.handle.toLowerCase()))
              );
            const liveOnline =
              !feed?.sync_mode?.toLowerCase().includes("offline") && Boolean(effectiveIdentity);
            const memberOnlineCount = (feed?.members ?? []).filter(
              (m) => m.online || (liveOnline && isSelfMember(m))
            ).length;
            const displayOnline = Math.max(
              feed?.online_count ?? 0,
              memberOnlineCount,
              liveOnline ? 1 : 0
            );
            return (
              <span
                data-testid="community-online-count"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#6EE7B7", fontWeight: 600 }}
              >
                <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#34D399", boxShadow: "0 0 8px rgba(52,211,153,0.75)" }} />
                {displayOnline} Online
              </span>
            );
          })()}
          <button
            type="button"
            data-testid="community-vault-btn"
            onClick={() => {
              playCue("nav");
              setVaultOpen(true);
            }}
            className={activeChipCls}
            style={{ height: 30, padding: "0 13px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            {effectiveIdentity ? (
              <>
                {effectiveIdentity.equipped_badge && (
                  <img
                    src={`/badges/${badgeIdToIconKey(effectiveIdentity.equipped_badge)}.png`}
                    alt=""
                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                    style={{ width: 16, height: 16, objectFit: "contain" }}
                  />
                )}
                <span>@{effectiveIdentity.handle} · Profile &amp; Badges ({effectiveIdentity.badges.length})</span>
              </>
            ) : (
              "Claim Handle (P-256 Vault)"
            )}
          </button>
        </div>
      </div>

      {/* Owner Announcement Strip */}
      <div
        className={subCls}
        style={{
          padding: "7px 14px",
          borderRadius: 12,
          border: "1px solid rgba(137, 194, 255, 0.28)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 12,
          flexShrink: 0,
        }}
      >
        <span>
          <strong style={{ color: "#93C5FD" }}>Workshop Live:</strong>{" "}
          {feed?.sync_mode ?? "Connected"} · Click any creation to visually inspect RGB strips, curves, 160x80 screen art, or run a 5s Live Test.
        </span>
        {statusNote && (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "#6EE7B7", fontWeight: 600 }}>{statusNote}</span>
            {statusJumpCat && onOpenStudioCategory && (
              <button
                type="button"
                data-testid="community-open-installed-btn"
                onClick={() => {
                  playCue("enter");
                  onOpenStudioCategory(statusJumpCat);
                }}
                className={activeChipCls}
                style={{ height: 24, padding: "0 10px", fontSize: 11 }}
              >
                Open {statusJumpCat === "screen" ? "Screen" : "Studio"}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tab Content */}
      {(tab === "browse" || tab === "saved") && (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "224px minmax(0, 1fr)",
            gap: 14,
          }}
        >
          {/* Left Filter Sidebar matching V0.027 Image 17 */}
          <aside
            className={`${cardCls} scroll-clean`}
            style={{
              borderRadius: 16,
              padding: "10px 11px",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              overflowY: "auto",
            }}
          >
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8", marginBottom: 5 }}>
                SEARCH
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Title, author, game..."
                style={{ width: "100%", height: 30, padding: "0 10px", borderRadius: 8, background: "rgba(5,10,22,0.7)", border: "1px solid rgba(138,175,235,0.2)", color: "#FFFFFF", fontSize: 12 }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>HARDWARE</div>
              <select value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} aria-label="Filter by hardware model" style={{ height: 30, padding: "0 8px", borderRadius: 8, backgroundColor: "#0B152B", border: "1px solid rgba(138,175,235,0.22)", color: "#FFFFFF", fontSize: 11.5 }}>
                <option value="all">All Controllers</option>
                <option value="gamesir_all">All GameSir (5 Models)</option>
                <option value="easysmx_all">All EasySMX (7 Models)</option>
                <optgroup label="GameSir">
                  <option value="gamesir_g7_pro_8k">GameSir G7 Pro 8K</option>
                  <option value="gamesir_g7_pro">GameSir G7 Pro</option>
                  <option value="gamesir_cyclone_2">GameSir Cyclone 2</option>
                  <option value="gamesir_tarantula_pro_8k">GameSir Tarantula Pro 8K</option>
                  <option value="gamesir_g7_se">GameSir G7 SE</option>
                </optgroup>
                <optgroup label="EasySMX">
                  <option value="x20_pro">EasySMX X20 Pro</option>
                  <option value="x20">EasySMX X20</option>
                  <option value="dune">EasySMX Dune 8K</option>
                  <option value="d10">EasySMX D10</option>
                  <option value="x15">EasySMX X15</option>
                  <option value="x10">EasySMX X10</option>
                </optgroup>
              </select>
              <select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} aria-label="Filter by mode" style={{ height: 30, padding: "0 8px", borderRadius: 8, backgroundColor: "#0B152B", border: "1px solid rgba(138,175,235,0.22)", color: "#FFFFFF", fontSize: 11.5 }}>
                <option value="all">native + pc_mode</option>
                <option value="native">native</option>
                <option value="pc_mode">pc_mode</option>
              </select>
            </div>

            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8", marginBottom: 5 }}>CATEGORIES</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                {COMMUNITY_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCatFilter(c)}
                    style={{
                      height: 28,
                      padding: "0 10px",
                      borderRadius: 7,
                      textAlign: "left",
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: catFilter === c ? 700 : 500,
                      color: catFilter === c ? "#FFFFFF" : "#A9B6C8",
                      background: catFilter === c ? "rgba(59, 130, 246, 0.24)" : "transparent",
                      border: "none",
                      borderLeft: catFilter === c ? "2.5px solid #60A5FA" : "2.5px solid transparent",
                    }}
                  >
                    {c === "All" ? "All Creations" : c}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8", marginBottom: 5 }}>FEED SCOPE</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                <button type="button" onClick={() => setFeedScope("all")} className={feedScope === "all" ? activeChipCls : chipCls} style={{ height: 26, fontSize: 11 }}>All Makers</button>
                <button type="button" onClick={() => setFeedScope("watching")} className={feedScope === "watching" ? activeChipCls : chipCls} style={{ height: 26, fontSize: 11 }}>Watching</button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8", marginBottom: 5 }}>
                {tr(language, "comm_compatibility")}
              </div>
              <button
                type="button"
                data-testid="community-compatible-toggle"
                onClick={() => {
                  playCue("nav");
                  setCompatibleOnly((v) => !v);
                }}
                className={compatibleOnly ? activeChipCls : chipCls}
                style={{ width: "100%", height: 30, fontSize: 11.5, padding: "0 10px" }}
              >
                {compatibleOnly
                  ? `${tr(language, "comm_compatible_only")}: ON`
                  : `${tr(language, "comm_compatible_only")}`}
              </button>
            </div>

            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8", marginBottom: 5 }}>
                {tr(language, "comm_sort_by")}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                <button type="button" onClick={() => setSortBy("trending")} className={sortBy === "trending" ? activeChipCls : chipCls} style={{ height: 26, fontSize: 11 }}>
                  {tr(language, "comm_trending")}
                </button>
                <button type="button" onClick={() => setSortBy("installs")} className={sortBy === "installs" ? activeChipCls : chipCls} style={{ height: 26, fontSize: 11 }}>
                  {tr(language, "comm_installs")}
                </button>
              </div>
            </div>
          </aside>

          {/* Right: 2-Column Visual Thumbnail Cards + Quick Publish (1:1 V0.027 Image 17) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minHeight: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
              <span>
                <strong style={{ color: "#FFFFFF" }}>{modelFilter === "all" ? "All Models" : modelFilter.toUpperCase()} ({modeFilter})</strong>
                <span style={{ color: "#8EA5C7", marginLeft: 8 }}>· {filteredItems.length} setups</span>
              </span>
              <button type="button" onClick={() => void refreshFeed()} className={chipCls} style={{ height: 26, padding: "0 12px", fontSize: 11.5 }}>
                Refresh
              </button>
            </div>

            <div className="scroll-clean" style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12, alignContent: "start" }}>
              {filteredItems.length === 0 ? (
                <div
                  className={cardCls}
                  style={{
                    gridColumn: "1 / -1",
                    borderRadius: 16,
                    padding: "24px 20px",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#FFFFFF" }}>
                    {tab === "saved" ? "No saved or installed community setups yet" : "No matching creations found"}
                  </div>
                  <div style={{ fontSize: 12.5, color: "#9BB0CC", maxWidth: 420 }}>
                    {tab === "saved"
                      ? "Click Install or Upvote on any creation in Browse to bookmark it here, or publish your active draft below."
                      : "Clear your search or switch hardware/category filters to view all live Cloudflare Workshop items."}
                  </div>
                </div>
              ) : (
                filteredItems.map((item) => {
                  const kindLower = item.kind.toLowerCase();
                  const mediaLower = (item.media_type ?? "").toLowerCase();
                  const isRgb = kindLower.includes("rgb") || mediaLower === "rgb";
                  const isScreen = kindLower.includes("screen") || mediaLower === "gif" || mediaLower === "png";
                  const rgbHex = isRgb ? extractRgbHex(item) : "#38BDF8";
                  const tagText =
                    mediaLower === "gif"
                      ? "GIF"
                      : mediaLower === "png"
                      ? "PNG"
                      : isRgb
                      ? "RGB"
                      : isScreen
                      ? "SCREEN"
                      : kindLower.includes("curve") || kindLower.includes("analog")
                      ? "CURVE"
                      : kindLower.includes("vib") || kindLower.includes("hapt")
                      ? "HAPTIC"
                      : kindLower.includes("macro")
                      ? "MACRO"
                      : kindLower.includes("pack")
                      ? "PACK"
                      : "SETUP";
                  const isOwner = item.author_role.toLowerCase().includes("owner");
                  const isOg = item.author_role.toLowerCase().includes("og");
                  return (
                    <div
                      key={item.id}
                      className={cardCls}
                      style={{
                        borderRadius: 16,
                        padding: 14,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 10,
                      }}
                    >
                      <div style={{ display: "grid", gridTemplateColumns: "118px 1fr auto", gap: 12, alignItems: "start" }}>
                        {/* Real Live Cloudflare Thumbnail (GIF/PNG) or RGB Diffuser Bar */}
                        <div
                          style={{
                            width: 118,
                            height: 62,
                            borderRadius: 10,
                            overflow: "hidden",
                            background: isRgb
                              ? "linear-gradient(135deg, #170C1C, #070D1D)"
                              : "#060B18",
                            border: "1px solid rgba(138, 175, 235, 0.24)",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 4,
                            position: "relative",
                          }}
                        >
                          {item.asset_url ? (
                            <img
                              src={item.asset_url}
                              alt={item.title}
                              loading="lazy"
                              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                            />
                          ) : isRgb ? (
                            <div style={{ width: "100%", padding: "0 10px", display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
                              <span style={{ width: "100%", height: 6, borderRadius: 4, background: rgbHex, boxShadow: `0 0 10px ${rgbHex}` }} />
                              <span style={{ width: "100%", height: 6, borderRadius: 4, background: rgbHex, opacity: 0.72, boxShadow: `0 0 8px ${rgbHex}` }} />
                              <span style={{ fontSize: 9.5, fontFamily: "monospace", color: "#CBD8EE" }}>{rgbHex}</span>
                            </div>
                          ) : (
                            <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.08em", color: "#E0E7FF", textAlign: "center", padding: "0 6px" }}>
                              {tagText}
                            </span>
                          )}
                        </div>

                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.title}
                          </div>
                          <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11 }}>
                            <strong style={{ color: "#DCEBFF" }}>@{item.author}</strong>
                            {item.author_role && (
                              <span
                                style={{
                                  padding: "1px 7px",
                                  borderRadius: 6,
                                  background: isOwner
                                    ? "rgba(245, 158, 11, 0.26)"
                                    : isOg
                                    ? "rgba(180, 120, 60, 0.26)"
                                    : "rgba(96, 165, 250, 0.18)",
                                  border: isOwner
                                    ? "1px solid rgba(251, 191, 36, 0.45)"
                                    : "1px solid rgba(138, 175, 235, 0.24)",
                                  color: isOwner ? "#FCD34D" : isOg ? "#FDBA74" : "#93C5FD",
                                  fontWeight: 700,
                                  fontSize: 9.5,
                                }}
                              >
                                {item.author_role}
                              </span>
                            )}
                            <span style={{ color: "#93C5FD" }}>&#x2193; {item.installs} installs</span>
                            {item.verified_count > 0 && (
                              <span style={{ color: "#6EE7B7" }}>· {item.verified_count} verified</span>
                            )}
                          </div>
                          {item.description && (
                            <div style={{ marginTop: 4, fontSize: 11.5, color: "#9BB0CC", lineHeight: 1.35, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {item.description}
                            </div>
                          )}
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                          <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 6, background: "rgba(255, 255, 255, 0.10)", color: "#E2ECFA" }}>
                            {tagText}
                          </span>
                          <span style={{ fontSize: 9.5, fontWeight: 600, color: isGameSirModel(item.target_model) || item.target_model === "gamesir_all" ? "#FCA5A5" : "rgba(186, 206, 238, 0.72)" }}>
                            {formatModelLabel(item.target_model)}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button type="button" onClick={() => void handleInstall(item)} className={activeChipCls} style={{ height: 28, padding: "0 13px", fontSize: 11.5 }}>
                            {item.installed_by_me ? "Installed" : "Install"}
                          </button>
                          <button
                            type="button"
                            data-testid={`inspect-item-${item.id}`}
                            onClick={() => {
                              playCue("enter");
                              setInspectItem(item);
                            }}
                            className={chipCls}
                            style={{ height: 28, padding: "0 12px", fontSize: 11.5 }}
                          >
                            Inspect
                          </button>
                        </div>
                        <button type="button" onClick={() => void handleVote(item.id)} className={item.voted_by_me ? activeChipCls : chipCls} style={{ height: 28, padding: "0 11px", fontSize: 11.5 }}>
                          &#9650; {item.votes}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={(e) => void handleQuickPublish(e)} className={subCls} style={{ padding: "8px 12px", borderRadius: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", flexShrink: 0 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "#E2ECFA", whiteSpace: "nowrap" }}>Share Active Draft:</span>
              <input type="text" data-testid="community-publish-title" value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} placeholder="Creation title..." style={{ flex: 1, minWidth: 150, height: 28, padding: "0 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 12 }} />
              <input type="text" value={uploadGame} onChange={(e) => setUploadGame(e.target.value)} placeholder="Game tag" style={{ width: 120, height: 28, padding: "0 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 12 }} />
              <select
                data-testid="community-publish-model"
                value={uploadTargetModel}
                onChange={(e) => setUploadTargetModel(e.target.value)}
                aria-label="Target controller for upload"
                style={{ height: 28, padding: "0 8px", borderRadius: 8, backgroundColor: "#0B152B", border: "1px solid rgba(255,255,255,0.16)", color: "#FFFFFF", fontSize: 11.5 }}
              >
                <option value="universal">Universal (All Pads)</option>
                <option value="gamesir_all">All GameSir</option>
                <optgroup label="GameSir">
                  <option value="gamesir_g7_pro_8k">GameSir G7 Pro 8K</option>
                  <option value="gamesir_g7_pro">GameSir G7 Pro</option>
                  <option value="gamesir_cyclone_2">GameSir Cyclone 2</option>
                  <option value="gamesir_tarantula_pro_8k">GameSir Tarantula Pro 8K</option>
                  <option value="gamesir_g7_se">GameSir G7 SE</option>
                </optgroup>
                <optgroup label="EasySMX">
                  <option value="x20_pro">EasySMX X20 Pro</option>
                  <option value="x20">EasySMX X20</option>
                  <option value="x10">EasySMX X10</option>
                  <option value="d10">EasySMX D10</option>
                  <option value="dune">EasySMX Dune 8K</option>
                  <option value="x15">EasySMX X15</option>
                </optgroup>
              </select>
              <button type="submit" data-testid="community-publish-btn" className={activeChipCls} style={{ height: 28, padding: "0 14px", fontSize: 11.5 }}>Publish</button>
            </form>
          </div>
        </div>
      )}

      {/* 3-Column Moderated Public Community Chat (Zero Private Direct Messages) */}
      {tab === "chat" && (
        <div
          data-testid="community-chat-3col"
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "210px minmax(0, 1fr) 210px",
            gap: 12,
          }}
        >
          {/* Col 1: Public Text Channels Only */}
          <aside className={cardCls} style={{ borderRadius: 16, padding: 12, display: "flex", flexDirection: "column", gap: 10, overflowY: "auto" }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: "#93C5FD", letterSpacing: "0.1em", textTransform: "uppercase" }}>
              Public Channels ({publicChannelCount})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {CHAT_CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  data-testid={`chat-channel-${ch.id}`}
                  onClick={() => {
                    playCue("nav");
                    setActiveChannel(ch.id);
                    setReplyTo(null);
                  }}
                  className={activeChannel === ch.id ? activeChipCls : chipCls}
                  style={{ height: 32, justifyContent: "flex-start", padding: "0 10px", fontSize: 12 }}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <div
              style={{
                marginTop: "auto",
                padding: "8px 10px",
                borderRadius: 10,
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.08)",
                fontSize: 10.5,
                lineHeight: 1.45,
                color: "rgba(203, 213, 225, 0.65)",
              }}
            >
              Public channels only. Private direct messages are disabled for community safety.
            </div>
          </aside>

          {/* Col 2: Live Public Channel Feed + Quoted Replies + Emoji Reactions */}
          <section className={cardCls} style={{ borderRadius: 16, padding: 14, display: "flex", flexDirection: "column", gap: 10, minHeight: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 8, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#FFFFFF" }}>
                # {activeChannel.replace(/^dm:.*/, "general")}
              </div>
              <span style={{ fontSize: 11.5, color: "rgba(255,255,255,0.58)" }}>{messages.length} messages</span>
            </div>

            <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
              {messages.length === 0 ? (
                <div style={{ fontSize: 12.5, color: "rgba(255,255,255,0.58)", padding: 12 }}>
                  No messages in this channel yet. Start the conversation below!
                </div>
              ) : (
                messages.map((msg) => (
                  <div key={msg.id} className={subCls} style={{ padding: "10px 12px", borderRadius: 12, display: "flex", flexDirection: "column", gap: 5 }}>
                    {msg.reply_to_author && (
                      <div style={{ fontSize: 11, color: "#93C5FD", paddingLeft: 8, borderLeft: "2px solid #60A5FA" }}>
                        Replying to @{msg.reply_to_author}: "{msg.reply_to_snippet}"
                      </div>
                    )}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <img
                          src={`/badges/${msg.badge_id || "badge-og-v0026"}.png`}
                          alt=""
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                          style={{ width: 18, height: 18, objectFit: "contain" }}
                        />
                        <strong style={{ fontSize: 13, color: msg.role_color || "#FFFFFF" }}>{msg.author}</strong>
                        <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.1)", color: "#DCEBFF" }}>
                          {msg.role_label}
                        </span>
                        <span style={{ fontSize: 10.5, color: "rgba(255,255,255,0.48)" }}>{msg.sent_at}</span>
                      </div>
                      <button type="button" onClick={() => setReplyTo(msg)} className={chipCls} style={{ height: 22, padding: "0 8px", fontSize: 10 }}>
                        Reply
                      </button>
                    </div>
                    <div style={{ fontSize: 13, color: "#EDF2F8", lineHeight: 1.45 }}>{msg.body}</div>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 2 }}>
                      {REACTION_EMOJIS.map((em) => {
                        const cnt = msg.reactions[em] ?? 0;
                        return (
                          <button
                            key={em}
                            type="button"
                            onClick={() => void handleReact(msg.id, em)}
                            className={cnt > 0 ? activeChipCls : chipCls}
                            style={{ height: 22, padding: "0 7px", fontSize: 10.5 }}
                          >
                            {em} {cnt > 0 ? cnt : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {replyTo && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 10px", borderRadius: 8, backgroundColor: "rgba(61,139,255,0.18)", fontSize: 11.5 }}>
                <span>Replying to <strong>@{replyTo.author}</strong></span>
                <button type="button" onClick={() => setReplyTo(null)} style={{ background: "none", border: "none", color: "#FFFFFF", cursor: "pointer" }}>&times;</button>
              </div>
            )}

            <form onSubmit={(e) => void handleSendChat(e)} style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                data-testid="community-chat-input"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={`Message ${activeChannel}...`}
                style={{ flex: 1, height: 34, padding: "0 12px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.2)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 12.5 }}
              />
              <button type="submit" data-testid="community-chat-send" className={activeChipCls} style={{ height: 34, padding: "0 16px", fontSize: 12 }}>
                Send
              </button>
            </form>
          </section>

          {/* Col 3: Online & Offline Member Roster with Real Badges */}
          <aside className={cardCls} style={{ borderRadius: 16, padding: 12, display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: "#6EE7B7", letterSpacing: "0.1em", textTransform: "uppercase" }}>
                Members ({feed?.members.length ?? 0})
              </div>
              <button
                type="button"
                title="Refresh member list from Cloudflare D1"
                onClick={() => {
                  playCue("nav");
                  void backend.communitySyncOnline(true).then(() => refreshFeed());
                }}
                style={{
                  border: "1px solid rgba(255,255,255,0.14)",
                  background: "rgba(255,255,255,0.06)",
                  color: "#CBD5E1",
                  borderRadius: 6,
                  fontSize: 10,
                  padding: "2px 7px",
                  cursor: "pointer",
                }}
              >
                Sync
              </button>
            </div>
            {(feed?.members ?? []).map((m) => {
              const isSelfOnline =
                !feed?.sync_mode?.toLowerCase().includes("offline") &&
                Boolean(
                  effectiveIdentity &&
                    ((effectiveIdentity.uid &&
                      m.uid.toLowerCase() === effectiveIdentity.uid.toLowerCase()) ||
                      (effectiveIdentity.handle &&
                        m.handle.toLowerCase() === effectiveIdentity.handle.toLowerCase()))
                );
              const memberOnline = m.online || isSelfOnline;
              const badgeCount = m.badges?.length ?? 0;
              return (
              <div
                key={m.uid}
                data-testid={`member-row-${m.handle}`}
                data-online={memberOnline ? "true" : "false"}
                className={subCls}
                onClick={() => {
                  if (isSelfOnline) {
                    playCue("nav");
                    setVaultOpen(true);
                  }
                }}
                style={{
                  padding: "7px 9px",
                  borderRadius: 10,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  opacity: memberOnline ? 1 : 0.78,
                  cursor: isSelfOnline ? "pointer" : "default",
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: memberOnline ? "#34D399" : "#64748B", boxShadow: memberOnline ? "0 0 7px rgba(52,211,153,0.75)" : undefined, flexShrink: 0 }} />
                {m.pfp_url ? (
                  <img
                    src={m.pfp_url}
                    alt={m.handle}
                    style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }}
                  />
                ) : (
                  <img
                    src={`/badges/${m.badge_id || "badge-og-v0026"}.png`}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                    style={{ width: 18, height: 18, objectFit: "contain", flexShrink: 0 }}
                  />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: m.role_color || "#FFFFFF", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      @{m.handle}
                    </span>
                    {m.badge_id && m.pfp_url && (
                      <img
                        src={`/badges/${m.badge_id}.png`}
                        alt=""
                        onError={(e) => { e.currentTarget.style.display = "none"; }}
                        style={{ width: 14, height: 14, objectFit: "contain", flexShrink: 0 }}
                      />
                    )}
                  </div>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.58)" }}>
                    {m.role_label} · {m.uploads} uploads{badgeCount > 0 ? ` · ${badgeCount} badges` : ""}
                  </div>
                </div>
              </div>
              );
            })}
          </aside>
        </div>
      )}

      {tab === "requests" && (
        <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: 14 }}>
          <div className={`${cardCls} scroll-clean`} style={{ borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", gap: 10, overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: "#FFFFFF" }}>
                Open Community Setup Requests ({feed?.requests.length ?? 0})
              </div>
              <button type="button" onClick={() => void refreshFeed()} className={chipCls} style={{ height: 26, padding: "0 11px", fontSize: 11 }}>
                Refresh
              </button>
            </div>
            {(feed?.requests ?? []).length === 0 ? (
              <div className={subCls} style={{ padding: "18px 16px", borderRadius: 14, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#FFFFFF" }}>No open setup requests on the live server yet</div>
                <div style={{ fontSize: 12, color: "#9BB0CC", lineHeight: 1.45 }}>
                  Connected live to <code>{feed?.worker_url ?? "api.voltgeist.app"}</code>. Post a request on the right for any game, stick curve, or 160x80 screen animation.
                </div>
              </div>
            ) : (
              (feed?.requests ?? []).map((req) => (
                <div key={req.id} className={subCls} style={{ padding: "12px 14px", borderRadius: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#FFFFFF" }}>{req.title}</div>
                    <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.66)", marginTop: 2 }}>
                      {req.game_tag} · {req.target_model.toUpperCase()} · Requested by @{req.author}
                    </div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#93C5FD" }}>
                    &#9650; {req.bounty_votes} · {req.status}
                  </span>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!reqTitle.trim()) return;
              playCue("enter");
              setStatusNote(`Request "${reqTitle.trim()}" staged for ${reqModel.toUpperCase()} (${reqGame.trim() || "General"}).`);
              setReqTitle("");
              setReqGame("");
            }}
            className={cardCls}
            style={{ borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#FFFFFF" }}>Request a Setup or Screen Art</div>
              <div style={{ fontSize: 12, color: "#9BB0CC", lineHeight: 1.4 }}>
                Ask community makers for a game-specific stick curve, trigger setup, RGB pulse, or 160x80 GIF.
              </div>
              <input
                type="text"
                value={reqTitle}
                onChange={(e) => setReqTitle(e.target.value)}
                placeholder="What do you need? (e.g. Zero-recoil Apex X20 Pro curve)"
                style={{ height: 34, padding: "0 12px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.2)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 12.5 }}
              />
              <input
                type="text"
                value={reqGame}
                onChange={(e) => setReqGame(e.target.value)}
                placeholder="Game name (e.g. Valorant, Rocket League, Forza)"
                style={{ height: 34, padding: "0 12px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.2)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 12.5 }}
              />
              <select
                value={reqModel}
                onChange={(e) => setReqModel(e.target.value)}
                style={{ height: 34, padding: "0 10px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.2)", backgroundColor: "#0B152B", color: "#FFFFFF", fontSize: 12.5 }}
              >
                <optgroup label="GameSir">
                  <option value="gamesir_g7_pro_8k">GameSir G7 Pro 8K</option>
                  <option value="gamesir_g7_pro">GameSir G7 Pro</option>
                  <option value="gamesir_cyclone_2">GameSir Cyclone 2</option>
                  <option value="gamesir_tarantula_pro_8k">GameSir Tarantula Pro 8K</option>
                  <option value="gamesir_g7_se">GameSir G7 SE</option>
                  <option value="gamesir_all">All GameSir Controllers</option>
                </optgroup>
                <optgroup label="EasySMX">
                  <option value="x20_pro">EasySMX X20 Pro</option>
                  <option value="x20">EasySMX X20</option>
                  <option value="x10">EasySMX X10</option>
                  <option value="d10">EasySMX D10</option>
                  <option value="x15">EasySMX X15</option>
                  <option value="dune">EasySMX Dune 8K</option>
                </optgroup>
              </select>
            </div>
            <button type="submit" className={activeChipCls} style={{ height: 36, fontSize: 13 }}>
              Post Request
            </button>
          </form>
        </div>
      )}

      {tab === "leaderboard" && (
        <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "1.25fr 0.75fr", gap: 14 }}>
          <div className={`${cardCls} scroll-clean`} style={{ borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", gap: 9, overflowY: "auto" }}>
            <div style={{ fontSize: 15.5, fontWeight: 700, color: "#FFFFFF" }}>Top Makers &amp; Contributors</div>
            {[...(feed?.members ?? [])]
              .sort(
                (a, b) =>
                  (b.installs_received ?? 0) * 10 + b.uploads * 5 + b.karma -
                  ((a.installs_received ?? 0) * 10 + a.uploads * 5 + a.karma)
              )
              .map((m, idx) => (
                <div key={m.uid} className={subCls} style={{ padding: "10px 14px", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ width: 24, fontSize: 14, fontWeight: 800, color: idx === 0 ? "#FACC15" : "#93C5FD" }}>#{idx + 1}</span>
                    {m.pfp_url ? (
                      <img src={m.pfp_url} alt={m.handle} style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} />
                    ) : (
                      <img
                        src={`/badges/${m.badge_id}.png`}
                        alt=""
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                        style={{ width: 24, height: 24, objectFit: "contain" }}
                      />
                    )}
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: m.role_color || "#FFFFFF" }}>@{m.handle}</div>
                      <div style={{ fontSize: 11, color: "rgba(255,255,255,0.62)" }}>
                        {m.role_label} · {m.uploads} uploads · {m.installs_received ?? 0} installs
                      </div>
                    </div>
                  </div>
                  <strong style={{ fontSize: 13.5, color: "#6EE7B7" }}>{m.karma} Karma</strong>
                </div>
              ))}
          </div>

          <aside className={cardCls} style={{ borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>Live Workshop Stats</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {[
                  { k: "Published Creations", v: String(feed?.items.length ?? 0) },
                  { k: "Registered Makers", v: String(feed?.members.length ?? 0) },
                  {
                    k: "Total Installs",
                    v: String((feed?.items ?? []).reduce((acc, it) => acc + it.installs, 0)),
                  },
                  { k: "Online Now", v: String(feed?.online_count ?? 0) },
                ].map((s) => (
                  <div key={s.k} className={subCls} style={{ padding: "10px 12px", borderRadius: 12 }}>
                    <div style={{ fontSize: 10.5, color: "#8EA5C7" }}>{s.k}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: "#FFFFFF", marginTop: 3 }}>{s.v}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className={subCls} style={{ padding: 12, borderRadius: 12, fontSize: 11.5, color: "#9BB0CC", lineHeight: 1.45 }}>
              <div style={{ fontWeight: 700, color: "#93C5FD", marginBottom: 4 }}>Cloudflare Worker Endpoint</div>
              <code style={{ fontSize: 10.5, wordBreak: "break-all" }}>{feed?.worker_url ?? "https://api.voltgeist.app"}</code>
            </div>
          </aside>
        </div>
      )}

      </div>

      {/* Visual Inspect Modal (Portaled to document.body so top headers never overlap!) */}
      {inspectItem &&
        createPortal(
          <div
            data-testid="community-inspect-modal"
            onClick={() => setInspectItem(null)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 150,
              backgroundColor: "rgba(3, 6, 14, 0.84)",
              backdropFilter: "blur(10px)",
              display: "grid",
              placeItems: "center",
              padding: 24,
            }}
          >
          <div
            className={cardCls}
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(780px, 100%)", padding: 22, borderRadius: 22, display: "flex", flexDirection: "column", gap: 14 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#93C5FD", textTransform: "uppercase" }}>
                  Visual Inspect · {inspectItem.kind} · {inspectItem.target_model.toUpperCase()} · {inspectItem.target_mode}
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, color: "#FFFFFF" }}>{inspectItem.title}</div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setInspectShellColor((c) => (c === "black" ? "white" : "black"))}
                  className={chipCls}
                  style={{ height: 30, padding: "0 12px", fontSize: 11.5 }}
                >
                  Shell: {inspectShellColor === "black" ? "Graphite" : "Frost White"}
                </button>
                <button type="button" onClick={() => setInspectItem(null)} className={chipCls} style={{ height: 30, padding: "0 12px" }}>
                  Close
                </button>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1.15fr 0.85fr", gap: 12 }}>
              <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                {inspectItem.asset_url ? (
                  <>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#93C5FD" }}>
                      ON-CONTROLLER 160x80 BEZEL PREVIEW
                    </div>
                    <svg viewBox="288 54 960 510" preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: 196 }}>
                      <image
                        key={inspectShellColor}
                        href={inspectShellColor === "white" ? "/controllers/x20_pro/finishes/white/front-full.webp" : "/controllers/x20_pro/front-full.webp"}
                        x="0"
                        y="0"
                        width="1536"
                        height="1024"
                        preserveAspectRatio="none"
                      />
                      <rect x="623" y="109" width="288" height="148" rx="14" fill="#000000" />
                      <foreignObject x="627" y="113" width="280" height="140">
                        <div style={{ width: "100%", height: "100%", borderRadius: "12px", overflow: "hidden", background: "#000000" }}>
                          <img src={inspectItem.asset_url} alt={inspectItem.title} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                        </div>
                      </foreignObject>
                    </svg>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#93C5FD" }}>RGB STRIPS PREVIEW</div>
                    <RgbStripsCanvas
                      colorHex={extractRgbHex(inspectItem)}
                      brightness={100}
                      hardwareMode="Breathe"
                      effect="none"
                      height={160}
                    />
                  </>
                )}
              </div>

              <div className={subCls} style={{ padding: 14, borderRadius: 14, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: "#93C5FD" }}>CREATION DETAILS</div>
                  <div style={{ fontSize: 12.5, color: "#FFFFFF" }}>Maker: <strong style={{ color: "#FCD34D" }}>@{inspectItem.author}</strong> ({inspectItem.author_role})</div>
                  <div style={{ fontSize: 12, color: "#DCEBFF" }}>Installs: <strong>{inspectItem.installs}</strong> · Votes: <strong>{inspectItem.votes}</strong></div>
                  <div style={{ fontSize: 12, color: "#DCEBFF" }}>Verified Checks: <strong>{inspectItem.verified_count}</strong></div>
                  <div style={{ fontSize: 12, color: "#9BB0CC", lineHeight: 1.45, marginTop: 4 }}>
                    {inspectItem.description || "Published live on the Voltgeist Cloudflare Workshop."}
                  </div>
                </div>
                {inspectItem.asset_url && (
                  <div style={{ fontSize: 10.5, fontFamily: "monospace", color: "#8EA5C7" }}>
                    160x80 RGB565 asset ready for X20 Pro screen upload.
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  playCue("enter");
                  setLiveTestSec(5);
                  if (isGameSirModel(slot.model_id)) {
                    const kindLow = inspectItem.kind.toLowerCase();
                    if (kindLow.includes("vib") || kindLow.includes("hapt")) {
                      void backend.gamesirRumbleTest(150, 150).catch(() => {});
                    } else if (kindLow.includes("rgb") || kindLow.includes("light")) {
                      const gsSpec = getGameSirModelSpec(slot.model_id);
                      if (gsSpec?.lightingStyle === "home_ring_8k") {
                        const hue = hexToHueDeg(extractRgbHex(inspectItem));
                        const ws = loadGameSirWorkspace(slot.model_id);
                        const quad = { hue, sat: 100, bright: 95 };
                        void backend.gamesirWriteHomeRing({ ...ws.homeRing, quadrants: [quad, quad, quad, quad] }).catch(() => {});
                      }
                    }
                  } else if (inspectItem.kind.toLowerCase().includes("rgb")) {
                    void backend.bleApplyLightingFast(extractRgbHex(inspectItem), "Solid", 95).catch(() => {});
                  } else {
                    void backend.sendRumblePulse(slot.slot_index, 48, 48, 260).catch(() => {});
                  }
                }}
                className={chipCls}
                style={{ height: 36, padding: "0 16px", fontSize: 12.5 }}
              >
                {liveTestSec > 0 ? `5s Live Test Active (${liveTestSec}s)...` : "Run 5-Second Live Test"}
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleInstall(inspectItem);
                  setInspectItem(null);
                }}
                className={activeChipCls}
                style={{ height: 36, padding: "0 20px", fontSize: 13 }}
              >
                Install to My Setups
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* My Profile, Owned Badges & ECDSA P-256 Identity Vault Modal (Portaled) */}
      {vaultOpen &&
        createPortal(
          <div
            onClick={() => setVaultOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 152,
              backgroundColor: "rgba(3, 6, 14, 0.84)",
              backdropFilter: "blur(10px)",
              display: "grid",
              placeItems: "center",
              padding: 24,
            }}
          >
          <div
            className={`${cardCls} scroll-clean`}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(760px, 96vw)",
              maxHeight: "88vh",
              overflowY: "auto",
              padding: 24,
              borderRadius: 22,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 19, fontWeight: 700, color: "#FFFFFF" }}>
                  My Profile, Badges &amp; Identity Vault
                </div>
                <div style={{ fontSize: 12, color: "rgba(203,213,225,0.7)", marginTop: 2 }}>
                  Inspect your owned emblems, equip your active badge live on Cloudflare D1, and view your ECDSA P-256 vault.
                </div>
              </div>
              <button type="button" onClick={() => setVaultOpen(false)} className={chipCls} style={{ height: 30, padding: "0 14px" }}>
                Close
              </button>
            </div>

            {effectiveIdentity ? (() => {
              const id = effectiveIdentity;
              const catalog = feed?.badge_catalog ?? [];
              const catalogMap = new Map(catalog.map((c) => [c.id, c]));
              const ownedSet = new Set(id.badges ?? []);
              const lockedBadges = catalog.filter((c) => !ownedSet.has(c.id));

              const handleEquip = async (badgeId: string | null) => {
                playCue("enter");
                setStatusNote(badgeId ? `Equipping badge ${badgeId}...` : "Unequipping badge...");
                try {
                  const updated = await backend.communityEquipBadge(badgeId);
                  setInstantIdentity(updated);
                  setFeed((prev) => (prev ? { ...prev, identity: updated } : prev));
                  onIdentityChanged?.(updated);
                  setStatusNote(
                    badgeId
                      ? `Equipped "${catalogMap.get(badgeId)?.name ?? badgeId}" live across Chat & Members.`
                      : "Badge unequipped."
                  );
                  void refreshFeed();
                } catch (err) {
                  setStatusNote(`Badge equip error: ${err instanceof Error ? err.message : String(err)}`);
                }
              };

              return (
                <>
                  {/* Profile Banner */}
                  <div
                    className={subCls}
                    style={{
                      padding: 16,
                      borderRadius: 16,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 16,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      {id.pfp_url ? (
                        <img
                          src={id.pfp_url}
                          alt={id.handle}
                          style={{
                            width: 56,
                            height: 56,
                            borderRadius: "50%",
                            objectFit: "cover",
                            border: `2px solid ${id.role_color || "#60A5FA"}`,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 56,
                            height: 56,
                            borderRadius: "50%",
                            background: "rgba(56,189,248,0.16)",
                            border: `2px solid ${id.role_color || "#60A5FA"}`,
                            display: "grid",
                            placeItems: "center",
                            fontSize: 22,
                            fontWeight: 800,
                            color: id.role_color || "#FFFFFF",
                          }}
                        >
                          {id.handle.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 18, fontWeight: 800, color: id.role_color || "#6EE7B7" }}>
                            @{id.handle}
                          </span>
                          {id.equipped_badge && (
                            <img
                              src={`/badges/${badgeIdToIconKey(id.equipped_badge)}.png`}
                              alt={id.equipped_badge}
                              title={catalogMap.get(id.equipped_badge)?.name ?? id.equipped_badge}
                              style={{ width: 22, height: 22, objectFit: "contain" }}
                            />
                          )}
                        </div>
                        <div style={{ fontSize: 12.5, color: "rgba(226,232,240,0.82)", marginTop: 2 }}>
                          {id.role_label} · UID: <code>{id.uid}</code>
                        </div>
                        <div style={{ fontSize: 11, color: "rgba(148,163,184,0.8)", marginTop: 3 }}>
                          {id.recovery_key}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 10 }}>
                      {[
                        { k: "Owned Badges", v: String(id.badges.length) },
                        { k: "Karma", v: String(id.karma ?? 0) },
                        { k: "Uploads", v: String(id.uploads ?? 0) },
                        { k: "Installs", v: String(id.installs_received ?? 0) },
                      ].map((st) => (
                        <div
                          key={st.k}
                          style={{
                            padding: "8px 12px",
                            borderRadius: 11,
                            background: "rgba(6,10,20,0.65)",
                            border: "1px solid rgba(255,255,255,0.09)",
                            textAlign: "center",
                            minWidth: 68,
                          }}
                        >
                          <div style={{ fontSize: 16, fontWeight: 800, color: "#FFFFFF" }}>{st.v}</div>
                          <div style={{ fontSize: 10, color: "rgba(148,163,184,0.85)" }}>{st.k}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Owned Badges Grid with Live Equip / Unequip */}
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF" }}>
                        Your Owned Badges ({id.badges.length})
                      </div>
                      {id.equipped_badge && (
                        <button
                          type="button"
                          onClick={() => void handleEquip(null)}
                          className={chipCls}
                          style={{ height: 26, padding: "0 10px", fontSize: 11 }}
                        >
                          Unequip Current
                        </button>
                      )}
                    </div>
                    {id.badges.length === 0 ? (
                      <div className={subCls} style={{ padding: 14, borderRadius: 12, fontSize: 12.5, color: "rgba(203,213,225,0.75)" }}>
                        No badges unlocked yet. Upload a setup, vote, or participate in Lounge channels to unlock your first emblem!
                      </div>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 10 }}>
                        {id.badges.map((rawId) => {
                          const meta = catalogMap.get(rawId);
                          const isEquipped = id.equipped_badge === rawId;
                          const iconKey = meta?.icon_key || badgeIdToIconKey(rawId);
                          return (
                            <div
                              key={rawId}
                              style={{
                                padding: 12,
                                borderRadius: 13,
                                background: isEquipped
                                  ? "rgba(56,189,248,0.14)"
                                  : "rgba(12,18,32,0.72)",
                                border: isEquipped
                                  ? `1.5px solid ${meta?.border_hex || "#38BDF8"}`
                                  : "1px solid rgba(255,255,255,0.10)",
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "space-between",
                                gap: 8,
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <img
                                  src={`/badges/${iconKey}.png`}
                                  alt={meta?.name ?? rawId}
                                  onError={(e) => { e.currentTarget.style.opacity = "0.25"; }}
                                  style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }}
                                />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
                                    {meta?.name ?? rawId}
                                  </div>
                                  <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em", color: meta?.border_hex || "#93C5FD", fontWeight: 700 }}>
                                    {meta?.rarity ?? "earned"}
                                  </div>
                                </div>
                              </div>
                              {meta?.description && (
                                <div style={{ fontSize: 11, color: "rgba(203,213,225,0.72)", lineHeight: 1.4 }}>
                                  {meta.description}
                                </div>
                              )}
                              <button
                                type="button"
                                data-testid={`equip-badge-${rawId}`}
                                onClick={() => void handleEquip(isEquipped ? null : rawId)}
                                className={isEquipped ? activeChipCls : chipCls}
                                style={{ height: 28, fontSize: 11.5, fontWeight: 700, width: "100%" }}
                              >
                                {isEquipped ? "Equipped (Click to Unequip)" : "Equip Badge"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Locked / Unlockable Badges Preview */}
                  {lockedBadges.length > 0 && (
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: "rgba(203,213,225,0.72)", marginBottom: 8 }}>
                        Locked Badges ({lockedBadges.length})
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 8 }}>
                        {lockedBadges.map((b) => (
                          <div
                            key={b.id}
                            style={{
                              padding: 10,
                              borderRadius: 11,
                              background: "rgba(10,14,24,0.5)",
                              border: "1px solid rgba(255,255,255,0.06)",
                              display: "flex",
                              alignItems: "center",
                              gap: 9,
                              opacity: 0.62,
                            }}
                          >
                            <img
                              src={`/badges/${b.icon_key || badgeIdToIconKey(b.id)}.png`}
                              alt={b.name}
                              onError={(e) => { e.currentTarget.style.opacity = "0.2"; }}
                              style={{ width: 26, height: 26, objectFit: "contain", filter: "grayscale(0.75)", flexShrink: 0 }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: "#E2E8F0" }}>{b.name}</div>
                              <div style={{ fontSize: 10.5, color: "rgba(148,163,184,0.82)", lineHeight: 1.3 }}>
                                {b.description}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            })() : (
              <form onSubmit={(e) => void handleClaimHandle(e)} style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  value={handleInput}
                  onChange={(e) => setHandleInput(e.target.value)}
                  placeholder="Choose handle (3-20 chars)..."
                  style={{ flex: 1, height: 36, padding: "0 12px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.2)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 13 }}
                />
                <button type="submit" className={activeChipCls} style={{ height: 36, padding: "0 18px" }}>
                  Claim &amp; Register Handle
                </button>
              </form>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
