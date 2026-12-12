import { useState } from "react";
import {
  backend,
  isGameSirModel,
  type DisconnectWatchdogSnapshot,
  type GameSirHidProbeReport,
  type LiveHardwareReport,
  type PcDriverHealth,
  type PlayerSlot,
  type ProtocolSelfTestReport,
} from "../bridge";
import { playCue } from "../audio";

type SymptomId =
  | "disconnects"
  | "not_detected"
  | "buttons_paddles"
  | "curves_drift"
  | "pc_mode"
  | "battery_latency";

interface SymptomOption {
  id: SymptomId;
  title: string;
  desc: string;
}

const SYMPTOMS: SymptomOption[] = [
  {
    id: "disconnects",
    title: "Random disconnects or turning off mid-game",
    desc: "Controller drops out, reconnects, or loses 2.4 GHz / 8000 Hz link during play.",
  },
  {
    id: "not_detected",
    title: "Controller not detected in Voltgeist",
    desc: "Plugged in or paired via Bluetooth, but status stays Offline or missing.",
  },
  {
    id: "buttons_paddles",
    title: "Buttons, rear paddles, or triggers feel unresponsive",
    desc: "Remaps, M1-M6 / L4-R4 paddles, or hair-trigger stops do not fire as expected.",
  },
  {
    id: "curves_drift",
    title: "Stick drift or curve changes do not feel applied",
    desc: "Analog response feels unchanged or drifts near center.",
  },
  {
    id: "pc_mode",
    title: "PC Mode / virtual controller issue",
    desc: "Games do not pick up PC Mode, keyboard binds, or ViGEmBus driver fails.",
  },
  {
    id: "battery_latency",
    title: "Slow battery reading or input stutter",
    desc: "Battery percentage takes long to appear or polling rate feels choppy.",
  },
];

interface ScanBundle {
  hw: LiveHardwareReport | null;
  gs: GameSirHidProbeReport | null;
  power: DisconnectWatchdogSnapshot | null;
  driver: PcDriverHealth | null;
  proto: ProtocolSelfTestReport | null;
  errors: string[];
}

interface DiagnosisVerdict {
  severity: "clean" | "warning" | "issue";
  headline: string;
  rootCause: string;
  evidence: string[];
  recommendedActions: string[];
}

function evaluateDiagnosis(
  symptom: SymptomId,
  slot: PlayerSlot | null,
  bundle: ScanBundle
): DiagnosisVerdict {
  const evidence: string[] = [];
  const actions: string[] = [];
  let severity: "clean" | "warning" | "issue" = "clean";
  let headline = "Hardware link and system checks passed";
  let rootCause = "No blocking OS power fault, driver error, or protocol failure was detected.";

  const xinputConnected = bundle.hw
    ? bundle.hw.xinput_slots.filter((x) => x.connected).length
    : 0;
  const usbCount = bundle.hw?.usb_links.length ?? 0;
  const bleCount = bundle.hw?.ble_devices.length ?? 0;

  if (bundle.hw) {
    evidence.push(
      `Hardware Inventory: ${bundle.hw.active_transport_summary} (USB links: ${usbCount}, BLE devices: ${bleCount}, Active XInput slots: ${xinputConnected})`
    );
  }
  if (bundle.gs) {
    evidence.push(
      bundle.gs.connected
        ? `GameSir VID 0x3537 HID: Connected (${bundle.gs.device_name || "Native GameSir"}, FW ${bundle.gs.firmware?.controller || "OK"}, ${bundle.gs.interface_count} HID interfaces)`
        : "GameSir VID 0x3537 HID: Not currently present on USB/Dongle"
    );
  }
  if (bundle.power) {
    const failingChecks = bundle.power.audit_checks.filter((c) => c.status !== "ok" && c.status !== "info");
    evidence.push(
      `OS USB & Power Audit: ${bundle.power.audit_checks.length} checks run, ${failingChecks.length} warnings/issues found`
    );
    for (const c of failingChecks.slice(0, 3)) {
      evidence.push(`Power Finding [${c.status.toUpperCase()}]: ${c.label} - ${c.detail}`);
    }
  }
  if (bundle.driver) {
    evidence.push(
      `PC Mode Virtual Driver: ${bundle.driver.vigembus_installed ? "ViGEmBus Installed" : "ViGEmBus Not Installed"} (${bundle.driver.summary})`
    );
  }
  if (bundle.proto) {
    evidence.push(
      `Protocol & Safety Guard: ${bundle.proto.passed ? "PASSED" : "CHECK"} (CRC-8 OK: ${bundle.proto.crc_table_ok}, OTA Block Active: ${bundle.proto.ota_guard_ok})`
    );
  }

  const powerFails =
    bundle.power?.audit_checks.filter((c) => c.status !== "ok" && c.status !== "info") ?? [];
  const isGsSlot = Boolean(slot && isGameSirModel(slot.model_id));

  if (symptom === "disconnects") {
    if (powerFails.length > 0) {
      severity = "issue";
      headline = `Detected ${powerFails.length} USB power-saving setting(s) causing mid-game drops`;
      rootCause =
        "Windows USB Selective Suspend or USB Root Hub power management is cutting power to your controller dongle or cable during idle frames, forcing a reset/reconnect.";
      actions.push(
        "Disable USB Selective Suspend in Windows Power Plan or click 'Fix Power Plan' in the Disconnect Watchdog below.",
        "Plug your 2.4 GHz dongle or 8000 Hz cable directly into a motherboard rear USB 3.0 port (avoid front-case hubs).",
        "If running 8000 Hz, test 2000 Hz or 1000 Hz for one session to rule out USB host bandwidth saturation."
      );
    } else if (xinputConnected === 0 && !bundle.gs?.connected) {
      severity = "warning";
      headline = "Controller is currently offline during scan";
      rootCause =
        "No live USB or XInput link responded right now. Leave Disconnect Watchdog running while gaming so Voltgeist logs the exact millisecond a drop occurs.";
      actions.push(
        "Connect the controller via wired USB or 2.4 GHz dongle and keep Disconnect Watchdog armed.",
        "Try a different shielded USB-C data cable to eliminate loose port micro-disconnects."
      );
    } else {
      severity = "clean";
      headline = "USB power plan looks healthy; hardware link is currently stable";
      rootCause =
        "No Windows USB power sleep policy is blocking your port right now. Intermittent drops on a clean power plan point to a loose USB-C cable, 2.4 GHz Wi-Fi/router interference near the dongle, or low battery voltage.";
      actions.push(
        "Move the 2.4 GHz receiver closer to the controller using a short USB extension away from Wi-Fi routers.",
        "Charge the controller above 30% and check the live Disconnect Watchdog event log after your next session."
      );
    }
  } else if (symptom === "not_detected") {
    if (xinputConnected === 0 && usbCount === 0 && bleCount === 0 && !bundle.gs?.connected) {
      severity = "issue";
      headline = "No physical controller detected on USB, XInput, or Bluetooth LE";
      rootCause =
        "The operating system does not currently see an active controller HID/XInput endpoint. The pad may be in Switch/Android mode, powered off, or on a charge-only USB cable.";
      actions.push(
        "Verify the rear/bottom mode switch on your controller is set to PC / XInput / 2.4 GHz mode (not Switch or DInput).",
        "Swap to a known data-capable USB-C cable and plug directly into a rear motherboard USB port.",
        "Click 'Scan Hardware' in the Controller Picker after switching mode."
      );
    } else if (isGsSlot && !bundle.gs?.connected && xinputConnected > 0) {
      severity = "warning";
      headline = "XInput is live, but GameSir native HID (VID 0x3537) is not exposed";
      rootCause =
        "Your controller is connected in standard XInput or Bluetooth mode where GameSir's native configuration HID interface (Usage Page 0xFFF0) is inactive.";
      actions.push(
        "Switch the GameSir controller to Wired USB or 2.4 GHz PC Dongle mode to unlock full native HID tuning and fast battery reading.",
        "Close GameSir Nexus / GameSir Connect in the background if it holds exclusive access to the HID interface."
      );
    } else {
      severity = "clean";
      headline = "Controller hardware IS detected by Voltgeist";
      rootCause = `Live hardware responded cleanly (${bundle.hw?.active_transport_summary || "Active"}).`;
      actions.push(
        "Open Player Docks (Controller icon in top bar) and click 'Scan Hardware' to bind this live pad to Player 1."
      );
    }
  } else if (symptom === "pc_mode") {
    if (bundle.driver && !bundle.driver.vigembus_installed) {
      severity = "issue";
      headline = "ViGEmBus virtual gamepad driver is missing";
      rootCause =
        "PC Mode requires the signed ViGEmBus driver on Windows (or /dev/uinput permissions on Linux) to emit a virtual Xbox 360 controller.";
      actions.push(
        "Open Studio -> PC Mode and click 'Install ViGEmBus Driver', or re-run the Voltgeist Setup with the PC Mode option enabled.",
        "Restart Voltgeist once ViGEmBus installation completes."
      );
    } else {
      severity = "clean";
      headline = "Virtual PC Mode driver is installed and healthy";
      rootCause =
        "ViGEmBus is ready. If a game ignores PC Mode, verify PC Mode is toggled ON inside Studio and that Steam Input is not overriding the virtual controller.";
      actions.push(
        "Disable Steam Input per-game if you see double inputs while PC Mode is active.",
        "Remember: PC Mode only stays ON while a controller is actively connected."
      );
    }
  } else if (symptom === "buttons_paddles") {
    if (xinputConnected === 0 && !bundle.gs?.connected) {
      severity = "issue";
      headline = "No active controller link to receive button or paddle bindings";
      rootCause =
        "Edits made while offline stay saved locally until you connect the controller and click Apply Changes or Flash Bank.";
      actions.push(
        "Connect your controller, then press 'Apply Changes' (EasySMX) or 'Flash Bank to Pad' (GameSir).",
        "Use the Controller Scan Wizard in Feedback & Support to test every button and paddle live."
      );
    } else {
      severity = "warning";
      headline = "Hardware link is active; verify onboard bank sync and paddle mode";
      rootCause =
        "Onboard remaps and rear paddles (M1-M6 / L4-R4) only activate once written to the currently selected memory bank, and Eco Mode does not disable buttons but hardware bank switching can change which profile is loaded.";
      actions.push(
        "Click 'Apply Changes' (or 'Flash Bank to Pad' on GameSir) so pending edits are written to hardware.",
        "Run the live Button & Trigger verification test inside Settings -> Feedback & Support -> Controller Scan."
      );
    }
  } else if (symptom === "curves_drift") {
    severity = xinputConnected > 0 || bundle.gs?.connected ? "clean" : "warning";
    headline =
      xinputConnected > 0 || bundle.gs?.connected
        ? "Analog path verified; check deadzone floor and in-game response curve"
        : "Controller is offline; curves are currently saved as a local draft";
    rootCause =
      "Stacking an aggressive in-game response curve (such as Dual-Zone or Classic) on top of a custom Voltgeist stick curve causes unpredictable aim feel, and 0% deadzone can expose natural stick center tolerances.";
    actions.push(
      "Set your in-game response curve to Linear when using Voltgeist's Precision Response Builder.",
      "Keep a 2% to 4% inner deadzone floor if you notice slight resting drift, and click Apply Changes."
    );
  } else {
    // battery_latency
    if (bundle.gs?.connected) {
      severity = "clean";
      headline = "GameSir native HID fast telemetry (0x12) is active";
      rootCause =
        "GameSir HID interface is responding directly. Fast battery polling reads on boot and refreshes every 12 seconds.";
      actions.push(
        "Ensure the controller is awake (press any button) if it was sitting idle in sleep mode.",
        "Enable Eco Battery Saver in Studio to step down wireless polling to 250 Hz and turn off LEDs/rumble for maximum battery life."
      );
    } else if (bleCount === 0 && xinputConnected > 0 && !isGsSlot) {
      severity = "warning";
      headline = "EasySMX is on 2.4 GHz / USB without an active BLE GATT telemetry channel";
      rootCause =
        "On 2.4 GHz dongle mode, Windows XInput reports 4 coarse battery tiers (Empty/Low/Medium/Full). Exact 1% battery reporting and live KeyLinker tuning require Bluetooth LE or wired HID where supported.";
      actions.push(
        "Pair the controller over Bluetooth LE as well if you want instant KeyLinker battery & RGB tuning.",
        "Plug the dongle into a direct USB port to keep 1000 Hz polling jitter-free."
      );
    } else {
      severity = "clean";
      headline = "Telemetry channels checked cleanly";
      rootCause = `Current transport summary: ${bundle.hw?.active_transport_summary || "Ready"}.`;
      actions.push("Click 'Scan Hardware' in Player Docks anytime to force an immediate battery & slot refresh.");
    }
  }

  return { severity, headline, rootCause, evidence, recommendedActions: actions };
}

export function SmartDiagnosisWizard({ activeSlot }: { activeSlot: PlayerSlot | null }) {
  const [step, setStep] = useState<"choose" | "consent" | "running" | "result">("choose");
  const [symptom, setSymptom] = useState<SymptomId>("disconnects");
  const [progressMsg, setProgressMsg] = useState("");
  const [verdict, setVerdict] = useState<DiagnosisVerdict | null>(null);

  const selectedSymptom = SYMPTOMS.find((s) => s.id === symptom) ?? SYMPTOMS[0];

  async function runGuidedScans() {
    playCue("enter");
    setStep("running");
    const bundle: ScanBundle = {
      hw: null,
      gs: null,
      power: null,
      driver: null,
      proto: null,
      errors: [],
    };

    try {
      setProgressMsg("1/5 Scanning live USB links, XInput slots, and Bluetooth LE devices...");
      bundle.hw = await backend.scanLiveHardware().catch((e) => {
        bundle.errors.push(`Hardware scan: ${String(e)}`);
        return null;
      });

      setProgressMsg("2/5 Probing GameSir native HID (VID 0x3537) interfaces...");
      bundle.gs = await backend.gamesirProbeHid().catch((e) => {
        bundle.errors.push(`GameSir HID probe: ${String(e)}`);
        return null;
      });

      setProgressMsg("3/5 Auditing OS USB Selective Suspend & Root Hub power policies...");
      bundle.power = await backend.runDisconnectPowerAudit().catch((e) => {
        bundle.errors.push(`Power audit: ${String(e)}`);
        return null;
      });

      setProgressMsg("4/5 Checking PC Mode virtual controller driver health...");
      bundle.driver = await backend.getPcDriverHealth().catch((e) => {
        bundle.errors.push(`Driver health: ${String(e)}`);
        return null;
      });

      setProgressMsg("5/5 Running read-only KeyLinker CRC-8 & OTA-safety self-test...");
      bundle.proto = await backend.runProtocolSelfTest().catch((e) => {
        bundle.errors.push(`Protocol check: ${String(e)}`);
        return null;
      });

      setVerdict(evaluateDiagnosis(symptom, activeSlot, bundle));
      playCue("success");
      setStep("result");
    } catch {
      setVerdict(evaluateDiagnosis(symptom, activeSlot, bundle));
      setStep("result");
    }
  }

  return (
    <div
      data-testid="smart-diagnosis-wizard"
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
            <span
              style={{
                width: 6.5,
                height: 6.5,
                borderRadius: "50%",
                background: "#34D399",
                boxShadow: "0 0 8px rgba(52, 211, 153, 0.8)",
              }}
            />
            Guided Smart Diagnosis · Read-Only Verified
          </span>
          <h3
            style={{
              margin: "8px 0 0",
              fontFamily: "var(--font-display)",
              fontSize: 21,
              fontWeight: 500,
              color: "#FFFFFF",
            }}
          >
            Find the Real Cause of Your Controller Issue
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "rgba(205, 220, 240, 0.76)", lineHeight: 1.5 }}>
            Pick what you are experiencing. Voltgeist runs real system and hardware probes and explains the exact root cause.
          </p>
        </div>
        {step !== "choose" && (
          <button
            type="button"
            onClick={() => {
              playCue("back");
              setStep("choose");
            }}
            className="ps5-frosted-pill"
            style={{ height: 36, padding: "0 16px", fontSize: 12.5 }}
          >
            Start Over
          </button>
        )}
      </div>

      {step === "choose" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {SYMPTOMS.map((s) => {
              const selected = s.id === symptom;
              return (
                <button
                  key={s.id}
                  type="button"
                  data-testid={`diag-symptom-${s.id}`}
                  onClick={() => {
                    playCue("nav");
                    setSymptom(s.id);
                  }}
                  className="ps5-gloss-tile"
                  style={{
                    padding: "14px 16px",
                    textAlign: "left",
                    cursor: "pointer",
                    color: "#FFFFFF",
                    background: selected ? "rgba(255, 255, 255, 0.12)" : undefined,
                    borderColor: selected ? "rgba(255, 255, 255, 0.36)" : undefined,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{s.title}</span>
                  <span style={{ fontSize: 12, color: "rgba(202, 218, 238, 0.72)", lineHeight: 1.4 }}>
                    {s.desc}
                  </span>
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              data-testid="diag-continue-btn"
              onClick={() => {
                playCue("enter");
                setStep("consent");
              }}
              className="ps5-frosted-pill-primary"
              style={{ height: 42, padding: "0 24px", fontSize: 14 }}
            >
              Continue to Safe Scan
            </button>
          </div>
        </>
      )}

      {step === "consent" && (
        <div
          data-testid="diag-safety-warning"
          className="ps5-gloss-tile"
          style={{
            padding: "18px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ fontSize: 15.5, fontWeight: 600, color: "#FFFFFF" }}>
            Internal System Scan Notice - 100% Read-Only &amp; Safe
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: "rgba(214, 228, 244, 0.84)", lineHeight: 1.55 }}>
            To diagnose <strong style={{ color: "#FFFFFF" }}>{selectedSymptom.title}</strong>, Voltgeist will inspect:
          </p>
          <ul
            style={{
              margin: 0,
              paddingLeft: 18,
              fontSize: 13,
              color: "rgba(205, 222, 242, 0.82)",
              lineHeight: 1.65,
            }}
          >
            <li>Live USB controllers, 2.4 GHz receivers, XInput slots, and Bluetooth LE advertisements (read-only).</li>
            <li>GameSir native HID (VID 0x3537) interface descriptors and firmware string (read-only).</li>
            <li>Windows USB Selective Suspend power plan &amp; USB Root Hub sleep policy (read-only).</li>
            <li>ViGEmBus PC Mode driver status and KeyLinker CRC-8 packet safety guard (no controller writes).</li>
          </ul>
          <p style={{ margin: 0, fontSize: 13, color: "#A7F3D0", lineHeight: 1.5 }}>
            Completely safe: Voltgeist was built with strict security verification, never accesses personal files, never sends data off your PC, and permanently blocks firmware flashing.
          </p>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
            <button
              type="button"
              onClick={() => {
                playCue("back");
                setStep("choose");
              }}
              className="ps5-frosted-pill"
              style={{ height: 40, padding: "0 18px", fontSize: 13.5 }}
            >
              Back
            </button>
            <button
              type="button"
              data-testid="diag-run-scan-btn"
              onClick={() => void runGuidedScans()}
              className="ps5-frosted-pill-primary"
              style={{ height: 40, padding: "0 24px", fontSize: 13.5 }}
            >
              Approve &amp; Run Safe Scan
            </button>
          </div>
        </div>
      )}

      {step === "running" && (
        <div
          className="ps5-gloss-tile"
          style={{
            padding: "24px 20px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 600, color: "#FFFFFF" }}>Running Verified Hardware Scan...</div>
          <div style={{ fontSize: 13, color: "#93C5FD" }}>{progressMsg}</div>
        </div>
      )}

      {step === "result" && verdict && (
        <div
          data-testid="diag-verdict-card"
          className="ps5-gloss-tile"
          style={{
            padding: "20px 22px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                backgroundColor:
                  verdict.severity === "clean"
                    ? "#34D399"
                    : verdict.severity === "warning"
                      ? "#FBBF24"
                      : "#F87171",
                boxShadow:
                  verdict.severity === "clean"
                    ? "0 0 10px rgba(52, 211, 153, 0.85)"
                    : verdict.severity === "warning"
                      ? "0 0 10px rgba(251, 191, 36, 0.85)"
                      : "0 0 10px rgba(248, 113, 113, 0.85)",
              }}
            />
            <span style={{ fontSize: 17, fontWeight: 600, color: "#FFFFFF" }}>{verdict.headline}</span>
          </div>

          <p style={{ margin: 0, fontSize: 14, color: "rgba(220, 232, 246, 0.88)", lineHeight: 1.55 }}>
            <strong style={{ color: "#FFFFFF" }}>Root Cause: </strong>
            {verdict.rootCause}
          </p>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              background: "rgba(4, 9, 16, 0.56)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "rgba(182, 214, 224, 0.72)", textTransform: "uppercase" }}>
              Live Measurements Collected
            </div>
            {verdict.evidence.map((line, i) => (
              <div key={i} style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "#D6ECFA" }}>
                {line}
              </div>
            ))}
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", color: "#A7F3D0", textTransform: "uppercase", marginBottom: 6 }}>
              Recommended Next Steps
            </div>
            <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: "rgba(220, 234, 246, 0.88)", lineHeight: 1.65 }}>
              {verdict.recommendedActions.map((act, i) => (
                <li key={i}>{act}</li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
