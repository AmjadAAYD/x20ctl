import { useEffect, useState, type FormEvent } from "react";
import { backend, type DailyGamePick, type GameEntry, type PlayerSlot } from "../bridge";
import { GameCoverArt } from "../lib/gameCovers";
import { HardwareRender, formatSlotTransport } from "../components/HardwareRender";
import { useEscapeLayer } from "../lib/escapeStack";

interface DashboardViewProps {
  slot: PlayerSlot;
  flipped: boolean;
  games: GameEntry[];
  dailyPick: DailyGamePick | null;
  onToggleEco: (slotIndex: number) => void;
  onOpenEcoDetails: () => void;
  onEditSetup: () => void;
  onOpenCommunity: () => void;
  onRescanGames: () => void;
  onAddGameExe: (exePath: string, title?: string) => Promise<void>;
  onAddGameFolder: (folderPath: string) => Promise<void>;
  onRollDaily: () => void;
  onFuzzyAddGame: (query: string) => Promise<void>;
}

export function DashboardView({
  slot,
  flipped,
  games,
  dailyPick,
  onToggleEco,
  onOpenEcoDetails,
  onEditSetup,
  onOpenCommunity,
  onRescanGames,
  onAddGameExe,
  onAddGameFolder,
  onRollDaily,
  onFuzzyAddGame,
}: DashboardViewProps) {
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [setupChoice, setSetupChoice] = useState("Default");
  const [addMode, setAddMode] = useState<"closed" | "game" | "folder">("closed");
  const [matchInput, setMatchInput] = useState("");
  const [matchError, setMatchError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);

  useEscapeLayer(addMode !== "closed", () => setAddMode("closed"));
  useEscapeLayer(alertsOpen, () => setAlertsOpen(false));

  const orderedGames = [...games].sort((a, b) => {
    if (dailyPick && a.id === dailyPick.game_id) return -1;
    if (dailyPick && b.id === dailyPick.game_id) return 1;
    return 0;
  });

  const selectedGame =
    (selectedGameId ? orderedGames.find((g) => g.id === selectedGameId) : null) ??
    (dailyPick ? orderedGames.find((g) => g.id === dailyPick.game_id) : null) ??
    orderedGames[0] ??
    null;

  useEffect(() => {
    if (selectedGame) {
      setSetupChoice(selectedGame.profile_name);
    }
  }, [selectedGame?.id]);

  const isConnected = Boolean(slot.connected);

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = matchInput.trim();
    if (!trimmed) return;
    try {
      setMatchError(null);
      if (addMode === "folder") {
        await onAddGameFolder(trimmed);
      } else if (trimmed.toLowerCase().endsWith(".exe") || trimmed.includes("\\") || trimmed.includes("/")) {
        await onAddGameExe(trimmed);
      } else {
        await onFuzzyAddGame(trimmed);
      }
      setMatchInput("");
      setSelectedGameId(null);
      setAddMode("closed");
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        padding: "10px 34px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      {/* Top 50/50 Split matching DashboardConsolePage.cs */}
      <div
        style={{
          flex: 1.05,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 20,
          alignItems: "stretch",
        }}
      >
        {/* Left DS.Glass statusPanel */}
        <section
          className="ds-glass"
          style={{
            borderRadius: 22,
            padding: "20px 24px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            minHeight: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  backgroundColor: isConnected ? "#34D399" : "#92A0B2",
                }}
              />
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 17,
                  fontWeight: 600,
                  color: "#F4F7FD",
                }}
              >
                {isConnected ? "Connected" : "Offline"}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12, color: "#A9B6C8", marginRight: 2 }}>
                Community: Online
              </span>
              <button
                type="button"
                onClick={() => setAlertsOpen((v) => !v)}
                className="x20-btn x20-btn-sm"
                style={{ minHeight: 28, height: 28, padding: "0 12px", fontSize: 12 }}
              >
                Alerts
              </button>
              <button
                type="button"
                onClick={onOpenCommunity}
                className="x20-btn x20-btn-sm"
                style={{ minHeight: 28, height: 28, padding: "0 12px", fontSize: 12 }}
              >
                Community
              </button>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11.5, color: "#8E9DB8" }}>Current setup</div>
            <div
              style={{
                marginTop: 2,
                fontFamily: "var(--font-display)",
                fontSize: 18,
                fontWeight: 600,
                color: "#F4F7FD",
                lineHeight: 1.2,
              }}
            >
              Current working settings
            </div>
            <div style={{ marginTop: 2, fontSize: 12, color: "#9AA9C4" }}>
              {selectedGame
                ? `Linked: ${selectedGame.title} (${selectedGame.profile_name})`
                : "No game-specific setup linked"}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 10,
            }}
          >
            <div className="ds-inner-cell" style={{ padding: "10px 14px" }}>
              <div style={{ fontSize: 11.5, color: "#8E9DB8" }}>Connection</div>
              <div style={{ marginTop: 3, fontSize: 14.5, fontWeight: 500, color: "#F4F7FD" }}>
                {formatSlotTransport(slot)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setStatusNotice(isConnected ? "Battery telemetry refreshed." : "Connect controller via USB, 2.4 GHz, or BLE to read live battery.")}
              className="ds-inner-cell"
              style={{ padding: "10px 14px", textAlign: "left", cursor: "pointer", border: "1px solid rgba(175,200,255,0.12)" }}
            >
              <div style={{ fontSize: 11.5, color: "#8E9DB8" }}>Battery</div>
              <div style={{ marginTop: 3, fontSize: 14.5, fontWeight: 500, color: "#F4F7FD", fontVariantNumeric: "tabular-nums" }}>
                {isConnected
                  ? slot.battery_label && slot.battery_label !== "Not reported"
                    ? slot.battery_label
                    : slot.battery_pct !== null
                      ? `${slot.battery_pct}%`
                      : "Not reported"
                  : "Not reported"}
              </div>
            </button>

            <div className="ds-inner-cell" style={{ padding: "10px 14px" }}>
              <div style={{ fontSize: 11.5, color: "#8E9DB8" }}>Firmware</div>
              <div style={{ marginTop: 3, fontSize: 14.5, fontWeight: 500, color: "#F4F7FD", fontVariantNumeric: "tabular-nums" }}>
                {isConnected ? slot.firmware || "Not reported" : "Not reported"}
              </div>
            </div>

            <div
              className="ds-inner-cell"
              style={{
                padding: "9px 14px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 11.5, color: "#8E9DB8" }}>Eco saver</span>
                <button
                  type="button"
                  onClick={onOpenEcoDetails}
                  data-testid="eco-details-link"
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    fontSize: 11,
                    color: "#7DB6FF",
                    textDecoration: "underline",
                    cursor: "pointer",
                  }}
                >
                  What&apos;s done in Eco mode?
                </button>
              </div>

              <div
                style={{
                  marginTop: 5,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <span
                  data-testid="eco-state-label"
                  style={{
                    fontSize: 14.5,
                    fontWeight: 500,
                    color: slot.eco_mode ? "#34D399" : "#F4F7FD",
                  }}
                >
                  {slot.eco_mode ? "On" : "Off"}
                </span>

                <button
                  type="button"
                  role="switch"
                  aria-checked={slot.eco_mode}
                  aria-label="Toggle Eco mode"
                  data-testid="eco-toggle-switch"
                  onClick={() => onToggleEco(slot.slot_index)}
                  className="x20-toggle"
                >
                  <span className="x20-toggle-thumb" />
                </button>
              </div>
            </div>
          </div>

          <div style={{ fontSize: 12, color: "#8E9DB8" }}>
            {alertsOpen
              ? "Community Alerts: No unread mentions or firmware notices."
              : statusNotice ?? "Local working settings · Hardware unchanged"}
          </div>
        </section>

        {/* Right Freestanding Huge Controller (DashboardConsolePage.cs 1.18x scale, true silhouette shadow) */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            minHeight: 0,
          }}
        >
          <HardwareRender
            src={flipped ? slot.rear_image_path : slot.image_path}
            alt={flipped ? `${slot.display_name} rear` : slot.display_name}
            testId="studio-hero-image"
            flipped={flipped}
            facing="front"
            onClick={onEditSetup}
            interactive
            style={{ width: "86%", maxWidth: 530, height: "94%" }}
          />
        </div>
      </div>

      {/* Bottom Full-Width Games & profiles Panel (DS.Glass) */}
      <section
        className="ds-glass"
        style={{
          flex: 1.02,
          minHeight: 0,
          borderRadius: 22,
          padding: "16px 24px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 18.5,
                fontWeight: 600,
                color: "#F4F7FD",
                whiteSpace: "nowrap",
              }}
            >
              Games &amp; profiles
            </h2>

            {dailyPick && (
              <div
                data-testid="daily-pick-card"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "4px 12px 4px 10px",
                  borderRadius: 999,
                  backgroundColor: "rgba(61, 139, 255, 0.14)",
                  border: "1px solid rgba(125, 182, 255, 0.34)",
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#7DB6FF",
                    textTransform: "uppercase",
                  }}
                >
                  Play Today
                </span>
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: "#EDF2F8",
                    whiteSpace: "nowrap",
                  }}
                >
                  {dailyPick.title}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onRollDaily();
                    setSelectedGameId(null);
                  }}
                  data-testid="roll-daily-btn"
                  style={{
                    background: "rgba(255, 255, 255, 0.12)",
                    border: "1px solid rgba(175, 200, 255, 0.28)",
                    borderRadius: 999,
                    color: "#EDF2F8",
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "2px 9px",
                    cursor: "pointer",
                  }}
                >
                  Roll
                </button>
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              onClick={onRescanGames}
              data-testid="games-rescan-btn"
              className="x20-btn x20-btn-sm"
              style={{ minHeight: 34, padding: "0 16px" }}
            >
              Rescan
            </button>
            <button
              type="button"
              onClick={() => setAddMode((m) => (m === "game" ? "closed" : "game"))}
              data-testid="toggle-add-game-btn"
              className="x20-btn-primary x20-btn-sm"
              style={{ minHeight: 34, padding: "0 16px" }}
            >
              Add a game
            </button>
            <button
              type="button"
              onClick={() => setAddMode((m) => (m === "folder" ? "closed" : "folder"))}
              className="x20-btn-primary x20-btn-sm"
              style={{ minHeight: 34, padding: "0 16px" }}
            >
              Add a folder
            </button>
          </div>
        </div>

        {addMode !== "closed" && (
          <form
            onSubmit={handleAddSubmit}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "6px 12px",
              borderRadius: 12,
              backgroundColor: "rgba(9, 17, 38, 0.82)",
              border: "1px solid rgba(125, 182, 255, 0.34)",
              flexShrink: 0,
            }}
          >
            <span style={{ fontSize: 12.5, color: "#8AB9FF", fontWeight: 600 }}>
              {addMode === "folder" ? "Scan game folder:" : "Add game (.exe or title):"}
            </span>
            <input
              type="text"
              value={matchInput}
              onChange={(e) => setMatchInput(e.target.value)}
              placeholder={
                addMode === "folder"
                  ? "Enter folder path, e.g. D:\\Games"
                  : "Enter game title (e.g. wukong, genshin) or C:\\Path\\game.exe"
              }
              data-testid="fuzzy-game-input"
              style={{
                flex: 1,
                height: 30,
                padding: "0 12px",
                borderRadius: 999,
                border: "1px solid #355084",
                backgroundColor: "#060B1A",
                color: "#F4F7FD",
                fontSize: 13,
                outline: "none",
              }}
            />
            <button
              type="submit"
              data-testid="fuzzy-game-submit"
              className="x20-btn-primary x20-btn-sm"
              style={{ minHeight: 30, padding: "0 16px" }}
            >
              {addMode === "folder" ? "Scan Folder" : "Add Game"}
            </button>
            {matchError && (
              <span style={{ fontSize: 12, color: "#FCA5A5" }}>{matchError}</span>
            )}
          </form>
        )}

        {/* Horizontal Cover Shelf with Real Game Artwork */}
        <div
          className="shelf-scroll"
          data-testid="games-shelf-list"
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            gap: 14,
            padding: "4px 2px",
          }}
        >
          {orderedGames.length === 0 ? (
            <div
              className="ds-inner-cell"
              style={{
                flex: 1,
                height: 152,
                borderRadius: 16,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 20,
                padding: "18px 26px",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 16.5, fontWeight: 600, color: "#EDF2F8" }}>
                  No games linked yet
                </div>
                <div style={{ fontSize: 13, color: "#9AA9C4", maxWidth: 520, lineHeight: 1.45 }}>
                  Scan Steam, Epic, and Riot libraries automatically, or add any game executable or folder to bind per-game controller setups.
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={onRescanGames}
                  className="x20-btn-primary x20-btn-sm"
                  style={{ minHeight: 36, height: 36, padding: "0 18px" }}
                >
                  Scan Installed Games
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode("game")}
                  className="x20-btn x20-btn-sm"
                  style={{ minHeight: 36, height: 36, padding: "0 16px" }}
                >
                  + Add Title or .exe
                </button>
              </div>
            </div>
          ) : (
            orderedGames.map((game) => {
              const isSelected = selectedGame?.id === game.id;
              const isToday = dailyPick?.game_id === game.id;

              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => setSelectedGameId(game.id)}
                  data-testid={`game-tile-${game.id}`}
                  style={{
                    width: 148,
                    flexShrink: 0,
                    background: "none",
                    border: "none",
                    padding: 0,
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: 6,
                    textAlign: "left",
                    transform: isSelected ? "translateY(-3px)" : "none",
                    transition: "transform 130ms ease",
                  }}
                >
                  <div
                    style={{
                      position: "relative",
                      width: 148,
                      height: 150,
                      borderRadius: 14,
                      border: isSelected
                        ? "3px solid #78B7FF"
                        : "1px solid rgba(175, 200, 255, 0.22)",
                      boxShadow: isSelected
                        ? "0 0 22px rgba(61, 139, 255, 0.50)"
                        : "0 6px 16px rgba(0, 0, 0, 0.30)",
                      overflow: "hidden",
                      backgroundColor: "#091024",
                    }}
                  >
                    <GameCoverArt game={game} variant="portrait" />

                    {/* Soft bottom scrim for crisp badge legibility */}
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background:
                          "linear-gradient(180deg, rgba(6,10,24,0.08) 0%, rgba(6,10,24,0) 45%, rgba(6,10,24,0.82) 100%)",
                        pointerEvents: "none",
                      }}
                    />

                    {isToday && (
                      <span
                        style={{
                          position: "absolute",
                          top: 8,
                          left: 8,
                          padding: "3px 8px",
                          borderRadius: 6,
                          backgroundColor: "#287CE9",
                          color: "#FFFFFF",
                          fontSize: 10,
                          fontWeight: 700,
                          boxShadow: "0 2px 8px rgba(0,0,0,0.45)",
                        }}
                      >
                        TODAY
                      </span>
                    )}

                    <span
                      style={{
                        position: "absolute",
                        right: 8,
                        bottom: 8,
                        padding: "2px 7px",
                        borderRadius: 6,
                        backgroundColor: "rgba(6, 10, 24, 0.84)",
                        border: "1px solid rgba(175, 200, 255, 0.22)",
                        color: "#E4EEFF",
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      {game.platform}
                    </span>
                  </div>

                  <div
                    style={{
                      width: "100%",
                      fontSize: 12.5,
                      fontWeight: isSelected ? 600 : 500,
                      color: isSelected ? "#FFFFFF" : "#C4D1E6",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {game.title}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Bottom Command Row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15.5, fontWeight: 700, color: "#F4F7FD" }}>
              {selectedGame ? selectedGame.title : "Your library"}
            </div>
            <div style={{ fontSize: 12, color: "#9AA9C4" }}>
              {selectedGame
                ? `${selectedGame.platform} · ${selectedGame.genre} · Setup: ${selectedGame.profile_name}`
                : "No games found"}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <select
              value={setupChoice}
              onChange={(e) => setSetupChoice(e.target.value)}
              aria-label="Game setup preset"
              className="apex-select"
              style={{ minWidth: 164 }}
            >
              {selectedGame && (
                <option value={selectedGame.profile_name}>{selectedGame.profile_name}</option>
              )}
              <option value="Default">Default</option>
              <option value="Competitive FPS">Competitive FPS</option>
              <option value="Precision RPG">Precision RPG</option>
            </select>

            <button
              type="button"
              onClick={() =>
                selectedGame &&
                setStatusNotice(`Loaded setup '${setupChoice}' for ${selectedGame.title}`)
              }
              disabled={!selectedGame}
              className="x20-btn x20-btn-sm"
              style={{ minHeight: 34, padding: "0 14px" }}
            >
              Load setup
            </button>
            <button
              type="button"
              onClick={onEditSetup}
              className="x20-btn x20-btn-sm"
              style={{ minHeight: 34, padding: "0 14px" }}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() =>
                selectedGame &&
                setStatusNotice(`Custom icon picker opened for ${selectedGame.title}`)
              }
              disabled={!selectedGame}
              className="x20-btn x20-btn-sm"
              style={{ minHeight: 34, padding: "0 14px" }}
            >
              Change icon
            </button>
            <button
              type="button"
              onClick={() => {
                if (!selectedGame) return;
                const target = selectedGame.launch_uri || selectedGame.exe_path || selectedGame.id;
                void backend
                  .launchGame(target, selectedGame.install_dir)
                  .then((msg) => setStatusNotice(msg))
                  .catch((err) =>
                    setStatusNotice(
                      err instanceof Error ? err.message : `Failed to launch ${selectedGame.title}`
                    )
                  );
              }}
              disabled={!selectedGame}
              className="x20-btn-primary x20-btn-sm"
              style={{ minHeight: 34, padding: "0 18px" }}
            >
              <span>&#x25B6; Play</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
