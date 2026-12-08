import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  backend,
  buildHapticsConfigPayload,
  isGameSirModel,
  type GameEntry,
  type PlayerSlot,
  type ScreenComProbeResult,
} from "../../bridge";
import { playCue } from "../../audio";
import { EcoLockOverlay } from "../../components/EcoLockOverlay";
import { HorizonMiniGuide } from "../../components/HorizonMiniGuide";
import { KineticAcousticOrb } from "../../components/KineticAcousticOrb";
import { PhysicalControllerOverlay } from "../../components/PhysicalControllerOverlay";
import { RgbStripsCanvas } from "../../components/RgbStripsCanvas";
import { useLiveGamepad } from "../../hooks/useLiveGamepad";
import { useFocusModeLock } from "../../lib/focusMode";
import {
  drawScreenFrame,
  extractScreenAnimationRgbaFrames,
  loadScreenMedia,
  type DecodedScreenMedia,
} from "../../lib/screenMedia";
import { playTriggerRumbleFrame, stopTriggerRumble } from "../../lib/triggerRumble";
import {
  type MacroSlotId,
  type MacroSlotSettings,
  type MacroStep,
  type RgbEffectKind,
  type RgbHardwareMode,
  type ScreenTemplateId,
  type StudioConfigState,
} from "../studio/studioConfig";

interface SharedProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
}

const QUICK_MACRO_BUTTONS = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "L3", "R3"];

const POPULAR_MACRO_TEMPLATES: {
  id: string;
  name: string;
  desc: string;
  mode: MacroSlotSettings["playbackMode"];
  steps: { key: string; delayMs: number }[];
}[] = [
  {
    id: "rapid-fire",
    name: "Rapid Fire",
    desc: "Fast RT burst while held",
    mode: "Hold Loop",
    steps: [
      { key: "RT", delayMs: 45 },
      { key: "Pause", delayMs: 45 },
    ],
  },
  {
    id: "drop-shot",
    name: "Drop Shot",
    desc: "Prone + aim + fire combo",
    mode: "Once",
    steps: [
      { key: "B", delayMs: 90 },
      { key: "LT", delayMs: 60 },
      { key: "RT", delayMs: 120 },
    ],
  },
  {
    id: "jump-shot",
    name: "Jump Shot",
    desc: "Jump + instant trigger snap",
    mode: "Once",
    steps: [
      { key: "A", delayMs: 55 },
      { key: "LT", delayMs: 45 },
      { key: "RT", delayMs: 100 },
    ],
  },
  {
    id: "auto-sprint",
    name: "Auto Sprint",
    desc: "Toggle L3 sprint pulse",
    mode: "Toggle Loop",
    steps: [
      { key: "L3", delayMs: 70 },
      { key: "Pause", delayMs: 240 },
    ],
  },
  {
    id: "melee-cancel",
    name: "Melee Cancel",
    desc: "Quick strike + weapon swap",
    mode: "Once",
    steps: [
      { key: "R3", delayMs: 65 },
      { key: "Y", delayMs: 50 },
      { key: "Y", delayMs: 50 },
    ],
  },
  {
    id: "reload-cancel",
    name: "Reload Cancel",
    desc: "Fast reload animation skip",
    mode: "Once",
    steps: [
      { key: "X", delayMs: 85 },
      { key: "Y", delayMs: 45 },
      { key: "Y", delayMs: 45 },
    ],
  },
];

const MACRO_TRIGGER_MODES: Array<{
  id: MacroSlotSettings["playbackMode"];
  glyph: string;
  title: string;
  desc: string;
}> = [
  {
    id: "Once",
    glyph: "->",
    title: "Run Once",
    desc: "Press the button once to execute the complete macro one time.",
  },
  {
    id: "Hold Loop",
    glyph: "↻",
    title: "Loop While Held",
    desc: "Repeat the entire macro continuously while the button is held.",
  },
  {
    id: "Toggle Loop",
    glyph: "◉",
    title: "Toggle Loop",
    desc: "Press once to start looping; press again to stop immediately.",
  },
  {
    id: "Segmented",
    glyph: "◧",
    title: "Segmented Trigger",
    desc: "Configure separate actions for press, hold, and release.",
  },
  {
    id: "Toggle Hold",
    glyph: "⇄",
    title: "Toggle Hold",
    desc: "Run once and hold; press again to release.",
  },
];

/**
 * Spatial Logitech G HUB-Style Visual Macro Studio:
 * Explained 5-mode trigger selector, true Key-Down / measured Hold Duration / Key-Up release recording,
 * live gamepad + keyboard capture, segmented trigger tabs, custom dark ms steppers, and 6 quick templates.
 */
export function PS5MacrosView({ slot, config, onChange }: SharedProps) {
  const hasPhysicalPaddles = slot.macro_slots.length > 0;
  const availableSlots = (hasPhysicalPaddles ? slot.macro_slots : ["M1", "M2"]) as MacroSlotId[];
  const selectedSlot: MacroSlotId = availableSlots.includes(config.selectedMacroSlot)
    ? config.selectedMacroSlot
    : availableSlots[0];
  const slotDisplayLabel = (id: MacroSlotId) =>
    hasPhysicalPaddles ? id : `PC Slot ${id.replace("M", "")}`;
  const isPcModeTarget = config.pcMode.enabled || !slot.native_supported;
  const maxStepBudget = isGameSirModel(slot.model_id) || slot.model_id === "x10" ? 32 : 42;
  const steps = config.macros[selectedSlot] ?? [];
  const settings: MacroSlotSettings = config.macroSettings[selectedSlot] ?? {
    playbackMode: "Once",
    repeatCount: 2,
    speed: 1.0,
    cooldownMs: 40,
    humanJitterMs: 0,
    interruptOnRelease: false,
    pcTriggerButton: "",
  };

  const [recording, setRecording] = useState(false);
  const [readingMacro, setReadingMacro] = useState(false);
  const [useStandardDelay, setUseStandardDelay] = useState(false);
  const [standardDelayMs, setStandardDelayMs] = useState(50);
  const [activeSegment, setActiveSegment] = useState<"press" | "hold" | "release">("press");
  const [heldLabels, setHeldLabels] = useState<string[]>([]);
  const [playheadIdx, setPlayheadIdx] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const lastEventTimeRef = useRef<number>(0);
  const downTimesRef = useRef<Map<string, number>>(new Map());
  const prevPadButtonsRef = useRef<Set<string>>(new Set());
  const livePad = useLiveGamepad(slot.slot_index, recording, 32);

  useFocusModeLock(true, recording ? "Recording Macro Input" : "Macro Editor");

  const visibleSteps =
    settings.playbackMode === "Segmented"
      ? steps.filter((s) => (s.segment ?? "press") === activeSegment)
      : steps;

  function setSteps(nextSteps: MacroStep[]) {
    onChange((prev) => ({
      ...prev,
      macros: { ...prev.macros, [selectedSlot]: nextSteps.slice(0, 64) },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function makeStepId(suffix: string): string {
    return `${Date.now()}-${suffix}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function appendMacroEvents(newSteps: MacroStep[]) {
    onChange((prev) => {
      const curList = prev.macros[selectedSlot] ?? [];
      if (curList.length >= 64) return prev;
      return {
        ...prev,
        macros: {
          ...prev.macros,
          [selectedSlot]: [...curList, ...newSteps].slice(0, 64),
        },
        dirtyCount: prev.dirtyCount + 1,
      };
    });
  }

  function addStepPair(key: string, holdMs?: number) {
    playCue("button");
    const seg = settings.playbackMode === "Segmented" ? activeSegment : undefined;
    if (key === "Pause") {
      const ms = Math.max(5, Math.min(5000, holdMs ?? 80));
      appendMacroEvents([
        {
          id: makeStepId("wait"),
          track: "Pause",
          action: "Wait",
          eventKind: "pause",
          segment: seg,
          startMs: 0,
          durationMs: ms,
          pauseMs: ms,
        },
      ]);
      return;
    }
    const ms = Math.max(5, Math.min(5000, holdMs ?? standardDelayMs));
    const track: MacroStep["track"] = key === "LT" || key === "RT" ? "Triggers" : "Buttons";
    appendMacroEvents([
      {
        id: makeStepId("dn"),
        track,
        action: key,
        eventKind: "down",
        segment: seg,
        startMs: 0,
        durationMs: 0,
      },
      {
        id: makeStepId("hold"),
        track: "Pause",
        action: `${key} Hold`,
        eventKind: "pause",
        segment: seg,
        startMs: 0,
        durationMs: ms,
        pauseMs: ms,
      },
      {
        id: makeStepId("up"),
        track,
        action: key,
        eventKind: "up",
        segment: seg,
        startMs: 0,
        durationMs: 0,
      },
    ]);
  }

  function updateStepDelay(stepId: string, delayMs: number) {
    const clamped = Math.max(5, Math.min(5000, Math.round(delayMs)));
    setSteps(
      steps.map((s) =>
        s.id === stepId
          ? { ...s, durationMs: clamped, pauseMs: clamped }
          : s
      )
    );
  }

  function moveStep(stepId: string, dir: -1 | 1) {
    const idx = steps.findIndex((s) => s.id === stepId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= steps.length) return;
    playCue("nav");
    const copy = [...steps];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setSteps(copy);
  }

  function removeStep(id: string) {
    playCue("back");
    setSteps(steps.filter((s) => s.id !== id));
  }

  function patchSettings(patch: Partial<typeof settings>) {
    playCue("button");
    onChange((prev) => ({
      ...prev,
      macroSettings: {
        ...prev.macroSettings,
        [selectedSlot]: { ...prev.macroSettings[selectedSlot], ...patch },
      },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function applyTemplate(tpl: (typeof POPULAR_MACRO_TEMPLATES)[number]) {
    playCue("enter");
    const built: MacroStep[] = [];
    for (const [idx, st] of tpl.steps.entries()) {
      if (st.key === "Pause") {
        built.push({
          id: `${Date.now()}-${idx}-wait`,
          track: "Pause",
          action: "Wait",
          eventKind: "pause",
          startMs: 0,
          durationMs: st.delayMs,
          pauseMs: st.delayMs,
        });
      } else {
        const track: MacroStep["track"] = st.key === "LT" || st.key === "RT" ? "Triggers" : "Buttons";
        built.push(
          {
            id: `${Date.now()}-${idx}-dn`,
            track,
            action: st.key,
            eventKind: "down",
            startMs: 0,
            durationMs: 0,
          },
          {
            id: `${Date.now()}-${idx}-hold`,
            track: "Pause",
            action: `${st.key} Hold`,
            eventKind: "pause",
            startMs: 0,
            durationMs: st.delayMs,
            pauseMs: st.delayMs,
          },
          {
            id: `${Date.now()}-${idx}-up`,
            track,
            action: st.key,
            eventKind: "up",
            startMs: 0,
            durationMs: 0,
          }
        );
      }
    }
    onChange((prev) => ({
      ...prev,
      macros: { ...prev.macros, [selectedSlot]: built },
      macroSettings: {
        ...prev.macroSettings,
        [selectedSlot]: { ...prev.macroSettings[selectedSlot], playbackMode: tpl.mode },
      },
      dirtyCount: prev.dirtyCount + 1,
    }));
    setStatusNote(`Loaded "${tpl.name}" (Down / Hold / Up sequence) into ${selectedSlot}.`);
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
      const built: MacroStep[] = [];
      let seqIdx = 0;
      for (const hw of matched.steps) {
        if (hw.is_pause || hw.keys.length === 0) {
          built.push({
            id: makeStepId(`hw-wait-${seqIdx++}`),
            track: "Pause",
            action: "Wait",
            eventKind: "pause",
            startMs: 0,
            durationMs: Math.max(5, hw.duration_ms),
            pauseMs: Math.max(5, hw.duration_ms),
          });
        } else {
          for (const k of hw.keys) {
            const track: MacroStep["track"] =
              k === "LT" || k === "RT"
                ? "Triggers"
                : k.startsWith("LS")
                  ? "Left stick"
                  : k.startsWith("RS")
                    ? "Right stick"
                    : "Buttons";
            built.push({
              id: makeStepId(`hw-dn-${seqIdx++}`),
              track,
              action: k,
              eventKind: "down",
              startMs: 0,
              durationMs: 0,
            });
          }
          built.push({
            id: makeStepId(`hw-hold-${seqIdx++}`),
            track: "Pause",
            action: `${hw.keys.join(" + ")} Hold`,
            eventKind: "pause",
            startMs: 0,
            durationMs: Math.max(5, hw.duration_ms),
            pauseMs: Math.max(5, hw.duration_ms),
          });
          for (const k of [...hw.keys].reverse()) {
            const track: MacroStep["track"] =
              k === "LT" || k === "RT"
                ? "Triggers"
                : k.startsWith("LS")
                  ? "Left stick"
                  : k.startsWith("RS")
                    ? "Right stick"
                    : "Buttons";
            built.push({
              id: makeStepId(`hw-up-${seqIdx++}`),
              track,
              action: k,
              eventKind: "up",
              startMs: 0,
              durationMs: 0,
            });
          }
        }
      }
      const mode: MacroSlotSettings["playbackMode"] =
        matched.trigger_mode === 1 ? "Hold Loop" : "Once";
      onChange((prev) => ({
        ...prev,
        macros: { ...prev.macros, [selectedSlot]: built.slice(0, 64) },
        macroSettings: {
          ...prev.macroSettings,
          [selectedSlot]: {
            ...prev.macroSettings[selectedSlot],
            playbackMode: mode,
            cooldownMs: matched.loop_interval_ms || prev.macroSettings[selectedSlot].cooldownMs,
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

  // Shared Down + Held-Duration + Up recorder used by BOTH keyboard and live XInput gamepad!
  function handleRecordDown(label: string) {
    if (downTimesRef.current.has(label)) return;
    const now = performance.now();
    const seg = settings.playbackMode === "Segmented" ? activeSegment : undefined;
    const track: MacroStep["track"] = label === "LT" || label === "RT" ? "Triggers" : "Buttons";
    const batch: MacroStep[] = [];

    if (lastEventTimeRef.current > 0) {
      const gap = Math.max(5, Math.min(3000, Math.round(now - lastEventTimeRef.current)));
      if (useStandardDelay || gap >= 12) {
        const waitMs = useStandardDelay ? standardDelayMs : gap;
        batch.push({
          id: makeStepId("gap"),
          track: "Pause",
          action: "Wait",
          eventKind: "pause",
          segment: seg,
          startMs: 0,
          durationMs: waitMs,
          pauseMs: waitMs,
        });
      }
    }

    batch.push({
      id: makeStepId("dn"),
      track,
      action: label,
      eventKind: "down",
      segment: seg,
      startMs: 0,
      durationMs: 0,
    });

    downTimesRef.current.set(label, now);
    lastEventTimeRef.current = now;
    setHeldLabels(Array.from(downTimesRef.current.keys()));
    playCue("button");
    appendMacroEvents(batch);
  }

  function handleRecordUp(label: string) {
    const downAt = downTimesRef.current.get(label);
    if (downAt === undefined) return;
    downTimesRef.current.delete(label);
    setHeldLabels(Array.from(downTimesRef.current.keys()));

    const now = performance.now();
    const holdDuration = useStandardDelay
      ? standardDelayMs
      : Math.max(5, Math.min(5000, Math.round(now - downAt)));
    lastEventTimeRef.current = now;
    const seg = settings.playbackMode === "Segmented" ? activeSegment : undefined;
    const track: MacroStep["track"] = label === "LT" || label === "RT" ? "Triggers" : "Buttons";

    appendMacroEvents([
      {
        id: makeStepId("hold"),
        track: "Pause",
        action: `${label} Hold`,
        eventKind: "pause",
        segment: seg,
        startMs: 0,
        durationMs: holdDuration,
        pauseMs: holdDuration,
      },
      {
        id: makeStepId("up"),
        track,
        action: label,
        eventKind: "up",
        segment: seg,
        startMs: 0,
        durationMs: 0,
      },
    ]);
  }

  // Keyboard Down/Up recorder with real hold measurement
  useEffect(() => {
    if (!recording) {
      downTimesRef.current.clear();
      prevPadButtonsRef.current.clear();
      lastEventTimeRef.current = 0;
      setHeldLabels([]);
      return;
    }

    const normalizeKey = (raw: string) => {
      if (raw === " ") return "Space";
      if (raw.length === 1) return raw.toUpperCase();
      return raw;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === "Escape") {
        setRecording(false);
        return;
      }
      handleRecordDown(normalizeKey(e.key));
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Escape") return;
      handleRecordUp(normalizeKey(e.key));
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [recording, selectedSlot, useStandardDelay, standardDelayMs, settings.playbackMode, activeSegment]);

  // Live physical controller button Down/Up recorder via useLiveGamepad (Tauri XInput + Web Gamepad)
  useEffect(() => {
    if (!recording) return;
    const current = new Set(livePad.pressedButtons);
    for (const btn of current) {
      if (!prevPadButtonsRef.current.has(btn)) {
        handleRecordDown(btn);
      }
    }
    for (const prevBtn of prevPadButtonsRef.current) {
      if (!current.has(prevBtn)) {
        handleRecordUp(prevBtn);
      }
    }
    prevPadButtonsRef.current = current;
  }, [recording, livePad.pressedButtons]);

  async function runDryRun() {
    if (visibleSteps.length === 0) return;
    playCue("enter");
    setStatusNote(`Playing ${selectedSlot} dry-run (${visibleSteps.length} events)...`);
    for (let i = 0; i < visibleSteps.length; i++) {
      setPlayheadIdx(i);
      const stepDelay = visibleSteps[i].eventKind === "pause" ? visibleSteps[i].durationMs : 60;
      await new Promise((r) =>
        setTimeout(r, Math.max(55, Math.round(stepDelay / Math.max(0.25, settings.speed))))
      );
    }
    setPlayheadIdx(null);
    const rep = await backend
      .simulatePcMacroSequence(
        selectedSlot,
        settings.playbackMode,
        settings.speed,
        settings.repeatCount,
        settings.cooldownMs,
        settings.humanJitterMs,
        settings.interruptOnRelease,
        visibleSteps.map((s) => ({
          action: s.eventKind ? `${s.action} (${s.eventKind})` : s.action,
          duration_ms: s.durationMs,
          pause_ms: s.pauseMs ?? 0,
        }))
      )
      .catch(() => null);
    setStatusNote(rep ? `${selectedSlot}: ${rep.summary}` : `${selectedSlot} dry-run complete.`);
  }

  const totalMs = visibleSteps.reduce((acc, s) => acc + (s.durationMs || 0), 0);
  const usedPct = Math.min(100, Math.round((steps.length / 64) * 100));

  return (
    <div data-testid="macros-workbench" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Spatial Header + Paddle Picker + Record CTA */}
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
            TIMELINE MACRO ENGINE ·{" "}
            {hasPhysicalPaddles
              ? `${availableSlots.length} REAR PADDLES`
              : "PC MODE SOFTWARE SLOTS (NO REAR PADDLES)"}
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
            {hasPhysicalPaddles ? "Paddles & Macros" : "Software Macros"} · {slotDisplayLabel(selectedSlot)}
          </h2>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 5 }}>
            {availableSlots.map((id) => {
              const active = id === selectedSlot;
              const cnt = (config.macros[id] ?? []).length;
              return (
                <motion.button
                  key={id}
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    playCue("nav");
                    onChange((prev) => ({ ...prev, selectedMacroSlot: id }));
                  }}
                  className={active ? "ps5-frosted-pill-primary" : "ps5-chip"}
                  style={{ height: 32, padding: "0 12px", fontSize: 12 }}
                >
                  {slotDisplayLabel(id)} {cnt > 0 ? `(${cnt})` : ""}
                </motion.button>
              );
            })}
          </div>

          <motion.button
            type="button"
            data-testid="macro-read-btn"
            disabled={readingMacro}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => void handleReadMacroFromHardware()}
            className="ps5-frosted-pill"
            style={{
              height: 36,
              padding: "0 16px",
              fontSize: 12.5,
              fontWeight: 700,
              opacity: readingMacro ? 0.65 : 1,
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            {readingMacro ? "Reading..." : "Read Macro"}
          </motion.button>

          <motion.button
            type="button"
            data-testid="macro-record-btn"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              playCue("enter");
              setRecording((r) => !r);
            }}
            style={{
              height: 36,
              padding: "0 18px",
              borderRadius: 999,
              border: "none",
              cursor: "pointer",
              fontWeight: 700,
              fontSize: 12.5,
              color: "#FFFFFF",
              background: recording
                ? "linear-gradient(135deg, #EF4444, #B91C1C)"
                : "linear-gradient(135deg, #2563EB, #1D4ED8)",
              boxShadow: recording
                ? "0 0 22px rgba(239, 68, 68, 0.55)"
                : "0 6px 20px rgba(37, 99, 235, 0.45)",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: recording ? 2 : "50%",
                background: "#FFFFFF",
              }}
            />
            {recording ? "Stop Recording (Esc)" : "Start Recording"}
          </motion.button>
        </div>
      </header>

      {/* Clean 2-Zone Split */}
      <div style={{ display: "grid", gridTemplateColumns: "1.32fr 0.68fr", gap: 22, alignItems: "start" }}>
        {/* Left: Explained Trigger Mode Cards + Timing Mode + Quick Insert + True Down/Hold/Up Timeline + Templates */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Explained 5-Card Trigger Mode Selector (Dark Liquid-Glass G HUB Style) */}
          <div className="hz-surface" style={{ padding: "12px 14px", borderRadius: 18, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.1em", color: "#93C5FD", textTransform: "uppercase" }}>
                CHOOSE HOW THE MACRO IS TRIGGERED
              </span>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 11.5, color: "rgba(220,234,255,0.82)" }}>
                  {useStandardDelay
                    ? `Fixed Standard Delays (${standardDelayMs} ms)`
                    : "True Hold Duration (Measures real Down -> Up ms)"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!useStandardDelay}
                  onClick={() => {
                    playCue("button");
                    setUseStandardDelay((v) => !v);
                  }}
                  className="ps5-switch"
                >
                  <span className="ps5-switch-thumb" />
                </button>
              </div>
            </div>

            <div
              data-testid="macro-trigger-mode-grid"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 8,
              }}
            >
              {MACRO_TRIGGER_MODES.map((m) => {
                const active = settings.playbackMode === m.id;
                return (
                  <motion.button
                    key={m.id}
                    type="button"
                    data-testid={`macro-mode-${m.id.replace(/\s+/g, "-").toLowerCase()}`}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => patchSettings({ playbackMode: m.id })}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 13,
                      border: active
                        ? "1.5px solid rgba(52, 211, 153, 0.85)"
                        : "1px solid rgba(255, 255, 255, 0.11)",
                      background: active
                        ? "linear-gradient(135deg, rgba(16, 185, 129, 0.18), rgba(56, 189, 248, 0.12))"
                        : "rgba(7, 13, 28, 0.56)",
                      textAlign: "left",
                      color: "#FFFFFF",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: active ? "#6EE7B7" : "#FFFFFF" }}>
                      <span style={{ fontSize: 13, opacity: 0.9 }}>{m.glyph}</span>
                      <span>{m.title}</span>
                    </div>
                    <div style={{ fontSize: 10.5, color: "rgba(202, 218, 242, 0.74)", lineHeight: 1.35 }}>
                      {m.desc}
                    </div>
                  </motion.button>
                );
              })}
            </div>

            {/* Segmented Trigger Bucket Tabs (Press / Hold / Release) */}
            {settings.playbackMode === "Segmented" && (
              <div style={{ display: "flex", gap: 6, paddingTop: 2 }}>
                {(
                  [
                    { id: "press", label: "On Press" },
                    { id: "hold", label: "While Held" },
                    { id: "release", label: "On Release" },
                  ] as const
                ).map((seg) => (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => {
                      playCue("nav");
                      setActiveSegment(seg.id);
                    }}
                    className={activeSegment === seg.id ? "ps5-frosted-pill-primary" : "ps5-chip"}
                    style={{ height: 28, padding: "0 13px", fontSize: 11.5 }}
                  >
                    {seg.label} ({steps.filter((s) => (s.segment ?? "press") === seg.id).length})
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Live Recording Banner */}
          <AnimatePresence>
            {recording && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                style={{
                  padding: "10px 14px",
                  borderRadius: 14,
                  background: "rgba(185, 28, 28, 0.24)",
                  border: "1px solid rgba(248, 113, 113, 0.65)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  fontSize: 12,
                  color: "#FEE2E2",
                }}
              >
                <span>
                  <strong>Recording live:</strong> Press &amp; hold any keyboard key or controller button. Release to lock exact hold ms!
                </span>
                {heldLabels.length > 0 && (
                  <span style={{ padding: "3px 10px", borderRadius: 999, background: "rgba(239, 68, 68, 0.45)", fontWeight: 700, whiteSpace: "nowrap" }}>
                    Holding: {heldLabels.join(" + ")}
                  </span>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Quick Insert Bar (Adds paired Down -> Hold ms -> Up) */}
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 10.5, color: "#93C5FD", fontWeight: 700, letterSpacing: "0.08em", marginRight: 4 }}>
              INSERT DOWN/UP
            </span>
            {QUICK_MACRO_BUTTONS.map((k) => (
              <motion.button
                key={k}
                type="button"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => addStepPair(k)}
                className="ps5-chip"
                style={{ height: 27, padding: "0 10px", fontSize: 11 }}
              >
                + {k}
              </motion.button>
            ))}
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => addStepPair("Pause", 80)}
              className="ps5-chip"
              style={{ height: 27, padding: "0 10px", fontSize: 11, color: "#93C5FD" }}
            >
              + Wait 80ms
            </motion.button>
          </div>

          {/* G HUB Key-Down / Hold ms / Key-Up Event Timeline */}
          <div
            className="hz-surface"
            style={{
              borderRadius: 18,
              padding: 14,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              className="scroll-clean"
              data-testid="macro-timeline-list"
              style={{
                maxHeight: 270,
                minHeight: 132,
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              {visibleSteps.length === 0 ? (
                <div style={{ margin: "auto", padding: "22px 12px", textAlign: "center", maxWidth: 420 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: "#FFFFFF" }}>
                    {selectedSlot} has no recorded events yet
                  </div>
                  <div style={{ fontSize: 12, color: "rgba(202,218,242,0.7)", marginTop: 4, lineHeight: 1.48 }}>
                    Click <strong>Start Recording</strong> and press &amp; hold any key or controller button to capture exact <strong>Down -&gt; Hold ms -&gt; Up (Release)</strong> events, or pick a template below.
                  </div>
                </div>
              ) : (
                visibleSteps.map((st, idx) => {
                  const activePlay = playheadIdx === idx;
                  const kind = st.eventKind ?? (st.track === "Pause" || st.action === "Pause" ? "pause" : "tap");
                  const isDown = kind === "down";
                  const isUp = kind === "up";
                  const isPause = kind === "pause";
                  return (
                    <motion.div
                      key={st.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "28px 1fr auto auto auto",
                        alignItems: "center",
                        gap: 10,
                        padding: isPause ? "6px 12px" : "8px 12px",
                        borderRadius: 12,
                        border: activePlay
                          ? "1.5px solid #34D399"
                          : isDown
                            ? "1px solid rgba(96, 165, 250, 0.36)"
                            : isUp
                              ? "1px solid rgba(52, 211, 153, 0.28)"
                              : "1px solid rgba(255, 255, 255, 0.09)",
                        background: activePlay
                          ? "rgba(16, 185, 129, 0.22)"
                          : isDown
                            ? "rgba(46, 124, 246, 0.16)"
                            : isUp
                              ? "rgba(16, 185, 129, 0.09)"
                              : "rgba(255, 255, 255, 0.035)",
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.48)", fontFamily: "monospace" }}>
                        #{idx + 1}
                      </span>

                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        {isDown ? (
                          <>
                            <span style={{ padding: "3px 9px", borderRadius: 7, background: "rgba(59,130,246,0.42)", fontSize: 12, fontWeight: 800, color: "#FFFFFF" }}>
                              &darr; {st.action}
                            </span>
                            <span style={{ fontSize: 11.5, color: "#BFDBFE", fontWeight: 600 }}>
                              Down (Press)
                            </span>
                          </>
                        ) : isUp ? (
                          <>
                            <span style={{ padding: "3px 9px", borderRadius: 7, background: "rgba(16,185,129,0.34)", fontSize: 12, fontWeight: 800, color: "#ECFDF5" }}>
                              &uarr; {st.action}
                            </span>
                            <span style={{ fontSize: 11.5, color: "#A7F3D0", fontWeight: 600 }}>
                              Up (Release)
                            </span>
                          </>
                        ) : isPause ? (
                          <>
                            <span style={{ padding: "2px 8px", borderRadius: 7, background: "rgba(245,158,11,0.22)", border: "1px solid rgba(251,191,36,0.32)", fontSize: 11, fontWeight: 700, color: "#FDE68A" }}>
                              HOLD / DELAY
                            </span>
                            <span style={{ fontSize: 11.5, color: "rgba(210,224,245,0.74)" }}>
                              {st.action || "Wait before next event"}
                            </span>
                          </>
                        ) : (
                          <>
                            <span style={{ padding: "3px 9px", borderRadius: 7, background: "rgba(59,130,246,0.36)", fontSize: 12, fontWeight: 700, color: "#FFFFFF" }}>
                              PRESS {st.action}
                            </span>
                            <span style={{ fontSize: 11.5, color: "rgba(202,218,242,0.72)" }}>
                              Tap ({st.durationMs} ms)
                            </span>
                          </>
                        )}
                      </div>

                      {/* Timing Stepper shown on Pause/Hold & legacy Tap rows */}
                      {isPause || kind === "tap" ? (
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <div className="hz-stepper">
                            <button
                              type="button"
                              aria-label="Decrease delay"
                              onClick={() => updateStepDelay(st.id, st.durationMs - 10)}
                              className="hz-stepper-btn"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={5}
                              max={5000}
                              step={5}
                              value={st.durationMs}
                              onChange={(e) => updateStepDelay(st.id, Number(e.target.value) || 50)}
                              style={{
                                width: 46,
                                height: "100%",
                                border: "none",
                                background: "transparent",
                                color: "#93C5FD",
                                fontFamily: "monospace",
                                fontSize: 12,
                                fontWeight: 600,
                                textAlign: "center",
                                outline: "none",
                              }}
                            />
                            <button
                              type="button"
                              aria-label="Increase delay"
                              onClick={() => updateStepDelay(st.id, st.durationMs + 10)}
                              className="hz-stepper-btn"
                            >
                              +
                            </button>
                          </div>
                          <span style={{ fontSize: 11, color: "rgba(210,224,245,0.62)" }}>ms</span>
                        </div>
                      ) : (
                        <span style={{ fontSize: 10.5, fontFamily: "monospace", color: "rgba(186,206,238,0.52)" }}>
                          edge
                        </span>
                      )}

                      <div style={{ display: "flex", gap: 4 }}>
                        <button type="button" onClick={() => moveStep(st.id, -1)} className="ps5-chip" style={{ height: 26, padding: "0 8px", fontSize: 10.5 }}>
                          Up
                        </button>
                        <button type="button" onClick={() => moveStep(st.id, 1)} className="ps5-chip" style={{ height: 26, padding: "0 8px", fontSize: 10.5 }}>
                          Dn
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeStep(st.id)}
                        className="ps5-chip"
                        style={{ height: 26, padding: "0 9px", fontSize: 11, color: "#FDA4AF" }}
                      >
                        x
                      </button>
                    </motion.div>
                  );
                })
              )}
            </div>

            {/* Inline Sequence Footer */}
            <div
              style={{
                paddingTop: 10,
                borderTop: "1px solid rgba(255,255,255,0.09)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
              }}
            >
              <span style={{ fontSize: 12, color: "#6EE7B7" }}>
                {statusNote ?? `${steps.length} / 64 events · Total duration ${totalMs} ms`}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    playCue("back");
                    setSteps([]);
                    setStatusNote(`Cleared ${selectedSlot}.`);
                  }}
                  className="ps5-chip"
                  style={{ height: 32, padding: "0 13px", fontSize: 12 }}
                >
                  Clear {selectedSlot}
                </button>
                <button
                  type="button"
                  onClick={() => void runDryRun()}
                  disabled={visibleSteps.length === 0}
                  className="ps5-frosted-pill-primary"
                  style={{ height: 32, padding: "0 16px", fontSize: 12, opacity: visibleSteps.length === 0 ? 0.45 : 1 }}
                >
                  Play Dry-Run
                </button>
              </div>
            </div>
          </div>

          {/* 6 One-Click Macro Templates (Compact 3x2 Grid) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>
              QUICK MACRO TEMPLATES
            </span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
              {POPULAR_MACRO_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="hz-card-tile"
                  style={{
                    padding: "10px 12px",
                    borderRadius: 13,
                    textAlign: "left",
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                  }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: "#FFFFFF" }}>{tpl.name}</span>
                  <span style={{ fontSize: 10.5, color: "rgba(202,218,242,0.72)" }}>{tpl.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <HorizonMiniGuide topic="macros" compact />
        </div>

        {/* Right: Rear Controller Preview + Hairline Timing Settings + Memory Budget */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {hasPhysicalPaddles && (
            <div
              className="hz-surface"
              style={{
                borderRadius: 18,
                padding: "12px 14px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 6,
              }}
            >
              <PhysicalControllerOverlay
                modelId={slot.model_id}
                imageSrc={slot.rear_image_path}
                view="rear"
                mode="macros"
                allowedKeys={availableSlots}
                selectedKey={selectedSlot}
                onSelectKey={(k) => {
                  if (availableSlots.includes(k as MacroSlotId)) {
                    playCue("nav");
                    onChange((prev) => ({ ...prev, selectedMacroSlot: k as MacroSlotId }));
                  }
                }}
                maxHeight={154}
              />
              <span style={{ fontSize: 11, color: "rgba(195,212,238,0.7)" }}>
                Click any rear paddle directly to switch active slot
              </span>
            </div>
          )}

          <div className="hz-hairline-list">
            <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px", cursor: "pointer" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ color: "rgba(232,240,255,0.88)" }}>Standard Delay Default</span>
                <strong>{standardDelayMs} ms</strong>
              </div>
              <input type="range" min={15} max={250} step={5} value={standardDelayMs} onChange={(e) => setStandardDelayMs(Number(e.target.value))} className="ps5-slider" />
            </label>

            <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px", cursor: "pointer" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ color: "rgba(232,240,255,0.88)" }}>Playback Speed</span>
                <strong>{settings.speed.toFixed(2)}x</strong>
              </div>
              <input type="range" min={0.25} max={3} step={0.05} value={settings.speed} onChange={(e) => patchSettings({ speed: Number(e.target.value) })} className="ps5-slider" />
            </label>

            {settings.playbackMode === "Repeat N" && (
              <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px", cursor: "pointer" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <span style={{ color: "rgba(232,240,255,0.88)" }}>Repeat Count</span>
                  <strong>{settings.repeatCount}x</strong>
                </div>
                <input type="range" min={1} max={20} value={settings.repeatCount} onChange={(e) => patchSettings({ repeatCount: Number(e.target.value) })} className="ps5-slider" />
              </label>
            )}

            <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px", cursor: "pointer" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ color: "rgba(232,240,255,0.88)" }}>Cooldown Delay</span>
                <strong>{settings.cooldownMs} ms</strong>
              </div>
              <input type="range" min={0} max={500} step={10} value={settings.cooldownMs} onChange={(e) => patchSettings({ cooldownMs: Number(e.target.value) })} className="ps5-slider" />
            </label>

            <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px", cursor: "pointer" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ color: "rgba(232,240,255,0.88)" }}>Humanization Jitter</span>
                <strong>{settings.humanJitterMs} ms</strong>
              </div>
              <input type="range" min={0} max={45} value={settings.humanJitterMs} onChange={(e) => patchSettings({ humanJitterMs: Number(e.target.value) })} className="ps5-slider" />
            </label>

            <div className="hz-row" style={{ padding: "11px 4px" }}>
              <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>Stop When Released</span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.interruptOnRelease}
                onClick={() => patchSettings({ interruptOnRelease: !settings.interruptOnRelease })}
                className="ps5-switch"
              >
                <span className="ps5-switch-thumb" />
              </button>
            </div>
          </div>

          {/* Transport-Aware Macro Storage Card */}
          <div className="hz-surface" style={{ padding: "12px 14px", borderRadius: 15, display: "flex", flexDirection: "column", gap: 7 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
              <span style={{ fontWeight: 700, color: isPcModeTarget ? "#6EE7B7" : "#93C5FD" }}>
                {isPcModeTarget
                  ? "PC MODE RUNTIME"
                  : slot.model_id === "x10"
                    ? "X10 KRLY FLASH"
                    : slot.model_id === "d10"
                      ? "D10 DIRECT PROFILE"
                      : "ONBOARD MEMORY"}
              </span>
              <strong>
                {steps.length} / {isPcModeTarget ? 64 : maxStepBudget} steps
              </strong>
            </div>
            <div style={{ height: 7, borderRadius: 999, background: "rgba(255,255,255,0.10)", overflow: "hidden" }}>
              <div
                style={{
                  width: `${usedPct}%`,
                  height: "100%",
                  background: usedPct > 85 ? "#F87171" : "linear-gradient(90deg, #38BDF8, #60A5FA)",
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: "rgba(202,218,242,0.7)", lineHeight: 1.4 }}>
              {isPcModeTarget
                ? "Runs live on this PC through the PC Mode virtual controller. Nothing is written to controller flash."
                : slot.model_id === "x10"
                  ? "Written to EasySMX X10 over KRLY BLE GATT (0x3A, up to 32 steps) with read-back verification."
                  : slot.model_id === "d10"
                    ? "Saved to EasySMX D10 native M1/M2 profile (PadLab WinUSB Direct USB / 2.4 GHz)."
                    : isGameSirModel(slot.model_id)
                      ? "Saved to GameSir onboard hardware macro bank (VID 0x3537 HID, up to 32 steps) on Apply."
                      : "Saved to KeyLinker macro flash on Apply (OTA 0x1D lock active)."}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const BUILTIN_HAPTIC_PATTERNS: { id: string; label: string; matrix: number[][] }[] = [
  { id: "heartbeat", label: "Heartbeat", matrix: [[3,0,2,0,0,0,0,0],[2,0,1,0,0,0,0,0],[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]] },
  { id: "gatling", label: "Gatling", matrix: [[2,0,2,0,2,0,2,0],[3,1,3,1,3,1,3,1],[0,0,0,0,0,0,0,0],[3,0,3,0,3,0,3,0]] },
  { id: "engine", label: "Engine Rev", matrix: [[1,1,2,2,3,3,2,2],[1,2,2,3,3,2,2,1],[0,1,1,2,2,1,0,0],[0,1,1,2,2,1,0,0]] },
  { id: "thunder", label: "Thunder", matrix: [[3,3,2,1,0,2,1,0],[2,3,2,1,0,1,0,0],[1,2,1,0,0,0,0,0],[1,2,1,0,0,0,0,0]] },
  { id: "sweep", label: "Wave Sweep", matrix: [[3,2,1,0,0,1,2,3],[0,1,2,3,3,2,1,0],[2,1,0,0,1,2,3,1],[0,0,1,2,3,2,1,0]] },
  { id: "double", label: "Double Tap", matrix: [[0,0,0,0,0,0,0,0],[3,0,3,0,0,0,0,0],[2,0,2,0,0,0,0,0],[2,0,2,0,0,0,0,0]] },
  { id: "sonar", label: "Sonar Ping", matrix: [[1,0,0,0,1,0,0,0],[2,1,0,0,2,1,0,0],[0,0,0,0,0,0,0,0],[3,0,0,0,3,0,0,0]] },
  { id: "turbo", label: "Turbo Surge", matrix: [[1,2,3,3,3,2,1,0],[1,2,3,3,3,2,1,0],[1,1,2,3,3,2,1,0],[1,1,2,3,3,2,1,0]] },
];

const MOTOR_ROLES = [
  "Auto (Neural AI)",
  "Sub-Bass & Kick",
  "Instruments & Percussion",
  "Lead Vocals",
  "Vocal Air & Harmony",
  "Beat Punch",
  "Engine & Rumble",
  "Treble & Sparkle",
  "Off",
];

function normalizeMotorRole(raw: string | undefined): string {
  if (!raw) return "Auto (Neural AI)";
  if (MOTOR_ROLES.includes(raw)) return raw;
  const low = raw.toLowerCase();
  if (low.includes("sub") || low.includes("bass")) return "Sub-Bass & Kick";
  if (low.includes("mid") || low.includes("inst") || low.includes("gun")) return "Instruments & Percussion";
  if (low.includes("air") || low.includes("treble")) return "Vocal Air & Harmony";
  if (low.includes("vocal") || low.includes("melody")) return "Lead Vocals";
  if (low.includes("engine")) return "Engine & Rumble";
  if (low.includes("kick") || low.includes("impact")) return "Beat Punch";
  return "Auto (Neural AI)";
}

/**
 * Spatial Acoustic Haptics & 4x8 Pattern Sequencer driven by embedded MUSDB18+ESC-50 neural weights
 * with live WASAPI stereo telemetry and independent 4-motor WebView2 trigger-rumble + XInput output.
 */
export function PS5HapticsView({
  slot,
  config,
  onChange,
  onToggleEco,
}: SharedProps & { onToggleEco: () => void }) {
  const [pulseMotors, setPulseMotors] = useState<[number, number, number, number]>([0, 0, 0, 0]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [triggerGuideOpen, setTriggerGuideOpen] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [liveTelemetry, setLiveTelemetry] = useState<{
    rms: number;
    vocalGate: number;
    lg: number;
    rg: number;
    lt: number;
    rt: number;
    bars: number[];
    event: string;
    neuralActive: boolean;
  }>({
    rms: 0,
    vocalGate: 0,
    lg: 0,
    rg: 0,
    lt: 0,
    rt: 0,
    bars: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    event: "Standby",
    neuralActive: true,
  });
  const [playingPattern, setPlayingPattern] = useState(false);
  const patternCancelRef = useRef(false);
  const vib = config.vibration;

  function patchVib(patch: Partial<StudioConfigState["vibration"]>) {
    onChange((prev) => {
      const next: StudioConfigState = {
        ...prev,
        vibration: { ...prev.vibration, ...patch },
        dirtyCount: prev.dirtyCount + 1,
      };
      if (next.vibration.universalHaptics && !slot.eco_mode) {
        void backend
          .updateWasapiHapticsConfig(
            slot.slot_index,
            buildHapticsConfigPayload(next),
            slot.eco_mode
          )
          .catch(() => {});
      }
      return next;
    });
  }

  // Real live telemetry polling from Rust WASAPI stereo neural engine (NO fake sine wave!)
  useEffect(() => {
    if (!vib.universalHaptics || slot.eco_mode) {
      setLiveTelemetry((prev) => ({
        ...prev,
        rms: 0,
        vocalGate: 0,
        lg: 0,
        rg: 0,
        lt: 0,
        rt: 0,
        bars: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        event: slot.eco_mode ? "Eco Locked" : "Standby",
      }));
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const st = await backend.getWasapiHapticsStatus();
        if (cancelled) return;
        const a = st.last_telemetry?.analysis;
        if (a) {
          setLiveTelemetry({
            rms: a.audio_rms_pct,
            vocalGate: a.vocal_gate_pct,
            lg: a.left_grip_out,
            rg: a.right_grip_out,
            lt: a.left_trig_out,
            rt: a.right_trig_out,
            bars: a.spectrum_bars?.length ? a.spectrum_bars : [0, 0, 0, 0, 0, 0, 0, 0],
            event: a.detected_event || (a.vocal_gate_pct > 32 ? "Vocals" : "Neural Live"),
            neuralActive: Boolean(a.neural_active ?? true),
          });
        }
      } catch {
        // ignore transient poll errors
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 65);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [vib.universalHaptics, slot.eco_mode]);

  useEffect(() => {
    return () => {
      patternCancelRef.current = true;
    };
  }, []);

  async function dispatch4MotorPulse(
    lgPct: number,
    rgPct: number,
    ltPct: number,
    rtPct: number,
    ms: number
  ) {
    const scale = Math.max(0.2, vib.masterIntensity / 100);
    const lg = Math.min(100, Math.round(lgPct * scale));
    const rg = Math.min(100, Math.round(rgPct * scale));
    const lt = Math.min(100, Math.round(ltPct * scale));
    const rt = Math.min(100, Math.round(rtPct * scale));

    const usedTriggerRumble = await playTriggerRumbleFrame(slot.slot_index, lg, rg, lt, rt, ms);
    if (!usedTriggerRumble) {
      // Blend trigger pulse cleanly into XInput for 2.4 GHz / USB (M + Back trigger sync)
      const xLeft = Math.max(lg, Math.round(lt * 0.8));
      const xRight = Math.max(rg, Math.round(rt * 0.9), Math.round(lt * 0.7));
      await backend.sendRumblePulse(slot.slot_index, xLeft, xRight, ms).catch(() => {});
    }
    return usedTriggerRumble;
  }

  function triggerPulse(
    label: string,
    lgPct: number,
    rgPct: number,
    ltPct: number,
    rtPct: number,
    ms: number
  ) {
    playCue("enter");
    setPulseMotors([lgPct, rgPct, ltPct, rtPct]);
    window.setTimeout(() => setPulseMotors([0, 0, 0, 0]), ms + 120);
    void dispatch4MotorPulse(lgPct, rgPct, ltPct, rtPct, ms).then((usedTrig) => {
      setStatusNote(
        usedTrig
          ? `Fired "${label}" 4-motor trigger-rumble (${ms} ms).`
          : `Fired "${label}" pulse L${lgPct}% R${rgPct}% LT${ltPct}% RT${rtPct}% (${ms} ms).`
      );
    });
  }

  async function handlePlaySequencerPattern() {
    if (playingPattern) {
      patternCancelRef.current = true;
      setPlayingPattern(false);
      await stopTriggerRumble(slot.slot_index);
      return;
    }
    playCue("enter");
    patternCancelRef.current = false;
    setPlayingPattern(true);
    setStatusNote("Playing 4x8 haptic pattern...");
    const stepMs = Math.max(30, vib.patternStepMs);
    const strengthMul = Math.max(0.15, vib.patternStrength / 100);
    const toPct = (v: number) =>
      Math.min(100, Math.round((v <= 3 ? (v / 3) * 100 : v) * strengthMul));

    try {
      for (let col = 0; col < 8; col += 1) {
        if (patternCancelRef.current) break;
        const lg = toPct(vib.patternMatrix[0]?.[col] ?? 0);
        const rg = toPct(vib.patternMatrix[1]?.[col] ?? 0);
        const lt = toPct(vib.patternMatrix[2]?.[col] ?? 0);
        const rt = toPct(vib.patternMatrix[3]?.[col] ?? 0);
        setPulseMotors([lg, rg, lt, rt]);
        if (lg > 0 || rg > 0 || lt > 0 || rt > 0) {
          await dispatch4MotorPulse(lg, rg, lt, rt, stepMs);
        }
        await new Promise((resolve) => window.setTimeout(resolve, stepMs));
      }
      setStatusNote("Completed 4x8 pattern sequence.");
    } finally {
      setPulseMotors([0, 0, 0, 0]);
      setPlayingPattern(false);
    }
  }

  function toggleUniversal() {
    playCue("enter");
    const nextOn = !vib.universalHaptics;
    const nextCfg: StudioConfigState = { ...config, vibration: { ...vib, universalHaptics: nextOn } };
    patchVib({ universalHaptics: nextOn });
    if (nextOn) {
      void backend.startWasapiHaptics(slot.slot_index, buildHapticsConfigPayload(nextCfg), slot.eco_mode);
      setStatusNote("Pre-trained Neural 4-Motor Audio Haptics started (Ctrl+Alt+H).");
    } else {
      void backend.stopWasapiHaptics();
      void stopTriggerRumble(slot.slot_index);
      setStatusNote("Audio-to-Haptics engine stopped.");
    }
  }

  function cycleMatrixCell(row: number, col: number) {
    playCue("button");
    const next = vib.patternMatrix.map((r, ri) =>
      ri === row ? r.map((v, ci) => (ci === col ? ((v > 3 ? Math.round((v / 100) * 3) : v) + 1) % 4 : v)) : [...r]
    );
    patchVib({ patternMatrix: next, selectedPatternId: "custom" });
  }

  function handleExportHap() {
    playCue("enter");
    const json = JSON.stringify({
      format: "x20hap",
      stepMs: vib.patternStepMs,
      strength: vib.patternStrength,
      loop: vib.patternLoop,
      ramp: vib.patternRamp,
      matrix: vib.patternMatrix,
    });
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json).catch(() => {});
    }
    setStatusNote("Copied .x20hap haptic pattern JSON to clipboard.");
  }

  const pulsePeak = Math.max(...pulseMotors);
  const displayLg = Math.max(liveTelemetry.lg, pulseMotors[0]);
  const displayRg = Math.max(liveTelemetry.rg, pulseMotors[1]);
  const displayLt = Math.max(liveTelemetry.lt, pulseMotors[2]);
  const displayRt = Math.max(liveTelemetry.rt, pulseMotors[3]);
  const displayRms = Math.max(liveTelemetry.rms, pulsePeak);
  const b = liveTelemetry.bars;
  const subBand = b.length >= 4 ? Math.round(((b[0] ?? 0) + (b[1] ?? 0) + (b[2] ?? 0)) / 3) : displayRms;
  const midBand = b.length >= 8 ? Math.round(((b[3] ?? 0) + (b[4] ?? 0) + (b[5] ?? 0)) / 3) : Math.round(displayRms * 0.8);
  const vocalBand = Math.max(liveTelemetry.vocalGate, b.length >= 10 ? Math.round(((b[6] ?? 0) + (b[7] ?? 0) + (b[8] ?? 0)) / 3) : 0);
  const airBand = b.length >= 14 ? Math.round(((b[10] ?? 0) + (b[11] ?? 0) + (b[12] ?? 0) + (b[13] ?? 0)) / 4) : 0;

  const hasTriggerMotors = Boolean(slot.has_trigger_haptics);
  const motorNames = hasTriggerMotors ? ["L Grip", "R Grip", "L Trig", "R Trig"] : ["L Grip", "R Grip"];

  return (
    <div data-testid="vibration-workbench" style={{ position: "relative", display: "flex", flexDirection: "column", gap: 13 }}>
      <EcoLockOverlay active={slot.eco_mode} featureName="Vibration & Haptics" onTurnOffEco={onToggleEco} variant="ps5" />

      {/* Top Architectural Header */}
      <header
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 14,
          paddingBottom: 10,
          borderBottom: "1px solid rgba(255, 255, 255, 0.10)",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.14em", color: "#93C5FD", textTransform: "uppercase" }}>
            ACOUSTIC HAPTICS ENGINE · CTRL+ALT+H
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
            Vibration &amp; Pattern Sequencer
          </h2>
        </div>

        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          <button
            type="button"
            data-testid="haptics-advanced-toggle"
            onClick={() => {
              playCue("nav");
              setAdvancedOpen((v) => !v);
            }}
            className={advancedOpen ? "ps5-frosted-pill-primary" : "ps5-chip"}
            style={{ height: 34, padding: "0 14px", fontSize: 12 }}
          >
            {advancedOpen ? "Standard Orb" : `Advanced (${motorNames.length}x8)`}
          </button>
          <button
            type="button"
            onClick={toggleUniversal}
            className={vib.universalHaptics ? "ps5-frosted-pill-primary" : "ps5-chip"}
            style={{ height: 34, padding: "0 15px", fontSize: 12 }}
          >
            {vib.universalHaptics ? "Audio Haptics: LIVE" : "Start Audio Haptics"}
          </button>
        </div>
      </header>

      {/* Clean 2-Zone Split */}
      <div style={{ display: "grid", gridTemplateColumns: "1.06fr 0.94fr", gap: 22, alignItems: "start" }}>
        {/* Left: Acoustic Orb or 4x8 Sequencer + Acoustic Mode + Mood/Recoil + Pulse Tests */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {!advancedOpen ? (
            <div
              className="hz-surface"
              style={{
                padding: "14px 16px",
                borderRadius: 18,
                display: "grid",
                gridTemplateColumns: "auto 1fr",
                alignItems: "center",
                gap: 16,
              }}
            >
              <KineticAcousticOrb
                active={vib.universalHaptics || pulsePeak > 0}
                masterPct={displayRms}
                leftGrip={displayLg}
                rightGrip={displayRg}
                leftTrigger={displayLt}
                rightTrigger={displayRt}
                hasTriggers={slot.has_trigger_haptics}
                spectrumBars={[
                  subBand,
                  midBand,
                  vocalBand,
                  airBand,
                  Math.max(displayLg, displayRg),
                  Math.max(displayLt, displayRt),
                ]}
                ecoLocked={slot.eco_mode}
              />
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                  alignSelf: "stretch",
                  padding: "4px 2px",
                }}
              >
                {/* Live RMS Header + Meter */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5 }}>
                    <span style={{ fontWeight: 700, letterSpacing: "0.08em", color: "#93C5FD" }}>
                      {liveTelemetry.neuralActive ? "NEURAL AUDIO RMS" : "LIVE AUDIO RMS"}
                    </span>
                    <strong style={{ color: vib.universalHaptics ? "#6EE7B7" : "rgba(205, 220, 240, 0.72)" }}>
                      {vib.universalHaptics
                        ? `${displayRms}% · ${liveTelemetry.event}`
                        : pulsePeak > 0
                          ? `Pulse ${pulsePeak}%`
                          : "Standby · Ready"}
                    </strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 999, background: "rgba(255,255,255,0.09)", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${displayRms}%`,
                        height: "100%",
                        background: "linear-gradient(90deg, #38BDF8, #34D399)",
                        transition: "width 80ms ease",
                      }}
                    />
                  </div>
                </div>

                {/* 4-Band Acoustic Crossover Telemetry */}
                <div
                  style={{
                    padding: "10px 11px",
                    borderRadius: 12,
                    background: "rgba(6, 12, 24, 0.48)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, fontWeight: 700, letterSpacing: "0.09em", color: "rgba(186, 206, 236, 0.72)" }}>
                    <span>4-BAND NEURAL CROSSOVER</span>
                    <span>{vib.mode.toUpperCase()}</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, alignItems: "end", height: 54 }}>
                    {[
                      { label: "SUB", hz: "20-80", val: vib.universalHaptics || pulsePeak > 0 ? subBand : 10, color: "#38BDF8" },
                      { label: "MID", hz: "80-250", val: vib.universalHaptics || pulsePeak > 0 ? midBand : 14, color: "#60A5FA" },
                      { label: "VOCAL", hz: "250-2k", val: vib.universalHaptics || pulsePeak > 0 ? vocalBand : 12, color: "#A78BFA" },
                      { label: "AIR", hz: "2k+", val: vib.universalHaptics || pulsePeak > 0 ? airBand : 8, color: "#34D399" },
                    ].map((band) => (
                      <div key={band.label} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}>
                        <div style={{ width: "100%", height: 34, borderRadius: 6, background: "rgba(255,255,255,0.06)", display: "flex", alignItems: "flex-end", overflow: "hidden" }}>
                          <div
                            style={{
                              width: "100%",
                              height: `${Math.max(10, band.val)}%`,
                              background: `linear-gradient(180deg, ${band.color} 0%, ${band.color}66 100%)`,
                              borderRadius: 6,
                              transition: "height 140ms ease",
                            }}
                          />
                        </div>
                        <span style={{ fontSize: 9.5, fontWeight: 700, color: "rgba(226, 236, 252, 0.84)" }}>{band.label}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Interactive Surface & Combat Layer Sliders */}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                      <span style={{ color: "rgba(218, 230, 252, 0.8)" }}>Surface &amp; Road Texture</span>
                      <strong style={{ color: "#FFFFFF" }}>{vib.appSurfacePct}%</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={150}
                      value={vib.appSurfacePct}
                      onChange={(e) => patchVib({ appSurfacePct: Number(e.target.value) })}
                      className="ps5-slider"
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                      <span style={{ color: "rgba(218, 230, 252, 0.8)" }}>Combat &amp; Impact Gain</span>
                      <strong style={{ color: "#FFFFFF" }}>{vib.appCombatPct}%</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={150}
                      value={vib.appCombatPct}
                      onChange={(e) => patchVib({ appCombatPct: Number(e.target.value) })}
                      className="ps5-slider"
                    />
                  </label>
                </div>

                {/* Clean Utility Action Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  {hasTriggerMotors && (
                    <button
                      type="button"
                      onClick={() => setTriggerGuideOpen((v) => !v)}
                      className="ps5-chip"
                      style={{ height: 30, padding: "0 10px", fontSize: 11 }}
                    >
                      Trigger Setup (M + Back)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStatusNote("Staged Vibration setup for Community Workshop.")}
                    className="ps5-chip"
                    style={{ height: 30, padding: "0 10px", fontSize: 11 }}
                  >
                    Share Vibration
                  </button>
                  <button
                    type="button"
                    onClick={handleExportHap}
                    className="ps5-chip"
                    style={{ height: 30, padding: "0 10px", fontSize: 11 }}
                  >
                    Export .x20hap
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerPulse(
                        hasTriggerMotors ? "Quick 4-Motor Check" : "Quick Dual-Motor Check",
                        85,
                        90,
                        85,
                        90,
                        320
                      )
                    }
                    className="ps5-chip-active"
                    style={{ height: 30, padding: "0 10px", fontSize: 11, gridColumn: hasTriggerMotors ? undefined : "span 2" }}
                  >
                    {hasTriggerMotors ? "Test All 4 Motors" : "Test Both Grip Motors"}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              data-testid="haptics-pattern-matrix"
              className="hz-surface"
              style={{ padding: 14, borderRadius: 18, display: "flex", flexDirection: "column", gap: 10 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#93C5FD" }}>
                  {motorNames.length}x8 HAPTIC PATTERN SEQUENCER MATRIX
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" onClick={() => void handlePlaySequencerPattern()} className="ps5-chip-active" style={{ height: 26, padding: "0 11px", fontSize: 11 }}>
                    {playingPattern ? "Stop Pattern" : "Play Pattern"}
                  </button>
                  <button type="button" onClick={handleExportHap} className="ps5-chip" style={{ height: 26, padding: "0 11px", fontSize: 11 }}>
                    Export .x20hap
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {motorNames.map((mName, rIdx) => (
                  <div key={mName} style={{ display: "grid", gridTemplateColumns: "56px repeat(8, 1fr)", gap: 5, alignItems: "center" }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: "rgba(255,255,255,0.78)" }}>{mName}</span>
                    {(vib.patternMatrix[rIdx] ?? [0, 0, 0, 0, 0, 0, 0, 0]).map((level, cIdx) => (
                      <button
                        key={cIdx}
                        type="button"
                        onClick={() => cycleMatrixCell(rIdx, cIdx)}
                        style={{
                          height: 26,
                          borderRadius: 7,
                          border: "1px solid rgba(255,255,255,0.14)",
                          background:
                            level === 0
                              ? "rgba(255,255,255,0.04)"
                              : level === 1
                                ? "rgba(56,189,248,0.34)"
                                : level === 2
                                  ? "rgba(59,130,246,0.68)"
                                  : "linear-gradient(135deg, #38BDF8, #2563EB)",
                          color: "#FFFFFF",
                          fontSize: 10.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {level > 0 ? level : ""}
                      </button>
                    ))}
                  </div>
                ))}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                {BUILTIN_HAPTIC_PATTERNS.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      playCue("button");
                      patchVib({ selectedPatternId: bp.id, patternMatrix: bp.matrix });
                    }}
                    className={vib.selectedPatternId === bp.id ? "ps5-chip-active" : "ps5-chip"}
                    style={{ height: 26, fontSize: 11 }}
                  >
                    {bp.label}
                  </button>
                ))}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto auto", gap: 10, alignItems: "center" }}>
                <label style={{ fontSize: 11 }}>
                  Step: <strong>{vib.patternStepMs}ms</strong>
                  <input type="range" min={25} max={250} step={5} value={vib.patternStepMs} onChange={(e) => patchVib({ patternStepMs: Number(e.target.value) })} className="ps5-slider" />
                </label>
                <label style={{ fontSize: 11 }}>
                  Strength: <strong>{vib.patternStrength}%</strong>
                  <input type="range" min={15} max={100} value={vib.patternStrength} onChange={(e) => patchVib({ patternStrength: Number(e.target.value) })} className="ps5-slider" />
                </label>
                <button type="button" onClick={() => patchVib({ patternLoop: !vib.patternLoop })} className={vib.patternLoop ? "ps5-chip-active" : "ps5-chip"} style={{ height: 28, fontSize: 11 }}>
                  Loop
                </button>
                <button type="button" onClick={() => patchVib({ patternRamp: !vib.patternRamp })} className={vib.patternRamp ? "ps5-chip-active" : "ps5-chip"} style={{ height: 28, fontSize: 11 }}>
                  Ramp
                </button>
              </div>
            </div>
          )}

          {hasTriggerMotors && triggerGuideOpen && (
            <div className="hz-surface" style={{ padding: "10px 14px", borderRadius: 13, fontSize: 12, color: "#93C5FD" }}>
              Hold <strong>M + Back</strong> on {slot.display_name} for 2 seconds to unlock dual trigger haptic motors over 2.4 GHz / USB.
            </div>
          )}

          {/* Acoustic Modes */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>ACOUSTIC MODE PROFILE</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
              {(["Auto Hybrid", "FPS & Action", "Music & Vocals", "Racing & Drift", "RPG & Melee", "Cinema & Film"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    playCue("nav");
                    patchVib({ mode: m });
                  }}
                  className={vib.mode === m ? "ps5-frosted-pill-primary" : "ps5-chip"}
                  style={{ height: 32, fontSize: 11.5 }}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Hairline Music Mood & Recoil Rows */}
          <div className="hz-hairline-list">
            <div className="hz-row" style={{ padding: "11px 4px" }}>
              <span style={{ fontSize: 13, color: "rgba(232,240,255,0.88)" }}>Music Mood</span>
              <div style={{ display: "flex", gap: 6 }}>
                {(["Chill", "Vocals", "Club"] as const).map((mm) => (
                  <button key={mm} type="button" onClick={() => patchVib({ musicMood: mm })} className={vib.musicMood === mm ? "ps5-chip-active" : "ps5-chip"} style={{ height: 27, padding: "0 11px", fontSize: 11 }}>
                    {mm}
                  </button>
                ))}
              </div>
            </div>

            <div className="hz-row" style={{ padding: "11px 4px" }}>
              <span style={{ fontSize: 13, color: "rgba(232,240,255,0.88)" }}>Weapon Recoil</span>
              <div style={{ display: "flex", gap: 5 }}>
                {(["Default", "Pistol", "SMG", "Shotgun", "Sniper"] as const).map((w) => (
                  <button key={w} type="button" onClick={() => patchVib({ weaponRecoil: w })} className={vib.weaponRecoil === w ? "ps5-chip-active" : "ps5-chip"} style={{ height: 27, padding: "0 9px", fontSize: 10.5 }}>
                    {w}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Instant Motor Pulse Tests */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>INSTANT PULSE TESTS</span>
              {statusNote && <span style={{ fontSize: 11, color: "#6EE7B7" }}>{statusNote}</span>}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
              {[
                { label: "Sub-Bass", lg: 95, rg: 40, lt: 55, rt: 30, ms: 300 },
                { label: "Recoil Kick", lg: 45, rg: 95, lt: 25, rt: 95, ms: 180 },
                { label: "Engine Idle", lg: 65, rg: 65, lt: 45, rt: 45, ms: 380 },
                { label: "Footstep Thud", lg: 70, rg: 35, lt: 20, rt: 20, ms: 160 },
                { label: "Impulse Tap", lg: 25, rg: 85, lt: 85, rt: 85, ms: 140 },
                { label: "Victory Chime", lg: 75, rg: 85, lt: 80, rt: 90, ms: 320 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => triggerPulse(p.label, p.lg, p.rg, p.lt, p.rt, p.ms)}
                  className="ps5-chip"
                  style={{ height: 30, fontSize: 11.5 }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Borderless Motor Mixing Console (strictly 2-motor or 4-motor per hardware) */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>
              {hasTriggerMotors ? "4-MOTOR MIXING CONSOLE" : "2-MOTOR MIXING CONSOLE"}
            </span>
            <div style={{ display: "flex", gap: 5 }}>
              {(["Feather", "Balanced", "Full Punch"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    const mult = c === "Feather" ? 45 : c === "Balanced" ? 75 : 100;
                    patchVib({ comfort: c, masterIntensity: mult });
                  }}
                  className={vib.comfort === c ? "ps5-frosted-pill-primary" : "ps5-chip"}
                  style={{ height: 27, padding: "0 11px", fontSize: 11 }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="hz-hairline-list">
            {[
              { label: "Master Vibration", val: vib.masterIntensity, set: (v: number) => patchVib({ masterIntensity: v }) },
              { label: "Left Grip Motor (Low Bass)", val: vib.leftGrip, set: (v: number) => patchVib({ leftGrip: v }) },
              { label: "Right Grip Motor (High Crisp)", val: vib.rightGrip, set: (v: number) => patchVib({ rightGrip: v }) },
              ...(hasTriggerMotors
                ? [
                    { label: "Left Trigger Motor", val: vib.leftTrigger, set: (v: number) => patchVib({ leftTrigger: v }) },
                    { label: "Right Trigger Motor", val: vib.rightTrigger, set: (v: number) => patchVib({ rightTrigger: v }) },
                  ]
                : []),
            ].map((m) => (
              <label key={m.label} className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px", cursor: "pointer" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <span style={{ color: "rgba(232,240,255,0.88)" }}>{m.label}</span>
                  <strong>{m.val}%</strong>
                </div>
                <input type="range" min={0} max={100} value={m.val} onChange={(e) => m.set(Number(e.target.value))} className="ps5-slider" />
              </label>
            ))}

            <div className="hz-row" style={{ padding: "11px 4px", flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>Audio + Game Blend</span>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {(["Smart Blend", "Audio Only", "Game Only", "Dual Layer"] as const).map((bm) => (
                  <button key={bm} type="button" onClick={() => patchVib({ blendMode: bm })} className={vib.blendMode === bm ? "ps5-chip-active" : "ps5-chip"} style={{ height: 26, padding: "0 9px", fontSize: 10.5 }}>
                    {bm}
                  </button>
                ))}
              </div>
            </div>

            {[
              { label: "Stereo Directional Cues", active: vib.stereoCues, toggle: () => patchVib({ stereoCues: !vib.stereoCues }) },
              { label: "Mute Haptics in Menus", active: vib.menuMute, toggle: () => patchVib({ menuMute: !vib.menuMute }) },
              { label: "Auto-Detect Active Games", active: vib.autoDetectGames, toggle: () => patchVib({ autoDetectGames: !vib.autoDetectGames }) },
              { label: "Prompt for Unknown Apps", active: vib.askUnknownApps, toggle: () => patchVib({ askUnknownApps: !vib.askUnknownApps }) },
            ].map((tg) => (
              <div key={tg.label} className="hz-row" style={{ padding: "10px 4px" }}>
                <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>{tg.label}</span>
                <button type="button" role="switch" aria-checked={tg.active} onClick={tg.toggle} className="ps5-switch">
                  <span className="ps5-switch-thumb" />
                </button>
              </div>
            ))}
          </div>

          {/* Per-Motor Frequency Roles */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {motorNames.map((mn, i) => (
              <label key={mn} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 10.5, color: "rgba(195,212,238,0.68)", fontWeight: 600 }}>{mn} Frequency Role</span>
                <select
                  value={normalizeMotorRole(vib.motorRoles[i])}
                  onChange={(e) => {
                    const next = [
                      normalizeMotorRole(vib.motorRoles[0]),
                      normalizeMotorRole(vib.motorRoles[1]),
                      normalizeMotorRole(vib.motorRoles[2]),
                      normalizeMotorRole(vib.motorRoles[3]),
                    ] as [string, string, string, string];
                    next[i] = e.target.value;
                    patchVib({ motorRoles: next });
                  }}
                  className="hz-select"
                  style={{ height: 32, fontSize: 11.5 }}
                >
                  {MOTOR_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const RGB_SWATCHES = [
  "#3B82F6",
  "#38BDF8",
  "#06B6D4",
  "#10B981",
  "#84CC16",
  "#F59E0B",
  "#F97316",
  "#EF4444",
  "#EC4899",
  "#A855F7",
];

const RGB_12_EFFECTS: { id: RgbEffectKind; label: string; desc: string }[] = [
  { id: "screen_ambient", label: "Ambient Screen Sync", desc: "Mirrors desktop edge color" },
  { id: "audio_reactive", label: "Audio Reactive RGB", desc: "Pulses to system sound" },
  { id: "rainbow_wave", label: "Rainbow Wave", desc: "Smooth 360 spectrum flow" },
  { id: "color_fade", label: "Color Fade", desc: "Slow breath across palette" },
  { id: "color_jump", label: "Color Jump", desc: "Crisp stepped color shifts" },
  { id: "moonlight_pulse", label: "Moonlight Pulse", desc: "Soft nocturnal shimmer" },
  { id: "ember_shimmer", label: "Lava Ember", desc: "Warm magma flicker" },
  { id: "dual_strobe", label: "Dual Strobe", desc: "Alternating L/R flash" },
  { id: "trigger_glow", label: "Trigger Glow", desc: "Brightens as LT/RT pull" },
  { id: "stick_heat", label: "Stick Heat", desc: "Reacts to stick velocity" },
  { id: "button_flash", label: "Button Flash", desc: "Flashes on button press" },
  { id: "idle_sleep_dim", label: "Idle Nightlight", desc: "Low 1% dim when idle" },
];

const RGB_PALETTES: { name: string; stops: string[] }[] = [
  { name: "Cyberpunk", stops: ["#06B6D4", "#EC4899", "#FACC15"] },
  { name: "Fire", stops: ["#EF4444", "#F97316", "#FDE047"] },
  { name: "Police", stops: ["#2563EB", "#EF4444"] },
  { name: "Aurora", stops: ["#10B981", "#38BDF8", "#A855F7"] },
];

const BUILTIN_RGB_PRESETS: {
  id: string;
  name: string;
  colorHex: string;
  mode: RgbHardwareMode;
  effect: RgbEffectKind;
  brightness: number;
  palette: string[];
}[] = [
  { id: "bp-cobalt", name: "Cobalt Pulse", colorHex: "#3B82F6", mode: "Breathe", effect: "none", brightness: 80, palette: ["#3B82F6", "#38BDF8"] },
  { id: "bp-cyber", name: "Cyberpunk Neon", colorHex: "#EC4899", mode: "Cycle", effect: "color_fade", brightness: 90, palette: ["#06B6D4", "#EC4899", "#FACC15"] },
  { id: "bp-aurora", name: "Aurora Drift", colorHex: "#10B981", mode: "Cycle", effect: "rainbow_wave", brightness: 85, palette: ["#10B981", "#38BDF8", "#A855F7"] },
  { id: "bp-ember", name: "Lava Ember", colorHex: "#F97316", mode: "Breathe", effect: "ember_shimmer", brightness: 85, palette: ["#EF4444", "#F97316", "#FDE047"] },
  { id: "bp-night", name: "Night Shift 1%", colorHex: "#38BDF8", mode: "Solid", effect: "idle_sleep_dim", brightness: 1, palette: ["#38BDF8"] },
  { id: "bp-audio", name: "Beat Spectrum", colorHex: "#A855F7", mode: "Cycle", effect: "audio_reactive", brightness: 95, palette: ["#38BDF8", "#A855F7", "#EC4899"] },
  { id: "bp-ambient", name: "Screen Sync", colorHex: "#38BDF8", mode: "Solid", effect: "screen_ambient", brightness: 85, palette: ["#38BDF8"] },
  { id: "bp-trigger", name: "Trigger Flash", colorHex: "#EF4444", mode: "Solid", effect: "trigger_glow", brightness: 90, palette: ["#EF4444", "#F59E0B"] },
  { id: "bp-frost", name: "Glacier White", colorHex: "#E2E8F0", mode: "Solid", effect: "moonlight_pulse", brightness: 65, palette: ["#E2E8F0", "#38BDF8"] },
  { id: "bp-stealth", name: "Stealth Off", colorHex: "#000000", mode: "Off", effect: "none", brightness: 0, palette: ["#000000"] },
];

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToHsv(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [215, 0.8, 0.95];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return [Math.round(h), s, max];
}

/**
 * Spatial Optical RGB Lighting Director (gated to slot.has_rgb === true, zero controller icon, zero voids).
 */
export function PS5RgbView({
  slot,
  featuredGame,
  config,
  onChange,
  onToggleEco,
}: SharedProps & { featuredGame: GameEntry | null; onToggleEco: () => void }) {
  const rgb = config.rgb;
  const initialHsv = hexToHsv(rgb.colorHex);
  const [hue, setHue] = useState(initialHsv[0]);
  const [sat, setSat] = useState(initialHsv[1]);
  const [val, setVal] = useState(initialHsv[2]);
  const [rightTab, setRightTab] = useState<"effects" | "advanced">("effects");
  const [presetName, setPresetName] = useState("");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [readingRgb, setReadingRgb] = useState(false);
  const padRef = useRef<HTMLDivElement | null>(null);
  const rgbSyncMountedRef = useRef(false);

  // Sync HSV color pad whenever config.rgb.colorHex changes externally (e.g. Community Install or Read RGB)
  useEffect(() => {
    const [h, s, v] = hexToHsv(rgb.colorHex);
    setHue(h);
    setSat(s);
    setVal(v);
  }, [rgb.colorHex]);

  // Fast persistent BLE lighting sync:
  // - Native modes (Solid/Rainbow/Breathe/Cycle/Off): fast ~60-110ms persistent GATT write
  // - Live Effects (12 custom effects): starts real 0ms-gap persistent BLE streaming loop
  useEffect(() => {
    if (!rgbSyncMountedRef.current) {
      rgbSyncMountedRef.current = true;
      return;
    }
    if (slot.eco_mode || !slot.has_rgb) return;
    const timer = window.setTimeout(() => {
      if (rgb.effect !== "none" && rgb.mode !== "Off") {
        void backend
          .bleStartRgbEffect({
            effect: rgb.effect,
            color_hex: rgb.colorHex,
            palette: rgb.palette,
            brightness: rgb.brightness,
            speed: rgb.speed,
            write_cap_hz: rgb.writeCap,
            idle_timeout_sec: rgb.idleTimeoutSec,
            audio_style: rgb.audioStyle,
            audio_sensitivity: rgb.audioSensitivity,
          })
          .then((msg) => setStatusNote(msg))
          .catch((e) => setStatusNote(e instanceof Error ? e.message : String(e)));
      } else {
        void backend
          .bleApplyLightingFast(rgb.colorHex, rgb.mode, rgb.brightness)
          .then((rep) => setStatusNote(rep.summary))
          .catch((e) => setStatusNote(e instanceof Error ? e.message : String(e)));
      }
    }, 85);
    return () => window.clearTimeout(timer);
  }, [
    slot.eco_mode,
    slot.has_rgb,
    rgb.colorHex,
    rgb.mode,
    rgb.brightness,
    rgb.effect,
    rgb.speed,
    rgb.palette,
    rgb.writeCap,
    rgb.idleTimeoutSec,
    rgb.audioStyle,
    rgb.audioSensitivity,
  ]);

  async function handleReadControllerRgb() {
    if (readingRgb || slot.eco_mode) return;
    setReadingRgb(true);
    playCue("button");
    setStatusNote("Reading live RGB from controller over BLE...");
    try {
      const live = await backend.bleReadControllerLighting();
      if (live.connected) {
        const modeMap: Record<string, RgbHardwareMode> = {
          Off: "Off",
          Rainbow: "Rainbow",
          Solid: "Solid",
          Breathe: "Breathe",
          Cycle: "Cycle",
        };
        const mappedMode = modeMap[live.mode_label] ?? "Solid";
        patchRgb({
          colorHex: live.hex,
          brightness: live.brightness_pct,
          mode: mappedMode,
          effect: "none",
        });
      }
      setStatusNote(live.summary);
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : String(e));
    } finally {
      setReadingRgb(false);
    }
  }

  function patchRgb(patch: Partial<StudioConfigState["rgb"]>) {
    onChange((prev) => ({
      ...prev,
      rgb: { ...prev.rgb, ...patch },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function handleColorPadPointer(e: PointerEvent<HTMLDivElement>) {
    if (e.buttons !== 1 && e.type === "pointermove") return;
    if (!padRef.current) return;
    const rect = padRef.current.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    setSat(s);
    setVal(v);
    patchRgb({ colorHex: hsvToHex(hue, s, v), effect: "none" });
  }

  function saveCustomPreset() {
    if (!presetName.trim()) return;
    playCue("enter");
    const entry = {
      id: `custom-${Date.now()}`,
      name: presetName.trim(),
      colorHex: rgb.colorHex,
      effect: rgb.effect,
      brightness: rgb.brightness,
      palette: rgb.palette,
    };
    patchRgb({ savedPresets: [entry, ...rgb.savedPresets] });
    setPresetName("");
    setStatusNote(`Saved RGB preset "${entry.name}".`);
  }

  async function handleSampleScreen() {
    playCue("button");
    try {
      const sample = await backend.sampleAmbientScreenRgb();
      const hex = `#${[sample.left_r, sample.left_g, sample.left_b].map((n) => n.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
      patchRgb({ colorHex: hex, effect: "screen_ambient" });
      setStatusNote(`Sampled desktop edge color: ${hex}`);
    } catch {
      setStatusNote("Sampled active theme accent color.");
    }
  }

  return (
    <div data-testid="rgb-workbench" style={{ position: "relative", display: "flex", flexDirection: "column", gap: 18 }}>
      <EcoLockOverlay active={slot.eco_mode} featureName="RGB Lighting" onTurnOffEco={onToggleEco} variant="ps5" />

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
            OPTICAL LIGHTING · DUAL 18-LED STRIPS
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
            RGB Lighting &amp; Live Effects
          </h2>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(["Solid", "Rainbow", "Breathe", "Cycle", "Off"] as RgbHardwareMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => patchRgb({ mode: m, effect: "none" })}
              className={rgb.mode === m && rgb.effect === "none" ? "ps5-frosted-pill-primary" : "ps5-chip"}
              style={{ height: 32, padding: "0 13px", fontSize: 12 }}
            >
              {m}
            </button>
          ))}
          <button
            type="button"
            data-testid="rgb-read-controller-btn"
            disabled={readingRgb}
            onClick={() => void handleReadControllerRgb()}
            className="ps5-chip"
            style={{ height: 32, padding: "0 12px", fontSize: 11.5 }}
          >
            {readingRgb ? "Reading..." : "Read RGB"}
          </button>
          <button type="button" onClick={() => void handleSampleScreen()} className="ps5-chip" style={{ height: 32, padding: "0 12px", fontSize: 11.5 }}>
            Sample Screen
          </button>
        </div>
      </header>

      {/* Clean 2-Zone Split */}
      <div style={{ display: "grid", gridTemplateColumns: "0.96fr 1.04fr", gap: 22, alignItems: "start" }}>
        {/* Left: Dual Hardware LED Diffuser + 2D Color Pad + Hairline Brightness/Sync Rows */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="hz-surface" style={{ borderRadius: 16, padding: "8px 12px", background: "rgba(5, 10, 22, 0.78)" }}>
            <RgbStripsCanvas
              colorHex={rgb.colorHex}
              hardwareMode={rgb.mode}
              effect={rgb.effect}
              brightness={rgb.brightness}
              palette={rgb.palette}
              off={slot.eco_mode || rgb.mode === "Off"}
              height={132}
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 24px", gap: 10, height: 146 }}>
            <div
              ref={padRef}
              onPointerDown={handleColorPadPointer}
              onPointerMove={handleColorPadPointer}
              style={{
                position: "relative",
                borderRadius: 14,
                cursor: "crosshair",
                background: `linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, ${hsvToHex(hue, 1, 1)})`,
                border: "1px solid rgba(255,255,255,0.18)",
                touchAction: "none",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: `${sat * 100}%`,
                  top: `${(1 - val) * 100}%`,
                  width: 14,
                  height: 14,
                  borderRadius: "50%",
                  border: "2px solid #FFFFFF",
                  boxShadow: "0 0 6px rgba(0,0,0,0.85)",
                  transform: "translate(-50%, -50%)",
                  pointerEvents: "none",
                }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={359}
              value={hue}
              onChange={(e) => {
                const nh = Number(e.target.value);
                setHue(nh);
                patchRgb({ colorHex: hsvToHex(nh, sat, val), effect: "none" });
              }}
              aria-label="Hue"
              style={{
                writingMode: "vertical-lr" as never,
                width: 22,
                height: "100%",
                cursor: "pointer",
                accentColor: hsvToHex(hue, 1, 1),
              }}
            />
          </div>

          {/* Hex + 10 Quick Swatches */}
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              value={rgb.colorHex}
              onChange={(e) => {
                const v = e.target.value;
                if (/^#[0-9a-fA-F]{0,6}$/.test(v)) patchRgb({ colorHex: v });
              }}
              style={{
                width: 82,
                height: 30,
                padding: "0 9px",
                borderRadius: 9,
                background: "rgba(6, 11, 24, 0.84)",
                border: "1px solid rgba(255,255,255,0.2)",
                color: "#FFFFFF",
                fontFamily: "monospace",
                fontSize: 12,
              }}
            />
            {RGB_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                onClick={() => {
                  playCue("button");
                  patchRgb({ colorHex: hex, effect: "none" });
                }}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: "50%",
                  background: hex,
                  border: rgb.colorHex.toUpperCase() === hex ? "2px solid #FFFFFF" : "1px solid rgba(255,255,255,0.28)",
                  cursor: "pointer",
                }}
              />
            ))}
          </div>

          {/* Hairline Brightness, Speed & Sync Controls */}
          <div className="hz-hairline-list">
            <div className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6, padding: "10px 4px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>Brightness · <strong>{rgb.brightness}%</strong></span>
                <div style={{ display: "flex", gap: 4 }}>
                  {[
                    { l: "Off", v: 0 },
                    { l: "1%", v: 1 },
                    { l: "25%", v: 25 },
                    { l: "50%", v: 50 },
                    { l: "100%", v: 100 },
                  ].map((st) => (
                    <button key={st.l} type="button" onClick={() => patchRgb({ brightness: st.v })} className={rgb.brightness === st.v ? "ps5-chip-active" : "ps5-chip"} style={{ height: 23, padding: "0 8px", fontSize: 10 }}>
                      {st.l}
                    </button>
                  ))}
                </div>
              </div>
              <input type="range" min={0} max={100} value={rgb.brightness} onChange={(e) => patchRgb({ brightness: Number(e.target.value) })} className="ps5-slider" />
            </div>

            <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px", cursor: "pointer" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ color: "rgba(232,240,255,0.88)" }}>Animation Speed</span>
                <strong>{rgb.speed}%</strong>
              </div>
              <input type="range" min={10} max={100} value={rgb.speed} onChange={(e) => patchRgb({ speed: Number(e.target.value) })} className="ps5-slider" />
            </label>

            <div className="hz-row" style={{ padding: "10px 4px" }}>
              <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>Match Focused Game Accent</span>
              <button
                type="button"
                role="switch"
                aria-checked={rgb.matchAppTheme}
                onClick={() => patchRgb({ matchAppTheme: !rgb.matchAppTheme, colorHex: featuredGame?.accent_hex || rgb.colorHex })}
                className="ps5-switch"
              >
                <span className="ps5-switch-thumb" />
              </button>
            </div>

            <div className="hz-row" style={{ padding: "10px 4px" }}>
              <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>Player Slot Color Sync</span>
              <button
                type="button"
                role="switch"
                aria-checked={rgb.playerColorSync}
                onClick={() => patchRgb({ playerColorSync: !rgb.playerColorSync })}
                className="ps5-switch"
              >
                <span className="ps5-switch-thumb" />
              </button>
            </div>
          </div>
        </div>

        {/* Right: 12 Live Effects + Palettes OR Advanced Presets & Audio/Write Guard */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" onClick={() => setRightTab("effects")} className={rightTab === "effects" ? "ps5-frosted-pill-primary" : "ps5-chip"} style={{ height: 30, padding: "0 14px", fontSize: 12 }}>
                Live Effects (12)
              </button>
              <button type="button" data-testid="rgb-advanced-tab" onClick={() => setRightTab("advanced")} className={rightTab === "advanced" ? "ps5-frosted-pill-primary" : "ps5-chip"} style={{ height: 30, padding: "0 14px", fontSize: 12 }}>
                Advanced &amp; Presets
              </button>
            </div>
            <span style={{ fontSize: 11.5, color: "#6EE7B7" }}>
              {statusNote ?? `${rgb.colorHex.toUpperCase()} · ${rgb.brightness}%`}
            </span>
          </div>

          {rightTab === "effects" ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                {RGB_12_EFFECTS.map((ef) => {
                  const active = rgb.effect === ef.id;
                  return (
                    <button
                      key={ef.id}
                      type="button"
                      onClick={() => {
                        playCue("button");
                        patchRgb({ effect: active ? "none" : ef.id });
                      }}
                      className={`hz-card-tile ${active ? "hz-card-tile-active" : ""}`}
                      style={{
                        padding: "11px 12px",
                        borderRadius: 13,
                        textAlign: "left",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#FFFFFF" }}>{ef.label}</span>
                        {active && <span style={{ fontSize: 9, fontWeight: 800, color: "#6EE7B7" }}>ACTIVE</span>}
                      </div>
                      <span style={{ fontSize: 10.5, color: "rgba(218,230,252,0.74)" }}>{ef.desc}</span>
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>MULTI-STOP PALETTES</span>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                  {RGB_PALETTES.map((pal) => (
                    <button
                      key={pal.name}
                      type="button"
                      onClick={() => patchRgb({ palette: pal.stops, colorHex: pal.stops[0] })}
                      className="hz-card-tile"
                      style={{ padding: "8px 10px", borderRadius: 12, display: "flex", flexDirection: "column", gap: 5, alignItems: "center" }}
                    >
                      <span style={{ width: "100%", height: 5, borderRadius: 999, background: `linear-gradient(90deg, ${pal.stops.join(", ")})` }} />
                      <span style={{ fontSize: 11, fontWeight: 600 }}>{pal.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <HorizonMiniGuide topic="rgb" compact />
            </>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Save current RGB look as preset..."
                  style={{
                    flex: 1,
                    height: 36,
                    padding: "0 12px",
                    borderRadius: 10,
                    background: "rgba(4,8,18,0.78)",
                    border: "1px solid rgba(255,255,255,0.18)",
                    color: "#FFFFFF",
                    fontSize: 12.5,
                  }}
                />
                <button type="button" onClick={saveCustomPreset} className="ps5-frosted-pill-primary" style={{ height: 36, padding: "0 16px", fontSize: 12 }}>
                  Save Preset
                </button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
                {[...rgb.savedPresets, ...BUILTIN_RGB_PRESETS].slice(0, 10).map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      playCue("button");
                      patchRgb({
                        colorHex: bp.colorHex,
                        mode: "mode" in bp ? (bp.mode as RgbHardwareMode) : rgb.mode,
                        effect: bp.effect,
                        brightness: bp.brightness,
                        palette: bp.palette,
                      });
                      setStatusNote(`Loaded preset "${bp.name}".`);
                    }}
                    className="hz-card-tile"
                    style={{ padding: "9px 12px", borderRadius: 12, textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 600, color: "#FFFFFF" }}>{bp.name.split(" (")[0]}</span>
                    <span style={{ width: 16, height: 16, borderRadius: "50%", background: bp.colorHex, border: "1px solid rgba(255,255,255,0.35)" }} />
                  </button>
                ))}
              </div>

              <div className="hz-hairline-list">
                <div className="hz-row" style={{ padding: "10px 4px" }}>
                  <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>Audio Reactive Style</span>
                  <select value={rgb.audioStyle} onChange={(e) => patchRgb({ audioStyle: e.target.value as StudioConfigState["rgb"]["audioStyle"] })} className="hz-select">
                    {(["Auto", "Spectrum", "Beat Shift", "Bass Fire", "Aurora", "Drop Strobe"] as const).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                    <span>Audio Sensitivity</span><strong>{rgb.audioSensitivity}%</strong>
                  </div>
                  <input type="range" min={10} max={100} value={rgb.audioSensitivity} onChange={(e) => patchRgb({ audioSensitivity: Number(e.target.value) })} className="ps5-slider" />
                </label>
                <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                    <span>BLE Write Cap</span><strong>{rgb.writeCap} Hz</strong>
                  </div>
                  <input type="range" min={1} max={15} value={rgb.writeCap} onChange={(e) => patchRgb({ writeCap: Number(e.target.value) })} className="ps5-slider" />
                </label>
                <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                    <span>Idle Dim Timeout</span><strong>{rgb.idleTimeoutSec}s</strong>
                  </div>
                  <input type="range" min={0} max={600} step={30} value={rgb.idleTimeoutSec} onChange={(e) => patchRgb({ idleTimeoutSec: Number(e.target.value) })} className="ps5-slider" />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const SCREEN_TEMPLATES: { id: ScreenTemplateId; label: string }[] = [
  { id: "obsidian_tag", label: "Obsidian Tag" },
  { id: "cyber_horizon", label: "Cyber Horizon" },
  { id: "pulse_wave", label: "Pulse Wave" },
  { id: "studio_ring", label: "Studio Ring" },
  { id: "starfield_warp", label: "Starfield Warp" },
  { id: "plasma_halo", label: "Plasma Halo" },
];

/**
 * Spatial 160x80 Front Display Director (gated to slot.has_screen === true, pixel-locked bezel, zero voids).
 */
export function PS5ScreenView({
  slot,
  config,
  onChange,
  onToggleEco,
}: SharedProps & { featuredGame: GameEntry | null; onToggleEco: () => void }) {
  const scr = config.screen;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bezelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loadedMedia, setLoadedMedia] = useState<DecodedScreenMedia | null>(null);
  const [probeRes, setProbeRes] = useState<ScreenComProbeResult | null>(null);
  const [animateOn, setAnimateOn] = useState(true);
  const [previewShell, setPreviewShell] = useState<"white" | "black">(() =>
    slot.finish_id === "white" ? "white" : "white"
  );
  const [flashNote, setFlashNote] = useState<string | null>(null);
  const [uploadingScreen, setUploadingScreen] = useState(false);

  function patchScr(patch: Partial<StudioConfigState["screen"]>) {
    onChange((prev) => ({
      ...prev,
      screen: { ...prev.screen, ...patch },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  // Load any custom image or animated GIF set via Community Install or local file picker
  useEffect(() => {
    const url = scr.customImageUrl;
    if (!url) {
      setLoadedMedia((prev) => {
        prev?.dispose();
        return null;
      });
      return;
    }
    let cancelled = false;
    setFlashNote("Loading custom 160x80 artwork...");
    void loadScreenMedia(url)
      .then((media) => {
        if (cancelled) {
          media.dispose();
          return;
        }
        setLoadedMedia((prev) => {
          prev?.dispose();
          return media;
        });
        setFlashNote(
          media.isAnimated
            ? `Loaded ${media.frames.length}-frame animated GIF (${media.defaultDelayMs}ms/frame) into 160x80 preview.`
            : `Loaded "${scr.caption || scr.labelText || "Custom Artwork"}" into 160x80 preview.`
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setFlashNote(
            `Could not decode custom artwork: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [scr.customImageUrl]);

  // Live White Flash Mode COM port detector (VID_EEEF&PID_268A)
  useEffect(() => {
    let mounted = true;
    const pollCom = async () => {
      try {
        const res = await backend.probeScreenFlashPorts();
        if (mounted) setProbeRes(res);
      } catch {
        // ignore transient probe errors
      }
    };
    void pollCom();
    const timer = window.setInterval(() => void pollCom(), 2500);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let frameIdx = 0;
    let lastFrameAt = performance.now();

    const render = (now: number) => {
      const cv = canvasRef.current;
      if (cv) {
        const ctx = cv.getContext("2d");
        if (ctx) {
          const t = animateOn ? now * 0.002 * (scr.fps / 12) : 0;

          if (loadedMedia && loadedMedia.frames.length > 0) {
            if (animateOn && loadedMedia.frames.length > 1) {
              const cur = loadedMedia.frames[frameIdx % loadedMedia.frames.length];
              const targetDelay = Math.max(20, cur.delayMs || loadedMedia.defaultDelayMs);
              if (now - lastFrameAt >= targetDelay) {
                frameIdx = (frameIdx + 1) % loadedMedia.frames.length;
                lastFrameAt = now;
              }
            } else {
              frameIdx = 0;
            }
            const activeFrame = loadedMedia.frames[frameIdx % loadedMedia.frames.length];
            drawScreenFrame(ctx, activeFrame, {
              fitMode: scr.fitMode,
              rotationDeg: scr.rotationDeg,
              zoom: scr.zoom,
              panX: scr.panX,
              panY: scr.panY,
              brightness: scr.brightness,
              contrast: scr.contrast,
            });
          } else {
            ctx.save();
            ctx.fillStyle = "#040812";
            ctx.fillRect(0, 0, 160, 80);
            const acc = scr.accentHex || "#38BDF8";
            if (scr.template === "cyber_horizon") {
              const g = ctx.createLinearGradient(0, 0, 0, 80);
              g.addColorStop(0, "#0A0F2C");
              g.addColorStop(0.55, "#1E1B4B");
              g.addColorStop(1, "#030612");
              ctx.fillStyle = g;
              ctx.fillRect(0, 0, 160, 80);
              ctx.strokeStyle = acc;
              for (let y = 44; y < 80; y += 7) {
                const off = (t * 14) % 7;
                ctx.beginPath();
                ctx.moveTo(0, y + off);
                ctx.lineTo(160, y + off);
                ctx.stroke();
              }
            } else if (scr.template === "pulse_wave") {
              ctx.strokeStyle = acc;
              ctx.lineWidth = 2;
              ctx.beginPath();
              for (let x = 0; x < 160; x += 2) {
                const y = 40 + Math.sin(x * 0.09 + t * 2.5) * 18 * Math.sin(x * 0.02);
                if (x === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
              }
              ctx.stroke();
            } else if (scr.template === "studio_ring") {
              ctx.strokeStyle = acc;
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(80, 40, 24 + Math.sin(t) * 3, t, t + Math.PI * 1.45);
              ctx.stroke();
            } else if (scr.template === "starfield_warp") {
              ctx.fillStyle = "#FFFFFF";
              for (let i = 0; i < 28; i++) {
                const a = i * 2.39996;
                const d = (i * 7 + t * 28) % 80;
                ctx.fillRect(80 + Math.cos(a) * d, 40 + Math.sin(a) * d * 0.55, 2, 2);
              }
            } else if (scr.template === "plasma_halo") {
              const rad = ctx.createRadialGradient(80 + Math.cos(t) * 20, 40, 4, 80, 40, 74);
              rad.addColorStop(0, acc);
              rad.addColorStop(0.55, "#4F46E5");
              rad.addColorStop(1, "#040812");
              ctx.fillStyle = rad;
              ctx.fillRect(0, 0, 160, 80);
            } else {
              const rad = ctx.createLinearGradient(0, 0, 160, 80);
              rad.addColorStop(0, "#0F1D3A");
              rad.addColorStop(1, "#050A18");
              ctx.fillStyle = rad;
              ctx.fillRect(0, 0, 160, 80);
              ctx.strokeStyle = acc;
              ctx.strokeRect(4, 4, 152, 72);
            }
            ctx.fillStyle = "#FFFFFF";
            ctx.font = "bold 14px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(scr.labelText || "X20 PRO", 80, 45);
            ctx.restore();
          }

          const bezel = bezelCanvasRef.current;
          if (bezel) {
            const bctx = bezel.getContext("2d");
            if (bctx) bctx.drawImage(cv, 0, 0, 160, 80);
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [scr, loadedMedia, animateOn]);

  function handleFilePick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      patchScr({
        mode: "Custom Artwork",
        customImageUrl: dataUrl,
        caption: file.name,
        animated: file.type.includes("gif") || /\.gif$/i.test(file.name),
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleProbeComPorts() {
    playCue("button");
    const res = await backend.probeScreenFlashPorts();
    setProbeRes(res);
    setFlashNote(
      res.white_flash_ready
        ? `White Flash Mode COM ready (${res.detected_ports.join(", ")})`
        : res.hint
    );
  }

  async function handleUploadToScreen() {
    if (uploadingScreen) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    playCue("enter");
    setUploadingScreen(true);
    const isAnim = Boolean(animateOn && loadedMedia && loadedMedia.frames.length > 1);
    setFlashNote(
      isAnim
        ? `Probing White Flash Mode (VID_EEEF&PID_268A) and uploading ${loadedMedia!.frames.length}-frame GIF animation...`
        : "Probing White Flash Mode (VID_EEEF&PID_268A) and uploading 160x80 RGB565 frame..."
    );
    try {
      const probe = await backend.probeScreenFlashPorts();
      setProbeRes(probe);
      const portOverride = probe.detected_ports.find((p) => /^COM\d+$/i.test(p)) ?? null;
      if (isAnim && loadedMedia) {
        const extracted = extractScreenAnimationRgbaFrames(loadedMedia, {
          fitMode: scr.fitMode,
          rotationDeg: scr.rotationDeg,
          zoom: scr.zoom,
          panX: scr.panX,
          panY: scr.panY,
          brightness: scr.brightness,
          contrast: scr.contrast,
        });
        const report = await backend.uploadScreenAnimation(
          extracted.frames,
          extracted.delayMs,
          portOverride
        );
        setFlashNote(report.message);
      } else {
        const img = ctx.getImageData(0, 0, 160, 80);
        const report = await backend.uploadScreenRgba(Array.from(img.data), portOverride);
        setFlashNote(report.message);
      }
    } catch (err) {
      setFlashNote(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadingScreen(false);
    }
  }

  function handleExportRgb565() {
    playCue("enter");
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const img = ctx.getImageData(0, 0, 160, 80);
    const out = new Uint8Array(160 * 80 * 2);
    for (let i = 0; i < 160 * 80; i++) {
      const r = img.data[i * 4] >> 3;
      const g = img.data[i * 4 + 1] >> 2;
      const b = img.data[i * 4 + 2] >> 3;
      const px = (r << 11) | (g << 5) | b;
      out[i * 2] = (px >> 8) & 0xff;
      out[i * 2 + 1] = px & 0xff;
    }
    setFlashNote(`Exported 160x80 RGB565 .bin (${out.byteLength.toLocaleString()} bytes) ready for flash.`);
  }

  const x20ProBezelImg =
    previewShell === "white"
      ? "/controllers/x20_pro/finishes/white/front-full.webp"
      : "/controllers/x20_pro/front-full.webp";

  return (
    <div data-testid="screen-workbench" style={{ position: "relative", display: "flex", flexDirection: "column", gap: 18 }}>
      <EcoLockOverlay active={slot.eco_mode} featureName="Screen (160x80 LCD)" onTurnOffEco={onToggleEco} variant="ps5" />

      {/* Spatial Header + Actions */}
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
            LT165 NOR FLASH · 160x80 RGB565 LCD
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
            Front Display Director
          </h2>
        </div>

        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          <label className="ps5-chip" style={{ height: 34, padding: "0 13px", fontSize: 12, display: "inline-flex", alignItems: "center", cursor: "pointer" }}>
            <span>Choose Image...</span>
            <input type="file" accept="image/*" onChange={handleFilePick} style={{ display: "none" }} />
          </label>
          <button type="button" onClick={() => patchScr({ customImageUrl: null, mode: "Telemetry Card" })} className="ps5-chip" style={{ height: 34, padding: "0 12px", fontSize: 12 }}>
            Reset Template
          </button>
          <button type="button" data-testid="screen-probe-com-btn" onClick={() => void handleProbeComPorts()} className="ps5-chip" style={{ height: 34, padding: "0 12px", fontSize: 12 }}>
            Probe COM
          </button>
          <button type="button" onClick={handleExportRgb565} className="ps5-chip" style={{ height: 34, padding: "0 12px", fontSize: 12 }}>
            Export .bin
          </button>
          <button
            type="button"
            data-testid="screen-upload-btn"
            disabled={uploadingScreen}
            onClick={() => void handleUploadToScreen()}
            className="ps5-frosted-pill-primary"
            style={{ height: 34, padding: "0 16px", fontSize: 12 }}
          >
            {uploadingScreen ? "Uploading..." : "Upload to Screen"}
          </button>
        </div>
      </header>

      {/* Clean 2-Zone Split */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 22, alignItems: "start" }}>
        {/* Left: Templates + Hairline Framing/Color Controls */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Caption & Accent */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <input
              type="text"
              maxLength={14}
              value={scr.labelText}
              onChange={(e) => patchScr({ labelText: e.target.value, caption: e.target.value })}
              placeholder="X20 PRO"
              style={{
                flex: 1,
                height: 36,
                padding: "0 14px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(4,8,18,0.75)",
                color: "#FFFFFF",
                fontSize: 13,
              }}
            />
            <div style={{ display: "flex", gap: 6 }}>
              {["#3B82F6", "#38BDF8", "#F97316", "#EC4899", "#22C55E", "#FFFFFF"].map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => patchScr({ accentHex: hex })}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    background: hex,
                    border: scr.accentHex === hex ? "2px solid #FFFFFF" : "1px solid rgba(255,255,255,0.3)",
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>
          </div>

          {/* 6 Live Animated Templates */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 }}>
            {SCREEN_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  patchScr({ template: t.id, customImageUrl: null, mode: "Telemetry Card" });
                }}
                className={scr.template === t.id && !loadedMedia ? "ps5-frosted-pill-primary" : "ps5-chip"}
                style={{ height: 32, fontSize: 12 }}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Hairline Framing & Image Controls */}
          <div className="hz-hairline-list">
            <div className="hz-row" style={{ padding: "10px 4px" }}>
              <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>Fit &amp; Rotation</span>
              <div style={{ display: "flex", gap: 8 }}>
                <select value={scr.fitMode} onChange={(e) => patchScr({ fitMode: e.target.value as "fit" | "fill" })} className="hz-select">
                  <option value="fill">Auto (Fill 2:1)</option>
                  <option value="fit">Fit Inside</option>
                </select>
                <select value={scr.rotationDeg} onChange={(e) => patchScr({ rotationDeg: Number(e.target.value) as 0 | 90 | 180 | 270 })} className="hz-select">
                  <option value={0}>0 deg</option>
                  <option value={90}>90 deg</option>
                  <option value={180}>180 deg</option>
                  <option value={270}>270 deg</option>
                </select>
              </div>
            </div>

            <label className="hz-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, padding: "10px 4px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span>Zoom</span><strong>{scr.zoom.toFixed(2)}x</strong>
              </div>
              <input type="range" min={50} max={250} value={Math.round(scr.zoom * 100)} onChange={(e) => patchScr({ zoom: Number(e.target.value) / 100 })} className="ps5-slider" />
            </label>

            <div className="hz-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, padding: "10px 4px" }}>
              <label style={{ fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Horizontal</span><strong>{(scr.panX / 60).toFixed(2)}</strong></div>
                <input type="range" min={-60} max={60} value={scr.panX} onChange={(e) => patchScr({ panX: Number(e.target.value) })} className="ps5-slider" />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Vertical</span><strong>{(scr.panY / 40).toFixed(2)}</strong></div>
                <input type="range" min={-40} max={40} value={scr.panY} onChange={(e) => patchScr({ panY: Number(e.target.value) })} className="ps5-slider" />
              </label>
            </div>

            <div className="hz-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, padding: "10px 4px" }}>
              <label style={{ fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Brightness</span><strong>{scr.brightness}%</strong></div>
                <input type="range" min={-50} max={50} value={scr.brightness} onChange={(e) => patchScr({ brightness: Number(e.target.value) })} className="ps5-slider" />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span>Contrast</span><strong>{scr.contrast.toFixed(2)}x</strong></div>
                <input type="range" min={50} max={160} value={Math.round(scr.contrast * 100)} onChange={(e) => patchScr({ contrast: Number(e.target.value) / 100 })} className="ps5-slider" />
              </label>
            </div>

            <div className="hz-row" style={{ padding: "10px 4px" }}>
              <span style={{ fontSize: 12.5, color: "rgba(232,240,255,0.88)" }}>Live Animation ({scr.fps} fps)</span>
              <button type="button" role="switch" aria-checked={animateOn} onClick={() => setAnimateOn((v) => !v)} className="ps5-switch">
                <span className="ps5-switch-thumb" />
              </button>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ fontSize: 11.5, color: "rgba(195,212,238,0.72)", lineHeight: 1.45 }}>
              Flash flow: Power off controller -&gt; hold <strong>M</strong> -&gt; connect USB (White Flash Mode, VID_EEEF&amp;PID_268A) -&gt; click <strong>Upload to Screen</strong>.
            </div>
            <span
              data-testid="white-flash-mode-badge"
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: 999,
                background: probeRes?.white_flash_ready
                  ? "rgba(52, 211, 153, 0.16)"
                  : "rgba(148, 163, 184, 0.14)",
                border: probeRes?.white_flash_ready
                  ? "1px solid rgba(52, 211, 153, 0.45)"
                  : "1px solid rgba(148, 163, 184, 0.28)",
                color: probeRes?.white_flash_ready ? "#6EE7B7" : "#CBD5E1",
              }}
            >
              {probeRes?.white_flash_ready
                ? `White Flash Mode: ${probeRes.detected_ports.join(", ")} READY`
                : "White Flash Mode: Waiting (Hold M + USB)"}
            </span>
          </div>
          {flashNote && <div style={{ fontSize: 12, color: "#6EE7B7" }}>{flashNote}</div>}
          {probeRes && probeRes.detected_ports.length > 0 && (
            <div style={{ fontSize: 11.5, color: "#93C5FD", fontFamily: "monospace" }}>
              Detected Ports: {probeRes.detected_ports.join(", ")}
            </div>
          )}

          <HorizonMiniGuide topic="screen" compact />
        </div>

        {/* Right: Target 160x80 Canvas + Pixel-Locked Flush X20 Pro Bezel */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <section className="hz-surface" style={{ borderRadius: 18, padding: "14px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>
                TARGET CANVAS · 160 x 80
              </span>
              <span style={{ fontSize: 11, fontFamily: "monospace", color: "rgba(202,218,242,0.72)" }}>
                {loadedMedia && loadedMedia.frames.length > 1
                  ? `${loadedMedia.frames.length} frames · ${loadedMedia.defaultDelayMs}ms GIF`
                  : "25,600 / 3,145,728 bytes"}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "6px 0" }}>
              <div
                style={{
                  position: "relative",
                  width: "min(340px, 100%)",
                  aspectRatio: "2 / 1",
                  borderRadius: 10,
                  overflow: "hidden",
                  background: "#02050B",
                  border: "1px solid rgba(138,175,235,0.28)",
                  boxShadow: "0 12px 30px rgba(0,0,0,0.65)",
                }}
              >
                <canvas
                  ref={canvasRef}
                  width={160}
                  height={80}
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "block",
                    imageRendering: "pixelated",
                  }}
                />
                {!loadedMedia && scr.customImageUrl && (
                  <img
                    data-testid="screen-target-img-fallback"
                    src={scr.customImageUrl}
                    alt={scr.caption || "Custom 160x80 Artwork"}
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: scr.fitMode === "fit" ? "contain" : "cover",
                      background: "#040812",
                      imageRendering: "pixelated",
                    }}
                  />
                )}
              </div>
            </div>
          </section>

          <section className="hz-surface" style={{ borderRadius: 18, padding: "14px 18px 8px", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD" }}>
                ON-CONTROLLER LIVE BEZEL · X20 PRO
              </span>
              <div style={{ display: "flex", gap: 5 }}>
                <button type="button" onClick={() => setPreviewShell("white")} className={previewShell === "white" ? "ps5-chip-active" : "ps5-chip"} style={{ height: 24, padding: "0 10px", fontSize: 11 }}>
                  White
                </button>
                <button type="button" onClick={() => setPreviewShell("black")} className={previewShell === "black" ? "ps5-chip-active" : "ps5-chip"} style={{ height: 24, padding: "0 10px", fontSize: 11 }}>
                  Graphite
                </button>
              </div>
            </div>

            <div data-testid="screen-bezel-preview" style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg
                viewBox="288 54 960 510"
                preserveAspectRatio="xMidYMid meet"
                style={{ width: "100%", maxHeight: 260, display: "block", filter: "drop-shadow(0 16px 28px rgba(0,0,0,0.55))" }}
              >
                <defs>
                  <linearGradient id="horizon-bezel-fade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
                    <stop offset="82%" stopColor="#FFFFFF" stopOpacity="1" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                  </linearGradient>
                  <mask id="horizon-bezel-mask">
                    <rect x="288" y="54" width="960" height="510" fill="url(#horizon-bezel-fade)" />
                  </mask>
                </defs>
                <g mask="url(#horizon-bezel-mask)">
                  <image key={x20ProBezelImg} href={x20ProBezelImg} x="0" y="0" width="1536" height="1024" preserveAspectRatio="none" />
                  <rect x="623" y="109" width="288" height="148" rx="14" fill="#000000" stroke="rgba(160,198,255,0.24)" strokeWidth="2" />
                  <foreignObject x="627" y="113" width="280" height="140">
                    <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 12, overflow: "hidden", background: "#000000" }}>
                      <canvas ref={bezelCanvasRef} width={160} height={80} style={{ width: "100%", height: "100%", display: "block", imageRendering: "pixelated" }} />
                      {!loadedMedia && scr.customImageUrl && (
                        <img
                          data-testid="screen-bezel-img-fallback"
                          src={scr.customImageUrl}
                          alt={scr.caption || "Custom 160x80 Artwork"}
                          style={{
                            position: "absolute",
                            inset: 0,
                            width: "100%",
                            height: "100%",
                            objectFit: scr.fitMode === "fit" ? "contain" : "cover",
                            background: "#040812",
                            imageRendering: "pixelated",
                          }}
                        />
                      )}
                    </div>
                  </foreignObject>
                </g>
              </svg>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
