// Persistent user settings, stored in %APPDATA%/Conversia/settings.json.
//
// Every setting has a default that works without any setup (BUILT_IN). The
// file carries configVersion: when a new version adds settings, the defaults
// fill them in and older values are migrated, never lost.
// API keys are NOT stored here: see secrets.js.
const fs = require("fs");
const studio = require("./studio");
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

const CONFIG_VERSION = 3;

/** Options the settings window offers; also used to validate saved values. */
const OPTIONS = {
  sttProvider: ["conversia", "elevenlabs", "openai"],
  ttsProvider: ["conversia", "elevenlabs", "fishaudio", "openai", "windows"],
  llmProvider: ["conversia", "openai", "anthropic", "gemini", "openrouter", "ollama", "lmstudio", "custom"],
  personality: ["ceria", "kalem", "profesional", "pacar", "custom"],
  voiceStyle: ["cute", "natural"],
  // Conversia Cloud voices (backend services/voiceCatalog.js); shown as Mentari, Embun, Senja, ...
  voiceName: ["nova", "shimmer", "coral", "tirta", "langit", "bayu", "bara", "kirana", "aurora"],
  openaiVoice: ["nova", "shimmer", "coral", "alloy", "sage", "ballad"],
  historyDays: [0, 1, 7, 30],
  avatarIdle: ["always", "sleep", "hide"],
  breakEveryMin: [0, 30, 45, 60, 90, 120],
  // Shared with the web Talk page (backend AssistantSettingsController SHARED_KEYS)
  talkMode: ["chat", "language", "joke", "story", "teach", "homework", "assistant"],
  practiceLanguage: ["en", "zh", "ja", "ko", "id", "ar"],
  // Avatar Studio reply language (2026-12-31): follow the user, always one, or a mix
  replyLanguage: ["auto", "fixed", "mix"],
  mixLanguage: ["id", "en", "zh", "ja", "ko"],
  chattiness: ["quiet", "normal", "chatty"],
  world: ["home", "loft", "garden", "library", "beach"],
  // How much of the character shows (Avatar Studio > Look > Framing, 2026-12-31)
  framing: ["auto", "shoulders", "chest", "waist", "threeQuarter", "full"],
};

const DEFAULT_MODELS = {
  conversia: "",
  openai: "gpt-4o-mini",
  anthropic: "claude-haiku-5-5",
  gemini: "gemini-2.5-flash",
  openrouter: "openai/gpt-4o-mini",
  ollama: "qwen2.5:7b",
  lmstudio: "",
  custom: "",
};

const DEFAULT_CAPABILITIES = { pc: true, media: true, web: true, apps: true, files: true, power: true };

const BUILT_IN = {
  configVersion: CONFIG_VERSION,
  // ---- server & account
  backendUrl: "https://api.conversia.digital",
  frontendUrl: "https://app.conversia.digital", // where avatar files are downloaded from
  assetsUrl: "https://app.conversia.digital",
  // ---- avatar
  avatarId: "mao_pro",
  avatarScale: 1,
  followCursor: true,
  lockPosition: false,
  musicReact: true, // sway and show notes while the PC plays music (local loopback, never recorded)
  actionHud: true, // volume bar / "now playing" next to the avatar
  avatarIdle: "always", // when nobody uses it: "always" stays, "sleep" dozes in place, "hide" leaves the screen
  idleSeconds: 60, // how long without use before sleep/hide
  notifyViaAvatar: true, // timers and reminders appear in the avatar's bubble (off = Windows notification)
  showHotkey: "Alt+Shift+C", // show / hide the avatar
  breakEveryMin: 0, // remind to take a break after N minutes of continuous use (0 = off)
  weatherCity: "", // default city for "cuaca hari ini"
  companionBounds: null,
  hideOnFullscreen: true, // avatar and pets step aside while a full-screen video, game or presentation is in front
  // ---- desktop pets (Live2D sample animals that walk on the taskbar)
  pets: [], // ids from pets.CATALOG, at most 3
  petScale: 1,
  petChase: true, // run after the mouse when it moves near the taskbar
  petSleep: true, // nap when the PC is not used for 2 minutes
  petVisit: true, // sometimes walk over and sit next to the avatar
  petPats: {}, // id -> times patted (shown in Pengaturan > Pet)
  // ---- voice: listening (speech-to-text)
  sttProvider: "conversia",
  language: "id", // speech recognition hint and reply language
  hotkey: "CommandOrControl+Shift+Space",
  // ---- voice: speaking (text-to-speech)
  voiceReplies: true, // speak replies aloud
  ttsProvider: "conversia",
  cloudVoice: true, // false = Windows voices (kept in step with ttsProvider; synced to the web)
  voiceStyle: "cute", // Conversia voice: "cute" (cewek lucu) | "natural"
  voiceName: "nova", // Conversia Cloud voice id; "nova" is Mentari
  elevenVoiceId: "", // empty = first voice of the account
  elevenModel: "eleven_flash_v2_5",
  fishVoiceId: "", // Fish Audio reference_id; empty = default voice
  fishModel: "s1",
  openaiVoice: "nova",
  speechRate: 1, // 0.8 .. 1.3
  voiceVolume: 0.9, // 0.2 .. 1
  // ---- brain (LLM)
  llmProvider: "conversia",
  llmModels: { ...DEFAULT_MODELS },
  llmBaseUrls: { ollama: "http://localhost:11434", lmstudio: "http://localhost:1234", custom: "" },
  llmFallback: true, // when another provider fails, use Conversia (if signed in)
  personality: "ceria",
  customPersona: "",
  assistantName: "", // empty = the avatar's name
  userNickname: "", // what the avatar calls the user; empty = account name
  // ---- the web Talk page's behaviour (shared, synced with the account)
  talkMode: "chat", // what we do together: chat, language, joke, story, teach, homework, assistant
  practiceLanguage: "en", // language practised in the language mode
  replyLanguage: "fixed", // fixed = always one language (replyLanguages[0] or `language`); mix = replyLanguages; auto = the user's language
  mixLanguage: "en",
  proactive: true, // the avatar may start talking after a quiet while
  flirty: true, // light, wholesome flirting now and then (not with the professional personality)
  chattiness: "normal", // how often it does: quiet (never), normal, chatty
  greetOnOpen: true, // the avatar opens the chosen activity when the app starts
  world: "home", // the place the character lives in on the web (kept for sync; the desktop avatar has no background)
  // ---- the web Avatar Studio (shared, read-only here: edited on the web, see studio.js)
  aboutMe: "",
  memories: [],
  autoMemory: true, // the character adds and removes memories itself while chatting (brain/memory.js)
  framing: "auto", // how much of the character shows (companion window)
  knowledge: "",
  avoidTopics: "",
  routines: [],
  skills: {},
  routinesFired: {}, // device-only: { routineId: "YYYY-MM-DD" } so a routine fires once a day here
  // ---- agent
  agentEnabled: true, // multi-step tasks
  agentMaxSteps: 6,
  confirmRisky: true, // ask before power actions and overwriting files
  capabilities: { ...DEFAULT_CAPABILITIES },
  // ---- local folders the avatar may use: [{ path, mode: "read" | "write" }]
  folders: [],
  // ---- privacy
  historyDays: 7, // keep the conversation for N days (0 = forget on restart)
  // ---- app
  launchAtStartup: false,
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

const oneOf = (key, v, fallback) => (OPTIONS[key].includes(v) ? v : fallback);
const num = (v, lo, hi, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const text = (v, max) => String(v ?? "").slice(0, max);

// Version 1 defaulted to localhost:5555/5173, which on many PCs is another
// app (e.g. a different Vite project). Move those users to production.
const OLD_LOCAL = { backendUrl: "http://localhost:5555", frontendUrl: "http://localhost:5173" };

function migrate(saved) {
  const v = saved.configVersion || 1;
  if (v < 2) {
    for (const k of Object.keys(OLD_LOCAL)) if (saved[k] === OLD_LOCAL[k]) delete saved[k];
  }
  if (v < 3) {
    // 1.x had one switch for the voice: "Pakai suara Conversia".
    if (saved.cloudVoice === false) saved.ttsProvider = "windows";
  }
  saved.configVersion = CONFIG_VERSION;
  return saved;
}

function validate(next, cur) {
  next.backendUrl = cleanUrl(next.backendUrl, cur.backendUrl);
  next.frontendUrl = cleanUrl(next.frontendUrl, cur.frontendUrl);
  next.assetsUrl = cleanUrl(next.assetsUrl, cur.assetsUrl);
  next.avatarScale = num(next.avatarScale, 0.5, 2, 1);
  next.petScale = num(next.petScale, 0.6, 1.6, 1);
  next.hideOnFullscreen = next.hideOnFullscreen !== false;
  next.pets = [...new Set((Array.isArray(next.pets) ? next.pets : []).filter((id) => typeof id === "string" && /^[a-z]{2,20}$/.test(id)))].slice(0, 3);
  next.petPats = Object.fromEntries(
    Object.entries(next.petPats && typeof next.petPats === "object" ? next.petPats : {})
      .filter(([k, v]) => /^[a-z]{2,20}$/.test(k) && Number.isFinite(v))
      .slice(0, 20)
      .map(([k, v]) => [k, Math.max(0, Math.min(1e7, Math.round(v)))]),
  );
  next.language = ["id", "en", "zh", "ja", "ko"].includes(next.language) ? next.language : "id";
  // Reply languages (fixed: one, mix: 2-5) and speech recognition languages (2+ = mix). Unset stays unset.
  for (const key of ["replyLanguages", "speechLanguages"]) {
    if (next[key] === undefined) continue;
    next[key] = [...new Set((Array.isArray(next[key]) ? next[key] : []).filter((l) => ["id", "en", "zh", "ja", "ko"].includes(l)))].slice(0, 5);
  }
  for (const key of ["sttProvider", "ttsProvider", "llmProvider", "personality", "voiceStyle", "voiceName", "openaiVoice", "talkMode", "practiceLanguage", "replyLanguage", "mixLanguage", "chattiness", "world", "framing"]) {
    next[key] = oneOf(key, next[key], BUILT_IN[key]);
  }
  next.historyDays = oneOf("historyDays", Number(next.historyDays), BUILT_IN.historyDays);
  next.avatarIdle = oneOf("avatarIdle", next.avatarIdle, BUILT_IN.avatarIdle);
  next.idleSeconds = Math.round(num(next.idleSeconds, 10, 3600, 60));
  next.breakEveryMin = oneOf("breakEveryMin", Number(next.breakEveryMin), BUILT_IN.breakEveryMin);
  next.weatherCity = text(next.weatherCity, 60).trim();
  next.hotkey = text(next.hotkey, 60).trim();
  next.showHotkey = text(next.showHotkey, 60).trim();
  next.cloudVoice = next.ttsProvider !== "windows";
  next.proactive = next.proactive !== false;
  next.flirty = next.flirty !== false;
  next.autoMemory = next.autoMemory !== false;
  studio.clean(next);
  next.routinesFired = Object.fromEntries(
    Object.entries(next.routinesFired && typeof next.routinesFired === "object" ? next.routinesFired : {})
      .filter(([k, v]) => /^[a-z0-9]{1,16}$/.test(k) && /^\d{4}-\d{2}-\d{2}$/.test(v))
      .slice(0, 40),
  );
  next.greetOnOpen = next.greetOnOpen !== false;
  next.speechRate = num(next.speechRate, 0.8, 1.3, 1);
  next.voiceVolume = num(next.voiceVolume, 0.2, 1, 0.9);
  next.agentMaxSteps = Math.round(num(next.agentMaxSteps, 1, 12, 6));
  for (const k of ["followCursor", "lockPosition", "musicReact", "actionHud", "voiceReplies", "llmFallback", "agentEnabled", "confirmRisky", "launchAtStartup", "notifyViaAvatar", "petChase", "petSleep", "petVisit"]) {
    next[k] = !!next[k];
  }
  next.elevenVoiceId = text(next.elevenVoiceId, 64).trim();
  next.elevenModel = text(next.elevenModel, 64).trim() || BUILT_IN.elevenModel;
  next.fishVoiceId = text(next.fishVoiceId, 64).trim();
  next.fishModel = text(next.fishModel, 32).trim() || BUILT_IN.fishModel;
  next.customPersona = text(next.customPersona, 600);
  next.assistantName = text(next.assistantName, 40).trim();
  next.userNickname = text(next.userNickname, 40).trim();
  next.llmModels = Object.fromEntries(
    Object.keys(DEFAULT_MODELS).map((p) => [p, text(next.llmModels?.[p] ?? DEFAULT_MODELS[p], 120).trim()]),
  );
  next.llmBaseUrls = Object.fromEntries(
    Object.entries(BUILT_IN.llmBaseUrls).map(([p, d]) => {
      const raw = next.llmBaseUrls?.[p];
      return [p, raw === "" && p === "custom" ? "" : cleanUrl(raw ?? d, d)];
    }),
  );
  next.capabilities = Object.fromEntries(Object.keys(DEFAULT_CAPABILITIES).map((k) => [k, next.capabilities?.[k] !== false]));
  next.folders = (Array.isArray(next.folders) ? next.folders : [])
    .filter((f) => f && typeof f.path === "string" && path.isAbsolute(f.path))
    .slice(0, 20)
    .map((f) => ({ path: path.normalize(f.path), mode: f.mode === "write" ? "write" : "read" }));
  return next;
}

function get() {
  if (!cache) {
    const defaults = { ...BUILT_IN, ...readJson(defaultsFile) };
    const saved = migrate(readJson(file()));
    const merged = { ...defaults, ...saved };
    // Nested objects: keep defaults for keys added later.
    merged.llmModels = { ...defaults.llmModels, ...(saved.llmModels || {}) };
    merged.llmBaseUrls = { ...defaults.llmBaseUrls, ...(saved.llmBaseUrls || {}) };
    merged.capabilities = { ...defaults.capabilities, ...(saved.capabilities || {}) };
    cache = validate(merged, defaults);
  }
  return cache;
}

function set(patch) {
  const cur = get();
  const merged = { ...cur, ...patch };
  for (const k of ["llmModels", "llmBaseUrls", "capabilities"]) {
    if (patch[k] && typeof patch[k] === "object") merged[k] = { ...cur[k], ...patch[k] };
  }
  const next = validate(merged, cur);
  // cloudVoice from the web app: turning the Conversia voice off picks Windows.
  if ("cloudVoice" in patch && !("ttsProvider" in patch)) {
    if (patch.cloudVoice === false) next.ttsProvider = "windows";
    else if (cur.ttsProvider === "windows") next.ttsProvider = "conversia";
    next.cloudVoice = next.ttsProvider !== "windows";
  }
  cache = next;
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(next, null, 2));
  } catch (e) {
    console.error("settings save failed", e);
  }
  return next;
}

/** Puts every setting back to its default, keeping the window position and the first-run flag. */
function reset() {
  const cur = get();
  cache = null;
  try {
    fs.rmSync(file(), { force: true });
  } catch {
    /* ignore */
  }
  return set({ companionBounds: cur.companionBounds, firstRunDone: cur.firstRunDone });
}

module.exports = { get, set, reset, OPTIONS, DEFAULT_MODELS, BUILT_IN };
