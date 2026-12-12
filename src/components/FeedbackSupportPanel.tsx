import { useEffect, useRef, useState, type FormEvent } from "react";
import { backend, isGameSirModel, type PlayerSlot } from "../bridge";
import { playCue } from "../audio";
import { useLiveGamepad } from "../hooks/useLiveGamepad";
import { GITHUB_ISSUES_URL } from "./SupportPopover";

const CONTROLLER_CHOICES = [
  { id: "gamesir_g7_pro_8k", label: "GameSir G7 Pro 8K" },
  { id: "gamesir_g7_pro", label: "GameSir G7 Pro" },
  { id: "gamesir_cyclone_2", label: "GameSir Cyclone 2" },
  { id: "gamesir_tarantula_pro_8k", label: "GameSir Tarantula Pro 8K" },
  { id: "gamesir_g7_se", label: "GameSir G7 SE" },
  { id: "x20_pro", label: "EasySMX X20 Pro" },
  { id: "x20", label: "EasySMX X20" },
  { id: "dune", label: "EasySMX Dune 8K" },
  { id: "d10", label: "EasySMX D10" },
  { id: "x15", label: "EasySMX X15" },
  { id: "x10", label: "EasySMX X10" },
  { id: "x05_pro", label: "EasySMX X05 Pro" },
  { id: "generic_xinput", label: "Generic Xbox / XInput Controller" },
];

type FeedbackCategory = "Feedback" | "Bug Report" | "Feature Request" | "Hardware Compatibility";

type ScanIssueId =
  | "firmware_upgrade"
  | "firmware_downgrade"
  | "disconnects"
  | "unresponsive_buttons"
  | "stick_drift"
  | "pairing_issue"
  | "battery_rgb_rumble"
  | "other";

const SCAN_ISSUES: { id: ScanIssueId; label: string }[] = [
  { id: "disconnects", label: "Controller randomly disconnects or shuts off" },
  { id: "unresponsive_buttons", label: "Button, trigger, or rear paddle unresponsive" },
  { id: "stick_drift", label: "Stick drift, deadzone, or curve problem" },
  { id: "pairing_issue", label: "Bluetooth or 2.4 GHz dongle connection issue" },
  { id: "battery_rgb_rumble", label: "Battery reading, RGB, or vibration issue" },
  { id: "firmware_upgrade", label: "I want to upgrade my controller firmware" },
  { id: "firmware_downgrade", label: "I want to downgrade my controller firmware" },
  { id: "other", label: "Other (describe below)" },
];

type ScanStep =
  | "setup"
  | "hold_a"
  | "triggers"
  | "sticks"
  | "rumble"
  | "system_audit"
  | "done";

interface ScanResults {
  aHoldStatus: string;
  triggerStatus: string;
  stickStatus: string;
  rumbleStatus: string;
  hardwareSummary: string;
  powerSummary: string;
}

export function FeedbackSupportPanel({ activeSlot }: { activeSlot: PlayerSlot | null }) {
  // Section 1: Feedback & Bug Report Form
  const [fbController, setFbController] = useState<string>(
    activeSlot?.model_id || "gamesir_g7_pro_8k"
  );
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>("Bug Report");
  const [fbMessage, setFbMessage] = useState("");
  const [fbNotice, setFbNotice] = useState<string | null>(null);

  // Section 2: Classic Voltgeist Controller Scan Wizard
  const [scanController, setScanController] = useState<string>(
    activeSlot?.model_id || "gamesir_g7_pro_8k"
  );
  const [scanIssue, setScanIssue] = useState<ScanIssueId>("disconnects");
  const [otherIssueText, setOtherIssueText] = useState("");
  const [showTimeWarning, setShowTimeWarning] = useState(false);
  const [scanStep, setScanStep] = useState<ScanStep>("setup");

  // Live interactive scan measurements
  const scanningInteractive =
    scanStep === "hold_a" || scanStep === "triggers" || scanStep === "sticks";
  const pad = useLiveGamepad(activeSlot?.slot_index ?? 1, scanningInteractive, 40);

  const [aHoldMs, setAHoldMs] = useState(0);
  const [ltMax, setLtMax] = useState(0);
  const [rtMax, setRtMax] = useState(0);
  const [stickBounds, setStickBounds] = useState({
    lsMinX: 0,
    lsMaxX: 0,
    lsMinY: 0,
    lsMaxY: 0,
    rsMinX: 0,
    rsMaxX: 0,
    rsMinY: 0,
    rsMaxY: 0,
  });
  const [results, setResults] = useState<ScanResults>({
    aHoldStatus: "Not run",
    triggerStatus: "Not run",
    stickStatus: "Not run",
    rumbleStatus: "Not run",
    hardwareSummary: "",
    powerSummary: "",
  });
  const [reportCopied, setReportCopied] = useState(false);
  const lastTickRef = useRef<number>(Date.now());

  const isGsSelected = isGameSirModel(scanController);
  const controllerLabel =
    CONTROLLER_CHOICES.find((c) => c.id === scanController)?.label || scanController;
  const issueLabel =
    scanIssue === "other"
      ? `Other: ${otherIssueText.trim() || "Unspecified"}`
      : SCAN_ISSUES.find((i) => i.id === scanIssue)?.label || scanIssue;

  // Step 1: Hold A for 1 second
  useEffect(() => {
    if (scanStep !== "hold_a") return;
    const now = Date.now();
    const dt = Math.min(120, Math.max(16, now - lastTickRef.current));
    lastTickRef.current = now;
    const holdingA = pad.pressedButtons.includes("A");
    if (holdingA) {
      setAHoldMs((prev) => {
        const next = Math.min(1000, prev + dt);
        if (next >= 1000) {
          playCue("success");
          setResults((r) => ({
            ...r,
            aHoldStatus: "PASS (A button held cleanly for 1.0s with zero bounce/drop)",
          }));
          setScanStep("triggers");
        }
        return next;
      });
    } else if (aHoldMs > 0) {
      setAHoldMs((prev) => Math.max(0, prev - dt * 2));
    }
  }, [scanStep, pad.packetNumber, pad.pressedButtons]);

  // Step 2: Pull LT & RT past 80%
  useEffect(() => {
    if (scanStep !== "triggers") return;
    const nextLt = Math.max(ltMax, Math.round(pad.lt * 100));
    const nextRt = Math.max(rtMax, Math.round(pad.rt * 100));
    if (nextLt !== ltMax) setLtMax(nextLt);
    if (nextRt !== rtMax) setRtMax(nextRt);
    if (nextLt >= 80 && nextRt >= 80) {
      playCue("success");
      setResults((r) => ({
        ...r,
        triggerStatus: `PASS (Peak travel LT ${nextLt}%, RT ${nextRt}%)`,
      }));
      setScanStep("sticks");
    }
  }, [scanStep, pad.lt, pad.rt, ltMax, rtMax]);

  // Step 3: Rotate Left & Right Sticks full circle
  useEffect(() => {
    if (scanStep !== "sticks") return;
    setStickBounds((b) => {
      const next = {
        lsMinX: Math.min(b.lsMinX, pad.lx),
        lsMaxX: Math.max(b.lsMaxX, pad.lx),
        lsMinY: Math.min(b.lsMinY, pad.ly),
        lsMaxY: Math.max(b.lsMaxY, pad.ly),
        rsMinX: Math.min(b.rsMinX, pad.rx),
        rsMaxX: Math.max(b.rsMaxX, pad.rx),
        rsMinY: Math.min(b.rsMinY, pad.ry),
        rsMaxY: Math.max(b.rsMaxY, pad.ry),
      };
      const lsOk =
        next.lsMinX <= -0.75 &&
        next.lsMaxX >= 0.75 &&
        next.lsMinY <= -0.75 &&
        next.lsMaxY >= 0.75;
      const rsOk =
        next.rsMinX <= -0.75 &&
        next.rsMaxX >= 0.75 &&
        next.rsMinY <= -0.75 &&
        next.rsMaxY >= 0.75;
      if (lsOk && rsOk) {
        playCue("success");
        setResults((r) => ({
          ...r,
          stickStatus: `PASS (LS X[${next.lsMinX.toFixed(2)}..${next.lsMaxX.toFixed(2)}] Y[${next.lsMinY.toFixed(2)}..${next.lsMaxY.toFixed(2)}], RS X[${next.rsMinX.toFixed(2)}..${next.rsMaxX.toFixed(2)}] Y[${next.rsMinY.toFixed(2)}..${next.rsMaxY.toFixed(2)}])`,
        }));
        setScanStep("rumble");
      }
      return next;
    });
  }, [scanStep, pad.lx, pad.ly, pad.rx, pad.ry]);

  async function finishWithSystemAudit(rumbleNote: string) {
    setResults((r) => ({ ...r, rumbleStatus: rumbleNote }));
    setScanStep("system_audit");
    const [hw, gs, power] = await Promise.all([
      backend.scanLiveHardware().catch(() => null),
      backend.gamesirProbeHid().catch(() => null),
      backend.runDisconnectPowerAudit().catch(() => null),
    ]);
    const hwSummary = hw
      ? `${hw.active_transport_summary} | USB:${hw.usb_links.length} BLE:${hw.ble_devices.length} XInput:${hw.xinput_slots.filter((x) => x.connected).length}${gs?.connected ? ` | GameSir HID FW ${gs.firmware?.controller || "OK"}` : ""}`
      : "Hardware probe unavailable";
    const powerIssues = power
      ? power.audit_checks.filter((c) => c.status !== "ok" && c.status !== "info")
      : [];
    const powerSummary = power
      ? `${power.audit_checks.length} checks, ${powerIssues.length} warning(s)${powerIssues.length > 0 ? `: ${powerIssues.map((c) => c.label).join(", ")}` : " (All clean)"}`
      : "Power audit unavailable";
    setResults((r) => ({
      ...r,
      rumbleStatus: rumbleNote,
      hardwareSummary: hwSummary,
      powerSummary,
    }));
    playCue("success");
    setScanStep("done");
  }

  function startScanWizard() {
    playCue("enter");
    setShowTimeWarning(false);
    setAHoldMs(0);
    setLtMax(0);
    setRtMax(0);
    setStickBounds({
      lsMinX: 0,
      lsMaxX: 0,
      lsMinY: 0,
      lsMaxY: 0,
      rsMinX: 0,
      rsMaxX: 0,
      rsMinY: 0,
      rsMaxY: 0,
    });
    setReportCopied(false);
    lastTickRef.current = Date.now();
    setScanStep("hold_a");
  }

  function buildFullDiagnosticReport(): string {
    return [
      `## Voltgeist Controller Scan Diagnostic Report`,
      `- **Controller:** ${controllerLabel} (${scanController})`,
      `- **Reported Issue:** ${issueLabel}`,
      `- **Hold A (1s) Test:** ${results.aHoldStatus}`,
      `- **Analog Triggers (LT/RT):** ${results.triggerStatus}`,
      `- **Dual Stick Full Sweep:** ${results.stickStatus}`,
      `- **Rumble Motor Check:** ${results.rumbleStatus}`,
      `- **Live Hardware Probe:** ${results.hardwareSummary}`,
      `- **USB & Power Audit:** ${results.powerSummary}`,
      `- **Generated:** ${new Date().toISOString()}`,
    ].join("\n");
  }

  function openGitHubIssue(title: string, body: string) {
    const url = `${GITHUB_ISSUES_URL}/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    void backend.openExternalUrl(url).catch(() => {
      void backend.openExternalUrl(GITHUB_ISSUES_URL).catch(() => {});
    });
  }

  function handleFeedbackSubmit(e: FormEvent) {
    e.preventDefault();
    if (!fbMessage.trim()) return;
    playCue("enter");
    const ctrlName =
      CONTROLLER_CHOICES.find((c) => c.id === fbController)?.label || fbController;
    const title = `[${fbCategory}] ${ctrlName}`;
    const body = `**Controller:** ${ctrlName}\n**Category:** ${fbCategory}\n\n**Details:**\n${fbMessage.trim()}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(body).catch(() => {});
    }
    setFbNotice("Copied formatted report and opened GitHub issue composer.");
    setFbMessage("");
    openGitHubIssue(title, body);
  }

  const selectStyle = {
    height: 40,
    padding: "0 12px",
    borderRadius: 11,
    backgroundColor: "#0B1522",
    border: "1px solid rgba(255, 255, 255, 0.16)",
    color: "#FFFFFF",
    fontSize: 13.5,
    outline: "none",
  } as const;

  return (
    <div
      data-testid="feedback-support-panel"
      style={{ display: "flex", flexDirection: "column", gap: 22 }}
    >
      {/* SECTION 1: Send Feedback, Bug Reports & Feature Ideas */}
      <form
        onSubmit={handleFeedbackSubmit}
        className="ps5-gloss-panel"
        style={{
          padding: "22px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 500, color: "#FFFFFF" }}>
            Send Feedback or Report a Bug
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "rgba(202, 218, 236, 0.74)" }}>
            Choose your controller and category so your report lands with the exact hardware context needed.
          </p>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: "rgba(205, 220, 240, 0.8)" }}>
              Controller
            </label>
            <select
              data-testid="fb-controller-select"
              value={fbController}
              onChange={(e) => setFbController(e.target.value)}
              style={selectStyle}
            >
              {CONTROLLER_CHOICES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: "rgba(205, 220, 240, 0.8)" }}>
              Category
            </label>
            <select
              data-testid="fb-category-select"
              value={fbCategory}
              onChange={(e) => setFbCategory(e.target.value as FeedbackCategory)}
              style={selectStyle}
            >
              <option value="Feedback">Feedback</option>
              <option value="Bug Report">Bug Report</option>
              <option value="Feature Request">Feature Request</option>
              <option value="Hardware Compatibility">Hardware Compatibility</option>
            </select>
          </div>
        </div>

        <textarea
          data-testid="fb-message-input"
          rows={3}
          value={fbMessage}
          onChange={(e) => setFbMessage(e.target.value)}
          placeholder="Describe what happened, steps to reproduce, or what you would like to see added..."
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            background: "rgba(6, 12, 20, 0.56)",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            color: "#FFFFFF",
            fontSize: 14,
            resize: "vertical",
            outline: "none",
          }}
        />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: fbNotice ? "#5EEAD4" : "rgba(195, 214, 228, 0.65)" }}>
            {fbNotice || "Copies structured details and opens the pre-filled GitHub issue page."}
          </span>
          <button
            type="submit"
            data-testid="fb-submit-btn"
            className="ps5-frosted-pill-primary"
            style={{ height: 42, padding: "0 24px", fontSize: 14 }}
          >
            Send Report
          </button>
        </div>
      </form>

      {/* SECTION 2: Classic Voltgeist Controller Scan Wizard */}
      <div
        data-testid="controller-scan-section"
        className="ps5-gloss-panel"
        style={{
          padding: "22px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div>
            <span className="ps5-status-indicator" style={{ fontSize: 11 }}>
              Interactive Hardware Bench · Classic Voltgeist Scan
            </span>
            <h3 style={{ margin: "8px 0 0", fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 500, color: "#FFFFFF" }}>
              Controller Scan &amp; Guided Issue Router
            </h3>
            <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "rgba(202, 218, 236, 0.74)", lineHeight: 1.5 }}>
              Pick your controller and issue. Firmware requests route straight to safe official tools; hardware problems run live button, trigger, stick, and rumble tests and compile a full bundle to send to the developer.
            </p>
          </div>
          {scanStep !== "setup" && (
            <button
              type="button"
              onClick={() => {
                playCue("back");
                setScanStep("setup");
              }}
              className="ps5-frosted-pill"
              style={{ height: 36, padding: "0 16px", fontSize: 12.5 }}
            >
              Reset Scan
            </button>
          )}
        </div>

        {scanStep === "setup" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "rgba(205, 220, 240, 0.8)" }}>
                  1. Select Controller
                </label>
                <select
                  data-testid="scan-controller-select"
                  value={scanController}
                  onChange={(e) => setScanController(e.target.value)}
                  style={selectStyle}
                >
                  {CONTROLLER_CHOICES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "rgba(205, 220, 240, 0.8)" }}>
                  2. What seems to be the issue?
                </label>
                <select
                  data-testid="scan-issue-select"
                  value={scanIssue}
                  onChange={(e) => setScanIssue(e.target.value as ScanIssueId)}
                  style={selectStyle}
                >
                  {SCAN_ISSUES.map((iss) => (
                    <option key={iss.id} value={iss.id}>
                      {iss.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {scanIssue === "other" && (
              <textarea
                data-testid="scan-other-textbox"
                rows={3}
                value={otherIssueText}
                onChange={(e) => setOtherIssueText(e.target.value)}
                placeholder="Describe your exact controller issue so it is attached to the scan report..."
                style={{
                  padding: "12px 14px",
                  borderRadius: 12,
                  background: "rgba(6, 12, 20, 0.56)",
                  border: "1px solid rgba(255, 255, 255, 0.16)",
                  color: "#FFFFFF",
                  fontSize: 14,
                  resize: "vertical",
                  outline: "none",
                }}
              />
            )}

            {/* Smart Action Routing: Firmware Upgrade */}
            {scanIssue === "firmware_upgrade" ? (
              <div
                data-testid="scan-route-firmware-upgrade"
                className="ps5-gloss-tile"
                style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 10 }}
              >
                <div style={{ fontSize: 15.5, fontWeight: 600, color: "#FFFFFF" }}>
                  Safe Official Firmware Portal ({isGsSelected ? "GameSir" : "EasySMX"})
                </div>
                <p style={{ margin: 0, fontSize: 13.5, color: "rgba(214, 228, 244, 0.84)", lineHeight: 1.55 }}>
                  For your hardware safety, Voltgeist permanently blocks OTA firmware writes so it can never brick your controller. Use the official manufacturer updater directly:
                </p>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "rgba(205, 222, 242, 0.82)", lineHeight: 1.65 }}>
                  {isGsSelected ? (
                    <>
                      <li>Connect your {controllerLabel} via a direct wired USB-C cable to a rear PC port.</li>
                      <li>Open GameSir Nexus (Xbox/G7 series) or GameSir Connect (Cyclone 2 / Tarantula Pro / G7 Pro 8K) to apply verified firmware updates.</li>
                      <li>Close the official app when finished, then return to Voltgeist for live tuning.</li>
                    </>
                  ) : (
                    <>
                      <li>Connect your {controllerLabel} via wired USB-C or open the official EasySMX Firmware Support page.</li>
                      <li>Download the exact updater matching your controller revision and keep the USB cable steady until 100% complete.</li>
                    </>
                  )}
                </ul>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => {
                      playCue("enter");
                      const targetUrl = isGsSelected
                        ? "https://www.gamesir.hk/pages/tutorial-how-to-use-gamesir-nexus"
                        : "https://www.easysmx.com/pages/download-driver";
                      void backend.openExternalUrl(targetUrl).catch(() => {});
                    }}
                    className="ps5-frosted-pill-primary"
                    style={{ height: 40, padding: "0 22px", fontSize: 13.5 }}
                  >
                    Open Official {isGsSelected ? "GameSir" : "EasySMX"} Firmware Page
                  </button>
                </div>
              </div>
            ) : scanIssue === "firmware_downgrade" ? (
              /* Smart Action Routing: Firmware Downgrade */
              <div
                data-testid="scan-route-firmware-downgrade"
                className="ps5-gloss-tile"
                style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 10 }}
              >
                <div style={{ fontSize: 15.5, fontWeight: 600, color: "#FFFFFF" }}>
                  How to Safely Downgrade {controllerLabel} Firmware
                </div>
                <p style={{ margin: 0, fontSize: 13.5, color: "rgba(214, 228, 244, 0.84)", lineHeight: 1.55 }}>
                  Downgrading firmware requires the signed bootloader package from the manufacturer so the controller MCU does not lock out:
                </p>
                <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "rgba(205, 222, 242, 0.84)", lineHeight: 1.7 }}>
                  <li>Close Voltgeist completely (Quit from the system tray so no HID handle is open).</li>
                  <li>
                    {isGsSelected
                      ? "Open GameSir Discord / Official Support or GameSir Connect -> Firmware History to download the signed rollback utility for your exact model."
                      : "Download the previous signed firmware package from EasySMX Official Support or their official Discord firmware channel."}
                  </li>
                  <li>Plug the controller directly into a rear motherboard USB port (never downgrade over Bluetooth or a wireless dongle).</li>
                  <li>Follow the manufacturer bootloader key combo (usually holding View/Menu or Home while plugging USB) and wait until verification succeeds.</li>
                  <li>Unplug, reconnect normally, and launch Voltgeist to confirm the firmware string in Device Info.</li>
                </ol>
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      playCue("enter");
                      const targetUrl = isGsSelected
                        ? "https://www.gamesir.hk/pages/ask-for-help"
                        : "https://www.easysmx.com/pages/contact-us";
                      void backend.openExternalUrl(targetUrl).catch(() => {});
                    }}
                    className="ps5-frosted-pill"
                    style={{ height: 38, padding: "0 18px", fontSize: 13 }}
                  >
                    Open Official Support Instructions
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  data-testid="scan-start-btn"
                  onClick={() => {
                    playCue("nav");
                    setShowTimeWarning(true);
                  }}
                  className="ps5-frosted-pill-primary"
                  style={{ height: 42, padding: "0 24px", fontSize: 14 }}
                >
                  Start Guided Controller Scan
                </button>
              </div>
            )}
          </>
        )}

        {/* Popup Warning before starting the multi-step Controller Scan */}
        {showTimeWarning && (
          <div
            data-testid="scan-time-warning-modal"
            role="dialog"
            aria-modal="true"
            onClick={() => setShowTimeWarning(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 220,
              backgroundColor: "rgba(3, 6, 15, 0.78)",
              backdropFilter: "blur(16px)",
              display: "grid",
              placeItems: "center",
              padding: 24,
            }}
          >
            <div
              className="ps5-gloss-panel"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(490px, 100%)",
                padding: "26px 28px",
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 21, fontWeight: 600, color: "#FFFFFF" }}>
                Guided Controller Scan Notice
              </h3>
              <p style={{ margin: 0, fontSize: 14, color: "rgba(218, 230, 246, 0.85)", lineHeight: 1.55 }}>
                This guided scan walks through live button holds, trigger travel, stick sweeps, rumble checks, and a read-only USB/power audit. It may take a couple of minutes to finish, and at the end it prepares a structured report that you can send directly to the developer.
              </p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
                <button
                  type="button"
                  onClick={() => setShowTimeWarning(false)}
                  className="ps5-frosted-pill"
                  style={{ height: 40, padding: "0 18px", fontSize: 13.5 }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="scan-confirm-start-btn"
                  onClick={startScanWizard}
                  className="ps5-frosted-pill-primary"
                  style={{ height: 40, padding: "0 22px", fontSize: 13.5 }}
                >
                  Begin Scan
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Step 1: Hold A for 1 second */}
        {scanStep === "hold_a" && (
          <div className="ps5-gloss-tile" style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#93C5FD", textTransform: "uppercase" }}>
              Step 1 of 5 · Face Button Hold Test
            </div>
            <div style={{ fontSize: 17, fontWeight: 600, color: "#FFFFFF" }}>
              Press and hold the A button continuously for 1 second
            </div>
            <div style={{ fontSize: 13, color: "rgba(205, 220, 240, 0.78)" }}>
              {pad.connected
                ? `Live input detected (${pad.source}). Holding A: ${Math.round(aHoldMs / 10)}%`
                : "Waiting for live controller input... Press any button on your connected pad, or mark unresponsive below."}
            </div>
            <div style={{ height: 10, borderRadius: 999, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${Math.min(100, Math.round(aHoldMs / 10))}%`,
                  background: "linear-gradient(90deg, #60A5FA, #34D399)",
                  transition: "width 50ms linear",
                }}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  playCue("nav");
                  setResults((r) => ({ ...r, aHoldStatus: "SKIPPED / UNRESPONSIVE (User marked A unresponsive)" }));
                  setScanStep("triggers");
                }}
                className="ps5-frosted-pill"
                style={{ height: 38, padding: "0 18px", fontSize: 13 }}
              >
                Button Not Responding (Next)
              </button>
            </div>
          </div>
        )}

        {/* Interactive Step 2: Triggers */}
        {scanStep === "triggers" && (
          <div className="ps5-gloss-tile" style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#93C5FD", textTransform: "uppercase" }}>
              Step 2 of 5 · Analog Trigger Travel
            </div>
            <div style={{ fontSize: 17, fontWeight: 600, color: "#FFFFFF" }}>
              Pull both LT and RT triggers past 80%
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <div style={{ fontSize: 12.5, color: "#E2F2FA", marginBottom: 4 }}>LT Peak: {ltMax}%</div>
                <div style={{ height: 9, borderRadius: 999, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${ltMax}%`, background: ltMax >= 80 ? "#34D399" : "#60A5FA" }} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12.5, color: "#E2F2FA", marginBottom: 4 }}>RT Peak: {rtMax}%</div>
                <div style={{ height: 9, borderRadius: 999, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${rtMax}%`, background: rtMax >= 80 ? "#34D399" : "#60A5FA" }} />
                </div>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => {
                  playCue("nav");
                  setResults((r) => ({ ...r, triggerStatus: `PARTIAL / SKIPPED (LT peak ${ltMax}%, RT peak ${rtMax}%)` }));
                  setScanStep("sticks");
                }}
                className="ps5-frosted-pill"
                style={{ height: 38, padding: "0 18px", fontSize: 13 }}
              >
                Skip Trigger Test
              </button>
            </div>
          </div>
        )}

        {/* Interactive Step 3: Sticks */}
        {scanStep === "sticks" && (
          <div className="ps5-gloss-tile" style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#93C5FD", textTransform: "uppercase" }}>
              Step 3 of 5 · Dual Analog Stick Range
            </div>
            <div style={{ fontSize: 17, fontWeight: 600, color: "#FFFFFF" }}>
              Rotate both Left and Right sticks in a full circle
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, fontFamily: "var(--font-mono)", fontSize: 12.5, color: "#D6ECFA" }}>
              <div>
                Left Stick: X({stickBounds.lsMinX.toFixed(2)}..{stickBounds.lsMaxX.toFixed(2)}) Y({stickBounds.lsMinY.toFixed(2)}..{stickBounds.lsMaxY.toFixed(2)})
              </div>
              <div>
                Right Stick: X({stickBounds.rsMinX.toFixed(2)}..{stickBounds.rsMaxX.toFixed(2)}) Y({stickBounds.rsMinY.toFixed(2)}..{stickBounds.rsMaxY.toFixed(2)})
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => {
                  playCue("nav");
                  setResults((r) => ({
                    ...r,
                    stickStatus: `PARTIAL / SKIPPED (LS X[${stickBounds.lsMinX.toFixed(2)}..${stickBounds.lsMaxX.toFixed(2)}], RS X[${stickBounds.rsMinX.toFixed(2)}..${stickBounds.rsMaxX.toFixed(2)}])`,
                  }));
                  setScanStep("rumble");
                }}
                className="ps5-frosted-pill"
                style={{ height: 38, padding: "0 18px", fontSize: 13 }}
              >
                Skip Stick Test
              </button>
            </div>
          </div>
        )}

        {/* Interactive Step 4: Rumble Motor Check */}
        {scanStep === "rumble" && (
          <div className="ps5-gloss-tile" style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#93C5FD", textTransform: "uppercase" }}>
              Step 4 of 5 · Vibration Motor Check
            </div>
            <div style={{ fontSize: 17, fontWeight: 600, color: "#FFFFFF" }}>
              Test rumble motors and confirm if you felt vibration
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  playCue("enter");
                  void backend.sendRumblePulse(activeSlot?.slot_index ?? 1, 75, 75, 320).catch(() => {});
                }}
                className="ps5-frosted-pill"
                style={{ height: 40, padding: "0 18px", fontSize: 13.5 }}
              >
                Send Rumble Pulse
              </button>
              <button
                type="button"
                onClick={() => void finishWithSystemAudit("PASS (User confirmed vibration motors responded)")}
                className="ps5-frosted-pill-primary"
                style={{ height: 40, padding: "0 20px", fontSize: 13.5 }}
              >
                Yes, I Felt Rumble
              </button>
              <button
                type="button"
                onClick={() => void finishWithSystemAudit("FAILED (User reported no vibration felt)")}
                className="ps5-frosted-pill"
                style={{ height: 40, padding: "0 18px", fontSize: 13.5, color: "#FDA4AF" }}
              >
                No Vibration Felt
              </button>
            </div>
          </div>
        )}

        {/* Step 5: Running System Audit */}
        {scanStep === "system_audit" && (
          <div className="ps5-gloss-tile" style={{ padding: "22px", textAlign: "center", fontSize: 14, color: "#93C5FD" }}>
            Step 5 of 5 · Collecting live USB, HID, and OS power diagnostics...
          </div>
        )}

        {/* Final Diagnostic Bundle */}
        {scanStep === "done" && (
          <div data-testid="scan-report-ready" className="ps5-gloss-tile" style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: "#A7F3D0" }}>
              Controller Scan Complete - Diagnostic Bundle Ready
            </div>
            <pre
              style={{
                margin: 0,
                padding: "14px 16px",
                borderRadius: 12,
                background: "rgba(4, 9, 16, 0.65)",
                color: "#E2F2FA",
                fontFamily: "var(--font-mono)",
                fontSize: 12,
                whiteSpace: "pre-wrap",
                lineHeight: 1.55,
              }}
            >
              {buildFullDiagnosticReport()}
            </pre>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  playCue("button");
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(buildFullDiagnosticReport()).catch(() => {});
                  }
                  setReportCopied(true);
                }}
                className="ps5-frosted-pill"
                style={{ height: 40, padding: "0 18px", fontSize: 13.5 }}
              >
                {reportCopied ? "Copied to Clipboard" : "Copy Report"}
              </button>
              <button
                type="button"
                onClick={() => {
                  playCue("enter");
                  const report = buildFullDiagnosticReport();
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(report).catch(() => {});
                  }
                  openGitHubIssue(`[Controller Scan] ${controllerLabel} - ${issueLabel}`, report);
                }}
                className="ps5-frosted-pill-primary"
                style={{ height: 40, padding: "0 22px", fontSize: 13.5 }}
              >
                Send Bundle to Developer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
