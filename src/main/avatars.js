// Avatar catalog: the Live2D and 3D avatars of Conversia.
//
// Only Mao ships with the installer. The others are downloaded once from the
// Conversia web app (the same files it serves under /live2d-models and
// /models) into %APPDATA%/Conversia/avatars, then work offline.
// The companion page reads them as conversia-app://bundle/cache/<id>/...

const fs = require("fs");
const path = require("path");
const { app } = require("electron");
const settings = require("./settings");

// Shared animation files per 3D rig: Ready Player Me ("rpm") and the
// realistic "Eve" rig used by Conversia-Real.
const EVE = "models/eveAnimations/";
const ANIM_PACKS = {
  rpm: { marker: "_anim3d", sizeMB: 8, files: ["models/girlAnimations/animations.glb"] },
  eve: {
    marker: "_animEve",
    sizeMB: 6,
    files: ["animation-idle.glb", "animation-talking-move.glb", "animation-talking-stay.glb", "Greet1.glb", "Greet2.glb"].map((f) => EVE + f),
  },
};
const packOf = (a) => (a.type === "3d" ? ANIM_PACKS[a.rig || "rpm"] : null);

// zoom/top: Live2D framing (model height in window heights, top offset).
const CATALOG = [
  { id: "mao_pro", type: "live2d", name: "Mao", bundled: "assets/live2d/mao_pro/mao_pro.model3.json", sizeMB: 9, zoom: 1.45, top: 0.16 },
  { id: "shizuku", type: "live2d", name: "Shizuku", remote: "live2d-models/shizuku/runtime/shizuku.model3.json", sizeMB: 5, zoom: 0.78, top: 0.3 },
  { id: "icegirl", type: "live2d", name: "Ice Girl", remote: "live2d-models/IceGirl/IceGIrl Live2D/IceGirl.model3.json", sizeMB: 21, zoom: 1.75, top: 0.14 },
  { id: "fuxuan", type: "live2d", name: "Fu Xuan", remote: "live2d-models/fuxuan/fuxuan.model3.json", sizeMB: 29, zoom: 1.55, top: 0.15 },
  { id: "nicole", type: "live2d", name: "Nicole", remote: "live2d-models/nicole/Nicole.model3.json", sizeMB: 27, zoom: 1.5, top: 0.15 },
  ...[
    ["1", "Amelia"],
    ["2", "Isabella"],
    ["3", "Sophia"],
    ["4", "Olivia"],
    ["5", "Emma"],
    ["6", "Mia"],
    ["7", "Ava"],
    ["8", "Charlotte"],
    ["9", "Lily"],
    ["10", "Grace"],
    ["11", "Chloe"],
    ["12", "Ella"],
  ].map(([n, name]) => ({ id: `girl${n}`, type: "3d", name, remote: `models/girl${n}.glb`, sizeMB: 3 })),
  { id: "girl20", type: "3d", name: "Ella HD", remote: "models/girl20.glb", sizeMB: 18 },
  // Conversia-Real (realistic avatars of /chat/conversia-real).
  ...[
    ["luna", "Luna", "white-dress-base1.glb", 44],
    ["nova", "Nova", "white-dress-base0.glb", 43],
    ["iris", "Iris", "white-dress-base2.glb", 27],
    ["r0", "Rani", "uniform-complete-black1.glb", 26],
    ["r1", "Sari", "uniform-black1.glb", 22],
    ["r2", "Dewi", "uniform-brown1.glb", 22],
    ["r3", "Maya", "uniform-complete-brown1.glb", 26],
    ["r4", "Ayu", "fix.glb", 22],
    ["r5", "Tari", "red-uniform-complete-black1.glb", 23],
    ["r6", "Intan", "red-uniform-complete-brown1.glb", 23],
  ].map(([id, name, file, sizeMB]) => ({ id: `real_${id}`, type: "3d", rig: "eve", real: true, name, remote: EVE + file, sizeMB })),
];

const DEFAULT_ID = "mao_pro";
const cacheRoot = () => path.join(app.getPath("userData"), "avatars");
const byId = (id) => CATALOG.find((a) => a.id === id);
const doneMarker = (id) => path.join(cacheRoot(), id, ".complete");

function isInstalled(a) {
  if (a.bundled) return true;
  if (!fs.existsSync(doneMarker(a.id))) return false;
  if (a.type === "3d") return fs.existsSync(doneMarker(packOf(a).marker));
  return true;
}

const ROOT = path.join(__dirname, "..", "..");
function thumbFor(a) {
  const rel = `assets/thumbs/${a.id}.png`;
  return fs.existsSync(path.join(ROOT, rel)) ? `conversia-app://bundle/${rel}` : null;
}

function list() {
  const selected = current().id;
  return CATALOG.map((a) => ({
    id: a.id,
    type: a.type,
    real: !!a.real,
    name: a.name,
    sizeMB: a.sizeMB,
    installed: isInstalled(a),
    selected: a.id === selected,
    thumb: thumbFor(a),
  }));
}

function current() {
  const a = byId(settings.get().avatarId);
  return a && isInstalled(a) ? a : byId(DEFAULT_ID);
}

const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");

/** What the renderer needs to load an avatar. */
function definition(a = current()) {
  const base = "conversia-app://bundle";
  if (a.bundled) return { id: a.id, type: a.type, name: a.name, url: `${base}/${encodePath(a.bundled)}`, zoom: a.zoom, top: a.top };
  const url = `${base}/cache/${a.id}/${encodePath(a.remote)}`;
  return {
    id: a.id,
    type: a.type,
    name: a.name,
    url,
    rig: a.type === "3d" ? a.rig || "rpm" : undefined,
    animUrls: a.type === "3d" ? packOf(a).files.map((f) => `${base}/cache/${packOf(a).marker}/${encodePath(f)}`) : undefined,
    zoom: a.zoom,
    top: a.top,
  };
}

/** Maps conversia-app://bundle/cache/<...> to a file on disk (or null). */
function resolveCachePath(rel) {
  const file = path.normalize(path.join(cacheRoot(), rel));
  return path.relative(cacheRoot(), file).startsWith("..") ? null : file;
}

// ------------------------------------------------------------- download ----
// Avatar files come from the Conversia web app: production first, then the
// configured (possibly local) frontend.
function sources() {
  const s = settings.get();
  return [...new Set([s.assetsUrl, s.frontendUrl].filter(Boolean))];
}

async function fetchTo(remoteRel, destDir, onBytes, base) {
  const url = `${base}/${encodePath(remoteRel)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${remoteRel}`);
  const type = res.headers.get("content-type") || "";
  if (type.includes("text/html")) throw new Error(`Not found on server: ${remoteRel}`); // SPA fallback page
  const file = path.join(destDir, ...remoteRel.split("/"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(file, buf);
  onBytes?.(buf.length);
  return file;
}

// Files a Cubism model3.json points to. Only the moc and textures are
// required; some published models reference extras that were never shipped.
function live2dFiles(json) {
  const r = json.FileReferences || {};
  const required = [r.Moc, ...(r.Textures || [])].filter(Boolean);
  const optional = [r.Physics, r.Pose, r.DisplayInfo, r.UserData];
  for (const e of r.Expressions || []) optional.push(e.File);
  for (const group of Object.values(r.Motions || {})) for (const m of group) optional.push(m.File, m.Sound);
  return { required: [...new Set(required)], optional: [...new Set(optional.filter(Boolean))].filter((f) => !required.includes(f)) };
}

const inflight = new Map();

/** Downloads an avatar; onProgress(0..1). Resolves when it can be used. */
function install(id, onProgress) {
  const a = byId(id);
  if (!a) return Promise.reject(new Error("Unknown avatar"));
  if (isInstalled(a)) return Promise.resolve();
  if (inflight.has(id)) return inflight.get(id);

  const job = (async () => {
    const pack = packOf(a);
    const needPack = pack && !fs.existsSync(doneMarker(pack.marker));
    const total = (a.sizeMB + (needPack ? pack.sizeMB : 0)) * 1024 * 1024;
    let got = 0;
    const tick = (n) => {
      got += n;
      onProgress?.(Math.min(0.99, got / total));
    };
    const dir = path.join(cacheRoot(), a.id);

    let lastError = null;
    for (const base of sources()) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        got = 0;
        if (a.type === "3d") {
          if (!fs.existsSync(doneMarker(pack.marker))) {
            const animDir = path.join(cacheRoot(), pack.marker);
            for (const f of pack.files) await fetchTo(f, animDir, tick, base);
            fs.writeFileSync(doneMarker(pack.marker), new Date().toISOString());
          }
          await fetchTo(a.remote, dir, tick, base);
        } else {
          const entry = await fetchTo(a.remote, dir, tick, base);
          const json = JSON.parse(fs.readFileSync(entry, "utf8"));
          const baseRel = a.remote.split("/").slice(0, -1).join("/");
          const files = live2dFiles(json);
          for (const f of files.required) await fetchTo(`${baseRel}/${f}`, dir, tick, base);
          for (const f of files.optional) {
            await fetchTo(`${baseRel}/${f}`, dir, tick, base).catch(() => {});
          }
        }
        lastError = null;
        break;
      } catch (e) {
        lastError = e;
      }
    }
    if (lastError) throw lastError;
    fs.writeFileSync(doneMarker(a.id), new Date().toISOString());
    onProgress?.(1);
  })().finally(() => inflight.delete(id));

  inflight.set(id, job);
  return job;
}

function remove(id) {
  const a = byId(id);
  if (!a || a.bundled) return;
  fs.rmSync(path.join(cacheRoot(), a.id), { recursive: true, force: true });
}

module.exports = { CATALOG, list, current, definition, install, remove, resolveCachePath, byId, isInstalled };
