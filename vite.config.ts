import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const workshopProxy = {
  "/cf-workshop": {
    target: "https://x20ctl-workshop.aaydamjad.workers.dev",
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/cf-workshop/, ""),
  },
};

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  build: {
    target: "es2022",
    cssCodeSplit: true,
    minify: "esbuild",
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        overlay: resolve(__dirname, "overlay.html"),
      },
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom"],
          "motion-vendor": ["framer-motion"],
          "three-vendor": ["three"],
        },
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    proxy: workshopProxy,
  },
  preview: {
    proxy: workshopProxy,
  },
});
