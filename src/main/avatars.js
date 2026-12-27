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

// The 8 avatars of Conversia Assistant, in the order the landing page
// (conversia.digital/assistant) shows them: anime first, then the white-dress
// Conversia 3D trio, then Ready Player Me. Keep ids, names and files in step
// with Conversia-Frontend/src/lib/assistant/catalog.ts (the id is shared
// through the user's account).
// zoom/top: Live2D framing (model height in window heights, top offset).
// group: picker section. trait: one line shown under the name.
const CATALOG = [
  { id: "fuxuan", type: "live2d", group: "anime", name: "Fu Xuan", trait: "Bijak dan tenang", remote: "live2d-models/fuxuan/fuxuan.model3.json", sizeMB: 29, zoom: 1.55, top: 0.15 },
  { id: "icegirl", type: "live2d", group: "anime", name: "Ice Girl", trait: "Lembut dan sabar", remote: "live2d-models/IceGirl/IceGIrl Live2D/IceGirl.model3.json", sizeMB: 21, zoom: 1.75, top: 0.14 },
  { id: "mao_pro", type: "live2d", group: "anime", name: "Mao", trait: "Usil dan kreatif", bundled: "assets/live2d/mao_pro/mao_pro.model3.json", sizeMB: 9, zoom: 1.45, top: 0.16 },
  { id: "real_luna", type: "3d", rig: "eve", real: true, group: "3d", name: "Luna", trait: "Kalem dan rapi", remote: EVE + "white-dress-base0.glb", sizeMB: 43 },
  { id: "real_nova", type: "3d", rig: "eve", real: true, group: "3d", name: "Nova", trait: "Ceria dan sigap", remote: EVE + "white-dress-base1.glb", sizeMB: 44 },
  { id: "real_iris", type: "3d", rig: "eve", real: true, group: "3d", name: "Iris", trait: "Ramah dan teliti", remote: EVE + "white-dress-base2.glb", sizeMB: 27 },
  { id: "girl6", type: "3d", rig: "rpm", group: "rpm", name: "Mia", trait: "Rajin dan to the point", remote: "models/girl6.glb", sizeMB: 3 },
  { id: "girl3", type: "3d", rig: "rpm", group: "rpm", name: "Sophia", trait: "Energik dan cekatan", remote: "models/girl3.glb", sizeMB: 3 },
];

const GROUPS = { anime: "Anime 2D", "3d": "Conversia 3D", rpm: "Ready Player Me" };

const DEFAULT_ID = "mao_pro";
const cacheRoot = () => path.join(app.getPath("userData"), "avatars");
const byId = (id) => CATALOG.find((a) => a.id === id);
const doneMarker = (id) => path.join(cacheRoot(), id, ".complete");

function isInstalled(a) {
  if (a.bundled) return true;
  if (!fs.existsSync(doneMarker(a.id))) return false;
  // The main file must be there too: in 1.0 "Luna" and "Nova" pointed at each
  // other's model, so an old cache may hold the wrong one.
  if (!fs.existsSync(path.join(cacheRoot(), a.id, ...a.remote.split("/")))) return false;
  if (a.type === "3d") return fs.existsSync(doneMarker(packOf(a).marker));
  return true;
}

const ROOT = path.join(__dirname, "..", "..");
function thumbFor(a) {
  const rel = `assets/thumbs/${a.id}.webp`;
  return fs.existsSync(path.join(ROOT, rel)) ? `conversia-app://bundle/${rel}` : null;
}

function list() {
  const selected = current().id;
  return CATALOG.map((a) => ({
    id: a.id,
    type: a.type,
    real: !!a.real,
    name: a.name,
    trait: a.trait,
    group: a.group,
    groupLabel: GROUPS[a.group],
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

/** Finds an avatar by spoken name ("ice girl", "luna", "fu xuan"). */
function byName(name) {
  const n = String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!n) return null;
  return CATALOG.find((a) => a.name.toLowerCase().replace(/[^a-z0-9]/g, "") === n || a.id.replace(/[^a-z0-9]/g, "") === n) ||
    CATALOG.find((a) => n.includes(a.name.toLowerCase().replace(/[^a-z0-9]/g, ""))) || null;
}

module.exports = { CATALOG, GROUPS, DEFAULT_ID, byName, list, current, definition, install, remove, resolveCachePath, byId, isInstalled };
