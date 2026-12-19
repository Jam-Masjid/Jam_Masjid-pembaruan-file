# Jam Masjid — versi pengembangan Modern Online
- Layar TV hijau tua/emas, jam digital besar, jadwal dengan waktu berikutnya yang menonjol.
- Foto latar dipreload & crossfade, slide informasi masuk dengan transisi pendek, animasi berat blur tidak digunakan.
- Hitung mundur iqomah tidak lagi bergantung pada tepat detik 0; penyimpanan settings memakai AtomicFile.
- Mode layar, jadwal, foto, dan data lama tetap menggunakan skema pengaturan asli.
- Sinkron online opsional menggunakan Cloudflare Worker + Durable Object: [Panduan aktivasi](cloudflare/README.md).
- Remote pada Wi-Fi lokal masih tersedia. Alamat Worker otomatis terisi; aktivasi TV menggunakan TV_TOKEN satu kali. APK remot meminta izin online saat pairing lokal dengan code fingerprint, menyimpan akses HP secara privat, dan tersambung ulang otomatis. Browser /remote tetap mendukung token manual.
- Pengurus dapat mencabut seluruh akses HP hasil pairing dari pengaturan TV. Secret utama tidak ditanam di APK.
- Build APK dari branch development/modern-online. Uji versi debug di perangkat cadangan; pastikan signature sebelum memasang di atas versi lama.
