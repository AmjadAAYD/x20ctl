import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { playCue } from "../audio";
import { useEscapeLayer } from "../lib/escapeStack";

export interface ContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

interface ConsoleContextMenuProps {
  variant: "v027" | "ps5";
  items: ContextMenuItem[];
}

/**
 * Replaces the native WebView2 browser context menu (Back / Refresh / Save as / Print)
 * with an OS-native frosted-glass command menu and blocks browser-only shortcuts.
 */
export function ConsoleContextMenu({ variant, items }: ConsoleContextMenuProps) {
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);

  useEscapeLayer(menuPos !== null, () => setMenuPos(null));

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      // Allow component-specific context menus (e.g. Dashboard game tiles) to handle right-click exclusively
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-custom-context-menu='true']")) {
        e.preventDefault();
        setMenuPos(null);
        return;
      }
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        e.preventDefault();
      } else {
        e.preventDefault();
      }
      playCue("nav");
      const menuW = 248;
      const menuH = Math.min(420, items.length * 38 + 26);
      const x = Math.min(Math.max(12, e.clientX), Math.max(12, window.innerWidth - menuW - 12));
      const y = Math.min(Math.max(12, e.clientY), Math.max(12, window.innerHeight - menuH - 12));
      setMenuPos({ x, y });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Block browser-only shortcuts (Print, Save page, Hard reload, View Source)
      if (
        e.key === "F5" ||
        ((e.ctrlKey || e.metaKey) && ["p", "s", "r", "u"].includes(e.key.toLowerCase()))
      ) {
        e.preventDefault();
      }
    };

    const closeMenu = () => setMenuPos(null);

    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", closeMenu);
    return () => {
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", closeMenu);
    };
  }, [items.length]);

  const portal = (
    <AnimatePresence>
      {menuPos && (
        <>
          <div
            onClick={() => setMenuPos(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenuPos(null);
            }}
            style={{ position: "fixed", inset: 0, zIndex: 195 }}
          />
          <motion.div
            data-testid="os-context-menu"
            role="menu"
            aria-label="System quick menu"
            initial={{ opacity: 0, scale: 0.94, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -2 }}
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
            style={{
              position: "fixed",
              left: menuPos.x,
              top: menuPos.y,
              width: 248,
              zIndex: 200,
              padding: "8px 6px",
              borderRadius: variant === "ps5" ? 18 : 14,
              background:
                variant === "ps5"
                  ? "rgba(13, 18, 30, 0.92)"
                  : "linear-gradient(180deg, rgba(16, 28, 56, 0.96) 0%, rgba(8, 15, 34, 0.98) 100%)",
              backdropFilter: "blur(26px) saturate(150%)",
              border:
                variant === "ps5"
                  ? "1px solid rgba(255, 255, 255, 0.16)"
                  : "1px solid rgba(140, 178, 240, 0.28)",
              boxShadow: "0 22px 60px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255,255,255,0.04)",
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <div
              style={{
                padding: "4px 12px 6px",
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.1em",
                color: variant === "ps5" ? "rgba(255,255,255,0.45)" : "#8FB4E8",
                textTransform: "uppercase",
              }}
            >
              {variant === "ps5" ? "Horizon Quick Actions" : "Apex System Menu"}
            </div>
            {items.map((item) => (
              <div key={item.id}>
                {item.dividerBefore && (
                  <div
                    style={{
                      height: 1,
                      margin: "4px 10px",
                      background: "rgba(255, 255, 255, 0.10)",
                    }}
                  />
                )}
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`ctx-item-${item.id}`}
                  onClick={() => {
                    playCue("button");
                    setMenuPos(null);
                    item.onSelect();
                  }}
                  style={{
                    width: "100%",
                    height: 34,
                    padding: "0 12px",
                    borderRadius: variant === "ps5" ? 11 : 8,
                    border: "none",
                    background: "transparent",
                    color: item.danger ? "#FDA4AF" : "#F1F5FC",
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    textAlign: "left",
                    transition: "background-color 120ms ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor =
                      variant === "ps5"
                        ? "rgba(255, 255, 255, 0.12)"
                        : "rgba(61, 139, 255, 0.24)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "transparent";
                  }}
                >
                  <span>{item.label}</span>
                  {item.shortcut && (
                    <span
                      style={{
                        fontSize: 10.5,
                        color: "rgba(255,255,255,0.46)",
                        fontWeight: 600,
                      }}
                    >
                      {item.shortcut}
                    </span>
                  )}
                </button>
              </div>
            ))}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );

  return typeof document !== "undefined" ? createPortal(portal, document.body) : portal;
}
