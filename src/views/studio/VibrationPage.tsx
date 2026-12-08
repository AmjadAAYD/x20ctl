import { useEffect, useState } from "react";
import {
  backend,
  buildHapticsConfigPayload,
  type PlayerSlot,
  type VibrationPattern,
} from "../../bridge";
import { playCue } from "../../audio";
import { EcoLockOverlay } from "../../components/EcoLockOverlay";
import { KineticAcousticOrb } from "../../components/KineticAcousticOrb";
import { useEscapeLayer } from "../../lib/escapeStack";
import { playTriggerRumbleFrame } from "../../lib/triggerRumble";
import type { StudioConfigState, StudioVariant } from "./studioConfig";

interface VibrationPageProps {
  slot: PlayerSlot;
  config: StudioConfigState;
  variant: StudioVariant;
  onChange: (updater: (prev: StudioConfigState) => StudioConfigState) => void;
  onToggleEco: () => void;
}

type VibState = StudioConfigState["vibration"];

const SIMPLE_MODES: { id: VibState["mode"]; label: string; desc: string }[] = [
  { id: "Auto Hybrid", label: "Auto Hybrid", desc: "Game + music adaptive" },
  { id: "Music & Vocals", label: "Music & Vocals", desc: "Vocal triggers + bass" },
  { id: "FPS & Action", label: "FPS & Action", desc: "Recoil + impacts" },
  { id: "Racing & Drift", label: "Racing & Drift", desc: "Curbs, gravel & ABS" },
  { id: "RPG & Melee", label: "RPG & Melee", desc: "Hits & tension pulses" },
  { id: "Cinema & Film", label: "Cinema & Film", desc: "LFE + dialogue mute" },
];

const BLEND_MODES: VibState["blendMode"][] = ["Smart Blend", "Audio Only", "Game Only", "Dual Layer"];
const WEAPON_FEELS: VibState["weaponRecoil"][] = ["Default", "Pistol", "SMG", "Shotgun", "Sniper"];
const ROLE_OPTIONS = [
  "Auto (Neural AI)",
  "Sub-Bass (20-80 Hz)",
  "Bass (80-160 Hz)",
  "Mid Impact (80-250 Hz)",
  "Vocal / Synth",
  "Treble / Air",
  "Off",
];

export function VibrationPage({
  slot,
  config,
  variant,
  onChange,
  onToggleEco,
}: VibrationPageProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [triggerGuideOpen, setTriggerGuideOpen] = useState(false);
  const [patterns, setPatterns] = useState<VibrationPattern[]>([]);
  const [testMotors, setTestMotors] = useState<{ lg: number; rg: number; lt: number; rt: number }>({
    lg: 0,
    rg: 0,
    lt: 0,
    rt: 0,
  });
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [hapJson, setHapJson] = useState("");

  useEscapeLayer(triggerGuideOpen, () => setTriggerGuideOpen(false));

  useEffect(() => {
    void backend.getBuiltinVibrationPatterns().then(setPatterns).catch(() => {});
  }, []);

  const cardCls = variant === "ps5" ? "ps5-glass-sheet" : "ds-glass";
  const subCls = variant === "ps5" ? "ps5-subcell" : "ds-inner-cell";
  const chipCls = variant === "ps5" ? "ps5-chip" : "x20-btn x20-btn-sm";
  const activeChipCls = variant === "ps5" ? "ps5-chip-active" : "x20-btn-primary x20-btn-sm";

  const vib = config.vibration;
  const isLive = vib.universalHaptics && !slot.eco_mode;

  function patchVib(patch: Partial<VibState>) {
    onChange((prev) => ({
      ...prev,
      vibration: { ...prev.vibration, ...patch },
      dirtyCount: prev.dirtyCount + 1,
    }));
  }

  function pulseMotor(kind: "all" | "grips" | "lg" | "rg" | "lt" | "rt") {
    playCue("button");
    const scale = Math.round(vib.masterIntensity);
    const next = {
      lg: kind === "all" || kind === "grips" || kind === "lg" ? Math.round((scale * vib.leftGrip) / 100) : 0,
      rg: kind === "all" || kind === "grips" || kind === "rg" ? Math.round((scale * vib.rightGrip) / 100) : 0,
      lt:
        slot.has_trigger_haptics && (kind === "all" || kind === "lt")
          ? Math.round((scale * vib.leftTrigger) / 100)
          : 0,
      rt:
        slot.has_trigger_haptics && (kind === "all" || kind === "rt")
          ? Math.round((scale * vib.rightTrigger) / 100)
          : 0,
    };
    setTestMotors(next);
    void playTriggerRumbleFrame(slot.slot_index, next.lg, next.rg, next.lt, next.rt, 360).then(
      (drove4Motor) => {
        if (!drove4Motor) {
          const fallbackL = Math.max(next.lg, Math.round(next.lt * 0.75));
          const fallbackR = Math.max(next.rg, Math.round(next.rt * 0.85));
          void backend.sendRumblePulse(slot.slot_index, fallbackL, fallbackR).catch(() => {});
        }
      }
    );
    window.setTimeout(() => setTestMotors({ lg: 0, rg: 0, lt: 0, rt: 0 }), 420);
  }

  function toggleUniversalHaptics() {
    playCue("enter");
    const nextOn = !vib.universalHaptics;
    const nextCfg: StudioConfigState = {
      ...config,
      vibration: { ...vib, universalHaptics: nextOn },
    };
    patchVib({ universalHaptics: nextOn });
    if (nextOn) {
      void backend
        .startWasapiHaptics(slot.slot_index, buildHapticsConfigPayload(nextCfg), slot.eco_mode)
        .then(() => setStatusNote("WASAPI Universal Audio Haptics active (Ctrl+Alt+H)."))
        .catch((e) => setStatusNote(String(e)));
    } else {
      void backend.stopWasapiHaptics();
      setStatusNote("Universal Audio Haptics paused.");
    }
  }

  function togglePatternCell(row: number, col: number) {
    playCue("button");
    const matrix = vib.patternMatrix.map((r) => [...r]);
    matrix[row][col] = matrix[row][col] > 0 ? 0 : 85;
    patchVib({ patternMatrix: matrix });
  }

  function loadPatternPreset(preset: VibrationPattern) {
    playCue("enter");
    patchVib({
      selectedPatternId: preset.id,
      patternMatrix: preset.matrix.map((r) => [...r]),
      patternStepMs: preset.step_ms,
      patternLoop: preset.looping,
      patternRamp: preset.ramp,
    });
    setStatusNote(`Loaded "${preset.name}" into 8x4 pattern sequencer.`);
  }

  async function handleExportHap() {
    playCue("enter");
    const json = await backend.exportHapticsProfileJson({
      id: vib.selectedPatternId || "custom",
      name: `${slot.display_name} Custom Wave`,
      description: "Custom 4x8 haptics matrix",
      step_ms: vib.patternStepMs,
      strength_pct: vib.patternStrength,
      looping: vib.patternLoop,
      ramp: vib.patternRamp,
      matrix: vib.patternMatrix,
    });
    setHapJson(json);
    setStatusNote("Exported .x20hap pattern JSON.");
  }

  async function handleImportHap() {
    if (!hapJson.trim()) return;
    try {
      const parsed = await backend.importHapticsProfileJson(hapJson.trim());
      loadPatternPreset(parsed);
      setStatusNote(`Imported "${parsed.name}" (.x20hap).`);
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : "Invalid .x20hap JSON");
    }
  }

  const orbLeftGrip = isLive ? Math.max(testMotors.lg, Math.round(vib.masterIntensity * 0.35)) : testMotors.lg;
  const orbRightGrip = isLive ? Math.max(testMotors.rg, Math.round(vib.masterIntensity * 0.32)) : testMotors.rg;
  const orbLeftTrig =
    slot.has_trigger_haptics && isLive
      ? Math.max(testMotors.lt, Math.round(vib.masterIntensity * 0.22))
      : testMotors.lt;
  const orbRightTrig =
    slot.has_trigger_haptics && isLive
      ? Math.max(testMotors.rt, Math.round(vib.masterIntensity * 0.22))
      : testMotors.rt;
  const spectrumBars = isLive ? [48, 62, 54, 42, 36, 28, 20, 14] : [0, 0, 0, 0, 0, 0, 0, 0];

  return (
    <div
      data-testid="haptics-workbench"
      style={{
        position: "relative",
        flex: 1,
        minHeight: 0,
        padding: variant === "ps5" ? "0" : "6px 28px 10px",
        display: "grid",
        gridTemplateColumns: advancedOpen ? "0.86fr 1.14fr" : "0.92fr 1.18fr 0.66fr",
        gap: 14,
      }}
    >
      {/* STRICT Eco Mode Lock Curtain */}
      <EcoLockOverlay
        active={slot.eco_mode}
        featureName="Vibration & Haptics"
        onTurnOffEco={onToggleEco}
        variant={variant}
      />

      {/* COLUMN 1: 3D Kinetic Acoustic Orb + Share + IDLE/Trigger Setup + Audio RMS/Vocal Gate + Blue Enable CTA (1:1 Image 10) */}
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
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <KineticAcousticOrb
            active={isLive || testMotors.lg > 0 || testMotors.rg > 0 || testMotors.lt > 0 || testMotors.rt > 0}
            masterPct={vib.masterIntensity}
            leftGrip={orbLeftGrip}
            rightGrip={orbRightGrip}
            leftTrigger={orbLeftTrig}
            rightTrigger={orbRightTrig}
            hasTriggers={slot.has_trigger_haptics}
            spectrumBars={spectrumBars}
            ecoLocked={slot.eco_mode}
          />
        </div>

        <button
          type="button"
          onClick={() => setStatusNote("Staged current haptics preset for Community upload.")}
          className={subCls}
          style={{
            height: 34,
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 600,
            color: "#DCEBFF",
            cursor: "pointer",
            border: "1px solid rgba(138, 175, 235, 0.18)",
          }}
        >
          Share Vibration to Community
        </button>

        {/* IDLE / Trigger Setup + AUDIO RMS & VOCAL GATE meter row */}
        <div className={subCls} style={{ borderRadius: 12, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <span
                style={{
                  padding: "2px 7px",
                  borderRadius: 6,
                  fontSize: 10,
                  fontWeight: 700,
                  background: isLive ? "rgba(52, 211, 153, 0.2)" : "rgba(96, 165, 250, 0.18)",
                  color: isLive ? "#6EE7B7" : "#93C5FD",
                }}
              >
                {isLive ? "LIVE" : "IDLE"}
              </span>
              <span style={{ fontSize: 11, color: "#A9B6C8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {slot.has_trigger_haptics
                  ? "Click Trigger Setup (hold M + Back)"
                  : `${slot.motor_count} grip motors ready`}
              </span>
            </div>
            {slot.has_trigger_haptics && (
              <button
                type="button"
                data-testid="haptics-trigger-guide-btn"
                onClick={() => {
                  playCue("nav");
                  setTriggerGuideOpen(true);
                }}
                className={chipCls}
                style={{ height: 24, padding: "0 9px", fontSize: 10.5, flexShrink: 0 }}
              >
                Trigger Setup (M + Back)
              </button>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 9.5, fontWeight: 700, color: "#7F99BF", marginBottom: 4 }}>AUDIO RMS</div>
              <div style={{ height: 5, borderRadius: 999, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                <div style={{ width: isLive ? `${Math.max(18, Math.round(vib.masterIntensity * 0.65))}%` : "4%", height: "100%", background: "#3B82F6" }} />
              </div>
            </div>
            <div>
              <div style={{ fontSize: 9.5, fontWeight: 700, color: "#7F99BF", marginBottom: 4 }}>VOCAL GATE</div>
              <div style={{ height: 5, borderRadius: 999, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                <div style={{ width: isLive ? "34%" : "0%", height: "100%", background: "#34D399" }} />
              </div>
            </div>
          </div>
        </div>

        {/* Wide Blue CTA matching Image 10 */}
        <button
          type="button"
          data-testid="haptics-universal-toggle"
          onClick={toggleUniversalHaptics}
          className="x20-btn-primary"
          style={{
            height: 44,
            borderRadius: 12,
            fontSize: 13.5,
            fontWeight: 700,
            background: isLive ? "linear-gradient(135deg, #10B981, #059669)" : undefined,
          }}
        >
          {isLive ? "Universal Haptics Active (Ctrl+Alt+H)" : "Enable Universal Haptics (Ctrl+Alt+H)"}
        </button>
      </section>

      {/* COLUMN 2 (or Full Right when Advanced Lab is open) */}
      {!advancedOpen ? (
        <>
          {/* MIDDLE COLUMN: ACTIVE MODE 2x3 + MUSIC MOOD + COMFORT LEVEL + MASTER INTENSITY */}
          <section
            className={cardCls}
            style={{
              borderRadius: 18,
              padding: "16px 18px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 12,
              minHeight: 0,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
                ACTIVE MODE
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {SIMPLE_MODES.map((m) => {
                  const active = vib.mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        playCue("nav");
                        patchVib({ mode: m.id });
                      }}
                      className={subCls}
                      style={{
                        padding: "14px 14px",
                        borderRadius: 13,
                        textAlign: "left",
                        cursor: "pointer",
                        minHeight: 74,
                        border: active ? "1.5px solid #60A5FA" : "1px solid rgba(138, 175, 235, 0.14)",
                        background: active
                          ? "linear-gradient(160deg, rgba(47, 123, 255, 0.24), rgba(15, 29, 58, 0.85))"
                          : undefined,
                      }}
                    >
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#FFFFFF" }}>{m.label}</div>
                      <div style={{ fontSize: 11.5, color: "#A9B6C8", marginTop: 4 }}>{m.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={subCls} style={{ borderRadius: 14, padding: "14px 14px", display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8", marginBottom: 7 }}>
                  MUSIC MOOD
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {(["Chill", "Vocals", "Club"] as const).map((mood) => (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => patchVib({ musicMood: mood })}
                      className={vib.musicMood === mood ? activeChipCls : chipCls}
                      style={{ height: 34, fontSize: 12.5, borderRadius: 9 }}
                    >
                      {mood}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8", marginBottom: 7 }}>
                  COMFORT LEVEL
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {(["Feather", "Balanced", "Full Punch"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => patchVib({ comfort: c })}
                      className={vib.comfort === c ? activeChipCls : chipCls}
                      style={{ height: 34, fontSize: 12.5, borderRadius: 9 }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Master Intensity Bar */}
            <div className={subCls} style={{ borderRadius: 14, padding: "12px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
                  MASTER INTENSITY
                </span>
                <strong style={{ fontSize: 16, color: "#FFFFFF" }}>{vib.masterIntensity}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={vib.masterIntensity}
                onChange={(e) => patchVib({ masterIntensity: Number(e.target.value) })}
                style={{ width: "100%", accentColor: "#60A5FA", cursor: "pointer" }}
              />
            </div>
          </section>

          {/* RIGHT COLUMN: QUICK CHECK + MOTOR LAB & FFT Open Advanced (1:1 Image 10) */}
          <section
            className={cardCls}
            style={{
              borderRadius: 18,
              padding: "16px 16px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 14,
              minHeight: 0,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
                QUICK CHECK
              </div>
              <button
                type="button"
                data-testid="haptics-test-all-btn"
                onClick={() => pulseMotor(slot.has_trigger_haptics ? "all" : "grips")}
                className="x20-btn"
                style={{ height: 42, borderRadius: 11, fontSize: 13 }}
              >
                {slot.has_trigger_haptics ? "Test all four" : "Test both grips"}
              </button>
              {slot.has_trigger_haptics && (
                <button
                  type="button"
                  onClick={() => {
                    playCue("nav");
                    setTriggerGuideOpen(true);
                  }}
                  className="x20-btn"
                  style={{ height: 38, borderRadius: 11, fontSize: 12.5 }}
                >
                  Trigger Setup (M + Back)
                </button>
              )}

              <div className={subCls} style={{ borderRadius: 12, padding: "10px 12px", marginTop: 4 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#93B4E8", marginBottom: 6 }}>
                  WEAPON RECOIL FEEL
                </div>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {WEAPON_FEELS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => patchVib({ weaponRecoil: w })}
                      className={vib.weaponRecoil === w ? activeChipCls : chipCls}
                      style={{ height: 25, padding: "0 8px", fontSize: 11 }}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={subCls} style={{ borderRadius: 14, padding: "14px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#93B4E8" }}>
                MOTOR LAB &amp; FFT
              </div>
              <div style={{ fontSize: 12, color: "#A9B6C8", lineHeight: 1.45 }}>
                Per-motor sliders, app calibration, pattern beats &amp; FFT frequency roles.
              </div>
              <button
                type="button"
                data-testid="haptics-advanced-toggle"
                onClick={() => {
                  playCue("enter");
                  setAdvancedOpen(true);
                }}
                className="x20-btn"
                style={{ height: 38, borderRadius: 10, fontSize: 13, fontWeight: 600 }}
              >
                Open Advanced
              </button>
            </div>
          </section>
        </>
      ) : (
        /* ADVANCED MOTOR LAB & FFT VIEW */
        <section
          data-testid="haptics-advanced-lab"
          className={cardCls}
          style={{
            borderRadius: 18,
            padding: "16px 18px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            minHeight: 0,
            overflowY: "auto",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: "#FFFFFF" }}>Motor Lab, Pattern Sequencer &amp; FFT Routing</div>
              <div style={{ fontSize: 11.5, color: "#A9B6C8" }}>Per-motor gain, blending rules, 8x4 custom wave sequencer &amp; .x20hap profiles</div>
            </div>
            <button
              type="button"
              onClick={() => {
                playCue("back");
                setAdvancedOpen(false);
              }}
              className="x20-btn x20-btn-sm"
              style={{ height: 32, padding: "0 14px" }}
            >
              &#x2190; Back to Simple Bento
            </button>
          </div>

          <div className={subCls} style={{ padding: 11, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "#93C5FD" }}>Blending Rules</span>
              <div style={{ display: "flex", gap: 5 }}>
                {BLEND_MODES.map((bm) => (
                  <button key={bm} type="button" onClick={() => patchVib({ blendMode: bm })} className={vib.blendMode === bm ? activeChipCls : chipCls} style={{ height: 25, padding: "0 9px", fontSize: 11 }}>
                    {bm}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <label style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 2 }}>
                <span>PC Rumble Boost: <strong>{vib.pcRumbleBoostPct}%</strong></span>
                <input type="range" min={0} max={200} value={vib.pcRumbleBoostPct} onChange={(e) => patchVib({ pcRumbleBoostPct: Number(e.target.value) })} style={{ accentColor: "#60A5FA" }} />
              </label>
              <label style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 2 }}>
                <span>Surface Calibration: <strong>{vib.appSurfacePct}%</strong></span>
                <input type="range" min={0} max={150} value={vib.appSurfacePct} onChange={(e) => patchVib({ appSurfacePct: Number(e.target.value) })} style={{ accentColor: "#34D399" }} />
              </label>
              <label style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 2 }}>
                <span>Combat Calibration: <strong>{vib.appCombatPct}%</strong></span>
                <input type="range" min={0} max={150} value={vib.appCombatPct} onChange={(e) => patchVib({ appCombatPct: Number(e.target.value) })} style={{ accentColor: "#F87171" }} />
              </label>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: slot.has_trigger_haptics ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {(
              [
                { key: "leftGrip", test: "lg", label: "Left Grip", val: vib.leftGrip, show: true },
                { key: "rightGrip", test: "rg", label: "Right Grip", val: vib.rightGrip, show: true },
                { key: "leftTrigger", test: "lt", label: "Left Trigger", val: vib.leftTrigger, show: slot.has_trigger_haptics },
                { key: "rightTrigger", test: "rt", label: "Right Trigger", val: vib.rightTrigger, show: slot.has_trigger_haptics },
              ] as const
            )
              .filter((m) => m.show)
              .map((m) => (
                <div key={m.key} className={subCls} style={{ padding: 9, borderRadius: 11, display: "flex", flexDirection: "column", gap: 5 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                    <span style={{ fontWeight: 600 }}>{m.label}</span>
                    <strong>{m.val}%</strong>
                  </div>
                  <input type="range" min={0} max={100} value={m.val} onChange={(e) => patchVib({ [m.key]: Number(e.target.value) })} style={{ width: "100%", accentColor: "#60A5FA" }} />
                  <button type="button" onClick={() => pulseMotor(m.test)} className={chipCls} style={{ height: 24, fontSize: 10.5 }}>
                    Pulse
                  </button>
                </div>
              ))}
          </div>

          <div className={subCls} style={{ padding: 11, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "#93C5FD" }}>
                8x{slot.has_trigger_haptics ? 4 : 2} Custom Pattern Sequencer ({vib.patternStepMs} ms/step)
              </span>
              <div style={{ display: "flex", gap: 5 }}>
                <button type="button" onClick={() => patchVib({ patternLoop: !vib.patternLoop })} className={vib.patternLoop ? activeChipCls : chipCls} style={{ height: 24, fontSize: 10.5 }}>Loop: {vib.patternLoop ? "ON" : "OFF"}</button>
                <button type="button" onClick={() => patchVib({ patternRamp: !vib.patternRamp })} className={vib.patternRamp ? activeChipCls : chipCls} style={{ height: 24, fontSize: 10.5 }}>Ramp: {vib.patternRamp ? "ON" : "OFF"}</button>
                <button type="button" onClick={() => patchVib({ stereoCues: !vib.stereoCues })} className={vib.stereoCues ? activeChipCls : chipCls} style={{ height: 24, fontSize: 10.5 }}>Stereo: {vib.stereoCues ? "ON" : "OFF"}</button>
              </div>
            </div>

            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {patterns.map((p) => (
                <button key={p.id} type="button" onClick={() => loadPatternPreset(p)} className={vib.selectedPatternId === p.id ? activeChipCls : chipCls} style={{ height: 23, padding: "0 8px", fontSize: 10.5 }}>
                  {p.name}
                </button>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "52px repeat(8, 1fr)", gap: 4, alignItems: "center" }}>
              {(slot.has_trigger_haptics ? ["LG", "RG", "LT", "RT"] : ["LG", "RG"]).map((lbl, r) => (
                <div key={lbl} style={{ display: "contents" }}>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: "rgba(255,255,255,0.68)" }}>{lbl}</span>
                  {Array.from({ length: 8 }).map((_, c) => {
                    const val = vib.patternMatrix[r]?.[c] ?? 0;
                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        onClick={() => togglePatternCell(r, c)}
                        style={{
                          height: 20,
                          borderRadius: 5,
                          border: "1px solid rgba(255,255,255,0.14)",
                          backgroundColor: val > 0 ? "rgba(77, 163, 255, 0.72)" : "rgba(0,0,0,0.35)",
                          cursor: "pointer",
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className={subCls} style={{ padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: "#93C5FD" }}>FFT Audio Role Routing per Motor</span>
            <div style={{ display: "grid", gridTemplateColumns: slot.has_trigger_haptics ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 6 }}>
              {(slot.has_trigger_haptics
                ? ["Left Grip", "Right Grip", "Left Trigger", "Right Trigger"]
                : ["Left Grip", "Right Grip"]
              ).map((motorLbl, idx) => {
                const curRole = vib.motorRoles[idx] ?? ROLE_OPTIONS[0];
                return (
                  <button
                    key={motorLbl}
                    type="button"
                    onClick={() => {
                      const nextRoles: [string, string, string, string] = [...vib.motorRoles] as [string, string, string, string];
                      nextRoles[idx] = ROLE_OPTIONS[(ROLE_OPTIONS.indexOf(curRole) + 1) % ROLE_OPTIONS.length];
                      patchVib({ motorRoles: nextRoles });
                    }}
                    className={curRole !== "Off" ? activeChipCls : chipCls}
                    style={{ padding: "6px 6px", height: "auto", fontSize: 10, flexDirection: "column", gap: 2 }}
                  >
                    <strong>{motorLbl}</strong>
                    <span>{curRole}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="text" value={hapJson} onChange={(e) => setHapJson(e.target.value)} placeholder=".x20hap JSON string..." style={{ flex: 1, height: 28, padding: "0 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.18)", backgroundColor: "rgba(0,0,0,0.45)", color: "#FFFFFF", fontSize: 11, fontFamily: "monospace" }} />
            <button type="button" onClick={() => void handleExportHap()} className={chipCls} style={{ height: 28, fontSize: 11 }}>Export .x20hap</button>
            <button type="button" onClick={() => void handleImportHap()} className={chipCls} style={{ height: 28, fontSize: 11 }}>Import</button>
          </div>
          {statusNote && <div style={{ fontSize: 11.5, color: "#6EE7B7" }}>{statusNote}</div>}
        </section>
      )}

      {triggerGuideOpen && (
        <div
          onClick={() => setTriggerGuideOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 90,
            backgroundColor: "rgba(3, 6, 14, 0.78)",
            backdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            padding: 24,
          }}
        >
          <div className={cardCls} onClick={(e) => e.stopPropagation()} style={{ width: "min(520px, 100%)", padding: 22, borderRadius: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#FFFFFF" }}>Enable Independent Trigger Vibration (M + Back)</div>
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.76)", lineHeight: 1.55 }}>
              On EasySMX X20 Pro and Dune controllers, hold <strong>M + View (Back)</strong> for 2 seconds to toggle hardware trigger vibration linkage so PC impulse triggers fire independently from grip motors.
            </p>
            <button type="button" onClick={() => setTriggerGuideOpen(false)} className={activeChipCls} style={{ alignSelf: "flex-end", height: 34, padding: "0 18px" }}>
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
