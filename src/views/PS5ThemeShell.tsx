import { memo, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  backend,
  buildHapticsConfigPayload,
  buildPcModeConfigPayload,
  buildStudioApplyPayload,
  isGameSirModel,
  type CommunityItem,
  type DailyGamePick,
  type DiscordRpcStatus,
  type DiscoveryPreset,
  type ForegroundGameMatch,
  type GameEntry,
  type GuideDaemonConfig,
  type IdentityVaultProfile,
  type NewsDispatchItem,
  type NewsroomFeedResponse,
  type PlayerSlot,
  type UpdateCheckResult,
} from "../bridge";
import { playCue } from "../audio";
import { tr, type AppLang } from "../i18n";
import { type StudioTabId } from "./StudioShell";
import {
  GameCoverArt,
  getGameCoverUrls,
  isImagePredecoded,
} from "../lib/gameCovers";
import { GameWallpaperModal } from "../components/GameWallpaperModal";
import { KeyBadge } from "./ControllerZone";
import { PS5Backdrop } from "../components/PS5Backdrop";
import { formatSlotPillShort, formatSlotTransport } from "../components/HardwareRender";
import { UpdateBanner } from "../components/UpdateBanner";
import { InAppVideoPlayerModal } from "../components/InAppVideoPlayerModal";
import { UnsavedChangesModal } from "../components/UnsavedChangesModal";
import { CommunityPage } from "./studio/SetupsCommunityMousePages";
import { useEscapeLayer } from "../lib/escapeStack";
import { toggleManualFocusMode, useFocusModeState } from "../lib/focusMode";
import {
  countStudioConfigDiffs,
  switchEdgeBank,
  type EdgeSlotIndex,
  type StudioConfigState,
} from "./studio/studioConfig";
import {
  buildGameSirFullApplyPayload,
  loadGameSirWorkspace,
  reportRateCodeToHz,
  saveGameSirWorkspace,
  type GameSirBankNumber,
} from "../lib/gamesirStorage";
import {
  getVisiblePs5StudioTabs,
  PS5StudioWorkspace,
  type PS5StudioCategory,
} from "./ps5/PS5StudioWorkspace";
import { HorizonNewsHub, HorizonRainmeterGreeting } from "./ps5/PS5NewsAndGreeting";
import { PS5SettingsView } from "./ps5/PS5SettingsView";
import { PS5ControlCenter } from "./ps5/PS5ControlCenter";
import { PS5BottomControllerDock } from "./ps5/PS5BottomControllerDock";
import { HorizonSupportWidget } from "./ps5/HorizonSupportWidget";

export type PS5Section = "games" | "controllers" | "studio" | "community";

export const HIDDEN_GAMES_STORAGE_KEY = "voltgeist_hidden_games_v1";

function loadHiddenGameIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HIDDEN_GAMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveHiddenGameIds(ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HIDDEN_GAMES_STORAGE_KEY, JSON.stringify(ids));
    window.dispatchEvent(new CustomEvent("x20-hidden-games-updated"));
  } catch {
    // ignore storage errors
  }
}

interface PS5ThemeShellProps {
  section: PS5Section;
  onSelectSection: (section: PS5Section) => void;
  slots: PlayerSlot[];
  activeSlot: PlayerSlot | null;
  studioTab: StudioTabId;
  onSelectStudioTab: (tab: StudioTabId) => void;
  flipped: boolean;
  onToggleFlip: () => void;
  clock: string;
  clock24h?: boolean;
  onToggleClockFormat?: () => void;
  horizonNavEvent?: {
    seq: number;
    kind: "left" | "right" | "enter" | "shoulderLeft" | "shoulderRight";
  } | null;
  muted: boolean;
  onToggleMuted: () => void;
  games: GameEntry[];
  currentlyPlaying?: ForegroundGameMatch | null;
  dailyPick: DailyGamePick | null;
  presets: DiscoveryPreset[];
  studioConfig: StudioConfigState;
  onUpdateConfig: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onApplyConfig: () => void;
  onFocusPlayer: (slotIndex: number) => void;
  onOpenPickerForSlot: (slotIndex: number) => void;
  onScanLiveControllers: () => void;
  onChangeColor: (slotIndex: number) => void;
  onRemoveSlot: (slotIndex: number) => void;
  onToggleEco: (slotIndex: number) => void;
  onOpenEcoDetails: () => void;
  onRescanGames: () => void;
  onAddGameExe: (exePath: string, title?: string) => Promise<void>;
  onAddGameFolder: (folderPath: string) => Promise<void>;
  onRollDaily: () => void;
  onFuzzyAddGame: (query: string) => Promise<void>;
  onSelectTheme: (theme: "v027" | "ps5") => void;
  autoUpdate: boolean;
  introAtLaunch: boolean;
  offlineMode: boolean;
  updateInfo: UpdateCheckResult | null;
  checkingUpdates: boolean;
  onOpenUpdateModal: () => void;
  onCheckUpdatesNow: () => void;
  onToggleAutoUpdate: () => void;
  onToggleIntroAtLaunch: () => void;
  onToggleOfflineMode: () => void;
  applyFeedback?: string | null;
  language?: string;
  onCycleLanguage?: () => void;
  onSelectLanguage?: (lang: AppLang) => void;
  guideControlSignal?: number;
  initialIdentity?: IdentityVaultProfile | null;
  onIdentityChange?: (id: IdentityVaultProfile | null) => void;
  onReplayIntro?: () => void;
  discordEnabled?: boolean;
  discordTrackGames?: boolean;
  discordClientId?: string;
  discordStatus?: DiscordRpcStatus | null;
  trayPopoverMode?: boolean;
  guideDaemonConfig?: GuideDaemonConfig;
  onUpdateGuideDaemonConfig?: (patch: Partial<GuideDaemonConfig>) => void;
  onToggleDiscord?: () => void;
  onToggleDiscordTrackGames?: () => void;
  onChangeDiscordClientId?: (id: string) => void;
  onToggleTrayPopoverMode?: () => void;
  onPreviewTrayPopover?: () => void;
}

export function PS5ThemeShell({
  section,
  onSelectSection,
  slots,
  activeSlot,
  studioTab: _studioTab,
  onSelectStudioTab,
  clock,
  clock24h = true,
  onToggleClockFormat,
  horizonNavEvent,
  muted,
  onToggleMuted,
  games,
  currentlyPlaying = null,
  dailyPick,
  presets,
  studioConfig,
  onUpdateConfig,
  onApplyConfig,
  onFocusPlayer,
  onOpenPickerForSlot,
  onScanLiveControllers,
  onChangeColor,
  onRemoveSlot,
  onToggleEco,
  onOpenEcoDetails,
  onRescanGames,
  onAddGameExe,
  onAddGameFolder,
  onFuzzyAddGame,
  onSelectTheme,
  autoUpdate,
  introAtLaunch,
  offlineMode,
  updateInfo,
  checkingUpdates,
  onOpenUpdateModal,
  onCheckUpdatesNow,
  onToggleAutoUpdate,
  onToggleIntroAtLaunch,
  onToggleOfflineMode,
  applyFeedback,
  language = "EN",
  onSelectLanguage,
  guideControlSignal = 0,
  initialIdentity = null,
  onIdentityChange,
  onReplayIntro,
  discordEnabled = true,
  discordTrackGames = true,
  discordClientId = "",
  discordStatus = null,
  trayPopoverMode = true,
  guideDaemonConfig,
  onUpdateGuideDaemonConfig,
  onToggleDiscord,
  onToggleDiscordTrackGames,
  onChangeDiscordClientId,
  onToggleTrayPopoverMode,
  onPreviewTrayPopover,
}: PS5ThemeShellProps) {
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [cardFlipped, setCardFlipped] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [customExePath, setCustomExePath] = useState("");
  const [customFolderPath, setCustomFolderPath] = useState("");
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [ps5StudioCat, setPs5StudioCat] = useState<PS5StudioCategory>(() =>
    mapStudioTabToPs5Cat(_studioTab)
  );
  const [toolsOverlayOpen, setToolsOverlayOpen] = useState(false);
  const [controlCenterOpen, setControlCenterOpen] = useState(false);
  const [controlCenterRequestedDock, setControlCenterRequestedDock] = useState<"deck" | "docks" | "agent" | "feel" | "language" | "settings" | null>(null);
  const [agentInitialPrompt, setAgentInitialPrompt] = useState<string | null>(null);
  const [controllerPopoverOpen, setControllerPopoverOpen] = useState(false);
  const [communityIdentity, setCommunityIdentity] = useState<IdentityVaultProfile | null>(
    () => initialIdentity
  );
  const [communitySpotlight, setCommunitySpotlight] = useState<CommunityItem | null>(null);
  const [topCommunityItems, setTopCommunityItems] = useState<CommunityItem[]>([]);
  const [newsItems, setNewsItems] = useState<NewsDispatchItem[]>([]);
  const [newsroomFeed, setNewsroomFeed] = useState<NewsroomFeedResponse | null>(null);
  const [activeVideoNews, setActiveVideoNews] = useState<NewsDispatchItem | null>(null);
  const [resolvedHeroSrc, setResolvedHeroSrc] = useState<string | null>(null);
  const [surpriseNote, setSurpriseNote] = useState<string | null>(null);
  const [wallpaperModalOpen, setWallpaperModalOpen] = useState(false);
  const [hiddenGameIds, setHiddenGameIds] = useState<string[]>(() => loadHiddenGameIds());
  const [gameContextMenu, setGameContextMenu] = useState<{
    game: GameEntry;
    x: number;
    y: number;
  } | null>(null);
  const [playWithProfileGame, setPlayWithProfileGame] = useState<GameEntry | null>(null);
  const [removeConfirmGame, setRemoveConfirmGame] = useState<GameEntry | null>(null);
  const [pendingNav, setPendingNav] = useState<{
    tabLabel: string;
    tabEditCount: number;
    run: () => void;
  } | null>(null);
  const tabEntryConfigRef = useRef<StudioConfigState>(structuredClone(studioConfig));
  const prevSectionRef = useRef<PS5Section>(section);
  const focusMode = useFocusModeState();

  const STUDIO_CAT_LABELS: Record<PS5StudioCategory, string> = {
    profiles: "Overview",
    game_profiles: "Game Profiles",
    buttons: "Buttons",
    curves: "Curves",
    triggers: "Triggers",
    macros: "Macros",
    haptics: "Vibration",
    rgb: "RGB",
    motion: "Gyro & Audio",
    precision_lab: "Precision Lab",
    screen: "Screen",
    pcmode: "PC Mode",
    keyboard: "Keyboard",
    mouse: "Mouse",
    hardware: "Device",
    setups: "Setups",
  };

  useEffect(() => {
    if (studioConfig.dirtyCount === 0) {
      tabEntryConfigRef.current = structuredClone(studioConfig);
    }
  }, [studioConfig]);

  useEffect(() => {
    if (section === "studio" && prevSectionRef.current !== "studio") {
      tabEntryConfigRef.current = structuredClone(studioConfig);
    }
    prevSectionRef.current = section;
  }, [section, studioConfig]);

  function guardStudioSwitch(run: () => void) {
    if (section !== "studio") {
      run();
      return;
    }
    const tabDiffs = countStudioConfigDiffs(studioConfig, tabEntryConfigRef.current);
    if (tabDiffs <= 0) {
      tabEntryConfigRef.current = structuredClone(studioConfig);
      run();
      return;
    }
    playCue("nav");
    setPendingNav({
      tabLabel: STUDIO_CAT_LABELS[ps5StudioCat] ?? "Studio",
      tabEditCount: tabDiffs,
      run,
    });
  }

  useEffect(() => {
    if (_studioTab && _studioTab !== "dashboard") {
      setPs5StudioCat(mapStudioTabToPs5Cat(_studioTab));
    }
  }, [_studioTab]);

  // Open/toggle PS5 Control Center when user holds Xbox/Guide button (600ms) or chooses Context Menu -> Control Center
  useEffect(() => {
    if (guideControlSignal > 0) {
      setControllerPopoverOpen(false);
      setSearchOpen(false);
      setToolsOverlayOpen(false);
      setControlCenterOpen((v) => !v);
    }
  }, [guideControlSignal]);

  // Immediately adopt local disk identity as soon as App.tsx hydrates it (zero network wait)
  useEffect(() => {
    if (initialIdentity?.handle) {
      setCommunityIdentity(initialIdentity);
    }
  }, [initialIdentity]);

  const onIdentityChangeRef = useRef(onIdentityChange);
  onIdentityChangeRef.current = onIdentityChange;
  const lastNewsRefreshRef = useRef<number>(0);
  const newsRefreshInFlightRef = useRef<boolean>(false);
  const lastNewsFeedSigRef = useRef<string>("");
  const lastCommunitySigRef = useRef<string>("");

  const refreshNewsroom = useCallback(
    async (force = false) => {
      if (offlineMode || newsRefreshInFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastNewsRefreshRef.current < 4000) return;
      lastNewsRefreshRef.current = now;
      newsRefreshInFlightRef.current = true;
      try {
        try {
          const feed = await backend.fetchNewsroomFeed();
          if (feed?.success) {
            const sig = JSON.stringify({ posts: feed.posts, notes: feed.notes });
            if (sig !== lastNewsFeedSigRef.current) {
              lastNewsFeedSigRef.current = sig;
              setNewsroomFeed(feed);
            }
          }
        } catch {
          // Keep last good newsroom snapshot on transient network errors
        }
        try {
          const res = await backend.communityListItems(null, "local-device");
          if (res.identity?.handle) {
            setCommunityIdentity((prev) =>
              prev && prev.handle === res.identity!.handle && prev.uid === res.identity!.uid
                ? prev
                : res.identity!
            );
            onIdentityChangeRef.current?.(res.identity);
          }
          const sorted = [...(res.items ?? [])].sort(
            (a, b) => b.votes - a.votes || b.installs - a.installs
          );
          const top3 = sorted.slice(0, 3);
          const commSig = top3.map((it) => `${it.id}:${it.votes}:${it.installs}:${it.title}`).join("|");
          if (commSig !== lastCommunitySigRef.current) {
            lastCommunitySigRef.current = commSig;
            setCommunitySpotlight(top3[0] ?? null);
            setTopCommunityItems(top3);
          }
        } catch {
          // Ignore transient community spotlight errors
        }
      } finally {
        newsRefreshInFlightRef.current = false;
      }
    },
    [offlineMode]
  );

  // Load local identity once + initial Newsroom feed after first paint settles
  useEffect(() => {
    let mounted = true;
    void backend
      .getLocalCommunityIdentity()
      .then((localId) => {
        if (mounted && localId?.handle) {
          setCommunityIdentity((prev) =>
            prev && prev.handle === localId.handle && prev.uid === localId.uid
              ? prev
              : localId
          );
          onIdentityChangeRef.current?.(localId);
        }
      })
      .catch(() => {});
    const bootTimer = window.setTimeout(() => {
      if (!mounted) return;
      void refreshNewsroom(true);
      void backend
        .fetchLatestNews()
        .then((list) => {
          if (mounted) setNewsItems(list);
        })
        .catch(() => {});
    }, 450);
    return () => {
      mounted = false;
      window.clearTimeout(bootTimer);
    };
  }, [refreshNewsroom]);

  // Live auto-refresh for Cloudflare Newsroom: polls every 15s while visible + refreshes on focus / tab return
  useEffect(() => {
    if (offlineMode) return;
    const onFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshNewsroom(false);
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    const interval = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void refreshNewsroom(false);
    }, 15_000);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.clearInterval(interval);
    };
  }, [offlineMode, refreshNewsroom]);

  // Refresh when returning to Games Home so newly published Newsroom cards show right away
  useEffect(() => {
    if (section === "games" && !offlineMode) {
      void refreshNewsroom(false);
    }
  }, [section, offlineMode, refreshNewsroom]);

  useEscapeLayer(searchOpen, () => setSearchOpen(false));
  useEscapeLayer(commandOpen, () => setCommandOpen(false));
  useEscapeLayer(wallpaperModalOpen, () => setWallpaperModalOpen(false));
  useEscapeLayer(gameContextMenu !== null, () => setGameContextMenu(null));
  useEscapeLayer(playWithProfileGame !== null, () => setPlayWithProfileGame(null));
  useEscapeLayer(removeConfirmGame !== null, () => setRemoveConfirmGame(null));

  useEffect(() => {
    const syncHidden = () => setHiddenGameIds(loadHiddenGameIds());
    window.addEventListener("x20-hidden-games-updated", syncHidden);
    return () => window.removeEventListener("x20-hidden-games-updated", syncHidden);
  }, []);

  // Global keyboard shortcuts: Ctrl+K, Tab, and Alt+1..4 (instant bank switching)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        playCue("nav");
        setControllerPopoverOpen(false);
        setControlCenterOpen(false);
        setSearchOpen(false);
        setCommandOpen((v) => !v);
        return;
      }
      if (e.altKey) {
        const digitMap: Record<string, EdgeSlotIndex> = {
          Digit1: 1,
          Digit2: 2,
          Digit3: 3,
          Digit4: 4,
          "1": 1,
          "2": 2,
          "3": 3,
          "4": 4,
        };
        const idx = digitMap[e.code] ?? digitMap[e.key];
        if (idx) {
          e.preventDefault();
          const bankLabels = [
            "Bank 1 (Default)",
            "Bank 2 (Competitive FPS)",
            "Bank 3 (Sim Racing)",
            "Bank 4 (Endurance)",
          ];
          playCue("enter");
          onUpdateConfig((prev) => switchEdgeBank(prev, idx));
          setActionToast(`Switched to ${bankLabels[idx - 1]} (Alt+${idx})`);
          if (activeSlot && !activeSlot.eco_mode) {
            void backend.sendRumblePulse(activeSlot.slot_index, 28, 35, 95).catch(() => {});
          }
          return;
        }
      }
      if (e.key === "Tab") {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
        e.preventDefault();
        playCue("nav");
        setControllerPopoverOpen(false);
        setControlCenterOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeSlot?.slot_index, activeSlot?.eco_mode]);

  function openPs5StudioCategory(cat: PS5StudioCategory) {
    playCue("enter");
    setPs5StudioCat(cat);
    onSelectSection("studio");
    setControlCenterOpen(false);
    setControllerPopoverOpen(false);
  }

  function mapStudioTabToPs5Cat(tab?: StudioTabId): PS5StudioCategory {
    switch (tab) {
      case "buttons":
        return "buttons";
      case "curves":
        return "curves";
      case "macros":
        return "macros";
      case "vibration":
        return "haptics";
      case "rgb":
        return "rgb";
      case "screen":
        return "screen";
      case "pcmode":
        return "pcmode";
      case "mouse":
        return "mouse";
      case "setups":
      case "community":
        return "setups";
      case "device":
        return "hardware";
      default:
        return "profiles";
    }
  }

  const orderedGames = [...games]
    .filter((g) => !hiddenGameIds.includes(g.id))
    .sort((a, b) => {
      if (dailyPick && a.id === dailyPick.game_id) return -1;
      if (dailyPick && b.id === dailyPick.game_id) return 1;
      return 0;
    });

  const featuredGame =
    (selectedGameId ? orderedGames.find((g) => g.id === selectedGameId) : null) ??
    (dailyPick ? orderedGames.find((g) => g.id === dailyPick.game_id) : null) ??
    orderedGames[0] ??
    null;

  // Wire full Arrow / Enter / LB / RB navigation across Horizon Mode
  const visibleStudioCats: PS5StudioCategory[] = getVisiblePs5StudioTabs(
    activeSlot,
    studioConfig.pcMode.enabled
  ).map((tab) => tab.id);

  useEffect(() => {
    if (!horizonNavEvent) return;
    if (
      commandOpen ||
      searchOpen ||
      toolsOverlayOpen ||
      controlCenterOpen ||
      wallpaperModalOpen ||
      pendingNav !== null
    ) {
      return;
    }
    const { kind } = horizonNavEvent;
    if (kind === "left" || kind === "right") {
      const dir = kind === "right" ? 1 : -1;
      if (section === "games" && orderedGames.length > 0) {
        const idx = Math.max(0, orderedGames.findIndex((g) => g.id === featuredGame?.id));
        const next = orderedGames[(idx + dir + orderedGames.length) % orderedGames.length];
        if (next) {
          playCue("nav");
          setSelectedGameId(next.id);
        }
      } else if (section === "studio") {
        const idx = Math.max(0, visibleStudioCats.indexOf(ps5StudioCat));
        const next = visibleStudioCats[(idx + dir + visibleStudioCats.length) % visibleStudioCats.length];
        guardStudioSwitch(() => {
          playCue("nav");
          setPs5StudioCat(next);
        });
      }
    } else if (kind === "enter") {
      if (section === "games" && featuredGame) {
        void handlePlayFeatured();
      }
    } else if (kind === "shoulderLeft" || kind === "shoulderRight") {
      const dir = kind === "shoulderRight" ? 1 : -1;
      if (section === "studio") {
        const idx = Math.max(0, visibleStudioCats.indexOf(ps5StudioCat));
        const next = visibleStudioCats[(idx + dir + visibleStudioCats.length) % visibleStudioCats.length];
        guardStudioSwitch(() => {
          playCue("nav");
          setPs5StudioCat(next);
        });
      } else {
        const order: PS5Section[] = ["games", "studio", "community"];
        const idx = Math.max(0, order.indexOf(section));
        playCue("nav");
        onSelectSection(order[(idx + dir + order.length) % order.length]);
      }
    }
  }, [horizonNavEvent?.seq]);

  function handleVibratePadTest() {
    if (!activeSlot || activeSlot.eco_mode) return;
    playCue("enter");
    void backend.sendRumblePulse(activeSlot.slot_index, 72, 85, 240).catch(() => {});
    setSurpriseNote(`Sent dual-motor rumble pulse to ${activeSlot.display_name}.`);
  }

  function handleSurpriseMe() {
    playCue("enter");
    const moods = [
      { label: "Apex Hair-Trigger Pulse", color: "#38BDF8", l: 45, r: 80, ms: 220 },
      { label: "Neon Drift Surge", color: "#F59E0B", l: 75, r: 45, ms: 260 },
      { label: "Velvet Aurora Glow", color: "#A855F7", l: 35, r: 65, ms: 190 },
      { label: "Emerald Precision Pulse", color: "#10B981", l: 55, r: 55, ms: 210 },
    ];
    const pick = moods[Math.floor(Math.random() * moods.length)];
    if (activeSlot && !activeSlot.eco_mode) {
      void backend.sendRumblePulse(activeSlot.slot_index, pick.l, pick.r, pick.ms).catch(() => {});
    }
    if (activeSlot?.has_rgb && !activeSlot.eco_mode && !isGameSirModel(activeSlot.model_id)) {
      onUpdateConfig((prev) => ({
        ...prev,
        rgb: { ...prev.rgb, colorHex: pick.color },
      }));
    }
    setSurpriseNote(`Surprise activated: ${pick.label}!`);
    setActionToast(`Surprise Me: ${pick.label}`);
  }

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    try {
      setSearchError(null);
      await onFuzzyAddGame(searchQuery);
      setSearchQuery("");
      setSelectedGameId(null);
      setSearchOpen(false);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handlePlayGameById(game: GameEntry) {
    playCue("enter");
    setSelectedGameId(game.id);
    try {
      const target = game.launch_uri || game.exe_path || game.id;
      const res = await backend.launchGame(target, game.install_dir);
      setActionToast(res);
    } catch (err) {
      setActionToast(err instanceof Error ? err.message : `Failed to launch ${game.title}`);
    }
  }

  async function handlePlayFeatured() {
    if (!featuredGame) return;
    await handlePlayGameById(featuredGame);
  }

  function handleRemoveGameFromDashboard(game: GameEntry) {
    playCue("back");
    const next = Array.from(new Set([...hiddenGameIds, game.id]));
    setHiddenGameIds(next);
    saveHiddenGameIds(next);
    setRemoveConfirmGame(null);
    if (selectedGameId === game.id) {
      setSelectedGameId(null);
    }
    setActionToast(`Removed "${game.title}" from the Dashboard. Restore anytime in Settings.`);
  }

  async function handleLaunchWithBankProfile(game: GameEntry, bankIdx: EdgeSlotIndex) {
    playCue("enter");
    setPlayWithProfileGame(null);
    if (activeSlot && isGameSirModel(activeSlot.model_id)) {
      const ws = loadGameSirWorkspace(activeSlot.model_id);
      const bNum = bankIdx as GameSirBankNumber;
      const bank = ws.banks[bNum] ?? ws.banks[1];
      const nextWs = { ...ws, activeBank: bNum };
      saveGameSirWorkspace(activeSlot.model_id, nextWs);
      window.dispatchEvent(
        new CustomEvent("x20-gamesir-workspace-updated", { detail: { modelId: activeSlot.model_id } })
      );
      const nextCfg: StudioConfigState = {
        ...studioConfig,
        curves: {
          ...studioConfig.curves,
          l_stick: {
            ...studioConfig.curves.l_stick,
            innerDeadzone: bank.left_stick.deadzone.start,
            outerFull: bank.left_stick.deadzone.end,
            antiDeadzone: bank.left_stick.deadzone.anti_start,
          },
          r_stick: {
            ...studioConfig.curves.r_stick,
            innerDeadzone: bank.right_stick.deadzone.start,
            outerFull: bank.right_stick.deadzone.end,
            antiDeadzone: bank.right_stick.deadzone.anti_start,
          },
          lt: {
            ...studioConfig.curves.lt,
            innerDeadzone: bank.lt.deadzone.start,
            outerFull: bank.lt.deadzone.end,
          },
          rt: {
            ...studioConfig.curves.rt,
            innerDeadzone: bank.rt.deadzone.start,
            outerFull: bank.rt.deadzone.end,
          },
        },
        gate: bank.right_stick.square === 1 ? "Square" : "Circular",
        vibration: {
          ...studioConfig.vibration,
          leftGrip: bank.fun.motors.left,
          rightGrip: bank.fun.motors.right,
          leftTrigger: bank.fun.motors.left_trigger,
          rightTrigger: bank.fun.motors.right_trigger,
        },
        dirtyCount: 0,
      };
      onUpdateConfig(() => nextCfg);
      void backend.gamesirSwitchProfile(bNum).catch(() => {});
      void backend
        .gamesirApplyFullConfig(
          buildGameSirFullApplyPayload(activeSlot.model_id, activeSlot.eco_mode, nextCfg, nextWs)
        )
        .catch(() => {});
      setActionToast(`Loaded GameSir Bank ${bNum} (${bank.name}) & launching ${game.title}...`);
    } else {
      const switched = switchEdgeBank(studioConfig, bankIdx);
      onUpdateConfig(() => switched);
      if (activeSlot) {
        void backend
          .applyStudioConfig(activeSlot.slot_index, buildStudioApplyPayload(switched))
          .catch(() => {});
        if (switched.pcMode.enabled) {
          void backend.configurePcMode(buildPcModeConfigPayload(switched)).catch(() => {});
        }
      }
      const bankLabel = switched.edgeSlotNames[bankIdx] || `Bank ${bankIdx}`;
      setActionToast(`Loaded "${bankLabel}" & launching ${game.title}...`);
    }
    await handlePlayGameById(game);
  }

  async function handleLaunchWithSavedSetup(game: GameEntry, setupId: string) {
    playCue("enter");
    setPlayWithProfileGame(null);
    if (activeSlot && isGameSirModel(activeSlot.model_id)) {
      const ws = loadGameSirWorkspace(activeSlot.model_id);
      const gsProf = ws.gameProfiles.find((p) => p.id === setupId);
      if (gsProf) {
        const nextWs = {
          ...ws,
          activeGameProfileId: gsProf.id,
          banks: { ...ws.banks, [ws.activeBank]: gsProf.bank },
          lightProfile: gsProf.light,
          homeRing: gsProf.homeRing,
        };
        saveGameSirWorkspace(activeSlot.model_id, nextWs);
        window.dispatchEvent(
          new CustomEvent("x20-gamesir-workspace-updated", { detail: { modelId: activeSlot.model_id } })
        );
        const nextCfg = gsProf.studioSnapshot ? { ...gsProf.studioSnapshot, dirtyCount: 0 } : studioConfig;
        if (gsProf.studioSnapshot) {
          onUpdateConfig(() => nextCfg);
        }
        void backend
          .gamesirApplyFullConfig(
            buildGameSirFullApplyPayload(activeSlot.model_id, activeSlot.eco_mode, nextCfg, nextWs)
          )
          .catch(() => {});
        setActionToast(`Loaded GameSir profile "${gsProf.gameName}" & launching ${game.title}...`);
      }
    } else {
      const found = studioConfig.setups.find((s) => s.id === setupId);
      if (found) {
        const applied: StudioConfigState = {
          ...studioConfig,
          dirtyCount: 0,
        };
        onUpdateConfig(() => applied);
        if (activeSlot) {
          void backend
            .applyStudioConfig(activeSlot.slot_index, buildStudioApplyPayload(applied))
            .catch(() => {});
          if (applied.pcMode.enabled) {
            void backend.configurePcMode(buildPcModeConfigPayload(applied)).catch(() => {});
          }
        }
        setActionToast(`Loaded setup "${found.name}" & launching ${game.title}...`);
      }
    }
    await handlePlayGameById(game);
  }

  function handleToggleHapticsLive() {
    const nextOn = !studioConfig.vibration.universalHaptics;
    const nextCfg = {
      ...studioConfig,
      vibration: { ...studioConfig.vibration, universalHaptics: nextOn },
    };
    onUpdateConfig((prev) => ({
      ...prev,
      vibration: { ...prev.vibration, universalHaptics: nextOn },
      dirtyCount: prev.dirtyCount + 1,
    }));
    if (nextOn) {
      void backend.startWasapiHaptics(
        activeSlot?.slot_index ?? 1,
        buildHapticsConfigPayload(nextCfg),
        activeSlot?.eco_mode ?? false
      );
    } else {
      void backend.stopWasapiHaptics();
    }
  }

  function handleToggleMouseLive() {
    const nextOn = !studioConfig.mouseMode.enabled;
    const nextCfg = {
      ...studioConfig,
      mouseMode: { ...studioConfig.mouseMode, enabled: nextOn },
    };
    onUpdateConfig((prev) => ({
      ...prev,
      mouseMode: { ...prev.mouseMode, enabled: nextOn },
      dirtyCount: prev.dirtyCount + 1,
    }));
    const payload = buildPcModeConfigPayload(nextCfg);
    if (nextOn || nextCfg.pcMode.enabled) {
      void backend.startPcModeRuntime(activeSlot?.slot_index ?? 1, payload);
    } else {
      void backend.stopPcModeRuntime();
    }
  }

  function handleTogglePcModeLive() {
    const nextOn = !studioConfig.pcMode.enabled;
    const nextCfg = {
      ...studioConfig,
      pcMode: { ...studioConfig.pcMode, enabled: nextOn },
    };
    onUpdateConfig((prev) => ({
      ...prev,
      pcMode: { ...prev.pcMode, enabled: nextOn },
      dirtyCount: prev.dirtyCount + 1,
    }));
    const payload = buildPcModeConfigPayload(nextCfg);
    if (nextOn || nextCfg.mouseMode.enabled) {
      void backend.startPcModeRuntime(activeSlot?.slot_index ?? 1, payload);
    } else {
      void backend.stopPcModeRuntime();
    }
  }

  const pillTransportShort = formatSlotPillShort(activeSlot);
  const pillLabel = activeSlot
    ? `${pillTransportShort} · Player ${activeSlot.slot_index}`
    : "Offline · Player 1";

  return (
    <div className="ps5-stage" data-testid="ps5-theme-shell">
      <PS5Backdrop
        mode={section === "games" ? "games" : section === "controllers" ? "controllers" : "studio"}
        featuredGame={featuredGame}
        games={orderedGames}
        activeSlot={activeSlot}
        onHeroSrcResolved={setResolvedHeroSrc}
      />

      {/* Dead-Center Top-of-Screen Auto-Update Notch (Dashboard & Shell) */}
      {updateInfo?.available && (
        <div
          className="x20-no-drag"
          style={{
            position: "fixed",
            top: 0,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 48,
            pointerEvents: "auto",
          }}
        >
          <UpdateBanner
            release={updateInfo.available}
            onClick={onOpenUpdateModal}
            variant="ps5"
          />
        </div>
      )}

      {/* Frameless Horizon Mode Top Bar */}
      <header
        data-tauri-drag-region
        className="x20-drag-region wake-ui-part wake-ui-d1"
        style={{
          position: "relative",
          zIndex: 10,
          height: 68,
          padding: "0 24px 0 44px",
          display: "grid",
          gridTemplateColumns: "1fr auto 1fr",
          alignItems: "center",
          flexShrink: 0,
        }}
      >
        {/* Left Brand Mark + Nav Pill: Games | Studio | Community + Standalone Support Pill */}
        <div
          className="x20-no-drag"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            width: "fit-content",
          }}
        >
          <button
            type="button"
            data-testid="horizon-brand-logo"
            onClick={() => onSelectSection("games")}
            title="Voltgeist Home"
            style={{
              width: 38,
              height: 38,
              padding: 0,
              borderRadius: 11,
              border: "1px solid rgba(255, 255, 255, 0.16)",
              background: "rgba(18, 20, 26, 0.82)",
              cursor: "pointer",
              overflow: "hidden",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              boxShadow: "0 4px 14px rgba(0, 0, 0, 0.4)",
            }}
          >
            <img
              src="/brand/voltgeist-icon.png"
              alt="Voltgeist"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </button>

          <nav
            data-testid="ps5-primary-nav-pill"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: 4,
              borderRadius: 999,
              background: "rgba(12, 17, 29, 0.84)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.36)",
              width: "fit-content",
            }}
          >
            {(
              [
                { id: "games", label: tr(language, "games") },
                { id: "studio", label: tr(language, "studio") },
                { id: "community", label: tr(language, "community") },
              ] as { id: PS5Section; label: string }[]
            ).map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === section) return;
                    guardStudioSwitch(() => onSelectSection(item.id));
                  }}
                  data-testid={`ps5-nav-${item.id}`}
                  style={{
                    position: "relative",
                    background: "transparent",
                    border: "none",
                    padding: "7px 16px",
                    borderRadius: 999,
                    cursor: "pointer",
                    fontFamily: "var(--font-display)",
                    fontSize: 14,
                    fontWeight: active ? 700 : 500,
                    color: active ? "#FFFFFF" : "rgba(255, 255, 255, 0.65)",
                    transition: "color 140ms ease",
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="console-top-nav-pill"
                      transition={{ type: "spring", stiffness: 460, damping: 34 }}
                      style={{
                        position: "absolute",
                        inset: 0,
                        borderRadius: 999,
                        background: "rgba(255, 255, 255, 0.16)",
                        border: "1px solid rgba(255, 255, 255, 0.22)",
                        zIndex: 0,
                      }}
                    />
                  )}
                  <span style={{ position: "relative", zIndex: 1 }}>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <HorizonSupportWidget />
        </div>

        {/* Top-Center: Live "Currently Playing" Pill + Update Alert */}
        <div
          className="x20-no-drag"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            alignSelf: "center",
            minWidth: 0,
          }}
        >
          {currentlyPlaying?.matched_game_title && (
            <motion.button
              type="button"
              data-testid="currently-playing-pill"
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => {
                playCue("nav");
                const match = games.find(
                  (g) =>
                    g.title.toLowerCase() ===
                    currentlyPlaying.matched_game_title!.toLowerCase()
                );
                if (match) {
                  setSelectedGameId(match.id);
                  if (section !== "games") {
                    guardStudioSwitch(() => onSelectSection("games"));
                  }
                } else {
                  openPs5StudioCategory("profiles");
                }
              }}
              title={
                currentlyPlaying.recommended_profile
                  ? `Currently Playing ${currentlyPlaying.matched_game_title} · Recommended: ${currentlyPlaying.recommended_profile}`
                  : `Currently Playing ${currentlyPlaying.matched_game_title}`
              }
              style={{
                height: 36,
                maxWidth: 340,
                padding: "0 14px",
                borderRadius: 999,
                background:
                  "linear-gradient(135deg, rgba(16, 185, 129, 0.20) 0%, rgba(12, 24, 42, 0.84) 100%)",
                border: "1px solid rgba(52, 211, 153, 0.48)",
                boxShadow:
                  "0 6px 20px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(167, 243, 208, 0.22)",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                cursor: "pointer",
                color: "#ECFDF5",
                minWidth: 0,
              }}
            >
              <span
                style={{
                  width: 7.5,
                  height: 7.5,
                  borderRadius: "50%",
                  backgroundColor: "#34D399",
                  boxShadow: "0 0 10px #34D399",
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: "0.09em",
                  color: "#6EE7B7",
                  textTransform: "uppercase",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                Currently Playing
              </span>
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: "#FFFFFF",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {currentlyPlaying.matched_game_title}
              </span>
            </motion.button>
          )}
        </div>

        {/* Right Controls: Focus Mode, Command Palette, Control Center (Tools), Search, Controller Pill, Clock, Window Chrome */}
        <div
          className="x20-no-drag"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 9,
          }}
        >
          {focusMode.active && (
            <button
              type="button"
              data-testid="focus-mode-pill"
              onClick={() => {
                playCue("button");
                toggleManualFocusMode();
              }}
              title={`Focus Mode (${focusMode.reason ?? "Active"}): Gamepad menu navigation paused so B and other buttons stay in the editor.`}
              style={{
                height: 36,
                padding: "0 13px",
                borderRadius: 999,
                background: "rgba(16, 185, 129, 0.16)",
                border: "1px solid rgba(52, 211, 153, 0.52)",
                color: "#A7F3D0",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                whiteSpace: "nowrap",
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  background: "#34D399",
                  boxShadow: "0 0 8px rgba(52, 211, 153, 0.9)",
                }}
              />
              <span>Focus Mode</span>
            </button>
          )}

          <button
            type="button"
            data-testid="console-cmd-palette-btn"
            onClick={() => {
              playCue("nav");
              setCommandOpen((v) => !v);
            }}
            title="Quick Command Palette (Ctrl+K)"
            style={{
              height: 36,
              padding: "0 12px",
              borderRadius: 999,
              background: "rgba(18, 28, 48, 0.68)",
              border: "1px solid rgba(255,255,255,0.16)",
              color: "rgba(255,255,255,0.82)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>Ctrl+K</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playCue("nav");
              setControllerPopoverOpen(false);
              setSearchOpen(false);
              setControlCenterOpen((v) => !v);
            }}
            data-testid="ps5-control-center-btn"
            title="Open Control Center & Tools (Tab)"
            className="ps5-icon-circle"
            style={{
              width: 36,
              height: 36,
              borderColor: controlCenterOpen
                ? "rgba(137, 194, 255, 0.85)"
                : undefined,
            }}
          >
            <ControlCenterGlyph />
          </button>

          <button
            type="button"
            data-testid="ps5-search-btn"
            onClick={() => {
              playCue("nav");
              setControllerPopoverOpen(false);
              setControlCenterOpen(false);
              setToolsOverlayOpen(false);
              setSearchOpen((v) => !v);
            }}
            title="Search or Add Games"
            className="ps5-icon-circle"
            style={{ width: 36, height: 36 }}
          >
            <SearchGlyph />
          </button>

          {/* Detached Standalone Player Docks / Controllers Button */}
          <button
            type="button"
            data-testid="ps5-nav-controllers"
            onClick={() => {
              playCue("nav");
              setControllerPopoverOpen(false);
              setControlCenterOpen(false);
              setSearchOpen(false);
              onSelectSection(section === "controllers" ? "games" : "controllers");
            }}
            title={tr(language, "playerDocks")}
            className="ps5-icon-circle"
            style={{
              width: 36,
              height: 36,
              borderColor: section === "controllers" ? "rgba(137, 194, 255, 0.9)" : undefined,
              backgroundColor: section === "controllers" ? "rgba(46, 124, 246, 0.34)" : undefined,
            }}
          >
            <PadIconGlyph />
          </button>

          {/* Settings / Tools Gear Button right beside Search */}
          <button
            type="button"
            data-testid="ps5-tools-settings-btn"
            onClick={() => {
              playCue("enter");
              setControllerPopoverOpen(false);
              setControlCenterOpen(false);
              setSearchOpen(false);
              setToolsOverlayOpen((v) => !v);
            }}
            title="Tools & Settings (Diagnostics, Write Scan, Themes, Updates, Bluetooth, Support)"
            className="ps5-icon-circle"
            style={{
              width: 36,
              height: 36,
              borderColor: toolsOverlayOpen ? "rgba(137, 194, 255, 0.9)" : undefined,
              backgroundColor: toolsOverlayOpen ? "rgba(61, 139, 255, 0.3)" : undefined,
            }}
          >
            <SettingsGearGlyph />
          </button>

          {/* Compact Top Status Pill: "2.4 GHz · Player 1" (Quick Panel moved to bottom-right RGB pill!) */}
          <button
            type="button"
            data-testid="ps5-controller-pill"
            onClick={() => {
              playCue("nav");
              setControlCenterOpen(false);
              setSearchOpen(false);
              if (section === "games") {
                setControllerPopoverOpen((v) => !v);
              } else {
                onSelectSection("controllers");
              }
            }}
            title={
              section === "games"
                ? "Expand bottom controller dock"
                : "Open Player Docks & Controllers"
            }
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              height: 36,
              padding: "0 14px",
              borderRadius: 999,
              backgroundColor: "rgba(14, 20, 34, 0.84)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              boxShadow: "0 6px 18px rgba(0, 0, 0, 0.32)",
              fontSize: 12.5,
              color: "#FFFFFF",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                backgroundColor: activeSlot?.connected
                  ? "#34D399"
                  : activeSlot
                    ? "#FBBF24"
                    : "#64748B",
                boxShadow: activeSlot?.connected
                  ? "0 0 8px rgba(52, 211, 153, 0.85)"
                  : undefined,
              }}
            />
            <span style={{ fontWeight: 600 }}>{pillLabel}</span>
          </button>

          {/* Clickable 12h / 24h Clock Toggle */}
          <button
            type="button"
            data-testid="horizon-clock-btn"
            onClick={() => onToggleClockFormat?.()}
            title={`Click to switch clock format (currently ${clock24h ? "24-hour" : "12-hour"})`}
            style={{
              background: "rgba(255, 255, 255, 0.05)",
              border: "1px solid rgba(255, 255, 255, 0.10)",
              borderRadius: 999,
              height: 34,
              padding: "0 12px",
              fontFamily: "var(--font-display)",
              fontSize: 15,
              fontWeight: 500,
              color: "rgba(255,255,255,0.92)",
              fontVariantNumeric: "tabular-nums",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {clock}
          </button>

          {/* Crisp Balanced Frameless Window Controls */}
          <div
            className="x20-no-drag"
            onMouseDown={(e) => e.stopPropagation()}
            style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 4 }}
          >
            <button
              type="button"
              aria-label="Minimize window"
              title="Minimize"
              data-testid="win-min-btn"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => void backend.windowMinimize()}
              className="x20-win-btn x20-no-drag"
              style={{ width: 32, height: 28, borderRadius: 8 }}
            >
              &#x2013;
            </button>
            <button
              type="button"
              aria-label="Toggle window or fullscreen"
              title="Window / Maximize"
              data-testid="win-max-btn"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => void backend.windowToggleMaximize()}
              className="x20-win-btn x20-no-drag"
              style={{ width: 32, height: 28, borderRadius: 8 }}
            >
              &#9633;
            </button>
            <button
              type="button"
              aria-label="Close window"
              title="Close"
              data-testid="win-close-btn"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => void backend.windowClose()}
              className="x20-win-btn x20-win-btn-close x20-no-drag"
              style={{ width: 32, height: 28, borderRadius: 8 }}
            >
              &times;
            </button>
          </div>
        </div>
      </header>

      {/* Bottom-Right RGB Controller Pill + Upward Quick Panel + Center RGB Controller + Piston Greeting */}
      {section === "games" && (
        <PS5BottomControllerDock
          open={controllerPopoverOpen}
          onToggleOpen={() => {
            setControlCenterOpen(false);
            setSearchOpen(false);
            setControllerPopoverOpen((v) => !v);
          }}
          onClose={() => setControllerPopoverOpen(false)}
          slots={slots}
          activeSlot={activeSlot}
          studioConfig={studioConfig}
          cardFlipped={cardFlipped}
          onToggleCardFlip={() => {
            playCue("button");
            setCardFlipped((v) => !v);
          }}
          muted={muted}
          surpriseFeedback={surpriseNote}
          pistonHeader={
            <HorizonRainmeterGreeting
              identity={communityIdentity}
              language={language}
              heroImageSrc={resolvedHeroSrc}
              accentHex={featuredGame?.accent_hex}
              onOpenClaimHandle={() => {
                playCue("enter");
                setControllerPopoverOpen(false);
                onSelectSection("community");
              }}
            />
          }
          onSelectSlot={(idx) => onFocusPlayer(idx)}
          onOpenPickerForSlot={(idx) => {
            setControllerPopoverOpen(false);
            onOpenPickerForSlot(idx);
          }}
          onRemoveSlot={(idx) => onRemoveSlot(idx)}
          onChangeFinish={(idx) => onChangeColor(idx)}
          onRefreshLive={() => onScanLiveControllers()}
          onToggleEco={(idx) => onToggleEco(idx)}
          onTogglePcMode={handleTogglePcModeLive}
          onToggleHaptics={handleToggleHapticsLive}
          onToggleMouseMode={handleToggleMouseLive}
          onOpenControllers={() => {
            setControllerPopoverOpen(false);
            onSelectSection("controllers");
          }}
          onOpenStudio={() => {
            setControllerPopoverOpen(false);
            onSelectSection("studio");
          }}
          onToggleMuted={onToggleMuted}
          onChangeMasterVibration={(val) =>
            onUpdateConfig((prev) => ({
              ...prev,
              vibration: { ...prev.vibration, masterIntensity: val },
              dirtyCount: prev.dirtyCount + 1,
            }))
          }
          onChangeRgbBrightness={(val) =>
            onUpdateConfig((prev) => ({
              ...prev,
              rgb: { ...prev.rgb, brightness: val },
              dirtyCount: prev.dirtyCount + 1,
            }))
          }
          onVibrateTest={handleVibratePadTest}
          onSurpriseMe={handleSurpriseMe}
        />
      )}

      {/* Search & Add Game / Folder Sheet */}
      {searchOpen && (
        <div
          className="ps5-glass-sheet fx-popover-drop"
          data-testid="ps5-search-sheet"
          style={{
            position: "absolute",
            top: 76,
            right: 48,
            width: 500,
            padding: "18px 20px",
            borderRadius: 20,
            zIndex: 55,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#FFFFFF" }}>
              Add or Search Games
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="ps5-chip"
              style={{ height: 26, fontSize: 11.5 }}
            >
              Close
            </button>
          </div>

          <form onSubmit={handleSearchSubmit} style={{ display: "flex", gap: 8 }}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title (e.g. wukong, sekiro, valorant, genshin...)"
              style={{
                flex: 1,
                height: 36,
                padding: "0 14px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.24)",
                backgroundColor: "rgba(0,0,0,0.48)",
                color: "#FFFFFF",
                fontSize: 13,
                outline: "none",
              }}
            />
            <button
              type="submit"
              className="ps5-frosted-pill-primary"
              style={{ height: 36, padding: "0 16px", fontSize: 12.5 }}
            >
              Match &amp; Add
            </button>
          </form>

          <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
            <input
              type="text"
              value={customExePath}
              onChange={(e) => setCustomExePath(e.target.value)}
              placeholder="Add a game .exe path (e.g. C:\Games\MyGame\game.exe)"
              style={{
                height: 34,
                padding: "0 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.18)",
                backgroundColor: "rgba(0,0,0,0.4)",
                color: "#FFFFFF",
                fontSize: 12,
                outline: "none",
              }}
            />
            <button
              type="button"
              onClick={() => {
                if (!customExePath.trim()) return;
                void onAddGameExe(customExePath.trim())
                  .then(() => {
                    setCustomExePath("");
                    setSearchOpen(false);
                  })
                  .catch((e) => setSearchError(String(e)));
              }}
              className="ps5-frosted-pill"
              style={{ height: 34, padding: "0 14px", fontSize: 12 }}
            >
              Add Game
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
            <input
              type="text"
              value={customFolderPath}
              onChange={(e) => setCustomFolderPath(e.target.value)}
              placeholder="Scan a custom game folder (e.g. D:\Games)"
              style={{
                height: 34,
                padding: "0 12px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.18)",
                backgroundColor: "rgba(0,0,0,0.4)",
                color: "#FFFFFF",
                fontSize: 12,
                outline: "none",
              }}
            />
            <button
              type="button"
              onClick={() => {
                if (!customFolderPath.trim()) return;
                void onAddGameFolder(customFolderPath.trim())
                  .then(() => {
                    setCustomFolderPath("");
                    setSearchOpen(false);
                  })
                  .catch((e) => setSearchError(String(e)));
              }}
              className="ps5-frosted-pill"
              style={{ height: 34, padding: "0 14px", fontSize: 12 }}
            >
              Add Folder
            </button>
          </div>

          {searchError && <div style={{ fontSize: 12, color: "#FCA5A5" }}>{searchError}</div>}
        </div>
      )}

      {/* Main Content: Instant Zero-Lag Section Switch (no exit-wait delay blocking clicks!) */}
      <main
        className="wake-ui-part wake-ui-d2"
        style={{
          position: "relative",
          zIndex: 3,
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          key={section}
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
            {section === "games" && (
          <PS5GamesHome
            games={orderedGames}
            featuredGame={featuredGame}
            dailyPick={dailyPick}
            studioConfig={studioConfig}
            toast={actionToast}
            onSelectGame={(id) => {
              playCue("nav");
              setSelectedGameId(id);
              setActionToast(null);
            }}
            onOpenSearch={() => setSearchOpen((v) => !v)}
            onOpenStudio={(tab) => {
              if (tab) {
                onSelectStudioTab(tab);
                setPs5StudioCat(mapStudioTabToPs5Cat(tab));
              }
              onSelectSection("studio");
            }}
            onRescan={onRescanGames}
            onPlayGame={() => void handlePlayFeatured()}
            news={newsItems}
            newsroom={newsroomFeed}
            spotlightItem={communitySpotlight}
            topCommunityItems={topCommunityItems}
            updateInfo={updateInfo}
            language={language}
            onPlayNews={(item) => setActiveVideoNews(item)}
            onOpenCommunity={() => {
              playCue("nav");
              onSelectSection("community");
            }}
            onOpenUpdateModal={onOpenUpdateModal}
            currentlyPlayingTitle={currentlyPlaying?.matched_game_title ?? null}
            hideNewsHub={isGameSirModel(activeSlot?.model_id)}
            onRefreshNewsroom={() => void refreshNewsroom(false)}
            onOpenWallpaperPicker={() => {
              playCue("button");
              setWallpaperModalOpen(true);
            }}
            onOpenGameContextMenu={(game, clientX, clientY) => {
              playCue("nav");
              setSelectedGameId(game.id);
              const menuW = 256;
              const menuH = 212;
              const x = Math.min(Math.max(12, clientX), Math.max(12, window.innerWidth - menuW - 12));
              const y = Math.min(Math.max(12, clientY), Math.max(12, window.innerHeight - menuH - 12));
              setGameContextMenu({ game, x, y });
            }}
          />
        )}

        {section === "community" && (
          <div style={{ flex: 1, minHeight: 0, padding: "4px 44px 10px", display: "flex", flexDirection: "column" }}>
            <CommunityPage
              slot={
                activeSlot ?? {
                  slot_index: 1,
                  model_id: "x20_pro",
                  display_name: "EasySMX X20 Pro",
                  nickname: "",
                  connection: "dongle24_g",
                  transport_label: "Offline",
                  connected: false,
                  battery_pct: null,
                  battery_label: "Not reported",
                  firmware: "",
                  polling_hz: 1000,
                  eco_mode: false,
                  discovery_mode: "manual",
                  accent_hex: "#4C8BFF",
                  finish_id: "native",
                  image_path: "/controllers/x20_pro/front-full.webp",
                  rear_image_path: "/controllers/x20_pro/rear-full.webp",
                  available_finishes: [],
                  has_screen: true,
                  has_rgb: true,
                  has_gyro: true,
                  has_trigger_haptics: true,
                  motor_count: 4,
                  macro_slots: ["M1", "M2", "M3", "M4", "M5", "M6"],
                  native_supported: true,
                  capabilities: {
                    sticks: 2,
                    triggers: 2,
                    motors: 4,
                    turbo: 1,
                    macros: 6,
                    changekey: 1,
                    lighting: 1,
                    engine: 1,
                    nfc: 0,
                    sensor: 1,
                    raw_hex: "",
                  },
                }
              }
              config={studioConfig}
              language={language}
              onIdentityChanged={(id) => {
                setCommunityIdentity(id);
                onIdentityChange?.(id);
              }}
              onOpenStudioCategory={(cat) => {
                const mapped: PS5StudioCategory =
                  cat === "vibration" ? "haptics" : cat === "overview" ? "profiles" : cat;
                setPs5StudioCat(mapped);
                onSelectSection("studio");
              }}
              onChange={onUpdateConfig}
              variant="ps5"
            />
          </div>
        )}

        {section === "controllers" && (
          <PS5ControllersView
            slots={slots}
            activeSlot={activeSlot}
            cardFlipped={cardFlipped}
            onToggleCardFlip={() => {
              playCue("button");
              setCardFlipped((v) => !v);
            }}
            onSelectSlot={(idx) => onFocusPlayer(idx)}
            onConfigureStudio={() => {
              playCue("enter");
              onSelectSection("studio");
            }}
            onSwitchController={(idx) => onOpenPickerForSlot(idx)}
            onChangeFinish={(idx) => onChangeColor(idx)}
            onRemoveSlot={(idx) => onRemoveSlot(idx)}
            onScanHardware={onScanLiveControllers}
          />
        )}

        {section === "studio" &&
          (activeSlot ? (
            <PS5StudioWorkspace
              slot={activeSlot}
              featuredGame={featuredGame}
              games={games}
              currentlyPlayingGame={currentlyPlaying?.matched_game_title ?? null}
              category={ps5StudioCat}
              language={language}
              onSelectCategory={(cat) => {
                if (cat === ps5StudioCat) return;
                guardStudioSwitch(() => {
                  playCue("nav");
                  setPs5StudioCat(cat);
                });
              }}
              onOpenCommunity={() => {
                guardStudioSwitch(() => {
                  playCue("nav");
                  onSelectSection("community");
                });
              }}
              presets={presets}
              studioConfig={studioConfig}
              onUpdateConfig={onUpdateConfig}
              onApplyConfig={onApplyConfig}
              onToggleEco={() => onToggleEco(activeSlot.slot_index)}
              onOpenEcoDetails={onOpenEcoDetails}
            />
          ) : (
            <div
              data-testid="ps5-studio-empty-state"
              className="fx-fwoosh-in"
              style={{
                flex: 1,
                display: "grid",
                placeItems: "center",
                padding: "24px 54px",
              }}
            >
              <div
                className="ps5-glass-sheet"
                style={{
                  maxWidth: 560,
                  padding: "32px 36px",
                  borderRadius: 24,
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 14,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: "#89C2FF" }}>
                  Controller Required
                </div>
                <h2 style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 700, color: "#FFFFFF" }}>
                  Connect or add a controller to tune
                </h2>
                <p style={{ fontSize: 14, color: "rgba(255,255,255,0.72)", lineHeight: 1.55 }}>
                  No live EasySMX, GameSir, or XInput controller is currently assigned. Connect a pad via USB, 2.4 GHz dongle, or Bluetooth and scan, or pick a model to prepare an offline setup.
                </p>
                <div style={{ display: "flex", gap: 12, marginTop: 6 }}>
                  <button
                    type="button"
                    data-testid="ps5-empty-scan-btn"
                    onClick={onScanLiveControllers}
                    className="ps5-frosted-pill"
                    style={{ height: 42, padding: "0 20px", fontSize: 13.5 }}
                  >
                    Scan Connected Hardware
                  </button>
                  <button
                    type="button"
                    data-testid="ps5-empty-add-btn"
                    onClick={() => onOpenPickerForSlot(1)}
                    className="ps5-frosted-pill-primary"
                    style={{ height: 42, padding: "0 22px", fontSize: 13.5 }}
                  >
                    + Add Controller (P1)
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* Bottom Bar: Clean Xbox/Console Prompts */}
      <footer
        style={{
          position: "relative",
          zIndex: 5,
          height: 54,
          padding: "0 48px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <KeyBadge
            glyph="A"
            label="Select"
            color="#78C39D"
            onClick={() => {
              if (section === "games" && featuredGame) void handlePlayFeatured();
              else if (section === "controllers") onSelectSection("studio");
            }}
          />
          <KeyBadge
            glyph="B"
            label="Back"
            color="#D78286"
            onClick={() => {
              if (section !== "games") {
                guardStudioSwitch(() => onSelectSection("games"));
              }
            }}
          />
          <KeyBadge
            glyph="Y"
            label="Rescan Games"
            color="#D9B675"
            onClick={onRescanGames}
          />
          <KeyBadge
            glyph="LB / RB"
            label="Switch Tab"
            color="#C4D1E6"
            onClick={() => {
              if (section === "studio") {
                const idx = Math.max(0, visibleStudioCats.indexOf(ps5StudioCat));
                const next = visibleStudioCats[(idx + 1) % visibleStudioCats.length];
                guardStudioSwitch(() => {
                  playCue("nav");
                  setPs5StudioCat(next);
                });
              } else {
                onSelectSection(section === "games" ? "studio" : "games");
              }
            }}
          />
          <KeyBadge
            glyph="Tab"
            label="Control Center & Tools"
            color="#89C2FF"
            onClick={() => {
              playCue("nav");
              setControlCenterOpen((v) => !v);
            }}
          />
        </div>

        {section === "studio" && activeSlot && (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              style={{
                fontSize: 12.5,
                color:
                  studioConfig.dirtyCount === 0 && applyFeedback
                    ? "#6EE7B7"
                    : "rgba(255,255,255,0.72)",
              }}
            >
              {studioConfig.dirtyCount === 0
                ? applyFeedback || "All settings synced"
                : `${studioConfig.dirtyCount} unsaved edits`}
            </span>
            <button
              type="button"
              disabled={studioConfig.dirtyCount === 0 && !isGameSirModel(activeSlot?.model_id)}
              onClick={onApplyConfig}
              className="ps5-frosted-pill-primary"
              style={{ height: 34, padding: "0 18px", fontSize: 13 }}
            >
              Apply Changes
            </button>
          </div>
        )}
      </footer>

      {/* Pop-Up Bottom Circular Dock Control Center (always mounted so portal AnimatePresence animates enter & exit) */}
      <PS5ControlCenter
        open={controlCenterOpen}
        slots={slots}
        activeSlot={activeSlot}
        studioConfig={studioConfig}
        muted={muted}
        language={language}
        onClose={() => setControlCenterOpen(false)}
        onUpdateConfig={onUpdateConfig}
        onFocusPlayer={onFocusPlayer}
        onOpenPickerForSlot={onOpenPickerForSlot}
        onScanLiveControllers={onScanLiveControllers}
        onToggleEco={onToggleEco}
        onTogglePcMode={handleTogglePcModeLive}
        onToggleHaptics={handleToggleHapticsLive}
        onToggleMouseMode={handleToggleMouseLive}
        onToggleMuted={onToggleMuted}
        onSelectLanguage={(lang) => onSelectLanguage?.(lang)}
        onOpenSettings={() => setToolsOverlayOpen(true)}
        onOpenControllers={() => onSelectSection("controllers")}
        onOpenStudioCategory={(cat) => openPs5StudioCategory(cat)}
        requestedDock={controlCenterRequestedDock}
        onRequestedDockConsumed={() => setControlCenterRequestedDock(null)}
        initialAgentPrompt={agentInitialPrompt}
        onInitialAgentPromptConsumed={() => setAgentInitialPrompt(null)}
      />

      {/* macOS Spotlight Ctrl+K Quick Command Palette */}
      <AnimatePresence>
        {commandOpen && (
          <motion.div
            data-testid="console-command-palette"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setCommandOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 95,
              background: "rgba(4, 8, 18, 0.65)",
              backdropFilter: "blur(12px)",
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "center",
              paddingTop: 110,
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: 0.14, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className="ps5-glass-sheet"
              style={{
                width: "min(580px, 92vw)",
                borderRadius: 22,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <input
                autoFocus
                type="text"
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    playCue("back");
                    setCommandOpen(false);
                  }
                }}
                placeholder="Jump to a game, Studio workbench, Diagnostics, Theme, or Action..."
                style={{
                  height: 44,
                  padding: "0 16px",
                  borderRadius: 14,
                  background: "rgba(5, 10, 22, 0.72)",
                  border: "1px solid rgba(138, 175, 235, 0.3)",
                  color: "#FFFFFF",
                  fontSize: 14.5,
                  outline: "none",
                }}
              />
              <div className="scroll-clean" style={{ maxHeight: 320, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                {[
                  ...(commandQuery.trim().length > 0
                    ? [
                        {
                          label: `Ask Voltgeist: "${commandQuery.trim()}"`,
                          run: () => {
                            setAgentInitialPrompt(commandQuery.trim());
                            setControlCenterRequestedDock("agent");
                            setControlCenterOpen(true);
                          },
                        },
                      ]
                    : []),
                  {
                    label: "Open Voltgeist (Control Center Pop-Up)",
                    run: () => {
                      setControlCenterRequestedDock("agent");
                      setControlCenterOpen(true);
                    },
                  },
                  { label: "Open Buttons & 6-Box Showcase", run: () => openPs5StudioCategory("buttons") },
                  { label: "Open Stick Curves & Analog Studio", run: () => openPs5StudioCategory("curves") },
                  { label: "Open Paddles & Macros (M1-M6)", run: () => openPs5StudioCategory("macros") },
                  { label: "Open Audio Haptics & Kinetic Orb", run: () => openPs5StudioCategory("haptics") },
                  ...(activeSlot?.has_rgb
                    ? [{ label: "Open RGB Lighting (Dual LED Strips)", run: () => openPs5StudioCategory("rgb") }]
                    : []),
                  ...(activeSlot?.has_screen
                    ? [{ label: "Open Screen Studio (160x80 LCD)", run: () => openPs5StudioCategory("screen") }]
                    : []),
                  { label: "Open Controllers & Player Docks", run: () => onSelectSection("controllers") },
                  { label: "Open Community Workshop & Chat", run: () => onSelectSection("community") },
                  { label: "Open Hardware Diagnostics & Device", run: () => openPs5StudioCategory("hardware") },
                  { label: "Open Tools & Settings Hub", run: () => setToolsOverlayOpen(true) },
                  { label: "Open Quick Tray Popover", run: () => onPreviewTrayPopover?.() },
                  { label: "Choose / Scan Controller", run: () => onOpenPickerForSlot(activeSlot?.slot_index ?? 1) },
                  { label: "Rescan All Installed Games", run: () => onRescanGames() },
                  { label: "Replay Console Wake Intro", run: () => onReplayIntro?.() },
                  { label: "Switch to Apex Theme", run: () => onSelectTheme("v027") },
                  ...orderedGames.map((g) => ({
                    label: `Select Game: ${g.title} (${g.platform})`,
                    run: () => {
                      setSelectedGameId(g.id);
                      onSelectSection("games");
                    },
                  })),
                ]
                  .filter((cmd) => cmd.label.toLowerCase().includes(commandQuery.trim().toLowerCase()))
                  .slice(0, 10)
                  .map((cmd) => (
                    <button
                      key={cmd.label}
                      type="button"
                      onClick={() => {
                        playCue("enter");
                        setCommandOpen(false);
                        setCommandQuery("");
                        cmd.run();
                      }}
                      style={{
                        height: 38,
                        padding: "0 14px",
                        borderRadius: 10,
                        border: "none",
                        background: "rgba(255,255,255,0.05)",
                        color: "#EDF2F8",
                        textAlign: "left",
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      {cmd.label}
                    </button>
                  ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 100% Unique Console OS Settings & System Tools View */}
      <AnimatePresence>
        {toolsOverlayOpen && (
          <PS5SettingsView
            open={toolsOverlayOpen}
            activeSlot={activeSlot}
            studioConfig={studioConfig}
            muted={muted}
            autoUpdate={autoUpdate}
            introAtLaunch={introAtLaunch}
            offlineMode={offlineMode}
            language={language}
            updateInfo={updateInfo}
            checkingUpdates={checkingUpdates}
            discordEnabled={discordEnabled}
            discordTrackGames={discordTrackGames}
            discordClientId={discordClientId}
            discordStatus={discordStatus}
            trayPopoverMode={trayPopoverMode}
            guideDaemonConfig={guideDaemonConfig}
            onUpdateGuideDaemonConfig={onUpdateGuideDaemonConfig}
            onClose={() => setToolsOverlayOpen(false)}
            onSelectTheme={(t) => {
              setToolsOverlayOpen(false);
              onSelectTheme(t);
            }}
            onSelectLanguage={(lang) => onSelectLanguage?.(lang)}
            onToggleMuted={onToggleMuted}
            onToggleAutoUpdate={onToggleAutoUpdate}
            onToggleIntroAtLaunch={onToggleIntroAtLaunch}
            onToggleOfflineMode={onToggleOfflineMode}
            onToggleDiscord={onToggleDiscord}
            onToggleDiscordTrackGames={onToggleDiscordTrackGames}
            onChangeDiscordClientId={onChangeDiscordClientId}
            onToggleTrayPopoverMode={onToggleTrayPopoverMode}
            onPreviewTrayPopover={onPreviewTrayPopover}
            onCheckUpdatesNow={onCheckUpdatesNow}
            onOpenUpdateModal={() => {
              setToolsOverlayOpen(false);
              onOpenUpdateModal();
            }}
            onReplayIntro={() => {
              setToolsOverlayOpen(false);
              onReplayIntro?.();
            }}
            onTogglePcMode={handleTogglePcModeLive}
            onToggleHaptics={handleToggleHapticsLive}
            onToggleMouseMode={handleToggleMouseLive}
            onScanLiveControllers={onScanLiveControllers}
          />
        )}
      </AnimatePresence>

      {/* Full Horizon In-App Video Player Modal for Latest News */}
      <AnimatePresence>
        {activeVideoNews && (
          <InAppVideoPlayerModal
            item={activeVideoNews}
            onClose={() => setActiveVideoNews(null)}
          />
        )}
      </AnimatePresence>

      {/* Unsaved-Changes Confirmation Modal on Studio Tab Switch */}
      <UnsavedChangesModal
        open={pendingNav !== null}
        tabLabel={pendingNav?.tabLabel ?? "Studio"}
        tabEditCount={pendingNav?.tabEditCount ?? 1}
        totalUnsavedCount={studioConfig.dirtyCount}
        onYes={() => {
          const action = pendingNav;
          setPendingNav(null);
          onApplyConfig();
          tabEntryConfigRef.current = { ...structuredClone(studioConfig), dirtyCount: 0 };
          action?.run();
        }}
        onNotNow={() => {
          const action = pendingNav;
          setPendingNav(null);
          tabEntryConfigRef.current = structuredClone(studioConfig);
          action?.run();
        }}
        onNo={() => {
          const action = pendingNav;
          setPendingNav(null);
          const reverted = structuredClone(tabEntryConfigRef.current);
          onUpdateConfig(() => reverted);
          action?.run();
        }}
        onCancel={() => setPendingNav(null)}
      />

      {/* Per-Game 10-Wallpaper Gallery & Custom Wallpaper Modal */}
      <GameWallpaperModal
        open={wallpaperModalOpen}
        game={featuredGame}
        onClose={() => setWallpaperModalOpen(false)}
        onToast={setActionToast}
      />

      {/* Game Tile Right-Click Context Menu */}
      <AnimatePresence>
        {gameContextMenu && (
          <>
            <div
              onClick={() => setGameContextMenu(null)}
              onContextMenu={(e) => {
                e.preventDefault();
                setGameContextMenu(null);
              }}
              style={{ position: "fixed", inset: 0, zIndex: 205 }}
            />
            <motion.div
              data-testid="game-tile-context-menu"
              role="menu"
              initial={{ opacity: 0, scale: 0.94, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -2 }}
              transition={{ type: "spring", stiffness: 520, damping: 34 }}
              className="ps5-gloss-panel"
              style={{
                position: "fixed",
                left: gameContextMenu.x,
                top: gameContextMenu.y,
                width: 256,
                zIndex: 210,
                padding: "8px 6px",
                borderRadius: 18,
                background: "rgba(11, 16, 28, 0.94)",
                backdropFilter: "blur(28px) saturate(145%)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <div
                style={{
                  padding: "6px 12px 8px",
                  fontSize: 11,
                  fontWeight: 700,
                  color: "rgba(255,255,255,0.62)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  borderBottom: "1px solid rgba(255,255,255,0.08)",
                  marginBottom: 4,
                }}
              >
                {gameContextMenu.game.title}
              </div>
              <button
                type="button"
                role="menuitem"
                data-testid="game-ctx-play"
                onClick={() => {
                  const target = gameContextMenu.game;
                  setGameContextMenu(null);
                  void handlePlayGameById(target);
                }}
                style={{
                  height: 36,
                  padding: "0 12px",
                  borderRadius: 11,
                  border: "none",
                  background: "transparent",
                  color: "#FFFFFF",
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                {tr(language, "ctx_play")}
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="game-ctx-play-profile"
                onClick={() => {
                  const target = gameContextMenu.game;
                  playCue("nav");
                  setGameContextMenu(null);
                  setPlayWithProfileGame(target);
                }}
                style={{
                  height: 36,
                  padding: "0 12px",
                  borderRadius: 11,
                  border: "none",
                  background: "transparent",
                  color: "#E2EEFF",
                  fontSize: 13.5,
                  fontWeight: 500,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                {tr(language, "ctx_play_with_profile")}
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="game-ctx-wallpaper"
                onClick={() => {
                  const target = gameContextMenu.game;
                  playCue("button");
                  setGameContextMenu(null);
                  setSelectedGameId(target.id);
                  setWallpaperModalOpen(true);
                }}
                style={{
                  height: 36,
                  padding: "0 12px",
                  borderRadius: 11,
                  border: "none",
                  background: "transparent",
                  color: "#E2EEFF",
                  fontSize: 13.5,
                  fontWeight: 500,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                {tr(language, "ctx_change_wallpaper")}
              </button>
              <div style={{ height: 1, margin: "4px 10px", background: "rgba(255,255,255,0.1)" }} />
              <button
                type="button"
                role="menuitem"
                data-testid="game-ctx-remove"
                onClick={() => {
                  const target = gameContextMenu.game;
                  playCue("nav");
                  setGameContextMenu(null);
                  setRemoveConfirmGame(target);
                }}
                style={{
                  height: 36,
                  padding: "0 12px",
                  borderRadius: 11,
                  border: "none",
                  background: "transparent",
                  color: "#FDA4AF",
                  fontSize: 13.5,
                  fontWeight: 500,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                {tr(language, "ctx_remove_game")}
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Play with a Profile Modal */}
      <AnimatePresence>
        {playWithProfileGame && (
          <div
            data-testid="play-with-profile-modal"
            role="dialog"
            aria-modal="true"
            onClick={() => setPlayWithProfileGame(null)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 215,
              backgroundColor: "rgba(3, 6, 15, 0.78)",
              backdropFilter: "blur(16px)",
              display: "grid",
              placeItems: "center",
              padding: 24,
            }}
          >
            <motion.div
              className="ps5-gloss-panel"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(560px, 100%)",
                padding: "26px 28px",
                display: "flex",
                flexDirection: "column",
                gap: 16,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: "rgba(205, 222, 245, 0.7)" }}>
                  {activeSlot ? activeSlot.display_name : "Controller Profile"}
                </div>
                <h2 style={{ margin: "4px 0 0", fontFamily: "var(--font-display)", fontSize: 23, fontWeight: 500, color: "#FFFFFF" }}>
                  Play {playWithProfileGame.title} with a Profile
                </h2>
                <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "rgba(214, 226, 244, 0.76)", lineHeight: 1.5 }}>
                  Choose an onboard bank or saved profile to flash and activate right before launching the game.
                </p>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {([1, 2, 3, 4] as EdgeSlotIndex[]).map((bankIdx) => {
                  const isGs = Boolean(activeSlot && isGameSirModel(activeSlot.model_id));
                  const gsWs = isGs && activeSlot ? loadGameSirWorkspace(activeSlot.model_id) : null;
                  const gsBank = gsWs ? gsWs.banks[bankIdx as GameSirBankNumber] : null;
                  const title = gsBank
                    ? gsBank.name
                    : studioConfig.edgeSlotNames[bankIdx] || `Bank ${bankIdx}`;
                  const meta = gsBank
                    ? `${reportRateCodeToHz(gsBank.fun.report_rate)} Hz · RS DZ ${gsBank.right_stick.deadzone.start}%`
                    : `Onboard Bank ${bankIdx} · Alt+${bankIdx}`;
                  return (
                    <button
                      key={bankIdx}
                      type="button"
                      data-testid={`play-profile-bank-${bankIdx}`}
                      onClick={() => void handleLaunchWithBankProfile(playWithProfileGame, bankIdx)}
                      className="ps5-gloss-tile"
                      style={{
                        padding: "14px 16px",
                        textAlign: "left",
                        cursor: "pointer",
                        color: "#FFFFFF",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                      }}
                    >
                      <span style={{ fontSize: 11, color: "rgba(195, 214, 240, 0.68)", fontWeight: 600 }}>
                        Bank {bankIdx}
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 600 }}>{title}</span>
                      <span style={{ fontSize: 12, color: "rgba(205, 222, 245, 0.72)" }}>{meta}</span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const isGs = Boolean(activeSlot && isGameSirModel(activeSlot.model_id));
                const gsProfiles = isGs && activeSlot ? loadGameSirWorkspace(activeSlot.model_id).gameProfiles : [];
                const savedList = isGs
                  ? gsProfiles.map((p) => ({
                      id: p.id,
                      name: p.gameName,
                      meta: `${p.exeHint || "GameSir Profile"} · ${reportRateCodeToHz(p.bank.fun.report_rate)} Hz`,
                    }))
                  : studioConfig.setups.map((s) => ({
                      id: s.id,
                      name: s.name,
                      meta: `${s.gameTag || "Custom Setup"} · by ${s.author || "You"}`,
                    }));
                if (savedList.length === 0) return null;
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.08em", color: "rgba(205, 222, 245, 0.64)", textTransform: "uppercase" }}>
                      Saved Custom Profiles
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 160, overflowY: "auto" }}>
                      {savedList.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void handleLaunchWithSavedSetup(playWithProfileGame, item.id)}
                          className="ps5-gloss-tile"
                          style={{
                            padding: "10px 14px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            cursor: "pointer",
                            color: "#FFFFFF",
                          }}
                        >
                          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{item.name}</span>
                          <span style={{ fontSize: 12, color: "rgba(205, 222, 245, 0.7)" }}>{item.meta}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setPlayWithProfileGame(null)}
                  className="ps5-frosted-pill"
                  style={{ height: 40, padding: "0 20px", fontSize: 13.5 }}
                >
                  {tr(language, "cancel")}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Permanent Dashboard Removal Warning Modal */}
      <AnimatePresence>
        {removeConfirmGame && (
          <div
            data-testid="remove-game-confirm-modal"
            role="dialog"
            aria-modal="true"
            onClick={() => setRemoveConfirmGame(null)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 215,
              backgroundColor: "rgba(3, 6, 15, 0.78)",
              backdropFilter: "blur(16px)",
              display: "grid",
              placeItems: "center",
              padding: 24,
            }}
          >
            <motion.div
              className="ps5-gloss-panel"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(480px, 100%)",
                padding: "26px 28px",
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <h2 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 600, color: "#FFFFFF" }}>
                Remove {removeConfirmGame.title}?
              </h2>
              <p style={{ margin: 0, fontSize: 14, color: "rgba(220, 230, 246, 0.84)", lineHeight: 1.55 }}>
                Warning: Removing this game hides it permanently from your Dashboard so it will not reappear during automatic library scans. Your actual game files on disk are not deleted, and you can restore hidden games later in Settings.
              </p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => setRemoveConfirmGame(null)}
                  className="ps5-frosted-pill"
                  style={{ height: 40, padding: "0 20px", fontSize: 13.5 }}
                >
                  {tr(language, "cancel")}
                </button>
                <button
                  type="button"
                  data-testid="confirm-remove-game-btn"
                  onClick={() => handleRemoveGameFromDashboard(removeConfirmGame)}
                  className="ps5-frosted-pill"
                  style={{
                    height: 40,
                    padding: "0 22px",
                    fontSize: 13.5,
                    color: "#FCA5A5",
                    background: "rgba(185, 28, 28, 0.28)",
                    borderColor: "rgba(248, 113, 113, 0.45)",
                  }}
                >
                  Remove Permanently
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PS5ControllersView({
  slots,
  activeSlot,
  cardFlipped,
  onToggleCardFlip,
  onSelectSlot,
  onConfigureStudio,
  onSwitchController,
  onChangeFinish,
  onRemoveSlot,
  onScanHardware,
}: {
  slots: PlayerSlot[];
  activeSlot: PlayerSlot | null;
  cardFlipped: boolean;
  onToggleCardFlip: () => void;
  onSelectSlot: (slotIndex: number) => void;
  onConfigureStudio: () => void;
  onSwitchController: (slotIndex: number) => void;
  onChangeFinish: (slotIndex: number) => void;
  onRemoveSlot: (slotIndex: number) => void;
  onScanHardware: () => void;
}) {
  const activeIdx = activeSlot?.slot_index ?? 1;
  const transportText = formatSlotTransport(activeSlot);

  return (
    <div
      data-testid="ps5-controllers-view"
      className="fx-fwoosh-in"
      style={{
        flex: 1,
        minHeight: 0,
        padding: "10px 48px 14px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 18,
      }}
    >
      {/* Upper Showcase Split: Left Hero Metadata & Actions | Right Frameless Floating Controller */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "1.05fr 0.95fr",
          alignItems: "center",
          gap: 32,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 620 }}>
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: "#7DB6FF",
                textTransform: "uppercase",
              }}
            >
              PLAYER {activeIdx} ACCESSORY
            </div>
            <h1
              style={{
                marginTop: 6,
                fontFamily: "var(--font-display)",
                fontSize: 48,
                fontWeight: 700,
                letterSpacing: "-0.025em",
                color: "#FFFFFF",
                lineHeight: 1.04,
              }}
            >
              {activeSlot ? activeSlot.display_name : "Empty Player Dock"}
            </h1>
            <p
              style={{
                marginTop: 8,
                fontSize: 14.5,
                color: "rgba(215, 228, 248, 0.78)",
              }}
            >
              {activeSlot
                ? activeSlot.connected
                  ? `${transportText} · ${activeSlot.polling_hz} Hz${activeSlot.firmware ? ` · Firmware ${activeSlot.firmware}` : ""}${activeSlot.battery_label && activeSlot.battery_label !== "Not reported" ? ` · ${activeSlot.battery_label}` : activeSlot.battery_pct !== null ? ` · ${activeSlot.battery_pct}% Battery` : ""}`
                  : `Offline (assigned locally) · ${activeSlot.macro_slots.length} macro paddles · ${activeSlot.motor_count} motors`
                : "Assign an EasySMX or GameSir controller or run a live hardware scan."}
            </p>
          </div>

          {activeSlot && activeSlot.available_finishes.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.68)" }}>Finish:</span>
              {activeSlot.available_finishes.map((fin) => {
                const selected = activeSlot.finish_id === fin.id;
                return (
                  <button
                    key={fin.id}
                    type="button"
                    onClick={() => !selected && onChangeFinish(activeSlot.slot_index)}
                    style={{
                      height: 30,
                      padding: "0 13px",
                      borderRadius: 999,
                      border: selected
                        ? "1.5px solid #FFFFFF"
                        : "1px solid rgba(255,255,255,0.18)",
                      backgroundColor: selected
                        ? "rgba(255,255,255,0.14)"
                        : "rgba(12, 18, 32, 0.55)",
                      color: "#FFFFFF",
                      fontSize: 12,
                      fontWeight: selected ? 700 : 500,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                    }}
                  >
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: "50%",
                        backgroundColor: fin.swatch_hex || "#CBD5E1",
                        border: "1px solid rgba(255,255,255,0.5)",
                      }}
                    />
                    {fin.label}
                  </button>
                );
              })}
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 11, flexWrap: "wrap", marginTop: 4 }}>
            {activeSlot ? (
              <>
                <button
                  type="button"
                  data-testid="ps5-ctrl-configure-btn"
                  onClick={onConfigureStudio}
                  className="ps5-frosted-pill-primary"
                  style={{ height: 46, padding: "0 26px", fontSize: 14.5 }}
                >
                  Configure Studio
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchController(activeSlot.slot_index)}
                  className="ps5-frosted-pill"
                  style={{ height: 46, padding: "0 20px", fontSize: 14 }}
                >
                  Switch Controller
                </button>
                <button
                  type="button"
                  onClick={onToggleCardFlip}
                  className="ps5-frosted-pill"
                  style={{ height: 46, padding: "0 20px", fontSize: 14 }}
                >
                  {cardFlipped ? "Show Front" : "Show Rear"}
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveSlot(activeSlot.slot_index)}
                  className="ps5-frosted-pill"
                  style={{
                    height: 46,
                    padding: "0 18px",
                    fontSize: 14,
                    color: "#FCA5A5",
                    borderColor: "rgba(248, 113, 113, 0.32)",
                  }}
                >
                  Remove
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSwitchController(activeIdx)}
                  className="ps5-frosted-pill-primary"
                  style={{ height: 46, padding: "0 26px", fontSize: 14.5 }}
                >
                  Choose Controller
                </button>
                <button
                  type="button"
                  onClick={onScanHardware}
                  className="ps5-frosted-pill"
                  style={{ height: 46, padding: "0 20px", fontSize: 14 }}
                >
                  Scan Hardware
                </button>
              </>
            )}
          </div>
        </div>

        {/* Right Frameless Floating Hero Controller */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            minHeight: 300,
          }}
        >
          {activeSlot ? (
            <motion.img
              key={`${activeSlot.model_id}-${activeSlot.finish_id}-${cardFlipped}`}
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: [0, -7, 0] }}
              transition={{
                opacity: { duration: 0.22 },
                scale: { type: "spring", stiffness: 320, damping: 26 },
                y: { repeat: Infinity, duration: 5.2, ease: "easeInOut" },
              }}
              src={cardFlipped ? activeSlot.rear_image_path : activeSlot.image_path}
              alt={activeSlot.display_name}
              onClick={onToggleCardFlip}
              style={{
                maxHeight: 336,
                maxWidth: "94%",
                objectFit: "contain",
                cursor: "pointer",
                filter: "drop-shadow(0 30px 48px rgba(0, 0, 0, 0.72))",
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => onSwitchController(activeIdx)}
              style={{
                width: 300,
                height: 200,
                borderRadius: 28,
                border: "1.5px dashed rgba(137, 194, 255, 0.35)",
                background: "rgba(12, 20, 38, 0.45)",
                color: "#93C5FD",
                fontSize: 15,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              + Assign Controller
            </button>
          )}
        </div>
      </div>

      {/* Bottom 4 Player Dock Cards matching Image 4 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 14,
          flexShrink: 0,
        }}
      >
        {[1, 2, 3, 4].map((num) => {
          const s = slots.find((item) => item.slot_index === num) ?? null;
          const isActive = activeIdx === num;
          return (
            <motion.button
              key={num}
              type="button"
              data-testid={`ps5-player-dock-${num}`}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.99 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              onClick={() => {
                if (s) {
                  playCue("nav");
                  onSelectSlot(num);
                } else {
                  playCue("enter");
                  onSwitchController(num);
                }
              }}
              className={isActive ? "ps5-focus-halo" : undefined}
              style={{
                height: 102,
                padding: "14px 18px",
                borderRadius: 18,
                background: isActive
                  ? "rgba(22, 32, 54, 0.84)"
                  : "rgba(14, 20, 34, 0.64)",
                backdropFilter: "blur(18px)",
                border: isActive ? "none" : "1px solid rgba(255, 255, 255, 0.14)",
                color: "#FFFFFF",
                textAlign: "left",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.62)", fontWeight: 600 }}>
                  Player {num}
                </div>
                <div
                  style={{
                    marginTop: 3,
                    fontSize: 15.5,
                    fontWeight: 700,
                    color: "#FFFFFF",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {s ? s.display_name : "Empty Dock"}
                </div>
                <div style={{ marginTop: 4, fontSize: 11.5, color: s?.connected ? "#6EE7B7" : "#93B4E8" }}>
                  {s ? formatSlotTransport(s) : "Click to assign"}
                </div>
              </div>

              {s ? (
                <img
                  src={s.image_path}
                  alt={s.display_name}
                  style={{
                    width: 82,
                    height: 62,
                    objectFit: "contain",
                    flexShrink: 0,
                    filter: "drop-shadow(0 8px 14px rgba(0,0,0,0.55))",
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 68,
                    height: 46,
                    borderRadius: 12,
                    border: "1px dashed rgba(137, 194, 255, 0.34)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#93C5FD",
                    fontSize: 18,
                    flexShrink: 0,
                  }}
                >
                  +
                </div>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

const failedLogoUrls = new Set<string>();

const HeroGameTitleWordmark = memo(function HeroGameTitleWordmark({ game }: { game: GameEntry | null }) {
  const [, setLogoTick] = useState(0);
  const [logoLoadedSrc, setLogoLoadedSrc] = useState<string | null>(null);

  if (!game) {
    return (
      <h1
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 52,
          fontWeight: 700,
          letterSpacing: "-0.028em",
          color: "#FFFFFF",
          lineHeight: 1.04,
          textShadow: "0 6px 28px rgba(0,0,0,0.75)",
        }}
      >
        Your Game Library
      </h1>
    );
  }

  const urls = getGameCoverUrls(game);
  // Prefer local Steam cached logo / predecoded 2x Steam logo first, skipping known failed URLs on frame 0.
  const logoCandidates = [urls.localLogoUrl, urls.logo2xUrl, urls.logoUrl].filter(
    (u, i, arr): u is string => Boolean(u) && arr.indexOf(u) === i && !failedLogoUrls.has(u as string)
  );
  const wordmarkSrc = logoCandidates[0] ?? null;
  const wordmarkReady = Boolean(
    wordmarkSrc &&
      (logoLoadedSrc === wordmarkSrc ||
        wordmarkSrc.startsWith("data:") ||
        isImagePredecoded(wordmarkSrc))
  );

  if (wordmarkSrc) {
    return (
      <div
        data-testid="horizon-hero-wordmark-wrap"
        data-contrast-boost="on"
        style={{
          position: "relative",
          display: "inline-flex",
          alignItems: "center",
          minHeight: 88,
          marginBottom: 10,
          padding: "4px 14px 4px 2px",
        }}
      >
        {wordmarkReady && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: "-6px -16px -6px -12px",
              borderRadius: 28,
              background:
                "radial-gradient(ellipse 68% 64% at 44% 52%, rgba(240, 246, 255, 0.18) 0%, rgba(220, 232, 248, 0.06) 48%, transparent 78%)",
              pointerEvents: "none",
            }}
          />
        )}
        <img
          key={wordmarkSrc}
          src={wordmarkSrc}
          alt={game.title}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth > 0 && e.currentTarget.naturalHeight > 0) {
              setLogoLoadedSrc(wordmarkSrc);
            } else {
              failedLogoUrls.add(wordmarkSrc);
              setLogoTick((n) => n + 1);
            }
          }}
          onError={() => {
            failedLogoUrls.add(wordmarkSrc);
            setLogoTick((n) => n + 1);
          }}
          style={{
            position: "relative",
            opacity: wordmarkReady ? 1 : 0,
            pointerEvents: "none",
            zIndex: 1,
            maxHeight: 92,
            maxWidth: 440,
            objectFit: "contain",
            transition: "opacity 140ms ease-out",
            filter: "drop-shadow(0 6px 16px rgba(0, 0, 0, 0.86))",
          }}
        />
      </div>
    );
  }

  return (
    <h1
      data-testid="horizon-hero-title-text"
      style={{
        fontFamily: "var(--font-display)",
        fontSize: "clamp(38px, 3.6vw, 56px)",
        fontWeight: 800,
        letterSpacing: "-0.03em",
        color: "#FFFFFF",
        lineHeight: 1.04,
        textShadow: "0 6px 28px rgba(0,0,0,0.82)",
        marginBottom: 6,
      }}
    >
      {game.title}
    </h1>
  );
});

const PS5GamesHome = memo(function PS5GamesHome({
  games,
  featuredGame,
  dailyPick,
  studioConfig,
  toast,
  onSelectGame,
  onOpenSearch,
  onOpenStudio,
  onRescan,
  onPlayGame,
  news,
  newsroom,
  spotlightItem,
  topCommunityItems,
  updateInfo,
  language,
  onPlayNews,
  onOpenCommunity,
  onOpenUpdateModal,
  currentlyPlayingTitle,
  hideNewsHub = false,
  onRefreshNewsroom,
  onOpenWallpaperPicker,
  onOpenGameContextMenu,
}: {
  games: GameEntry[];
  featuredGame: GameEntry | null;
  dailyPick: DailyGamePick | null;
  studioConfig: StudioConfigState;
  toast: string | null;
  onSelectGame: (id: string) => void;
  onOpenSearch: () => void;
  onOpenStudio: (tab?: StudioTabId) => void;
  onRescan: () => void;
  onPlayGame: () => void;
  news: NewsDispatchItem[];
  newsroom: NewsroomFeedResponse | null;
  spotlightItem: CommunityItem | null;
  topCommunityItems: CommunityItem[];
  updateInfo: UpdateCheckResult | null;
  language: string;
  onPlayNews: (item: NewsDispatchItem) => void;
  onOpenCommunity: () => void;
  onOpenUpdateModal: () => void;
  currentlyPlayingTitle?: string | null;
  hideNewsHub?: boolean;
  onRefreshNewsroom?: () => void;
  onOpenWallpaperPicker: () => void;
  onOpenGameContextMenu: (game: GameEntry, clientX: number, clientY: number) => void;
}) {
  const shelfGames = games.slice(0, 14);
  const activeBankName =
    studioConfig.edgeSlotNames[studioConfig.activeEdgeSlot] || "Default";
  const accentColor = featuredGame?.accent_hex || "#3B82F6";

  return (
    <div
      data-testid="ps5-games-home"
      className="fx-fwoosh-in"
      style={{
        flex: 1,
        minHeight: 0,
        padding: "10px 48px 18px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      {/* Top Large Console OS Game Dock (Pure GPU transform scale, ZERO layout reflows!) */}
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div
          className="scroll-clean"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
            overflowX: "auto",
            padding: "26px 20px 24px",
            margin: "-14px -10px -10px",
          }}
        >
          {shelfGames.map((g) => {
            const isSelected = featuredGame?.id === g.id;
            const isDaily = dailyPick?.game_id === g.id;
            return (
              <div
                key={g.id}
                style={{ display: "flex", alignItems: "center", gap: 22, flexShrink: 0 }}
              >
                <button
                  type="button"
                  data-custom-context-menu="true"
                  onClick={() => onSelectGame(g.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onOpenGameContextMenu(g, e.clientX, e.clientY);
                  }}
                  data-testid={`ps5-game-tile-${g.id}`}
                  className={`ps5-game-tile no-spring${isSelected ? " ps5-game-tile-selected ps5-focus-halo" : ""}`}
                  style={{
                    border: isSelected
                      ? "none"
                      : "1px solid rgba(255, 255, 255, 0.18)",
                    boxShadow: isSelected
                      ? `0 18px 34px rgba(0, 0, 0, 0.62), 0 0 22px ${accentColor}34`
                      : "0 10px 20px rgba(0, 0, 0, 0.4)",
                  }}
                >
                  <GameCoverArt
                    game={g}
                    variant="portrait"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                  {currentlyPlayingTitle &&
                  g.title.toLowerCase() === currentlyPlayingTitle.toLowerCase() ? (
                    <span
                      style={{
                        position: "absolute",
                        top: 9,
                        left: 9,
                        padding: "3px 9px",
                        borderRadius: 999,
                        backgroundColor: "rgba(6, 46, 36, 0.92)",
                        border: "1px solid rgba(52, 211, 153, 0.72)",
                        fontSize: 9.5,
                        fontWeight: 800,
                        letterSpacing: "0.06em",
                        color: "#A7F3D0",
                        textTransform: "uppercase",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <span
                        style={{
                          width: 5.5,
                          height: 5.5,
                          borderRadius: "50%",
                          backgroundColor: "#34D399",
                        }}
                      />
                      Playing
                    </span>
                  ) : isDaily ? (
                    <span
                      style={{
                        position: "absolute",
                        top: 9,
                        left: 9,
                        padding: "3px 9px",
                        borderRadius: 999,
                        backgroundColor: "rgba(6, 12, 24, 0.88)",
                        border: "1px solid rgba(137, 194, 255, 0.5)",
                        fontSize: 9.5,
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        color: "#FFFFFF",
                        textTransform: "uppercase",
                      }}
                    >
                      Play Today
                    </span>
                  ) : null}
                </button>

                {isSelected && (
                  <div style={{ paddingRight: 10, maxWidth: 260 }}>
                    <div
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 22,
                        fontWeight: 700,
                        color: "#FFFFFF",
                        lineHeight: 1.15,
                        textShadow: "0 3px 16px rgba(0,0,0,0.65)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {g.title}
                    </div>
                    <div
                      style={{
                        marginTop: 5,
                        fontSize: 13.5,
                        color: "rgba(255,255,255,0.78)",
                        textShadow: "0 2px 10px rgba(0,0,0,0.6)",
                      }}
                    >
                      {g.platform} · {g.genre || "PC Title"}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            data-testid="ps5-library-tile"
            onClick={onOpenSearch}
            className="ps5-game-tile no-spring"
            style={{
              width: 124,
              height: 124,
              borderRadius: 20,
              border: "1px solid rgba(255,255,255,0.18)",
              backgroundColor: "rgba(12, 18, 30, 0.78)",
              boxShadow: "0 10px 20px rgba(0, 0, 0, 0.38)",
              color: "#FFFFFF",
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              flexShrink: 0,
            }}
          >
            <LibraryGridGlyph />
            <span style={{ fontSize: 12.5, fontWeight: 600, color: "rgba(255,255,255,0.9)" }}>
              Library
            </span>
          </button>
        </div>
      </div>

      {/* Mid Row: Left 4-Module Latest News Hub (hidden when user is in GameSir mode) */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-start",
          margin: "8px 0",
          minHeight: hideNewsHub ? 170 : undefined,
        }}
      >
        {!hideNewsHub && (
          <HorizonNewsHub
            news={news}
            newsroom={newsroom}
            spotlightItem={spotlightItem}
            topCommunityItems={topCommunityItems}
            updateInfo={updateInfo}
            language={language}
            onPlayVideoNews={onPlayNews}
            onOpenCommunity={onOpenCommunity}
            onOpenUpdateModal={onOpenUpdateModal}
            onRefreshNewsroom={onRefreshNewsroom}
          />
        )}
      </div>

      {/* Bottom Hero Row: Left Game Wordmark + Actions | Center-Bottom "Support me ?" Line-Draw Widget */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "flex-start",
          gap: 32,
          paddingRight: 520,
        }}
      >
        {/* Left Game Title / High-Res Wordmark + Clean Actions */}
        <div style={{ maxWidth: 660 }}>
          <HeroGameTitleWordmark game={featuredGame} />

          <div
            style={{
              marginTop: 6,
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            {currentlyPlayingTitle &&
              featuredGame &&
              featuredGame.title.toLowerCase() === currentlyPlayingTitle.toLowerCase() && (
                <span
                  data-testid="hero-currently-playing-badge"
                  style={{
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: "rgba(16, 185, 129, 0.22)",
                    border: "1px solid rgba(52, 211, 153, 0.58)",
                    color: "#A7F3D0",
                    fontSize: 11.5,
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      width: 6.5,
                      height: 6.5,
                      borderRadius: "50%",
                      backgroundColor: "#34D399",
                      boxShadow: "0 0 8px #34D399",
                    }}
                  />
                  Currently Playing
                </span>
              )}
            <p
              style={{
                margin: 0,
                fontSize: 15,
                color: "rgba(255,255,255,0.84)",
                textShadow: "0 2px 12px rgba(0,0,0,0.7)",
              }}
            >
              {featuredGame
                ? `${featuredGame.platform} · ${featuredGame.genre || "PC Title"} · Setup: ${activeBankName}`
                : "Scan Steam, Epic, Riot, HoYoPlay, Roblox, or add a game folder to begin."}
            </p>
          </div>

          <div style={{ marginTop: 20, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {featuredGame ? (
              <button
                type="button"
                data-testid="ps5-play-btn"
                onClick={onPlayGame}
                className="ps5-frosted-pill-primary"
                style={{ height: 48, padding: "0 34px", fontSize: 16 }}
              >
                &#9654;&nbsp; {tr(language, "play")}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRescan}
                className="ps5-frosted-pill-primary"
                style={{ height: 48, padding: "0 28px", fontSize: 15.5 }}
              >
                {tr(language, "rescanGames")}
              </button>
            )}

            <button
              type="button"
              data-testid="ps5-configure-btn"
              onClick={() => onOpenStudio("buttons")}
              className="ps5-frosted-pill"
              style={{ height: 48, padding: "0 24px", fontSize: 15 }}
            >
              {tr(language, "openStudio")}
            </button>

            <button
              type="button"
              onClick={onRescan}
              title="Rescan installed games"
              className="ps5-icon-circle"
              style={{ width: 48, height: 48 }}
            >
              <RefreshGlyph />
            </button>

            <button
              type="button"
              onClick={onOpenSearch}
              title="Add a custom game or folder"
              className="ps5-icon-circle"
              style={{ width: 48, height: 48, fontSize: 20, fontWeight: 700 }}
            >
              +
            </button>

            {featuredGame && (
              <button
                type="button"
                data-testid="horizon-wallpaper-btn"
                onClick={onOpenWallpaperPicker}
                title="Change game background wallpaper"
                className="ps5-frosted-pill"
                style={{ height: 48, padding: "0 18px", fontSize: 13 }}
              >
                Wallpaper
              </button>
            )}
          </div>

          {toast && (
            <div style={{ marginTop: 10, fontSize: 13, color: "#9BD0FF", fontWeight: 500 }}>
              {toast}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

function ControlCenterGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
      <line x1="4" y1="7" x2="20" y2="7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="9" cy="7" r="2.2" fill="currentColor" />
      <line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="15" cy="12" r="2.2" fill="currentColor" />
      <line x1="4" y1="17" x2="20" y2="17" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="11" cy="17" r="2.2" fill="currentColor" />
    </svg>
  );
}

function SearchGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" />
      <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SettingsGearGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.9" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PadIconGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
      <path
        d="M6.5 9h11a4 4 0 0 1 3.9 4.8l-.8 3.6a2.3 2.3 0 0 1-3.8 1.2l-2.2-1.9h-5.2l-2.2 1.9a2.3 2.3 0 0 1-3.8-1.2l-.8-3.6A4 4 0 0 1 6.5 9Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path d="M8.5 11.5v3M7 13h3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="16.2" cy="12.2" r="0.9" fill="currentColor" />
      <circle cx="17.8" cy="13.8" r="0.9" fill="currentColor" />
    </svg>
  );
}

function LibraryGridGlyph() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
      <rect x="4" y="4" width="6.8" height="6.8" rx="1.8" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13.2" y="4" width="6.8" height="6.8" rx="1.8" stroke="currentColor" strokeWidth="1.8" />
      <rect x="4" y="13.2" width="6.8" height="6.8" rx="1.8" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13.2" y="13.2" width="6.8" height="6.8" rx="1.8" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function RefreshGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
      <path d="M19 12a7 7 0 1 1-2.1-5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M19 4.5v3.8h-3.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
