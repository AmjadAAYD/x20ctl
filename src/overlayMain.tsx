import "./lib/storageMigration";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/console.css";
import { GameHudOverlayWindow } from "./components/GameHudOverlayWindow";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <GameHudOverlayWindow />
  </StrictMode>
);
