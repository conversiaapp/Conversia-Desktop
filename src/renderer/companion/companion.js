/* Conversia desktop companion: an avatar (Live2D or 3D) that listens, talks and acts. */
import { createLive2D } from "./avatar-live2d.js";
import { create3D } from "./avatar-3d.js";
import { createEffects } from "./effects.js";

(() => {
  const api = window.conversia;
  const $ = (id) => document.getElementById(id);

  const els = {
    stage: $("stage"),
    bubble: $("bubble"),
    bubbleText: $("bubble-text"),
    bubbleActions: $("bubble-actions"),
    status: $("status"),
    statusText: $("status-text"),
    level: $("level"),
    ask: $("ask"),
    input: $("ask-input"),
    mic: $("btn-mic"),
    type: $("btn-type"),
    app: $("btn-app"),
    menu: $("btn-menu"),
    hud: $("hud"),
    eq: $("eq"),
    notes: $("notes"),
  };

  const state = {
    auth: { loggedIn: false, user: null },
    voiceReplies: true,
    speakCloud: true, // false = Windows voices only
    listenNeedsLogin: true,
    voiceStyle: "cute",
    speechRate: 1,
    voiceVolume: 0.9,
    followCursor: true,
    lockPosition: false,
    musicReact: true,
    actionHud: true,
    avatarIdle: "always", // "always" | "sleep" | "hide"
    idleSeconds: 60,
    asleep: false,
    busy: false,
    listening: false,
    speaking: false,
    mouth: 0,
    hover: false,
  };

  // =============================================================== avatar ==
  let driver = null;
  let loadSeq = 0;
  let avatarDef = null;

  async function loadAvatar(def) {
    const seq = ++loadSeq;
    avatarDef = def;
    const old = driver;
    driver = null;
    try {
      old?.destroy();
    } catch {
      /* ignore */
    }
    els.stage.innerHTML = "";
    const canvas = document.createElement("canvas");
    els.stage.appendChild(canvas);
    try {
      const d = def.type === "3d" ? await create3D(canvas, def, state) : await createLive2D(canvas, def, state);
      if (seq !== loadSeq) return d.destroy();
      driver = d;
      placeBubble(); // a greeting may already be showing at the top
      window.__conversiaAvatar = { driver, def, state, speak: (t) => speak(t), playMp3: (b) => playMp3(b) }; // for dev tooling (snapshots)
    } catch (e) {
      console.error("avatar failed to load", e);
      if (seq === loadSeq) showBubble(`Avatar ${def.name} gagal dimuat. Coba pilih avatar lain di Pengaturan.`);
    }
  }

  function playMotion(kind) {
    try {
      if (kind === "tap") driver?.tap();
      else if (kind === "greet") driver?.greet();
      else driver?.talk();
    } catch {
      /* ignore */
    }
  }

  const overModel = (x, y) => !!driver?.hit(x, y);
  window.addEventListener("resize", () => {
    driver?.resize();
    placeBubble();
  });

  // Eyes follow the mouse anywhere on screen.
  setInterval(async () => {
    if (!driver || !state.followCursor || state.asleep) return;
    const c = await api.cursor();
    const d = driver; // may have been swapped while awaiting
    if (c && d) d.focus(c.x, c.y);
  }, 70);

  // ===================================================== click-through =====
  let ignoring = true;
  function setIgnore(v) {
    if (v === ignoring) return;
    ignoring = v;
    api.ignoreMouse(v);
  }

  let hoverTimer = null;
  function setHover(v) {
    if (v) {
      clearTimeout(hoverTimer);
      if (!state.hover) {
        state.hover = true;
        document.body.classList.add("hover");
      }
    } else if (state.hover) {
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => {
        state.hover = false;
        document.body.classList.remove("hover");
      }, 900);
    }
  }

  document.addEventListener("mousemove", (e) => {
    if (drag) return;
    const onUi = !!e.target.closest?.(".hit");
    const onAvatar = overModel(e.clientX, e.clientY);
    const interactive = onUi || onAvatar || !els.ask.hidden;
    setIgnore(!interactive);
    setHover(onUi || onAvatar);
    if (onUi || onAvatar) poke("mouse");
  });
  document.addEventListener("mouseleave", () => {
    if (!drag) {
      setIgnore(true);
      setHover(false);
    }
  });

  // ============================================== drag / click on avatar ===
  let drag = null;
  els.stage.addEventListener("pointerdown", (e) => {
    if (e.button === 2) return;
    if (!overModel(e.clientX, e.clientY)) return;
    drag = { x: e.screenX, y: e.screenY, moved: 0, locked: state.lockPosition };
    els.stage.setPointerCapture(e.pointerId);
    document.body.classList.add("dragging");
  });
  els.stage.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.screenX - drag.x;
    const dy = e.screenY - drag.y;
    if (!dx && !dy) return;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.screenX;
    drag.y = e.screenY;
    if (drag.moved > 4 && !drag.locked) api.moveBy(dx, dy);
  });
  els.stage.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const wasClick = drag.moved <= 4;
    drag = null;
    document.body.classList.remove("dragging");
    els.stage.releasePointerCapture(e.pointerId);
    if (wasClick) {
      playMotion("tap");
      toggleListen();
    }
  });
  els.stage.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (overModel(e.clientX, e.clientY)) api.menu();
  });

  // ================================================== idle: sleep / hide ===
  // After idleSeconds without use the avatar dozes in place ("sleep") or leaves
  // the screen ("hide"). Hovering, a notification, the shortcut or the tray wakes it.
  let lastActive = Date.now();
  const idleLog = (window.__conversiaIdle = { slept: 0, woke: [] }); // for the dev self-test
  function poke(reason = "use") {
    lastActive = Date.now();
    if (state.asleep) {
      state.asleep = false;
      document.body.classList.remove("asleep");
      idleLog.woke.push(reason);
    }
  }
  setInterval(() => {
    if (state.avatarIdle === "always" || state.asleep) return;
    if (state.busy || state.listening || state.speaking || !els.ask.hidden || drag) return;
    if (!els.bubble.hidden && !els.bubble.dataset.sticky) return; // let the bubble be read first
    if (Date.now() - lastActive < state.idleSeconds * 1000) return;
    if (state.avatarIdle === "hide") {
      lastActive = Date.now();
      hideBubble();
      api.idleHide();
    } else {
      state.asleep = true;
      idleLog.slept++;
      document.body.classList.add("asleep");
      hideBubble();
    }
  }, 1000);

  // ============================================================ bubble =====
  let bubbleTimer = null;
  const MIN_BUBBLE = 72; // px: below this the bubble may overlap the hair rather than become unreadable
  const MAX_BUBBLE = 200;
  els.bubble.addEventListener("scroll", () => markBubbleScroll());
  function showBubble(text, { user = false, actions = null, sticky = false } = {}) {
    clearTimeout(bubbleTimer);
    poke("bubble");
    if (sticky) els.bubble.dataset.sticky = "1";
    else delete els.bubble.dataset.sticky;
    els.bubbleText.textContent = text;
    els.bubble.classList.toggle("user", user);
    els.bubble.classList.remove("notify");
    els.bubbleActions.innerHTML = "";
    els.bubbleActions.hidden = !actions;
    if (actions) {
      for (const a of actions) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = a.label;
        if (a.ghost) b.className = "ghost";
        b.addEventListener("click", () => {
          a.onClick();
          hideBubble();
        });
        els.bubbleActions.appendChild(b);
      }
    }
    els.bubble.hidden = false;
    placeBubble();
    els.bubble.style.animation = "none";
    void els.bubble.offsetWidth;
    els.bubble.style.animation = "";
    if (!sticky) scheduleBubbleHide(text);
  }

  /**
   * Puts the bubble just above the character's head instead of at the top of
   * the window. A long bubble is kept to the room above the head and scrolls
   * (with a faded edge), so it no longer covers the hair (KNOWN-ISSUES B4).
   */
  function placeBubble() {
    if (els.bubble.hidden) return;
    let head = null;
    try {
      head = driver?.headTop?.();
    } catch {
      head = null;
    }
    if (!Number.isFinite(head)) {
      els.bubble.style.top = "";
      els.bubble.style.maxHeight = "";
      markBubbleScroll();
      return;
    }
    const gap = 12; // room for the tail
    const margin = 10;
    els.bubble.style.maxHeight = Math.max(MIN_BUBBLE, Math.min(MAX_BUBBLE, Math.round(head - gap - margin))) + "px";
    const top = Math.round(head - els.bubble.offsetHeight - gap);
    els.bubble.style.top = Math.max(margin, top) + "px";
    markBubbleScroll();
  }

  /** Fade the bottom edge while there is more text to scroll to. */
  function markBubbleScroll() {
    const b = els.bubble;
    b.classList.toggle("more", b.scrollHeight - b.scrollTop - b.clientHeight > 4);
  }

  function scheduleBubbleHide(text) {
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      if (state.speaking || state.listening || state.busy) return scheduleBubbleHide("");
      hideBubble();
    }, 4500 + String(text).length * 55);
  }

  function hideBubble() {
    clearTimeout(bubbleTimer);
    els.bubble.hidden = true;
  }

  function setStatus(kind, text) {
    if (!kind) {
      els.status.hidden = true;
      return;
    }
    els.status.className = `status ${kind}`;
    els.statusText.textContent = text;
    els.status.hidden = false;
  }

  const upgradeActions = () => [
    { label: "Lihat paket", onClick: () => api.openBilling() },
    { label: "Nanti", ghost: true, onClick: () => {} },
  ];
  const loginActions = () => [
    { label: "Masuk ke Conversia", onClick: () => api.login() },
    { label: "Nanti", ghost: true, onClick: () => {} },
  ];

  // ============================================================= speech ====
  let audioCtx = null;
  let currentAudio = null;
  let fakeMouthTimer = null;

  function stopSpeaking() {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    try {
      speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
    clearInterval(fakeMouthTimer);
    state.speaking = false;
    state.mouth = 0;
  }

  async function speak(text) {
    stopSpeaking();
    if (!text || !state.voiceReplies) return;
    state.speaking = true;
    playMotion();
    let bytes = null;
    if (state.speakCloud) {
      try {
        bytes = await api.tts(text);
      } catch {
        bytes = null;
      }
    }
    if (!state.speaking) return; // interrupted while fetching
    if (bytes && bytes.byteLength) await playMp3(bytes);
    else await speakLocal(text);
    state.speaking = false;
    state.mouth = 0;
    scheduleBubbleHide(text);
  }

  function playMp3(bytes) {
    return new Promise((resolve) => {
      audioCtx = audioCtx || new AudioContext();
      const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
      const audio = new Audio(url);
      // "Cewek lucu": a touch higher and brighter.
      audio.volume = state.voiceVolume;
      if (state.voiceStyle === "cute") {
        audio.preservesPitch = false;
        audio.playbackRate = 1.06 * state.speechRate;
      } else if (state.speechRate !== 1) audio.playbackRate = state.speechRate;
      currentAudio = audio;
      const src = audioCtx.createMediaElementSource(audio);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      analyser.connect(audioCtx.destination);
      const buf = new Float32Array(analyser.fftSize);
      let raf = 0;
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        const target = Math.min(1, rms * 7);
        state.mouth += (target - state.mouth) * 0.5;
        raf = requestAnimationFrame(tick);
      };
      const end = () => {
        cancelAnimationFrame(raf);
        URL.revokeObjectURL(url);
        state.mouth = 0;
        if (currentAudio === audio) currentAudio = null;
        resolve();
      };
      audio.onended = end;
      audio.onerror = end;
      audio.onpause = end;
      audioCtx.resume().then(() => audio.play()).then(tick, end);
    });
  }

  function speakLocal(text) {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      const voices = speechSynthesis.getVoices();
      const female = /(zira|gadis|aria|jenny|hazel|susan|eva|catherine|linda|heera|huihui|xiaoxiao|yaoyao|haruka|ayumi|nanami|heami|sunhi|female|wanita)/i;
      const cute = state.voiceStyle === "cute";
      const LANG = { id: "id-ID", en: "en-US", zh: "zh-CN", ja: "ja-JP", ko: "ko-KR" };
      // Text in Chinese/Japanese/Korean script gets a voice for that script.
      const lang =
        /[\u3040-\u30ff]/.test(text) ? "ja" : /[\uac00-\ud7af]/.test(text) ? "ko" : /[\u4e00-\u9fff]/.test(text) ? (state.language === "ja" ? "ja" : "zh") : state.language || "id";
      if (lang !== "id") {
        const prefix = new RegExp("^" + lang + "(-|_)", "i");
        const v = voices.find((x) => prefix.test(x.lang) && female.test(x.name)) || voices.find((x) => prefix.test(x.lang));
        u.lang = v?.lang || LANG[lang] || "en-US";
        if (v) u.voice = v;
        u.rate = state.speechRate;
        u.pitch = cute ? 1.25 : 1;
        u.volume = state.voiceVolume;
        const t0 = performance.now();
        fakeMouthTimer = setInterval(() => {
          const t = (performance.now() - t0) / 1000;
          state.mouth = 0.15 + 0.55 * Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.random());
        }, 60);
        const end = () => {
          clearInterval(fakeMouthTimer);
          state.mouth = 0;
          resolve();
        };
        u.onend = end;
        u.onerror = end;
        speechSynthesis.speak(u);
        return;
      }
      // Windows has no female Indonesian voice; for "cewek lucu" a female
      // voice with a raised pitch beats a male Indonesian one.
      const voice = cute
        ? voices.find((v) => /^id(-|_)/i.test(v.lang) && female.test(v.name)) ||
          voices.find((v) => female.test(v.name)) ||
          voices.find((v) => /^id(-|_)/i.test(v.lang)) ||
          null
        : voices.find((v) => /^id(-|_)/i.test(v.lang)) || voices.find((v) => /indonesia/i.test(v.name)) || null;
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else u.lang = "id-ID";
      u.rate = (cute ? 1.08 : 1.02) * state.speechRate;
      u.volume = state.voiceVolume;
      u.pitch = cute ? 1.6 : 1;
      const t0 = performance.now();
      fakeMouthTimer = setInterval(() => {
        const t = (performance.now() - t0) / 1000;
        state.mouth = 0.15 + 0.55 * Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.random());
      }, 60);
      const end = () => {
        clearInterval(fakeMouthTimer);
        state.mouth = 0;
        resolve();
      };
      u.onend = end;
      u.onerror = end;
      speechSynthesis.speak(u);
    });
  }
  // Voices load lazily in Chromium.
  try {
    speechSynthesis.getVoices();
  } catch {
    /* ignore */
  }

  // ============================================================ listening ==
  let stopListening = null;

  async function toggleListen() {
    if (state.listening) {
      stopListening?.();
      return;
    }
    if (state.busy) return;
    stopSpeaking();
    if (state.listenNeedsLogin && !state.auth.loggedIn) {
      showBubble("Perintah suara butuh akun Conversia. Masuk dulu ya, atau ketik perintahnya, misalnya \"kecilin suara\".", {
        actions: [
          { label: "Masuk ke Conversia", onClick: () => api.login() },
          { label: "Ketik saja", ghost: true, onClick: () => openAsk() },
        ],
        sticky: true,
      });
      return;
    }
    const clip = await record();
    if (!clip) return;
    setStatus("thinking", "Mendengarkan ulang...");
    state.busy = true;
    const res = await api.stt(clip.bytes, clip.mime);
    state.busy = false;
    setStatus(null);
    if (res?.error) {
      if (res.error === "not_logged_in") showBubble("Sesi login habis. Masuk lagi ya.", { actions: loginActions(), sticky: true });
      else if (res.error === "quota_exceeded") showBubble("Menit suara Conversia Cloud bulan ini habis. Ketik perintahnya dulu ya, atau upgrade paket.", { actions: upgradeActions(), sticky: true });
      else if (res.error === "no_key") showBubble("API key untuk pengenal suara belum diisi. Cek Pengaturan, bagian Suara.");
      else if (res.error === "http_404") showBubble("Server Conversia belum punya fitur suara desktop. Sementara ketik perintahnya ya (tombol keyboard di bawah).");
      else showBubble("Maaf, suaranya gagal dikenali. Coba lagi ya.");
      return;
    }
    const text = (res?.text || "").trim();
    if (!text) {
      showBubble("Aku nggak menangkap kata-katanya. Coba lagi ya.");
      return;
    }
    await handleText(text);
  }

  /**
   * Why the mic failed, in words the user can act on. Windows has one privacy
   * switch for all desktop apps; the app cannot flip it, so it opens that page
   * and the user only has to switch it on. After that, "Coba lagi" works
   * without restarting the app.
   */
  async function explainMicError(err) {
    const name = err?.name || "";
    const retry = { label: "Coba lagi", ghost: true, onClick: () => toggleListen() };
    if (name === "NotFoundError" || name === "OverconstrainedError") {
      showBubble("Aku nggak menemukan mikrofon. Colok mikrofon atau headset dulu, lalu coba lagi.", {
        actions: [{ label: "Buka pengaturan suara", onClick: () => api.openSoundSettings?.() }, retry],
        sticky: true,
      });
      return;
    }
    if (name === "NotReadableError" || name === "AbortError") {
      showBubble("Mikrofonnya lagi dipakai aplikasi lain (misalnya Zoom atau Discord). Tutup dulu, lalu coba lagi.", {
        actions: [retry],
        sticky: true,
      });
      return;
    }
    const status = await api.micStatus?.().catch(() => "unknown");
    showBubble(
      status === "denied" || status === "restricted"
        ? "Windows memblokir mikrofon untuk aplikasi desktop. Aku bukain pengaturannya: nyalakan \"Izinkan aplikasi desktop mengakses mikrofon\", lalu tekan Coba lagi."
        : "Mikrofon belum bisa dipakai. Aku bukain pengaturan mikrofon Windows: pastikan aksesnya menyala, lalu tekan Coba lagi.",
      {
        actions: [{ label: "Buka pengaturan mikrofon", onClick: () => api.openMicSettings?.() }, retry],
        sticky: true,
      },
    );
  }

  async function record() {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      await explainMicError(err);
      return null;
    }

    state.listening = true;
    document.body.classList.add("listening");
    setStatus("listening", "Mendengarkan...");
    showBubble("Aku dengerin... ngomong aja.", { sticky: true });

    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const mime =
      ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = [];
    const bars = [...els.level.children];
    const buf = new Float32Array(analyser.fftSize);

    return new Promise((resolve) => {
      const t0 = performance.now();
      let floor = 0;
      let floorN = 0;
      let spoke = false;
      let lastVoice = 0;
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        clearInterval(timer);
        stopListening = null;
        if (rec.state !== "inactive") rec.stop();
      };
      stopListening = finish;

      rec.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
        state.listening = false;
        document.body.classList.remove("listening");
        setStatus(null);
        if (!spoke || !chunks.length) {
          showBubble("Aku nggak dengar suara apa-apa. Klik aku lagi kalau mau ngomong.");
          return resolve(null);
        }
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        resolve({ bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type });
      };

      const timer = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        const now = performance.now();
        bars.forEach((b, i) => {
          const v = Math.min(12, 3 + rms * 220 * (0.6 + ((i * 37) % 5) / 6));
          b.style.height = `${v}px`;
        });
        if (now - t0 < 300) {
          floor += rms;
          floorN++;
          return;
        }
        const threshold = Math.max(0.012, (floor / Math.max(1, floorN)) * 2.5);
        if (rms > threshold) {
          spoke = true;
          lastVoice = now;
        }
        if (spoke && now - lastVoice > 1200) finish();
        else if (!spoke && now - t0 > 7000) finish();
        else if (now - t0 > 20000) finish();
      }, 50);

      rec.start(200);
    });
  }

  // ============================================================== ask ======
  const ACTION_LABELS = {
    remember: "Mengingat...",
    forget: "Melupakan...",
    set_volume: "Mengatur volume...",
    change_volume: "Mengatur volume...",
    set_mute: "Mengatur suara...",
    media_control: "Kontrol media...",
    set_brightness: "Mengatur kecerahan...",
    open_app: "Membuka aplikasi...",
    close_app: "Menutup aplikasi...",
    open_url: "Membuka web...",
    web_search: "Mencari...",
    open_folder: "Membuka folder...",
    take_screenshot: "Screenshot...",
    lock_screen: "Mengunci layar...",
    show_desktop: "Menampilkan desktop...",
    get_system_status: "Mengecek komputer...",
    set_timer: "Memasang timer...",
    copy_to_clipboard: "Menyalin...",
    create_note: "Mencatat...",
    system_power: "Menunggu konfirmasi...",
  };

  async function handleText(text) {
    state.busy = true;
    showBubble(text, { user: true, sticky: true });
    setStatus("thinking", "Mikir...");
    let res;
    try {
      res = await api.ask(text);
    } catch {
      res = { reply: "Maaf, ada yang error. Coba lagi ya." };
    }
    state.busy = false;
    setStatus(null);
    const reply = res?.reply || "Hmm, aku belum tahu jawabannya.";
    showBubble(
      reply,
      res?.needsLogin
        ? { actions: loginActions(), sticky: true }
        : res?.needsUpgrade
          ? { actions: upgradeActions(), sticky: true }
          : undefined,
    );
    speak(reply);
  }

  function openAsk() {
    poke();
    els.ask.hidden = false;
    document.body.classList.add("typing");
    setIgnore(false);
    els.input.focus();
  }

  function closeAsk() {
    els.ask.hidden = true;
    els.input.value = "";
    document.body.classList.remove("typing");
  }

  els.ask.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = els.input.value.trim();
    if (!text || state.busy) return;
    closeAsk();
    handleText(text);
  });
  els.input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAsk();
  });
  els.input.addEventListener("blur", () => {
    setTimeout(() => {
      if (!els.input.value.trim() && document.activeElement !== els.input) closeAsk();
    }, 200);
  });

  els.mic.addEventListener("click", () => toggleListen());
  els.type.addEventListener("click", () => (els.ask.hidden ? openAsk() : closeAsk()));
  els.app.addEventListener("click", () => api.avatarMenu());
  els.menu.addEventListener("click", () => api.menu());

  // ============================================================== events ===
  api.onListen(() => {
    poke();
    toggleListen();
  });
  api.onSay(({ text, speak: doSpeak, notify }) => {
    showBubble(text);
    if (notify) {
      els.bubble.classList.remove("notify");
      void els.bubble.offsetWidth;
      els.bubble.classList.add("notify");
      playMotion("greet");
    }
    if (doSpeak) speak(text);
  });
  api.onWake(() => poke("shown"));
  api.onAuth((auth) => {
    state.auth = auth;
  });
  api.onAction(({ name }) => setStatus("thinking", ACTION_LABELS[name] || "Mengerjakan..."));
  const effects = createEffects(state, els);
  api.onHud((h) => {
    poke();
    effects.hud(h);
  });
  api.onSettings((s) => {
    const reframe = "framing" in s && s.framing !== state.framing;
    Object.assign(state, s);
    if (reframe) driver?.resize();
    if (s.avatarIdle === "always") poke();
    else lastActive = Date.now(); // count from the change, not from the last use
    effects.apply();
  });
  api.onResized(() => {
    driver?.resize();
    placeBubble();
  });
  api.onDownload(({ name, progress }) => {
    if (progress >= 1) setStatus(null);
    else setStatus("thinking", `Mengunduh ${name} ${Math.round(progress * 100)}%`);
  });
  api.onAvatar((def) => {
    loadAvatar(def).then(() => {
      showBubble(`Hai! Sekarang aku jadi ${def.name}. Gimana, lucu nggak?`);
      playMotion("greet");
    });
  });

  // ================================================================ boot ===
  (async () => {
    const s = await api.state();
    Object.assign(state, {
      auth: s.auth,
      ...s.voice,
    });
    effects.apply();
    await loadAvatar(s.avatar);
    const name = s.auth.user?.name ? `, ${String(s.auth.user.name).split(/[ @_]/)[0]}` : "";
    const hotkey = (s.hotkey || "").replace("CommandOrControl", "Ctrl").replace("Space", "Spasi");
    if (s.firstRun) {
      api.firstRunDone();
      playMotion("greet");
      showBubble(
        `Hai, aku Conversia! Aku tinggal di sini sekarang. Klik aku${hotkey ? ` atau tekan ${hotkey}` : ""} lalu bilang misalnya "kecilin suara" atau "putar lagu santai". Mau ganti teman? Ada 8 karakter yang bisa kamu pilih.`,
        {
          actions: [
            { label: "Pilih avatar", onClick: () => api.avatarMenu() },
            ...(s.auth.loggedIn ? [] : [{ label: "Masuk ke Conversia", ghost: true, onClick: () => api.login() }]),
          ],
          sticky: true,
        },
      );
    } else {
      // Proactive opener: the AI opens the chosen activity (like the web Talk
      // page). The fixed greeting below is the fallback.
      const line = s.aiGreeting ? await api.opener().catch(() => null) : null;
      if (line) {
        playMotion("greet");
        showBubble(line);
        if (state.voiceReplies) speak(line);
        return;
      }
      const h = new Date().getHours();
      const part = h < 4 || h >= 18 ? "malam" : h < 11 ? "pagi" : h < 15 ? "siang" : "sore";
      const tip = {
        pagi: "Mau aku putarkan lagu buat mulai hari?",
        siang: "Jangan lupa makan siang ya.",
        sore: "Tinggal sedikit lagi, semangat!",
        malam: h >= 22 || h < 4 ? "Sudah malam, jangan begadang terus ya." : "Santai dulu, mau dengar lagu?",
      }[part];
      showBubble(`Selamat ${part}${name}! ${tip}`);
    }
  })();
})();
