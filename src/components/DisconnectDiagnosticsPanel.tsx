import { useEffect, useState } from "react";
import { backend, type DisconnectWatchdogSnapshot } from "../bridge";
import { playCue } from "../audio";

function formatClockTime(epochSecs: number): string {
  try {
    return new Date(epochSecs * 1000).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return String(epochSecs);
  }
}

function statusColors(status: string): { accent: string; fg: string; badge: string } {
  if (status === "warning") {
    return {
      accent: "#F59E0B",
      fg: "#FCD34D",
      badge: "Warning",
    };
  }
  if (status === "ok") {
    return {
      accent: "#34D399",
      fg: "#6EE7B7",
      badge: "OK",
    };
  }
  return {
    accent: "#7DD3FC",
    fg: "#BAE6FD",
    badge: "Info",
  };
}

/**
 * Live Controller Disconnect Watchdog ("Black Box" Flight Recorder) & Windows USB Power Audit.
 * Tracks USB PnP presence + XInput continuity simultaneously to diagnose mid-game disconnects
 * on high-polling controllers like GameSir G7 Pro 8K, Cyclone 2, and EasySMX pads.
 */
export function DisconnectDiagnosticsPanel() {
  const [snap, setSnap] = useState<DisconnectWatchdogSnapshot | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void backend
      .getDisconnectWatchdogStatus()
      .then((s) => {
        if (alive) setSnap(s);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Poll live watchdog telemetry every 2s only while armed and visible
  useEffect(() => {
    if (!snap?.monitoring) return;
    let alive = true;
    const id = window.setInterval(() => {
      if (!alive || document.hidden) return;
      void backend
        .getDisconnectWatchdogStatus()
        .then((s) => {
          if (alive) setSnap(s);
        })
        .catch(() => {});
    }, 2000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [snap?.monitoring]);

  const handleToggleWatchdog = async () => {
    playCue("button");
    const nextEnabled = !Boolean(snap?.monitoring);
    try {
      const next = await backend.setDisconnectWatchdogMonitoring(nextEnabled);
      setSnap(next);
      // Automatically run a power audit the first time the user arms the watchdog
      if (nextEnabled && !next.last_audit_epoch) {
        setAuditing(true);
        try {
          const audited = await backend.runDisconnectPowerAudit();
          setSnap(audited);
        } finally {
          setAuditing(false);
        }
      }
    } catch {
      // ignore transient error
    }
  };

  const handleRunAudit = async () => {
    playCue("enter");
    setAuditing(true);
    try {
      const next = await backend.runDisconnectPowerAudit();
      setSnap(next);
    } finally {
      setAuditing(false);
    }
  };

  const handleClearLog = async () => {
    playCue("back");
    try {
      setSnap(await backend.clearDisconnectWatchdogEvents());
    } catch {
      // ignore
    }
  };

  const handleExport = async () => {
    playCue("enter");
    try {
      const res = await backend.exportDisconnectReport();
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(res.content).catch(() => {});
      }
      setExportNote(`Copied report to clipboard & saved to ${res.saved_path}`);
      window.setTimeout(() => setExportNote(null), 5500);
    } catch {
      setExportNote("Could not export diagnostic report.");
      window.setTimeout(() => setExportNote(null), 3500);
    }
  };

  const armed = Boolean(snap?.monitoring);

  return (
    <div
      data-testid="disconnect-diagnostics-panel"
      className="ps5-gloss-panel"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 18,
        padding: "22px 24px",
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <h3
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 19,
                fontWeight: 500,
                color: "#FFFFFF",
                margin: 0,
              }}
            >
              Disconnect &amp; Power-Drop Watchdog
            </h3>
            <span
              data-testid="watchdog-status-pill"
              className="ps5-status-indicator"
              style={{ height: 26, fontSize: 11.5 }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  background: armed
                    ? snap?.currently_dropped
                      ? "#FB7185"
                      : "#34D399"
                    : "rgba(203, 213, 225, 0.55)",
                  boxShadow: armed
                    ? snap?.currently_dropped
                      ? "0 0 8px rgba(251, 113, 133, 0.9)"
                      : "0 0 8px rgba(52, 211, 153, 0.85)"
                    : "none",
                }}
              />
              {armed
                ? snap?.currently_dropped
                  ? "DROP DETECTED"
                  : "ARMED · LIVE"
                : "STANDBY"}
            </span>
          </div>
          <p
            style={{
              margin: "5px 0 0",
              fontSize: 13,
              color: "rgba(202, 220, 236, 0.72)",
              lineHeight: 1.48,
            }}
          >
            Separates USB port / power resets from wireless 2.4 GHz RF drops, firmware reboots, and
            battery sags on 8000 Hz &amp; wireless pads (G7 Pro 8K, Cyclone 2, EasySMX).
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            data-testid="watchdog-toggle-btn"
            onClick={() => void handleToggleWatchdog()}
            className={armed ? "ps5-frosted-pill" : "ps5-frosted-pill-primary"}
            style={{ height: 38, padding: "0 18px", fontSize: 13 }}
          >
            {armed ? "Stop Watchdog" : "Start Watchdog"}
          </button>
          <button
            type="button"
            data-testid="watchdog-audit-btn"
            onClick={() => void handleRunAudit()}
            disabled={auditing}
            className="ps5-frosted-pill"
            style={{ height: 38, padding: "0 16px", fontSize: 13 }}
          >
            {auditing ? "Auditing USB..." : "Run USB Power Audit"}
          </button>
          <button
            type="button"
            data-testid="watchdog-export-btn"
            onClick={() => void handleExport()}
            className="ps5-frosted-pill"
            style={{ height: 38, padding: "0 14px", fontSize: 12.5 }}
          >
            Copy Report
          </button>
          {(snap?.events.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => void handleClearLog()}
              className="ps5-frosted-pill"
              style={{ height: 38, padding: "0 12px", fontSize: 12.5 }}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {exportNote && (
        <div
          className="ps5-gloss-subpanel"
          style={{
            padding: "9px 14px",
            fontSize: 12.5,
            color: "#A7F3D0",
          }}
        >
          {exportNote}
        </div>
      )}

      {/* Telemetry Stat Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 10,
        }}
      >
        {[
          {
            label: "Mid-Game Drops",
            value: String(snap?.total_drops ?? 0),
            accent: (snap?.total_drops ?? 0) > 0 ? "#FDA4AF" : "#6EE7B7",
          },
          {
            label: "Micro-Stalls (>250ms)",
            value: String(snap?.micro_stalls_over_250ms ?? 0),
            accent: (snap?.micro_stalls_over_250ms ?? 0) > 0 ? "#FCD34D" : "#E2E8F0",
          },
          {
            label: "Max Packet Gap",
            value: `${snap?.max_packet_gap_ms ?? 0} ms`,
            accent: "#E2E8F0",
          },
          {
            label: "USB Selective Suspend",
            value:
              snap?.usb_selective_suspend_ac === true
                ? "ENABLED (Risk)"
                : snap?.usb_selective_suspend_ac === false
                  ? "Disabled (OK)"
                  : "Run Audit",
            accent:
              snap?.usb_selective_suspend_ac === true
                ? "#FCD34D"
                : snap?.usb_selective_suspend_ac === false
                  ? "#6EE7B7"
                  : "#94A3B8",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            style={{
              padding: "10px 14px",
              borderRadius: 12,
              background: "rgba(14, 24, 36, 0.65)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
            }}
          >
            <div style={{ fontSize: 11, color: "rgba(186, 206, 224, 0.68)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
              {stat.label}
            </div>
            <div style={{ marginTop: 4, fontSize: 15, fontWeight: 700, color: stat.accent }}>
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Windows USB Power & 8K Audit Results */}
      {snap && snap.audit_checks.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "rgba(210, 224, 245, 0.72)" }}>
            Windows USB Power &amp; Host Audit
          </div>
          {snap.audit_checks.map((c) => {
            const palette = statusColors(c.status);
            return (
              <div
                key={c.id}
                className="ps5-gloss-subpanel"
                style={{
                  padding: "12px 16px",
                  borderLeft: `3px solid ${palette.accent}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: "#FFFFFF" }}>{c.label}</span>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: palette.fg,
                    }}
                  >
                    {palette.badge}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: "rgba(226, 238, 248, 0.88)" }}>{c.detail}</div>
                <div style={{ fontSize: 12, color: "rgba(196, 218, 236, 0.72)" }}>
                  Fix: {c.recommendation}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recorded Mid-Game Disconnect Timeline */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "rgba(210, 224, 245, 0.72)" }}>
          Mid-Game Disconnect Timeline ({snap?.events.length ?? 0})
        </div>
        {!snap || snap.events.length === 0 ? (
          <div
            className="ps5-gloss-subpanel"
            style={{
              padding: "14px 16px",
              fontSize: 13,
              color: "rgba(196, 216, 234, 0.74)",
            }}
          >
            {armed
              ? "Watching live USB PnP & XInput packets in the background. Leave Voltgeist open or minimized to tray while playing; any disconnect/reconnect will be captured with exact cause."
              : "Click 'Start Watchdog' before launching a game to capture mid-game disconnects, offline duration, and whether the USB receiver reset or stayed online."}
          </div>
        ) : (
          snap.events.map((ev) => (
            <div
              key={ev.id}
              className="ps5-gloss-subpanel"
              style={{
                padding: "13px 16px",
                borderLeft: "3px solid #FB7185",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: "#FFFFFF" }}>
                    {ev.controller_name}
                  </span>
                  <span style={{ fontSize: 12, color: "#FDA4AF", fontWeight: 600 }}>
                    Offline {(ev.offline_duration_ms / 1000).toFixed(1)}s
                  </span>
                  <span style={{ fontSize: 11.5, color: "rgba(196, 216, 234, 0.65)" }}>
                    at {formatClockTime(ev.dropped_at_epoch)}
                  </span>
                </div>
                <span className="ps5-status-indicator" style={{ height: 24, fontSize: 11 }}>
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: ev.usb_dongle_stayed_mounted ? "#7DD3FC" : "#F59E0B",
                    }}
                  />
                  {ev.usb_dongle_stayed_mounted
                    ? "USB Receiver Stayed Mounted"
                    : "USB Device Dropped from Windows"}
                </span>
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#FDE68A" }}>
                Likely Cause: {ev.cause_label}
              </div>
              <div style={{ fontSize: 12.5, color: "rgba(226, 238, 248, 0.84)" }}>{ev.summary}</div>
              <div style={{ fontSize: 12, color: "#86EFAC" }}>Recommended Fix: {ev.fix_hint}</div>
            </div>
          ))
        )}
      </div>

      {/* Recent Windows USBXHCI / Kernel-PnP System Events */}
      {snap && snap.windows_usb_events.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.1em", color: "#FCD34D", textTransform: "uppercase" }}>
            Recent Windows USBXHCI / Kernel-PnP Errors (24h)
          </div>
          <div
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 12,
              color: "#E2E8F0",
              background: "rgba(6, 12, 18, 0.72)",
              borderRadius: 10,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {snap.windows_usb_events.map((we, idx) => (
              <div key={idx}>
                <span style={{ color: "#FCD34D" }}>
                  [{we.provider} #{we.event_id}]
                </span>{" "}
                <span style={{ color: "rgba(186, 206, 224, 0.72)" }}>{we.timestamp}:</span>{" "}
                {we.message}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
