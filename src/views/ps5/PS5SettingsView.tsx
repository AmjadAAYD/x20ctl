import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  backend,
  type DiscordRpcStatus,
  type GuideDaemonConfig,
  type GuideQuickCombo,
  type PlayerSlot,
  type UpdateCheckResult,
} from "../../bridge";
import { playCue } from "../../audio";
import { LANGUAGE_OPTIONS, tr, type AppLang } from "../../i18n";
import { useEscapeLayer } from "../../lib/escapeStack";
import { formatSlotTransport } from "../../components/HardwareRender";
import { DisconnectDiagnosticsPanel } from "../../components/DisconnectDiagnosticsPanel";
import { SmartDiagnosisWizard } from "../../components/SmartDiagnosisWizard";
import { FaqSectionPanel } from "../../components/FaqSectionPanel";
import { FeedbackSupportPanel } from "../../components/FeedbackSupportPanel";
import { GameDatabaseSettingsPanel } from "../../components/GameDatabaseSettingsPanel";
import { OverlaySettingsPanel } from "../../components/OverlaySettingsPanel";
import {
  AMBIENT_VARIANTS,
  getAmbientVariantById,
  pickMashupPair,
  useAmbientSettings,
  type AmbientMode,
} from "../../lib/ambientEngine";
import { useGpuProfile, type PerformancePreference } from "../../lib/gpuTier";
import type { StudioConfigState } from "../studio/studioConfig";
import {
  GITHUB_ISSUES_URL,
  GITHUB_REPO_URL,
  SUPPORT_KOFI_URL,
  SUPPORT_REFERRAL_URL,
} from "../../components/SupportPopover";

type SettingsSectionId =
  | "diagnostics"
  | "overlay"
  | "gamedb"
  | "appearance"
  | "presence"
  | "language"
  | "updates"
  | "audio"
  | "pcmode"
  | "faq"
  | "feedback_support"
  | "support";

interface PS5SettingsViewProps {
  open: boolean;
  activeSlot: PlayerSlot | null;
  studioConfig: StudioConfigState;
  muted: boolean;
  autoUpdate: boolean;
  introAtLaunch: boolean;
  offlineMode: boolean;
  language: string;
  updateInfo: UpdateCheckResult | null;
  checkingUpdates: boolean;
  discordEnabled?: boolean;
  discordTrackGames?: boolean;
  discordClientId?: string;
  discordStatus?: DiscordRpcStatus | null;
  trayPopoverMode?: boolean;
  guideDaemonConfig?: GuideDaemonConfig;
  onUpdateGuideDaemonConfig?: (patch: Partial<GuideDaemonConfig>) => void;
  onClose: () => void;
  onSelectTheme: (theme: "v027" | "ps5") => void;
  onSelectLanguage: (lang: AppLang) => void;
  onToggleMuted: () => void;
  onToggleAutoUpdate: () => void;
  onToggleIntroAtLaunch: () => void;
  onToggleOfflineMode: () => void;
  onToggleDiscord?: () => void;
  onToggleDiscordTrackGames?: () => void;
  onChangeDiscordClientId?: (id: string) => void;
  onToggleTrayPopoverMode?: () => void;
  onPreviewTrayPopover?: () => void;
  onCheckUpdatesNow: () => void;
  onOpenUpdateModal: () => void;
  onReplayIntro: () => void;
  onTogglePcMode: () => void;
  onToggleHaptics: () => void;
  onToggleMouseMode: () => void;
  onScanLiveControllers: () => void;
}

/**
 * Spatial Horizon Settings:
 * Full-scale console system layer with distinct obsidian-graphite & deep teal-slate atmosphere,
 * spatial depth entrance transition, instant zero-stall tab switches, and original Voltgeist credits.
 */
export function PS5SettingsView({
  open,
  activeSlot,
  studioConfig,
  muted,
  autoUpdate,
  introAtLaunch,
  offlineMode,
  language,
  updateInfo,
  checkingUpdates,
  discordEnabled = true,
  discordTrackGames = true,
  discordClientId = "",
  discordStatus = null,
  trayPopoverMode = true,
  guideDaemonConfig,
  onUpdateGuideDaemonConfig,
  onClose,
  onSelectTheme,
  onSelectLanguage,
  onToggleMuted,
  onToggleAutoUpdate,
  onToggleIntroAtLaunch,
  onToggleOfflineMode,
  onToggleDiscord,
  onToggleDiscordTrackGames,
  onChangeDiscordClientId,
  onToggleTrayPopoverMode,
  onPreviewTrayPopover,
  onCheckUpdatesNow,
  onOpenUpdateModal,
  onReplayIntro,
  onTogglePcMode,
  onToggleHaptics,
  onToggleMouseMode,
  onScanLiveControllers,
}: PS5SettingsViewProps) {
  const [section, setSection] = useState<SettingsSectionId>("diagnostics");
  const [diagLog, setDiagLog] = useState<string[]>([
    "Ready · Safe hardware read/write verification active.",
  ]);
  const [scanning, setScanning] = useState(false);
  const [apexNoticeOpen, setApexNoticeOpen] = useState(false);
  const [hiddenCount, setHiddenCount] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem("voltgeist_hidden_games_v1");
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.length : 0;
    } catch {
      return 0;
    }
  });
  const [ambient, updateAmbient] = useAmbientSettings();
  const [gpuProfile, setGpuPref] = useGpuProfile();

  useEscapeLayer(open, () => {
    playCue("back");
    onClose();
  });

  if (!open) return null;

  const railItems: { id: SettingsSectionId; label: string; glyph: ReactNode }[] = [
    { id: "diagnostics", label: tr(language, "diagnosticsTitle"), glyph: <DiagGlyph /> },
    { id: "overlay", label: "3D HUD Overlay", glyph: <OverlayGlyph /> },
    { id: "gamedb", label: "Game Databases", glyph: <DatabaseGlyph /> },
    { id: "appearance", label: tr(language, "settings_appearance"), glyph: <SparkGlyph /> },
    { id: "presence", label: tr(language, "settings_presence"), glyph: <DiscordGlyph /> },
    { id: "language", label: tr(language, "languageTitle"), glyph: <GlobeGlyph /> },
    { id: "updates", label: tr(language, "updatesTitle"), glyph: <SyncGlyph /> },
    { id: "audio", label: tr(language, "settings_audio"), glyph: <WaveGlyph /> },
    { id: "pcmode", label: tr(language, "settings_pcmode"), glyph: <BridgeGlyph /> },
    { id: "faq", label: tr(language, "settings_faq"), glyph: <FaqGlyph /> },
    { id: "feedback_support", label: tr(language, "settings_feedback_support"), glyph: <SupportChatGlyph /> },
    { id: "support", label: tr(language, "settings_about"), glyph: <HeartGlyph /> },
  ];

  async function runReadScan() {
    if (scanning) return;
    setScanning(true);
    playCue("enter");
    setDiagLog((prev) => [
      "Scanning USB, 2.4 GHz receivers, XInput slots, and live Bluetooth LE...",
      ...prev.slice(0, 5),
    ]);
    try {
      const hw = await backend.scanLiveHardware();
      onScanLiveControllers();
      setDiagLog((prev) => [
        `[OK] ${hw.active_transport_summary} · Live BLE ${hw.ble_devices.length} · USB ${hw.usb_links.length} · XInput ${hw.xinput_slots.filter((x) => x.connected).length}`,
        ...prev.slice(0, 5),
      ]);
    } catch (e) {
      setDiagLog((prev) => [
        `[ERR] ${e instanceof Error ? e.message : String(e)}`,
        ...prev.slice(0, 5),
      ]);
    } finally {
      setScanning(false);
    }
  }

  async function runWriteScan() {
    if (scanning) return;
    setScanning(true);
    playCue("enter");
    setDiagLog((prev) => [
      "Verifying KeyLinker CRC-8 0xEB framing & read-back safety...",
      ...prev.slice(0, 5),
    ]);
    try {
      const res = await backend.runProtocolSelfTest();
      setDiagLog((prev) => [
        `[${res.passed ? "VERIFIED" : "FAILED"}] CRC ${res.crc_table_ok ? "OK" : "ERR"} · Safe Write Policy ${res.ota_guard_ok ? "Active" : "Check"} · ${res.notes}`,
        ...prev.slice(0, 5),
      ]);
    } catch (e) {
      setDiagLog((prev) => [
        `[ERR] ${e instanceof Error ? e.message : String(e)}`,
        ...prev.slice(0, 5),
      ]);
    } finally {
      setScanning(false);
    }
  }

  function handleRestoreHiddenGames() {
    playCue("enter");
    try {
      window.localStorage.removeItem("voltgeist_hidden_games_v1");
      window.dispatchEvent(new CustomEvent("x20-hidden-games-updated"));
      setHiddenCount(0);
    } catch {
      // ignore
    }
  }

  const mashupPair = pickMashupPair(ambient.mashupSeed);

  const content = (
    <motion.div
      data-testid="ps5-settings-view"
      initial={{ opacity: 0, scale: 0.96, y: 22 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, y: 14 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 138,
        backgroundColor: "#0B0F13",
        backgroundImage:
          "radial-gradient(64% 70% at 86% 6%, rgba(28, 96, 106, 0.34) 0%, rgba(14, 21, 27, 0.96) 50%, #090C10 100%), radial-gradient(46% 52% at 10% 92%, rgba(44, 64, 78, 0.22) 0%, transparent 66%)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* Full-Scale Open Spatial Top Bar */}
      <header
        style={{
          height: 86,
          padding: "0 64px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid rgba(226, 238, 246, 0.09)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <button
            type="button"
            data-testid="ps5-settings-close"
            onClick={() => {
              playCue("back");
              onClose();
            }}
            className="ps5-icon-circle"
            title="Back to Horizon Mode (Esc)"
            style={{ width: 46, height: 46 }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <img
              src="/brand/voltgeist-icon.png"
              alt="Voltgeist"
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                boxShadow: "0 4px 14px rgba(0, 0, 0, 0.45)",
              }}
            />
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 34,
                fontWeight: 300,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
                lineHeight: 1.05,
              }}
            >
              {tr(language, "settings")}
            </h1>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 14, color: "rgba(205, 224, 236, 0.76)" }}>
          <span>
            {activeSlot
              ? `${activeSlot.display_name} · ${formatSlotTransport(activeSlot)}`
              : "No Active Controller"}
          </span>
          <span style={{ opacity: 0.35 }}>|</span>
          <span>V0.028 · {language.toUpperCase()}</span>
        </div>
      </header>

      {/* Generous Two-Column Full-Viewport Spatial Layout */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "332px minmax(0, 1fr)",
          gap: 64,
          padding: "32px 64px 36px",
        }}
      >
        {/* Left Frameless Navigation Column */}
        <motion.div
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.24, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            minHeight: 0,
            borderRight: "1px solid rgba(226, 238, 246, 0.08)",
            paddingRight: 28,
          }}
        >
          <nav aria-label="Horizon Settings sections" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {railItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`ps5-settings-tab-${item.id}`}
                  onClick={() => {
                    playCue("nav");
                    setSection(item.id);
                  }}
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    height: 56,
                    padding: "0 20px",
                    borderRadius: 14,
                    border: "none",
                    background: "transparent",
                    color: active ? "#FFFFFF" : "rgba(204, 220, 232, 0.66)",
                    cursor: "pointer",
                    textAlign: "left",
                    fontFamily: "var(--font-display)",
                    fontSize: 17,
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="ps5-settings-rail-bar"
                      transition={{ type: "spring", stiffness: 520, damping: 38 }}
                      style={{
                        position: "absolute",
                        inset: 0,
                        borderRadius: 14,
                        background: "rgba(94, 234, 212, 0.11)",
                        borderLeft: "3px solid #5EEAD4",
                        boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.12)",
                        pointerEvents: "none",
                      }}
                    />
                  )}
                  <span style={{ position: "relative", zIndex: 1, opacity: active ? 1 : 0.72, display: "inline-flex", color: active ? "#5EEAD4" : "inherit" }}>
                    {item.glyph}
                  </span>
                  <span style={{ position: "relative", zIndex: 1 }}>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Clean Hardware Status Footnote (Zero cryptic jargon!) */}
          {activeSlot && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: "18px 8px 6px",
                borderTop: "1px solid rgba(226, 238, 246, 0.09)",
              }}
            >
              <img
                src={activeSlot.image_path}
                alt={activeSlot.display_name}
                style={{ width: 64, height: 46, objectFit: "contain", opacity: 0.96 }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: "#FFFFFF" }}>
                  {activeSlot.display_name}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: activeSlot.connected ? "#5EEAD4" : "rgba(182, 202, 218, 0.68)",
                    marginTop: 3,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: activeSlot.connected ? "#34D399" : "#64748B",
                    }}
                  />
                  <span>
                    {activeSlot.connected
                      ? formatSlotTransport(activeSlot)
                      : "Offline · Local profile"}
                  </span>
                </div>
              </div>
            </div>
          )}
        </motion.div>

        {/* Right Full-Width Open Hairline Inspector (Zero empty right void, instant tab switches) */}
        <section
          className="scroll-clean"
          style={{
            overflowY: "auto",
            paddingRight: 18,
            width: "100%",
            maxWidth: 1180,
          }}
        >
          <motion.div
            key={section}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{ display: "flex", flexDirection: "column", gap: 28 }}
          >
            {section === "diagnostics" && (
              <>
                <SettingsSectionTitle
                  title={tr(language, "diagnosticsTitle")}
                  subtitle="Scan connected receivers and Bluetooth LE radios, verify KeyLinker framing, and inspect live hardware telemetry."
                />
                <div className="hz-hairline-list">
                  <HairlineActionRow
                    title="Read Scan (Live Hardware Inventory)"
                    desc="Probes USB links, 2.4 GHz wireless dongles, live gamepad slots, and advertising Bluetooth LE devices."
                    cta={scanning ? "Scanning..." : "Run Read Scan"}
                    primary
                    onClick={() => void runReadScan()}
                  />
                  <HairlineActionRow
                    title="Write Scan & Protocol Self-Test"
                    desc="Verifies KeyLinker packet CRC-8 0xEB framing and read-back verification readiness without modifying your controller."
                    cta="Verify Protocol"
                    onClick={() => void runWriteScan()}
                  />
                  <HairlineActionRow
                    title="Bluetooth Pairing"
                    desc="Open system Bluetooth settings if you prefer pairing EasySMX controllers directly."
                    cta="Open Bluetooth"
                    onClick={() => {
                      playCue("enter");
                      void backend.openExternalUrl("ms-settings:bluetooth").catch(() => {});
                    }}
                  />
                  <HairlineActionRow
                    title="Report Hardware Compatibility"
                    desc="Share a diagnostic note on GitHub to help expand native support for more EasySMX & GameSir models."
                    cta="Open GitHub Issue"
                    onClick={() => {
                      playCue("enter");
                      void backend.openExternalUrl(GITHUB_ISSUES_URL).catch(() => {});
                    }}
                  />
                </div>

                {/* Guided Smart Diagnosis Wizard (Question -> Consent -> Real Probes -> Verdict) */}
                <SmartDiagnosisWizard activeSlot={activeSlot} />

                {/* Live Controller Disconnect Watchdog ("Black Box") & Windows USB Power Audit */}
                <DisconnectDiagnosticsPanel />

                {/* Clean Full-Scale Telemetry Stream */}
                <div data-testid="ps5-diag-log" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, letterSpacing: "0.12em", color: "rgba(182, 214, 224, 0.78)", textTransform: "uppercase" }}>
                      Live Telemetry Output
                    </span>
                    <span style={{ fontSize: 12.5, color: "#5EEAD4" }}>Read-Only Safe Mode</span>
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 13.5,
                      color: "#E2F2FA",
                      background: "rgba(6, 12, 16, 0.56)",
                      borderTop: "1px solid rgba(255, 255, 255, 0.1)",
                      borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
                      padding: "16px 18px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 7,
                    }}
                  >
                    {diagLog.map((line, i) => (
                      <div key={i} style={{ opacity: i === 0 ? 1 : 0.65 }}>{line}</div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {section === "appearance" && (
              <>
                <SettingsSectionTitle
                  title={tr(language, "settings_appearance")}
                  subtitle="Customize Horizon (Main Theme), manage hidden dashboard games, or tune the 100-variant ambient motion canvas."
                />
                <div className="hz-hairline-list">
                  {/* Universal Graphics & Performance Mode (auto-optimized for Integrated Graphics / low-spec PCs) */}
                  <div className="hz-row" data-testid="settings-performance-row" style={{ padding: "22px 8px", flexWrap: "wrap", gap: 14 }}>
                    <div style={{ minWidth: 0, flex: "1 1 320px" }}>
                      <div style={{ fontSize: 17.5, fontWeight: 500, color: "#FFFFFF" }}>
                        Graphics &amp; Performance Mode
                      </div>
                      <div style={{ fontSize: 14, color: "rgba(195, 214, 226, 0.74)", marginTop: 4, lineHeight: 1.5 }}>
                        Detected GPU: <strong style={{ color: "#E2F2FA" }}>{gpuProfile.renderer}</strong>
                        {" · "}Active Tier:{" "}
                        <strong style={{ color: "#5EEAD4" }}>
                          {gpuProfile.effectiveTier === "fast"
                            ? "Fast (Zero-Lag iGPU Mode)"
                            : gpuProfile.effectiveTier === "balanced"
                              ? "Balanced"
                              : "Full Visuals"}
                        </strong>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {(
                        [
                          { id: "auto", label: "Auto" },
                          { id: "fast", label: "Fast (iGPU)" },
                          { id: "balanced", label: "Balanced" },
                          { id: "ultra", label: "Full Visuals" },
                        ] as { id: PerformancePreference; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`perf-mode-${opt.id}`}
                          onClick={() => {
                            playCue("nav");
                            setGpuPref(opt.id);
                          }}
                          className={gpuProfile.preference === opt.id ? "ps5-chip-active" : "ps5-chip"}
                          style={{ height: 38, padding: "0 16px", fontSize: 13.5 }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Interactive Theme Layout: Horizon (Main) vs Apex (Not Recommended, clickable notice) */}
                  <div className="hz-row" style={{ padding: "22px 8px", flexDirection: "column", alignItems: "stretch", gap: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontSize: 17.5, fontWeight: 500, color: "#FFFFFF" }}>Interface Theme</div>
                        <div style={{ fontSize: 14, color: "rgba(195, 214, 226, 0.72)", marginTop: 4 }}>
                          Horizon is the active flagship interface with full GameSir, EasySMX, and Xbox support.
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                      <div
                        className="ps5-gloss-tile"
                        style={{
                          padding: "16px 18px",
                          background: "rgba(255, 255, 255, 0.1)",
                          borderColor: "rgba(255, 255, 255, 0.34)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ fontSize: 16, fontWeight: 600, color: "#FFFFFF" }}>Horizon</span>
                          <span className="ps5-status-indicator" style={{ fontSize: 11, padding: "2px 10px" }}>Active · Recommended</span>
                        </div>
                        <div style={{ fontSize: 13, color: "rgba(210, 224, 244, 0.78)", lineHeight: 1.45 }}>
                          Modern console dashboard, per-controller wallpapers, Precision Response Builder, and full native Studio.
                        </div>
                      </div>

                      <div
                        className="ps5-gloss-tile"
                        data-testid="apex-theme-card"
                        style={{
                          padding: "16px 18px",
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 16, fontWeight: 600, color: "rgba(255,255,255,0.82)" }}>Apex (Legacy)</span>
                          <button
                            type="button"
                            data-testid="apex-not-recommended-btn"
                            onClick={() => {
                              playCue("nav");
                              setApexNoticeOpen((v) => !v);
                            }}
                            className="ps5-frosted-pill"
                            style={{
                              height: 28,
                              padding: "0 12px",
                              fontSize: 11.5,
                              color: "#FCD34D",
                              background: "rgba(180, 83, 9, 0.24)",
                              borderColor: "rgba(251, 191, 36, 0.42)",
                            }}
                          >
                            {tr(language, "apex_not_recommended")}
                          </button>
                        </div>
                        <div style={{ fontSize: 13, color: "rgba(195, 214, 226, 0.68)", lineHeight: 1.45 }}>
                          Legacy 4-slot royal-navy desktop layout. Click "Not Recommended" for deprecation details.
                        </div>
                        {apexNoticeOpen && (
                          <div
                            data-testid="apex-deprecation-notice"
                            style={{
                              padding: "10px 12px",
                              borderRadius: 10,
                              background: "rgba(180, 83, 9, 0.16)",
                              border: "1px solid rgba(251, 191, 36, 0.34)",
                              fontSize: 12.5,
                              color: "#FEF3C7",
                              lineHeight: 1.5,
                            }}
                          >
                            {tr(language, "apex_deprecation_body")}
                          </div>
                        )}
                        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 2 }}>
                          <button
                            type="button"
                            data-testid="ps5-switch-classic-btn"
                            onClick={() => onSelectTheme("v027")}
                            className="ps5-frosted-pill"
                            style={{ height: 36, padding: "0 16px", fontSize: 12.5 }}
                          >
                            Switch to Apex (Restart)
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {hiddenCount > 0 && (
                    <HairlineActionRow
                      title="Restore Hidden Dashboard Games"
                      desc={`${hiddenCount} game${hiddenCount === 1 ? "" : "s"} currently hidden from your Games Dashboard.`}
                      cta="Restore All Games"
                      testId="restore-hidden-games-btn"
                      onClick={handleRestoreHiddenGames}
                    />
                  )}
                  <div className="hz-row" style={{ padding: "22px 8px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontSize: 17.5, fontWeight: 500, color: "#FFFFFF" }}>Ambient Motion Mode</div>
                      <div style={{ fontSize: 14.5, color: "rgba(195, 214, 226, 0.7)", marginTop: 4 }}>
                        {ambient.mode === "mashup"
                          ? `Smart Mashup: ${mashupPair[0].name} + ${mashupPair[1].name}`
                          : ambient.mode === "fixed"
                            ? `Fixed Variant: ${getAmbientVariantById(ambient.fixedVariantId).name}`
                            : `Auto-Cycle every ${ambient.cycleMinutes} min across 100 presets`}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      {(
                        [
                          { id: "mashup", label: "Smart Mashup" },
                          { id: "cycle", label: "Auto-Cycle" },
                          { id: "fixed", label: "Fixed" },
                        ] as { id: AmbientMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateAmbient({ mode: m.id })}
                          className={ambient.mode === m.id ? "ps5-chip-active" : "ps5-chip"}
                          style={{ height: 38, padding: "0 16px", fontSize: 13.5 }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="hz-row" style={{ padding: "22px 8px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontSize: 17.5, fontWeight: 500, color: "#FFFFFF" }}>
                        {ambient.mode === "fixed" ? "Selected Backdrop Variant" : "Cycle Interval"}
                      </div>
                      <div style={{ fontSize: 14.5, color: "rgba(195, 214, 226, 0.7)", marginTop: 4 }}>
                        {ambient.mode === "fixed"
                          ? "Choose any of the 100 procedural ambient motion shaders."
                          : "Minimum 1-minute transition cadence keeps thermals cool."}
                      </div>
                    </div>
                    {ambient.mode === "fixed" ? (
                      <select
                        value={ambient.fixedVariantId}
                        onChange={(e) => updateAmbient({ mode: "fixed", fixedVariantId: Number(e.target.value) })}
                        className="hz-select"
                        style={{ height: 42, fontSize: 14 }}
                      >
                        {AMBIENT_VARIANTS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({v.familyLabel})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div style={{ display: "flex", gap: 8 }}>
                        {([1, 2, 5, 10, 15] as const).map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => updateAmbient({ cycleMinutes: mins })}
                            className={ambient.cycleMinutes === mins ? "ps5-chip-active" : "ps5-chip"}
                            style={{ height: 38, padding: "0 15px", fontSize: 13.5 }}
                          >
                            {mins}m
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <HairlineSwitchRow
                    title="Startup Console Wake"
                    desc="Play the calm twilight console wake animation and warm low-pass chord when Voltgeist launches."
                    checked={introAtLaunch}
                    onToggle={onToggleIntroAtLaunch}
                  />
                  <HairlineActionRow
                    title="Preview Console Wake"
                    desc="Replay the calm WebGL2 twilight wake transition immediately."
                    cta="Replay Wake"
                    onClick={onReplayIntro}
                  />
                </div>
              </>
            )}

            {section === "presence" && (
              <>
                <SettingsSectionTitle
                  title="Console Mode, Discord & System Tray"
                  subtitle="Hold the Xbox / Home button anywhere in Windows to wake Horizon Fullscreen Console Mode, press Home + RB for the gamepad-navigable Quick Blade over games, share live controller telemetry on Discord, and monitor battery directly on the taskbar."
                />
                <div className="hz-hairline-list">
                  <HairlineSwitchRow
                    title="Global Xbox / Home Button (PS5 Dual-Action)"
                    desc="Listens natively in the background even while minimized to tray or inside borderless games. Hold Home for Fullscreen Console Mode; use the Quick Blade combo for instant profile, RGB, Eco, and vibration control."
                    checked={guideDaemonConfig?.enabled ?? true}
                    onToggle={() =>
                      onUpdateGuideDaemonConfig?.({
                        enabled: !(guideDaemonConfig?.enabled ?? true),
                      })
                    }
                  />

                  <div className="hz-row" style={{ padding: "20px 8px", flexWrap: "wrap", gap: 14 }}>
                    <div>
                      <div style={{ fontSize: 17, fontWeight: 500, color: "#FFFFFF" }}>
                        Console Wake Hold Duration
                      </div>
                      <div style={{ fontSize: 14, color: "rgba(195, 214, 226, 0.7)", marginTop: 4 }}>
                        How long to hold Xbox / Home before pulsing haptics and toggling Horizon Console Mode.
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      {([500, 750, 1000] as const).map((ms) => {
                        const active = (guideDaemonConfig?.hold_ms ?? 750) === ms;
                        return (
                          <button
                            key={ms}
                            type="button"
                            data-testid={`guide-hold-${ms}`}
                            onClick={() => {
                              playCue("nav");
                              onUpdateGuideDaemonConfig?.({ hold_ms: ms });
                            }}
                            className={active ? "ps5-chip-active" : "ps5-chip"}
                            style={{ height: 38, padding: "0 15px", fontSize: 13.5 }}
                          >
                            {ms}ms
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="hz-row" style={{ padding: "20px 8px", flexWrap: "wrap", gap: 14 }}>
                    <div>
                      <div style={{ fontSize: 17, fontWeight: 500, color: "#FFFFFF" }}>
                        Always-On-Top Quick Blade Combo
                      </div>
                      <div style={{ fontSize: 14, color: "rgba(195, 214, 226, 0.7)", marginTop: 4 }}>
                        Summons the gamepad-navigable Quick Blade right over desktop or borderless games (press B to dismiss).
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {(
                        [
                          { id: "home_rb", label: "Home + RB" },
                          { id: "home_start", label: "Home + Start" },
                          { id: "double_tap", label: "Double-Tap Home" },
                          { id: "disabled", label: "Off" },
                        ] as { id: GuideQuickCombo; label: string }[]
                      ).map((opt) => {
                        const active = (guideDaemonConfig?.quick_combo ?? "home_rb") === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`guide-combo-${opt.id}`}
                            onClick={() => {
                              playCue("nav");
                              onUpdateGuideDaemonConfig?.({ quick_combo: opt.id });
                            }}
                            className={active ? "ps5-chip-active" : "ps5-chip"}
                            style={{ height: 38, padding: "0 14px", fontSize: 13.5 }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <HairlineSwitchRow
                    title="True Fullscreen on Console Wake"
                    desc="Enter borderless fullscreen when waking Horizon with a Home hold (turn off to wake as a normal maximized window)."
                    checked={guideDaemonConfig?.fullscreen_on_wake ?? true}
                    onToggle={() =>
                      onUpdateGuideDaemonConfig?.({
                        fullscreen_on_wake: !(guideDaemonConfig?.fullscreen_on_wake ?? true),
                      })
                    }
                  />

                  <HairlineActionRow
                    title="Avoid Xbox Game Bar Conflict (Optional)"
                    desc="If Windows Game Bar pops up when tapping Home, open Windows Gaming settings and turn off 'Open Game Bar using this button on a controller'."
                    cta="Open Game Bar Settings"
                    onClick={() => {
                      playCue("enter");
                      void backend.openExternalUrl("ms-settings:gaming-gamebar").catch(() => {});
                    }}
                  />

                  <HairlineSwitchRow
                    title="Discord Rich Presence"
                    desc="Displays Voltgeist and your active controller on Discord over local IPC."
                    checked={discordEnabled && !offlineMode}
                    onToggle={() => onToggleDiscord?.()}
                  />

                  <HairlineSwitchRow
                    title="Share Current Game on Discord (800-Game Catalog)"
                    desc="Automatically detects running games from the 800-game catalog and displays 'Playing <Game>' on Discord. Turn off to hide what game you are playing and only show 'Using Voltgeist'."
                    checked={discordTrackGames}
                    onToggle={() => onToggleDiscordTrackGames?.()}
                  />

                  <div className="hz-row" style={{ padding: "20px 8px", flexDirection: "column", alignItems: "stretch", gap: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 600, color: "#FFFFFF" }}>Live Discord Activity Preview</div>
                        <div style={{ fontSize: 13.5, color: "rgba(195, 214, 226, 0.7)", marginTop: 3 }}>
                          {offlineMode
                            ? "Paused while Work Offline is enabled."
                            : !discordEnabled
                              ? "Rich Presence is currently disabled."
                              : !discordTrackGames
                                ? "Game tracking is off. Discord only shows that you are using Voltgeist."
                                : discordStatus?.detected_game
                                  ? `Live 800-game match detected: ${discordStatus.detected_game}`
                                  : discordStatus?.connected_to_discord
                                    ? "Connected to Discord. Waiting for a game from the 800-game catalog."
                                    : discordStatus?.status_message || "Ready. Launch Discord desktop client to display activity."}
                        </div>
                      </div>
                      <span
                        data-testid="discord-rpc-pill"
                        style={{
                          padding: "6px 13px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 700,
                          background:
                            discordEnabled && !offlineMode && discordStatus?.connected_to_discord
                              ? "rgba(52, 211, 153, 0.16)"
                              : discordEnabled && !offlineMode
                                ? "rgba(129, 140, 248, 0.16)"
                                : "rgba(148, 163, 184, 0.14)",
                          border:
                            discordEnabled && !offlineMode && discordStatus?.connected_to_discord
                              ? "1px solid rgba(52, 211, 153, 0.45)"
                              : discordEnabled && !offlineMode
                                ? "1px solid rgba(129, 140, 248, 0.45)"
                                : "1px solid rgba(148, 163, 184, 0.3)",
                          color:
                            discordEnabled && !offlineMode && discordStatus?.connected_to_discord
                              ? "#6EE7B7"
                              : discordEnabled && !offlineMode
                                ? "#C7D2FE"
                                : "#CBD5E1",
                          flexShrink: 0,
                        }}
                      >
                        {offlineMode || !discordEnabled
                          ? "Paused"
                          : !discordTrackGames
                            ? "Voltgeist Only"
                            : discordStatus?.detected_game
                              ? `Playing ${discordStatus.detected_game}`
                              : discordStatus?.connected_to_discord
                                ? "Live on Discord"
                                : "Waiting for Discord"}
                      </span>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 14,
                        padding: "14px 16px",
                        borderRadius: 14,
                        background: "rgba(6, 12, 18, 0.62)",
                        border: "1px solid rgba(129, 140, 248, 0.24)",
                      }}
                    >
                      <img
                        src="/brand/voltgeist-icon.png"
                        alt="Voltgeist Discord Icon"
                        style={{ width: 54, height: 54, borderRadius: 12, flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>Voltgeist</div>
                        <div style={{ fontSize: 13.5, color: "#E2E8F0", marginTop: 2 }}>
                          {discordStatus?.details || "Using Voltgeist"}
                        </div>
                        <div style={{ fontSize: 12.5, color: "rgba(186, 204, 224, 0.74)", marginTop: 2 }}>
                          {discordStatus?.state ||
                            (activeSlot
                              ? activeSlot.connected
                                ? `${activeSlot.display_name} · ${formatSlotTransport(activeSlot)}`
                                : activeSlot.display_name
                              : "Controller Studio")}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="hz-row" style={{ padding: "20px 8px", flexWrap: "wrap", gap: 14 }}>
                    <div style={{ minWidth: 260, flex: 1 }}>
                      <div style={{ fontSize: 17, fontWeight: 500, color: "#FFFFFF" }}>Discord Application ID (Optional)</div>
                      <div style={{ fontSize: 14, color: "rgba(195, 214, 226, 0.7)", marginTop: 4 }}>
                        Leave blank for the built-in Voltgeist App ID, or enter your own Discord Developer Portal ID with an x20ctl_logo artwork asset.
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="text"
                        data-testid="discord-client-id-input"
                        value={discordClientId}
                        onChange={(e) => onChangeDiscordClientId?.(e.target.value)}
                        placeholder="Default built-in App ID"
                        style={{
                          width: 224,
                          height: 40,
                          padding: "0 13px",
                          borderRadius: 11,
                          background: "rgba(6, 12, 18, 0.65)",
                          border: "1px solid rgba(255, 255, 255, 0.16)",
                          color: "#FFFFFF",
                          fontFamily: "var(--font-mono)",
                          fontSize: 13,
                          outline: "none",
                        }}
                      />
                      {discordClientId.trim() && (
                        <button
                          type="button"
                          onClick={() => onChangeDiscordClientId?.("")}
                          className="ps5-chip"
                          style={{ height: 40, padding: "0 14px", fontSize: 13 }}
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <HairlineSwitchRow
                    title="Quick Tray Popover"
                    desc="Single left-click on the Voltgeist tray icon anchors a compact quick-control blade right above the Windows taskbar and hides automatically when you click away."
                    checked={trayPopoverMode}
                    onToggle={() => onToggleTrayPopoverMode?.()}
                  />

                  <HairlineActionRow
                    title="Preview Quick Tray Popover"
                    desc="Test the anchored Quick Tray Popover right now to switch profiles, toggle RGB or Eco mode, or sleep your controller."
                    cta="Open Quick Popover"
                    primary
                    testId="preview-tray-popover-btn"
                    onClick={() => {
                      playCue("enter");
                      onClose();
                      onPreviewTrayPopover?.();
                    }}
                  />

                  <HairlineInfoRow
                    kicker="WINDOWS SHELL INTEGRATION"
                    title="Taskbar Battery Progress & Zero-Friction Tray Clicks"
                    desc="Left-click on the vibrant Voltgeist tray icon opens the compact Quick Tray Popover above the taskbar; Right-click or Double-click opens the Full App directly. When connected, Windows ITaskbarList3 shows a live battery progress overlay directly on the taskbar icon (green healthy, amber <= 35%, red warning <= 20%) and rich hover status."
                  />
                </div>
              </>
            )}

            {section === "overlay" && (
              <>
                <SettingsSectionTitle
                  title="3D Controller & Battery HUD Overlay"
                  subtitle="Draggable always-on-top desktop and in-game widget with real-time 3D thumbsticks, hinged analog triggers, and per-game saved placements."
                />
                <OverlaySettingsPanel activeSlot={activeSlot} />
              </>
            )}

            {section === "gamedb" && (
              <>
                <SettingsSectionTitle
                  title="Game Metadata & Artwork Databases"
                  subtitle="Scan and enrich games across LaunchBox GamesDB (100,000+ titles), SteamGridDB, TheGamesDB, IGDB, and EmuMovies."
                />
                <GameDatabaseSettingsPanel />
              </>
            )}

            {section === "language" && (
              <>
                <SettingsSectionTitle
                  title={tr(language, "languageTitle")}
                  subtitle="Switch display language immediately across Horizon navigation, Studio workbenches, and News Hub."
                />
                <div className="hz-hairline-list">
                  {LANGUAGE_OPTIONS.map((opt) => {
                    const active = language.toUpperCase() === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        data-testid={`ps5-lang-${opt.code}`}
                        onClick={() => onSelectLanguage(opt.code)}
                        className="hz-row"
                        style={{
                          width: "100%",
                          padding: "20px 14px",
                          borderLeft: active ? "3px solid #5EEAD4" : "3px solid transparent",
                          background: active ? "rgba(94, 234, 212, 0.09)" : "transparent",
                          color: "#FFFFFF",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 18, fontWeight: active ? 600 : 400 }}>{opt.nativeName}</div>
                          <div style={{ fontSize: 13.5, color: "rgba(195, 214, 226, 0.68)", marginTop: 3 }}>
                            {opt.name} ({opt.code})
                          </div>
                        </div>
                        <span style={{ fontSize: 14, fontWeight: 600, color: active ? "#5EEAD4" : "rgba(255,255,255,0.46)" }}>
                          {active ? "Active" : "Select"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {section === "updates" && (
              <>
                <SettingsSectionTitle
                  title={tr(language, "updatesTitle")}
                  subtitle="Checks AmjadAAYD/voltgeist releases on GitHub with SHA-256 verification and safe in-app replacement."
                />
                <div className="hz-hairline-list">
                  <HairlineActionRow
                    title={updateInfo?.available ? `Release ${updateInfo.available.version} Ready` : "Current Build (V0.028)"}
                    desc={updateInfo?.status_message || "You are running the latest installed version."}
                    cta={checkingUpdates ? "Checking..." : updateInfo?.available ? "View & Install" : "Check Now"}
                    primary={Boolean(updateInfo?.available)}
                    onClick={() => (updateInfo?.available ? onOpenUpdateModal() : onCheckUpdatesNow())}
                  />
                  <HairlineSwitchRow
                    title="Check for Updates at Startup"
                    desc="Quietly check GitHub releases on launch and display a slim banner when a new build drops."
                    checked={autoUpdate}
                    onToggle={onToggleAutoUpdate}
                  />
                  <HairlineSwitchRow
                    title="Work Offline"
                    desc="Keep everything on this PC using local profiles and bundled artwork, pausing online workshop and artwork sync."
                    checked={offlineMode}
                    onToggle={onToggleOfflineMode}
                  />
                </div>
              </>
            )}

            {section === "audio" && (
              <>
                <SettingsSectionTitle
                  title="Audio & Haptics"
                  subtitle="Tune Horizon UI audio cues and live WASAPI system-audio-to-rumble haptics."
                />
                <div className="hz-hairline-list">
                  <HairlineSwitchRow
                    title="Interface Sound Cues"
                    desc="Play subtle low-latency Web Audio ticks on navigation, selection, and confirmation."
                    checked={!muted}
                    onToggle={onToggleMuted}
                  />
                  <HairlineSwitchRow
                    title="Universal Audio-to-Haptics"
                    desc="Translate real-time game and music audio into dual-band grip and trigger vibration."
                    checked={studioConfig.vibration.universalHaptics}
                    onToggle={onToggleHaptics}
                  />
                </div>
              </>
            )}

            {section === "pcmode" && (
              <>
                <SettingsSectionTitle
                  title="PC Mode & Virtual Drivers"
                  subtitle="Manage the ViGEmBus virtual gamepad runtime, keyboard bindings, and controller mouse mode."
                />
                <div className="hz-hairline-list">
                  <HairlineSwitchRow
                    title="Virtual PC Mode Runtime"
                    desc="Apply software remaps, response curves, SOCD, and keyboard bindings via ViGEmBus."
                    checked={studioConfig.pcMode.enabled}
                    onToggle={onTogglePcMode}
                  />
                  <HairlineSwitchRow
                    title="Controller Mouse Mode"
                    desc="Move the desktop cursor, scroll pages, and fire media shortcuts from your sticks."
                    checked={studioConfig.mouseMode.enabled}
                    onToggle={onToggleMouseMode}
                  />
                </div>
              </>
            )}

            {section === "faq" && (
              <>
                <SettingsSectionTitle
                  title={tr(language, "settings_faq")}
                  subtitle="Straight answers about open-source security, Windows SmartScreen, firmware safety, PC Mode, and Linux support."
                />
                <FaqSectionPanel />
              </>
            )}

            {section === "feedback_support" && (
              <>
                <SettingsSectionTitle
                  title={tr(language, "settings_feedback_support")}
                  subtitle="Send controller-tagged feedback or run the guided Controller Scan to diagnose issues and send a clean report."
                />
                <FeedbackSupportPanel activeSlot={activeSlot} />
              </>
            )}

            {section === "support" && (
              <>
                <SettingsSectionTitle
                  title={tr(language, "settings_about")}
                  subtitle="Voltgeist is an independent, open-source controller studio for EasySMX, GameSir, and Generic Xbox controllers. Every change stays local until applied and verified."
                />

                {/* Original Voltgeist Credits + EasySMX D10 PadLab Research */}
                <div className="hz-hairline-list">
                  <HairlineInfoRow
                    kicker="MADE BY"
                    title="Amjad AAYD"
                    desc="Designs and builds Voltgeist."
                    cta="Voltgeist on GitHub"
                    onClick={() => void backend.openExternalUrl(GITHUB_REPO_URL).catch(() => {})}
                  />
                  <HairlineInfoRow
                    kicker="SPECIAL THANKS"
                    title="Kiin from Team EasySMX"
                    desc="Special thanks to Kiin from Team EasySMX for sending a free X20 Pro controller for direct hardware testing."
                  />
                  <HairlineInfoRow
                    kicker="X10 BLUETOOTH PROTOCOL"
                    title="Edgard (edgardmessias) · EasyGamepad"
                    desc="Thanks to Edgard for decoding the X10 Bluetooth protocol in EasyGamepad. Voltgeist's X10 support is built on his work."
                    cta="EasyGamepad"
                    onClick={() => void backend.openExternalUrl("https://github.com/edgardmessias/easygamepad").catch(() => {})}
                  />
                  <HairlineInfoRow
                    kicker="D10 PROTOCOL & MOTION RESEARCH"
                    title="Murphy605 (PadLab) & diniskss"
                    desc="Credited for EasySMX D10 C0/5C byte-13 M/M1/M2 parsing, 3:2 wireless motion scheduling, FreshnessGuard/VibrationGuard insights, and WinUSB recovery research."
                    cta="Open PadLab"
                    onClick={() => void backend.openExternalUrl("https://github.com/Murphy605/PadLab").catch(() => {})}
                  />
                  <HairlineInfoRow
                    kicker="DESKTOP MOUSE CONTROL"
                    title="Gopher360 by Tylemagne"
                    desc="Desktop mouse-control ergonomics inspired by Gopher360 (Tylemagne, GPL-3.0)."
                    cta="Gopher360"
                    onClick={() => void backend.openExternalUrl("https://github.com/Tylemagne/Gopher360").catch(() => {})}
                  />
                  <HairlineActionRow
                    title="Buy Me a Coffee (Ko-fi)"
                    desc="Support ongoing controller protocol captures, testing hardware, and new features."
                    cta="Open Ko-fi"
                    onClick={() => void backend.openExternalUrl(SUPPORT_KOFI_URL).catch(() => {})}
                  />
                  <HairlineActionRow
                    title="EasySMX Referral Link (10% Off)"
                    desc="Get 10% off official EasySMX controllers while supporting Voltgeist."
                    cta="Open Store"
                    onClick={() => void backend.openExternalUrl(SUPPORT_REFERRAL_URL).catch(() => {})}
                  />
                </div>

                <p
                  data-testid="about-non-affiliation-disclaimer"
                  style={{ fontSize: 13.5, color: "rgba(182, 204, 218, 0.72)", lineHeight: 1.55 }}
                >
                  Voltgeist is not affiliated with, endorsed by, or sponsored by EasySMX or GameSir. All product names, logos, and trademarks belong to their respective owners.
                </p>
              </>
            )}
          </motion.div>
        </section>
      </div>
    </motion.div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

function SettingsSectionTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={{ paddingBottom: 6 }}>
      <h2
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 32,
          fontWeight: 300,
          letterSpacing: "-0.02em",
          color: "#FFFFFF",
          lineHeight: 1.12,
        }}
      >
        {title}
      </h2>
      <p style={{ fontSize: 15.5, color: "rgba(195, 214, 226, 0.72)", marginTop: 8, lineHeight: 1.52 }}>
        {subtitle}
      </p>
    </div>
  );
}

function HairlineInfoRow({
  kicker,
  title,
  desc,
  cta,
  onClick,
}: {
  kicker: string;
  title: string;
  desc: string;
  cta?: string;
  onClick?: () => void;
}) {
  return (
    <div className="hz-row" style={{ padding: "20px 8px" }}>
      <div style={{ minWidth: 0, paddingRight: 20 }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.14em", color: "#5EEAD4", textTransform: "uppercase" }}>
          {kicker}
        </div>
        <div style={{ fontSize: 17.5, fontWeight: 600, color: "#FFFFFF", marginTop: 4 }}>{title}</div>
        <div style={{ fontSize: 14.5, color: "rgba(195, 214, 226, 0.7)", marginTop: 4, lineHeight: 1.5 }}>
          {desc}
        </div>
      </div>
      {cta && onClick && (
        <button
          type="button"
          onClick={onClick}
          className="ps5-frosted-pill"
          style={{ height: 42, padding: "0 20px", fontSize: 13.5, flexShrink: 0 }}
        >
          {cta}
        </button>
      )}
    </div>
  );
}

function HairlineActionRow({
  title,
  desc,
  cta,
  primary = false,
  testId,
  onClick,
}: {
  title: string;
  desc: string;
  cta: string;
  primary?: boolean;
  testId?: string;
  onClick: () => void;
}) {
  return (
    <div className="hz-row" style={{ padding: "22px 8px" }}>
      <div style={{ minWidth: 0, paddingRight: 20 }}>
        <div style={{ fontSize: 17.5, fontWeight: 500, color: "#FFFFFF" }}>{title}</div>
        <div style={{ fontSize: 14.5, color: "rgba(195, 214, 226, 0.7)", marginTop: 4, lineHeight: 1.5 }}>
          {desc}
        </div>
      </div>
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        className={primary ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
        style={{ height: 44, padding: "0 24px", fontSize: 14, flexShrink: 0 }}
      >
        {cta}
      </button>
    </div>
  );
}

function HairlineSwitchRow({
  title,
  desc,
  checked,
  onToggle,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="hz-row" style={{ padding: "22px 8px" }}>
      <div style={{ minWidth: 0, paddingRight: 20 }}>
        <div style={{ fontSize: 17.5, fontWeight: 500, color: "#FFFFFF" }}>{title}</div>
        <div style={{ fontSize: 14.5, color: "rgba(195, 214, 226, 0.7)", marginTop: 4, lineHeight: 1.5 }}>
          {desc}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className="ps5-switch"
        style={{ transform: "scale(1.12)", transformOrigin: "right center" }}
      >
        <span className="ps5-switch-thumb" />
      </button>
    </div>
  );
}

function DiagGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

function SparkGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v18M3 12h18" />
    </svg>
  );
}

function GlobeGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  );
}

function SyncGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8" />
      <path d="M21 3v5h-5M3 21v-5h5" />
    </svg>
  );
}

function WaveGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14" />
    </svg>
  );
}

function BridgeGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="7" width="20" height="10" rx="4" />
      <path d="M6 12h4M8 10v4" />
      <circle cx="16.5" cy="11" r="0.8" fill="currentColor" />
      <circle cx="18.2" cy="13" r="0.8" fill="currentColor" />
    </svg>
  );
}

function HeartGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.3l7.8-7.8 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
    </svg>
  );
}

function DiscordGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 9.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm8 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" fill="currentColor" />
      <path d="M18.9 5.3A15.4 15.4 0 0 0 15.2 4l-.5 1a14 14 0 0 0-5.4 0L8.8 4A15.4 15.4 0 0 0 5.1 5.3C2.8 8.8 2.2 12.2 2.5 15.6a15.6 15.6 0 0 0 4.6 2.3l1-1.6a10 10 0 0 1-1.6-.8l.4-.3a11 11 0 0 0 10.2 0l.4.3c-.5.3-1 .6-1.6.8l1 1.6a15.6 15.6 0 0 0 4.6-2.3c.4-3.9-.6-7.3-2.6-10.3z" />
    </svg>
  );
}

function FaqGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.4 9.3a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.2-2.6 3.8" />
      <circle cx="12" cy="17.2" r="0.8" fill="currentColor" />
    </svg>
  );
}

function SupportChatGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a8.5 8.5 0 0 1-12.5 7.5L3 21l1.5-5.2A8.5 8.5 0 1 1 21 12Z" />
      <path d="M8.5 11.5h7M8.5 14.5h4.5" />
    </svg>
  );
}

function OverlayGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="14" rx="3" />
      <rect x="11" y="10" width="8" height="6" rx="1.5" />
      <path d="M7 20h10" />
    </svg>
  );
}

function DatabaseGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="12" cy="5.5" rx="7.5" ry="3" />
      <path d="M4.5 5.5v6.5c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V5.5" />
      <path d="M4.5 12v6.5c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V12" />
    </svg>
  );
}
