import { useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { isGameSirModel, type ControllerModelId } from "../bridge";
import { useEscapeLayer } from "../lib/escapeStack";
import { playCue } from "../audio";

interface EcoDetailsModalProps {
  ecoActive: boolean;
  modelId?: ControllerModelId | null;
  onToggleEco: () => void;
  onClose: () => void;
}

const EASYSMX_ECO_ACTIONS = [
  {
    title: "RGB & Grip Strips Off",
    desc: "Sends KeyLinker BLE power-save packets to turn off RGB LEDs and pause all animated lighting streams.",
  },
  {
    title: "Haptics & Motors Paused",
    desc: "Zeroes vibration motors, trigger rumble, and WASAPI audio-reactive haptics so peak motor spikes never drain the cell.",
  },
  {
    title: "Power-Hungry Tabs Locked",
    desc: "Locks Vibration, RGB, and Front Color Display tabs while Eco is active to prevent accidental power draw.",
  },
  {
    title: "Audio & Ambient Capture Stopped",
    desc: "Halts live system FFT audio capture and screen Ambilight sampling to save both controller battery and PC CPU.",
  },
  {
    title: "Clean One-Click Restore",
    desc: "Restores your previous LED mode, brightness, and motor tuning automatically the instant you switch Eco off.",
  },
];

const GAMESIR_ECO_ACTIONS = [
  {
    title: "250 Hz Wireless Radio Step-Down",
    desc: "Snapshots your active Bank polling rate (up to 8000 Hz) and steps hardware reporting down to 250 Hz over 0xFFF0 HID, dramatically extending 2.4 GHz wireless runtime.",
  },
  {
    title: "All Grip & Impulse Trigger Motors Zeroed",
    desc: "Writes zero intensity directly to onboard motor registers (0x0020) and closes the continuous WASAPI rumble stream immediately.",
  },
  {
    title: "Model-Accurate LED & Dock Shutdown",
    desc: "Dims Cyclone 2 4-zone keyframe RGB strips (Bank 0x20), G7 Pro 8K 4-quadrant Home Ring + Dock LED, and G7 Pro Dock LED to 0%.",
  },
  {
    title: "5-Minute Idle Sleep Timer",
    desc: "Tightens the onboard idle sleep timer to 5 minutes on models with sleep registers (G7 Pro 8K / G7 Pro) so the pad sleeps rapidly between matches.",
  },
  {
    title: "Full Hardware Snapshot Restore",
    desc: "Turning Eco off immediately restores your exact saved polling rate, motor intensities, sleep timer, and RGB/Home Ring brightness.",
  },
];

export function EcoDetailsModal({
  ecoActive,
  modelId,
  onToggleEco,
  onClose,
}: EcoDetailsModalProps) {
  useEscapeLayer(true, onClose);
  const initialTab = isGameSirModel(modelId) ? "gamesir" : "easysmx";
  const [brandTab, setBrandTab] = useState<"easysmx" | "gamesir">(initialTab);
  const rows = brandTab === "gamesir" ? GAMESIR_ECO_ACTIONS : EASYSMX_ECO_ACTIONS;

  const modal = (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 148,
        backgroundColor: "rgba(3, 6, 16, 0.80)",
        backdropFilter: "blur(14px)",
        display: "grid",
        placeItems: "center",
        padding: 24,
      }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 6, scale: 0.98 }}
        transition={{ duration: 0.18 }}
        className="ps5-gloss-panel"
        style={{
          width: "min(640px, 100%)",
          padding: "24px 28px",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
        onClick={(e) => e.stopPropagation()}
        data-testid="eco-details-modal"
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "rgba(186, 212, 248, 0.72)" }}>
              Eco Battery Saver · Hardware Breakdown
            </div>
            <h2
              style={{
                marginTop: 4,
                fontFamily: "var(--font-display)",
                fontSize: 24,
                fontWeight: 400,
                color: "#FFFFFF",
                letterSpacing: "-0.015em",
              }}
            >
              What does Eco Battery Saver do?
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ps5-frosted-pill"
            style={{ height: 36, padding: "0 18px", fontSize: 12.5 }}
          >
            Close
          </button>
        </div>

        {/* Separated EasySMX vs GameSir Tabs */}
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            data-testid="eco-tab-easysmx"
            onClick={() => {
              playCue("nav");
              setBrandTab("easysmx");
            }}
            className={brandTab === "easysmx" ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
            style={{ flex: 1, height: 38, fontSize: 13 }}
          >
            EasySMX Controllers
          </button>
          <button
            type="button"
            data-testid="eco-tab-gamesir"
            onClick={() => {
              playCue("nav");
              setBrandTab("gamesir");
            }}
            className={brandTab === "gamesir" ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
            style={{ flex: 1, height: 38, fontSize: 13 }}
          >
            GameSir Controllers
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {rows.map((item) => (
            <div
              key={item.title}
              className="ps5-gloss-subpanel"
              style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4 }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 600, color: "#FFFFFF" }}>{item.title}</div>
              <div style={{ fontSize: 12.5, color: "rgba(210, 224, 245, 0.78)", lineHeight: 1.48 }}>
                {item.desc}
              </div>
            </div>
          ))}
        </div>

        <div
          style={{
            paddingTop: 14,
            borderTop: "1px solid rgba(255, 255, 255, 0.10)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <span className="ps5-status-indicator">
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: ecoActive ? "#34D399" : "rgba(203, 213, 225, 0.55)",
                boxShadow: ecoActive ? "0 0 8px rgba(52, 211, 153, 0.85)" : "none",
              }}
            />
            {ecoActive ? "Eco Battery Saver is ON" : "Eco Battery Saver is OFF"}
          </span>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={onToggleEco}
              className="ps5-frosted-pill"
              style={{ height: 38, padding: "0 18px", fontSize: 12.5 }}
            >
              {ecoActive ? "Turn Eco Off" : "Turn Eco On"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ps5-frosted-pill-primary"
              style={{ height: 38, padding: "0 22px", fontSize: 12.5 }}
            >
              Done
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
