# Conversia Desktop

**Avatar Conversia yang hidup di laptopmu.** Ajak ngobrol pakai suara atau ketik,
dan dia bisa langsung mengurus PC kamu: kecilin suara, putar video YouTube, pasang
timer, cek baterai, ambil screenshot, dan banyak lagi.

Aplikasi ini hanya berisi Conversia Assistant (avatar + pengaturannya), bukan
seluruh website Conversia.

<p>
  <img src="assets/thumbs/fuxuan.webp" width="72" alt="Fu Xuan" />
  <img src="assets/thumbs/icegirl.webp" width="72" alt="Ice Girl" />
  <img src="assets/thumbs/mao_pro.webp" width="72" alt="Mao" />
  <img src="assets/thumbs/real_luna.webp" width="72" alt="Luna" />
  <img src="assets/thumbs/real_nova.webp" width="72" alt="Nova" />
  <img src="assets/thumbs/real_iris.webp" width="72" alt="Iris" />
  <img src="assets/thumbs/girl6.webp" width="72" alt="Mia" />
  <img src="assets/thumbs/girl3.webp" width="72" alt="Sophia" />
</p>

📄 Dokumentasi: [CHANGELOG](CHANGELOG.md) · [Daftar perintah](docs/PERINTAH.md) · [Roadmap](docs/ROADMAP.md)

## ⬇️ Download

**[Download Conversia Desktop untuk Windows](../../releases/latest)**

1. Unduh `Conversia-Desktop-Setup-<versi>.exe` dari halaman Releases.
2. Jalankan installer-nya. Kalau muncul **"Windows protected your PC"**, klik
   **More info → Run anyway**. Peringatan ini muncul karena installer belum
   ditandatangani sertifikat code-signing, bukan karena berbahaya.
3. Avatar muncul di pojok layar. Klik kanan ikon Conversia di tray → **Masuk**,
   lalu login dengan akun Google Conversia kamu.
4. Klik avatarnya atau tombol mic, lalu ajak bicara.

Persyaratan: Windows 10/11 64-bit, koneksi internet, mikrofon (opsional).

## ✨ Yang bisa dilakukan

| Kategori | Contoh perintah |
|---|---|
| 🔊 Suara & media | "kecilin suaranya", "volume 30", "mute", "lagu berikutnya", "pause" |
| ▶️ YouTube | "putar lagu tulus" (langsung diputar), "cari kucing lucu di youtube", "buka yt, cari tutorial excel" |
| 🌐 Web & aplikasi | "buka google", "buka notepad", "buka whatsapp", "putar hindia di spotify" |
| 🎭 Avatar | "ganti jadi Ice Girl", "ganti avatar" (buka pilihan) |
| ⏱️ Produktivitas | "pasang timer 10 menit", "ingetin jam 3 sore buat meeting", "pengingat apa aja", "catat beli susu", "screenshot layar" |
| 🌦️ Cuaca | "cuaca di bandung", "besok hujan nggak" |
| 💻 Info sistem | "baterai tinggal berapa?", "jam berapa sekarang?" |
| 🔒 Daya | "kunci layar", "sleep", "matikan komputer" (selalu minta konfirmasi dulu) |
| 📁 Folder | "cari file proposal", "baca catatan.txt lalu ringkas" (folder yang kamu bagikan) |
| 🧠 Beberapa langkah | "cari file laporan terus ringkas isinya" |
| 💬 Ngobrol bebas | Tanya apa saja, avatar menjawab dengan suara dan gerak bibir |

Perintah PC yang umum dijalankan langsung di laptop, jadi tetap jalan walau
koneksi ke server sedang lambat.

## ⚙️ Bisa diatur sendiri

Semua ada di Tray → Pengaturan, dan semuanya punya default yang langsung jalan:

| Bagian | Pilihan |
|---|---|
| Suara avatar | Conversia Cloud (default), ElevenLabs, Fish Audio, OpenAI, suara Windows (offline) |
| Pengenal suara | Conversia Cloud (default), ElevenLabs Scribe, OpenAI |
| Otak AI | Conversia Cloud (default), OpenAI, Anthropic Claude, Google Gemini, OpenRouter, **Ollama / LM Studio (lokal, offline)**, server OpenAI-compatible |
| Kepribadian | Nama avatar, panggilan, gaya Ceria / Kalem / Profesional / tulis sendiri |
| Agent | Tugas beberapa langkah, batas langkah, kemampuan yang boleh dipakai |
| Folder | Folder yang boleh dibaca atau diubah avatar |
| Saat tidak dipakai (1.4) | Selalu tampil (default), Tidur (redup + "zZz"), atau Sembunyi setelah 15 detik sampai 30 menit; notifikasi lewat avatar atau Windows; tombol pintas tampilkan/sembunyikan (Alt+Shift+C) |

Dengan otak AI dan suara dari penyedia sendiri, aplikasi bisa dipakai tanpa akun Conversia.
Dengan Ollama atau LM Studio, obrolan tidak keluar dari laptop.

## 🎭 8 avatar

Sama persis dengan halaman [conversia.digital/assistant](https://conversia.digital/assistant):

- **Anime 2D**: Fu Xuan, Ice Girl, Mao
- **Conversia 3D** (white dress): Luna, Nova, Iris
- **Ready Player Me**: Mia, Sophia

Cara ganti: klik kanan avatar → **Ganti avatar**, tombol 👤 di bawah avatar, Tray →
**Ganti avatar**, Pengaturan, atau bilang "ganti jadi Luna". Mao sudah ikut di
installer; avatar lain diunduh sekali saat pertama dipilih, lalu bisa offline.

### Efek & bahasa (1.3)

Avatar ikut bergoyang saat laptop memutar musik, menampilkan bar volume dan judul lagu
YouTube, dan mulutnya bergerak saat bicara. Kedua efek bisa dimatikan di Pengaturan →
Avatar → Efek. Bahasa: Indonesia, English, 中文, 日本語, 한국어.

### Gratis vs paket

Aplikasi, perintah PC, API key sendiri, dan AI lokal (Ollama, LM Studio) **gratis**.
Kuota paket hanya dipakai untuk Conversia Cloud (otak AI, agent, suara): Gratis 300
pesan + 10 menit/bulan, Plus Rp 59rb, Pro Rp 149rb, top-up Rp 25rb. Pemakaian terlihat
di Pengaturan → Akun; beli di app.conversia.digital/billing.

### Sama dengan versi web

Setelah masuk, avatar, suara Conversia (gaya, jenis, dibacakan atau tidak), bahasa, dan kepribadian tersimpan di akun Conversia.
Versi web di **app.conversia.digital/chat/assistant** memakai pengaturan yang sama: ganti di satu
tempat, yang lain ikut (desktop mengecek tiap 2 menit dan saat Pengaturan dibuka). Tombol pintas,
ukuran avatar, posisi jendela, alamat server, API key, otak AI, dan folder tetap per PC.

## 🔐 Privasi & keamanan

- Efek musik membaca suara yang keluar di speaker dan menganalisisnya di laptop saja.
  Suara itu tidak direkam dan tidak dikirim.

- Login memakai akun Google lewat browser biasa. Token disimpan terenkripsi
  dengan Windows (`safeStorage`).
- Mikrofon hanya aktif saat kamu menekan tombol mic atau mengklik avatar.
- Shutdown, restart, sleep, dan menimpa file meminta konfirmasi dulu.
- Cuaca: hanya nama kota yang dikirim ke Open-Meteo (gratis, tanpa akun). Pengingat
  disimpan di laptop (`reminders.json`), tidak dikirim ke mana pun.
- API key penyedia lain disimpan terenkripsi di laptop (`secrets.bin`), tidak pernah
  dikirim ke server Conversia, dan Pengaturan hanya menampilkan 4 karakter terakhirnya.
- Avatar hanya bisa membuka folder yang kamu bagikan; jalur di luar folder itu ditolak.
- Riwayat obrolan (16 pesan terakhir) disimpan di laptop selama 7 hari; bisa diubah
  atau dihapus di Pengaturan → Privasi.
- Aplikasi tidak membuka port tetap di PC. Saat login, port acak di
  `127.0.0.1` dibuka beberapa detik untuk menerima token, lalu ditutup.

---

## 🛠️ Untuk developer

```bash
npm install
npm start          # jalankan app
npm run dev        # dev + DevTools untuk jendela avatar
npm run dist       # installer -> release/Conversia-Desktop-Setup-<versi>.exe
npm run icons      # buat ulang ikon dari assets/icon.png
```

Server default ada di `config.default.json`:

| | URL |
|---|---|
| Backend | `https://api.conversia.digital` |
| Sumber file avatar | `https://app.conversia.digital` |

Pengguna bisa mengubahnya di Tray → Pengaturan (misalnya ke server staging atau
localhost untuk development).

### Struktur

| Bagian | File |
|---|---|
| Jendela avatar transparan (Live2D, 3D three.js, lip-sync, mata mengikuti kursor) | `src/renderer/companion/` |
| Katalog & unduhan avatar | `src/main/avatars.js` |
| Perintah cepat offline ("kecilin suara", "buka notepad") | `src/main/intents.js` |
| Loop asisten + agent (beberapa langkah, riwayat) | `src/main/assistant.js` |
| Daftar tool + kemampuan, prompt kepribadian | `src/main/brain/tools.js`, `src/main/brain/prompt.js` |
| Otak AI: Conversia (`POST /api/desktop/assistant`) atau langsung (OpenAI-compatible, Anthropic) | `src/main/providers/llm.js` |
| Suara: ElevenLabs, Fish Audio, OpenAI, Conversia, Windows | `src/main/providers/voice.js` |
| API key terenkripsi | `src/main/secrets.js` |
| Skill folder (sandbox) | `src/main/skills/files.js` |
| Eksekusi di PC (PowerShell persisten + Core Audio C#) | `src/main/skills/` |
| Login Google (loopback 127.0.0.1, fallback jendela login) | `src/main/auth.js` + backend `AuthController.js` |
| Speech-to-text / text-to-speech Conversia | `POST /api/desktop/stt`, `POST /api/desktop/tts` |
| Pengaturan (8 bagian, simpan otomatis, skema versi 3) | `src/renderer/settings/`, `src/main/settings.js` |
| Sinkron pengaturan dengan web (`GET/PUT /api/assistant/settings`) | `src/main/sync.js` + backend `AssistantSettingsController.js` |

Tool PC di `src/main/brain/tools.js` adalah salinan `DESKTOP_TOOLS` di
`Conversia-Backend/controller/DesktopAssistantController.js`; jaga keduanya tetap sama.
Aplikasi 1.2+ mengirim daftar tool-nya sendiri ke backend (`tools`), plus `tool_rounds`
dan `agent: true` untuk tugas beberapa langkah.

### Uji cepat

```bash
npx electron . --selftest=<folder-output>
```

Menyimpan screenshot jendela avatar dan pengaturan, lalu mencetak hasil beberapa
skill. Profil yang dipakai terpisah dari profil asli. Opsi:

- `SELFTEST_AVATARS=fuxuan,real_luna`: unduh, pasang, dan potret avatar itu.
- `SELFTEST_ASK="ganti jadi Ice Girl|putar lagu tulus"`: jalankan kalimat lewat asisten.
- `SELFTEST_SETTINGS='{"llmProvider":"custom",...}'`: pengaturan untuk kalimat di atas
  (misalnya otak AI tiruan di localhost untuk menguji loop agent).
- `SELFTEST_TABS=1`: potret setiap bagian Pengaturan.
- `SELFTEST_IDLE=17000`: tunggu sekian ms, laporkan status tidur/sembunyi avatar, lalu jalankan timer 2 detik dan laporkan notifikasinya lewat avatar atau Windows (`idle.png`, `notify.png`).
- `SELFTEST_SETTINGS_JS=<file.js>`: jalankan skrip di jendela Pengaturan dan cetak hasilnya.

### Rilis versi baru

1. Naikkan `version` di `package.json`, tulis perubahannya di `CHANGELOG.md`, lalu `npm run dist`.
2. Buat release baru di GitHub (tag `v<versi>`) dan lampirkan
   `release/Conversia-Desktop-Setup-<versi>.exe`.
3. Landing memakai `NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL` untuk tombol download.

Installer ~130 MB (sebagian besar runtime Electron) dan belum ditandatangani.
Untuk menghilangkan peringatan SmartScreen, tandatangani dengan sertifikat
code-signing.

## Lisensi

© Conversia. Hak cipta dilindungi. Model Live2D sampel mengikuti
[Live2D Free Material License](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html).
