// The companion's conversation loop:
//   1. Clear, simple commands ("kecilin suara") run instantly from intents.js.
//   2. Everything else goes to the Conversia backend LLM, which may return
//      tool calls; we run them here and, when the answer depends on the
//      results (battery level, ...), ask the LLM once more for the reply.
//   3. Without a login or a connection, only local commands work.

const os = require("os");
const intents = require("./intents");
const skills = require("./skills");
const api = require("./api");
const auth = require("./auth");

const history = [];
const MAX_HISTORY = 16;

function remember(role, content) {
  if (!content) return;
  history.push({ role, content });
  while (history.length > MAX_HISTORY) history.shift();
}

function context() {
  const now = new Date();
  return {
    now: now.toLocaleString("id-ID", { dateStyle: "full", timeStyle: "short" }),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    platform: `${os.type()} ${os.release()}`,
    userName: auth.getState().user?.name || undefined,
  };
}

function localSmallTalk(text) {
  const t = text.toLowerCase();
  if (/\b(jam berapa|pukul berapa|what time)\b/.test(t)) {
    const s = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    return `Sekarang jam ${s.replace(".", ":")}.`;
  }
  if (/\b(tanggal berapa|hari apa|what day|what date)\b/.test(t)) {
    return `Hari ini ${new Date().toLocaleDateString("id-ID", { dateStyle: "full" })}.`;
  }
  return null;
}

const NOT_LOGGED_IN =
  "Aku belum tersambung ke akun Conversia, jadi sekarang aku baru bisa perintah sederhana, misalnya kecilin suara atau buka notepad. Masuk lewat menu supaya aku bisa ngobrol bebas.";
const OFFLINE =
  "Maaf, aku lagi nggak bisa terhubung ke server Conversia. Perintah sederhana seperti atur volume tetap bisa.";

async function runCalls(calls, ctx) {
  const results = [];
  for (const c of calls.slice(0, 6)) {
    ctx.onAction?.(c.name);
    const result = await skills.execute(c.name, c.arguments, ctx);
    results.push({ id: c.id, name: c.name, result });
  }
  return results;
}

/**
 * Handles one user utterance. Returns { reply, actions }.
 * ctx: { confirm(question), hideCompanion(), showCompanion(), announce(text), onAction(name) }
 */
async function ask(text, ctx = {}) {
  const userText = String(text || "").trim().slice(0, 1000);
  if (!userText) return { reply: "", actions: [] };

  const small = localSmallTalk(userText);
  if (small) {
    remember("user", userText);
    remember("assistant", small);
    return { reply: small, actions: [] };
  }

  remember("user", userText);
  const local = intents.parse(userText);

  // 1. Fast path for clear commands.
  if (local) {
    const calls = local.map((c, i) => ({ id: `local_${i}`, ...c }));
    const results = await runCalls(calls, ctx);
    const reply = results.map((r) => r.result.say).filter(Boolean).join(" ");
    remember("assistant", reply);
    return { reply, actions: results.map((r) => ({ name: r.name, ok: r.result.ok })) };
  }

  if (!auth.getState().loggedIn) {
    history.pop();
    return { reply: NOT_LOGGED_IN, actions: [], needsLogin: true };
  }

  // 2. LLM with tools.
  let first;
  try {
    first = await api.assistant(history, context());
  } catch (e) {
    history.pop();
    if (e.status === 401) return { reply: NOT_LOGGED_IN, actions: [], needsLogin: true };
    if (e.status === 404) {
      return {
        reply: "Server Conversia yang tersambung belum punya fitur asisten desktop, jadi aku belum bisa ngobrol bebas. Perintah PC seperti kecilin suara, buka YouTube, atau cek baterai tetap bisa ya.",
        actions: [],
      };
    }
    return { reply: OFFLINE, actions: [] };
  }

  const calls = Array.isArray(first.tool_calls) ? first.tool_calls : [];
  let reply = (first.reply || "").trim();
  if (!calls.length) {
    remember("assistant", reply);
    return { reply, actions: [] };
  }

  const results = await runCalls(calls, ctx);
  const failed = results.filter((r) => !r.result.ok);
  const informative = results.some((r) => r.result.data && r.name === "get_system_status");

  if (failed.length) {
    // The LLM's confirmation would be wrong; say what actually happened.
    const okSays = results.filter((r) => r.result.ok).map((r) => r.result.say);
    reply = [...okSays, ...failed.map((r) => r.result.say)].join(" ");
  } else if (!reply && !informative) {
    // Actions without a spoken line: the skills' own sentences are enough.
    reply = results.map((r) => r.result.say).join(" ");
  } else if (informative) {
    try {
      const follow = await api.assistant(history, context(), {
        tool_calls: calls,
        results: results.map((r) => ({ id: r.id, result: { ok: r.result.ok, data: r.result.data, note: r.result.say } })),
      });
      reply = (follow.reply || "").trim() || results.map((r) => r.result.say).join(" ");
    } catch {
      reply = results.map((r) => r.result.say).join(" ");
    }
  }

  remember("assistant", reply);
  return { reply, actions: results.map((r) => ({ name: r.name, ok: r.result.ok })) };
}

function reset() {
  history.length = 0;
}

module.exports = { ask, reset };
