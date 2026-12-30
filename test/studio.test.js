// What the user taught the character in the web Avatar Studio, on the desktop
// (KNOWN-ISSUES F1): prompt notes, skills, routines and how they sync.
// Fake settings/auth/api; nothing here reads or writes real files or the network.
const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");
const path = require("path");

let store = {};
let apiCalls = [];
let apiReply = () => ({});
const fakes = {
  "./settings": { get: () => store, set: (p) => (store = { ...store, ...p }) },
  "./auth": { getState: () => ({ loggedIn: true }), events: { on() {} } },
  "./api": { call: async (p, o = {}) => (apiCalls.push({ p, o }), apiReply(p, o)) },
};
const realLoad = Module._load;
Module._load = function (req, parent, ...rest) {
  if (req in fakes && parent?.filename?.endsWith(`${path.sep}main${path.sep}sync.js`)) return fakes[req];
  return realLoad.call(this, req, parent, ...rest);
};

const studio = require("../src/main/studio");
const prompt = require("../src/main/brain/prompt");
const sync = require("../src/main/sync");

const base = { folders: [], capabilities: {}, talkMode: "chat", practiceLanguage: "en", chattiness: "normal", language: "id" };

test("bad Avatar Studio data is cleaned like the backend does", () => {
  const s = studio.clean({
    aboutMe: "x".repeat(900),
    memories: ["suka kopi", "", 5, "a\nb"],
    routines: [{ id: "r1", time: "07:00", days: [1, 9], kind: "nope", text: "minum air" }, { id: "BAD!", time: "07:00" }, { id: "r2", time: "25:00" }],
    skills: [],
  });
  assert.equal(s.aboutMe.length, 600);
  assert.deepEqual(s.memories, ["suka kopi", "a b"]);
  assert.deepEqual(s.routines, [{ id: "r1", time: "07:00", days: [1], kind: "remind", text: "minum air", enabled: true }]);
  assert.deepEqual(s.skills, {});
});

test("the brain knows what the user taught it, with the web's wording", () => {
  const s = { ...base, chattiness: "quiet", aboutMe: "Aku mahasiswa", memories: ["suka kopi"], knowledge: "Ujian 5 Jan", avoidTopics: "politik" };
  const n = prompt.notes(s);
  assert.match(n, /very short answers/);
  assert.match(n, /About the user \(they told you this\): Aku mahasiswa/);
  assert.match(n, /Things you remember about the user:\n- suka kopi/);
  assert.match(n, /Your knowledge notes .*\nUjian 5 Jan/);
  assert.match(n, /steer away: politik/);
  assert.doesNotMatch(prompt.notes(base), /About the user/);
});

test("Edufun switched off in the Avatar Studio", () => {
  assert.equal(studio.skillOff({ skills: {} }, "edufun"), false);
  assert.equal(studio.skillOff({ skills: { edufun: { enabled: false } } }, "edufun"), true);
  assert.match(studio.notes({ ...base, skills: { edufun: { enabled: false } } }), /switched off the Edufun skill/);
});

const R = (o) => ({ id: "r1", time: "07:00", days: [], kind: "remind", text: "Minum air", enabled: true, ...o });
const at = (h, m, day = new Date(2026, 11, 30)) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);

test("a routine is due once a day, up to 2 minutes late, on its days", () => {
  assert.equal(studio.due([R()], at(7, 0), {})?.id, "r1");
  assert.equal(studio.due([R()], at(7, 2), {})?.id, "r1");
  assert.equal(studio.due([R()], at(7, 3), {}), null);
  assert.equal(studio.due([R()], at(6, 59), {}), null);
  assert.equal(studio.due([R()], at(7, 1), { r1: "2026-12-30" }), null, "already fired today");
  assert.equal(studio.due([R({ enabled: false })], at(7, 0), {}), null);
  // 30 Dec 2026 is a Wednesday (3)
  assert.equal(studio.due([R({ days: [1] })], at(7, 0), {}), null);
  assert.equal(studio.due([R({ days: [3] })], at(7, 0), {})?.id, "r1");
});

function runner(routine, line = "Gimana harimu?") {
  let s = { ...base, userNickname: "", routines: [routine], routinesFired: {} };
  const said = [];
  const cues = [];
  const r = studio.createRoutines({
    settings: { get: () => s, set: (p) => (s = { ...s, ...p }) },
    say: (t) => said.push(t),
    speakFirst: async (c) => (cues.push(c), line),
    userName: () => "Dina",
    now: () => at(7, 1),
  });
  return { r, said, cues, get s() { return s; } };
}

test("routines: remind, greet, and AI check-in, each only once", async () => {
  const a = runner(R());
  await a.r.tick();
  await a.r.tick();
  assert.deepEqual(a.said, ["Minum air"]);
  assert.equal(a.s.routinesFired.r1, "2026-12-30");

  const g = runner(R({ kind: "greet", text: "Semangat!" }));
  await g.r.tick();
  assert.deepEqual(g.said, ["Selamat pagi, Dina! Semangat!"]);

  const c = runner(R({ kind: "checkin", text: "habis rapat" }));
  await c.r.tick();
  assert.deepEqual(c.said, ["Gimana harimu?"]);
  assert.match(c.cues[0], /check-in.*Context: habis rapat/);

  const l = runner(R({ kind: "lesson", text: "pecahan" }));
  await l.r.tick();
  assert.match(l.cues[0], /short lesson about pecahan.*edufun_course/);

  const off = runner(R({ kind: "motivate", text: "tetap semangat" }), null);
  await off.r.tick();
  assert.deepEqual(off.said, ["tetap semangat"], "no AI: say the routine's own text");
});

test("Avatar Studio data comes from the account and is never sent back", async () => {
  store = {
    sharedKeysVersion: 2,
    sharedUpdatedAt: "2030-01-01T00:00:00Z",
    sharedDirty: false,
    memories: [],
    voiceName: "nova",
  };
  apiCalls = [];
  const remote = { memories: ["suka kopi"], aboutMe: "mahasiswa", voiceName: "nova" };
  apiReply = (p, o) => (o.method === "GET" ? { settings: remote, updated_at: "2026-12-01T00:00:00Z" } : { updated_at: "2026-12-30T00:00:00Z" });
  const applied = [];
  const realInterval = global.setInterval;
  global.setInterval = () => 0;
  try {
    sync.start(async (changed) => (applied.push(changed), (store = { ...store, ...changed })));
  } finally {
    global.setInterval = realInterval;
  }
  await sync.pull();
  assert.deepEqual(applied, [{ memories: ["suka kopi"], aboutMe: "mahasiswa" }]);
  assert.equal(store.sharedKeysVersion, 5);

  // Equal lists are not applied again on the next pull.
  store.sharedUpdatedAt = "2026-11-01T00:00:00Z";
  await sync.pull();
  assert.equal(applied.length, 1);

  // A push after being offline sends the PC's own settings, not its copy of the studio data.
  await sync.push();
  const put = apiCalls.filter((c) => c.o.method === "PUT").pop();
  assert.ok(put, "pushed");
  assert.ok(!("memories" in put.o.json.settings) && !("aboutMe" in put.o.json.settings));
  assert.equal(put.o.json.settings.voiceName, "nova");
});

test("a routine already said on the web today is not said again; otherwise the day is shared", async () => {
  const make = (remote) => {
    let s = { ...base, routines: [R({ text: "Minum air" })], routinesFired: {} };
    const said = [];
    const published = [];
    const r = studio.createRoutines({
      settings: { get: () => s, set: (p) => (s = { ...s, ...p }) },
      say: (t) => said.push(t),
      speakFirst: async () => null,
      now: () => at(7, 0),
      remoteFired: async () => remote,
      publish: (f) => published.push(f),
    });
    return { r, said, published };
  };
  const web = make({ r1: "2026-12-30" });
  await web.r.tick();
  assert.deepEqual(web.said, []);
  assert.deepEqual(web.published, []);
  const fresh = make({ old: "2026-12-29" });
  await fresh.r.tick();
  assert.deepEqual(fresh.said, ["Minum air"]);
  assert.deepEqual(fresh.published, [{ old: "2026-12-29", r1: "2026-12-30" }]);
});
