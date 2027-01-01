# Mode Ramadan — tambahan Jam Masjid TV + Remote HP
**Branch uji: feature/ramadan-v1**. Fitur nonaktif saat pertama dipasang; normal frame, mode video, slide, PIN, token TV, pairing HP, serta identitas dan kunci APK tetap memakai mekanisme lama.

## Penggunaan takmir
1. Perbarui APK TV dan Remote dengan APK rilis bertanda tangan yang sama (jangan uninstall aplikasi lama).
2. Buka Remote – menu **Mode Ramadan** – **Muat / cek konfirmasi jadwal TV**.
3. Tentukan tanggal 1 Ramadan sesuai ketetapan setempat, 29 atau 30 hari; centang aktifkan. Waktu di TV mengikuti zona waktu perangkat; cocokkan dengan zona lokasi masjid di menu Jadwal Salat.
4. Pilih gabungan jadwal + kultum, jadwal harian, poster, bergantian, atau tabel kalender (10 hari per halaman). Durasi tayangan 5–120 detik. Tersedia hitung mundur Imsak/berbuka.
5. Pilih hari. Isi waktu manual jika ada koreksi, atau kosongkan untuk mengikuti perhitungan / jadwal TV dan koreksi lama. Imsak mengikuti Subuh dikurangi interval (default 10 menit), kecuali diisi manual; Tarawih manual. Selama periode Ramadan aktif, koreksi 6 waktu salat ikut dipakai oleh logika iqamah lama; setelah periode selesai, waktu reguler kembali. Selalu cocokkan dengan jadwal resmi masjid setempat.
6. Isi jenis kultum/pengajian, nama ustadz, tema, jam. Pilih foto ustadz atau poster. Unggah melalui Wi-Fi lokal saja; gambar JPEG dikompresi dan disimpan di folder tersendiri TV, tidak masuk slideshow foto biasa atau Cloudflare. Pilih hari lain untuk menyusun seluruh bulan. Jika tidak ada kegiatan, layar poster otomatis kembali ke jadwal.
7. **Simpan jadwal Ramadan ke TV**. Online: status antrean bukan konfirmasi. Muat / cek konfirmasi setelah TV tersambung.
8. Setelah Ramadan, hilangkan centang Aktifkan atau biarkan periode berakhir otomatis. Data tetap tersimpan; untuk tahun berikutnya ubah tanggal mulai, jumlah hari, jadwal dan poster. Tombol sembunyikan foto melepas referensi, tidak menghapus file fisik. Penyimpanan poster dibatasi 64 MiB.
9. Untuk masuk admin dari TV, klik nama masjid di header Ramadan. Iqamah dan peringatan salat Serambi tetap lebih tinggi prioritasnya daripada layar Ramadan.

## Pemasangan teknis
- TV: repository `Jam-Masjid/Jam_Masjid-pembaruan-file`, remote: `Jam-Masjid/remot_masjid`; Remote HTML identik di kedua repositori.
- Untuk online, Worker relay harus diperbarui menggunakan proyek `cloudflare/` lengkap (termasuk sumber validator `app/src/main/assets/ramadan-core.js`), dengan Wrangler dari folder cloudflare. Jangan membuat Worker baru, mengganti binding Durable Object, migrasi, token, ataupun secret yang ada. Backup versi Worker dan verifikasi environment sebelum deployment. **Belum ada deployment produksi.** Wi-Fi lokal tidak memerlukan update Worker.
- Mode Ramadan menambah capability `ramadanVersion=1`; TV atau Worker lama tidak akan menerima update Ramadan dari Remote. Jadwal metadata saja masuk relay, gambar tidak.
- APK harus dibangun dengan workflow permanen yang ada; package ID, sertifikat yang diharapkan, dan perhitungan versi build tidak diubah. Jangan instal APK debug untuk menggantikan rilis lama. Jangan merge/deploy sebelum pengujian perangkat fisik.
- Uji Node: `node --test cloudflare/*.test.mjs` (TV), `node --test tests/remote.test.mjs` (remote). Uji Chromium: `node tests/ramadan-browser.cjs` setelah Playwright tersedia. Uji langsung dengan TV + HP diperlukan, termasuk media lokal, pairing online, upload dan aktivasi/nonaktif.
