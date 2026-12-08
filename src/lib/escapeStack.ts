import { useEffect, useRef } from "react";

type EscapeEntry = {
  id: number;
  handler: () => boolean | void;
};

let nextId = 1;
const stack: EscapeEntry[] = [];

export function pushEscapeLayer(handler: () => boolean | void): () => void {
  const id = nextId++;
  stack.push({ id, handler });
  return () => {
    const idx = stack.findIndex((entry) => entry.id === id);
    if (idx !== -1) stack.splice(idx, 1);
  };
}

/**
 * Runs the topmost registered Escape handler (modal, popover, drawer, inline editor).
 * Returns true if a layer consumed the Escape event so callers do not leave the current view.
 */
export function dispatchEscapeLayer(): boolean {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const res = stack[i].handler();
    if (res !== false) {
      return true;
    }
  }
  return false;
}

export function useEscapeLayer(active: boolean, onClose: () => void): void {
  const cbRef = useRef(onClose);
  cbRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    return pushEscapeLayer(() => {
      cbRef.current();
      return true;
    });
  }, [active]);
}
