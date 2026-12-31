// 3D avatar driver (Ready Player Me or Conversia-Real "Eve" GLB + shared
// animation clips), three.js.
// Same interface as avatar-live2d.js.

import * as THREE from "../../../assets/vendor/three/three.module.js";
import { GLTFLoader } from "../../../assets/vendor/three/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "../../../assets/vendor/three/jsm/loaders/DRACOLoader.js";

let draco = null;
function dracoLoader() {
  if (!draco) {
    draco = new DRACOLoader();
    draco.setDecoderPath(new URL("../../../assets/vendor/three/draco/", import.meta.url).href);
  }
  return draco;
}

// Per-rig names: clips, head bone and face morph targets.
const RIGS = {
  rpm: {
    idle: ["Idle"],
    talk: ["Talking_0", "Talking_1", "Talking_2"],
    tap: ["Laughing"],
    head: ["Head"],
    mouth: { open: "viseme_aa", round: "viseme_O", jaw: "jawOpen" },
    smile: ["mouthSmileLeft", "mouthSmileRight"],
    blink: ["eyeBlinkLeft", "eyeBlinkRight"],
  },
  eve: {
    idle: ["rig_joyAction.001", "Idle 1"],
    talk: ["Talking 1", "rig_joy.003"],
    tap: ["Greeting_1", "Greeting_2"],
    // No cursor-follow: the face skin (DEF-spine.006) and the eyeballs (under
    // the "head" control bone) live in separate hierarchies, so rotating one
    // of them tears the face. The clips already move the head.
    head: [],
    mouth: { open: "AI", round: "O", jaw: "E" },
    smile: ["lip_smile.L", "lip_smile.R"],
    blink: ["blink_upper_down.L", "blink_upper_down.R", "blink_lower_up.L", "blink_lower_up.R"],
  },
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export async function create3D(canvas, def, state) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa7c7, 2.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(1.2, 2.4, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd7ff, 1.2);
  rim.position.set(-2, 2, -2);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(24, window.innerWidth / window.innerHeight, 0.05, 50);

  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader());
  const rig = RIGS[def.rig] || RIGS.rpm;
  const animUrls = def.animUrls || (def.animUrl ? [def.animUrl] : []);
  const [gltf, ...anims] = await Promise.all([loader.loadAsync(def.url), ...animUrls.map((u) => loader.loadAsync(u))]);
  const model = gltf.scene;
  scene.add(model);

  // Eve hair looks streaky grey with a shiny material: make it matte (same
  // fix as the landing page renders).
  model.traverse((o) => {
    if (o.isMesh && o.material && o.material.name === "hair") {
      o.material.roughness = 0.95;
      o.material.metalness = 0;
    }
  });
  const morphMeshes = [];
  model.traverse((o) => {
    o.frustumCulled = false;
    if (o.morphTargetDictionary && o.morphTargetInfluences) morphMeshes.push(o);
  });
  const setMorph = (name, value, speed = 0.35) => {
    for (const m of morphMeshes) {
      const i = m.morphTargetDictionary[name];
      if (i === undefined) continue;
      m.morphTargetInfluences[i] += (value - m.morphTargetInfluences[i]) * speed;
    }
  };

  // ---- animation
  const mixer = new THREE.AnimationMixer(model);
  const clips = anims.flatMap((a) => a.animations || []).concat(gltf.animations || []);
  const findClip = (n) => THREE.AnimationClip.findByName(clips, n);
  const have = (names) => names.filter((n) => findClip(n));
  const IDLE = have(rig.idle)[0] || clips[0]?.name || "";
  const TALK = have(rig.talk).length ? have(rig.talk) : [IDLE];
  const TAP = have(rig.tap);
  let current = null;
  let currentName = "";
  function play(name, fade = 0.45) {
    const clip = findClip(name);
    if (!clip || name === currentName) return;
    const action = mixer.clipAction(clip);
    action.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (current) current.fadeOut(fade);
    current = action;
    currentName = name;
  }
  play(IDLE, 0);

  // ---- framing: head to hips, with room above the head for the bubble
  const box = new THREE.Box3().setFromObject(model);
  const height = box.max.y - box.min.y;
  let head = null;
  for (const n of rig.head) {
    const o = model.getObjectByName(n);
    if (o && (o.isBone || !o.isMesh)) {
      head = o;
      break;
    }
  }
  const headPos = new THREE.Vector3();
  // Framing (web Avatar Studio > Look, synced): part of the body height shown, and the room above the head.
  const FRAMES = { auto: [0.7, 0.2], shoulders: [0.32, 0.14], chest: [0.45, 0.12], waist: [0.62, 0.1], threeQuarter: [0.88, 0.06], full: [1.12, 0.04] };
  function layout() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const [part, room] = FRAMES[state.framing] || FRAMES.auto;
    const visible = height * part; // world units shown vertically
    const top = box.max.y + visible * room; // space above the head
    const cy = top - visible / 2;
    const dist = visible / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, cy, dist);
    camera.lookAt(0, cy, 0);
    camera.updateProjectionMatrix();
  }
  layout();

  // ---- face life: blink, gentle smile, eyes/head toward the cursor
  let nextBlink = performance.now() + 2000;
  let blinkUntil = 0;
  const look = { x: 0, y: 0, tx: 0, ty: 0 };

  const clock = new THREE.Clock();
  let raf = 0;
  let wasSpeaking = false;
  let tapUntil = 0;

  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    const now = performance.now();

    // Body: talking clips while speaking, idle otherwise.
    if (state.speaking && !wasSpeaking) play(pick(TALK));
    if (!state.speaking && wasSpeaking && now > tapUntil) play(IDLE);
    wasSpeaking = state.speaking;
    if (tapUntil && now > tapUntil && !state.speaking) {
      tapUntil = 0;
      play(IDLE);
    }
    mixer.update(dt);

    // Lip sync from audio level.
    const m = state.mouth;
    setMorph(rig.mouth.open, m * 0.85, 0.5);
    setMorph(rig.mouth.round, m * 0.35 * (0.5 + 0.5 * Math.sin(now / 90)), 0.5);
    setMorph(rig.mouth.jaw, m * 0.25, 0.5);
    for (const s of rig.smile) setMorph(s, 0.28, 0.05);

    // Blink.
    if (now > nextBlink) {
      blinkUntil = now + 130;
      nextBlink = now + 2500 + Math.random() * 3500;
    }
    const blink = now < blinkUntil ? 1 : 0;
    for (const b of rig.blink) setMorph(b, blink, 0.6);

    // Head follows the cursor (added on top of the animation).
    look.x += (look.tx - look.x) * 0.08;
    look.y += (look.ty - look.y) * 0.08;
    const dy = look.x * 0.45;
    const dx = look.y * 0.25;
    if (head) {
      head.rotation.y += dy;
      head.rotation.x += dx;
    }
    renderer.render(scene, camera);
    // Undo, so clips without a head track do not accumulate the offset.
    if (head) {
      head.rotation.y -= dy;
      head.rotation.x -= dx;
    }
  }
  frame();

  // Screen-space rectangle of the body, for click-through hit testing.
  function bodyRect() {
    const pts = [
      new THREE.Vector3(box.min.x, box.max.y, 0),
      new THREE.Vector3(box.max.x, box.max.y, 0),
      new THREE.Vector3(box.min.x, box.min.y + height * 0.35, 0),
      new THREE.Vector3(box.max.x, box.min.y + height * 0.35, 0),
    ].map((p) => p.project(camera));
    const xs = pts.map((p) => ((p.x + 1) / 2) * window.innerWidth);
    const ys = pts.map((p) => ((1 - p.y) / 2) * window.innerHeight);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }

  return {
    /** Top of the head (hair included), in window pixels. */
    headTop() {
      const p = new THREE.Vector3(0, box.max.y, 0).project(camera);
      return ((1 - p.y) / 2) * window.innerHeight;
    },
    hit(x, y) {
      const r = bodyRect();
      const insetX = (r.x1 - r.x0) * 0.12;
      return x > r.x0 + insetX && x < r.x1 - insetX && y > r.y0 && y < window.innerHeight;
    },
    focus(x, y) {
      if (!head) return;
      head.getWorldPosition(headPos);
      const p = headPos.clone().project(camera);
      const hx = ((p.x + 1) / 2) * window.innerWidth;
      const hy = ((1 - p.y) / 2) * window.innerHeight;
      look.tx = THREE.MathUtils.clamp((x - hx) / 900, -0.6, 0.6);
      look.ty = THREE.MathUtils.clamp((y - hy) / 900, -0.4, 0.4);
    },
    talk() {
      if (!state.speaking) play(pick(TALK));
    },
    tap() {
      if (!TAP.length) return;
      const name = pick(TAP);
      const clip = findClip(name);
      play(name, 0.3);
      tapUntil = performance.now() + Math.min(clip.duration, 3) * 1000;
    },
    greet() {
      this.tap();
    },
    resize: layout,
    snapshot() {
      return canvas.toDataURL("image/png");
    },
    destroy() {
      cancelAnimationFrame(raf);
      mixer.stopAllAction();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
