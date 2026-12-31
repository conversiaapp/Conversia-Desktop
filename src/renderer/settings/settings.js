// Settings window. Every control with data-k="key" (or "llmModels.openai")
// saves on change; there is no Save button. API keys go through their own
// call and come back only as "••••last4".
(() => {
  const api = window.conversiaSettings;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  let S = {}; // current settings
  let keys = {}; // masked API keys
  let auth = { loggedIn: false };
  let labels = { llm: {}, tts: {}, stt: {} };

  // ------------------------------------------------------------- choices --
  const TTS = {
    conversia: { desc: "Suara natural dari server Conversia. Butuh login, tanpa API key.", tag: "Bawaan" },
    elevenlabs: { desc: "Suara paling ekspresif, bisa pakai suara kloningan dari akun ElevenLabs kamu." },
    fishaudio: { desc: "Ribuan suara komunitas dan kloning suara. Pakai Reference ID dari fish.audio." },
    openai: { desc: "Suara OpenAI (gpt-4o-mini-tts) dengan API key kamu sendiri." },
    windows: { desc: "Suara bawaan Windows. Gratis, offline, tapi lebih kaku.", tag: "Offline" },
  };
  const STT = {
    conversia: { desc: "Butuh login, tanpa API key.", tag: "Bawaan" },
    elevenlabs: { desc: "ElevenLabs Scribe, akurat untuk Bahasa Indonesia. Pakai API key ElevenLabs." },
    openai: { desc: "OpenAI gpt-4o-mini-transcribe. Pakai API key OpenAI." },
  };
  const LLM = {
    conversia: { desc: "Langsung jalan dengan akun Conversia. Tanpa API key.", tag: "Bawaan" },
    openai: { desc: "GPT dari OpenAI.", key: "openai", where: "platform.openai.com/api-keys" },
    anthropic: { desc: "Claude dari Anthropic. Bagus untuk tugas beberapa langkah.", key: "anthropic", where: "console.anthropic.com/settings/keys" },
    gemini: { desc: "Gemini dari Google. Ada kuota gratis.", key: "gemini", where: "aistudio.google.com/apikey" },
    openrouter: { desc: "Satu key untuk ratusan model (Llama, Mistral, DeepSeek, Qwen...).", key: "openrouter", where: "openrouter.ai/keys" },
    ollama: {
      desc: "Jalan di laptop ini, gratis dan offline.",
      tag: "Lokal",
      url: true,
      help: 'Pasang Ollama dari ollama.com, lalu di terminal jalankan <code>ollama pull qwen2.5:7b</code>. Butuh RAM sekitar 8 GB. Model kecil kadang kurang pintar memakai tool.',
    },
    lmstudio: {
      desc: "Jalan di laptop ini, dengan aplikasi LM Studio.",
      tag: "Lokal",
      url: true,
      help: "Buka LM Studio, unduh dan muat model (misalnya Qwen 2.5 7B Instruct), lalu nyalakan Local Server di tab Developer.",
    },
    custom: {
      desc: "Server lain yang meniru API OpenAI: vLLM, LocalAI, Groq, Together, dan lainnya.",
      key: "custom",
      optionalKey: true,
      url: true,
      help: "Isi alamat lengkap sampai /v1, misalnya https://api.groq.com/openai/v1.",
    },
  };
  const PERSONA = {
    ceria: { label: "Ceria", desc: "Lucu, manis, dan semangat. Sesekali bilang 'hehe' atau 'siap!'." },
    kalem: { label: "Kalem", desc: "Lembut dan tenang. Singkat, tanpa banyak seruan." },
    profesional: { label: "Profesional", desc: "Sopan dan efisien, langsung ke inti." },
    pacar: { label: "Pacar", desc: "Manis, perhatian dan sedikit menggoda." },
    custom: { label: "Tulis sendiri", desc: "Jelaskan karakter yang kamu mau." },
  };
  const CAPS = {
    media: ["Media", "Volume, play/pause, lagu berikutnya, putar YouTube."],
    web: ["Web", "Buka situs dan cari di Google atau YouTube."],
    apps: ["Aplikasi", "Buka dan tutup aplikasi, buka folder Windows."],
    pc: ["Kontrol PC", "Kecerahan, screenshot, kunci layar, timer, catatan, salin teks, cek baterai."],
    files: ["Folder yang dibagikan", "Cari, baca, dan tulis file di folder dari tab Folder."],
    power: ["Daya", "Sleep, matikan, dan restart komputer."],
  };

  function renderChoices(rootId, key, defs, labelOf) {
    $(rootId).innerHTML = Object.entries(defs)
      .map(
        ([id, d]) =>
          `<label class="choice"><input type="radio" name="${key}" data-k="${key}" value="${id}" /><span><b>${esc(labelOf(id, d))}${
            d.tag ? `<span class="tag">${esc(d.tag)}</span>` : ""
          }</b><small>${esc(d.desc)}</small></span></label>`,
      )
      .join("");
  }

  // ------------------------------------------------------------ binding ---
  const getPath = (o, p) => p.split(".").reduce((v, k) => (v == null ? v : v[k]), o);

  function fillAll(root = document) {
    for (const el of root.querySelectorAll("[data-k]")) {
      const v = getPath(S, el.dataset.k);
      if (el.type === "checkbox") el.checked = !!v;
      else if (el.type === "radio") el.checked = String(v) === el.value;
      else if (document.activeElement !== el) el.value = v ?? "";
    }
    $("steps-label").textContent = `${S.agentMaxSteps} langkah`;
    $("persona-custom").hidden = S.personality !== "custom";
    $("idle-after").hidden = S.avatarIdle === "always";
    renderLangs();
    const key = String(S.showHotkey || "").replace("CommandOrControl", "Ctrl");
    $("show-hotkey-note").textContent = key
      ? `Tampilkan atau sembunyikan avatar kapan saja dengan ${key} (ubah di tab Akun).`
      : "Tombol pintas untuk menampilkan avatar sedang mati (atur di tab Akun).";
  }

  // ---- reply and speech languages (lists, so not plain data-k fields)
  const LANGS = [["id", "Bahasa Indonesia"], ["en", "English"], ["zh", "中文 (Mandarin)"], ["ja", "日本語 (Jepang)"], ["ko", "한국어 (Korea)"]];
  const listOf = (v) => (Array.isArray(v) ? v : []);
  function renderLangs() {
    const reply = listOf(S.replyLanguages);
    const speech = listOf(S.speechLanguages);
    const boxes = (attr, on) =>
      LANGS.map(([c, n]) => `<label><input type="checkbox" ${attr} value="${c}" ${on.includes(c) ? "checked" : ""} /> ${esc(n)}</label>`).join("");
    $("reply-langs").innerHTML = boxes("data-lang-reply", reply);
    $("speech-langs").innerHTML = boxes("data-lang-speech", speech);
    const one = $("reply-one-sel");
    one.innerHTML = LANGS.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join("");
    one.value = reply[0] || S.language || "id";
    $("reply-one").hidden = S.replyLanguage !== "fixed";
    $("reply-mix").hidden = S.replyLanguage !== "mix";
  }
  /** The ticked languages, in the order they were picked (the first one leads). */
  function picked(attr, before) {
    const on = [...document.querySelectorAll(`[${attr}]:checked`)].map((x) => x.value);
    const kept = listOf(before).filter((c) => on.includes(c));
    return [...kept, ...on.filter((c) => !kept.includes(c))];
  }
  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el.id === "reply-one-sel") save({ replyLanguages: [el.value, ...listOf(S.replyLanguages).filter((c) => c !== el.value)] });
    else if (el.matches?.("[data-lang-reply]")) {
      const list = picked("data-lang-reply", S.replyLanguages);
      if (list.length < 2) toast("Pilih minimal 2 bahasa untuk dicampur");
      save({ replyLanguages: list });
    } else if (el.matches?.("[data-lang-speech]")) save({ speechLanguages: picked("data-lang-speech", S.speechLanguages) });
  });

  function valueOf(el) {
    if (el.type === "checkbox") return el.checked;
    if (el.type === "range" || el.dataset.num) return Number(el.value);
    return el.value.trim();
  }

  let toastTimer = 0;
  function toast(t) {
    const el = $("toast");
    el.textContent = t;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("on"), 1800);
  }

  async function save(patch) {
    const res = await api.save(patch);
    if (!res) return;
    const before = S;
    S = res.settings;
    if ("hotkey" in patch) $("hotkey-hint").textContent = res.hotkeyOk ? "" : "Tombol pintas tidak valid atau sudah dipakai aplikasi lain.";
    if ("showHotkey" in patch)
      $("show-hotkey-hint").textContent = res.showHotkeyOk
        ? "Contoh: Alt+Shift+C, CommandOrControl+Alt+A. Kosongkan untuk mematikan."
        : S.showHotkey === S.hotkey
          ? "Tombol ini sudah dipakai untuk bicara. Pilih kombinasi lain."
          : "Tombol pintas tidak valid atau sudah dipakai aplikasi lain.";
    if (before.ttsProvider !== S.ttsProvider) renderTts();
    if (before.llmProvider !== S.llmProvider) renderLlm();
    fillAll();
    renderStt();
    renderFlow();
    toast("Tersimpan");
  }

  document.addEventListener("change", (e) => {
    const el = e.target.closest("[data-k]");
    if (!el || (el.type === "radio" && !el.checked)) return;
    const [k, sub] = el.dataset.k.split(".");
    const v = valueOf(el);
    save(sub ? { [k]: { [sub]: v } } : { [k]: v });
  });
  document.addEventListener("input", (e) => {
    if (e.target.dataset?.k === "agentMaxSteps") $("steps-label").textContent = `${e.target.value} langkah`;
  });

  // ----------------------------------------------------------- API keys ---
  function keyField(name, { optional = false, where = "" } = {}) {
    return `<div class="field" data-key="${name}"><span>API key${optional ? " (kalau perlu)" : ""}</span>
      <div class="inline"><input type="password" autocomplete="off" spellcheck="false" placeholder="Tempel API key di sini" />
      <button class="btn ghost" data-act="key-save" type="button">Simpan key</button>
      <button class="btn ghost" data-act="key-clear" type="button">Hapus</button></div>
      <div class="keystate"></div>${where ? `<small class="hint">Dapatkan di ${esc(where)}</small>` : ""}</div>`;
  }
  function renderKeys() {
    for (const box of document.querySelectorAll("[data-key]")) {
      const m = keys[box.dataset.key];
      const st = box.querySelector(".keystate");
      st.textContent = m ? `Tersimpan terenkripsi: ${m}` : "Belum diisi.";
      st.classList.toggle("set", !!m);
      box.querySelector('[data-act="key-clear"]').hidden = !m;
    }
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const box = b.closest("[data-key]");
    if (b.dataset.act === "key-save" && box) {
      const input = box.querySelector("input");
      if (!input.value.trim()) return input.focus();
      keys = (await api.setKey(box.dataset.key, input.value.trim())) || keys;
      input.value = "";
      renderKeys();
      renderFlow();
      toast("API key tersimpan");
    } else if (b.dataset.act === "key-clear" && box) {
      keys = (await api.setKey(box.dataset.key, "")) || keys;
      renderKeys();
      toast("API key dihapus");
    }
  });

  // -------------------------------------------------------------- voice ---
  const ELEVEN_MODELS = [
    ["eleven_flash_v2_5", "Flash v2.5 (cepat, murah)"],
    ["eleven_multilingual_v2", "Multilingual v2 (paling natural)"],
    ["eleven_turbo_v2_5", "Turbo v2.5"],
  ];
  const FISH_MODELS = [
    ["s1", "S1 (terbaru)"],
    ["speech-1.6", "Speech 1.6"],
    ["speech-1.5", "Speech 1.5"],
  ];
  const opts = (list) => list.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("");
  // [id, name, description, has the cute style, gender]
  const CLOUD_VOICES = [
    ["nova", "Mentari", "ceria", true, "f"],
    ["shimmer", "Embun", "lembut", true, "f"],
    ["coral", "Senja", "hangat", true, "f"],
    ["tirta", "Tirta", "kalem", true, "f"],
    ["langit", "Langit", "netral", true, "n"],
    ["bayu", "Bayu", "lembut", false, "m"],
    ["bara", "Bara", "berat", false, "m"],
  ];
  // Premium voices are picked on the web; listed here only when sync brought one in.
  const PREMIUM_VOICES = [
    ["kirana", "Kirana", "premium", false, "f"],
    ["aurora", "Aurora", "premium", false, "f"],
  ];
  const GENDERS = [["f", "Perempuan"], ["m", "Pria"], ["n", "Netral"]];
  const voiceGroups = (list) =>
    GENDERS.map(([g, label]) => {
      const items = list.filter((v) => v[4] === g);
      return items.length ? `<optgroup label="${label}">${opts(items.map(([v, name, desc]) => [v, `${name} (${desc})`]))}</optgroup>` : "";
    }).join("");
  let sampleAudio = null;
  function playVoiceSample() {
    const v = CLOUD_VOICES.find((x) => x[0] === S.voiceName) || CLOUD_VOICES[0];
    const style = v[3] && S.voiceStyle === "cute" ? "cute" : "natural";
    if (sampleAudio) sampleAudio.pause();
    sampleAudio = new Audio(`../../../assets/voice-samples/${v[0]}-${style}.mp3`);
    sampleAudio.play().catch(() => {});
  }

  function renderTts() {
    const p = S.ttsProvider;
    let h = "";
    if (p === "conversia") {
      // Conversia Cloud voices: our names; samples are bundled in assets/voice-samples.
      const premium = PREMIUM_VOICES.find((v) => v[0] === S.voiceName);
      h = `<label class="field"><span>Suara</span><div class="inline"><select data-k="voiceName">${voiceGroups(premium ? [...CLOUD_VOICES, premium] : CLOUD_VOICES)}</select>
      <button class="btn ghost" id="voice-sample" type="button">▶ Dengar contoh</button></div></label>
      <label class="field"><span>Gaya</span><select data-k="voiceStyle">${opts([
        ["cute", "Imut"],
        ["natural", "Natural"],
      ])}</select></label>`;
    } else if (p === "elevenlabs") {
      h = `${keyField("elevenlabs", { where: "elevenlabs.io, menu Developers lalu API Keys" })}
      <label class="field"><span>Suara</span><div class="inline"><select data-k="elevenVoiceId"><option value="">Suara pertama di akunmu</option></select>
      <button class="btn ghost" id="eleven-load" type="button">Muat suara</button></div></label>
      <label class="field"><span>Model</span><select data-k="elevenModel">${opts(ELEVEN_MODELS)}</select></label>`;
    } else if (p === "fishaudio") {
      h = `${keyField("fishaudio", { where: "fish.audio, menu API Keys" })}
      <label class="field"><span>Reference ID suara</span><input data-k="fishVoiceId" type="text" placeholder="Kosongkan untuk suara bawaan" />
      <small class="hint">Buka suara yang kamu suka di fish.audio, salin ID dari alamatnya.</small></label>
      <label class="field"><span>Model</span><select data-k="fishModel">${opts(FISH_MODELS)}</select></label>`;
    } else if (p === "openai") {
      h = `${keyField("openai", { where: "platform.openai.com/api-keys" })}
      <label class="field"><span>Suara</span><select data-k="openaiVoice">${opts(
        ["nova", "shimmer", "coral", "alloy", "sage", "ballad"].map((v) => [v, v[0].toUpperCase() + v.slice(1)]),
      )}</select></label>
      <label class="field"><span>Gaya</span><select data-k="voiceStyle">${opts([
        ["cute", "Cewek lucu"],
        ["natural", "Natural"],
      ])}</select></label>`;
    } else {
      h = `<p class="hint">Memakai suara yang terpasang di Windows. Untuk suara Indonesia, pasang paket bahasa Indonesia di Pengaturan Windows, bagian Waktu & bahasa, lalu Ucapan.</p>`;
    }
    if (p !== "conversia" && p !== "windows") h += `<p class="hint">Kalau gagal, avatar memakai suara Conversia (saat login), lalu suara Windows.</p>`;
    $("tts-detail").innerHTML = h;
    // Keep the chosen ElevenLabs voice visible before the list is loaded.
    const sel = document.querySelector('[data-k="elevenVoiceId"]');
    if (sel && S.elevenVoiceId) sel.insertAdjacentHTML("beforeend", `<option value="${esc(S.elevenVoiceId)}">Suara tersimpan</option>`);
    $("eleven-load")?.addEventListener("click", loadElevenVoices);
    $("voice-sample")?.addEventListener("click", playVoiceSample);
    renderKeys();
    fillAll($("tts-detail"));
  }

  async function loadElevenVoices() {
    const b = $("eleven-load");
    b.disabled = true;
    const r = await api.listVoices("elevenlabs");
    b.disabled = false;
    if (!r?.ok) return toast(r?.code === "no_key" ? "Isi API key dulu" : "Gagal memuat suara");
    const sel = document.querySelector('[data-k="elevenVoiceId"]');
    sel.innerHTML = `<option value="">Suara pertama di akunmu</option>` + r.voices.map((v) => `<option value="${esc(v.id)}">${esc(v.name)}</option>`).join("");
    sel.value = S.elevenVoiceId;
    toast(`${r.voices.length} suara dimuat`);
  }

  function renderStt() {
    const p = S.sttProvider;
    $("stt-hint").textContent =
      p === "elevenlabs"
        ? keys.elevenlabs
          ? "Memakai API key ElevenLabs dari bagian Suara avatar."
          : "Isi API key ElevenLabs dulu (pilih ElevenLabs di Suara avatar untuk mengisinya)."
        : p === "openai"
          ? keys.openai
            ? "Memakai API key OpenAI yang sudah tersimpan."
            : "Isi API key OpenAI dulu di Otak AI atau Suara avatar."
          : "";
  }

  let testAudio = null;
  $("tts-test").addEventListener("click", async () => {
    const b = $("tts-test");
    const out = $("tts-result");
    b.disabled = true;
    out.className = "result";
    out.textContent = "Membuat suara...";
    const r = await api.testVoice(S.ttsProvider);
    b.disabled = false;
    if (!r?.ok) {
      out.className = "result bad";
      out.textContent = r?.code === "no_key" ? "API key belum diisi." : r?.code === "not_logged_in" ? "Masuk dulu untuk suara Conversia." : `Gagal: ${r?.error || "tidak diketahui"}`;
      return;
    }
    out.className = "result ok";
    out.textContent = "Berhasil.";
    testAudio?.pause();
    if (r.local) {
      const u = new SpeechSynthesisUtterance(r.text);
      u.lang = "id-ID";
      u.rate = S.speechRate;
      u.volume = S.voiceVolume;
      speechSynthesis.speak(u);
    } else {
      testAudio = new Audio(URL.createObjectURL(new Blob([r.bytes], { type: "audio/mpeg" })));
      testAudio.volume = S.voiceVolume;
      testAudio.playbackRate = S.speechRate;
      testAudio.play();
    }
  });

  // ---------------------------------------------------------------- LLM ---
  function renderLlm() {
    const p = S.llmProvider;
    const d = LLM[p];
    let h = "";
    if (d.help) h += `<p class="hint">${d.help}</p>`;
    if (d.key) h += keyField(d.key, { optional: d.optionalKey, where: d.where });
    if (d.url) h += `<label class="field"><span>Alamat server</span><input data-k="llmBaseUrls.${p}" type="url" placeholder="${p === "custom" ? "https://.../v1" : ""}" /></label>`;
    if (p !== "conversia") {
      h += `<label class="field"><span>Model</span><div class="inline"><input data-k="llmModels.${p}" type="text" list="models-list" spellcheck="false" placeholder="${
        p === "lmstudio" ? "Kosongkan untuk model yang sedang dimuat" : ""
      }" /><button class="btn ghost" id="models-load" type="button">Muat daftar</button></div><datalist id="models-list"></datalist></label>`;
    } else if (!auth.loggedIn) {
      h += `<p class="hint">Masuk dengan akun Conversia di tab Akun supaya otak ini bisa dipakai.</p>`;
    }
    h += `<div class="inline" style="margin-top:12px"><button class="btn ghost" id="llm-test" type="button">Tes otak AI</button><span class="result" id="llm-result"></span></div>`;
    $("llm-detail").innerHTML = h;
    $("models-load")?.addEventListener("click", loadModels);
    $("llm-test").addEventListener("click", testLlm);
    renderKeys();
    fillAll($("llm-detail"));
  }

  async function loadModels() {
    const b = $("models-load");
    b.disabled = true;
    const r = await api.listModels(S.llmProvider);
    b.disabled = false;
    if (!r?.ok) return toast(r?.code === "no_key" ? "Isi API key dulu" : r?.code === "offline" ? "Server tidak bisa dihubungi" : "Gagal memuat model");
    $("models-list").innerHTML = r.models.map((m) => `<option value="${esc(m)}"></option>`).join("");
    toast(`${r.models.length} model ditemukan. Klik kolom Model untuk memilih.`);
    if (!r.models.length && S.llmProvider === "ollama") toast("Belum ada model. Jalankan: ollama pull qwen2.5:7b");
  }

  async function testLlm() {
    const b = $("llm-test");
    const out = $("llm-result");
    b.disabled = true;
    out.className = "result";
    out.textContent = "Menghubungi...";
    const r = await api.testLlm(S.llmProvider);
    b.disabled = false;
    if (r?.ok) {
      out.className = "result ok";
      out.textContent = `Berhasil (${(r.ms / 1000).toFixed(1)} detik): "${r.reply}"`;
    } else {
      out.className = "result bad";
      out.textContent =
        r?.code === "no_key"
          ? "API key belum diisi."
          : r?.code === "no_model"
            ? "Model belum diisi."
            : r?.code === "offline"
              ? "Server tidak bisa dihubungi. Untuk Ollama/LM Studio, pastikan aplikasinya jalan."
              : `Gagal: ${r?.error || "tidak diketahui"}`;
    }
  }

  // --------------------------------------------------------------- caps ---
  $("caps").innerHTML = Object.entries(CAPS)
    .map(([k, [t, d]]) => `<label class="row"><span>${esc(t)}<small>${esc(d)}</small></span><input data-k="capabilities.${k}" type="checkbox" /></label>`)
    .join("");

  // ------------------------------------------------------------ folders ---
  function renderFolders() {
    const list = S.folders || [];
    $("folders").innerHTML = list.length
      ? list
          .map(
            (f, i) => `<div class="folder"><div class="path"><b>${esc(f.path.split(/[\\/]/).filter(Boolean).pop() || f.path)}</b><small title="${esc(f.path)}">${esc(f.path)}</small></div>
          <select data-folder="${i}"><option value="read">Baca saja</option><option value="write">Boleh diubah</option></select>
          <button class="btn ghost" data-remove="${i}" type="button">Hapus</button></div>`,
          )
          .join("")
      : `<div class="empty">Belum ada folder yang dibagikan.</div>`;
    list.forEach((f, i) => (document.querySelector(`[data-folder="${i}"]`).value = f.mode));
  }
  $("folders").addEventListener("change", async (e) => {
    const i = e.target.dataset.folder;
    if (i === undefined) return;
    S.folders = await api.updateFolder(S.folders[i].path, e.target.value);
    renderFolders();
    toast("Tersimpan");
  });
  $("folders").addEventListener("click", async (e) => {
    const i = e.target.dataset.remove;
    if (i === undefined) return;
    S.folders = await api.updateFolder(S.folders[i].path, "remove");
    renderFolders();
    renderFlow();
    toast("Folder dihapus");
  });
  for (const [id, mode] of [
    ["add-read", "read"],
    ["add-write", "write"],
  ]) {
    $(id).addEventListener("click", async () => {
      const list = await api.addFolder(mode);
      if (list) S.folders = list;
      renderFolders();
      renderFlow();
    });
  }

  // ------------------------------------------------------------ privacy ---
  function renderFlow() {
    const lab = (group, p) => labels[group]?.[p] || p;
    const local = (p) => p === "ollama" || p === "lmstudio";
    const rows = [
      ["Ucapanmu (saat bicara)", `${lab("stt", S.sttProvider)}`],
      ["Yang dipikirkan otak AI", local(S.llmProvider) ? `${lab("llm", S.llmProvider)}, tidak keluar dari laptop` : lab("llm", S.llmProvider)],
      ["Suara jawaban", S.ttsProvider === "windows" ? "Dibuat di laptop ini" : lab("tts", S.ttsProvider)],
      ["Isi file dari folder", S.folders?.length ? `Hanya saat diminta, ke ${lab("llm", S.llmProvider)}` : "Tidak ada folder dibagikan"],
      ["Perintah sederhana (volume, buka aplikasi)", "Dikerjakan di laptop ini"],
      ["Suara yang diputar laptop (efek musik)", S.musicReact ? "Hanya diukur di laptop, tidak direkam" : "Tidak dipakai"],
    ];
    if (S.llmFallback && S.llmProvider !== "conversia") rows.push(["Kalau otak pilihan gagal", "Conversia Cloud"]);
    $("flow").innerHTML = rows.map(([a, b]) => `<li><span>${esc(a)}</span><span>${esc(b)}</span></li>`).join("");
  }
  $("clear-history").addEventListener("click", async () => {
    await api.clearHistory();
    $("privacy-result").className = "result ok";
    $("privacy-result").textContent = "Riwayat obrolan sudah dihapus.";
  });
  $("reset-all").addEventListener("click", async () => {
    if (!confirm("Kembalikan semua pengaturan ke awal? API key dan daftar folder ikut dihapus.")) return;
    const r = await api.resetAll();
    if (!r) return;
    S = r.settings;
    keys = r.keys;
    renderAllPanels();
    $("privacy-result").className = "result ok";
    $("privacy-result").textContent = "Pengaturan sudah dikembalikan ke awal.";
  });

  // --------------------------------------------------------------- auth ---
  function renderAuth(a) {
    auth = a;
    const name = a.loggedIn ? a.user?.name || "Sudah masuk" : "Belum masuk";
    $("acct").innerHTML = `<b>${esc(name)}</b><small>${esc(
      a.loggedIn ? a.user?.email || "" : "Masuk untuk Conversia Cloud dan pengaturan yang sama dengan web app.",
    )}</small>`;
    $("acct-btn").textContent = a.loggedIn ? "Keluar" : "Masuk";
    $("acct-btn").className = a.loggedIn ? "btn ghost" : "btn";
    $("who").innerHTML = a.loggedIn ? `<b>${esc(name)}</b>Tersinkron dengan web app` : `<b>Belum masuk</b>Hanya perintah lokal dan otak AI pilihanmu`;
    if (S.llmProvider === "conversia") renderLlm();
  }
  $("acct-btn").addEventListener("click", () => (auth.loggedIn ? api.logout() : api.login()));

  // ------------------------------------------------- plan & AI usage ---
  const num = (n) => new Intl.NumberFormat("id-ID").format(Math.round(n));
  function meter(label, used, total, unit) {
    const pct = total ? Math.min(100, (used / total) * 100) : 100;
    const tone = total && pct >= 90 ? "full" : total && pct >= 70 ? "warn" : "";
    return `<div class="meter"><div class="meter-top"><span>${esc(label)}</span><b>${num(used)}${
      total === null ? "" : " / " + num(total)
    } ${esc(unit)}</b></div><div class="meter-bar"><i class="${tone}" style="width:${pct}%"></i></div></div>`;
  }
  async function renderPlan() {
    const box = $("plan");
    if (!auth?.loggedIn) {
      box.innerHTML = '<p class="hint">Masuk untuk melihat paket dan pemakaian Conversia Cloud.</p>';
      return;
    }
    const b = await api.billing();
    if (!b || b.error) {
      box.innerHTML = `<p class="hint">${
        b?.error === "old_server" ? "Server yang tersambung belum punya fitur paket." : "Pemakaian belum bisa dimuat. Coba lagi nanti."
      }</p>`;
      return;
    }
    const until = b.plan.periodEnd ? "Aktif sampai " + new Date(b.plan.periodEnd).toLocaleDateString("id-ID", { day: "numeric", month: "long" }) : b.plan.source === "role" ? "Termasuk akun bisnis" : "Gratis";
    const days = b.days || [];
    const max = Math.max(5, ...days.map((d) => d.messages));
    const [y, m] = String(b.month || "").split("-").map(Number);
    const count = y ? new Date(y, m, 0).getDate() : 30;
    const today = new Date().getDate();
    const byDay = new Map(days.map((d) => [Number(d.day.slice(8, 10)), d]));
    const bars = Array.from({ length: count }, (_, i) => {
      const d = byDay.get(i + 1);
      const h = d ? Math.max(4, (d.messages / max) * 100) : 4;
      return `<i class="${i + 1 === today ? "today" : ""}" style="height:${h}%" title="${i + 1}: ${d ? d.messages : 0} pesan"></i>`;
    }).join("");
    box.innerHTML = `<div class="plan-head"><span><b>${esc(b.plan.name)}</b><small class="hint" style="margin:0">${esc(until)}</small></span><button class="btn" id="plan-up" type="button">${
      b.plan.id === "free" ? "Upgrade" : "Kelola paket"
    }</button></div>
      ${meter("Pesan AI bulan ini", b.used.messages - b.used.fromTopup.messages, b.allowance.messages, "pesan")}
      ${meter("Suara bulan ini", (b.used.voiceSeconds - b.used.fromTopup.voiceSeconds) / 60, b.allowance.voiceSeconds === null ? null : b.allowance.voiceSeconds / 60, "menit")}
      <p class="hint">Saldo top-up: ${num(b.topup.messages)} pesan, ${num(b.topup.voiceSeconds / 60)} menit suara</p>
      <div class="spark" aria-label="Pesan AI per hari bulan ini">${bars}</div>`;
    $("plan-up").addEventListener("click", () => api.openBilling());
  }
  api.onAuth((a) => {
    renderAuth(a);
    renderPlan();
  });

  // ---------------------------------------------------------------- tabs --
  $("nav").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    for (const x of document.querySelectorAll("nav button")) x.classList.toggle("on", x === b);
    for (const t of document.querySelectorAll(".tab")) t.classList.toggle("on", t.id === `tab-${b.dataset.tab}`);
    document.querySelector("main").scrollTop = 0;
    if (b.dataset.tab === "akun") renderPlan();
  });

  // ------------------------------------------------------------- avatars --
  let busyId = null;
  function renderAvatars(list) {
    const root = $("avatars");
    root.innerHTML = "";
    let grid = null;
    let group = null;
    for (const a of list) {
      if (a.group !== group) {
        group = a.group;
        const box = document.createElement("div");
        box.className = "av-group";
        const h = document.createElement("h3");
        h.textContent = a.groupLabel;
        grid = document.createElement("div");
        grid.className = "av-grid";
        box.append(h, grid);
        root.appendChild(box);
      }
      const b = document.createElement("button");
      b.type = "button";
      b.className = "av" + (a.selected ? " selected" : "") + (busyId === a.id ? " busy" : "");
      b.dataset.id = a.id;
      const img = a.thumb ? `<img src="${a.thumb}" alt="" />` : `<span>${esc(a.name[0])}</span>`;
      const sub = a.selected ? "Sedang dipakai" : a.installed ? a.trait || "Terpasang" : `Unduh ${a.sizeMB} MB`;
      b.innerHTML = `<div class="img">${img}</div><div class="meta"><span class="name"></span><span class="sub"></span></div><i class="bar"></i>`;
      b.querySelector(".name").textContent = a.name;
      b.querySelector(".sub").textContent = sub;
      b.addEventListener("click", () => choose(a));
      grid.appendChild(b);
    }
  }

  // ----------------------------------------------------------------- pets --
  async function renderPets() {
    const r = await api.pets();
    if (!r) return;
    const root = $("pets");
    root.innerHTML = "";
    const active = r.list.filter((p) => p.active).length;
    for (const p of r.list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "av" + (p.active ? " selected" : "");
      const pats = r.pats[p.id] || 0;
      b.innerHTML = `<div class="img"><img alt="" /></div><div class="meta"><span class="name"></span><span class="sub"></span></div>`;
      const img = b.querySelector("img");
      img.src = p.thumb;
      img.onerror = () => img.replaceWith(Object.assign(document.createElement("span"), { textContent: p.name[0] }));
      b.querySelector(".name").textContent = p.name;
      b.querySelector(".sub").textContent = p.active ? (pats ? `Di layar · dielus ${pats}x` : "Di layar") : p.kind;
      b.addEventListener("click", async () => {
        if (!p.active && active >= r.max) {
          $("pet-hint").textContent = `Paling banyak ${r.max} pet sekaligus. Simpan salah satu dulu.`;
          return;
        }
        const ids = r.list.filter((x) => x.active && x.id !== p.id).map((x) => x.id);
        if (!p.active) ids.push(p.id);
        await save({ pets: ids });
        $("pet-hint").textContent = p.active ? `${p.name} disimpan dulu.` : `${p.name} keluar! Lihat di atas taskbar.`;
        renderPets();
      });
      root.appendChild(b);
    }
  }

  async function choose(a) {
    if (busyId || a.selected) return;
    busyId = a.id;
    $("avatar-hint").textContent = a.installed ? `Memasang ${a.name}...` : `Mengunduh ${a.name} (${a.sizeMB} MB)...`;
    renderAvatars(await api.avatars());
    const res = await api.selectAvatar(a.id);
    busyId = null;
    if (res?.ok) {
      $("avatar-hint").textContent = `${a.name} sekarang jadi avatar kamu.`;
      renderAvatars(res.list);
    } else {
      $("avatar-hint").textContent = `Gagal mengunduh ${a.name}. Cek koneksi internet kamu, lalu coba lagi.`;
      renderAvatars(await api.avatars());
    }
  }
  api.onAvatarProgress(({ id, progress }) => {
    const bar = document.querySelector(`.av[data-id="${id}"] .bar`);
    if (bar) bar.style.width = `${Math.round(progress * 100)}%`;
  });

  // ---------------------------------------------------------------- boot --
  function renderAllPanels() {
    renderTts();
    renderLlm();
    renderStt();
    renderFolders();
    fillAll();
    renderFlow();
  }

  api.get().then((r) => {
    S = r.settings;
    keys = r.keys || {};
    labels = r.labels || labels;
    $("version").textContent = `Versi ${r.version}`;
    renderChoices("tts-choices", "ttsProvider", TTS, (id) => labels.tts[id] || id);
    renderChoices("stt-choices", "sttProvider", STT, (id) => labels.stt[id] || id);
    renderChoices("llm-choices", "llmProvider", LLM, (id) => labels.llm[id] || id);
    renderChoices("persona-choices", "personality", PERSONA, (id, d) => d.label);
    renderAuth(r.auth);
    renderAllPanels();
  });
  api.avatars().then(renderAvatars);
  renderPets();
  api.onTab((tab) => document.querySelector(`nav [data-tab="${tab}"]`)?.click());

  // Changed on another device (web app): show the new values.
  api.onSynced(async () => {
    const r = await api.get();
    S = r.settings;
    renderAllPanels();
    renderAvatars(await api.avatars());
    renderPets();
  });
})();
