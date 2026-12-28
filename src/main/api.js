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

async function stt(bytes, mime = "audio/webm", language) {
  const form = new FormData();
  form.append("audio", new Blob([bytes], { type: mime }), "speech.webm");
  if (language) form.append("language", language);
  const data = await call("/api/desktop/stt", { body: form, timeout: 45000 });
  return data?.text || "";
}

async function tts(text, style, voice) {
  const res = await call("/api/desktop/tts", { json: { text, style, voice }, raw: true, timeout: 30000 });
  return Buffer.from(await res.arrayBuffer());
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
