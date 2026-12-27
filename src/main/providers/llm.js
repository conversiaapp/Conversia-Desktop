// LLM providers the assistant can think with, called straight from this PC.
// ("conversia" is not here: it goes through the Conversia server, see api.js.)
//
//   chat({ provider, system, messages, tools }) -> { content, toolCalls: [{ id, name, arguments }] }
//
// messages use the OpenAI chat format, including assistant `tool_calls` and
// `tool` results; tools use the OpenAI function format. Anthropic gets both
// converted. Most providers speak the OpenAI API: OpenAI, OpenRouter,
// Google Gemini (its OpenAI-compatible endpoint), Ollama, LM Studio and any
// "custom" OpenAI-compatible server.
const settings = require("../settings");
const secrets = require("../secrets");

const LABELS = {
  conversia: "Conversia Cloud",
  openai: "OpenAI",
  anthropic: "Anthropic Claude",
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
  ollama: "Ollama (lokal)",
  lmstudio: "LM Studio (lokal)",
  custom: "Server kustom (OpenAI-compatible)",
};
const LOCAL = new Set(["ollama", "lmstudio"]);

class LlmError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code; // no_key | offline | http_<n> | timeout | no_model
  }
}

function baseUrl(provider) {
  const s = settings.get();
  switch (provider) {
    case "openai":
      return "https://api.openai.com/v1";
    case "openrouter":
      return "https://openrouter.ai/api/v1";
    case "gemini":
      return "https://generativelanguage.googleapis.com/v1beta/openai";
    case "ollama":
      return `${s.llmBaseUrls.ollama}/v1`;
    case "lmstudio":
      return `${s.llmBaseUrls.lmstudio}/v1`;
    case "custom":
      return s.llmBaseUrls.custom;
    default:
      return "";
  }
}

function needsKey(provider) {
  return !LOCAL.has(provider) && provider !== "custom";
}

async function request(url, { method = "POST", headers = {}, body, timeout = 60000 }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      signal: ctrl.signal,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const textBody = await res.text();
    let data = null;
    try {
      data = JSON.parse(textBody);
    } catch {
      /* not JSON */
    }
    if (!res.ok) {
      const msg = data?.error?.message || data?.error || data?.message || textBody.slice(0, 200);
      throw new LlmError(typeof msg === "string" ? msg : JSON.stringify(msg), `http_${res.status}`);
    }
    return data;
  } catch (e) {
    if (e instanceof LlmError) throw e;
    throw new LlmError(e.name === "AbortError" ? "Waktu habis" : "Tidak bisa terhubung", e.name === "AbortError" ? "timeout" : "offline");
  } finally {
    clearTimeout(timer);
  }
}

function parseArgs(raw) {
  if (raw && typeof raw === "object") return raw;
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}

// --------------------------------------------------------- OpenAI format ---
async function chatOpenAI(provider, { system, messages, tools, model, maxTokens, temperature }) {
  const key = secrets.get(provider);
  if (needsKey(provider) && !key) throw new LlmError("API key belum diisi", "no_key");
  const base = baseUrl(provider);
  if (!base) throw new LlmError("Alamat server belum diisi", "no_model");
  const headers = {};
  if (key) headers.Authorization = `Bearer ${key}`;
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://conversia.digital";
    headers["X-Title"] = "Conversia Desktop";
  }
  const body = {
    model,
    messages: [{ role: "system", content: system }, ...messages],
    temperature,
    max_tokens: maxTokens,
    ...(tools?.length ? { tools, tool_choice: "auto" } : {}),
  };
  let data;
  try {
    data = await request(`${base}/chat/completions`, { headers, body, timeout: LOCAL.has(provider) ? 120000 : 60000 });
  } catch (e) {
    // Some local models cannot use tools: answer without them.
    if (tools?.length && /tool|function/i.test(e.message) && e.code?.startsWith("http_4")) {
      const { tools: _t, tool_choice: _c, ...plain } = body;
      data = await request(`${base}/chat/completions`, { headers, body: plain, timeout: 120000 });
    } else throw e;
  }
  const msg = data?.choices?.[0]?.message || {};
  return {
    content: (msg.content || "").trim(),
    toolCalls: (msg.tool_calls || [])
      .filter((c) => c?.function?.name)
      .map((c, i) => ({ id: c.id || `call_${Date.now()}_${i}`, name: c.function.name, arguments: parseArgs(c.function.arguments) })),
  };
}

// ------------------------------------------------------------ Anthropic ----
function toAnthropic(messages) {
  const out = [];
  const push = (role, block) => {
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(block);
    else out.push({ role, content: [block] });
  };
  for (const m of messages) {
    if (m.role === "tool") push("user", { type: "tool_result", tool_use_id: m.tool_call_id, content: String(m.content || "") });
    else if (m.role === "assistant" && m.tool_calls?.length) {
      if (m.content) push("assistant", { type: "text", text: m.content });
      for (const c of m.tool_calls) {
        push("assistant", { type: "tool_use", id: c.id, name: c.function.name, input: parseArgs(c.function.arguments) });
      }
    } else if (m.content) push(m.role === "assistant" ? "assistant" : "user", { type: "text", text: String(m.content) });
  }
  return out;
}

async function chatAnthropic({ system, messages, tools, model, maxTokens, temperature }) {
  const key = secrets.get("anthropic");
  if (!key) throw new LlmError("API key belum diisi", "no_key");
  const data = await request("https://api.anthropic.com/v1/messages", {
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: {
      model,
      system,
      max_tokens: maxTokens,
      temperature,
      messages: toAnthropic(messages),
      ...(tools?.length
        ? { tools: tools.map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters })) }
        : {}),
    },
  });
  const blocks = data?.content || [];
  return {
    content: blocks
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join(" ")
      .trim(),
    toolCalls: blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, arguments: b.input || {} })),
  };
}

// ------------------------------------------------------------------ API ----
async function chat({ provider, system, messages, tools, maxTokens = 400, temperature = 0.4 }) {
  const s = settings.get();
  let model = s.llmModels[provider];
  if (!model && (provider === "lmstudio" || provider === "custom")) model = (await listModels(provider).catch(() => []))[0] || "";
  if (!model) throw new LlmError("Model belum dipilih", "no_model");
  const opts = { system, messages, tools, model, maxTokens, temperature };
  return provider === "anthropic" ? chatAnthropic(opts) : chatOpenAI(provider, opts);
}

/** Model names the provider offers, for the settings window. */
async function listModels(provider) {
  const key = secrets.get(provider);
  if (provider === "ollama") {
    const data = await request(`${settings.get().llmBaseUrls.ollama}/api/tags`, { method: "GET", timeout: 8000 });
    return (data?.models || []).map((m) => m.name);
  }
  if (provider === "anthropic") {
    if (!key) throw new LlmError("API key belum diisi", "no_key");
    const data = await request("https://api.anthropic.com/v1/models?limit=50", {
      method: "GET",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
      timeout: 15000,
    });
    return (data?.data || []).map((m) => m.id);
  }
  if (needsKey(provider) && !key) throw new LlmError("API key belum diisi", "no_key");
  const data = await request(`${baseUrl(provider)}/models`, {
    method: "GET",
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    timeout: 15000,
  });
  return (data?.data || []).map((m) => String(m.id).replace(/^models\//, "")).sort();
}

module.exports = { chat, listModels, LABELS, LOCAL, LlmError };
