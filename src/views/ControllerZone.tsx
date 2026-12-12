import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { backend, type ConnectionMode, type PlayerSlot, type UpdateCheckResult } from "../bridge";
import { HardwareRender, formatSlotTransport } from "../components/HardwareRender";
import { SupportPopover } from "../components/SupportPopover";
import { UpdateBanner } from "../components/UpdateBanner";
import { useEscapeLayer } from "../lib/escapeStack";

interface ControllerZoneProps {
  slots: PlayerSlot[];
  focusedPlayer: number | null;
  selectedSlotIndex: number;
  demoScenario: string;
  clock: string;
  language: string;
  updateInfo?: UpdateCheckResult | null;
  onOpenUpdateModal?: () => void;
  onCycleLanguage: () => void;
  onFocusPlayer: (slotIndex: number | null) => void;
  onEnterStudio: (slotIndex: number) => void;
  onOpenPickerForSlot: (slotIndex: number) => void;
  onScanLiveControllers?: () => void;
  onChangeColor: (slotIndex: number) => void;
  onRemoveSlot: (slotIndex: number) => void;
  onCycleDemo: () => void;
  onOpenTools: () => void;
}

const CONN_LABEL: Record<ConnectionMode, string> = {
  usb_wired: "USB Wired",
  dongle24_g: "2.4 GHz Dongle",
  bluetooth_ble: "Bluetooth BLE",
  virtual_bridge: "Virtual Bridge",
};

// Exact traced X20 empty outline from Voltgeist GamepadGlyph.cs (485.5 x 306.4 center line)
const GAMEPAD_GLYPH_PATH =
  "M193.9,1.0 L184.1,4.6 L172.8,9.5 L159.4,11.3 L146.3,11.2 L133.6,11.1 L121.4,11.3 L110.2,12.8 L99.9,16.4 L90.4,22.4 L81.6,30.3 L73.5,39.2 L66.5,48.8 L60.3,58.9 L54.7,69.3 L49.3,79.9 L44.2,90.4 L39.2,101.1 L34.3,111.8 L29.5,122.6 L24.9,133.5 L20.7,144.6 L16.8,156.1 L13.4,167.4 L10.4,178.9 L7.5,190.4 L5.0,201.9 L2.9,213.9 L1.0,226.2 L0.0,238.2 L0.3,249.9 L2.0,261.3 L5.2,272.0 L10.2,282.1 L17.1,291.0 L25.9,298.5 L35.8,303.7 L46.4,306.3 L57.2,306.0 L67.2,302.6 L76.2,296.6 L84.3,288.4 L92.2,279.0 L99.8,269.2 L107.3,259.3 L114.4,249.5 L121.5,239.6 L129.5,229.8 L139.4,221.4 L151.8,216.4 L165.3,214.7 L178.2,214.5 L190.9,214.5 L203.5,214.5 L216.2,214.5 L229.0,214.5 L242.4,214.5 L255.6,214.5 L268.4,214.5 L281.0,214.5 L293.7,214.5 L306.4,214.5 L319.4,214.6 L332.5,215.9 L344.8,220.4 L355.3,228.7 L363.6,238.6 L370.8,248.6 L377.9,258.4 L385.2,268.0 L392.7,277.8 L400.4,287.3 L408.6,295.7 L417.8,302.3 L427.9,305.8 L438.8,306.4 L449.6,304.0 L459.3,299.2 L467.9,292.2 L474.9,283.5 L480.0,273.6 L483.4,262.8 L485.2,251.6 L485.5,239.7 L484.9,227.4 L483.4,214.9 L481.2,203.0 L478.7,191.6 L475.8,180.2 L472.8,168.8 L469.4,157.3 L465.6,145.9 L461.6,135.0 L457.1,124.1 L452.4,113.4 L447.4,102.6 L442.3,91.7 L437.2,81.0 L431.8,70.5 L426.3,60.3 L420.2,50.2 L413.3,40.5 L405.3,31.3 L396.7,23.3 L387.3,17.1 L377.0,13.2 L365.8,11.4 L353.7,11.0 L341.1,11.2 L328.4,11.3 L315.0,9.8 L303.3,5.2 L293.6,1.3 L282.3,0.1 L269.9,0.0 L257.2,0.0 L244.5,0.0 L231.4,0.0 L218.0,0.0 L205.2,0.1 Z";

export function ControllerZone({
  slots,
  focusedPlayer,
  selectedSlotIndex,
  demoScenario,
  clock,
  language,
  updateInfo,
  onOpenUpdateModal,
  onCycleLanguage,
  onFocusPlayer,
  onEnterStudio,
  onOpenPickerForSlot,
  onScanLiveControllers,
  onChangeColor,
  onRemoveSlot,
  onCycleDemo,
  onOpenTools,
}: ControllerZoneProps) {
  const [supportOpen, setSupportOpen] = useState(false);

  useEscapeLayer(supportOpen, () => setSupportOpen(false));

  const dockNumbers = [1, 2, 3, 4];
  const heroSlotNumber =
    focusedPlayer !== null && focusedPlayer >= 1 && focusedPlayer <= 4 ? focusedPlayer : null;
  const sideSlotNumbers =
    heroSlotNumber !== null ? dockNumbers.filter((n) => n !== heroSlotNumber) : [];

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        position: "relative",
      }}
    >
      {/* HeaderBar (72px height, frameless drag region + Apex badge + top-center Update alert) */}
      <header
        data-tauri-drag-region
        className="x20-drag-region wake-ui-part wake-ui-d1"
        style={{
          height: 72,
          padding: "0 20px 0 24px",
          display: "grid",
          gridTemplateColumns: "1fr auto 1fr",
          alignItems: "center",
          flexShrink: 0,
        }}
      >
        <div className="x20-no-drag" style={{ display: "flex", alignItems: "center" }}>
          <img
            src="/brand/voltgeist-icon.png"
            alt="Voltgeist"
            style={{ width: 46, height: 46, borderRadius: 11 }}
          />
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 24,
              fontWeight: 700,
              color: "#EDF2F8",
              letterSpacing: "-0.02em",
              marginLeft: 20,
              marginRight: 18,
            }}
          >
            Voltgeist
          </span>
          <span
            style={{
              width: 1,
              height: 22,
              backgroundColor: "#26375A",
            }}
          />
          <span
            title={`Scenario: ${demoScenario} (press F8 to cycle preview)`}
            onClick={onCycleDemo}
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 16.5,
              color: "#A9B6C8",
              marginLeft: 18,
              cursor: "pointer",
            }}
          >
            Controller Zone
          </span>
          <span
            style={{
              marginLeft: 10,
              padding: "3px 9px",
              borderRadius: 999,
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#93C5FD",
              background: "rgba(59, 130, 246, 0.14)",
              border: "1px solid rgba(125, 182, 255, 0.28)",
            }}
          >
            Apex
          </span>
        </div>

        {/* Top-center notched V0.027 Update banner */}
        <div className="x20-no-drag" style={{ display: "flex", justifyContent: "center", alignSelf: "flex-start" }}>
          {updateInfo?.available && onOpenUpdateModal && (
            <UpdateBanner
              release={updateInfo.available}
              onClick={onOpenUpdateModal}
              variant="v027"
            />
          )}
        </div>

        <div className="x20-no-drag" style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12 }}>
          <button
            type="button"
            onClick={onOpenTools}
            data-testid="zone-tools-btn"
            className="x20-btn"
            style={{ minHeight: 40, height: 40, padding: "0 18px", fontSize: 15 }}
          >
            <BriefcaseIcon />
            <span>Tools</span>
          </button>

          <div style={{ position: "relative" }}>
            <div className="x20-support-wrap">
              <button
                type="button"
                onClick={() => setSupportOpen((v) => !v)}
                data-testid="zone-support-btn"
                className="x20-btn-support"
              >
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    backgroundColor: "#FFFFFF",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <HeartIcon />
                </span>
                <span style={{ flex: 1, textAlign: "center", fontWeight: 600 }}>Support</span>
                <span
                  style={{
                    width: 25,
                    height: 22,
                    borderRadius: 11,
                    border: "1px solid rgba(255, 230, 213, 0.85)",
                    backgroundColor: "rgba(255, 255, 255, 0.08)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 15,
                    lineHeight: 1,
                  }}
                >
                  &#8801;
                </span>
              </button>
            </div>

            <AnimatePresence>
              {supportOpen && (
                <SupportPopover
                  onClose={() => setSupportOpen(false)}
                  style={{ position: "absolute", top: 50, right: 0, zIndex: 80 }}
                />
              )}
            </AnimatePresence>
          </div>

          <span
            style={{
              marginLeft: 2,
              marginRight: 4,
              fontSize: 13.5,
              fontWeight: 500,
              color: "#A9B6C8",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {clock}
          </span>

          <WindowChromeControls />
        </div>
      </header>

      {/* Workspace */}
      <div
        className="wake-ui-part wake-ui-d2"
        style={{
          flex: 1,
          minHeight: 0,
          padding: "22px 56px 18px",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* HeadingRow */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 24,
            flexShrink: 0,
          }}
        >
          <div>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 44,
                fontWeight: 700,
                letterSpacing: "-0.025em",
                lineHeight: 1.06,
                color: "#EDF2F8",
              }}
            >
              Player slots
            </h1>
            <p style={{ marginTop: 3, fontSize: 17, color: "#A9B6C8" }}>
              Choose a player to set up its controller
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {onScanLiveControllers && (
              <button
                type="button"
                onClick={onScanLiveControllers}
                data-testid="zone-scan-btn"
                className="x20-btn"
                style={{ minHeight: 46, height: 46, padding: "0 18px", fontSize: 14.5 }}
              >
                <span>Scan hardware</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (heroSlotNumber !== null) {
                  onFocusPlayer(null);
                } else {
                  const safeFallback =
                    selectedSlotIndex >= 1 && selectedSlotIndex <= 4 ? selectedSlotIndex : 1;
                  const firstValid = slots.find(
                    (s) => s.slot_index >= 1 && s.slot_index <= 4
                  )?.slot_index;
                  onFocusPlayer(firstValid ?? safeFallback);
                }
              }}
              data-testid="zone-layout-toggle"
              className="x20-btn"
              style={{ minHeight: 46, height: 46, padding: "0 22px", fontSize: 15.5 }}
            >
              {heroSlotNumber !== null ? (
                <>
                  <AllGridIcon />
                  <span>All controllers</span>
                </>
              ) : (
                <>
                  <SelectedExpandIcon />
                  <span>Selected player</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* DockStage */}
        <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
          <AnimatePresence mode="wait" initial={false}>
            {heroSlotNumber === null ? (
              <motion.div
                key="zone-grid"
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.988 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                style={{
                  flex: 1,
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gridTemplateRows: "1fr 1fr",
                  gap: 18,
                  minHeight: 0,
                }}
              >
                {dockNumbers.map((num) => {
                  const slot = slots.find((s) => s.slot_index === num);
                  return (
                    <GridSlotCard
                      key={num}
                      slotNumber={num}
                      slot={slot}
                      onFocus={() => onFocusPlayer(num)}
                      onEnterStudio={() => onEnterStudio(num)}
                      onAddController={() => onOpenPickerForSlot(num)}
                      onRemove={() => onRemoveSlot(num)}
                    />
                  );
                })}
              </motion.div>
            ) : (
              <motion.div
                key={`zone-hero-${heroSlotNumber}`}
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.988 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                style={{
                  flex: 1,
                  display: "grid",
                  gridTemplateColumns: "1.95fr 1fr",
                  gap: 18,
                  minHeight: 0,
                }}
              >
                <HeroSlotCard
                  slotNumber={heroSlotNumber}
                  slot={slots.find((s) => s.slot_index === heroSlotNumber)}
                  onEnterStudio={() => onEnterStudio(heroSlotNumber)}
                  onSwitchController={() => onOpenPickerForSlot(heroSlotNumber)}
                  onChangeColor={() => onChangeColor(heroSlotNumber)}
                  onRemove={() => onRemoveSlot(heroSlotNumber)}
                  onAddController={() => onOpenPickerForSlot(heroSlotNumber)}
                />

                <div
                  style={{
                    display: "grid",
                    gridTemplateRows: "repeat(3, minmax(0, 1fr))",
                    gap: 16,
                    minHeight: 0,
                  }}
                >
                  {sideSlotNumbers.map((num) => {
                    const slot = slots.find((s) => s.slot_index === num);
                    return (
                      <SideSlotCard
                        key={num}
                        slotNumber={num}
                        slot={slot}
                        onFocus={() => onFocusPlayer(num)}
                        onAddController={() => onOpenPickerForSlot(num)}
                        onRemove={() => onRemoveSlot(num)}
                      />
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* FooterBar (64px) with cleanly integrated non-overlapping language button */}
      <footer
        className="wake-ui-part wake-ui-d3"
        style={{
          height: 64,
          padding: "0 28px",
          borderTop: "1px solid rgba(132, 168, 228, 0.16)",
          backgroundColor: "var(--zone-chrome-surface)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <KeyBadge
            glyph="A"
            label="Select player"
            color="#78C39D"
            onClick={() => {
              const safeFallback =
                selectedSlotIndex >= 1 && selectedSlotIndex <= 4 ? selectedSlotIndex : 1;
              onFocusPlayer(heroSlotNumber ?? safeFallback);
            }}
          />
          <KeyBadge
            glyph="B"
            label="Back"
            color="#D78286"
            onClick={() => onFocusPlayer(null)}
          />
          <KeyBadge
            glyph="≡"
            label="Tools"
            color="#A9B6C8"
            onClick={onOpenTools}
          />
        </div>

        <button
          type="button"
          onClick={onCycleLanguage}
          data-testid="zone-lang-btn"
          title={`Language: ${language} (click to switch)`}
          className="x20-btn x20-btn-sm"
          style={{
            minHeight: 34,
            height: 34,
            padding: "0 14px",
            fontSize: 12.5,
            gap: 6,
          }}
        >
          <LangIcon code={language} />
          <span style={{ opacity: 0.78, fontSize: 11.5 }}>{language.toUpperCase()}</span>
        </button>
      </footer>
    </div>
  );
}

function GridSlotCard({
  slotNumber,
  slot,
  onFocus,
  onEnterStudio,
  onAddController,
  onRemove,
}: {
  slotNumber: number;
  slot?: PlayerSlot;
  onFocus: () => void;
  onEnterStudio: () => void;
  onAddController: () => void;
  onRemove: () => void;
}) {
  if (!slot) {
    return (
      <div
        data-testid={`zone-slot-${slotNumber}`}
        onClick={onAddController}
        className="zone-card"
        style={{
          padding: "20px 24px",
          position: "relative",
          cursor: "pointer",
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <span
          style={{
            position: "absolute",
            left: 24,
            top: 20,
            fontFamily: "var(--font-display)",
            fontSize: 20,
            fontWeight: 700,
            color: "#EDF2F8",
          }}
        >
          Player {slotNumber}
        </span>

        {/* Centered traced outline + + Add controller matching DockView.xaml.cs */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            paddingTop: 14,
          }}
        >
          <EmptyOutlineGraphic width={205} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddController();
            }}
            data-testid={`add-slot-${slotNumber}`}
            className="x20-btn-primary"
            style={{
              minHeight: 36,
              height: 36,
              width: 148,
              padding: "0 14px",
              fontSize: 13.5,
            }}
          >
            + Add controller
          </button>
        </div>
      </div>
    );
  }

  const connected = isSlotConnected(slot);

  return (
    <div
      data-testid={`zone-slot-${slotNumber}`}
      onClick={onFocus}
      onDoubleClick={onEnterStudio}
      className="zone-card"
      style={{
        position: "relative",
        cursor: "pointer",
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      {/* Top-left Player label */}
      <span
        style={{
          position: "absolute",
          left: 24,
          top: 20,
          fontFamily: "var(--font-display)",
          fontSize: 20,
          fontWeight: 700,
          color: "#EDF2F8",
          zIndex: 2,
        }}
      >
        Player {slotNumber}
      </span>

      {/* Exact 44% card-width controller anchored top-center with true silhouette shadow */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 6,
          transform: "translateX(-50%)",
          width: "44%",
          aspectRatio: "1.5",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "none",
        }}
      >
        <HardwareRender
          src={slot.image_path}
          alt={slot.display_name}
          facing="front"
          showRimAura={false}
          style={{ width: "100%", height: "100%" }}
        />
      </div>

      {/* Bottom action stack: ModelName + Live Telemetry + Direct Open Studio / Remove */}
      <div
        style={{
          position: "absolute",
          left: 24,
          right: 24,
          bottom: 18,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6, minWidth: 0 }}>
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              fontWeight: 600,
              color: "#EDF2F8",
              lineHeight: 1.15,
            }}
          >
            {slot.display_name}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <StatusPill connected={connected} connection={slot.connection} />
            {connected && (
              <span
                style={{
                  fontSize: 12,
                  color: "#A9B6C8",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {formatSlotTransport(slot)}
                {slot.battery_label && slot.battery_label !== "Not reported"
                  ? ` · ${slot.battery_label}`
                  : slot.battery_pct !== null
                    ? ` · ${slot.battery_pct}%`
                    : ""}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            data-testid={`remove-slot-${slotNumber}`}
            className="x20-btn x20-btn-sm"
            style={{
              height: 34,
              minHeight: 34,
              padding: "0 14px",
              fontSize: 13,
            }}
          >
            Remove
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEnterStudio();
            }}
            data-testid={`grid-open-studio-${slotNumber}`}
            className="x20-btn-primary x20-btn-sm"
            style={{
              height: 34,
              minHeight: 34,
              padding: "0 16px",
              fontSize: 13,
            }}
          >
            Open Studio
          </button>
        </div>
      </div>
    </div>
  );
}

function HeroSlotCard({
  slotNumber,
  slot,
  onEnterStudio,
  onSwitchController,
  onChangeColor,
  onRemove,
  onAddController,
}: {
  slotNumber: number;
  slot?: PlayerSlot;
  onEnterStudio: () => void;
  onSwitchController: () => void;
  onChangeColor: () => void;
  onRemove: () => void;
  onAddController: () => void;
}) {
  if (!slot) {
    return (
      <div
        data-testid={`hero-slot-${slotNumber}`}
        className="zone-card-selected"
        style={{
          position: "relative",
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <span
          style={{
            position: "absolute",
            left: 28,
            top: 26,
            fontFamily: "var(--font-display)",
            fontSize: 24,
            fontWeight: 700,
            color: "#EDF2F8",
          }}
        >
          Player {slotNumber}
        </span>

        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 20,
          }}
        >
          <EmptyOutlineGraphic width={320} />
          <button
            type="button"
            onClick={onAddController}
            className="x20-btn-primary"
            style={{ minHeight: 42, padding: "0 24px", fontSize: 15 }}
          >
            + Add controller
          </button>
        </div>
      </div>
    );
  }

  const connected = isSlotConnected(slot);

  return (
    <div
      data-testid={`hero-slot-${slotNumber}`}
      className="zone-card-selected"
      style={{
        position: "relative",
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <span
        style={{
          position: "absolute",
          left: 28,
          top: 26,
          fontFamily: "var(--font-display)",
          fontSize: 24,
          fontWeight: 700,
          color: "#EDF2F8",
          zIndex: 2,
        }}
      >
        Player {slotNumber}
      </span>

      {/* Massive Hero controller matching hero.png with real silhouette cast shadow */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 32,
          transform: "translateX(-50%)",
          height: "66%",
          aspectRatio: "1.5",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <HardwareRender
          src={slot.image_path}
          alt={slot.display_name}
          facing="front"
          onClick={onEnterStudio}
          interactive
          style={{ width: "100%", height: "100%" }}
        />
      </div>

      {/* Bottom identity + 4 capsule action row matching hero.png & DockView.xaml.cs */}
      <div
        style={{
          position: "absolute",
          left: 30,
          right: 30,
          bottom: 24,
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 34,
            fontWeight: 600,
            color: "#EDF2F8",
            lineHeight: 1.12,
          }}
        >
          {slot.display_name}
        </div>

        <div>
          <StatusPill connected={connected} connection={slot.connection} />
        </div>

        <div
          style={{
            marginTop: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              onClick={onSwitchController}
              className="x20-btn"
              style={{ minHeight: 38, height: 38, width: 156, padding: 0, fontSize: 14 }}
            >
              Switch Controller
            </button>
            <button
              type="button"
              onClick={onChangeColor}
              className="x20-btn"
              style={{ minHeight: 38, height: 38, width: 150, padding: 0, fontSize: 14 }}
            >
              Change color
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              onClick={onRemove}
              className="x20-btn"
              style={{ minHeight: 38, height: 38, width: 112, padding: 0, fontSize: 14 }}
            >
              Remove
            </button>
            <button
              type="button"
              onClick={onEnterStudio}
              data-testid={`enter-studio-slot-${slotNumber}`}
              className="x20-btn-primary"
              style={{ minHeight: 38, height: 38, width: 130, padding: 0, fontSize: 14 }}
            >
              Enter Studio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SideSlotCard({
  slotNumber,
  slot,
  onFocus,
  onAddController,
  onRemove,
}: {
  slotNumber: number;
  slot?: PlayerSlot;
  onFocus: () => void;
  onAddController: () => void;
  onRemove: () => void;
}) {
  if (!slot) {
    return (
      <div
        data-testid={`side-slot-${slotNumber}`}
        onClick={onAddController}
        className="zone-card"
        style={{
          position: "relative",
          padding: "16px 20px",
          cursor: "pointer",
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 18,
            top: 16,
            fontFamily: "var(--font-display)",
            fontSize: 16,
            fontWeight: 700,
            color: "#EDF2F8",
          }}
        >
          Player {slotNumber}
        </div>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            paddingTop: 18,
          }}
        >
          <EmptyOutlineGraphic width={142} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddController();
            }}
            className="x20-btn-primary x20-btn-sm"
            style={{
              minHeight: 34,
              height: 34,
              width: 146,
              padding: "0 12px",
              fontSize: 13,
            }}
          >
            + Add controller
          </button>
        </div>
      </div>
    );
  }

  const connected = isSlotConnected(slot);

  return (
    <div
      data-testid={`side-slot-${slotNumber}`}
      onClick={onFocus}
      className="zone-card"
      style={{
        position: "relative",
        padding: "16px 18px",
        cursor: "pointer",
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 18,
          top: 16,
          fontFamily: "var(--font-display)",
          fontSize: 16,
          fontWeight: 700,
          color: "#EDF2F8",
        }}
      >
        Player {slotNumber}
      </div>

      <div
        style={{
          position: "absolute",
          left: 20,
          top: 48,
          bottom: 16,
          width: "46%",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          justifyContent: "center",
          gap: 6,
        }}
      >
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 16.5,
            fontWeight: 600,
            color: "#EDF2F8",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            maxWidth: "100%",
          }}
        >
          {slot.display_name}
        </div>
        <StatusPill connected={connected} connection={slot.connection} />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="x20-btn x20-btn-sm"
          style={{
            width: 96,
            height: 32,
            minHeight: 32,
            padding: 0,
            fontSize: 13,
            marginTop: 4,
          }}
        >
          Remove
        </button>
      </div>

      <div
        style={{
          position: "absolute",
          right: 10,
          top: "54%",
          transform: "translateY(-50%)",
          width: "48%",
          aspectRatio: "1.5",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <HardwareRender
          src={slot.image_path}
          alt={slot.display_name}
          facing="front"
          showRimAura={false}
          style={{ width: "100%", height: "100%" }}
        />
      </div>
    </div>
  );
}

function StatusPill({
  connected,
  connection,
}: {
  connected: boolean;
  connection: ConnectionMode;
}) {
  return (
    <span
      title={CONN_LABEL[connection]}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "4px 10px",
        borderRadius: 12,
        fontSize: 13,
        fontWeight: 600,
        backgroundColor: connected
          ? "rgba(120, 195, 157, 0.14)"
          : "rgba(217, 182, 117, 0.14)",
        color: connected ? "#78C39D" : "#D9B675",
      }}
    >
      <span
        style={{
          width: 7,
          height: 7,
          borderRadius: "50%",
          backgroundColor: connected ? "#78C39D" : "#D9B675",
        }}
      />
      <span>{connected ? "Connected" : "Not connected"}</span>
    </span>
  );
}

export function EmptyOutlineGraphic({ width }: { width: number }) {
  const height = Math.round(width * (358.4 / 537.5));
  const dotSize = Math.max(4, Math.min(8, Math.round(width * 0.036)));
  const plusSize = Math.max(22, Math.min(40, Math.round(width * 0.175)));

  return (
    <div style={{ position: "relative", width, height, flexShrink: 0 }}>
      <svg viewBox="-26 -26 537.5 358.4" style={{ width: "100%", height: "100%" }}>
        <path
          d={GAMEPAD_GLYPH_PATH}
          fill="#121E3A"
          stroke="#A9B6C8"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          paddingBottom: Math.round(height * 0.18),
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1,
          color: "#EDF2F8",
          pointerEvents: "none",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: Math.max(4, dotSize * 0.6) }}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="x20-pulse-dot"
              style={{
                width: dotSize,
                height: dotSize,
                borderRadius: "50%",
                backgroundColor: "#A9B6C8",
                animationDelay: `${i * 220}ms`,
              }}
            />
          ))}
        </span>
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontSize: plusSize,
            fontWeight: 600,
            lineHeight: 0.95,
          }}
        >
          +
        </span>
      </div>
    </div>
  );
}

function isSlotConnected(slot: PlayerSlot): boolean {
  return Boolean(slot.connected);
}

export function KeyBadge({
  glyph,
  label,
  color,
  onClick,
}: {
  glyph: string;
  label: string;
  color: string;
  onClick?: () => void;
}) {
  const wide = glyph.length > 2;
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        background: "none",
        border: "none",
        padding: 0,
        cursor: onClick ? "pointer" : "default",
        color: "#A9B6C8",
        fontSize: 13.5,
      }}
    >
      <span
        style={{
          minWidth: wide ? 46 : 24,
          height: 24,
          padding: wide ? "0 8px" : 0,
          borderRadius: wide ? 6 : "50%",
          border: `1.5px solid ${color}`,
          backgroundColor: "rgba(12, 22, 46, 0.85)",
          color,
          fontSize: wide ? 11 : 12.5,
          fontWeight: 700,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {glyph}
      </span>
      <span>{label}</span>
    </button>
  );
}

export function WindowChromeControls() {
  return (
    <div
      className="x20-no-drag"
      onMouseDown={(e) => e.stopPropagation()}
      style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 4 }}
    >
      <button
        type="button"
        className="x20-win-btn x20-no-drag"
        title="Minimize"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => void backend.windowMinimize()}
      >
        <span>-</span>
      </button>
      <button
        type="button"
        className="x20-win-btn x20-no-drag"
        title="Window / Maximize"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => void backend.windowToggleMaximize()}
      >
        <span style={{ fontSize: 11 }}>&#x25A1;</span>
      </button>
      <button
        type="button"
        className="x20-win-btn x20-win-btn-close x20-no-drag"
        title="Close"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => void backend.windowClose()}
      >
        <span style={{ fontSize: 15 }}>&times;</span>
      </button>
    </div>
  );
}

function BriefcaseIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="4.5" width="12" height="9" rx="2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.5 4.5V3.2C5.5 2.54 6.04 2 6.7 2H9.3C9.96 2 10.5 2.54 10.5 3.2V4.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2 8.2H14" stroke="currentColor" strokeWidth="1.2" opacity="0.7" />
    </svg>
  );
}

function HeartIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="#EF4367" aria-hidden="true">
      <path d="M8 14s-5.4-3.4-6.3-6.7C1.1 5.1 2.5 3 4.8 3c1.3 0 2.4.7 3.2 1.8C8.8 3.7 9.9 3 11.2 3 13.5 3 14.9 5.1 14.3 7.3 13.4 10.6 8 14 8 14z" />
    </svg>
  );
}

function SelectedExpandIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M9.5 2.5H13.5V6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.5 2.5L9 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6.5 13.5H2.5V9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2.5 13.5L7 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function AllGridIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1.1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9" y="2.2" width="4.8" height="4.8" rx="1.1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="2.2" y="9" width="4.8" height="4.8" rx="1.1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9" y="9" width="4.8" height="4.8" rx="1.1" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function LangIcon({ code }: { code: string }) {
  return (
    <span title={code} style={{ letterSpacing: "-0.03em" }}>
      文A
    </span>
  );
}
