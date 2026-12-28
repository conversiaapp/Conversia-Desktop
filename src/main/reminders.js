// Timers and reminders that survive a restart.
//
// Stored in %APPDATA%/Conversia/reminders.json as [{ id, at, label, kind }]
// (at = epoch ms). When one is due, main.js gets it through onDue() and shows
// it through the avatar or a Windows notification (setting notifyViaAvatar).
// Reminders that came due while the app was closed are delivered at the next
// start if they are less than 12 hours late; older ones are dropped.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");

const MAX_AHEAD = 366 * 24 * 3600 * 1000; // one year
const LATE_LIMIT = 12 * 3600 * 1000;
const MAX_COUNT = 100;
const SLICE = 60 * 60 * 1000; // setTimeout is re-armed at most every hour (long timeouts drift)

let list = null;
let timer = null;
let dueHandler = () => {};

const file = () => path.join(app.getPath("userData"), "reminders.json");

function load() {
  if (list) return list;
  try {
    const raw = JSON.parse(fs.readFileSync(file(), "utf8"));
    list = (Array.isArray(raw) ? raw : [])
      .filter((r) => r && Number.isFinite(r.at) && typeof r.id === "string")
      .map((r) => ({ id: r.id, at: r.at, label: String(r.label || "").slice(0, 120), kind: r.kind === "timer" ? "timer" : "reminder" }));
  } catch {
    list = [];
  }
  return list;
}

function save() {
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(list, null, 2));
  } catch (e) {
    console.error("reminders save failed", e);
  }
}

function arm() {
  clearTimeout(timer);
  timer = null;
  const next = load().reduce((m, r) => (m == null || r.at < m ? r.at : m), null);
  if (next == null) return;
  timer = setTimeout(tick, Math.max(0, Math.min(SLICE, next - Date.now())));
}

function tick() {
  const now = Date.now();
  const due = load().filter((r) => r.at <= now);
  if (due.length) {
    list = list.filter((r) => r.at > now);
    save();
    for (const r of due.sort((a, b) => a.at - b.at)) {
      const late = now - r.at;
      if (late <= LATE_LIMIT) dueHandler(r, late);
    }
  }
  arm();
}

/** Adds a reminder; returns it, or { error } when it is in the past, too far ahead or the list is full. */
function add({ at, label = "", kind = "reminder" }) {
  const when = Math.round(Number(at));
  if (!Number.isFinite(when) || when <= Date.now() - 1000) return { error: "past" };
  if (when - Date.now() > MAX_AHEAD) return { error: "too_far" };
  if (load().length >= MAX_COUNT) return { error: "full" };
  const r = {
    id: `${when.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: when,
    label: String(label || "").trim().slice(0, 120),
    kind: kind === "timer" ? "timer" : "reminder",
  };
  list.push(r);
  save();
  arm();
  return r;
}

/** Upcoming reminders, soonest first. */
function upcoming() {
  return [...load()].sort((a, b) => a.at - b.at);
}

/** Removes reminders: all, or those whose label contains `match` (case-insensitive). Returns the removed ones. */
function cancel({ all = false, match = "" } = {}) {
  const q = String(match || "").trim().toLowerCase();
  const gone = load().filter((r) => all || (q && r.label.toLowerCase().includes(q)));
  if (!gone.length) return [];
  list = list.filter((r) => !gone.includes(r));
  save();
  arm();
  return gone;
}

/** Starts delivering; call once the windows exist. */
function start(onDue) {
  dueHandler = onDue;
  tick();
}

function stop() {
  clearTimeout(timer);
  timer = null;
}

module.exports = { add, upcoming, cancel, start, stop, LATE_LIMIT };
