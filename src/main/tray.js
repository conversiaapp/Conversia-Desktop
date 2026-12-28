// The tray icon and its menu. main.js gives the windows, hotkeys and actions
// through ctx, so this file holds no app state of its own besides the Tray.
const path = require("path");
const { app, Tray, Menu, nativeImage } = require("electron");
const settings = require("./settings");
const auth = require("./auth");
const pets = require("./pets");

const TRAY_ICON = path.join(__dirname, "..", "..", "assets", "tray.png");

function trayImage() {
  const img = nativeImage.createFromPath(TRAY_ICON);
  return img.isEmpty() ? img : img.resize({ width: 16, height: 16, quality: "best" });
}

module.exports = function setupTray(ctx) {
  let tray = null;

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
          ctx.petsChanged();
        },
      })),
      { type: "separator" },
      { label: on.length ? "Simpan semua pet" : `Pilih sampai ${pets.MAX_PETS} pet`, enabled: on.length > 0, click: () => (settings.set({ pets: [] }), pets.apply(), ctx.petsChanged()) },
      { label: "Atur pet...", click: () => ctx.openSettings("pet") },
    ];
  }

  function refresh() {
    if (!tray) return;
    const state = auth.getState();
    const visible = ctx.companion()?.isVisible();
    const s = settings.get();
    const { talk, show } = ctx.hotkeys();
    tray.setToolTip(state.loggedIn ? `Conversia - ${state.user?.name || state.user?.email || "masuk"}` : "Conversia");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: `${visible ? "Sembunyikan avatar" : "Tampilkan avatar"}${show ? `  (${ctx.prettyKey(show)})` : ""}`,
          click: () => ctx.toggleCompanion(),
        },
        { label: `Ajak bicara${talk ? `  (${ctx.prettyKey(talk)})` : ""}`, click: () => ctx.talkHotkey() },
        { type: "separator" },
        { label: "Ganti avatar", submenu: ctx.avatarMenuItems() },
        { label: "Pet", submenu: petMenuItems() },
        { label: "Pengaturan", click: () => ctx.openSettings() },
        { label: "Buka Conversia Assistant di web", click: () => ctx.openWebAssistant() },
        { type: "separator" },
        state.loggedIn
          ? { label: `Keluar (${state.user?.email || "akun"})`, click: () => auth.logout() }
          : { label: "Masuk dengan Google", click: () => ctx.startLogin() },
        {
          label: "Jalankan saat Windows mulai",
          type: "checkbox",
          checked: !!s.launchAtStartup,
          click: (item) => ctx.applyLaunchAtStartup(item.checked),
        },
        { type: "separator" },
        { label: "Keluar dari Conversia", click: () => app.quit() },
      ]),
    );
  }

  function create() {
    tray = new Tray(trayImage());
    tray.on("click", () => ctx.toggleCompanion());
    tray.on("double-click", () => ctx.openSettings());
    refresh();
  }

  return { create, refresh };
};
