import { useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import type {
  ConnectionMode,
  ControllerCatalogEntry,
  ControllerModelId,
} from "../bridge";
import { playCue } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";
import { WindowChromeControls } from "../views/ControllerZone";
import { ControllerCheckOverlay } from "./ControllerCheckOverlay";

interface ChooseControllerViewProps {
  slotIndex: number;
  catalog: ControllerCatalogEntry[];
  variant?: "v027" | "ps5";
  onAssign: (
    slotIndex: number,
    modelId: ControllerModelId,
    connection: ConnectionMode,
    enterStudio?: boolean
  ) => void;
  onClose: () => void;
}

interface FeaturedModelMeta {
  id: ControllerModelId;
  displayName: string;
  specLine: string;
  badge: string;
  badgeColor: string;
}

const TOP_ROW_MODELS: FeaturedModelMeta[] = [
  {
    id: "x20",
    displayName: "EasySMX X20",
    specLine: "Hall sticks · Hall triggers · 2 grip motors · 4 macro paddles · 6-axis gyro",
    badge: "Native KeyLinker BLE + Battery",
    badgeColor: "#60A5FA",
  },
  {
    id: "x20_pro",
    displayName: "EasySMX X20 Pro",
    specLine:
      "TMR sticks · Hall / microswitch triggers · RGB · 160x80 screen · 4-motor haptics · 6 paddles",
    badge: "Native KeyLinker BLE + RGB + Screen",
    badgeColor: "#60A5FA",
  },
  {
    id: "x05_pro",
    displayName: "EasySMX X05 Pro",
    specLine:
      "Hall sticks · Dual-stage triggers · 2 grip motors · 2 macro paddles",
    badge: "Auto PC Mode Configuration",
    badgeColor: "#34D399",
  },
  {
    id: "x10",
    displayName: "EasySMX X10",
    specLine: "Hall sticks · Mechanical ABXY · 2 grip motors · 2 macro paddles · Live KRLY battery",
    badge: "Native KRLY BLE GATT (EasyGamepad)",
    badgeColor: "#60A5FA",
  },
];

const BOTTOM_ROW_MODELS: FeaturedModelMeta[] = [
  {
    id: "d10",
    displayName: "EasySMX D10",
    specLine: "TMR sticks · Hall / microswitch triggers · 6-axis IMU · 2 grip motors · 2 paddles",
    badge: "Native WinUSB Direct + Motion (PadLab)",
    badgeColor: "#60A5FA",
  },
  {
    id: "x15",
    displayName: "EasySMX X15",
    specLine: "Hall sticks · Hall triggers · 2 grip motors · 2 macro paddles",
    badge: "Auto PC Mode Configuration",
    badgeColor: "#34D399",
  },
  {
    id: "dune",
    displayName: "EasySMX Dune",
    specLine: "TMR sticks · 4-motor haptics (grips + triggers) · 4 paddles · 8000 Hz capable",
    badge: "Auto PC Mode Configuration",
    badgeColor: "#34D399",
  },
];

export function ChooseControllerView({
  slotIndex,
  catalog,
  variant = "v027",
  onAssign,
  onClose,
}: ChooseControllerViewProps) {
  const [focusedId, setFocusedId] = useState<ControllerModelId>("x20_pro");
  const [openStudioAfter, setOpenStudioAfter] = useState(true);
  const [scanningModel, setScanningModel] = useState<ControllerCatalogEntry | null>(null);

  useEscapeLayer(scanningModel === null, () => {
    playCue("back");
    onClose();
  });

  const getCatalogEntry = (id: ControllerModelId): ControllerCatalogEntry => {
    return (
      catalog.find((c) => c.id === id) ?? {
        id,
        name: `EasySMX ${id.toUpperCase()}`,
        vendor: "EasySMX",
        tagline: "",
        accent_hex: "#3D8BFF",
        image_path: `/controllers/${id}/front-full.webp`,
        rear_image_path: `/controllers/${id}/rear-full.webp`,
        finishes: [],
        max_polling_hz: 1000,
        has_screen: id === "x20_pro",
        has_rgb: id === "x20_pro",
        has_gyro: id === "x20_pro" || id === "x20" || id === "d10" || id === "dune",
        has_trigger_haptics: id === "x20_pro" || id === "dune",
        motor_count: id === "x20_pro" || id === "dune" ? 4 : 2,
        macro_slots:
          id === "x20_pro"
            ? ["M1", "M2", "M3", "M4", "M5", "M6"]
            : id === "x20" || id === "dune"
              ? ["M1", "M2", "M3", "M4"]
              : ["M1", "M2"],
        native_supported: id === "x20" || id === "x20_pro" || id === "x10" || id === "d10",
        keylinker_capable: id === "x20" || id === "x20_pro",
        default_capabilities: {
          sticks: 3,
          triggers: 3,
          motors: 3,
          turbo: 1,
          macros: 15,
          changekey: 3,
          lighting: 0,
          engine: 2,
          nfc: 0,
          sensor: 0,
          raw_hex: "",
        },
      }
    );
  };

  const handleSelectModel = (id: ControllerModelId) => {
    playCue("nav");
    setFocusedId(id);
  };

  const handleAssignOfflineNow = () => {
    playCue("enter");
    onAssign(slotIndex, focusedId, "usb_wired", openStudioAfter);
  };

  const handleScanFocusedModel = () => {
    playCue("enter");
    setScanningModel(getCatalogEntry(focusedId));
  };

  const focusedMeta =
    [...TOP_ROW_MODELS, ...BOTTOM_ROW_MODELS].find((m) => m.id === focusedId) ?? TOP_ROW_MODELS[0];

  const renderCard = (meta: FeaturedModelMeta) => {
    const entry = getCatalogEntry(meta.id);
    const active = focusedId === meta.id;
    const imgSrc =
      meta.id === "x20_pro"
        ? entry.finishes.find((f) => f.id === "white")?.front_image ?? entry.image_path
        : entry.image_path;

    return (
      <motion.button
        key={meta.id}
        type="button"
        data-testid={`picker-model-${meta.id}`}
        whileHover={{ y: -4, scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
        transition={{ type: "spring", stiffness: 420, damping: 28 }}
        onMouseEnter={() => setFocusedId(meta.id)}
        onClick={() => handleSelectModel(meta.id)}
        onDoubleClick={() => {
          setFocusedId(meta.id);
          onAssign(slotIndex, meta.id, "usb_wired", openStudioAfter);
        }}
        style={{
          textAlign: "left",
          borderRadius: 18,
          padding: "20px 20px 18px",
          background:
            variant === "ps5"
              ? active
                ? "linear-gradient(160deg, rgba(36, 46, 70, 0.92), rgba(16, 22, 36, 0.94))"
                : "linear-gradient(160deg, rgba(22, 28, 42, 0.84), rgba(12, 16, 26, 0.88))"
              : active
                ? "linear-gradient(180deg, rgba(24, 42, 82, 0.86), rgba(11, 20, 44, 0.92))"
                : "linear-gradient(180deg, rgba(16, 27, 54, 0.78), rgba(9, 16, 36, 0.84))",
          border: active
            ? "2px solid rgba(235, 244, 255, 0.92)"
            : "1px solid rgba(125, 165, 225, 0.18)",
          boxShadow: active
            ? "0 14px 36px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(125, 182, 255, 0.3)"
            : "0 8px 22px rgba(0, 0, 0, 0.25)",
          cursor: "pointer",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 14,
          color: "#FFFFFF",
          minHeight: 266,
        }}
      >
        <div
          style={{
            height: 146,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "4px 6px",
          }}
        >
          <img
            src={imgSrc}
            alt={meta.displayName}
            style={{
              maxWidth: "88%",
              maxHeight: 142,
              objectFit: "contain",
              filter: "drop-shadow(0 12px 22px rgba(0, 0, 0, 0.55))",
            }}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 17,
              fontWeight: 700,
              color: "#F3F7FD",
              letterSpacing: "-0.01em",
            }}
          >
            {meta.displayName}
          </div>
          <div
            style={{
              fontSize: 12,
              lineHeight: 1.45,
              color: "rgba(182, 200, 228, 0.8)",
              minHeight: 34,
            }}
          >
            {meta.specLine}
          </div>
          <div
            style={{
              marginTop: 2,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11.5,
              fontWeight: 600,
              color: meta.badgeColor,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                backgroundColor: meta.badgeColor,
              }}
            />
            <span>{meta.badge}</span>
          </div>
        </div>
      </motion.button>
    );
  };

  const content = (
    <motion.div
      data-testid="model-picker-modal"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 140,
        backgroundColor: "#050B1A",
        backgroundImage:
          variant === "ps5"
            ? "radial-gradient(ellipse at 25% 10%, rgba(30, 52, 98, 0.85), #070B14 68%)"
            : "radial-gradient(ellipse at 50% 0%, #102454 0%, #071128 52%, #050B1A 100%)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* Top Bar matching Choose a controller screenshot */}
      <header
        data-tauri-drag-region
        className="x20-drag-region"
        style={{
          height: 58,
          padding: "0 20px 0 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <div className="x20-no-drag" style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <img
            src="/brand/voltgeist-icon.png"
            alt="Voltgeist"
            style={{ width: 32, height: 32, borderRadius: 8 }}
          />
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 18,
              fontWeight: 700,
              color: "#EDF2F8",
              letterSpacing: "-0.02em",
            }}
          >
            Voltgeist
          </span>
          <span style={{ fontSize: 14.5, color: "rgba(182, 200, 228, 0.8)" }}>
            Choose a controller
          </span>
        </div>

        <div className="x20-no-drag">
          <WindowChromeControls />
        </div>
      </header>

      {/* Main Content Area */}
      <div
        className="scroll-clean"
        style={{
          flex: 1,
          minHeight: 0,
          padding: "8px 46px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div>
            <span
              style={{
                display: "inline-block",
                padding: "4px 12px",
                borderRadius: 999,
                background: "rgba(140, 175, 235, 0.14)",
                border: "1px solid rgba(140, 175, 235, 0.24)",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.08em",
                color: "#CBD8EE",
                marginBottom: 10,
              }}
            >
              PLAYER {slotIndex}
            </span>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 32,
                fontWeight: 700,
                color: "#FFFFFF",
                letterSpacing: "-0.02em",
                lineHeight: 1.08,
              }}
            >
              Which controller is this?
            </h1>
            <p style={{ marginTop: 6, fontSize: 13.5, color: "rgba(182, 200, 228, 0.82)" }}>
              Pick the model in your hands. This sets its layout and tools; connecting the hardware is a separate step.
            </p>
          </div>

          <button
            type="button"
            data-testid="choose-controller-back"
            onClick={() => {
              playCue("back");
              onClose();
            }}
            className="x20-btn"
            style={{ height: 38, padding: "0 20px", borderRadius: 999, marginTop: 18 }}
          >
            Back
          </button>
        </div>

        {/* 4 Top Cards */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: 16,
          }}
        >
          {TOP_ROW_MODELS.map(renderCard)}
        </div>

        {/* 3 Centered Bottom Cards matching exact V0.027 width */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 16,
            width: "75%",
            margin: "0 auto",
          }}
        >
          {BOTTOM_ROW_MODELS.map(renderCard)}
        </div>
      </div>

      {/* Sticky Selection Action Bar: Instant Assign Offline OR Pair & Scan Hardware */}
      <div
        style={{
          padding: "12px 46px",
          borderTop: "1px solid rgba(140, 178, 240, 0.16)",
          background: "rgba(7, 14, 32, 0.88)",
          backdropFilter: "blur(14px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 15.5, fontWeight: 700, color: "#FFFFFF" }}>
              {focusedMeta.displayName}
            </span>
            <span style={{ fontSize: 11.5, fontWeight: 600, color: "#7DB6FF" }}>
              · {focusedMeta.badge}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "rgba(182, 200, 228, 0.78)" }}>
            {focusedMeta.specLine}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => {
              playCue("button");
              setOpenStudioAfter((v) => !v);
            }}
            className="x20-btn x20-btn-sm"
            style={{
              height: 36,
              padding: "0 14px",
              fontSize: 12.5,
              borderColor: openStudioAfter ? "rgba(125, 182, 255, 0.55)" : undefined,
              color: openStudioAfter ? "#E0EEFF" : "#9AA9C4",
            }}
          >
            <span>{openStudioAfter ? "✓ Enter Studio" : "Stay in Zone"}</span>
          </button>

          <button
            type="button"
            data-testid="choose-assign-offline"
            onClick={handleAssignOfflineNow}
            className="x20-btn"
            style={{ height: 38, minHeight: 38, padding: "0 18px", fontSize: 13.5 }}
          >
            Assign Offline
          </button>

          <button
            type="button"
            data-testid="choose-pair-scan"
            onClick={handleScanFocusedModel}
            className="x20-btn-primary"
            style={{ height: 38, minHeight: 38, padding: "0 20px", fontSize: 13.5 }}
          >
            Pair &amp; Scan Hardware
          </button>
        </div>
      </div>

      {/* Footer Legend */}
      <footer
        style={{
          height: 44,
          padding: "0 46px",
          display: "flex",
          alignItems: "center",
          gap: 18,
          fontSize: 12.5,
          color: "rgba(182, 200, 228, 0.8)",
          flexShrink: 0,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 22, height: 22, borderRadius: "50%", border: "1.4px solid #78C39D", color: "#78C39D", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700 }}>A</span> Choose
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 22, height: 22, borderRadius: "50%", border: "1.4px solid #D78286", color: "#D78286", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700 }}>B</span> Back
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 22, height: 22, borderRadius: "50%", border: "1.4px solid #8E9DB8", color: "#C6D3E8", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 }}>+</span> Move
        </span>
      </footer>

      {/* Controller Check Radar Overlay triggered upon selecting any model */}
      <AnimatePresence>
        {scanningModel && (
          <ControllerCheckOverlay
            slotIndex={slotIndex}
            model={scanningModel}
            variant={variant}
            onConfirmAssign={(idx, modelId, conn, enterStudio) => {
              setScanningModel(null);
              onAssign(idx, modelId, conn, enterStudio);
            }}
            onCancel={() => setScanningModel(null)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
