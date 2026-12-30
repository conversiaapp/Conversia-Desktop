// IPC handlers for the avatar (companion) and settings windows. Every handler
// checks which window sent it (fromCompanion / fromSettings) before acting.
// main.js owns the windows and app state and passes them in as ctx; windows and
// hotkeys are getters because they change while the app runs.
const { app, ipcMain, Menu, screen, shell, dialog, systemPreferences } = require("electron");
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

/** @param {object} ctx companion(), settingsWin(), hotkeys() and main.js helpers */
module.exports = function setupIpc(ctx) {
  const alive = (w) => w && !w.isDestroyed();
  const fromCompanion = (e) => alive(ctx.companion()) && e.sender === ctx.companion().webContents;
  const fromSettings = (e) => alive(ctx.settingsWin()) && e.sender === ctx.settingsWin().webContents;

  ipcMain.handle("assistant:ask", async (e, text) => {
    if (!fromCompanion(e)) return null;
    const out = await assistant.ask(text, ctx.skillContext());
    ctx.proactive?.userTalked();
    return out;
  });

  // The AI line the avatar opens with (proactive opener), or null for the fixed greeting.
  ipcMain.handle("companion:opener", async (e) => {
    if (!fromCompanion(e)) return null;
    return ctx.proactive ? ctx.proactive.opener() : null;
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
      voice: ctx.companionVoice(s),
      avatar: avatars.definition(),
      hotkey: ctx.hotkeys().talk,
      showHotkey: ctx.hotkeys().show,
      firstRun: !s.firstRunDone,
      // Open with an AI line for the chosen activity (web Talk page behaviour).
      aiGreeting: !!(s.proactive && s.greetOnOpen && (auth.getState().loggedIn || s.llmProvider !== "conversia")),
    };
  });

  ipcMain.on("companion:first-run-done", (e) => {
    if (fromCompanion(e)) settings.set({ firstRunDone: true });
  });

  // Idle mode "hide": the avatar leaves the screen; the tray, the shortcut or a notification brings it back.
  ipcMain.on("companion:idle-hide", (e) => {
    if (!fromCompanion(e) || settings.get().avatarIdle !== "hide") return;
    ctx.companion().hide();
    ctx.refreshTray();
  });

  ipcMain.on("companion:ignore-mouse", (e, ignore) => {
    if (!fromCompanion(e)) return;
    ctx.companion().setIgnoreMouseEvents(!!ignore, { forward: true });
  });

  ipcMain.on("companion:move-by", (e, dx, dy) => {
    if (!fromCompanion(e)) return;
    const [x, y] = ctx.companion().getPosition();
    ctx.companion().setPosition(Math.round(x + dx), Math.round(y + dy));
  });

  ipcMain.handle("companion:cursor", (e) => {
    if (!fromCompanion(e)) return null;
    const p = screen.getCursorScreenPoint();
    const b = ctx.companion().getBounds();
    return { x: p.x - b.x, y: p.y - b.y, w: b.width, h: b.height };
  });

  ipcMain.on("companion:menu", (e) => {
    if (!fromCompanion(e)) return;
    const state = auth.getState();
    Menu.buildFromTemplate([
      { label: "Ganti avatar", submenu: ctx.avatarMenuItems() },
      { type: "separator" },
      state.loggedIn
        ? { label: `Keluar (${state.user?.email || "akun"})`, click: () => auth.logout() }
        : { label: "Masuk dengan Google", click: () => ctx.startLogin() },
      { label: "Mulai percakapan baru", click: () => assistant.reset() },
      { type: "separator" },
      { label: "Pengaturan", click: () => ctx.openSettings() },
      { label: "Sembunyikan avatar", click: () => ctx.companion().hide() },
      { label: "Keluar dari Conversia", click: () => app.quit() },
    ]).popup({ window: ctx.companion() });
  });

  ipcMain.on("companion:login", (e) => {
    if (fromCompanion(e)) ctx.startLogin();
  });
  ipcMain.on("companion:avatar-menu", (e) => {
    if (fromCompanion(e)) Menu.buildFromTemplate(ctx.avatarMenuItems()).popup({ window: ctx.companion() });
  });
  ipcMain.on("companion:open-settings", (e) => {
    if (fromCompanion(e)) ctx.openSettings();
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
    if (fromCompanion(e)) ctx.openBilling();
  });
  ipcMain.on("settings:open-billing", (e) => {
    if (fromSettings(e)) ctx.openBilling();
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
      "talkMode", "practiceLanguage", "proactive", "chattiness", "greetOnOpen",
      "agentEnabled", "agentMaxSteps", "confirmRisky", "capabilities", "historyDays",
    ];
    const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowedKeys.includes(k)));
    const before = settings.get();
    const next = settings.set(clean);
    if (next.launchAtStartup !== before.launchAtStartup) ctx.applyLaunchAtStartup(next.launchAtStartup);
    if (next.hotkey !== before.hotkey || next.showHotkey !== before.showHotkey) ctx.registerHotkey();
    if (next.historyDays !== before.historyDays) assistant.applyHistorySetting();
    if (JSON.stringify(next.pets) !== JSON.stringify(before.pets) || next.petScale !== before.petScale) pets.apply();
    if (next.avatarScale !== before.avatarScale && ctx.companion()) {
      const b = ctx.companion().getBounds();
      const size = ctx.companionSize();
      ctx.companion().setBounds({ x: b.x + b.width - size.width, y: b.y + b.height - size.height, ...size });
      ctx.sendToCompanion("companion:resized");
    }
    ctx.sendToCompanion("companion:settings", ctx.companionVoice(next));
    ctx.refreshTray();
    const sharedChanged = sync.SHARED.filter((k) => k in clean && next[k] !== before[k]);
    // Only what changed: keys this PC never touched keep the account's values.
    if (sharedChanged.length) sync.push(Object.fromEntries(sharedChanged.map((k) => [k, next[k]])));
    return {
      settings: next,
      hotkeyOk: !next.hotkey || ctx.hotkeys().talk === next.hotkey,
      showHotkeyOk: !next.showHotkey || ctx.hotkeys().show === next.showHotkey,
    };
  });
  ipcMain.handle("avatars:list", (e) => (fromSettings(e) ? avatars.list() : null));
  ipcMain.handle("pets:list", (e) => (fromSettings(e) ? { list: pets.list(), max: pets.MAX_PETS, pats: settings.get().petPats || {} } : null));
  ipcMain.on("companion:music", (e, on) => fromCompanion(e) && pets.setMusic(on));
  ipcMain.handle("avatars:select", async (e, id) => {
    if (!fromSettings(e) || !avatars.byId(id)) return { ok: false };
    const res = await ctx.selectAvatar(id);
    return { ok: res.ok, error: res.error, list: avatars.list() };
  });
  ipcMain.on("settings:login", (e) => fromSettings(e) && ctx.startLogin());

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
    const r = await dialog.showOpenDialog(ctx.settingsWin(), { title: "Pilih folder untuk asisten", properties: ["openDirectory"] });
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
    if (next.launchAtStartup !== before.launchAtStartup) ctx.applyLaunchAtStartup(next.launchAtStartup);
    ctx.registerHotkey();
    ctx.sendToCompanion("companion:settings", ctx.companionVoice(next));
    if (next.avatarId !== before.avatarId) ctx.selectAvatar(next.avatarId, { announce: false });
    ctx.refreshTray();
    return { settings: next, keys: {} };
  });
  ipcMain.on("settings:logout", (e) => fromSettings(e) && auth.logout());

};
