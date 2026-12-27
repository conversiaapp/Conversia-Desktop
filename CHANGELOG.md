# Changelog Conversia Desktop

Semua perubahan penting dicatat di sini. Format: versi terbaru di atas.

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
