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

const SHARED = ["avatarId", "language", "voiceReplies", "cloudVoice", "voiceStyle", "voiceName", "personality", "customPersona", "assistantName", "userNickname"];
const POLL_MS = 2 * 60 * 1000;

let applyRemote = async () => {};
let timer = null;
let pulling = null;

const pickShared = (s) => Object.fromEntries(SHARED.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
const time = (t) => (t ? new Date(t).getTime() || 0 : 0);

/** Sends local shared settings (or the given patch) to the account. */
async function push(patch) {
  if (!auth.getState().loggedIn) return;
  const body = pickShared(patch || settings.get());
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
    const local = settings.get();
    const remote = pickShared(res?.settings || {});
    // Local changes made while offline, or an account that never saved any: upload ours.
    if (local.sharedDirty || !res?.updated_at || !Object.keys(remote).length) return push();
    if (time(res.updated_at) <= time(local.sharedUpdatedAt)) return;
    const changed = Object.fromEntries(Object.entries(remote).filter(([k, v]) => local[k] !== v));
    if (Object.keys(changed).length) await applyRemote(changed);
    settings.set({ sharedUpdatedAt: res.updated_at });
  })().finally(() => {
    pulling = null;
  });
  return pulling;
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

module.exports = { SHARED, start, pull, push, pickShared };
