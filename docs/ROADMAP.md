# Roadmap Conversia Assistant (desktop + web)

Diperbarui 27 Desember 2026. Status: ✅ selesai · 🚧 sedang dikerjakan · ⏳ berikutnya.

Prinsip:
- **Aplikasi desktop hanya berisi Assistant**: avatar, ngobrol, aksi di PC, dan
  pengaturannya. Website Conversia lengkap tidak ditampilkan di desktop.
- Semua bisa diatur, dan setiap pengaturan punya **default yang langsung jalan**
  tanpa perlu disetel.
- Setiap update dicatat di [CHANGELOG](../CHANGELOG.md) dan dokumentasi ini.

---

## ✅ Fase 1: Perbaikan cepat (v1.1.0)
- 8 avatar sama dengan landing (Fu Xuan, Ice Girl, Mao · Luna, Nova, Iris · Mia, Sophia).
- Ganti avatar dari klik kanan, tombol 👤, tray, Pengaturan, atau suara.
- Website Conversia lengkap dihapus dari desktop.
- YouTube: "putar X" langsung memutar video; pencarian dikenali dalam banyak bentuk.

Detail: [CHANGELOG 1.1.0](../CHANGELOG.md).

## ✅ Fase 2: Konfigurasi lengkap + default (v1.2.0)

Pengaturan dirombak jadi 8 bagian dan tersimpan otomatis. Skema pengaturan berversi
(sekarang versi 3): pengaturan baru otomatis terisi default tanpa merusak yang lama.
Detail: [CHANGELOG 1.2.0](../CHANGELOG.md).

### Suara: dengar (speech-to-text)
| Penyedia | Jenis | Status |
|---|---|---|
| Conversia Cloud | Cloud, cukup login | ✅ default |
| ElevenLabs Scribe | Cloud, API key sendiri | ✅ |
| OpenAI (gpt-4o-mini-transcribe) | Cloud, API key sendiri | ✅ |
| Whisper lokal (whisper.cpp) | Lokal, offline | ⏳ Fase 3 |
| Kata panggil "Hai Conversia" | Mic standby | ⏳ belum (lihat pertanyaan terbuka) |

### Suara: bicara (text-to-speech)
| Penyedia | Jenis | Status |
|---|---|---|
| Conversia Cloud (Nova, gaya cewek lucu) | Cloud, cukup login | ✅ default |
| ElevenLabs (pilih suara dari akun, 3 model) | Cloud, API key sendiri | ✅ |
| Fish Audio (Reference ID, model S1/1.6/1.5) | Cloud, API key sendiri | ✅ |
| OpenAI (6 suara) | Cloud, API key sendiri | ✅ |
| Suara Windows | Lokal, bawaan Windows | ✅ |
| Piper / Kokoro | Lokal, offline, lebih natural | ⏳ Fase 3 |

Kecepatan bicara, volume suara avatar, tombol Tes suara: ✅.

### Otak AI (LLM)
| Penyedia | Jenis | Status |
|---|---|---|
| Conversia Cloud | Cloud, cukup login | ✅ default |
| OpenAI, Anthropic Claude, Google Gemini, OpenRouter | Cloud, API key sendiri | ✅ |
| Ollama, LM Studio | Lokal, offline (dipasang sendiri oleh pengguna) | ✅ |
| Server kustom OpenAI-compatible | Cloud/lokal | ✅ |

Mode hybrid = "Pakai Conversia Cloud kalau otak pilihan gagal" (default nyala).
Kepribadian (Ceria, Kalem, Profesional, tulis sendiri), nama avatar, dan panggilan: ✅,
ikut sinkron ke web.

### Agent (tugas beberapa langkah)
| Mode | Keterangan | Status |
|---|---|---|
| Agent lokal | Loop aksi → lihat hasil → aksi berikutnya di laptop, dengan otak AI yang dipilih | ✅ default (batas 6 langkah) |
| Server MCP | Sambungkan tool tambahan (kalender, Notion, dll.) | ⏳ Fase 3 |

Kemampuan bisa dimatikan satu per satu. Daya dan menimpa file selalu minta
konfirmasi (bisa dimatikan).

### Folder lokal ✅
- Default: tidak ada folder. Per folder: **baca saja** atau **boleh diubah**.
- Bisa: lihat isi folder, cari file berdasarkan nama, baca file teks, tulis/tambah file
  teks, buka file. Cari berdasarkan **isi** file: ⏳ Fase 3.
- Tidak pernah membaca di luar folder yang diizinkan.

### Lainnya
| Kategori | Pengaturan | Status |
|---|---|---|
| Avatar | Ukuran, kunci posisi, mata ikut kursor | ✅ |
| Avatar | Tidur / sembunyi kalau lama tidak dipakai, notifikasi lewat avatar, tombol pintas tampilkan | ✅ 1.4.0. Animasi saat diam: ⏳ Fase 3 |
| Privasi | Ringkasan aliran data, riwayat obrolan (0/1/7/30 hari, default 7), hapus riwayat, kembalikan semua | ✅ |
| Sinkron ke web | Avatar, suara Conversia, kepribadian, bahasa | ✅. API key, otak AI, folder tetap per laptop |
| Kamera | Nyala/mati | ⏳ Fase 4 |

## ✅ Avatar saat tidak dipakai (v1.4.0, permintaan 27 Des 2026)
- ✅ **Notifikasi lewat avatar**: timer dan pengingat muncul di balon avatar (atau notifikasi
  Windows kalau dimatikan). Notifikasi dari aplikasi lain belum ikut; Windows tidak
  memberi akses ke notifikasi aplikasi lain tanpa izin khusus. Kandidat Fase 3.
- ✅ **Tidur otomatis**: Tidur (redup + "zZz") atau Sembunyi setelah 15 detik sampai 30 menit.
- ✅ **Selalu tampil**: pilihan default.
- ✅ **Tombol pintas tampilkan / sembunyikan avatar**: Alt+Shift+C, bisa diubah.

## 🚧 Fase 3: Interaksi & tugas macam-macam
Sudah (1.4.0):
- ✅ Pengingat di jam tertentu, daftar, batal; timer dan pengingat bertahan setelah restart.
- ✅ Cuaca (Open-Meteo, kota default di Pengaturan).
- ✅ Sapaan sesuai waktu, pengingat istirahat.

Berikutnya:
- Skill: Spotify (cari & putar lewat aplikasi Spotify), berita singkat, atur jendela
  (pindah, split), ketik/dikte ke aplikasi, draft email/pesan, kontrol YouTube lanjutan
  (fullscreen, lompat), notifikasi aplikasi lain lewat avatar.
- Agent: rencana yang lebih panjang, server MCP.
- Avatar lebih hidup: ekspresi sesuai jawaban, reaksi saat dielus/diklik.

## ⏳ Fase 4: Kamera & pengenalan objek
- "Lihat ini dong" / "aku pegang apa?": kamera nyala sebentar, avatar menyebut bendanya.
- Mode **Lokal** (default saat kamera dinyalakan): deteksi ~80 jenis benda di laptop,
  tanpa internet. Mode **Cloud**: jawaban detail dan bisa baca tulisan.
- Indikator kamera selalu tampil; foto tidak pernah disimpan.

## ⏳ Fase 5: Web menyusul
Versi web (app.conversia.digital/chat/assistant) memakai kepribadian, memori, dan kamera
yang sama. Kontrol PC tetap hanya di desktop.

---

## Pertanyaan terbuka
1. ~~AI lokal: pakai Ollama?~~ Sudah: Ollama dan LM Studio didukung, dipasang sendiri oleh pengguna.
2. Kamera mode Cloud boleh mengirim satu foto ke server untuk dianalisis?
3. Kata panggil "Hai Conversia" mau dibuat (mic standby terus)?
