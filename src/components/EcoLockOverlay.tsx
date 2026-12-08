import { playCue } from "../audio";

interface EcoLockOverlayProps {
  featureName: string;
  active: boolean;
  onTurnOffEco: () => void;
  variant?: "v027" | "ps5";
}

export function EcoLockOverlay({
  featureName,
  active,
  onTurnOffEco,
  variant = "ps5",
}: EcoLockOverlayProps) {
  if (!active) return null;

  return (
    <div
      data-testid="eco-lock-overlay"
      role="alertdialog"
      aria-label={`Eco Mode locks ${featureName}`}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 25,
        borderRadius: variant === "ps5" ? 22 : 16,
        background: "rgba(5, 10, 22, 0.78)",
        backdropFilter: "blur(10px) saturate(70%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        className={variant === "ps5" ? "ps5-blade fx-fwoosh-in" : "ds-glass fx-fwoosh-in"}
        style={{
          maxWidth: 460,
          width: "100%",
          padding: "24px 26px",
          border: "1px solid rgba(74, 222, 128, 0.52)",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 12px",
            borderRadius: 999,
            background: "rgba(74, 222, 128, 0.16)",
            border: "1px solid rgba(74, 222, 128, 0.45)",
            color: "#6EE7B7",
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          ECO SAVER ACTIVE
        </span>

        <h3
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 22,
            fontWeight: 600,
            color: "#FFFFFF",
          }}
        >
          {featureName} is locked in Eco Mode
        </h3>

        <p
          style={{
            fontSize: 13.5,
            lineHeight: 1.5,
            color: "rgba(255,255,255,0.74)",
          }}
        >
          Eco Mode turns off controller LEDs, pauses vibration and audio capture, and locks Vibration,
          RGB, and Screen tabs to protect battery life. Turn off Eco Mode to edit {featureName}.
        </p>

        <button
          type="button"
          data-testid="eco-lock-disable-btn"
          onClick={() => {
            playCue("enter");
            onTurnOffEco();
          }}
          className={variant === "ps5" ? "ps5-frosted-pill-primary" : "x20-btn-primary"}
          style={{ marginTop: 6, height: 40, padding: "0 22px", fontSize: 13.5 }}
        >
          Turn Off Eco Mode
        </button>
      </div>
    </div>
  );
}
