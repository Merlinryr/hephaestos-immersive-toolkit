import { mount } from "@hephaestos/kit/shell";
import graph from "./scene.json";
import { Studio } from "./scene.ts";

mount(document.getElementById("app")!, (ctx) => Studio.create(ctx, graph), {
  onStatus: (status, error) => {
    document.body.dataset.status = status;
    if (error) console.error(error);
  },
});
