(() => {
  const KEY = 'jammasjid.digital.v2.settings';
  const DB = 'JamMasjidMediaV2';
  const STORE = 'photos';
  const baseNames = ['Subuh', 'Syuruq', 'Dzuhur', 'Ashar', 'Maghrib', 'Isya'];

  const defaults = {
    displayMode: 'background',
    ramadanPlan: '',
    infoLayout: 'panel',
    kajianAgenda: '',
    frameStyle: 'classic',
    infoSlideDuration: 12,
    mosque: 'Masjid Nurul Himmah',
    location: 'Surabaya, Jawa Timur',
    scheduleMode: 'auto', // 'auto' (koordinat) | 'manual'
    latitude: -7.2575,
    longitude: 112.7521,
    timezone: 7,
    hijriOffset: 0,
    fridayMode: 'auto',
    times: ['04:05', '05:23', '11:44', '15:07', '17:57', '19:11'],
    iq: ['15', '0', '10', '10', '5', '10'],
    offsets: ['2', '0', '2', '2', '2', '2'], // ihtiyat +2 menit
    kasAwal: 12500000,
    kasMasuk: 2350000,
    kasKeluar: 850000,
    kasPeriode: '',
    kasRincianMasuk: '',
    kasRincianKeluar: '',
    donasiRekening: '',
    donasiNote: '',
    nasihatJudul: '',
    nasihatIsi: '',
    nasihatSumber: '',
    donasiQr: '',
    kasNote: 'Infaq Jumat & Kotak Amal Masjid',
    jumatKhatib: 'Ustadz H. Ahmad Fauzi, Lc.',
    jumatImam: 'Ustadz Muhammad Ridwan',
    jumatMuadzin: 'Bapak Sutrisno',
    jumatTema: 'Memakmurkan Masjid sebagai Pusat Peradaban Umat',
    announcement: '1. Kajian Rutin Ahad Ba\'da Subuh bersama Ustadz Ahmad.\n2. Mari jaga kebersihan dan ketertiban lingkungan masjid.',
    report: 'Program Santunan Anak Yatim & Dhuafa akan dilaksanakan pada hari Ahad pekan depan pukul 09.00 WIB.',
    message: 'Selamat datang di masjid kami • Harap matikan atau senyapkan nada dering ponsel saat memasuki area salat • Luruskan dan rapatkan shaf.',
    youtube: '',
    backgroundUrl: '',
    slideDuration: 15,
    photoIds: [],
    serverPhotos: [],
    serverVideos: [],
    logo: '',
    barangTinggal: '',
    barangInfo: '',
    kehilanganList: '',
    kehilanganInfo: '',
    pengajianTanggal: '',
    pengajianJam: '',
    pengajianPenceramah: '',
    pengajianTema: '',
    pengajianFoto: '',
    updatedAt: 0
  };

  const frameStyles = ['modern', 'panorama', 'left', 'right', 'heritage', 'digital', 'classic', 'serambi'];
  const safeFrame = value => frameStyles.includes(value) ? value : 'classic';

  const getSettings = () => {
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    } catch (e) {
      return { ...defaults };
    }
  };

  let cfg = getSettings();
  let photoUrls = [];
  let bgSlide = 0;
  let bgTimer = null;
  let infoSlide = 0;
  let infoTimer = null;
  let infoScrollTimer = null;
  let configuredMode = null;
  let activeStage = null;
  let autoTimer = null;
  let displayedInfo = null;
  let iqomahEndTimestamp = 0;
  let iqomahPrayerName = '';
  let lastTriggeredMinute = '';
  let lastSyncedUpdatedAt = -1;
  let syncPromise = null;
  let photoLoadVersion = 0;

  const el = (id) => document.getElementById(id);
  const rupiah = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const defaultLogoHtml = document.querySelector('.mosque-logo')?.innerHTML || '';
  // Perubahan logo / foto penceramah yang belum disimpan (undefined = tidak diubah, '' = dihapus)
  let pendingLogo;
  let pendingFoto;
  let pendingDonationQr;
  let donationReading = false;
  const donationQrValid = v => typeof v === 'string' && v.length <= 550000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
  function readDonationQr(file) {
    return new Promise((resolve,reject) => {
      if (!file || file.size > 400 * 1024 || !['image/png','image/jpeg','image/webp'].includes(file.type)) {
        reject(new Error('Pilih PNG/JPEG/WebP maksimal 400 KB.')); return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca QRIS.'));
      reader.onload = () => {
        const value = reader.result;
        if (!donationQrValid(value)) { reject(new Error('Format gambar tidak valid.')); return; }
        const img = new Image();
        img.onload = () => img.width > 0 && img.height > 0 && img.width <= 4096 && img.height <= 4096
          ? resolve(value) : reject(new Error('Ukuran gambar maksimal 4096 piksel.'));
        img.onerror = () => reject(new Error('Gambar tidak dapat dibuka.'));
        img.src = value;
      };
      reader.readAsDataURL(file);
    });
  }
  function showDonationQr(value) {
    const box = el('donasiQrPreview');
    box.textContent = 'Belum ada QRIS';
    if (donationQrValid(value)) {
      const img = document.createElement('img'); img.src = value; img.alt = 'QRIS donasi masjid';
      box.textContent = ""; box.appendChild(img);
    }
  }


  function fileToDataUrl(file, maxSize, mime, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (mime === 'image/jpeg') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL(mime, quality));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatTanggalPengajian(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str || '');
    if (!m) return '';
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('id-ID', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  // --- SINKRONISASI DENGAN SERVER LOKAL NANOHTTPD ---
  function getPairingPin() {
    return localStorage.getItem('jammasjid.pairing.pin') || new URLSearchParams(location.search).get('pin') || '';
  }

  function apiHeaders() {
    const h = { 'Content-Type': 'application/json' };
    const pin = getPairingPin();
    if (pin) h['X-Pairing-Pin'] = pin;
    return h;
  }

  async function refreshNetworkPairingInfo() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.getNetworkInfo === 'function') {
        const info = JSON.parse(window.AndroidBridge.getNetworkInfo());
        if (info.pin) localStorage.setItem('jammasjid.pairing.pin', info.pin);
        if (el('pairingUrlDisplay')) {
          const urls = info.allRemoteUrls && info.allRemoteUrls.length ? info.allRemoteUrls.join('  atau  ') : info.remoteUrl;
          el('pairingUrlDisplay').textContent = urls || 'Hubungkan TV/HP ke Wi-Fi';
        }
        if (el('pairingPinDisplay')) {
          el('pairingPinDisplay').textContent = info.pin || '----';
        }
        return;
      }
    } catch (e) {}

    try {
      const res = await fetch('/api/config', { headers: apiHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (data.pairingPin) localStorage.setItem('jammasjid.pairing.pin', data.pairingPin);
        if (el('pairingPinDisplay')) el('pairingPinDisplay').textContent = data.pairingPin || '----';
        if (el('pairingUrlDisplay')) el('pairingUrlDisplay').textContent = `${location.origin}/remote`;
      }
    } catch (e) {}
  }

  async function pushSettingsToServer(payload) {
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify(Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'ramadanPlan' && key !== 'ramadanVersion')))
      });
      if (res.ok) {
        const json = await res.json();
        if (json.config) {
          cfg = { ...cfg, ...json.config };
          lastSyncedUpdatedAt = cfg.updatedAt || Date.now();
          localStorage.setItem(KEY, JSON.stringify(cfg));
          return true;
        }
      }
    } catch (e) {
      console.warn('Sync ke server lokal dilewati:', e);
    }
    return false;
  }

  window.syncFromServer = async function(force = false) {
    if (syncPromise) {
      // A save or native remote notification must not be dropped merely because
      // a scheduled poll is still reading the older configuration.
      await syncPromise;
      if (force) return window.syncFromServer(true);
      return;
    }
    const pending = (async () => {
      try {
        const res = await fetch('/api/config?t=' + Date.now(), { headers: apiHeaders() });
        if (!res.ok) return;
        const remoteCfg = await res.json();
        if (remoteCfg.pairingPin) {
          localStorage.setItem('jammasjid.pairing.pin', remoteCfg.pairingPin);
        }
        const remoteUpdated = Number(remoteCfg.updatedAt || 0);
        if (force || remoteUpdated > lastSyncedUpdatedAt) {
          lastSyncedUpdatedAt = remoteUpdated;
          cfg = { ...cfg, ...remoteCfg };
          localStorage.setItem(KEY, JSON.stringify(cfg));
          renderSettings();
          await loadPhotos();
          // Jangan timpa formulir admin yang sedang diedit.
        }
      } catch (e) { console.warn('Sinkron tampilan:', e); }
    })();
    syncPromise = pending;
    try { await pending; } finally {
      if (syncPromise === pending) syncPromise = null;
    }
  };

  // --- PERHITUNGAN HISAB WAKTU SALAT OTOMATIS (KEMENAG RI: SUBUH 20°, ISYA 18°) ---
  function calculatePrayerTimes(dateObj, lat, lng, tz, includeDhuha = false) {
    const D2R = Math.PI / 180;
    const R2D = 180 / Math.PI;
    const fixAngle = (a) => a - 360 * Math.floor(a / 360);
    const fixHour = (a) => a - 24 * Math.floor(a / 24);

    let year = dateObj.getFullYear();
    let month = dateObj.getMonth() + 1;
    const day = dateObj.getDate();
    if (month <= 2) {
      year -= 1;
      month += 12;
    }
    const A = Math.floor(year / 100);
    const B = 2 - A + Math.floor(A / 4);
    const jd = Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + B - 1524.5;

    const sunPosition = (jdVal) => {
      const D = jdVal - 2451545.0;
      const g = fixAngle(357.529 + 0.98560028 * D);
      const q = fixAngle(280.459 + 0.98564736 * D);
      const L = fixAngle(q + 1.915 * Math.sin(g * D2R) + 0.020 * Math.sin(2 * g * D2R));
      const e = 23.439 - 0.00000036 * D;
      const RA = fixAngle(Math.atan2(Math.cos(e * D2R) * Math.sin(L * D2R), Math.cos(L * D2R)) * R2D) / 15;
      const eqt = q / 15 - RA;
      const decl = Math.asin(Math.sin(e * D2R) * Math.sin(L * D2R)) * R2D;
      return { decl, eqt };
    };

    const midDay = (time) => {
      const eqt = sunPosition(jd + time).eqt;
      return fixHour(12 - eqt);
    };

    const sunAngleTime = (angle, time, isCCW) => {
      const decl = sunPosition(jd + time).decl;
      const noon = midDay(time);
      const num = -Math.sin(angle * D2R) - Math.sin(decl * D2R) * Math.sin(lat * D2R);
      const den = Math.cos(decl * D2R) * Math.cos(lat * D2R);
      const cosVal = Math.max(-1, Math.min(1, num / den));
      const t = (1 / 15) * (Math.acos(cosVal) * R2D);
      return noon + (isCCW ? -t : t);
    };

    const asrTime = (factor, time) => {
      const decl = sunPosition(jd + time).decl;
      const angle = -Math.atan(1 / (factor + Math.tan(Math.abs(lat - decl) * D2R))) * R2D;
      return sunAngleTime(angle, time, false);
    };

    const fajr = sunAngleTime(20, 5 / 24, true);
    const sunrise = sunAngleTime(0.833, 6 / 24, true);
    const dhuhr = midDay(12 / 24);
    const asr = asrTime(1, 13 / 24);
    const maghrib = sunAngleTime(0.833, 18 / 24, false);
    const isha = sunAngleTime(18, 18 / 24, false);

    const raw = [fajr, sunrise, dhuhr, asr, maghrib, isha];
    // Only requested by the optional Ramadan calendar; regular salat remains six values.
    if (includeDhuha) raw.push(sunAngleTime(-4.5, 7 / 24, true));
    return raw.map((t) => {
      const local = fixHour(t + tz - lng / 15);
      const totalMins = Math.round(local * 60);
      const hh = Math.floor(totalMins / 60) % 24;
      const mm = totalMins % 60;
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    });
  }

  // --- PENYIMPANAN & UPLOAD FOTO (SERVER LOKAL + INDEXEDDB CADANGAN) ---
  function dbOpen() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }

  function compressImageToDataUrl(file, maxWidth = 1280, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxWidth / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function saveGalleryFiles(files) {
    let savedCount = 0;
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      try {
        const dataUrl = await compressImageToDataUrl(f);
        // 1. Upload ke server NanoHTTPD agar tersimpan permanen di internal storage APK
        let uploadedToServer = false;
        try {
          const res = await fetch('/api/photos/upload', {
            method: 'POST',
            headers: apiHeaders(),
            body: JSON.stringify({ name: f.name, dataUrl })
          });
          if (res.ok) {
            const json = await res.json();
            if (json.photos) cfg.serverPhotos = json.photos;
            uploadedToServer = true;
          }
        } catch (e) {}

        // 2. Cadangan ke IndexedDB jika server belum merespons
        if (!uploadedToServer) {
          const db = await dbOpen();
          const id = 'p' + Date.now() + Math.random().toString(16).slice(2);
          await new Promise((res, rej) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put({ id, dataUrl });
            tx.oncomplete = res;
            tx.onerror = () => rej(tx.error);
          });
          db.close();
          cfg.photoIds.push(id);
        }
        savedCount++;
      } catch (err) {
        console.error('Gagal menyimpan gambar:', err);
      }
    }
    localStorage.setItem(KEY, JSON.stringify(cfg));
    await loadPhotos();
    return savedCount;
  }

  async function photoGet(id) {
    const db = await dbOpen();
    const item = await new Promise((res, rej) => {
      const r = db.transaction(STORE).objectStore(STORE).get(id);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    db.close();
    if (!item) return null;
    if (item.dataUrl) return item.dataUrl;
    if (item.blob) return URL.createObjectURL(item.blob);
    return null;
  }

  async function clearAllPhotos() {
    try {
      await fetch('/api/photos/delete', {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ id: 'ALL' })
      });
    } catch (e) {}

    try {
      const db = await dbOpen();
      await new Promise((res) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).clear();
        tx.oncomplete = res;
        tx.onerror = res;
      });
      db.close();
    } catch (e) {}
    cfg.photoIds = [];
    cfg.serverPhotos = [];
    localStorage.setItem(KEY, JSON.stringify(cfg));
    await loadPhotos();
  }

  // --- JAM ANALOG ---
  function buildAnalogDial() {
    const ticksWrap = el('dialTicks');
    const numsWrap = el('dialNumbers');
    if (!ticksWrap || !numsWrap) return;

    let ticksHtml = '';
    for (let i = 0; i < 60; i++) {
      const isMajor = i % 5 === 0;
      ticksHtml += `<div class="dial-tick ${isMajor ? 'major' : ''}" style="transform: rotate(${i * 6}deg)"></div>`;
    }
    ticksWrap.innerHTML = ticksHtml;

    let numsHtml = '';
    for (let n = 1; n <= 12; n++) {
      const angle = (n * 30 - 90) * (Math.PI / 180);
      const r = 36;
      const x = 50 + r * Math.cos(angle);
      const y = 50 + r * Math.sin(angle);
      numsHtml += `<span class="dial-num" style="left:${x}%;top:${y}%">${n}</span>`;
    }
    numsWrap.innerHTML = numsHtml;
  }

  // --- KALENDER HIJRIAH ---
  function getHijriDate(dateObj, offsetDays = 0) {
    try {
      const shifted = new Date(dateObj.getTime() + Number(offsetDays || 0) * 86400000);
      const formatted = new Intl.DateTimeFormat('id-ID-u-ca-islamic-umalqura', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(shifted);
      return formatted.replace('AH', 'H');
    } catch (e) {
      return '';
    }
  }

  // --- WAKTU SALAT AKTIF ---
  function getPrayerLabels(now = new Date()) {
    const isFriday = now.getDay() === 5;
    return baseNames.map((name, idx) => {
      if (idx === 2) {
        if (cfg.fridayMode === 'always_jumuah') return "Jumu'ah";
        if (cfg.fridayMode === 'always_dzuhur') return 'Dzuhur';
        return isFriday ? "Jumu'ah" : 'Dzuhur';
      }
      return name;
    });
  }

  function timeToMinutes(t) {
    const [h, m] = (t || '00:00').split(':').map(Number);
    return h * 60 + m;
  }

  function adjust(t, offset) {
    const n = (timeToMinutes(t) + Number(offset || 0) + 1440) % 1440;
    return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  }

  function regularTimes(now = new Date()) {
    let base = cfg.times;
    if (cfg.scheduleMode === 'auto' && !isNaN(Number(cfg.latitude)) && !isNaN(Number(cfg.longitude))) {
      base = calculatePrayerTimes(now, Number(cfg.latitude), Number(cfg.longitude), Number(cfg.timezone || 7));
    }
    return base.map((t, i) => adjust(t, cfg.offsets?.[i] || 0));
  }

  // Derive Dhuha from the solar interval (altitude +4°30′) and the actual
  // Terbit shown in the Ramadan plan, including any manual correction.
  function ramadanDhuha(date, displayedSunrise) {
    const lat = Number(cfg.latitude), lng = Number(cfg.longitude), tz = Number(cfg.timezone || 7);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !Number.isFinite(tz)) return '—';
    const times = calculatePrayerTimes(date, lat, lng, tz, true);
    const interval = (timeToMinutes(times[6]) - timeToMinutes(times[1]) + 1440) % 1440;
    if (interval < 1 || interval > 180) return '—';
    return adjust(displayedSunrise, interval);
  }

  function effectiveTimes(now = new Date()) {
    const base = regularTimes(now);
    const row = window.MasjidRamadan?.row(cfg, now);
    return row ? window.MasjidRamadanCore.prayers(row, base) : base;
  }

  function renderTimes(now = new Date()) {
    const times = effectiveTimes(now);
    const labels = getPrayerLabels(now);
    if (el('times')) {
      el('times').innerHTML = labels
        .map(
          (n, i) =>
            `<div class="prayer-card" data-prayer="${i}">
              <div class="name">${n}</div>
              <div class="time">${times[i]}</div>
            </div>`
        )
        .join('');
    }
  }

  // --- SLIDE INFORMASI ---
  function getInfoSlides() {
    const slides = [];
    const saldoAkhir = (Number(cfg.kasAwal) || 0) + (Number(cfg.kasMasuk) || 0) - (Number(cfg.kasKeluar) || 0);

    if (cfg.frameStyle === 'serambi' || cfg.kasPeriode || cfg.kasRincianMasuk || cfg.kasRincianKeluar) {
      const lines = v => esc(v || '').split('\n').filter(x => x.trim()).map(x => '<li>'+x+'</li>').join('');
      slides.push({badge: 'LAPORAN KEUANGAN MASJID', html: `
        <div class="laporan-periode">${esc(cfg.kasPeriode || 'Ringkasan kas')}</div>
        <div class="laporan-ringkas">
          <div><small>Saldo awal</small><strong>${rupiah(cfg.kasAwal)}</strong></div>
          <div><small>Pemasukan</small><strong>+ ${rupiah(cfg.kasMasuk)}</strong></div>
          <div><small>Pengeluaran</small><strong>− ${rupiah(cfg.kasKeluar)}</strong></div>
          <div class="laporan-saldo"><small>Saldo akhir</small><strong>${rupiah(saldoAkhir)}</strong></div>
        </div>
        ${cfg.kasRincianMasuk || cfg.kasRincianKeluar ? `<div class="laporan-rincian">
          <section><h3>Rincian pemasukan</h3><ul>${lines(cfg.kasRincianMasuk) || '<li>—</li>'}</ul></section>
          <section><h3>Rincian pengeluaran</h3><ul>${lines(cfg.kasRincianKeluar) || '<li>—</li>'}</ul></section>
        </div>` : ''}
        ${cfg.kasNote ? `<p class="laporan-catatan">${esc(cfg.kasNote)}</p>` : ''}`
      });
    } else slides.push({
      badge: 'LAPORAN KEUANGAN / KAS MASJID',
      html: `
        <div class="kas-grid">
          <div class="kas-item"><span class="lbl">Saldo Awal</span><span class="val">${rupiah(cfg.kasAwal)}</span></div>
          <div class="kas-item"><span class="lbl">Pemasukan Pekan Ini</span><span class="val" style="color:#7ef59b">+ ${rupiah(cfg.kasMasuk)}</span></div>
          <div class="kas-item"><span class="lbl">Pengeluaran Pekan Ini</span><span class="val" style="color:#ff9494">- ${rupiah(cfg.kasKeluar)}</span></div>
          <div class="kas-item saldo"><span class="lbl">Saldo Akhir Kas Masjid</span><span class="val">${rupiah(saldoAkhir)}</span></div>
        </div>
        ${cfg.kasNote ? `<p style="margin-top:14px;font-size:0.8em;color:#d6e9ff;">Keterangan: ${esc(cfg.kasNote)}</p>` : ''}
      `
    });

    const hasQr = donationQrValid(cfg.donasiQr);
    if (hasQr || String(cfg.donasiRekening || '').trim()) {
      slides.push({badge:'DONASI MASJID', html:`
        <div class="donation-slide ${hasQr ? 'with-qr' : ''}">
          ${hasQr ? `<div class="donation-image"><img src="${esc(cfg.donasiQr)}" alt="QRIS donasi resmi masjid"></div>` : ''}
          <div class="donation-details"><h2>Berbagi untuk kemakmuran masjid</h2>
          ${hasQr ? '<p>Pindai QRIS dan periksa nama penerima.</p>' : ''}
          ${cfg.donasiRekening ? `<div class="donation-bank"><small>Rekening resmi</small><div>${esc(cfg.donasiRekening)}</div></div>` : ''}
          ${cfg.donasiNote ? `<p>${esc(cfg.donasiNote)}</p>` : ''}</div>
        </div>`});
    }
    if (String(cfg.nasihatIsi || '').trim()) {
      slides.push({badge:'PESAN UNTUK JAMAAH', html:`
        <article class="nasihat-slide">
          ${cfg.nasihatJudul ? `<h2>${esc(cfg.nasihatJudul)}</h2>` : ''}
          <p dir="auto">${esc(cfg.nasihatIsi)}</p>
          ${cfg.nasihatSumber ? `<small>${esc(cfg.nasihatSumber)}</small>` : ''}
        </article>`});
    }

    slides.push({
      badge: 'PETUGAS SALAT JUMAT PEKAN INI',
      html: `
        <div class="jumat-list">
          <div class="jumat-box"><small>Khatib</small><strong>${esc(cfg.jumatKhatib || '-')}</strong></div>
          <div class="jumat-box"><small>Imam</small><strong>${esc(cfg.jumatImam || '-')}</strong></div>
          <div class="jumat-box"><small>Muadzin / Bilal</small><strong>${esc(cfg.jumatMuadzin || '-')}</strong></div>
        </div>
        ${cfg.jumatTema ? `<div class="jumat-box" style="margin-top:8px"><small>Tema Khutbah</small><strong>${esc(cfg.jumatTema)}</strong></div>` : ''}
      `
    });

    // Slide Pengajian: otomatis disembunyikan jika tanggalnya sudah lewat
    const pjExpired = cfg.pengajianTanggal && cfg.pengajianTanggal < todayStr();
    if ((cfg.pengajianPenceramah || cfg.pengajianTema) && !pjExpired) {
      const tgl = formatTanggalPengajian(cfg.pengajianTanggal);
      const meta = [tgl ? `📅 ${esc(tgl)}` : '', cfg.pengajianJam ? `🕒 ${esc(cfg.pengajianJam)}` : ''].filter(Boolean).join(' &nbsp;•&nbsp; ');
      slides.push({
        badge: 'JADWAL PENGAJIAN',
        html: `
          <div class="pengajian-wrap">
            <div class="pengajian-foto">${cfg.pengajianFoto ? `<img src="${esc(cfg.pengajianFoto)}" alt="Penceramah">` : '<span>👤</span>'}</div>
            <div class="pengajian-info">
              <small>Penceramah</small>
              <strong>${esc(cfg.pengajianPenceramah) || '-'}</strong>
              ${meta ? `<div class="pj-meta">${meta}</div>` : ''}
              ${cfg.pengajianTema ? `<div class="pj-tema"><small>Tema</small>${esc(cfg.pengajianTema)}</div>` : ''}
            </div>
          </div>
        `
      });
    }

    // Optional multi-event agenda; retain the single pengajian slide and photo.
    const agenda = String(cfg.kajianAgenda || '').slice(0, 2400).split(/\r?\n/).map(row => {
      const cols = row.split('|').map(value => value.trim());
      return [cols[0] || '', cols[1] || '', cols[2] || '', cols.slice(3).join(' | ')];
    }).filter(row => row.some(Boolean) && !(/^\d{4}-\d{2}-\d{2}$/.test(row[0]) && row[0] < todayStr()));
    for (let i = 0; i < agenda.length; i += 4) {
      const rows = agenda.slice(i, i + 4);
      slides.push({badge: 'JADWAL KAJIAN MASJID', html: `
        <div class="kajian-table-wrap"><table class="kajian-table">
          <thead><tr><th>Hari / Tanggal</th><th>Waktu</th><th>Penceramah</th><th>Tema</th></tr></thead>
          <tbody>${rows.map(row => '<tr>' + row.map(value => '<td>' + esc(value || '—') + '</td>').join('') + '</tr>').join('')}</tbody>
        </table></div>
        ${agenda.length > 4 ? '<div class="kajian-page">Jadwal ' + (Math.floor(i/4)+1) + ' / ' + Math.ceil(agenda.length/4) + '</div>' : ''}`});
    }

    // Slide Barang Ketinggalan
    const barangList = String(cfg.barangTinggal || '').split('\n').map((x) => x.trim()).filter(Boolean);
    if (barangList.length) {
      slides.push({
        badge: 'BARANG KETINGGALAN',
        html: `
          <div class="barang-wrap">
            <ul class="barang-list">${barangList.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
            ${cfg.barangInfo ? `<div class="barang-info">ℹ️ ${esc(cfg.barangInfo)}</div>` : ''}
          </div>
        `
      });
    }

    // Slide Barang Kehilangan (jamaah mencari barang)
    const kehilanganItems = String(cfg.kehilanganList || '').split('\n').map((x) => x.trim()).filter(Boolean);
    if (kehilanganItems.length) {
      slides.push({
        badge: 'BARANG KEHILANGAN',
        html: `
          <div class="barang-wrap kehilangan">
            <div class="barang-info">Jamaah kehilangan barang berikut. Mohon info jika menemukan.</div>
            <ul class="barang-list">${kehilanganItems.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
            ${cfg.kehilanganInfo ? `<div class="barang-info">📞 ${esc(cfg.kehilanganInfo)}</div>` : ''}
          </div>
        `
      });
    }

    if (String(cfg.announcement || '').trim()) {
      slides.push({
        badge: 'PENGUMUMAN MASJID',
        html: `<div class="info-prose" style="white-space:pre-wrap">${esc(cfg.announcement)}</div>`
      });
    }

    if (String(cfg.report || '').trim()) {
      slides.push({
        badge: 'LAPORAN & AGENDA KEGIATAN',
        html: `<div class="info-prose" style="white-space:pre-wrap">${esc(cfg.report)}</div>`
      });
    }

    return slides;
  }

  function renderCurrentInfoSlide() {
    const slides = getInfoSlides();
    if (!slides.length) return;
    infoSlide = infoSlide % slides.length;
    const current = slides[infoSlide];
    const signature = JSON.stringify([current.badge, current.html, infoSlide, slides.length, cfg.infoLayout]);
    // Configuration polls must not interrupt an existing slide or restart its animation.
    if (signature === displayedInfo) return;
    displayedInfo = signature;
    if (el('slideBadge')) el('slideBadge').textContent = current.badge;
    if (el('slideContent')) {
      const content = el('slideContent');
      content.innerHTML = current.html;
      if (cfg.infoLayout === 'fullscreen') content.firstElementChild?.animate?.([{opacity:0.5},{opacity:1}], {duration:220,easing:'ease-out'});
      content.scrollTop = 0;
      clearInterval(infoScrollTimer);
      // TV users cannot scroll a long notice by hand. Let the content move gradually
      // during its configured display time, only if it exceeds the viewport.
      const started = Date.now();
      infoScrollTimer = setInterval(() => {
        const overflow = content.scrollHeight - content.clientHeight;
        if (overflow > 0 && !el('screen').hidden && !el('infoStage').hidden) {
          const progress = Math.max(0, Math.min(1, (Date.now() - started - 1200) / Math.max(1000, infoDuration() - 2200)));
          content.scrollTop = overflow * progress;
        }
      }, 150);
    }
    if (el('slideDots')) {
      el('slideDots').innerHTML = slides
        .map((_, idx) => `<span class="${idx === infoSlide ? 'active' : ''}"></span>`)
        .join('');
    }
  }

  const infoDuration = () => Math.max(5, Number(cfg.infoSlideDuration) || 12) * 1000;
  const mediaDuration = () => Math.max(15, Number(cfg.slideDuration) || 15) * 1000;

  function stopInfoSlider() {
    clearTimeout(infoTimer);
    clearInterval(infoScrollTimer);
    infoTimer = null;
    infoScrollTimer = null;
  }

  function startInfoSlider(onComplete) {
    stopInfoSlider();
    displayedInfo = null;
    infoSlide = 0;
    renderCurrentInfoSlide();
    const advance = () => {
      const count = getInfoSlides().length;
      if (onComplete && infoSlide + 1 >= count) {
        infoTimer = null;
        onComplete();
        return;
      }
      infoSlide = (infoSlide + 1) % Math.max(1, count);
      renderCurrentInfoSlide();
      infoTimer = setTimeout(advance, infoDuration());
    };
    infoTimer = setTimeout(advance, infoDuration());
  }

  // --- YOUTUBE EMBED ---
  function youtubeEmbed(url) {
    try {
      const u = new URL(url);
      let id = '';
      if (u.hostname.includes('youtu.be')) {
        id = u.pathname.slice(1);
      } else if (u.hostname.includes('youtube.com')) {
        id = u.searchParams.get('v') || u.pathname.split('/').filter(Boolean).pop();
      }
      if (!id) return '';
      return `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&mute=0&rel=0`;
    } catch (e) {
      return '';
    }
  }

  function isYoutubeLink(url) {
    return /youtube\.com|youtu\.be/i.test(url || '');
  }

  function syncVideoPause(blocked = el('screen').hidden || !el('iqomahOverlay').hidden || document.hidden) {
    // Information and legacy media remain usable even on TV WebViews without a video player.
    try { window.MasjidVideo?.syncPause(blocked); } catch (e) { console.warn('Pemutar video tidak tersedia:', e); }
  }

  function configuredYoutube() {
    const address = String(cfg.youtube || '').trim();
    return address ? youtubeEmbed(address) : '';
  }

  const fullInfoEnabled = () => cfg.infoLayout === 'fullscreen';
  function updateInfoLayout() {
    const full = activeStage === 'info' && fullInfoEnabled();
    el('screen').dataset.infoFullscreen = String(full);
    el('fullInfoHeader').hidden = !full;
    el('fullInfoFooter').hidden = !full;
  }

  function applyStageMode(mode, onInfoComplete) {
    stopInfoSlider();
    activeStage = mode;
    const infoStage = el('infoStage');
    const ytStage = el('youtubeStage');
    const ytFrame = el('youtube');
    const embedUrl = mode === 'youtube' ? configuredYoutube() : '';
    let videoActive = false;
    try {
      syncVideoPause();
      if (mode === 'video') videoActive = !!window.MasjidVideo?.show(cfg.serverVideos);
      else window.MasjidVideo?.hide();
    } catch (e) { console.warn('Video dilewati:', e); }
    // Enforce mutually exclusive visibility; old TV modes never rely on the video script.
    el('videoStage').hidden = !videoActive;
    infoStage.hidden = mode !== 'info';
    ytStage.hidden = !embedUrl;
    el('clockStage').hidden = videoActive || mode === 'info' || mode === 'ramadan' || !!embedUrl;
    el('screen').dataset.stage = el('clockStage').hidden ? 'media' : 'clock';
    updateInfoLayout();
    if (embedUrl) {
      if (ytFrame.getAttribute('src') !== embedUrl) ytFrame.src = embedUrl;
    } else if (ytFrame.hasAttribute('src')) ytFrame.removeAttribute('src');
    if (mode === 'info') startInfoSlider(onInfoComplete);
  }

  function automaticModes() {
    const modes = [];
    // A blank photo slot must not hide all information for the initial 15 seconds.
    const hasPhotos = (Array.isArray(cfg.serverPhotos) && cfg.serverPhotos.some(p => p?.url)) ||
      (Array.isArray(cfg.photoIds) && cfg.photoIds.length > 0) ||
      (String(cfg.backgroundUrl || '').trim() && !isYoutubeLink(cfg.backgroundUrl));
    if (hasPhotos || fullInfoEnabled()) modes.push('background');
    modes.push('info');
    if (configuredYoutube()) modes.push('youtube');
    return modes;
  }

  function advanceAutomatic(previous) {
    const modes = automaticModes();
    enterAutomatic(modes[(modes.indexOf(previous) + 1) % modes.length]);
  }

  function enterAutomatic(mode) {
    clearTimeout(autoTimer);
    autoTimer = null;
    if (mode === 'info') {
      // Finish every enabled information slide before switching to another medium.
      applyStageMode('info', () => advanceAutomatic('info'));
    } else {
      applyStageMode(mode);
      autoTimer = setTimeout(() => advanceAutomatic(mode), mediaDuration());
    }
  }

  function setupDisplayMode(now = new Date()) {
    const seasonal = window.MasjidRamadan?.active(cfg, now) === true;
    if (seasonal) {
      if (configuredMode !== 'ramadan') {
        clearTimeout(autoTimer); autoTimer = null;
        configuredMode = 'ramadan';
        applyStageMode('ramadan');
      }
      return;
    }
    const next = ['background', 'info', 'youtube', 'video', 'auto'].includes(cfg.displayMode) ? cfg.displayMode : 'background';
    if (configuredMode !== next) {
      clearTimeout(autoTimer);
      autoTimer = null;
      configuredMode = next;
      if (next === 'auto') enterAutomatic(automaticModes()[0]);
      else applyStageMode(next);
      return;
    }
    if (next === 'auto') {
      const modes = automaticModes();
      if (!modes.includes(activeStage)) enterAutomatic(modes[0]);
      else if (activeStage === 'info') renderCurrentInfoSlide();
      else if (activeStage === 'youtube') {
        const url = configuredYoutube();
        if (el('youtube').getAttribute('src') !== url) el('youtube').src = url;
      }
      // Polling and frame changes must not reset a running automatic cycle.
    } else if (next === 'info') renderCurrentInfoSlide();
    else if (next === 'video' || next === 'youtube') applyStageMode(next);
  }

  // --- SLIDESHOW BACKGROUND ---
  let activeBg = 0;
  let bgGeneration = 0;
  let currentBg = null;
  let photoSequence = null;
  function setBg(url) {
    url = url || '';
    if (currentBg === url) { ++bgGeneration; return; }
    const generation = ++bgGeneration;
    const layers = [el('background'), el('backgroundNext')];
    const show = () => {
      if (generation !== bgGeneration) return;
      const next = 1 - activeBg;
      layers[next].style.backgroundImage = url ? 'url(' + JSON.stringify(url) + ')' : '';
      layers[next].classList.add('visible');
      layers[activeBg].classList.remove('visible');
      activeBg = next;
      currentBg = url;
    };
    if (!url) { show(); return; }
    const image = new Image();
    image.onload = show;
    image.onerror = () => { /* Keep the last successfully loaded image. */ };
    image.src = url;
  }

  async function loadPhotos() {
    const version = ++photoLoadVersion;
    const urls = [];
    if (Array.isArray(cfg.serverPhotos)) {
      for (const p of cfg.serverPhotos) if (p && p.url) urls.push(p.url);
    }
    for (const id of cfg.photoIds || []) {
      const src = await photoGet(id);
      if (src) urls.push(src);
    }
    if (version !== photoLoadVersion) return;
    photoUrls = urls;
    startBgSlide();
  }

  function startBgSlide() {
    const sources = [...(photoUrls || [])];
    if (cfg.backgroundUrl && !isYoutubeLink(cfg.backgroundUrl)) {
      sources.push(cfg.backgroundUrl);
    }
    const signature = JSON.stringify([sources, Number(cfg.slideDuration) || 15]);
    if (signature === photoSequence) return;
    photoSequence = signature;
    if (bgTimer) clearInterval(bgTimer);
    bgTimer = null;
    if (!sources.length) {
      setBg('');
      return;
    }
    bgSlide = bgSlide % sources.length;
    setBg(sources[bgSlide]);
    if (sources.length > 1) {
      bgTimer = setInterval(() => {
        bgSlide = (bgSlide + 1) % sources.length;
        setBg(sources[bgSlide]);
      }, Math.max(5, Number(cfg.slideDuration) || 15) * 1000);
    }
  }

  // --- DETAK JAM REAL-TIME ---
  function tick() {
    const now = new Date();
    if ((window.MasjidRamadan?.active(cfg, now) === true) !== (configuredMode === 'ramadan')) setupDisplayMode(now);
    window.MasjidRamadan?.render(cfg, now, regularTimes, ramadanDhuha);
    const two = n => String(n).padStart(2, '0');
    el('digitalHours').textContent = two(now.getHours()) + ':' + two(now.getMinutes());
    el('digitalSeconds').textContent = two(now.getSeconds());
    el('serambiClock').textContent = two(now.getHours()) + ':' + two(now.getMinutes()) + ':' + two(now.getSeconds());
    el('fullInfoClock').textContent = el('serambiClock').textContent;
    const sec = now.getSeconds();
    const min = now.getMinutes();
    const hr = now.getHours() % 12;
    if (el('secondHand')) el('secondHand').style.transform = `rotate(${sec * 6}deg)`;
    if (el('minuteHand')) el('minuteHand').style.transform = `rotate(${min * 6 + sec * 0.1}deg)`;
    if (el('hourHand')) el('hourHand').style.transform = `rotate(${hr * 30 + min * 0.5}deg)`;

    const masehi = now.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    const hijri = getHijriDate(now, cfg.hijriOffset);
    if (el('dateBar')) {
      el('dateBar').textContent = hijri ? `${masehi} / ${hijri}` : masehi;
      el('fullInfoDate').textContent = el('dateBar').textContent;
    }

    const times = effectiveTimes(now);
    const labels = getPrayerLabels(now);
    const currentMinutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    let target = -1;
    let delta = Infinity;

    for (let i = 0; i < times.length; i++) {
      if (times[i] === currentHHMM && lastTriggeredMinute !== todayStr() + currentHHMM) {
        lastTriggeredMinute = todayStr() + currentHHMM;
        const iqMins = Number(cfg.iq?.[i] || 0);
        if (iqMins > 0 && i !== 1) {
          iqomahEndTimestamp = Date.now() - sec * 1000 - now.getMilliseconds() + iqMins * 60 * 1000;
          iqomahPrayerName = labels[i];
        }
      }

      const m = timeToMinutes(times[i]);
      let d = m - currentMinutes;
      if (d < 0) d += 1440;
      if (d < delta) {
        delta = d;
        target = i;
      }
    }

    if (target >= 0) {
      if (el('nextLabel')) el('nextLabel').textContent = labels[target];
      const totalSec = Math.floor(delta * 60);
      const hh = String(Math.floor(totalSec / 3600)).padStart(2, '0');
      const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
      const ss = String(totalSec % 60).padStart(2, '0');
      if (el('count')) el('count').textContent = `-${hh}:${mm}:${ss}`;
      el('fullInfoPrayer').textContent = labels[target] + ' · ' + times[target];
      el('fullInfoRemaining').textContent = `-${hh}:${mm}:${ss}`;

      document.querySelectorAll('.prayer-card').forEach((card, idx) => {
        const nameEl = card.querySelector('.name');
        const timeEl = card.querySelector('.time');
        if (nameEl) nameEl.textContent = labels[idx];
        if (timeEl) timeEl.textContent = times[idx];
        card.classList.toggle('active', idx === target);
      });
    }

    const prePrayer = el('serambiCountdown');
    const showPrePrayer = (cfg.frameStyle === 'serambi' || (fullInfoEnabled() && ['info','auto'].includes(cfg.displayMode))) && target >= 0 && target !== 1 && delta > 0 && delta <= 10;
    prePrayer.hidden = !showPrePrayer;
    if (showPrePrayer) {
      const remain = Math.round(delta * 60);
      el('serambiRemaining').textContent = two(Math.floor(remain / 60)) + ':' + two(remain % 60);
      el('serambiNextPrayer').textContent = 'Menjelang ' + labels[target] + ' · ' + times[target];
    }
    const iqOverlay = el('iqomahOverlay');
    if (iqOverlay) {
      const remMs = iqomahEndTimestamp - Date.now();
      if (remMs > 0) {
        iqOverlay.hidden = false;
        const remSec = Math.ceil(remMs / 1000);
        const im = String(Math.floor(remSec / 60)).padStart(2, '0');
        const is = String(remSec % 60).padStart(2, '0');
        if (el('iqomahTitle')) el('iqomahTitle').textContent = `MENUJU IQOMAH ${iqomahPrayerName.toUpperCase()}`;
        if (el('iqomahTimer')) el('iqomahTimer').textContent = `${im}:${is}`;
      } else {
        iqOverlay.hidden = true;
      }
    }
    syncVideoPause();
  }

  function renderSettings() {
    cfg = getSettings();
    el('screen').dataset.frame = safeFrame(cfg.frameStyle);
    if (el('mosque')) el('mosque').textContent = cfg.mosque;
    if (el('locationText')) el('locationText').textContent = cfg.location;
    if (el('tickerText') && el('tickerText').textContent !== cfg.message) el('tickerText').textContent = cfg.message;
    el('fullInfoMosque').textContent = cfg.mosque;
    el('fullInfoLocation').textContent = cfg.location;
    if (el('fullInfoRunning').textContent !== cfg.message) el('fullInfoRunning').textContent = cfg.message || '';
    el('fullInfoTicker').hidden = !String(cfg.message || '').trim();
    const logoBox = document.querySelector('.mosque-logo');
    if (logoBox) {
      logoBox.innerHTML = cfg.logo ? `<img src="${esc(cfg.logo)}" alt="Logo">` : defaultLogoHtml;
    }
    renderTimes();
    setupDisplayMode();
    updateInfoLayout();
  }

  function refreshAdminTimePreview() {
    const isAuto = el('scheduleMode').value === 'auto';
    const lat = Number(el('latitudeInput').value);
    const lng = Number(el('longitudeInput').value);
    const tz = Number(el('timezoneInput').value || 7);

    const calculated = isAuto && !isNaN(lat) && !isNaN(lng)
      ? calculatePrayerTimes(new Date(), lat, lng, tz)
      : cfg.times;

    baseNames.forEach((_, i) => {
      const inp = el(`time${i}`);
      if (!inp) return;
      if (isAuto) {
        inp.value = calculated[i] || '00:00';
        inp.readOnly = true;
        inp.style.background = '#eef3f8';
      } else {
        inp.readOnly = false;
        inp.style.background = '#fbfdff';
      }
    });
  }

  function totalSavedPhotoCount() {
    return (cfg.serverPhotos?.length || 0) + (cfg.photoIds?.length || 0);
  }

  // --- PANEL ADMIN ---
  function openAdminPanel(refreshNet = true) {
    el('screen').hidden = true;
    syncVideoPause(true);
    el('admin').hidden = false;
    if (refreshNet) refreshNetworkPairingInfo();

    el('displayMode').value = cfg.displayMode || 'background';
    el('infoLayout').value = fullInfoEnabled() ? 'fullscreen' : 'panel';
    el('kajianAgenda').value = cfg.kajianAgenda || '';
    el('videoHelp').textContent = (cfg.serverVideos?.length || 0) + ' video tersimpan. Upload melalui Remote HP di jaringan Wi-Fi yang sama. Video diputar tanpa suara.';
    const frameInput = document.querySelector('input[name="frameStyle"][value="' + safeFrame(cfg.frameStyle) + '"]');
    if (frameInput) frameInput.checked = true;
    el('infoSlideDuration').value = cfg.infoSlideDuration || 12;
    el('mosqueInput').value = cfg.mosque;
    el('location').value = cfg.location;
    el('scheduleMode').value = cfg.scheduleMode || 'auto';
    el('latitudeInput').value = cfg.latitude ?? -7.2575;
    el('longitudeInput').value = cfg.longitude ?? 112.7521;
    el('timezoneInput').value = cfg.timezone ?? 7;
    el('hijriOffset').value = cfg.hijriOffset || 0;
    el('fridayMode').value = cfg.fridayMode || 'auto';
    el('backgroundUrl').value = cfg.backgroundUrl;
    el('slideDuration').value = cfg.slideDuration;
    el('youtubeUrl').value = cfg.youtube;

    el('kasAwal').value = cfg.kasAwal ?? 0;
    el('kasMasuk').value = cfg.kasMasuk ?? 0;
    el('kasKeluar').value = cfg.kasKeluar ?? 0;
    el('kasNote').value = cfg.kasNote || '';
    el('kasPeriode').value = cfg.kasPeriode || '';
    el('kasRincianMasuk').value = cfg.kasRincianMasuk || '';
    el('kasRincianKeluar').value = cfg.kasRincianKeluar || '';
    el('donasiRekening').value = cfg.donasiRekening || '';
    el('donasiNote').value = cfg.donasiNote || '';
    el('nasihatJudul').value = cfg.nasihatJudul || '';
    el('nasihatIsi').value = cfg.nasihatIsi || '';
    el('nasihatSumber').value = cfg.nasihatSumber || '';
    pendingDonationQr = undefined;
    showDonationQr(cfg.donasiQr);
    el('donasiQrFile').value = '';

    el('jumatKhatib').value = cfg.jumatKhatib || '';
    el('jumatImam').value = cfg.jumatImam || '';
    el('jumatMuadzin').value = cfg.jumatMuadzin || '';
    el('jumatTema').value = cfg.jumatTema || '';

    el('announcementInput').value = cfg.announcement;
    el('reportInput').value = cfg.report;
    el('message').value = cfg.message;

    pendingLogo = undefined;
    pendingFoto = undefined;
    el('pengajianTanggal').value = cfg.pengajianTanggal || '';
    el('pengajianJam').value = cfg.pengajianJam || '';
    el('pengajianPenceramah').value = cfg.pengajianPenceramah || '';
    el('pengajianTema').value = cfg.pengajianTema || '';
    el('barangTinggal').value = cfg.barangTinggal || '';
    el('barangInfo').value = cfg.barangInfo || '';
    el('kehilanganList').value = cfg.kehilanganList || '';
    el('kehilanganInfo').value = cfg.kehilanganInfo || '';
    updateLogoFotoPreview();

    const count = totalSavedPhotoCount();
    el('imageStatus').textContent = count
      ? `${count} foto lokal tersimpan di perangkat.`
      : 'Belum ada foto lokal tersimpan.';

    el('timeFields').innerHTML = baseNames
      .map((n, i) => `<label>${n}<input type="time" id="time${i}" value="${cfg.times[i] || '00:00'}"></label>`)
      .join('');

    el('iqFields').innerHTML = baseNames
      .map((n, i) => `<label>${n}<input type="number" min="0" max="60" id="iq${i}" value="${cfg.iq[i] || 0}" ${i === 1 ? 'disabled' : ''}></label>`)
      .join('');

    el('offFields').innerHTML = baseNames
      .map((n, i) => `<label>${n}<input type="number" min="-30" max="30" id="off${i}" value="${cfg.offsets[i] || 0}"></label>`)
      .join('');

    refreshAdminTimePreview();
  }

  function updateLogoFotoPreview() {
    const logo = pendingLogo !== undefined ? pendingLogo : cfg.logo;
    const foto = pendingFoto !== undefined ? pendingFoto : cfg.pengajianFoto;
    const lp = el('logoPreview');
    const fp = el('fotoPreview');
    if (lp) lp.innerHTML = logo ? `<img src="${esc(logo)}" alt="Logo">` : defaultLogoHtml;
    if (fp) fp.innerHTML = foto ? `<img src="${esc(foto)}" alt="Foto penceramah">` : '<span>Belum ada foto</span>';
  }

  function closeAdminPanel() {
    el('admin').hidden = true;
    el('screen').hidden = false;
    renderSettings();
  }

  function initAdminEvents() {
    if (!el('admin')) return;

    const isAdminUrl =
      location.pathname.endsWith('/admin') ||
      location.pathname.endsWith('/admin/') ||
      new URLSearchParams(location.search).has('admin');

    if (isAdminUrl) openAdminPanel();

    el('openAdminBtn')?.addEventListener('click', () => openAdminPanel(true));
    el('fullInfoAdminBtn')?.addEventListener('click', () => openAdminPanel(true));
    el('ramadanAdminBtn')?.addEventListener('click', () => openAdminPanel(true));
    el('backToScreenBtn')?.addEventListener('click', closeAdminPanel);

    el('updatePinBtn')?.addEventListener('click', async () => {
      const rawPin = (el('newPairingPinInput')?.value || '').trim().replace(/\D/g, '');
      if (rawPin.length < 4) {
        el('pinUpdateStatus').textContent = 'Minimal 4 digit angka.';
        return;
      }
      await pushSettingsToServer({ newPairingPin: rawPin });
      localStorage.setItem('jammasjid.pairing.pin', rawPin);
      if (el('pairingPinDisplay')) el('pairingPinDisplay').textContent = rawPin;
      if (el('newPairingPinInput')) el('newPairingPinInput').value = '';
      el('pinUpdateStatus').textContent = 'PIN berhasil diubah!';
      setTimeout(() => { el('pinUpdateStatus').textContent = ''; }, 3000);
    });

    el('pickPhotoBtn')?.addEventListener('click', () => {
      const fileInp = el('backgroundFile');
      if (fileInp) {
        fileInp.value = '';
        fileInp.click();
      }
    });

    el('cityPreset')?.addEventListener('change', (e) => {
      if (!e.target.value) return;
      const [lat, lng, tz] = e.target.value.split(',');
      el('latitudeInput').value = lat;
      el('longitudeInput').value = lng;
      el('timezoneInput').value = tz;
      el('scheduleMode').value = 'auto';
      const cityName = e.target.options[e.target.selectedIndex].text.split(' (')[0];
      if (!el('location').value.trim()) el('location').value = cityName;
      el('gpsStatus').textContent = `Wilayah diatur ke ${cityName} (${lat}, ${lng})`;
      refreshAdminTimePreview();
    });

    el('scheduleMode')?.addEventListener('change', refreshAdminTimePreview);
    el('latitudeInput')?.addEventListener('input', refreshAdminTimePreview);
    el('longitudeInput')?.addEventListener('input', refreshAdminTimePreview);
    el('timezoneInput')?.addEventListener('change', refreshAdminTimePreview);

    el('detectGpsBtn')?.addEventListener('click', () => {
      if (!navigator.geolocation) {
        el('gpsStatus').textContent = 'Browser/perangkat tidak mendukung GPS.';
        return;
      }
      el('gpsStatus').textContent = 'Mencari koordinat GPS perangkat...';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(5));
          const lng = Number(pos.coords.longitude.toFixed(5));
          const tz = Math.round(lng / 15);
          el('latitudeInput').value = lat;
          el('longitudeInput').value = lng;
          if ([7, 8, 9].includes(tz)) el('timezoneInput').value = tz;
          el('scheduleMode').value = 'auto';
          el('gpsStatus').textContent = `Berhasil! Lat: ${lat}, Lng: ${lng}`;
          refreshAdminTimePreview();
        },
        (err) => {
          el('gpsStatus').textContent = `Gagal GPS (${err.message}). Silakan pilih kota atau isi koordinat manual.`;
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });

    el('pickLogoBtn')?.addEventListener('click', () => {
      const f = el('logoFile');
      if (f) { f.value = ''; f.click(); }
    });
    el('logoFile')?.addEventListener('change', async (e) => {
      const file = (e.target.files || [])[0];
      if (!file) return;
      try {
        pendingLogo = await fileToDataUrl(file, 256, 'image/png');
        updateLogoFotoPreview();
        el('logoStatus').textContent = 'Logo dipilih. Tekan SIMPAN PENGATURAN untuk menerapkan.';
      } catch (err) {
        el('logoStatus').textContent = 'Gagal membaca gambar logo.';
      }
    });
    el('resetLogoBtn')?.addEventListener('click', () => {
      pendingLogo = '';
      updateLogoFotoPreview();
      el('logoStatus').textContent = 'Logo dikembalikan ke bawaan. Tekan SIMPAN PENGATURAN.';
    });

    el('pickFotoBtn')?.addEventListener('click', () => {
      const f = el('fotoFile');
      if (f) { f.value = ''; f.click(); }
    });
    el('fotoFile')?.addEventListener('change', async (e) => {
      const file = (e.target.files || [])[0];
      if (!file) return;
      try {
        pendingFoto = await fileToDataUrl(file, 600, 'image/jpeg', 0.85);
        updateLogoFotoPreview();
        el('fotoStatus').textContent = 'Foto dipilih. Tekan SIMPAN PENGATURAN untuk menerapkan.';
      } catch (err) {
        el('fotoStatus').textContent = 'Gagal membaca foto.';
      }
    });
    el('removeFotoBtn')?.addEventListener('click', () => {
      pendingFoto = '';
      updateLogoFotoPreview();
      el('fotoStatus').textContent = 'Foto dihapus. Tekan SIMPAN PENGATURAN.';
    });

    el('clearPhotosBtn')?.addEventListener('click', async () => {
      await clearAllPhotos();
      el('imageStatus').textContent = 'Semua foto lokal telah dihapus.';
    });

    el('backgroundFile')?.addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      if (!files.length) return;
      el('imageStatus').textContent = 'Mengunggah & menyimpan foto ke perangkat...';
      await saveGalleryFiles(files);
      el('imageStatus').textContent = `${totalSavedPhotoCount()} foto lokal tersimpan.`;
    });

    el('donasiQrFile').addEventListener('change', async () => {
      if (donationReading) return;
      donationReading = true;
      try {
        pendingDonationQr = await readDonationQr(el('donasiQrFile').files[0]);
        showDonationQr(pendingDonationQr);
        el('donasiQrStatus').textContent = 'QRIS siap disimpan. Uji pindai sebelum digunakan.';
      } catch (err) { el('donasiQrStatus').textContent = err.message; }
      finally { donationReading = false; }
    });
    el('donasiQrRemove').addEventListener('click', () => {
      if (donationReading) return;
      pendingDonationQr = ''; el('donasiQrFile').value = ''; showDonationQr('');
      el('donasiQrStatus').textContent = 'QRIS akan dihapus saat pengaturan disimpan.';
    });
    el('form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (donationReading) { el('donasiQrStatus').textContent = 'Tunggu hingga QRIS selesai dibaca.'; return; }
      const bgUrlVal = el('backgroundUrl').value.trim();
      let ytUrlVal = el('youtubeUrl').value.trim();

      let cleanBgUrl = bgUrlVal;
      if (isYoutubeLink(bgUrlVal)) {
        if (!ytUrlVal) ytUrlVal = bgUrlVal;
        cleanBgUrl = '';
        el('backgroundUrl').value = '';
        el('youtubeUrl').value = ytUrlVal;
      }

      cfg = {
        ...cfg,
        displayMode: el('displayMode').value,
        infoLayout: el('infoLayout').value === 'fullscreen' ? 'fullscreen' : 'panel',
        kajianAgenda: el('kajianAgenda').value.trim().slice(0, 2400),
        frameStyle: safeFrame(document.querySelector('input[name="frameStyle"]:checked')?.value),
        infoSlideDuration: Math.max(5, Number(el('infoSlideDuration').value) || 12),
        mosque: el('mosqueInput').value.trim() || defaults.mosque,
        location: el('location').value.trim(),
        scheduleMode: el('scheduleMode').value,
        latitude: Number(el('latitudeInput').value) || -7.2575,
        longitude: Number(el('longitudeInput').value) || 112.7521,
        timezone: Number(el('timezoneInput').value) || 7,
        hijriOffset: Number(el('hijriOffset').value) || 0,
        fridayMode: el('fridayMode').value,
        backgroundUrl: cleanBgUrl,
        slideDuration: Math.max(5, Number(el('slideDuration').value) || 15),
        youtube: ytUrlVal,
        kasAwal: Number(el('kasAwal').value) || 0,
        kasMasuk: Number(el('kasMasuk').value) || 0,
        kasKeluar: Number(el('kasKeluar').value) || 0,
        kasNote: el('kasNote').value.trim(),
        kasPeriode: el('kasPeriode').value.trim(),
        kasRincianMasuk: el('kasRincianMasuk').value.trim(),
        kasRincianKeluar: el('kasRincianKeluar').value.trim(),
        donasiRekening: el('donasiRekening').value.trim(),
        donasiNote: el('donasiNote').value.trim(),
        nasihatJudul: el('nasihatJudul').value.trim(),
        nasihatIsi: el('nasihatIsi').value.trim(),
        nasihatSumber: el('nasihatSumber').value.trim(),
        donasiQr: pendingDonationQr !== undefined ? pendingDonationQr : (cfg.donasiQr || ''),
        jumatKhatib: el('jumatKhatib').value.trim(),
        jumatImam: el('jumatImam').value.trim(),
        jumatMuadzin: el('jumatMuadzin').value.trim(),
        jumatTema: el('jumatTema').value.trim(),
        announcement: el('announcementInput').value,
        report: el('reportInput').value,
        message: el('message').value,
        logo: pendingLogo !== undefined ? pendingLogo : (cfg.logo || ''),
        barangTinggal: el('barangTinggal').value,
        barangInfo: el('barangInfo').value.trim(),
        kehilanganList: el('kehilanganList').value,
        kehilanganInfo: el('kehilanganInfo').value.trim(),
        pengajianTanggal: el('pengajianTanggal').value,
        pengajianJam: el('pengajianJam').value.trim(),
        pengajianPenceramah: el('pengajianPenceramah').value.trim(),
        pengajianTema: el('pengajianTema').value.trim(),
        pengajianFoto: pendingFoto !== undefined ? pendingFoto : (cfg.pengajianFoto || ''),
        times: baseNames.map((_, i) => el(`time${i}`).value || '00:00'),
        iq: baseNames.map((_, i) => el(`iq${i}`)?.value || '0'),
        offsets: baseNames.map((_, i) => el(`off${i}`).value || '0')
      };
      pendingLogo = undefined;
      pendingFoto = undefined;
      pendingDonationQr = undefined;
      localStorage.setItem(KEY, JSON.stringify(cfg));
      const synced = await pushSettingsToServer(cfg);
      renderSettings();
      await loadPhotos().catch(() => {});
      el('saved').textContent = synced ? 'Pengaturan berhasil disimpan & disinkronkan!' : 'Pengaturan tersimpan di tampilan, tetapi server belum mengonfirmasi. Coba simpan kembali.';
      setTimeout(() => {
        el('saved').textContent = '';
      }, 4000);
    });
  }

  const cloudButton = el('cloudSetupBtn');
  if (window.AndroidBridge && typeof AndroidBridge.openCloudSettings === 'function') {
    cloudButton.hidden = false;
    cloudButton.addEventListener('click', () => AndroidBridge.openCloudSettings());
    const cloudStatus = () => { el('cloudStatus').textContent = AndroidBridge.getCloudStatus(); };
    cloudStatus();
    setInterval(cloudStatus, 4000);
  }
  buildAnalogDial();
  renderSettings();
  initAdminEvents();
  refreshNetworkPairingInfo().then(() => window.syncFromServer(true));
  loadPhotos().catch(() => {});
  tick();
  setInterval(tick, 1000);
  // Polling ringan tiap 4 detik untuk menangkap update dari HP remote
  document.addEventListener('visibilitychange', () => syncVideoPause());
  setInterval(() => window.syncFromServer(false), 4000);
})();

