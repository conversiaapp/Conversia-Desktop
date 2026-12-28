// Phrases the avatar handles on the PC without the AI (src/main/intents.js),
// and which pet a name means (src/main/pets.js). Run: npm test
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parse } = require("../src/main/intents");
const pets = require("../src/main/pets");

const call = (name, args) => [{ name, arguments: args }];

const CASES = [
  // volume and media
  ["kecilin suara", call("change_volume", { direction: "down", step: 10 })],
  ["volume 30", call("set_volume", { level: 30 })],
  ["mute", call("set_mute", { muted: true })],
  ["next lagu", call("media_control", { action: "next" })],
  ["putar lagu santai", call("play_youtube", { query: "lagu santai" })],
  ["putar video kucing", call("play_youtube", { query: "kucing" })],
  // apps, search
  ["buka notepad", call("open_app", { name: "notepad" })],
  ["cari foto burung", call("web_search", { query: "foto burung", site: "google" })],
  // power
  ["matikan pc", call("system_power", { action: "shutdown" })],
  ["restart laptop", call("system_power", { action: "restart" })],
  ["tidurin pc", call("system_power", { action: "sleep" })],
  ["batalkan shutdown", call("system_power", { action: "cancel_shutdown" })],
  // reminders
  ["ingetin 10 menit lagi minum air", call("set_timer", { seconds: 600, label: "minum air" })],
  ["timer 5 menit", call("set_timer", { seconds: 300 })],
  // pets: checked before power, so "tidurin kucingnya" never sleeps the PC
  ["keluarin kucing hitam", call("pet", { action: "show", name: "kucing hitam" })],
  ["tidurin kucingnya", call("pet", { action: "sleep" })],
  ["simpan semua pet", call("pet", { action: "hide" })],
  ["keluarin kodok", call("pet", { action: "show", name: "kodok" })],
  ["tambahin burung", call("pet", { action: "show", name: "burung" })],
  ["tidurin penguinnya", call("pet", { action: "sleep", name: "penguinnya" })],
  ["panggil usagi", call("pet", { action: "come", name: "usagi" })],
  // avatar
  ["ganti avatar ke mao", call("change_avatar", { name: "mao" })],
  // left to the AI
  ["jam berapa", null],
  ["apa kabar", null],
  ["kenapa langit biru", null],
];

for (const [phrase, want] of CASES) {
  test(`"${phrase}"`, () => assert.deepEqual(parse(phrase), want));
}

test("pet names map to the right pet", () => {
  const ids = Object.fromEntries(
    ["kucing hitam", "kucing putih", "anjing", "anjing mangkuk", "kodoknya", "burung", "penguinnya", "kelinci", "wanko", "koharu"].map((n) => [n, pets.byName(n)?.id]),
  );
  assert.deepEqual(ids, {
    "kucing hitam": "hijiki",
    "kucing putih": "tororo",
    anjing: "mochi",
    "anjing mangkuk": "wanko",
    kodoknya: "kero",
    burung: "piyo",
    penguinnya: "pengu",
    kelinci: "usagi",
    wanko: "wanko",
    koharu: "koharu",
  });
});

test("catalog: 10 pets, each with a model file and a preview", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  assert.equal(pets.CATALOG.length, 10);
  for (const p of pets.CATALOG) {
    assert.ok(fs.existsSync(path.join(__dirname, "..", p.file)), p.file);
    assert.ok(fs.existsSync(path.join(__dirname, "..", "assets", "pets", p.id, "preview.png")), `${p.id} preview`);
  }
});
