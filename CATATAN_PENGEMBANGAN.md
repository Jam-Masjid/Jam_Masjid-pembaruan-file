# Catatan Pengembangan Jam Masjid Online

Pembaruan catatan: 21 Desember 2026.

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
