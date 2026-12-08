import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { PlayerSlot } from "../../bridge";
import { playCue } from "../../audio";
import { useLiveGamepad } from "../../hooks/useLiveGamepad";
import type { StudioConfigState } from "../studio/studioConfig";

interface PS5KeyboardViewProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
}

const PAD_BUTTON_GROUPS: Array<{ title: string; buttons: string[] }> = [
  { title: "Face Buttons", buttons: ["A", "B", "X", "Y"] },
  { title: "Shoulders & Triggers", buttons: ["LB", "RB", "LT", "RT"] },
  { title: "Sticks & Center", buttons: ["L3", "R3", "View", "Menu"] },
  { title: "Directional Pad", buttons: ["D-pad Up", "D-pad Down", "D-pad Left", "D-pad Right"] },
];

const QUICK_KEY_GROUPS: Array<{ title: string; keys: string[] }> = [
  { title: "Movement & Combat", keys: ["W", "A", "S", "D", "Space", "Left Shift", "Left Ctrl", "E", "R", "F", "Q", "G", "C"] },
  { title: "System & Navigation", keys: ["Tab", "Esc", "Enter", "Backspace", "1", "2", "3", "4", "F1", "F5", "F11"] },
  { title: "Combos & Media", keys: ["Alt+Tab", "Ctrl+C", "Ctrl+V", "Ctrl+Z", "Win+D", "Play/Pause", "Vol+", "Vol-", "Mute"] },
];

const KEYBOARD_PRESETS: Array<{
  id: string;
  label: string;
  desc: string;
  bindings: Record<string, string>;
  modes?: Record<string, "Hold" | "Tap" | "Toggle" | "Turbo">;
}> = [
  {
    id: "fps",
    label: "FPS / WASD",
    desc: "Jump, crouch, reload, sprint, and quick weapon swaps",
    bindings: {
      A: "Space",
      B: "Left Ctrl",
      X: "R",
      Y: "1",
      LB: "Q",
      RB: "E",
      L3: "Left Shift",
      R3: "F",
      View: "Tab",
      Menu: "Esc",
      "D-pad Up": "W",
      "D-pad Down": "S",
      "D-pad Left": "A",
      "D-pad Right": "D",
    },
    modes: { L3: "Toggle", A: "Hold", B: "Hold" },
  },
  {
    id: "desktop",
    label: "Desktop Shortcuts",
    desc: "Window switching, copy/paste, enter, escape, and quick desktop",
    bindings: {
      A: "Enter",
      B: "Esc",
      X: "Backspace",
      Y: "Space",
      LB: "Ctrl+C",
      RB: "Ctrl+V",
      View: "Alt+Tab",
      Menu: "Win+D",
      "D-pad Up": "Vol+",
      "D-pad Down": "Vol-",
      "D-pad Left": "Left",
      "D-pad Right": "Right",
    },
    modes: { LB: "Tap", RB: "Tap", View: "Tap", Menu: "Tap" },
  },
  {
    id: "stream",
    label: "Media & Stream",
    desc: "Playback control, mute, F-keys for scene switching",
    bindings: {
      A: "Play/Pause",
      B: "Mute",
      X: "F1",
      Y: "F2",
      LB: "F3",
      RB: "F4",
      "D-pad Up": "Vol+",
      "D-pad Down": "Vol-",
      View: "Alt+Tab",
      Menu: "Esc",
    },
    modes: { A: "Tap", B: "Tap" },
  },
];

const OUTPUT_MODES: Array<{
  id: "Hold" | "Tap" | "Toggle" | "Turbo";
  title: string;
  desc: string;
}> = [
  { id: "Hold", title: "Hold Key", desc: "Key stays held down for as long as the pad button is pressed." },
  { id: "Tap", title: "Single Tap", desc: "Fires one crisp key tap each time the button is pressed." },
  { id: "Toggle", title: "Toggle Latch", desc: "Press once to hold the key down; press again to release." },
  { id: "Turbo", title: "Rapid Turbo", desc: "Repeatedly taps the key at your chosen Hz rate while held." },
];

function formatKeyboardEvent(e: KeyboardEvent): string | null {
  const raw = e.key;
  if (raw === "Shift" || raw === "Control" || raw === "Alt" || raw === "Meta") {
    return null;
  }
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");

  let keyLabel = raw;
  if (raw === " ") keyLabel = "Space";
  else if (raw === "Escape") keyLabel = "Esc";
  else if (raw === "ArrowUp") keyLabel = "Up";
  else if (raw === "ArrowDown") keyLabel = "Down";
  else if (raw === "ArrowLeft") keyLabel = "Left";
  else if (raw === "ArrowRight") keyLabel = "Right";
  else if (raw.length === 1) keyLabel = raw.toUpperCase();

  if (mods.length === 0) return keyLabel;
  return `${mods.join("+")}+${keyLabel}`;
}

export function PS5KeyboardView({ slot, config, onChange }: PS5KeyboardViewProps) {
  const [selectedBtn, setSelectedBtn] = useState<string>("A");
  const [capturing, setCapturing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const livePad = useLiveGamepad(slot.slot_index, true, 50);

  const bindings = config.pcMode.keyboardBindings ?? {};
  const modes = config.pcMode.keyboardModes ?? {};
  const turboHz = config.pcMode.keyboardTurboHz ?? {};

  const currentKey = bindings[selectedBtn] ?? "";
  const currentMode = modes[selectedBtn] ?? "Hold";
  const currentTurbo = turboHz[selectedBtn] ?? 12;
  const boundCount = Object.values(bindings).filter((v) => v && v.trim().length > 0).length;

  useEffect(() => {
    if (!capturing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape" && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        setCapturing(false);
        setStatusNote("Key capture cancelled.");
        return;
      }
      const formatted = formatKeyboardEvent(e);
      if (!formatted) return;
      playCue("enter");
      setBinding(selectedBtn, formatted);
      setCapturing(false);
      setStatusNote(`Bound ${selectedBtn} to ${formatted} (live via PC Mode).`);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [capturing, selectedBtn]);

  function setBinding(btn: string, keyName: string) {
    onChange((prev) => {
      const nextBindings = { ...prev.pcMode.keyboardBindings };
      if (!keyName.trim()) {
        delete nextBindings[btn];
      } else {
        nextBindings[btn] = keyName.trim();
      }
      return {
        ...prev,
        pcMode: {
          ...prev.pcMode,
          keyboardBindings: nextBindings,
        },
        dirtyCount: prev.dirtyCount + 1,
      };
    });
  }

  function setMode(btn: string, mode: "Hold" | "Tap" | "Toggle" | "Turbo") {
    playCue("nav");
    onChange((prev) => ({
      ...prev,
      pcMode: {
        ...prev.pcMode,
        keyboardModes: { ...prev.pcMode.keyboardModes, [btn]: mode },
      },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function setTurbo(btn: string, hz: number) {
    onChange((prev) => ({
      ...prev,
      pcMode: {
        ...prev.pcMode,
        keyboardTurboHz: { ...prev.pcMode.keyboardTurboHz, [btn]: hz },
      },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function applyPreset(preset: (typeof KEYBOARD_PRESETS)[number]) {
    playCue("enter");
    onChange((prev) => ({
      ...prev,
      pcMode: {
        ...prev.pcMode,
        keyboardBindings: { ...preset.bindings },
        keyboardModes: { ...(preset.modes ?? {}) },
      },
      dirtyCount: prev.dirtyCount + 1,
    }));
    setStatusNote(`Applied "${preset.label}" keyboard map (${Object.keys(preset.bindings).length} keys live).`);
  }

  function clearAllBindings() {
    playCue("back");
    onChange((prev) => ({
      ...prev,
      pcMode: {
        ...prev.pcMode,
        keyboardBindings: {},
        keyboardModes: {},
        keyboardTurboHz: {},
      },
      dirtyCount: prev.dirtyCount + 1,
    }));
    setStatusNote("Cleared all controller-to-keyboard bindings.");
  }

  return (
    <div data-testid="keyboard-workbench" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Spatial Header */}
      <header
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 14,
          paddingBottom: 12,
          borderBottom: "1px solid rgba(255, 255, 255, 0.10)",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.14em", color: "#93C5FD", textTransform: "uppercase" }}>
            PC MODE KEYBOARD ENGINE · {boundCount} ACTIVE KEYS
          </div>
          <h2
            style={{
              marginTop: 4,
              fontFamily: "var(--font-display)",
              fontSize: 28,
              fontWeight: 300,
              color: "#FFFFFF",
              letterSpacing: "-0.02em",
            }}
          >
            Keyboard Mapping Studio
          </h2>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              borderRadius: 999,
              background: "rgba(16, 185, 129, 0.14)",
              border: "1px solid rgba(52, 211, 153, 0.4)",
              fontSize: 11,
              fontWeight: 700,
              color: "#6EE7B7",
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#34D399", boxShadow: "0 0 8px #34D399" }} />
            SendInput Live · {config.pcMode.pollingHz} Hz
          </span>
          {KEYBOARD_PRESETS.map((p) => (
            <motion.button
              key={p.id}
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => applyPreset(p)}
              title={p.desc}
              className="ps5-chip"
              style={{ height: 32, padding: "0 12px", fontSize: 11.5 }}
            >
              {p.label}
            </motion.button>
          ))}
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            onClick={clearAllBindings}
            className="ps5-chip"
            style={{ height: 32, padding: "0 12px", fontSize: 11.5, color: "#FCA5A5" }}
          >
            Clear All
          </motion.button>
        </div>
      </header>

      {/* Main Split: Left 16-Button Controller Matrix | Right Key Capture, Quick Palette & Output Mode */}
      <div style={{ display: "grid", gridTemplateColumns: "1.02fr 1.18fr", gap: 22, alignItems: "start" }}>
        {/* Left: All 16 Pad Buttons */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {PAD_BUTTON_GROUPS.map((grp) => (
            <div key={grp.title} className="hz-surface" style={{ padding: "11px 13px", borderRadius: 16 }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: "rgba(186, 206, 238, 0.65)", textTransform: "uppercase", marginBottom: 8 }}>
                {grp.title}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7 }}>
                {grp.buttons.map((btn) => {
                  const selected = selectedBtn === btn;
                  const keyVal = bindings[btn];
                  const modeVal = modes[btn] ?? "Hold";
                  const isLivePressed = livePad.pressedButtons.includes(btn);
                  return (
                    <motion.button
                      key={btn}
                      type="button"
                      data-testid={`kb-pad-btn-${btn.replace(/\s+/g, "-")}`}
                      whileHover={{ y: -1.5 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => {
                        playCue("nav");
                        setSelectedBtn(btn);
                        setCapturing(false);
                      }}
                      style={{
                        padding: "9px 12px",
                        borderRadius: 12,
                        border: isLivePressed
                          ? "1.5px solid #34D399"
                          : selected
                            ? "1.5px solid rgba(255, 255, 255, 0.85)"
                            : keyVal
                              ? "1px solid rgba(96, 165, 250, 0.45)"
                              : "1px solid rgba(255, 255, 255, 0.10)",
                        background: isLivePressed
                          ? "rgba(16, 185, 129, 0.22)"
                          : selected
                            ? "rgba(56, 189, 248, 0.16)"
                            : keyVal
                              ? "rgba(46, 124, 246, 0.11)"
                              : "rgba(255, 255, 255, 0.03)",
                        color: "#FFFFFF",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{btn}</div>
                        <div style={{ fontSize: 10, color: keyVal ? "#93C5FD" : "rgba(180,200,232,0.5)", marginTop: 1 }}>
                          {keyVal ? `${modeVal} mode` : "Unbound"}
                        </div>
                      </div>
                      <span
                        style={{
                          padding: "3px 9px",
                          borderRadius: 8,
                          background: keyVal ? "rgba(9, 17, 34, 0.85)" : "rgba(255,255,255,0.05)",
                          border: `1px solid ${keyVal ? "rgba(147,197,253,0.45)" : "rgba(255,255,255,0.09)"}`,
                          fontFamily: "monospace",
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: keyVal ? "#FFFFFF" : "rgba(255,255,255,0.4)",
                          maxWidth: 112,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {keyVal || "None"}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Right: Active Button Inspector, Live Key Capture, Quick Palette & Behavior Modes */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Selected Button Key Capture Hero */}
          <div
            className="hz-liquid-glass"
            style={{
              padding: "16px 18px",
              borderRadius: 18,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.1em", color: "#93C5FD", textTransform: "uppercase" }}>
                  EDITING CONTROLLER BUTTON
                </div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 600, color: "#FFFFFF", marginTop: 2 }}>
                  {selectedBtn}{" "}
                  <span style={{ color: "rgba(186,206,238,0.65)", fontWeight: 400 }}>&rarr;</span>{" "}
                  <span style={{ color: currentKey ? "#6EE7B7" : "rgba(255,255,255,0.48)" }}>
                    {currentKey || "Not Bound"}
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <motion.button
                  type="button"
                  data-testid="kb-capture-key-btn"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    playCue("enter");
                    setCapturing((v) => !v);
                  }}
                  className={capturing ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                  style={{
                    height: 36,
                    padding: "0 16px",
                    fontSize: 12,
                    borderColor: capturing ? "#38BDF8" : undefined,
                  }}
                >
                  {capturing ? "Listening... Press Any Key" : "Press Any Key to Bind"}
                </motion.button>

                {currentKey && (
                  <button
                    type="button"
                    onClick={() => {
                      playCue("back");
                      setBinding(selectedBtn, "");
                    }}
                    className="ps5-chip"
                    style={{ height: 36, padding: "0 12px", fontSize: 11.5, color: "#FCA5A5" }}
                  >
                    Unbind
                  </button>
                )}
              </div>
            </div>

            {capturing && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: "rgba(56, 189, 248, 0.14)",
                  border: "1px solid rgba(125, 211, 252, 0.5)",
                  fontSize: 12,
                  color: "#E0F2FE",
                }}
              >
                Press any key or shortcut combo on your keyboard (for example <strong>W</strong>,{" "}
                <strong>Space</strong>, <strong>Ctrl+C</strong>, or <strong>Alt+Tab</strong>). Press Esc alone to cancel.
              </div>
            )}

            {/* Output Trigger Behavior Cards */}
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.09em", color: "rgba(186,206,238,0.72)", textTransform: "uppercase", marginBottom: 7 }}>
                Key Output Behavior
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                {OUTPUT_MODES.map((m) => {
                  const active = currentMode === m.id;
                  return (
                    <motion.button
                      key={m.id}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => setMode(selectedBtn, m.id)}
                      style={{
                        padding: "9px 11px",
                        borderRadius: 12,
                        border: active
                          ? "1.5px solid rgba(125, 211, 252, 0.85)"
                          : "1px solid rgba(255,255,255,0.10)",
                        background: active
                          ? "rgba(46, 124, 246, 0.22)"
                          : "rgba(5, 10, 22, 0.5)",
                        textAlign: "left",
                        color: "#FFFFFF",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: active ? "#FFFFFF" : "#DCEBFF" }}>
                        {m.title}
                      </div>
                      <div style={{ fontSize: 10.5, color: "rgba(196,214,242,0.72)", marginTop: 2, lineHeight: 1.35 }}>
                        {m.desc}
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {currentMode === "Turbo" && (
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "rgba(220,234,252,0.85)" }}>Keyboard Turbo Rate</span>
                  <strong>{currentTurbo} Hz</strong>
                </div>
                <input
                  type="range"
                  min={2}
                  max={25}
                  value={currentTurbo}
                  onChange={(e) => setTurbo(selectedBtn, Number(e.target.value))}
                  className="ps5-slider"
                />
              </label>
            )}
          </div>

          {/* Quick Clickable Key Palette */}
          <div className="hz-surface" style={{ padding: "14px 16px", borderRadius: 16, display: "flex", flexDirection: "column", gap: 11 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.09em", color: "#93C5FD", textTransform: "uppercase" }}>
              QUICK KEY &amp; SHORTCUT PALETTE FOR {selectedBtn}
            </div>
            {QUICK_KEY_GROUPS.map((g) => (
              <div key={g.title}>
                <div style={{ fontSize: 10, color: "rgba(186,206,238,0.62)", marginBottom: 5 }}>
                  {g.title}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {g.keys.map((k) => {
                    const active = currentKey.toLowerCase() === k.toLowerCase();
                    return (
                      <motion.button
                        key={k}
                        type="button"
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.94 }}
                        onClick={() => {
                          playCue("button");
                          setBinding(selectedBtn, k);
                          setStatusNote(`Bound ${selectedBtn} to ${k}.`);
                        }}
                        className={active ? "ps5-frosted-pill-primary" : "ps5-chip"}
                        style={{
                          height: 28,
                          padding: "0 10px",
                          fontSize: 11,
                          fontFamily: "monospace",
                        }}
                      >
                        {k}
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {statusNote && (
            <div style={{ fontSize: 12, color: "#93C5FD", padding: "0 4px" }}>{statusNote}</div>
          )}
        </div>
      </div>
    </div>
  );
}
