import { parseBinMesh } from "@hephaestos/kit/assets/mesh";
import type { WebGL2Context } from "@hephaestos/kit/shell";
import { clampDelta, pixelRatio } from "@hephaestos/kit/utils";
import json from "./scene.json";
import { NAMES, values, type Drive } from "./uniforms.ts";

const head = `#version 300 es
precision highp float;
uniform float ${NAMES.join(", ")};`;

// Tier B: the same shape and colours as shaders/bar.wgsl, with plain lights and no post effects
const vs = `${head}
layout(location = 0) in vec4 q;
layout(location = 1) in vec4 qn;
layout(location = 2) in vec2 quv;
out vec3 n;
out vec2 uv;
vec3 turn(vec3 p) {
  vec3 y = vec3(cyaw * p.x + syaw * p.z, p.y, cyaw * p.z - syaw * p.x);
  return vec3(y.x, cpitch * y.y - spitch * y.z, spitch * y.y + cpitch * y.z);
}
void main() {
  vec3 p = mix(vec3(minx, miny, minz), vec3(maxx, maxy, maxz), q.xyz);
  float k = clamp((p.x + 0.8) / 1.6, 0.0, 1.0);
  float a = twist * k * k * (3.0 - 2.0 * k), rate = twist * 6.0 * k * (1.0 - k) / 1.6;
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 ab = r * p.yz, nab = r * qn.yz;
  float kappa = max(bend * 3.14159265, 1e-3), th = kappa * p.x, h = sin(th * 0.5);
  vec3 T = vec3(cos(th), sin(th), 0.0), N = vec3(-sin(th), cos(th), 0.0);
  float middle = (1.0 - sin(kappa) / kappa) / kappa * smoothstep(0.0, 0.1, bend);
  vec3 pos = turn(vec3(sin(th) / kappa, 2.0 * h * h / kappa - middle, 0.0) + N * ab.x + vec3(0.0, 0.0, ab.y));
  n = turn(T * (qn.x - rate * (ab.x * nab.y - ab.y * nab.x)) / (1.0 - kappa * ab.x) + N * nab.x + vec3(0.0, 0.0, nab.y));
  uv = quv;
  float w = 1.0 - pos.z * size / 3.0;
  gl_Position = vec4(pos.x * size / aspect + cx * w, pos.y * size + cy * w, w - 0.8, w);
}`;
const fs = `${head}
in vec3 n;
in vec2 uv;
out vec4 color;
void main() {
  vec3 m = normalize(n), r = reflect(vec3(0.0, 0.0, -1.0), m);
  float key = pow(max(dot(r, normalize(vec3(-0.6, 0.7, 0.6))), 0.0), 9.0), rim = pow(max(dot(r, normalize(vec3(0.9, 0.3, -0.4))), 0.0), 14.0);
  float env = 0.12 + 0.3 * smoothstep(-0.6, 1.0, r.y) + 1.6 * key + 0.8 * rim;
  vec3 wave = vec3(610.0, 550.0, 465.0);
  float end = abs(uv.x * 2.0 - 1.0);
  vec3 tint = 0.5 + 0.5 * cos(30.159289 * film * (1.0 - 0.18 * end * end) / wave);
  vec3 c = env * mix(vec3(0.26), vec3(0.62), polish) * tint * mix(1.0, 0.05, night);
  float kelvin = 293.0 + celsius * (1.0 - 0.55 * pow(end, 4.0) * smoothstep(0.0, 0.9, 1.0 - bend * 0.7));
  vec3 x = -14387769.0 / wave * (1.0 / kelvin - 1.0 / 1500.0);
  c += vec3(1.0, 0.52, 0.09) * exp(x.r * 0.42 + (x - x.r) * 2.5) * emission * (0.35 + 0.65 * m.z * m.z);
  color = vec4(pow(1.0 - exp(-c * 1.4), vec3(1.0 / 2.2)), 1.0);
}`;

export function forgeGL({ gl, canvas, signal, own }: WebGL2Context, bin: ArrayBuffer, drive: Drive) {
  const mesh = parseBinMesh(bin);
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
  gl.useProgram(program);
  const at = Object.fromEntries(NAMES.map((n) => [n, gl.getUniformLocation(program, n)]));
  for (const [target, data] of [[gl.ARRAY_BUFFER, mesh.vertexBytes], [gl.ELEMENT_ARRAY_BUFFER, mesh.indexBytes]] as const) {
    gl.bindBuffer(target, gl.createBuffer());
    gl.bufferData(target, data, gl.STATIC_DRAW);
  }
  gl.vertexAttribPointer(0, 4, gl.UNSIGNED_SHORT, true, 16, 0);
  gl.vertexAttribPointer(1, 4, gl.BYTE, true, 16, 8);
  gl.vertexAttribPointer(2, 2, gl.UNSIGNED_SHORT, true, 16, 12);
  for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
  gl.enable(gl.DEPTH_TEST);

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    const r = pixelRatio(w, h, devicePixelRatio, 0.95e6);
    canvas.width = Math.max(1, Math.round(w * r));
    canvas.height = Math.max(1, Math.round(h * r));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  own(() => ro.disconnect());
  resize();

  let last = performance.now();
  let time = 0;
  const tick = (now: number) => {
    if (signal.aborted) return;
    requestAnimationFrame(tick);
    const dt = clampDelta((now - last) / 1000, 0.1);
    last = now;
    const v = values(drive(dt, (time += dt)), canvas.width / canvas.height, mesh, json.settings);
    for (const n of NAMES) gl.uniform1f(at[n], v[n]);
    const shade = (day: number, dark: number) => day + (dark - day) * v.night;
    gl.clearColor(shade(0.824, 0.016), shade(0.839, 0.02), shade(0.847, 0.024), 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
  };
  requestAnimationFrame(tick);
}
