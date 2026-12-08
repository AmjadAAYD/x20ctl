import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  backend,
  type AgentRecommendation,
  type AgentResponse,
  type PlayerSlot,
} from "../../bridge";
import { playCue } from "../../audio";
import { useEscapeLayer } from "../../lib/escapeStack";
import {
  applyAgentPatchToStudioConfig,
  HORIZON_PHRASEBOOK_GROUPS,
  suggestAgentGhostSuffix,
} from "../../lib/agentPatch";
import type { StudioConfigState } from "../studio/studioConfig";
import type { PS5StudioCategory } from "./PS5StudioWorkspace";

function mapRecommendedTabToCategory(tab: string | null | undefined): PS5StudioCategory {
  const k = (tab ?? "").toLowerCase();
  if (k === "buttons") return "buttons";
  if (k === "curves") return "curves";
  if (k === "macros") return "macros";
  if (k === "haptics" || k === "vibration") return "haptics";
  if (k === "rgb") return "rgb";
  if (k === "screen") return "screen";
  if (k === "mouse") return "mouse";
  if (k === "pcmode") return "pcmode";
  if (k === "hardware" || k === "device" || k === "diagnostics") return "hardware";
  return "curves";
}

export interface HorizonAgentSharedProps {
  activeSlot: PlayerSlot | null;
  studioConfig: StudioConfigState;
  onUpdateConfig: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onOpenStudioCategory: (cat: PS5StudioCategory) => void;
  onSyncPcMode?: (enabled: boolean) => void;
  onSyncMouseMode?: (enabled: boolean) => void;
  onSyncAudioHaptics?: (enabled: boolean) => void;
  onSyncEcoMode?: (enabled: boolean) => void;
  initialPrompt?: string | null;
  onInitialPromptConsumed?: () => void;
  compact?: boolean;
  onAfterNavigate?: () => void;
}

/**
 * Shared Horizon-native Agent XCTL surface used inside both the Spatial Agent Spotlight
 * and the Control Center Agent card. Built around the 3,048-phrase offline Phrasebook,
 * 800-game catalog lookup, deterministic RGB color mixer, exact diff preview, and Undo.
 */
export function HorizonAgentSurface({
  activeSlot,
  studioConfig,
  onUpdateConfig,
  onOpenStudioCategory,
  onSyncPcMode,
  onSyncMouseMode,
  onSyncAudioHaptics,
  onSyncEcoMode,
  initialPrompt,
  onInitialPromptConsumed,
  compact = false,
  onAfterNavigate,
}: HorizonAgentSharedProps) {
  const [query, setQuery] = useState("");
  const [activeCatId, setActiveCatId] = useState<string>("games");
  const [response, setResponse] = useState<AgentResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<StudioConfigState | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const ghostSuffix = suggestAgentGhostSuffix(query);
  const currentGroup =
    HORIZON_PHRASEBOOK_GROUPS.find((g) => g.id === activeCatId) ?? HORIZON_PHRASEBOOK_GROUPS[0];

  async function runQuery(rawPrompt: string) {
    const prompt = rawPrompt.trim();
    playCue("button");
    setBusy(true);
    setErrorMsg(null);
    setAppliedNotice(null);
    try {
      const resp = await backend.askX20Agent(activeSlot?.slot_index ?? 1, prompt);
      setResponse(resp);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "Agent XCTL could not process that request."
      );
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim().length > 0) {
      setQuery(initialPrompt);
      void runQuery(initialPrompt);
      onInitialPromptConsumed?.();
    }
  }, [initialPrompt]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runQuery(query || "Help");
  }

  function handleApplyRecommendation(rec: AgentRecommendation) {
    playCue("enter");
    setErrorMsg(null);

    const isNavOnly =
      Boolean(rec.patch.open_tab) &&
      rec.patch.diff_badges.every((b) => b.toLowerCase().startsWith("open "));

    if (isNavOnly && rec.patch.open_tab) {
      onOpenStudioCategory(mapRecommendedTabToCategory(rec.patch.open_tab));
      onAfterNavigate?.();
      return;
    }

    const beforeSnapshot = studioConfig;
    const applied = applyAgentPatchToStudioConfig(studioConfig, rec.patch);
    setUndoSnapshot(beforeSnapshot);
    onUpdateConfig(() => applied.next);

    if (applied.sideEffects.pcMode !== undefined && applied.sideEffects.pcMode !== studioConfig.pcMode.enabled) {
      onSyncPcMode?.(applied.sideEffects.pcMode);
    }
    if (applied.sideEffects.mouseMode !== undefined && applied.sideEffects.mouseMode !== studioConfig.mouseMode.enabled) {
      onSyncMouseMode?.(applied.sideEffects.mouseMode);
    }
    if (
      applied.sideEffects.audioHaptics !== undefined &&
      applied.sideEffects.audioHaptics !== studioConfig.vibration.universalHaptics
    ) {
      onSyncAudioHaptics?.(applied.sideEffects.audioHaptics);
    }
    if (applied.sideEffects.ecoMode !== undefined && activeSlot && applied.sideEffects.ecoMode !== activeSlot.eco_mode) {
      onSyncEcoMode?.(applied.sideEffects.ecoMode);
    }

    if (applied.rgbChanged && activeSlot?.connected && activeSlot.has_rgb && !activeSlot.eco_mode) {
      const rgb = applied.next.rgb;
      void backend
        .bleApplyLightingFast(rgb.colorHex, rgb.mode, rgb.brightness)
        .catch(() => {});
    }

    if (applied.sideEffects.openTab) {
      onOpenStudioCategory(mapRecommendedTabToCategory(applied.sideEffects.openTab));
      onAfterNavigate?.();
      return;
    }

    setAppliedNotice(
      activeSlot?.connected
        ? `Applied "${rec.title}" (${rec.patch.diff_badges.length || 1} change${rec.patch.diff_badges.length === 1 ? "" : "s"}).`
        : `Staged "${rec.title}" in standby draft (will sync when controller connects).`
    );
  }

  function handleUndo() {
    if (!undoSnapshot) return;
    playCue("back");
    onUpdateConfig(() => undoSnapshot);
    if (activeSlot?.connected && activeSlot.has_rgb && !activeSlot.eco_mode) {
      const rgb = undoSnapshot.rgb;
      void backend
        .bleApplyLightingFast(rgb.colorHex, rgb.mode, rgb.brightness)
        .catch(() => {});
    }
    setUndoSnapshot(null);
    setAppliedNotice("Undid last Agent XCTL patch.");
  }

  const targetLabel = activeSlot
    ? `${activeSlot.display_name.replace(/^EasySMX\s+/i, "")} · ${
        activeSlot.connected ? activeSlot.transport_label : "Standby"
      }`
    : "Standby Draft · EasySMX X20 Pro";

  return (
    <div
      data-testid="horizon-agent-surface"
      style={{ display: "flex", flexDirection: "column", gap: compact ? 11 : 14 }}
    >
      {/* Header Row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            style={{
              width: 30,
              height: 30,
              borderRadius: 10,
              background:
                "linear-gradient(135deg, rgba(125, 211, 252, 0.24) 0%, rgba(168, 85, 247, 0.22) 100%)",
              border: "1px solid rgba(186, 230, 253, 0.34)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#E0F2FE",
              flexShrink: 0,
            }}
          >
            <AgentSparkleIcon size={15} />
          </span>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: compact ? 16 : 18.5,
                  fontWeight: 700,
                  color: "#F8FAFC",
                }}
              >
                Agent XCTL
              </span>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "rgba(56, 189, 248, 0.14)",
                  border: "1px solid rgba(125, 211, 252, 0.32)",
                  color: "#BAE6FD",
                }}
              >
                Offline Phrasebook
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: "rgba(203, 213, 225, 0.72)", marginTop: 1 }}>
              {targetLabel} · Safe Write Policy (OTA 0x1D Blocked)
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {undoSnapshot && (
            <button
              type="button"
              data-testid="agent-undo-btn"
              onClick={handleUndo}
              className="ps5-chip"
              style={{
                height: 28,
                padding: "0 12px",
                fontSize: 11.5,
                borderColor: "rgba(251, 191, 36, 0.45)",
                color: "#FDE68A",
              }}
            >
              Undo Patch
            </button>
          )}
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              color: "#6EE7B7",
              padding: "3px 9px",
              borderRadius: 999,
              background: "rgba(16, 185, 129, 0.12)",
              border: "1px solid rgba(52, 211, 153, 0.28)",
            }}
          >
            Local · Zero Cloud
          </span>
        </div>
      </div>

      {/* Spotlight Command Input with Inline Tab Ghost Autocomplete */}
      <form onSubmit={handleSubmit} style={{ display: "flex", gap: 8 }}>
        <div
          style={{
            position: "relative",
            flex: 1,
            height: 42,
            borderRadius: 14,
            background: "rgba(6, 10, 22, 0.84)",
            border: "1px solid rgba(186, 230, 253, 0.26)",
            display: "flex",
            alignItems: "center",
            overflow: "hidden",
          }}
        >
          {/* Ghost inline completion mirror */}
          {ghostSuffix && (
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                padding: "0 14px",
                display: "flex",
                alignItems: "center",
                fontSize: 13.5,
                fontFamily: "inherit",
                pointerEvents: "none",
                whiteSpace: "pre",
                overflow: "hidden",
              }}
            >
              <span style={{ color: "transparent" }}>{query}</span>
              <span style={{ color: "rgba(148, 163, 184, 0.56)" }}>{ghostSuffix}</span>
            </div>
          )}

          <input
            ref={inputRef}
            data-testid="horizon-agent-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Tab" && ghostSuffix) {
                e.preventDefault();
                setQuery(query + ghostSuffix);
              }
            }}
            placeholder='Try "Tune for Rocket League", "Make my lights dark teal", "Swap A and B"...'
            style={{
              position: "relative",
              zIndex: 1,
              width: "100%",
              height: "100%",
              padding: "0 14px",
              border: "none",
              background: "transparent",
              color: "#FFFFFF",
              fontSize: 13.5,
              outline: "none",
            }}
          />

          {ghostSuffix && (
            <span
              style={{
                position: "relative",
                zIndex: 2,
                marginRight: 10,
                fontSize: 10,
                fontWeight: 700,
                padding: "2px 6px",
                borderRadius: 6,
                background: "rgba(255,255,255,0.08)",
                color: "rgba(203, 213, 225, 0.72)",
                flexShrink: 0,
              }}
            >
              Tab
            </span>
          )}
        </div>

        <button
          type="submit"
          data-testid="horizon-agent-submit"
          disabled={busy}
          className="ps5-frosted-pill-primary"
          style={{ height: 42, padding: "0 20px", fontSize: 13 }}
        >
          {busy ? "Thinking..." : "Ask"}
        </button>
      </form>

      {/* Phrasebook Category Pills */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {HORIZON_PHRASEBOOK_GROUPS.map((group) => {
          const active = group.id === activeCatId;
          return (
            <button
              key={group.id}
              type="button"
              data-testid={`agent-cat-${group.id}`}
              onClick={() => {
                playCue("nav");
                setActiveCatId(group.id);
              }}
              className="ps5-chip"
              style={{
                height: 28,
                padding: "0 12px",
                fontSize: 11.5,
                fontWeight: active ? 700 : 500,
                background: active ? "rgba(255, 255, 255, 0.18)" : "rgba(255, 255, 255, 0.05)",
                borderColor: active ? "rgba(255, 255, 255, 0.42)" : "rgba(255, 255, 255, 0.11)",
                color: active ? "#FFFFFF" : "rgba(226, 232, 240, 0.78)",
              }}
            >
              {group.label}
            </button>
          );
        })}
      </div>

      {/* Interactive Phrasebook Quick Cards (Controller & Mouse 1-Click) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: compact ? "repeat(3, minmax(0, 1fr))" : "repeat(3, minmax(0, 1fr))",
          gap: 8,
        }}
      >
        {currentGroup.items.slice(0, compact ? 3 : 6).map((item) => (
          <button
            key={item.label}
            type="button"
            data-testid={`agent-phrase-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
            onClick={() => {
              setQuery(item.prompt);
              void runQuery(item.prompt);
            }}
            className="hz-card-tile"
            style={{
              padding: compact ? "9px 11px" : "10px 12px",
              borderRadius: 13,
              textAlign: "left",
              display: "flex",
              flexDirection: "column",
              gap: 3,
            }}
          >
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "#F8FAFC" }}>{item.label}</span>
            <span
              style={{
                fontSize: 11,
                color: "rgba(198, 212, 232, 0.68)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {item.hint}
            </span>
          </button>
        ))}
      </div>

      {/* Error State (Never Silent) */}
      {errorMsg && (
        <div
          data-testid="horizon-agent-error"
          style={{
            padding: "10px 14px",
            borderRadius: 14,
            background: "rgba(244, 63, 94, 0.14)",
            border: "1px solid rgba(251, 113, 133, 0.36)",
            color: "#FECDD3",
            fontSize: 12.5,
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Structured Response & Diff Preview Card */}
      {response && (
        <div
          data-testid="horizon-agent-response"
          style={{
            padding: compact ? "12px 14px" : "15px 16px",
            borderRadius: 18,
            background: "rgba(12, 18, 34, 0.78)",
            border: "1px solid rgba(186, 230, 253, 0.20)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: "#F8FAFC", lineHeight: 1.4 }}>
                {response.reply}
              </div>
              {response.recap && (
                <div style={{ fontSize: 11.5, color: "rgba(198, 212, 232, 0.72)", marginTop: 3 }}>
                  {response.recap}
                </div>
              )}
            </div>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                padding: "3px 8px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.07)",
                color: "#93C5FD",
                flexShrink: 0,
              }}
            >
              {response.matched_source}
            </span>
          </div>

          {response.recommendations.slice(0, compact ? 1 : 2).map((rec) => (
            <div
              key={rec.id}
              data-testid="horizon-agent-rec-card"
              style={{
                padding: "11px 13px",
                borderRadius: 14,
                background: "rgba(255, 255, 255, 0.045)",
                border: "1px solid rgba(255, 255, 255, 0.10)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  {rec.patch.rgb_color_hex && (
                    <span
                      data-testid="agent-rgb-swatch"
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: "50%",
                        backgroundColor: rec.patch.rgb_color_hex,
                        boxShadow: `0 0 10px ${rec.patch.rgb_color_hex}`,
                        border: "1px solid rgba(255,255,255,0.45)",
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF" }}>{rec.title}</span>
                </div>

                <div style={{ display: "flex", gap: 7, flexShrink: 0 }}>
                  <button
                    type="button"
                    data-testid="horizon-agent-apply-btn"
                    onClick={() => handleApplyRecommendation(rec)}
                    className="ps5-frosted-pill-primary"
                    style={{ height: 32, padding: "0 15px", fontSize: 12 }}
                  >
                    {rec.patch.open_tab && rec.patch.diff_badges.length <= 1 ? "Open View" : "Apply Safe Patch"}
                  </button>
                  <button
                    type="button"
                    data-testid="horizon-agent-open-studio-btn"
                    onClick={() => {
                      playCue("nav");
                      onOpenStudioCategory(mapRecommendedTabToCategory(rec.patch.recommended_tab));
                      onAfterNavigate?.();
                    }}
                    className="ps5-chip"
                    style={{ height: 32, padding: "0 12px", fontSize: 11.5 }}
                  >
                    Open Studio
                  </button>
                </div>
              </div>

              <div style={{ fontSize: 12, color: "rgba(216, 228, 246, 0.78)" }}>{rec.summary}</div>

              {rec.patch.diff_badges.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {rec.patch.diff_badges.map((badge) => (
                    <span
                      key={badge}
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "3px 9px",
                        borderRadius: 999,
                        background: "rgba(56, 189, 248, 0.14)",
                        border: "1px solid rgba(125, 211, 252, 0.28)",
                        color: "#E0F2FE",
                      }}
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              )}

              {rec.safety_checks.length > 0 && (
                <div style={{ fontSize: 10.5, color: "#6EE7B7" }}>
                  {rec.safety_checks.join(" · ")}
                </div>
              )}
            </div>
          ))}

          {response.recommendations.length === 0 && response.suggestions.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {response.suggestions.slice(0, 5).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setQuery(s);
                    void runQuery(s);
                  }}
                  className="ps5-chip"
                  style={{ height: 26, padding: "0 10px", fontSize: 11 }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {appliedNotice && (
        <div
          data-testid="horizon-agent-applied-notice"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 13px",
            borderRadius: 12,
            background: "rgba(16, 185, 129, 0.14)",
            border: "1px solid rgba(52, 211, 153, 0.34)",
            fontSize: 12,
            fontWeight: 600,
            color: "#A7F3D0",
          }}
        >
          <span>{appliedNotice}</span>
        </div>
      )}
    </div>
  );
}

interface HorizonAgentSpotlightProps extends HorizonAgentSharedProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Horizon Spatial Agent XCTL Spotlight Sheet:
 * Console-native liquid-glass command sheet replacing Apex's small corner chat popup.
 */
export function HorizonAgentSpotlight({
  open,
  onClose,
  ...shared
}: HorizonAgentSpotlightProps) {
  useEscapeLayer(open, () => {
    playCue("back");
    onClose();
  });

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="horizon-agent-spotlight-backdrop"
          data-testid="horizon-agent-spotlight"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => {
            playCue("back");
            onClose();
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 138,
            background: "rgba(4, 8, 18, 0.64)",
            backdropFilter: "blur(14px)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            paddingTop: 84,
            paddingLeft: 24,
            paddingRight: 24,
            paddingBottom: 24,
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.965 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="ps5-glass-sheet scroll-clean"
            style={{
              width: "min(780px, 95vw)",
              maxHeight: "calc(100vh - 124px)",
              overflowY: "auto",
              padding: "20px 22px",
              borderRadius: 24,
              border: "1px solid rgba(186, 230, 253, 0.22)",
              boxShadow: "0 26px 64px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
            }}
          >
            <HorizonAgentSurface {...shared} onAfterNavigate={onClose} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function AgentSparkleIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
    </svg>
  );
}
