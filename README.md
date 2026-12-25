# Conversia Desktop

**Avatar Conversia yang hidup di laptopmu.** Ajak ngobrol pakai suara atau ketik,
dan dia bisa langsung mengurus PC kamu: kecilin suara, buka YouTube, pasang
timer, cek baterai, ambil screenshot, dan banyak lagi.

<p>
  <img src="assets/thumbs/mao_pro.png" width="72" alt="Mao" />
  <img src="assets/thumbs/real_luna.png" width="72" alt="Luna" />
  <img src="assets/thumbs/girl1.png" width="72" alt="Avatar 3D" />
  <img src="assets/thumbs/real_nova.png" width="72" alt="Nova" />
  <img src="assets/thumbs/fuxuan.png" width="72" alt="Fu Xuan" />
  <img src="assets/thumbs/real_iris.png" width="72" alt="Iris" />
  <img src="assets/thumbs/girl5.png" width="72" alt="Karakter 3D" />
  <img src="assets/thumbs/nicole.png" width="72" alt="Nicole" />
</p>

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
| 🌐 Web & aplikasi | "buka youtube cari avengers doomsday", "buka notepad", "buka whatsapp" |
| ⏱️ Produktivitas | "pasang timer 10 menit", "catat beli susu", "screenshot layar" |
| 💻 Info sistem | "baterai tinggal berapa?", "jam berapa sekarang?" |
| 🔒 Daya | "kunci layar", "sleep", "matikan komputer" (selalu minta konfirmasi dulu) |
| 💬 Ngobrol bebas | Tanya apa saja, avatar menjawab dengan suara dan gerak bibir |

Perintah PC yang umum dijalankan langsung di laptop, jadi tetap jalan walau
koneksi ke server sedang lambat.

## 🎭 28 avatar

Pilih lewat Tray → **Pengaturan**:

- **10 Conversia Real**: Luna, Nova, Iris, Rani, Sari, Dewi, Maya, Ayu, Tari, Intan
- **13 karakter 3D**
- **5 anime 2D (Live2D)**: Mao, Shizuku, Ice Girl, Fu Xuan, Nicole

Mao sudah ikut di installer. Avatar lain diunduh sekali saat pertama dipilih.

## 🔐 Privasi & keamanan

- Login memakai akun Google lewat browser biasa. Token disimpan terenkripsi
  dengan Windows (`safeStorage`).
- Mikrofon hanya aktif saat kamu menekan tombol mic atau mengklik avatar.
- Shutdown, restart, dan sleep selalu meminta konfirmasi.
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
| Web app | `https://app.conversia.digital` |

Pengguna bisa mengubahnya di Tray → Pengaturan (misalnya ke server staging atau
localhost untuk development).

### Struktur

| Bagian | File |
|---|---|
| Jendela avatar transparan (Live2D, 3D three.js, lip-sync, mata mengikuti kursor) | `src/renderer/companion/` |
| Katalog & unduhan avatar | `src/main/avatars.js` |
| Perintah cepat offline ("kecilin suara", "buka notepad") | `src/main/intents.js` |
| LLM + tool-calling (lewat backend) | `src/main/assistant.js` → `POST /api/desktop/assistant` |
| Eksekusi di PC (PowerShell persisten + Core Audio C#) | `src/main/skills/` |
| Login Google (loopback 127.0.0.1, fallback jendela login) | `src/main/auth.js` + backend `AuthController.js` |
| Speech-to-text / text-to-speech | `POST /api/desktop/stt`, `POST /api/desktop/tts` |
| Pengaturan (server, avatar, suara) | `src/renderer/settings/`, `src/main/settings.js` |
| Polyfill `SpeechRecognition` untuk web app Conversia | `src/preload/webapp.js` |

Nama tool di `src/main/skills/index.js` harus sama dengan `DESKTOP_TOOLS` di
`Conversia-Backend/controller/DesktopAssistantController.js`.

### Uji cepat

```bash
npx electron . --selftest=<folder-output>
```

Menyimpan screenshot jendela avatar dan pengaturan, lalu mencetak hasil beberapa
skill. Profil yang dipakai terpisah dari profil asli.

### Rilis versi baru

1. Naikkan `version` di `package.json`, lalu `npm run dist`.
2. Buat release baru di GitHub (tag `v<versi>`) dan lampirkan
   `release/Conversia-Desktop-Setup-<versi>.exe`.
3. Landing memakai `NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL` untuk tombol download.

Installer ~130 MB (sebagian besar runtime Electron) dan belum ditandatangani.
Untuk menghilangkan peringatan SmartScreen, tandatangani dengan sertifikat
code-signing.

## Lisensi

© Conversia. Hak cipta dilindungi. Model Live2D sampel mengikuti
[Live2D Free Material License](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html).
