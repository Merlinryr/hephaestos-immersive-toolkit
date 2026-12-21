import { defineConfig } from "vite";

const pages = ["studio", "scroll", "passes", "production", "assets", "handover", "lifetime"];

export default defineConfig({
  build: { target: "es2022", rollupOptions: { input: ["index.html", ...pages.map((p) => `experiments/${p}/index.html`)] } },
});
