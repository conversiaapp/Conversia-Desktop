// Builds the app, installer and tray icons from assets/icon.png: the Conversia
// dashboard icon (blue head on white, 1024px square, from the web's
// public/brand set). Each output is that square with rounded corners.
// Run: npx electron scripts/make-icon.js
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(ROOT, "assets", "icon.png")).toString("base64");

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL("data:text/html,<canvas></canvas>");
  const render = (size, pad, bg) =>
    win.webContents.executeJavaScript(`new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas"); c.width = c.height = ${size};
        const g = c.getContext("2d");
        ${bg ? `g.fillStyle = "${bg}"; const r = ${size} * 0.22; g.beginPath(); g.roundRect(0, 0, ${size}, ${size}, r); g.fill();` : ""}
        const box = ${size} * (1 - 2 * ${pad});
        const s = Math.min(box / img.width, box / img.height);
        const w = img.width * s, h = img.height * s;
        g.imageSmoothingQuality = "high";
        ${bg ? "g.clip();" : ""}
        g.drawImage(img, (${size} - w) / 2, (${size} - h) / 2, w, h);
        res(c.toDataURL("image/png").split(",")[1]);
      };
      img.src = "data:image/png;base64,${src}";
    })`);
  const out = (file, b64) => fs.writeFileSync(file, Buffer.from(b64, "base64"));
  out(path.join(ROOT, "build", "icon.png"), await render(512, 0, "#ffffff"));
  out(path.join(ROOT, "assets", "app-icon.png"), await render(256, 0, "#ffffff"));
  out(path.join(ROOT, "assets", "tray.png"), await render(32, 0, "#ffffff"));
  console.log("icons written");
  app.quit();
});
