# Menyalakan Jam Masjid online (satu TV per Worker) — pairing otomatis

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

- Di TV: buka pengaturan dari nama masjid, tekan **Atur koneksi online**. Alamat Worker otomatis terisi (`https://jam-masjid-relay.donyfar90.workers.dev`). Masukkan **TV_TOKEN sekali** dan simpan; bila versi sebelumnya sudah diaktifkan, pengaturan lama tetap dipakai. TV harus menyala, aplikasi dibuka, internet berfungsi. TV mencoba kembali setiap 15 detik tanpa pengaturan ulang.
- Di HP Android: sambungkan ke Wi-Fi yang sama, buka Remot Masjid. Pada jaringan IPv4 /24 yang dikenali, pencarian TV berjalan otomatis. Jika tidak ditemukan, tekan Cari Otomatis atau masukkan IP di TV. Masukkan PIN lokal yang tampil di TV, lalu tekan **Hubungkan & Pairing**.
- Cocokkan kode 12 heksadesimal di HP dengan kode pada dialog TV. Tekan **Izinkan** di TV hanya untuk HP yang dikenal. HP akan memperoleh akses online dan membuka tab Online otomatis. Tidak perlu memasukkan REMOTE_TOKEN. Pairing memerlukan internet di kedua perangkat pada saat aktivasi.
- Aplikasi HP menyimpan credential per perangkat dalam penyimpanan privat non-backup, dan membuka tab Online kembali setelah restart. Jika internet putus, pilih Wi-Fi lokal untuk kontrol lokal; akses online mencoba kembali ketika koneksi tersedia. Jika alamat IP TV berubah, pencarian Wi-Fi bisa membantu. Pada jaringan guest/AP isolation atau bukan /24, deteksi otomatis dapat gagal.
- REMOTE_TOKEN utama yang ada di Cloudflare masih berlaku sebagai cadangan: pada tab Online isi token manual dan tekan Hubungkan. Browser /remote hanya mendukung cara manual; APK Android mendukung pairing otomatis.
- Cabut akses semua HP hasil pairing dari pengaturan TV: **Atur koneksi online → Kelola akses remot → Cabut akses semua HP hasil pairing**. Ini tidak membatalkan perintah yang sudah masuk antrean dan tidak mencabut REMOTE_TOKEN utama; putar token utama melalui Cloudflare bila perlu. Batas 20 HP per Worker.
- Edit pengumuman, running text, laporan, petugas Jumat, kajian, atau mode layar. Pilih mode Slide informasi atau Otomatis agar pengumuman tampil. Tekan Kirim perubahan ke TV.
- Status "Terkirim ke antrean" belum berarti TV menerima. Tunggu sampai "Terkonfirmasi". Jika TV offline perubahan tetap mengantre; satu perubahan menunggu pada satu waktu. Jika terjadi konflik, muat ulang sebelum mengedit kembali.
- Foto, jadwal salat, pengaturan kas, dan aksi cepat tetap dalam mode Wi-Fi lokal. Satu Worker ini khusus satu masjid/TV; jangan memasang token TV yang sama ke beberapa layar.
- Beban polling kira-kira 5.760 permintaan TV per 24 jam, ditambah permintaan HP. Periksa kuota dan penggunaan Cloudflare akun Anda. Tidak ada jaminan biaya nol.

## Keamanan & pemeriksaan
Secret TV dan remot terpisah; request tanpa credential yang cocok ditolak. Pairing otomatis hanya mengirim SHA-256 credential acak 256-bit melalui LAN setelah verifikasi PIN; TV meminta persetujuan pengurus dengan fingerprint yang sama. TV mengirim hash ke Worker via HTTPS menggunakan TV_TOKEN. HP menyimpan credential sendiri, sehingga token TV dan token utama remot tidak dikirim di LAN. Worker menyimpan hash per HP, tidak mengembalikannya pada snapshot atau membocorkan credential. PIN lokal tetap bagian dari protokol Wi-Fi lama yang tidak terenkripsi; hanya lakukan pairing di jaringan tepercaya dan cocokkan fingerprint di kedua layar. Data yang diteruskan dibatasi ke kolom teks dan mode; tidak mencakup PIN LAN, foto, atau kredensial. Token dapat diganti lewat Settings Worker, kemudian isi ulang pada perangkat. Cloudflare menyimpan snapshot terakhir dan satu antrean. Jangan kirim data yang bersifat pribadi atau rahasia. Data lokal yang berubah pada kolom yang sama setelah snapshot terakhir dapat tertimpa patch online yang sudah diterima dalam antrean; gunakan satu pengelola aktif selama pengujian.

```sh
node --test *.test.mjs
```
Tes lokal menggunakan mock penyimpanan SQLite serta DOM/fetch/WebView bridge untuk menguji autentikasi, whitelist, konflik, antrean, ACK, pemberian dan pencabutan akses HP, pairing, dan koneksi ulang. Ini bukan pengujian deployment Cloudflare sungguhan. Uji pada TV/HP sebelum menggabungkan branch.

Rujukan:
- https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
- https://developers.cloudflare.com/workers/configuration/secrets/
- https://developers.cloudflare.com/durable-objects/


## Token Manager — aktivasi banyak TV tanpa token Cloudflare pada perangkat

Fitur baru bersifat tambahan. Endpoint, token, snapshot dan pairing versi lama pada satu TV tetap tersedia.
**Jangan hapus atau ganti TV_TOKEN maupun REMOTE_TOKEN yang sudah ada.**

### Pengaturan pemilik server (sekali saja)
1. Deploy Worker yang sudah berisi manager.mjs dan manager-page.mjs dengan binding MASJID dan migration v1 yang sudah ada. Tidak perlu membuat ulang Durable Object.
2. Pada Cloudflare > Workers & Pages > jam-masjid-relay > Settings > Variables and Secrets, tambahkan tipe Secret bernama **MANAGER_TOKEN**. Buat nilai acak unik setidaknya 32 karakter di pengelola kata sandi (disarankan 64 karakter heksadesimal); berbeda dari dua token lama. Jangan mengirim nilai ke chat, menaruhnya di GitHub atau APK.
3. Deploy perubahan secret. Buka https://jam-masjid-relay.donyfar90.workers.dev/manager atau APK Jam Masjid Token Manager, masukkan MANAGER_TOKEN sebagai kunci masuk pengelola. Kunci ini hanya tinggal di memori halaman selama sesi.
4. Isi nama masjid/identitas TV, buat kode aktivasi. Kode JM-… berlaku 15 menit, sekali pakai (80 bit acak); token TV permanen yang terpisah diterbitkan server saat penukaran. Pengelola dapat membuat kode baru jika kode habis. Kunci tetap tersimpan di perangkat TV, bukan dibagikan ke HP.
5. Di APK TV: Pengaturan > Atur koneksi online, masukkan kode JM-… (alamat server tetap). Setelah sukses, pairing HP melalui jaringan Wi-Fi dan persetujuan TV seperti biasa. APK remot menyimpan credential uniknya dan dapat mengontrol TV di luar jaringan melalui internet.
6. Untuk pindah TV pada HP yang pernah terhubung, lupakan akses online sebelumnya lalu pairing ulang. Hanya satu koneksi masjid diingat pada satu HP untuk versi ini.
7. Dari Token Manager pilih penggantian kode, hapus / nonaktifkan TV atau cabut akses remot per perangkat. Membuat kode pengganti langsung mencabut akses online sebelumnya; konfigurasi lokal TV tetap ada. Remot yang dicabut harus pairing ulang.

Manager membatasi 100 registrasi TV, 20 remot per TV. Setiap registrasi TV memiliki relay dan generasi terpisah; token aktivasi, credential TV, dan credential HP disimpan sebagai hash di registry server. Snapshot konfigurasi TV hanya berisi kolom yang telah di-allowlist sebelumnya. Tidak ada secret utama di APK. TV menampilkan status lokal/online sebagaimana sebelumnya. Status online di pengelola menggunakan kontak sinkronisasi terakhir (45 detik), bukan tes koneksi perangkat secara langsung.
TV versi lama tetap memakai TV_TOKEN; TV dengan kode JM baru memerlukan APK yang sudah diperbarui. APK Manager dapat berjalan bersama APK TV dan APK remot karena applicationId berbeda. Semua APK masih memakai signing debug GitHub Actions; cadangkan data sebelum perubahan instalasi. 
