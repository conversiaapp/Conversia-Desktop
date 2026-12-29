// Development-only smoke test:  electron . --selftest=<output dir>
// Captures the companion and settings windows to PNG, prints renderer
// console output, then quits. Never runs in a packaged build.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");

module.exports = function selfTest(dir, { companion, openSettings, getSettingsWin, ctx }) {
  if (app.isPackaged) return;
  fs.mkdirSync(dir, { recursive: true });
  const log = (...a) => console.log("[selftest]", ...a);
  companion.webContents.on("console-message", (e) => log("companion console:", e.level, e.message));
  companion.webContents.on("render-process-gone", (_e, d) => log("companion crashed", d.reason));

  setTimeout(async () => {
    try {
      const img = await companion.webContents.capturePage();
      fs.writeFileSync(path.join(dir, "companion.png"), img.toPNG());
      log("companion bounds", JSON.stringify(companion.getBounds()));
      const info = await companion.webContents.executeJavaScript(
        "({ pixi: typeof PIXI, live2d: typeof (PIXI && PIXI.live2d), bubble: document.getElementById('bubble-text').textContent, hidden: document.getElementById('bubble').hidden })",
      );
      log("companion info", JSON.stringify(info));
      openSettings();
      await new Promise((r) => setTimeout(r, 2500));
      const s = getSettingsWin();
      try {
        if (s) fs.writeFileSync(path.join(dir, "settings.png"), (await s.webContents.capturePage()).toPNG());
      } catch (err) {
        log("settings-capture-failed", err.message, JSON.stringify({ visible: s?.isVisible(), crashed: s?.webContents.isCrashed(), url: s?.webContents.getURL() }));
      }
      if (ctx) await extras(log, dir, { companion, getSettingsWin, ...ctx });
    } catch (e) {
      log("error", e && e.stack);
    }
    log("done");
    app.exit(0);
  }, Number(process.env.SELFTEST_DELAY || 9000));
};

// Optional steps, chosen with SELFTEST_* environment variables (see docs/desktop/PETS.md in the monorepo root
// and the comments below). Moved out of main.js: this file is not in the installer.
async function extras(log, out, { companion, getSettingsWin, settings, pets, auth, assistant, skills, skillContext, avatars, sendToCompanion, hotkeys }) {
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
  if (process.env.SELFTEST_SETTINGS_JS && getSettingsWin()) {
    const code = require("fs").readFileSync(process.env.SELFTEST_SETTINGS_JS, "utf8");
    log("settings-js", JSON.stringify(await getSettingsWin().webContents.executeJavaScript(code)));
    require("fs").writeFileSync(require("path").join(out, "settings-js.png"), (await getSettingsWin().webContents.capturePage()).toPNG());
  }
  // SELFTEST_TABS=1 : capture every tab of the settings window.
  if (process.env.SELFTEST_TABS && getSettingsWin()) {
    const tabs = await getSettingsWin().webContents.executeJavaScript("[...document.querySelectorAll('nav [data-tab]')].map((b) => b.dataset.tab)");
    for (const t of tabs) {
      await getSettingsWin().webContents.executeJavaScript(`document.querySelector('[data-tab="${t}"]').click()`);
      await new Promise((r) => setTimeout(r, 400));
      require("fs").writeFileSync(require("path").join(out, `settings-${t}.png`), (await getSettingsWin().webContents.capturePage()).toPNG());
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
    log("shortcuts", JSON.stringify({ talk: hotkeys().talk, show: hotkeys().show }));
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
}
