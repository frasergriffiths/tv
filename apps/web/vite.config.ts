import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const bridge = Bun.env.TV_BRIDGE_URL ?? "http://127.0.0.1:8787";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5180,
    proxy: {
      "/api": { target: bridge, changeOrigin: true },
      "/ws": { target: bridge.replace(/^http/, "ws"), ws: true },
    },
  },
});
