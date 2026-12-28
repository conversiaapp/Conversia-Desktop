// Effects around the avatar:
//   - Music: while the PC plays audio (not the avatar's own voice), the
//     avatar sways and bobs with the beat, music notes float up, and a small
//     equalizer shows under it. Audio comes from the system loopback and is
//     only measured here (loudness per band), never recorded or sent.
//   - HUD: a volume bar after "kecilin suara", a "now playing" chip after
//     "putar lagu ...", a play/pause/next chip after media keys.
// Both can be switched off in Pengaturan -> Avatar.

export function createEffects(state, els) {
  // ----------------------------------------------------------------- HUD --
  let hudTimer = 0;
  function showHud(html, ms = 2200) {
    els.hud.innerHTML = html;
    els.hud.hidden = false;
    els.hud.classList.remove("out");
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => {
      els.hud.classList.add("out");
      hudTimer = setTimeout(() => (els.hud.hidden = true), 260);
    }, ms);
  }
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const SPEAKER =
    '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 9h3l5-4v14l-5-4H4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1Z" fill="currentColor"/>';
  const WAVES = '<path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';
  const MUTED = '<path d="m16 9 5 6m0-6-5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  function hud(h) {
    if (!state.actionHud) return;
    if (h.kind === "volume") {
      if (h.muted === true) return showHud(`<div class="hud-vol muted">${SPEAKER}${MUTED}<b>Mute</b></div>`);
      const level = Math.max(0, Math.min(100, Number(h.level ?? 0)));
      const from = Math.max(0, Math.min(100, Number(h.previous ?? level)));
      showHud(
        `<div class="hud-vol">${SPEAKER}${level ? WAVES : MUTED}<span class="hud-track"><i style="width:${from}%"></i></span><b>${level}</b></div>`,
      );
      // animate from the old level to the new one
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const bar = els.hud.querySelector(".hud-track i");
        if (bar) bar.style.width = `${level}%`;
      }));
      return;
    }
    if (h.kind === "media") {
      showHud(
        `<div class="hud-media"><span class="hud-eq"><i></i><i></i><i></i><i></i></span><span><small>Memutar di ${esc(h.source)}</small><b>${esc(h.title)}</b></span></div>`,
        4200,
      );
      return;
    }
    if (h.kind === "media-key") {
      const label = { play_pause: "Putar / jeda", next: "Lagu berikutnya", previous: "Lagu sebelumnya", stop: "Berhenti" }[h.action];
      const icon = {
        play_pause: '<path d="M7 5v14l11-7L7 5Z" fill="currentColor"/>',
        next: '<path d="M6 5v14l9-7-9-7Zm10 0h2v14h-2V5Z" fill="currentColor"/>',
        previous: '<path d="M18 5v14l-9-7 9-7ZM6 5h2v14H6V5Z" fill="currentColor"/>',
        stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
      }[h.action];
      if (label) showHud(`<div class="hud-key"><svg viewBox="0 0 24 24" width="16" height="16">${icon}</svg><b>${label}</b></div>`, 1600);
    }
  }

  // --------------------------------------------------------------- music --
  let stream = null;
  let ctx = null;
  let analyser = null;
  let raf = 0;
  let starting = false;
  const bins = new Uint8Array(256);
  const music = { active: false, energy: 0, since: 0, quietSince: 0, avgBass: 0, lastBeat: 0, lastNote: 0, lastVoice: 0 };

  async function startMusic() {
    if (stream || starting) return;
    starting = true;
    try {
      // Electron's desktop source: on Windows "audio" is the system loopback.
      // A video track has to be requested with it; it is stopped right away.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { mandatory: { chromeMediaSource: "desktop" } },
        video: { mandatory: { chromeMediaSource: "desktop", maxWidth: 2, maxHeight: 2, maxFrameRate: 1 } },
      });
      for (const t of stream.getVideoTracks()) t.stop(); // only the audio is used
      if (!stream.getAudioTracks().length) throw new Error("no loopback audio");
      ctx = new AudioContext();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.6;
      ctx.createMediaStreamSource(stream).connect(analyser); // not connected to the speakers
      raf = requestAnimationFrame(tick);
    } catch (e) {
      console.warn("music reaction unavailable:", e?.message || e);
      stopMusic();
    } finally {
      starting = false;
    }
  }

  function stopMusic() {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => {});
    stream = ctx = analyser = null;
    setActive(false);
  }

  function setActive(on) {
    if (music.active === on) return;
    music.active = on;
    window.conversia?.musicState?.(on); // pets dance along
    document.body.classList.toggle("music", on);
    els.eq.hidden = !on;
    if (!on) els.stage.style.transform = "";
  }

  const band = (from, to) => {
    let s = 0;
    for (let i = from; i < to; i++) s += bins[i];
    return s / ((to - from) * 255);
  };

  function tick(now) {
    raf = requestAnimationFrame(tick);
    analyser.getByteFrequencyData(bins);
    const bass = band(1, 6); // ~40-250 Hz
    const mid = band(6, 40);
    const high = band(40, 120);
    const loud = bass * 0.5 + mid * 0.35 + high * 0.15;

    // The avatar's own voice and the mic also reach the loopback: ignore them.
    const ownVoice = state.speaking || state.listening;
    if (ownVoice) music.lastVoice = now;
    const recentVoice = now - music.lastVoice < 700;

    if (loud > 0.12 && !recentVoice) {
      music.quietSince = 0;
      if (!music.since) music.since = now;
      if (!music.active && now - music.since > 1200) setActive(true);
    } else {
      music.since = 0;
      if (!music.quietSince) music.quietSince = now;
      if (music.active && (now - music.quietSince > 1800 || recentVoice)) setActive(false);
    }
    if (!music.active) return;

    // Beat: bass jumps above its running average.
    music.avgBass = music.avgBass * 0.94 + bass * 0.06;
    const beat = bass > music.avgBass * 1.28 && bass > 0.2 && now - music.lastBeat > 260;
    if (beat) music.lastBeat = now;
    music.energy += (loud - music.energy) * 0.15;

    // Sway gently, bob on each beat.
    const sinceBeat = (now - music.lastBeat) / 1000;
    const bob = Math.max(0, 1 - sinceBeat * 4) * (6 + music.energy * 10);
    const sway = Math.sin(now / 520) * (1.2 + music.energy * 3.2);
    els.stage.style.transform = `translateY(${bob.toFixed(1)}px) rotate(${sway.toFixed(2)}deg)`;

    // Equalizer bars.
    const bars = els.eq.children;
    const levels = [bass, band(4, 12), mid, band(30, 70), high];
    for (let i = 0; i < bars.length; i++) bars[i].style.transform = `scaleY(${(0.15 + Math.min(1, levels[i] * 1.6) * 0.85).toFixed(2)})`;

    if (beat && now - music.lastNote > 650) {
      music.lastNote = now;
      floatNote();
    }
  }

  const NOTES = ["♪", "♫", "♬", "♩"];
  function floatNote() {
    const n = document.createElement("span");
    n.className = "note";
    n.textContent = NOTES[Math.floor(Math.random() * NOTES.length)];
    const side = Math.random() < 0.5 ? -1 : 1;
    n.style.left = `${50 + side * (18 + Math.random() * 16)}%`;
    n.style.setProperty("--drift", `${side * (10 + Math.random() * 24)}px`);
    n.style.setProperty("--hue", `${Math.random() < 0.5 ? 222 : 330}`);
    els.notes.appendChild(n);
    setTimeout(() => n.remove(), 2600);
  }

  /** Called whenever settings change. */
  function apply() {
    if (state.musicReact) startMusic();
    else stopMusic();
  }

  return { hud, apply, get musicActive() { return music.active; } };
}
