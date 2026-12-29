// Desktop pets: small Live2D animals and chibis, and animated Noto emoji
// animals (Lottie), that live on the taskbar.
//
// Each pet is its own tiny transparent window. The main process owns where
// it is and what it is doing (a small state machine, ~30 ticks a second) and
// moves the window; the renderer only draws: it plays the motions for the
// mode it is told, hops while walking, flips to face the way it goes, and
// reports grabs, drops and pats.
//
// Modes: idle, walk, run, groom, hop, sit, sleep, held, fall, dizzy, happy,
// chase (the cursor), visit (the avatar), play / flee (another pet), dance
// (music), alert (a notification).

const path = require("path");
const { BrowserWindow, screen, powerMonitor, Menu } = require("electron");

const CATALOG = [
  { id: "tororo", name: "Tororo", kind: "Kucing putih", file: "assets/pets/tororo/tororo.model3.json", speed: 75, aliases: ["kucing putih", "tororo", "putih"] },
  { id: "hijiki", name: "Hijiki", kind: "Kucing hitam", file: "assets/pets/hijiki/hijiki.model3.json", speed: 85, aliases: ["kucing hitam", "hijiki", "hitam"] },
  { id: "wanko", name: "Wanko", kind: "Anjing di mangkuk", file: "assets/pets/wanko/wanko_touch.model3.json", speed: 55, hopper: true, aliases: ["anjing mangkuk", "anjing di mangkuk", "wanko", "mangkuk"] },
  { id: "koharu", name: "Koharu", kind: "Chibi cewek", file: "assets/pets/koharu/koharu.model3.json", speed: 65, aliases: ["koharu", "chibi cewek"] },
  { id: "haruto", name: "Haruto", kind: "Chibi cowok", file: "assets/pets/haruto/haruto.model3.json", speed: 65, aliases: ["haruto", "chibi cowok"] },
  // Animated Noto emoji (Google, CC BY 4.0): see assets/pets/LICENSE.md.
  { id: "mochi", name: "Mochi", kind: "Anjing", file: "assets/pets/mochi/mochi.lottie.json", speed: 90, aliases: ["mochi", "anjing", "doggy", "guguk", "puppy"] },
  { id: "kero", name: "Kero", kind: "Kodok", file: "assets/pets/kero/kero.lottie.json", speed: 60, hopper: true, aliases: ["kero", "kodok", "katak", "frog"] },
  { id: "piyo", name: "Piyo", kind: "Burung", file: "assets/pets/piyo/piyo.lottie.json", speed: 70, hopper: true, aliases: ["piyo", "burung", "bird", "burung kecil"] },
  { id: "pengu", name: "Pengu", kind: "Penguin", file: "assets/pets/pengu/pengu.lottie.json", speed: 45, aliases: ["pengu", "penguin", "pinguin"] },
  { id: "usagi", name: "Usagi", kind: "Kelinci", file: "assets/pets/usagi/usagi.lottie.json", speed: 80, hopper: true, aliases: ["usagi", "kelinci", "bunny", "rabbit"] },
];
const MAX_PETS = 3;
const BASE_SIZE = 150; // window side in px at petScale 1
const GRAVITY = 2600; // px/s^2
const TICK_MS = 33;

let deps = null; // { appUrl, settings, preload, getCompanion, dev }
const pets = new Map(); // id -> pet
let timer = null;
let musicOn = false;
let lastCursor = { x: 0, y: 0, at: 0 };
let hiddenForFullscreen = false;

const byId = (id) => CATALOG.find((p) => p.id === id);
const rand = (a, b) => a + Math.random() * (b - a);
const now = () => Date.now();
const alive = (w) => w && !w.isDestroyed();

function list() {
  const on = deps ? deps.settings.get().pets || [] : [];
  return CATALOG.map((p) => ({ id: p.id, name: p.name, kind: p.kind, active: on.includes(p.id), thumb: `../../../assets/pets/${p.id}/preview.png` }));
}

/** Find a pet by what the user called it ("kucing hitam", "wanko"). */
function byName(name) {
  const t = String(name || "").toLowerCase().trim();
  if (!t) return null;
  return CATALOG.find((p) => p.aliases.some((a) => t.includes(a))) || (/kucing|cat|kitty|meong/.test(t) ? CATALOG[0] : null);
}

// ------------------------------------------------------------- geometry --
function petSize() {
  const s = Number(deps.settings.get().petScale) || 1;
  return Math.round(BASE_SIZE * s);
}

function areaAt(x, y) {
  return screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea;
}

/** The window top that puts the pet's feet on the taskbar. */
function floorY(p) {
  const a = areaAt(p.x + p.size / 2, p.y + p.size / 2);
  return a.y + a.height - p.size;
}

function bounds(p) {
  const a = areaAt(p.x + p.size / 2, p.y + p.size / 2);
  return { left: a.x - p.size * 0.15, right: a.x + a.width - p.size * 0.85, area: a };
}

// --------------------------------------------------------------- windows --
function createPet(def, index) {
  const size = petSize();
  const primary = screen.getPrimaryDisplay().workArea;
  const p = {
    def,
    size,
    x: primary.x + primary.width * (0.25 + 0.18 * index),
    y: primary.y + primary.height - size - 260, // drops in from above
    vx: rand(-120, 120),
    vy: 0,
    facing: Math.random() < 0.5 ? -1 : 1,
    mode: "fall",
    until: 0,
    target: null,
    other: null,
    hold: null,
    trail: [],
    sent: "",
    nextChase: 0,
    ready: false,
  };
  const win = new BrowserWindow({
    x: Math.round(p.x),
    y: Math.round(p.y),
    width: size,
    height: size,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    backgroundColor: "#00000000",
    title: def.name,
    webPreferences: {
      preload: deps.preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  p.win = win;
  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces(true);
  win.loadURL(deps.appUrl(`src/renderer/pet/index.html?pet=${encodeURIComponent(def.id)}&file=${encodeURIComponent(def.file)}${def.hopper ? "&hop=1" : ""}`));
  win.once("ready-to-show", () => {
    if (!hiddenForFullscreen) win.showInactive();
    win.setIgnoreMouseEvents(true, { forward: true });
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("closed", () => pets.delete(def.id));
  if (process.argv.some((a) => a.startsWith("--selftest="))) {
    win.webContents.on("console-message", (e, level, message) => console.log("[selftest] pet console:", def.id, e.level ?? level, e.message ?? message));
  }
  pets.set(def.id, p);
  return p;
}

function destroyPet(id) {
  const p = pets.get(id);
  pets.delete(id);
  if (p && alive(p.win)) p.win.destroy();
}

/** Open and close pet windows to match settings.pets. */
function apply() {
  if (!deps) return;
  const want = (deps.settings.get().pets || []).filter(byId).slice(0, MAX_PETS);
  for (const id of [...pets.keys()]) if (!want.includes(id)) destroyPet(id);
  want.forEach((id, i) => {
    if (!pets.has(id)) createPet(byId(id), i);
  });
  const size = petSize();
  for (const p of pets.values()) {
    if (p.size !== size) {
      p.y += p.size - size; // keep the feet where they were
      p.size = size;
      place(p);
      send(p, "pet:resized");
    }
  }
  if (pets.size && !timer) {
    timer = setInterval(tick, TICK_MS);
  } else if (!pets.size && timer) {
    clearInterval(timer);
    timer = null;
  }
}

function send(p, channel, payload) {
  if (alive(p.win)) p.win.webContents.send(channel, payload);
}

function fx(p, name) {
  send(p, "pet:fx", name);
}

function place(p) {
  if (!alive(p.win)) return;
  const key = `${Math.round(p.x)},${Math.round(p.y)},${p.size}`;
  if (key === p.placed) return; // standing still: do not touch the window
  p.placed = key;
  p.win.setBounds({ x: Math.round(p.x), y: Math.round(p.y), width: p.size, height: p.size });
}

// ------------------------------------------------------------- behaviour --
function setMode(p, mode, seconds = 0, extra = {}) {
  p.mode = mode;
  p.until = seconds ? now() + seconds * 1000 : 0;
  p.target = extra.target ?? null;
  p.other = extra.other ?? null;
}

function walkTo(p, x, run = false) {
  const b = bounds(p);
  const tx = Math.max(b.left, Math.min(b.right, x));
  setMode(p, run ? "run" : "walk", 0, { target: tx });
}

function companionSpot(p) {
  const c = deps.getCompanion();
  if (!alive(c) || !c.isVisible()) return null;
  const cb = c.getBounds();
  const a = bounds(p).area;
  // Only when the avatar stands on the same floor, roughly.
  if (cb.x + cb.width < a.x || cb.x > a.x + a.width || Math.abs(cb.y + cb.height - (a.y + a.height)) > 80) return null;
  // Pets already there sit further out, so they do not pile up.
  const taken = [...pets.values()].filter((o) => o !== p && (o.mode === "visit" || (o.mode === "sit" && Math.abs(o.x + o.size / 2 - (cb.x + cb.width / 2)) < cb.width / 2 + o.size))).length;
  const left = cb.x - p.size * (0.7 + 0.6 * taken);
  const right = cb.x + cb.width - p.size * (0.3 - 0.6 * taken);
  return Math.abs(p.x - left) < Math.abs(p.x - right) ? left : right;
}

/** Pick what to do next after a pause. */
function chooseNext(p) {
  const b = bounds(p);
  const others = [...pets.values()].filter((o) => o !== p && ["idle", "walk", "groom", "sit"].includes(o.mode));
  const visit = deps.settings.get().petVisit !== false ? companionSpot(p) : null;
  const options = [
    [36, () => walkTo(p, rand(b.left, b.right))],
    [9, () => walkTo(p, rand(b.left, b.right), true)],
    [20, () => setMode(p, "idle", rand(3, 7))],
    [12, () => setMode(p, "groom", rand(2.5, 4))],
    [8, () => setMode(p, "sit", rand(6, 14))],
    [7, () => jump(p, rand(-60, 60), rand(520, 760))],
    [visit != null ? 6 : 0, () => setMode(p, "visit", 0, { target: visit })],
    [others.length ? 10 : 0, () => {
      const o = others[Math.floor(Math.random() * others.length)];
      setMode(p, "play", 12, { other: o });
      setMode(o, "flee", 12, { other: p });
    }],
  ].filter(([w]) => w > 0);
  let r = Math.random() * options.reduce((s, [w]) => s + w, 0);
  for (const [w, act] of options) {
    r -= w;
    if (r <= 0) return act();
  }
}

function jump(p, vx, up) {
  p.vx = vx;
  p.vy = -up;
  setMode(p, "fall");
}

function moveToward(p, tx, speed, dt) {
  const dx = tx - p.x;
  if (Math.abs(dx) < 4) return true;
  p.facing = dx > 0 ? 1 : -1;
  p.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
  return false;
}

let lastTick = now();
function tick() {
  const t = now();
  const dt = Math.min(0.1, (t - lastTick) / 1000);
  lastTick = t;
  const s = deps.settings.get();
  const cursor = screen.getCursorScreenPoint();
  if (cursor.x !== lastCursor.x || cursor.y !== lastCursor.y) lastCursor = { ...cursor, at: t };
  const idleFor = powerMonitor.getSystemIdleTime();

  for (const p of pets.values()) {
    if (!p.ready || !alive(p.win)) continue;
    const speed = p.def.speed;
    const floor = floorY(p);
    const free = ["idle", "walk", "groom", "sit"].includes(p.mode);

    // Sleep when nobody uses the PC; wake up when they come back.
    if (s.petSleep !== false && free && idleFor > 120) setMode(p, "sleep");
    if (p.mode === "sleep" && idleFor < 2 && (!p.until || t > p.until)) {
      fx(p, "wake");
      setMode(p, "idle", rand(1, 2));
    }
    // Music playing: dance where you are.
    if (musicOn && free) setMode(p, "dance");
    if (p.mode === "dance" && !musicOn) setMode(p, "idle", 1);

    // Chase a cursor moving near the taskbar.
    if (s.petChase !== false && free && t > p.nextChase && t - lastCursor.at < 400) {
      const cx = cursor.x - p.size / 2;
      const near = Math.abs(cx - p.x) < 320 && cursor.y > floor - 140 && cursor.y < floor + p.size + 60;
      const over = cursor.x > p.x && cursor.x < p.x + p.size && cursor.y > p.y && cursor.y < p.y + p.size;
      if (near && !over && Math.random() < 0.06) {
        p.nextChase = t + 14000;
        setMode(p, "chase", 6);
      }
    }

    switch (p.mode) {
      case "held": {
        if (t - p.hold.at > 30000) {
          // the drop never arrived (mouse released somewhere we did not see)
          setMode(p, "fall");
          break;
        }
        p.x = cursor.x - p.hold.dx;
        p.y = cursor.y - p.hold.dy;
        p.trail.push({ x: cursor.x, y: cursor.y, t });
        while (p.trail.length > 6) p.trail.shift();
        break;
      }
      case "fall": {
        p.vy += GRAVITY * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const b = bounds(p);
        if (p.x < b.left) (p.x = b.left), (p.vx = Math.abs(p.vx) * 0.5);
        if (p.x > b.right) (p.x = b.right), (p.vx = -Math.abs(p.vx) * 0.5);
        if (p.vx) p.facing = p.vx > 0 ? 1 : -1;
        if (p.y >= floor) {
          p.y = floor;
          const impact = p.vy;
          if (impact > 900) {
            p.vy = -impact * 0.32;
            p.vx *= 0.6;
            fx(p, "bump");
          } else {
            p.vy = 0;
            p.vx = 0;
            if (p.thrown) {
              p.thrown = false;
              fx(p, "dizzy");
              setMode(p, "dizzy", 2.2);
            } else setMode(p, "idle", rand(0.8, 2));
          }
        }
        break;
      }
      case "walk":
      case "run": {
        p.y = floor;
        if (moveToward(p, p.target, p.mode === "run" ? speed * 2.6 : speed, dt)) setMode(p, "idle", rand(1.5, 4));
        break;
      }
      case "visit": {
        p.y = floor;
        if (p.target == null || moveToward(p, p.target, speed * 1.3, dt)) {
          const c = deps.getCompanion();
          if (alive(c)) p.facing = c.getBounds().x + c.getBounds().width / 2 > p.x + p.size / 2 ? 1 : -1;
          fx(p, "heart");
          setMode(p, "sit", rand(8, 14));
        }
        break;
      }
      case "chase": {
        p.y = floor;
        if (moveToward(p, cursor.x - p.size / 2, speed * 3, dt)) {
          fx(p, "pounce");
          jump(p, p.facing * 120, 620);
        } else if (t > p.until) setMode(p, "idle", 2);
        break;
      }
      case "play": {
        p.y = floor;
        const o = p.other;
        if (!o || !pets.has(o.def.id) || o.mode !== "flee" || t > p.until) {
          setMode(p, "idle", 2);
          break;
        }
        if (moveToward(p, o.x - p.facing * p.size * 0.4, speed * 2.4, dt)) {
          fx(p, "heart");
          fx(o, "heart");
          jump(p, 0, 520);
          jump(o, 0, 520);
        }
        break;
      }
      case "flee": {
        p.y = floor;
        const o = p.other;
        if (!o || !pets.has(o.def.id) || o.mode !== "play" || t > p.until) {
          setMode(p, "idle", 2);
          break;
        }
        const b = bounds(p);
        const away = p.x >= o.x ? 1 : -1;
        let tx = p.x + away * 200;
        if (tx < b.left + 10 || tx > b.right - 10) tx = p.x - away * 260; // cornered: dodge past
        moveToward(p, tx, speed * 2.2, dt);
        break;
      }
      case "dance": {
        p.y = floor;
        if (t > (p.flipAt || 0)) {
          p.flipAt = t + 900;
          p.facing = -p.facing;
        }
        break;
      }
      default: {
        // idle, groom, sit, happy, dizzy, alert, sleep
        if (p.y < floor - 2) {
          // the taskbar moved or the display changed: drop down
          p.vx = 0;
          p.vy = 0;
          setMode(p, "fall");
          break;
        }
        p.y = floor;
        if (p.until && t > p.until && p.mode !== "sleep") chooseNext(p);
      }
    }

    place(p);
    const state = `${p.mode}|${p.facing}`;
    if (state !== p.sent) {
      p.sent = state;
      send(p, "pet:state", { mode: p.mode, facing: p.facing });
    }
  }
}

// ---------------------------------------------------------- from renderer --
function petOf(e) {
  for (const p of pets.values()) if (alive(p.win) && e.sender === p.win.webContents) return p;
  return null;
}

const handlers = {
  "pet:ready": (p) => {
    p.ready = true;
    send(p, "pet:state", { mode: p.mode, facing: p.facing });
  },
  "pet:ignore-mouse": (p, ignore) => p.win.setIgnoreMouseEvents(!!ignore, { forward: true }),
  "pet:grab": (p) => {
    const c = screen.getCursorScreenPoint();
    p.hold = { dx: c.x - p.x, dy: c.y - p.y, x: c.x, y: c.y, at: now() };
    p.trail = [];
    p.wasSleeping = p.mode === "sleep";
    setMode(p, "held");
    fx(p, "grab");
  },
  "pet:drop": (p) => {
    if (p.mode !== "held") return;
    const c = screen.getCursorScreenPoint();
    const moved = Math.hypot(c.x - p.hold.x, c.y - p.hold.y);
    if (moved < 6 && now() - p.hold.at < 450) return pat(p, p.wasSleeping);
    const a = p.trail[0];
    const b = p.trail[p.trail.length - 1];
    const span = a && b ? Math.max(0.016, (b.t - a.t) / 1000) : 1;
    p.vx = a && b ? Math.max(-1800, Math.min(1800, (b.x - a.x) / span)) : 0;
    p.vy = a && b ? Math.max(-1800, Math.min(1800, (b.y - a.y) / span)) : 0;
    p.thrown = Math.hypot(p.vx, p.vy) > 700;
    setMode(p, "fall");
  },
  "pet:pat": (p) => pat(p, p.mode === "sleep"),
  "pet:menu": (p) => {
    const s = deps.settings.get();
    const others = (s.pets || []).filter((id) => id !== p.def.id);
    Menu.buildFromTemplate([
      { label: `${p.def.name} · ${p.def.kind}`, enabled: false },
      { type: "separator" },
      { label: "Elus", click: () => pat(p, p.mode === "sleep") },
      { label: "Ajak lompat", click: () => jump(p, p.facing * 80, 700) },
      p.mode === "sleep" ? { label: "Bangunkan", click: () => (fx(p, "wake"), setMode(p, "idle", 2)) } : { label: "Suruh tidur", click: () => setMode(p, "sleep", 30) },
      { label: "Ke avatar", click: () => setMode(p, "visit", 0, { target: companionSpot(p) }) },
      { type: "separator" },
      { label: `Simpan ${p.def.name} dulu`, click: () => savePets(others) },
      { label: "Atur pet...", click: () => deps.openSettings?.("pet") },
    ]).popup({ window: p.win });
  },
};

function savePets(ids) {
  deps.settings.set({ pets: ids.slice(-MAX_PETS) });
  apply();
  deps.onChange?.();
}

function pat(p, wake) {
  if (wake) fx(p, "wake");
  fx(p, "heart");
  const s = deps.settings.get();
  const pats = { ...(s.petPats || {}) };
  pats[p.def.id] = (pats[p.def.id] || 0) + 1;
  deps.settings.set({ petPats: pats });
  setMode(p, "happy", 1.8);
}

// ------------------------------------------------------------ from outside --
/** Music started or stopped on the PC (from the avatar's music reaction). */
function setMusic(on) {
  musicOn = !!on;
}

/** A timer or reminder fired: pets look up and hop. */
function alert() {
  for (const p of pets.values()) {
    if (p.mode === "held") continue;
    if (p.mode === "sleep") fx(p, "wake");
    fx(p, "alert");
    jump(p, 0, 560);
  }
}

/** Commands from the assistant ("panggil kucingnya", "pet tidur", ...). */
function command(action, name) {
  const s = deps.settings.get();
  let target = name ? byName(name) : null;
  if (name && !target) return { ok: false, error: `Aku nggak punya pet ${name}. Pilihannya: ${CATALOG.map((p) => p.name).join(", ")}.` };
  if (action === "show" || action === "add") {
    const id = target?.id || CATALOG[0].id;
    const on = (s.pets || []).filter((x) => x !== id);
    on.push(id);
    savePets(on);
    return { ok: true, text: `${byId(id).name} datang!` };
  }
  if (action === "hide") {
    savePets(target ? (s.pets || []).filter((x) => x !== target.id) : []);
    return { ok: true, text: target ? `${target.name} pulang dulu ya.` : "Semua pet istirahat dulu." };
  }
  const chosen = target ? [pets.get(target.id)].filter(Boolean) : [...pets.values()];
  if (!chosen.length) return { ok: false, error: target ? `${target.name} belum keluar. Bilang "keluarin ${target.name}" dulu.` : 'Belum ada pet. Bilang "keluarin kucing" atau pilih di Pengaturan > Pet.' };
  const cursor = screen.getCursorScreenPoint();
  for (const p of chosen) {
    if (p.mode === "sleep" && action !== "sleep") fx(p, "wake");
    if (action === "come") walkTo(p, cursor.x - p.size / 2, true);
    else if (action === "sleep") setMode(p, "sleep", 30);
    else if (action === "wake") setMode(p, "idle", 2);
    else if (action === "jump") jump(p, p.facing * 80, 720);
    else if (action === "play") chooseNext(p);
    else if (action === "visit") setMode(p, "visit", 0, { target: companionSpot(p) });
  }
  const who = chosen.map((p) => p.def.name).join(" dan ");
  const say = { come: `${who} lari ke sini!`, sleep: `${who} tidur dulu. zZz`, wake: `${who} bangun!`, jump: `Hop! ${who} lompat.`, play: `${who} lagi main.`, visit: `${who} mampir ke aku.` };
  return { ok: true, text: say[action] || `${who} siap.` };
}

/** Hide every pet while a full-screen app is in front (B6), and bring them back after. */
function setFullscreenHidden(hidden) {
  hiddenForFullscreen = !!hidden;
  for (const p of pets.values()) {
    if (!alive(p.win)) continue;
    if (hiddenForFullscreen) p.win.hide();
    else p.win.showInactive();
  }
}

function init(options) {
  deps = options;
  const { ipcMain } = require("electron");
  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.on(channel, (e, arg) => {
      const p = petOf(e);
      if (p) fn(p, arg);
    });
  }
  apply();
}

function names() {
  return CATALOG.map((p) => p.name);
}

module.exports = { CATALOG, MAX_PETS, init, apply, list, setMusic, alert, command, byName, names, setFullscreenHidden, _pets: pets };
