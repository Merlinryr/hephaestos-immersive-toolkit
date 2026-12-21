import { mount } from "@hephaestos/kit/shell";
import graph from "./scene.json";
import { Studio } from "./scene.ts";

const app = document.getElementById("app")!;
app.addEventListener("hephaestos:status", (e) => {
  const { status, tier } = (e as CustomEvent).detail;
  document.body.dataset.status = status;
  document.body.dataset.tier = tier;
});
mount(app, (ctx) => Studio.create(ctx, graph), {
  onError: (error) => console.error(error),
  debug: () => import("@hephaestos/kit/debug"),
});
