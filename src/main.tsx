import "./lib/storageMigration";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/console.css";
import { initGpuTier } from "./lib/gpuTier";
import { App } from "./App";

initGpuTier();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
