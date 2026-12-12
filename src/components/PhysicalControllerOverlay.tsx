import { useState } from "react";
import controlShapesData from "../data/control-shapes.json";
import type { ControllerModelId } from "../bridge";

interface ShapeEntry {
  bounds: number[];
  path: string;
}

interface ModelShapes {
  front?: Record<string, ShapeEntry>;
  back?: Record<string, ShapeEntry>;
  macros?: Record<string, ShapeEntry>;
}

const ALL_SHAPES = controlShapesData as unknown as {
  sourceSize: [number, number];
  models: Record<string, ModelShapes>;
};

interface ButtonColorSpec {
  hex: string;
  rgb: string;
  neutralChassis?: boolean;
}

/**
 * Unique per-button signature colors + controller-matching neutral graphite/silver for D-pad/system keys
 * so the real controller photograph never gets drowned in a uniform blue tint.
 */
function getButtonColorSpec(regionKey: string): ButtonColorSpec {
  const k = regionKey.trim().toUpperCase();
  switch (k) {
    case "A":
      return { hex: "#22C55E", rgb: "34, 197, 94" };
    case "B":
      return { hex: "#EF4444", rgb: "239, 68, 68" };
    case "X":
      return { hex: "#38BDF8", rgb: "56, 189, 248" };
    case "Y":
      return { hex: "#FACC15", rgb: "250, 204, 21" };
    case "LB":
    case "L1":
      return { hex: "#06B6D4", rgb: "6, 182, 212" };
    case "RB":
    case "R1":
      return { hex: "#818CF8", rgb: "129, 140, 248" };
    case "LT":
    case "L2":
      return { hex: "#A855F7", rgb: "168, 85, 247" };
    case "RT":
    case "R2":
      return { hex: "#F43F5E", rgb: "244, 63, 94" };
    case "L3":
    case "LS":
      return { hex: "#14B8A6", rgb: "20, 184, 166" };
    case "R3":
    case "RS":
      return { hex: "#FB923C", rgb: "251, 146, 60" };
    case "M1":
      return { hex: "#38BDF8", rgb: "56, 189, 248" };
    case "M2":
      return { hex: "#A855F7", rgb: "168, 85, 247" };
    case "M3":
      return { hex: "#34D399", rgb: "52, 211, 153" };
    case "M4":
      return { hex: "#F59E0B", rgb: "245, 158, 11" };
    case "M5":
      return { hex: "#F472B6", rgb: "244, 114, 182" };
    case "M6":
      return { hex: "#FB7185", rgb: "251, 113, 133" };
    case "L4":
      return { hex: "#38BDF8", rgb: "56, 189, 248" };
    case "R4":
      return { hex: "#A855F7", rgb: "168, 85, 247" };
    case "L5":
      return { hex: "#34D399", rgb: "52, 211, 153" };
    case "R5":
      return { hex: "#F59E0B", rgb: "245, 158, 11" };
    case "C1":
      return { hex: "#FB923C", rgb: "251, 146, 60" };
    case "C2":
      return { hex: "#F43F5E", rgb: "244, 63, 94" };
    case "C3":
      return { hex: "#38BDF8", rgb: "56, 189, 248" };
    case "C4":
      return { hex: "#A855F7", rgb: "168, 85, 247" };
    case "T1":
      return { hex: "#22C55E", rgb: "34, 197, 94" };
    case "T2":
      return { hex: "#FACC15", rgb: "250, 204, 21" };
    case "T3":
      return { hex: "#F472B6", rgb: "244, 114, 182" };
    case "UP":
    case "DPAD_UP":
    case "D-PAD UP":
      return { hex: "#E2E8F0", rgb: "226, 232, 240", neutralChassis: true };
    case "DOWN":
    case "DPAD_DOWN":
    case "D-PAD DOWN":
      return { hex: "#CBD5E1", rgb: "203, 213, 225", neutralChassis: true };
    case "LEFT":
    case "DPAD_LEFT":
    case "D-PAD LEFT":
      return { hex: "#94A3B8", rgb: "148, 163, 184", neutralChassis: true };
    case "RIGHT":
    case "DPAD_RIGHT":
    case "D-PAD RIGHT":
      return { hex: "#F1F5F9", rgb: "241, 245, 249", neutralChassis: true };
    case "VIEW":
    case "BACK":
    case "SELECT":
      return { hex: "#94A3B8", rgb: "148, 163, 184", neutralChassis: true };
    case "MENU":
    case "START":
      return { hex: "#CBD5E1", rgb: "203, 213, 225", neutralChassis: true };
    default:
      return { hex: "#CBD5E1", rgb: "203, 213, 225", neutralChassis: true };
  }
}

export function getModelShapeKey(modelId: ControllerModelId): string {
  switch (modelId) {
    case "x20_pro":
      return "x20_pro";
    case "x20":
      return "x20";
    case "dune":
      return "dune";
    case "d10":
      return "d10";
    case "x10":
      return "x10";
    case "x15":
      return "x15";
    case "x05_pro":
      return "x05_pro";
    case "gamesir_g7_pro_8k":
      return "gamesir_g7_pro_8k";
    case "gamesir_g7_pro":
      return "gamesir_g7_pro";
    case "gamesir_cyclone_2":
      return "gamesir_cyclone_2";
    case "gamesir_tarantula_pro_8k":
      return "gamesir_tarantula_pro_8k";
    case "gamesir_g7_se":
      return "gamesir_g7_se";
    case "generic_xinput":
      return "generic_xinput";
    default:
      return "x20";
  }
}

interface PhysicalControllerOverlayProps {
  modelId: ControllerModelId;
  imageSrc: string;
  view: "front" | "rear";
  /** Which region layer to make interactive: front buttons, rear triggers/bumpers, or rear macro paddles */
  mode: "buttons" | "macros";
  allowedKeys?: string[];
  selectedKey: string | null;
  modifiedKeys?: Set<string>;
  onSelectKey: (key: string) => void;
  maxHeight?: number;
}

/**
 * Renders the real controller photograph overlaid with exact 1536x1024 SVG physical button
 * and paddle geometry from Voltgeist V0.027 control-shapes.json (including X20 Pro M1-M6).
 */
export function PhysicalControllerOverlay({
  modelId,
  imageSrc,
  view,
  mode,
  allowedKeys,
  selectedKey,
  modifiedKeys,
  onSelectKey,
  maxHeight = 290,
}: PhysicalControllerOverlayProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const key = getModelShapeKey(modelId);
  const modelShapes = ALL_SHAPES.models[key] ?? ALL_SHAPES.models.x20;
  const [srcW, srcH] = ALL_SHAPES.sourceSize ?? [1536, 1024];

  const entries: [string, ShapeEntry][] = [];
  if (mode === "macros") {
    const macros = modelShapes?.macros ?? {};
    for (const [slotName, shape] of Object.entries(macros)) {
      if (!allowedKeys || allowedKeys.includes(slotName)) {
        entries.push([slotName, shape]);
      }
    }
  } else if (view === "front") {
    for (const [k, shape] of Object.entries(modelShapes?.front ?? {})) {
      entries.push([k, shape]);
    }
  } else {
    for (const [k, shape] of Object.entries(modelShapes?.back ?? {})) {
      entries.push([k, shape]);
    }
    for (const [k, shape] of Object.entries(modelShapes?.macros ?? {})) {
      if (!allowedKeys || allowedKeys.includes(k)) {
        entries.push([k, shape]);
      }
    }
  }

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        maxWidth: Math.round(maxHeight * 1.5),
        aspectRatio: "3 / 2",
        margin: "0 auto",
        userSelect: "none",
      }}
    >
      <img
        src={imageSrc}
        alt={`${modelId} ${view}`}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block",
          pointerEvents: "none",
        }}
      />

      <svg
        viewBox={`0 0 ${srcW} ${srcH}`}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          overflow: "visible",
        }}
      >
        <defs>
          <filter id="x20-paddle-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="12" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {entries.map(([regionKey, shape]) => {
          const isSelected = selectedKey === regionKey;
          const isHovered = hoveredKey === regionKey;
          const isModified = Boolean(modifiedKeys?.has(regionKey));
          const color = getButtonColorSpec(regionKey);
          const [bx, by, bw, bh] = shape.bounds;
          const cx = bx + bw / 2;
          const cy = by + bh / 2;

          // Controller-matching translucent idle state with unique per-button color accents;
          // illuminates vividly in that control's own color when selected, hovered, or remapped.
          const fill = isSelected
            ? `rgba(${color.rgb}, ${color.neutralChassis ? "0.34" : "0.46"})`
            : isModified
              ? `rgba(${color.rgb}, 0.30)`
              : isHovered
                ? `rgba(${color.rgb}, 0.24)`
                : color.neutralChassis
                  ? "rgba(255, 255, 255, 0.04)"
                  : `rgba(${color.rgb}, 0.11)`;

          const stroke = isSelected
            ? "#FFFFFF"
            : isModified
              ? color.hex
              : isHovered
                ? color.hex
                : color.neutralChassis
                  ? "rgba(226, 232, 240, 0.42)"
                  : `rgba(${color.rgb}, 0.72)`;

          return (
            <g
              key={regionKey}
              data-testid={`physical-hotspot-${regionKey}`}
              data-button-color={color.hex}
              onClick={() => onSelectKey(regionKey)}
              onMouseEnter={() => setHoveredKey(regionKey)}
              onMouseLeave={() => setHoveredKey((cur) => (cur === regionKey ? null : cur))}
              style={{ cursor: "pointer" }}
            >
              <title>{regionKey}</title>
              <path
                d={shape.path}
                fill={fill}
                stroke={stroke}
                strokeWidth={isSelected ? 7 : isHovered || isModified ? 5 : 3.2}
                filter={isSelected ? "url(#x20-paddle-glow)" : undefined}
                style={{ transition: "fill 140ms ease, stroke 140ms ease" }}
              />
              {mode === "macros" && (
                <text
                  x={cx}
                  y={cy + 12}
                  textAnchor="middle"
                  fill={isSelected ? "#FFFFFF" : color.hex}
                  fontSize={36}
                  fontWeight={800}
                  fontFamily="Segoe UI, sans-serif"
                  style={{
                    pointerEvents: "none",
                    paintOrder: "stroke",
                    stroke: "rgba(4, 8, 20, 0.92)",
                    strokeWidth: 7,
                  }}
                >
                  {regionKey}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
