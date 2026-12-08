import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { playCue } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";

interface UnsavedChangesModalProps {
  open: boolean;
  tabLabel: string;
  tabEditCount: number;
  totalUnsavedCount: number;
  onYes: () => void;
  onNotNow: () => void;
  onNo: () => void;
  onCancel: () => void;
}

export function UnsavedChangesModal({
  open,
  tabLabel,
  tabEditCount,
  totalUnsavedCount,
  onYes,
  onNotNow,
  onNo,
  onCancel,
}: UnsavedChangesModalProps) {
  useEscapeLayer(open, onCancel);

  if (!open) return null;

  const modal = (
    <div
      data-testid="unsaved-changes-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Apply these settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playCue("back");
          onCancel();
        }
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 260,
        background: "rgba(3, 6, 15, 0.72)",
        backdropFilter: "blur(14px)",
        display: "grid",
        placeItems: "center",
        padding: 24,
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        className="ps5-glass-sheet"
        style={{
          width: "min(460px, 94vw)",
          borderRadius: 22,
          padding: "24px 26px 22px",
          background: "linear-gradient(165deg, rgba(16, 25, 45, 0.96), rgba(9, 14, 28, 0.98))",
          border: "1px solid rgba(147, 197, 253, 0.32)",
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.65)",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "0.12em",
              color: "#7DD3FC",
              textTransform: "uppercase",
            }}
          >
            UNSAVED EDITS · {tabLabel}
          </div>
          <h3
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontSize: 22,
              fontWeight: 600,
              color: "#FFFFFF",
              letterSpacing: "-0.015em",
            }}
          >
            Apply these settings?
          </h3>
          <p
            style={{
              margin: 0,
              fontSize: 13.5,
              lineHeight: 1.55,
              color: "rgba(216, 228, 246, 0.84)",
            }}
          >
            You made {tabEditCount} unsaved {tabEditCount === 1 ? "edit" : "edits"} on {tabLabel}
            {totalUnsavedCount > tabEditCount
              ? ` (${totalUnsavedCount} total pending across Studio)`
              : ""}
            . Choose whether to apply them now, keep them in draft for later, or reset this tab back to how it was before editing.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 10,
            marginTop: 4,
          }}
        >
          <button
            type="button"
            data-testid="unsaved-modal-yes"
            onClick={() => {
              playCue("success");
              onYes();
            }}
            className="ps5-frosted-pill-primary"
            style={{
              height: 40,
              fontSize: 13.5,
              fontWeight: 700,
              justifyContent: "center",
            }}
          >
            Yes
          </button>
          <button
            type="button"
            data-testid="unsaved-modal-not-now"
            onClick={() => {
              playCue("nav");
              onNotNow();
            }}
            className="ps5-frosted-pill"
            style={{
              height: 40,
              fontSize: 13.5,
              fontWeight: 600,
              justifyContent: "center",
            }}
          >
            Not now
          </button>
          <button
            type="button"
            data-testid="unsaved-modal-no"
            onClick={() => {
              playCue("back");
              onNo();
            }}
            className="ps5-chip"
            style={{
              height: 40,
              fontSize: 13.5,
              fontWeight: 600,
              justifyContent: "center",
              borderColor: "rgba(248, 113, 113, 0.42)",
              color: "#FCA5A5",
            }}
          >
            No
          </button>
        </div>
      </motion.div>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modal, document.body);
  }
  return modal;
}
