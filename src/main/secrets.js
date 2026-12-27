// API keys for the voice and AI providers the user brings (ElevenLabs, Fish
// Audio, OpenAI, ...). Stored encrypted with Windows (Electron safeStorage)
// in %APPDATA%/Conversia/secrets.bin, separate from settings.json.
// Keys never leave this PC except to the provider they belong to, are never
// sent to the Conversia server and never synced to the web app. The settings
// window only ever sees a masked hint ("••••1a2b").
const fs = require("fs");
const path = require("path");
const { app, safeStorage } = require("electron");

const NAMES = ["openai", "anthropic", "gemini", "openrouter", "custom", "elevenlabs", "fishaudio"];

let cache = null;
const file = () => path.join(app.getPath("userData"), "secrets.bin");

function load() {
  if (cache) return cache;
  cache = {};
  try {
    const bytes = fs.readFileSync(file());
    const data = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(bytes) : bytes.toString("utf8");
    const parsed = JSON.parse(data);
    for (const n of NAMES) if (typeof parsed[n] === "string") cache[n] = parsed[n];
  } catch {
    /* none saved yet */
  }
  return cache;
}

function save() {
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    const data = JSON.stringify(cache || {});
    fs.writeFileSync(file(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(data) : Buffer.from(data, "utf8"));
  } catch (e) {
    console.error("secrets save failed", e);
  }
}

const get = (name) => load()[name] || "";

function set(name, value) {
  if (!NAMES.includes(name)) return false;
  const v = String(value || "").trim().slice(0, 400);
  load();
  if (v) cache[name] = v;
  else delete cache[name];
  save();
  return true;
}

/** { openai: "••••1a2b", ... } for keys that are set. */
function masked() {
  const out = {};
  for (const [n, v] of Object.entries(load())) out[n] = v.length > 8 ? `••••${v.slice(-4)}` : "••••";
  return out;
}

function clear() {
  cache = {};
  try {
    fs.rmSync(file(), { force: true });
  } catch {
    /* ignore */
  }
}

module.exports = { NAMES, get, set, masked, clear };
