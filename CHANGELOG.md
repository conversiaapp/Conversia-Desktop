# Changelog Conversia Desktop

Semua perubahan penting dicatat di sini. Format: versi terbaru di atas.

## 1.6.0 — 28 Desember 2026 (installer sudah dibangun, belum di-upload)

### Kerapian (lanjutan, setelah installer 1.6.0 dibangun)
- Ikon dan menu tray pindah ke `src/main/tray.js`; `main.js` 701 → 653 baris. Isi menu, urutan dan
  aksinya sama. Perubahan ini **belum ada di installer 1.6.0** (tidak mengubah perilaku, jadi
  installer tidak perlu dibangun ulang sekarang).
- `test/tray.test.js` (5 tes, Electron tiruan, tidak menyentuh file pengaturan asli): urutan menu,
  setiap item memanggil aksi yang benar, tooltip dan Keluar saat login, submenu pet (tambah, batas,
  simpan semua, Atur pet). Selftest Electron: aplikasi menyala, "keluarin kodok" dan "simpan semua
  pet" lewat jalur tray tanpa error.

### Tes
- `npm test`: 27 tes `node:test` untuk `intents.js` (25 kalimat → aksi, termasuk "putar video
  kucing" tetap YouTube dan "tidurin laptop" tetap PC sleep), nama pet → id, dan katalog 10 pet
  (file model dan preview ada).
- `lottie-web` pindah ke devDependencies supaya tidak ikut `node_modules` installer.
- `release/Conversia-Desktop-Setup-1.6.0.exe` (137 MB, belum ditandatangani). Isinya dicek: tanpa
  `node_modules`, 5 file Lottie baru, `lottie_canvas.min.js`, `ipc.js` ada, `selftest.js` tidak ada.


### 5 pet baru, total 10
- **Mochi** (anjing), **Kero** (kodok), **Piyo** (burung), **Pengu** (penguin), **Usagi** (kelinci):
  emoji animasi Noto dari Google, gaya kartun bulat. Gratis untuk komersial dengan kredit
  (CC BY 4.0), kreditnya ada di Pengaturan → Pet dan `assets/pets/LICENSE.md`.
- File Lottie (vektor, 80-140 KB per hewan, total sekitar 560 KB) diputar dengan `lottie-web`
  (MIT, `assets/vendor/lottie_canvas.min.js`, disalin oleh `npm run vendor`).
- Semua tingkah pet lama berlaku: jalan, lompat, berbalik, kejar kursor, dielus, dilempar,
  mampir ke avatar, joget, kaget. Kero, Piyo dan Usagi bergerak melompat. Kecepatan animasi
  mengikuti mode (lebih cepat saat lari) dan berhenti saat tidur.
- Perintah baru: "keluarin kodok", "tambahin burung", "tidurin penguinnya", "panggil Usagi".
  "Anjing" sekarang berarti Mochi; Wanko dipanggil "Wanko" atau "anjing mangkuk".
- Kalimat yang menyebut video, lagu, YouTube, foto, gambar atau cari tidak lagi dianggap perintah
  pet ("putar video kucing" tetap memutar YouTube).
### Kerapian
- Langkah selftest opsional (`SELFTEST_PETS`, `SELFTEST_ASK`, `SELFTEST_IDLE`, dll.) pindah dari
  `main.js` ke `selftest.js`, yang tidak ikut installer.
- Semua handler IPC (jendela avatar dan Pengaturan) pindah ke `src/main/ipc.js`; `main.js` memberi
  jendela dan hotkey lewat getter. `main.js` 1.068 → 701 baris. Urutan handler dan pengecekan
  pengirim tidak berubah. Dites lewat selftest: get, save (kunci tak dikenal ditolak), pet, avatar,
  billing, perintah, timer.
- Selftest: gagal mengambil gambar Pengaturan (`UnknownVizError` dari GPU, kadang terjadi) tidak lagi
  menghentikan langkah lain.

- Dites: selftest membuka kelima pet (ukur bentuk, berdiri di dasar, lompat, tidur), 10 kartu di
  Pengaturan termuat, 17 kalimat perintah.

## 1.5.0 — 28 Desember 2026

### Pet desktop
- Pet baru yang jalan-jalan di atas taskbar, terpisah dari avatar: **Tororo** (kucing putih),
  **Hijiki** (kucing hitam), **Wanko** (anjing di mangkuk), **Koharu** dan **Haruto** (chibi).
  Model sampel resmi Live2D bergaya anime, sudah ikut terpasang (sekitar 7 MB), tanpa unduhan.
- Pilih sampai 3 di tab baru **Pengaturan → Pet**, atau di tray → **Pet**. Ada ukuran pet dan
  saklar Mengejar kursor, Tidur saat laptop tidak dipakai, Mampir ke avatar.
- Tingkah laku: jalan, lari, merapikan bulu, duduk, lompat; mengejar kursor lalu menerkam;
  kejar-kejaran antar pet; mampir dan duduk di samping avatar; tidur setelah 2 menit tidak
  dipakai; joget saat musik diputar; kaget saat timer atau pengingat berbunyi.
- Interaksi: klik atau gosok untuk mengelus (hati, jumlah elusan tersimpan); tarik dan lempar
  (memantul lalu pusing); klik kanan untuk menu.
- Perintah: "keluarin kucing hitam", "panggil kucingnya", "tidurin Wanko", "simpan semua pet".
  Otak AI juga bisa memakai tool `pet`. "Tidurin kucingnya" tidak membuat PC sleep.
- Detail dan ide berikutnya: `docs/PETS.md`. Lisensi model: `assets/pets/LICENSE.md`.

### Balon chat
- Balon chat sekarang muncul tepat di atas kepala karakter, bukan di ujung atas jendela. Posisinya ikut karakter masing-masing: topi Mao, rambut Luna, dan seterusnya.
  - Live2D: driver membaca piksel yang benar-benar tergambar di jalur tengah (`headTop()` di `avatar-live2d.js`). Asap, kilau, dan properti di samping seperti tongkat tidak ikut dihitung.
  - 3D: puncak bounding box model diproyeksikan ke layar (`headTop()` di `avatar-3d.js`).
  - Balon yang terlalu panjang untuk muat di atas kepala tetap mentok di atas jendela dan boleh menutupi sedikit rambut.
  - Posisi dihitung ulang saat balon muncul, saat jendela di-resize, dan saat avatar ganti.

### Mikrofon
- Kalau mikrofon tidak bisa dipakai, avatar sekarang bilang sebabnya dan memberi tombol:
  - **Diblokir Windows**: tombol **Buka pengaturan mikrofon** membuka Pengaturan Windows → Privasi → Mikrofon (`ms-settings:privacy-microphone`). Nyalakan "Izinkan aplikasi desktop mengakses mikrofon", lalu tekan **Coba lagi**. Tidak perlu restart aplikasi.
  - **Tidak ada mikrofon**: tombol **Buka pengaturan suara**.
  - **Dipakai aplikasi lain** (Zoom, Discord): minta ditutup dulu, lalu **Coba lagi**.
- Aplikasi tidak bisa menyalakan izin mikrofon sendiri: Windows hanya mengizinkan user yang menggeser saklarnya. Status izin dibaca lewat `systemPreferences.getMediaAccessStatus("microphone")`.

## 1.4.0 — 27 Desember 2026

### Avatar saat tidak dipakai
- Pengaturan → Avatar → **Saat tidak dipakai**: pilih **Selalu tampil** (default, seperti
  sebelumnya), **Tidur**, atau **Sembunyi**.
- **Tidur**: setelah 15 detik sampai 30 menit tanpa dipakai (default 1 menit), avatar
  meredup di tempatnya, berhenti melirik kursor, dan muncul "zZz". Avatar bangun saat
  mouse diarahkan ke avatar, ada notifikasi, atau kamu bicara/mengetik.
- **Sembunyi**: avatar pergi dari layar setelah waktu yang sama. Panggil lagi lewat
  tombol pintas, klik ikon tray, atau notifikasi.
- Avatar tidak tidur saat sedang bicara, mendengarkan, mengerjakan perintah, saat kolom
  ketik terbuka, atau saat balon pesan masih tampil.

### Notifikasi lewat avatar
- Timer ("ingetin 10 menit lagi minum air") sekarang muncul di **balon avatar**: avatar
  bangun atau muncul, melambai, balonnya bergoyang dengan cahaya biru, dan pesannya
  dibacakan.
- Bisa dimatikan (Pengaturan → Avatar → "Notifikasi lewat avatar"): notifikasi lalu
  memakai notifikasi Windows biasa dan avatar tetap tidur/sembunyi. Klik notifikasinya
  untuk memunculkan avatar.

### Tombol pintas tampilkan / sembunyikan avatar
- Tombol pintas baru, terpisah dari tombol bicara: **Alt+Shift+C** (default). Ubah atau
  kosongkan di Pengaturan → Akun & aplikasi. Kalau tombolnya bentrok dengan tombol bicara
  atau aplikasi lain, Pengaturan memberi tahu.
- Menu tray menampilkan kedua tombol pintas yang aktif.

### Fase 3, bagian 1: pengingat, cuaca, istirahat
- **Pengingat di jam tertentu**: "ingetin jam 3 sore buat meeting", "ingatkan besok jam 7
  pagi olahraga", "remind me at 9 pm to call mom". Lihat dengan "pengingat apa aja",
  batalkan dengan "batalin pengingat meeting" atau "hapus semua pengingat".
- **Timer dan pengingat tetap jalan setelah restart.** Disimpan di laptop
  (`reminders.json`). Yang jatuh tempo saat aplikasi tertutup disampaikan saat aplikasi
  dibuka ("Tadi jam 15.00 kamu minta diingatkan: meeting"), kecuali sudah lewat lebih
  dari 12 jam.
- Kalimat timer tanpa "untuk/buat" sekarang tetap dapat label: "ingetin 10 menit lagi
  minum air" → "Waktunya: minum air!".
- **Cuaca**: "cuaca di bandung", "cuaca hari ini", "besok hujan nggak". Dari Open-Meteo,
  gratis tanpa API key; hanya nama kota yang dikirim. Kota default di Pengaturan → Avatar
  → Pengingat & info.
- **Ingatkan istirahat** (default mati): tiap 30 menit sampai 2 jam pemakaian tanpa jeda
  5 menit, avatar mengajak istirahat (regangkan badan, istirahatkan mata, minum).
- **Sapaan sesuai waktu**: "Selamat pagi/siang/sore/malam" saat aplikasi dibuka.
- Otak AI (Conversia Cloud, OpenAI, Claude, dll.) juga bisa memakai pengingat, daftar,
  batal, dan cuaca, karena daftar alat dikirim dari desktop.

### Perbaikan keamanan perintah
- Kalimat pengingat yang mengandung kata daya ("ingetin 10 menit lagi buat restart")
  dulu bisa dibaca sebagai perintah restart. Sekarang selalu jadi pengingat; perintah
  daya juga tetap meminta konfirmasi.

### Lainnya
- Menu tray: **Buka Conversia Assistant di web** (app.conversia.digital/assistant), halaman
  Assistant yang baru (belajar, bikin konten, main, streaming). Desktop hanya berisi
  Assistant; Conversia Business tetap di web.
- Klik ikon tray sekarang selalu menampilkan/menyembunyikan avatar dan membangunkannya.

## 1.3.0 — 27 Desember 2026

### Avatar ikut menikmati musik
- Saat laptop memutar lagu atau YouTube, avatar **bergoyang mengikuti ketukan**, muncul
  equalizer kecil, dan not musik ♪ melayang di ketukan kuat.
- Musik dikenali dari suara yang keluar di speaker (loopback). Suaranya dianalisis di
  laptop saja, tidak direkam dan tidak dikirim ke mana pun. Suara avatar sendiri dan
  suaramu saat bicara tidak dihitung.
- Bisa dimatikan: Pengaturan → Avatar → Efek → "Ikut menikmati musik".

### Bar volume dan info lagu
- Saat avatar mengubah volume, muncul **bar volume** yang bergerak dari nilai lama ke
  nilai baru (ada tampilan khusus untuk mute).
- Saat memutar YouTube, muncul kartu "Memutar di YouTube" dengan judul lagunya.
  Play, pause, next, dan previous menampilkan chip kecil.
- Bisa dimatikan: Pengaturan → Avatar → Efek → "Tampilkan bar volume dan lagu yang diputar".

### Mulut avatar anime bergerak saat bicara
- Mulut Live2D (Mao, Fu Xuan, Ice Girl, dll.) membuka-menutup mengikuti suara, baik
  suara Conversia Cloud, ElevenLabs, Fish Audio, OpenAI, maupun suara Windows. Gerakannya
  dihaluskan supaya tidak patah-patah.

### 5 bahasa
- Bahasa: **Indonesia, English, 中文, 日本語, 한국어** (Pengaturan → Suara → Bahasa).
- Avatar membalas dalam bahasa yang kamu pakai. Pengucapan suara Conversia Cloud dan
  OpenAI mengikuti bahasanya. Suara Windows memilih suara yang sesuai bahasa kalau
  terpasang di Windows.

### Paket & pemakaian AI
- Pengaturan → Akun sekarang menampilkan **paket**, kuota pesan AI dan menit suara bulan
  ini, saldo top-up, dan grafik pemakaian harian. Tombol **Upgrade / Kelola paket**
  membuka app.conversia.digital/billing.
- Kalau kuota Conversia Cloud habis, avatar memberi tahu dan menampilkan tombol
  **Lihat paket**. Perintah PC tetap jalan. API key sendiri dan Ollama tetap gratis.

### Perbaikan
- **Izin mikrofon selalu ditolak** di beberapa kondisi: pemeriksaan asal halaman salah
  membaca alamat `conversia-app://`. Sudah diperbaiki.

## 1.2.0 — 27 Desember 2026 (Fase 2)

### Pengaturan baru, 8 bagian
Jendela Pengaturan dirombak: lebih lebar, ada menu di kiri, dan **setiap perubahan
langsung tersimpan** (tidak ada tombol Simpan lagi). Semua pengaturan punya default
yang langsung jalan.

| Bagian | Isi |
|---|---|
| Avatar | Pilih 8 avatar, ukuran, **mata ikut kursor**, **kunci posisi** |
| Suara | Penyedia suara avatar dan pengenal suara, kecepatan bicara, volume, tombol **Tes suara** |
| Otak AI | Pilih LLM cloud atau lokal, API key, model, **Tes otak AI**, cadangan ke Conversia |
| Kepribadian | Nama avatar, panggilan untukmu, gaya bicara (Ceria, Kalem, Profesional, atau tulis sendiri) |
| Agent & kemampuan | Mode agent, batas langkah, konfirmasi aksi berisiko, nyala/mati per kemampuan |
| Folder | Folder yang boleh dipakai avatar, baca saja atau boleh diubah |
| Privasi | Ringkasan ke mana data pergi, lama riwayat obrolan, hapus riwayat, kembalikan semua pengaturan |
| Akun & aplikasi | Login, tombol pintas, jalan saat Windows mulai, alamat server |

### Suara: pilih penyedianya sendiri
- **Suara avatar**: Conversia Cloud (default), **ElevenLabs**, **Fish Audio**, **OpenAI**,
  atau **suara Windows** (offline, gratis).
  - ElevenLabs: pilih suara dari akunmu (tombol "Muat suara"), model Flash v2.5 /
    Multilingual v2 / Turbo v2.5.
  - Fish Audio: isi Reference ID suara dari fish.audio, model S1 / Speech 1.6 / 1.5.
  - OpenAI: 6 pilihan suara.
- **Pengenal suara** (saat kamu bicara): Conversia Cloud (default), **ElevenLabs Scribe**,
  atau **OpenAI**. Dengan penyedia sendiri, perintah suara bisa dipakai tanpa login.
- Kalau penyedia pilihan gagal, avatar memakai suara Conversia (saat login), lalu suara Windows.

### Otak AI: cloud atau lokal
- Pilihan: **Conversia Cloud** (default, tanpa API key), **OpenAI**, **Anthropic Claude**,
  **Google Gemini**, **OpenRouter**, **Ollama** (lokal), **LM Studio** (lokal), atau
  **server kustom** yang kompatibel dengan API OpenAI (vLLM, LocalAI, Groq, dll.).
- Model default: gpt-4o-mini, claude-haiku-5-5, gemini-2.5-flash, openai/gpt-4o-mini,
  qwen2.5:7b (Ollama). Tombol **Muat daftar** mengambil daftar model dari penyedia.
- Dengan Ollama atau LM Studio, obrolan tidak keluar dari laptop.
- Dengan otak AI sendiri, ngobrol bebas bisa dipakai tanpa akun Conversia.
- **Cadangan**: kalau otak pilihan gagal (Ollama belum jalan, kuota habis), Conversia Cloud
  menjawab (bisa dimatikan).

### Agent: tugas beberapa langkah
- Avatar bisa mengerjakan permintaan beberapa langkah: menjalankan aksi, melihat hasilnya,
  lalu lanjut. Contoh: "cari file laporan lalu ringkas isinya".
- Batas langkah per permintaan (default 6, bisa 1–12). Kalau otak AI mengulang aksi yang
  sama, avatar berhenti.
- Jalan dengan semua otak AI, termasuk Conversia Cloud.

### Folder lokal
- Bagikan folder di bagian **Folder**. Avatar bisa: melihat isi folder, mencari file
  berdasarkan nama, membaca file teks (txt, md, csv, json, kode, ±8.000 karakter),
  menulis atau menambah isi file teks, dan membuka file.
- Avatar **tidak bisa** melihat folder lain. Jalur yang keluar dari folder (`..`, drive
  lain) ditolak.
- Folder "baca saja" tidak bisa diubah. Menimpa file selalu ditanyakan dulu (kalau
  "Tanya dulu untuk aksi berisiko" nyala).

### Kemampuan bisa dimatikan
Media, Web, Aplikasi, Kontrol PC, Folder, dan Daya bisa dimatikan satu per satu. Yang mati
tidak ditawarkan ke otak AI, dan kalau diminta lewat perintah cepat avatar bilang
kemampuannya sedang dimatikan.

### Kepribadian ikut ke web
Nama avatar, panggilan, dan gaya bicara tersimpan di akun dan dipakai juga oleh web app
(app.conversia.digital/chat/assistant).

### Riwayat obrolan
16 pesan terakhir sekarang diingat walau aplikasi ditutup, selama 7 hari (bisa: tidak
disimpan, 1, 7, atau 30 hari). Disimpan di laptop saja (`history.json` di folder data
aplikasi). Bisa dihapus dari Pengaturan → Privasi.

### Keamanan API key
- API key disimpan **terenkripsi dengan Windows** (`safeStorage`, file `secrets.bin`).
- Tidak pernah dikirim ke server Conversia dan tidak ikut sinkron ke web.
- Jendela Pengaturan hanya bisa menulis key; yang ditampilkan cuma 4 karakter terakhir.

### Backend (Conversia-Backend)
- `POST /api/desktop/assistant` menerima `tools` (daftar tool dari aplikasi),
  `tool_rounds` (semua langkah agent), `agent: true`, dan `context.persona` /
  `context.notes`. Jawaban berisi `agent: true`. Aplikasi lama (1.0/1.1) tetap jalan
  seperti sebelumnya.
- `/api/assistant/settings` menyimpan juga `personality`, `customPersona`,
  `assistantName`, `userNickname`.

### Catatan
- Pengaturan lama otomatis dipindah ke skema baru (versi 3). Yang mematikan "suara
  Conversia" di 1.1 otomatis memakai suara Windows.

## 1.1.0 — 27 Desember 2026 (Fase 1)

### Avatar: 8 karakter, sama dengan landing
- Pilihan avatar sekarang **8 karakter** seperti di [conversia.digital/assistant](https://conversia.digital/assistant),
  dengan urutan yang sama:
  - Anime 2D: Fu Xuan, Ice Girl, Mao
  - Conversia 3D: Luna, Nova, Iris
  - Ready Player Me: Mia, Sophia
- Gambar pilihan avatar memakai gambar dari landing (sepinggang, tinggi sama).
- **Perbaikan nama:** di 1.0, Luna dan Nova tertukar. Sekarang Luna = rambut panjang,
  Nova = rambut dicepol, sama dengan landing. Kalau kamu sudah pernah mengunduh salah
  satunya, aplikasi mengunduh ulang model yang benar.
- Rambut avatar Conversia 3D tidak lagi berkilau abu-abu.
- Avatar lama yang sudah tidak ada (Shizuku, Nicole, Amelia, Rani, dll.) otomatis
  diganti ke Mao.

### Ganti avatar lebih gampang
- Klik kanan avatar → **Ganti avatar** (submenu 8 karakter, ukuran unduhan ditampilkan).
- Tombol baru 👤 di bawah avatar membuka pilihan yang sama.
- Tray → **Ganti avatar**.
- Lewat suara: "ganti jadi Ice Girl", "pakai avatar Mia", "ganti avatar" (membuka pilihan).
- Saat pertama kali dibuka, avatar menawarkan tombol **Pilih avatar**.
- Progres unduhan tampil di bawah avatar ("Mengunduh Luna 40%").

### Hanya fitur Assistant
- Jendela website Conversia lengkap **dihapus** dari aplikasi desktop. Aplikasi hanya
  berisi avatar dan pengaturannya.
- Klik dua kali ikon tray sekarang membuka **Pengaturan**.
- Kolom "Alamat aplikasi web" di Pengaturan diganti nama jadi "Sumber file avatar"
  (alamat tempat file avatar diunduh).

### YouTube
- **"Putar X" langsung memutar video teratas**, bukan cuma membuka halaman pencarian.
  Contoh: "putar lagu tulus", "play baby shark", "tonton trailer avengers",
  "aku mau nonton kucing lucu".
- Pencarian YouTube dikenali dalam lebih banyak bentuk kalimat:
  - pakai koma dari hasil suara: "Buka YouTube, cari video kucing."
  - singkatan: "buka yt cari kucing"
  - "di youtube cari kucing", "search youtube kucing", "cari di youtube kucing"
- "Putar X di Spotify" membuka pencarian Spotify.
- "Putar lagi" melanjutkan media yang di-pause.

### Backend (Conversia-Backend)
- Tool baru untuk LLM: `play_youtube` dan `change_avatar` (juga tersedia di versi web).

### Untuk developer
- `selectAvatar()` di `src/main/main.js` jadi satu-satunya jalan untuk mengganti avatar
  (menu, Pengaturan, suara, sinkron dari web).
- Self-test: `SELFTEST_ASK="kalimat 1|kalimat 2"` menjalankan kalimat lewat asisten.
- Dihapus: `src/preload/webapp.js` (polyfill suara untuk website), thumbnail PNG lama.

## 1.0.0 — 24 Desember 2026
- Rilis pertama: avatar Live2D/3D transparan di desktop, perintah suara dan ketik,
  kontrol PC (volume, kecerahan, aplikasi, web, folder, screenshot, timer, catatan,
  kunci layar, daya), login Google, 28 avatar.
- 26 Desember: pengaturan avatar, suara, dan bahasa tersinkron dengan versi web
  (`/api/assistant/settings`).
