import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  backend,
  type ConnectionMode,
  type ControllerCatalogEntry,
  type ControllerModelId,
  type LiveHardwareReport,
} from "../../bridge";
import { playCue } from "../../audio";
import { tr } from "../../i18n";
import { useEscapeLayer } from "../../lib/escapeStack";
import { getGameSirModelSpec } from "../../lib/gamesirModels";
import { PlatformMedallion } from "../../components/PlatformMedallions";

interface PS5AccessoryPickerProps {
  slotIndex: number;
  catalog: ControllerCatalogEntry[];
  language: string;
  onAssign: (
    slotIndex: number,
    modelId: ControllerModelId,
    connection: ConnectionMode,
    enterStudio?: boolean
  ) => void;
  onClose: () => void;
}

interface DetectedDevice {
  name: string;
  detail: string;
  connection: ConnectionMode;
  matched: boolean;
}

const EASYSMX_ORDERED_MODELS: ControllerModelId[] = [
  "x20_pro",
  "x20",
  "x05_pro",
  "x10",
  "d10",
  "x15",
  "dune",
];

const GAMESIR_ORDERED_MODELS: ControllerModelId[] = [
  "gamesir_g7_pro_8k",
  "gamesir_g7_pro",
  "gamesir_cyclone_2",
  "gamesir_tarantula_pro_8k",
  "gamesir_g7_se",
];

const GENERIC_ORDERED_MODELS: ControllerModelId[] = [
  "generic_xinput",
];

type BrandKey = "easysmx" | "gamesir" | "generic";

function getModelPlatforms(modelId: ControllerModelId): string[] {
  const gs = getGameSirModelSpec(modelId);
  if (gs) return gs.platforms;
  if (modelId === "generic_xinput") {
    return ["PC", "Xbox"];
  }
  if (modelId === "x20_pro" || modelId === "x20") {
    return ["PC", "Switch", "Android", "iOS"];
  }
  return ["PC", "Switch", "Android", "iOS"];
}

function getModelWallpaperPath(modelId: ControllerModelId): string {
  if (modelId === "generic_xinput") {
    return "/controllers/xbox_series_x/wallpaper.webp";
  }
  return `/controllers/${modelId}/wallpaper.webp`;
}

function getModelAuraColor(modelId: ControllerModelId): string {
  switch (modelId) {
    case "dune":
      return "rgba(245, 178, 38, 0.30)";
    case "gamesir_tarantula_pro_8k":
      return "rgba(249, 115, 22, 0.30)";
    case "gamesir_cyclone_2":
      return "rgba(220, 38, 38, 0.28)";
    case "gamesir_g7_pro_8k":
      return "rgba(217, 175, 76, 0.24)";
    case "gamesir_g7_pro":
      return "rgba(148, 197, 255, 0.26)";
    case "gamesir_g7_se":
    case "generic_xinput":
      return "rgba(16, 185, 129, 0.26)";
    case "d10":
      return "rgba(236, 72, 153, 0.26)";
    case "x15":
      return "rgba(168, 85, 247, 0.26)";
    case "x05_pro":
      return "rgba(56, 189, 248, 0.26)";
    case "x10":
      return "rgba(203, 213, 225, 0.24)";
    default:
      return "rgba(96, 165, 250, 0.26)";
  }
}

/**
 * Horizon Spatial Accessory Showcase & Dual-Pulse Orbital Wave Ring Scanner.
 * Step 1: 2 Brand Squares (EasySMX & GameSir) showing each brand's logo inside the square.
 * Step 2: Brand-specific controller showcase with each brand's own logo wallpaper.
 */
export function PS5AccessoryPicker({
  slotIndex,
  catalog,
  language,
  onAssign,
  onClose,
}: PS5AccessoryPickerProps) {
  const [selectedBrand, setSelectedBrand] = useState<BrandKey | null>(null);
  const [hoveredBrand, setHoveredBrand] = useState<BrandKey | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [finishIdx, setFinishIdx] = useState(0);
  const [viewSide, setViewSide] = useState<"front" | "rear">("front");
  const [stage, setStage] = useState<"browse" | "scanning" | "found" | "none">("browse");
  const [detected, setDetected] = useState<DetectedDevice[]>([]);
  const [btHint, setBtHint] = useState<string | null>(null);

  const orderedIds =
    selectedBrand === "gamesir"
      ? GAMESIR_ORDERED_MODELS
      : selectedBrand === "generic"
        ? GENERIC_ORDERED_MODELS
        : EASYSMX_ORDERED_MODELS;

  const models: ControllerCatalogEntry[] = orderedIds.map((id) => {
    const found = catalog.find((c) => c.id === id);
    if (found) return found;
    const isGs = id.startsWith("gamesir_");
    const isGen = id === "generic_xinput";
    return {
      id,
      name: isGen
        ? "Xbox / Standard Controller"
        : `${isGs ? "GameSir" : "EasySMX"} ${id.replace(/^gamesir_/i, "").replace(/_/g, " ").toUpperCase()}`,
      vendor: isGen ? "Generic / XInput" : isGs ? "GameSir" : "EasySMX",
      tagline: isGen
        ? "Live battery reader, stick & drift tester, PC Mode curves/remaps/macros, WASAPI audio haptics, and Discord Rich Presence"
        : isGs
          ? "GameSir VID 0x3537 Native HID Controller"
          : "EasySMX Console Accessory",
      accent_hex: isGen ? "#10B981" : isGs ? "#EF4444" : "#2E7CF6",
      image_path: isGen ? "/controllers/xbox_series_x/front-full.webp" : `/controllers/${id}/front-full.webp`,
      rear_image_path: isGen ? "/controllers/xbox_series_x/rear-full.webp" : `/controllers/${id}/rear-full.webp`,
      finishes: [],
      max_polling_hz: id.includes("8k") ? 8000 : 1000,
      has_screen: id === "x20_pro",
      has_rgb: id === "x20_pro" || id === "gamesir_cyclone_2" || id === "gamesir_g7_pro_8k",
      has_gyro: id === "x20_pro" || id === "x20" || id === "d10" || id === "dune" || (isGs && id !== "gamesir_g7_se"),
      has_trigger_haptics: id === "x20_pro" || id === "dune" || id === "gamesir_g7_pro" || id === "gamesir_g7_se",
      motor_count: id === "x20_pro" || id === "dune" || id === "gamesir_g7_pro" || id === "gamesir_g7_se" ? 4 : 2,
      macro_slots:
        id === "x20_pro"
          ? ["M1", "M2", "M3", "M4", "M5", "M6"]
          : id === "x20" || id === "dune"
            ? ["M1", "M2", "M3", "M4"]
            : id === "gamesir_g7_pro_8k" || id === "gamesir_g7_pro"
              ? ["L4", "R4", "L5", "R5"]
              : id === "gamesir_tarantula_pro_8k"
                ? ["L4", "R4", "C1", "C2", "C3", "C4", "T1", "T2", "T3"]
                : isGs
                  ? ["L4", "R4"]
                  : ["M1", "M2"],
      native_supported: id === "x20_pro" || id === "x20" || id === "x10" || id === "d10" || isGs,
      keylinker_capable: id === "x20_pro" || id === "x20",
      default_capabilities: {
        sticks: 3,
        triggers: 3,
        motors: 3,
        turbo: 1,
        macros: 15,
        changekey: 3,
        lighting: id === "x20_pro" || (isGs && id !== "gamesir_g7_se") ? 1 : 0,
        engine: 2,
        nfc: 0,
        sensor: 0,
        raw_hex: "",
      },
    };
  });

  const activeModel = models[selectedIdx] ?? models[0];
  const finishes = activeModel.finishes.length > 0 ? activeModel.finishes : [];
  const activeFinish = finishes[finishIdx % Math.max(1, finishes.length)] ?? null;
  const frontImage = activeFinish?.front_image ?? activeModel.image_path;
  const rearImage = activeFinish?.rear_image ?? activeModel.rear_image_path ?? frontImage;
  const heroImage = viewSide === "rear" ? rearImage : frontImage;

  useEffect(() => {
    setFinishIdx(0);
    setViewSide("front");
  }, [selectedIdx]);

  useEscapeLayer(true, () => {
    if (stage !== "browse") {
      playCue("back");
      setStage("browse");
    } else if (selectedBrand !== null) {
      playCue("back");
      setSelectedBrand(null);
      setSelectedIdx(0);
    } else {
      playCue("back");
      onClose();
    }
  });

  useEffect(() => {
    if (stage !== "browse" || !selectedBrand) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        playCue("nav");
        setSelectedIdx((i) => (i - 1 + models.length) % models.length);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        playCue("nav");
        setSelectedIdx((i) => (i + 1) % models.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        void startOrbitalScan();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage, selectedBrand, models.length, activeModel.id]);

  async function startOrbitalScan() {
    playCue("enter");
    setStage("scanning");
    setDetected([]);
    setBtHint(null);

    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 1450));
    const hwPromise = backend
      .scanLiveHardware()
      .catch((): LiveHardwareReport => ({
        xinput_slots: [],
        ble_devices: [],
        usb_links: [],
        active_transport_summary: "No hardware detected",
        ota_service_blocked: true,
      }));

    const [, hw] = await Promise.all([minDelay, hwPromise]);
    const items: DetectedDevice[] = [];
    const modelLower = activeModel.name.toLowerCase();

    for (const ble of hw.ble_devices) {
      const lower = ble.name.toLowerCase();
      const isKrly = ble.config_service_uuid?.toLowerCase() === "0000ff00-0000-1000-8000-00805f9b34fb";
      const matched =
        lower.includes(modelLower) ||
        (activeModel.id === "x20_pro" && (lower.includes("x20pro") || lower.includes("x20 pro") || lower.includes("xpert2"))) ||
        (activeModel.id === "x20" && lower.includes("x20") && !lower.includes("pro")) ||
        (activeModel.id === "x10" && (isKrly || lower.includes("x10") || lower.includes("qmacro")));
      items.push({
        name: ble.name || "Bluetooth Controller",
        detail: `Bluetooth LE · ${ble.address || "Paired"}${isKrly ? " · KRLY BLE GATT" : ""}`,
        connection: "bluetooth_ble",
        matched,
      });
    }

    for (const usb of hw.usb_links) {
      const up = usb.instance_id.toUpperCase();
      const isDongle = up.includes("2131");
      const isD10Link = up.includes("2345&PID_E062") || up.includes("D10") || up.includes("2133") || up.includes("3109");
      const isGameSirLink = up.includes("VID_3537");
      items.push({
        name:
          usb.label ||
          (isGameSirLink
            ? "GameSir Controller / 2.4 GHz Receiver"
            : isD10Link
              ? "EasySMX D10 Receiver / USB"
              : isDongle
                ? "EasySMX 2.4 GHz Receiver"
                : "USB Gamepad"),
        detail: `${
          isGameSirLink
            ? "GameSir VID 0x3537 HID"
            : isD10Link
              ? "D10 WinUSB / 2.4 GHz"
              : isDongle
                ? "2.4 GHz Wireless"
                : "USB Wired"
        } · ${usb.detail || usb.instance_id}`,
        connection: isDongle || isD10Link || up.includes("10C6") || up.includes("10A8") || up.includes("100C") || up.includes("10B6") ? "dongle24_g" : "usb_wired",
        matched:
          (isDongle && (activeModel.id === "x20_pro" || activeModel.id === "x20" || activeModel.id === "dune")) ||
          (isD10Link && activeModel.id === "d10") ||
          (isGameSirLink && activeModel.id.startsWith("gamesir_")),
      });
    }

    const activeXinput = hw.xinput_slots.filter((x) => x.connected);
    if (items.length === 0 && activeXinput.length > 0) {
      for (const x of activeXinput) {
        items.push({
          name: `XInput Controller (Slot ${x.slot_index})`,
          detail: `Live Gamepad · Pair as ${activeModel.name}`,
          connection: "usb_wired",
          matched: false,
        });
      }
    }

    setDetected(items);
    if (items.length > 0) {
      setStage("found");
      playCue("success");
    } else {
      setStage("none");
      playCue("nav");
    }
  }

  const preferredConn: ConnectionMode =
    detected[0]?.connection ??
    (activeModel.id === "x10"
      ? "bluetooth_ble"
      : activeModel.id === "gamesir_g7_se"
        ? "usb_wired"
        : "dongle24_g");

  const activeBrandStage: BrandKey = hoveredBrand ?? "easysmx";
  const modelBgShiftX = 44 + ((selectedIdx * 5) % 14);
  const activeAuraGlow =
    selectedBrand === null
      ? activeBrandStage === "gamesir"
        ? "rgba(220, 38, 38, 0.24)"
        : activeBrandStage === "generic"
          ? "rgba(16, 185, 129, 0.24)"
          : "rgba(245, 158, 11, 0.22)"
      : getModelAuraColor(activeModel.id);

  // Smoothly preserve chosen colorway finish whenever assigning a controller
  const assignWithSelectedFinish = (
    conn: ConnectionMode,
    enterStudio?: boolean
  ) => {
    const chosenFinishId = activeFinish?.id ?? null;
    onAssign(slotIndex, activeModel.id, conn, enterStudio);
    if (chosenFinishId && chosenFinishId !== "native") {
      window.setTimeout(() => {
        void backend.setSlotFinish(slotIndex, chosenFinishId).catch(() => {});
      }, 120);
    }
  };

  const content = (
    <motion.div
      data-testid="ps5-accessory-picker"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24 }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 145,
        backgroundColor: "#04070F",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* Silky-Smooth Preloaded Multi-Layer Brand Crossfade Stage (Zero Instant Snap!) */}
      {selectedBrand === null ? (
        <>
          {(
            [
              { key: "easysmx" as BrandKey, src: "/brands/easysmx-wallpaper.webp" },
              { key: "gamesir" as BrandKey, src: "/brands/gamesir-wallpaper.webp" },
              { key: "generic" as BrandKey, src: "/brands/xbox-wallpaper.webp" },
            ]
          ).map((layer) => {
            const visible = activeBrandStage === layer.key;
            return (
              <div
                key={layer.key}
                data-testid={visible ? `picker-brand-stage-${hoveredBrand ?? "ambient"}` : undefined}
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundImage: `url(${layer.src})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  opacity: visible ? (hoveredBrand ? 0.96 : 0.86) : 0,
                  transform: visible ? "scale(1.0)" : "scale(1.035)",
                  transition:
                    "opacity 560ms cubic-bezier(0.22, 1, 0.36, 1), transform 700ms cubic-bezier(0.22, 1, 0.36, 1)",
                  pointerEvents: "none",
                  zIndex: 0,
                  willChange: "opacity, transform",
                }}
              />
            );
          })}
        </>
      ) : (
        <div
          data-testid={`picker-model-wallpaper-${activeModel.id}`}
          style={{
            position: "absolute",
            inset: 0,
            opacity: 0.98,
            backgroundImage: `url(${getModelWallpaperPath(activeModel.id)})`,
            backgroundSize: "cover",
            backgroundPosition: `${modelBgShiftX}% 50%`,
            transition: "background-position 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 380ms ease",
            pointerEvents: "none",
            zIndex: 0,
          }}
        />
      )}
      {/* Subtle Brand or Per-Controller Atmospheric Accent Wave */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(62% 58% at 78% 24%, ${activeAuraGlow} 0%, transparent 66%), radial-gradient(48% 52% at 18% 82%, ${activeAuraGlow} 0%, transparent 68%)`,
          pointerEvents: "none",
          zIndex: 0,
          transition: "background 420ms ease",
        }}
      />
      {/* Light Optical Vignette Scrim: Keeps Wallpapers Vivid While Preserving Razor-Sharp Text Contrast */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            selectedBrand === null
              ? "radial-gradient(72% 72% at 50% 48%, rgba(4, 7, 15, 0.08) 0%, rgba(4, 7, 15, 0.36) 72%, rgba(3, 6, 14, 0.56) 100%)"
              : "radial-gradient(68% 74% at 32% 46%, rgba(4, 7, 15, 0.04) 0%, rgba(4, 7, 15, 0.34) 68%, rgba(3, 6, 14, 0.56) 100%), linear-gradient(180deg, rgba(4,7,15,0.40) 0%, rgba(4,7,15,0.06) 36%, rgba(4,7,15,0.52) 100%)",
          pointerEvents: "none",
          zIndex: 1,
        }}
      />

      {/* Clean PlayStation-Inspired Header (Zero robotic AI-slop pill badges) */}
      <header
        style={{
          position: "relative",
          zIndex: 4,
          height: 72,
          padding: "0 44px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
          borderBottom: "1px solid rgba(255, 255, 255, 0.10)",
          background: "linear-gradient(180deg, rgba(4, 7, 15, 0.62), transparent)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {selectedBrand !== null && stage === "browse" && (
            <button
              type="button"
              data-testid="ps5-picker-back-brands"
              onClick={() => {
                playCue("back");
                setSelectedBrand(null);
                setSelectedIdx(0);
              }}
              className="ps5-chip"
              style={{ height: 32, padding: "0 12px", fontSize: 12 }}
            >
              &larr; Brands
            </button>
          )}
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              fontWeight: 500,
              color: "#FFFFFF",
              letterSpacing: "-0.015em",
            }}
          >
            {selectedBrand === null
              ? "Choose Your Controller Brand"
              : stage === "browse"
                ? selectedBrand === "generic"
                  ? "Xbox & Standard PC Controllers"
                  : `Choose Your ${selectedBrand === "gamesir" ? "GameSir" : "EasySMX"} Controller`
                : "Scanning Nearby Hardware"}
          </span>
          <span
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: "rgba(205, 222, 248, 0.72)",
            }}
          >
            Player {slotIndex}
          </span>
        </div>

        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          data-testid="ps5-picker-close"
          onClick={() => {
            playCue("back");
            if (stage !== "browse") setStage("browse");
            else if (selectedBrand !== null) {
              setSelectedBrand(null);
              setSelectedIdx(0);
            } else onClose();
          }}
          className="ps5-frosted-pill"
          style={{ height: 38, padding: "0 20px", fontSize: 13 }}
        >
          {stage !== "browse" || selectedBrand !== null ? tr(language, "back") : tr(language, "close")}
        </motion.button>
      </header>

      {/* Main Spatial Stage */}
      <div
        style={{
          position: "relative",
          zIndex: 4,
          flex: 1,
          minHeight: 0,
          padding: "12px 48px 16px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        {selectedBrand === null ? (
          /* Step 1: 2 Clean Brand Squares (EasySMX & GameSir logos only, no controller photos) */
          <div
            data-testid="ps5-brand-selector"
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 28,
            }}
          >
            <div style={{ textAlign: "center" }}>
              <h1 style={{ fontFamily: "var(--font-display)", fontSize: 34, fontWeight: 300, color: "#FFFFFF", letterSpacing: "-0.02em", margin: 0 }}>
                Select Controller Brand
              </h1>
              <div style={{ marginTop: 8, fontSize: 14.5, color: "rgba(226, 236, 250, 0.78)" }}>
                Choose a brand to explore its hardware lineup and native drivers.
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(240px, 300px))",
                gap: 26,
                justifyContent: "center",
              }}
            >
              {(
                [
                  {
                    key: "easysmx" as BrandKey,
                    name: "EasySMX",
                    logo: "/brands/easysmx-logo.png",
                    sub: "7 Controllers · KeyLinker BLE, KRLY, WinUSB & PC Mode",
                    glow: "rgba(245, 158, 11, 0.30)",
                    rim: "rgba(253, 224, 71, 0.24)",
                  },
                  {
                    key: "gamesir" as BrandKey,
                    name: "GameSir",
                    logo: "/brands/gamesir-logo.png",
                    sub: "5 Native Controllers · VID 0x3537 HID up to 8000 Hz",
                    glow: "rgba(220, 38, 38, 0.32)",
                    rim: "rgba(252, 165, 165, 0.24)",
                  },
                  {
                    key: "generic" as BrandKey,
                    name: "Xbox / Generic",
                    logo: null as string | null,
                    sub: "Xbox Series, Xbox One & Standard XInput · Battery, Curves, Audio Haptics & Tester",
                    glow: "rgba(16, 185, 129, 0.30)",
                    rim: "rgba(110, 231, 183, 0.26)",
                  },
                ]
              ).map((brand, bIdx) => {
                const isHover = hoveredBrand === brand.key;
                return (
                <motion.button
                  key={brand.key}
                  type="button"
                  data-testid={`picker-brand-${brand.key}`}
                  initial={{ opacity: 0, y: 18, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.34, delay: 0.04 + bIdx * 0.07 }}
                  whileHover={{ y: -6, scale: 1.025 }}
                  whileTap={{ scale: 0.97 }}
                  onMouseEnter={() => setHoveredBrand(brand.key)}
                  onMouseLeave={() => setHoveredBrand((cur) => (cur === brand.key ? null : cur))}
                  onFocus={() => setHoveredBrand(brand.key)}
                  onBlur={() => setHoveredBrand((cur) => (cur === brand.key ? null : cur))}
                  onClick={() => {
                    playCue("enter");
                    setSelectedBrand(brand.key);
                    setSelectedIdx(0);
                    setStage("browse");
                  }}
                  style={{
                    position: "relative",
                    overflow: "hidden",
                    aspectRatio: "1 / 1",
                    padding: "28px 22px",
                    borderRadius: 28,
                    background: isHover
                      ? `linear-gradient(155deg, rgba(255, 255, 255, 0.14) 0%, rgba(16, 20, 32, 0.66) 52%, rgba(8, 11, 20, 0.84) 100%)`
                      : `linear-gradient(155deg, rgba(255, 255, 255, 0.08) 0%, rgba(12, 16, 26, 0.62) 56%, rgba(6, 9, 18, 0.80) 100%)`,
                    backdropFilter: "blur(18px) saturate(140%)",
                    WebkitBackdropFilter: "blur(18px) saturate(140%)",
                    border: isHover ? "1.5px solid rgba(255, 255, 255, 0.92)" : "1px solid rgba(255, 255, 255, 0.14)",
                    boxShadow: isHover
                      ? `0 30px 76px rgba(0, 0, 0, 0.72), 0 0 46px ${brand.glow}, inset 0 1px 0 rgba(255,255,255,0.34)`
                      : `0 22px 54px rgba(0, 0, 0, 0.54), inset 0 1px 0 rgba(255,255,255,0.16)`,
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "space-between",
                    textAlign: "center",
                    transition: "border-color 200ms ease, box-shadow 260ms ease, background 220ms ease",
                  }}
                >
                  {/* Soft internal brand luminescence behind logo */}
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: `radial-gradient(62% 56% at 50% 42%, ${brand.glow} 0%, transparent 72%)`,
                      opacity: isHover ? 0.95 : 0.52,
                      pointerEvents: "none",
                      transition: "opacity 240ms ease",
                    }}
                  />
                  <motion.div
                    animate={{ y: [0, -5, 0] }}
                    transition={{ repeat: Infinity, duration: 4.5, ease: "easeInOut", delay: bIdx * 0.6 }}
                    style={{
                      position: "relative",
                      zIndex: 1,
                      flex: 1,
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 12,
                    }}
                  >
                    {brand.logo ? (
                      <img
                        src={brand.logo}
                        alt={`${brand.name} Logo`}
                        style={{
                          maxWidth: brand.key === "gamesir" ? "84%" : "58%",
                          maxHeight: 112,
                          objectFit: "contain",
                          filter: "drop-shadow(0 14px 28px rgba(0, 0, 0, 0.65))",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 10,
                          filter: "drop-shadow(0 14px 28px rgba(0, 0, 0, 0.68))",
                        }}
                      >
                        {/* Authentic sleek Xbox Sphere emblem (no generic 'Designed for Xbox' stamp) */}
                        <svg width="78" height="78" viewBox="0 0 100 100" fill="none" aria-label="Xbox Emblem">
                          <defs>
                            <radialGradient id="xbSphereBase" cx="38%" cy="30%" r="72%">
                              <stop offset="0%" stopColor="#22C55E" />
                              <stop offset="52%" stopColor="#107C10" />
                              <stop offset="100%" stopColor="#084208" />
                            </radialGradient>
                            <linearGradient id="xbSlashGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#FFFFFF" />
                              <stop offset="100%" stopColor="#D1FAE5" />
                            </linearGradient>
                          </defs>
                          <circle cx="50" cy="50" r="46" fill="url(#xbSphereBase)" stroke="rgba(167, 243, 208, 0.45)" strokeWidth="2" />
                          {/* Top highlight sheen */}
                          <ellipse cx="42" cy="24" rx="22" ry="11" fill="rgba(255,255,255,0.16)" />
                          {/* Authentic curved Xbox X slashes */}
                          <path
                            d="M27.5 19.5C35.2 21.8 43.2 26.8 50 32.8C56.8 26.8 64.8 21.8 72.5 19.5C66.2 15.1 58.4 12.6 50 12.6C41.6 12.6 33.8 15.1 27.5 19.5Z"
                            fill="rgba(255,255,255,0.0)"
                          />
                          <path
                            d="M21 27.5C30.5 32.8 39.2 41.4 45.2 50C35.4 60.2 26.6 71.2 22.8 81.2C18.6 76.2 15.4 69.9 14 62.9C17.4 52.8 25.1 42.8 35.8 34.4C29.8 30.8 24.7 28.6 21 27.5Z"
                            fill="url(#xbSlashGrad)"
                          />
                          <path
                            d="M79 27.5C69.5 32.8 60.8 41.4 54.8 50C64.6 60.2 73.4 71.2 77.2 81.2C81.4 76.2 84.6 69.9 86 62.9C82.6 52.8 74.9 42.8 64.2 34.4C70.2 30.8 75.3 28.6 79 27.5Z"
                            fill="url(#xbSlashGrad)"
                          />
                          <path
                            d="M28.5 19.8C36.8 23.2 44.3 28.6 50 34.6C55.7 28.6 63.2 23.2 71.5 19.8C74.1 21.5 76.4 23.6 78.4 26C69.2 29.8 59.5 37.8 50 48.2C40.5 37.8 30.8 29.8 21.6 26C23.6 23.6 25.9 21.5 28.5 19.8Z"
                            fill="url(#xbSlashGrad)"
                          />
                        </svg>
                        <span
                          style={{
                            fontFamily: "var(--font-display)",
                            fontSize: 16,
                            fontWeight: 700,
                            letterSpacing: "0.28em",
                            color: "#ECFDF5",
                            paddingLeft: "0.28em",
                          }}
                        >
                          XBOX
                        </span>
                      </div>
                    )}
                  </motion.div>
                  <div style={{ position: "relative", zIndex: 1 }}>
                    <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 500, color: "#FFFFFF", letterSpacing: "-0.01em" }}>
                      {brand.name}
                    </div>
                    <div style={{ marginTop: 6, fontSize: 12, color: "rgba(220, 232, 248, 0.78)", lineHeight: 1.42 }}>
                      {brand.sub}
                    </div>
                  </div>
                </motion.button>
              );})}
            </div>
          </div>
        ) : (
          <>
          {stage === "browse" ? (
            <motion.div
              key={`browse-${activeModel.id}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              style={{
                flex: 1,
                minHeight: 0,
                display: "grid",
                gridTemplateColumns: "1.28fr 0.92fr",
                gap: 44,
                alignItems: "center",
              }}
            >
              {/* Left Full-Scale Illuminated Hardware Pedestal */}
              <div
                style={{
                  position: "relative",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 18,
                }}
              >
                {/* Atmospheric animated radial floor beam + subtle orbital ring */}
                <motion.div
                  key={`aura-${activeModel.id}`}
                  animate={{ scale: [0.96, 1.06, 0.96], opacity: [0.65, 0.95, 0.65] }}
                  transition={{ repeat: Infinity, duration: 5.5, ease: "easeInOut" }}
                  style={{
                    position: "absolute",
                    width: 620,
                    height: 340,
                    borderRadius: "50%",
                    background: `radial-gradient(ellipse at center, ${activeModel.accent_hex}52 0%, rgba(30, 64, 175, 0.18) 45%, transparent 74%)`,
                    filter: "blur(42px)",
                    pointerEvents: "none",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    bottom: 66,
                    width: 440,
                    height: 76,
                    borderRadius: "50%",
                    border: "1px solid rgba(255, 255, 255, 0.11)",
                    background: "radial-gradient(ellipse at center, rgba(147, 197, 253, 0.14) 0%, transparent 72%)",
                    pointerEvents: "none",
                  }}
                />

                <motion.img
                  key={heroImage}
                  src={heroImage}
                  alt={activeModel.name}
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 280, damping: 24 }}
                  style={{
                    position: "relative",
                    zIndex: 2,
                    width: "min(760px, 99%)",
                    maxHeight: "min(510px, 50vh)",
                    objectFit: "contain",
                    filter: "drop-shadow(0 32px 54px rgba(0, 0, 0, 0.78))",
                  }}
                />

                {/* Angle & Colorway Controls Dock */}
                <div
                  style={{
                    position: "relative",
                    zIndex: 3,
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      playCue("nav");
                      setViewSide((s) => (s === "front" ? "rear" : "front"));
                    }}
                    className="ps5-frosted-pill"
                    style={{ height: 34, padding: "0 16px", fontSize: 12 }}
                  >
                    {viewSide === "front" ? "Inspect Rear Paddles" : "Inspect Front Face"}
                  </button>

                  {finishes.length > 1 &&
                    finishes.map((fin, idx) => {
                      const active = idx === finishIdx;
                      return (
                        <button
                          key={fin.id}
                          type="button"
                          onClick={() => {
                            playCue("nav");
                            setFinishIdx(idx);
                          }}
                          className={active ? "ps5-frosted-pill-primary" : "ps5-frosted-pill"}
                          style={{ height: 34, padding: "0 16px", fontSize: 12, gap: 7 }}
                        >
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              backgroundColor: fin.swatch_hex,
                              border: "1px solid rgba(255,255,255,0.45)",
                            }}
                          />
                          <span>{fin.label}</span>
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Right Borderless Hairline Hardware Specification Sheet */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 18,
                  paddingLeft: 18,
                  borderLeft: "1px solid rgba(255, 255, 255, 0.11)",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 500,
                      color: selectedBrand === "gamesir" ? "rgba(254, 202, 202, 0.86)" : "rgba(253, 230, 138, 0.88)",
                    }}
                  >
                    {activeModel.native_supported
                      ? "Native Hardware Protocol + PC Mode"
                      : "Full PC Mode Configuration"}
                  </div>
                  <h1
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 44,
                      fontWeight: 300,
                      color: "#FFFFFF",
                      letterSpacing: "-0.025em",
                      marginTop: 4,
                      lineHeight: 1.08,
                    }}
                  >
                    {activeModel.name}
                  </h1>
                  <p style={{ marginTop: 8, fontSize: 14, color: "rgba(220, 232, 248, 0.82)", lineHeight: 1.5 }}>
                    {activeModel.tagline}
                  </p>
                  {/* Official-Style Glossy Circular Platform Certification Medallions */}
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 14 }}>
                    {getModelPlatforms(activeModel.id).map((plat) => (
                      <PlatformMedallion key={plat} platform={plat} size={54} />
                    ))}
                  </div>
                </div>

                {/* Hairline Hardware Specification Rows */}
                <div className="hz-hairline-list">
                  {(() => {
                    const gsSpec = getGameSirModelSpec(activeModel.id);
                    const rgbVal = gsSpec
                      ? gsSpec.lightingSpecLabel
                      : activeModel.has_rgb
                        ? activeModel.id === "x20_pro"
                          ? "Supported (Dual 18-LED Strips)"
                          : "Supported (Native RGB)"
                        : "On-Pad Hardware Only";
                    const motorVal = gsSpec
                      ? gsSpec.motorLayout === "hd_rumble"
                        ? "2 Motors · HD Rumble (LRA)"
                        : gsSpec.hasTriggerMotors
                          ? `4 Motors · Grip + Impulse Triggers${gsSpec.hasTriggerSyncFlags ? " (Force/Sync)" : ""}`
                          : "2 Asymmetric Grip Motors"
                      : `${activeModel.motor_count} Motors${activeModel.has_trigger_haptics ? " + Independent Triggers" : ""}`;
                    const transportVal = gsSpec
                      ? gsSpec.transportSummary
                      : activeModel.id === "x10"
                        ? "USB Wired · 2.4 GHz · Bluetooth LE (KRLY)"
                        : activeModel.id === "d10"
                          ? "USB Wired · 2.4 GHz (WinUSB Direct)"
                          : activeModel.keylinker_capable
                            ? "USB Wired · 2.4 GHz Receiver · Bluetooth LE"
                            : "USB Wired · 2.4 GHz Receiver (Auto PC Mode)";
                    return [
                      { k: gsSpec ? "Extra Buttons" : "Rear Paddles", v: `${activeModel.macro_slots.length} Slots (${activeModel.macro_slots.join(", ")})` },
                      { k: "Haptic Motors", v: motorVal },
                      { k: "Lighting & RGB", v: rgbVal },
                      { k: "Front Display", v: activeModel.has_screen ? "160x80 Color LCD Panel" : gsSpec?.hasNfc ? "Switch NFC + Rotating ABXY" : "Not Equipped" },
                      { k: "Max Polling & Gyro", v: `${activeModel.max_polling_hz} Hz · ${activeModel.has_gyro ? "6-Axis Gyroscope" : "Standard Input"}` },
                      { k: "Supported Transports", v: transportVal },
                    ];
                  })().map((spec) => (
                    <div key={spec.k} className="hz-row" style={{ padding: "11px 4px" }}>
                      <span style={{ fontSize: 13, color: "rgba(192, 210, 238, 0.68)", fontWeight: 500 }}>
                        {spec.k}
                      </span>
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: "#FFFFFF", textAlign: "right" }}>
                        {spec.v}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Primary Pair & Scan CTA */}
                <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
                  <button
                    type="button"
                    data-testid={`ps5-picker-scan-${activeModel.id}`}
                    onClick={() => void startOrbitalScan()}
                    className="ps5-frosted-pill-primary"
                    style={{ flex: 1, height: 48, fontSize: 14.5 }}
                  >
                    Pair &amp; Scan Hardware
                  </button>
                  <button
                    type="button"
                    data-testid={`ps5-picker-assign-offline-${activeModel.id}`}
                    onClick={() => assignWithSelectedFinish(preferredConn, false)}
                    className="ps5-frosted-pill"
                    style={{ height: 48, padding: "0 24px", fontSize: 13.5 }}
                  >
                    Assign Offline
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            /* Spatial Dual-Pulse Orbital Wave Ring Scanner */
            <motion.div
              key="orbital-scan-stage"
              data-testid="ps5-orbital-scan-stage"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.24 }}
              style={{
                flex: 1,
                minHeight: 0,
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 44,
                alignItems: "center",
              }}
            >
              {/* Left Clean Non-Overlapping Orbital Radar + Status + Multi-Bus Pills */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 20,
                }}
              >
                {/* Bounded Radar Arena so pulsing rings NEVER overlap text */}
                <div
                  style={{
                    position: "relative",
                    width: 284,
                    height: 284,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {[0, 1, 2].map((ring) => (
                    <motion.div
                      key={ring}
                      animate={
                        stage === "scanning"
                          ? { scale: [0.58, 1.04], opacity: [0.72, 0] }
                          : { scale: 0.8 + ring * 0.1, opacity: stage === "found" ? 0.36 - ring * 0.09 : 0.2 - ring * 0.05 }
                      }
                      transition={
                        stage === "scanning"
                          ? { repeat: Infinity, duration: 2.0, delay: ring * 0.65, ease: "easeOut" }
                          : { duration: 0.4 }
                      }
                      style={{
                        position: "absolute",
                        width: 260,
                        height: 260,
                        borderRadius: "50%",
                        border: `2px solid ${stage === "found" ? "#34D399" : stage === "none" ? "#FBBF24" : "#38BDF8"}`,
                        boxShadow: stage === "scanning" ? "0 0 24px rgba(56, 189, 248, 0.28)" : "none",
                        pointerEvents: "none",
                      }}
                    />
                  ))}

                  {stage === "scanning" && (
                    <motion.svg
                      width="278"
                      height="278"
                      viewBox="0 0 280 280"
                      animate={{ rotate: 360 }}
                      transition={{ repeat: Infinity, duration: 2.8, ease: "linear" }}
                      style={{ position: "absolute", pointerEvents: "none" }}
                    >
                      <circle cx="140" cy="140" r="130" fill="none" stroke="rgba(96, 165, 250, 0.2)" strokeWidth="1.2" />
                      <circle
                        cx="140"
                        cy="140"
                        r="130"
                        fill="none"
                        stroke="#60A5FA"
                        strokeWidth="2.8"
                        strokeDasharray="66 340"
                        strokeLinecap="round"
                      />
                    </motion.svg>
                  )}

                  <img
                    src={heroImage}
                    alt={activeModel.name}
                    style={{
                      position: "relative",
                      zIndex: 2,
                      width: 210,
                      maxHeight: 158,
                      objectFit: "contain",
                      filter: "drop-shadow(0 18px 34px rgba(0,0,0,0.72))",
                    }}
                  />
                </div>

                {/* Clear Non-Overlapping Heading + Bus Telemetry Pills */}
                <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                  <div
                    data-testid="ps5-orbital-scan-heading"
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 22,
                      fontWeight: 700,
                      color: "#FFFFFF",
                    }}
                  >
                    {stage === "scanning"
                      ? `Searching for ${activeModel.name}...`
                      : stage === "found"
                        ? "Detected Hardware Ready"
                        : `No Live ${activeModel.name} Detected`}
                  </div>
                  <div style={{ fontSize: 12.5, color: "rgba(195, 212, 238, 0.74)", maxWidth: 420 }}>
                    {stage === "scanning"
                      ? "Probing KeyLinker BLE, X10 KRLY BLE GATT, 2.4 GHz wireless dongles, and Direct USB links"
                      : stage === "found"
                        ? !activeModel.native_supported
                          ? `Select a detected controller on the right. Full PC Mode will enable automatically for ${activeModel.name}.`
                          : `Select a detected controller on the right to bind Player ${slotIndex}`
                        : !activeModel.native_supported
                          ? `Connect via USB, 2.4 GHz dongle, or Bluetooth, or assign ${activeModel.name} offline (PC Mode activates automatically).`
                          : "Connect via USB, 2.4 GHz dongle, or Bluetooth, or assign offline to build profiles."}
                  </div>

                  {/* Multi-Bus Active Probe Status Line (Clean PS5 indicators, zero pill outlines) */}
                  <div style={{ display: "flex", gap: 16, marginTop: 6, flexWrap: "wrap", justifyContent: "center" }}>
                    {[
                      { label: "Bluetooth LE GATT", color: "#38BDF8" },
                      { label: "2.4 GHz Receiver", color: "#34D399" },
                      { label: "USB Direct Link", color: "#E2E8F0" },
                    ].map((bus) => (
                      <span
                        key={bus.label}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 11.5,
                          fontWeight: 500,
                          color: "rgba(226, 236, 250, 0.84)",
                        }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: bus.color, boxShadow: `0 0 8px ${bus.color}` }} />
                        {bus.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Live Inventory Glass Card */}
              <div
                style={{
                  padding: "26px 28px",
                  borderRadius: 26,
                  background: "rgba(12, 18, 32, 0.90)",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                  minHeight: 330,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "#93C5FD", textTransform: "uppercase" }}>
                    LIVE HARDWARE INVENTORY
                  </span>
                  <span style={{ fontSize: 11.5, color: "rgba(255,255,255,0.6)" }}>
                    {stage === "scanning" ? "Probing..." : `${detected.length} detected`}
                  </span>
                </div>

                {stage === "scanning" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
                    {[0, 1, 2].map((sk) => (
                      <div
                        key={sk}
                        style={{
                          height: 56,
                          borderRadius: 14,
                          background: "rgba(255, 255, 255, 0.05)",
                          border: "1px solid rgba(255, 255, 255, 0.08)",
                          padding: "12px 14px",
                          display: "flex",
                          alignItems: "center",
                        }}
                      >
                        <div
                          style={{
                            width: `${52 + sk * 14}%`,
                            height: 10,
                            borderRadius: 999,
                            background: "rgba(147, 197, 253, 0.22)",
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {stage === "found" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {detected.map((d, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => assignWithSelectedFinish(d.connection, true)}
                        style={{
                          padding: "13px 16px",
                          borderRadius: 16,
                          border: `1px solid ${d.matched ? "rgba(52, 211, 153, 0.55)" : "rgba(255,255,255,0.14)"}`,
                          background: d.matched
                            ? "rgba(16, 185, 129, 0.14)"
                            : "rgba(255, 255, 255, 0.06)",
                          color: "#FFFFFF",
                          textAlign: "left",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700 }}>{d.name}</div>
                          <div style={{ fontSize: 11.5, color: "rgba(205,220,242,0.72)", marginTop: 2 }}>
                            {d.detail}
                          </div>
                        </div>
                        <span className="ps5-chip-active" style={{ height: 28, fontSize: 11 }}>
                          Pair -&gt;
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {stage === "none" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
                    <div
                      style={{
                        padding: "14px 16px",
                        borderRadius: 14,
                        background: "rgba(255, 255, 255, 0.05)",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)",
                        fontSize: 12.5,
                        color: "rgba(232, 240, 252, 0.88)",
                        lineHeight: 1.55,
                      }}
                    >
                      No live USB, 2.4 GHz, or Bluetooth controller responded right now. You can open Bluetooth Pairing settings, scan again, or assign <strong>{activeModel.name}</strong> offline to build setups immediately.
                    </div>
                    {btHint && (
                      <div style={{ fontSize: 12, color: "#93C5FD" }}>{btHint}</div>
                    )}
                  </div>
                )}

                <div style={{ marginTop: "auto", display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => void startOrbitalScan()}
                    className="ps5-frosted-pill"
                    style={{ height: 38, padding: "0 16px", fontSize: 12.5 }}
                  >
                    Scan Again
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playCue("enter");
                      setBtHint("Opening Bluetooth pairing settings...");
                      void backend.openExternalUrl("ms-settings:bluetooth").catch(() => {});
                    }}
                    className="ps5-frosted-pill"
                    style={{ height: 38, padding: "0 16px", fontSize: 12.5 }}
                  >
                    Bluetooth Pairing
                  </button>
                  <button
                    type="button"
                    data-testid="ps5-scan-confirm-assign"
                    onClick={() => assignWithSelectedFinish(preferredConn, true)}
                    className="ps5-frosted-pill-primary"
                    style={{ height: 38, padding: "0 18px", fontSize: 12.5, marginLeft: "auto" }}
                  >
                    Assign &amp; Open Studio
                  </button>
                </div>
              </div>
            </motion.div>
          )}

        {/* Bottom Full-Width Glossy Spatial Hardware Tile Dock */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <div
            style={{
              width: "100%",
              display: "grid",
              gridTemplateColumns: `repeat(${models.length}, minmax(0, 1fr))`,
              gap: 14,
              padding: "6px 4px",
            }}
          >
            {models.map((m, idx) => {
              const focused = idx === selectedIdx;
              const sub = m.has_screen
                ? `${m.macro_slots.length} paddles · LCD`
                : `${m.macro_slots.length} paddles · ${m.motor_count}M`;
              return (
                <motion.button
                  key={m.id}
                  type="button"
                  data-testid={`picker-model-${m.id}`}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    playCue("nav");
                    setSelectedIdx(idx);
                    if (stage !== "browse") setStage("browse");
                  }}
                  style={{
                    height: 146,
                    padding: "6px 8px 8px",
                    borderRadius: 18,
                    background: focused
                      ? selectedBrand === "gamesir"
                        ? "linear-gradient(155deg, rgba(255, 255, 255, 0.17) 0%, rgba(220, 38, 38, 0.20) 58%, rgba(16, 12, 18, 0.72) 100%)"
                        : "linear-gradient(155deg, rgba(255, 255, 255, 0.17) 0%, rgba(245, 158, 11, 0.20) 58%, rgba(18, 16, 12, 0.72) 100%)"
                      : "linear-gradient(155deg, rgba(255, 255, 255, 0.06) 0%, rgba(10, 14, 24, 0.56) 100%)",
                    border: focused
                      ? "1.5px solid rgba(255, 255, 255, 0.94)"
                      : "1px solid rgba(255, 255, 255, 0.10)",
                    boxShadow: focused
                      ? selectedBrand === "gamesir"
                        ? "0 0 30px rgba(220, 38, 38, 0.30), 0 14px 32px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.34)"
                        : "0 0 30px rgba(245, 158, 11, 0.28), 0 14px 32px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.34)"
                      : "inset 0 1px 0 rgba(255, 255, 255, 0.08)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "space-between",
                    transform: focused ? "translateY(-3px)" : "none",
                    transition: "background 160ms ease, transform 160ms ease, box-shadow 160ms ease",
                  }}
                >
                  <img
                    src={m.image_path}
                    alt={m.name}
                    style={{
                      height: 96,
                      maxWidth: "96%",
                      objectFit: "contain",
                      filter: focused ? "drop-shadow(0 8px 16px rgba(0,0,0,0.65))" : "opacity(0.88)",
                    }}
                  />
                  <div style={{ textAlign: "center", lineHeight: 1.2 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: focused ? 700 : 500,
                        color: focused ? "#FFFFFF" : "rgba(226,236,252,0.78)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {m.name.replace(/^(EasySMX|GameSir)\s+/i, "")}
                    </div>
                    <div style={{ fontSize: 10, color: focused ? "#BFDBFE" : "rgba(182, 204, 238, 0.52)", marginTop: 2 }}>
                      {sub}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
          <div style={{ fontSize: 11, color: "rgba(186, 206, 238, 0.55)", letterSpacing: "0.02em" }}>
            Use Left / Right arrows to browse {selectedBrand === "gamesir" ? "GameSir" : "EasySMX"} hardware · Press Enter to Pair &amp; Scan
          </div>
        </div>
          </>
        )}
      </div>
    </motion.div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
