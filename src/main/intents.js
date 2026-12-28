// Fast, offline understanding of common PC commands (Indonesian + English).
//
// parse(text) -> [{ name, arguments }] or null.
// Patterns are deliberately strict: only clear, imperative commands match.
// Everything else (questions, chit-chat, compound requests) goes to the LLM.

const UP = /\b(gedein|gedeen|besarin|besarkan|perbesar|kerasin|keraskan|naikin|naikkan|tambahin|tambah|kencengin|kencangkan|louder|raise|increase|turn (it )?up|volume up|up)\b/;
const DOWN = /\b(kecilin|kecilkan|kecilan|perkecil|pelanin|pelankan|turunin|turunkan|kurangin|kurangi|lirihin|quieter|lower|decrease|reduce|turn (it )?down|volume down|down)\b/;
const VOLUME = /\b(suara|suaranya|volume|volumenya|vol|sound|audio)\b/;
const LITTLE = /\b(dikit|sedikit|little|bit|slightly)\b/;
const LOTS = /\b(banget|sekali|bgt|a lot|much|jauh)\b/;

const SITES = {
  youtube: "https://www.youtube.com",
  google: "https://www.google.com",
  gmail: "https://mail.google.com",
  instagram: "https://www.instagram.com",
  facebook: "https://www.facebook.com",
  tiktok: "https://www.tiktok.com",
  twitter: "https://x.com",
  github: "https://github.com",
  chatgpt: "https://chatgpt.com",
  netflix: "https://www.netflix.com",
  tokopedia: "https://www.tokopedia.com",
  shopee: "https://shopee.co.id",
  linkedin: "https://www.linkedin.com",
  "google maps": "https://maps.google.com",
  maps: "https://maps.google.com",
  conversia: "https://conversia.digital",
};

const FOLDERS = {
  downloads: /\b(download|downloads|unduhan)\b/,
  documents: /\b(dokumen|documents?|my documents)\b/,
  desktop: /\b(desktop)\b/,
  pictures: /\b(gambar|foto|pictures?|photos?)\b/,
  music: /\b(musik|music|lagu)\b/,
  videos: /\b(video|videos)\b/,
};

const NUM = "(\\d{1,3})";
const FILE_EXT = /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|json|log|png|jpe?g|zip)\b/;
const call = (name, args = {}) => [{ name, arguments: args }];

function clean(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[?!.,]+$/g, "")
    // Speech-to-text adds commas: "buka youtube, cari kucing". Clock times keep their minutes: 15:30 -> 15.30.
    .replace(/(\d):(\d{2})\b/g, "$1.$2")
    .replace(/[,;:]+/g, " ")
    .replace(/\b(yt|you tube|yutub|yutube|youtub)\b/g, "youtube")
    .replace(/\b(tolong|dong|donk|ya|yah|deh|sih|please|pls|plis|coba|bisa|bisakah|can you|could you|conversia|hey|hai|halo)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseDuration(t) {
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(detik|dtk|second|seconds|sec|menit|mnt|minute|minutes|min|jam|hour|hours)\b/);
  if (!m) return null;
  const n = parseFloat(m[1].replace(",", "."));
  const unit = m[2];
  const mult = /^(jam|hour)/.test(unit) ? 3600 : /^(menit|mnt|min)/.test(unit) ? 60 : 1;
  return Math.round(n * mult);
}

// What is left of a reminder sentence once the command words and the time are gone: the label.
// "ingetin jam 15.30 rapat" -> "rapat", "ingetin 10 menit lagi minum air" -> "minum air".
function reminderLabel(t) {
  const m = t.match(/\b(?:untuk|buat|to|for)\s+(.+)$/);
  let rest = m ? m[1] : t;
  rest = rest
    .replace(/\b(?:pengingat|ingatkan|ingetin|remind|alarm|bangunin|bangunkan|timer|pasang|setel|set|bikin|buat(?:in|kan)?)\b/g, " ")
    .replace(/\b(?:jam|pukul|at)\s+\d{1,2}(?:[.:]\d{2})?\s*(?:pagi|siang|sore|malam|am|pm)?\b/g, " ")
    .replace(/\b(?:dalam\s+|in\s+)?\d+(?:[.,]\d+)?\s*(?:detik|dtk|seconds?|sec|menit|mnt|minutes?|min|jam|hours?)\b(?:\s+(?:lagi|dari sekarang|from now))?/g, " ")
    .replace(/\b(?:aku|saya|gue|gw|me|besok|tomorrow|nanti|ya|lagi)\b/g, " ")
    .replace(/^\s*(?:untuk|buat|to|for)\b/, " ")
    .replace(/\s+/g, " ")
    .trim();
  return rest && !/^\d/.test(rest) && rest.length <= 80 ? rest : "";
}

const REMIND = /\b(pengingat|ingatkan|ingetin|remind|reminder|alarm|timer|bangunin|bangunkan)\b/;

const PET_WORDS = "kucing|anjing|guguk|meong|kodok|katak|burung|penguin|pinguin|kelinci|bunny";
const PET = new RegExp(`\\b(pet|pets|peliharaan|(?:${PET_WORDS})(?:nya)?|tororo|hijiki|wanko|koharu|haruto|mochi|kero|piyo|pengu|usagi)\\b`);
const PET_NAME = /\b(kucing hitam|kucing putih|anjing mangkuk|anjing|guguk|kodok|katak|burung|penguin|pinguin|kelinci|bunny|tororo|hijiki|wanko|koharu|haruto|mochi|kero|piyo|pengu|usagi)(?:nya)?\b/;
// "putar video kucing", "cari foto burung": about media, not the pets.
const NOT_PET = /\b(video|videonya|lagu|musik|youtube|yt|foto|gambar|cari|search|google)\b/;
const AVATAR_NAMES = /\b(fu ?xuan|ice ?girl|mao|luna|nova|iris|mia|sophia)\b/;

// "video kucing lucu" -> "kucing lucu"; keep "lagu X" so music wins.
const ytQuery = (q) => q.replace(/^(?:video|videonya)\s+/, "").replace(/\s+(?:di|on)\s+youtube$/, "").trim();

function parse(input) {
  const t = clean(input);
  if (!t || t.length > 120) return null;
  let m;

  // Questions go to the LLM, except a few direct ones handled below.
  const isQuestion = /\b(kenapa|mengapa|gimana|bagaimana|apakah|why|how come)\b/.test(t);
  if (isQuestion) return null;

  // Files, conditions and several steps in one sentence go to the brain,
  // which can look at results and chain actions (agent mode).
  if (/\b(file|files|berkas|ringkas|rangkum|ringkasin|rangkumin)\b(?!\s+explorer)/.test(t) || FILE_EXT.test(t)) return null;
  if (/\b(kalau|kalo|jika|if)\b.+\b(di bawah|di atas|kurang dari|lebih dari|habis|sudah|udah|selesai|below|above|under|over)\b/.test(t)) return null;
  if (/\s(terus|lalu|kemudian|habis itu|abis itu|trus|then)\s/.test(t) && !/^(?:buka|open|bukain)\s+(?:youtube|yt)\b/.test(t)) return null;

  // ------------------------------------------------------------ volume ----
  if (VOLUME.test(t) || /^(mute|unmute)$/.test(t)) {
    if (/\b(unmute|nyalain|nyalakan|hidupin|hidupkan|bunyiin)\b/.test(t) && !UP.test(t)) return call("set_mute", { muted: false });
    if (/\b(mute|bisuin|bisukan|matiin|matikan|diamkan|senyapkan|off)\b/.test(t)) return call("set_mute", { muted: true });
    const exact = t.match(new RegExp(`(?:jadi|ke|to|di|set|atur|=)\\s*${NUM}\\s*(%|persen|percent)?`)) || t.match(new RegExp(`(?:volume|suara)\\s*${NUM}\\b`));
    if (exact) return call("set_volume", { level: Math.min(100, Number(exact[1])) });
    if (/\b(maks|max|maksimal|full|penuh|paling (keras|kencang|besar))\b/.test(t)) return call("set_volume", { level: 100 });
    const step = LITTLE.test(t) ? 5 : LOTS.test(t) ? 25 : 10;
    if (DOWN.test(t)) return call("change_volume", { direction: "down", step });
    if (UP.test(t)) return call("change_volume", { direction: "up", step });
  }
  if (/^(mute|bisukan|bisuin|diam)$/.test(t)) return call("set_mute", { muted: true });
  if (/^(putar|play|lanjut(kan|in)?|setel) lagi$/.test(t)) return call("media_control", { action: "play_pause" });
  if (/^(unmute)$/.test(t)) return call("set_mute", { muted: false });

  // ------------------------------------------------------------- media ----
  if (/\b(lagu|musik|music|song|track|video)\b.*\b(berikutnya|selanjutnya|next|skip|lewati)\b|\b(next|skip) (song|track|lagu)\b|^(next|skip|lewati)$/.test(t))
    return call("media_control", { action: "next" });
  if (/\b(lagu|musik|song|track)\b.*\b(sebelumnya|previous|kembali)\b|\b(previous|prev) (song|track)\b|^previous$/.test(t))
    return call("media_control", { action: "previous" });
  if (/^(pause|jeda|play|putar|lanjut|resume|stop)( (lagu|musik|music|video|song|spotify|youtube)(nya)?)?$/.test(t) ||
      /\b(pause|jeda|jedain|hentikan sementara)\b.*\b(lagu|musik|music|video)\b/.test(t) ||
      /\b(putar|play|lanjutkan|lanjutin)\b (lagi )?(lagu|musik|music|video)(nya)?$/.test(t))
    return call("media_control", { action: /^stop/.test(t) ? "stop" : "play_pause" });

  // --------------------------------------------------------- brightness ---
  if (/\b(kecerahan|brightness|layar)\b/.test(t) && /\b(terang\w*|redup\w*|gelap\w*|kecerahan|brightness)\b/.test(t)) {
    const exact = t.match(new RegExp(`${NUM}\\s*(%|persen|percent)?`));
    if (exact) return call("set_brightness", { level: Math.min(100, Number(exact[1])) });
    if (/\b(redup\w*|gelap\w*|dim|kurangi|turunkan|turunin|kecilin)\b/.test(t)) return call("set_brightness", { level: 30 });
    if (/\b(terang\w*|naikkan|naikin|tambah)\b/.test(t)) return call("set_brightness", { level: 90 });
  }

  // -------------------------------------------------------- screenshot ----
  if (/\b(screenshot|screen shot|tangkap layar|ss layar|capture (the )?screen|cekrek layar)\b/.test(t)) return call("take_screenshot");

  // --------------------------------------------------------- lock/desk ----
  if (/\b(kunci|lock)\b.*\b(layar|laptop|komputer|pc|screen|computer)\b|^(lock|kunci)$/.test(t)) return call("lock_screen");
  if (/\b(tampilkan desktop|lihat desktop|show desktop|minimize (semua|all)|kecilkan semua jendela|sembunyikan semua jendela)\b/.test(t)) return call("show_desktop");

  // ----------------------------------------------------------- reminders --
  if (/\b(daftar|list|lihat|cek)\b.*\b(pengingat|reminder|timer)\w*\b|\b(pengingat|reminder|timer)(ku|nya)?\b.*\b(apa (aja|saja)|ada berapa)\b|^(my )?reminders$/.test(t))
    return call("list_reminders");
  m = t.match(/\b(?:batal(?:kan|in)?|hapus|cancel|stop)\b\s+(?:semua\s+|all\s+)?(?:pengingat|reminder|timer)\w*\s*(.*)$/);
  if (m) {
    const all = /\b(semua|all)\b/.test(t) || !m[1];
    const label = m[1].replace(/^(?:untuk|buat|yang|for)\s+/, "").trim();
    return call("cancel_reminder", all && !label ? { all: true } : { label });
  }
  // "ingetin jam 3 sore buat meeting", "ingatkan besok jam 7 pagi olahraga", "remind me at 9 pm to call mom"
  if (/\b(pengingat|ingatkan|ingetin|remind|alarm|bangunin|bangunkan)\b/.test(t)) {
    m = t.match(/\b(?:jam|pukul|at)\s+(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam|am|pm)?\b/);
    if (m) {
      let h = Number(m[1]);
      const min = m[2] ? Number(m[2]) : 0;
      const part = m[3];
      if ((part === "sore" || part === "pm" || (part === "siang" && h < 11) || (part === "malam" && h >= 6)) && h < 12) h += 12;
      if ((part === "pagi" || part === "am") && h === 12) h = 0;
      if (part === "malam" && h === 12) h = 0;
      if (h <= 23 && min <= 59) {
        const args = { time: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` };
        if (/\b(besok|tomorrow)\b/.test(t)) {
          const d = new Date();
          d.setDate(d.getDate() + 1);
          args.date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        }
        const label = reminderLabel(t);
        if (label) args.label = label;
        return call("set_reminder", args);
      }
    }
  }

  // -------------------------------------------------------------- weather --
  if (/\b(cuaca|weather|prakiraan|ramalan cuaca|bakal hujan|mau hujan|hujan (nggak|gak|ga|enggak|tidak))\b/.test(t)) {
    const city = (t.match(/\b(?:di|in)\s+([a-z][a-z .'-]{1,40}?)(?:\s+(?:hari ini|besok|sekarang|today|tomorrow|now))?$/) || [])[1];
    return call("get_weather", { ...(city ? { city: city.trim() } : {}), ...(/\b(besok|tomorrow)\b/.test(t) ? { day: "tomorrow" } : {}) });
  }

  // --------------------------------------------------------------- timer --
  if (/\b(timer|pengingat|ingatkan|ingetin|remind|alarm|setel waktu|hitung mundur)\b/.test(t)) {
    const s = parseDuration(t);
    if (s) {
      const label = reminderLabel(t);
      return call("set_timer", { seconds: s, ...(label ? { label } : {}) });
    }
  }

  // ---------------------------------------------------------------- pets --
  // "keluarin kucing hitam", "panggil kucingnya", "tidurin pet", "simpan wanko"
  // (before power, so "tidurin kucingnya" never sleeps the PC)
  if (PET.test(t) && !NOT_PET.test(t)) {
    const name = (t.match(PET_NAME) || [])[0] || "";
    const action = /\b(simpan|sembunyi(in|kan)?|masuk(in|kan)|pulang(in|kan)?|hilang(in|kan)|usir|hide)\b/.test(t)
      ? "hide"
      : /\b(bangun(in|kan)?|wake)\b/.test(t)
        ? "wake"
        : /\b(tidur(in|kan)?|bobo(in)?|sleep)\b/.test(t)
          ? "sleep"
          : /\b(ke avatar|samperin|mampir|temenin)\b/.test(t)
            ? "visit"
            : /\b(panggil|kesini|ke sini|sini|kemari|come)\b/.test(t)
              ? "come"
              : /\b(lompat|loncat|jump)\b/.test(t)
                ? "jump"
                : /\b(ajak main|main|play)\b/.test(t)
                  ? "play"
                  : /\b(keluar(in|kan)?|munculin|munculkan|tampil(in|kan)|bawa|tambah(in)?|adopsi|pelihara|show)\b/.test(t)
                    ? "show"
                    : null;
    if (action) return call("pet", name ? { action, name } : { action });
  }

  // --------------------------------------------------------------- power --
  // "ingetin 10 menit lagi buat restart" is a reminder, never a power command (handled above or by the brain).
  if (REMIND.test(t)) return null;
  if (/\b(batal(kan|in)?|cancel)\b.*\b(shutdown|matikan|mati|restart)\b/.test(t)) return call("system_power", { action: "cancel_shutdown" });
  if (/\b(sleep|tidurkan|tidurin)\b.*\b(komputer|laptop|pc|computer)?\b/.test(t) && /\b(sleep|tidurkan|tidurin)\b/.test(t)) return call("system_power", { action: "sleep" });
  if (/\b(shutdown|shut down|matikan|matiin)\b.*\b(komputer|laptop|pc|computer)\b|^shutdown$/.test(t)) return call("system_power", { action: "shutdown" });
  if (/\b(restart|reboot|mulai ulang)\b/.test(t)) return call("system_power", { action: "restart" });

  // --------------------------------------------------------------- avatar -
  // "ganti avatar jadi ice girl", "ganti jadi luna", "pakai avatar mia"
  m = t.match(/^(?:ganti(?:in)?|ubah|tukar|switch|change|pakai|pake)\s+(?:avatar(?:nya)?|karakter(?:nya)?|teman(?:nya)?)?\s*(?:jadi|ke|to|dengan|sama|pakai)?\s*(.*)$/);
  if (m && (AVATAR_NAMES.test(m[1]) || /\b(avatar|karakter)\b/.test(t))) {
    // Unknown names still go to change_avatar, which lists the choices.
    const name = (m[1].match(AVATAR_NAMES) || [])[0] || m[1].trim();
    return call("change_avatar", name ? { name } : {});
  }

  // -------------------------------------------------------------- youtube -
  // "buka youtube terus putar X", "putar X", "play X di youtube", "aku mau nonton X"
  m = t.match(
    /^(?:buka(?:in|kan)?|open|ke)\s+(?:web(?:site)?\s+|situs\s+|aplikasi\s+)?youtube\s+(?:(?:terus|trus|lalu|dan|habis itu|then|and)\s+)?(?:putar(?:in|kan)?|puterin|play|setel|tonton|nonton)\s+(.+)$/,
  ) ||
    t.match(/^(?:aku |saya |gue |gw )?(?:mau |pengen |ingin |want to )(?:nonton|tonton|dengerin|denger|dengar|watch|listen to)\s+(.+?)(?:\s+(?:di|on)\s+youtube)?$/) ||
    t.match(/^(?:di|on)\s+youtube\s+(?:putar(?:in|kan)?|puterin|play|setel|tonton)\s+(.+)$/);
  if (m) return call("play_youtube", { query: ytQuery(m[1]) });
  m = t.match(/^(?:putar(?:in|kan)?|puterin|play|setel(?:in)?|tonton|nonton)\s+(.+?)(?:\s+(?:di|on|pakai|pake)\s+(youtube|spotify))?$/);
  if (m && !/^(lagi|lagunya|musiknya|videonya)$/.test(m[1])) {
    if (m[2] === "spotify") return call("open_url", { url: `https://open.spotify.com/search/${encodeURIComponent(ytQuery(m[1]))}` });
    return call("play_youtube", { query: ytQuery(m[1]) });
  }

  // --------------------------------------------------------------- search -
  // "buka (web) youtube (terus) cari X", "buka google lalu cari X"
  m = t.match(
    /^(?:buka(?:in|kan)?|open|ke)\s+(?:web(?:site)?\s+|situs\s+|aplikasi\s+)?(youtube|google)\s+(?:(?:terus|trus|lalu|dan|habis itu|then|and)\s+)?(?:cari(?:in|kan)?|search(?: for)?|putar(?:in|kan)?|puterin|play|setel|tonton)\s+(?:video\s+|lagu\s+)?(.+)$/,
  );
  if (m) return call("web_search", { query: m[2], site: m[1] });
  // "cari video X", "putar lagu X" (no site named) -> YouTube
  m = t.match(/^(?:cari(?:in|kan)?|putar(?:in|kan)?|puterin|play|setel|tonton)\s+((?:video|lagu|trailer|film|mv|klip)\s+.+)$/);
  if (m && !/\b(di|on)\s+google$/.test(t))
    return call("web_search", { query: m[1].replace(/^video\s+/, "").replace(/\s+(?:di|on)\s+youtube$/, ""), site: "youtube" });

  m = t.match(/^(?:cari(?:in|kan)?|search|googling|google)\s+(.+?)\s+(?:di|on|in)\s+youtube$/) ||
          t.match(/^(?:di|on)\s+youtube\s+(?:cari(?:in|kan)?|search(?: for)?)\s+(.+)$/) ||
          t.match(/^(?:cari(?:in|kan)?|search(?: for)?)\s+(?:di\s+)?youtube\s+(.+)$/) ||
          t.match(/^(?:putar|play|puterin|setel)\s+(.+?)\s+(?:di|on)\s+youtube$/) ||
          t.match(/^youtube\s+(.+)$/);
  if (m) return call("web_search", { query: m[1], site: "youtube" });
  m = t.match(/^(?:cari(?:in|kan)?|search(?: for)?|googling|google(?:in)?)\s+(.+?)(?:\s+(?:di|on)\s+google)?$/);
  if (m) return call("web_search", { query: m[1], site: "google" });

  // --------------------------------------------------------------- open ---
  m = t.match(/^(?:buka(?:in|kan)?|bukain|jalankan|jalanin|nyalakan|open|launch|start|run)\s+(?:aplikasi\s+|app\s+|the\s+|web(?:site)?\s+|situs\s+)?(.+)$/);
  if (m) {
    let target = m[1].replace(/\b(sekarang|now|untuk saya|buat aku|buat saya)\b/g, "").trim();
    if (/\bfolder\b/.test(target) || Object.values(FOLDERS).some((re) => re.test(target) && /\bfolder\b/.test(t))) {
      for (const [folder, re] of Object.entries(FOLDERS)) if (re.test(target)) return call("open_folder", { folder });
    }
    if (/^(download|downloads|unduhan)$/.test(target)) return call("open_folder", { folder: "downloads" });
    // Another folder (maybe one the user shared): let the brain find it.
    if (/^folder\b/.test(target)) return null;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(target)) return call("open_url", { url: target });
    if (SITES[target]) return call("open_url", { url: SITES[target] });
    if (target && target.length <= 40) return call("open_app", { name: target });
  }
  m = t.match(/^(?:tutup|close|keluar dari|quit)\s+(?:aplikasi\s+)?(.+)$/);
  if (m && m[1].length <= 40) return call("close_app", { name: m[1] });

  // ---------------------------------------------------------------- info --
  if (/\b(baterai|batre|battery)\b/.test(t)) return call("get_system_status", { topic: "battery" });
  if (/\b(ram|memori|memory)\b.*\b(pakai|terpakai|berapa|usage|used)\b/.test(t)) return call("get_system_status", { topic: "memory" });

  return null;
}

module.exports = { parse };
