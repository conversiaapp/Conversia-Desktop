(() => {
  const api = window.conversiaSettings;
  const $ = (id) => document.getElementById(id);
  const fields = ["backendUrl", "frontendUrl", "voiceReplies", "cloudVoice", "voiceStyle", "voiceName", "language", "avatarScale", "hotkey", "launchAtStartup"];
  let auth = { loggedIn: false };

  function renderAuth(a) {
    auth = a;
    $("acct-name").textContent = a.loggedIn ? a.user?.name || "Sudah masuk" : "Belum masuk";
    $("acct-email").textContent = a.loggedIn ? a.user?.email || "" : "Masuk untuk ngobrol bebas, perintah suara, dan pengaturan yang sama dengan web.";
    $("acct-btn").textContent = a.loggedIn ? "Keluar" : "Masuk dengan Google";
    $("acct-btn").className = a.loggedIn ? "ghost" : "";
  }

  function fill(s) {
    for (const k of fields) {
      const el = $(k);
      if (el.type === "checkbox") el.checked = !!s[k];
      else el.value = s[k] ?? "";
    }
  }

  api.get().then(({ settings, auth: a, version }) => {
    fill(settings);
    renderAuth(a);
    $("version").textContent = `Versi ${version}`;
  });
  api.onAuth(renderAuth);

  // Changed on another device (web app): show the new values.
  api.onSynced(async () => {
    const { settings } = await api.get();
    fill(settings);
    renderAvatars(await api.avatars());
  });

  // ---------------------------------------------------------------- avatars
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
      const img = a.thumb ? `<img src="${a.thumb}" alt="" />` : `<span>${a.name[0]}</span>`;
      const sub = a.selected ? "Sedang dipakai" : a.installed ? a.trait || "Terpasang" : `Unduh ${a.sizeMB} MB`;
      b.innerHTML = `<div class="img">${img}</div><div class="meta"><span class="name"></span><span class="sub"></span></div><i class="bar"></i>`;
      b.querySelector(".name").textContent = a.name;
      b.querySelector(".sub").textContent = sub;
      b.addEventListener("click", () => choose(a));
      grid.appendChild(b);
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
  api.avatars().then(renderAvatars);

  $("acct-btn").addEventListener("click", () => (auth.loggedIn ? api.logout() : api.login()));

  $("save").addEventListener("click", async () => {
    const patch = {};
    for (const k of fields) {
      const el = $(k);
      patch[k] = el.type === "checkbox" ? el.checked : k === "avatarScale" ? Number(el.value) : el.value.trim();
    }
    const res = await api.save(patch);
    if (!res) return;
    fill(res.settings);
    $("msg").textContent = res.hotkeyOk ? "Tersimpan." : "Tersimpan, tapi tombol pintas tidak valid atau sudah dipakai aplikasi lain.";
    setTimeout(() => ($("msg").textContent = ""), 4000);
  });
})();
