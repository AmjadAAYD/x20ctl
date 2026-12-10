import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/console.css";
import { initGpuTier } from "./lib/gpuTier";
import { App } from "./App";
import { GameHudOverlayWindow } from "./components/GameHudOverlayWindow";

initGpuTier();

const isOverlayWindow =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("window") === "overlay";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isOverlayWindow ? <GameHudOverlayWindow /> : <App />}
  </StrictMode>
);
