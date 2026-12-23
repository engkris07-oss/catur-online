import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "https://catur-online.engkris07.workers.dev",
        changeOrigin: true,
        secure: true,
        ws: true
      }
    }
  }
});
