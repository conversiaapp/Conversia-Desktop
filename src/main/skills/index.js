// Things the avatar can do on this PC.
//
// Every skill returns { ok, say, data? }:
//   say  - a short Indonesian sentence the avatar can speak when the LLM did
//          not give a reply (offline mode, or a failure)
//   data - facts the LLM needs to answer (battery level, volume, ...)
//
// Tool names and arguments match DESKTOP_TOOLS in
// Conversia-Backend/controller/DesktopAssistantController.js.

const os = require("os");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { app, shell, clipboard, desktopCapturer, screen } = require("electron");
const ps = require("./powershell");
const files = require("./files");
const settings = require("../settings");
const reminders = require("../reminders");
const { allowed } = require("../brain/tools");
const { makeEdufunCourse } = require("./edufun");

const IS_WIN = process.platform === "win32";

const clampInt = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

const done = (say, data) => ({ ok: true, say, ...(data ? { data } : {}) });
const fail = (say) => ({ ok: false, say });
const winOnly = () => fail("Maaf, perintah ini baru tersedia di Windows.");

function detached(cmd, args) {
  return new Promise((resolve, reject) => {
    try {
      const p = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true });
      p.on("error", reject);
      p.unref();
      setTimeout(resolve, 150);
    } catch (e) {
      reject(e);
    }
  });
}

// ---------------------------------------------------------------- volume ----
async function setVolume({ level }) {
  if (!IS_WIN) return winOnly();
  const v = await ps.run("[ConversiaDesktop.Audio]::SetVolume([int]$args[0].level)", {
    level: clampInt(level, 0, 100, 50),
  });
  return done(`Volume sekarang ${v} persen.`, { volume: v });
}

async function changeVolume({ direction, step }) {
  if (!IS_WIN) return winOnly();
  const s = clampInt(step, 1, 100, 10);
  const cur = await ps.run("[ConversiaDesktop.Audio]::GetVolume()");
  const target = direction === "up" ? cur + s : cur - s;
  const v = await ps.run("[ConversiaDesktop.Audio]::SetVolume([int]$args[0].level)", {
    level: clampInt(target, 0, 100, cur),
  });
  return done(
    direction === "up" ? `Suara aku gedein jadi ${v} persen.` : `Suara aku kecilin jadi ${v} persen.`,
    { volume: v, previous: cur },
  );
}

async function setMute({ muted }) {
  if (!IS_WIN) return winOnly();
  const m = await ps.run("[ConversiaDesktop.Audio]::SetMute([bool]$args[0].muted)", { muted: !!muted });
  return done(m ? "Suara aku matikan." : "Suara sudah nyala lagi.", { muted: m });
}

// ----------------------------------------------------------------- media ----
const MEDIA_KEYS = { play_pause: 0xb3, next: 0xb0, previous: 0xb1, stop: 0xb2 };
async function mediaControl({ action }) {
  if (!IS_WIN) return winOnly();
  const vk = MEDIA_KEYS[action];
  if (!vk) return fail("Aku nggak kenal perintah media itu.");
  await ps.run("[ConversiaDesktop.Keys]::Press([byte]$args[0].vk)", { vk });
  const say = {
    play_pause: "Oke, aku putar atau jeda.",
    next: "Lanjut ke lagu berikutnya.",
    previous: "Balik ke lagu sebelumnya.",
    stop: "Pemutaran aku hentikan.",
  }[action];
  return done(say);
}

// ------------------------------------------------------------ brightness ----
async function setBrightness({ level }) {
  if (!IS_WIN) return winOnly();
  const l = clampInt(level, 0, 100, 70);
  try {
    await ps.run(
      "(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1) | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=1;Brightness=[byte]$args[0].level} | Out-Null; $args[0].level",
      { level: l },
    );
    return done(`Kecerahan layar jadi ${l} persen.`, { brightness: l });
  } catch {
    return fail("Kecerahan layar ini nggak bisa aku atur. Biasanya hanya bisa di layar laptop.");
  }
}

async function getBrightness() {
  try {
    return await ps.run(
      "(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness",
    );
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ apps ----
// Built-in Windows apps that are not always listed by Get-StartApps.
const BUILTIN = {
  notepad: ["exe", "notepad.exe"],
  calculator: ["uri", "calculator:"],
  paint: ["exe", "mspaint.exe"],
  explorer: ["exe", "explorer.exe"],
  "task manager": ["exe", "taskmgr.exe"],
  cmd: ["console", "cmd.exe"],
  powershell: ["console", "powershell.exe"],
  terminal: ["exe", "wt.exe"],
  settings: ["uri", "ms-settings:"],
  camera: ["uri", "microsoft.windows.camera:"],
  store: ["uri", "ms-windows-store:"],
  "snipping tool": ["uri", "ms-screenclip:"],
  clock: ["uri", "ms-clock:"],
  "control panel": ["exe", "control.exe"],
};

const ALIASES = {
  kalkulator: "calculator",
  calc: "calculator",
  kalku: "calculator",
  "file explorer": "explorer",
  "file manager": "explorer",
  "penjelajah file": "explorer",
  "windows explorer": "explorer",
  pengaturan: "settings",
  setting: "settings",
  setelan: "settings",
  kamera: "camera",
  "microsoft store": "store",
  jam: "clock",
  alarm: "clock",
  "command prompt": "cmd",
  "windows terminal": "terminal",
  "task manager": "task manager",
  taskmgr: "task manager",
  "pengelola tugas": "task manager",
  "panel kontrol": "control panel",
  "catatan": "notepad",
  "note pad": "notepad",
  kalender: "calendar",
  peta: "maps",
  foto: "photos",
  "vs code": "visual studio code",
  vscode: "visual studio code",
  "google chrome": "chrome",
  "microsoft edge": "edge",
  "ms word": "word",
  "microsoft word": "word",
  "microsoft excel": "excel",
  "power point": "powerpoint",
  wa: "whatsapp",
};

// Last resort: the web version.
const WEB_FALLBACK = {
  whatsapp: "https://web.whatsapp.com",
  spotify: "https://open.spotify.com",
  youtube: "https://www.youtube.com",
  gmail: "https://mail.google.com",
  instagram: "https://www.instagram.com",
  tiktok: "https://www.tiktok.com",
  telegram: "https://web.telegram.org",
  discord: "https://discord.com/app",
  "chatgpt": "https://chatgpt.com",
  netflix: "https://www.netflix.com",
};

let startAppsCache = null;
let startAppsAt = 0;
async function startApps() {
  if (!IS_WIN) return [];
  if (startAppsCache && Date.now() - startAppsAt < 10 * 60 * 1000) return startAppsCache;
  try {
    const list = await ps.run("@(Get-StartApps | Select-Object Name, AppID)", null, 30000);
    startAppsCache = (Array.isArray(list) ? list : [list]).filter((a) => a?.Name && a?.AppID);
    startAppsAt = Date.now();
  } catch {
    startAppsCache = startAppsCache || [];
  }
  return startAppsCache;
}

const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/\.exe$/, "")
    .replace(/[^a-z0-9+#. ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function findStartApp(apps, query) {
  const q = norm(query);
  if (!q) return null;
  const noise = /(uninstall|readme|help|documentation|release notes|website)/;
  let best = null;
  let bestScore = 0;
  for (const a of apps) {
    const n = norm(a.Name);
    if (noise.test(n)) continue;
    let score = 0;
    if (n === q) score = 100;
    else if (n.startsWith(q + " ") || n.startsWith(q)) score = 80;
    else if (n.split(" ").includes(q)) score = 70;
    else if (n.includes(q)) score = 50;
    else if (q.length > 3 && q.includes(n)) score = 30;
    if (score) score -= n.length / 100; // prefer shorter names
    if (score > bestScore) {
      bestScore = score;
      best = a;
    }
  }
  return best;
}

async function openApp({ name }) {
  const raw = norm(name);
  if (!raw) return fail("Aplikasi apa yang mau dibuka?");
  const key = ALIASES[raw] || raw;
  const label = String(name).trim();

  if (!IS_WIN) {
    const url = WEB_FALLBACK[key];
    if (url) {
      await shell.openExternal(url);
      return done(`Aku buka ${label} di browser.`);
    }
    return winOnly();
  }

  try {
    const b = BUILTIN[key];
    if (b) {
      const [kind, target] = b;
      if (kind === "uri") await shell.openExternal(target);
      else if (kind === "console") await detached("cmd.exe", ["/c", "start", "", target]);
      else await detached(target, []);
      return done(`Oke, ${label} aku buka.`);
    }

    const match = findStartApp(await startApps(), key);
    if (match) {
      await detached("explorer.exe", [`shell:AppsFolder\\${match.AppID}`]);
      return done(`Oke, ${match.Name} aku buka.`, { opened: match.Name });
    }

    const url = WEB_FALLBACK[key];
    if (url) {
      await shell.openExternal(url);
      return done(`${label} nggak terpasang, jadi aku buka versi webnya.`);
    }
  } catch (e) {
    return fail(`Gagal membuka ${label}.`);
  }
  return fail(`Aku nggak menemukan aplikasi ${label} di komputer ini.`);
}

const PROCESS_NAMES = {
  chrome: ["chrome"],
  edge: ["msedge"],
  firefox: ["firefox"],
  word: ["winword"],
  excel: ["excel"],
  powerpoint: ["powerpnt"],
  outlook: ["outlook"],
  notepad: ["notepad"],
  calculator: ["CalculatorApp", "calc"],
  paint: ["mspaint"],
  spotify: ["spotify"],
  "visual studio code": ["code"],
  whatsapp: ["WhatsApp", "WhatsApp.Root"],
  telegram: ["telegram"],
  discord: ["discord"],
  zoom: ["zoom"],
  teams: ["ms-teams", "teams"],
};

async function closeApp({ name }) {
  if (!IS_WIN) return winOnly();
  const key = ALIASES[norm(name)] || norm(name);
  if (!key) return fail("Aplikasi apa yang mau ditutup?");
  const names = PROCESS_NAMES[key] || [key.replace(/[^a-z0-9._-]/g, "")];
  const closed = await ps.run(
    "$n=0; foreach($p in @(Get-Process -Name $args[0].names -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })){ if($p.CloseMainWindow()){ $n++ } }; $n",
    { names },
  );
  return closed > 0
    ? done(`Oke, ${name} aku tutup.`)
    : fail(`Aku nggak menemukan jendela ${name} yang terbuka.`);
}

// ----------------------------------------------------------------- web ------
async function openUrl({ url }) {
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  } catch {
    return fail("Alamat webnya nggak valid.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return fail("Alamat webnya nggak valid.");
  await shell.openExternal(u.toString());
  return done(`Aku buka ${u.hostname.replace(/^www\./, "")}.`);
}

async function webSearch({ query, site }) {
  const q = String(query || "").trim();
  if (!q) return fail("Mau cari apa?");
  const url =
    site === "youtube"
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`
      : `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  await shell.openExternal(url);
  return done(site === "youtube" ? `Aku cari "${q}" di YouTube.` : `Aku cari "${q}" di Google.`);
}

// "Putar X": find the top YouTube result and open it, so the video starts
// right away. Falls back to the search page when YouTube cannot be read.
async function firstYoutubeVideo(q) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=id`, {
      signal: ctrl.signal,
      headers: {
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(/"videoRenderer":\{"videoId":"([\w-]{11})"/) || html.match(/\/watch\?v=([\w-]{11})/);
    return m ? m[1] : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function playYoutube({ query }) {
  const q = String(query || "").trim().slice(0, 200);
  if (!q) return fail("Mau putar apa di YouTube?");
  const id = await firstYoutubeVideo(q);
  if (!id) return webSearch({ query: q, site: "youtube" });
  await shell.openExternal(`https://www.youtube.com/watch?v=${id}`);
  return done(`Aku putar "${q}" di YouTube.`, { videoId: id });
}

// ---------------------------------------------------------------- avatar ----
async function changeAvatar({ name }, ctx) {
  if (!name) {
    ctx.openAvatarMenu?.();
    return done("Mau ganti ke siapa? Pilih di menu ya.");
  }
  const r = ctx.changeAvatar ? ctx.changeAvatar(name) : { ok: false, names: [] };
  if (!r.ok) return fail(`Aku nggak kenal avatar ${name}. Pilihannya: ${(r.names || []).join(", ")}.`);
  return done(r.needsDownload ? `Oke, aku unduh ${r.name} dulu ya (${r.sizeMB} MB), sebentar.` : `Oke, sekarang aku jadi ${r.name}!`);
}

// ------------------------------------------------------------------ pets ----
async function pet({ action, name }, ctx) {
  const r = ctx.pet ? ctx.pet(action, name) : { ok: false, error: "Pet belum siap." };
  return r.ok ? done(r.text) : fail(r.error);
}

// --------------------------------------------------------------- folders ----
const FOLDER_KEYS = {
  downloads: "downloads",
  documents: "documents",
  desktop: "desktop",
  pictures: "pictures",
  music: "music",
  videos: "videos",
  home: "home",
};
const FOLDER_NAMES = {
  downloads: "Downloads",
  documents: "Dokumen",
  desktop: "Desktop",
  pictures: "Gambar",
  music: "Musik",
  videos: "Video",
  home: "folder pengguna",
};
async function openFolder({ folder }) {
  const key = FOLDER_KEYS[folder];
  if (!key) return fail("Folder itu belum aku kenal.");
  const err = await shell.openPath(app.getPath(key));
  return err ? fail("Folder itu nggak bisa dibuka.") : done(`Folder ${FOLDER_NAMES[key]} aku buka.`);
}

// ------------------------------------------------------------- screenshot ---
async function takeScreenshot(_args, ctx) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const size = {
    width: Math.round(display.size.width * display.scaleFactor),
    height: Math.round(display.size.height * display.scaleFactor),
  };
  await ctx?.hideCompanion?.();
  let sources;
  try {
    await new Promise((r) => setTimeout(r, 250));
    sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
  } finally {
    ctx?.showCompanion?.();
  }
  const src = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
  if (!src) return fail("Layar nggak bisa ditangkap.");
  const dir = path.join(app.getPath("pictures"), "Conversia");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const file = path.join(dir, `Screenshot-${stamp}.png`);
  fs.writeFileSync(file, src.thumbnail.toPNG());
  shell.showItemInFolder(file);
  return done("Layar sudah aku screenshot, filenya ada di folder Gambar, Conversia.", { file });
}

// -------------------------------------------------------------- session -----
async function lockScreen() {
  if (!IS_WIN) return winOnly();
  await detached("rundll32.exe", ["user32.dll,LockWorkStation"]);
  return done("Komputer aku kunci.");
}

async function showDesktop() {
  if (!IS_WIN) return winOnly();
  await ps.run("(New-Object -ComObject Shell.Application).MinimizeAll()");
  return done("Semua jendela aku kecilkan.");
}

const POWER = {
  sleep: { q: "Mau aku tidurkan (sleep) komputernya sekarang?", say: "Oke, komputer aku tidurkan." },
  shutdown: { q: "Matikan komputer dalam 60 detik?", say: "Komputer akan mati dalam satu menit. Bilang batalkan kalau berubah pikiran." },
  restart: { q: "Restart komputer dalam 60 detik?", say: "Komputer akan restart dalam satu menit." },
  cancel_shutdown: { say: "Jadwal mati atau restart sudah aku batalkan." },
};
async function systemPower({ action }, ctx) {
  if (!IS_WIN) return winOnly();
  const p = POWER[action];
  if (!p) return fail("Perintah daya itu nggak dikenal.");
  if (p.q && settings.get().confirmRisky && !(await ctx?.confirm?.(p.q))) return done("Oke, nggak jadi.");
  if (action === "sleep") {
    setTimeout(() => {
      ps.run("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false) | Out-Null").catch(() => {});
    }, 1500);
  } else if (action === "shutdown") await detached("shutdown.exe", ["/s", "/t", "60"]);
  else if (action === "restart") await detached("shutdown.exe", ["/r", "/t", "60"]);
  else await detached("shutdown.exe", ["/a"]);
  return done(p.say);
}

// --------------------------------------------------------------- status -----
function cpuSnapshot() {
  return os.cpus().reduce(
    (acc, c) => {
      const t = Object.values(c.times).reduce((a, b) => a + b, 0);
      return { idle: acc.idle + c.times.idle, total: acc.total + t };
    },
    { idle: 0, total: 0 },
  );
}
async function cpuUsage() {
  const a = cpuSnapshot();
  await new Promise((r) => setTimeout(r, 400));
  const b = cpuSnapshot();
  const total = b.total - a.total;
  return total > 0 ? Math.round((1 - (b.idle - a.idle) / total) * 100) : 0;
}

async function battery() {
  if (!IS_WIN) return null;
  try {
    const b = await ps.run(
      "Get-CimInstance Win32_Battery | Select-Object -First 1 EstimatedChargeRemaining,BatteryStatus",
    );
    if (!b) return null;
    return { percent: b.EstimatedChargeRemaining, pluggedIn: b.BatteryStatus !== 1 };
  } catch {
    return null;
  }
}

async function getSystemStatus({ topic = "all" }) {
  const data = {};
  const want = (t) => topic === "all" || topic === t;
  if (want("battery")) data.battery = (await battery()) ?? "no battery (desktop PC)";
  if (want("memory")) {
    const total = os.totalmem();
    const free = os.freemem();
    data.memory = {
      totalGB: +(total / 1e9).toFixed(1),
      usedGB: +((total - free) / 1e9).toFixed(1),
      usedPercent: Math.round(((total - free) / total) * 100),
    };
  }
  if (want("cpu")) data.cpu = { usagePercent: await cpuUsage(), model: os.cpus()[0]?.model, cores: os.cpus().length };
  if (want("uptime")) data.uptimeHours = +(os.uptime() / 3600).toFixed(1);
  if (want("volume") && IS_WIN) {
    try {
      data.volume = { level: await ps.run("[ConversiaDesktop.Audio]::GetVolume()"), muted: await ps.run("[ConversiaDesktop.Audio]::GetMute()") };
    } catch {
      /* no audio device */
    }
  }
  if (want("brightness")) data.brightness = (await getBrightness()) ?? "not adjustable";

  const parts = [];
  if (data.battery?.percent != null)
    parts.push(`Baterai ${data.battery.percent} persen${data.battery.pluggedIn ? ", sedang dicas" : ""}`);
  if (data.memory) parts.push(`RAM terpakai ${data.memory.usedPercent} persen`);
  if (data.cpu) parts.push(`CPU ${data.cpu.usagePercent} persen`);
  if (data.volume) parts.push(`volume ${data.volume.level} persen${data.volume.muted ? " tapi dibisukan" : ""}`);
  if (typeof data.brightness === "number") parts.push(`kecerahan ${data.brightness} persen`);
  if (data.uptimeHours != null && topic === "uptime") parts.push(`komputer sudah menyala ${data.uptimeHours} jam`);
  return done(parts.length ? parts.join(", ") + "." : "Info itu nggak tersedia di komputer ini.", data);
}

// ------------------------------------------------------ timers/reminders ----
// Both are kept in reminders.js, so they survive a restart; main.js delivers
// them through the avatar or a Windows notification (setting notifyViaAvatar).
const pad = (n) => String(n).padStart(2, "0");
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "jam 15.30", "besok jam 07.00", "Senin 5 Jan jam 09.00". */
function whenText(at, now = new Date()) {
  const d = new Date(at);
  const clock = `jam ${pad(d.getHours())}.${pad(d.getMinutes())}`;
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 86400000);
  if (diff === 0) return clock;
  if (diff === 1) return `besok ${clock}`;
  return `${HARI[d.getDay()]} ${d.getDate()} ${BULAN[d.getMonth()]} ${clock}`;
}

const ERR = {
  past: "Waktunya sudah lewat. Sebutkan jam yang belum lewat ya.",
  too_far: "Itu terlalu jauh. Pengingat paling lama setahun ke depan.",
  full: "Pengingatnya sudah 100. Hapus beberapa dulu ya.",
};

function setTimer({ seconds, label }) {
  const s = clampInt(seconds, 1, 86400, 60);
  const text = String(label || "").trim().slice(0, 120);
  const r = reminders.add({ at: Date.now() + s * 1000, label: text, kind: "timer" });
  if (r.error) return fail(ERR[r.error]);
  const human =
    s >= 3600 ? `${+(s / 3600).toFixed(1)} jam` : s >= 60 ? `${+(s / 60).toFixed(1)} menit` : `${s} detik`;
  return done(`Timer ${human} sudah jalan${text ? ` untuk ${text}` : ""}.`, { seconds: s, id: r.id });
}

/** time "HH:MM" (24 h, local), optional date "YYYY-MM-DD" (default: today, or tomorrow when the time has passed). */
function setReminder({ time, date, label }) {
  const m = String(time || "").match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m || +m[1] > 23 || +m[2] > 59) return fail("Jam berapa? Sebutkan jamnya, misalnya jam 15.30.");
  const now = new Date();
  let d;
  const dm = String(date || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dm) d = new Date(+dm[1], +dm[2] - 1, +dm[3], +m[1], +m[2]);
  else {
    d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +m[1], +m[2]);
    if (d <= now) d.setDate(d.getDate() + 1);
  }
  const text = String(label || "").trim().slice(0, 120);
  const r = reminders.add({ at: d.getTime(), label: text, kind: "reminder" });
  if (r.error) return fail(ERR[r.error]);
  return done(`Oke, aku ingatkan ${whenText(r.at, now)}${text ? ` untuk ${text}` : ""}.`, { id: r.id, at: new Date(r.at).toISOString() });
}

function listReminders() {
  const all = reminders.upcoming();
  if (!all.length) return done("Belum ada pengingat atau timer yang jalan.", { reminders: [] });
  const now = new Date();
  const items = all.slice(0, 8).map((r) => `${r.label || (r.kind === "timer" ? "timer" : "pengingat")} ${whenText(r.at, now)}`);
  return done(`Ada ${all.length} pengingat: ${items.join("; ")}${all.length > 8 ? "; dan lainnya" : ""}.`, {
    reminders: all.map((r) => ({ label: r.label, kind: r.kind, at: new Date(r.at).toISOString() })),
  });
}

function cancelReminder({ label, all }) {
  const gone = reminders.cancel({ all: !!all, match: label });
  if (!gone.length) return fail(all ? "Nggak ada pengingat yang jalan." : "Pengingat itu nggak ketemu. Coba bilang \"pengingat apa aja\".");
  return done(gone.length === 1 ? `Pengingat ${gone[0].label || "itu"} dibatalkan.` : `${gone.length} pengingat dibatalkan.`, { cancelled: gone.length });
}

// --------------------------------------------------------------- weather ----
// Open-Meteo: free, no API key. Only the city name is sent.
const WEATHER = [
  [[0], "cerah"], [[1], "cerah berawan"], [[2], "berawan"], [[3], "mendung"],
  [[45, 48], "berkabut"], [[51, 53, 55, 56, 57], "gerimis"], [[61, 63, 80, 81], "hujan"],
  [[65, 82], "hujan lebat"], [[66, 67], "hujan dingin"], [[71, 73, 75, 77, 85, 86], "salju"],
  [[95, 96, 99], "hujan petir"],
];
const weatherText = (code) => (WEATHER.find(([codes]) => codes.includes(code)) || [null, "tidak diketahui"])[1];

async function getJson(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function getWeather({ city, day }) {
  const name = String(city || settings.get().weatherCity || "").trim().slice(0, 80);
  if (!name) return fail("Cuaca di kota mana? Kamu juga bisa isi kota default di Pengaturan, bagian Avatar.");
  const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=id&name=${encodeURIComponent(name)}`);
  const place = geo?.results?.[0];
  if (!place) return geo ? fail(`Kota ${name} nggak ketemu.`) : fail("Info cuaca lagi nggak bisa diambil. Cek internetnya ya.");
  const w = await getJson(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2",
  );
  if (!w?.daily) return fail("Info cuaca lagi nggak bisa diambil. Coba lagi sebentar ya.");
  const i = day === "tomorrow" ? 1 : 0;
  const dly = {
    condition: weatherText(w.daily.weather_code[i]),
    min: Math.round(w.daily.temperature_2m_min[i]),
    max: Math.round(w.daily.temperature_2m_max[i]),
    rainChance: w.daily.precipitation_probability_max?.[i] ?? null,
  };
  const rain = dly.rainChance != null ? `, peluang hujan ${dly.rainChance} persen` : "";
  const where = place.name;
  let say;
  if (i === 0 && w.current) {
    const c = w.current;
    say = `Di ${where} sekarang ${weatherText(c.weather_code)}, ${Math.round(c.temperature_2m)} derajat. Hari ini ${dly.min} sampai ${dly.max} derajat${rain}.`;
  } else say = `Besok di ${where} ${dly.condition}, ${dly.min} sampai ${dly.max} derajat${rain}.`;
  return done(say, {
    place: [place.name, place.admin1, place.country].filter(Boolean).join(", "),
    day: i ? "tomorrow" : "today",
    ...(i === 0 && w.current
      ? { now: { condition: weatherText(w.current.weather_code), temperature: w.current.temperature_2m, feelsLike: w.current.apparent_temperature, windKmh: w.current.wind_speed_10m } }
      : {}),
    forecast: dly,
  });
}

function copyToClipboard({ text }) {
  const t = String(text ?? "").slice(0, 10000);
  if (!t) return fail("Teks apa yang mau disalin?");
  clipboard.writeText(t);
  return done("Sudah aku salin ke clipboard.");
}

function createNote({ text }) {
  const t = String(text ?? "").trim().slice(0, 4000);
  if (!t) return fail("Catatannya isinya apa?");
  const file = path.join(app.getPath("documents"), "Conversia Notes.txt");
  const line = `[${new Date().toLocaleString("id-ID")}] ${t}${os.EOL}`;
  fs.appendFileSync(file, line, "utf8");
  return done("Sudah aku catat di file Conversia Notes di folder Dokumen.", { file });
}

// ---------------------------------------------------------------- registry --
const SKILLS = {
  set_volume: setVolume,
  change_volume: changeVolume,
  set_mute: setMute,
  media_control: mediaControl,
  set_brightness: setBrightness,
  open_app: openApp,
  close_app: closeApp,
  open_url: openUrl,
  web_search: webSearch,
  play_youtube: playYoutube,
  change_avatar: changeAvatar,
  open_folder: openFolder,
  take_screenshot: takeScreenshot,
  lock_screen: lockScreen,
  show_desktop: showDesktop,
  get_system_status: getSystemStatus,
  set_timer: setTimer,
  set_reminder: setReminder,
  list_reminders: listReminders,
  cancel_reminder: cancelReminder,
  get_weather: getWeather,
  copy_to_clipboard: copyToClipboard,
  create_note: createNote,
  pet,
  system_power: systemPower,
  // the character's own memory (brain/memory.js): quiet, the reply says it if needed
  remember: (args) => changeMemory("remember", args.fact),
  forget: (args) => changeMemory("forget", args.fact),
  edufun_course: makeEdufunCourse({
    edufun: require("../edufun"),
    openExternal: (url) => shell.openExternal(url),
    loggedIn: () => require("../auth").getState().loggedIn,
    tutorName: () => {
      const s = settings.get();
      return s.assistantName || require("../avatars").byId(s.avatarId)?.name || "Conversia";
    },
    language: () => settings.get().language,
  }),
  ...Object.fromEntries(Object.entries(files).filter(([k]) => !k.startsWith("_"))),
};

async function changeMemory(action, fact) {
  const { applyMemoryTool } = require("../brain/memory");
  const s = settings.get();
  const next = await require("../sync").updateMemories((list) => applyMemoryTool(list, action, fact, s.autoMemory !== false));
  return { ok: true, say: "", data: next ? { saved: true } : { saved: false } };
}

const CAPABILITY_NAMES = { pc: "kontrol PC", media: "media", web: "web", apps: "aplikasi", files: "folder", power: "daya" };

async function execute(name, args, ctx) {
  const skill = SKILLS[name];
  if (!skill) return fail("Aku belum bisa melakukan itu.");
  if (!allowed(settings.get(), name)) {
    const cap = require("../brain/tools").CAPABILITY[name];
    return fail(`Kemampuan ${CAPABILITY_NAMES[cap] || cap} lagi dimatikan. Nyalakan di Pengaturan, bagian Agent.`);
  }
  try {
    return await skill(args && typeof args === "object" ? args : {}, ctx);
  } catch (e) {
    console.error(`skill ${name} failed:`, e);
    return fail("Maaf, perintahnya gagal dijalankan.");
  }
}

function warmUp() {
  ps.warmUp();
  setTimeout(() => startApps().catch(() => {}), 3000);
}

function dispose() {
  reminders.stop();
  ps.dispose();
}

module.exports = { execute, warmUp, dispose, whenText, names: Object.keys(SKILLS), _test: { findStartApp, startApps } };
