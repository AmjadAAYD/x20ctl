import { useEffect, useMemo, useRef, useState } from "react";
import { backend, type PlayerSlot } from "../../bridge";
import { playCue } from "../../audio";
import { PhysicalControllerOverlay } from "../../components/PhysicalControllerOverlay";
import { useEscapeLayer } from "../../lib/escapeStack";
import type {
  MacroSlotId,
  MacroSlotSettings,
  MacroStep,
  StudioConfigState,
  StudioVariant,
} from "./studioConfig";

interface MacrosPageProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  variant: StudioVariant;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
}

const MAX_FIRMWARE_STEPS = 42;

function makeStep(
  id: string,
  action: string,
  durationMs: number,
  pauseMs: number,
  track?: MacroStep["track"]
): MacroStep {
  return {
    id,
    track:
      track ??
      (action === "WAIT"
        ? "Pause"
        : action.startsWith("LS")
          ? "Left stick"
          : action.startsWith("RS")
            ? "Right stick"
            : "Buttons"),
    action,
    startMs: 0,
    durationMs,
    pauseMs,
  };
}

const QUICK_PRESETS: { id: string; label: string; steps: MacroStep[] }[] = [
  {
    id: "rapid_fire",
    label: "Rapid Fire (RT)",
    steps: [
      makeStep("rf1", "RT", 35, 30),
      makeStep("rf2", "RT", 35, 30),
      makeStep("rf3", "RT", 35, 30),
    ],
  },
  {
    id: "drop_shot",
    label: "Drop Shot (B + RT)",
    steps: [
      makeStep("ds1", "B", 120, 25),
      makeStep("ds2", "RT", 200, 35),
    ],
  },
  {
    id: "auto_sprint",
    label: "Auto Sprint (L3)",
    steps: [
      makeStep("as1", "L3", 60, 35),
      makeStep("as2", "L3", 60, 35),
    ],
  },
  {
    id: "jump_shot",
    label: "Jump Shot (A + RT)",
    steps: [
      makeStep("js1", "A", 70, 20),
      makeStep("js2", "RT", 170, 30),
    ],
  },
];

const EVENT_BUTTONS = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "L3", "R3", "Up", "Down", "Left", "Right", "View", "Menu"];
const STICK_DIRS = ["LS Up", "LS Down", "LS Left", "LS Right", "RS Up", "RS Down", "RS Left", "RS Right"];
const PLAYBACK_MODES: MacroSlotSettings["playbackMode"][] = [
  "Once",
  "Hold Loop",
  "Toggle Loop",
  "Repeat N",
];
const SPEEDS = [0.5, 1.0, 1.5, 2.0];

export function MacrosPage({ slot, config, variant, onChange }: MacrosPageProps) {
  const availableSlots = useMemo<MacroSlotId[]>(() => {
    return slot.macro_slots.filter((s): s is MacroSlotId =>
      ["M1", "M2", "M3", "M4", "M5", "M6"].includes(s)
    );
  }, [slot.macro_slots]);

  const [selectedSlot, setSelectedSlot] = useState<MacroSlotId>(
    availableSlots.includes(config.selectedMacroSlot)
      ? config.selectedMacroSlot
      : availableSlots[0] ?? "M1"
  );
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(0);
  const [editorTab, setEditorTab] = useState<"buttons" | "sticks" | "timing" | "actions">("buttons");
  const [zoomPct, setZoomPct] = useState(100);
  const [recording, setRecording] = useState(false);
  const [readingMacro, setReadingMacro] = useState(false);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const playTimerRef = useRef<number | null>(null);

  useEscapeLayer(recording, () => setRecording(false));

  useEffect(() => {
    if (availableSlots.includes(config.selectedMacroSlot)) {
      setSelectedSlot(config.selectedMacroSlot);
      setSelectedStepIdx(0);
    } else if (availableSlots.length > 0 && !availableSlots.includes(selectedSlot)) {
      setSelectedSlot(availableSlots[0]);
    }
  }, [availableSlots, config.selectedMacroSlot]);

  useEffect(() => {
    return () => {
      if (playTimerRef.current) window.clearTimeout(playTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const MAP: [number, string][] = [
      [0, "A"], [1, "B"], [2, "X"], [3, "Y"],
      [4, "LB"], [5, "RB"], [6, "LT"], [7, "RT"],
      [10, "L3"], [11, "R3"], [12, "Up"], [13, "Down"], [14, "Left"], [15, "Right"],
    ];
    let raf = 0;
    const prevDown = new Set<number>();
    const poll = () => {
      const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
      for (const pad of pads) {
        if (!pad) continue;
        for (const [idx, label] of MAP) {
          const isDown = Boolean(pad.buttons[idx]?.pressed);
          if (isDown && !prevDown.has(idx)) {
            appendStep(label);
            prevDown.add(idx);
          } else if (!isDown) {
            prevDown.delete(idx);
          }
        }
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [recording, selectedSlot]);

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  const steps: MacroStep[] = config.macros[selectedSlot] ?? [];
  const pcSettings: MacroSlotSettings = config.macroSettings[selectedSlot] ?? {
    playbackMode: "Once",
    repeatCount: 2,
    speed: 1.0,
    cooldownMs: 40,
    humanJitterMs: 0,
    interruptOnRelease: false,
    pcTriggerButton: selectedSlot,
  };
  const totalDurationMs = steps.reduce((acc, s) => acc + s.durationMs + (s.pauseMs ?? 0), 0);
  const activeStep = steps[selectedStepIdx] ?? null;

  function setSteps(next: MacroStep[]) {
    const capped = next.slice(0, MAX_FIRMWARE_STEPS);
    onChange((prev) => ({
      ...prev,
      selectedMacroSlot: selectedSlot,
      macros: { ...prev.macros, [selectedSlot]: capped },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function updatePcSettings(patch: Partial<MacroSlotSettings>) {
    playCue("button");
    onChange((prev) => ({
      ...prev,
      macroSettings: {
        ...prev.macroSettings,
        [selectedSlot]: { ...pcSettings, ...patch },
      },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function appendStep(action: string, track?: MacroStep["track"]) {
    if (steps.length >= MAX_FIRMWARE_STEPS) {
      setStatusNote(`Hardware limit reached (${MAX_FIRMWARE_STEPS} steps).`);
      return;
    }
    playCue("button");
    const isWait = action === "WAIT";
    const newStep = makeStep(
      `${selectedSlot}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      isWait ? 0 : 65,
      isWait ? 65 : 35,
      track
    );
    setSteps([...steps, newStep]);
    setSelectedStepIdx(steps.length);
  }

  function updateStep(index: number, patch: Partial<MacroStep>) {
    setSteps(steps.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  function removeStep(index: number) {
    playCue("back");
    const next = steps.filter((_, i) => i !== index);
    setSteps(next);
    setSelectedStepIdx(Math.max(0, Math.min(selectedStepIdx, next.length - 1)));
  }

  function handlePreviewPlayhead() {
    if (steps.length === 0) return;
    playCue("enter");
    if (playTimerRef.current) window.clearTimeout(playTimerRef.current);
    let idx = 0;
    const tick = () => {
      if (idx >= steps.length) {
        setPlayingIdx(null);
        return;
      }
      setPlayingIdx(idx);
      const st = steps[idx];
      const delay = Math.max(70, Math.round((st.durationMs + (st.pauseMs ?? 0)) / pcSettings.speed));
      idx += 1;
      playTimerRef.current = window.setTimeout(tick, delay);
    };
    tick();
  }

  async function handleSimulateRust() {
    playCue("enter");
    try {
      const res = await backend.simulatePcMacroSequence(
        selectedSlot,
        pcSettings.playbackMode,
        pcSettings.speed,
        pcSettings.repeatCount,
        pcSettings.cooldownMs,
        pcSettings.humanJitterMs,
        pcSettings.interruptOnRelease,
        steps.map((s) => ({
          action: s.action,
          duration_ms: s.durationMs,
          pause_ms: s.pauseMs ?? 0,
        }))
      );
      setSimResult(res.summary);
      setStatusNote(res.summary);
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleReadMacroFromHardware() {
    playCue("enter");
    setReadingMacro(true);
    setStatusNote(`Reading ${selectedSlot} from ${slot.display_name}...`);
    try {
      const readout = await backend.readControllerMacros(slot.slot_index, selectedSlot);
      if (!readout.connected) {
        setStatusNote(readout.summary);
        return;
      }
      const matched =
        readout.slots.find((s) => s.slot_name.toUpperCase() === selectedSlot.toUpperCase()) ??
        readout.slots[0];
      if (!matched || matched.steps.length === 0) {
        onChange((prev) => ({
          ...prev,
          macros: { ...prev.macros, [selectedSlot]: [] },
        }));
        setStatusNote(readout.summary || `${selectedSlot} is empty on ${readout.device_name}.`);
        return;
      }
      const imported: MacroStep[] = matched.steps.slice(0, MAX_FIRMWARE_STEPS).map((hw, idx) => {
        const label = hw.is_pause || hw.keys.length === 0 ? "WAIT" : hw.keys.join(" + ");
        return makeStep(
          `${selectedSlot}-hw-${Date.now()}-${idx}`,
          label,
          hw.is_pause ? 0 : Math.max(5, hw.duration_ms),
          hw.is_pause ? Math.max(5, hw.duration_ms) : 0
        );
      });
      onChange((prev) => ({
        ...prev,
        macros: { ...prev.macros, [selectedSlot]: imported },
        macroSettings: {
          ...prev.macroSettings,
          [selectedSlot]: {
            ...prev.macroSettings[selectedSlot],
            playbackMode: matched.trigger_mode === 1 ? "Hold Loop" : "Once",
          },
        },
      }));
      playCue("success");
      setStatusNote(readout.summary);
    } catch (err) {
      playCue("error");
      setStatusNote(err instanceof Error ? err.message : String(err));
    } finally {
      setReadingMacro(false);
    }
  }

  const populatedSet = useMemo(() => {
    const set = new Set<string>();
    for (const sid of availableSlots) {
      if ((config.macros[sid] ?? []).length > 0) set.add(sid);
    }
    if (playingIdx !== null) set.add(selectedSlot);
    return set;
  }, [availableSlots, config.macros, playingIdx, selectedSlot]);

  const timelineTracks: { id: string; label: string; match: (s: MacroStep) => boolean; color: string }[] = [
    { id: "Buttons", label: "Buttons", match: (s) => s.track === "Buttons" || s.track === "Triggers", color: "#3B82F6" },
    { id: "Left stick", label: "Left stick", match: (s) => s.track === "Left stick", color: "#34D399" },
    { id: "Right stick", label: "Right stick", match: (s) => s.track === "Right stick", color: "#A78BFA" },
    { id: "Pause", label: "Pause", match: (s) => s.track === "Pause", color: "#F59E0B" },
  ];

  const rulerMax = Math.max(195, Math.ceil((totalDurationMs || 195) / 65) * 65);

  return (
    <div
      data-testid="macros-workbench"
      style={{
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "6px 28px 10px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      {/* Top Status Strip matching V0.027 Image 9 */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13, flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <strong style={{ color: "#FFFFFF", fontSize: 14.5 }}>Working Draft</strong>
          <span style={{ color: slot.connected ? "#6EE7B7" : "#F59E0B", fontWeight: 600 }}>
            ● {slot.connected ? "Live input" : "No input"}
          </span>
          <span style={{ color: "rgba(182, 200, 228, 0.78)" }}>
            {statusNote ?? "Local macro drafts"}
          </span>
        </div>
        <span style={{ fontSize: 12, color: "#93B4E8" }}>
          {slot.display_name} · {availableSlots.length} macro paddles · 42 steps/slot (5 ms ticks, 8-way stick headings)
        </span>
      </div>

      {/* Top Row: Left Programmable Buttons + Right 4-Track Sequence Timeline (1:1 V0.027 Image 9) */}
      <div
        style={{
          flex: 1.15,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "310px 1fr",
          gap: 14,
        }}
      >
        {/* Top-Left: Programmable buttons */}
        <section
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 10,
            minHeight: 0,
          }}
        >
          <div>
            <div style={{ fontSize: 15.5, fontWeight: 700, color: "#FFFFFF" }}>
              Programmable buttons
            </div>
            <div style={{ fontSize: 12, color: "rgba(182, 200, 228, 0.76)", marginTop: 2 }}>
              Pick the paddle that plays this sequence
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <PhysicalControllerOverlay
              modelId={slot.model_id}
              imageSrc={slot.rear_image_path}
              view="rear"
              mode="macros"
              allowedKeys={availableSlots}
              selectedKey={selectedSlot}
              modifiedKeys={populatedSet}
              onSelectKey={(k) => {
                if (availableSlots.includes(k as MacroSlotId)) {
                  playCue("nav");
                  setSelectedSlot(k as MacroSlotId);
                  setSelectedStepIdx(0);
                }
              }}
              maxHeight={185}
            />
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${Math.max(2, availableSlots.length)}, minmax(0, 1fr))`,
              gap: 6,
            }}
          >
            {(availableSlots.length > 0 ? availableSlots : (["M1", "M2"] as MacroSlotId[])).map((sid) => {
              const active = selectedSlot === sid;
              const cnt = (config.macros[sid] ?? []).length;
              return (
                <button
                  key={sid}
                  type="button"
                  data-testid={`macro-slot-${sid}`}
                  onClick={() => {
                    playCue("nav");
                    setSelectedSlot(sid);
                    setSelectedStepIdx(0);
                  }}
                  style={{
                    padding: "7px 4px",
                    borderRadius: 10,
                    cursor: "pointer",
                    background: active ? "#2F7BFF" : "rgba(255, 255, 255, 0.06)",
                    border: active ? "1px solid #93C5FD" : "1px solid rgba(255, 255, 255, 0.12)",
                    color: "#FFFFFF",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 2,
                  }}
                >
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>{sid}</span>
                  <span style={{ fontSize: 9.5, opacity: 0.78 }}>{cnt === 0 ? "Empty" : `${cnt} ev`}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Top-Right: M1 · Sequence + 4-Track Proportional Timeline */}
        <section
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "14px 18px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 10,
            minHeight: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 19, fontWeight: 700, color: "#FFFFFF" }}>
                {selectedSlot} · Sequence
              </div>
              <div style={{ fontSize: 11.5, color: "#A9B6C8", marginTop: 1 }}>
                Events {steps.length} · Capacity {steps.length} / {MAX_FIRMWARE_STEPS} · {totalDurationMs} ms
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                data-testid="macro-read-btn"
                disabled={readingMacro}
                onClick={() => void handleReadMacroFromHardware()}
                className={chipCls}
                style={{ height: 32, padding: "0 13px", fontSize: 12, opacity: readingMacro ? 0.65 : 1 }}
              >
                {readingMacro ? "Reading..." : "Read Macro"}
              </button>
              <button
                type="button"
                data-testid="macro-record-btn"
                onClick={() => {
                  playCue("button");
                  setRecording((v) => !v);
                }}
                className={recording ? activeChipCls : chipCls}
                style={{ height: 32, padding: "0 13px", fontSize: 12 }}
              >
                <span style={{ color: "#F87171", marginRight: 5 }}>●</span>
                {recording ? "Stop" : "Record"}
              </button>
              <button
                type="button"
                onClick={() => appendStep("A", "Buttons")}
                data-testid="macro-add-event-btn"
                className="x20-btn-primary x20-btn-sm"
                style={{ height: 32, padding: "0 14px", fontSize: 12 }}
              >
                + Add event
              </button>
              <button
                type="button"
                onClick={handlePreviewPlayhead}
                disabled={steps.length === 0}
                className={chipCls}
                style={{ height: 32, padding: "0 13px", fontSize: 12 }}
              >
                {playingIdx !== null ? "Playing..." : "Preview"}
              </button>
              <button
                type="button"
                onClick={() => void handleSimulateRust()}
                data-testid="macro-simulate-btn"
                className={chipCls}
                style={{ height: 32, padding: "0 13px", fontSize: 12 }}
              >
                Verify Engine
              </button>
            </div>
          </div>

          {/* 4-Track Proportional Timeline matching V0.027 Image 9 */}
          <div
            className={subCls}
            style={{
              flex: 1,
              minHeight: 155,
              borderRadius: 14,
              padding: "8px 12px",
              display: "flex",
              flexDirection: "column",
              position: "relative",
              overflowX: "auto",
            }}
          >
            {/* Ms Ruler */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "104px 1fr",
                fontSize: 10.5,
                color: "#8CA2C4",
                paddingBottom: 6,
                borderBottom: "1px solid rgba(138, 175, 235, 0.14)",
              }}
            >
              <span />
              <div style={{ display: "flex", justifyContent: "space-between", paddingRight: 16 }}>
                <span>0 ms</span>
                <span>{Math.round(rulerMax / 3)} ms</span>
                <span>{Math.round((rulerMax * 2) / 3)} ms</span>
                <span>{rulerMax} ms</span>
              </div>
            </div>

            {/* 4 Track Rows */}
            <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-around", position: "relative" }}>
              {timelineTracks.map((tr) => (
                <div
                  key={tr.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "104px 1fr",
                    alignItems: "center",
                    minHeight: 30,
                    borderBottom: "1px solid rgba(138, 175, 235, 0.08)",
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 9px",
                      borderRadius: 8,
                      background: "rgba(255, 255, 255, 0.05)",
                      fontSize: 11.5,
                      color: "#DCEBFF",
                      width: 94,
                    }}
                  >
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: tr.color }} />
                    {tr.label}
                  </span>

                  <div style={{ display: "flex", alignItems: "center", gap: 6, paddingLeft: 10, flexWrap: "nowrap" }}>
                    {steps.map((st, idx) => {
                      if (!tr.match(st)) return null;
                      const sel = selectedStepIdx === idx;
                      const playing = playingIdx === idx;
                      const widthPx = Math.max(44, Math.round(((st.durationMs || st.pauseMs || 40) / 100) * 62 * (zoomPct / 100)));
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            playCue("nav");
                            setSelectedStepIdx(idx);
                          }}
                          style={{
                            height: 24,
                            minWidth: widthPx,
                            padding: "0 8px",
                            borderRadius: 6,
                            border: sel ? "1.5px solid #FFFFFF" : "1px solid rgba(255,255,255,0.22)",
                            background: playing ? "#34D399" : `${tr.color}55`,
                            color: "#FFFFFF",
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {st.action} ({st.durationMs || st.pauseMs}ms)
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Empty Sequence Centered Prompt matching Image 9 */}
              {steps.length === 0 && (
                <div
                  style={{
                    position: "absolute",
                    left: 110,
                    right: 0,
                    top: 0,
                    bottom: 0,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    pointerEvents: "none",
                  }}
                >
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#EDF2F8" }}>
                    No events in this sequence yet
                  </div>
                  <div style={{ fontSize: 12, color: "#9BB0CC" }}>
                    An event is what the paddle presses, and for how long. Add one, then pick its buttons below.
                  </div>
                  <button
                    type="button"
                    onClick={() => appendStep("A", "Buttons")}
                    className="x20-btn-primary x20-btn-sm"
                    style={{ pointerEvents: "auto", height: 32, padding: "0 16px", marginTop: 2 }}
                  >
                    + Add first event
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Quick Presets + Timeline Zoom Footer */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, color: "#93A8C8" }}>Quick presets</span>
              {QUICK_PRESETS.map((qp) => (
                <button
                  key={qp.id}
                  type="button"
                  onClick={() => {
                    playCue("enter");
                    setSteps(qp.steps.map((s, i) => ({ ...s, id: `${qp.id}-${Date.now()}-${i}` })));
                    setSelectedStepIdx(0);
                  }}
                  className={chipCls}
                  style={{ height: 26, padding: "0 10px", fontSize: 11 }}
                >
                  {qp.label}
                </button>
              ))}
            </div>

            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#A9B6C8" }}>
              <span>Timeline zoom</span>
              <button type="button" onClick={() => setZoomPct((z) => Math.max(50, z - 25))} className={chipCls} style={{ width: 24, height: 24, padding: 0 }}>-</button>
              <strong style={{ color: "#FFFFFF", minWidth: 36, textAlign: "center" }}>{zoomPct}%</strong>
              <button type="button" onClick={() => setZoomPct((z) => Math.min(200, z + 25))} className={chipCls} style={{ width: 24, height: 24, padding: 0 }}>+</button>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Full-Width Event Editor matching V0.027 Image 9 (Buttons | Sticks | Timing | Actions) */}
      <section
        className={cardCls}
        style={{
          borderRadius: 18,
          padding: "14px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          minHeight: 146,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#FFFFFF" }}>Event editor</div>
            <div style={{ fontSize: 11.5, color: "#A9B6C8" }}>
              {activeStep
                ? `Editing event #${selectedStepIdx + 1}: ${activeStep.action} · Hold ${activeStep.durationMs} ms · Pause ${activeStep.pauseMs ?? 0} ms`
                : "Select or add an event to edit it."}
            </div>
          </div>

          <div
            style={{
              display: "inline-flex",
              padding: 3,
              borderRadius: 999,
              background: "rgba(7, 14, 30, 0.72)",
              border: "1px solid rgba(138, 175, 235, 0.22)",
              gap: 4,
            }}
          >
            {(
              [
                { id: "buttons", label: "Buttons" },
                { id: "sticks", label: "Sticks" },
                { id: "timing", label: "Timing" },
                { id: "actions", label: "Actions" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  playCue("nav");
                  setEditorTab(t.id);
                }}
                style={{
                  height: 28,
                  padding: "0 16px",
                  borderRadius: 999,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                  background: editorTab === t.id ? "#FFFFFF" : "transparent",
                  color: editorTab === t.id ? "#0B162C" : "#A9B6C8",
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {editorTab === "buttons" && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {EVENT_BUTTONS.map((btn) => (
              <button
                key={btn}
                type="button"
                onClick={() => {
                  if (activeStep) updateStep(selectedStepIdx, { action: btn, track: "Buttons" });
                  else appendStep(btn, "Buttons");
                }}
                className={activeStep?.action === btn ? activeChipCls : chipCls}
                style={{ height: 30, padding: "0 12px", fontSize: 12 }}
              >
                {btn}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendStep("WAIT", "Pause")}
              className={chipCls}
              style={{ height: 30, padding: "0 12px", fontSize: 12, marginLeft: "auto" }}
            >
              + Add Pause (65ms)
            </button>
          </div>
        )}

        {editorTab === "sticks" && (
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
            {STICK_DIRS.map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => {
                  const tr = dir.startsWith("LS") ? "Left stick" : "Right stick";
                  if (activeStep) updateStep(selectedStepIdx, { action: dir, track: tr });
                  else appendStep(dir, tr);
                }}
                className={activeStep?.action === dir ? activeChipCls : chipCls}
                style={{ height: 30, padding: "0 13px", fontSize: 12 }}
              >
                {dir}
              </button>
            ))}
          </div>
        )}

        {editorTab === "timing" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 16, alignItems: "center" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span>Hold duration: <strong>{activeStep?.durationMs ?? 0} ms</strong></span>
              <input
                type="range"
                min={0}
                max={1000}
                step={5}
                disabled={!activeStep}
                value={activeStep?.durationMs ?? 0}
                onChange={(e) => activeStep && updateStep(selectedStepIdx, { durationMs: Number(e.target.value) })}
                style={{ accentColor: "#60A5FA" }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span>Pause after: <strong>{activeStep?.pauseMs ?? 0} ms</strong></span>
              <input
                type="range"
                min={0}
                max={1000}
                step={5}
                disabled={!activeStep}
                value={activeStep?.pauseMs ?? 0}
                onChange={(e) => activeStep && updateStep(selectedStepIdx, { pauseMs: Number(e.target.value) })}
                style={{ accentColor: "#F59E0B" }}
              />
            </label>
            <button
              type="button"
              disabled={!activeStep}
              onClick={() => activeStep && removeStep(selectedStepIdx)}
              className="x20-btn-danger x20-btn-sm"
              style={{ height: 32, padding: "0 14px" }}
            >
              Delete event
            </button>
          </div>
        )}

        {editorTab === "actions" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, color: "#93A8C8" }}>Playback:</span>
              {PLAYBACK_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updatePcSettings({ playbackMode: m })}
                  className={pcSettings.playbackMode === m ? activeChipCls : chipCls}
                  style={{ height: 28, padding: "0 11px", fontSize: 11.5 }}
                >
                  {m}
                </button>
              ))}
              <span style={{ fontSize: 12, color: "#93A8C8", marginLeft: 8 }}>Speed:</span>
              {SPEEDS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => updatePcSettings({ speed: sp })}
                  className={pcSettings.speed === sp ? activeChipCls : chipCls}
                  style={{ height: 28, padding: "0 9px", fontSize: 11.5 }}
                >
                  {sp}x
                </button>
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={() => updatePcSettings({ interruptOnRelease: !pcSettings.interruptOnRelease })}
                className={pcSettings.interruptOnRelease ? activeChipCls : chipCls}
                style={{ height: 28, padding: "0 11px", fontSize: 11.5 }}
              >
                Cancel by tap / release: {pcSettings.interruptOnRelease ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={() => setSteps([])}
                className="x20-btn-danger x20-btn-sm"
                style={{ height: 28, padding: "0 12px", fontSize: 11.5 }}
              >
                Clear {selectedSlot}
              </button>
            </div>
            {simResult && <div style={{ width: "100%", fontSize: 11.5, color: "#6EE7B7" }}>{simResult}</div>}
          </div>
        )}
      </section>
    </div>
  );
}
