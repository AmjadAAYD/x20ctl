import { motion } from "framer-motion";
import { backend } from "../bridge";
import { playCue } from "../audio";

export const SUPPORT_KOFI_URL = "https://ko-fi.com/x20ctl";
export const SUPPORT_REFERRAL_URL = "https://www.easysmx.com/?ref=X20CTL";
export const GITHUB_REPO_URL = "https://github.com/AmjadAAYD/voltgeist";
export const GITHUB_ISSUES_URL = "https://github.com/AmjadAAYD/voltgeist/issues/new";

interface SupportPopoverProps {
  onClose: () => void;
  style?: React.CSSProperties;
}

export function SupportPopover({ onClose, style }: SupportPopoverProps) {
  const openLink = (url: string) => {
    playCue("enter");
    void backend.openExternalUrl(url).catch(() => {});
    onClose();
  };

  return (
    <motion.div
      data-testid="support-popover"
      initial={{ opacity: 0, y: -6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.97 }}
      transition={{ duration: 0.14 }}
      style={{
        width: 344,
        borderRadius: 18,
        padding: "10px 10px",
        background: "linear-gradient(180deg, #0A1428 0%, #070F20 100%)",
        border: "1px solid rgba(115, 160, 235, 0.34)",
        boxShadow: "0 20px 56px rgba(0, 0, 0, 0.62)",
        display: "flex",
        flexDirection: "column",
        ...style,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        data-testid="support-kofi-btn"
        onClick={() => openLink(SUPPORT_KOFI_URL)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "12px 12px",
          borderRadius: 12,
          background: "transparent",
          border: "none",
          textAlign: "left",
          cursor: "pointer",
          color: "#FFFFFF",
          transition: "background 140ms ease",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = "rgba(255, 255, 255, 0.06)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = "transparent";
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 12,
            background: "rgba(255, 92, 128, 0.14)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#FF5D87">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
        </div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#FFFFFF" }}>
            Buy Me a Coffee (Ko-fi)
          </div>
          <div style={{ fontSize: 12.5, color: "#9BB0CC", marginTop: 2 }}>
            Support Voltgeist development
          </div>
        </div>
      </button>

      <div
        style={{
          height: 1,
          margin: "4px 12px",
          background: "rgba(138, 175, 235, 0.16)",
        }}
      />

      <button
        type="button"
        data-testid="support-referral-btn"
        onClick={() => openLink(SUPPORT_REFERRAL_URL)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "12px 12px",
          borderRadius: 12,
          background: "transparent",
          border: "none",
          textAlign: "left",
          cursor: "pointer",
          color: "#FFFFFF",
          transition: "background 140ms ease",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = "rgba(255, 255, 255, 0.06)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = "transparent";
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 12,
            background: "rgba(16, 185, 129, 0.14)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#34D399"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" />
            <circle cx="7" cy="7" r="1.5" fill="#34D399" />
          </svg>
        </div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#FFFFFF" }}>
            Use My EasySMX Referral (10% Off)
          </div>
          <div style={{ fontSize: 12.5, color: "#9BB0CC", marginTop: 2 }}>
            Get 10% off controllers while supporting us
          </div>
        </div>
      </button>
    </motion.div>
  );
}
