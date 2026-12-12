import { useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { backend } from "../../bridge";
import { playCue } from "../../audio";
import { SUPPORT_KOFI_URL, SUPPORT_REFERRAL_URL } from "../../components/SupportPopover";
import { useEscapeLayer } from "../../lib/escapeStack";

/**
 * Standalone Voltgeist-styled Heart Support pill positioned up top right beside Community.
 * Clicking smoothly blurs the screen and presents the Ko-fi & EasySMX Referral modal.
 */
export function HorizonSupportWidget() {
  const [open, setOpen] = useState(false);

  useEscapeLayer(open, () => {
    playCue("back");
    setOpen(false);
  });

  const openExternal = (url: string) => {
    playCue("enter");
    void backend.openExternalUrl(url).catch(() => {});
    setOpen(false);
  };

  const modal = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="horizon-support-modal-backdrop"
          data-testid="horizon-support-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={() => {
            playCue("back");
            setOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 170,
            background: "rgba(5, 8, 15, 0.62)",
            backdropFilter: "blur(16px)",
            display: "grid",
            placeItems: "center",
            padding: 24,
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(560px, 94vw)",
              borderRadius: 24,
              padding: "28px 30px",
              background:
                "linear-gradient(180deg, rgba(28, 31, 39, 0.96) 0%, rgba(16, 18, 24, 0.98) 100%)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              boxShadow:
                "0 28px 72px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.18)",
              display: "flex",
              flexDirection: "column",
              gap: 20,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 14,
                    background: "rgba(255, 93, 135, 0.16)",
                    border: "1px solid rgba(255, 117, 151, 0.36)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="#FF6B8B">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                  </svg>
                </div>
                <div>
                  <h2 style={{ fontFamily: "var(--font-display)", fontSize: 23, fontWeight: 700, color: "#FFFFFF" }}>
                    Support Voltgeist
                  </h2>
                  <p style={{ fontSize: 13.5, color: "rgba(210, 220, 234, 0.72)", marginTop: 3 }}>
                    100% free and open-source. Help fund EasySMX protocol captures and testing.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  playCue("back");
                  setOpen(false);
                }}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: "rgba(255, 255, 255, 0.06)",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  color: "#E2E8F0",
                  fontSize: 18,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
                aria-label="Close support dialog"
              >
                &times;
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <motion.button
                type="button"
                data-testid="horizon-support-kofi"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => openExternal(SUPPORT_KOFI_URL)}
                style={{
                  padding: "20px 18px",
                  borderRadius: 18,
                  background: "linear-gradient(180deg, rgba(255, 93, 135, 0.14) 0%, rgba(255, 93, 135, 0.05) 100%)",
                  border: "1px solid rgba(255, 117, 151, 0.36)",
                  color: "#FFFFFF",
                  textAlign: "left",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 17, fontWeight: 700, color: "#FF85A2" }}>Ko-fi</span>
                  <span style={{ fontSize: 13, color: "#FDA4AF" }}>&#x2197;</span>
                </div>
                <div style={{ fontSize: 13, color: "rgba(226, 232, 240, 0.8)", lineHeight: 1.48 }}>
                  Buy me a coffee on Ko-fi to support hardware captures and new features.
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#FECDD3" }}>
                  Open Ko-fi
                </span>
              </motion.button>

              <motion.button
                type="button"
                data-testid="horizon-support-referral"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => openExternal(SUPPORT_REFERRAL_URL)}
                style={{
                  padding: "20px 18px",
                  borderRadius: 18,
                  background: "linear-gradient(180deg, rgba(16, 185, 129, 0.14) 0%, rgba(16, 185, 129, 0.05) 100%)",
                  border: "1px solid rgba(52, 211, 153, 0.36)",
                  color: "#FFFFFF",
                  textAlign: "left",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 17, fontWeight: 700, color: "#6EE7B7" }}>EasySMX Referral</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "rgba(52, 211, 153, 0.18)",
                      color: "#6EE7B7",
                    }}
                  >
                    10% Off
                  </span>
                </div>
                <div style={{ fontSize: 13, color: "rgba(226, 232, 240, 0.8)", lineHeight: 1.48 }}>
                  Get 10% off official EasySMX controllers at easysmx.com while supporting Voltgeist.
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: "#A7F3D0" }}>
                  Open EasySMX Store
                </span>
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <motion.button
        type="button"
        data-testid="horizon-support-trigger"
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.97 }}
        transition={{ duration: 0.14 }}
        onClick={() => {
          playCue(open ? "back" : "enter");
          setOpen((v) => !v);
        }}
        title="Support Voltgeist (Ko-fi & EasySMX 10% Off Referral)"
        style={{
          height: 42,
          padding: "0 16px",
          borderRadius: 999,
          background:
            "linear-gradient(180deg, rgba(46, 24, 34, 0.86) 0%, rgba(25, 14, 21, 0.92) 100%)",
          backdropFilter: "blur(12px)",
          border: open
            ? "1px solid rgba(255, 117, 151, 0.72)"
            : "1px solid rgba(255, 117, 151, 0.38)",
          boxShadow:
            "0 8px 22px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.14)",
          color: "#FFF1F5",
          fontFamily: "var(--font-display)",
          fontSize: 13.5,
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          cursor: "pointer",
          whiteSpace: "nowrap",
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="#FF6B8B">
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
        <span>Support</span>
      </motion.button>

      {typeof document !== "undefined" ? createPortal(modal, document.body) : modal}
    </>
  );
}
