# Aci Nyorok

Game sorok-sorok 3D dalam maze untuk Android. Seorang **Pencari**, yang lain **Penyorok** (1–4 pemain).

**Peraturan**
- Pencari tutup mata 20 saat, penyorok lari cari tempat sorok (belakang kotak, tong, almari, lorong buntu).
- Penyorok yang **muncul di skrin Pencari** (dalam pandangan, tak terhalang dinding/barang) **kalah**.
- Butang **DUDUK** sorok kepala di belakang kotak. Meter **tapak kaki** naik bila Pencari makin dekat.
- Pencari boleh tekan **JERIT**: semua dengar "Di mana korang haaa…?" bergema.
- Setiap karakter ada **kuasa khas** (cas semula 30 saat) yang hanya nampak di **peta mini**. Peta mini biasanya hanya tunjuk diri sendiri.

**Mod main**
- **Solo** — anda + 3 bot.
- **Online (kod bilik)** — hos cipta bilik, kawan masukkan kod 5 huruf (WebRTC melalui PeerJS).
- **Bluetooth** — telefon berdekatan, tanpa internet (Google Nearby Connections, sehingga 4 telefon).

**6 map**: Maze, Rumah, Sekolah, Pasar Raya, Kampung, Taman Permainan. Penyorok boleh masuk almari (buka/tutup pintu), bawah katil, bawah meja, loker, tandas, kotak, semak, tong, terowong dan banyak lagi; Pencari tekan PERIKSA untuk buka dan semak. Saiz map boleh dipilih sendiri (4 hingga 60). Pencari boleh Rawak, Hos, atau Bergilir.

## Muat turun
Setiap push ke `main` membina APK secara automatik. Ambil fail `.apk` terbaru di bahagian **Releases**.

## Struktur
- `app/src/main/assets/www/` — game (three.js 3D + JavaScript): `maze.js` maze & garis pandang, `game.js` logik & bot, `audio.js` bunyi, `net.js` sambungan, `ui.js` menu & kawalan
- `app/src/main/java/my/acinyorok/game/` — app Android (WebView, jambatan Nearby, suara TTS & getaran)
