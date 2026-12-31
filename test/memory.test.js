// The character's own memory on the desktop (brain/memory.js), and its switch.
const test = require("node:test");
const assert = require("node:assert");
const { applyMemoryTool, looksSecret, MAX_MEMORIES } = require("../src/main/brain/memory");
const { toolsFor } = require("../src/main/brain/tools");
const studio = require("../src/main/studio");

test("remember adds a fact once; a longer version replaces the short one", () => {
  assert.deepEqual(applyMemoryTool([], "remember", "Suka kopi susu"), ["Suka kopi susu"]);
  assert.equal(applyMemoryTool(["Suka kopi susu"], "remember", "suka kopi susu!"), null);
  assert.deepEqual(applyMemoryTool(["Suka kopi"], "remember", "Suka kopi susu dingin"), ["Suka kopi susu dingin"]);
});

test("never keeps secrets, and nothing while memory is off", () => {
  assert.ok(looksSecret("PIN ATM aku 1234"));
  assert.ok(looksSecret("Nomor kartu 4111 1111 1111 1111"));
  assert.equal(applyMemoryTool([], "remember", "password wifi: kucing123"), null);
  assert.equal(applyMemoryTool([], "remember", "Punya kucing bernama Momo", false), null);
});

test("forget removes what matches; a full list drops the oldest", () => {
  assert.deepEqual(applyMemoryTool(["Punya kucing bernama Momo", "Kerja di Bandung"], "forget", "kucing Momo"), ["Kerja di Bandung"]);
  assert.equal(applyMemoryTool(["Kerja di Bandung"], "forget", "suka pedas"), null);
  const full = Array.from({ length: MAX_MEMORIES }, (_, i) => `Fakta nomor ${i} tentang hal ${i * 7}`);
  const next = applyMemoryTool(full, "remember", "Ulang tahun tanggal 5 Mei");
  assert.equal(next.length, MAX_MEMORIES);
  assert.equal(next[0], full[1]);
});

test("the brain gets remember/forget unless the user switched memory off", () => {
  const base = { folders: [], capabilities: {} };
  const names = (s) => toolsFor(s).map((t) => t.function.name);
  assert.ok(names(base).includes("remember") && names(base).includes("forget"));
  assert.ok(!names({ ...base, autoMemory: false }).includes("remember"));
  assert.match(studio.notes({ autoMemory: false }), /Memory saving is off/);
});
