// The character's own memory on the desktop (same as the web Talk page,
// Conversia-Frontend/src/lib/assistant/memory.ts; keep them in step): the brain
// calls `remember` or `forget` while chatting, and the shared `memories` list
// (edited in the web Avatar Studio > Memory) changes by one fact.

const MAX_MEMORIES = 30;
const MAX_LEN = 200;

const fn = (name, description, properties = {}, required = []) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});

/** Same as MEMORY_TOOLS in Conversia-Backend/controller/DesktopAssistantController.js. */
const MEMORY_TOOLS = [
  fn(
    "remember",
    "Save one short fact about the user to your memory so you still know it in later chats: their name or nickname, likes and dislikes, family, pets, work or school, goals, important dates, plans, or anything they ask you to remember. Write a short note (max 15 words) in the language you reply in, e.g. 'Suka kopi susu, tidak suka pedas'. Only lasting facts, not small talk or what is already in your memory. Never save passwords, PINs, card or ID numbers.",
    { fact: { type: "string" } },
    ["fact"],
  ),
  fn(
    "forget",
    "Remove something from your memory when the user asks you to forget it or says it is no longer true. fact: words from the memory to remove.",
    { fact: { type: "string" } },
    ["fact"],
  ),
];

const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const words = (s) => new Set(norm(s).split(" ").filter((w) => w.length > 1));

/** Passwords, PINs, card or ID numbers: never kept, even if the brain tries. */
function looksSecret(fact) {
  if (/\d[\d -]{7,}\d/.test(fact)) return true;
  return /\b(password|passcode|pin|otp|cvv|sandi|kata sandi|密码)\b/i.test(fact);
}

function overlap(a, b) {
  const wa = words(a);
  const wb = [...words(b)];
  if (!wb.length) return 0;
  return wb.filter((w) => wa.has(w)).length / wb.length;
}

/** One remember/forget call: the new list, or null when nothing changes. */
function applyMemoryTool(list, action, rawFact, autoMemory = true) {
  const fact = String(rawFact || "").replace(/\s+/g, " ").trim().slice(0, MAX_LEN);
  if (!fact) return null;
  if (action === "remember") {
    if (!autoMemory || looksSecret(fact)) return null;
    const n = norm(fact);
    if (!n || list.some((m) => norm(m) === n || norm(m).includes(n) || overlap(m, fact) >= 0.85)) return null;
    const rest = list.filter((m) => !(n.includes(norm(m)) && norm(m).length > 0));
    return [...rest, fact].slice(-MAX_MEMORIES);
  }
  if (action === "forget") {
    const n = norm(fact);
    const keep = list.filter((m) => {
      const k = norm(m);
      return !(k.includes(n) || n.includes(k) || overlap(m, fact) >= 0.6);
    });
    return keep.length === list.length ? null : keep;
  }
  return null;
}

/** The rule for the brain (direct brains; the Conversia server has the same line for the web). */
const MEMORY_RULE =
  "- You keep a memory about the user (the 'Things you remember' notes). When they tell you a lasting fact about themselves, call remember quietly next to your normal reply; when they ask you to forget something, call forget. Unless they asked you to remember, do not announce that you saved it.";

module.exports = { MEMORY_TOOLS, MAX_MEMORIES, looksSecret, applyMemoryTool, MEMORY_RULE };
