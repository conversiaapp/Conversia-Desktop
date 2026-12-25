// Development-only smoke test:  electron . --selftest=<output dir>
// Captures the companion and settings windows to PNG, prints renderer
// console output, then quits. Never runs in a packaged build.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");

module.exports = function selfTest(dir, { companion, openSettings, getSettingsWin, extra }) {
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
      if (s) fs.writeFileSync(path.join(dir, "settings.png"), (await s.webContents.capturePage()).toPNG());
      if (extra) await extra(log);
    } catch (e) {
      log("error", e && e.stack);
    }
    log("done");
    app.exit(0);
  }, Number(process.env.SELFTEST_DELAY || 9000));
};
