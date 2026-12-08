import type { CSSProperties } from "react";
import type { ConnectionMode, PlayerSlot } from "../bridge";

export function formatTransportShort(connection: ConnectionMode): string {
  switch (connection) {
    case "usb_wired":
      return "USB Wired";
    case "dongle24_g":
      return "2.4 GHz";
    case "bluetooth_ble":
      return "BLE";
    case "virtual_bridge":
      return "Virtual";
  }
}

export function formatTransportPolling(
  connection: ConnectionMode,
  pollingHz: number,
  connected = true
): string {
  if (!connected) {
    return "Offline";
  }
  return `${formatTransportShort(connection)} · ${pollingHz} Hz`;
}

export function formatSlotTransport(slot: PlayerSlot | null | undefined): string {
  if (!slot) return "Offline";
  if (!slot.connected) return "Offline";
  return slot.transport_label && slot.transport_label !== "Not detected"
    ? `${slot.transport_label} · ${slot.polling_hz} Hz`
    : `${formatTransportShort(slot.connection)} · ${slot.polling_hz} Hz`;
}

/**
 * Concise top-pill transport label (e.g. "2.4 GHz", "USB", "BLE", "Offline").
 * Full polling rate and firmware details stay cleanly inside the Quick Panel.
 */
export function formatSlotPillShort(slot: PlayerSlot | null | undefined): string {
  if (!slot || !slot.connected) return "Offline";
  switch (slot.connection) {
    case "usb_wired":
      return "USB";
    case "dongle24_g":
      return "2.4 GHz";
    case "bluetooth_ble":
      return "BLE";
    case "virtual_bridge":
      return "Virtual";
  }
}

interface HardwareRenderProps {
  src: string;
  alt: string;
  facing?: "front" | "left";
  interactive?: boolean;
  showShadow?: boolean;
  showRimAura?: boolean;
  style?: CSSProperties;
  onClick?: () => void;
  title?: string;
  testId?: string;
  flipped?: boolean;
}

export function HardwareRender({
  src,
  alt,
  facing = "front",
  interactive = false,
  showShadow = true,
  showRimAura = true,
  style,
  onClick,
  title,
  testId,
  flipped,
}: HardwareRenderProps) {
  const facingTransform =
    facing === "left" ? "perspective(1400px) rotateY(-8deg)" : "none";

  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      {showShadow && (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
            filter: "brightness(0) blur(16px)",
            opacity: 0.52,
            transformOrigin: "center bottom",
            transform: `${facingTransform} translateY(18%) scaleY(0.26) scaleX(0.96)`,
            pointerEvents: "none",
          }}
        />
      )}

      {showRimAura && (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
            filter: "blur(12px) saturate(1.55) brightness(1.3)",
            opacity: 0.28,
            transform: `${facingTransform} scale(1.018)`,
            pointerEvents: "none",
          }}
        />
      )}

      <img
        src={src}
        alt={alt}
        title={title}
        data-testid={testId}
        data-flipped={flipped !== undefined ? String(flipped) : undefined}
        onClick={onClick}
        className="controller-art-straight"
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          objectFit: "contain",
          transform: facingTransform,
          cursor: onClick || interactive ? "pointer" : "default",
          pointerEvents: onClick ? "auto" : "none",
        }}
      />
    </div>
  );
}
