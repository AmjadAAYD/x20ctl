import { useEffect, useMemo, useState } from "react";
import type { PlayerSlot } from "../../bridge";
import { playCue } from "../../audio";
import { PhysicalControllerOverlay } from "../../components/PhysicalControllerOverlay";
import { useEscapeLayer } from "../../lib/escapeStack";
import type { MacroSlotId, StudioConfigState, StudioVariant } from "./studioConfig";

interface ButtonsPageProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  variant: StudioVariant;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onOpenMacroSlot?: (slotName: MacroSlotId) => void;
}

const PADDLE_SET = new Set<string>(["M1", "M2", "M3", "M4", "M5", "M6"]);

const FRONT_BUTTON_LIST = [
  "A", "B", "X", "Y", "LB", "RB", "LT", "RT",
  "L3", "R3", "D-pad Up", "D-pad Down", "D-pad Left", "D-pad Right", "View", "Menu",
];

export function ButtonsPage({ slot, config, variant, onChange, onOpenMacroSlot }: ButtonsPageProps) {
  const [side, setSide] = useState<"front" | "rear">("front");
  const [selectedBtn, setSelectedBtn] = useState<string>("A");
  const [paddleNotice, setPaddleNotice] = useState<string | null>(null);
  const [listenMode, setListenMode] = useState(false);
  const [tryMode, setTryMode] = useState(false);
  const [allAssignmentsOpen, setAllAssignmentsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [livePressed, setLivePressed] = useState<string[]>([]);

  useEscapeLayer(listenMode, () => setListenMode(false));
  useEscapeLayer(allAssignmentsOpen, () => setAllAssignmentsOpen(false));
  useEscapeLayer(moreMenuOpen, () => setMoreMenuOpen(false));

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  const backButtons = useMemo(() => {
    const paddles = slot.macro_slots.length > 0 ? slot.macro_slots : [];
    return [...paddles, "LT", "RT"];
  }, [slot.macro_slots]);

  useEffect(() => {
    if (!tryMode && !listenMode) {
      setLivePressed([]);
      return;
    }
    const MAP: [number, string][] = [
      [0, "A"], [1, "B"], [2, "X"], [3, "Y"],
      [4, "LB"], [5, "RB"], [6, "LT"], [7, "RT"],
      [8, "View"], [9, "Menu"], [10, "L3"], [11, "R3"],
      [12, "D-pad Up"], [13, "D-pad Down"], [14, "D-pad Left"], [15, "D-pad Right"],
    ];
    let raf = 0;
    const poll = () => {
      const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
      const down: string[] = [];
      for (const pad of pads) {
        if (!pad) continue;
        for (const [idx, name] of MAP) {
          if (pad.buttons[idx]?.pressed) down.push(name);
        }
      }
      setLivePressed(down);
      if (listenMode && down.length > 0) {
        const picked = down[0];
        playCue("enter");
        assignMapping(selectedBtn, picked);
        setListenMode(false);
        return;
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [tryMode, listenMode, selectedBtn]);

  const currentTarget = config.remaps[selectedBtn] ?? selectedBtn;
  const isRemapped = currentTarget !== selectedBtn;
  const currentTurboHz = config.turboHz[selectedBtn] ?? 0;

  const remappedList = useMemo(
    () => Object.entries(config.remaps).filter(([k, v]) => !PADDLE_SET.has(k) && v !== k),
    [config.remaps]
  );

  const modifiedSet = useMemo(() => {
    const set = new Set<string>();
    for (const [k] of remappedList) set.add(k);
    for (const p of livePressed) set.add(p);
    return set;
  }, [remappedList, livePressed]);

  function assignMapping(source: string, target: string) {
    playCue("button");
    onChange((prev) => ({
      ...prev,
      remaps: { ...prev.remaps, [source]: target },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function setTurboForSelected(hz: number) {
    playCue("button");
    onChange((prev) => {
      const next = { ...prev.turboHz };
      if (hz <= 0) delete next[selectedBtn];
      else next[selectedBtn] = hz;
      return {
        ...prev,
        turboHz: next,
        dirtyCount: prev.dirtyCount + 1,
      };
    });
  }

  function applySwapPreset(kind: "nintendo" | "tactical" | "bumper_jumper" | "reset") {
    playCue("enter");
    onChange((prev) => {
      if (kind === "reset") {
        const defaults: Record<string, string> = {};
        for (const k of FRONT_BUTTON_LIST) defaults[k] = k;
        return { ...prev, remaps: defaults, turboHz: {}, dirtyCount: prev.dirtyCount + 1 };
      }
      if (kind === "nintendo") {
        return {
          ...prev,
          remaps: { ...prev.remaps, A: "B", B: "A", X: "Y", Y: "X" },
          dirtyCount: prev.dirtyCount + 1,
        };
      }
      if (kind === "tactical") {
        return {
          ...prev,
          remaps: { ...prev.remaps, B: "R3", R3: "B" },
          dirtyCount: prev.dirtyCount + 1,
        };
      }
      return {
        ...prev,
        remaps: { ...prev.remaps, A: "LB", LB: "A" },
        dirtyCount: prev.dirtyCount + 1,
      };
    });
    setMoreMenuOpen(false);
  }

  const targetActive = (t: string) => currentTarget === t;

  return (
    <div
      data-testid="buttons-workbench"
      style={{
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "6px 28px 10px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      {/* Top Status Strip matching V0.027 */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
          <strong style={{ color: "#FFFFFF", fontSize: 14.5 }}>Working Draft</strong>
          <span style={{ color: slot.connected ? "#6EE7B7" : "#F59E0B", fontWeight: 600 }}>
            ● {slot.connected ? "Live input" : "No input"}
          </span>
          <span style={{ color: "rgba(182, 200, 228, 0.78)" }}>
            {remappedList.length === 0
              ? "No remaps"
              : `${remappedList.length} remap${remappedList.length === 1 ? "" : "s"}`}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            data-testid="buttons-try-toggle"
            onClick={() => {
              playCue("button");
              setTryMode((v) => !v);
            }}
            className={tryMode ? activeChipCls : chipCls}
            style={{ height: 28, padding: "0 12px", fontSize: 11.5 }}
          >
            {tryMode ? "Try: LIVE" : "Try it"}
          </button>
          <button
            type="button"
            onClick={() => {
              playCue("button");
              setListenMode((v) => !v);
            }}
            className={listenMode ? activeChipCls : chipCls}
            style={{ height: 28, padding: "0 12px", fontSize: 11.5 }}
          >
            {listenMode ? "Listening... (Esc)" : "Listen (R3)"}
          </button>
        </div>
      </div>

      {/* Top Row: Button Visualizer + Select a control (1:1 V0.027 Image 7) */}
      <div
        style={{
          flex: 1.15,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "1.08fr 0.92fr",
          gap: 14,
        }}
      >
        {/* Top-Left: Button Visualizer */}
        <section
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "16px 20px",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
            <div>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: "#FFFFFF" }}>
                Button Visualizer
              </div>
              <div style={{ fontSize: 12, color: "rgba(182, 200, 228, 0.75)", marginTop: 2 }}>
                Select a control on the controller to remap it.
              </div>
            </div>

            <div
              style={{
                display: "inline-flex",
                padding: 3,
                borderRadius: 999,
                background: "rgba(7, 14, 30, 0.7)",
                border: "1px solid rgba(138, 175, 235, 0.22)",
              }}
            >
              <button
                type="button"
                data-testid="buttons-side-front"
                onClick={() => {
                  playCue("nav");
                  setSide("front");
                  if (!FRONT_BUTTON_LIST.includes(selectedBtn)) setSelectedBtn("A");
                }}
                style={{
                  height: 28,
                  padding: "0 16px",
                  borderRadius: 999,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: side === "front" ? "#FFFFFF" : "transparent",
                  color: side === "front" ? "#0B162C" : "#A9B6C8",
                }}
              >
                Front
              </button>
              <button
                type="button"
                data-testid="buttons-side-back"
                onClick={() => {
                  playCue("nav");
                  setSide("rear");
                  if (!backButtons.includes(selectedBtn)) {
                    setSelectedBtn(backButtons[0] ?? "LT");
                  }
                }}
                style={{
                  height: 28,
                  padding: "0 16px",
                  borderRadius: 999,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: side === "rear" ? "#FFFFFF" : "transparent",
                  color: side === "rear" ? "#0B162C" : "#A9B6C8",
                }}
              >
                Back
              </button>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              paddingTop: 4,
            }}
          >
            <PhysicalControllerOverlay
              modelId={slot.model_id}
              imageSrc={side === "front" ? slot.image_path : slot.rear_image_path}
              view={side}
              mode={side === "rear" ? "macros" : "buttons"}
              allowedKeys={side === "rear" ? backButtons : undefined}
              selectedKey={side === "rear" ? "" : selectedBtn}
              modifiedKeys={modifiedSet}
              onSelectKey={(key) => {
                if (PADDLE_SET.has(key)) {
                  playCue("enter");
                  if (onOpenMacroSlot) {
                    onOpenMacroSlot(key as MacroSlotId);
                  } else {
                    setPaddleNotice(`${key} is a hardware macro paddle (not a ChangeKey remap button). Open Macros to program ${key}.`);
                  }
                  return;
                }
                playCue("nav");
                setPaddleNotice(null);
                setSelectedBtn(key);
              }}
              maxHeight={268}
            />
            {side === "rear" && (
              <div
                style={{
                  fontSize: 12,
                  color: "#93C5FD",
                  background: "rgba(59, 130, 246, 0.14)",
                  border: "1px solid rgba(125, 182, 255, 0.28)",
                  borderRadius: 10,
                  padding: "6px 12px",
                  textAlign: "center",
                }}
              >
                {paddleNotice ??
                  "M1-M6 are programmable macro paddles, not standard remap buttons. Click any paddle to open it in Macros."}
              </div>
            )}
          </div>
        </section>

        {/* Top-Right: Select a control (YOU PRESS -> GAME GETS + Quick Presets + Turbo + All assignments) */}
        <section
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "16px 20px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 12,
            minHeight: 0,
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h3 style={{ fontFamily: "var(--font-display)", fontSize: 21, fontWeight: 700, color: "#FFFFFF" }}>
              {selectedBtn ? `${selectedBtn} control` : "Select a control"}
            </h3>
            {isRemapped ? (
              <button
                type="button"
                onClick={() => assignMapping(selectedBtn, selectedBtn)}
                className={chipCls}
                style={{ height: 26, padding: "0 10px", fontSize: 11 }}
              >
                Restore {selectedBtn} &#x2192; {selectedBtn}
              </button>
            ) : (
              <span style={{ fontSize: 11.5, color: "#8E9DB8" }}>Hardware ChangeKey</span>
            )}
          </div>

          {/* YOU PRESS -> GAME GETS box matching V0.027 Image 7 */}
          <div
            className={subCls}
            style={{
              borderRadius: 14,
              padding: "14px 18px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto 1fr",
                alignItems: "center",
                gap: 14,
                textAlign: "center",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#93A8C8" }}>
                  YOU PRESS
                </span>
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    background: "rgba(47, 123, 255, 0.2)",
                    border: "1.5px solid rgba(125, 182, 255, 0.65)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 14,
                    fontWeight: 700,
                    color: "#FFFFFF",
                  }}
                >
                  {selectedBtn}
                </div>
                <span style={{ fontSize: 11.5, color: "#A9B6C8" }}>Physical input</span>
              </div>

              <span style={{ fontSize: 22, color: "#60A5FA" }}>&#x2192;</span>

              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#93A8C8" }}>
                  GAME GETS
                </span>
                <div
                  data-testid="buttons-current-target"
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    background: isRemapped
                      ? "rgba(52, 211, 153, 0.22)"
                      : "rgba(255, 255, 255, 0.08)",
                    border: isRemapped
                      ? "1.5px solid #34D399"
                      : "1.5px solid rgba(255, 255, 255, 0.25)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 13,
                    fontWeight: 700,
                    color: "#FFFFFF",
                  }}
                >
                  {currentTarget === "Disabled" ? "OFF" : currentTarget.replace("D-pad ", "D-")}
                </div>
                <span style={{ fontSize: 11.5, color: "#A9B6C8" }}>
                  Pick its new job below
                </span>
              </div>
            </div>

            <div style={{ fontSize: 12, color: "rgba(182, 200, 228, 0.8)" }}>
              {slot.connected
                ? "Click a control on the controller, or press it physically to select."
                : "Select a control on the picture. Physical detection is unavailable while offline."}
            </div>
          </div>

          {/* Quick Layout Swap Presets + Turbo Row (dense, zero wasted vertical space) */}
          <div className={subCls} style={{ borderRadius: 12, padding: "10px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, color: "#A9B6C8", fontWeight: 600 }}>Quick Layout Swap</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" onClick={() => applySwapPreset("nintendo")} className={chipCls} style={{ height: 26, padding: "0 10px", fontSize: 11 }}>
                  Nintendo AB/XY
                </button>
                <button type="button" onClick={() => applySwapPreset("tactical")} className={chipCls} style={{ height: 26, padding: "0 10px", fontSize: 11 }}>
                  Tactical B/R3
                </button>
                <button type="button" onClick={() => applySwapPreset("bumper_jumper")} className={chipCls} style={{ height: 26, padding: "0 10px", fontSize: 11 }}>
                  Bumper Jumper
                </button>
                <button type="button" onClick={() => applySwapPreset("reset")} className={chipCls} style={{ height: 26, padding: "0 10px", fontSize: 11 }}>
                  Reset All
                </button>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", paddingTop: 8, borderTop: "1px solid rgba(175,200,255,0.1)" }}>
              <span style={{ fontSize: 12, color: "#A9B6C8", fontWeight: 600 }}>
                Turbo ({selectedBtn}):
              </span>
              <div style={{ display: "flex", gap: 5 }}>
                {[0, 5, 10, 15, 20].map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => setTurboForSelected(hz)}
                    className={currentTurboHz === hz ? activeChipCls : chipCls}
                    style={{ height: 26, padding: "0 9px", fontSize: 11 }}
                  >
                    {hz === 0 ? "Off" : `${hz} Hz`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Actions matching V0.027 Image 7 */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ fontSize: 11.5, color: "#93A8C8" }}>
              {slot.connected ? "Ready to sync over BLE" : "Saved in local working draft"}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, position: "relative" }}>
              <button
                type="button"
                data-testid="buttons-all-assignments-btn"
                onClick={() => setAllAssignmentsOpen(true)}
                className="x20-btn"
                style={{ height: 38, padding: "0 18px", borderRadius: 999, fontSize: 13 }}
              >
                All assignments ({remappedList.length})
              </button>
              <button
                type="button"
                aria-label="Swap presets"
                onClick={() => setMoreMenuOpen((v) => !v)}
                className="x20-btn"
                style={{ width: 38, height: 38, padding: 0, borderRadius: "50%", fontSize: 16 }}
              >
                &hellip;
              </button>

              {moreMenuOpen && (
                <div
                  className="ds-glass"
                  style={{
                    position: "absolute",
                    bottom: 44,
                    right: 0,
                    width: 210,
                    padding: 8,
                    borderRadius: 14,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    zIndex: 40,
                  }}
                >
                  {[
                    { id: "nintendo", label: "Nintendo AB / XY Swap" },
                    { id: "tactical", label: "Tactical (B <-> R3)" },
                    { id: "bumper_jumper", label: "Bumper Jumper (A <-> LB)" },
                    { id: "reset", label: "Reset all to default" },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        applySwapPreset(p.id as "nintendo" | "tactical" | "bumper_jumper" | "reset")
                      }
                      className={chipCls}
                      style={{ justifyContent: "flex-start", height: 30, padding: "0 10px", fontSize: 12 }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Full-Width 6-Box "Buttons showcase" matching V0.027 Image 7 */}
      <section
        className={cardCls}
        style={{
          borderRadius: 18,
          padding: "14px 18px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: "#FFFFFF" }}>
            Buttons showcase
          </div>
          <div style={{ fontSize: 12, color: "rgba(182, 200, 228, 0.78)" }}>
            Assign new job for <strong style={{ color: "#FFFFFF" }}>{selectedBtn}</strong>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1.15fr 0.95fr 0.95fr 0.95fr",
            gap: 10,
          }}
        >
          {/* 1. FACE Diamond */}
          <ShowcaseBox title="FACE" subCls={subCls}>
            <div style={{ display: "grid", gridTemplateColumns: "34px 34px 34px", gridTemplateRows: "30px 30px 30px", placeItems: "center", gap: 2 }}>
              <div />
              <FaceCircle label="Y" color="#FACC15" active={targetActive("Y")} onClick={() => assignMapping(selectedBtn, "Y")} />
              <div />
              <FaceCircle label="X" color="#60A5FA" active={targetActive("X")} onClick={() => assignMapping(selectedBtn, "X")} />
              <div />
              <FaceCircle label="B" color="#F87171" active={targetActive("B")} onClick={() => assignMapping(selectedBtn, "B")} />
              <div />
              <FaceCircle label="A" color="#4ADE80" active={targetActive("A")} onClick={() => assignMapping(selectedBtn, "A")} />
              <div />
            </div>
          </ShowcaseBox>

          {/* 2. D-PAD Cross */}
          <ShowcaseBox title="D-PAD" subCls={subCls}>
            <div style={{ display: "grid", gridTemplateColumns: "30px 30px 30px", gridTemplateRows: "28px 28px 28px", placeItems: "center", gap: 2 }}>
              <div />
              <DpadKey label="↑" active={targetActive("D-pad Up")} onClick={() => assignMapping(selectedBtn, "D-pad Up")} />
              <div />
              <DpadKey label="←" active={targetActive("D-pad Left")} onClick={() => assignMapping(selectedBtn, "D-pad Left")} />
              <div style={{ width: 22, height: 22, borderRadius: 6, background: "rgba(255,255,255,0.06)" }} />
              <DpadKey label="→" active={targetActive("D-pad Right")} onClick={() => assignMapping(selectedBtn, "D-pad Right")} />
              <div />
              <DpadKey label="↓" active={targetActive("D-pad Down")} onClick={() => assignMapping(selectedBtn, "D-pad Down")} />
              <div />
            </div>
          </ShowcaseBox>

          {/* 3. SHOULDERS */}
          <ShowcaseBox title="SHOULDERS" subCls={subCls}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, width: "100%", padding: "0 6px" }}>
              {["LT", "RT", "LB", "RB"].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => assignMapping(selectedBtn, k)}
                  style={{
                    height: k.endsWith("T") ? 38 : 28,
                    borderRadius: 10,
                    cursor: "pointer",
                    fontSize: 12,
                    fontWeight: 700,
                    background: targetActive(k) ? "#2F7BFF" : "rgba(255,255,255,0.09)",
                    border: targetActive(k) ? "1px solid #93C5FD" : "1px solid rgba(255,255,255,0.12)",
                    color: "#FFFFFF",
                  }}
                >
                  {k}
                </button>
              ))}
            </div>
          </ShowcaseBox>

          {/* 4. STICKS */}
          <ShowcaseBox title="STICKS" subCls={subCls}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
              {[
                { id: "L3", sub: "Left" },
                { id: "R3", sub: "Right" },
              ].map((s) => (
                <div key={s.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                  <button
                    type="button"
                    onClick={() => assignMapping(selectedBtn, s.id)}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: "50%",
                      cursor: "pointer",
                      fontSize: 12.5,
                      fontWeight: 700,
                      background: targetActive(s.id) ? "#2F7BFF" : "rgba(255,255,255,0.1)",
                      border: targetActive(s.id) ? "1.5px solid #93C5FD" : "1px solid rgba(255,255,255,0.18)",
                      color: "#FFFFFF",
                    }}
                  >
                    {s.id}
                  </button>
                  <span style={{ fontSize: 10.5, color: "#93A8C8" }}>{s.sub}</span>
                </div>
              ))}
            </div>
          </ShowcaseBox>

          {/* 5. SYSTEM */}
          <ShowcaseBox title="SYSTEM" subCls={subCls}>
            <div style={{ display: "flex", gap: 8 }}>
              {["View", "Menu"].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => assignMapping(selectedBtn, k)}
                  style={{
                    height: 32,
                    padding: "0 13px",
                    borderRadius: 999,
                    cursor: "pointer",
                    fontSize: 12,
                    fontWeight: 600,
                    background: targetActive(k) ? "#2F7BFF" : "rgba(255,255,255,0.09)",
                    border: targetActive(k) ? "1px solid #93C5FD" : "1px solid rgba(255,255,255,0.14)",
                    color: "#FFFFFF",
                  }}
                >
                  {k}
                </button>
              ))}
            </div>
          </ShowcaseBox>

          {/* 6. SPECIAL */}
          <ShowcaseBox title="SPECIAL" subCls={subCls}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%", padding: "0 8px" }}>
              <button
                type="button"
                onClick={() => assignMapping(selectedBtn, selectedBtn)}
                style={{
                  height: 32,
                  borderRadius: 999,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                  background: !isRemapped ? "rgba(47, 123, 255, 0.25)" : "rgba(255,255,255,0.09)",
                  border: "1px solid rgba(255,255,255,0.16)",
                  color: "#FFFFFF",
                }}
              >
                &#x21BA; Default
              </button>
              <button
                type="button"
                onClick={() => assignMapping(selectedBtn, "Disabled")}
                style={{
                  height: 26,
                  borderRadius: 999,
                  cursor: "pointer",
                  fontSize: 11,
                  fontWeight: 600,
                  background: targetActive("Disabled") ? "rgba(239, 68, 68, 0.28)" : "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  color: targetActive("Disabled") ? "#FCA5A5" : "#A9B6C8",
                }}
              >
                Disable input
              </button>
            </div>
          </ShowcaseBox>
        </div>
      </section>

      {/* All Assignments Modal */}
      {allAssignmentsOpen && (
        <div
          onClick={() => setAllAssignmentsOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 90,
            background: "rgba(3, 6, 14, 0.78)",
            backdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            padding: 24,
          }}
        >
          <div
            className={cardCls}
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(560px, 100%)", padding: 22, borderRadius: 20, display: "flex", flexDirection: "column", gap: 12 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 17, fontWeight: 700 }}>All Button Assignments</div>
              <button type="button" onClick={() => setAllAssignmentsOpen(false)} className={chipCls}>
                Close
              </button>
            </div>
            {remappedList.length === 0 ? (
              <div style={{ fontSize: 13, color: "#A9B6C8" }}>
                Every button is currently on its factory default mapping.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {remappedList.map(([src, dst]) => (
                  <div
                    key={src}
                    className={subCls}
                    style={{
                      padding: "8px 12px",
                      borderRadius: 10,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                      {src} &#x2192; <span style={{ color: "#6EE7B7" }}>{dst}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => assignMapping(src, src)}
                      className={chipCls}
                      style={{ height: 24, padding: "0 10px", fontSize: 11 }}
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ShowcaseBox({
  title,
  subCls,
  children,
}: {
  title: string;
  subCls: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={subCls}
      style={{
        borderRadius: 14,
        padding: "10px 10px 12px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        minHeight: 128,
      }}
    >
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: "0.08em",
          color: "#93B4E8",
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
        }}
      >
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: "#60A5FA" }} />
        {title}
      </div>
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}>
        {children}
      </div>
    </div>
  );
}

function FaceCircle({
  label,
  color,
  active,
  onClick,
}: {
  label: string;
  color: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: 32,
        height: 32,
        borderRadius: "50%",
        cursor: "pointer",
        fontSize: 12.5,
        fontWeight: 700,
        color: active ? "#071022" : color,
        background: active ? color : `${color}22`,
        border: `1.5px solid ${active ? "#FFFFFF" : `${color}66`}`,
      }}
    >
      {label}
    </button>
  );
}

function DpadKey({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: 28,
        height: 28,
        borderRadius: 7,
        cursor: "pointer",
        fontSize: 13,
        fontWeight: 700,
        background: active ? "#2F7BFF" : "rgba(255,255,255,0.1)",
        border: active ? "1px solid #93C5FD" : "1px solid rgba(255,255,255,0.14)",
        color: "#FFFFFF",
      }}
    >
      {label}
    </button>
  );
}
