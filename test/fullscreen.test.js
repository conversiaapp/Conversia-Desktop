const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const fullscreen = require("../src/main/fullscreen");

test("parseLine reads only the watcher's own lines", () => {
  assert.equal(fullscreen.parseLine("busy=1"), true);
  assert.equal(fullscreen.parseLine(" busy=0\r"), false);
  assert.equal(fullscreen.parseLine("busy=2"), null);
  assert.equal(fullscreen.parseLine("hello"), null);
});

test("watch reports changes from the PowerShell stream, split across chunks", () => {
  const out = new EventEmitter();
  const child = Object.assign(new EventEmitter(), { stdout: out, kill() {} });
  const seen = [];
  const stop = fullscreen.watch((b) => seen.push(b), { platform: "win32", spawnImpl: () => child });
  out.emit("data", Buffer.from("busy=0\nbu"));
  out.emit("data", Buffer.from("sy=1\n"));
  stop();
  assert.deepEqual(seen, [false, true]);
});

test("watch does nothing off Windows", () => {
  let spawned = false;
  fullscreen.watch(() => {}, { platform: "darwin", spawnImpl: () => { spawned = true; } });
  assert.equal(spawned, false);
});
