import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { playCue } from "../audio";
import { tr } from "../i18n";
import { useEscapeLayer } from "../lib/escapeStack";

interface ThemeRestartModalProps {
  targetTheme: "v027" | "ps5";
  language: string;
  onConfirmRestart: () => void;
  onCancel: () => void;
}

/**
 * Enforces an explicit full application restart when switching between
 * Voltgeist Classic (V0.027) and Horizon Mode because each interface runs as its own standalone experience.
 */
export function ThemeRestartModal({
  targetTheme,
  language,
  onConfirmRestart,
  onCancel,
}: ThemeRestartModalProps) {
  useEscapeLayer(true, onCancel);

  const targetName = targetTheme === "ps5" ? "Horizon (Main Theme)" : "Apex (Not Recommended)";
  const targetDesc =
    targetTheme === "ps5"
      ? "Launches Horizon (Main Theme) with full-bleed games home, animated atmospheric backdrop, bottom controller dock, and spatial Studio workbenches."
      : "Notice: Apex is not recommended and will not be supported in future versions. It will be replaced by a new theme in an upcoming release.";

  const modal = (
    <div
      data-testid="theme-restart-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr(language, "restartTitle")}
      onClick={() => {
        playCue("back");
        onCancel();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 185,
        backgroundColor: "rgba(3, 6, 16, 0.84)",
        backdropFilter: "blur(14px)",
        display: "grid",
        placeItems: "center",
        padding: 24,
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(520px, 100%)",
          borderRadius: 24,
          padding: "26px 28px",
          background:
            "linear-gradient(165deg, rgba(16, 24, 42, 0.97) 0%, rgba(7, 11, 22, 0.99) 100%)",
          border: "1px solid rgba(130, 175, 250, 0.34)",
          boxShadow: "0 28px 80px rgba(0, 0, 0, 0.72)",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            width: "fit-content",
            padding: "4px 12px",
            borderRadius: 999,
            background: "rgba(46, 124, 246, 0.18)",
            border: "1px solid rgba(96, 165, 250, 0.36)",
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: "#93C5FD",
            textTransform: "uppercase",
          }}
        >
          <span>Standalone Experience Switch</span>
        </div>

        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 23,
            fontWeight: 700,
            color: "#FFFFFF",
            lineHeight: 1.2,
          }}
        >
          {tr(language, "restartTitle")}
        </h2>

        <p style={{ fontSize: 13.5, color: "rgba(218, 228, 245, 0.82)", lineHeight: 1.5 }}>
          Switching to <strong style={{ color: "#FFFFFF" }}>{targetName}</strong> saves your
          preference and restarts the application cleanly so the entire interface boots natively.
        </p>

        <div
          style={{
            padding: "12px 14px",
            borderRadius: 14,
            background: "rgba(255, 255, 255, 0.05)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            fontSize: 12.5,
            color: "rgba(186, 204, 232, 0.84)",
            lineHeight: 1.48,
          }}
        >
          {targetDesc}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 10,
            marginTop: 6,
          }}
        >
          <button
            type="button"
            data-testid="theme-restart-cancel"
            onClick={() => {
              playCue("back");
              onCancel();
            }}
            className="ps5-frosted-pill"
            style={{ height: 40, padding: "0 20px", fontSize: 13 }}
          >
            {tr(language, "cancel")}
          </button>
          <button
            type="button"
            data-testid="theme-restart-confirm"
            onClick={() => {
              playCue("enter");
              onConfirmRestart();
            }}
            className="ps5-frosted-pill-primary"
            style={{ height: 40, padding: "0 22px", fontSize: 13 }}
          >
            {tr(language, "restartNow")}
          </button>
        </div>
      </motion.div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
