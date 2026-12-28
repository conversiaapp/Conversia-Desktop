// Live2D (Cubism 4) avatar driver. Uses the global PIXI + PIXI.live2d bundles.
//
// Driver interface (shared with avatar-3d.js):
//   hit(x, y) -> bool, focus(x, y), talk(), tap(), resize(), destroy()
// The driver reads state.mouth (0..1) every frame for lip sync.

export async function createLive2D(canvas, def, state) {
  const PIXI = window.PIXI;
  const app = new PIXI.Application({
    view: canvas,
    backgroundAlpha: 0,
    resizeTo: window,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  });
  const model = await PIXI.live2d.Live2DModel.from(def.url, { autoInteract: false });
  app.stage.addChild(model);

  // Lip-sync parameter: from the model's LipSync group, else the Cubism default.
  const settingsJson = model.internalModel.settings?.json || {};
  const lipGroup = (settingsJson.Groups || []).find((g) => g.Name === "LipSync");
  // Only the "open" parameters follow loudness; MouthForm (smile/frown) stays
  // with the motions, otherwise the mouth shape flickers with every syllable.
  const lipIds = (lipGroup?.Ids?.length ? lipGroup.Ids : ["ParamMouthOpenY"]).filter((id) => !/Form$/i.test(id));
  if (!lipIds.length) lipIds.push("ParamMouthOpenY");
  let shown = 0; // smoothed mouth: opens fast, closes softly

  // Motion groups: idle plays by itself; everything else is for talking/taps.
  const groups = Object.entries(settingsJson.FileReferences?.Motions || {}).map(([name, list]) => ({ name, count: list.length }));
  const actionGroups = groups.filter((g) => !/^idle$/i.test(g.name) && g.count > 0);

  model.internalModel.on("beforeModelUpdate", () => {
    const core = model.internalModel.coreModel;
    const target = Math.min(1, state.mouth * 1.1);
    shown += (target - shown) * (target > shown ? 0.55 : 0.22);
    if (!state.speaking && shown < 0.02) return; // idle: leave the mouth to the motions
    for (const id of lipIds) {
      try {
        core.setParameterValueById(id, shown);
      } catch {
        /* parameter missing on this model */
      }
    }
  });

  function layout() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    model.scale.set(1);
    const natW = model.width;
    const natH = model.height;
    const zoom = def.zoom || 1.15;
    const scale = Math.min((h * zoom) / natH, (w * 2.8) / natW);
    model.scale.set(scale);
    model.anchor.set(0.5, 0);
    model.x = w / 2;
    model.y = h * (def.top ?? 0.2);
  }
  layout();

  function playRandom(preferIndex) {
    if (!actionGroups.length) return;
    const g = actionGroups[Math.floor(Math.random() * actionGroups.length)];
    const idx = preferIndex != null && preferIndex < g.count ? preferIndex : Math.floor(Math.random() * g.count);
    try {
      model.motion(g.name, idx);
    } catch {
      /* motion busy */
    }
  }

  return {
    hit(x, y) {
      const b = model.getBounds();
      const insetX = b.width * 0.28;
      const top = Math.max(b.y + b.height * 0.04, 0);
      return x > b.x + insetX && x < b.x + b.width - insetX && y > top && y < window.innerHeight;
    },
    focus(x, y) {
      model.focus(x, y);
    },
    talk() {
      playRandom();
    },
    tap() {
      playRandom(3);
    },
    greet() {
      playRandom(4);
    },
    resize: layout,
    snapshot(resolution = 3) {
      const rt = PIXI.RenderTexture.create({ width: window.innerWidth, height: window.innerHeight, resolution });
      app.renderer.render(app.stage, { renderTexture: rt });
      return app.renderer.extract.base64(rt, "image/png");
    },
    destroy() {
      app.destroy(false, { children: true });
    },
  };
}
