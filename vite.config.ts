import { defineConfig } from "vite";
import { modelHashes } from "./modelHashes.js";

export default defineConfig({
  // GitHub Pages serves the site at https://duong0011.github.io/Portlifio/
  base: "./",
  define: { __MODEL_HASH__: JSON.stringify(modelHashes()) },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        main: new URL("index.html", import.meta.url).pathname,
        profile: new URL("profile.html", import.meta.url).pathname,
      },
    },
  },
  optimizeDeps: {
    // babylon-unity-particles is TypeScript source with import.meta.url assets; keep one copy of @babylonjs/core so
    // both share a ShaderStore (see the package README).
    exclude: ["babylon-unity-particles", "@babylonjs/core"],
  },
});
