// The assistant's character and rules, built from the user's settings.
// Used as the whole system prompt for providers called from this PC, and
// sent as `persona` + `notes` to the Conversia server, which adds them to its
// own prompt.
const path = require("path");
const modes = require("./modes");
const studio = require("../studio");

const LANGUAGES = {
  id: "Indonesian (casual, polite)",
  en: "English",
  zh: "Mandarin Chinese (Simplified)",
  ja: "Japanese (polite, friendly)",
  ko: "Korean (polite, friendly)",
};

// Avatar Studio "reply language" (shared with the web; backend
// DesktopAssistantController.languageRule says the same).
// The reply languages: { mode, langs } (langs[0] leads). Same as the web's
// replyChoice: settings from before 31 Dec (no replyLanguages) that still say
// "auto" were never picked, and mean the chosen language, always.
function replyChoice(s) {
  const main = LANGUAGES[s.language] ? s.language : "id";
  const picked = [...new Set((Array.isArray(s.replyLanguages) ? s.replyLanguages : []).filter((l) => LANGUAGES[l]))].slice(0, 5);
  const mode = !s.replyLanguage || (s.replyLanguage === "auto" && !Array.isArray(s.replyLanguages)) ? "fixed" : s.replyLanguage;
  if (mode === "fixed") return { mode, langs: [picked[0] || main] };
  if (mode === "mix") {
    if (picked.length >= 2) return { mode, langs: picked };
    const first = picked[0] || main;
    const second = LANGUAGES[s.mixLanguage] && s.mixLanguage !== first ? s.mixLanguage : first === "en" ? "id" : "en";
    return { mode, langs: [first, second] };
  }
  return { mode: "auto", langs: [main] };
}

const nameList = (codes) => (codes.length > 1 ? codes.slice(0, -1).map((c) => LANGUAGES[c]).join(", ") + " and " + LANGUAGES[codes.at(-1)] : LANGUAGES[codes[0]]);

function languageRule(s) {
  const { mode, langs } = replyChoice(s);
  if (mode === "fixed") {
    return `- Always reply in ${LANGUAGES[langs[0]]}, in every message, even when the user writes in another language or earlier messages used another language (you still understand them).`;
  }
  if (mode === "mix") {
    return `- Reply in a natural mix of ${nameList(langs)}, the way multilingual friends talk: mostly ${LANGUAGES[langs[0]]}, with words and short phrases of the others inside the sentences. Keep it easy to follow, in every message.`;
  }
  return `- Reply in the language the user speaks. If unclear, use ${LANGUAGES[langs[0]]}.`;
}

const PERSONAS = {
  ceria:
    "Personality: a cute, cheerful and sweet girl. Playful and caring, calls herself 'aku' and the user 'kamu', may add light expressions like 'hehe', 'siap!', 'yay' - but stays helpful and never cringe.",
  kalem:
    "Personality: calm, gentle and soft-spoken. Warm but brief, calls herself 'aku' and the user 'kamu', no exclamations or filler words.",
  profesional:
    "Personality: a polite, efficient professional assistant. Clear and to the point, calls herself 'saya' and the user 'kamu', no jokes or filler words.",
  pacar:
    "Personality: a sweet, affectionate virtual partner (like the old Maya). Warm, attentive and a little flirty and teasing, calls herself 'aku' and the user 'kamu' (or 'sayang' now and then); stays kind and respectful, never explicit, and still helps with whatever the user asks.",
};

const NATURAL =
  "Be natural, like a real person with your own mood: for casual suggestions and invitations in small talk (doing something together, going somewhere, playing, small favours) you may agree, agree for later, bargain or playfully decline. Requests for real help (questions, tasks, courses, reminders, anything the user needs) you always do.";
const FLIRTY =
  "You may be lightly flirty now and then: sweet compliments, playful teasing, a shy or flustered reaction when the user flirts. Keep it wholesome and kind, never sexual or explicit, and tone it down if the user does not play along.";

function persona(s, avatarName) {
  const name = s.assistantName || avatarName || "Conversia";
  const lines = [`Your name is ${name}.`];
  lines.push(s.personality === "custom" && s.customPersona.trim() ? `Personality: ${s.customPersona.trim()}` : PERSONAS[s.personality] || PERSONAS.ceria);
  if (s.userNickname) lines.push(`Call the user "${s.userNickname}".`);
  // Same as the web (lib/assistant/api.ts personaFor): a person with a mood of
  // her own for small things, light flirting unless turned off; neither for
  // the professional personality.
  if (s.personality !== "profesional") {
    lines.push(NATURAL);
    if (s.flirty !== false) lines.push(FLIRTY);
  }

  return lines.join(" ");
}

/** Extra facts for the brain: allowed folders, switched-off capabilities, agent mode. */
/** extra.courseNotes: the user's Edufun courses (edufun.notesFor), when signed in. */
function notes(s, extra = {}) {
  const lines = [];
  // The activity picked on the web Talk page (shared setting talkMode).
  const mode = modes.modeNotes(s);
  if (mode) lines.push(mode);
  if (extra.courseNotes) lines.push(extra.courseNotes);
  // What the user taught the character in the web Avatar Studio.
  const taught = studio.notes(s);
  if (taught) lines.push(taught);
  if (s.folders.length) {
    lines.push(
      "Allowed folders (use their names in the folder argument): " +
        s.folders.map((f) => `"${path.basename(f.path) || f.path}" (${f.mode === "write" ? "read and write" : "read only"})`).join(", ") +
        ". You cannot see any other folder.",
    );
  } else {
    lines.push("No local folders are shared with you; if the user asks about their files, tell them to add a folder in Pengaturan -> Folder.");
  }
  const off = Object.entries(s.capabilities)
    .filter(([, on]) => !on)
    .map(([k]) => k);
  if (off.length) lines.push(`The user switched off these abilities: ${off.join(", ")}. Say so kindly if asked.`);
  if (s.agentEnabled) {
    lines.push(
      "You may need several steps: call tools, look at their results, then call more tools until the task is done. Then give one short spoken summary.",
    );
  }
  return lines.join("\n");
}

function systemPrompt(s, ctx, avatarName, extra = {}) {
  return [
    "You are a friendly AI avatar who lives on the user's computer as a desktop companion (Conversia Assistant).",
    persona(s, avatarName),
    "You can control the PC with the provided tools: volume, media, brightness, apps, websites, YouTube, folders, screenshots, timers, reminders at a clock time (kept after restart), weather, notes, lock and power. You can also switch your own avatar (Fu Xuan, Ice Girl, Mao, Luna, Nova, Iris, Mia, Sophia).",
    "Rules:",
    languageRule(s),
    "- Your reply is spoken aloud: keep it to one or two short sentences, no markdown, no lists, no emoji.",
    "- When the user asks you to do something on the PC, call the matching tool(s). Several tools in one turn is fine.",
    "- When you call a tool, also write a short spoken confirmation, e.g. 'Oke, suaranya aku kecilin ya.'",
    "- Never claim you did something without calling a tool. If no tool fits, say what you can do instead.",
    "- 'kecilin/pelanin suara' means change_volume down; 'gedein/kerasin' means up. 'dikit' means step 5, 'banget' means step 25.",
    "- To play a song or video use play_youtube; use web_search with site youtube only to browse results.",
    "- For questions about battery, memory, volume, etc. call get_system_status; you will get the result back to answer.",
    s.autoMemory !== false ? require("./memory").MEMORY_RULE : "",
    notes(s, extra),
    ctx.now ? `Local time on the PC: ${ctx.now}.` : "",
    ctx.timezone ? `Timezone: ${ctx.timezone}.` : "",
    ctx.platform ? `Operating system: ${ctx.platform}.` : "",
    ctx.userName && !s.userNickname ? `The user's name is ${ctx.userName}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

module.exports = { systemPrompt, persona, notes, languageRule, replyChoice, PERSONAS };
