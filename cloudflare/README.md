# Menyalakan Jam Masjid online (satu TV per Worker)

Fitur online bersifat opsional. APK Jam Masjid tetap menjalankan jam, jadwal, gambar dan API Wi-Fi secara lokal tanpa internet. Relay ini **bukan Cloudflare Tunnel**: tidak perlu membuka port 8081 atau IP publik dan tidak meneruskan API lokal ke internet. TV mengirim snapshot teks dan mengambil antrean menggunakan HTTPS setiap 15 detik saat aplikasi hidup. Konfirmasi terlihat di remot setelah siklus berikutnya.

## Deploy dari Cloudflare dashboard + GitHub
1. Login ke https://dash.cloudflare.com/ lalu buka Workers & Pages, buat Worker menggunakan impor repository Git.
2. Izinkan Cloudflare GitHub App mengakses organisasi Jam-Masjid dan repo Jam_Masjid-pembaruan-file.
3. Pilih repository tersebut. Pilih branch `development/modern-online` selama pengujian, atau `main` setelah PR disetujui dan digabungkan.
4. Isi nama Worker `jam-masjid-relay`, Root directory `cloudflare`, Build command kosong, Deploy command `npx wrangler deploy`. Deploy. File wrangler.toml membuat binding Durable Object SQLite.
5. Buka Settings > Variables and Secrets. Buat dua tipe **Secret**: `TV_TOKEN` dan `REMOTE_TOKEN`. Gunakan dua nilai acak berbeda, masing-masing minimal 32 karakter (disarankan 64 heksadesimal). Jangan memakai PIN lokal, memasukkan token ke repository, atau membagikan token di chat.
6. Deploy perubahan secret. Salin alamat HTTPS workers.dev Worker (tanpa /health atau path). URL /health hanya untuk memeriksa bahwa Worker hidup, bukan status TV.

## Alternatif CLI
Dari folder cloudflare, gunakan Node.js dan terminal:
```sh
npx wrangler login
npx wrangler deploy
npx wrangler secret put TV_TOKEN
npx wrangler secret put REMOTE_TOKEN
```
Buat dua token acak pada perangkat Anda, misalnya jalankan berikut dua kali:
```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```
Simpan token di password manager, bukan di GitHub.

## Pasang APK
Buka GitHub Actions masing-masing repo, pilih workflow build Android, klik Run workflow, pilih branch development/modern-online. Unduh artifact APK setelah build sukses. Gunakan dua APK dari branch yang sama.
**APK debug mungkin memiliki tanda tangan berbeda dari APK lama. Cadangkan data terlebih dahulu; jangan copot aplikasi lama tanpa cadangan.** Paket Android dan lokasi data asli tidak diubah.

- Di TV: buka pengaturan dari nama masjid, tekan **Atur koneksi online**, masukkan URL Worker dan TV_TOKEN. TV harus menyala, aplikasi dibuka, internet berfungsi. Token tersimpan dalam preferensi privat perangkat.
- Di HP: buka Remot Masjid, pilih **Online**, masukkan URL Worker yang sama dan REMOTE_TOKEN, tekan Hubungkan / Muat ulang.
- Edit pengumuman, running text, laporan, petugas Jumat, kajian, atau mode layar. Pilih mode Slide informasi atau Otomatis agar pengumuman tampil. Tekan Kirim perubahan ke TV.
- Status "Terkirim ke antrean" belum berarti TV menerima. Tunggu sampai "Terkonfirmasi". Jika TV offline perubahan tetap mengantre; satu perubahan menunggu pada satu waktu. Jika terjadi konflik, muat ulang sebelum mengedit kembali.
- Foto, jadwal salat, pengaturan kas, dan aksi cepat tetap dalam mode Wi-Fi lokal. Satu Worker ini khusus satu masjid/TV; jangan memasang token TV yang sama ke beberapa layar.
- Beban polling kira-kira 5.760 permintaan TV per 24 jam, ditambah permintaan HP. Periksa kuota dan penggunaan Cloudflare akun Anda. Tidak ada jaminan biaya nol.

## Keamanan & pemeriksaan
Secret TV dan remot terpisah; request tanpa credential yang cocok ditolak. Data yang diteruskan dibatasi ke kolom teks dan mode; tidak mencakup PIN LAN, foto, atau kredensial. Token dapat diganti lewat Settings Worker, kemudian isi ulang pada perangkat. Cloudflare menyimpan snapshot terakhir dan satu antrean. Jangan kirim data yang bersifat pribadi atau rahasia. Data lokal yang berubah pada kolom yang sama setelah snapshot terakhir dapat tertimpa patch online yang sudah diterima dalam antrean; gunakan satu pengelola aktif selama pengujian.

```sh
node --test worker.test.mjs
```
Tes lokal menggunakan mock penyimpanan SQLite untuk menguji autentikasi, whitelist, konflik, antrean dan ACK. Ini bukan pengujian deployment Cloudflare sungguhan. Uji pada TV/HP sebelum menggabungkan branch.

Rujukan:
- https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://developers.cloudflare.com/durable-objects/
