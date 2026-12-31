// The companion's conversation loop:
//   1. Clear, simple commands ("kecilin suara") run instantly from intents.js.
//   2. Everything else goes to the chosen brain (Pengaturan -> Otak AI):
//      Conversia Cloud (through the Conversia server), a cloud provider with
//      the user's own API key (OpenAI, Claude, Gemini, OpenRouter) or a local
//      model (Ollama, LM Studio). The brain may call tools; they run here, on
//      this PC.
//   3. Agent mode: after the tools ran, the brain sees the results and may
//      call more tools, up to agentMaxSteps rounds, then sums up.
//   4. If a direct provider fails and llmFallback is on, Conversia Cloud
//      answers instead (when signed in).
const fs = require("fs");
const os = require("os");
const path = require("path");
const intents = require("./intents");
const skills = require("./skills");
const api = require("./api");
const auth = require("./auth");
const settings = require("./settings");
const avatars = require("./avatars");
const llm = require("./providers/llm");
const { toolsFor, allowed } = require("./brain/tools");
const prompt = require("./brain/prompt");
const edufun = require("./edufun");
const studio = require("./studio");

const MAX_HISTORY = 16;
const DAY = 24 * 3600 * 1000;
let history = null; // [{ role, content, at }]

// ---------------------------------------------------------------- history --
function historyFile() {
  const { app } = require("electron");
  return path.join(app.getPath("userData"), "history.json");
}

function loadHistory() {
  if (history) return history;
  history = [];
  const days = settings.get().historyDays;
  if (!days) return history;
  try {
    const saved = JSON.parse(fs.readFileSync(historyFile(), "utf8"));
    const since = Date.now() - days * DAY;
    history = (Array.isArray(saved) ? saved : []).filter((m) => m && m.at > since && typeof m.content === "string").slice(-MAX_HISTORY);
  } catch {
    /* none yet */
  }
  return history;
}

function saveHistory() {
  try {
    if (settings.get().historyDays) fs.writeFileSync(historyFile(), JSON.stringify(history));
    else fs.rmSync(historyFile(), { force: true });
  } catch (e) {
    console.warn("history save failed:", e.message);
  }
}

function remember(role, content) {
  if (!content) return;
  loadHistory().push({ role, content, at: Date.now() });
  while (history.length > MAX_HISTORY) history.shift();
  saveHistory();
}

// cue: a hidden instruction for one step (speakFirst); it is never kept in the history.
const plainHistory = (cue) => [...loadHistory().map(({ role, content }) => ({ role, content })), ...(cue ? [{ role: "user", content: cue }] : [])];

// ---------------------------------------------------------------- context --
function context() {
  const now = new Date();
  return {
    now: now.toLocaleString("id-ID", { dateStyle: "full", timeStyle: "short" }),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    platform: `${os.type()} ${os.release()}`,
    userName: auth.getState().user?.name || undefined,
  };
}

const avatarName = (s) => avatars.CATALOG.find((a) => a.id === s.avatarId)?.name;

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
  "Aku belum tersambung ke akun Conversia, jadi sekarang aku baru bisa perintah sederhana, misalnya kecilin suara atau buka notepad. Masuk lewat menu, atau pilih otak AI sendiri di Pengaturan, supaya aku bisa ngobrol bebas.";
const OFFLINE = "Maaf, aku lagi nggak bisa terhubung ke server Conversia. Perintah sederhana seperti atur volume tetap bisa.";
const QUOTA =
  "Kuota Conversia Cloud bulan ini sudah habis. Perintah PC seperti atur volume atau buka aplikasi tetap jalan. Upgrade atau top-up supaya aku bisa ngobrol bebas lagi, atau pakai API key sendiri atau Ollama di Pengaturan, gratis.";
const OLD_SERVER =
  "Server Conversia yang tersambung belum punya fitur asisten desktop, jadi aku belum bisa ngobrol bebas. Perintah PC seperti kecilin suara, buka YouTube, atau cek baterai tetap bisa ya.";

function providerError(provider, e) {
  const label = llm.LABELS[provider] || provider;
  if (e.code === "no_key") return `API key ${label} belum diisi. Isi dulu di Pengaturan, bagian Otak AI.`;
  if (e.code === "no_model") return `Model untuk ${label} belum dipilih. Pilih dulu di Pengaturan, bagian Otak AI.`;
  if (e.code === "offline" && llm.LOCAL.has(provider)) return `Aku nggak bisa terhubung ke ${label}. Pastikan aplikasinya sudah jalan dan modelnya sudah diunduh.`;
  if (e.code === "offline" || e.code === "timeout") return `${label} lagi nggak bisa dihubungi. Coba lagi sebentar lagi ya.`;
  if (e.code === "http_401" || e.code === "http_403") return `API key ${label} ditolak. Cek lagi di Pengaturan, bagian Otak AI.`;
  if (e.code === "http_429") return `Kuota ${label} lagi habis atau terlalu banyak permintaan. Coba lagi nanti ya.`;
  return `Otak AI ${label} lagi error, coba lagi ya.`;
}

// ------------------------------------------------------------------ tools --
async function runCalls(calls, ctx) {
  const results = [];
  for (const c of calls.slice(0, 6)) {
    ctx.onAction?.(c.name);
    const result = await skills.execute(c.name, c.arguments, ctx);
    ctx.onResult?.(c.name, c.arguments, result);
    results.push({ id: c.id, name: c.name, result });
  }
  return results;
}

const forModel = (r) => ({ ok: r.result.ok, ...(r.result.data !== undefined ? { data: r.result.data } : {}), note: r.result.say });
const DATA_TOOLS = new Set(["get_system_status", "list_folder", "find_files", "read_file"]);

// ----------------------------------------------------------------- brains --
// Each brain answers one step: given the turn's tool rounds so far, it returns
// { content, toolCalls, agent } where agent says it can keep going after results.

function directBrain(provider, s, extra = {}) {
  const system = prompt.systemPrompt(s, context(), avatarName(s), extra);
  const tools = toolsFor(s, { edufun: !!extra.loggedIn && !studio.skillOff(s, "edufun") });
  return async (rounds) => {
    const messages = plainHistory(extra.cue);
    for (const r of rounds) {
      messages.push({
        role: "assistant",
        content: r.content || "",
        tool_calls: r.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.arguments ?? {}) } })),
      });
      for (const res of r.results) messages.push({ role: "tool", tool_call_id: res.id, content: JSON.stringify(forModel(res)).slice(0, 9000) });
    }
    const out = await llm.chat({ provider, system, messages, tools, maxTokens: s.agentEnabled ? 500 : 300 });
    return { ...out, agent: true };
  };
}

function conversiaBrain(s, extra = {}) {
  const reply = prompt.replyChoice(s);
  const ctx = { ...context(), language: s.language, replyLanguage: reply.mode, replyLanguages: reply.langs, mixLanguage: s.mixLanguage, persona: prompt.persona(s, avatarName(s)), notes: prompt.notes(s, extra) };
  const tools = toolsFor(s, { edufun: !studio.skillOff(s, "edufun") });
  return async (rounds) => {
    const out = await api.call("/api/desktop/assistant", {
      json: {
        messages: plainHistory(extra.cue),
        context: ctx,
        tools,
        agent: s.agentEnabled,
        ...(rounds.length
          ? {
              tool_rounds: rounds.map((r) => ({ tool_calls: r.calls, results: r.results.map((res) => ({ id: res.id, result: forModel(res) })) })),
              // older servers only read one round
              tool_round: {
                tool_calls: rounds[rounds.length - 1].calls,
                results: rounds[rounds.length - 1].results.map((res) => ({ id: res.id, result: forModel(res) })),
              },
            }
          : {}),
      },
      timeout: 45000,
    });
    return {
      content: (out.reply || "").trim(),
      toolCalls: Array.isArray(out.tool_calls) ? out.tool_calls : [],
      agent: out.agent === true,
    };
  };
}

/** Runs one user turn with a brain. Returns { reply, actions }. */
async function think(brain, s, ctx) {
  const maxSteps = s.agentEnabled ? s.agentMaxSteps : 1;
  const rounds = [];
  const actions = [];
  let step = await brain(rounds);

  for (let i = 0; ; i++) {
    const calls = (step.toolCalls || []).filter((c) => c && c.name);
    if (!calls.length) {
      const said = rounds.flatMap((r) => r.results.map((x) => x.result.say));
      return { reply: step.content || said.join(" "), actions };
    }
    if (i >= maxSteps) {
      return { reply: step.content || "Aku berhenti dulu di sini ya, langkahnya sudah banyak. Bilang kalau mau aku lanjutkan.", actions };
    }
    // The brain repeats exactly what it already did: stop instead of looping.
    const sig = (c) => `${c.name}:${JSON.stringify(c.arguments ?? {})}`;
    const done = new Set(rounds.flatMap((r) => r.calls.map(sig)));
    if (rounds.length && calls.every((c) => done.has(sig(c)))) {
      const last = rounds[rounds.length - 1].results;
      return { reply: step.content || last.map((r) => r.result.say).join(" "), actions };
    }

    const results = await runCalls(calls, ctx);
    actions.push(...results.map((r) => ({ name: r.name, ok: r.result.ok })));
    rounds.push({ content: step.content, calls, results });

    const failed = results.filter((r) => !r.result.ok);
    const needsData = results.some((r) => r.result.ok && r.result.data !== undefined && DATA_TOOLS.has(r.name));
    const agentMode = s.agentEnabled && step.agent;

    if (!needsData && !(agentMode && failed.length)) {
      // Plain actions: the brain's own confirmation is enough, unless
      // something failed, then say what actually happened.
      if (failed.length) return { reply: results.map((r) => r.result.say).join(" "), actions };
      return { reply: step.content || results.map((r) => r.result.say).join(" "), actions };
    }

    try {
      step = await brain(rounds);
    } catch {
      return { reply: results.map((r) => r.result.say).join(" "), actions };
    }
    if (!agentMode) {
      // Older server / agent off: one answer about the results, no more tools.
      return { reply: step.content || results.map((r) => r.result.say).join(" "), actions };
    }
  }
}

async function askConversia(s, ctx, extra) {
  if (!auth.getState().loggedIn) return { reply: NOT_LOGGED_IN, actions: [], needsLogin: true, failed: true };
  try {
    return await think(conversiaBrain(s, extra), s, ctx);
  } catch (e) {
    if (e.status === 401) return { reply: NOT_LOGGED_IN, actions: [], needsLogin: true, failed: true };
    if (e.status === 404) return { reply: OLD_SERVER, actions: [], failed: true };
    if (e.status === 402) return { reply: QUOTA, actions: [], needsUpgrade: true, failed: true };
    return { reply: OFFLINE, actions: [], failed: true };
  }
}

/**
 * Handles one user utterance. Returns { reply, actions }.
 * ctx: { confirm(question), hideCompanion(), showCompanion(), announce(text), onAction(name) }
 */
async function ask(text, ctx = {}) {
  const userText = String(text || "").trim().slice(0, 1000);
  if (!userText) return { reply: "", actions: [] };
  const s = settings.get();

  const small = localSmallTalk(userText);
  if (small) {
    remember("user", userText);
    remember("assistant", small);
    return { reply: small, actions: [] };
  }

  // 1. Fast path for clear commands.
  const local = intents.parse(userText);
  remember("user", userText);
  if (local) {
    const calls = local.map((c, i) => ({ id: `local_${i}`, ...c }));
    const results = await runCalls(calls, ctx);
    const reply = results.map((r) => r.result.say).filter(Boolean).join(" ");
    remember("assistant", reply);
    return { reply, actions: results.map((r) => ({ name: r.name, ok: r.result.ok })) };
  }

  // 2. The chosen brain. Signed in, it also knows the user's Edufun courses
  // (Talk and Edufun are one: it can open one or make a new one).
  const loggedIn = auth.getState().loggedIn;
  const extra = { loggedIn, courseNotes: loggedIn && allowed(s, "edufun_course") && !studio.skillOff(s, "edufun") ? edufun.notesFor(await edufun.list()) : "" };
  let out;
  if (s.llmProvider === "conversia") out = await askConversia(s, ctx, extra);
  else {
    try {
      out = await think(directBrain(s.llmProvider, s), s, ctx);
    } catch (e) {
      console.warn(`llm ${s.llmProvider} failed:`, e.code, e.message);
      if (s.llmFallback && auth.getState().loggedIn) {
        out = await askConversia(s, ctx, extra);
      } else out = { reply: providerError(s.llmProvider, e), actions: [], failed: true };
    }
  }

  if (out.failed) {
    history.pop(); // the question was not answered; do not keep it
    saveHistory();
  } else remember("assistant", out.reply);
  const { failed: _f, ...result } = out;
  return result;
}

/**
 * The character speaks first (proactive talk, like the web Talk page): the
 * brain gets a hidden instruction, answers in one short line, and only that
 * line is kept in the history. No tools run. Returns the line, or null when
 * no brain can answer (signed out without an own AI, offline, quota).
 */
async function speakFirst(instruction) {
  const s = settings.get();
  const loggedIn = auth.getState().loggedIn;
  const cue = `[Not from the user, they do not see this: ${instruction} Speak as yourself in one or two short sentences, in the user's language. Do not call tools.]`;
  const extra = { loggedIn, cue };
  let step = null;
  try {
    if (s.llmProvider !== "conversia") step = await directBrain(s.llmProvider, s, extra)([]);
  } catch {
    step = null;
  }
  if (!step && loggedIn && (s.llmProvider === "conversia" || s.llmFallback)) {
    try {
      step = await conversiaBrain(s, extra)([]);
    } catch {
      step = null;
    }
  }
  const line = String(step?.content || "").trim();
  if (!line) return null;
  remember("assistant", line);
  return line;
}

function reset() {
  history = [];
  saveHistory();
}

/** Called when historyDays changes. */
function applyHistorySetting() {
  if (!history) return;
  const days = settings.get().historyDays;
  if (days) history = history.filter((m) => m.at > Date.now() - days * DAY);
  saveHistory();
}

module.exports = { ask, speakFirst, reset, applyHistorySetting };
