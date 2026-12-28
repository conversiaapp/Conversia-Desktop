// Copies the browser bundles the companion needs into assets/vendor,
// so the packaged app ships no node_modules at all.
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const nm = (p) => path.join(root, "node_modules", p);
const out = (p) => path.join(root, "assets", "vendor", p);

function copy(from, to, rewrite) {
  fs.mkdirSync(path.dirname(out(to)), { recursive: true });
  let data = fs.readFileSync(nm(from), "utf8");
  if (rewrite) data = rewrite(data);
  fs.writeFileSync(out(to), data);
  console.log("vendor:", to);
}

// Live2D (classic scripts)
copy("pixi.js/dist/browser/pixi.min.js", "pixi.min.js");
copy("pixi-live2d-display/dist/cubism4.min.js", "cubism4.min.js");
// Lottie player (canvas only) for the animated emoji pets.
copy("lottie-web/build/player/lottie_canvas.min.js", "lottie_canvas.min.js");

// three.js (ES modules). The loaders import the bare specifier 'three';
// without a bundler we point it at our copy instead.
const bare = (rel) => (src) => src.replace(/from\s+['"]three['"]/g, `from '${rel}'`);
copy("three/build/three.module.js", "three/three.module.js");
copy("three/build/three.core.js", "three/three.core.js");
copy("three/examples/jsm/loaders/GLTFLoader.js", "three/jsm/loaders/GLTFLoader.js", bare("../../three.module.js"));
copy("three/examples/jsm/utils/BufferGeometryUtils.js", "three/jsm/utils/BufferGeometryUtils.js", bare("../../three.module.js"));
copy("three/examples/jsm/utils/SkeletonUtils.js", "three/jsm/utils/SkeletonUtils.js", bare("../../three.module.js"));
copy("three/examples/jsm/loaders/DRACOLoader.js", "three/jsm/loaders/DRACOLoader.js", bare("../../three.module.js"));
// Draco decoder (the shared 3D animation file is Draco-compressed).
for (const f of ["draco_wasm_wrapper.js", "draco_decoder.wasm", "draco_decoder.js"]) {
  fs.mkdirSync(out("three/draco"), { recursive: true });
  fs.copyFileSync(nm(`three/examples/jsm/libs/draco/gltf/${f}`), out(`three/draco/${f}`));
  console.log("vendor:", `three/draco/${f}`);
}
