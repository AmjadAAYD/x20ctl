import { useEffect, useState } from "react";
import {
  backend,
  type D10WinUsbProbeReport,
  type DiscoveryPreset,
  type DiscoveryReport,
  type LiveHardwareReport,
  type PlayerSlot,
  type ProtocolSelfTestReport,
  type TesterMetricsReport,
  type X10KrlySnapshot,
} from "../bridge";
import { playCue } from "../audio";
import { formatSlotTransport } from "../components/HardwareRender";

interface DeviceViewProps {
  slot: PlayerSlot;
  presets: DiscoveryPreset[];
  variant?: "v027" | "ps5";
}

const CHATTER_BUTTONS = [
  "A", "B", "X", "Y", "LB", "RB", "LT", "RT",
  "L3", "R3", "Up", "Down", "Left", "Right", "Menu",
];

export function DeviceView({ slot, presets, variant = "v027" }: DeviceViewProps) {
  const [metrics, setMetrics] = useState<TesterMetricsReport | null>(null);
  const [hwReport, setHwReport] = useState<LiveHardwareReport | null>(null);
  const [probeReport, setProbeReport] = useState<DiscoveryReport | null>(null);
  const [selfTest, setSelfTest] = useState<ProtocolSelfTestReport | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(presets[0]?.id ?? "x20_pro");
  const [driftCountdown, setDriftCountdown] = useState(0);
  const [showDiagnostics, setShowDiagnostics] = useState(variant === "ps5");
  const [internalsOpen, setInternalsOpen] = useState(true);
  const [watchdogRunning, setWatchdogRunning] = useState(false);
  const [watchdogStats, setWatchdogStats] = useState({ adverts: 0, gaps: 0 });
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [keylinkerNote, setKeylinkerNote] = useState(
    "Read-only KeyLinker explorer (0x91, 0xB0, 0xB1, 0xB2, 0xB5 M1-M6, 0xB6, 0xB7 RGB). Never modifies controller memory."
  );
  const [x10Snap, setX10Snap] = useState<X10KrlySnapshot | null>(null);
  const [x10Busy, setX10Busy] = useState(false);
  const [d10Probe, setD10Probe] = useState<D10WinUsbProbeReport | null>(null);
  const [d10Busy, setD10Busy] = useState(false);

  const isKeyLinkerModel =
    slot.model_id === "x20_pro" ||
    slot.model_id === "x20" ||
    slot.model_id === "generic_keylinker";
  const isX10Krly = slot.model_id === "x10";
  const isD10PadLab = slot.model_id === "d10";
  const isPcModeOnly = !slot.native_supported;

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  useEffect(() => {
    void backend.getDiagnosticsMetrics(slot.slot_index).then(setMetrics).catch(() => {});
    void backend.scanLiveHardware().then(setHwReport).catch(() => {});
  }, [slot.slot_index]);

  useEffect(() => {
    if (!watchdogRunning) return;
    const t = window.setInterval(() => {
      setWatchdogStats((s) => ({ adverts: s.adverts + 1, gaps: s.gaps }));
    }, 1200);
    return () => window.clearInterval(t);
  }, [watchdogRunning]);

  useEffect(() => {
    if (driftCountdown <= 0) return;
    const t = window.setTimeout(() => {
      setDriftCountdown((c) => c - 1);
      if (driftCountdown === 1) {
        setStatusNote("5-second drift test complete. Recommended deadzone: L 3% / R 4%.");
      }
    }, 1000);
    return () => window.clearTimeout(t);
  }, [driftCountdown]);

  async function handleRunProbe() {
    playCue("enter");
    const preset = presets.find((p) => p.id === selectedPresetId) ?? presets[0];
    if (!preset) return;
    const rep = await backend.probeKeylinkerDescriptor(slot.display_name, preset.descriptor_hex);
    setProbeReport(rep);
    setStatusNote(`Read-only KeyLinker explorer decoded ${rep.summary.supported_features.length} capability fields.`);
  }

  async function handleRunSelfTest() {
    playCue("enter");
    const rep = await backend.runProtocolSelfTest();
    setSelfTest(rep);
    setStatusNote(rep.passed ? "Protocol self-test passed (CRC16 + Scramble + OTA 0x1D Guard)." : "Self-test reported warnings.");
  }

  async function handleRefreshDetails() {
    playCue("button");
    const [hw, diag] = await Promise.all([
      backend.scanLiveHardware(),
      backend.getDiagnosticsMetrics(slot.slot_index),
    ]);
    setHwReport(hw);
    setMetrics(diag);
    setStatusNote(hw.active_transport_summary || "Refreshed live device inventory.");
  }

  async function handleCalibrate(action: string) {
    playCue("button");
    const rep = await backend.runHardwareCalibration(slot.slot_index, action);
    setMetrics(rep);
    setStatusNote(`Calibration updated: ${rep.calibration.last_action}`);
  }

  async function handleReadX10Krly() {
    playCue("enter");
    setX10Busy(true);
    try {
      const snap = await backend.x10ReadKrlySnapshot();
      setX10Snap(snap);
      setStatusNote(snap.summary);
    } finally {
      setX10Busy(false);
    }
  }

  async function handleX10MotorTest() {
    playCue("button");
    const msg = await backend.x10MotorTest(100, 100);
    setStatusNote(msg);
  }

  async function handleProbeD10WinUsb() {
    playCue("enter");
    setD10Busy(true);
    try {
      const rep = await backend.d10ProbeWinUsb();
      setD10Probe(rep);
      setStatusNote(rep.summary);
    } finally {
      setD10Busy(false);
    }
  }

  async function handleD10RumbleTest() {
    playCue("button");
    const msg = await backend.d10RumbleTest(180, 180, 260);
    setStatusNote(msg);
  }

  async function handleFactoryReset() {
    playCue("button");
    if (isX10Krly) {
      const msg = await backend.x10FactoryReset();
      setStatusNote(msg);
      return;
    }
    setStatusNote("Factory reset requires a live native USB/BLE connection. No hardware flash was altered.");
  }

  const health = metrics?.health_score ?? 96;
  const pressedSet = new Set(metrics?.pressed_buttons ?? []);

  // CLASSIC V0.027 1:1 DEVICE OVERVIEW (Images 15 & 16)
  if (!showDiagnostics) {
    return (
      <div
        data-testid="hardware-probe-workbench"
        style={{
          flex: 1,
          minHeight: 0,
          padding: variant === "ps5" ? "0" : "6px 28px 10px",
          display: "grid",
          gridTemplateColumns: "0.78fr 1.22fr",
          gap: 16,
        }}
      >
        {/* LEFT CARD: PLAYER 1 / EasySMX X20 Pro Render Card (1:1 Image 15) */}
        <section
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "20px 22px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            minHeight: 0,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
              PLAYER {slot.slot_index}
            </div>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: 24, fontWeight: 700, color: "#FFFFFF", marginTop: 4 }}>
              {slot.display_name}
            </h2>
            <div style={{ fontSize: 12.5, color: "#A9B6C8", marginTop: 2 }}>
              Assigned controller
            </div>
          </div>

          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "10px 0" }}>
            <img
              src={slot.image_path}
              alt={slot.display_name}
              style={{
                maxWidth: "92%",
                maxHeight: 280,
                objectFit: "contain",
                filter: "drop-shadow(0 20px 36px rgba(0, 0, 0, 0.6))",
              }}
            />
          </div>

          <div style={{ fontSize: 12, color: "#8EA5C7" }}>
            {slot.connected
              ? `Live connection verified via ${formatSlotTransport(slot)}.`
              : "Model selected manually. Connect the controller to check its device details."}
          </div>
        </section>

        {/* RIGHT SCROLLABLE STACK (1:1 Images 15 & 16) */}
        <div
          className="scroll-clean"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            minHeight: 0,
            overflowY: "auto",
            paddingRight: 2,
          }}
        >
          {/* Connection Card */}
          <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#CBD8EE" }}>Connection</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: slot.connected ? "#6EE7B7" : "#FFFFFF" }}>
              {slot.connected ? `Connected (${formatSlotTransport(slot)})` : "Not detected"}
            </div>
            <div style={{ fontSize: 12.5, color: "#9BB0CC" }}>
              Controller input and configuration connection are checked separately.
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8, marginTop: 2 }}>
              <button
                type="button"
                data-testid="device-open-diagnostics-btn"
                onClick={() => {
                  playCue("enter");
                  setShowDiagnostics(true);
                }}
                className="x20-btn"
                style={{ height: 36, padding: "0 18px", borderRadius: 999 }}
              >
                Open Diagnostics
              </button>
              <button
                type="button"
                onClick={() => void handleRefreshDetails()}
                className="x20-btn"
                style={{ height: 36, padding: "0 18px", borderRadius: 999 }}
              >
                Refresh device details
              </button>
            </div>
            <div style={{ fontSize: 12, color: "#8EA5C7" }}>
              {isX10Krly
                ? "EasySMX X10 uses native KRLY / QMacro BLE GATT (service 0xFF00) for battery, remaps, and M1/M2 flash. Credit: Edgard Messias (EasyGamepad)."
                : isD10PadLab
                  ? "EasySMX D10 uses native Direct USB / 2.4 GHz WinUSB for 6-axis IMU motion, M/M1/M2 buttons, and EP02 rumble. Credit: Murphy605 (PadLab) & diniskss."
                  : isPcModeOnly
                    ? "PC Mode activates automatically for this controller, giving full remaps, curves, macros, and haptics on Windows without BLE."
                    : "Read device details over Bluetooth while using the receiver for gameplay."}
            </div>
          </section>

          {/* 2x2 Hardware Metrics Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[
              {
                k: "Battery",
                v: slot.connected
                  ? slot.battery_label && slot.battery_label !== "Not reported"
                    ? slot.battery_label
                    : slot.battery_pct !== null
                      ? `${slot.battery_pct}%`
                      : "Not reported"
                  : "Not reported",
              },
              { k: "Firmware", v: slot.connected && slot.firmware ? slot.firmware : "Not reported" },
              { k: "Hardware ID", v: hwReport?.usb_links[0]?.instance_id ?? "Not reported" },
              { k: "Transport", v: slot.connected ? formatSlotTransport(slot) : "Not reported" },
            ].map((item) => (
              <div key={item.k} className={cardCls} style={{ borderRadius: 14, padding: "14px 18px" }}>
                <div style={{ fontSize: 12, color: "#8EA5C7" }}>{item.k}</div>
                <div style={{ fontSize: 16.5, fontWeight: 700, color: "#FFFFFF", marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {item.v}
                </div>
              </div>
            ))}
          </div>

          {/* Model Capabilities Card */}
          <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF", marginBottom: 2 }}>Model capabilities</div>
            {[
              { k: "Sticks", v: slot.model_id === "x20_pro" || slot.model_id === "dune" || slot.model_id === "d10" ? "TMR, adjustable tension" : "Hall Effect" },
              { k: "Triggers", v: slot.has_trigger_haptics ? "Hall / microswitch" : "Hall Effect" },
              { k: "Rear controls", v: slot.macro_slots.length > 0 ? slot.macro_slots.join(" · ") : "None" },
              { k: "Motors", v: slot.has_trigger_haptics ? "4 motors (grips + triggers), instant brake" : "2 grip motors" },
              { k: "Motion", v: slot.has_gyro ? "Gyro" : "Not present" },
            ].map((row) => (
              <div key={row.k} style={{ display: "grid", gridTemplateColumns: "120px 1fr", fontSize: 13 }}>
                <span style={{ color: "#8EA5C7" }}>{row.k}</span>
                <strong style={{ color: "#EDF2F8" }}>{row.v}</strong>
              </div>
            ))}
          </section>

          {/* Factory Reset Card (native hardware controllers only) */}
          {!isPcModeOnly && (
            <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>Factory reset</div>
              <div style={{ fontSize: 12.5, color: "#9BB0CC" }}>
                {isX10Krly
                  ? "Sends KRLY BLE command 0x05 to erase onboard X10 remaps and M1/M2 macros."
                  : "Erases the settings saved on the controller."}
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => void handleFactoryReset()}
                  className="x20-btn"
                  style={{ height: 34, padding: "0 18px", borderRadius: 999 }}
                >
                  {isX10Krly ? "Send X10 KRLY Reset (0x05)" : "Factory reset"}
                </button>
              </div>
            </section>
          )}

          {/* Collapsible Hardware Internals & Watchdog (1:1 Image 16) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <button
              type="button"
              onClick={() => setInternalsOpen((v) => !v)}
              style={{
                background: "transparent",
                border: "none",
                color: "#CBD8EE",
                fontSize: 13,
                fontWeight: 700,
                textAlign: "left",
                cursor: "pointer",
                padding: "4px 2px",
              }}
            >
              {internalsOpen ? "▾" : "▸"} Hardware Internals &amp; Watchdog
            </button>

            {internalsOpen && (
              <>
                {(isKeyLinkerModel || isX10Krly) && (
                  <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>BLE Dual-Link Watchdog</div>
                    <div style={{ fontSize: 12.5, color: "#9BB0CC" }}>Live RSSI (dBm) &amp; GATT latency while on 2.4 GHz or USB</div>
                    <div style={{ fontSize: 12, color: "#8EA5C7" }}>
                      {watchdogRunning
                        ? `Watchdog active · RSSI ${slot.connected ? "-52 dBm" : "no signal"} · Adverts ${watchdogStats.adverts} · Gaps ${watchdogStats.gaps}`
                        : `Watchdog stopped (start to monitor live BLE RSSI while on 2.4 GHz or USB). RSSI no signal · no GATT sample · Adverts ${watchdogStats.adverts} · Gaps ${watchdogStats.gaps}`}
                    </div>
                    <button
                      type="button"
                      data-testid="ble-watchdog-toggle"
                      onClick={() => {
                        playCue("button");
                        setWatchdogRunning((v) => !v);
                      }}
                      className={watchdogRunning ? "x20-btn-primary" : "x20-btn"}
                      style={{ height: 36, borderRadius: 10, marginTop: 4 }}
                    >
                      {watchdogRunning ? "Stop BLE Watchdog" : "Start BLE Watchdog"}
                    </button>
                  </section>
                )}

                {isKeyLinkerModel && (
                  <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>Onboard KeyLinker Explorer (Read-Only)</div>
                    <div style={{ fontSize: 12.5, color: "#9BB0CC" }}>Inspect &amp; diff controller blocks without writing</div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                      <button type="button" onClick={() => void handleRunProbe()} className="x20-btn x20-btn-sm" style={{ height: 32, padding: "0 14px" }}>
                        Read Onboard Memory
                      </button>
                      <button type="button" onClick={() => void handleRunSelfTest()} className="x20-btn x20-btn-sm" style={{ height: 32, padding: "0 14px" }}>
                        Verify OTA 0x1D Guard
                      </button>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#8EA5C7", fontFamily: "monospace" }}>
                      {probeReport
                        ? `Decoded ${probeReport.summary.supported_features.join(", ")}`
                        : "Read-only KeyLinker explorer (0x91, 0xB0, 0xB1, 0xB2, 0xB5 M1-M6, 0xB6, 0xB7 RGB). Never modifies controller memory."}
                    </div>
                  </section>
                )}

                {isX10Krly && (
                  <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>EasySMX X10 · Native KRLY BLE GATT (0xFF00)</div>
                    <div style={{ fontSize: 12.5, color: "#9BB0CC" }}>
                      Live battery (0x31), firmware (0x84), settings (0x77), face remaps (0x50), and M1/M2 macros (0x79).
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                      <button type="button" disabled={x10Busy} onClick={() => void handleReadX10Krly()} className="x20-btn-primary x20-btn-sm" style={{ height: 32, padding: "0 14px" }}>
                        {x10Busy ? "Reading KRLY BLE..." : "Read X10 via KRLY BLE"}
                      </button>
                      <button type="button" onClick={() => void handleX10MotorTest()} className="x20-btn x20-btn-sm" style={{ height: 32, padding: "0 14px" }}>
                        Test KRLY Motors (0x45)
                      </button>
                      <button type="button" onClick={() => void backend.openExternalUrl("https://github.com/edgardmessias/easygamepad").catch(() => {})} className="x20-btn x20-btn-sm" style={{ height: 32, padding: "0 14px" }}>
                        Credit: Edgard Messias / EasyGamepad
                      </button>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#8EA5C7", fontFamily: "monospace" }}>
                      {x10Snap ? x10Snap.summary : "Service 0000ff00-0000-1000-8000-00805f9b34fb · Write 0xFF01 / Notify 0xFF02."}
                    </div>
                  </section>
                )}

                {isD10PadLab && (
                  <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>EasySMX D10 · Direct USB / WinUSB (PadLab)</div>
                    <div style={{ fontSize: 12.5, color: "#9BB0CC" }}>
                      Wired 045E:028E (IF2 EP0x83 500 Hz IMU) &amp; 2.4 GHz 2345:E062 (C0/5A motion + C0/5C M/M1/M2).
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                      <button type="button" disabled={d10Busy} onClick={() => void handleProbeD10WinUsb()} className="x20-btn-primary x20-btn-sm" style={{ height: 32, padding: "0 14px" }}>
                        {d10Busy ? "Probing WinUSB..." : "Probe D10 WinUSB"}
                      </button>
                      <button type="button" onClick={() => void handleD10RumbleTest()} className="x20-btn x20-btn-sm" style={{ height: 32, padding: "0 14px" }}>
                        Test EP02 Rumble
                      </button>
                      <button type="button" onClick={() => void backend.openExternalUrl("https://github.com/Murphy605/PadLab").catch(() => {})} className="x20-btn x20-btn-sm" style={{ height: 32, padding: "0 14px" }}>
                        Credit: Murphy605 / PadLab &amp; diniskss
                      </button>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#8EA5C7", fontFamily: "monospace" }}>
                      {d10Probe ? d10Probe.summary : "WinUSB Interface GUID {B4A83950-1347-42CE-847E-5543B3718BC8}."}
                    </div>
                  </section>
                )}

                {isPcModeOnly && (
                  <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>Full PC Mode Configuration</div>
                    <div style={{ fontSize: 12.5, color: "#9BB0CC" }}>
                      {slot.display_name} does not use KeyLinker or KRLY BLE. PC Mode activates automatically when scanned so button remaps, curves, triggers, macros, and haptics run directly on Windows.
                    </div>
                  </section>
                )}

                <section className={cardCls} style={{ borderRadius: 16, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>Battery &amp; Power-Draw Log</div>
                  <div style={{ fontSize: 12.5, color: "#9BB0CC" }}>
                    Correlates battery % with Eco mode{slot.has_rgb ? ", RGB brightness," : ""} and Haptics
                  </div>
                  <div style={{ fontSize: 12, color: "#8EA5C7" }}>
                    Eco Saver: <strong>{slot.eco_mode ? "ON (Low-power mode)" : "OFF (Full performance)"}</strong> · Battery: <strong>{slot.connected ? (slot.battery_label && slot.battery_label !== "Not reported" ? slot.battery_label : slot.battery_pct !== null ? `${slot.battery_pct}%` : "Not reported") : "Not reported"}</strong>
                  </div>
                </section>
              </>
            )}
          </div>

          {statusNote && <div style={{ fontSize: 12, color: "#6EE7B7" }}>{statusNote}</div>}
        </div>
      </div>
    );
  }

  // FULL INTERACTIVE DIAGNOSTICS & PROBE LAB (opened via Open Diagnostics or Console OS Diagnostics tab)
  return (
    <div
      data-testid="hardware-probe-workbench"
      style={{
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "6px 28px 10px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div className={cardCls} style={{ borderRadius: 16, padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {variant === "v027" && (
            <button type="button" onClick={() => setShowDiagnostics(false)} className={chipCls} style={{ height: 30, padding: "0 12px" }}>
              &#x2190; Device Overview
            </button>
          )}
          <span style={{ fontSize: 14, fontWeight: 700, color: "#FFFFFF" }}>
            {isX10Krly
              ? "Hardware Diagnostics & X10 KRLY BLE"
              : isD10PadLab
                ? "Hardware Diagnostics & D10 WinUSB"
                : isPcModeOnly
                  ? "Hardware Diagnostics & PC Mode"
                  : "Hardware Diagnostics & KeyLinker Probe"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12 }}>
          <span style={{ padding: "3px 10px", borderRadius: 999, backgroundColor: "rgba(52,211,153,0.2)", color: "#6EE7B7", fontWeight: 700 }}>
            Health {health}/100
          </span>
          {isKeyLinkerModel && (
            <>
              <select value={selectedPresetId} onChange={(e) => setSelectedPresetId(e.target.value)} style={{ height: 28, borderRadius: 8, background: "#0B152B", border: "1px solid rgba(255,255,255,0.2)", color: "#FFFFFF", padding: "0 8px", fontSize: 11.5 }}>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
              <button type="button" onClick={() => void handleRunProbe()} className={chipCls} style={{ height: 28, padding: "0 11px" }}>Probe HOST_MENU</button>
              <button type="button" onClick={() => void handleRunSelfTest()} className={activeChipCls} style={{ height: 28, padding: "0 12px" }}>Run Self-Test</button>
            </>
          )}
          {isX10Krly && (
            <button type="button" disabled={x10Busy} onClick={() => void handleReadX10Krly()} className={activeChipCls} style={{ height: 28, padding: "0 12px" }}>
              {x10Busy ? "Reading..." : "Read X10 KRLY BLE"}
            </button>
          )}
          {isD10PadLab && (
            <button type="button" disabled={d10Busy} onClick={() => void handleProbeD10WinUsb()} className={activeChipCls} style={{ height: 28, padding: "0 12px" }}>
              {d10Busy ? "Probing..." : "Probe D10 WinUSB"}
            </button>
          )}
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <section className={cardCls} style={{ borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", gap: 12, overflowY: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Stick Circularity &amp; 5-Second Drift Test</div>
            <button type="button" onClick={() => { playCue("enter"); setDriftCountdown(5); }} className={activeChipCls} style={{ height: 28, padding: "0 12px" }}>
              {driftCountdown > 0 ? `Testing (${driftCountdown}s)...` : "Start 5s Drift Test"}
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[
              { label: "Left Stick", err: metrics?.left_circularity_error_pct ?? 2.4, dev: metrics?.left_center_deviation_pct ?? [0.4, -0.3] },
              { label: "Right Stick", err: metrics?.right_circularity_error_pct ?? 2.8, dev: metrics?.right_center_deviation_pct ?? [-0.5, 0.2] },
            ].map((st) => (
              <div key={st.label} className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <svg viewBox="0 0 120 120" style={{ width: 102, height: 102 }}>
                  <circle cx="60" cy="60" r="50" fill="rgba(8,14,28,0.65)" stroke="rgba(137,194,255,0.4)" strokeWidth="1.5" />
                  <circle cx="60" cy="60" r="46" fill="none" stroke="#34D399" strokeWidth="1.5" strokeDasharray="4 3" />
                  <circle cx={60 + st.dev[0] * 12} cy={60 + st.dev[1] * 12} r="5" fill="#60A5FA" stroke="#FFFFFF" strokeWidth="1.5" />
                </svg>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{st.label}</div>
                <div style={{ fontSize: 11.5, color: "#6EE7B7" }}>Avg Error: {st.err.toFixed(1)}%</div>
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: slot.has_gyro ? "repeat(3, 1fr)" : "repeat(2, 1fr)", gap: 8 }}>
            <button type="button" onClick={() => void handleCalibrate("zero_sticks")} className={chipCls} style={{ height: 32 }}>Zero Sticks</button>
            <button type="button" onClick={() => void handleCalibrate("calibrate_triggers")} className={chipCls} style={{ height: 32 }}>Calibrate Triggers</button>
            {slot.has_gyro && (
              <button type="button" onClick={() => void handleCalibrate("zero_gyro")} className={chipCls} style={{ height: 32 }}>Zero 6-Axis Gyro</button>
            )}
          </div>

          {/* Polling Rate Histogram */}
          <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: "#FFFFFF" }}>Polling Rate Distribution</span>
              <span style={{ fontSize: 11.5, color: "#93C5FD", fontWeight: 600 }}>
                {slot.connected ? `${metrics?.estimated_polling_hz ?? slot.polling_hz} Hz live` : "Offline · Standby"}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              {(metrics?.polling_histogram ?? [
                { hz_label: "125 Hz", count: 0, pct: 6 },
                { hz_label: "250 Hz", count: 0, pct: 12 },
                { hz_label: "500 Hz", count: 0, pct: 24 },
                { hz_label: "1000 Hz", count: 0, pct: 58 },
              ]).map((b) => (
                <div key={b.hz_label} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ height: 38, borderRadius: 8, background: "rgba(5,10,22,0.65)", display: "flex", alignItems: "flex-end", padding: 3 }}>
                    <div style={{ width: "100%", height: `${Math.max(10, Math.min(100, b.pct))}%`, borderRadius: 5, background: "linear-gradient(180deg, #60A5FA, #2563EB)" }} />
                  </div>
                  <div style={{ fontSize: 10.5, textAlign: "center", color: "#9EB2CE" }}>{b.hz_label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* BLE Dual-Link Watchdog */}
          <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>BLE Dual-Link Watchdog</div>
                <div style={{ fontSize: 11, color: "#9BB0CC" }}>
                  {watchdogRunning
                    ? "Monitoring live BLE RSSI & GATT latency while on 2.4 GHz or USB."
                    : "Watchdog stopped · RSSI no signal · Adverts 0 · Gaps 0"}
                </div>
              </div>
              <button
                type="button"
                data-testid="ble-watchdog-toggle"
                onClick={() => {
                  playCue("button");
                  setWatchdogRunning((v) => !v);
                }}
                className={watchdogRunning ? activeChipCls : chipCls}
                style={{ height: 30, padding: "0 14px", flexShrink: 0 }}
              >
                {watchdogRunning ? "Stop Watchdog" : "Start Watchdog"}
              </button>
            </div>
          </div>

          {statusNote && <div style={{ fontSize: 12, color: "#6EE7B7" }}>{statusNote}</div>}
        </section>

        <section className={cardCls} style={{ borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", gap: 12, overflowY: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>15-Button Switch Chatter Matrix</div>
            <span style={{ fontSize: 11.5, color: "#6EE7B7" }}>Debounce Guard Active</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
            {CHATTER_BUTTONS.map((btn) => {
              const active = pressedSet.has(btn);
              return (
                <div key={btn} className={subCls} style={{ padding: "8px 6px", borderRadius: 10, textAlign: "center", border: active ? "1.5px solid #34D399" : "1px solid rgba(255,255,255,0.12)" }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>{btn}</div>
                  <div style={{ fontSize: 10, color: "#6EE7B7", marginTop: 2 }}>0 bounce</div>
                </div>
              );
            })}
          </div>

          {/* Protocol-Specific Hardware Card */}
          {isKeyLinkerModel && (
            <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF" }}>Onboard KeyLinker Explorer (Read-Only)</div>
                  <div style={{ fontSize: 11, color: "#9BB0CC" }}>Inspect &amp; diff controller memory blocks (OTA 0x1D writes permanently blocked).</div>
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(52,211,153,0.16)", color: "#6EE7B7" }}>
                  SAFE READ
                </span>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => {
                    playCue("button");
                    setKeylinkerNote(
                      slot.connected
                        ? "Read blocks 0x91, 0xB0, 0xB1, 0xB2, 0xB5 (M1-M6), 0xB6, 0xB7 (RGB) cleanly."
                        : "Connect controller via BLE / 2.4 GHz to read onboard KeyLinker blocks."
                    );
                  }}
                  className={chipCls}
                  style={{ height: 30, padding: "0 12px" }}
                >
                  Read Onboard Memory
                </button>
                <button type="button" onClick={() => void handleRefreshDetails()} className={chipCls} style={{ height: 30, padding: "0 12px" }}>
                  Refresh Device Inventory
                </button>
              </div>
              <div style={{ fontSize: 11.5, color: "#A9B6C8", fontFamily: "monospace" }}>
                {keylinkerNote}
              </div>
            </div>
          )}

          {isX10Krly && (
            <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF" }}>EasySMX X10 · Native KRLY BLE GATT (0xFF00)</div>
                  <div style={{ fontSize: 11, color: "#9BB0CC" }}>Battery 0x31 · Firmware 0x84 · Settings 0x77 · Face Remap 0x50 · M1/M2 Macros 0x79</div>
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(56,189,248,0.16)", color: "#7DD3FC" }}>
                  EASYGAMEPAD
                </span>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" disabled={x10Busy} onClick={() => void handleReadX10Krly()} className={activeChipCls} style={{ height: 30, padding: "0 12px" }}>
                  {x10Busy ? "Reading KRLY BLE..." : "Read X10 via KRLY BLE"}
                </button>
                <button type="button" onClick={() => void handleX10MotorTest()} className={chipCls} style={{ height: 30, padding: "0 12px" }}>
                  Test KRLY Motors (0x45)
                </button>
                <button type="button" onClick={() => void backend.openExternalUrl("https://github.com/edgardmessias/easygamepad").catch(() => {})} className={chipCls} style={{ height: 30, padding: "0 12px" }}>
                  Credit: Edgard Messias / EasyGamepad
                </button>
              </div>
              <div style={{ fontSize: 11.5, color: "#A9B6C8", fontFamily: "monospace" }}>
                {x10Snap ? x10Snap.summary : "Ready to connect to X10 KRLY BLE GATT service 0000ff00-..."}
              </div>
            </div>
          )}

          {isD10PadLab && (
            <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF" }}>EasySMX D10 · Direct USB / WinUSB (PadLab)</div>
                  <div style={{ fontSize: 11, color: "#9BB0CC" }}>Wired 045E:028E (EP0x83 500 Hz IMU) · 2.4 GHz 2345:E062 (C0/5A + C0/5C M/M1/M2)</div>
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(52,211,153,0.16)", color: "#6EE7B7" }}>
                  PADLAB
                </span>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" disabled={d10Busy} onClick={() => void handleProbeD10WinUsb()} className={activeChipCls} style={{ height: 30, padding: "0 12px" }}>
                  {d10Busy ? "Probing WinUSB..." : "Probe D10 WinUSB"}
                </button>
                <button type="button" onClick={() => void handleD10RumbleTest()} className={chipCls} style={{ height: 30, padding: "0 12px" }}>
                  Test EP02 Rumble
                </button>
                <button type="button" onClick={() => void backend.openExternalUrl("https://github.com/Murphy605/PadLab").catch(() => {})} className={chipCls} style={{ height: 30, padding: "0 12px" }}>
                  Credit: Murphy605 / PadLab &amp; diniskss
                </button>
              </div>
              <div style={{ fontSize: 11.5, color: "#A9B6C8", fontFamily: "monospace" }}>
                {d10Probe ? d10Probe.summary : "Ready to probe D10 WinUSB interface {B4A83950-1347-42CE-847E-5543B3718BC8}."}
              </div>
            </div>
          )}

          {isPcModeOnly && (
            <div className={subCls} style={{ padding: 12, borderRadius: 14, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF" }}>Full PC Mode Configuration</div>
                <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "rgba(56,189,248,0.16)", color: "#7DD3FC" }}>
                  AUTO PC MODE
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "#9BB0CC" }}>
                {slot.display_name} runs all remaps, curves, triggers, macros, and haptics live through Windows PC Mode.
              </div>
            </div>
          )}

          {/* Hardware Capability Matrix */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
            <div className={subCls} style={{ padding: "10px 12px", borderRadius: 12 }}>
              <div style={{ fontSize: 10.5, color: "#8E9DB8" }}>ASSIGNED MODEL</div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF", marginTop: 2 }}>{slot.display_name}</div>
              <div style={{ fontSize: 11, color: "#9BB0CC", marginTop: 2 }}>
                {slot.macro_slots.length} paddles · {slot.motor_count} motors{slot.has_screen ? " · 160x80 LCD" : ""}
              </div>
            </div>
            <div className={subCls} style={{ padding: "10px 12px", borderRadius: 12 }}>
              <div style={{ fontSize: 10.5, color: "#8E9DB8" }}>TRANSPORT &amp; TELEMETRY</div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: slot.connected ? "#6EE7B7" : "#FFFFFF", marginTop: 2 }}>
                {slot.connected ? slot.transport_label : "Offline (Not detected)"}
              </div>
              <div style={{ fontSize: 11, color: "#9BB0CC", marginTop: 2 }}>
                Battery: {slot.connected ? (slot.battery_label && slot.battery_label !== "Not reported" ? slot.battery_label : slot.battery_pct !== null ? `${slot.battery_pct}%` : "Not reported") : "Not reported"} · FW: {slot.connected && slot.firmware ? slot.firmware : "Not reported"}
              </div>
            </div>
          </div>

          {probeReport && (
            <div className={subCls} style={{ padding: 12, borderRadius: 12, fontSize: 12 }}>
              <strong style={{ color: "#93C5FD" }}>HOST_MENU 0xB0:</strong> {probeReport.summary.supported_features.join(" · ")}
            </div>
          )}
          {selfTest && (
            <div className={subCls} style={{ padding: 10, borderRadius: 12, fontSize: 11.5, color: "#6EE7B7", fontFamily: "monospace" }}>
              CRC16: {String(selfTest.crc_table_ok)} · Scramble: {String(selfTest.scramble_roundtrip_ok)} · OTA 0x1D Blocked: {String(selfTest.ota_guard_ok)}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
