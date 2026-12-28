# Pet desktop

Pet adalah teman kecil yang jalan-jalan di atas taskbar, terpisah dari avatar utama.
Pilih sampai 3 di **Pengaturan → Pet**, di tray → **Pet**, atau dengan perintah
("keluarin kucing hitam").

## Pet yang tersedia

| Id | Nama | Jenis | Catatan |
|---|---|---|---|
| `tororo` | Tororo | Kucing putih | Motion: Idle, Tap, Flick, FlickUp, FlickDown |
| `hijiki` | Hijiki | Kucing hitam | Sama dengan Tororo |
| `wanko` | Wanko | Anjing di mangkuk | Bergerak dengan melompat (`HOPPER`), ukuran 0,8 |
| `koharu` | Koharu | Chibi cewek | Motion: Idle, Tap, FlickLeft/Right/Up/Down |
| `haruto` | Haruto | Chibi cowok | Sama dengan Koharu |
| `mochi` | Mochi | Anjing | Emoji animasi (Lottie), dipanggil "anjing" |
| `kero` | Kero | Kodok | Emoji animasi, melompat. Hanya kepala (desain emojinya begitu) |
| `piyo` | Piyo | Burung | Emoji animasi, melompat |
| `pengu` | Pengu | Penguin | Emoji animasi, jalan pelan |
| `usagi` | Usagi | Kelinci | Emoji animasi, melompat |

Lima pertama adalah data sampel resmi Live2D Inc. (Cubism 3+, format moc3) di `assets/pets/<id>/`,
sekitar 7 MB total, ikut terpasang di installer. `preview.png` di tiap folder adalah
tangkapan dari aplikasi sendiri, dipakai sebagai thumbnail di Pengaturan.

**Lisensi**: Live2D Free Material License, tipe "Live2D Original Character" (lihat
`assets/pets/LICENSE.md`). Perorangan dan usaha kecil (omzet tahunan di bawah 10 juta yen)
boleh memakai secara komersial. Perusahaan menengah dan besar hanya untuk tes yang tidak
dipublikasikan. **Kalau Conversia sudah melewati batas itu, pet ini harus diganti atau perlu
lisensi dari Live2D.** Lisensinya sama dengan Mao yang sudah ada.

Lima berikutnya (Mochi, Kero, Piyo, Pengu, Usagi) adalah **Noto Emoji animasi dari Google**,
file Lottie asli dari https://googlefonts.github.io/noto-emoji-animation/ (`<id>.lottie.json`),
berlisensi **CC BY 4.0**: boleh komersial berapa pun besar perusahaannya, asal ada kredit
("Noto Emoji by Google, CC BY 4.0"). Kredit tampil di Pengaturan → Pet dan di
`assets/pets/LICENSE.md`; jangan dihapus. Emoji hewan lain di sana (kura-kura, landak,
berang-berang, siput, ayam, dll.) bisa ditambah dengan cara yang sama: unduh
`https://fonts.gstatic.com/s/e/notoemoji/latest/<kode>/lottie.json`, tambah baris di `CATALOG`
(`pets.js`), atur `FACES`/`SIZE` di `pet.js`, alias di `intents.js`, dan ambil
`preview.png` dengan selftest.

## Yang bisa dilakukan pet

| Tingkah | Kapan |
|---|---|
| Jalan, lari, diam, merapikan bulu (`groom`), duduk, lompat | Dipilih acak tiap beberapa detik |
| Mengejar kursor lalu menerkam | Mouse bergerak dekat taskbar (sekitar 320 px), jeda 14 detik antar kejaran. Bisa dimatikan |
| Kejar-kejaran | Kalau ada 2 pet atau lebih: satu mengejar (`play`), satu kabur (`flee`), lalu sama-sama lompat dan keluar hati |
| Mampir ke avatar | Jalan ke samping jendela avatar lalu duduk 8-14 detik. Pet berikutnya duduk lebih jauh. Bisa dimatikan |
| Tidur | PC tidak dipakai 2 menit: mata terpejam, napas pelan, "zZz". Bangun saat keyboard atau mouse dipakai lagi. Bisa dimatikan |
| Joget | Saat avatar mendeteksi musik (butuh "Ikut menikmati musik"): melompat di tempat, berbalik, not ♪ |
| Kaget | Timer atau pengingat berbunyi lewat avatar: "!" dan lompat |
| Dielus | Klik, atau gosok-gosok dengan mouse (5 kali bolak-balik dalam 1,5 detik): hati dan motion senang. Jumlah elusan disimpan (`petPats`) dan tampil di kartu Pengaturan |
| Ditarik dan dilempar | Tahan lalu tarik. Dilepas cepat: terbang, memantul, lalu pusing (bintang) |
| Menu klik kanan | Elus, lompat, tidur/bangun, ke avatar, simpan, Atur pet |

## Perintah

Dikenali langsung di laptop (`intents.js`). Pola pet dicek **sebelum** perintah daya,
jadi "tidurin kucingnya" tidak pernah membuat PC sleep.

| Kalimat | Aksi |
|---|---|
| "keluarin kucing hitam", "tambahin Koharu", "munculin anjing" | `show` |
| "simpan Wanko", "sembunyiin Hijiki", "simpan semua pet" | `hide` |
| "panggil kucingnya", "kucing sini" | `come` (lari ke posisi mouse) |
| "tidurin kucingnya", "bangunin Wanko" | `sleep` / `wake` |
| "kucing lompat", "ajak main pet", "kucingnya ke avatar" | `jump` / `play` / `visit` |

Otak AI juga punya tool `pet` (`brain/tools.js`, kemampuan "Kontrol PC"). Tool ini dikirim
ke server bersama tool desktop lain, jadi backend tidak perlu diubah.

## Cara kerjanya

- `src/main/pets.js`: katalog, satu `BrowserWindow` transparan per pet (150 px × `petScale`,
  `focusable: false`, selalu di atas), dan state machine yang berjalan 30 kali per detik di
  main process. Posisi jendela hanya di-set kalau berubah. Fisika jatuh: gravitasi 2600 px/s²,
  memantul kalau kecepatan jatuh di atas 900 px/s, mentok di tepi layar.
- Pet Lottie: `lottie-web` (renderer canvas) menggambar ke canvas 384 px, canvas itu jadi
  tekstur sprite PIXI (`Texture.update()` tiap frame Lottie). Karena itu lompat, miring,
  berbalik, ukur bentuk, klik tembus dan efek sama persis dengan pet Live2D. Tidak ada motion:
  reaksi (dielus, kaget) mempercepat animasi sebentar; kecepatan per mode di `LOTTIE_SPEED`;
  tidur menjeda animasi.
- `src/renderer/pet/pet.js`: menggambar model Live2D dengan PIXI. Mengukur bagian yang
  benar-benar tergambar dengan `gl.readPixels` dari canvas (bukan `extract`, yang rusak
  untuk model dengan clipping mask seperti mangkuk Wanko), lalu menaruh kaki di dasar
  jendela. Animasi gerak (lompatan, miring, berbalik) diatur di renderer berdasarkan mode.
  Klik tembus di semua tempat yang tidak ada gambar pet (cek alpha piksel di bawah mouse).
- `src/preload/pet.js`: `window.conversiaPet` (ready, ignoreMouse, grab, drop, pat, menu,
  onState, onFx, onResized). Semua IPC dicek pengirimnya (`petOf(e)`).
- Pengaturan: `pets`, `petScale`, `petChase`, `petSleep`, `petVisit`, `petPats` (divalidasi
  di `settings.js`, maksimal 3 pet). Tidak disinkronkan ke web.
- Selftest dev: `SELFTEST_PETS=tororo,wanko`, `SELFTEST_PET_SETTINGS='{"petSleep":false}'`,
  `SELFTEST_PET_STEPS="3000,1500:jump,2000:visit"` (jeda ms dan perintah), `SELFTEST_PET_JS`.
  Hasilnya `pet-<id>-<ms><aksi>.png`.

## Batasan

- Model sampel tidak punya animasi kaki berjalan. "Jalan" dan "lari" disimulasikan dengan
  melompat-lompat kecil dan miring. Kucing tetap dalam pose duduk.
- Pet tampil di atas aplikasi layar penuh (video, game), sama seperti avatar.
- Tororo putih kurang terlihat di atas jendela putih.

## Ide berikutnya

- Pet naik dan duduk di atas tepi jendela yang sedang aktif, lalu jatuh kalau jendelanya
  digeser atau ditutup.
- Sembunyi otomatis saat ada aplikasi layar penuh.
- Kasih makan (camilan diseret ke pet), level akrab dari jumlah elusan, nama panggilan.
- Pet bawa notifikasi kecil (mis. "ada pengingat" di papan yang dibawa).
- Pet lain dari Live2D atau model komunitas berlisensi bebas; animasi jalan sungguhan
  (spritesheet) supaya bisa benar-benar lari.
- Pet ikut tampil di Virtual Room web sebagai peliharaan di rumah 3D.
- Musim/acara: topi Natal, kembang api tahun baru.
