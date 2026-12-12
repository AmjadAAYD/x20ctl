import { useState } from "react";
import { createPortal } from "react-dom";
import { backend, type UpdateInstallResult, type UpdateRelease } from "../bridge";
import { playCue } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";

interface UpdateFlowModalProps {
  release: UpdateRelease;
  currentVersion: string;
  onClose: () => void;
  variant?: "v027" | "ps5";
}

function cleanMarkdownLine(line: string): string {
  return line
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]{1,2}/g, "")
    .trim();
}

export function UpdateFlowModal({
  release,
  currentVersion,
  onClose,
  variant = "ps5",
}: UpdateFlowModalProps) {
  const [phase, setPhase] = useState<"confirm" | "downloading" | "done" | "failed">("confirm");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<UpdateInstallResult | null>(null);

  useEscapeLayer(phase !== "downloading", onClose);

  async function handleConfirmDownload() {
    playCue("enter");
    setPhase("downloading");
    setProgress(12);

    const ticker = window.setInterval(() => {
      setProgress((p) => (p < 88 ? p + Math.max(2, Math.round((90 - p) * 0.16)) : p));
    }, 220);

    try {
      const res = await backend.installGitHubUpdate(release);
      window.clearInterval(ticker);
      setResult(res);
      if (res.ok) {
        setProgress(100);
        setPhase("done");
        playCue("success");
      } else {
        setPhase("failed");
        playCue("error");
      }
    } catch (err) {
      window.clearInterval(ticker);
      setResult({
        ok: false,
        installed_version: null,
        sha256_verified: false,
        restart_ready: false,
        message: err instanceof Error ? err.message : String(err),
      });
      setPhase("failed");
      playCue("error");
    }
  }

  async function handleRestart() {
    playCue("enter");
    try {
      await backend.restartAfterUpdate();
    } catch {
      onClose();
    }
  }

  const lines = release.changelog
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);

  const modal = (
    <div
      data-testid="update-flow-modal"
      role="dialog"
      aria-modal="true"
      aria-label="In-app GitHub update"
      onClick={() => {
        if (phase !== "downloading") {
          playCue("back");
          onClose();
        }
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 155,
        background: "rgba(3, 7, 18, 0.84)",
        backdropFilter: "blur(14px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={variant === "ps5" ? "ps5-blade fx-fwoosh-in" : "ds-glass fx-fwoosh-in"}
        style={{
          width: "min(620px, 100%)",
          padding: "26px 28px",
          border: "1px solid rgba(125, 182, 255, 0.45)",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.1em",
                color: "#7DB6FF",
                textTransform: "uppercase",
              }}
            >
              GITHUB IN-APP UPDATE · AMJADAAYD/VOLTGEIST
            </div>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: 24, fontWeight: 700, marginTop: 3 }}>
              {release.title}
            </h2>
            <div style={{ fontSize: 12.5, color: "rgba(255,255,255,0.64)", marginTop: 2 }}>
              Current: V{currentVersion} -&gt; New: V{release.version}
              {release.exe_size > 0
                ? ` · ${(release.exe_size / (1024 * 1024)).toFixed(1)} MB`
                : ""}
              {release.sums_url ? " · SHA256SUMS.txt verified" : ""}
            </div>
          </div>

          {phase !== "downloading" && (
            <button
              type="button"
              onClick={() => {
                playCue("back");
                onClose();
              }}
              className={variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm"}
            >
              Close
            </button>
          )}
        </div>

        {phase === "confirm" && (
          <>
            <div
              className="scroll-clean"
              style={{
                maxHeight: 260,
                padding: "12px 14px",
                borderRadius: 12,
                background: "rgba(5, 10, 24, 0.65)",
                border: "1px solid rgba(255,255,255,0.10)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: "#9BD0FF", letterSpacing: "0.08em" }}>
                CHANGELOG
              </div>
              {lines.length === 0 ? (
                <div style={{ fontSize: 13.5, color: "rgba(255,255,255,0.75)" }}>
                  Bug fixes and stability improvements.
                </div>
              ) : (
                lines.map((line, i) => {
                  if (line.startsWith("### ") || line.startsWith("## ")) {
                    return (
                      <div
                        key={i}
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          color: "#FFFFFF",
                          marginTop: i === 0 ? 2 : 8,
                        }}
                      >
                        {cleanMarkdownLine(line.replace(/^#+\s*/, ""))}
                      </div>
                    );
                  }
                  if (line.startsWith("- ") || line.startsWith("* ")) {
                    return (
                      <div
                        key={i}
                        style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", lineHeight: 1.45 }}
                      >
                        • {cleanMarkdownLine(line.slice(2))}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={i}
                      style={{ fontSize: 13, color: "rgba(255,255,255,0.76)", lineHeight: 1.45 }}
                    >
                      {cleanMarkdownLine(line)}
                    </div>
                  );
                })
              )}
            </div>

            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.72)" }}>
              Download and install <strong>{release.exe_name}</strong> directly from GitHub now? No
              manual uninstall required.
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                data-testid="update-no-btn"
                onClick={() => {
                  playCue("back");
                  onClose();
                }}
                className={variant === "ps5" ? "ps5-frosted-pill" : "x20-btn"}
                style={{ height: 40, padding: "0 20px", fontSize: 13.5 }}
              >
                No, later
              </button>
              <button
                type="button"
                data-testid="update-yes-btn"
                onClick={() => void handleConfirmDownload()}
                className={variant === "ps5" ? "ps5-frosted-pill-primary" : "x20-btn-primary"}
                style={{ height: 40, padding: "0 24px", fontSize: 13.5 }}
              >
                Yes, Download &amp; Install
              </button>
            </div>
          </>
        )}

        {phase === "downloading" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "8px 0" }}>
            <div style={{ fontSize: 14, color: "rgba(255,255,255,0.86)" }}>
              Downloading from GitHub and verifying SHA-256 checksum before replacing the executable...
            </div>
            <div
              style={{
                height: 10,
                borderRadius: 999,
                background: "rgba(255,255,255,0.12)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${progress}%`,
                  height: "100%",
                  borderRadius: 999,
                  background: "linear-gradient(90deg, #3D8BFF 0%, #56BEFF 100%)",
                  transition: "width 200ms ease",
                }}
              />
            </div>
            <div style={{ fontSize: 12.5, color: "#9BD0FF", fontWeight: 600 }}>{progress}%</div>
          </div>
        )}

        {phase === "done" && result && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                background: "rgba(52, 211, 153, 0.14)",
                border: "1px solid rgba(52, 211, 153, 0.4)",
                color: "#6EE7B7",
                fontSize: 13.5,
                lineHeight: 1.45,
              }}
            >
              {result.message}
              {result.sha256_verified ? " (SHA-256 verified)" : ""}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={onClose}
                className={variant === "ps5" ? "ps5-frosted-pill" : "x20-btn"}
                style={{ height: 40, padding: "0 18px", fontSize: 13.5 }}
              >
                Restart Next Launch
              </button>
              <button
                type="button"
                onClick={() => void handleRestart()}
                className={variant === "ps5" ? "ps5-frosted-pill-primary" : "x20-btn-primary"}
                style={{ height: 40, padding: "0 22px", fontSize: 13.5 }}
              >
                Restart Now
              </button>
            </div>
          </div>
        )}

        {phase === "failed" && result && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                background: "rgba(255, 92, 122, 0.14)",
                border: "1px solid rgba(255, 92, 122, 0.42)",
                color: "#FDA4AF",
                fontSize: 13.5,
                lineHeight: 1.45,
              }}
            >
              {result.message}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={onClose}
                className={variant === "ps5" ? "ps5-frosted-pill" : "x20-btn"}
                style={{ height: 38, padding: "0 18px", fontSize: 13 }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDownload()}
                className={variant === "ps5" ? "ps5-frosted-pill-primary" : "x20-btn-primary"}
                style={{ height: 38, padding: "0 20px", fontSize: 13 }}
              >
                Try Again
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
