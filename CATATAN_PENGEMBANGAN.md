# Catatan Pengembangan Jam Masjid Online

Pembaruan catatan: 28 Desember 2026.

## Tujuan
Jam Masjid TV dan remote HP dapat berkomunikasi melalui Wi-Fi lokal maupun internet (Cloudflare), dengan tampilan menarik dan pengaturan mudah.

## Keputusan pemilik proyek
- Pertahankan seluruh fungsi dan kode yang sudah berjalan. Perubahan harus terfokus, tidak menghapus fitur lama.
- Pairing remote HP harus tersimpan setelah aplikasi ditutup, dibuka kembali, atau perangkat berganti jaringan. Pairing ulang hanya bila diperlukan, misalnya setelah reset atau pencabutan akses.
- Samakan pengaturan dan fungsi remote Wi-Fi lokal dan online, kecuali upload foto/video yang tetap melalui Wi-Fi lokal.
- Remote online harus dapat digunakan dari rumah melalui internet, tanpa harus berada pada Wi-Fi yang sama dengan TV.
- Pertahankan frame lama, tambahkan pilihan frame dan perhalus tampilannya.
- Pertahankan informasi, pengumuman dan mode layar tengah Otomatis Bergantian.
- Foto dan video dapat diunggah dari HP melalui Wi-Fi lokal.
- Jangan menambahkan Cloudflare R2 untuk media tanpa persetujuan baru.

## Status terverifikasi sebelum catatan ini
- Branch utama: main.
- Commit aplikasi yang diperiksa: 456dd7dc7e3d62cbe1d018c6123515bc871d62ee.
- GitHub Actions build APK V2 (Kunci Permanen) #27 dan #28: success.
- Keberhasilan build bukan bukti semua fungsi berjalan di perangkat.

## Checklist uji penerimaan (belum terverifikasi)
- [ ] Pairing tetap tersimpan setelah remote ditutup dan dibuka kembali.
- [ ] Pairing tetap tersimpan setelah restart HP dan TV.
- [ ] Remote lokal berfungsi tanpa internet.
- [ ] Remote online berfungsi melalui data seluler saat TV terhubung internet.
- [ ] Perpindahan lokal/online tidak memerlukan pairing ulang normal.
- [ ] Pengaturan yang didukung tersedia pada kedua mode.
- [ ] Upload foto/video lokal berhasil dan tampil di TV.
- [ ] Semua frame lama tetap tersedia; frame tambahan halus dan menarik.
- [ ] Informasi, pengumuman dan mode Otomatis Bergantian tampil normal.
- [ ] Endpoint dan deployment Cloudflare berfungsi.
- [ ] APK terbaru dapat diunduh, dipasang dan memperbarui versi lama dengan tanda tangan yang sesuai.

## Aturan kerja yang diusulkan
1. Baca catatan ini sebelum melanjutkan pembahasan atau perubahan kode.
2. Periksa kode dan status terbaru; jangan menganggap checklist selesai hanya karena build sukses.
3. Batasi perubahan sesuai permintaan pemilik, pertahankan kompatibilitas, dan jangan mengganti kunci APK permanen.
4. Uji regresi, jalankan build, dan catat hasil beserta commit serta kendala.
5. Perbarui catatan ini setiap ada keputusan atau hasil pengujian baru. Jangan menyimpan token, kata sandi, atau kunci privat di repository publik.

## Riwayat catatan
- 2026-12-21: Catatan awal dibuat untuk menyelaraskan pembahasan, keputusan pemilik, dan status verifikasi. Belum ada perubahan kode aplikasi dalam pembuatan catatan ini.


## 28 Desember 2026 — Tambahan tampilan Serambi Nusantara

Acuan video dari pemilik: layar jadwal salat, slide informasi, laporan keuangan, QRIS donasi, hitung mundur dan pengaturan melalui HP. Buat desain visual asli untuk Jam Masjid, bukan salinan produk dalam video.

**Tambahan:**
- Frame opsional Serambi Nusantara (hijau giok/krem, jam tetap terlihat, jadwal vertikal di kanan), semua 7 frame lama dipertahankan. Pilih di Pengaturan > Desain frame TV.
- Hitung mundur besar 10 menit menjelang salat (tidak untuk Syuruq) khusus frame Serambi. Overlay iqomah lama tetap memiliki prioritas.
- Laporan keuangan menampilkan periode dan rincian pemasukan/pengeluaran opsional, total masih dari angka kas yang dimasukkan pengurus. Saldo akhir = saldo awal + pemasukan - pengeluaran. Rincian tidak otomatis mengubah total; pastikan pembukuan sesuai sebelum ditayangkan.
- Slide donasi muncul bila QRIS resmi atau rekening diisi. Unggah gambar resmi PNG/JPEG/WebP maksimal 400 KB melalui Wi-Fi lokal (tidak masuk Cloudflare). Tidak ada rekening/QR pembayaran contoh atau payment gateway baru. Scan dan verifikasi penerima menggunakan HP sebelum tayang.
- Slide nasihat/pesan jamaah opsional: judul, isi, sumber; masukkan materi terverifikasi pengurus. Kosongkan isi untuk menyembunyikan.
- Mode Slide Informasi dan Otomatis Bergantian memakai slide tambahan; mode foto, YouTube, video, jadwal, running text, pengumuman dan pairing lama dipertahankan.
- Remote lokal dan online memiliki editor teks yang sama, dengan kemampuan baru hanya diaktifkan jika TV/relay mendukung. Sinkronisasi online tambahan membutuhkan Worker versi terbaru. Upload QRIS/foto/video tetap lokal.
- Tidak mengubah applicationId, kunci APK, PIN, kredensial Cloudflare atau port.

**Hasil pengujian sebelum commit:** 15 uji Node/kontrak relay dan tampilan lulus (termasuk validasi kolom, alur antrean/ACK, perlindungan QR dari relay, 8 frame, saldo dan render slide). Sintaks JS & keunikan ID HTML lulus. Browser headless tidak tersedia di lingkungan kerja sehingga layout visual, APK pada TV, data seluler, pairing dan scan QRIS fisik belum diuji.

**Checklist rilis baru:**
- [ ] Build release APK TV dan APK Remote (tanda tangan permanen).
- [ ] Verifikasi Worker Cloudflare live sudah versi baru, lalu uji edit frame dan teks dari data seluler.
- [ ] Uji screenshot TV 720p dan 1080p; mode foto, semua slide info, YouTube, video, countdown 10 menit dan iqomah.
- [ ] Uji unggah, scan, hapus, restart QRIS lokal, pastikan tidak dikirim ke relay.
- [ ] Uji semua frame lama, pengumuman, laporan, pairing tersimpan dan update APK tanpa uninstall.

**Perbaikan lanjutan:** CI pertama mendeteksi bahwa kontrol opsi Serambi perlu pemeriksaan kompatibilitas DOM dan uji daftar frame harus mencakup delapan pilihan. Kontrol diperbaiki tanpa mengubah mekanisme pairing. Uji regresi lama tetap dipertahankan; ditambah uji siklus otomatis Serambi dan pengaturan online. Seluruh 35 pengujian lokal lengkap lulus. Build APK dan pemasangan fisik tetap harus diverifikasi. Cabang Cloudflare `development/modern-online` diselaraskan dengan commit yang sama melalui fast-forward, tanpa mengubah secrets.


## 28 Desember 2026 — APK pembaruan tanpa bentrok
- Pertahankan applicationId dan sertifikat permanen: TV `id.jammasjid.digital`, Remote `id.jammasjid.remote`.
- Naikkan jalur versi ke TV 1.2.x (versionCode 200 + nomor run GitHub) dan Remote 1.1.x (100 + nomor run). Versi terverifikasi sebelumnya: TV 133 dan Remote 34.
- Workflow menolak APK bila sertifikat permanen tidak cocok, package ID salah, nomor versi salah atau tidak melampaui build rilis sebelumnya. APK resmi: JamMasjid-TV-UPDATE.apk dan Remote-JamMasjid-UPDATE.apk.
- Instal menimpa APK permanen lama, jangan uninstall atau hapus penyimpanan; data, pengaturan dan pairing tidak diubah oleh pembaruan ini. APK debug atau APK lama bertanda tangan lain tidak bisa ditimpa tanpa kunci yang sama; bila Android menolak, berhenti dan periksa APK lama terlebih dahulu.
- Belum diuji pemasangan langsung pada TV/HP pemilik. Tidak mengubah kode layar, fitur, pairing, Cloudflare maupun kunci.

## 28 Desember 2026 — Informasi layar penuh dan daftar jadwal kajian

- Acuan video: pengumuman/nasihat, jadwal kajian, laporan keuangan dan QRIS donasi bergantian menggunakan hampir seluruh area layar. Tampilan Jam Masjid menggunakan desain asli: panel terang, header hijau gelap, waktu serta jadwal berikutnya di bagian bawah.
- Pilihan baru **Ukuran slide informasi > Layar penuh + jam kecil** dukung seluruh 8 frame. Default tetap Panel biasa + jadwal salat untuk menjaga pengaturan lama.
- Mode Otomatis Bergantian dengan layar penuh: kembali ke jam/jadwal salat selama durasi foto yang disetel (bahkan tanpa foto), lalu semua slide informasi, kemudian YouTube jika disetel. Mode Slide Informasi mengulang semua slide tanpa kembali ke jam utama. Mode foto, YouTube dan video lokal sendiri tetap memakai frame biasa.
- Pengumuman, kajian tunggal dan foto penceramah, daftar kajian baru, laporan kas, donasi, nasihat, petugas Jumat, agenda serta barang hilang/tertinggal memakai area besar yang sama. Header dapat diklik untuk membuka pengaturan TV; jam, waktu salat berikutnya, hitung mundur dan teks berjalan tetap tampil di bagian bawah.
- Daftar kajian: satu baris per jadwal `Hari/tanggal | Jam | Penceramah | Tema`. Tanggal ISO YYYY-MM-DD yang sudah lewat disembunyikan; hari berulang tetap tampil. Empat baris per halaman dan seluruh halaman ikut bergantian; kosongkan daftar untuk menyembunyikannya. Isi maksimal 2400 karakter. Jadwal tunggal lama tetap terpisah.
- Hitung mundur persiapan salat 10 menit dan iqomah punya prioritas di atas layar penuh. Pengaturan lokal dan online memakai kemampuan baru `fullscreenVersion: 1`; relay menolak pengaturan baru bagi TV lama. QRIS, foto, video tetap lokal. Kunci, package ID, port, PIN dan pairing tidak berubah.
- 40 uji Node (termasuk 35 sebelumnya) lulus: perputaran mode/slide, agenda multi-halaman, filter tanggal dan teks aman, perubahan via remote lokal/online serta alur antrean/ACK pada TV lama dan baru. Pengujian browser CI 4 resolusi, build APK, deploy Worker terbaru dan pemasangan pada perangkat fisik masih harus diverifikasi.

- Uji visual pertama mendeteksi bingkai klasik menyisakan tepi pada 1080p. Aturan CSS layar penuh kini meniadakan border hanya saat slide informasi layar penuh aktif; bingkai lama tetap utuh pada mode normal. Pengujian ulang CI diperlukan.

## 28 Desember 2026 — Remote modern: menu yang sama lokal dan online
- Dashboard responsif dengan pratinjau konfigurasi (bukan siaran langsung), indikator koneksi asli, pilihan Wi-Fi/Online, dan 12 menu: tampilan, salat, pengumuman, kajian, kas, donasi, Jumat, agenda, nasihat, media, barang, identitas.
- Form dipecah sesuai fungsi TV; ID, pilihan, tipe dan payload kontrol lama serta protokol LAN/Cloudflare dipertahankan. Satu tombol Simpan dan Refresh pada halaman pengeditan. Pengaturan tidak tampil sebelum data TV dimuat.
- Foto, logo, foto penceramah, QRIS dan video lokal tetap dikirim lewat Wi-Fi; pengaturan teks, jadwal, tampilan serta URL media online tetap dapat diakses jarak jauh. Akses pairing dan tanda tangan APK tidak diubah.
- 40 uji regresi Node lulus, seluruh kontrol asli dan skrip koneksi tetap sama. CI browser baru memeriksa 12 menu di dua moda, 320/390/768 px, pengiriman online, upload lokal dan simpan Wi-Fi; hasil CI dan pemasangan fisik perlu diverifikasi.

## 29 Desember 2026 — Undangan Remote online dari TV
- Aktivasi TV Token Manager tetap sekali pakai (15 menit untuk pemasangan pertama); kredensial TV dan HP terdaftar tidak kedaluwarsa selama layanan tersedia dan akses tidak dicabut. Pengaturan dan data yang sudah tersimpan tidak diubah.
- TV resmi yang telah diaktivasi dapat membuat kode JR- acak 128-bit, menyalin/membagikan ke takmir, membatalkan undangan yang belum dipakai, serta melihat daftar dan mencabut akses per HP. Kode undangan berlaku 24 jam, satu kali untuk satu HP. Kode baru membatalkan kode lama yang belum digunakan, bukan HP terdaftar. Jangan membagikan kode aktivasi admin.
- APK Remote: Online > Pengaturan koneksi > Kode undangan Remote. HP dapat pairing dari internet tanpa Wi-Fi/PIN lokal; setelahnya kredensial tersimpan melalui penyimpanan privat yang sudah ada. Undangan tidak menimpa TV yang telah tersimpan. Pairing Wi-Fi lama, token lama, limit 20 HP, dan semua fitur tampilan tetap tersedia.
- Worker menggunakan registry yang sama dengan tambahan properti opsional; tidak ada reset atau migrasi basis data. Hash undangan disimpan tanpa kode mentah. Disable/rotate/revoke-all membatalkan undangan. Kunci APK, applicationId, binding dan secrets tidak berubah.
- 46 uji Node lulus (40 lama + 6 baru), termasuk otorisasi, isolasi TV, penggunaan ganda, kedaluwarsa, kapasitas, pencabutan per HP, pemulihan respons terputus dan penyimpanan kredensial. Build/sertifikat APK dari Actions, deployment Cloudflare dan uji perangkat fisik harus diperiksa sebelum menyatakan rilis siap.
- Tombol Bagikan memakai fasilitas berbagi Android TV jika tersedia; jika tidak, kode dapat disalin atau dicatat lalu dikirim oleh takmir via HP.
