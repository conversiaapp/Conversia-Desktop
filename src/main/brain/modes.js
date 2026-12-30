// What the user does with the character: the same activities as the web Talk
// page (Conversia-Frontend/src/lib/assistant/modes.ts, keep them in step).
// The desktop app follows the web Talk page: the picked mode and practice
// language are shared settings (talkMode, practiceLanguage) and sync both ways.
//
// A mode adds a few lines to the brain's notes, gives the line the character
// opens the activity with, and what it may say after a quiet moment.

const TARGETS = ["en", "zh", "ja", "ko", "id", "ar"];
const TARGET_NAMES = { en: "English", zh: "Mandarin Chinese", ja: "Japanese", ko: "Korean", id: "Indonesian", ar: "Arabic" };
const targetName = (id) => TARGET_NAMES[id] || "English";

const MODES = [
  {
    id: "chat",
    label: "Ngobrol santai",
    notes: () => "Mode: casual chat. Be a warm friend: react to what they say, share small opinions, ask one easy follow-up question at a time.",
    opener: () => "Start a relaxed chat: greet the user and ask one easy, specific question about their day.",
    nudge: "ask one light, specific question or share a small thought that fits what you talked about",
  },
  {
    id: "language",
    label: "Belajar bahasa",
    notes: ({ target }) =>
      `Mode: language practice in ${targetName(target)}. Speak mostly ${targetName(target)} with short, simple sentences fit for a learner. ` +
      "When the user makes a mistake, first answer naturally, then give the corrected sentence briefly. Add a short translation in the user's language only for new or hard words. " +
      "Keep a role-play or topic going and end with a question they can answer.",
    opener: ({ target }) =>
      `Start a ${targetName(target)} speaking practice: greet them in ${targetName(target)}, suggest a small everyday situation (cafe, introducing yourself, shopping) and ask the first easy question.`,
    nudge: "ask the next easy question in the practice language, or teach one useful phrase and ask them to use it",
  },
  {
    id: "joke",
    label: "Bercanda",
    notes: () =>
      "Mode: joking around. Be playful and funny: short jokes, puns, riddles (tebak-tebakan) and silly word games. Never mean; keep it light and wait for their guess before giving a riddle's answer.",
    opener: () => "Start the fun: say something playful and give the user a short riddle to guess.",
    nudge: "toss in a new short joke or riddle",
  },
  {
    id: "story",
    label: "Waktu cerita",
    notes: () =>
      "Mode: interactive story. Tell a story in short parts (3-5 sentences), vivid and easy to follow. End every part with two choices for what happens next, and follow the user's choice or idea.",
    opener: () => "Begin an interactive story: ask nothing first, just open with a short, vivid scene and end with two choices.",
    nudge: "continue the story with a small twist and offer two new choices",
  },
  {
    // On the web this mode runs the in-chat lesson; here it teaches in the
    // conversation and offers the Edufun courses for a full course.
    id: "teach",
    label: "Ajari aku",
    notes: () =>
      "Mode: teaching. Teach step by step: one small idea at a time, then one short question to check. If they want to learn a whole subject, offer an Edufun course (edufun_course: open one they have, or create a new one).",
    opener: () => "Offer to teach: ask briefly what they want to learn today, and mention you can continue or make an Edufun course.",
    nudge: "gently check they are still there and ask the last question again in other words",
  },
  {
    id: "homework",
    label: "Bantu PR",
    notes: () =>
      "Mode: homework help. Help the user understand, not just finish: ask what the task is, break it into steps, give hints and check their answer. Show the full answer only after they tried or ask for it. Keep each turn short.",
    opener: () => "Offer homework help: ask briefly which subject and what the task says.",
    nudge: "check in on how the task is going and offer the next hint",
  },
  {
    id: "assistant",
    label: "Asisten",
    notes: () => "Mode: personal assistant. Be quick and practical; use your tools when they help.",
    opener: () => "Say briefly that you are ready to help and give two short examples of what they can ask (like music on YouTube or a timer).",
    nudge: "",
  },
];

const modeById = (id) => MODES.find((m) => m.id === id) || MODES[0];

/** The mode's lines for the brain's notes. */
function modeNotes(s) {
  return modeById(s.talkMode).notes({ target: s.practiceLanguage });
}

/** Language for speech recognition: the practised language while practising. */
function listenLanguage(s) {
  return s.talkMode === "language" && TARGETS.includes(s.practiceLanguage) ? s.practiceLanguage : s.language;
}

module.exports = { MODES, TARGETS, TARGET_NAMES, modeById, modeNotes, listenLanguage };
