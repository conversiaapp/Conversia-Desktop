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
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  ipcMain,
  protocol,
  net,
  screen,
  dialog,
  session,
  desktopCapturer,
  shell,
  Notification,
  powerMonitor,
  systemPreferences,
} = require("electron");
const reminders = require("./reminders");

// The dev self-test must not touch the real profile.
const selftestDir = process.argv.find((a) => a.startsWith("--selftest="));
if (selftestDir && !app.isPackaged) app.setPath("userData", path.join(selftestDir.slice(11), "profile"));

const settings = require("./settings");
const auth = require("./auth");
const api = require("./api");
const assistant = require("./assistant");
const skills = require("./skills");
const avatars = require("./avatars");
const pets = require("./pets");
const sync = require("./sync");
const secrets = require("./secrets");
const voice = require("./providers/voice");
const llm = require("./providers/llm");

const ROOT = path.join(__dirname, "..", "..");
const SCHEME = "conversia-app";
const ICON = path.join(ROOT, "assets", "app-icon.png");
const TRAY_ICON = path.join(ROOT, "assets", "tray.png");
const DEV = process.argv.includes("--dev");

let companion = null;
let settingsWin = null;
let tray = null;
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

function trayImage() {
  const img = nativeImage.createFromPath(TRAY_ICON);
  return img.isEmpty() ? img : img.resize({ width: 16, height: 16, quality: "best" });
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
function refreshTray() {
  if (!tray) return;
  const state = auth.getState();
  const visible = companion?.isVisible();
  const s = settings.get();
  tray.setToolTip(state.loggedIn ? `Conversia - ${state.user?.name || state.user?.email || "masuk"}` : "Conversia");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: `${visible ? "Sembunyikan avatar" : "Tampilkan avatar"}${registeredShowHotkey ? `  (${prettyKey(registeredShowHotkey)})` : ""}`,
        click: () => toggleCompanion(),
      },
      { label: `Ajak bicara${registeredHotkey ? `  (${prettyKey(registeredHotkey)})` : ""}`, click: () => talkHotkey() },
      { type: "separator" },
      { label: "Ganti avatar", submenu: avatarMenuItems() },
      { label: "Pet", submenu: petMenuItems() },
      { label: "Pengaturan", click: () => openSettings() },
      { label: "Buka Conversia Assistant di web", click: () => openWebAssistant() },
      { type: "separator" },
      state.loggedIn
        ? { label: `Keluar (${state.user?.email || "akun"})`, click: () => auth.logout() }
        : { label: "Masuk dengan Google", click: () => startLogin() },
      {
        label: "Jalankan saat Windows mulai",
        type: "checkbox",
        checked: !!s.launchAtStartup,
        click: (item) => applyLaunchAtStartup(item.checked),
      },
      { type: "separator" },
      { label: "Keluar dari Conversia", click: () => app.quit() },
    ]),
  );
}

function petMenuItems() {
  const on = settings.get().pets || [];
  const full = on.length >= pets.MAX_PETS;
  return [
    ...pets.list().map((p) => ({
      label: `${p.name} · ${p.kind}`,
      type: "checkbox",
      checked: p.active,
      enabled: p.active || !full,
      click: (item) => {
        const cur = settings.get().pets || [];
        settings.set({ pets: item.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id) });
        pets.apply();
        petsChanged();
      },
    })),
    { type: "separator" },
    { label: on.length ? "Simpan semua pet" : `Pilih sampai ${pets.MAX_PETS} pet`, enabled: on.length > 0, click: () => (settings.set({ pets: [] }), pets.apply(), petsChanged()) },
    { label: "Atur pet...", click: () => openSettings("pet") },
  ];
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
  tray = new Tray(trayImage());
  tray.on("click", () => toggleCompanion());
  tray.on("double-click", () => openSettings());
  refreshTray();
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

function setupIpc() {
  const alive = (w) => w && !w.isDestroyed();
  const fromCompanion = (e) => alive(companion) && e.sender === companion.webContents;
  const fromSettings = (e) => alive(settingsWin) && e.sender === settingsWin.webContents;

  ipcMain.handle("assistant:ask", async (e, text) => {
    if (!fromCompanion(e)) return null;
    return assistant.ask(text, skillContext());
  });

  ipcMain.handle("voice:stt", async (e, bytes, mime) => {
    if (!fromCompanion(e)) return { error: "forbidden" };
    if (voice.sttNeedsLogin() && !auth.getState().loggedIn) return { error: "not_logged_in" };
    try {
      const text = await voice.transcribe(Buffer.from(bytes), mime);
      return { text };
    } catch (err) {
      return { error: err.code || err.message || "failed" };
    }
  });

  ipcMain.handle("voice:tts", async (e, text) => {
    if (!fromCompanion(e)) return null;
    try {
      return await voice.speak(String(text || "").slice(0, 1200));
    } catch {
      return null;
    }
  });

  ipcMain.handle("companion:state", (e) => {
    if (!fromCompanion(e)) return null;
    const s = settings.get();
    return {
      auth: auth.getState(),
      voice: companionVoice(s),
      avatar: avatars.definition(),
      hotkey: registeredHotkey,
      showHotkey: registeredShowHotkey,
      firstRun: !s.firstRunDone,
    };
  });

  ipcMain.on("companion:first-run-done", (e) => {
    if (fromCompanion(e)) settings.set({ firstRunDone: true });
  });

  // Idle mode "hide": the avatar leaves the screen; the tray, the shortcut or a notification brings it back.
  ipcMain.on("companion:idle-hide", (e) => {
    if (!fromCompanion(e) || settings.get().avatarIdle !== "hide") return;
    companion.hide();
    refreshTray();
  });

  ipcMain.on("companion:ignore-mouse", (e, ignore) => {
    if (!fromCompanion(e)) return;
    companion.setIgnoreMouseEvents(!!ignore, { forward: true });
  });

  ipcMain.on("companion:move-by", (e, dx, dy) => {
    if (!fromCompanion(e)) return;
    const [x, y] = companion.getPosition();
    companion.setPosition(Math.round(x + dx), Math.round(y + dy));
  });

  ipcMain.handle("companion:cursor", (e) => {
    if (!fromCompanion(e)) return null;
    const p = screen.getCursorScreenPoint();
    const b = companion.getBounds();
    return { x: p.x - b.x, y: p.y - b.y, w: b.width, h: b.height };
  });

  ipcMain.on("companion:menu", (e) => {
    if (!fromCompanion(e)) return;
    const state = auth.getState();
    Menu.buildFromTemplate([
      { label: "Ganti avatar", submenu: avatarMenuItems() },
      { type: "separator" },
      state.loggedIn
        ? { label: `Keluar (${state.user?.email || "akun"})`, click: () => auth.logout() }
        : { label: "Masuk dengan Google", click: () => startLogin() },
      { label: "Mulai percakapan baru", click: () => assistant.reset() },
      { type: "separator" },
      { label: "Pengaturan", click: () => openSettings() },
      { label: "Sembunyikan avatar", click: () => companion.hide() },
      { label: "Keluar dari Conversia", click: () => app.quit() },
    ]).popup({ window: companion });
  });

  ipcMain.on("companion:login", (e) => {
    if (fromCompanion(e)) startLogin();
  });
  ipcMain.on("companion:avatar-menu", (e) => {
    if (fromCompanion(e)) Menu.buildFromTemplate(avatarMenuItems()).popup({ window: companion });
  });
  ipcMain.on("companion:open-settings", (e) => {
    if (fromCompanion(e)) openSettings();
  });
  // Microphone: Windows decides for all desktop apps with one privacy switch
  // that no app may flip itself. We can only read it and open that page.
  ipcMain.handle("companion:mic-status", (e) => {
    if (!fromCompanion(e)) return "unknown";
    try {
      return process.platform === "win32" || process.platform === "darwin"
        ? systemPreferences.getMediaAccessStatus("microphone")
        : "unknown";
    } catch {
      return "unknown";
    }
  });
  ipcMain.on("companion:open-mic-settings", (e) => {
    if (!fromCompanion(e)) return;
    if (process.platform === "win32") shell.openExternal("ms-settings:privacy-microphone");
    else if (process.platform === "darwin") shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone");
  });
  ipcMain.on("companion:open-sound-settings", (e) => {
    if (fromCompanion(e) && process.platform === "win32") shell.openExternal("ms-settings:sound");
  });
  ipcMain.on("companion:open-billing", (e) => {
    if (fromCompanion(e)) openBilling();
  });
  ipcMain.on("settings:open-billing", (e) => {
    if (fromSettings(e)) openBilling();
  });
  ipcMain.handle("billing:get", async (e) => {
    if (!fromSettings(e)) return null;
    if (!auth.getState().loggedIn) return { error: "not_logged_in" };
    try {
      return await api.billing();
    } catch (err) {
      return { error: err.status === 404 ? "old_server" : err.message || "failed" };
    }
  });

  ipcMain.handle("settings:get", (e) => {
    if (!fromSettings(e)) return null;
    return {
      settings: settings.get(),
      auth: auth.getState(),
      version: app.getVersion(),
      skills: skills.names,
      options: settings.OPTIONS,
      defaultModels: settings.DEFAULT_MODELS,
      labels: { llm: llm.LABELS, tts: voice.TTS_LABELS, stt: voice.STT_LABELS },
      keys: secrets.masked(),
    };
  });
  ipcMain.handle("settings:save", (e, patch) => {
    if (!fromSettings(e) || !patch || typeof patch !== "object") return null;
    const allowedKeys = [
      "backendUrl", "frontendUrl", "language", "avatarScale", "hotkey", "launchAtStartup", "followCursor", "lockPosition", "musicReact", "actionHud",
      "avatarIdle", "idleSeconds", "notifyViaAvatar", "showHotkey", "breakEveryMin", "weatherCity",
      "pets", "petScale", "petChase", "petSleep", "petVisit",
      "voiceReplies", "cloudVoice", "sttProvider", "ttsProvider", "voiceStyle", "voiceName", "openaiVoice",
      "elevenVoiceId", "elevenModel", "fishVoiceId", "fishModel", "speechRate", "voiceVolume",
      "llmProvider", "llmModels", "llmBaseUrls", "llmFallback",
      "personality", "customPersona", "assistantName", "userNickname",
      "agentEnabled", "agentMaxSteps", "confirmRisky", "capabilities", "historyDays",
    ];
    const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowedKeys.includes(k)));
    const before = settings.get();
    const next = settings.set(clean);
    if (next.launchAtStartup !== before.launchAtStartup) applyLaunchAtStartup(next.launchAtStartup);
    if (next.hotkey !== before.hotkey || next.showHotkey !== before.showHotkey) registerHotkey();
    if (next.historyDays !== before.historyDays) assistant.applyHistorySetting();
    if (JSON.stringify(next.pets) !== JSON.stringify(before.pets) || next.petScale !== before.petScale) pets.apply();
    if (next.avatarScale !== before.avatarScale && companion) {
      const b = companion.getBounds();
      const size = companionSize();
      companion.setBounds({ x: b.x + b.width - size.width, y: b.y + b.height - size.height, ...size });
      sendToCompanion("companion:resized");
    }
    sendToCompanion("companion:settings", companionVoice(next));
    refreshTray();
    const sharedChanged = sync.SHARED.filter((k) => k in clean && next[k] !== before[k]);
    if (sharedChanged.length) sync.push(sync.pickShared(next));
    return {
      settings: next,
      hotkeyOk: !next.hotkey || registeredHotkey === next.hotkey,
      showHotkeyOk: !next.showHotkey || registeredShowHotkey === next.showHotkey,
    };
  });
  ipcMain.handle("avatars:list", (e) => (fromSettings(e) ? avatars.list() : null));
  ipcMain.handle("pets:list", (e) => (fromSettings(e) ? { list: pets.list(), max: pets.MAX_PETS, pats: settings.get().petPats || {} } : null));
  ipcMain.on("companion:music", (e, on) => fromCompanion(e) && pets.setMusic(on));
  ipcMain.handle("avatars:select", async (e, id) => {
    if (!fromSettings(e) || !avatars.byId(id)) return { ok: false };
    const res = await selectAvatar(id);
    return { ok: res.ok, error: res.error, list: avatars.list() };
  });
  ipcMain.on("settings:login", (e) => fromSettings(e) && startLogin());

  // ---- API keys: stored encrypted on this PC, never sent to Conversia, the
  // settings window only ever sees "••••last4".
  ipcMain.handle("secrets:set", (e, name, value) => {
    if (!fromSettings(e) || !secrets.NAMES.includes(name)) return null;
    secrets.set(name, value);
    return secrets.masked();
  });

  // ---- "Tes" buttons
  ipcMain.handle("llm:test", async (e, provider) => {
    if (!fromSettings(e)) return null;
    const t0 = Date.now();
    try {
      if (provider === "conversia") {
        if (!auth.getState().loggedIn) return { ok: false, error: "Masuk dulu dengan akun Conversia." };
        const r = await api.call("/api/desktop/assistant", {
          json: { messages: [{ role: "user", content: "Balas dengan satu kalimat pendek: halo!" }], context: {} },
        });
        return { ok: true, reply: r.reply, ms: Date.now() - t0 };
      }
      const r = await llm.chat({
        provider,
        system: "You are a test. Reply with one short friendly Indonesian sentence.",
        messages: [{ role: "user", content: "Halo, kamu bisa dengar aku?" }],
        maxTokens: 60,
      });
      return { ok: true, reply: r.content, ms: Date.now() - t0 };
    } catch (err) {
      return { ok: false, error: err.message || "Gagal", code: err.code };
    }
  });
  ipcMain.handle("llm:models", async (e, provider) => {
    if (!fromSettings(e)) return null;
    try {
      return { ok: true, models: (await llm.listModels(provider)).slice(0, 300) };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code };
    }
  });
  ipcMain.handle("voice:test", async (e, provider) => {
    if (!fromSettings(e)) return null;
    try {
      const text = "Halo! Ini suaraku. Gimana, enak didengar?";
      const bytes = await voice.speakWith(provider, text);
      return { ok: true, bytes, text, local: !bytes };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code };
    }
  });
  ipcMain.handle("voice:voices", async (e, provider) => {
    if (!fromSettings(e) || provider !== "elevenlabs") return null;
    try {
      return { ok: true, voices: await voice.elevenVoices() };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code };
    }
  });

  // ---- Folders the avatar may use
  ipcMain.handle("folders:add", async (e, mode) => {
    if (!fromSettings(e)) return null;
    const r = await dialog.showOpenDialog(settingsWin, { title: "Pilih folder untuk asisten", properties: ["openDirectory"] });
    if (r.canceled || !r.filePaths[0]) return settings.get().folders;
    const folders = settings.get().folders.filter((f) => f.path !== r.filePaths[0]);
    folders.push({ path: r.filePaths[0], mode: mode === "write" ? "write" : "read" });
    return settings.set({ folders }).folders;
  });
  ipcMain.handle("folders:update", (e, folderPath, mode) => {
    if (!fromSettings(e)) return null;
    const folders = settings
      .get()
      .folders.map((f) => (f.path === folderPath ? { ...f, mode: mode === "write" ? "write" : "read" } : f))
      .filter((f) => !(f.path === folderPath && mode === "remove"));
    return settings.set({ folders }).folders;
  });

  // ---- Privacy
  ipcMain.handle("history:clear", (e) => {
    if (!fromSettings(e)) return null;
    assistant.reset();
    return true;
  });
  ipcMain.handle("settings:reset", (e) => {
    if (!fromSettings(e)) return null;
    const before = settings.get();
    secrets.clear();
    assistant.reset();
    const next = settings.reset();
    if (next.launchAtStartup !== before.launchAtStartup) applyLaunchAtStartup(next.launchAtStartup);
    registerHotkey();
    sendToCompanion("companion:settings", companionVoice(next));
    if (next.avatarId !== before.avatarId) selectAvatar(next.avatarId, { announce: false });
    refreshTray();
    return { settings: next, keys: {} };
  });
  ipcMain.on("settings:logout", (e) => fromSettings(e) && auth.logout());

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
  skills.warmUp();
  sync.start(applyRemoteSettings);
  // Reminders start after the avatar's greeting, so a missed one is not hidden by it.
  companion.webContents.once("did-finish-load", () => setTimeout(() => reminders.start(deliverReminder), 6000));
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
      extra: async (log) => {
        const out = selftestArg.slice("--selftest=".length);
        // SELFTEST_PETS=tororo,hijiki : open pets, then capture each window (SELFTEST_PET_JS=<file> runs in each first).
        if (process.env.SELFTEST_PETS) {
          const fs = require("fs");
          settings.set({ pets: process.env.SELFTEST_PETS.split(","), ...JSON.parse(process.env.SELFTEST_PET_SETTINGS || "{}") });
          pets.apply();
          const petJs = process.env.SELFTEST_PET_JS ? fs.readFileSync(process.env.SELFTEST_PET_JS, "utf8") : null;
          for (const step of (process.env.SELFTEST_PET_STEPS || "4000").split(",")) {
            const [ms, action] = step.split(":");
            await new Promise((r) => setTimeout(r, Number(ms)));
            if (action) log("pet-command", action, JSON.stringify(pets.command(action)));
            for (const [id, p] of pets._pets) {
              const info = await p.win.webContents.executeJavaScript(petJs || "JSON.stringify({ mode: __pet.state.mode, box: __pet.box, fit: __pet.fit, groups: __pet.groups() })");
              log("pet", id, p.mode, info, JSON.stringify(p.win.getBounds()));
              try {
                fs.writeFileSync(path.join(out, `pet-${id}-${ms}${action || ""}.png`), (await p.win.webContents.capturePage()).toPNG());
              } catch (err) {
                log("pet-capture-failed", id, err.message);
              }
            }
          }
        }
        // SELFTEST_SETTINGS='{"llmProvider":"custom",...}' : settings for the asks below.
        if (process.env.SELFTEST_SETTINGS) log("settings", JSON.stringify(settings.set(JSON.parse(process.env.SELFTEST_SETTINGS)).llmProvider));
        // SELFTEST_TOKEN=<jwt> : sign in the throwaway selftest profile after SELFTEST_SETTINGS, e.g. against a mock backend.
        if (process.env.SELFTEST_TOKEN) auth.setToken(process.env.SELFTEST_TOKEN);
        // SELFTEST_SETTINGS_JS=<file> : run a script in the settings window (async, returns JSON).
        if (process.env.SELFTEST_SETTINGS_JS && settingsWin) {
          const code = require("fs").readFileSync(process.env.SELFTEST_SETTINGS_JS, "utf8");
          log("settings-js", JSON.stringify(await settingsWin.webContents.executeJavaScript(code)));
          require("fs").writeFileSync(require("path").join(out, "settings-js.png"), (await settingsWin.webContents.capturePage()).toPNG());
        }
        // SELFTEST_TABS=1 : capture every tab of the settings window.
        if (process.env.SELFTEST_TABS && settingsWin) {
          const tabs = await settingsWin.webContents.executeJavaScript("[...document.querySelectorAll('nav [data-tab]')].map((b) => b.dataset.tab)");
          for (const t of tabs) {
            await settingsWin.webContents.executeJavaScript(`document.querySelector('[data-tab="${t}"]').click()`);
            await new Promise((r) => setTimeout(r, 400));
            require("fs").writeFileSync(require("path").join(out, `settings-${t}.png`), (await settingsWin.webContents.capturePage()).toPNG());
          }
        }
        const r = await assistant.ask("jam berapa sekarang", skillContext());
        log("ask(jam berapa)", JSON.stringify(r));
        const v = await skills.execute("get_system_status", { topic: "all" }, skillContext());
        log("status", JSON.stringify(v));
        const o = await assistant.ask("apa kabar?", skillContext());
        log("ask(apa kabar, logged out)", JSON.stringify(o));
        // SELFTEST_ASK="ganti jadi ice girl|..." : run phrases through the assistant.
        for (const q of (process.env.SELFTEST_ASK || "").split("|").filter(Boolean)) {
          log(`ask(${q})`, JSON.stringify(await assistant.ask(q, skillContext())));
        }
        if (process.env.SELFTEST_ASK) {
          await new Promise((r) => setTimeout(r, Number(process.env.SELFTEST_ASK_WAIT || 0)));
          require("fs").writeFileSync(require("path").join(out, "after-ask.png"), (await companion.webContents.capturePage()).toPNG());
          log("avatar now", settings.get().avatarId);
        }
        // SELFTEST_COMPANION_JS=<file> : run a script in the avatar window after each avatar loads
        // (see below); a returned { files: { name: dataUrl } } is written to the output folder.
        const companionJs = process.env.SELFTEST_COMPANION_JS ? require("fs").readFileSync(process.env.SELFTEST_COMPANION_JS, "utf8") : null;
        const runCompanionJs = async (tag) => {
          if (!companionJs) return;
          const r = await companion.webContents.executeJavaScript(companionJs);
          for (const [name, data] of Object.entries(r?.files || {})) {
            require("fs").writeFileSync(require("path").join(out, `${tag}-${name}.png`), Buffer.from(String(data).split(",")[1], "base64"));
          }
          log("companion-js", tag, JSON.stringify(r?.info ?? null));
          require("fs").writeFileSync(require("path").join(out, `${tag}-page.png`), (await companion.webContents.capturePage()).toPNG());
        };
        // SELFTEST_IDLE=<ms> : after the settings above, wait, report the avatar's idle state, then fire a
        // 2-second timer and report how the notification arrived (avatar bubble or Windows).
        if (process.env.SELFTEST_IDLE) {
          const probe = () =>
            companion.webContents.executeJavaScript(
              "({ asleep: document.body.classList.contains('asleep'), bubble: document.getElementById('bubble').hidden ? null : document.getElementById('bubble-text').textContent, notify: document.getElementById('bubble').classList.contains('notify'), idle: window.__conversiaIdle, state: (({ avatarIdle, idleSeconds, busy, listening, speaking }) => ({ avatarIdle, idleSeconds, busy, listening, speaking }))(window.__conversiaAvatar?.state || {}) })",
            );
          await new Promise((r) => setTimeout(r, Number(process.env.SELFTEST_IDLE)));
          log("idle", JSON.stringify({ visible: companion.isVisible(), ...(await probe()) }));
          require("fs").writeFileSync(require("path").join(out, "idle.png"), (await companion.webContents.capturePage()).toPNG());
          log("timer", JSON.stringify(await skills.execute("set_timer", { seconds: 2, label: "minum air" }, skillContext())));
          await new Promise((r) => setTimeout(r, 2800));
          log("after-timer", JSON.stringify({ visible: companion.isVisible(), ...(await probe()) }));
          require("fs").writeFileSync(require("path").join(out, "notify.png"), (await companion.webContents.capturePage()).toPNG());
          log("shortcuts", JSON.stringify({ talk: registeredHotkey, show: registeredShowHotkey }));
        }
        // SELFTEST_AVATARS=girl4,shizuku : download, switch to and capture each avatar.
        for (const id of (process.env.SELFTEST_AVATARS || "").split(",").filter(Boolean)) {
          const t0 = Date.now();
          try {
            await avatars.install(id, () => {});
          } catch (err) {
            log("install failed", id, err.message);
            continue;
          }
          settings.set({ avatarId: id });
          sendToCompanion("companion:avatar", avatars.definition());
          await new Promise((r) => setTimeout(r, 8000));
          require("fs").writeFileSync(require("path").join(out, `avatar-${id}.png`), (await companion.webContents.capturePage()).toPNG());
          const snap = await companion.webContents.executeJavaScript(
            "(async () => { const a = window.__conversiaAvatar; document.getElementById('bubble').hidden = true; return a && a.def.id === " + JSON.stringify(id) + " ? a.driver.snapshot() : null; })()",
          );
          if (snap) require("fs").writeFileSync(require("path").join(out, `snap-${id}.png`), Buffer.from(snap.split(",")[1], "base64"));
          log("avatar", id, "ok in", Date.now() - t0, "ms", snap ? "(snapshot)" : "(no driver!)");
          await runCompanionJs(id);
        }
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
  skills.dispose();
});
