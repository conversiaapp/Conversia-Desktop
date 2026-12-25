// Conversia Desktop: main process.
//
// Windows:
//   companion - transparent, frameless, always-on-top Live2D avatar that
//               listens, talks and controls the PC
//   webapp    - the full Conversia web app (dashboard, 3D/2D avatars, ...)
//   settings  - small preferences window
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
  shell,
  dialog,
  session,
} = require("electron");

// The dev self-test must not touch the real profile.
const selftestDir = process.argv.find((a) => a.startsWith("--selftest="));
if (selftestDir && !app.isPackaged) app.setPath("userData", path.join(selftestDir.slice(11), "profile"));

const settings = require("./settings");
const auth = require("./auth");
const api = require("./api");
const assistant = require("./assistant");
const skills = require("./skills");
const avatars = require("./avatars");

const ROOT = path.join(__dirname, "..", "..");
const SCHEME = "conversia-app";
const ICON = path.join(ROOT, "assets", "app-icon.png");
const TRAY_ICON = path.join(ROOT, "assets", "tray.png");
const DEV = process.argv.includes("--dev");

let companion = null;
let webapp = null;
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

function frontendOrigin() {
  try {
    return new URL(settings.get().frontendUrl).origin;
  } catch {
    return null;
  }
}

function isTrustedOrigin(u) {
  try {
    const origin = new URL(u).origin;
    return origin === `${SCHEME}://bundle` || origin === frontendOrigin();
  } catch {
    return false;
  }
}

function setupPermissions() {
  const allowed = new Set(["media", "notifications", "clipboard-sanitized-write", "fullscreen", "pointerLock", "speaker-selection"]);
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    cb(allowed.has(permission) && isTrustedOrigin(details.requestingUrl || wc.getURL()));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => {
    return allowed.has(permission) && isTrustedOrigin(origin);
  });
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
  refreshTray();
}

function sendToCompanion(channel, payload) {
  if (companion && !companion.isDestroyed()) companion.webContents.send(channel, payload);
}

// -------------------------------------------------------------- webapp -----
function openWebapp(route = "/chat") {
  const base = settings.get().frontendUrl;
  const token = auth.getToken();
  const target = token ? `${base}/welcome#token=${encodeURIComponent(token)}` : `${base}${route === "/chat" ? "/login" : route}`;

  if (webapp && !webapp.isDestroyed()) {
    if (webapp.isMinimized()) webapp.restore();
    webapp.show();
    webapp.focus();
    return;
  }

  webapp = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: "Conversia",
    icon: ICON,
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "webapp.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const wc = webapp.webContents;
  const backend = settings.get().backendUrl;

  // Google sign-in cannot run inside an app window: do it in the browser.
  const interceptLogin = (e, url) => {
    if (url.startsWith(`${backend}/auth/google`)) {
      e.preventDefault();
      startLogin().then((t) => {
        if (t && webapp && !webapp.isDestroyed()) {
          webapp.loadURL(`${settings.get().frontendUrl}/welcome#token=${encodeURIComponent(t)}`);
        }
      });
    }
  };
  wc.on("will-navigate", interceptLogin);
  wc.on("will-redirect", interceptLogin);

  wc.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`${backend}/auth/google`)) {
      startLogin();
      return { action: "deny" };
    }
    if (/^https?:/i.test(url) && !isTrustedOrigin(url)) shell.openExternal(url);
    else if (isTrustedOrigin(url)) return { action: "allow" };
    return { action: "deny" };
  });

  // Keep the desktop session in step with a login made inside the web app.
  wc.on("did-navigate-in-page", () => syncTokenFromWeb());
  wc.on("did-finish-load", () => {
    syncTokenFromWeb();
    checkIsConversia();
  });

  // The configured address may serve another app (e.g. a different project on
  // localhost:5173). Never show that as Conversia.
  async function checkIsConversia() {
    if (!webapp || webapp.isDestroyed()) return;
    const url = wc.getURL();
    if (!isTrustedOrigin(url)) return;
    const title = await wc.executeJavaScript("document.title", true).catch(() => "");
    if (/conversia/i.test(title)) return;
    const esc = (v) => String(v).replace(/[<>&"]/g, "");
    webapp.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>Conversia</title>
<body style="font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f4f7ff;color:#0f172a">
<div style="max-width:560px;text-align:center"><h2 style="color:#2563eb">Itu bukan aplikasi Conversia</h2>
<p>Alamat <b>${esc(new URL(url).origin)}</b> membuka aplikasi lain (<b>${esc(title || "tanpa judul")}</b>).</p>
<p style="color:#475569">Ubah alamat aplikasi web di menu tray &rarr; Pengaturan &rarr; Server, misalnya ke https://app.conversia.digital.</p></div></body>`),
    );
  }

  wc.on("did-fail-load", (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    webapp.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>Conversia</title>
<body style="font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f4f7ff;color:#0f172a">
<div style="max-width:520px;text-align:center"><h2 style="color:#2563eb">Conversia belum bisa dibuka</h2>
<p>Alamat <b>${String(url).replace(/[<>&"]/g, "")}</b> tidak bisa dijangkau (${String(desc).replace(/[<>&"]/g, "")}).</p>
<p style="color:#475569">Pastikan frontend Conversia berjalan, atau ubah alamatnya di menu tray &rarr; Pengaturan.</p></div></body>`),
    );
  });

  webapp.on("closed", () => {
    webapp = null;
  });
  webapp.loadURL(target);
}

async function syncTokenFromWeb() {
  if (!webapp || webapp.isDestroyed()) return;
  if (!isTrustedOrigin(webapp.webContents.getURL())) return;
  try {
    const t = await webapp.webContents.executeJavaScript("localStorage.getItem('jwt')", true);
    if (t && t !== auth.getToken() && auth.isValid(t)) auth.setToken(t, { fromWeb: true });
  } catch {
    /* page not ready */
  }
}

// ------------------------------------------------------------- settings ----
function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 600,
    height: 780,
    resizable: false,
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
  settingsWin.on("closed", () => {
    settingsWin = null;
  });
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
      { label: visible ? "Sembunyikan avatar" : "Tampilkan avatar", click: () => (visible ? companion.hide() : showCompanion()) , },
      { label: "Ajak bicara  (Ctrl+Shift+Spasi)", click: () => talkHotkey() },
      { type: "separator" },
      { label: "Buka aplikasi Conversia", click: () => openWebapp() },
      state.loggedIn
        ? { label: `Keluar (${state.user?.email || "akun"})`, click: () => auth.logout() }
        : { label: "Masuk dengan Google", click: () => startLogin() },
      { type: "separator" },
      {
        label: "Jalankan saat Windows mulai",
        type: "checkbox",
        checked: !!s.launchAtStartup,
        click: (item) => applyLaunchAtStartup(item.checked),
      },
      { label: "Pengaturan", click: () => openSettings() },
      { type: "separator" },
      { label: "Keluar dari Conversia", click: () => app.quit() },
    ]),
  );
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
  tray.on("click", () => (companion?.isVisible() ? companion.hide() : showCompanion()));
  tray.on("double-click", () => openWebapp());
  refreshTray();
}

// --------------------------------------------------------------- hotkey ----
function talkHotkey() {
  showCompanion();
  sendToCompanion("companion:listen");
}

let registeredHotkey = null;
function registerHotkey() {
  if (registeredHotkey) globalShortcut.unregister(registeredHotkey);
  registeredHotkey = null;
  const key = settings.get().hotkey;
  try {
    if (key && globalShortcut.register(key, talkHotkey)) registeredHotkey = key;
  } catch {
    /* invalid accelerator */
  }
}

// ------------------------------------------------------------------ IPC ----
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
    announce: (text) => {
      showCompanion();
      sendToCompanion("companion:say", { text, speak: true });
    },
    onAction: (name) => sendToCompanion("companion:action", { name }),
  };
}

function setupIpc() {
  const alive = (w) => w && !w.isDestroyed();
  const fromCompanion = (e) => alive(companion) && e.sender === companion.webContents;
  const fromSettings = (e) => alive(settingsWin) && e.sender === settingsWin.webContents;
  const fromWebapp = (e) => alive(webapp) && e.sender === webapp.webContents && isTrustedOrigin(e.senderFrame?.url || "");

  ipcMain.handle("assistant:ask", async (e, text) => {
    if (!fromCompanion(e)) return null;
    return assistant.ask(text, skillContext());
  });

  ipcMain.handle("voice:stt", async (e, bytes, mime) => {
    if (!fromCompanion(e) && !fromWebapp(e)) return { error: "forbidden" };
    if (!auth.getState().loggedIn) return { error: "not_logged_in" };
    try {
      const text = await api.stt(Buffer.from(bytes), mime, settings.get().language);
      return { text };
    } catch (err) {
      return { error: err.message || "failed" };
    }
  });

  ipcMain.handle("voice:tts", async (e, text) => {
    if (!fromCompanion(e)) return null;
    const s = settings.get();
    if (!s.voiceReplies || !s.cloudVoice || !auth.getState().loggedIn) return null;
    try {
      return await api.tts(String(text || "").slice(0, 1200), s.voiceStyle, s.voiceName);
    } catch {
      return null;
    }
  });

  ipcMain.handle("companion:state", (e) => {
    if (!fromCompanion(e)) return null;
    const s = settings.get();
    return {
      auth: auth.getState(),
      voiceReplies: s.voiceReplies,
      cloudVoice: s.cloudVoice,
      voiceStyle: s.voiceStyle,
      language: s.language,
      avatar: avatars.definition(),
      hotkey: registeredHotkey,
      firstRun: !s.firstRunDone,
    };
  });

  ipcMain.on("companion:first-run-done", (e) => {
    if (fromCompanion(e)) settings.set({ firstRunDone: true });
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
      { label: "Buka aplikasi Conversia", click: () => openWebapp() },
      state.loggedIn
        ? { label: `Keluar (${state.user?.email || "akun"})`, click: () => auth.logout() }
        : { label: "Masuk dengan Google", click: () => startLogin() },
      { label: "Ganti avatar...", click: () => openSettings() },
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
  ipcMain.on("companion:open-webapp", (e) => {
    if (fromCompanion(e)) openWebapp();
  });

  ipcMain.handle("settings:get", (e) => {
    if (!fromSettings(e)) return null;
    return { settings: settings.get(), auth: auth.getState(), version: app.getVersion(), skills: skills.names };
  });
  ipcMain.handle("settings:save", (e, patch) => {
    if (!fromSettings(e) || !patch || typeof patch !== "object") return null;
    const allowedKeys = ["backendUrl", "frontendUrl", "voiceReplies", "cloudVoice", "voiceStyle", "voiceName", "language", "avatarScale", "hotkey", "launchAtStartup"];
    const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowedKeys.includes(k)));
    const before = settings.get();
    const next = settings.set(clean);
    if (next.launchAtStartup !== before.launchAtStartup) applyLaunchAtStartup(next.launchAtStartup);
    if (next.hotkey !== before.hotkey) registerHotkey();
    if (next.avatarScale !== before.avatarScale && companion) {
      const b = companion.getBounds();
      const size = companionSize();
      companion.setBounds({ x: b.x + b.width - size.width, y: b.y + b.height - size.height, ...size });
      sendToCompanion("companion:resized");
    }
    sendToCompanion("companion:settings", { voiceReplies: next.voiceReplies, cloudVoice: next.cloudVoice, voiceStyle: next.voiceStyle, language: next.language });
    refreshTray();
    return { settings: next, hotkeyOk: !next.hotkey || registeredHotkey === next.hotkey };
  });
  ipcMain.handle("avatars:list", (e) => (fromSettings(e) ? avatars.list() : null));
  ipcMain.handle("avatars:select", async (e, id) => {
    if (!fromSettings(e) || !avatars.byId(id)) return { ok: false };
    const sender = e.sender;
    try {
      await avatars.install(id, (p) => !sender.isDestroyed() && sender.send("avatars:progress", { id, progress: p }));
    } catch (err) {
      console.error("avatar download failed", err);
      return { ok: false, error: String(err.message || err) };
    }
    settings.set({ avatarId: id });
    sendToCompanion("companion:avatar", avatars.definition());
    return { ok: true, list: avatars.list() };
  });
  ipcMain.on("settings:login", (e) => fromSettings(e) && startLogin());
  ipcMain.on("settings:logout", (e) => fromSettings(e) && auth.logout());

  // The web app preload asks whether to install the speech polyfill.
  ipcMain.on("webapp:is-trusted", (e) => {
    e.returnValue = isTrustedOrigin(e.senderFrame?.url || "");
  });
}

// ----------------------------------------------------------- lifecycle ----
app.whenReady().then(() => {
  registerAppProtocol();
  setupPermissions();
  setupIpc();
  auth.load();
  auth.fetchProfile();
  auth.events.on("change", (state) => {
    refreshTray();
    sendToCompanion("companion:auth", state);
    if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send("settings:auth", state);
  });

  createCompanion();
  createTray();
  registerHotkey();
  skills.warmUp();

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
        const r = await assistant.ask("jam berapa sekarang", skillContext());
        log("ask(jam berapa)", JSON.stringify(r));
        const v = await skills.execute("get_system_status", { topic: "all" }, skillContext());
        log("status", JSON.stringify(v));
        const o = await assistant.ask("apa kabar?", skillContext());
        log("ask(apa kabar, logged out)", JSON.stringify(o));
        // SELFTEST_AVATARS=girl4,shizuku : download, switch to and capture each avatar.
        const out = selftestArg.slice("--selftest=".length);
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
