# Changelog Conversia Desktop

Semua perubahan penting dicatat di sini. Format: versi terbaru di atas.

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
