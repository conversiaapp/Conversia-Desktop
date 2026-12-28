// tray.js with a fake Electron and fake settings/auth/pets: the menu has the same
// items as before the split, and every item calls the right action.
// Nothing here reads or writes the real settings file.
const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");
const path = require("path");

const calls = [];
let state = { loggedIn: false };
let store = { pets: [], launchAtStartup: false };
let lastMenu = null;
let tooltip = "";
const trayHandlers = {};

const fakes = {
  electron: {
    app: { quit: () => calls.push("quit") },
    Menu: { buildFromTemplate: (t) => (lastMenu = t) },
    nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
    Tray: class {
      on(ev, fn) { trayHandlers[ev] = fn; }
      setToolTip(t) { tooltip = t; }
      setContextMenu() {}
    },
  },
  "./settings": { get: () => store, set: (p) => (store = { ...store, ...p }) },
  "./auth": { getState: () => state, logout: () => calls.push("logout") },
  "./pets": {
    MAX_PETS: 2,
    list: () => ["tororo", "mochi", "kero"].map((id) => ({ id, name: id, kind: "x", active: store.pets.includes(id) })),
    apply: () => calls.push("pets.apply"),
  },
};
const realLoad = Module._load;
Module._load = function (req, parent, ...rest) {
  if (req in fakes && (req === "electron" || parent?.filename?.endsWith(`${path.sep}tray.js`))) return fakes[req];
  return realLoad.call(this, req, parent, ...rest);
};

const act = (name) => (...a) => calls.push(a.length ? `${name}:${a.join(",")}` : name);
const tray = require("../src/main/tray")({
  companion: () => ({ isVisible: () => false }),
  hotkeys: () => ({ talk: "Ctrl+Shift+Space", show: null }),
  prettyKey: (k) => k.replace(/\+/g, " + "),
  toggleCompanion: act("toggle"),
  talkHotkey: act("talk"),
  avatarMenuItems: () => [{ label: "Mao" }],
  openSettings: act("settings"),
  openWebAssistant: act("web"),
  startLogin: act("login"),
  applyLaunchAtStartup: act("startup"),
  petsChanged: act("petsChanged"),
});
const item = (label) => lastMenu.find((i) => i.label?.startsWith(label));

test("refresh before create does nothing", () => {
  tray.refresh();
  assert.equal(lastMenu, null);
});

test("menu items in the same order as before", () => {
  tray.create();
  assert.deepEqual(
    lastMenu.map((i) => i.label || i.type),
    ["Tampilkan avatar", "Ajak bicara  (Ctrl + Shift + Space)", "separator", "Ganti avatar", "Pet", "Pengaturan",
      "Buka Conversia Assistant di web", "separator", "Masuk dengan Google", "Jalankan saat Windows mulai", "separator", "Keluar dari Conversia"],
  );
  assert.equal(tooltip, "Conversia");
  assert.deepEqual(item("Ganti avatar").submenu, [{ label: "Mao" }]);
});

test("each item calls its action", () => {
  calls.length = 0;
  item("Tampilkan").click();
  item("Ajak bicara").click();
  item("Pengaturan").click();
  item("Buka Conversia").click();
  item("Masuk").click();
  item("Jalankan").click({ checked: true });
  item("Keluar dari").click();
  trayHandlers.click();
  trayHandlers["double-click"]();
  assert.deepEqual(calls, ["toggle", "talk", "settings", "web", "login", "startup:true", "quit", "toggle", "settings"]);
});

test("logged in: tooltip and logout item", () => {
  state = { loggedIn: true, user: { name: "Rina", email: "r@example.test" } };
  tray.refresh();
  assert.equal(tooltip, "Conversia - Rina");
  calls.length = 0;
  item("Keluar (r@example.test)").click();
  assert.deepEqual(calls, ["logout"]);
});

test("pet submenu: add, limit, put all away", () => {
  const pet = () => item("Pet").submenu;
  calls.length = 0;
  pet()[0].click({ checked: true });
  tray.refresh();
  pet()[1].click({ checked: true });
  tray.refresh();
  assert.deepEqual(store.pets, ["tororo", "mochi"]);
  assert.equal(pet()[2].enabled, false, "third pet is blocked at MAX_PETS");
  assert.equal(pet()[4].label, "Simpan semua pet");
  pet()[4].click();
  assert.deepEqual(store.pets, []);
  assert.deepEqual(calls, ["pets.apply", "petsChanged", "pets.apply", "petsChanged", "pets.apply", "petsChanged"]);
  tray.refresh();
  assert.equal(pet()[4].enabled, false);
  calls.length = 0;
  pet()[5].click();
  assert.deepEqual(calls, ["settings:pet"]);
});
