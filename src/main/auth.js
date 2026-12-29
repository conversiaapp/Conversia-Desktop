// Google sign-in for the desktop app.
//
// Preferred: the system browser with a loopback port and a nonce; the backend
// sends the JWT to http://127.0.0.1:<port>/callback (RFC 8252). Backends
// without that support get the normal web flow in an app window, and the
// token is taken from the final <frontend>/welcome#token=... redirect.
// The token is stored encrypted with the OS keychain (Electron safeStorage).

const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { EventEmitter } = require("events");
const { app, shell, safeStorage } = require("electron");
const settings = require("./settings");

const events = new EventEmitter();
let token = null;
let user = null;
let pendingLogin = null;

const sessionFile = () => path.join(app.getPath("userData"), "session.bin");

function decodeJwt(t) {
  try {
    const payload = t.split(".")[1];
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function isValid(t) {
  if (!t || typeof t !== "string" || t.split(".").length !== 3) return false;
  const p = decodeJwt(t);
  if (!p) return false;
  if (p.exp && Date.now() / 1000 > p.exp) return false;
  return true;
}

function save() {
  try {
    if (!token) {
      fs.rmSync(sessionFile(), { force: true });
      return;
    }
    const data = JSON.stringify({ token, user });
    const bytes = safeStorage.isEncryptionAvailable()
      ? safeStorage.encryptString(data)
      : Buffer.from(data, "utf8");
    fs.writeFileSync(sessionFile(), bytes);
  } catch (e) {
    console.error("session save failed", e);
  }
}

function load() {
  try {
    const bytes = fs.readFileSync(sessionFile());
    let data;
    try {
      data = safeStorage.isEncryptionAvailable()
        ? safeStorage.decryptString(bytes)
        : bytes.toString("utf8");
    } catch {
      data = bytes.toString("utf8");
    }
    const parsed = JSON.parse(data);
    if (isValid(parsed.token)) {
      token = parsed.token;
      user = parsed.user || null;
    }
  } catch {
    /* no session yet */
  }
}

async function fetchProfile() {
  if (!token) return null;
  try {
    const res = await fetch(`${settings.get().backendUrl}/api/account/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      setToken(null);
      return null;
    }
    const data = await res.json();
    if (data?.success && data.user) {
      const u = data.user;
      user = {
        id: u.user_id ?? u.id,
        email: u.email,
        name: u.name || u.full_name || u.username || u.email,
        role: u.role,
      };
      save();
      events.emit("change", getState());
    }
  } catch {
    /* backend offline: keep cached profile */
  }
  return user;
}

function setToken(t, { fromWeb = false } = {}) {
  const next = isValid(t) ? t : null;
  if (next === token) return;
  token = next;
  if (!token) user = null;
  else {
    const p = decodeJwt(token);
    user = { id: p?.id, email: p?.email, name: p?.email, role: p?.role };
  }
  save();
  events.emit("change", getState(), { fromWeb });
  if (token) fetchProfile();
}

function getState() {
  return { loggedIn: !!token, user };
}

const successPage = (ok) => `<!doctype html><html><head><meta charset="utf-8">
<title>Conversia</title><style>
body{font-family:Segoe UI,system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f4f7ff;color:#0f172a}
.card{background:#fff;padding:40px 48px;border-radius:24px;box-shadow:0 20px 60px -30px #1d4ed855;text-align:center;max-width:420px}
h1{margin:0 0 8px;font-size:24px;color:${ok ? "#2563eb" : "#e11d48"}}p{margin:0;color:#475569;line-height:1.6}
</style></head><body><div class="card"><h1>${
  ok ? "Berhasil masuk" : "Gagal masuk"
}</h1><p>${
  ok
    ? "Kamu sudah masuk ke Conversia Desktop. Tab ini boleh ditutup dan kembali ke avatar."
    : "Sesi login tidak cocok atau kedaluwarsa. Coba masuk lagi dari aplikasi Conversia."
}</p></div></body></html>`;

// Does this backend know the desktop loopback flow? Older deployments ignore
// desktop_port and would send the token to the web app instead.
async function supportsLoopback(backend) {
  try {
    const probe = new URLSearchParams({ desktop_port: "65000", desktop_nonce: "probe-" + crypto.randomBytes(8).toString("hex") });
    const res = await fetch(`${backend}/auth/google?${probe}`, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    const loc = res.headers.get("location") || "";
    return /[?&]state=/.test(loc);
  } catch {
    return false;
  }
}

// Newer backends have GET /auth/start: it opens the web login page, where the
// person picks Google or email + password (docs/AUTH.md at the repo root).
// Older ones only know /auth/google.
async function startPath(backend) {
  try {
    const res = await fetch(`${backend}/auth/start`, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    return /\/login(\?|$)/.test(res.headers.get("location") || "") ? "/auth/start" : "/auth/google";
  } catch {
    return "/auth/google";
  }
}

/** Sign-in (Google or email); resolves with the JWT (or null when the user closes it). */
async function login() {
  if (pendingLogin) return pendingLogin.promise;
  const backend = settings.get().backendUrl;
  const promise = (async () => {
    const path = await startPath(backend);
    return (await supportsLoopback(backend)) ? loginLoopback(backend, path) : loginInWindow(backend, path);
  })();
  pendingLogin = { promise };
  try {
    return await promise;
  } finally {
    pendingLogin = null;
  }
}

// Web flow inside an app window: the backend redirects to
// <frontend>/welcome#token=..., which we catch before the page loads.
function loginInWindow(backend, path = "/auth/google") {
  const { BrowserWindow } = require("electron");
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      width: 520,
      height: 720,
      title: "Masuk ke Conversia",
      autoHideMenuBar: true,
      backgroundColor: "#ffffff",
      webPreferences: { partition: "persist:conversia-login", contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    let finished = false;
    const finish = (t) => {
      if (finished) return;
      finished = true;
      if (t) setToken(t);
      if (!win.isDestroyed()) win.close();
      resolve(t || null);
    };
    const check = (e, url) => {
      try {
        const u = new URL(url);
        const t = new URLSearchParams(u.hash.replace(/^#/, "")).get("token") || u.searchParams.get("token");
        if (t && isValid(t)) {
          e?.preventDefault?.();
          finish(t);
        }
      } catch {
        /* not a URL we care about */
      }
    };
    const wc = win.webContents;
    wc.on("will-redirect", check);
    wc.on("will-navigate", check);
    wc.on("did-navigate", (e, url) => check(null, url));
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) shell.openExternal(url);
      return { action: "deny" };
    });
    win.on("closed", () => finish(null));
    win.loadURL(`${backend}${path}`);
  });
}

const timeoutMs = 5 * 60 * 1000;

// Loopback flow (RFC 8252) in the system browser, for backends that support it.
function loginLoopback(backend, path = "/auth/google") {
  const nonce = crypto.randomBytes(24).toString("base64url");
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname !== "/callback") {
        res.writeHead(404).end();
        return;
      }
      const ok = url.searchParams.get("nonce") === nonce && isValid(url.searchParams.get("token"));
      res.writeHead(ok ? 200 : 400, { "Content-Type": "text/html; charset=utf-8" });
      res.end(successPage(ok));
      if (ok) finish(null, url.searchParams.get("token"));
    });
    const timer = setTimeout(() => finish(new Error("Login timed out")), timeoutMs);
    function finish(err, t) {
      clearTimeout(timer);
      setTimeout(() => server.close(), 1500);
      if (err) reject(err);
      else {
        setToken(t);
        resolve(t);
      }
    }
    server.on("error", (e) => finish(e));
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      const params = new URLSearchParams({ desktop_port: String(port), desktop_nonce: nonce });
      shell.openExternal(`${backend}${path}?${params.toString()}`);
    });
  });
}

function logout() {
  if (token) {
    fetch(`${settings.get().backendUrl}/api/account/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
  setToken(null);
}

module.exports = {
  events,
  load,
  login,
  logout,
  setToken,
  getToken: () => token,
  getState,
  fetchProfile,
  isValid,
};
