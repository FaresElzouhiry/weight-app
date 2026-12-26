// node build.mjs         -> writes worker.js (the single file to paste into Cloudflare)
//                           and the app folder (static copy for GitHub Pages, without reminders)
// node build.mjs serve   -> also runs it on http://localhost:8787 for testing
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { crc32, deflateSync } from "node:zlib";
import { buildSync } from "esbuild";

const src = (name) => readFileSync(new URL("src/" + name, import.meta.url), "utf8");

// ---------- Icons: a white felucca, drawn in code ----------
function png(size, full) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const boat = (x, y) => {
    const t = (0.6 - y) / 0.42; // 0 at the foot of the sail, 1 at its peak
    if (t > 0 && t < 1 && x > 0.25 + 0.35 * t && x < 0.68 - 0.08 * t * t) return t > 0.62 ? 2 : 1;
    return y > 0.645 && ((x - 0.49) / 0.29) ** 2 + ((y - 0.645) / 0.13) ** 2 < 1 ? 1 : 0;
  };
  const inBoat = (x, y) => (boat(x, y) ? 1 : 0), mix = (a, b, f) => a.map((c, i) => c + (b[i] - c) * f);
  const scene = (x, y) => { // sunset sky, sun, river
    const part = boat(x, y);
    if (part) return part === 2 ? [168, 18, 74] : [255, 250, 243];
    if (y > 0.7) return mix([212, 106, 118], [67, 35, 94], (y - 0.7) / 0.3);
    if ((x - 0.62) ** 2 + (y - 0.46) ** 2 < 0.045) return [255, 226, 130];
    return y < 0.4 ? mix([59, 42, 120], [207, 91, 124], y / 0.4) : mix([207, 91, 124], [255, 179, 94], (y - 0.4) / 0.3);
  };
  const raw = Buffer.alloc((size * 4 + 1) * size), S = 4;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let hit = 0, rgb = [0, 0, 0];
    for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) {
      const u = (x + (a + 0.5) / S) / size, v = (y + (b + 0.5) / S) / size;
      if (full) rgb = mix(rgb, scene(u, v), 1 / (a * S + b + 1)); else hit += inBoat(u, v);
    }
    const f = hit / (S * S), at = y * (size * 4 + 1) + 1 + x * 4;
    const px = full ? [...rgb.map(Math.round), 255] : [255, 255, 255, Math.round(255 * f)];
    raw.set(px, at);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}

const world = buildSync({ entryPoints: [new URL("src/world.js", import.meta.url).pathname.replace(/^\/(\w:)/, "$1")], bundle: true, minify: true, format: "iife", target: "es2020", legalComments: "none", write: false }).outputFiles[0].text;
const font = (path) => ({ type: "font/woff2", base64: readFileSync(new URL("node_modules/@fontsource" + path, import.meta.url)).toString("base64") });
const icon = (size, purpose) => ({ src: `icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose });
// Shown by Android in its install window.
const SHOTS = [1, 2, 3].filter((n) => existsSync(new URL(`src/shot-${n}.jpg`, import.meta.url)));
const js = "text/javascript; charset=utf-8", image = "image/png";
const files = {
  "/": { type: "text/html; charset=utf-8", text: src("index.html") },
  "/style.css": { type: "text/css; charset=utf-8", text: src("style.css") },
  "/core.js": { type: js, text: src("core.js") },
  "/world.js": { type: js, text: world },
  "/app.js": { type: js, text: src("app.js") },
  "/manifest.webmanifest": { type: "application/manifest+json", text: JSON.stringify({
    id: "./", name: "متابعة الوزن", short_name: "وزني", lang: "ar", dir: "rtl", start_url: "./", scope: "./", display: "standalone",
    background_color: "#8fd2dd", theme_color: "#3fa9d0",
    categories: ["health", "lifestyle"], orientation: "any",
    screenshots: SHOTS.map((n) => ({ src: `shot-${n}.jpg`, sizes: "585x1266", type: "image/jpeg", form_factor: "narrow" })),
    shortcuts: [["سجلي الوزن", "weigh"], ["سجلي الأكل", "food"], ["خريطة الرحلة", "journey"]].map(([name, go]) => ({ name, url: "./?go=" + go, icons: [icon(192, "any")] })),
    icons: [icon(192, "any"), icon(512, "any"), icon(512, "maskable")] }) },
  "/icon-192.png": { type: image, base64: png(192, true) },
  "/icon-512.png": { type: image, base64: png(512, true) },
  "/icon-180.png": { type: image, base64: png(180, true) },
  "/baloo-ar.woff2": font("-variable/baloo-bhaijaan-2/files/baloo-bhaijaan-2-arabic-wght-normal.woff2"),
  "/baloo-la.woff2": font("-variable/baloo-bhaijaan-2/files/baloo-bhaijaan-2-latin-wght-normal.woff2"),
  ...Object.fromEntries(SHOTS.map((n) => [`/shot-${n}.jpg`, { type: "image/jpeg", base64: readFileSync(new URL(`src/shot-${n}.jpg`, import.meta.url)).toString("base64") }])),
  "/badge.png": { type: image, base64: png(96) },
};
const version = createHash("sha256").update(JSON.stringify(files) + src("sw.js")).digest("hex").slice(0, 10);
files["/sw.js"] = { type: js, text: src("sw.js").replace("__VERSION__", version) };

const out = new URL("worker.js", import.meta.url);
writeFileSync(out, `// Built by build.mjs. Edit the files in src, then build again.\n${src("core.js")}\nconst FILES = ${JSON.stringify(files)};\n${src("server.js")}`);

mkdirSync(new URL("app/", import.meta.url), { recursive: true });
for (const [path, file] of Object.entries(files)) {
  const target = new URL("app/" + (path === "/" ? "index.html" : path.slice(1)), import.meta.url);
  if (file.base64) writeFileSync(target, Buffer.from(file.base64, "base64"));
  else writeFileSync(target, path === "/" ? file.text.replace("<html ", "<html data-no-reminders ") : file.text);
}
console.log("worker.js and app built, version", version);

if (process.argv[2] === "serve") {
  const { default: worker } = await import(out);
  const data = new Map();
  const env = { KV: {
    get: async (k, type) => (data.has(k) ? (type === "json" ? JSON.parse(data.get(k)) : data.get(k)) : null),
    put: async (k, v) => void data.set(k, v),
    delete: async (k) => void data.delete(k),
    list: async ({ prefix }) => ({ keys: [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
  } };
  createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    const r = await worker.fetch(new Request("http://localhost:8787" + req.url, {
      method: req.method, headers: req.headers, body: parts.length ? Buffer.concat(parts) : undefined }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
  }).listen(8787, "127.0.0.1", () => console.log("http://localhost:8787"));
}
