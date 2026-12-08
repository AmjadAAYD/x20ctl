import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  backend,
  type ConnectionMode,
  type ControllerCatalogEntry,
  type ControllerModelId,
  type LiveHardwareReport,
} from "../bridge";
import { playCue } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";

const GAMEPAD_GLYPH_PATH =
  "M193.9,1.0 L184.1,4.6 L172.8,9.5 L159.4,11.3 L146.3,11.2 L133.6,11.1 L121.4,11.3 L110.2,12.8 L99.9,16.4 L90.4,22.4 L81.6,30.3 L73.5,39.2 L66.5,48.8 L60.3,58.9 L54.7,69.3 L49.3,79.9 L44.2,90.4 L39.2,101.1 L34.3,111.8 L29.5,122.6 L24.9,133.5 L20.7,144.6 L16.8,156.1 L13.4,167.4 L10.4,178.9 L7.5,190.4 L5.0,201.9 L2.9,213.9 L1.0,226.2 L0.0,238.2 L0.3,249.9 L2.0,261.3 L5.2,272.0 L10.2,282.1 L17.1,291.0 L25.9,298.5 L35.8,303.7 L46.4,306.3 L57.2,306.0 L67.2,302.6 L76.2,296.6 L84.3,288.4 L92.2,279.0 L99.8,269.2 L107.3,259.3 L114.4,249.5 L121.5,239.6 L129.5,229.8 L139.4,221.4 L151.8,216.4 L165.3,214.7 L178.2,214.5 L190.9,214.5 L203.5,214.5 L216.2,214.5 L229.0,214.5 L242.4,214.5 L255.6,214.5 L268.4,214.5 L281.0,214.5 L293.7,214.5 L306.4,214.5 L319.4,214.6 L332.5,215.9 L344.8,220.4 L355.3,228.7 L363.6,238.6 L370.8,248.6 L377.9,258.4 L385.2,268.0 L392.7,277.8 L400.4,287.3 L408.6,295.7 L417.8,302.3 L427.9,305.8 L438.8,306.4 L449.6,304.0 L459.3,299.2 L467.9,292.2 L474.9,283.5 L480.0,273.6 L483.4,262.8 L485.2,251.6 L485.5,239.7 L484.9,227.4 L483.4,214.9 L481.2,203.0 L478.7,191.6 L475.8,180.2 L472.8,168.8 L469.4,157.3 L465.6,145.9 L461.6,135.0 L457.1,124.1 L452.4,113.4 L447.4,102.6 L442.3,91.7 L437.2,81.0 L431.8,70.5 L426.3,60.3 L420.2,50.2 L413.3,40.5 L405.3,31.3 L396.7,23.3 L387.3,17.1 L377.0,13.2 L365.8,11.4 L353.7,11.0 L341.1,11.2 L328.4,11.3 L315.0,9.8 L303.3,5.2 L293.6,1.3 L282.3,0.1 L269.9,0.0 L257.2,0.0 L244.5,0.0 L231.4,0.0 L218.0,0.0 L205.2,0.1 Z";

interface DetectedItem {
  name: string;
  detail: string;
  connection: ConnectionMode;
  matched: boolean;
}

interface ControllerCheckOverlayProps {
  slotIndex: number;
  model: ControllerCatalogEntry;
  variant?: "v027" | "ps5";
  onConfirmAssign: (
    slotIndex: number,
    modelId: ControllerModelId,
    connection: ConnectionMode,
    enterStudio: boolean
  ) => void;
  onCancel: () => void;
}

export function ControllerCheckOverlay({
  slotIndex,
  model,
  variant = "v027",
  onConfirmAssign,
  onCancel,
}: ControllerCheckOverlayProps) {
  const [phase, setPhase] = useState<"scanning" | "found" | "none">("scanning");
  const [detected, setDetected] = useState<DetectedItem[]>([]);
  const [scanRunId, setScanRunId] = useState(1);
  const [btHint, setBtHint] = useState<string | null>(null);

  useEscapeLayer(true, () => {
    playCue("back");
    onCancel();
  });

  useEffect(() => {
    let active = true;
    setPhase("scanning");
    setDetected([]);
    setBtHint(null);

    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 1350));
    const hwPromise = backend
      .scanLiveHardware()
      .catch((): LiveHardwareReport => ({
        xinput_slots: [],
        ble_devices: [],
        usb_links: [],
        active_transport_summary: "No hardware detected",
        ota_service_blocked: true,
      }));

    void Promise.all([minDelay, hwPromise]).then(([, hw]) => {
      if (!active) return;
      const items: DetectedItem[] = [];
      const modelLower = model.name.toLowerCase();

      for (const ble of hw.ble_devices) {
        const lower = ble.name.toLowerCase();
        const isKrly = ble.config_service_uuid?.toLowerCase() === "0000ff00-0000-1000-8000-00805f9b34fb";
        const isMatch =
          lower.includes(modelLower) ||
          (model.id === "x20_pro" && (lower.includes("x20pro") || lower.includes("x20 pro") || lower.includes("xpert2"))) ||
          (model.id === "x20" && lower.includes("x20") && !lower.includes("pro")) ||
          (model.id === "x10" && (isKrly || lower.includes("x10") || lower.includes("qmacro")));
        items.push({
          name: ble.name || "Bluetooth Controller",
          detail: `Bluetooth LE · ${ble.address || "Paired device"}${isKrly ? " · KRLY BLE GATT" : ble.config_service_uuid ? " · KeyLinker GATT" : ""}`,
          connection: "bluetooth_ble",
          matched: isMatch,
        });
      }

      for (const usb of hw.usb_links) {
        const up = usb.instance_id.toUpperCase();
        const isDongle = up.includes("2131");
        const isD10Link = up.includes("2345&PID_E062") || up.includes("D10") || up.includes("2133") || up.includes("3109");
        items.push({
          name: usb.label || (isD10Link ? "EasySMX D10 Receiver / USB" : isDongle ? "EasySMX 2.4 GHz Receiver" : "USB Gamepad"),
          detail: `${isD10Link ? "D10 WinUSB / 2.4 GHz" : isDongle ? "2.4 GHz Wireless receiver" : "USB wired"} · ${usb.detail || usb.instance_id}`,
          connection: isDongle || isD10Link ? "dongle24_g" : "usb_wired",
          matched:
            (isDongle && (model.id === "x20_pro" || model.id === "dune" || model.id === "x20")) ||
            (isD10Link && model.id === "d10"),
        });
      }

      const activeXinput = hw.xinput_slots.filter((x) => x.connected);
      if (items.length === 0 && activeXinput.length > 0) {
        for (const x of activeXinput) {
          items.push({
            name: `XInput Controller (Slot ${x.slot_index + 1})`,
            detail: `Live Gamepad · Set up as ${model.name}`,
            connection: "usb_wired",
            matched: false,
          });
        }
      }

      setDetected(items);
      if (items.length > 0) {
        setPhase("found");
        playCue("success");
      } else {
        setPhase("none");
        playCue("nav");
      }
    });

    return () => {
      active = false;
    };
  }, [model, scanRunId]);

  const handleOpenBluetooth = () => {
    playCue("enter");
    setBtHint("Opening Bluetooth pairing settings. Pair your pad, then click Scan again.");
    void backend.openExternalUrl("ms-settings:bluetooth").catch(() => {});
  };

  const hasExactMatch = detected.some((d) => d.matched);
  const toneColor =
    phase === "scanning"
      ? "#56BEFF"
      : phase === "found"
        ? hasExactMatch
          ? "#5ADC96"
          : "#FFBE50"
        : "#A0AFD2";

  const cardBackground =
    variant === "ps5"
      ? "linear-gradient(155deg, rgba(24, 30, 44, 0.94), rgba(11, 15, 24, 0.96))"
      : "linear-gradient(180deg, #111D36 0%, #070E20 100%)";

  const preferredConn: ConnectionMode =
    detected[0]?.connection ??
    (model.id === "generic_keylinker" ? "bluetooth_ble" : "dongle24_g");

  const overlay = (
    <motion.div
      data-testid="controller-check-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 145,
        backgroundColor: "rgba(3, 7, 18, 0.86)",
        backdropFilter: "blur(12px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 28,
      }}
      onClick={onCancel}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ type: "spring", stiffness: 360, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(1260px, 100%)",
          minHeight: 510,
          maxHeight: "90vh",
          borderRadius: 24,
          padding: 32,
          background: cardBackground,
          border: `1px solid ${toneColor}88`,
          boxShadow: "0 28px 80px rgba(0, 0, 0, 0.65)",
          display: "grid",
          gridTemplateColumns: "1.18fr 1px 1fr",
          gap: 28,
          overflow: "hidden",
        }}
      >
        {/* LEFT COLUMN: Radar Sweep & Verdict */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            textAlign: "center",
            padding: "4px 6px",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: "rgba(182, 200, 228, 0.76)",
                textTransform: "uppercase",
                marginBottom: 8,
              }}
            >
              CONTROLLER CHECK
            </div>
            <h2
              data-testid="controller-check-title"
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 24,
                fontWeight: 600,
                color: "#FFFFFF",
                letterSpacing: "-0.015em",
              }}
            >
              {phase === "scanning"
                ? "Finding your controller"
                : phase === "found"
                  ? hasExactMatch
                    ? `Controller found · ${model.name}`
                    : "Controller found"
                  : "No controller found"}
            </h2>
          </div>

          {/* Glowing Traced Gamepad Outline + Radar Scan Beam */}
          <div
            style={{
              position: "relative",
              width: "min(380px, 100%)",
              aspectRatio: "537 / 358",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "12px 0",
            }}
          >
            <svg
              viewBox="-26 -26 538 358"
              style={{ width: "100%", height: "100%", overflow: "visible" }}
            >
              <defs>
                <linearGradient id="ccBodyFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2E364C" />
                  <stop offset="100%" stopColor="#161B2A" />
                </linearGradient>
                <linearGradient id="ccScanBeam" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(70, 170, 255, 0)" />
                  <stop offset="100%" stopColor="rgba(110, 220, 255, 0.78)" />
                </linearGradient>
                <clipPath id="ccGamepadClip">
                  <path d={GAMEPAD_GLYPH_PATH} />
                </clipPath>
                <filter id="ccRimGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow
                    dx="0"
                    dy="0"
                    stdDeviation="9"
                    floodColor={phase === "scanning" ? "#FFFFFF" : toneColor}
                    floodOpacity="0.6"
                  />
                </filter>
                <filter id="ccRunnerGlow" x="-25%" y="-25%" width="150%" height="150%">
                  <feDropShadow
                    dx="0"
                    dy="0"
                    stdDeviation="10"
                    floodColor="#56BEFF"
                    floodOpacity="0.95"
                  />
                </filter>
              </defs>

              <path
                d={GAMEPAD_GLYPH_PATH}
                fill="url(#ccBodyFill)"
                stroke={phase === "scanning" ? "#E8F0FF" : toneColor}
                strokeWidth="8.5"
                strokeLinejoin="round"
                filter="url(#ccRimGlow)"
              />

              {phase === "scanning" && (
                <>
                  <g clipPath="url(#ccGamepadClip)">
                    <motion.rect
                      x="-20"
                      width="526"
                      height="26"
                      fill="url(#ccScanBeam)"
                      initial={{ y: 20 }}
                      animate={{ y: [20, 285, 20] }}
                      transition={{ duration: 1.7, repeat: Infinity, ease: "easeInOut" }}
                    />
                  </g>
                  <motion.path
                    d={GAMEPAD_GLYPH_PATH}
                    fill="none"
                    stroke="#78D7FF"
                    strokeWidth="8.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="240 1280"
                    filter="url(#ccRunnerGlow)"
                    initial={{ strokeDashoffset: 0 }}
                    animate={{ strokeDashoffset: -1520 }}
                    transition={{ duration: 2.3, repeat: Infinity, ease: "linear" }}
                  />
                </>
              )}

              {/* Center 3 Dots or Verdict Glyph */}
              {phase === "scanning" ? (
                <g transform="translate(242.75, 92)">
                  {[-18, 0, 18].map((cx, i) => (
                    <motion.circle
                      key={cx}
                      cx={cx}
                      cy={0}
                      r={4.5}
                      fill="#FFFFFF"
                      animate={{ opacity: [0.3, 1, 0.3] }}
                      transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.22 }}
                    />
                  ))}
                </g>
              ) : phase === "none" ? (
                <g transform="translate(242.75, 92)">
                  {[-14, 0, 14].map((cx) => (
                    <circle key={cx} cx={cx} cy={0} r={4.2} fill={toneColor} />
                  ))}
                </g>
              ) : (
                <text
                  x="242.75"
                  y="110"
                  textAnchor="middle"
                  fill={toneColor}
                  fontSize="52"
                  fontWeight="700"
                >
                  {hasExactMatch ? "✓" : "?"}
                </text>
              )}
            </svg>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
            <div style={{ fontSize: 14.5, color: "rgba(182, 200, 228, 0.85)", maxWidth: 460 }}>
              {phase === "scanning"
                ? `Reading live gamepad inventory · selected ${model.name}`
                : phase === "found"
                  ? `${detected[0]?.name} · Ready to configure as ${model.name}`
                  : `Connect your ${model.name}, or edit offline.`}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
              {phase === "scanning" && (
                <button
                  type="button"
                  data-testid="controller-check-cancel"
                  onClick={() => {
                    playCue("back");
                    onCancel();
                  }}
                  className="x20-btn"
                  style={{ height: 42, padding: "0 24px", borderRadius: 999 }}
                >
                  Cancel scan
                </button>
              )}

              {phase === "none" && (
                <>
                  <button
                    type="button"
                    data-testid="controller-check-continue-offline"
                    onClick={() => {
                      playCue("enter");
                      onConfirmAssign(slotIndex, model.id, preferredConn, true);
                    }}
                    className="x20-btn-primary"
                    style={{ height: 42, padding: "0 24px", borderRadius: 999 }}
                  >
                    Continue offline
                  </button>
                  <button
                    type="button"
                    data-testid="controller-check-scan-again"
                    onClick={() => {
                      playCue("button");
                      setScanRunId((n) => n + 1);
                    }}
                    className="x20-btn"
                    style={{ height: 42, padding: "0 22px", borderRadius: 999 }}
                  >
                    Scan again
                  </button>
                  <button
                    type="button"
                    data-testid="controller-check-bluetooth"
                    onClick={handleOpenBluetooth}
                    className="x20-btn"
                    style={{ height: 42, padding: "0 22px", borderRadius: 999 }}
                  >
                    Connect with Bluetooth
                  </button>
                </>
              )}

              {phase === "found" && (
                <>
                  <button
                    type="button"
                    data-testid="controller-check-enter-studio"
                    onClick={() => {
                      playCue("enter");
                      onConfirmAssign(slotIndex, model.id, preferredConn, true);
                    }}
                    className="x20-btn-primary"
                    style={{ height: 42, padding: "0 26px", borderRadius: 999 }}
                  >
                    Enter Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playCue("button");
                      setScanRunId((n) => n + 1);
                    }}
                    className="x20-btn"
                    style={{ height: 42, padding: "0 20px", borderRadius: 999 }}
                  >
                    Scan again
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playCue("back");
                      onCancel();
                    }}
                    className="x20-btn"
                    style={{ height: 42, padding: "0 20px", borderRadius: 999 }}
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* CENTER DIVIDER */}
        <div style={{ background: "rgba(140, 190, 255, 0.18)" }} />

        {/* RIGHT COLUMN: Connected Controllers / Connection Guide */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            minHeight: 0,
            padding: "4px 4px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                marginBottom: 18,
              }}
            >
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 21,
                  fontWeight: 600,
                  color: "#EDF2F8",
                }}
              >
                Connected controllers
              </h3>
              <span style={{ fontSize: 13, color: "rgba(182, 200, 228, 0.78)" }}>
                {phase === "scanning"
                  ? "Scanning"
                  : detected.length === 1
                    ? "1 found"
                    : `${detected.length} found`}
              </span>
            </div>

            <div className="scroll-clean" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
              {phase === "scanning" && (
                <>
                  {[220, 170, 200].map((w, idx) => (
                    <motion.div
                      key={idx}
                      animate={{ opacity: [0.45, 0.85, 0.45] }}
                      transition={{ duration: 1.4, repeat: Infinity, delay: idx * 0.18 }}
                      style={{
                        height: 64,
                        borderRadius: 12,
                        padding: "0 18px",
                        display: "flex",
                        alignItems: "center",
                        background: "rgba(100, 145, 205, 0.18)",
                      }}
                    >
                      <div
                        style={{
                          width: w,
                          maxWidth: "75%",
                          height: 9,
                          borderRadius: 4,
                          background: "rgba(165, 200, 245, 0.28)",
                        }}
                      />
                    </motion.div>
                  ))}
                </>
              )}

              {phase === "none" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontSize: 19, fontWeight: 600, color: "#EDF2F8", marginTop: 4 }}>
                    Let&apos;s get you connected
                  </div>
                  <div style={{ fontSize: 13, color: "rgba(182, 200, 228, 0.78)", marginBottom: 6 }}>
                    Choose the connection your controller supports, then scan again.
                  </div>

                  {[
                    {
                      id: "usb",
                      title: "USB cable",
                      detail: "Use a data-capable cable, not a charge-only cable.",
                      onClick: () => {
                        playCue("button");
                        setScanRunId((n) => n + 1);
                      },
                    },
                    {
                      id: "receiver",
                      title: "Wireless receiver",
                      detail: "Plug the controller's receiver into a USB port.",
                      onClick: () => {
                        playCue("button");
                        setScanRunId((n) => n + 1);
                      },
                    },
                    {
                      id: "bluetooth",
                      title: "Bluetooth",
                      detail: "Find, pair and connect it here.",
                      onClick: handleOpenBluetooth,
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={opt.onClick}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "44px 1fr",
                        alignItems: "center",
                        gap: 14,
                        padding: "13px 16px",
                        borderRadius: 14,
                        textAlign: "left",
                        cursor: "pointer",
                        background:
                          "linear-gradient(180deg, rgba(55, 82, 120, 0.28), rgba(24, 39, 65, 0.2))",
                        border: "1px solid rgba(150, 190, 240, 0.22)",
                        color: "#FFFFFF",
                      }}
                    >
                      <div
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 12,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background:
                            "linear-gradient(180deg, rgba(55, 103, 157, 0.48), rgba(22, 48, 82, 0.3))",
                          border: "1px solid rgba(140, 190, 245, 0.26)",
                        }}
                      >
                        <ConnectionSvg kind={opt.id as "usb" | "receiver" | "bluetooth"} />
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 600, color: "#EDF2F8" }}>
                          {opt.title}
                        </div>
                        <div style={{ fontSize: 12, color: "rgba(182, 200, 228, 0.78)", marginTop: 3 }}>
                          {opt.detail}
                        </div>
                      </div>
                    </button>
                  ))}

                  {btHint && (
                    <div
                      style={{
                        marginTop: 4,
                        padding: "9px 12px",
                        borderRadius: 10,
                        background: "rgba(61, 139, 255, 0.14)",
                        border: "1px solid rgba(125, 182, 255, 0.35)",
                        fontSize: 12,
                        color: "#DCEBFF",
                      }}
                    >
                      {btHint}
                    </div>
                  )}
                </div>
              )}

              {phase === "found" &&
                detected.map((dev, idx) => (
                  <button
                    key={`${dev.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      playCue("enter");
                      onConfirmAssign(slotIndex, model.id, dev.connection, true);
                    }}
                    style={{
                      padding: "16px 18px",
                      borderRadius: 14,
                      textAlign: "left",
                      cursor: "pointer",
                      background: dev.matched
                        ? "rgba(50, 150, 220, 0.28)"
                        : "rgba(50, 150, 220, 0.14)",
                      border: "1px solid rgba(100, 180, 230, 0.42)",
                      color: "#FFFFFF",
                    }}
                  >
                    <div style={{ fontSize: 15.5, fontWeight: 600 }}>{dev.name}</div>
                    <div style={{ fontSize: 12, color: "rgba(182, 200, 228, 0.8)", marginTop: 5 }}>
                      {dev.detail}
                    </div>
                  </button>
                ))}
            </div>
          </div>

          <div
            style={{
              marginTop: 14,
              fontSize: 12,
              color: "rgba(169, 182, 200, 0.74)",
            }}
          >
            System-reported devices · an unknown model stays unconfirmed.
          </div>
        </div>
      </motion.div>
    </motion.div>
  );

  return typeof document !== "undefined" ? createPortal(overlay, document.body) : overlay;
}

function ConnectionSvg({ kind }: { kind: "usb" | "receiver" | "bluetooth" }) {
  if (kind === "usb") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#A6D3FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="8" y="4" width="8" height="8" rx="1" />
        <path d="M10 1v3M14 1v3M12 12v5q0 5-5 5H3" />
      </svg>
    );
  }
  if (kind === "receiver") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#A6D3FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="8" y="12" width="8" height="10" rx="1.5" />
        <path d="M10 9h4v3M8 7q4-4 8 0M5 4q7-6 14 0" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#A6D3FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2l6 5-12 10M6 7l12 10-6 5V2" />
    </svg>
  );
}
