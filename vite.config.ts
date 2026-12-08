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
