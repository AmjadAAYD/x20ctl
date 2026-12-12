import { useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { backend, type IdentityVaultProfile } from "../bridge";
import { playCue } from "../audio";
import { tr } from "../i18n";
import { useEscapeLayer } from "../lib/escapeStack";

export const HANDLE_PROMPT_NEVER_KEY = "voltgeist_handle_prompt_never_v1";
export const HANDLE_PROMPT_SNOOZE_UNTIL_KEY = "voltgeist_handle_prompt_snooze_until_v1";
export const HANDLE_PROMPT_SNOOZE_MS = 2 * 24 * 60 * 60 * 1000; // 2 days

export function shouldShowHandleClaimPrompt(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("testHandlePrompt") === "1") return true;
    if (window.localStorage.getItem(HANDLE_PROMPT_NEVER_KEY) === "1") return false;
    const snoozeUntil = Number(window.localStorage.getItem(HANDLE_PROMPT_SNOOZE_UNTIL_KEY) || "0");
    if (Number.isFinite(snoozeUntil) && Date.now() < snoozeUntil) return false;
    return true;
  } catch {
    return false;
  }
}

interface HandleClaimPromptModalProps {
  language: string;
  onClaimed: (identity: IdentityVaultProfile) => void;
  onOpenCommunity: () => void;
  onClose: () => void;
}

export function HandleClaimPromptModal({
  language,
  onClaimed,
  onOpenCommunity,
  onClose,
}: HandleClaimPromptModalProps) {
  const [handleInput, setHandleInput] = useState("");
  const [dontRemind, setDontRemind] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dismissWithPreference = () => {
    playCue("back");
    try {
      if (dontRemind) {
        window.localStorage.setItem(HANDLE_PROMPT_NEVER_KEY, "1");
        window.localStorage.removeItem(HANDLE_PROMPT_SNOOZE_UNTIL_KEY);
      } else {
        window.localStorage.setItem(
          HANDLE_PROMPT_SNOOZE_UNTIL_KEY,
          String(Date.now() + HANDLE_PROMPT_SNOOZE_MS)
        );
      }
    } catch {
      // ignore storage errors
    }
    onClose();
  };

  useEscapeLayer(true, dismissWithPreference);

  async function handleClaimClick() {
    const clean = handleInput.trim().replace(/^@+/, "");
    if (!clean) {
      playCue("enter");
      onClose();
      onOpenCommunity();
      return;
    }
    if (clean.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(clean)) {
      setErrorMsg("Use 3 to 24 letters, numbers, underscores, hyphens, or dots.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    playCue("enter");
    try {
      const profile = await backend.communityClaimHandle(clean);
      playCue("success");
      onClaimed(profile);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const modal = (
    <div
      data-testid="handle-claim-prompt-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr(language, "handle_prompt_title")}
      onClick={dismissWithPreference}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 188,
        backgroundColor: "rgba(3, 6, 15, 0.78)",
        backdropFilter: "blur(16px)",
        display: "grid",
        placeItems: "center",
        padding: 24,
      }}
    >
      <motion.div
        className="ps5-gloss-panel"
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(520px, 100%)",
          padding: "28px 30px",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span className="ps5-status-indicator">
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                backgroundColor: "#60A5FA",
                boxShadow: "0 0 8px rgba(96, 165, 250, 0.85)",
              }}
            />
            Voltgeist Identity
          </span>
        </div>

        <div>
          <h2
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontSize: 25,
              fontWeight: 500,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
              lineHeight: 1.2,
            }}
          >
            {tr(language, "handle_prompt_title")}
          </h2>
          <p
            style={{
              margin: "8px 0 0",
              fontSize: 14,
              color: "rgba(218, 228, 245, 0.8)",
              lineHeight: 1.55,
            }}
          >
            {tr(language, "handle_prompt_body")}
          </p>
        </div>

        <div
          className="ps5-gloss-tile"
          style={{
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <label
            htmlFor="handle-claim-popup-input"
            style={{ fontSize: 12, fontWeight: 600, color: "rgba(205, 220, 245, 0.84)" }}
          >
            Choose your @handle (optional right now)
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: "rgba(180, 204, 240, 0.72)" }}>@</span>
            <input
              id="handle-claim-popup-input"
              data-testid="handle-prompt-input"
              type="text"
              value={handleInput}
              onChange={(e) => {
                setHandleInput(e.target.value);
                setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleClaimClick();
                }
              }}
              placeholder="your_gamertag"
              maxLength={24}
              style={{
                flex: 1,
                height: 38,
                padding: "0 12px",
                borderRadius: 10,
                border: "1px solid rgba(255, 255, 255, 0.16)",
                background: "rgba(4, 8, 18, 0.56)",
                color: "#FFFFFF",
                fontSize: 14,
                outline: "none",
              }}
            />
          </div>
          {errorMsg && (
            <div style={{ fontSize: 12, color: "#FDA4AF" }}>{errorMsg}</div>
          )}
        </div>

        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            cursor: "pointer",
            fontSize: 13,
            color: "rgba(210, 224, 244, 0.82)",
            userSelect: "none",
          }}
        >
          <input
            type="checkbox"
            data-testid="handle-prompt-dont-remind"
            checked={dontRemind}
            onChange={(e) => {
              playCue("nav");
              setDontRemind(e.target.checked);
            }}
            style={{ width: 16, height: 16, accentColor: "#60A5FA", cursor: "pointer" }}
          />
          <span>{tr(language, "handle_prompt_dont_remind")}</span>
        </label>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 10,
            flexWrap: "wrap",
            marginTop: 4,
          }}
        >
          <button
            type="button"
            data-testid="handle-prompt-no-btn"
            onClick={dismissWithPreference}
            className="ps5-frosted-pill"
            style={{ height: 42, padding: "0 20px", fontSize: 13.5 }}
          >
            {tr(language, "handle_prompt_no")}
          </button>
          <button
            type="button"
            data-testid="handle-prompt-community-btn"
            onClick={() => {
              playCue("nav");
              onClose();
              onOpenCommunity();
            }}
            className="ps5-frosted-pill"
            style={{ height: 42, padding: "0 18px", fontSize: 13.5 }}
          >
            {tr(language, "handle_prompt_community")}
          </button>
          <button
            type="button"
            disabled={busy}
            data-testid="handle-prompt-claim-btn"
            onClick={() => void handleClaimClick()}
            className="ps5-frosted-pill-primary"
            style={{ height: 42, padding: "0 24px", fontSize: 14 }}
          >
            {busy ? "Claiming..." : tr(language, "handle_prompt_claim")}
          </button>
        </div>
      </motion.div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
