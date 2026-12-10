import { useEffect, useState, type ChangeEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  backend,
  type ArtworkCacheStats,
  type GameEntry,
  type GameWallpaperItem,
  type WallpaperSourceKind,
} from "../bridge";
import { playCue } from "../audio";
import {
  clearCustomWallpaper,
  getCustomWallpaper,
  getGameWallpaperPool,
  getGameWallpaperStatus,
  pinGameWallpaper,
  requestGameArtPool,
  setCustomWallpaper,
  shuffleNextGameWallpaper,
  useCustomWallpaperVersion,
} from "../lib/gameCovers";

interface GameWallpaperModalProps {
  open: boolean;
  game: GameEntry | null;
  onClose: () => void;
  onToast: (message: string) => void;
}

function formatSourceBadge(kind: WallpaperSourceKind): {
  label: string;
  bg: string;
  border: string;
  color: string;
} {
  switch (kind) {
    case "official_update":
      return {
        label: "Official Update",
        bg: "rgba(6, 78, 59, 0.88)",
        border: "rgba(52, 211, 153, 0.72)",
        color: "#A7F3D0",
      };
    case "official_live":
      return {
        label: "Official Season",
        bg: "rgba(12, 74, 110, 0.88)",
        border: "rgba(56, 189, 248, 0.72)",
        color: "#BAE6FD",
      };
    case "bundled4k":
      return {
        label: "Bundled 4K",
        bg: "rgba(120, 53, 15, 0.88)",
        border: "rgba(251, 191, 36, 0.72)",
        color: "#FDE68A",
      };
    case "fanmade4k":
      return {
        label: "4K Community",
        bg: "rgba(76, 29, 149, 0.88)",
        border: "rgba(196, 181, 253, 0.65)",
        color: "#DDD6FE",
      };
    case "launch_box":
      return {
        label: "LaunchBox DB",
        bg: "rgba(154, 52, 18, 0.90)",
        border: "rgba(251, 146, 60, 0.72)",
        color: "#FED7AA",
      };
    case "steam_grid_db":
      return {
        label: "SteamGridDB",
        bg: "rgba(30, 64, 175, 0.90)",
        border: "rgba(96, 165, 250, 0.75)",
        color: "#DBEAFE",
      };
    case "the_games_db":
      return {
        label: "TheGamesDB",
        bg: "rgba(6, 95, 70, 0.90)",
        border: "rgba(52, 211, 153, 0.72)",
        color: "#D1FAE5",
      };
    case "igdb":
      return {
        label: "IGDB",
        bg: "rgba(88, 28, 135, 0.90)",
        border: "rgba(192, 132, 252, 0.75)",
        color: "#F3E8FF",
      };
    case "emu_movies":
      return {
        label: "EmuMovies",
        bg: "rgba(131, 24, 67, 0.90)",
        border: "rgba(244, 114, 182, 0.72)",
        color: "#FCE7F3",
      };
    case "official_store":
    default:
      return {
        label: "Official",
        bg: "rgba(30, 58, 138, 0.88)",
        border: "rgba(96, 165, 250, 0.72)",
        color: "#BFDBFE",
      };
  }
}

function formatResTag(item: GameWallpaperItem): string {
  if (item.width >= 3840) return "4K";
  if (item.width >= 2560) return "2K";
  return "HD";
}

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function GameWallpaperModal({
  open,
  game,
  onClose,
  onToast,
}: GameWallpaperModalProps) {
  useCustomWallpaperVersion();
  const [urlInput, setUrlInput] = useState("");
  const [loadingPool, setLoadingPool] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [cacheStats, setCacheStats] = useState<ArtworkCacheStats | null>(null);
  const [failedThumbUrls, setFailedThumbUrls] = useState<Record<string, boolean>>({});
  const [dbQuery, setDbQuery] = useState("");
  const [dbSearching, setDbSearching] = useState(false);
  const [dbExtraItems, setDbExtraItems] = useState<GameWallpaperItem[]>([]);

  useEffect(() => {
    if (!open || !game) return;
    setUrlInput(getCustomWallpaper(game.id) ?? "");
    setDbQuery(game.title);
    setDbExtraItems([]);
    setFailedThumbUrls({});
    setLoadingPool(true);
    void requestGameArtPool(game, false).finally(() => setLoadingPool(false));
    void backend
      .getArtworkCacheStats()
      .then(setCacheStats)
      .catch(() => {});
  }, [open, game?.id]);

  async function handleSearchDatabases() {
    const q = dbQuery.trim();
    if (!q || dbSearching) return;
    playCue("button");
    setDbSearching(true);
    try {
      const hits = await backend.searchGameDatabases(q);
      const found: GameWallpaperItem[] = [];
      const seen = new Set<string>();
      for (const h of hits) {
        for (const w of h.wallpapers) {
          if (!seen.has(w.url)) {
            seen.add(w.url);
            found.push(w);
          }
        }
        if (h.cover_url && !seen.has(h.cover_url)) {
          seen.add(h.cover_url);
          found.push({
            url: h.cover_url,
            thumb_url: h.cover_url,
            source_kind:
              h.provider === "launchbox"
                ? "launch_box"
                : h.provider === "steamgriddb"
                  ? "steam_grid_db"
                  : h.provider === "thegamesdb"
                    ? "the_games_db"
                    : h.provider === "igdb"
                      ? "igdb"
                      : h.provider === "emumovies"
                        ? "emu_movies"
                        : "official_store",
            width: 1200,
            height: 1800,
            label: `${h.title} (${h.provider})`,
            added_epoch: 0,
          });
        }
      }
      setDbExtraItems(found);
      onToast(
        found.length > 0
          ? `Found ${found.length} artwork match${found.length === 1 ? "" : "es"} across game databases.`
          : `No extra artwork hits for "${q}". Sync LaunchBox DB or add API keys in Settings -> Game Databases.`
      );
    } finally {
      setDbSearching(false);
    }
  }

  const basePool = game ? getGameWallpaperPool(game) : [];
  const pool = [
    ...basePool,
    ...dbExtraItems.filter((item) => !basePool.some((b) => b.url === item.url)),
  ];
  const status = game ? getGameWallpaperStatus(game) : null;

  async function handleForceCheckUpdate() {
    if (!game || checkingUpdate) return;
    playCue("button");
    setCheckingUpdate(true);
    try {
      const fresh = await requestGameArtPool(game, true);
      void backend
        .getArtworkCacheStats()
        .then(setCacheStats)
        .catch(() => {});
      if (fresh?.has_fresh_update) {
        onToast(
          fresh.update_title
            ? `New update artwork detected for ${game.title}: ${fresh.update_title}`
            : `Updated artwork and icon refreshed for ${game.title}.`
        );
      } else {
        onToast(
          `Checked ${game.title} (${fresh?.wallpapers.length ?? pool.length} curated wallpapers ready).`
        );
      }
    } finally {
      setCheckingUpdate(false);
    }
  }

  function handleShuffleNext() {
    if (!game) return;
    playCue("nav");
    const nextUrl = shuffleNextGameWallpaper(game);
    if (nextUrl) {
      onToast(`Switched ${game.title} to next curated wallpaper.`);
    }
  }

  return (
    <AnimatePresence>
      {open && game && status && (
        <motion.div
          data-testid="custom-wallpaper-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 165,
            background: "rgba(3, 6, 14, 0.78)",
            backdropFilter: "blur(18px)",
            display: "grid",
            placeItems: "center",
            padding: 20,
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="ps5-blade"
            style={{
              width: "min(960px, 95vw)",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "22px 24px",
              borderRadius: 24,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {/* Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 14,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 10.5,
                    fontWeight: 800,
                    letterSpacing: "0.1em",
                    color: "#93C5FD",
                    textTransform: "uppercase",
                  }}
                >
                  <span>Official Artwork</span>
                  <span style={{ opacity: 0.45 }}>•</span>
                  <span>
                    {pool.length} Official {pool.length === 1 ? "Image" : "Images"}
                  </span>
                  {status.updateTitle && (
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "rgba(6, 78, 59, 0.72)",
                        border: "1px solid rgba(52, 211, 153, 0.62)",
                        color: "#A7F3D0",
                        fontSize: 9.5,
                        letterSpacing: "0.05em",
                      }}
                    >
                      Latest: {status.updateTitle}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 22,
                    fontWeight: 700,
                    color: "#FFFFFF",
                    marginTop: 3,
                  }}
                >
                  {game.title}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="ps5-chip"
                style={{ height: 32, padding: "0 14px", fontSize: 12 }}
              >
                Close
              </button>
            </div>

            {/* Action & Rotation Controls Bar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
                padding: "10px 14px",
                borderRadius: 14,
                background: "rgba(255, 255, 255, 0.04)",
                border: "1px solid rgba(255, 255, 255, 0.10)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  data-testid="wallpaper-check-update-btn"
                  onClick={() => void handleForceCheckUpdate()}
                  disabled={checkingUpdate}
                  className="ps5-frosted-pill-primary"
                  style={{ height: 34, padding: "0 16px", fontSize: 12.5 }}
                >
                  {checkingUpdate ? "Checking Updates..." : "Check for Official Update Art"}
                </button>
                {pool.length > 1 && (
                  <button
                    type="button"
                    data-testid="wallpaper-shuffle-btn"
                    onClick={handleShuffleNext}
                    className="ps5-frosted-pill"
                    style={{ height: 34, padding: "0 14px", fontSize: 12.5 }}
                  >
                    Next Official Art
                  </button>
                )}
              </div>

              <div
                style={{
                  fontSize: 11.5,
                  color: "rgba(255, 255, 255, 0.62)",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                {status.customUrl ? (
                  <span style={{ color: "#FDE68A", fontWeight: 600 }}>Custom Override Active</span>
                ) : status.pinnedUrl ? (
                  <span style={{ color: "#93C5FD", fontWeight: 600 }}>Pinned Wallpaper</span>
                ) : (
                  <span>
                    Slot {Math.max(1, status.activeIndex + 1)} / {Math.max(1, pool.length)}
                  </span>
                )}
                {cacheStats && (
                  <>
                    <span style={{ opacity: 0.4 }}>•</span>
                    <span>
                      4K Cache: {formatBytesMb(cacheStats.total_bytes)} /{" "}
                      {Math.round(cacheStats.budget_bytes / (1024 * 1024))} MB
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* 10-Wallpaper Gallery Grid (Official priority first, 4K Community second) */}
            <div
              data-testid="wallpaper-gallery-grid"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(168px, 1fr))",
                gap: 10,
              }}
            >
              {pool.map((item, idx) => {
                const isActive = !status.customUrl && status.activeUrl === item.url;
                const isPinned = status.pinnedUrl === item.url;
                const badge = formatSourceBadge(item.source_kind);
                const failed = Boolean(failedThumbUrls[item.url]);
                return (
                  <button
                    key={`${item.url}-${idx}`}
                    type="button"
                    data-testid={`wallpaper-gallery-item-${idx}`}
                    onClick={() => {
                      playCue("enter");
                      pinGameWallpaper(game, item.url);
                      onToast(`Pinned "${item.label}" for ${game.title}.`);
                    }}
                    style={{
                      position: "relative",
                      aspectRatio: "16 / 9",
                      borderRadius: 12,
                      overflow: "hidden",
                      padding: 0,
                      border: isActive
                        ? "2.5px solid #FFFFFF"
                        : "1px solid rgba(255, 255, 255, 0.16)",
                      boxShadow: isActive
                        ? "0 0 0 3px rgba(96, 165, 250, 0.45), 0 12px 24px rgba(0,0,0,0.55)"
                        : "0 8px 18px rgba(0, 0, 0, 0.38)",
                      background:
                        "linear-gradient(135deg, rgba(15, 23, 42, 0.95), rgba(30, 41, 59, 0.85))",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    {!failed ? (
                      <img
                        src={item.thumb_url || item.url}
                        alt={item.label}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedThumbUrls((prev) => ({ ...prev, [item.url]: true }))
                        }
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          display: "block",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          display: "grid",
                          placeItems: "center",
                          fontSize: 11,
                          color: "rgba(255,255,255,0.5)",
                        }}
                      >
                        Unavailable
                      </div>
                    )}

                    {/* Top source + resolution badges */}
                    <div
                      style={{
                        position: "absolute",
                        top: 6,
                        left: 6,
                        right: 6,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 4,
                        pointerEvents: "none",
                      }}
                    >
                      <span
                        style={{
                          padding: "2px 7px",
                          borderRadius: 999,
                          background: badge.bg,
                          border: `1px solid ${badge.border}`,
                          color: badge.color,
                          fontSize: 9,
                          fontWeight: 700,
                          letterSpacing: "0.03em",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {badge.label}
                      </span>
                      <span
                        style={{
                          padding: "2px 6px",
                          borderRadius: 999,
                          background: "rgba(2, 6, 16, 0.78)",
                          border: "1px solid rgba(255,255,255,0.18)",
                          color: "#F8FAFC",
                          fontSize: 9,
                          fontWeight: 800,
                        }}
                      >
                        {formatResTag(item)}
                      </span>
                    </div>

                    {/* Bottom caption & active state */}
                    <div
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        bottom: 0,
                        padding: "16px 8px 6px",
                        background:
                          "linear-gradient(180deg, transparent 0%, rgba(2, 6, 16, 0.88) 100%)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 6,
                        pointerEvents: "none",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          color: "#F1F5F9",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {item.label}
                      </span>
                      {isActive && (
                        <span
                          style={{
                            fontSize: 9,
                            fontWeight: 800,
                            color: "#93C5FD",
                            textTransform: "uppercase",
                            flexShrink: 0,
                          }}
                        >
                          {isPinned ? "Pinned" : "Active"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}

              {loadingPool && pool.length < 4 && (
                <div
                  style={{
                    aspectRatio: "16 / 9",
                    borderRadius: 12,
                    border: "1px dashed rgba(255, 255, 255, 0.18)",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 11.5,
                    color: "rgba(255, 255, 255, 0.62)",
                    padding: 10,
                    textAlign: "center",
                  }}
                >
                  Fetching official & 4K wallpapers...
                </div>
              )}
            </div>

            {/* Custom Upload & URL Override Footer */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                paddingTop: 12,
                borderTop: "1px solid rgba(255, 255, 255, 0.10)",
              }}
            >
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  type="text"
                  value={dbQuery}
                  onChange={(e) => setDbQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSearchDatabases();
                  }}
                  placeholder="Search LaunchBox, Steam, SteamGridDB, TheGamesDB, IGDB, EmuMovies..."
                  style={{
                    flex: 1,
                    minWidth: 240,
                    height: 36,
                    padding: "0 12px",
                    borderRadius: 10,
                    border: "1px solid rgba(96, 165, 250, 0.34)",
                    background: "rgba(8, 14, 28, 0.82)",
                    color: "#FFFFFF",
                    fontSize: 12.5,
                  }}
                />
                <button
                  type="button"
                  data-testid="wallpaper-search-dbs-btn"
                  disabled={dbSearching}
                  onClick={() => void handleSearchDatabases()}
                  className="ps5-frosted-pill-primary"
                  style={{ height: 36, padding: "0 14px", fontSize: 12 }}
                >
                  {dbSearching ? "Searching Databases..." : "Search Databases"}
                </button>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <label
                  className="ps5-frosted-pill"
                  style={{
                    height: 36,
                    padding: "0 14px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 12,
                    flexShrink: 0,
                  }}
                >
                  <span>Upload Local Image...</span>
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        setCustomWallpaper(game.id, String(reader.result));
                        onToast(`Applied custom local wallpaper for ${game.title}.`);
                        onClose();
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>

                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Or paste a custom 4K image URL (https://...)"
                  style={{
                    flex: 1,
                    minWidth: 220,
                    height: 36,
                    padding: "0 12px",
                    borderRadius: 10,
                    border: "1px solid rgba(255, 255, 255, 0.18)",
                    background: "rgba(4, 8, 18, 0.78)",
                    color: "#FFFFFF",
                    fontSize: 12.5,
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!urlInput.trim()) return;
                    setCustomWallpaper(game.id, urlInput.trim());
                    onToast(`Applied custom wallpaper URL for ${game.title}.`);
                    onClose();
                  }}
                  className="ps5-frosted-pill"
                  style={{ height: 36, padding: "0 14px", fontSize: 12 }}
                >
                  Apply URL
                </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearCustomWallpaper(game.id);
                      setUrlInput("");
                      onToast(`Restored official auto-updating artwork for ${game.title}.`);
                    }}
                    className="ps5-chip"
                    style={{ height: 36, padding: "0 12px", fontSize: 11.5 }}
                  >
                    Reset Official
                  </button>
                </div>

                <div style={{ fontSize: 11, color: "rgba(255, 255, 255, 0.54)" }}>
                  Scans Steam Storefront, LaunchBox GamesDB, SteamGridDB, TheGamesDB, IGDB, and
                  EmuMovies (configure sync & optional API keys under Settings &gt; Game Databases).
                  You can also upload any local image or paste a custom URL at any time.
                </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
