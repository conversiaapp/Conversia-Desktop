// Persistent user settings, stored in %APPDATA%/Conversia/settings.json.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");

const defaultsFile = path.join(__dirname, "..", "..", "config.default.json");

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

const CONFIG_VERSION = 2;

const BUILT_IN = {
  configVersion: CONFIG_VERSION,
  backendUrl: "https://api.conversia.digital",
  frontendUrl: "https://app.conversia.digital",
  assetsUrl: "https://app.conversia.digital", // where avatar files are downloaded from
  voiceReplies: true, // speak replies aloud
  cloudVoice: true, // use Conversia TTS; off = Windows voices
  language: "id", // speech recognition hint
  voiceStyle: "cute", // "cute" (cewek lucu) | "natural"
  voiceName: "nova", // Conversia cloud voice: nova | shimmer | coral
  avatarScale: 1,
  avatarId: "mao_pro",
  launchAtStartup: false,
  hotkey: "CommandOrControl+Shift+Space",
  companionBounds: null,
  firstRunDone: false,
  sharedUpdatedAt: null, // server time of the last synced shared settings (sync.js)
  sharedDirty: false, // shared settings changed while they could not be uploaded
};

let cache = null;

function file() {
  return path.join(app.getPath("userData"), "settings.json");
}

function cleanUrl(u, fallback) {
  try {
    const url = new URL(String(u));
    if (url.protocol !== "http:" && url.protocol !== "https:") return fallback;
    return url.toString().replace(/\/$/, "");
  } catch {
    return fallback;
  }
}

// Version 1 defaulted to localhost:5555/5173, which on many PCs is another
// app (e.g. a different Vite project). Move those users to production.
const OLD_LOCAL = { backendUrl: "http://localhost:5555", frontendUrl: "http://localhost:5173" };

function get() {
  if (!cache) {
    const defaults = { ...BUILT_IN, ...readJson(defaultsFile) };
    const saved = readJson(file());
    if ((saved.configVersion || 1) < CONFIG_VERSION) {
      for (const k of Object.keys(OLD_LOCAL)) if (saved[k] === OLD_LOCAL[k]) delete saved[k];
      saved.configVersion = CONFIG_VERSION;
    }
    cache = { ...defaults, ...saved };
  }
  return cache;
}

function set(patch) {
  const cur = get();
  const next = { ...cur, ...patch };
  next.backendUrl = cleanUrl(next.backendUrl, cur.backendUrl);
  next.frontendUrl = cleanUrl(next.frontendUrl, cur.frontendUrl);
  next.assetsUrl = cleanUrl(next.assetsUrl, cur.assetsUrl);
  next.avatarScale = Math.min(2, Math.max(0.5, Number(next.avatarScale) || 1));
  next.language = /^[a-z]{2}$/.test(next.language) ? next.language : "id";
  next.voiceStyle = next.voiceStyle === "natural" ? "natural" : "cute";
  next.voiceName = ["nova", "shimmer", "coral"].includes(next.voiceName) ? next.voiceName : "nova";
  cache = next;
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(next, null, 2));
  } catch (e) {
    console.error("settings save failed", e);
  }
  return next;
}

module.exports = { get, set };
