import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import wasm from "vite-plugin-wasm";

export default defineConfig({
  plugins: [wasm(), react()],
  optimizeDeps: {
    include: ["channel-ts", "typed-duration"],
    exclude: ["@eclipse-zenoh/zenoh-ts", "@rerun-io/web-viewer"],
    esbuildOptions: {
      target: "es2022",
    },
  },
  build: {
    target: "es2022",
  },
  server: {
    fs: {
      allow: [".."],
    },
  },
});
