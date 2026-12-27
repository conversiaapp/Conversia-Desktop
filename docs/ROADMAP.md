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

## ⏳ Fase 2: Konfigurasi lengkap + default

Pengaturan disusun per kategori, dengan versi skema: pengaturan baru otomatis terisi
default tanpa merusak yang lama.

### Suara: dengar (speech-to-text)
| Penyedia | Jenis | Default |
|---|---|---|
| Conversia Cloud | Cloud, sudah ada | ✅ default |
| ElevenLabs Scribe | Cloud, API key sendiri | |
| Whisper lokal (whisper.cpp) | Lokal, offline | |
| Windows Speech | Lokal, bawaan Windows | |

Juga: kata panggil "Hai Conversia" (opsional, default mati), tombol pintas push-to-talk.

### Suara: bicara (text-to-speech)
| Penyedia | Jenis | Default |
|---|---|---|
| Conversia Cloud (Nova, gaya cewek lucu) | Cloud, sudah ada | ✅ default |
| ElevenLabs | Cloud, API key sendiri, pilih voice dari akunnya | |
| Fish Audio | Cloud, API key sendiri, pilih model suara | |
| Piper / Kokoro | Lokal, offline | |
| Suara Windows | Lokal, bawaan Windows | |

Pengaturan per suara: kecepatan, volume suara avatar, tes suara.

### Otak AI (LLM)
| Penyedia | Jenis | Default |
|---|---|---|
| Conversia Cloud (lewat server Conversia) | Cloud, cukup login | ✅ default |
| OpenAI, Anthropic Claude, Google Gemini, OpenRouter | Cloud, API key sendiri | |
| Ollama, LM Studio (alamat `http://localhost:11434` / `:1234`) | Lokal, offline | |

Mode: **Cloud**, **Lokal**, atau **Hybrid** (lokal dulu, cloud kalau gagal).
Kepribadian: Ceria (default), Kalem, Profesional, atau tulis sendiri. Nama panggilan
dan bahasa.

API key disimpan terenkripsi di laptop (Windows `safeStorage`), tidak dikirim ke
server Conversia, dan tidak ikut sinkron ke web.

### Agent (tugas beberapa langkah)
| Mode | Keterangan | Default |
|---|---|---|
| Agent lokal | Loop rencana → aksi → cek hasil di laptop, memakai LLM yang dipilih | ✅ default |
| Agent cloud | Tugas berat dikerjakan di server Conversia | |
| Server MCP | Sambungkan tool tambahan (kalender, Notion, dll.) | |

Batas langkah per tugas, dan aksi berisiko (hapus file, kirim pesan, daya) selalu
minta konfirmasi.

### Folder lokal
- Pilih folder yang boleh dibaca avatar (default: tidak ada; Dokumen hanya untuk catatan).
- Per folder: **baca saja** atau **baca + tulis**.
- Bisa: cari file berdasarkan nama/isi, ringkas dokumen, buka file, simpan catatan.
- Tidak pernah membaca di luar folder yang diizinkan.

### Lainnya
| Kategori | Pengaturan | Default |
|---|---|---|
| Avatar | Ukuran, kunci posisi, mata ikut kursor, animasi saat diam, tidur kalau lama diam | Sedang, tidak dikunci, nyala, nyala, 10 menit |
| Kemampuan | Kontrol PC, media, aplikasi & file, kamera, daya | Nyala, nyala, nyala, mati, selalu konfirmasi |
| Memori & privasi | Ingat preferensi, riwayat chat, hapus semua data | Nyala (lokal), 7 hari |
| Sinkron ke web | Avatar, suara, kepribadian, bahasa | Nyala. API key, mode lokal, kamera, folder tetap per laptop |

## ⏳ Fase 3: Interaksi & tugas macam-macam
- Tugas beberapa langkah: "putar lagu santai, kecilin suara, ingetin 25 menit lagi".
- Skill baru: Spotify (cari & putar), cuaca, berita singkat, buka file berdasarkan nama,
  atur jendela (pindah, split), ketik/dikte ke aplikasi, pengingat yang bertahan
  setelah restart, draft email/pesan, kontrol YouTube lanjutan (fullscreen, lompat).
- Avatar lebih hidup: ekspresi sesuai jawaban, reaksi saat dielus/diklik, sapaan sesuai
  waktu, pengingat istirahat, ikut goyang saat musik.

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
1. AI lokal: pakai Ollama (dipasang terpisah, ±4–5 GB dengan model)?
2. Kamera mode Cloud boleh mengirim satu foto ke server untuk dianalisis?
3. Kata panggil "Hai Conversia" mau dibuat (mic standby terus)?
