import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { StudioTabId } from "./StudioShell";
import {
  backend,
  type LiveHardwareReport,
  type ProtocolSelfTestReport,
  type UpdateCheckResult,
} from "../bridge";
import { WindowChromeControls } from "./ControllerZone";
import {
  GITHUB_ISSUES_URL,
  GITHUB_REPO_URL,
  SUPPORT_KOFI_URL,
  SUPPORT_REFERRAL_URL,
} from "../components/SupportPopover";
import { playCue } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";

interface ToolsHubViewProps {
  muted: boolean;
  autoUpdate: boolean;
  introAtLaunch: boolean;
  offlineMode: boolean;
  activeTheme: "v027" | "ps5";
  variant?: "v027" | "ps5";
  backLabel?: string;
  updateInfo?: UpdateCheckResult | null;
  checkingUpdates?: boolean;
  onCheckUpdatesNow?: () => void;
  onOpenUpdateModal?: () => void;
  onReplayIntro?: () => void;
  onSelectTheme: (theme: "v027" | "ps5") => void;
  onToggleMuted: () => void;
  onToggleAutoUpdate: () => void;
  onToggleIntroAtLaunch: () => void;
  onToggleOfflineMode: () => void;
  onOpenStudioTab: (tab: StudioTabId) => void;
  onBackToZone: () => void;
}

type ToolSubView =
  | null
  | "diagnostics"
  | "write-scan"
  | "about"
  | "support"
  | "themes"
  | "feedback"
  | "bluetooth";

interface HubTile {
  id: string;
  title: string;
  subtitle: string;
  accentBg: string;
  accentBorder: string;
  accentColor: string;
  icon: "pc" | "scan" | "play" | "about" | "heart" | "star" | "themes" | "feedback";
}

const HUB_TILES: HubTile[] = [
  {
    id: "pc-mode",
    title: "PC mode",
    subtitle: "Remaps, turbo and macros for any pad.",
    accentBg: "rgba(34, 197, 94, 0.22)",
    accentBorder: "rgba(74, 222, 128, 0.42)",
    accentColor: "#6EE7B7",
    icon: "pc",
  },
  {
    id: "write-scan",
    title: "Write scan",
    subtitle: "Asks the pad itself. Safe to start.",
    accentBg: "rgba(59, 130, 246, 0.22)",
    accentBorder: "rgba(125, 182, 255, 0.42)",
    accentColor: "#93C5FD",
    icon: "scan",
  },
  {
    id: "replay-intro",
    title: "Replay Intro",
    subtitle: "Watch the Voltgeist opening again.",
    accentBg: "rgba(47, 123, 255, 0.24)",
    accentBorder: "rgba(125, 182, 255, 0.45)",
    accentColor: "#7DB6FF",
    icon: "play",
  },
  {
    id: "about",
    title: "About",
    subtitle: "What Voltgeist is, who made it, and credits.",
    accentBg: "rgba(96, 165, 250, 0.22)",
    accentBorder: "rgba(147, 197, 253, 0.40)",
    accentColor: "#93C5FD",
    icon: "about",
  },
  {
    id: "support",
    title: "Support Voltgeist",
    subtitle: "Ko-fi or 10% off EasySMX referral.",
    accentBg: "rgba(244, 63, 94, 0.22)",
    accentBorder: "rgba(251, 113, 133, 0.44)",
    accentColor: "#FB7185",
    icon: "heart",
  },
  {
    id: "star",
    title: "Star on GitHub",
    subtitle: "AmjadAAYD/voltgeist",
    accentBg: "rgba(245, 158, 11, 0.22)",
    accentBorder: "rgba(251, 191, 36, 0.44)",
    accentColor: "#FCD34D",
    icon: "star",
  },
  {
    id: "themes",
    title: "Themes",
    subtitle: "Layouts, controls and the opening intro.",
    accentBg: "rgba(139, 92, 246, 0.22)",
    accentBorder: "rgba(167, 139, 250, 0.44)",
    accentColor: "#C4B5FD",
    icon: "themes",
  },
  {
    id: "feedback",
    title: "Send feedback",
    subtitle: "Report a bug, ask for a feature or tell us about your controller.",
    accentBg: "rgba(56, 189, 248, 0.20)",
    accentBorder: "rgba(125, 211, 252, 0.42)",
    accentColor: "#7DD3FC",
    icon: "feedback",
  },
];

export function ToolsHubView({
  muted,
  autoUpdate,
  introAtLaunch,
  offlineMode,
  activeTheme,
  variant = "v027",
  backLabel,
  updateInfo,
  checkingUpdates = false,
  onCheckUpdatesNow,
  onOpenUpdateModal,
  onReplayIntro,
  onSelectTheme,
  onToggleMuted,
  onToggleAutoUpdate,
  onToggleIntroAtLaunch,
  onToggleOfflineMode,
  onOpenStudioTab,
  onBackToZone,
}: ToolsHubViewProps) {
  const [subView, setSubView] = useState<ToolSubView>(null);
  const [busy, setBusy] = useState(false);
  const [hwReport, setHwReport] = useState<LiveHardwareReport | null>(null);
  const [protoReport, setProtoReport] = useState<ProtocolSelfTestReport | null>(null);
  const [diagStep, setDiagStep] = useState<1 | 2 | 3>(1);
  const [fbCategory, setFbCategory] = useState("Bug report");
  const [fbModel, setFbModel] = useState("EasySMX X20 Pro");
  const [fbMessage, setFbMessage] = useState("");
  const [fbSent, setFbSent] = useState<string | null>(null);

  useEscapeLayer(subView !== null, () => {
    playCue("back");
    setSubView(null);
  });

  const runReadScan = async () => {
    setBusy(true);
    try {
      const res = await backend.scanLiveHardware();
      setHwReport(res);
      playCue("success");
    } finally {
      setBusy(false);
    }
  };

  const runWriteScan = async () => {
    setBusy(true);
    try {
      const [hw, selfTest] = await Promise.all([
        backend.scanLiveHardware(),
        backend.runProtocolSelfTest(),
      ]);
      setHwReport(hw);
      setProtoReport(selfTest);
      playCue("success");
    } finally {
      setBusy(false);
    }
  };

  const openSubView = (next: ToolSubView) => {
    playCue("enter");
    setSubView(next);
    if (next === "diagnostics") {
      setDiagStep(1);
      void runReadScan();
    } else if (next === "write-scan") {
      void runWriteScan();
    } else if (next === "bluetooth") {
      void runReadScan();
    } else if (next === "feedback") {
      setFbSent(null);
    }
  };

  const handleTileClick = (id: string) => {
    if (id === "pc-mode") {
      playCue("enter");
      onOpenStudioTab("pcmode");
      return;
    }
    if (id === "write-scan") {
      openSubView("write-scan");
      return;
    }
    if (id === "replay-intro") {
      playCue("enter");
      onReplayIntro?.();
      return;
    }
    if (id === "about") {
      openSubView("about");
      return;
    }
    if (id === "support") {
      openSubView("support");
      return;
    }
    if (id === "star") {
      playCue("enter");
      void backend.openExternalUrl(GITHUB_REPO_URL).catch(() => {});
      return;
    }
    if (id === "themes") {
      openSubView("themes");
      return;
    }
    if (id === "feedback") {
      openSubView("feedback");
    }
  };

  const handleSubmitFeedback = () => {
    playCue("enter");
    const title = encodeURIComponent(`[${fbCategory}] ${fbModel}`);
    const body = encodeURIComponent(
      `Controller: ${fbModel}\nCategory: ${fbCategory}\nApp: Voltgeist V0.028\n\n${fbMessage.trim() || "(Please describe the issue or request here)"}`
    );
    void backend
      .openExternalUrl(`${GITHUB_ISSUES_URL}?title=${title}&body=${body}`)
      .catch(() => {});
    setFbSent("Opened prefilled feedback form on GitHub (AmjadAAYD/voltgeist).");
  };

  const copyDiagnosticsBundle = () => {
    playCue("success");
    const payload = JSON.stringify(
      {
        version: "V0.028",
        timestamp: new Date().toISOString(),
        hardware: hwReport,
        protocolSelfTest: protoReport,
      },
      null,
      2
    );
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(payload).catch(() => {});
    }
    setFbSent("Diagnostics bundle copied to clipboard.");
  };

  return (
    <div
      data-testid="tools-hub-scene"
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        padding: "22px 44px 20px",
        gap: 18,
        position: "relative",
      }}
    >
      {/* Top Header matching Tools V0.027 screenshot */}
      <header
        data-tauri-drag-region
        className="x20-drag-region"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <div className="x20-no-drag" style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <img
            src="/brand/voltgeist-icon.png"
            alt="Voltgeist"
            style={{ width: 44, height: 44, borderRadius: 11 }}
          />
          <div>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 38,
                fontWeight: 700,
                lineHeight: 1.02,
                letterSpacing: "-0.02em",
                color: "#EDF2F8",
              }}
            >
              {variant === "ps5" ? "Settings & Tools" : "Tools"}
            </h1>
            <p style={{ marginTop: 4, fontSize: 15, color: "#A9B6C8" }}>
              Help, diagnostics, updates, themes, and everything about Voltgeist
            </p>
          </div>
        </div>

        <div className="x20-no-drag" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            type="button"
            data-testid="tools-bluetooth-btn"
            onClick={() => openSubView("bluetooth")}
            className={variant === "ps5" ? "ps5-frosted-pill" : "x20-btn"}
            style={{ minHeight: 40, padding: "0 18px", fontSize: 13.5, borderRadius: 999 }}
          >
            <BluetoothIcon />
            <span>Bluetooth</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (subView) {
                playCue("back");
                setSubView(null);
              } else {
                onBackToZone();
              }
            }}
            data-testid="tools-back-btn"
            className={variant === "ps5" ? "ps5-frosted-pill" : "x20-btn"}
            style={{ minHeight: 40, padding: "0 18px", fontSize: 13.5, borderRadius: 999 }}
          >
            <span>&#x2190; {subView ? "Back to Tools" : backLabel ?? "Controller Zone"}</span>
          </button>
          {variant !== "ps5" && <WindowChromeControls />}
        </div>
      </header>

      {/* Main Content: Either Hub Grid OR Live Sub-View */}
      <AnimatePresence mode="wait">
        {subView === null ? (
          <motion.div
            key="tools-hub-grid"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            style={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateColumns: "0.98fr 1.02fr",
              gap: 18,
            }}
          >
            {/* Left: Controller not working? Hero Card */}
            <div
              onClick={() => openSubView("diagnostics")}
              data-testid="tools-read-scan-hero"
              className="ds-glass ds-glass-hover"
              style={{
                borderRadius: 22,
                padding: "24px 26px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                cursor: "pointer",
                minHeight: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start" }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 13,
                    background: "linear-gradient(135deg, #2D7BF3 0%, #1F57BA 100%)",
                    border: "1px solid rgba(140, 195, 255, 0.45)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#FFFFFF",
                  }}
                >
                  <WrenchIcon />
                </div>
              </div>

              {/* Monitor Read Scan Illustration matching V0.027 */}
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "10px 0",
                }}
              >
                <ReadScanMonitorSvg />
              </div>

              <div>
                <h2
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 28,
                    fontWeight: 700,
                    color: "#FFFFFF",
                    letterSpacing: "-0.02em",
                  }}
                >
                  Controller not working?
                </h2>
                <p style={{ marginTop: 6, fontSize: 13.5, color: "#A9B6C8" }}>
                  Read scan, then Write scan, then send both reports online together.
                </p>

                <div
                  style={{
                    marginTop: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {["1 Read scan", "2 Write scan", "3 Send online"].map((pill) => (
                      <span
                        key={pill}
                        style={{
                          padding: "5px 12px",
                          borderRadius: 999,
                          backgroundColor: "rgba(255, 255, 255, 0.06)",
                          border: "1px solid rgba(255, 255, 255, 0.12)",
                          fontSize: 11.5,
                          color: "#DCEBFF",
                        }}
                      >
                        {pill}
                      </span>
                    ))}
                  </div>
                  <span style={{ fontSize: 18, color: "#A9B6C8" }}>&#x2192;</span>
                </div>
              </div>
            </div>

            {/* Right: 2x4 Tiles Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gridTemplateRows: "repeat(4, minmax(0, 1fr))",
                gap: 14,
                minHeight: 0,
              }}
            >
              {HUB_TILES.map((tile) => (
                <button
                  key={tile.id}
                  type="button"
                  data-testid={`tools-tile-${tile.id}`}
                  onClick={() => handleTileClick(tile.id)}
                  className="ds-glass ds-glass-hover"
                  style={{
                    borderRadius: 18,
                    padding: "16px 18px",
                    display: "grid",
                    gridTemplateColumns: "46px 1fr auto",
                    alignItems: "center",
                    gap: 14,
                    textAlign: "left",
                    cursor: "pointer",
                    color: "#FFFFFF",
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 13,
                      background: tile.accentBg,
                      border: `1px solid ${tile.accentBorder}`,
                      color: tile.accentColor,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <TileIcon kind={tile.icon} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15.5, fontWeight: 700, color: "#F1F5FC" }}>
                      {tile.title}
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        fontSize: 12,
                        lineHeight: 1.38,
                        color: "#A9B6C8",
                      }}
                    >
                      {tile.subtitle}
                    </div>
                  </div>
                  <span style={{ fontSize: 15, color: "#7F93B3" }}>&#x2192;</span>
                </button>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key={`subview-${subView}`}
            data-testid={`tools-subview-${subView}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16 }}
            className="ds-glass scroll-clean"
            style={{
              flex: 1,
              minHeight: 0,
              borderRadius: 22,
              padding: "24px 28px",
              display: "flex",
              flexDirection: "column",
              gap: 18,
            }}
          >
            {/* DIAGNOSTICS (Controller not working? 3-Step Flow) */}
            {subView === "diagnostics" && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <h2 style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700 }}>
                      Controller Diagnostics Wizard
                    </h2>
                    <p style={{ marginTop: 4, fontSize: 13.5, color: "#A9B6C8" }}>
                      Run Read scan, verify KeyLinker Write scan packets, then copy or share your diagnostic bundle.
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {([1, 2, 3] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setDiagStep(s);
                          if (s === 1) void runReadScan();
                          if (s === 2) void runWriteScan();
                        }}
                        className={diagStep === s ? "x20-btn-primary x20-btn-sm" : "x20-btn x20-btn-sm"}
                      >
                        {s === 1 ? "1 Read scan" : s === 2 ? "2 Write scan" : "3 Send online"}
                      </button>
                    ))}
                  </div>
                </div>

                {diagStep === 1 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ fontSize: 15, fontWeight: 600 }}>
                        USB HID, XInput &amp; BLE Read Inventory
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runReadScan()}
                        className="x20-btn x20-btn-sm"
                      >
                        {busy ? "Scanning..." : "Run Read Scan Again"}
                      </button>
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                        gap: 12,
                      }}
                    >
                      <div className="panel-navy" style={{ padding: 16, borderRadius: 14 }}>
                        <div style={{ fontSize: 11, color: "#8AB9FF", fontWeight: 700 }}>XINPUT SLOTS</div>
                        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                          {hwReport ? hwReport.xinput_slots.filter((s) => s.connected).length : 0} active
                        </div>
                        <div style={{ fontSize: 12, color: "#A9B6C8", marginTop: 4 }}>
                          Reads live gamepad slots 0 to 3.
                        </div>
                      </div>
                      <div className="panel-navy" style={{ padding: 16, borderRadius: 14 }}>
                        <div style={{ fontSize: 11, color: "#8AB9FF", fontWeight: 700 }}>USB / 2.4 GHZ LINKS</div>
                        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                          {hwReport ? hwReport.usb_links.length : 0} detected
                        </div>
                        <div style={{ fontSize: 12, color: "#A9B6C8", marginTop: 4 }}>
                          {hwReport?.usb_links[0]?.label ?? "No USB dongle or cable detected"}
                        </div>
                      </div>
                      <div className="panel-navy" style={{ padding: 16, borderRadius: 14 }}>
                        <div style={{ fontSize: 11, color: "#8AB9FF", fontWeight: 700 }}>BLUETOOTH LE</div>
                        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                          {hwReport ? hwReport.ble_devices.length : 0} paired
                        </div>
                        <div style={{ fontSize: 12, color: "#A9B6C8", marginTop: 4 }}>
                          {hwReport?.ble_devices[0]?.name ?? "No BLE controller paired"}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setDiagStep(2);
                          void runWriteScan();
                        }}
                        className="x20-btn-primary"
                      >
                        Next: Run Write Scan &#x2192;
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenStudioTab("device")}
                        className="x20-btn"
                      >
                        Open Device &amp; Watchdog
                      </button>
                    </div>
                  </div>
                )}

                {diagStep === 2 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ fontSize: 15, fontWeight: 600 }}>
                      KeyLinker Protocol &amp; OTA Safety Verification
                    </div>
                    <div className="panel-navy" style={{ padding: 16, borderRadius: 14 }}>
                      <div style={{ fontSize: 13.5, color: "#DCEBFF", fontWeight: 600 }}>
                        {protoReport
                          ? `${protoReport.passed ? "PASS" : "CHECK"} · ${protoReport.notes}`
                          : "Running protocol probe..."}
                      </div>
                      <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                        {protoReport &&
                          [
                            {
                              name: "KeyLinker CRC-16 Table",
                              passed: protoReport.crc_table_ok,
                              detail: protoReport.crc_table_ok ? "Verified" : "Failed",
                            },
                            {
                              name: "Packet Scramble Roundtrip",
                              passed: protoReport.scramble_roundtrip_ok,
                              detail: protoReport.scramble_roundtrip_ok ? "Verified" : "Failed",
                            },
                            {
                              name: "OTA Service 0x1D Write Guard",
                              passed: protoReport.ota_guard_ok,
                              detail: protoReport.ota_guard_ok ? "Read-only protected" : "Check guard",
                            },
                            {
                              name: "Sample Menu Frame",
                              passed: true,
                              detail: protoReport.sample_menu_packet_hex,
                            },
                          ].map((c) => (
                            <div
                              key={c.name}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontSize: 12.5,
                                color: c.passed ? "#A7F3D0" : "#FCA5A5",
                              }}
                            >
                              <span>{c.name}</span>
                              <span>{c.detail}</span>
                            </div>
                          ))}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <button type="button" onClick={() => setDiagStep(3)} className="x20-btn-primary">
                        Next: Export / Send Online &#x2192;
                      </button>
                    </div>
                  </div>
                )}

                {diagStep === 3 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ fontSize: 15, fontWeight: 600 }}>
                      Share Diagnostics Report
                    </div>
                    <p style={{ fontSize: 13, color: "#A9B6C8" }}>
                      Copy the combined Read Scan + Write Scan JSON bundle or open a prefilled GitHub issue.
                    </p>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <button type="button" onClick={copyDiagnosticsBundle} className="x20-btn-primary">
                        Copy Diagnostics JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => openSubView("feedback")}
                        className="x20-btn"
                      >
                        Open Feedback Form
                      </button>
                    </div>
                    {fbSent && <div style={{ fontSize: 12.5, color: "#86EFAC" }}>{fbSent}</div>}
                  </div>
                )}
              </>
            )}

            {/* WRITE SCAN */}
            {subView === "write-scan" && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <h2 style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700 }}>
                      Write Scan &amp; KeyLinker Probe
                    </h2>
                    <p style={{ marginTop: 4, fontSize: 13.5, color: "#A9B6C8" }}>
                      Safely queries HOST_MENU 0x01 capability descriptors and validates OTA write protection without modifying controller flash.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runWriteScan()}
                    className="x20-btn-primary x20-btn-sm"
                  >
                    {busy ? "Probing..." : "Re-run Safe Probe"}
                  </button>
                </div>

                <div className="panel-navy" style={{ padding: 18, borderRadius: 16 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#8AB9FF", marginBottom: 10 }}>
                    SAFE PROTOCOL &amp; BLE DISCOVERY RESULTS
                  </div>
                  {protoReport ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {[
                        {
                          name: "KeyLinker CRC-16 Table",
                          passed: protoReport.crc_table_ok,
                          detail: protoReport.crc_table_ok ? "Verified" : "Failed",
                        },
                        {
                          name: "Packet Scramble Roundtrip",
                          passed: protoReport.scramble_roundtrip_ok,
                          detail: protoReport.scramble_roundtrip_ok ? "Verified" : "Failed",
                        },
                        {
                          name: "OTA Service 0x1D Write Guard",
                          passed: protoReport.ota_guard_ok,
                          detail: protoReport.ota_guard_ok ? "Read-only protected" : "Check guard",
                        },
                        {
                          name: "Sample Menu Frame",
                          passed: true,
                          detail: protoReport.sample_menu_packet_hex,
                        },
                      ].map((c) => (
                        <div
                          key={c.name}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 12,
                            padding: "8px 12px",
                            borderRadius: 10,
                            background: "rgba(255,255,255,0.03)",
                            fontSize: 13,
                          }}
                        >
                          <span style={{ fontWeight: 600, color: "#EDF2F8" }}>{c.name}</span>
                          <span style={{ color: c.passed ? "#6EE7B7" : "#FCA5A5" }}>{c.detail}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: "#A9B6C8" }}>Running probe...</div>
                  )}
                </div>
              </>
            )}

            {/* BLUETOOTH MANAGER */}
            {subView === "bluetooth" && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <h2 style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700 }}>
                      Bluetooth Manager
                    </h2>
                    <p style={{ marginTop: 4, fontSize: 13.5, color: "#A9B6C8" }}>
                      Scan paired Bluetooth LE EasySMX / KeyLinker controllers or launch Bluetooth pairing.
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runReadScan()}
                      className="x20-btn x20-btn-sm"
                    >
                      {busy ? "Scanning..." : "Scan BLE Devices"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playCue("enter");
                        void backend.openExternalUrl("ms-settings:bluetooth").catch(() => {});
                      }}
                      className="x20-btn-primary x20-btn-sm"
                    >
                      Open Bluetooth Settings
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {hwReport && hwReport.ble_devices.length > 0 ? (
                    hwReport.ble_devices.map((b, i) => (
                      <div
                        key={`${b.address}-${i}`}
                        className="panel-navy"
                        style={{
                          padding: "14px 18px",
                          borderRadius: 14,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 600 }}>{b.name}</div>
                          <div style={{ fontSize: 12, color: "#A9B6C8", marginTop: 3 }}>
                            {b.address} · {b.config_service_uuid ? "KeyLinker GATT compatible" : "Standard BLE"}
                          </div>
                        </div>
                        <span style={{ fontSize: 12, color: "#6EE7B7", fontWeight: 600 }}>Detected</span>
                      </div>
                    ))
                  ) : (
                    <div className="panel-navy" style={{ padding: 20, borderRadius: 14, color: "#A9B6C8", fontSize: 13.5 }}>
                      No paired EasySMX Bluetooth LE controllers detected right now. Put your controller in pairing mode and click <strong>Open Bluetooth Settings</strong>, then rescan.
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ABOUT */}
            {subView === "about" && (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                  <img
                    src="/brand/voltgeist-icon.png"
                    alt="Voltgeist"
                    style={{ width: 58, height: 58, borderRadius: 14 }}
                  />
                  <div>
                    <h2 style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 700 }}>
                      Voltgeist (V0.028)
                    </h2>
                    <div style={{ fontSize: 13.5, color: "#A9B6C8", marginTop: 3 }}>
                      Native Rust + Tauri v2 controller studio for EasySMX, GameSir, and Xbox controllers.
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 14,
                  }}
                >
                  <div className="panel-navy" style={{ padding: 18, borderRadius: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#8AB9FF" }}>
                      MADE BY &amp; THANKS
                    </div>
                    <p style={{ fontSize: 13.5, color: "#EDF2F8", lineHeight: 1.5 }}>
                      <strong>Amjad AAYD</strong>, who designs and builds Voltgeist.
                    </p>
                    <p style={{ fontSize: 13, color: "#CBD8EE", lineHeight: 1.5 }}>
                      Special thanks to <strong>Kiin from Team EasySMX</strong> for sending a free X20 Pro controller.
                    </p>
                    <p style={{ fontSize: 13, color: "#CBD8EE", lineHeight: 1.5 }}>
                      Thanks to <strong>Edgard (edgardmessias)</strong> for decoding the X10 Bluetooth protocol in EasyGamepad, and to <strong>Murphy605 (PadLab) &amp; diniskss</strong> for EasySMX D10 protocol, motion cadence, and WinUSB research.
                    </p>
                    <p style={{ fontSize: 12.5, color: "#9CB2CC", lineHeight: 1.48 }}>
                      The console-style look of Voltgeist was inspired by <strong>ApexSenseBridge by ReynArts</strong>. Desktop-control layout inspired by <strong>Gopher360 (Tylemagne, GPL-3.0)</strong>. Voltgeist is not affiliated with, endorsed by, or sponsored by EasySMX.
                    </p>
                  </div>
                  <div className="panel-navy" style={{ padding: 18, borderRadius: 16 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#8AB9FF", marginBottom: 10 }}>
                      CREDITS &amp; LINKS
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {[
                        { label: "GitHub · AmjadAAYD/voltgeist", url: GITHUB_REPO_URL },
                        { label: "EasySMX D10 Protocol & Motion · Murphy605/PadLab", url: "https://github.com/Murphy605/PadLab" },
                        { label: "Inspiration · ReynArts/ApexSenseBridge", url: "https://github.com/ReynArts/ApexSenseBridge" },
                        { label: "X10 Protocol · edgardmessias/easygamepad", url: "https://github.com/edgardmessias/easygamepad" },
                      ].map((lnk) => (
                        <button
                          key={lnk.url}
                          type="button"
                          onClick={() => void backend.openExternalUrl(lnk.url).catch(() => {})}
                          className="x20-btn x20-btn-sm"
                          style={{ justifyContent: "space-between" }}
                        >
                          <span>{lnk.label}</span>
                          <span>&#x2197;</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* SUPPORT */}
            {subView === "support" && (
              <>
                <div>
                  <h2 style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700 }}>
                    Support Voltgeist
                  </h2>
                  <p style={{ marginTop: 4, fontSize: 13.5, color: "#A9B6C8" }}>
                    Voltgeist is 100% free and open-source. You can support ongoing controller research and testing in two ways:
                  </p>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  <button
                    type="button"
                    onClick={() => void backend.openExternalUrl(SUPPORT_KOFI_URL).catch(() => {})}
                    className="panel-navy ds-glass-hover"
                    style={{
                      padding: 22,
                      borderRadius: 18,
                      textAlign: "left",
                      cursor: "pointer",
                      color: "#FFFFFF",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 18, fontWeight: 700, color: "#FF7597" }}>
                      Buy Me a Coffee (Ko-fi)
                    </div>
                    <div style={{ fontSize: 13.5, color: "#A9B6C8" }}>
                      Support Voltgeist development directly on Ko-fi.
                    </div>
                    <div style={{ fontSize: 12.5, color: "#93C5FD", marginTop: 4 }}>
                      Open Ko-fi &#x2197;
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void backend.openExternalUrl(SUPPORT_REFERRAL_URL).catch(() => {})}
                    className="panel-navy ds-glass-hover"
                    style={{
                      padding: 22,
                      borderRadius: 18,
                      textAlign: "left",
                      cursor: "pointer",
                      color: "#FFFFFF",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 18, fontWeight: 700, color: "#34D399" }}>
                      Use My EasySMX Referral (10% Off)
                    </div>
                    <div style={{ fontSize: 13.5, color: "#A9B6C8" }}>
                      Get 10% off controllers at easysmx.com while supporting Voltgeist.
                    </div>
                    <div style={{ fontSize: 12.5, color: "#93C5FD", marginTop: 4 }}>
                      Open EasySMX Store (10% Off) &#x2197;
                    </div>
                  </button>
                </div>
              </>
            )}

            {/* THEMES */}
            {subView === "themes" && (
              <>
                <div>
                  <h2 style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700 }}>
                    Themes &amp; Interface Style
                  </h2>
                  <p style={{ marginTop: 4, fontSize: 13.5, color: "#A9B6C8" }}>
                    Switch between Horizon (our Main Theme) and Apex (the refined classic workbench). Both include every feature.
                  </p>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
                  <button
                    type="button"
                    data-testid="select-theme-ps5"
                    onClick={() => onSelectTheme("ps5")}
                    className="panel-navy ds-glass-hover"
                    style={{
                      padding: 22,
                      borderRadius: 18,
                      textAlign: "left",
                      cursor: "pointer",
                      color: "#FFFFFF",
                      border:
                        activeTheme === "ps5"
                          ? "2px solid #60A5FA"
                          : "1px solid rgba(138, 185, 255, 0.2)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 18, fontWeight: 700 }}>Horizon</span>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(96, 165, 250, 0.18)", border: "1px solid rgba(125, 182, 255, 0.36)", color: "#93C5FD", letterSpacing: "0.06em" }}>
                          MAIN THEME
                        </span>
                      </div>
                      {activeTheme === "ps5" && (
                        <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: "#2F7BFF" }}>
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <p style={{ marginTop: 8, fontSize: 13, color: "#A9B6C8", lineHeight: 1.5 }}>
                      Full-screen spatial Games Home, animated atmospheric backdrop, Rainmeter-style greeting, bottom controller dock, and spatial EasySMX Studio.
                    </p>
                  </button>

                  <button
                    type="button"
                    data-testid="select-theme-v027"
                    onClick={() => onSelectTheme("v027")}
                    className="panel-navy ds-glass-hover"
                    style={{
                      padding: 22,
                      borderRadius: 18,
                      textAlign: "left",
                      cursor: "pointer",
                      color: "#FFFFFF",
                      border:
                        activeTheme === "v027"
                          ? "2px solid #60A5FA"
                          : "1px solid rgba(138, 185, 255, 0.2)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 18, fontWeight: 700 }}>Apex</span>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(148, 163, 184, 0.16)", border: "1px solid rgba(148, 163, 184, 0.32)", color: "#CBD5E1", letterSpacing: "0.06em" }}>
                          WORKBENCH
                        </span>
                      </div>
                      {activeTheme === "v027" && (
                        <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: "#2F7BFF" }}>
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <p style={{ marginTop: 8, fontSize: 13, color: "#A9B6C8", lineHeight: 1.5 }}>
                      Refined royal-navy desktop workbench with 4-player Controller Zone, smooth Studio tab rail, direct slot actions, and classic diagnostics.
                    </p>
                  </button>
                </div>
              </>
            )}

            {/* FEEDBACK */}
            {subView === "feedback" && (
              <>
                <div>
                  <h2 style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700 }}>
                    Send Feedback
                  </h2>
                  <p style={{ marginTop: 4, fontSize: 13.5, color: "#A9B6C8" }}>
                    Report a bug, request a feature, or share details about your EasySMX controller.
                  </p>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, color: "#A9B6C8" }}>
                    Category
                    <select
                      value={fbCategory}
                      onChange={(e) => setFbCategory(e.target.value)}
                      style={{
                        height: 38,
                        borderRadius: 10,
                        background: "#0B152B",
                        border: "1px solid rgba(138,185,255,0.28)",
                        color: "#FFFFFF",
                        padding: "0 12px",
                      }}
                    >
                      <option>Bug report</option>
                      <option>Feature request</option>
                      <option>Controller compatibility</option>
                      <option>UI / Theme feedback</option>
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, color: "#A9B6C8" }}>
                    Controller Model
                    <select
                      value={fbModel}
                      onChange={(e) => setFbModel(e.target.value)}
                      style={{
                        height: 38,
                        borderRadius: 10,
                        background: "#0B152B",
                        border: "1px solid rgba(138,185,255,0.28)",
                        color: "#FFFFFF",
                        padding: "0 12px",
                      }}
                    >
                      <option>EasySMX X20 Pro</option>
                      <option>EasySMX X20</option>
                      <option>EasySMX X05 Pro</option>
                      <option>EasySMX X10</option>
                      <option>EasySMX D10</option>
                      <option>EasySMX X15</option>
                      <option>EasySMX Dune</option>
                      <option>Other / Generic</option>
                    </select>
                  </label>
                </div>

                <textarea
                  value={fbMessage}
                  onChange={(e) => setFbMessage(e.target.value)}
                  placeholder="Describe what happened, steps to reproduce, or the feature you'd like..."
                  style={{
                    minHeight: 130,
                    borderRadius: 12,
                    background: "#081022",
                    border: "1px solid rgba(138,185,255,0.26)",
                    color: "#FFFFFF",
                    padding: 14,
                    fontSize: 13.5,
                    resize: "vertical",
                  }}
                />

                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <button type="button" onClick={handleSubmitFeedback} className="x20-btn-primary">
                    Open Prefilled GitHub Issue &#x2197;
                  </button>
                  <button type="button" onClick={copyDiagnosticsBundle} className="x20-btn">
                    Copy Diagnostics JSON
                  </button>
                  {fbSent && <span style={{ fontSize: 12.5, color: "#86EFAC" }}>{fbSent}</span>}
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Two Slim Bars matching V0.027 screenshot */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.28fr 1fr",
          gap: 18,
          flexShrink: 0,
        }}
      >
        <div
          className="ds-glass"
          style={{
            borderRadius: 16,
            padding: "13px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <TogglePill checked={autoUpdate} onToggle={onToggleAutoUpdate} label="Auto update" />
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#EDF2F8" }}>
                Keep Voltgeist up to date
              </div>
              <div style={{ fontSize: 12, color: "#A9B6C8", marginTop: 2 }}>
                {updateInfo?.available
                  ? `Voltgeist V${updateInfo.available.version} is out. You have V${updateInfo.current_version}.`
                  : `You are on the latest release (V${updateInfo?.current_version ?? "0.028"}).`}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              data-testid="tools-check-updates-btn"
              disabled={checkingUpdates}
              onClick={onCheckUpdatesNow}
              className="x20-btn x20-btn-sm"
              style={{ height: 36, padding: "0 16px", borderRadius: 999 }}
            >
              {checkingUpdates ? "Checking..." : "Check now"}
            </button>
            {updateInfo?.available && onOpenUpdateModal && (
              <button
                type="button"
                data-testid="tools-install-update-btn"
                onClick={onOpenUpdateModal}
                className="x20-btn-primary x20-btn-sm"
                style={{ height: 36, padding: "0 16px", borderRadius: 999 }}
              >
                Install V{updateInfo.available.version}
              </button>
            )}
          </div>
        </div>

        <div
          className="ds-glass"
          style={{
            borderRadius: 16,
            padding: "13px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: "#EDF2F8" }}>
              Opening intro
            </div>
            <div style={{ fontSize: 12, color: "#A9B6C8", marginTop: 2 }}>
              {introAtLaunch
                ? muted
                  ? "Plays without sound."
                  : "Plays with sound at launch."
                : "Skipped at launch."}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }}>
              <TogglePill checked={introAtLaunch} onToggle={onToggleIntroAtLaunch} label="At launch" />
              <span>At launch</span>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }}>
              <TogglePill checked={!muted} onToggle={onToggleMuted} label="Sound" />
              <span>Sound</span>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }}>
              <TogglePill checked={offlineMode} onToggle={onToggleOfflineMode} label="Offline mode" />
              <span>Offline mode</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

function TogglePill({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      style={{
        width: 40,
        height: 22,
        borderRadius: 999,
        padding: 2,
        border: "1px solid rgba(160, 195, 245, 0.28)",
        background: checked ? "#3B82F6" : "rgba(255, 255, 255, 0.14)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: checked ? "flex-end" : "flex-start",
        cursor: "pointer",
        transition: "background 160ms ease",
      }}
    >
      <span
        style={{
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: "#FFFFFF",
          boxShadow: "0 1px 4px rgba(0,0,0,0.4)",
        }}
      />
    </button>
  );
}

function ReadScanMonitorSvg() {
  return (
    <svg width="310" height="225" viewBox="0 0 310 225" fill="none">
      <rect x="26" y="10" width="258" height="148" rx="14" fill="#0A1429" stroke="#365382" strokeWidth="2.2" />
      <rect x="35" y="19" width="240" height="130" rx="8" fill="#060D1D" />
      {/* Window dots & header */}
      <circle cx="48" cy="30" r="2.6" fill="#4B6694" />
      <circle cx="57" cy="30" r="2.6" fill="#4B6694" />
      <circle cx="66" cy="30" r="2.6" fill="#4B6694" />
      <text x="82" y="33" fill="#7D9CC7" fontSize="8.5" fontWeight="700" letterSpacing="1">READ SCAN</text>
      <circle cx="242" cy="30" r="2.5" fill="#4ADE80" />
      <text x="248" y="33" fill="#6EE7B7" fontSize="7.5" fontWeight="700">LIVE</text>
      {/* Animated horizontal scan sheen */}
      <rect x="36" y="68" width="238" height="16" fill="url(#rsBeam)" opacity="0.55" />
      {/* Input bars */}
      {[
        { y: 47, label: "A", w: 66 },
        { y: 59, label: "B", w: 32 },
        { y: 71, label: "X", w: 24 },
        { y: 83, label: "Y", w: 18 },
        { y: 95, label: "LB", w: 40 },
        { y: 107, label: "RB", w: 50 },
      ].map((bar) => (
        <g key={bar.label}>
          <text x="45" y={bar.y + 6} fill="#7B93B8" fontSize="7.5">{bar.label}</text>
          <rect x="64" y={bar.y} width="96" height="6" rx="3" fill="#132240" />
          <rect x="64" y={bar.y} width={bar.w} height="6" rx="3" fill="#4C9AFF" />
        </g>
      ))}
      {/* Stick Scope + Trigger Bars */}
      <rect x="174" y="45" width="7" height="58" rx="3.5" fill="#162849" />
      <rect x="174" y="65" width="7" height="38" rx="3.5" fill="#4C9AFF" />
      <circle cx="216" cy="74" r="26" stroke="#365382" strokeWidth="1.2" fill="#0B162C" />
      <line x1="190" y1="74" x2="242" y2="74" stroke="#223659" strokeWidth="1" />
      <line x1="216" y1="48" x2="216" y2="100" stroke="#223659" strokeWidth="1" />
      <circle cx="229" cy="63" r="4.5" fill="#8CC5FF" />
      <rect x="251" y="45" width="7" height="58" rx="3.5" fill="#162849" />
      <rect x="251" y="84" width="7" height="19" rx="3.5" fill="#4C9AFF" />
      {/* Console log lines */}
      <text x="46" y="124" fill="#6F8AB4" fontSize="7.2" fontFamily="monospace">&gt; reading XInput slot 1</text>
      <text x="46" y="134" fill="#6F8AB4" fontSize="7.2" fontFamily="monospace">&gt; raw input · 8 usages</text>
      <text x="46" y="143" fill="#6F8AB4" fontSize="7.2" fontFamily="monospace">&gt; report rate ok</text>
      {/* Stand & Keyboard */}
      <rect x="136" y="158" width="38" height="16" fill="#253657" />
      <rect x="108" y="172" width="94" height="7" rx="3.5" fill="#314770" />
      <rect x="52" y="187" width="206" height="30" rx="8" fill="#121E36" stroke="#2D446E" strokeWidth="1.4" />
      {Array.from({ length: 12 }).map((_, i) => (
        <rect
          key={i}
          x={62 + i * 15.6}
          y={194}
          width={11}
          height={6}
          rx={1.5}
          fill={i === 3 ? "#6BB0FF" : "#283E66"}
        />
      ))}
      <rect x="112" y="205" width="86" height="6" rx="2" fill="#283E66" />
      <defs>
        <linearGradient id="rsBeam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6BB4FF" stopOpacity="0" />
          <stop offset="100%" stopColor="#6BB4FF" stopOpacity="0.85" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function WrenchIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  );
}

function BluetoothIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11" />
    </svg>
  );
}

function TileIcon({ kind }: { kind: HubTile["icon"] }) {
  switch (kind) {
    case "pc":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="5" width="18" height="13" rx="3" />
          <circle cx="9" cy="11.5" r="1.5" fill="currentColor" />
          <circle cx="15" cy="11.5" r="1.5" fill="currentColor" />
        </svg>
      );
    case "scan":
      return <BluetoothIcon />;
    case "play":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <polygon points="7,4 20,12 7,20" />
        </svg>
      );
    case "about":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 10v6M12 7h.01" />
        </svg>
      );
    case "heart":
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
      );
    case "star":
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      );
    case "themes":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M9 4v16M15 4v16" />
        </svg>
      );
    case "feedback":
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
  }
}
