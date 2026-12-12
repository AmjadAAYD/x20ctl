import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  backend,
  type GameArtPool,
  type GameEntry,
  type GameWallpaperItem,
  type ResolvedGameArt,
} from "../bridge";

const CUSTOM_WALLPAPER_STORAGE_KEY = "voltgeist_custom_wallpapers_v1";
const CUSTOM_WALLPAPER_EVENT = "voltgeist-custom-wallpapers-changed";
const LIVE_ART_STORAGE_KEY = "voltgeist_live_game_art_v2";
const LIVE_ART_EVENT = "voltgeist-live-game-art-updated";
const RESOLVED_ART_STORAGE_KEY = "voltgeist_resolved_store_art_v2";
const ART_POOL_STORAGE_KEY = "voltgeist_art_pools_official_v6";
const WALLPAPER_ROTATION_STORAGE_KEY = "voltgeist_wallpaper_rotation_v3";
const MAX_POOL_WALLPAPERS = 24;

// Purge legacy v1/v3/v4/v5 caches so pools refresh with multi-database artwork providers
if (typeof window !== "undefined") {
  try {
    window.localStorage.removeItem("voltgeist_art_pools_v3");
    window.localStorage.removeItem("voltgeist_art_pools_official_v4");
    window.localStorage.removeItem("voltgeist_art_pools_official_v5");
    window.localStorage.removeItem("voltgeist_live_game_art_v1");
    window.localStorage.removeItem("voltgeist_resolved_store_art_v1");
    window.localStorage.removeItem("voltgeist_wallpaper_rotation_v2");
  } catch {
    // ignore
  }
}

// Unique per-app-launch identifier used to rotate wallpapers once per launch with zero repeats.
const SESSION_LAUNCH_ID = `launch-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

export interface WallpaperRotationState {
  lastIndex: number;
  lastSessionId: string;
  pinnedUrl: string | null;
  autoRotate: boolean;
  lastUpdateFingerprint: string;
}

export interface GameWallpaperStatus {
  activeUrl: string | null;
  activeIndex: number;
  total: number;
  pinnedUrl: string | null;
  autoRotate: boolean;
  customUrl: string | null;
  updateTitle: string | null;
  hasFreshUpdate: boolean;
}

let resolvedArtMemory: Record<string, ResolvedGameArt> | null = null;
const resolvedArtInFlight = new Set<string>();

let artPoolMemory: Record<string, GameArtPool> | null = null;
const artPoolInFlight = new Map<string, Promise<GameArtPool | null>>();

let rotationMemory: Record<string, WallpaperRotationState> | null = null;

// In-memory map from remote HTTP URL -> cached local data URI loaded from %LOCALAPPDATA%\Voltgeist\wallpaper-cache
const cachedDataUriMemory = new Map<string, string>();
const cachedDataUriInFlight = new Set<string>();
const prefetchedUrls = new Set<string>();

// Persistent in-memory decoded image cache populated during the Console Wake Intro.
// Keeping HTMLImageElement references alive prevents WebView2 from evicting decoded 4K bitmaps,
// making every game switch on the dashboard instant (0ms decode freeze).
const PRELOAD_CACHE_MAX = 32;
const preloadedImageRefs = new Map<string, HTMLImageElement>();
const decodedImageUrls = new Set<string>();
const preloadingImageInFlight = new Set<string>();

export function isImagePredecoded(url: string | null | undefined): boolean {
  return Boolean(url && decodedImageUrls.has(url));
}

export function preloadAndDecodeImage(url: string | null | undefined): Promise<boolean> {
  if (!url || typeof window === "undefined" || typeof Image === "undefined") {
    return Promise.resolve(false);
  }
  if (decodedImageUrls.has(url)) return Promise.resolve(true);
  if (preloadingImageInFlight.has(url)) return Promise.resolve(false);
  preloadingImageInFlight.add(url);

  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    const finish = (ok: boolean) => {
      preloadingImageInFlight.delete(url);
      if (ok && img.naturalWidth > 0 && img.naturalHeight > 0) {
        decodedImageUrls.add(url);
        if (preloadedImageRefs.size >= PRELOAD_CACHE_MAX) {
          const oldest = preloadedImageRefs.keys().next().value;
          if (oldest) {
            preloadedImageRefs.delete(oldest);
            decodedImageUrls.delete(oldest);
          }
        }
        preloadedImageRefs.set(url, img);
        resolve(true);
      } else {
        resolve(false);
      }
    };
    img.onload = () => {
      if (typeof img.decode === "function") {
        img.decode().then(() => finish(true)).catch(() => finish(true));
      } else {
        finish(true);
      }
    };
    img.onerror = () => finish(false);
    img.src = url;
  });
}

/**
 * Console Boot Preloader (runs in parallel during the 4.3s Wake Intro):
 * 1. Resolves official update-aware artwork pools for all visible dashboard games immediately so
 *    wallpapers are finalized BEFORE the dashboard appears (never changing unexpectedly later).
 * 2. Pre-fetches and decodes every visible game's hero wallpaper and wordmark logo into RAM so
 *    clicking between games crossfades instantaneously with zero lag or freeze.
 */
export async function bootPreloadDashboardMedia(
  games: GameEntry[],
  maxGames = 12
): Promise<void> {
  if (typeof window === "undefined" || games.length === 0) return;
  const targets = games.slice(0, maxGames);

  // Immediately pre-decode local/bundled hero + logo candidates so frame 0 and first clicks are warm.
  const quickUrls: string[] = [];
  for (const g of targets) {
    const hero = getOrderedHeroCandidates(g)[0];
    if (hero) quickUrls.push(hero);
    const u = getGameCoverUrls(g);
    const logo = u.logo2xUrl || u.localLogoUrl || u.logoUrl;
    if (logo) quickUrls.push(logo);
  }
  void Promise.allSettled(quickUrls.slice(0, 8).map((u) => preloadAndDecodeImage(u)));

  // Sync live publisher backgrounds (HoYoPlay/Valorant) right away during boot
  ensureLivePublisherArtSynced();

  if (liveArtOffline || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    void Promise.allSettled(quickUrls.slice(8).map((u) => preloadAndDecodeImage(u)));
    return;
  }

  // Resolve official update pools in parallel batches of 4 during the 4.3s wake intro so every
  // game's final official wallpaper is locked in and pre-decoded BEFORE the user clicks it.
  const BATCH_SIZE = 4;
  for (let i = 0; i < targets.length; i += BATCH_SIZE) {
    const batch = targets.slice(i, i + BATCH_SIZE);
    await Promise.allSettled(
      batch.map(async (g) => {
        await requestGameArtPool(g, false);
        const finalHero = getOrderedHeroCandidates(g)[0];
        if (finalHero) {
          await preloadAndDecodeImage(finalHero);
        }
        const u = getGameCoverUrls(g);
        const finalLogo = u.logo2xUrl || u.localLogoUrl || u.logoUrl;
        if (finalLogo) {
          void preloadAndDecodeImage(finalLogo);
        }
      })
    );
  }
}

function emitArtUpdate(gameId?: string): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LIVE_ART_EVENT, { detail: { gameId } }));
  }
}

function readResolvedArtMap(): Record<string, ResolvedGameArt> {
  if (resolvedArtMemory) return resolvedArtMemory;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(RESOLVED_ART_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, ResolvedGameArt>;
      if (parsed && typeof parsed === "object") {
        resolvedArtMemory = parsed;
        return resolvedArtMemory;
      }
    }
  } catch {
    // ignore corrupt cache
  }
  resolvedArtMemory = {};
  return resolvedArtMemory;
}

function saveResolvedArt(key: string, entry: ResolvedGameArt): void {
  const map = readResolvedArtMap();
  map[key] = entry;
  resolvedArtMemory = map;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RESOLVED_ART_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore quota
    }
    emitArtUpdate();
  }
}

function readArtPoolMap(): Record<string, GameArtPool> {
  if (artPoolMemory) return artPoolMemory;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ART_POOL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, GameArtPool>;
      if (parsed && typeof parsed === "object") {
        artPoolMemory = parsed;
        return artPoolMemory;
      }
    }
  } catch {
    // ignore corrupt cache
  }
  artPoolMemory = {};
  return artPoolMemory;
}

function saveArtPoolEntry(key: string, pool: GameArtPool): void {
  const map = readArtPoolMap();
  map[key] = pool;
  artPoolMemory = map;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ART_POOL_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore storage quota
    }
    emitArtUpdate();
  }
}

function readRotationMap(): Record<string, WallpaperRotationState> {
  if (rotationMemory) return rotationMemory;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(WALLPAPER_ROTATION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, WallpaperRotationState>;
      if (parsed && typeof parsed === "object") {
        rotationMemory = parsed;
        return rotationMemory;
      }
    }
  } catch {
    // ignore corrupt cache
  }
  rotationMemory = {};
  return rotationMemory;
}

function writeRotationState(gameKey: string, next: WallpaperRotationState, notify = true): void {
  const map = readRotationMap();
  map[gameKey] = next;
  rotationMemory = map;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WALLPAPER_ROTATION_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore quota
    }
    if (notify) {
      emitArtUpdate(gameKey);
    }
  }
}

function getPoolKeyForGame(game: GameEntry): string {
  const appId = resolveSteamAppId(game);
  if (appId) return `app:${appId}`;
  if (game.matched_catalog_id) return `cat:${game.matched_catalog_id.toLowerCase().trim()}`;
  return `title:${game.title.trim().toLowerCase()}`;
}

export function getGameArtPool(game: GameEntry): GameArtPool | null {
  const map = readArtPoolMap();
  const key = getPoolKeyForGame(game);
  return map[key] ?? map[`title:${game.title.trim().toLowerCase()}`] ?? null;
}

/**
 * Triggers the local disk cache lookup (`%LOCALAPPDATA%\Voltgeist\wallpaper-cache`) for a remote
 * wallpaper URL and returns a cached data URI if already loaded in memory.
 */
export function getCachedArtworkDataUri(url: string | null | undefined): string | null {
  if (
    !url ||
    (!url.startsWith("http://") && !url.startsWith("https://") && !url.startsWith("file:///"))
  ) {
    return null;
  }
  return cachedDataUriMemory.get(url) ?? null;
}

export function warmCachedArtworkImage(url: string | null | undefined): void {
  if (
    !url ||
    liveArtOffline ||
    (!url.startsWith("http://") && !url.startsWith("https://")) ||
    cachedDataUriMemory.has(url) ||
    cachedDataUriInFlight.has(url)
  ) {
    return;
  }
  if (typeof window === "undefined") return;
  // Only invoke Tauri disk-cache read inside desktop runtime; browsers use direct URLs.
  if (!("__TAURI_INTERNALS__" in window)) return;
  cachedDataUriInFlight.add(url);
  void backend
    .readCachedArtworkImage(url)
    .then((uri) => {
      if (uri && uri.startsWith("data:image/")) {
        cachedDataUriMemory.set(url, uri);
        emitArtUpdate();
      }
    })
    .catch(() => {})
    .finally(() => {
      cachedDataUriInFlight.delete(url);
    });
}

function scheduleBackgroundPrefetch(urls: string[]): void {
  if (liveArtOffline || typeof window === "undefined") return;
  const fresh = urls.filter(
    (u) => (u.startsWith("http://") || u.startsWith("https://")) && !prefetchedUrls.has(u)
  );
  if (fresh.length === 0) return;
  for (const u of fresh) prefetchedUrls.add(u);
  void backend.prefetchGameWallpapers(fresh.slice(0, 4)).catch(() => {});
}

export function requestStoreArtResolution(appId: string | null, title: string): void {
  if (liveArtOffline || typeof window === "undefined") return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const key = appId ? `app:${appId}` : `title:${title.trim().toLowerCase()}`;
  if (!key || key === "title:" || resolvedArtInFlight.has(key)) return;
  const existing = readResolvedArtMap()[key];
  if (existing && (existing.portrait_url || existing.header_url)) return;
  resolvedArtInFlight.add(key);
  void backend
    .resolveGameArt(appId, title)
    .then((art) => {
      if (art && (art.portrait_url || art.header_url || art.hero_url)) {
        saveResolvedArt(key, art);
      }
    })
    .catch(() => {});
}

/**
 * Resolves the full up-to-10-wallpaper pool (Official priority -> 4K Fanmade second) and
 * update-aware official icon for any game (Steam, Epic, Riot, HoYoPlay, Xbox, standalone/cracked).
 */
export async function requestGameArtPool(
  game: GameEntry,
  forceRefresh = false
): Promise<GameArtPool | null> {
  if (liveArtOffline || typeof window === "undefined") return getGameArtPool(game);
  if (typeof navigator !== "undefined" && navigator.onLine === false) return getGameArtPool(game);

  const key = getPoolKeyForGame(game);
  const existing = getGameArtPool(game);
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !forceRefresh &&
    existing &&
    existing.wallpapers.length > 0 &&
    nowSec - existing.checked_at_epoch < 6 * 60 * 60
  ) {
    return existing;
  }

  const inflightKey = forceRefresh ? `${key}::force` : key;
  const pending = artPoolInFlight.get(inflightKey);
  if (pending) return pending;

  const appId = resolveSteamAppId(game);
  const promise = backend
    .resolveGameArtPool({
      appid: appId,
      title: game.title,
      catalogId: game.matched_catalog_id ?? null,
      installDir: game.install_dir || null,
      exePath: game.exe_path ?? null,
      forceRefresh,
    })
    .then((pool) => {
      if (pool && (pool.wallpapers.length > 0 || pool.icon_url || pool.header_url)) {
        saveArtPoolEntry(key, pool);
        // Also populate legacy resolvedArt cache so any existing portrait/logo readers stay in sync
        saveResolvedArt(key, {
          appid: pool.appid,
          portrait_url: pool.icon_url,
          header_url: pool.header_url,
          hero_url: pool.wallpapers[0]?.url ?? null,
          logo_url: pool.logo_url,
          hero_urls: pool.wallpapers.map((w) => w.url),
          wallpapers: pool.wallpapers,
          update_fingerprint: pool.update_fingerprint,
          update_title: pool.update_title,
          has_fresh_update: pool.has_fresh_update,
        });

        // If a fresh official game update arrived and user did not pin/upload custom art,
        // automatically spotlight slot #0 (newest official update art) right away!
        const rot = readRotationMap()[game.id];
        const hasCustom = Boolean(getCustomWallpaper(game.id));
        if (
          pool.has_fresh_update &&
          pool.update_fingerprint &&
          (!rot || rot.lastUpdateFingerprint !== pool.update_fingerprint) &&
          !hasCustom &&
          !rot?.pinnedUrl
        ) {
          writeRotationState(game.id, {
            lastIndex: 0,
            lastSessionId: SESSION_LAUNCH_ID,
            pinnedUrl: null,
            autoRotate: false,
            lastUpdateFingerprint: pool.update_fingerprint,
          });
        }
      }
      return pool;
    })
    .catch(() => existing)
    .finally(() => {
      artPoolInFlight.delete(inflightKey);
    });

  artPoolInFlight.set(inflightKey, promise);
  return promise;
}

interface LivePublisherArtEntry {
  portraitUrl?: string;
  heroUrl?: string;
}

interface LivePublisherArtCache {
  dayKey: string;
  entries: Record<string, LivePublisherArtEntry>;
}

let liveArtOffline = false;
let liveArtSyncStarted = false;
let liveArtMemory: Record<string, LivePublisherArtEntry> | null = null;

export function setOfflineArtworkMode(offline: boolean): void {
  liveArtOffline = offline;
  emitArtUpdate();
}

function readLivePublisherArtMap(): Record<string, LivePublisherArtEntry> {
  if (liveArtMemory) return liveArtMemory;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LIVE_ART_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LivePublisherArtCache;
    if (parsed && parsed.entries && typeof parsed.entries === "object") {
      liveArtMemory = parsed.entries;
      return liveArtMemory;
    }
  } catch {
    // ignore corrupt cache
  }
  return {};
}

function saveLivePublisherArtMap(
  dayKey: string,
  entries: Record<string, LivePublisherArtEntry>
): void {
  liveArtMemory = entries;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LIVE_ART_STORAGE_KEY, JSON.stringify({ dayKey, entries }));
  } catch {
    // ignore storage quota
  }
  emitArtUpdate();
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  if (typeof fetch === "undefined") return null;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Quietly refreshes seasonal/update icons and wallpapers for non-Steam live-service titles
 * (Genshin Impact via official HoYoPlay API, Fortnite via Epic live CDN feed, Valorant via Valorant API)
 * once per day in the background so BOTH tile icons and wallpapers update automatically on new patches.
 */
export function ensureLivePublisherArtSynced(): void {
  if (typeof window === "undefined" || liveArtSyncStarted || liveArtOffline) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  // In the Tauri desktop app, Rust artwork.rs fetches HoYoPlay/Fortnite/Valorant/LoL natively via curl
  // with zero browser CORS restrictions; avoid noisy cross-origin browser fetch errors on localhost previews.
  if (!("__TAURI_INTERNALS__" in window)) {
    liveArtSyncStarted = true;
    return;
  }
  const today = getDailyCacheBuster();
  try {
    const raw = window.localStorage.getItem(LIVE_ART_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LivePublisherArtCache;
      if (parsed.entries?.["valorant"]?.heroUrl?.includes("valorant-api.com/maps")) {
        delete parsed.entries["valorant"];
        saveLivePublisherArtMap(parsed.dayKey || today, parsed.entries);
      }
      if (parsed.dayKey === today && parsed.entries && Object.keys(parsed.entries).length >= 1) {
        liveArtMemory = parsed.entries;
        liveArtSyncStarted = true;
        return;
      }
    }
  } catch {
    // proceed to refresh
  }
  liveArtSyncStarted = true;

  void (async () => {
    const next: Record<string, LivePublisherArtEntry> = { ...readLivePublisherArtMap() };
    let changed = false;

    const [hoyo] = await Promise.all([
      fetchJsonWithTimeout<{
        data?: {
          game_info_list?: Array<{
            game?: { biz?: string };
            backgrounds?: Array<{ background?: { url?: string } }>;
          }>;
        };
      }>(
        "https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getAllGameBasicInfo?launcher_id=VYTpXlbWo8"
      ),
    ]);

    const genshin = hoyo?.data?.game_info_list?.find((g) => g.game?.biz === "hk4e_global");
    const giBg = genshin?.backgrounds?.[0]?.background?.url;
    if (giBg) {
      // Keep clean bundled vertical portrait icon; ONLY update full-bleed version background!
      next["genshin-impact"] = {
        heroUrl: giBg,
      };
      changed = true;
    }

    // Purge any stale Valorant overhead map URL so Valorant always uses crisp Agent key art
    if (next["valorant"]?.heroUrl?.includes("valorant-api.com/maps")) {
      delete next["valorant"];
      changed = true;
    }

    if (changed) {
      saveLivePublisherArtMap(today, next);
    }
  })();
}

let customWallpaperMemory: Record<string, string> | null = null;

function loadCustomWallpaperMap(): Record<string, string> {
  if (customWallpaperMemory) return customWallpaperMemory;
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CUSTOM_WALLPAPER_STORAGE_KEY);
    if (!raw) {
      customWallpaperMemory = {};
      return customWallpaperMemory;
    }
    const parsed = JSON.parse(raw);
    customWallpaperMemory = parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
    return customWallpaperMemory;
  } catch {
    customWallpaperMemory = {};
    return customWallpaperMemory;
  }
}

export function getCustomWallpaper(gameId: string | undefined | null): string | null {
  if (!gameId) return null;
  const map = loadCustomWallpaperMap();
  return map[gameId] ?? null;
}

export function setCustomWallpaper(gameId: string, urlOrDataUri: string): void {
  if (typeof window === "undefined") return;
  const map = { ...loadCustomWallpaperMap(), [gameId]: urlOrDataUri };
  customWallpaperMemory = map;
  try {
    window.localStorage.setItem(CUSTOM_WALLPAPER_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage quota exceeded - keep session copy best-effort
  }
  window.dispatchEvent(new CustomEvent(CUSTOM_WALLPAPER_EVENT, { detail: { gameId } }));
}

export function clearCustomWallpaper(gameId: string): void {
  if (typeof window === "undefined") return;
  const map = { ...loadCustomWallpaperMap() };
  delete map[gameId];
  customWallpaperMemory = map;
  try {
    window.localStorage.setItem(CUSTOM_WALLPAPER_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  // Also unpin any previously pinned pool wallpaper when resetting to default auto-rotate
  const rotMap = readRotationMap();
  if (rotMap[gameId]) {
    writeRotationState(
      gameId,
      { ...rotMap[gameId], pinnedUrl: null, autoRotate: true },
      false
    );
  }
  window.dispatchEvent(new CustomEvent(CUSTOM_WALLPAPER_EVENT, { detail: { gameId } }));
}

export function useCustomWallpaperVersion(): number {
  const [ver, setVer] = useState(0);
  useEffect(() => {
    ensureLivePublisherArtSynced();
    const handler = () => setVer((v) => v + 1);
    window.addEventListener(CUSTOM_WALLPAPER_EVENT, handler);
    window.addEventListener(LIVE_ART_EVENT, handler);
    return () => {
      window.removeEventListener(CUSTOM_WALLPAPER_EVENT, handler);
      window.removeEventListener(LIVE_ART_EVENT, handler);
    };
  }, []);
  return ver;
}

function getDailyCacheBuster(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

const BUNDLED_LOCAL_APP_IDS = new Set([
  "730",
  "1091500",
  "1245620",
  "1551360",
  "1240440",
  "1888160",
  "292030",
  "814380",
  "2358720",
  "252950",
  "1172470",
  "431960",
  "3983810",
]);

const BUNDLED_CUSTOM_SLUGS = new Set([
  "valorant",
  "fortnite",
  "genshin-impact",
  "roblox",
  "teamfight-tactics",
  "minecraft",
  "overwatch-2",
  "league-of-legends",
]);

const CUSTOM_SLUG_ALIASES: Record<string, string> = {
  valorant: "valorant",
  "valorant riot": "valorant",
  "league of legends": "league-of-legends",
  lol: "league-of-legends",
  "teamfight tactics": "teamfight-tactics",
  tft: "teamfight-tactics",
  fortnite: "fortnite",
  "genshin impact": "genshin-impact",
  genshin: "genshin-impact",
  roblox: "roblox",
  "roblox player": "roblox",
  minecraft: "minecraft",
  "minecraft launcher": "minecraft",
  overwatch: "overwatch-2",
  "overwatch 2": "overwatch-2",
};

const STEAM_APP_IDS: Record<string, string> = {
  "cyberpunk 2077": "1091500",
  cyberpunk: "1091500",
  "elden ring": "1245620",
  "forza horizon 5": "1551360",
  "forza horizon 4": "1293830",
  "halo infinite": "1240440",
  "armored core vi fires of rubicon": "1888160",
  "armored core vi": "1888160",
  "baldur's gate 3": "1086940",
  "baldurs gate 3": "1086940",
  "red dead redemption 2": "1174180",
  "grand theft auto v": "271590",
  "grand theft auto 5": "271590",
  "gta v": "271590",
  "gta 5": "271590",
  "grand theft auto san andreas": "12120",
  "the witcher 3 wild hunt": "292030",
  "the witcher 3": "292030",
  "helldivers 2": "553850",
  "counter strike 2": "730",
  cs2: "730",
  "apex legends": "1172470",
  "call of duty black ops 6": "1938090",
  "call of duty": "1938090",
  "sekiro shadows die twice": "814380",
  "god of war": "1593500",
  "god of war ragnarok": "2322010",
  "marvels spider man remastered": "1817070",
  "spider man remastered": "1817070",
  "marvels spider man miles morales": "1817190",
  "ghost of tsushima": "2215430",
  "black myth wukong": "2358720",
  "hollow knight": "367520",
  hades: "1145360",
  "hades ii": "1145350",
  "rocket league": "252950",
  "hogwarts legacy": "990080",
  "monster hunter world": "582010",
  "monster hunter wilds": "2246340",
  "destiny 2": "1085660",
  skyrim: "489830",
  "the elder scrolls v skyrim": "489830",
  starfield: "1716740",
  "resident evil 4": "2050650",
  "resident evil 2": "883710",
  "resident evil village": "1196590",
  "street fighter 6": "1364780",
  "tekken 8": "1778820",
  "mortal kombat 1": "1971870",
  palworld: "1623730",
  "doom eternal": "782330",
  "persona 5 royal": "1687950",
  "final fantasy vii remake": "1462040",
  "final fantasy xvi": "2515020",
  "stardew valley": "413150",
  "no mans sky": "275850",
  "sea of thieves": "1172620",
  "fallout 4": "377160",
  "tom clancys rainbow six siege": "359550",
  "rainbow six siege": "359550",
  "the spike cross": "3983810",
  "wallpaper engine": "431960",
  "dark souls iii": "374320",
  "the last of us part i": "1888930",
  "horizon zero dawn": "1151640",
  "horizon forbidden west": "2420110",
  "assassins creed valhalla": "2208920",
  "assassins creed odyssey": "812140",
  "assassins creed mirage": "3035570",
  "devil may cry 5": "601150",
  "lies of p": "1627720",
  "need for speed unbound": "1846380",
  "need for speed heat": "1222680",
  "ea sports fc 24": "2195250",
  "ea sports fc 25": "2669320",
  "dota 2": "570",
  "overwatch 2": "2357570",
  "euro truck simulator 2": "227300",
  "beamng drive": "284160",
  "assetto corsa": "244210",
  "dirt rally 2 0": "690790",
  "f1 24": "2488620",
  terraria: "105600",
  cuphead: "268910",
  subnautica: "264710",
  "lethal company": "1966720",
  phasmophobia: "739630",
  "naraka bladepoint": "1203220",
  warframe: "230410",
  "path of exile": "238960",
  rust: "252490",
  "pubg battlegrounds": "578080",
  "dead by daylight": "381210",
};

function normTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[:'".,!?()-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveCustomSlug(game: GameEntry): string | null {
  const norm = normTitle(game.title);
  if (CUSTOM_SLUG_ALIASES[norm]) return CUSTOM_SLUG_ALIASES[norm];
  if (game.matched_catalog_id) {
    const slug = game.matched_catalog_id.toLowerCase().trim();
    if (BUNDLED_CUSTOM_SLUGS.has(slug)) return slug;
    const slugNorm = normTitle(slug.replace(/-/g, " "));
    if (CUSTOM_SLUG_ALIASES[slugNorm]) return CUSTOM_SLUG_ALIASES[slugNorm];
  }
  for (const [key, slug] of Object.entries(CUSTOM_SLUG_ALIASES)) {
    if (key.length >= 5 && (norm.includes(key) || key.includes(norm))) {
      return slug;
    }
  }
  return null;
}

export function resolveSteamAppId(game: GameEntry): string | null {
  const idMatch = /^steam-(\d+)$/i.exec(game.id.trim());
  if (idMatch) return idMatch[1];

  const norm = normTitle(game.title);
  if (STEAM_APP_IDS[norm]) return STEAM_APP_IDS[norm];

  if (game.matched_catalog_id) {
    const slugNorm = normTitle(game.matched_catalog_id.replace(/-/g, " "));
    if (STEAM_APP_IDS[slugNorm]) return STEAM_APP_IDS[slugNorm];
  }

  for (const [key, appId] of Object.entries(STEAM_APP_IDS)) {
    if (key.length >= 4 && (norm.includes(key) || key.includes(norm))) {
      return appId;
    }
  }
  return null;
}

export interface GameCoverUrls {
  customHeroUrl: string | null;
  bundledPortraitUrl: string | null;
  bundledHeroUrl: string | null;
  localPortraitUrl: string | null;
  localHeroUrl: string | null;
  localLogoUrl: string | null;
  liveServicePortraitUrl: string | null;
  liveServiceHeroUrl: string | null;
  resolvedPortraitUrl: string | null;
  resolvedHeaderUrl: string | null;
  resolvedHeroUrl: string | null;
  rotatedHeroUrl: string | null;
  portraitUrl: string | null;
  capsuleUrl: string | null;
  capsuleWideUrl: string | null;
  headerUrl: string | null;
  heroUrl: string | null;
  logo2xUrl: string | null;
  logoUrl: string | null;
  extractedIconUrl: string | null;
}

function isExtractedExeIcon(uri: string | null | undefined): boolean {
  return Boolean(uri && uri.startsWith("data:image/png;base64,") && uri.length < 120_000);
}

/**
 * Returns the deduplicated, up-to-10 wallpaper pool for a game:
 * - Official Update / Live / Store art first
 * - Bundled 4K WebP preserved right inside the pool so favorites like CS2 Talon stay in rotation
 * - Top-rated 4K Community fanmade wallpapers filling out up to 10 unique images
 */
export function getGameWallpaperPool(game: GameEntry): GameWallpaperItem[] {
  const customSlug = resolveCustomSlug(game);
  const appId = resolveSteamAppId(game);
  const pool = getGameArtPool(game);
  const effectiveAppId = appId || pool?.appid || null;
  const hasBundledSteam = effectiveAppId ? BUNDLED_LOCAL_APP_IDS.has(effectiveAppId) : false;

  const bundledHeroUrl = customSlug
    ? `/game-icons/${customSlug}-hero.webp`
    : hasBundledSteam && effectiveAppId
      ? `/game-icons/${effectiveAppId}-hero.webp`
      : null;

  const items: GameWallpaperItem[] = [];
  const seen = new Set<string>();
  const pushUnique = (item: GameWallpaperItem) => {
    if (items.length >= MAX_POOL_WALLPAPERS) return;
    const canon = item.url.split("?")[0].toLowerCase();
    if (!canon || seen.has(canon)) return;
    seen.add(canon);
    items.push(item);
  };

  const remoteWallpapers = pool?.wallpapers ?? [];
  const hasFreshUpdate = Boolean(pool?.has_fresh_update);

  // If a fresh official update arrived, put official_update items at slot #0 before bundled 4K!
  if (hasFreshUpdate) {
    for (const w of remoteWallpapers) {
      if (w.source_kind === "official_update" || w.source_kind === "official_live") {
        pushUnique(w);
      }
    }
  }

  // Always preserve bundled 4K WebP inside the pool (slot #0 on default first launch for 0 ms load!)
  if (bundledHeroUrl) {
    pushUnique({
      url: bundledHeroUrl,
      thumb_url: bundledHeroUrl,
      source_kind: "bundled4k",
      width: 3840,
      height: 2160,
      label: "Bundled 4K Signature Art",
      added_epoch: 0,
    });
  }

  for (const w of remoteWallpapers) {
    pushUnique(w);
  }

  // Include local Steam librarycache hero if we still have room
  if (game.hero_data_uri) {
    pushUnique({
      url: game.hero_data_uri,
      thumb_url: game.hero_data_uri,
      source_kind: "official_store",
      width: 1920,
      height: 620,
      label: "Local Steam Hero",
      added_epoch: 0,
    });
  }

  return items;
}

/**
 * Resolves the active wallpaper for this launch session with no-repeat rotation across app launches.
 * Never overrides user custom uploads or pinned wallpapers.
 */
export function getGameWallpaperStatus(game: GameEntry): GameWallpaperStatus {
  const customUrl = getCustomWallpaper(game.id);
  const poolData = getGameArtPool(game);
  const pool = getGameWallpaperPool(game);
  const rotMap = readRotationMap();
  const existing = rotMap[game.id];

  if (customUrl) {
    return {
      activeUrl: customUrl,
      activeIndex: -1,
      total: pool.length,
      pinnedUrl: existing?.pinnedUrl ?? null,
      autoRotate: existing?.autoRotate ?? true,
      customUrl,
      updateTitle: poolData?.update_title ?? null,
      hasFreshUpdate: Boolean(poolData?.has_fresh_update),
    };
  }

  if (pool.length === 0) {
    return {
      activeUrl: null,
      activeIndex: 0,
      total: 0,
      pinnedUrl: existing?.pinnedUrl ?? null,
      autoRotate: existing?.autoRotate ?? true,
      customUrl: null,
      updateTitle: poolData?.update_title ?? null,
      hasFreshUpdate: Boolean(poolData?.has_fresh_update),
    };
  }

  const autoRotate = existing?.autoRotate ?? false;
  const pinnedUrl = existing?.pinnedUrl ?? null;

  if (pinnedUrl) {
    const idx = pool.findIndex((w) => w.url === pinnedUrl);
    return {
      activeUrl: pinnedUrl,
      activeIndex: idx >= 0 ? idx : 0,
      total: pool.length,
      pinnedUrl,
      autoRotate,
      customUrl: null,
      updateTitle: poolData?.update_title ?? null,
      hasFreshUpdate: Boolean(poolData?.has_fresh_update),
    };
  }

  let activeIdx = existing?.lastIndex ?? 0;
  if (activeIdx < 0 || activeIdx >= pool.length) {
    activeIdx = 0;
  }

  // Advance by +1 once per new app launch when autoRotate is enabled and pool has >1 wallpapers
  if (existing && existing.lastSessionId !== SESSION_LAUNCH_ID && autoRotate && pool.length > 1) {
    activeIdx = (activeIdx + 1) % pool.length;
    writeRotationState(
      game.id,
      {
        lastIndex: activeIdx,
        lastSessionId: SESSION_LAUNCH_ID,
        pinnedUrl: null,
        autoRotate,
        lastUpdateFingerprint: poolData?.update_fingerprint ?? existing.lastUpdateFingerprint,
      },
      false
    );
  } else if (!existing) {
    writeRotationState(
      game.id,
      {
        lastIndex: 0,
        lastSessionId: SESSION_LAUNCH_ID,
        pinnedUrl: null,
        autoRotate: false,
        lastUpdateFingerprint: poolData?.update_fingerprint ?? "",
      },
      false
    );
  }

  return {
    activeUrl: pool[activeIdx]?.url ?? pool[0]?.url ?? null,
    activeIndex: activeIdx,
    total: pool.length,
    pinnedUrl: null,
    autoRotate,
    customUrl: null,
    updateTitle: poolData?.update_title ?? null,
    hasFreshUpdate: Boolean(poolData?.has_fresh_update),
  };
}

export function pinGameWallpaper(game: GameEntry, url: string): void {
  const pool = getGameWallpaperPool(game);
  const idx = Math.max(
    0,
    pool.findIndex((w) => w.url === url)
  );
  const existing = readRotationMap()[game.id];
  // Clear any uploaded custom override so the pinned gallery wallpaper takes effect immediately
  const customMap = loadCustomWallpaperMap();
  if (customMap[game.id]) {
    delete customMap[game.id];
    try {
      window.localStorage.setItem(CUSTOM_WALLPAPER_STORAGE_KEY, JSON.stringify(customMap));
    } catch {
      // ignore
    }
  }
  writeRotationState(game.id, {
    lastIndex: idx,
    lastSessionId: SESSION_LAUNCH_ID,
    pinnedUrl: url,
    autoRotate: existing?.autoRotate ?? true,
    lastUpdateFingerprint: existing?.lastUpdateFingerprint ?? "",
  });
  scheduleBackgroundPrefetch([url]);
}

export function unpinGameWallpaper(game: GameEntry): void {
  const existing = readRotationMap()[game.id];
  writeRotationState(game.id, {
    lastIndex: existing?.lastIndex ?? 0,
    lastSessionId: SESSION_LAUNCH_ID,
    pinnedUrl: null,
    autoRotate: true,
    lastUpdateFingerprint: existing?.lastUpdateFingerprint ?? "",
  });
}

export function shuffleNextGameWallpaper(game: GameEntry): string | null {
  const pool = getGameWallpaperPool(game);
  if (pool.length === 0) return null;
  const existing = readRotationMap()[game.id];
  const curIdx = existing?.lastIndex ?? 0;
  const nextIdx = (curIdx + 1) % pool.length;
  // Clear custom override when user explicitly shuffles the gallery
  const customMap = loadCustomWallpaperMap();
  if (customMap[game.id]) {
    delete customMap[game.id];
    try {
      window.localStorage.setItem(CUSTOM_WALLPAPER_STORAGE_KEY, JSON.stringify(customMap));
    } catch {
      // ignore
    }
  }
  writeRotationState(game.id, {
    lastIndex: nextIdx,
    lastSessionId: SESSION_LAUNCH_ID,
    pinnedUrl: null,
    autoRotate: existing?.autoRotate ?? true,
    lastUpdateFingerprint: existing?.lastUpdateFingerprint ?? "",
  });
  const nextUrl = pool[nextIdx]?.url ?? null;
  const upcomingUrl = pool[(nextIdx + 1) % pool.length]?.url ?? null;
  scheduleBackgroundPrefetch([nextUrl, upcomingUrl].filter((u): u is string => Boolean(u)));
  return nextUrl;
}

export function setGameAutoRotate(game: GameEntry, enabled: boolean): void {
  const existing = readRotationMap()[game.id];
  writeRotationState(game.id, {
    lastIndex: existing?.lastIndex ?? 0,
    lastSessionId: SESSION_LAUNCH_ID,
    pinnedUrl: enabled ? null : existing?.pinnedUrl ?? null,
    autoRotate: enabled,
    lastUpdateFingerprint: existing?.lastUpdateFingerprint ?? "",
  });
}

export function getGameCoverUrls(game: GameEntry): GameCoverUrls {
  const customHeroUrl = getCustomWallpaper(game.id);
  const customSlug = resolveCustomSlug(game);
  const appId = resolveSteamAppId(game);
  const resolvedMap = readResolvedArtMap();
  const resolvedKey = appId ? `app:${appId}` : `title:${game.title.trim().toLowerCase()}`;
  const resolved = resolvedMap[resolvedKey] ?? null;
  const pool = getGameArtPool(game);
  const effectiveAppId = appId || pool?.appid || resolved?.appid || null;
  const hasBundledSteam = effectiveAppId ? BUNDLED_LOCAL_APP_IDS.has(effectiveAppId) : false;
  const dayKey = getDailyCacheBuster();
  const livePublisherArt = customSlug ? readLivePublisherArtMap()[customSlug] : undefined;
  const base = effectiveAppId
    ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${effectiveAppId}`
    : null;

  const hasBundledSteamPortrait = hasBundledSteam && effectiveAppId !== "3983810";

  const bundledPortraitUrl = customSlug
    ? `/game-icons/${customSlug}-portrait.jpg`
    : hasBundledSteamPortrait && effectiveAppId
      ? `/game-icons/${effectiveAppId}-portrait.webp`
      : null;

  const bundledHeroUrl = customSlug
    ? `/game-icons/${customSlug}-hero.webp`
    : hasBundledSteam && effectiveAppId
      ? `/game-icons/${effectiveAppId}-hero.webp`
      : null;

  const status = getGameWallpaperStatus(game);
  const rotatedRaw = status.activeUrl;
  const rotatedHeroUrl = rotatedRaw
    ? getCachedArtworkDataUri(rotatedRaw) || rotatedRaw
    : null;

  const coverIsTinyExeIcon = isExtractedExeIcon(game.cover_data_uri);
  const logoIsTinyExeIcon = isExtractedExeIcon(game.logo_data_uri);
  const localPortraitUrl = !coverIsTinyExeIcon ? (game.cover_data_uri ?? null) : null;
  const extractedIconUrl = coverIsTinyExeIcon ? (game.cover_data_uri ?? null) : null;
  const localLogoUrl = !logoIsTinyExeIcon ? (game.logo_data_uri ?? null) : null;

  // Never overwrite clean bundled portraits with remote live-service banners unless a real game update arrived
  const hasFreshRemoteUpdate = Boolean(pool?.has_fresh_update);
  const upgradedIconUrl =
    hasFreshRemoteUpdate && pool?.icon_url ? pool.icon_url : null;

  return {
    customHeroUrl,
    bundledPortraitUrl,
    bundledHeroUrl,
    localPortraitUrl,
    localHeroUrl: game.hero_data_uri ?? null,
    localLogoUrl,
    liveServicePortraitUrl: upgradedIconUrl,
    liveServiceHeroUrl: livePublisherArt?.heroUrl ?? null,
    resolvedPortraitUrl: pool?.icon_url ?? resolved?.portrait_url ?? null,
    resolvedHeaderUrl: pool?.header_url ?? resolved?.header_url ?? null,
    resolvedHeroUrl: pool?.wallpapers?.[0]?.url ?? resolved?.hero_url ?? null,
    rotatedHeroUrl,
    portraitUrl: base
      ? `${base}/library_600x900_2x.jpg?v=${dayKey}`
      : livePublisherArt?.portraitUrl ?? null,
    capsuleUrl: base ? `${base}/library_600x900.jpg?v=${dayKey}` : null,
    capsuleWideUrl: base ? `${base}/capsule_616x353.jpg?v=${dayKey}` : null,
    headerUrl: base ? `${base}/header.jpg?v=${dayKey}` : null,
    heroUrl: base
      ? `${base}/library_hero_2x.jpg?v=${dayKey}`
      : livePublisherArt?.heroUrl ?? null,
    logo2xUrl: base ? `${base}/logo_2x.png?v=${dayKey}` : null,
    logoUrl: base ? `${base}/logo.png?v=${dayKey}` : null,
    extractedIconUrl,
  };
}

export function getPrimaryHeroUrl(game: GameEntry | null | undefined): string | null {
  if (!game) return null;
  const u = getGameCoverUrls(game);
  return (
    u.customHeroUrl ||
    u.rotatedHeroUrl ||
    u.bundledHeroUrl ||
    u.resolvedHeroUrl ||
    u.localHeroUrl ||
    u.liveServiceHeroUrl ||
    u.heroUrl ||
    u.localPortraitUrl ||
    u.bundledPortraitUrl ||
    u.resolvedHeaderUrl ||
    u.headerUrl ||
    null
  );
}

/**
 * Returns the ordered candidate hero URLs for a game (active rotated/pinned/custom wallpaper first,
 * followed by instant bundled/local/remote fallbacks so backdrop crossfade never flashes empty).
 */
export function getOrderedHeroCandidates(game: GameEntry): string[] {
  const u = getGameCoverUrls(game);
  const wpStatus = getGameWallpaperStatus(game);
  const poolData = getGameArtPool(game);
  const online =
    !liveArtOffline && (typeof navigator === "undefined" ? true : navigator.onLine !== false);
  const firstPoolKind = poolData?.wallpapers?.[0]?.source_kind;
  const hasLivePublisherUpdate =
    firstPoolKind === "official_update" || Boolean(u.liveServiceHeroUrl);

  // Clean priority:
  // 1. User's custom upload or explicitly pinned wallpaper
  // 2. Live-service official version updates (e.g. HoYoPlay Genshin / LoL patch splashes)
  // 3. Curated 16:9 4K local bundled hero (0ms local, zero 404s)
  // 4. Steam's own local official library_hero.jpg on disk (0ms local, auto-updated by Steam!)
  // 5. Verified official remote CDN key art (hashed 2x hero, store backdrop, etc.)
  const raw = [
    u.customHeroUrl,
    wpStatus.pinnedUrl,
    ...(online && hasLivePublisherUpdate ? [u.rotatedHeroUrl, u.liveServiceHeroUrl] : []),
    u.bundledHeroUrl,
    u.localHeroUrl,
    ...(online
      ? [
          u.rotatedHeroUrl,
          u.resolvedHeroUrl,
          u.heroUrl,
          u.liveServiceHeroUrl,
          u.resolvedHeaderUrl,
          u.headerUrl,
        ]
      : []),
    u.localPortraitUrl,
    u.bundledPortraitUrl,
  ];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const url of raw) {
    if (!url || seen.has(url)) continue;
    // Never render Steam's dark washed-out storepagebackground UI image as a wallpaper
    if (url.toLowerCase().includes("storepagebackground")) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

interface GameCoverArtProps {
  game: GameEntry;
  variant?: "portrait" | "header" | "hero" | "logo";
  style?: CSSProperties;
  crossOrigin?: "anonymous" | "use-credentials";
  onResolvedSrc?: (src: string | null) => void;
}

export function GameCoverArt({
  game,
  variant = "portrait",
  style,
  crossOrigin,
  onResolvedSrc,
}: GameCoverArtProps) {
  const customVer = useCustomWallpaperVersion();
  const urls = getGameCoverUrls(game);
  const appId = resolveSteamAppId(game);
  const online =
    !liveArtOffline && (typeof navigator === "undefined" ? true : navigator.onLine !== false);

  const rotatedIsLocal = Boolean(
    urls.rotatedHeroUrl &&
      (urls.rotatedHeroUrl.startsWith("/") || urls.rotatedHeroUrl.startsWith("data:"))
  );

  // Instant 0ms local/bundled asset layer.
  const instantLocalCandidates =
    variant === "hero"
      ? [
          urls.customHeroUrl,
          rotatedIsLocal ? urls.rotatedHeroUrl : null,
          urls.bundledHeroUrl,
          urls.localHeroUrl,
        ].filter((u, i, arr): u is string => Boolean(u) && arr.indexOf(u) === i)
      : variant === "logo"
        ? [urls.localLogoUrl].filter((u): u is string => Boolean(u))
        : [urls.bundledPortraitUrl, urls.localPortraitUrl].filter(
            (u, i, arr): u is string => Boolean(u) && arr.indexOf(u) === i
          );

  // Silent HD/4K upgrade layer:
  // - Honors rotated/pinned remote 4K wallpapers cleanly on top of bundled Frame-0 hero
  // - Auto-upgrades tile icons whenever official live-service/Steam update art changes
  const liveUpgradeUrl =
    online && !urls.customHeroUrl
      ? variant === "hero"
        ? !rotatedIsLocal && urls.rotatedHeroUrl
          ? urls.rotatedHeroUrl
          : urls.bundledHeroUrl
            ? null
            : urls.resolvedHeroUrl || urls.heroUrl
        : variant === "portrait" || variant === "header"
          ? urls.liveServicePortraitUrl
          : null
      : null;

  // Fallback chain used when no instant local/bundled artwork exists
  const remoteCandidates =
    variant === "hero"
      ? [
          ...(online
            ? [
                urls.rotatedHeroUrl,
                urls.resolvedHeroUrl,
                urls.heroUrl,
                urls.liveServiceHeroUrl,
                urls.resolvedHeaderUrl,
                urls.headerUrl,
              ]
            : []),
          urls.localPortraitUrl,
          urls.bundledPortraitUrl,
        ].filter((u, i, arr): u is string => Boolean(u) && arr.indexOf(u) === i)
      : variant === "logo"
        ? [...(online ? [urls.logo2xUrl, urls.logoUrl] : [])].filter((u): u is string =>
            Boolean(u)
          )
        : [
            ...(online
              ? [
                  urls.liveServicePortraitUrl,
                  urls.resolvedPortraitUrl,
                  urls.portraitUrl,
                  urls.capsuleUrl,
                  urls.resolvedHeaderUrl,
                  urls.capsuleWideUrl,
                  urls.headerUrl,
                  urls.heroUrl,
                ]
              : []),
            urls.localHeroUrl,
            urls.extractedIconUrl,
          ].filter((u, i, arr): u is string => Boolean(u) && arr.indexOf(u) === i);

  const [localIdx, setLocalIdx] = useState(0);
  const [remoteIdx, setRemoteIdx] = useState(0);
  const [remoteLoadedUrl, setRemoteLoadedUrl] = useState<string | null>(null);
  const [upgradeLoadedUrl, setUpgradeLoadedUrl] = useState<string | null>(null);
  const remoteImgRef = useRef<HTMLImageElement | null>(null);

  const localSig = instantLocalCandidates.join("|");
  const remoteSig = remoteCandidates.join("|");

  // Resolve official update key art quietly only when no bundled/local art exists
  useEffect(() => {
    if (!online || variant === "logo") return;
    if (instantLocalCandidates.length === 0 && !urls.resolvedPortraitUrl && !urls.resolvedHeroUrl) {
      requestStoreArtResolution(appId, game.title);
    }
  }, [
    online,
    variant,
    game.id,
    appId,
    game.title,
    instantLocalCandidates.length,
    urls.resolvedPortraitUrl,
    urls.resolvedHeroUrl,
  ]);

  useEffect(() => {
    setLocalIdx(0);
  }, [game.id, variant, localSig, customVer]);

  useEffect(() => {
    setRemoteIdx(0);
    setRemoteLoadedUrl(null);
  }, [game.id, variant, remoteSig]);

  useEffect(() => {
    if (!liveUpgradeUrl) {
      setUpgradeLoadedUrl(null);
    }
  }, [game.id, variant, liveUpgradeUrl]);

  const activeLocalUrl = instantLocalCandidates[localIdx] ?? null;
  const activeRemoteUrl = !activeLocalUrl ? (remoteCandidates[remoteIdx] ?? null) : null;

  useEffect(() => {
    const el = remoteImgRef.current;
    if (!el || !activeRemoteUrl) return;
    if (el.complete) {
      if (el.naturalWidth > 0 && el.naturalHeight > 0) {
        setRemoteLoadedUrl(activeRemoteUrl);
      } else {
        setRemoteIdx((prev) => prev + 1);
      }
    }
  }, [activeRemoteUrl]);

  const effectiveResolvedUrl =
    (liveUpgradeUrl && upgradeLoadedUrl === liveUpgradeUrl ? liveUpgradeUrl : null) ||
    activeLocalUrl ||
    (activeRemoteUrl && remoteLoadedUrl === activeRemoteUrl ? activeRemoteUrl : null);

  useEffect(() => {
    onResolvedSrc?.(effectiveResolvedUrl);
  }, [effectiveResolvedUrl, onResolvedSrc]);

  if (variant === "logo" && !activeLocalUrl && !activeRemoteUrl) {
    return null;
  }

  const initials = game.title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  const remoteReady = Boolean(activeRemoteUrl && remoteLoadedUrl === activeRemoteUrl);
  const upgradeReady = Boolean(liveUpgradeUrl && upgradeLoadedUrl === liveUpgradeUrl);
  const hasVisibleArt = Boolean(activeLocalUrl || remoteReady);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        background:
          variant === "logo"
            ? "transparent"
            : `radial-gradient(circle at 28% 24%, ${game.accent_hex}88 0%, #121D3D 58%, #080E22 100%)`,
        ...style,
      }}
    >
      {variant !== "logo" && !hasVisibleArt && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: 12,
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: "rgba(255,255,255,0.14)",
              border: "1px solid rgba(255,255,255,0.22)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "var(--font-display)",
              fontSize: 13,
              fontWeight: 700,
              color: "#FFFFFF",
            }}
          >
            {initials || "PC"}
          </div>
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 13.5,
              fontWeight: 700,
              color: "#F4F7FD",
              lineHeight: 1.2,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {game.title}
          </div>
        </div>
      )}

      {activeLocalUrl && (
        <img
          key={activeLocalUrl}
          src={activeLocalUrl}
          alt={game.title}
          crossOrigin={crossOrigin}
          loading="eager"
          decoding="sync"
          referrerPolicy="no-referrer"
          onError={() => setLocalIdx((prev) => prev + 1)}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            display: "block",
            objectFit: variant === "logo" ? "contain" : "cover",
          }}
        />
      )}

      {activeLocalUrl && liveUpgradeUrl && liveUpgradeUrl !== activeLocalUrl && (
        <img
          key={liveUpgradeUrl}
          src={liveUpgradeUrl}
          alt=""
          aria-hidden="true"
          crossOrigin={crossOrigin}
          loading="eager"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth > 0 && e.currentTarget.naturalHeight > 0) {
              setUpgradeLoadedUrl(liveUpgradeUrl);
            }
          }}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            display: "block",
            objectFit: "cover",
            opacity: upgradeReady ? 1 : 0,
            transition: "opacity 280ms ease-out",
            pointerEvents: "none",
          }}
        />
      )}

      {activeRemoteUrl && (
        <img
          key={activeRemoteUrl}
          ref={remoteImgRef}
          src={activeRemoteUrl}
          alt={game.title}
          crossOrigin={crossOrigin}
          loading="eager"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth > 0 && e.currentTarget.naturalHeight > 0) {
              setRemoteLoadedUrl(activeRemoteUrl);
            } else {
              setRemoteIdx((prev) => prev + 1);
            }
          }}
          onError={() => {
            if (online && !urls.resolvedPortraitUrl && !urls.resolvedHeaderUrl) {
              requestStoreArtResolution(appId, game.title);
            }
            setRemoteIdx((prev) => prev + 1);
          }}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            display: "block",
            objectFit: variant === "logo" ? "contain" : "cover",
            opacity: remoteReady ? 1 : 0,
            transition: "opacity 200ms ease-out",
          }}
        />
      )}
    </div>
  );
}
