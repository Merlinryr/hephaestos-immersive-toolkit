import { defineConfig } from "vite";

export default defineConfig({
  build: { target: "es2022", rollupOptions: { input: ["index.html", "studio.html", "scroll.html", "handover.html", "lifetime.html", "production.html", "assets.html", "passes.html"] } },
});
