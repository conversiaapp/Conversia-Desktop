// Conversia Desktop: main process.
//
// Windows:
//   companion - transparent, frameless, always-on-top Live2D avatar that
//               listens, talks and controls the PC
//   settings  - Conversia Assistant settings (avatar, voice, account, ...)
// The full Conversia web app is not shown here: the desktop app only holds
// the assistant. Avatars switch from the tray, the avatar's menu or by voice.
// Plus a tray icon and a global hotkey (Ctrl+Shift+Space) to talk.

const path = require("path");
const { pathToFileURL } = require("url");
const {
  app,
  BrowserWindow,
  Menu,
  globalShortcut,
  protocol,
  net,
  screen,
  dialog,
  session,
  desktopCapturer,
  shell,
  Notification,
  powerMonitor,
} = require("electron");
const reminders = require("./reminders");

// The dev self-test must not touch the real profile.
const selftestDir = process.argv.find((a) => a.startsWith("--selftest="));
if (selftestDir && !app.isPackaged) app.setPath("userData", path.join(selftestDir.slice(11), "profile"));

const settings = require("./settings");
const auth = require("./auth");
const assistant = require("./assistant");
const skills = require("./skills");
const avatars = require("./avatars");
const pets = require("./pets");
const fullscreen = require("./fullscreen");
// Used by ipc.js; still loaded here so the start-up order stays as it was.
const api = require("./api");
const secrets = require("./secrets"); // eslint-disable-line no-unused-vars
const llm = require("./providers/llm"); // eslint-disable-line no-unused-vars
const sync = require("./sync");
const { createProactive } = require("./proactive");
const studio = require("./studio");
const voice = require("./providers/voice");

const ROOT = path.join(__dirname, "..", "..");
const SCHEME = "conversia-app";
const ICON = path.join(ROOT, "assets", "app-icon.png");
const DEV = process.argv.includes("--dev");

let companion = null;
let settingsWin = null;
let trayMenu = null;
let quitting = false;

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

// Plain Chrome user agent: Google sign-in and the web app treat the
// "Electron/x" token as an unsupported embedded browser.
app.userAgentFallback = app.userAgentFallback.replace(/\s(Electron|conversia[\w-]*)\/\S+/gi, "");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showCompanion(true));
}

app.setAppUserModelId("digital.conversia.desktop");

// ------------------------------------------------------------- helpers -----
const ALLOWED_DIRS = ["src/renderer", "assets"];

function registerAppProtocol() {
  protocol.handle(SCHEME, (request) => {
    const url = new URL(request.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (rel.startsWith("cache/")) {
      const cached = avatars.resolveCachePath(rel.slice("cache/".length));
      if (!cached) return new Response("Not found", { status: 404 });
      return net.fetch(pathToFileURL(cached).toString());
    }
    const file = path.normalize(path.join(ROOT, rel));
    const relNorm = path.relative(ROOT, file).split(path.sep).join("/");
    if (relNorm.startsWith("..") || !ALLOWED_DIRS.some((d) => relNorm.startsWith(d + "/"))) {
      return new Response("Not found", { status: 404 });
    }
    return net.fetch(pathToFileURL(file).toString());
  });
}

const appUrl = (rel) => `${SCHEME}://bundle/${rel}`;

// Only the app's own pages (companion, settings) get mic and other permissions.
function isTrustedOrigin(u) {
  try {
    // URL.origin is "null" for custom schemes, so compare scheme and host.
    const url = new URL(u);
    return url.protocol === `${SCHEME}:` && url.host === "bundle";
  } catch {
    return false;
  }
}

function setupPermissions() {
  const allowed = new Set(["media", "display-capture", "notifications", "clipboard-sanitized-write", "fullscreen", "pointerLock", "speaker-selection"]);
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    if (process.env.SELFTEST_DEBUG) console.log("[selftest] perm-request", permission, JSON.stringify(details));
    cb(allowed.has(permission) && isTrustedOrigin(details.requestingUrl || wc.getURL()));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => {
    if (process.env.SELFTEST_DEBUG && /media|display/.test(permission)) console.log("[selftest] perm-check", permission, origin);
    return allowed.has(permission) && isTrustedOrigin(origin);
  });
  // "Ikut menikmati musik": the avatar window listens to what the PC plays
  // (system loopback audio) to sway with the beat. Audio is only measured in
  // the window, never recorded or sent. The screen track it comes with is
  // stopped at once by the renderer.
  session.defaultSession.setDisplayMediaRequestHandler(
    async (request, callback) => {
      const main = companion && !companion.isDestroyed() ? companion.webContents.mainFrame : null;
      const fromCompanion = !!(main && request.frame && request.frame.processId === main.processId && request.frame.routingId === main.routingId);
      if (!fromCompanion || !settings.get().musicReact) return callback({});
      try {
        const [screenSource] = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } });
        callback(screenSource ? { video: screenSource, audio: "loopback" } : {});
      } catch {
        callback({});
      }
    },
    { useSystemPicker: false },
  );
}

// ----------------------------------------------------------- companion -----
const BASE_W = 340;
const BASE_H = 500;

function companionSize() {
  const s = settings.get().avatarScale || 1;
  return { width: Math.round(BASE_W * s), height: Math.round(BASE_H * s) };
}

function defaultCompanionBounds() {
  const { workArea } = screen.getPrimaryDisplay();
  const { width, height } = companionSize();
  return { x: workArea.x + workArea.width - width - 24, y: workArea.y + workArea.height - height, width, height };
}

function onScreen(b) {
  return screen.getAllDisplays().some((d) => {
    const w = d.workArea;
    return b.x + 60 > w.x && b.x < w.x + w.width - 60 && b.y + 60 > w.y && b.y < w.y + w.height - 60;
  });
}

function createCompanion() {
  const saved = settings.get().companionBounds;
  const size = companionSize();
  const bounds = saved && onScreen(saved) ? { ...saved, ...size } : defaultCompanionBounds();

  companion = new BrowserWindow({
    ...bounds,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    backgroundColor: "#00000000",
    title: "Conversia",
    icon: ICON,
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "companion.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: "no-user-gesture-required",
    },
  });
  companion.setAlwaysOnTop(true, "floating");
  companion.setVisibleOnAllWorkspaces(true);
  companion.loadURL(appUrl("src/renderer/companion/index.html"));
  companion.once("ready-to-show", () => {
    companion.showInactive();
    companion.setIgnoreMouseEvents(true, { forward: true });
  });
  companion.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      companion.hide();
      refreshTray();
    }
  });
  companion.on("moved", () => settings.set({ companionBounds: companion.getBounds() }));
  companion.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  companion.webContents.on("will-navigate", (e) => e.preventDefault());
  if (DEV) companion.webContents.openDevTools({ mode: "detach" });
}

// A full-screen video, game or presentation in front: the avatar and pets step
// aside, and come back when it ends (only if they were showing). Setting
// hideOnFullscreen: false keeps them on top as before.
let companionHiddenForFullscreen = false;
function watchFullscreen() {
  fullscreen.watch((busy) => {
    if (settings.get().hideOnFullscreen === false) busy = false;
    pets.setFullscreenHidden(busy);
    if (!companion || companion.isDestroyed()) return;
    if (busy && companion.isVisible()) {
      companionHiddenForFullscreen = true;
      companion.hide();
    } else if (!busy && companionHiddenForFullscreen) {
      companionHiddenForFullscreen = false;
      companion.showInactive();
    }
    refreshTray();
  });
}

function showCompanion(focus = false) {
  if (!companion) return;
  if (!companion.isVisible()) companion.showInactive();
  if (focus) companion.focus();
  sendToCompanion("companion:wake");
  refreshTray();
}

function toggleCompanion() {
  if (companion?.isVisible()) {
    companion.hide();
    refreshTray();
  } else showCompanion();
}

/** Timers, reminders and other things the user should notice: through the avatar, or Windows. */
function notify(text, { speak = true } = {}) {
  const s = settings.get();
  if (s.notifyViaAvatar || !Notification.isSupported()) {
    showCompanion();
    sendToCompanion("companion:say", { text, speak, notify: true });
    pets.alert();
  } else {
    const n = new Notification({ title: "Conversia", body: text, icon: ICON });
    n.on("click", () => showCompanion());
    n.show();
  }
}

/** A timer or reminder came due (also ones that came due while the app was closed). */
function deliverReminder(r, late) {
  const label = r.label;
  let msg;
  if (late > 2 * 60 * 1000) msg = `Tadi ${skills.whenText(r.at)} kamu minta diingatkan${label ? `: ${label}` : "."}`;
  else if (r.kind === "timer") msg = label ? `Waktunya: ${label}!` : "Waktu timer sudah habis!";
  else msg = label ? `Pengingat: ${label}` : "Ini pengingat yang kamu minta.";
  if (selftestDir) console.log("[selftest] reminder delivered", JSON.stringify({ label, late: Math.round(late / 1000), msg }));
  notify(msg);
}

// Break reminder: after N minutes of continuous use (no 5-minute pause), suggest a break.
let activeSince = Date.now();
const BREAK_TIPS = [
  "Berdiri dan regangkan badan sebentar yuk.",
  "Lihat jauh ke luar jendela 20 detik, biar matanya istirahat.",
  "Minum air dulu yuk.",
  "Jalan sebentar, nanti lanjut lagi.",
];
function watchBreaks() {
  for (const ev of ["resume", "unlock-screen"]) powerMonitor.on(ev, () => (activeSince = Date.now()));
  setInterval(() => {
    const every = settings.get().breakEveryMin;
    const idle = powerMonitor.getSystemIdleTime(); // seconds without keyboard/mouse
    if (!every || idle >= 300) {
      activeSince = Date.now(); // a pause (or the setting off) restarts the count
      return;
    }
    if (Date.now() - activeSince >= every * 60 * 1000) {
      activeSince = Date.now();
      const tip = BREAK_TIPS[Math.floor(Math.random() * BREAK_TIPS.length)];
      notify(`Kamu sudah ${every} menit di depan laptop. ${tip}`);
    }
  }, 60 * 1000);
}

function openWebAssistant() {
  const base = settings.get().frontendUrl || "https://app.conversia.digital";
  shell.openExternal(`${base.replace(/\/+$/, "")}/assistant`);
}

/** "Ctrl+Shift+Spasi" for menus and bubbles. */
function prettyKey(k) {
  return String(k || "").replace("CommandOrControl", "Ctrl").replace("Space", "Spasi");
}

/** What the companion needs to know about voice and behaviour. */
function companionVoice(s = settings.get()) {
  return {
    voiceReplies: s.voiceReplies,
    speakCloud: s.ttsProvider !== "windows",
    listenNeedsLogin: s.sttProvider === "conversia",
    voiceStyle: s.voiceStyle,
    speechRate: s.speechRate,
    voiceVolume: s.voiceVolume,
    followCursor: s.followCursor,
    lockPosition: s.lockPosition,
    musicReact: s.musicReact,
    actionHud: s.actionHud,
    language: s.language,
    avatarIdle: s.avatarIdle,
    idleSeconds: s.idleSeconds,
    framing: s.framing,
  };
}

function sendToCompanion(channel, payload) {
  if (companion && !companion.isDestroyed()) companion.webContents.send(channel, payload);
}

// ------------------------------------------------------------- settings ----
// Plans, upgrades and usage live on the web app (payment runs in the browser).
function openBilling() {
  const base = settings.get().frontendUrl || "https://app.conversia.digital";
  shell.openExternal(`${base.replace(/\/+$/, "")}/billing`);
}

function openSettings(tab) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    if (tab) settingsWin.webContents.send("settings:tab", tab);
    return;
  }
  settingsWin = new BrowserWindow({
    width: 900,
    height: 720,
    minWidth: 760,
    minHeight: 560,
    resizable: true,
    minimizable: false,
    maximizable: false,
    title: "Pengaturan Conversia",
    icon: ICON,
    autoHideMenuBar: true,
    backgroundColor: "#f4f7ff",
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "settings.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Links in the settings window (Ketentuan, Privasi) open in the browser; only conversia.digital pages.
  settingsWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(www\.)?conversia\.digital\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  settingsWin.webContents.on("will-navigate", (e) => e.preventDefault());
  settingsWin.loadURL(appUrl("src/renderer/settings/index.html"));
  if (tab) settingsWin.webContents.once("did-finish-load", () => settingsWin?.webContents.send("settings:tab", tab));
  sync.pull(); // pick up changes made on the web
  settingsWin.on("closed", () => {
    settingsWin = null;
  });
}

// --------------------------------------------------------------- avatar ----
let avatarJob = null;
/**
 * Switches the avatar (downloading it first when needed) and tells every
 * window. Returns { ok, avatar, error }.
 */
async function selectAvatar(id, { announce = true } = {}) {
  const a = avatars.byId(id);
  if (!a) return { ok: false, error: "unknown" };
  if (settings.get().avatarId === id && avatars.isInstalled(a)) return { ok: true, avatar: a };
  if (avatarJob) return { ok: false, error: "busy" };
  avatarJob = (async () => {
    if (!avatars.isInstalled(a)) {
      if (announce) sendToCompanion("companion:say", { text: `Sebentar ya, aku unduh ${a.name} dulu (${a.sizeMB} MB).`, speak: false });
      await avatars.install(id, (p) => {
        if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send("avatars:progress", { id, progress: p });
        sendToCompanion("companion:download", { name: a.name, progress: p });
      });
    }
    settings.set({ avatarId: id });
    sendToCompanion("companion:avatar", avatars.definition());
    sync.push({ avatarId: id });
    refreshTray();
    if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send("settings:synced");
    return { ok: true, avatar: a };
  })()
    .catch((err) => {
      console.error("avatar switch failed", err);
      if (announce) sendToCompanion("companion:say", { text: `${a.name} gagal diunduh. Cek internet kamu lalu coba lagi ya.`, speak: false });
      return { ok: false, error: String(err.message || err) };
    })
    .finally(() => {
      avatarJob = null;
    });
  return avatarJob;
}

/** Menu items for the 8 avatars, grouped like the landing page. */
function avatarMenuItems() {
  const items = [];
  let group = null;
  for (const a of avatars.list()) {
    if (a.group !== group) {
      if (group) items.push({ type: "separator" });
      items.push({ label: a.groupLabel, enabled: false });
      group = a.group;
    }
    items.push({
      label: a.installed ? a.name : `${a.name}   (unduh ${a.sizeMB} MB)`,
      type: "radio",
      checked: a.selected,
      click: () => selectAvatar(a.id),
    });
  }
  return items;
}

// ------------------------------------------------------- settings sync ----
// Settings changed on another device (e.g. the web app). Voice and language
// apply at once; a new avatar is downloaded first, then shown.
async function applyRemoteSettings(changed) {
  const { avatarId, ...rest } = changed;
  if (Object.keys(rest).length) {
    const next = settings.set(rest);
    sendToCompanion("companion:settings", companionVoice(next));
  }
  if (avatarId && avatars.byId(avatarId)) await selectAvatar(avatarId, { announce: false });
  refreshTray();
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send("settings:synced");
}

// ---------------------------------------------------------------- login ----
let loginInFlight = null;
function startLogin() {
  if (loginInFlight) return loginInFlight;
  sendToCompanion("companion:say", { text: "Aku buka halaman login Google ya. Setelah selesai, balik lagi ke sini.", speak: false });
  loginInFlight = auth
    .login()
    .then((t) => {
      if (!t) {
        sendToCompanion("companion:say", { text: "Login dibatalkan. Kalau mau masuk, klik kanan aku lalu pilih Masuk.", speak: false });
        return null;
      }
      sendToCompanion("companion:say", { text: "Yey, kamu sudah masuk! Sekarang kita bisa ngobrol bebas.", speak: true });
      return t;
    })
    .catch((e) => {
      console.error("login failed", e);
      sendToCompanion("companion:say", { text: "Login belum berhasil. Coba lagi dari menu ya.", speak: false });
      return null;
    })
    .finally(() => {
      loginInFlight = null;
    });
  return loginInFlight;
}

// ----------------------------------------------------------------- tray ----
// Menu and icon: tray.js.
function refreshTray() {
  trayMenu?.refresh();
}

/** Pets were added or put away outside the settings window. */
function petsChanged() {
  refreshTray();
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send("settings:synced");
}

function applyLaunchAtStartup(on) {
  settings.set({ launchAtStartup: !!on });
  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: !!on, args: ["--hidden-start"] });
  }
  refreshTray();
}

function createTray() {
  trayMenu = require("./tray")({
    companion: () => companion,
    hotkeys: () => ({ talk: registeredHotkey, show: registeredShowHotkey }),
    prettyKey,
    toggleCompanion,
    talkHotkey,
    avatarMenuItems,
    openSettings,
    openWebAssistant,
    startLogin,
    applyLaunchAtStartup,
    petsChanged,
  });
  trayMenu.create();
}

// --------------------------------------------------------------- hotkey ----
function talkHotkey() {
  showCompanion();
  sendToCompanion("companion:listen");
}

let registeredHotkey = null;
let registeredShowHotkey = null;
function bindKey(key, fn) {
  try {
    return key && globalShortcut.register(key, fn) ? key : null;
  } catch {
    return null; // invalid accelerator
  }
}
/** Both global shortcuts: talk, and show / hide the avatar. */
function registerHotkey() {
  for (const k of [registeredHotkey, registeredShowHotkey]) if (k) globalShortcut.unregister(k);
  const s = settings.get();
  registeredHotkey = bindKey(s.hotkey, talkHotkey);
  registeredShowHotkey = s.showHotkey && s.showHotkey !== s.hotkey ? bindKey(s.showHotkey, toggleCompanion) : null;
}

// ------------------------------------------------------------------ IPC ----
/** Small on-screen feedback next to the avatar after an action (volume bar, "now playing"). */
function hudFor(name, args, result) {
  if (!result?.ok) return null;
  const d = result.data || {};
  if (name === "set_volume" || name === "change_volume") return { kind: "volume", level: d.volume, previous: d.previous };
  if (name === "set_mute") return { kind: "volume", muted: d.muted };
  if (name === "play_youtube") return { kind: "media", title: String(args?.query || ""), source: "YouTube" };
  if (name === "media_control") return { kind: "media-key", action: args?.action };
  return null;
}

function skillContext() {
  return {
    confirm: async (question) => {
      const parent = companion && companion.isVisible() ? companion : undefined;
      const r = await dialog.showMessageBox(parent, {
        type: "question",
        buttons: ["Ya, lanjutkan", "Batal"],
        defaultId: 1,
        cancelId: 1,
        title: "Conversia",
        message: question,
      });
      return r.response === 0;
    },
    hideCompanion: async () => {
      if (companion?.isVisible()) {
        companion.setOpacity(0);
        await new Promise((r) => setTimeout(r, 120));
      }
    },
    showCompanion: () => companion?.setOpacity(1),
    announce: (text) => notify(text),
    notify: (text) => notify(text),
    onAction: (name) => sendToCompanion("companion:action", { name }),
    onResult: (name, args, result) => {
      const hud = hudFor(name, args, result);
      if (hud) sendToCompanion("companion:hud", hud);
    },
    openAvatarMenu: () => {
      showCompanion();
      if (companion) Menu.buildFromTemplate(avatarMenuItems()).popup({ window: companion });
    },
    pet: (action, name) => pets.command(action, name),
    changeAvatar: (name) => {
      const a = avatars.byName(name);
      if (!a) return { ok: false, names: avatars.CATALOG.map((x) => x.name) };
      const needsDownload = !avatars.isInstalled(a);
      selectAvatar(a.id); // runs in the background; the companion reloads when ready
      return { ok: true, name: a.name, needsDownload, sizeMB: a.sizeMB };
    },
  };
}

// The character talks on its own like on the web Talk page (proactive.js).
const proactive = createProactive({
  settings,
  speakFirst: (cue) => assistant.speakFirst(cue),
  say: (text) => sendToCompanion("companion:say", { text, speak: true }),
  canSpeak: () => !!companion && !companion.isDestroyed() && companion.isVisible(),
  idleSeconds: () => powerMonitor.getSystemIdleTime(),
});

// Avatar Studio routines (greet, remind, check-in, motivate, lesson) run here too.
const routines = studio.createRoutines({
  settings,
  say: (text) => notify(text),
  speakFirst: (cue) => assistant.speakFirst(cue),
  userName: () => String(auth.getState().user?.name || "").split(/[ @_]/)[0],
  // Shared with the web Talk page so a routine is said on one device only.
  remoteFired: async () =>
    auth.getState().loggedIn ? (await api.call("/api/assistant/settings", { method: "GET", timeout: 8000 }))?.settings?.routinesFired || {} : {},
  publish: (fired) => sync.push({ routinesFired: fired }),
});

function setupIpc() {
  require("./ipc")({
    proactive,
    companion: () => companion,
    settingsWin: () => settingsWin,
    hotkeys: () => ({ talk: registeredHotkey, show: registeredShowHotkey }),
    skillContext,
    refreshTray,
    startLogin,
    openSettings,
    openBilling,
    avatarMenuItems,
    companionVoice,
    companionSize,
    sendToCompanion,
    selectAvatar,
    applyLaunchAtStartup,
    registerHotkey,
  });
}

// ----------------------------------------------------------- lifecycle ----
app.whenReady().then(() => {
  registerAppProtocol();
  setupPermissions();
  setupIpc();
  auth.load();
  auth.fetchProfile();
  // 1.1 keeps only the 8 landing-page avatars; older choices fall back to Mao.
  if (!avatars.byId(settings.get().avatarId)) settings.set({ avatarId: avatars.DEFAULT_ID });
  auth.events.on("change", (state) => {
    refreshTray();
    sendToCompanion("companion:auth", state);
    if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send("settings:auth", state);
  });

  createCompanion();
  createTray();
  pets.init({
    appUrl,
    settings,
    preload: path.join(__dirname, "..", "preload", "pet.js"),
    getCompanion: () => companion,
    openSettings,
    onChange: petsChanged,
  });
  registerHotkey();
  watchFullscreen();
  skills.warmUp();
  sync.start(applyRemoteSettings);
  // Reminders start after the avatar's greeting, so a missed one is not hidden by it.
  companion.webContents.once("did-finish-load", () =>
    setTimeout(() => {
      reminders.start(deliverReminder);
      routines.start();
    }, 6000),
  );
  watchBreaks();

  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: !!settings.get().launchAtStartup, args: ["--hidden-start"] });
  }

  const selftestArg = process.argv.find((a) => a.startsWith("--selftest="));
  if (selftestArg && !app.isPackaged) {
    require("./selftest")(selftestArg.slice("--selftest=".length), {
      companion,
      openSettings,
      getSettingsWin: () => settingsWin,
      ctx: {
        settings,
        pets,
        auth,
        assistant,
        skills,
        skillContext,
        avatars,
        sendToCompanion,
        hotkeys: () => ({ talk: registeredHotkey, show: registeredShowHotkey }),
      },
    });
  }
});

app.on("window-all-closed", (e) => {
  // Keep running in the tray.
  e.preventDefault?.();
});

app.on("before-quit", () => {
  quitting = true;
  if (companion && !companion.isDestroyed()) settings.set({ companionBounds: companion.getBounds() });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  fullscreen.stop();
  skills.dispose();
  routines.stop();
});
