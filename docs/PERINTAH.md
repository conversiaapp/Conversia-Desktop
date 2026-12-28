# Daftar perintah Conversia Desktop

Versi 1.4.0. Perintah bertanda ⚡ dikenali langsung di laptop (cepat, tetap jalan tanpa
login atau internet untuk aksi lokal). Kalimat lain dikirim ke **otak AI** yang dipilih di
Pengaturan → Otak AI (default Conversia Cloud, butuh login; atau OpenAI, Claude, Gemini,
OpenRouter, Ollama, LM Studio), yang memilih aksi yang cocok.

Kata seperti "tolong", "dong", "ya", "coba" boleh dipakai; tanda koma dari hasil suara
tidak masalah.

## 🎭 Avatar
| Kalimat | Hasil |
|---|---|
| ⚡ "ganti jadi Ice Girl", "pakai avatar Mia", "ganti avatar ke Luna" | Ganti avatar (unduh dulu kalau belum ada) |
| ⚡ "ganti avatar" | Buka pilihan 8 avatar |

Nama yang dikenali: Fu Xuan, Ice Girl, Mao, Luna, Nova, Iris, Mia, Sophia.

## 🐾 Pet
| Kalimat | Hasil |
|---|---|
| ⚡ "keluarin kucing hitam", "tambahin Koharu", "munculin anjing" | Pet keluar ke atas taskbar (maksimal 3) |
| ⚡ "simpan Wanko", "simpan semua pet" | Pet disimpan |
| ⚡ "panggil kucingnya", "kucing sini" | Pet lari ke posisi mouse |
| ⚡ "tidurin kucingnya", "bangunin Wanko" | Pet tidur / bangun (bukan PC) |
| ⚡ "kucing lompat", "ajak main pet", "kucingnya ke avatar" | Lompat, main, duduk di samping avatar |

Nama yang dikenali: Tororo / kucing putih, Hijiki / kucing hitam, Wanko / anjing, Koharu,
Haruto. "Kucing" atau "pet" saja berarti semua pet yang sedang keluar.

## ▶️ YouTube & musik
| Kalimat | Hasil |
|---|---|
| ⚡ "putar lagu tulus", "play baby shark", "tonton trailer avengers" | Langsung memutar video teratas |
| ⚡ "buka youtube terus putar lagu hindia", "aku mau nonton kucing lucu" | Langsung memutar video teratas |
| ⚡ "cari kucing lucu di youtube", "buka yt cari kucing", "di youtube cari resep rendang" | Halaman hasil pencarian YouTube |
| ⚡ "cariin video masak rendang", "youtube tutorial excel" | Halaman hasil pencarian YouTube |
| ⚡ "putar hindia di spotify" | Pencarian Spotify |
| ⚡ "pause", "jeda lagunya", "putar lagi", "lanjut" | Pause / lanjut media yang sedang main |
| ⚡ "lagu berikutnya", "video berikutnya", "skip" / "lagu sebelumnya" | Berikutnya / sebelumnya |

## 🔊 Suara
| Kalimat | Hasil |
|---|---|
| ⚡ "kecilin suara", "kecilin suaranya dikit", "gedein volume banget" | Volume turun/naik 10 (dikit 5, banget 25) |
| ⚡ "volume 30", "suara jadi 50 persen", "volume maksimal" | Volume persis |
| ⚡ "mute", "unmute" | Bisukan / bunyikan |

## 🌐 Web & aplikasi
| Kalimat | Hasil |
|---|---|
| ⚡ "buka youtube", "buka gmail", "buka tokopedia" | Buka situs |
| ⚡ "buka notepad", "buka kalkulator", "buka spotify", "buka word" | Buka aplikasi |
| ⚡ "tutup notepad" | Tutup aplikasi (aplikasi bisa minta simpan) |
| ⚡ "googling resep nasi goreng", "cari cuaca jakarta" | Pencarian Google |
| ⚡ "buka folder download", "buka folder dokumen" | Buka folder |

## ⏱️ Produktivitas
| Kalimat | Hasil |
|---|---|
| ⚡ "pasang timer 10 menit", "ingetin 5 menit lagi buat angkat jemuran" | Timer + pengingat suara (tetap jalan setelah aplikasi ditutup dan dibuka lagi) |
| ⚡ "ingetin jam 3 sore buat meeting", "ingatkan besok jam 7 pagi olahraga", "remind me at 9 pm to call mom" | Pengingat di jam tertentu |
| ⚡ "pengingat apa aja", "daftar pengingat" | Daftar pengingat dan timer yang jalan |
| ⚡ "batalin pengingat meeting", "hapus semua pengingat" | Batalkan pengingat |
| ⚡ "cuaca di bandung", "cuaca hari ini", "besok hujan nggak", "weather in tokyo tomorrow" | Cuaca sekarang dan prakiraan hari ini/besok (Open-Meteo) |
| "catat beli susu" | Disimpan di Dokumen/Conversia Notes.txt |
| ⚡ "screenshot", "tangkap layar" | Screenshot ke folder Gambar |
| "salin teks ini: ..." | Ke clipboard |

## 💻 Layar & sistem
| Kalimat | Hasil |
|---|---|
| ⚡ "terangin layar", "redupin layar", "kecerahan 70" | Kecerahan (layar laptop) |
| ⚡ "baterai tinggal berapa", "ram kepake berapa" | Info sistem |
| "jam berapa", "hari apa sekarang" | Waktu & tanggal |
| ⚡ "kunci layar", "tampilkan desktop" | Kunci / minimize semua |
| ⚡ "sleep", "matikan komputer", "restart", "batalkan shutdown" | Selalu minta konfirmasi dulu |

## 📁 Folder (butuh folder di Pengaturan → Folder)
| Kalimat | Hasil |
|---|---|
| "file apa aja di folder Dokumen?" | Isi folder |
| "cari file proposal" | Cari berdasarkan nama di semua folder yang dibagikan |
| "baca catatan-rapat.txt lalu ringkas" | Baca file teks, lalu dijelaskan |
| "simpan daftar belanja telur dan susu ke belanja.txt" | Tulis file (folder harus "boleh diubah") |
| "tambahin 'beli roti' ke belanja.txt" | Tambah di akhir file |
| "buka laporan.pdf" | Buka file dengan aplikasinya |

Avatar tidak bisa melihat folder lain. Menimpa file yang sudah ada selalu ditanyakan dulu.

## 🧠 Tugas beberapa langkah (mode agent)
Otak AI bisa menjalankan aksi, melihat hasilnya, lalu lanjut (maksimal 6 langkah,
bisa diubah di Pengaturan → Agent & kemampuan). Contoh:
- "cari file laporan di folder Kerja, terus ringkas isinya"
- "cek baterai, kalau di bawah 20 persen redupin layar"
- "putar lagu santai, kecilin suara, terus pasang timer 25 menit"

## Cara bicara
- Klik avatar, tekan tombol mic, atau **Ctrl+Shift+Spasi** (bisa diganti di Pengaturan).
- Tombol ⌨️ untuk mengetik.
