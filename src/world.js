// The 3D world: one river, one boat, a flying carpet with food, and a camera that travels between them.
import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const { PI, sin, cos, abs, min, max, sqrt, exp, atan } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
let seed = 7;
const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

// ---------- The river ----------
const HALF = 4.2, GAP = 16, STOPS = 7;
const bend = (z) => 2.6 * sin(z * 0.11) + 1.2 * sin(z * 0.047 + 1);
const slope = (z) => 0.286 * cos(z * 0.11) + 0.0564 * cos(z * 0.047 + 1);
const stopZ = (i) => -(i + 1) * GAP;
const side = (i) => (i % 2 ? -1 : 1);
const stopAt = (i) => V(bend(stopZ(i)) + side(i) * (HALF + 1.7), 0.42, stopZ(i));
const bump = (x, z) => sin(x * 0.31 + z * 0.17) * cos(z * 0.23 - x * 0.11);
function ground(x, z) {
  const s = abs(x - bend(z)) - HALF;
  if (s < 0) return max(-1.5, s * 0.7);
  const bank = 0.42 * (1 - exp(-s * 1.6)), dune = max(0, s - 8);
  return bank + (1 - exp(-dune * 0.05)) * (5.5 + 3.4 * bump(x * 0.6, z * 0.6)) + max(0, s - 2) * 0.012 * bump(x * 3, z * 3);
}

const MOODS = {
  morning: { top: "#3fa9d0", mid: "#a5dfe0", low: "#ffd9a0", sun: "#fff3c4", dir: [-0.42, 0.3, -0.86], light: "#ffd9a0", power: 2.5, hemi: ["#d5f3f8", "#d39a6a", 1.5], deep: "#0b6b7c", shallow: "#58cbbd", glow: 0.12, night: 0, env: 0.7 },
  noon: { top: "#1487c9", mid: "#6fcdeb", low: "#dcf6ee", sun: "#fffbe0", dir: [0.35, 0.8, -0.5], light: "#fff2d0", power: 2.9, hemi: ["#d8f4ff", "#d9ab74", 1.6], deep: "#08708c", shallow: "#4fd6cf", glow: 0.05, night: 0, env: 0.8 },
  sunset: { top: "#3b2a78", mid: "#cf5b7c", low: "#ffb35e", sun: "#ffe9a8", dir: [-0.3, 0.13, -0.94], light: "#ff9d5c", power: 2.7, hemi: ["#cf9ad0", "#8a4650", 1.5], deep: "#43235e", shallow: "#d46a76", glow: 0.75, night: 0.15, env: 0.6 },
  night: { top: "#090826", mid: "#2a2364", low: "#8c3f72", sun: "#fff6d8", dir: [0.3, 0.42, -0.86], light: "#aab6ff", power: 1.35, hemi: ["#7a78cf", "#35214f", 1.35], deep: "#0b0c33", shallow: "#3f3f8c", glow: 1, night: 1, env: 0.4 },
};

// ---------- Small modelling kit: every model is one merged mesh with colours in its points ----------
const q = new T.Quaternion(), eul = new T.Euler(), m4 = new T.Matrix4();
function paint(g, color) {
  const n = g.attributes.position.count, data = new Float32Array(n * 3), c = new T.Color(color);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  g.setAttribute("color", new T.BufferAttribute(data, 3));
  return g;
}
function part(g, color, p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute("uv");
  const k = Array.isArray(s) ? s : [s, s, s];
  g.applyMatrix4(m4.compose(V(...p), q.setFromEuler(eul.set(...r)), V(...k)));
  return g.attributes.color ? g : paint(g, color);
}
const ball = (r, w = 16, h = 12) => new T.SphereGeometry(r, w, h);
const rod = (a, b, h, n = 12) => new T.CylinderGeometry(a, b, h, n);
const box = (x, y, z) => new T.BoxGeometry(x, y, z);
const ring = (r, t, n = 40, arc = PI * 2) => new T.TorusGeometry(r, t, 8, n, arc);
const lathe = (points, n = 28) => new T.LatheGeometry(points.map(([x, y]) => new T.Vector2(x, y)), n);
const dome = (r) => new T.SphereGeometry(r, 18, 8, 0, PI * 2, 0, PI / 2);
const soft = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
const facet = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide });
const fine = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: T.DoubleSide });
const metal = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.85, side: T.DoubleSide });
function mesh(parts, material, shadow = true) {
  const m = new T.Mesh(mergeGeometries(parts), material);
  m.castShadow = m.receiveShadow = shadow;
  return m;
}

function glowTexture() {
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = c.height = 64;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.18, "rgba(255,240,200,.75)"); g.addColorStop(0.5, "rgba(255,190,90,.2)"); g.addColorStop(1, "rgba(255,160,60,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

/** Tentmaker applique (khayameya), drawn for the flying carpet. */
function carpetTexture() {
  const c = document.createElement("canvas"), x = c.getContext("2d"), W = 640, H = 832;
  c.width = W; c.height = H;
  const fill = (color, draw) => { x.fillStyle = color; x.beginPath(); draw(); x.fill(); };
  const petals = (cx, cy, r, n, w, color, turn = 0) => { for (let i = 0; i < n; i++) {
    const a = turn + (i * PI * 2) / n; x.save(); x.translate(cx, cy); x.rotate(a);
    fill(color, () => { x.moveTo(0, 0); x.quadraticCurveTo(w, -r * 0.55, 0, -r); x.quadraticCurveTo(-w, -r * 0.55, 0, 0); }); x.restore(); } };
  const flower = (cx, cy, r) => {
    petals(cx, cy, r, 8, r * 0.34, "#ffd95e"); petals(cx, cy, r * 0.8, 8, r * 0.26, "#16808f", PI / 8); petals(cx, cy, r * 0.55, 8, r * 0.2, "#fffaf3");
    fill("#e8557f", () => x.arc(cx, cy, r * 0.16, 0, 7));
  };
  x.fillStyle = "#1c0f3a"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#ffd95e"; x.fillRect(14, 14, W - 28, H - 28);
  x.fillStyle = "#0f6473"; x.fillRect(24, 24, W - 48, H - 48);
  for (let i = 0; i < 9; i++) for (const y of [59, H - 59]) petals(60 + i * 65, y, 27, 4, 15, i % 2 ? "#ffd95e" : "#fffaf3", PI / 4);
  for (let i = 1; i < 11; i++) for (const y of [59, W - 59]) petals(y, 59 + i * 65, 27, 4, 15, i % 2 ? "#fffaf3" : "#ffd95e", PI / 4);
  x.fillStyle = "#ffd95e"; x.fillRect(92, 92, W - 184, H - 184);
  x.fillStyle = "#a8124a"; x.fillRect(100, 100, W - 200, H - 200);
  for (const [a, b] of [[160, 160], [W - 160, 160], [160, H - 160], [W - 160, H - 160]]) flower(a, b, 56);
  for (const y of [0.35, 0.5, 0.65]) for (const a of [150, W - 150]) flower(a, H * y, 40);
  flower(W / 2, H / 2, 170);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Cream cloth, a red band at the peak, and a lotus. Drawn on a square, then folded into the triangle. */
function sailTexture() {
  const c = document.createElement("canvas"), x = c.getContext("2d"), S = 512; c.width = c.height = S;
  x.fillStyle = "#fff4df"; x.fillRect(0, 0, S, S);
  x.fillStyle = "rgba(196,150,96,.28)"; for (let i = 1; i < 9; i++) x.fillRect(i * 57, 0, 2.5, S);
  x.fillStyle = "#a8124a"; x.fillRect(S * 0.76, 0, S * 0.17, S); x.fillStyle = "#ffd95e"; x.fillRect(S * 0.7, 0, S * 0.032, S); x.fillRect(S * 0.955, 0, S * 0.03, S);
  x.translate(S * 0.42, S * 0.33);
  for (const [n, len, w, color] of [[7, 104, 27, "#a8124a"], [6, 82, 20, "#e8557f"], [5, 56, 13, "#ffd95e"]]) for (let i = 0; i < n; i++) {
    x.save(); x.rotate(PI / 2 + ((i / (n - 1)) * 2 - 1) * 1.25); x.scale(1, 0.9); x.fillStyle = color; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(w, -len * 0.6, 0, -len); x.quadraticCurveTo(-w, -len * 0.6, 0, 0); x.fill(); x.restore(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ---------- Models ----------
function hull() {
  const L = 26, S = 14, pos = [], idx = [];
  const wide = (t) => 0.95 * max(0.015, 1 - abs(t) ** 2.6) ** 0.8, top = (t) => 0.42 + (t < 0 ? 0.62 : 0.4) * t ** 4;
  for (let i = 0; i <= L; i++) { const t = (i / L) * 2 - 1;
    for (let j = 0; j <= S; j++) { const a = (j / S - 0.5) * PI, k = cos(a) ** 0.75;
      pos.push(wide(t) * sin(a), top(t) - (0.78 - 0.35 * t ** 4) * k, 2.5 * t);
      if (i && j) { const n = i * (S + 1) + j; idx.push(n, n - 1, n - S - 2, n, n - S - 2, n - S - 1); } } }
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  g = paint(g.toNonIndexed(), "#fff");
  for (let f = 0, c = new T.Color(); f < g.attributes.position.count; f++) { const j = Math.floor(f / 6) % S, band = min(j, S - 1 - j); c.set(["#a8124a", "#e0315f", "#fffaf3"][band] || "#0f6f80").toArray(g.attributes.color.array, f * 3); }
  const deck = new T.Shape(); for (let i = 0; i <= L; i++) { const t = (i / L) * 2 - 1; deck[i ? "lineTo" : "moveTo"](wide(t) * 0.93, 2.42 * t); } for (let i = L; i >= 0; i--) { const t = (i / L) * 2 - 1; deck.lineTo(-wide(t) * 0.93, 2.42 * t); }
  const parts = [part(g), part(new T.ShapeGeometry(deck), "#d9a066", [0, 0.24, 0], [PI / 2, 0, 0])];
  for (const s of [1, -1]) {
    const line = new T.CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => { const t = (i / 13) * 2 - 1; return V(s * wide(t), top(t), 2.5 * t); }));
    parts.push(part(new T.TubeGeometry(line, 40, 0.05, 6), "#ffd95e"));
    parts.push(part(new T.CircleGeometry(0.13, 18), "#fffaf3", [s * 0.66, 0.4, -1.86], [0, s * 1.02, 0]), part(new T.CircleGeometry(0.066, 14), "#1c0f3a", [s * 0.668, 0.4, -1.868], [0, s * 1.02, 0]));
  }
  for (const z of [-0.95, 0.75]) parts.push(part(box(1.62, 0.07, 0.34), "#8a4b2a", [0, 0.44, z]));
  return parts;
}

function person() {
  const body = lathe([[0, 0], [0.3, 0], [0.29, 0.08], [0.2, 0.36], [0.15, 0.55], [0.06, 0.62], [0, 0.62]], 18);
  return [part(body, "#e8557f"), part(ball(0.135), "#fffaf3", [0, 0.75, 0.015], [0, 0, 0], [1, 1.08, 1]), part(ball(0.098), "#c98a5e", [0, 0.755, -0.06]),
    part(lathe([[0.05, 0.2], [0.14, 0.14], [0.19, 0], [0.17, -0.02]], 16), "#fffaf3", [0, 0.5, 0.01]),
    part(rod(0.045, 0.05, 0.36), "#e8557f", [0.17, 0.36, -0.12], [0.9, 0, 0.3]), part(rod(0.045, 0.05, 0.36), "#e8557f", [-0.17, 0.36, -0.12], [0.9, 0, -0.3])];
}
function cat() {
  const f = "#2b2130";
  return [part(ball(0.13), f, [0, 0.15, 0.03], [0, 0, 0], [0.8, 1.2, 0.95]), part(ball(0.095), f, [0, 0.36, -0.05]),
    part(new T.ConeGeometry(0.036, 0.1, 5), f, [0.05, 0.46, -0.05]), part(new T.ConeGeometry(0.036, 0.1, 5), f, [-0.05, 0.46, -0.05]),
    part(ring(0.066, 0.016, 16), "#ffd95e", [0, 0.28, -0.03], [1.3, 0, 0]), part(rod(0.028, 0.03, 0.2, 7), f, [0.045, 0.1, -0.1]), part(rod(0.028, 0.03, 0.2, 7), f, [-0.045, 0.1, -0.1])];
}
function helm() {
  const w = "#8a4322", b = "#f0b64f", parts = [part(ring(0.5, 0.05, 48), w), part(ring(0.5, 0.02, 48), b, [0, 0, 0.05]), part(ring(0.31, 0.022), b), part(ball(0.1), b, [0, 0, 0], [0, 0, 0], [1, 1, 0.7])];
  for (let i = 0; i < 8; i++) { const a = (i * PI) / 4, x = sin(a), y = cos(a), c = i ? w : "#e8557f";
    parts.push(part(rod(0.026, 0.026, 0.5, 8), w, [x * 0.27, y * 0.27, 0], [0, 0, -a]), part(rod(0.034, 0.024, 0.2, 10), c, [x * 0.63, y * 0.63, 0], [0, 0, -a]), part(ball(0.042, 10, 8), i ? b : "#ffd95e", [x * 0.74, y * 0.74, 0])); }
  return parts;
}
function lantern() {
  const b = "#d99a3a";
  return { frame: [part(new T.ConeGeometry(0.13, 0.13, 6), b, [0, 0.33, 0]), part(ring(0.035, 0.01, 12), b, [0, 0.42, 0]), part(rod(0.11, 0.09, 0.05, 6), b, [0, -0.02, 0]), part(ring(0.128, 0.012, 6), b, [0, 0.14, 0], [PI / 2, 0, 0])],
    glass: part(lathe([[0.075, 0], [0.13, 0.14], [0.09, 0.28]], 6), "#ffcf52") };
}
function palm() {
  const line = new T.CatmullRomCurve3([V(), V(0.1, 1, 0), V(0.32, 2.1, 0.05), V(0.38, 3.1, 0.05)]);
  const parts = [part(new T.TubeGeometry(line, 7, 0.115, 6), "#8f5d3b")];
  for (let i = 0; i < 11; i++) {
    const g = new T.PlaneGeometry(0.5, 1.75, 2, 5), p = g.attributes.position, droop = i % 2 ? 0.62 : 0.3;
    for (let k = 0; k < p.count; k++) { const t = p.getY(k) / 1.75 + 0.5, x = p.getX(k) * sin(PI * clamp(t * 0.86 + 0.12)); p.setXYZ(k, x, 0.5 * t - droop * 2.1 * t * t - abs(x) * 0.5, t * 1.55); }
    g.computeVertexNormals();
    parts.push(part(g, i % 3 ? "#3f9a55" : "#6bb85a", [0.38, 3.1, 0.05], [0, (i / 11) * PI * 2, 0]));
  }
  for (let i = 0; i < 5; i++) parts.push(part(new T.OctahedronGeometry(0.12), "#c0562b", [0.38 + 0.17 * sin(i * 1.3), 2.94, 0.05 + 0.17 * cos(i * 1.3)]));
  return parts;
}
function reed() {
  const parts = [part(rod(0.012, 0.022, 1.3, 5), "#4f9a5a", [0, 0.65, 0])];
  for (let i = 0; i < 9; i++) parts.push(part(new T.ConeGeometry(0.02, 0.42, 4), "#8fc46a", [0.12 * sin(i * 0.7), 1.42, 0.12 * cos(i * 0.7)], [cos(i * 0.7) * 0.7, 0, -sin(i * 0.7) * 0.7]));
  return parts;
}
function lotus() {
  const parts = [part(new T.CircleGeometry(0.34, 14, 0.3, 5.8), "#3f9a55", [0, 0.015, 0], [-PI / 2, 0, 0]), part(ball(0.05, 8, 6), "#ffd95e", [0.05, 0.1, 0])];
  for (let i = 0; i < 12; i++) { const a = (i * PI) / 6, o = i % 2; parts.push(part(ball(0.1, 4, 3), o ? "#ffd3df" : "#f07fa3", [0.05 + sin(a) * (o ? 0.06 : 0.12), 0.11, cos(a) * (o ? 0.06 : 0.12)], [cos(a) * (o ? 0.3 : 0.8), 0, -sin(a) * (o ? 0.3 : 0.8)], [0.45, 1.25, 0.45])); }
  return parts;
}
function town(walls, lights) {
  const paints = ["#fff4e2", "#5db7d8", "#f4b942", "#f08a9b", "#fff4e2", "#7fcfb8", "#ef9a5a"];
  const house = (x, z, turn, k) => {
    const y = ground(x, z) - 0.05, w = rnd(1.3, 2.1), h = rnd(1.1, 1.9), d = rnd(1.2, 1.7), color = paints[k % 7], trim = paints[(k + 3) % 7], c = cos(turn), s = sin(turn);
    const put = (g, tint, p, r = [0, 0, 0]) => walls.push(part(g, tint, [x + p[0] * c + p[2] * s, y + p[1], z - p[0] * s + p[2] * c], [r[0], turn + r[1], r[2]]));
    put(box(w, h, d), color, [0, h / 2, 0]); put(box(w + 0.12, 0.12, d + 0.12), trim, [0, h, 0]);
    if (k % 3 !== 2) put(dome(w * 0.36), k % 2 ? "#fff4e2" : color, [0, h + 0.05, 0]); else for (let i = -1; i < 2; i++) put(new T.ConeGeometry(0.13, 0.3, 4), trim, [i * w * 0.36, h + 0.2, d * 0.4]);
    put(box(0.42, 0.7, 0.06), trim, [w * 0.2, 0.35, d / 2]); put(new T.CircleGeometry(0.21, 12, 0, PI), trim, [w * 0.2, 0.7, d / 2 + 0.032]);
    for (const [a, b] of [[-w * 0.24, h * 0.62], [w * 0.2, h * 0.82]]) lights.push(part(box(0.24, 0.27, 0.05), "#ffffff", [x + a * c + (d / 2) * s, y + b, z - a * s + (d / 2) * c], [0, turn, 0]));
  };
  let k = 0;
  for (let i = 0; i < 8; i++) { const s = -side(i), z0 = stopZ(i) + GAP * 0.55; for (let n = 0; n < 5; n++) { const z = z0 - n * 2.1 + rnd(-0.3, 0.3); house(bend(z) + s * (HALF + 3.6 + (n % 2) * 2.3 + rnd(0, 0.5)), z, s > 0 ? -1.1 : 1.1, k++); } }
}

/** One landmark per step of the plan. */
function landmark(i) {
  const w = "#fffaf3", ink = "#2a1533", red = "#a8124a", gold = "#ffd95e", teal = "#16808f";
  const base = [part(rod(1.25, 1.4, 0.22, 28), "#f3dfc0", [0, 0.05, 0]), part(ring(1.25, 0.06, 32), gold, [0, 0.16, 0], [PI / 2, 0, 0])];
  const nut = (x, y, z, r) => [part(ball(0.17, 10, 8), "#d79a52", [x - 0.1 * cos(r), y, z - 0.1 * sin(r)]), part(ball(0.15, 10, 8), "#d79a52", [x + 0.12 * cos(r), y, z + 0.12 * sin(r)])];
  const model = [
    () => [part(box(0.92, 0.09, 1.25), w, [-0.45, 0.62, 0], [0.55, 0, 0.16]), part(box(0.92, 0.09, 1.25), w, [0.45, 0.62, 0], [0.55, 0, -0.16]), part(box(1.95, 0.05, 1.36), red, [0, 0.53, 0], [0.55, 0, 0]),
      ...[-0.3, -0.08, 0.14, 0.36].flatMap((z) => [-0.45, 0.45].map((x) => part(box(0.62, 0.02, 0.05), teal, [x, 0.7 - z * 0.52, z * 0.85 + 0.03], [0.55, 0, x < 0 ? 0.16 : -0.16]))),
      part(rod(0.075, 0.075, 1.15, 6), gold, [0.95, 1.1, 0.35], [0.15, 0, -0.35]), part(new T.ConeGeometry(0.075, 0.2, 6), ink, [0.72, 0.47, 0.25], [PI + 0.15, 0, -0.35])],
    () => [part(lathe([[0, 0], [0.4, 0], [0.55, 0.12], [0.95, 0.62], [0.9, 0.62], [0.5, 0.18], [0, 0.16]]), teal, [0, 0.16, 0]), part(ring(0.93, 0.05), gold, [0, 0.78, 0], [PI / 2, 0, 0]),
      ...Array.from({ length: 13 }, (_, n) => nut(0.55 * sin(n * 2.4) * sqrt(n / 13), 0.98 - 0.02 * n + (n < 4 ? 0.14 : 0), 0.55 * cos(n * 2.4) * sqrt(n / 13), n)).flat()],
    () => [-0.42, 0.42].flatMap((x, n) => { const z = n ? -0.25 : 0.2; return [part(ball(0.42), w, [x, 0.3, z], [0, 0, 0], [0.8, 0.22, 1.75]), part(ball(0.38), red, [x, 0.44, z - 0.28], [0, 0, 0], [0.8, 0.62, 1.05]), part(rod(0.24, 0.31, 0.5, 16), red, [x, 0.62, z + 0.36], [-0.12, 0, 0]), part(rod(0.18, 0.18, 0.04, 16), ink, [x, 0.88, z + 0.34], [-0.12, 0, 0]),
      ...[0, 1, 2].map((k) => part(box(0.36, 0.04, 0.05), gold, [x, 0.71 - k * 0.045, z + 0.1 - k * 0.15], [0.35, 0, 0]))]; }),
    () => [part(box(1.05, 0.12, 0.95), red, [0, 0.88, 0]), part(box(1.05, 1, 0.1), teal, [0, 1.5, -0.42], [-0.08, 0, 0]), part(box(0.6, 0.5, 0.12), gold, [0, 1.55, -0.41], [-0.08, 0, 0]),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => part(rod(0.055, 0.045, 0.72, 8), "#8a4b2a", [x * 0.45, 0.5, z * 0.38])), ...[-0.54, 0.54].flatMap((x) => [part(box(0.09, 0.08, 0.85), "#8a4b2a", [x, 1.24, 0]), part(rod(0.035, 0.035, 0.34, 8), "#8a4b2a", [x, 1.08, 0.36])])],
    () => { const s = new T.Shape(); s.absarc(0, 0, 0.8, 0.7, PI * 2 - 0.7, false); s.absarc(0.42, 0, 0.6, PI * 2 - 1.02, 1.02, true);
      return [part(new T.ExtrudeGeometry(s, { depth: 0.16, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 20 }), gold, [0, 1.65, -0.08], [0, 0, 0.35]), part(box(1.7, 0.3, 0.95), teal, [0, 0.36, 0.05]), part(ball(0.4), w, [-0.5, 0.6, 0.05], [0, 0, 0], [0.85, 0.42, 0.95]), part(box(1.02, 0.1, 1), red, [0.35, 0.55, 0.05])]; },
    () => [part(lathe([[0, 0], [0.42, 0], [0.46, 0.08], [0.46, 0.85], [0.36, 1.08], [0.13, 1.3], [0.13, 1.62], [0, 1.62]]), "#e5b21c", [0, 0.16, 0]), part(rod(0.15, 0.15, 0.2, 14), "#8a4b2a", [0, 1.86, 0]), part(rod(0.475, 0.475, 0.46, 28), w, [0, 0.68, 0]), part(ball(0.13), "#5f8f3a", [0, 0.68, 0.46], [0, 0, 0.5], [0.8, 1.2, 0.3]),
      part(ball(0.18), "#ffc928", [0.85, 0.36, 0.3]), part(new T.ConeGeometry(0.165, 0.32, 16), "#ffc928", [0.85, 0.56, 0.3])],
    () => [part(lathe([[0, 0], [0.7, 0], [1.12, 0.17], [1.1, 0.22], [0.7, 0.07], [0, 0.07]], 36), w, [0, 0.32, 0.1], [0.42, 0, 0]), ...Array.from({ length: 12 }, (_, n) => part(ball(0.2, 8, 6), ["#4fae57", "#8ccf6b", "#e23d3d"][n % 3], [-0.34 + 0.3 * sin(n * 2.1), 0.53 - 0.13 * cos(n * 2.1) + 0.02, 0.1 + 0.42 * cos(n * 2.1)], [0, n, 0], [1, 0.8, 1])),
      part(dome(0.34), "#fffdf5", [0.42, 0.53, -0.25], [0.42, 0, 0]), part(ball(0.28), "#c96a2b", [0.42, 0.44, 0.38], [0, 0.4, 0], [1.1, 0.75, 0.8])],
  ][i]();
  return base.concat(model);
}

/** Twelve dishes. Each sits on a plate of radius 0.55. */
const DISHES = {
  egg: () => [part(ball(0.3), "#fffdf6", [-0.1, 0.14, 0.02], [0, 0, 0], [1.15, 0.3, 1]), part(ball(0.13), "#ffab1a", [-0.1, 0.22, 0.02], [0, 0, 0], [1, 0.7, 1]), part(ball(0.17), "#f6dcc0", [0.26, 0.2, -0.16], [0.4, 0, 0.9], [0.85, 1.15, 0.85])],
  bread: () => [part(ball(0.4), "#dba05e", [0, 0.16, 0], [0, 0, 0], [1, 0.3, 1]), part(ball(0.36), "#eec286", [0.02, 0.24, 0.02], [0.05, 0, 0.05], [1, 0.26, 1]), ...[[0.1, 0.12], [-0.14, 0.02], [0.06, -0.16], [-0.06, 0.2]].map(([x, z]) => part(ball(0.06, 8, 6), "#b3712f", [x, 0.325, z], [0, 0, 0], [1.2, 0.2, 0.8]))],
  cheese: () => { const s = new T.Shape(); s.moveTo(-0.34, -0.2); s.lineTo(0.36, -0.26); s.lineTo(0.36, 0.26); s.closePath(); return [part(new T.ExtrudeGeometry(s, { depth: 0.26, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }), "#ffcb3d", [0, 0.36, 0.02], [PI / 2, 0, 0]), ...[[0.1, 0.02, 0.06], [0.24, -0.1, 0.045], [-0.08, 0.02, 0.04]].map(([x, z, r]) => part(ball(r, 10, 8), "#d9930f", [x, 0.385, z], [0, 0, 0], [1, 0.3, 1]))]; },
  beans: () => [part(lathe([[0, 0], [0.22, 0], [0.4, 0.24], [0.37, 0.24], [0.2, 0.06], [0, 0.06]]), "#16808f", [0, 0.06, 0]), part(rod(0.35, 0.3, 0.06, 24), "#6b3418", [0, 0.24, 0]), ...Array.from({ length: 12 }, (_, i) => part(ball(0.075, 8, 6), i % 2 ? "#a05c2c" : "#7f4420", [0.23 * sin(i * 2.4) * sqrt(i / 8 + 0.1), 0.29, 0.23 * cos(i * 2.4) * sqrt(i / 8 + 0.1)], [0, i, 0], [1.3, 0.8, 0.85])), part(ball(0.06, 6, 5), "#4fae57", [0.02, 0.34, 0], [0, 0, 0], [1.4, 0.4, 0.8])],
  rice: () => [part(lathe([[0, 0], [0.24, 0], [0.44, 0.17], [0.41, 0.17], [0, 0.1]]), "#e8557f", [0, 0.05, 0]), part(dome(0.36), "#fffdf5", [0, 0.07, 0], [0, 0, 0], [1, 0.9, 1]), ...Array.from({ length: 34 }, (_, i) => { const a = i * 2.4, r = 0.34 * sqrt(i / 34); return part(ball(0.036, 5, 4), i % 4 ? "#f3e6c8" : "#e0c48c", [r * sin(a), 0.07 + 0.325 * sqrt(max(0, 1 - (r / 0.36) ** 2)), r * cos(a)], [0, i, 0], [1.8, 0.7, 0.7]); })],
  veg: () => [part(new T.ConeGeometry(0.12, 0.62, 14), "#f07f2e", [-0.05, 0.17, 0.12], [PI / 2, 0, 0.95]), part(new T.ConeGeometry(0.1, 0.5, 14), "#f59a3f", [-0.05, 0.15, -0.17], [PI / 2, 0, 1.25]), ...[0, 1, 2].map((i) => part(new T.ConeGeometry(0.035, 0.24, 5), "#4fae57", [0.28, 0.2, -0.12 + i * 0.05], [PI / 2, 0, -1.2 - i * 0.3])), part(rod(0.05, 0.07, 0.16, 8), "#8ccf6b", [0.2, 0.14, 0.25]), ...Array.from({ length: 6 }, (_, i) => part(ball(0.09, 7, 5), "#3f9a4d", [0.2 + 0.09 * sin(i), 0.27, 0.25 + 0.09 * cos(i)]))],
  chicken: () => [part(ball(0.27), "#c4622a", [-0.1, 0.22, -0.04], [0, 0.5, 0.25], [1.25, 0.8, 0.95]), part(rod(0.05, 0.11, 0.34, 12), "#d98545", [0.2, 0.17, 0.13], [0, 0.5, -1.45]), part(ball(0.065, 8, 6), "#fff1dc", [0.37, 0.18, 0.18]), part(ball(0.065, 8, 6), "#fff1dc", [0.33, 0.18, 0.26]), part(ball(0.08, 8, 6), "#4fae57", [-0.28, 0.12, 0.26], [0, 0, 0], [1.5, 0.4, 1])],
  meat: () => { const s = new T.Shape(); s.moveTo(-0.32, 0); s.bezierCurveTo(-0.36, 0.32, 0.08, 0.36, 0.3, 0.16); s.bezierCurveTo(0.46, -0.06, 0.16, -0.34, -0.06, -0.24); s.bezierCurveTo(-0.2, -0.2, -0.3, -0.16, -0.32, 0); const steak = (d, c, y, k) => part(new T.ExtrudeGeometry(s, { depth: d, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 14 }), c, [0, y, 0], [PI / 2, 0, 0], [k, k, 1]); return [steak(0.1, "#f3cdbb", 0.21, 1), steak(0.02, "#a8332d", 0.245, 0.82), part(ball(0.075, 10, 8), "#fff1dc", [-0.12, 0.27, 0.02], [0, 0, 0], [1, 0.3, 1]), ...[0, 1].map((i) => part(rod(0.014, 0.014, 0.34, 5), "#e39a8a", [0.1 + i * 0.1, 0.275, 0.02], [PI / 2, 0, 0.4]))]; },
  salad: () => [part(lathe([[0, 0], [0.22, 0], [0.42, 0.22], [0.39, 0.22], [0.2, 0.06], [0, 0.06]]), "#ffd95e", [0, 0.06, 0]), ...Array.from({ length: 9 }, (_, i) => part(ball(0.14, 7, 5), i % 2 ? "#4fae57" : "#8ccf6b", [0.22 * sin(i * 2.4), 0.29 + 0.03 * (i % 3), 0.22 * cos(i * 2.4)], [i, i, 0], [1.1, 0.6, 1.1])), ...[0, 1, 2].map((i) => part(ball(0.085, 10, 8), "#e23d3d", [0.15 * sin(i * 2.1 + 0.4), 0.4, 0.15 * cos(i * 2.1 + 0.4)])), part(rod(0.1, 0.1, 0.03, 16), "#d8f3b8", [0.02, 0.44, 0.02], [0.3, 0, 0.2])],
  nuts: () => Array.from({ length: 9 }, (_, i) => { const a = i * 2.4, r = 0.28 * sqrt(i / 9), x = r * sin(a), z = r * cos(a), y = i < 3 ? 0.27 : 0.14, u = i * 1.1; return [part(ball(0.1, 9, 7), i % 2 ? "#d79a52" : "#c98740", [x - 0.065 * cos(u), y, z - 0.065 * sin(u)]), part(ball(0.09, 9, 7), i % 2 ? "#d79a52" : "#c98740", [x + 0.075 * cos(u), y, z + 0.075 * sin(u)])]; }).flat(),
  coffee: () => [part(lathe([[0, 0], [0.17, 0], [0.25, 0.1], [0.28, 0.36], [0.25, 0.36], [0.22, 0.3], [0, 0.3]]), "#16808f", [-0.03, 0.08, 0]), part(rod(0.245, 0.245, 0.02, 24), "#4a2413", [-0.03, 0.39, 0]), part(ring(0.17, 0.018, 28), "#9a5b34", [-0.03, 0.4, 0], [PI / 2, 0, 0]), part(ring(0.1, 0.032, 18), "#16808f", [0.27, 0.27, 0])],
  sweet: () => [part(rod(0.36, 0.37, 0.14, 32), "#f0c384", [0, 0.14, 0]), ...Array.from({ length: 16 }, (_, i) => part(ball(0.06, 8, 6), "#e3ac66", [0.36 * sin((i * PI) / 8), 0.14, 0.36 * cos((i * PI) / 8)])), part(rod(0.32, 0.32, 0.03, 32), "#fffaf3", [0, 0.22, 0]), part(ball(0.13), "#a8124a", [0, 0.24, 0], [0, 0, 0], [1, 0.45, 1])],
};

// ---------- Shaders ----------
const RIVER = `float bend(float z){return 2.6*sin(z*.11)+1.2*sin(z*.047+1.);}
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}`;
const SKY_GLSL = `uniform vec3 top,mid,low,sun,dir;uniform float night;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
vec3 sky(vec3 d){float y=max(d.y,0.);vec3 c=mix(low,mid,smoothstep(0.,.2,y));c=mix(c,top,smoothstep(.12,.72,y));
float a=max(dot(d,dir),0.);return c+sun*(pow(a,14.)*.2+pow(a,90.)*.32)*(1.-night*.65);}`;

window.World = {
  create(canvas, { still = false } = {}) {
    const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(42, 1, 0.1, 700);
    const clock = { value: 0 };
    let tier = Number(localStorage.getItem("tier") || 2);
    gl.shadowMap.type = T.PCFShadowMap;
    const pm = new T.PMREMGenerator(gl);
    fine.envMap = metal.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();

    // Light and sky
    const sunLight = new T.DirectionalLight(), hemi = new T.HemisphereLight();
    sunLight.shadow.mapSize.set(1024, 1024); sunLight.shadow.bias = -0.0008; sunLight.shadow.normalBias = 0.03;
    scene.add(sunLight, sunLight.target, hemi);
    scene.fog = new T.Fog("#fff", 26, 130);
    const U = { top: { value: new T.Color() }, mid: { value: new T.Color() }, low: { value: new T.Color() }, sun: { value: new T.Color() }, dir: { value: V(0, 0.3, -1) }, night: { value: 0 }, time: clock };
    const sky = new T.Mesh(new T.SphereGeometry(500, 24, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: U,
      vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `${SKY_GLSL} uniform float time;varying vec3 d;void main(){vec3 n=normalize(d);vec3 c=sky(n);
        vec3 side=normalize(cross(dir,vec3(0,1,0)));float disc=smoothstep(.9982,.9986,dot(n,dir));float bite=smoothstep(.9982,.9987,dot(n,normalize(dir+side*.032+vec3(0,.018,0))));
        c=mix(c,sun*1.15,disc*(1.-bite*night));
        vec2 g=vec2(atan(n.x,-n.z)*26.,n.y*34.);vec2 id=floor(g);float h=hash(id);vec2 o=fract(g)-.5-vec2(hash(id+3.)-.5,hash(id+7.)-.5)*.7;
        c+=night*step(.72,h)*smoothstep(.09,0.,length(o))*(.55+.45*sin(time*(1.+h*2.)+h*40.))*smoothstep(.05,.3,n.y);
        gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}` }));
    sky.renderOrder = -1; sky.frustumCulled = false;
    scene.add(sky);

    // Water with real reflections
    const W = { tDiffuse: { value: null }, textureMatrix: { value: null }, color: { value: null }, time: { value: 0 }, deep: { value: new T.Color() }, shallow: { value: new T.Color() }, fogColor: { value: new T.Color() }, fogEnd: { value: 130 },
      top: U.top, mid: U.mid, low: U.low, sun: U.sun, dir: U.dir, night: U.night, boat: { value: new T.Vector4() }, ripple: { value: V(0, 0, -9) }, mirror: { value: 1 } };
    const water = new Reflector(new T.PlaneGeometry(150, 260), { textureWidth: 512, textureHeight: 768, multisample: 0, clipBias: 0.002, shader: { name: "nile", uniforms: W,
      vertexShader: "uniform mat4 textureMatrix;varying vec4 uvw;varying vec3 wp;void main(){uvw=textureMatrix*vec4(position,1.);vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
      fragmentShader: `${SKY_GLSL}\n${RIVER.replace(/float hash.*\n?/, (m) => m.replace(/^float hash[^}]*}/, ""))}
        uniform sampler2D tDiffuse;uniform vec3 deep,shallow,fogColor,ripple;uniform vec4 boat;uniform float time,fogEnd,mirror;varying vec4 uvw;varying vec3 wp;
        void main(){vec2 p=wp.xz;vec3 to=cameraPosition-wp;float far=length(to);vec3 v=to/far;float calm=1./(1.+far*.045);
          float a=p.x*1.7+p.y*.9+time*1.1,b=-p.x*1.1+p.y*2.3+time*1.4,c=p.x*3.1+p.y*3.7-time*1.9;
          vec2 g=(vec2(1.7,.9)*cos(a)+vec2(-1.1,2.3)*cos(b)+vec2(3.1,3.7)*cos(c)*.6)*.022*calm;
          float rt=ripple.z,rr=length(p-ripple.xy);float ringy=rt<2.?smoothstep(.2,0.,abs(rr-rt*2.4))*(1.-rt/2.):0.;g+=ringy*.12;
          float d=abs(p.x-bend(p.y))/4.2;vec3 base=mix(deep,shallow,smoothstep(.3,1.,d+.12*sin(p.y*.8+p.x)));
          vec2 uv=uvw.xy/uvw.w+g*vec2(.55,.9);vec3 r=reflect(-v,normalize(vec3(g.x*2.,1.,g.y*2.)));vec3 fake=sky(vec3(r.x,abs(r.y),r.z));
          vec3 refl=mix(fake,texture2D(tDiffuse,uv).rgb,mirror);float f=.16+.72*pow(1.-max(v.y,0.),2.6);vec3 col=mix(base,refl,f);
          float s=pow(max(dot(r,dir),0.),160.);col+=sun*smoothstep(.2,.7,s)*.6;
          float n=noise(vec2(p.x*.7,p.y*3.)+vec2(time*.15,time*.35));col+=smoothstep(.8,.84,n)*.13*calm*(1.-night*.6);
          float foam=smoothstep(.0,.035,d-.945+.03*sin(p.y*2.3+time*1.2)+.03*noise(p*3.+time*.3));
          vec2 k=p-boat.xy;float cs=cos(boat.z),sn=sin(boat.z);k=vec2(k.x*cs-k.y*sn,k.x*sn+k.y*cs);
          float wake=k.y>-2.?smoothstep(.16,0.,abs(abs(k.x)-(.55+max(k.y,0.)*.2)))*exp(-max(k.y,0.)*.24)*smoothstep(-2.,-.4,k.y)*boat.w:0.;
          col=mix(col,vec3(1.)*(1.-night*.45),clamp(foam*.75+wake*(.12+.4*n)+ringy*.5,0.,.85));
          col=mix(col,fogColor,smoothstep(fogEnd*.3,fogEnd,far));gl_FragColor=vec4(col,1.);\n#include <colorspace_fragment>\n}` } });
    water.rotation.x = -PI / 2; water.position.set(0, 0, -70);
    const mu = water.material.uniforms;
    for (const k of ["top", "mid", "low", "sun", "dir", "night"]) mu[k] = U[k];
    mu.time = clock;
    const reflect = water.onBeforeRender;
    let frame = 0, place = "today";
    water.onBeforeRender = function (...a) { if (mu.mirror.value && (tier > 1 || frame % 2)) reflect.apply(this, a); };
    scene.add(water);

    // Land
    {
      const NX = 72, NZ = 150, pos = [], col = [], idx = [], c = new T.Color(), a = new T.Color("#e9b877"), b = new T.Color("#d08d5a"), g1 = new T.Color("#7dbb63"), g2 = new T.Color("#4f9a55"), mud = new T.Color("#b98255");
      for (let i = 0; i <= NZ; i++) for (let j = 0; j <= NX; j++) {
        const z = 46 - (i / NZ) * 236, u = (j / NX) * 2 - 1, x = bend(z) + Math.sign(u) * (abs(u) * 14 + abs(u) ** 4 * 62) + (j % NX ? rnd(-0.12, 0.12) : 0), y = ground(x, z), s = abs(x - bend(z)) - HALF;
        pos.push(x, y, z);
        const n = 0.5 + 0.5 * bump(x * 2.3, z * 2.1);
        if (s < 0.55) c.copy(mud); else if (s < 7.5 + n * 2.5) c.lerpColors(g1, g2, n); else c.lerpColors(a, b, clamp(0.5 + 0.5 * bump(x * 0.6, z * 0.6)));
        c.toArray(col, col.length);
        if (i && j) { const k = i * (NX + 1) + j; idx.push(k, k - NX - 2, k - 1, k, k - NX - 1, k - NX - 2); }
      }
      let g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
      g = g.toNonIndexed(); g.computeVertexNormals();
      const land = new T.Mesh(g, facet); land.receiveShadow = true; scene.add(land);
    }

    // Plants move in the wind
    const green = soft.clone();
    green.onBeforeCompile = (s) => { s.uniforms.uTime = clock; s.vertexShader = "uniform float uTime;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\nfloat ph=instanceMatrix[3].x+instanceMatrix[3].z;transformed.x+=sin(uTime*1.2+ph)*.014*position.y*position.y;transformed.z+=cos(uTime*.9+ph)*.009*position.y*position.y;\n#endif"); };
    function plant(parts, count, where, shadow) {
      const g = mergeGeometries(parts), m = new T.InstancedMesh(g, green, count);
      for (let i = 0; i < count; i++) { const [x, y, z, s] = where(i); m.setMatrixAt(i, m4.compose(V(x, y, z), q.setFromEuler(eul.set(0, rnd(0, 6.3), 0)), V(s, s, s))); }
      m.castShadow = shadow; m.frustumCulled = false; scene.add(m);
    }
    const free = (z, sgn) => { for (let i = 0; i < STOPS; i++) if (side(i) === sgn && abs(z - stopZ(i)) < 3.4) return false; return true; };
    const along = (from, spread) => { let z, s; do { z = rnd(26, -150); s = rnd() < 0.5 ? -1 : 1; } while (!free(z, s)); const x = bend(z) + s * (HALF + from + rnd() ** 1.6 * spread); return [x, z]; };
    plant(palm(), 95, () => { const [x, z] = along(2.3, 13); return [x, ground(x, z) - 0.05, z, rnd(0.75, 1.3)]; }, true);
    plant(reed(), 110, () => { const [x, z] = along(-0.25, 0.6); return [x, ground(x, z) - 0.1, z, rnd(0.6, 1.1)]; }, false);
    plant(lotus(), 50, () => { const [x, z] = along(-1.15, 0.6); return [x, 0, z, rnd(0.7, 1.25)]; }, false);

    const walls = [], lamps = [];
    town(walls, lamps);
    scene.add(mesh(walls, facet));
    const windows = mesh(lamps, new T.MeshBasicMaterial({ color: "#5a3a44" }), false);
    scene.add(windows);
    const giza = mesh([[-25, 0, 11], [-43, -14, 15], [-12, 6, 5.5]].map(([x, z, h]) => part(new T.ConeGeometry(h * 0.95, h, 4), "#ffffff", [x, h / 2 - 0.5, z], [0, 0.6, 0])), new T.MeshBasicMaterial({ vertexColors: true }), false);
    giza.material.fog = false; scene.add(giza);
    const puff = [[0, 0, 0, 1], [0.95, -0.1, 0.1, 0.72], [-0.95, -0.12, 0, 0.78], [0.4, 0.42, -0.1, 0.7], [-0.4, 0.3, 0.2, 0.66]].map(([x, y, z, s]) => part(new T.IcosahedronGeometry(s, 2), "#ffffff", [x, y, z], [0, 0, 0], [1, 0.7, 0.8]));
    const cloudMat = new T.MeshLambertMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92 });
    const clouds = new T.InstancedMesh(mergeGeometries(puff), cloudMat, 9), cloudAt = Array.from({ length: 9 }, () => [rnd(-52, 52), rnd(17, 34), rnd(-120, -46), rnd(2.2, 5)]);
    clouds.frustumCulled = false; scene.add(clouds);

    // Stations
    const stops = Array.from({ length: STOPS }, (_, i) => { const m = mesh(landmark(i), soft); m.position.copy(stopAt(i)); m.rotation.y = -side(i) * 0.5; scene.add(m); return m; });
    const beacon = new T.Mesh(new T.CylinderGeometry(1.45, 1.45, 9, 28, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { time: clock },
      vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "uniform float time;varying vec2 u;void main(){gl_FragColor=vec4(1.,.8,.35,pow(1.-u.y,2.4)*(.34+.1*sin(time*2.)));}" }));
    scene.add(beacon);

    // Boat
    const boat = new T.Group(), sailG = new T.Group(), wheel = mesh(helm(), metal), puss = mesh(cat(), soft), her = mesh(person(), soft);
    boat.add(mesh([...hull(), part(rod(0.045, 0.075, 3.5), "#6b3a22", [0, 1.95, -0.3]), part(rod(0.05, 0.08, 0.75, 8), "#8a4322", [0, 0.6, 1.86]), part(box(0.1, 0.1, 0.24), "#f0b64f", [0, 1.02, 1.84])], soft));
    const A = V(0, 0.85, -1.75), B = V(0, 5.5, 0.85), C = V(0, 0.95, 1.75), N = 14, sp = [], uv = [], si = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const p = A.clone().lerp(B, i / N).lerp(C, j / N); sp.push(p.x, p.y, p.z);
      uv.push(i / N, 1 - j / N);
      if (i && j) { const k = i * (N + 1) + j; si.push(k, k - 1, k - N - 2, k, k - N - 2, k - N - 1); }
    }
    const sailMap = sailTexture(), sg = new T.BufferGeometry(); sg.setAttribute("position", new T.Float32BufferAttribute(sp, 3)); sg.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); sg.setIndex(si);
    const sail = new T.Mesh(sg, new T.MeshLambertMaterial({ map: sailMap, emissiveMap: sailMap, side: T.DoubleSide, emissive: "#ffffff", emissiveIntensity: 0.3 })); sail.castShadow = true;
    const yard = A.clone().sub(B), yardMesh = mesh([part(rod(0.035, 0.055, yard.length() + 0.5), "#6b3a22")], soft);
    yardMesh.position.copy(A).add(B).multiplyScalar(0.5); yardMesh.quaternion.setFromUnitVectors(V(0, -1, 0), yard.normalize());
    sailG.add(sail, yardMesh); sailG.position.z = -0.3; sailG.rotation.y = -0.95;
    wheel.position.set(0, 1.12, 1.98); her.position.set(-0.36, 0.46, 0.72); puss.position.set(0.05, 0.46, -1.35); wheel.scale.setScalar(0.92);
    boat.add(sailG, wheel, her, puss);
    scene.add(boat);
    const L = lantern(), glassMat = new T.MeshBasicMaterial({ vertexColors: true });
    const boatLamp = new T.Group(); boatLamp.add(mesh(L.frame.map((g) => g.clone()), metal, false), new T.Mesh(L.glass.clone(), glassMat)); boatLamp.position.set(0.02, 1.3, -2.2); boatLamp.scale.setScalar(1.25);
    boat.add(boatLamp, mesh([part(ring(0.3, 0.025, 14, PI * 0.8), "#6b3a22", [0, 1.65, -2.42], [0, PI / 2, 0.2])], soft));

    // Lanterns on the water: one for every day she kept
    const MAX = 90, lf = new T.InstancedMesh(mergeGeometries(L.frame), metal, MAX), lg = new T.InstancedMesh(L.glass, glassMat, MAX), glowAt = new Float32Array((MAX + 2) * 3);
    lf.frustumCulled = lg.frustumCulled = false; lf.count = lg.count = 0;
    const glowG = new T.BufferGeometry(); glowG.setAttribute("position", new T.BufferAttribute(glowAt, 3));
    const glowM = new T.PointsMaterial({ map: glowTexture(), size: 2.1, transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: "#ffc262", fog: false });
    const glows = new T.Points(glowG, glowM); glows.frustumCulled = false;
    scene.add(lf, lg, glows);
    const wish = new T.Group(); wish.add(mesh(L.frame.map((g) => g.clone()), metal, false), new T.Mesh(L.glass.clone(), glassMat)); wish.visible = false; scene.add(wish);

    // The flying carpet
    const carpet = new T.Group(), cg = new T.PlaneGeometry(5.5, 7.1, 16, 20); cg.rotateX(-PI / 2);
    const cloth = new T.Mesh(cg, new T.MeshLambertMaterial({ map: carpetTexture(), side: T.DoubleSide })), flat = cg.attributes.position.array.slice(); cloth.receiveShadow = true;
    const round = (w, h, r) => { const s = new T.Shape(); s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h); return s; };
    const rim = new T.CatmullRomCurve3(round(2.02, 2.72, 0.9).getSpacedPoints(60).slice(0, -1).map((p) => V(p.x, 0.27, p.y)), true);
    const tray = mesh([part(new T.ExtrudeGeometry(round(2.02, 2.72, 0.9), { depth: 0.06, bevelEnabled: false, curveSegments: 14 }), "#e39358", [0, 0.2, 0], [PI / 2, 0, 0]), part(new T.TubeGeometry(rim, 120, 0.075, 8, true), "#f0a868")], new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.45, envMap: fine.envMap, side: T.DoubleSide }));
    const tassel = mesh(Array.from({ length: 19 }, (_, i) => [-3.7, 3.7].map((z) => part(new T.ConeGeometry(0.07, 0.34, 5), i % 2 ? "#ffd95e" : "#e8557f", [-2.61 + i * 0.29, 0, z], [z < 0 ? PI / 2 : -PI / 2, 0, 0]))).flat(), soft, false);
    carpet.add(cloth, tray, tassel);
    const plateG = mergeGeometries([part(lathe([[0, 0], [0.36, 0], [0.55, 0.07], [0.54, 0.09], [0.35, 0.035], [0, 0.035]], 36), "#fffaf3"), part(ring(0.47, 0.018, 36), "#16808f", [0, 0.075, 0], [PI / 2, 0, 0])]);
    const dishes = Object.values(DISHES).map((make, i) => {
      const g = new T.Group(), plate = new T.Mesh(plateG, fine), food = mesh(make(), fine), halo = new T.Mesh(new T.TorusGeometry(0.6, 0.045, 8, 40), new T.MeshBasicMaterial({ color: "#ffe27a" }));
      plate.castShadow = plate.receiveShadow = true; halo.rotation.x = PI / 2; halo.position.y = 0.04; halo.visible = false; food.position.y = 0.03;
      g.position.set((1 - (i % 3)) * 1.27, 0.2, (Math.floor(i / 3) - 1.5) * 1.3 - 0.12);
      g.userData = { food, halo, on: false, y: 0, v: 0, gone: 0 }; g.add(plate, food, halo); carpet.add(g); return g;
    });
    scene.add(carpet);

    // The dove that carries the weekly letter
    const white = soft.clone(); white.emissive.set("#fff6ea"); white.emissiveIntensity = 0.28;
    const dove = new T.Group(), wingG = (s) => { const w = new T.Shape(); w.moveTo(0, -0.16); w.quadraticCurveTo(0.5, -0.32, 1.05, 0.02); w.quadraticCurveTo(0.6, 0.12, 0.42, 0.34); w.quadraticCurveTo(0.2, 0.3, 0, 0.26); return new T.Mesh(part(new T.ShapeGeometry(w, 8), "#fffdf8", [0, 0, 0], [PI / 2, 0, 0], [s, 1, 1]), white); };
    const wingL = wingG(-1), wingR = wingG(1);
    dove.add(mesh([part(ball(0.24), "#fffdf8", [0, 0, 0], [-0.12, 0, 0], [0.78, 0.78, 1.85]), part(ball(0.13), "#fffdf8", [0, 0.11, 0.36], [-0.7, 0, 0], [0.9, 0.9, 1.5]), part(ball(0.115), "#fffdf8", [0, 0.2, 0.47]), part(new T.ConeGeometry(0.036, 0.15, 7), "#f0a13a", [0, 0.185, 0.63], [PI / 2, 0, 0]), part(new T.ConeGeometry(0.2, 0.5, 5), "#e9e3f2", [0, 0.02, -0.52], [PI / 2, 0, 0], [1.3, 1, 0.25]), part(ball(0.024, 6, 5), "#2a1533", [0.085, 0.225, 0.535]), part(ball(0.024, 6, 5), "#2a1533", [-0.085, 0.225, 0.535])], white, false), wingL, wingR);
    const post = mesh([part(box(0.78, 0.5, 0.03), "#fffaf3"), part(new T.CircleGeometry(0.43, 3), "#f3dfc0", [0, 0.17, 0.018], [0, 0, -PI / 2], [0.55, 0.9, 1]), part(rod(0.09, 0.09, 0.03, 18), "#a8124a", [0, 0, 0.03], [PI / 2, 0, 0])], soft, false); post.position.set(0.02, -0.42, 0.1); post.rotation.y = -1; dove.add(post);
    scene.add(dove);

    // Birds and a fish
    const bw = new T.BufferGeometry(); bw.setAttribute("position", new T.Float32BufferAttribute([0, 0, -0.12, 0.75, 0, 0.06, 0, 0, 0.16], 3)); bw.computeVertexNormals();
    const birds = new T.InstancedMesh(bw, new T.MeshBasicMaterial({ color: "#ffffff", side: T.DoubleSide }), 14); birds.frustumCulled = false; scene.add(birds);
    const fish = mesh([part(ball(0.16), "#ffab3d", [0, 0, 0], [0, 0, 0], [0.55, 0.9, 1.7]), part(new T.ConeGeometry(0.13, 0.22, 4), "#f07f2e", [0, 0, 0.34], [-PI / 2, 0, 0], [0.4, 1, 1.3])], soft, false); scene.add(fish);

    // ---------- State ----------
    const W0 = { w: 1, h: 1, top: 0, bottom: 0 };
    let goalZ = 0, boatZ = 0, speed = 0, stage = 0, kept = 0, pan = 0, panTo = 0, orbit = 0, orbitTo = 0, tiltX = 0, tiltY = 0, turn = 0, turnTo = 0, wishAt = -9, hop = -9, letter = false, night = 0, busy = 2;
    let move = null, last = 0, slow = 0, counted = 0, onLabels = null, dead = false;
    const eye = V(), look = V(), e0 = V(), l0 = V(), tmp = V(), bpos = V();
    let wideTray = false, far0 = 130, keyPower = 0, skyPower = 0;

    function fit(w, h) {
      const t = Math.tan((camera.fov * PI) / 360), open = max(0.3, (W0.h - W0.top - W0.bottom) / W0.h);
      return max(h / 2 / (t * open), w / 2 / (t * camera.aspect));
    }
    /** Where the camera stands and looks for each place. */
    const PLACES = {
      today: () => ({ at: tmp.set(0, 2.45, -0.2).add(bpos), dir: V(sin(0.34 + orbit), 0.19 + abs(orbit) * 0.05, cos(0.34 + orbit)), size: [5, 7.1], fog: 130 }),
      weigh: () => ({ at: tmp.copy(wheel.position).applyMatrix4(boat.matrixWorld), dir: V(sin(boat.rotation.y) , 0.26, cos(boat.rotation.y)), size: [1.85, 1.85], fog: 130 }),
      food: () => ({ at: tmp.copy(carpet.position).add(V(0, 0.2, 0.1)), dir: V(0, 1, 0.36), size: wideTray ? [6, 4.5] : [4.6, 5.9], fog: 190 }),
      journey: () => ({ at: tmp.set(bend(pan) * 0.8, 0.5, pan), dir: V(0, 1, 0.72), size: [17.5, 17], fog: 260 }),
      letter: () => ({ at: tmp.copy(dove.position), dir: V(0.12, -0.1, 1), size: [2.9, 1.9], fog: 130 }),
      sky: () => ({ at: tmp.set(3, 9, -12).add(bpos), dir: V(-0.25, 0.22, 1), size: [15, 15], fog: 130 }),
    };
    function aim(name, e, l) { const p = PLACES[name](); l.copy(p.at); e.copy(p.dir).normalize().multiplyScalar(fit(...p.size)).add(p.at); return p.fog; }

    const cur = { c: {}, power: 0, glow: 0, env: 0 };
    let moodTo = null, moodT = 1;
    const fields = ["top", "mid", "low", "sun", "light", "deep", "shallow", "hs", "hg"];
    const read = (m) => ({ c: Object.fromEntries(fields.map((f) => [f, new T.Color(f === "hs" ? m.hemi[0] : f === "hg" ? m.hemi[1] : m[f])])), dir: V(...m.dir).normalize(), power: m.power, hemi: m.hemi[2], glow: m.glow, night: m.night, env: m.env });
    let from = null, to = null;
    function applyMood(t) {
      const mixN = (k) => from[k] + (to[k] - from[k]) * t, c = {};
      for (const f of fields) c[f] = from.c[f].clone().lerp(to.c[f], t);
      for (const k of ["top", "mid", "low", "sun"]) U[k].value.copy(c[k]);
      U.dir.value.copy(from.dir).lerp(to.dir, t).normalize(); night = U.night.value = mixN("night");
      mu.deep.value.copy(c.deep); mu.shallow.value.copy(c.shallow);
      scene.fog.color.copy(c.low).lerp(c.mid, 0.25); mu.fogColor.value.copy(scene.fog.color);
      sunLight.color.copy(c.light); keyPower = mixN("power"); hemi.color.copy(c.hs); hemi.groundColor.copy(c.hg); skyPower = mixN("hemi");
      fine.envMapIntensity = metal.envMapIntensity = tray.material.envMapIntensity = mixN("env");
      glowM.opacity = mixN("glow"); windows.material.color.set("#4a3040").lerp(new T.Color("#ffd27a"), clamp(night * 1.4));
      giza.material.color.copy(c.low).lerp(c.top, 0.32 + night * 0.3); cloudMat.opacity = 0.92 - night * 0.6;
      sail.material.emissiveIntensity = 0.3 - night * 0.05;
    }

    function quality() {
      gl.setPixelRatio(min(devicePixelRatio || 1, [1, 1.4, 2][tier]));
      gl.shadowMap.enabled = sunLight.castShadow = tier > 0;
      if (W0.w > 1) gl.setSize(W0.w, W0.h, false);
      scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    }
    function project(p) { tmp.copy(p).project(camera); return [(tmp.x * 0.5 + 0.5) * W0.w, (0.5 - tmp.y * 0.5) * W0.h, tmp.z < 1]; }

    function draw(ms) {
      if (dead) return;
      requestAnimationFrame(draw);
      if (document.hidden) { last = ms; return; }
      const active = move || busy > 0 || place === "journey" || place === "weigh";
      if (ms - last < (active ? 14 : 30)) return;
      const raw = (ms - last) / 1000, dt = min(raw, 0.05), t = still ? 0 : (clock.value += dt), k = (s) => (still ? 1 : 1 - exp(-dt * s));
      last = ms; frame++; busy = max(0, busy - dt);
      // Step the quality down when the phone cannot keep up.
      if (active && raw < 0.4 && tier) { slow += raw; if (++counted === 50) { if (slow / 50 > 0.03) { tier--; localStorage.setItem("tier", tier); quality(); } slow = counted = 0; } }
      if (moodT < 1) { moodT = min(1, moodT + min(raw, 0.12) / 1.6); applyMood(ease(moodT)); }

      // Boat
      const before = boatZ; boatZ += (goalZ - boatZ) * k(0.9); speed += ((abs(boatZ - before) / max(dt, 0.001)) * 0.5 + 0.35 - speed) * k(3);
      const jump = clamp((t - hop) / 0.9), up = jump < 1 ? sin(jump * PI) * 0.45 : 0;
      boat.position.set(bend(boatZ), 0.12 + sin(t * 1.3) * 0.05 + up, boatZ);
      boat.rotation.set(sin(t * 0.9) * 0.022, atan(slope(boatZ)) - 0.34, sin(t * 1.1) * 0.035 + (jump < 1 ? sin(jump * PI * 2) * 0.12 : 0));
      bpos.set(boat.position.x, 0, boatZ); boat.updateMatrixWorld();
      const pa = sg.attributes.position.array, gust = 0.5 + 0.1 * sin(t * 0.9) + min(speed * 0.07, 0.35);
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = i / N, v = j / N; pa[(i * (N + 1) + j) * 3] = gust * 1.5 * sin(PI * u) ** 0.8 * sin(PI * v ** 0.85) * (1 - v * 0.35) + 0.03 * sin(t * 5 + v * 9 + u * 5) * v; }
      sg.attributes.position.needsUpdate = true; if (frame % 2) sg.computeVertexNormals();
      turn += (turnTo - turn) * k(14); wheel.rotation.z = turn; boatLamp.rotation.z = sin(t * 1.5) * 0.12;
      puss.rotation.y = sin(t * 0.35) * 0.7; her.rotation.z = sin(t * 0.8) * 0.02;
      mu.boat.value.set(bpos.x, boatZ, -boat.rotation.y - 0.2, min(1, speed));
      mu.ripple.value.z += dt;

      // Lanterns
      const n = min(kept, MAX); lf.count = lg.count = n;
      for (let i = 0; i < n; i++) {
        let x, z; const s = i % 2 ? 1 : -1, r = (i * 0.618) % 1;
        if (i < 7) { z = boatZ - 1.5 - i * 1.7; x = bend(z) + s * (1.7 + r * 1.1); } else { z = boatZ + 2.5 + ((i - 7) / max(6, n - 7)) * max(12, 4 - boatZ); x = bend(z) + s * (0.9 + r * 2.2); }
        const y = 0.02 + sin(t * 1.2 + i * 2) * 0.03;
        m4.compose(tmp.set(x, y, z), q.setFromEuler(eul.set(sin(t + i) * 0.06, i, cos(t * 0.8 + i) * 0.06)), V(1.25, 1.25, 1.25)); lf.setMatrixAt(i, m4); lg.setMatrixAt(i, m4); glowAt.set([x, y + 0.2, z], i * 3);
      }
      lf.instanceMatrix.needsUpdate = lg.instanceMatrix.needsUpdate = true;
      const wt = t - wishAt; wish.visible = wt < 5;
      if (wish.visible) { const g = clamp(wt / 5); wish.position.set(bpos.x + 0.3 + sin(wt * 1.4) * 0.35, 1 + ease(g) * 9 + wt * 0.4, boatZ + 0.6 - g * 5); wish.scale.setScalar(1.9 * min(1, wt * 3) * (1 - clamp(g * 4 - 3))); }
      const lamp = boatLamp.getWorldPosition(tmp); glowAt.set([lamp.x, lamp.y + 0.15, lamp.z], n * 3);
      glowAt.set(wish.visible ? [wish.position.x, wish.position.y + 0.3, wish.position.z] : [0, -50, 0], n * 3 + 3);
      glowG.setDrawRange(0, n + 2); glowG.attributes.position.needsUpdate = true;

      // Carpet, dove, birds, fish, clouds
      carpet.visible = place === "food" || !!(move && move.from === "food"); carpet.position.set(bpos.x, 24 + sin(t * 0.8) * 0.12, boatZ - 5); carpet.rotation.set(sin(t * 0.6) * 0.012, wideTray ? PI / 2 : 0, sin(t * 0.7) * 0.02);
      if (carpet.visible) {
        const cp = cg.attributes.position.array;
        for (let i = 0; i < cp.length; i += 3) { const x = flat[i], z = flat[i + 2], edge = max(0, abs(z) - 2.6) + max(0, abs(x) - 1.9) * 0.6; cp[i + 1] = edge * 0.34 * sin(t * 2.2 + z * 1.4 + x * 0.9) - edge * 0.06; }
        cg.attributes.position.needsUpdate = true; if (frame % 2) cg.computeVertexNormals();
        tassel.position.y = 0.1 * sin(t * 2.2 + 5);
        for (const d of dishes) {
          const s = d.userData, want = s.on ? 0.42 : 0;
          s.v += ((want - s.y) * 120 - s.v * 9) * dt; s.y += s.v * dt; if (still) s.y = want;
          s.food.position.y = 0.03 + s.y; s.food.rotation.y += ((s.on ? 1 : 0) * 1.3 * dt); if (!s.on) s.food.rotation.y *= 1 - k(5);
          if (s.gone > 0) { s.gone -= dt; const g = clamp(1 - s.gone / 1.1); s.food.position.y += g * 3.4; s.food.rotation.y += dt * 14; s.food.scale.setScalar(max(0.001, 1 - g * g)); if (s.gone <= 0) { s.food.position.y = 0.03; s.v = 5; } }
          else { const z = s.food.scale.x; s.food.scale.setScalar(z + (1 - z) * k(7)); }
          s.halo.visible = s.on; s.halo.scale.setScalar(1 + sin(t * 4) * 0.025);
        }
      }
      dove.visible = place === "letter" || !!(move && move.from === "letter"); dove.position.set(bpos.x + 1 + sin(t * 0.7) * 0.18, 11 + sin(t * 2.6) * 0.1, boatZ - 3); dove.rotation.set(-0.1, 1.02 + sin(t * 0.5) * 0.22, sin(t * 0.7) * 0.08); post.visible = letter;
      const flap = sin(t * 7) * 0.62 + 0.2; wingL.rotation.z = -flap; wingR.rotation.z = flap; wingL.position.y = wingR.position.y = 0.08;
      for (let i = 0; i < 7; i++) { const a = t * 0.13, ox = (i - 3) * 1.5, bx = bpos.x + sin(a) * 17 + ox, by = 10.5 + abs(i - 3) * -0.35 + sin(t * 0.4 + i) * 0.3, bz = boatZ - 22 + abs(i - 3) * 1.1, f = sin(t * 5 + i) * 0.55;
        for (const s of [0, 1]) birds.setMatrixAt(i * 2 + s, m4.compose(tmp.set(bx, by, bz), q.setFromEuler(eul.set(0, s ? PI : 0, f)), V(1, 1, s ? -1 : 1))); }
      birds.instanceMatrix.needsUpdate = true;
      const ft = (t % 9) - 5, fz = boatZ - 2.2 - (Math.floor(t / 9) % 3) * 1.3, fx = bend(fz) + 1.9; fish.visible = ft > 0 && ft < 1.1;
      if (fish.visible) { const g = ft / 1.1; fish.position.set(fx, sin(g * PI) * 1.15 - 0.15, fz + 0.9 - g * 1.8); fish.rotation.x = (0.5 - g) * 2.2; fish.userData.wet = 1; }
      else if (fish.userData.wet) { fish.userData.wet = 0; mu.ripple.value.set(fx, fz - 0.9, 0); }
      cloudAt.forEach(([x, y, z, s], i) => clouds.setMatrixAt(i, m4.compose(tmp.set(((x + t * 0.25 + 60) % 120) - 60, y, z + boatZ), q.identity(), V(s, s, s)))); clouds.instanceMatrix.needsUpdate = true;
      giza.position.z = boatZ * 0.55 - 96;
      stops.forEach((m, i) => { const s = i === stage ? 1.3 + sin(t * 1.8) * 0.025 : 1.15; m.scale.setScalar(m.scale.x + (s - m.scale.x) * k(4)); }); beacon.position.copy(stops[stage].position).y = 4.6;

      // Camera
      if (!move || place === "journey") pan += (panTo - pan) * k(6);
      orbit += (orbitTo - orbit) * k(7);
      let fog = aim(place, eye, look);
      if (move) {
        move.t = min(1, move.t + min(raw, 0.12) / move.long); const g = ease(move.t);
        eye.lerpVectors(e0, tmp.copy(eye), g); look.lerpVectors(l0, tmp.copy(look), g); eye.y += sin(PI * g) * move.arc; fog = far0 + (fog - far0) * g;
        if (move.t === 1) move = null;
      }
      sunLight.intensity = keyPower * (place === "food" ? 0.5 : 1); hemi.intensity = skyPower * (place === "food" ? 0.72 : 1);
      const sway = place === "food" || place === "journey" ? 0.35 : 0.7, reach = eye.distanceTo(look) * 0.05 * sway;
      camera.position.copy(eye); camera.position.x += (tiltX + sin(t * 0.23) * 0.25) * reach; camera.position.y = max(0.55, camera.position.y + (tiltY + sin(t * 0.31) * 0.2) * reach);
      camera.lookAt(look); scene.fog.near = fog * 0.3; scene.fog.far = fog; mu.fogEnd.value = fog;
      sky.position.copy(camera.position); camera.updateMatrixWorld();
      mu.mirror.value = tier > 0 && place !== "food" && place !== "letter" ? 1 : 0;
      const focus = place === "food" ? carpet.position : place === "journey" ? look : bpos, r = place === "journey" ? 17 : place === "food" ? 4.6 : 9, sc2 = sunLight.shadow.camera;
      sunLight.target.position.copy(focus); if (place === "food") sunLight.position.set(-0.45, 1, -0.35); else sunLight.position.set(U.dir.value.x > 0 ? 0.75 : -0.6, 0.8, 0.55); sunLight.position.normalize().multiplyScalar(40).add(focus);
      if (sc2.right !== r) { sc2.left = sc2.bottom = -r; sc2.right = sc2.top = r; sc2.near = 5; sc2.far = 90; sc2.updateProjectionMatrix(); }
      gl.render(scene, camera);
      if (onLabels) onLabels(place, move ? ease(move.t) : 1);
    }

    const api = {
      get stats() { return { tier, place, calls: gl.info.render.calls, tris: gl.info.render.triangles, ms: slow / max(1, counted) }; },
      resize(w, h, top, bottom) {
        Object.assign(W0, { w, h }); camera.aspect = w / h; camera.fov = w > h ? 34 : 42; api.inset(top, bottom, true); gl.setSize(w, h, false);
      },
      /** Keep the subject in the free area between the title and the sheet. */
      inset(top, bottom) { W0.top = top; W0.bottom = bottom; wideTray = W0.w / max(1, W0.h - top - bottom) > 0.95; camera.setViewOffset(W0.w, W0.h, 0, (bottom - top) / 2, W0.w, W0.h); busy = 1; },
      mood(name, instant) { const next = read(MOODS[name]); if (moodTo === name) return; moodTo = name; from = to || next; to = next; moodT = instant || still ? 1 : 0; applyMood(moodT); busy = 2; },
      go(name, long) {
        if (name === place && !move) return;
        e0.copy(eye); l0.copy(look); far0 = scene.fog.far;
        if (name === "journey") { pan = panTo = clamp(boatZ - 5, -108, 0); }
        const from = place; orbitTo = 0; place = name; aim(name, eye, look);
        move = still ? null : { from, t: 0, long: long || clamp(0.9 + e0.distanceTo(eye) * 0.018, 1, 1.9), arc: name === "weigh" ? 0.6 : 0 };
        eye.copy(e0); look.copy(l0); busy = 2;
      },
      intro() { place = "sky"; aim("sky", eye, look); api.go("today", 2.8); },
      progress(i, part, days, instant) { stage = i; kept = days; goalZ = stopZ(i) + GAP * (1 - 0.82 * clamp(part)) - 0.4; if (instant || still) boatZ = goalZ; busy = 5; },
      letter(on) { letter = on; },
      wheel(angle) { turnTo = angle; busy = 1; },
      dish(i, on) { const s = dishes[i].userData; s.on = on; if (on) s.v = 3.5; busy = 1.5; },
      serve() { dishes.forEach((d) => { if (d.userData.on) { d.userData.on = false; d.userData.gone = 1.1; } }); busy = 2.5; },
      lantern() { wishAt = clock.value; busy = 5; },
      cheer() { hop = clock.value; mu.ripple.value.set(bpos.x, boatZ, 0); busy = 3; },
      orbit(dx) { orbitTo = clamp(orbitTo - dx * 0.006, -1.5, 1.2); busy = 1; }, orbitEnd() { orbitTo = 0; busy = 1.5; },
      pan(dy) { panTo = clamp(panTo - dy * 0.07, -108, 0); },
      focus(i) { panTo = clamp(stopZ(i) + 2, -108, 0); },
      tilt(x, y) { tiltX += (x - tiltX) * 0.12; tiltY += (y - tiltY) * 0.12; },
      tap(x, y) {
        const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2((x / W0.w) * 2 - 1, 1 - (y / W0.h) * 2), camera);
        if (ray.intersectObject(boat, true).length) return api.cheer();
        const hit = ray.ray.intersectPlane(new T.Plane(V(0, 1, 0), 0), V()); if (hit && abs(hit.x - bend(hit.z)) < HALF) { mu.ripple.value.set(hit.x, hit.z, 0); busy = 2; }
      },
      labels(fn) { onLabels = fn; },
      dishAt: (i) => { const d = dishes[i]; return [project(d.getWorldPosition(V())), project(d.getWorldPosition(V()).add(V(0.62, 0, 0.62)))]; },
      stopAt: (i) => project(stops[i].position.clone().add(V(0, 0.2, 1.7))),
      wheelAt: () => project(wheel.getWorldPosition(V())),
    };
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    quality();
    requestAnimationFrame((ms) => { last = ms; draw(ms + 40); });
    return api;
  },
};
