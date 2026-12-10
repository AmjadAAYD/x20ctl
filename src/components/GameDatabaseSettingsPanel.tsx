import { useEffect, useState } from "react";
import { backend, type GameDbProviderConfig, type GameDbStatus } from "../bridge";
import { playCue } from "../audio";

export function GameDatabaseSettingsPanel() {
  const [status, setStatus] = useState<GameDbStatus | null>(null);
  const [cfg, setCfg] = useState<GameDbProviderConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingLb, setSyncingLb] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    void backend
      .getGameDbStatus()
      .then((st) => {
        setStatus(st);
        setCfg(st.config);
      })
      .catch(() => {});
  }, []);

  async function handleSave() {
    if (!cfg || saving) return;
    playCue("button");
    setSaving(true);
    setFeedback(null);
    try {
      const next = await backend.saveGameDbConfig(cfg);
      setStatus(next);
      setCfg(next.config);
      setFeedback("Saved game database provider settings.");
    } catch (e) {
      setFeedback(String(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncLaunchBox() {
    if (syncingLb) return;
    playCue("button");
    setSyncingLb(true);
    setFeedback("Downloading LaunchBox Metadata.zip and building local index (100,000+ titles)...");
    try {
      const next = await backend.syncLaunchboxDatabase();
      setStatus(next);
      setCfg(next.config);
      setFeedback(
        `Synced LaunchBox GamesDB cleanly: ${next.launchbox_indexed_games.toLocaleString()} games indexed locally with covers, logos, and fanart.`
      );
    } catch (e) {
      setFeedback(`LaunchBox sync failed: ${String(e)}`);
    } finally {
      setSyncingLb(false);
    }
  }

  const inputStyle = {
    width: "100%",
    height: 36,
    padding: "0 12px",
    borderRadius: 10,
    border: "1px solid rgba(255, 255, 255, 0.14)",
    background: "rgba(6, 10, 20, 0.78)",
    color: "#F8FAFC",
    fontSize: 12.5,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div>
        <h2
          style={{
            margin: 0,
            fontFamily: "var(--font-display)",
            fontSize: 22,
            fontWeight: 500,
            color: "#FFFFFF",
          }}
        >
          Game Metadata & Artwork Databases
        </h2>
        <p style={{ margin: "6px 0 0", fontSize: 13, color: "rgba(214, 224, 240, 0.74)" }}>
          Expand game recognition, canonical names, genres, icons, clear logos, and wallpapers
          across LaunchBox GamesDB, Steam Storefront, SteamGridDB, TheGamesDB, IGDB, and EmuMovies.
        </p>
      </div>

      {/* Live Index Summary + 1-Click LaunchBox Sync */}
      <div
        style={{
          padding: 18,
          borderRadius: 18,
          background: "rgba(12, 18, 32, 0.74)",
          border: "1px solid rgba(96, 165, 250, 0.24)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "#FFFFFF" }}>
              LaunchBox GamesDB (Zero API Key)
            </div>
            <div style={{ fontSize: 12.5, color: "rgba(203, 213, 225, 0.76)", marginTop: 2 }}>
              {status && status.launchbox_indexed_games > 0
                ? `${status.launchbox_indexed_games.toLocaleString()} titles indexed locally from gamesdb.launchbox-app.com`
                : "Not synced yet. Sync once to index 100,000+ PC & console games locally for instant offline matching and official artwork."}
            </div>
          </div>
          <button
            type="button"
            data-testid="sync-launchbox-db-btn"
            disabled={syncingLb}
            onClick={() => void handleSyncLaunchBox()}
            className="ps5-frosted-pill-primary"
            style={{ height: 38, padding: "0 18px", fontSize: 12.5 }}
          >
            {syncingLb
              ? "Syncing LaunchBox DB..."
              : status && status.launchbox_indexed_games > 0
                ? "Refresh LaunchBox Index"
                : "Sync LaunchBox DB (100K+)"}
          </button>
        </div>

        {status && status.active_providers.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {status.active_providers.map((p) => (
              <span
                key={p}
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: "rgba(37, 99, 235, 0.22)",
                  border: "1px solid rgba(96, 165, 250, 0.36)",
                  color: "#DBEAFE",
                }}
              >
                {p}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Optional Multi-Provider API Keys & Sync Directory */}
      {cfg && (
        <div
          style={{
            padding: 18,
            borderRadius: 18,
            background: "rgba(10, 14, 24, 0.68)",
            border: "1px solid rgba(255, 255, 255, 0.10)",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12.5, fontWeight: 600, color: "#E2E8F0" }}>
              SteamGridDB API v2 Key
            </label>
            <input
              type="password"
              value={cfg.steamgriddb_api_key}
              onChange={(e) => setCfg({ ...cfg, steamgriddb_api_key: e.target.value })}
              placeholder="Optional Bearer token from steamgriddb.com"
              style={inputStyle}
            />
            <span style={{ fontSize: 11, color: "rgba(148, 163, 184, 0.85)" }}>
              Unlocks SteamGridDB heroes, 600x900 grids, transparent logos, and icons.
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12.5, fontWeight: 600, color: "#E2E8F0" }}>
              TheGamesDB API v1 Key
            </label>
            <input
              type="password"
              value={cfg.thegamesdb_api_key}
              onChange={(e) => setCfg({ ...cfg, thegamesdb_api_key: e.target.value })}
              placeholder="Optional public API key from thegamesdb.net"
              style={inputStyle}
            />
            <span style={{ fontSize: 11, color: "rgba(148, 163, 184, 0.85)" }}>
              Adds fanart backdrops, banners, box art, and clear logos across PC and retro systems.
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12.5, fontWeight: 600, color: "#E2E8F0" }}>
              IGDB (Twitch) Client ID
            </label>
            <input
              type="text"
              value={cfg.igdb_client_id}
              onChange={(e) => setCfg({ ...cfg, igdb_client_id: e.target.value })}
              placeholder="Optional Twitch Developer Client ID"
              style={inputStyle}
            />
            <label style={{ fontSize: 12.5, fontWeight: 600, color: "#E2E8F0", marginTop: 4 }}>
              IGDB Client Secret
            </label>
            <input
              type="password"
              value={cfg.igdb_client_secret}
              onChange={(e) => setCfg({ ...cfg, igdb_client_secret: e.target.value })}
              placeholder="Optional Twitch Developer Client Secret"
              style={inputStyle}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 12.5, fontWeight: 600, color: "#E2E8F0" }}>
              EmuMovies Sync Media Folder
            </label>
            <input
              type="text"
              value={cfg.emumovies_sync_dir}
              onChange={(e) => setCfg({ ...cfg, emumovies_sync_dir: e.target.value })}
              placeholder="e.g. D:\EmuMovies\Media"
              style={inputStyle}
            />
            <label style={{ fontSize: 12.5, fontWeight: 600, color: "#E2E8F0", marginTop: 4 }}>
              EmuMovies API Token (Optional)
            </label>
            <input
              type="password"
              value={cfg.emumovies_api_key}
              onChange={(e) => setCfg({ ...cfg, emumovies_api_key: e.target.value })}
              placeholder="Optional EmuMovies bearer token"
              style={inputStyle}
            />
          </div>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <button
          type="button"
          data-testid="save-gamedb-config-btn"
          disabled={saving || !cfg}
          onClick={() => void handleSave()}
          className="ps5-frosted-pill-primary"
          style={{ height: 38, padding: "0 20px", fontSize: 12.5 }}
        >
          {saving ? "Saving..." : "Save Provider Settings"}
        </button>
        {feedback && (
          <span style={{ fontSize: 12.5, color: "#93C5FD" }}>{feedback}</span>
        )}
      </div>
    </div>
  );
}
