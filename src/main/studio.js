// What the user taught the character in the web Avatar Studio, used on the
// desktop too (KNOWN-ISSUES F1): about me, memories, knowledge notes, topics to
// avoid, how chatty it is, which skills are on, and the daily routines.
// The texts are the same as Conversia-Frontend/src/lib/assistant/api.ts
// notesFor() (keep them in step). The desktop only reads these settings; they
// are edited in the Avatar Studio and arrive through sync.js.

const CHATTINESS = {
  quiet: "Talk only as much as needed: very short answers, no small talk.",
  normal: "",
  chatty: "You enjoy chatting: you may add a short friendly remark or a follow-up question.",
};

const str = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");

/** Same checks as the backend (AssistantSettingsController), so bad data never reaches the prompt. */
function clean(next) {
  next.aboutMe = str(next.aboutMe, 600);
  next.knowledge = str(next.knowledge, 3000);
  next.avoidTopics = str(next.avoidTopics, 300);
  next.memories = (Array.isArray(next.memories) ? next.memories : []).map((m) => str(m, 200).replace(/\n/g, " ")).filter(Boolean).slice(0, 30);
  next.routines = (Array.isArray(next.routines) ? next.routines : [])
    .filter((r) => r && typeof r.id === "string" && /^[a-z0-9]{1,16}$/.test(r.id) && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || ""))
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      time: r.time,
      days: Array.isArray(r.days) ? r.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [],
      kind: ["remind", "greet", "checkin", "motivate", "lesson"].includes(r.kind) ? r.kind : "remind",
      text: str(r.text, 160).replace(/\n/g, " "),
      enabled: r.enabled !== false,
    }));
  next.skills = next.skills && typeof next.skills === "object" && !Array.isArray(next.skills) ? next.skills : {};
  return next;
}

/** A skill the user switched off in the Avatar Studio (default: on). */
const skillOff = (s, id) => s.skills?.[id]?.enabled === false;

/** The Avatar Studio block for the brain's notes (web notesFor without the web-only skills line). */
function notes(s) {
  const lines = [];
  if (CHATTINESS[s.chattiness]) lines.push(CHATTINESS[s.chattiness]);
  if (s.avoidTopics) lines.push(`Do not discuss these topics; kindly steer away: ${s.avoidTopics}.`);
  if (s.aboutMe) lines.push(`About the user (they told you this): ${s.aboutMe}`);
  if (s.memories?.length) lines.push("Things you remember about the user:\n" + s.memories.map((m) => "- " + m).join("\n"));
  if (s.autoMemory === false) lines.push("Memory saving is off: do not call remember (forget is still fine when asked).");
  if (s.knowledge) lines.push("Your knowledge notes (use them when relevant):\n" + s.knowledge);
  if (skillOff(s, "edufun")) lines.push("The user switched off the Edufun skill: do not open or make courses; they can switch it on in the Avatar Studio.");
  return lines.join("\n");
}

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The routine due now (at most 2 minutes late, once a day), or null. fired: { [id]: "YYYY-MM-DD" } */
function due(routines, now, fired) {
  const today = dayKey(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  return (
    (routines || []).find((r) => {
      if (!r.enabled || fired[r.id] === today) return false;
      if (r.days.length && !r.days.includes(now.getDay())) return false;
      const [h, m] = r.time.split(":").map(Number);
      const late = minutes - (h * 60 + m);
      return late >= 0 && late <= 2;
    }) || null
  );
}

function greeting(s, now, name) {
  const h = now.getHours();
  const hello =
    s.language === "id"
      ? h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 18 ? "Selamat sore" : "Selamat malam"
      : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return `${hello}${name ? `, ${name}` : ""}!`;
}

/** The hidden instruction for a routine the character says in its own words. */
function routineCue(r) {
  const what = {
    checkin: "It is a scheduled check-in: briefly ask the user how they are doing right now.",
    motivate: "It is a scheduled motivation moment: give the user one short, warm pep talk.",
    lesson: `It is a scheduled learning moment: invite the user to a short lesson${r.text ? ` about ${r.text}` : ""} and ask if they are ready. If they want a whole course, you can open or make one with edufun_course.`,
  }[r.kind];
  return `${what}${r.text && r.kind !== "lesson" ? ` Context: ${r.text}` : ""}`;
}

/**
 * Runs the Avatar Studio routines like the web Talk page does, checked every
 * 20 s. deps: { settings, say(text), speakFirst(cue), userName(), now(), remoteFired?(), publish?(fired) }
 * The fired days (routinesFired) are shared with the account: before speaking
 * we ask whether another device (the web Talk page) already said it today, and
 * after deciding to speak we publish the day at once.
 */
function createRoutines(deps) {
  let timer = null;
  let busy = false;
  const now = deps.now || (() => new Date());

  async function tick() {
    const s = deps.settings.get();
    if (busy || !s.routines?.length) return;
    const t = now();
    const fired = { ...(s.routinesFired || {}) };
    const r = due(s.routines, t, fired);
    if (!r) return;
    fired[r.id] = dayKey(t);
    deps.settings.set({ routinesFired: fired });
    if (deps.remoteFired) {
      busy = true;
      const remote = await deps.remoteFired().catch(() => ({}));
      busy = false;
      if (remote?.[r.id] === dayKey(t)) return; // already said on another device
      deps.publish?.({ ...(remote || {}), ...fired });
    }
    const name = s.userNickname || deps.userName?.() || "";
    if (r.kind === "remind") return deps.say(r.text || "Ini pengingat dari rutinitasmu.");
    if (r.kind === "greet") return deps.say(`${greeting(s, t, name)}${r.text ? " " + r.text : ""}`);
    busy = true;
    try {
      const line = await deps.speakFirst(routineCue(r)).catch(() => null);
      if (line) deps.say(line);
      else if (r.text) deps.say(r.text);
    } finally {
      busy = false;
    }
  }

  return {
    start() {
      clearInterval(timer);
      timer = setInterval(tick, 20000);
      tick();
    },
    stop: () => clearInterval(timer),
    tick,
  };
}

module.exports = { clean, notes, skillOff, due, greeting, routineCue, createRoutines, dayKey };
