import { useState } from "react";
import { motion } from "framer-motion";
import { isGameSirModel, type ConnectionMode, type ControllerCatalogEntry, type ControllerModelId } from "../bridge";
import { useEscapeLayer } from "../lib/escapeStack";

interface ModelPickerModalProps {
  slotIndex: number;
  catalog: ControllerCatalogEntry[];
  onAssign: (slotIndex: number, modelId: ControllerModelId, connection: ConnectionMode) => void;
  onClose: () => void;
}

const CONNECTIONS: { id: ConnectionMode; label: string }[] = [
  { id: "dongle24_g", label: "2.4 GHz Dongle" },
  { id: "usb_wired", label: "USB Wired" },
  { id: "bluetooth_ble", label: "Bluetooth BLE" },
];

export function ModelPickerModal({
  slotIndex,
  catalog,
  onAssign,
  onClose,
}: ModelPickerModalProps) {
  const [brandTab, setBrandTab] = useState<"easysmx" | "gamesir">("easysmx");
  const filteredCatalog = catalog.filter((c) =>
    brandTab === "gamesir" ? isGameSirModel(c.id) : !isGameSirModel(c.id)
  );
  const [selectedId, setSelectedId] = useState<ControllerModelId>(
    filteredCatalog[0]?.id ?? catalog[0]?.id ?? "x20_pro"
  );
  const [connection, setConnection] = useState<ConnectionMode>("dongle24_g");

  useEscapeLayer(true, onClose);

  const selectedEntry = catalog.find((c) => c.id === selectedId) ?? filteredCatalog[0] ?? catalog[0];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 110,
        backgroundColor: "rgba(3, 6, 14, 0.84)",
        backdropFilter: "blur(8px)",
        display: "grid",
        placeItems: "center",
        padding: 24,
      }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.985 }}
        transition={{ duration: 0.16 }}
        className="panel-navy"
        style={{
          width: "min(1040px, 100%)",
          maxHeight: "90vh",
          overflowY: "auto",
          borderRadius: 16,
          padding: "22px 24px",
          backgroundColor: "#091227",
          border: "1px solid rgba(138, 185, 255, 0.24)",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
        onClick={(e) => e.stopPropagation()}
        data-testid="model-picker-modal"
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
          <div>
            <h2 style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", color: "#FFFFFF" }}>
              Add or Switch Controller (Player {slotIndex})
            </h2>
            <p style={{ marginTop: 3, fontSize: 13, color: "var(--soft)" }}>
              All 8 EasySMX controllers plus Generic KeyLinker BLE auto-discovery and PC Mode XInput pads. Assigned offline until detected over USB, 2.4 GHz, or BLE.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="x20-btn x20-btn-sm"
            style={{ height: 34, padding: "0 16px", fontSize: 13 }}
          >
            Close
          </button>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          {(["easysmx", "gamesir"] as const).map((b) => {
            const active = brandTab === b;
            return (
              <button
                key={b}
                type="button"
                onClick={() => {
                  setBrandTab(b);
                  const first = catalog.find((c) => (b === "gamesir" ? isGameSirModel(c.id) : !isGameSirModel(c.id)));
                  if (first) setSelectedId(first.id);
                }}
                className={active ? "x20-btn-primary x20-btn-sm" : "x20-btn x20-btn-sm"}
                style={{ height: 32, padding: "0 14px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 8 }}
              >
                <img
                  src={b === "gamesir" ? "/brands/gamesir-logo.png" : "/brands/easysmx-logo.png"}
                  alt={b}
                  style={{ height: 14, width: "auto", objectFit: "contain" }}
                />
                <span>{b === "gamesir" ? "GameSir" : "EasySMX"}</span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
            gap: 10,
          }}
        >
          {filteredCatalog.map((item) => {
            const active = selectedId === item.id;
            const macroSummary =
              item.macro_slots.length > 0
                ? `${item.macro_slots[0]}-${item.macro_slots[item.macro_slots.length - 1]}`
                : "No paddles";
            const badges: string[] = [macroSummary];
            if (item.has_screen) badges.push("160x80 Screen");
            if (item.has_rgb) badges.push("RGB");
            if (item.has_trigger_haptics) badges.push("4-Motor");
            if (!item.native_supported) badges.push("PC Mode");

            return (
              <button
                key={item.id}
                type="button"
                data-testid={`picker-model-${item.id}`}
                onClick={() => {
                  setSelectedId(item.id);
                  if (item.id === "generic_keylinker") {
                    setConnection("bluetooth_ble");
                  }
                }}
                style={{
                  position: "relative",
                  textAlign: "left",
                  padding: "12px 14px",
                  borderRadius: 12,
                  backgroundColor: active ? "#13264D" : "#0C162D",
                  border: active ? "1.5px solid #8AB9FF" : "1px solid #1E3054",
                  color: "#FFFFFF",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <img
                  src={item.image_path}
                  alt={item.name}
                  style={{
                    width: 68,
                    height: 52,
                    objectFit: "contain",
                    flexShrink: 0,
                    filter:
                      item.id === "generic_keylinker" || item.id === "generic_xinput"
                        ? "grayscale(0.75)"
                        : undefined,
                  }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 600 }}>{item.name}</div>
                  <div
                    style={{
                      marginTop: 2,
                      fontSize: 11.5,
                      color:
                        item.id === "generic_keylinker"
                          ? "#FCD34D"
                          : !item.native_supported
                            ? "#93C5FD"
                            : "rgba(255,255,255,0.68)",
                    }}
                  >
                    {item.id === "generic_keylinker"
                      ? "Auto-Discovery HOST_MENU BLE"
                      : `${item.max_polling_hz} Hz · ${item.vendor}`}
                  </div>
                  <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {badges.map((b) => (
                      <span
                        key={b}
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          padding: "2px 7px",
                          borderRadius: 999,
                          backgroundColor: "rgba(255,255,255,0.08)",
                          color: "rgba(235,244,255,0.88)",
                        }}
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            paddingTop: 12,
            borderTop: "1px solid #1A2B4C",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.68)", marginRight: 4 }}>
              Preferred Link:
            </span>
            {CONNECTIONS.map((conn) => {
              const isSelected = connection === conn.id;
              return (
                <button
                  key={conn.id}
                  type="button"
                  onClick={() => setConnection(conn.id)}
                  className="x20-btn x20-btn-sm"
                  style={{
                    height: 34,
                    padding: "0 14px",
                    fontSize: 12.5,
                    fontWeight: isSelected ? 600 : 400,
                    borderColor: isSelected ? "#8AB9FF" : "#434C63",
                    background: isSelected
                      ? "linear-gradient(135deg, #27508F 0%, #1B3B70 100%)"
                      : undefined,
                  }}
                >
                  {conn.label}
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {selectedEntry && (
              <span style={{ fontSize: 12, color: "rgba(255,255,255,0.62)" }}>
                {selectedEntry.name}: {selectedEntry.macro_slots.length} macro slots · {selectedEntry.motor_count} motors
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="x20-btn"
              style={{ height: 38, padding: "0 18px", fontSize: 13 }}
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="picker-confirm-btn"
              onClick={() => onAssign(slotIndex, selectedId, connection)}
              className="x20-btn-primary"
              style={{
                height: 38,
                padding: "0 22px",
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              Assign to Player {slotIndex}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
