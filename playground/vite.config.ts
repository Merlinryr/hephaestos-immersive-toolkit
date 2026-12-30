import { defineConfig } from "vite";

const pages = ["ground-fog", "silpom", "veil", "particle-field", "studio", "scroll", "styles"];

export default defineConfig({
  build: { target: "es2022", rollupOptions: { input: ["index.html", ...pages.map((p) => `experiments/${p}/index.html`)] } },
});
