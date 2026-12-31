// Keeps the shared Conversia Assistant settings in step with the user's
// account, so the desktop app and the web app (app.conversia.digital/chat/assistant)
// use the same avatar, voice and language.
//
//   GET/PUT {backendUrl}/api/assistant/settings
//
// Only SHARED keys travel. Device-only settings (hotkey, startup, window
// position, avatar size, URLs) stay on this PC. Last write wins: the server's
// updated_at is remembered locally as sharedUpdatedAt.
const settings = require("./settings");
const auth = require("./auth");
const api = require("./api");

const SHARED = [
  "avatarId", "language", "voiceReplies", "cloudVoice", "voiceStyle", "voiceName", "personality", "customPersona", "assistantName", "userNickname",
  // The web Talk page's behaviour: the desktop app follows it (2026-12-30)
  "talkMode", "practiceLanguage", "proactive", "chattiness", "greetOnOpen", "world",
  // The web Avatar Studio: what the character knows about the user (read here, edited on the web)
  "aboutMe", "memories", "knowledge", "avoidTopics", "routines", "skills",
  // The day each routine last ran on any device, so web and desktop do not both say it
  "routinesFired",
  // Light flirting on/off (Avatar Studio, 2026-12-30)
  "flirty",
  // Reply language: follow the user, always one, or a mix (Avatar Studio, 2026-12-31)
  "replyLanguage", "mixLanguage",
  // Several reply languages, speech recognition mix (Avatar Studio, later 2026-12-31)
  "replyLanguages", "speechLanguages",
  // Framing and the character's own memory switch (Avatar Studio, 2026-12-31 evening)
  "framing", "autoMemory",
];
const POLL_MS = 2 * 60 * 1000;
// Keys added in a later version: the first pull after the update takes the
// account's values for them even when the account is not newer, so the
// desktop defaults never overwrite what was picked on the web.
const ADDED = {
  2: ["talkMode", "practiceLanguage", "proactive", "chattiness", "greetOnOpen", "world"],
  3: ["aboutMe", "memories", "knowledge", "avoidTopics", "routines", "skills"],
  4: ["routinesFired"],
  5: ["flirty"],
  6: ["replyLanguage", "mixLanguage"],
  7: ["replyLanguages", "speechLanguages"],
  8: ["framing", "autoMemory"],
};
const KEYS_VERSION = 8;
// Edited only on the web (Avatar Studio): pulled, never sent from here, so an
// old copy on this PC can never overwrite what the user changed on the web.
const READ_ONLY = new Set(ADDED[3]);
// Lists and objects (memories, routines, skills) are compared by value.
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

let applyRemote = async () => {};
let timer = null;
let pulling = null;

const pickShared = (s) => Object.fromEntries(SHARED.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
const time = (t) => (t ? new Date(t).getTime() || 0 : 0);

/** Sends local shared settings (or the given patch) to the account. */
async function push(patch) {
  if (!auth.getState().loggedIn) return;
  const body = Object.fromEntries(Object.entries(pickShared(patch || settings.get())).filter(([k]) => !READ_ONLY.has(k)));
  if (!Object.keys(body).length) return;
  try {
    const res = await api.call("/api/assistant/settings", { method: "PUT", json: { settings: body } });
    settings.set({ sharedUpdatedAt: res?.updated_at || null, sharedDirty: false });
  } catch (e) {
    // Offline or an older backend: try again on the next pull.
    settings.set({ sharedDirty: true });
    if (e.status !== 404) console.warn("settings sync push failed:", e.message);
  }
}

/** Fetches the account's settings and applies them when they are newer. */
function pull() {
  if (!auth.getState().loggedIn) return Promise.resolve();
  if (pulling) return pulling;
  pulling = (async () => {
    let res;
    try {
      res = await api.call("/api/assistant/settings", { method: "GET" });
    } catch (e) {
      if (e.status !== 404) console.warn("settings sync pull failed:", e.message);
      return;
    }
    let local = settings.get();
    const remote = pickShared(res?.settings || {});
    if ((local.sharedKeysVersion || 1) < KEYS_VERSION) {
      const added = Object.entries(ADDED).filter(([v]) => Number(v) > (local.sharedKeysVersion || 1)).flatMap(([, keys]) => keys);
      const adopt = Object.fromEntries(added.filter((k) => k in remote && !same(remote[k], local[k])).map((k) => [k, remote[k]]));
      if (Object.keys(adopt).length) await applyRemote(adopt);
      settings.set({ sharedKeysVersion: KEYS_VERSION });
      local = settings.get();
    }
    // Local changes made while offline, or an account that never saved any: upload ours.
    if (local.sharedDirty || !res?.updated_at || !Object.keys(remote).length) return push();
    if (time(res.updated_at) <= time(local.sharedUpdatedAt)) return;
    const changed = Object.fromEntries(Object.entries(remote).filter(([k, v]) => !same(local[k], v)));
    if (Object.keys(changed).length) await applyRemote(changed);
    settings.set({ sharedUpdatedAt: res.updated_at });
  })().finally(() => {
    pulling = null;
  });
  return pulling;
}

/**
 * The character remembered or forgot something (brain/memory.js). memories is
 * edited on the web, so it is never pushed with the rest: first the account's
 * newest list is pulled, then `change(list)` makes one change to it, and only
 * that list is sent. Returns the new list (null: nothing changed). Offline, the
 * change stays on this PC until the next web edit.
 */
async function updateMemories(change) {
  await pull().catch(() => {});
  const next = change(Array.isArray(settings.get().memories) ? settings.get().memories : []);
  if (!next) return null;
  settings.set({ memories: next });
  if (!auth.getState().loggedIn) return next;
  try {
    const res = await api.call("/api/assistant/settings", { method: "PUT", json: { settings: { memories: next } } });
    settings.set({ sharedUpdatedAt: res?.updated_at || null });
  } catch (e) {
    console.warn("memory sync failed:", e.message);
  }
  return next;
}

/**
 * onRemoteChange(changed) applies settings that came from the account (it
 * must save them; an avatar may need downloading first).
 */
function start(onRemoteChange) {
  applyRemote = onRemoteChange;
  auth.events.on("change", (state) => {
    if (state.loggedIn) pull();
  });
  clearInterval(timer);
  timer = setInterval(pull, POLL_MS);
  pull();
}

/** Stops the regular pull (app quit, tests). */
function stop() {
  clearInterval(timer);
  timer = null;
}

module.exports = { SHARED, start, stop, pull, push, pickShared, updateMemories };
