// Calls to the Conversia backend (/api/desktop/*). All network traffic runs in
// the main process, so the renderer never holds the token and CORS never applies.
const settings = require("./settings");
const auth = require("./auth");

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function call(pathname, { method = "POST", json, body, headers = {}, timeout = 30000, raw = false } = {}) {
  const token = auth.getToken();
  if (!token) throw new ApiError("not_logged_in", 401);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(`${settings.get().backendUrl}${pathname}`, {
      method,
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        // Lets the backend count this as desktop use (superadmin dashboard, daily activity).
        "X-Conversia-Client": "desktop",
        ...(json ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: json ? JSON.stringify(json) : body,
    });
    if (res.status === 401) {
      auth.setToken(null);
      throw new ApiError("not_logged_in", 401);
    }
    if (res.status === 402) {
      // Conversia Cloud quota used up for this month (backend billing/usage.js).
      const data = await res.json().catch(() => ({}));
      const err = new ApiError("quota_exceeded", 402);
      err.kind = data.kind || "messages";
      throw err;
    }
    if (!res.ok) throw new ApiError(`http_${res.status}`, res.status);
    return raw ? res : res.json();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(e.name === "AbortError" ? "timeout" : "offline", 0);
  } finally {
    clearTimeout(timer);
  }
}

function assistant(messages, context, toolRound) {
  return call("/api/desktop/assistant", {
    json: { messages, context, ...(toolRound ? { tool_round: toolRound } : {}) },
  });
}

async function stt(bytes, mime = "audio/webm", language, languages) {
  const form = new FormData();
  form.append("audio", new Blob([bytes], { type: mime }), "speech.webm");
  if (language) form.append("language", language);
  // speech recognition "mix": the server detects which of these is spoken
  if (Array.isArray(languages) && new Set(languages).size > 1) form.append("languages", [...new Set(languages)].join(","));
  const data = await call("/api/desktop/stt", { body: form, timeout: 45000 });
  return data?.text || "";
}

// The same line in the same voice plays the same audio: kept here for this
// session (the server also keeps one mp3 per line and voice, services/ttsCache.js).
const TTS_MEMO_MAX = 40;
const ttsMemo = new Map();
const ttsMemoKey = (text, style, voice) => JSON.stringify([voice || "", style || "", String(text).trim().replace(/\s+/g, " ")]);

async function tts(text, style, voice) {
  const key = ttsMemoKey(text, style, voice);
  const hit = ttsMemo.get(key);
  if (hit) {
    ttsMemo.delete(key);
    ttsMemo.set(key, hit); // most recently used last
    return hit;
  }
  const res = await call("/api/desktop/tts", { json: { text, style, voice }, raw: true, timeout: 30000 });
  const buf = Buffer.from(await res.arrayBuffer());
  ttsMemo.set(key, buf);
  while (ttsMemo.size > TTS_MEMO_MAX) ttsMemo.delete(ttsMemo.keys().next().value);
  return buf;
}

// Plan, quota left and this month's daily usage (shown in Pengaturan > Akun).
async function billing() {
  const [me, usage] = await Promise.all([
    call("/api/billing/me", { method: "GET", timeout: 15000 }),
    call("/api/billing/usage", { method: "GET", timeout: 15000 }).catch(() => null),
  ]);
  return { ...me, days: usage?.days || [], month: usage?.month };
}

module.exports = { call, assistant, stt, tts, billing, ApiError };
