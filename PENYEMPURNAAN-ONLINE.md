# Jam Masjid — versi pengembangan Modern Online
- Layar TV hijau tua/emas, jam digital besar, jadwal dengan waktu berikutnya yang menonjol.
- Foto latar dipreload & crossfade, slide informasi masuk dengan transisi pendek, animasi berat blur tidak digunakan.
- Hitung mundur iqomah tidak lagi bergantung pada tepat detik 0; penyimpanan settings memakai AtomicFile.
- Mode layar, jadwal, foto, dan data lama tetap menggunakan skema pengaturan asli.
- Sinkron online opsional menggunakan Cloudflare Worker + Durable Object: [Panduan aktivasi](cloudflare/README.md).
- Remote pada Wi-Fi lokal masih tersedia. Alamat Worker otomatis terisi; aktivasi TV menggunakan TV_TOKEN satu kali. APK remot meminta izin online saat pairing lokal dengan code fingerprint, menyimpan akses HP secara privat, dan tersambung ulang otomatis. Browser /remote tetap mendukung token manual.
- Pengurus dapat mencabut seluruh akses HP hasil pairing dari pengaturan TV. Secret utama tidak ditanam di APK.
- Build APK dari branch development/modern-online. Uji versi debug di perangkat cadangan; pastikan signature sebelum memasang di atas versi lama.

## Pilihan desain frame TV

- Enam desain asli: Modern Hijau (default lama), Panorama Terang, Panel Kiri, Panel Kanan, Analog Klasik, dan Digital Besar.
- TV: Pengaturan → Desain frame TV → pilih pratinjau → Simpan Pengaturan.
- Remot: pada Wi-Fi lokal pilih Identitas Masjid & Mode Layar; untuk jarak jauh pilih Desain frame TV pada tab Online dan kirim perubahan. Preview adalah ilustrasi susunan, bukan foto masjid sebenarnya.
- Frame tersimpan bersama konfigurasi; jadwal salat, teks, foto, slide informasi, mode YouTube, iqomah dan akses online tetap menggunakan data yang sama. Jika TV lama belum mendukung frame, pilihan pada remot dinonaktifkan sampai TV diperbarui.

## Aktivasi Token Manager
Tambahan: APK pengelola terpisah dan halaman /manager untuk membuat kode aktivasi TV per masjid. Token lama, pairing, semua frame dan fungsi sebelumnya tetap bekerja. Lihat cloudflare/README.md.
