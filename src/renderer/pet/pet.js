// A desktop pet. The main process says what it is doing ({ mode, facing })
// and moves the window; this page draws the Live2D model, makes it hop while
// it walks, flips it to face where it goes, plays a motion for each reaction,
// and reports grabs, drops, pats (a click, or rubbing it with the mouse) and
// right-clicks. Clicks pass through everywhere the pet is not drawn.

const api = window.conversiaPet;
const PIXI = window.PIXI;
const params = new URLSearchParams(location.search);
const petId = params.get("pet") || "";
const file = params.get("file") || "";

// Which way each model looks when not flipped (1 = right, -1 = left).
const FACES = { tororo: -1, hijiki: -1, wanko: -1, koharu: -1, haruto: -1 };
const SIZE = { wanko: 0.8 }; // how much of the window the pet fills, next to the others
const HOPPER = petId === "wanko"; // a dog in a bowl: it hops instead of walking

// Motion groups to try for each reaction, first that exists wins.
const REACT = {
  happy: ["Tap", "FlickUp"],
  groom: ["Tap", "Flick"],
  dizzy: ["Shake", "FlickDown", "Flick"],
  alert: ["FlickUp", "Tap"],
  grab: ["FlickDown", "Flick", "Shake"],
  pounce: ["Tap", "FlickUp"],
  dance: ["FlickUp", "Tap", "Flick3", "FlickLeft", "FlickRight"],
  wake: ["FlickUp", "Tap"],
};

const state = { mode: "fall", facing: 1, since: performance.now() };
let model = null;
let rig = null;
let box = null; // drawn area of the model in its own units: { x, y, w, h }
let fit = 1;
let groups = {};
let eyeIds = [];
let shownFacing = 1;

const app = new PIXI.Application({
  view: document.getElementById("stage"),
  backgroundAlpha: 0,
  resizeTo: window,
  antialias: true,
  autoDensity: true,
  resolution: window.devicePixelRatio || 1,
  preserveDrawingBuffer: true, // read pixels for the click-through hit test
});

function play(reaction) {
  if (!model) return;
  for (const g of REACT[reaction] || []) {
    const n = groups[g];
    if (!n) continue;
    try {
      model.motion(g, Math.floor(Math.random() * n), 3);
    } catch {
      /* motion busy */
    }
    return;
  }
}

// ------------------------------------------------------------------ layout --
/** Where the model is actually drawn (its canvas has empty margins). */
function measure() {
  // Read the canvas itself: extract() renders to a texture, which garbles
  // models that use clipping masks (Wanko's bowl).
  app.render();
  const g = app.renderer.gl;
  const cols = g.drawingBufferWidth;
  const rows = g.drawingBufferHeight;
  const px = new Uint8Array(cols * rows * 4);
  g.readPixels(0, 0, cols, rows, g.RGBA, g.UNSIGNED_BYTE, px); // bottom row first
  const res = cols / window.innerWidth;
  let x0 = cols, y0 = rows, x1 = -1, y1 = -1;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (px[(y * cols + x) * 4 + 3] > 40) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const k = 1 / res; // pixels -> CSS px
  return { x: x0 * k, y: (rows - 1 - y1) * k, w: (x1 - x0 + 1) * k, h: (y1 - y0 + 1) * k };
}

function layout() {
  if (!model || !box) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  fit = Math.min((h * 0.86) / box.h, (w * 0.9) / box.w) * (SIZE[petId] || 1);
  model.scale.set(fit);
  model.x = -(box.x + box.w / 2) * fit;
  model.y = -(box.y + box.h) * fit;
  rig.x = w / 2;
  rig.y = h - 2;
  const z = document.getElementById("zzz");
  z.style.top = `${Math.max(0, headY() - 6)}px`;
  z.style.left = `${w / 2 + box.w * fit * 0.22}px`;
  z.style.right = "auto";
}

async function load() {
  if (!/^assets\/pets\/[a-z0-9_]+\/[a-z0-9_]+\.model3\.json$/i.test(file)) throw new Error("bad pet file");
  model = await PIXI.live2d.Live2DModel.from(`../../../${file}`, { autoInteract: false });
  rig = new PIXI.Container();
  rig.addChild(model);
  app.stage.addChild(rig);

  const json = model.internalModel.settings?.json || {};
  groups = Object.fromEntries(Object.entries(json.FileReferences?.Motions || {}).map(([k, v]) => [k, v.length]));
  const blink = (json.Groups || []).find((g) => g.Name === "EyeBlink");
  eyeIds = blink?.Ids?.length ? blink.Ids : ["ParamEyeLOpen", "ParamEyeROpen"];
  model.internalModel.on("beforeModelUpdate", () => {
    if (state.mode !== "sleep") return;
    const core = model.internalModel.coreModel;
    for (const id of eyeIds) {
      try {
        core.setParameterValueById(id, 0);
      } catch {
        /* missing on this model */
      }
    }
  });

  // Measure once at scale 1, origin at the top-left, then fit and stand it on the floor.
  model.scale.set(1);
  const natural = Math.min(window.innerHeight / model.height, window.innerWidth / model.width);
  model.scale.set(natural);
  model.position.set(0, 0);
  // The first frames can be empty or not final (textures, the first motion pose): retry.
  let seen = null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => requestAnimationFrame(r));
    const m = measure();
    if (m && m.w < window.innerWidth * 0.97 && m.h < window.innerHeight * 0.97 && i >= 3) {
      seen = m;
      break;
    }
  }
  box = seen
    ? { x: seen.x / natural, y: seen.y / natural, w: seen.w / natural, h: seen.h / natural }
    : { x: 0, y: 0, w: model.width / natural, h: model.height / natural };
  layout();
  app.ticker.add(animate);
  api.ready();
}

// --------------------------------------------------------------- animation --
function animate() {
  if (!rig) return;
  const t = performance.now() / 1000;
  const m = state.mode;
  const face = state.facing * (FACES[petId] || 1) * -1; // flip when going the other way
  // Turning: squeeze through zero instead of snapping.
  shownFacing += (face - shownFacing) * 0.25;
  let bob = 0;
  let tilt = 0;
  let sy = 1;

  if (m === "walk" || m === "visit") {
    const f = HOPPER ? 6 : 9;
    bob = Math.abs(Math.sin(t * f)) * (HOPPER ? 12 : 5);
    tilt = Math.sin(t * f) * 0.04;
    if (HOPPER) sy = 1 - Math.max(0, Math.cos(t * f * 2)) * 0.05;
  } else if (m === "run" || m === "chase" || m === "play" || m === "flee") {
    const f = HOPPER ? 9 : 15;
    bob = Math.abs(Math.sin(t * f)) * (HOPPER ? 14 : 8);
    tilt = state.facing * 0.08 + Math.sin(t * f) * 0.05;
  } else if (m === "dance") {
    bob = Math.abs(Math.sin(t * 6.5)) * 9;
    tilt = Math.sin(t * 3.25) * 0.14;
    sy = 1 - Math.max(0, -Math.sin(t * 6.5)) * 0.04;
  } else if (m === "held") {
    tilt = Math.sin(t * 11) * 0.16;
    sy = 1.05;
  } else if (m === "fall") {
    tilt = state.facing * 0.12;
    sy = 1.04;
  } else if (m === "dizzy") {
    tilt = Math.sin(t * 8) * 0.18;
  } else if (m === "happy") {
    bob = Math.abs(Math.sin(t * 12)) * 5;
  } else if (m === "sleep" || m === "sit") {
    sy = 1 + Math.sin(t * 1.7) * 0.018;
  }
  rig.scale.set(shownFacing, sy);
  rig.rotation += (tilt - rig.rotation) * 0.3;
  rig.y = window.innerHeight - 2 - bob;

  if (m === "dance" && t - (animate.note || 0) > 1.1) {
    animate.note = t;
    spawn("note", "♪", 1);
    if (Math.random() < 0.35) play("dance");
  }
}

// --------------------------------------------------------------------- fx ---
const fxRoot = document.getElementById("fx");
function headY() {
  return box ? Math.max(6, window.innerHeight - 2 - box.h * fit) : 20;
}

function spawn(cls, text, count) {
  for (let i = 0; i < count; i++) {
    const s = document.createElement("span");
    s.className = cls;
    s.textContent = text;
    s.style.left = `${window.innerWidth / 2 - 8 + (Math.random() - 0.5) * 40}px`;
    s.style.top = `${headY() + 4}px`;
    s.style.setProperty("--dx", `${(Math.random() - 0.5) * 30}px`);
    s.style.animationDelay = `${i * 0.15}s`;
    fxRoot.appendChild(s);
    setTimeout(() => s.remove(), 1600 + i * 150);
  }
}

api.onFx((name) => {
  if (name === "heart") {
    spawn("heart", "♥", 3);
    play("happy");
  } else if (name === "alert") {
    spawn("mark", "!", 1);
    play("alert");
  } else if (name === "pounce") {
    spawn("mark", "!", 1);
    play("pounce");
  } else if (name === "dizzy") {
    spawn("star", "★", 3);
    play("dizzy");
  } else if (name === "grab") play("grab");
  else if (name === "wake") play("wake");
  else if (name === "bump") spawn("star", "✦", 1);
});

api.onState((s) => {
  const before = state.mode;
  state.mode = s.mode;
  state.facing = s.facing || 1;
  state.since = performance.now();
  document.body.classList.toggle("sleep", s.mode === "sleep");
  if (s.mode === "groom" && before !== "groom") play("groom");
});

api.onResized(() => setTimeout(layout, 50));
window.addEventListener("resize", () => layout());

// ------------------------------------------------------------------ mouse ---
const gl = app.renderer.gl;
const buf = new Uint8Array(4);
function hitAt(x, y) {
  if (!model) return false;
  const r = app.renderer.resolution;
  const H = app.renderer.height;
  for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) {
    gl.readPixels(Math.round((x + dx) * r), Math.round(H - (y + dy) * r), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    if (buf[3] > 30) return true;
  }
  return false;
}

let over = false;
let grabbing = false;
const rub = { lastX: 0, dir: 0, turns: [], cooldown: 0 };
function setOver(on) {
  if (on === over) return;
  over = on;
  document.body.classList.toggle("hover", on);
  if (!grabbing) api.ignoreMouse(!on);
}

window.addEventListener("mousemove", (e) => {
  if (grabbing) return;
  setOver(hitAt(e.clientX, e.clientY));
  if (!over || e.buttons) return;
  // Rubbing: the mouse goes back and forth over the pet a few times.
  const dir = Math.sign(e.clientX - rub.lastX);
  rub.lastX = e.clientX;
  if (!dir || dir === rub.dir) return;
  rub.dir = dir;
  const now = performance.now();
  rub.turns = rub.turns.filter((t) => now - t < 1500);
  rub.turns.push(now);
  if (rub.turns.length >= 5 && now > rub.cooldown) {
    rub.turns = [];
    rub.cooldown = now + 2500;
    api.pat();
  }
});
window.addEventListener("mouseleave", () => setOver(false));

const canvas = app.view;
canvas.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !hitAt(e.clientX, e.clientY)) return;
  grabbing = true;
  canvas.setPointerCapture(e.pointerId);
  document.body.classList.add("grab");
  api.grab();
});
const release = () => {
  if (!grabbing) return;
  grabbing = false;
  document.body.classList.remove("grab");
  api.drop();
};
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
canvas.addEventListener("lostpointercapture", release);
window.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (hitAt(e.clientX, e.clientY)) api.menu();
});

load().catch((err) => {
  console.error("pet failed to load:", err?.message || err);
});

// For the dev self-test.
window.__pet = { state, get box() { return box; }, get fit() { return fit; }, groups: () => groups };
