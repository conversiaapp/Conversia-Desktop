// The desktop app follows the web Talk page (docs/desktop/ROADMAP.md, Fase 6):
// shared talkMode/practiceLanguage/proactive settings, the mode notes, the
// proactive opener and nudges, and Talk <-> Edufun (open or make a course).
// Fake settings/auth/api; nothing here reads or writes real files or the network.
const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");
const path = require("path");

let store = { frontendUrl: "https://app.example", language: "id" };
let loggedIn = true;
let apiCalls = [];
let apiReply = () => ({});
const fakes = {
  "./settings": { get: () => store, set: (p) => (store = { ...store, ...p }) },
  "./auth": { getState: () => ({ loggedIn }), events: { on() {} } },
  "./api": {
    call: async (p, o = {}) => {
      apiCalls.push({ p, o });
      return apiReply(p, o);
    },
  },
};
const realLoad = Module._load;
Module._load = function (req, parent, ...rest) {
  const from = parent?.filename || "";
  if (req in fakes && (from.endsWith(`${path.sep}edufun.js`) || from.endsWith(`${path.sep}sync.js`)) && from.includes(`${path.sep}main${path.sep}`))
    return fakes[req];
  return realLoad.call(this, req, parent, ...rest);
};

const modes = require("../src/main/brain/modes");
const { toolsFor, CAPABILITY } = require("../src/main/brain/tools");
const prompt = require("../src/main/brain/prompt");
const { createProactive, nudgeDelay, MAX_NUDGES } = require("../src/main/proactive");
const { makeEdufunCourse } = require("../src/main/skills/edufun");
const edufun = require("../src/main/edufun");
const sync = require("../src/main/sync");

const base = { folders: [], capabilities: {}, agentEnabled: false, talkMode: "chat", practiceLanguage: "en", proactive: true, chattiness: "normal", greetOnOpen: true };

// ------------------------------------------------------------- settings ---
test("the Talk page settings travel with the account", () => {
  for (const k of ["talkMode", "practiceLanguage", "proactive", "chattiness", "greetOnOpen", "world"]) assert.ok(sync.SHARED.includes(k), k);
});

// ---------------------------------------------------------------- modes ---
test("the same seven activities as the web Talk page", () => {
  assert.deepEqual(
    modes.MODES.map((m) => m.id),
    ["chat", "language", "joke", "story", "teach", "homework", "assistant"],
  );
  assert.equal(modes.modeById("nope").id, "chat");
});

test("language practice names the language and listens for it", () => {
  const s = { ...base, talkMode: "language", practiceLanguage: "ja", language: "id" };
  assert.match(modes.modeNotes(s), /Japanese/);
  assert.equal(modes.listenLanguage(s), "ja");
  assert.equal(modes.listenLanguage({ ...s, talkMode: "chat" }), "id");
});

test("the brain's notes carry the mode and the Edufun courses", () => {
  const n = prompt.notes({ ...base, talkMode: "story" }, { courseNotes: "Edufun courses ...: #3 \"Pecahan\"" });
  assert.match(n, /interactive story/);
  assert.match(n, /#3 "Pecahan"/);
  assert.doesNotMatch(prompt.notes(base), /Edufun courses/);
});

// ---------------------------------------------------------------- tools ---
test("edufun_course is offered only when signed in and the web ability is on", () => {
  const names = (s, o) => toolsFor(s, o).map((t) => t.function.name);
  assert.ok(!names(base).includes("edufun_course"));
  assert.ok(names(base, { edufun: true }).includes("edufun_course"));
  assert.ok(!names({ ...base, capabilities: { web: false } }, { edufun: true }).includes("edufun_course"));
  assert.equal(CAPABILITY.edufun_course, "web");
});

// ------------------------------------------------------------ proactive ---
test("nudge timing follows the web rules", () => {
  assert.equal(nudgeDelay(base, 0), 70000);
  assert.equal(nudgeDelay(base, 1), 140000);
  assert.equal(nudgeDelay({ ...base, chattiness: "chatty" }, 0), 40000);
  assert.equal(nudgeDelay(base, MAX_NUDGES), null);
  assert.equal(nudgeDelay({ ...base, chattiness: "quiet" }, 0), null);
  assert.equal(nudgeDelay({ ...base, proactive: false }, 0), null);
  assert.equal(nudgeDelay({ ...base, talkMode: "assistant" }, 0), null, "the assistant mode has no nudge");
});

function fakeProactive(over = {}) {
  const timers = [];
  const said = [];
  const cues = [];
  let s = { ...base, ...over.settings };
  const p = createProactive({
    settings: { get: () => s },
    speakFirst: async (cue) => (cues.push(cue), over.line === undefined ? "Hai, lagi ngapain?" : over.line),
    say: (t) => said.push(t),
    canSpeak: () => over.visible !== false,
    idleSeconds: () => over.idle || 0,
    setTimeout: (fn, ms) => (timers.push({ fn, ms }), timers.length),
    clearTimeout: () => {},
  });
  const runLast = async () => {
    const t = timers[timers.length - 1];
    await t.fn();
    return t.ms;
  };
  return { p, timers, said, cues, runLast, setSettings: (x) => (s = { ...s, ...x }) };
}

test("after the user talks the avatar nudges twice, then waits for them", async () => {
  const f = fakeProactive();
  f.p.userTalked();
  assert.equal(await f.runLast(), 70000);
  assert.equal(await f.runLast(), 140000);
  assert.deepEqual(f.said, ["Hai, lagi ngapain?", "Hai, lagi ngapain?"]);
  assert.equal(f.timers.length, 2, "no third nudge");
  f.p.userTalked();
  assert.equal(f.timers.length, 3);
  assert.equal(f.timers[2].ms, 70000, "the count starts again");
});

test("no nudge while away from the PC, hidden, or when the AI gives nothing", async () => {
  for (const over of [{ idle: 300 }, { visible: false }, { line: null }]) {
    const f = fakeProactive(over);
    f.p.userTalked();
    await f.runLast();
    assert.deepEqual(f.said, [], JSON.stringify(over));
  }
});

test("the opener uses the mode and respects greetOnOpen", async () => {
  const f = fakeProactive({ settings: { talkMode: "language", practiceLanguage: "ko" } });
  assert.equal(await f.p.opener(), "Hai, lagi ngapain?");
  assert.match(f.cues[0], /Korean/);
  assert.equal(f.timers.length, 1, "a nudge may follow the opener");
  const off = fakeProactive({ settings: { greetOnOpen: false } });
  assert.equal(await off.p.opener(), null);
  assert.equal(off.cues.length, 0, "no AI call when off");
});

// --------------------------------------------------------------- edufun ---
const COURSE = {
  id: 7,
  title: "Pecahan",
  curriculum: { title: "Pecahan dasar", chapters: [{ id: "c1" }, { id: "c2" }, { id: "c3" }] },
  progress: { done: ["c1"] },
};

test("course notes and classroom links", () => {
  assert.match(edufun.notesFor([COURSE]), /#7 "Pecahan dasar" \(1 of 3 chapters done\)/);
  assert.match(edufun.notesFor([]), /no courses yet/);
  assert.equal(edufun.learnUrl(COURSE), "https://app.example/chat/edufun/course/7/learn/c2");
  assert.equal(edufun.learnUrl({ ...COURSE, progress: { done: [], current: { chapterId: "c3" } } }), "https://app.example/chat/edufun/course/7/learn/c3");
  assert.equal(edufun.homeUrl(), "https://app.example/chat/edufun");
});

test("the course list is cached and empty when signed out", async () => {
  edufun._reset();
  apiCalls = [];
  apiReply = () => ({ courses: [COURSE] });
  assert.equal((await edufun.list()).length, 1);
  await edufun.list();
  assert.equal(apiCalls.length, 1, "second call from the cache");
  loggedIn = false;
  assert.deepEqual(await edufun.list({ fresh: true }), []);
  loggedIn = true;
});

function skill(over = {}) {
  const opened = [];
  const announced = [];
  let resolveCreate;
  const created = new Promise((r) => (resolveCreate = r));
  const run = makeEdufunCourse({
    edufun: {
      list: async () => [COURSE],
      learnUrl: edufun.learnUrl,
      homeUrl: edufun.homeUrl,
      titleOf: edufun.titleOf,
      create: async (body) => {
        over.bodies?.push(body);
        if (over.createError) throw over.createError;
        return { ...COURSE, id: 8 };
      },
    },
    openExternal: async (u) => {
      opened.push(u);
      if (u.includes("/course/8")) resolveCreate();
    },
    loggedIn: () => over.loggedIn !== false,
    tutorName: () => "Luna",
    language: () => "id",
  });
  const ctx = {
    announce: (t) => {
      announced.push(t);
      if (over.createError) resolveCreate();
    },
  };
  return { run: (a) => run(a, ctx), opened, announced, created };
}

test("open: the course's classroom opens in the browser and starts the lesson", async () => {
  const k = skill();
  const r = await k.run({ action: "open", course_id: 7 });
  assert.equal(r.ok, true);
  assert.deepEqual(k.opened, ["https://app.example/chat/edufun/course/7/learn/c2?from=talk"]);
  const miss = skill();
  const r2 = await miss.run({ action: "open", course_id: 99 });
  assert.equal(r2.ok, false);
  assert.deepEqual(miss.opened, ["https://app.example/chat/edufun"]);
});

test("create: answers at once, then tells the user and opens the new course", async () => {
  const bodies = [];
  const k = skill({ bodies });
  const r = await k.run({ action: "create", goal: "belajar pecahan", level: "expert" });
  assert.equal(r.ok, true);
  assert.equal(r.data.creating, true);
  await k.created;
  assert.deepEqual(bodies, [{ goal: "belajar pecahan", level: "beginner", language: "id", name: "Luna" }]);
  assert.match(k.announced[0], /sudah siap/);
  assert.deepEqual(k.opened, ["https://app.example/chat/edufun/course/8/learn/c2?from=talk"]);
});

test("create: no goal, signed out, or out of quota", async () => {
  assert.equal((await skill().run({ action: "create" })).ok, false);
  assert.equal((await skill({ loggedIn: false }).run({ action: "open", course_id: 7 })).ok, false);
  const k = skill({ createError: Object.assign(new Error("quota"), { status: 402 }) });
  await k.run({ action: "create", goal: "kimia" });
  await k.created;
  assert.match(k.announced[0], /Kuota/);
  assert.deepEqual(k.opened, []);
});

test("after the update the account's Talk choices win over the desktop defaults", async () => {
  store = { ...store, talkMode: "chat", proactive: true, language: "id", sharedUpdatedAt: "2030-01-01T00:00:00Z", sharedDirty: false };
  delete store.sharedKeysVersion;
  apiCalls = [];
  apiReply = (p, o) =>
    o.method === "GET" ? { settings: { talkMode: "joke", proactive: false, language: "en" }, updated_at: "2026-12-01T00:00:00Z" } : { updated_at: "2026-12-30T00:00:00Z" };
  const applied = [];
  const realInterval = global.setInterval;
  global.setInterval = () => 0; // no poll timer in the test
  try {
    sync.start(async (changed) => {
      applied.push(changed);
      store = { ...store, ...changed };
    });
  } finally {
    global.setInterval = realInterval;
  }
  await sync.pull();
  assert.deepEqual(applied, [{ talkMode: "joke", proactive: false }], "only the new keys; the account is older for the rest");
  assert.equal(store.sharedKeysVersion, 8);
  assert.equal(store.language, "id");
  assert.ok(!apiCalls.some((c) => c.o.method === "PUT"), "nothing pushed over the account");
});

test("persona: natural answers and light flirting, not for the professional personality", () => {
  const base = { personality: "ceria", customPersona: "", assistantName: "", userNickname: "" };
  const p = prompt.persona(base, "Luna");
  assert.match(p, /playfully decline/);
  assert.match(p, /Requests for real help .* you always do/);
  assert.match(p, /lightly flirty/);
  assert.match(p, /never sexual or explicit/);
  assert.doesNotMatch(prompt.persona({ ...base, flirty: false }, "Luna"), /flirty/);
  const pro = prompt.persona({ ...base, personality: "profesional" }, "Luna");
  assert.doesNotMatch(pro, /flirty|playfully decline/);
});

test("reply language: follow, fixed or mixed (Avatar Studio)", () => {
  const { languageRule } = require("../src/main/brain/prompt");
  assert.match(languageRule({ language: "id", replyLanguage: "auto", replyLanguages: [] }), /language the user speaks/);
  assert.match(languageRule({ language: "en", replyLanguage: "fixed" }), /Always reply in English/);
  assert.match(languageRule({ language: "id", replyLanguage: "mix", mixLanguage: "en" }), /mix of Indonesian.*and English/);
});

test("reply language: old 'auto' means the chosen language; picked language and several in a mix", () => {
  const { languageRule, replyChoice } = require("../src/main/brain/prompt");
  // settings from before replyLanguages existed: never picked, so always the chosen language
  assert.deepEqual(replyChoice({ language: "ko", replyLanguage: "auto" }), { mode: "fixed", langs: ["ko"] });
  assert.match(languageRule({ language: "id", replyLanguage: "fixed", replyLanguages: ["ja"] }), /Always reply in Japanese/);
  assert.match(languageRule({ language: "id", replyLanguage: "mix", replyLanguages: ["id", "en", "ko"] }), /mix of Indonesian.*, English and Korean/);
});

// 31 Dec (evening): the character's own memory. memories is edited on the web,
// so only that list goes up, after the newest copy came down.
test("a remembered fact is added to the account's newest list and only that list is sent", async () => {
  const { applyMemoryTool } = require("../src/main/brain/memory");
  store = { ...store, memories: ["Kerja di Bandung"], sharedUpdatedAt: "2026-12-31T10:00:00.000Z", sharedKeysVersion: 8, sharedDirty: false };
  loggedIn = true;
  apiCalls = [];
  apiReply = (p, o) =>
    o.method === "GET"
      ? { settings: { memories: ["Kerja di Bandung", "Punya kucing Momo"] }, updated_at: "2026-12-31T11:00:00.000Z" }
      : { updated_at: "2026-12-31T11:05:00.000Z" };
  let applied = null;
  sync.start(async (changed) => {
    applied = changed;
    store = { ...store, ...changed };
  });
  const next = await sync.updateMemories((list) => applyMemoryTool(list, "remember", "Suka teh tarik"));
  assert.deepEqual(applied?.memories, ["Kerja di Bandung", "Punya kucing Momo"]);
  assert.deepEqual(next, ["Kerja di Bandung", "Punya kucing Momo", "Suka teh tarik"]);
  const put = apiCalls.find((c) => c.o.method === "PUT");
  assert.deepEqual(put.o.json, { settings: { memories: next } });
  assert.equal(store.sharedUpdatedAt, "2026-12-31T11:05:00.000Z");
  // nothing new: nothing sent
  apiCalls = [];
  assert.equal(await sync.updateMemories((list) => applyMemoryTool(list, "remember", "suka teh tarik")), null);
  assert.ok(!apiCalls.some((c) => c.o.method === "PUT"));
  sync.stop();
});
