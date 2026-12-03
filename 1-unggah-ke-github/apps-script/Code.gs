/**
 * Nafi's Learning — server (Google Apps Script)
 * Data: Google Spreadsheet · Berkas: Google Drive · Tampilan: GitHub Pages
 *
 * Fungsi yang dijalankan dari editor:
 *   setup()               → sekali di awal (membuat Sheet, folder Drive, sandi admin)
 *   ujiSistem()           → memeriksa apakah semua layanan Google berjalan
 *   buatSandiAdminBaru()  → bila lupa sandi admin
 *   bukaKunci()           → bila terkunci karena salah sandi admin berulang
 *   segarkan()            → setelah mengedit Spreadsheet secara manual
 */

var VERSI = '1.0.0';
var ZONA = 'Asia/Jakarta';
var NAMA_APLIKASI = "Nafi's Learning";
var MAKS_UNGGAH = 12 * 1024 * 1024;       // 12 MB per berkas
var MAKS_LATIHAN = 3 * 1024 * 1024;       // 3 MB per file latihan HTML
var UMUR_TOKEN_PESERTA = 30 * 24 * 3600;  // 30 hari
var UMUR_TOKEN_ADMIN = 6 * 3600;          // 6 jam
var UMUR_CACHE = 600;                     // 10 menit

var SKEMA = {
  Pengaturan: ['kunci', 'nilai'],
  Menu: ['id', 'induk_id', 'judul', 'ikon', 'urutan', 'perlu_kode', 'aktif'],
  Materi: ['id', 'menu_id', 'judul', 'jenis', 'url', 'file_id', 'deskripsi', 'urutan', 'aktif', 'boleh_unduh', 'tampilan', 'ukuran', 'diubah', 'publik'],
  KodeAkses: ['kode', 'label', 'peran', 'menu_diizinkan', 'pantau', 'berlaku_sampai', 'aktif', 'dibuat'],
  Peserta: ['id_peserta', 'nama', 'kelas', 'kode', 'pertama', 'terakhir', 'persetujuan'],
  Aktivitas: ['waktu', 'id_peserta', 'nama', 'materi_id', 'judul', 'aksi'],
  Hasil: ['kunci', 'waktu', 'id_peserta', 'nama', 'kelas', 'materi_id', 'judul', 'mapel', 'pg_benar', 'pg_dijawab', 'pg_total',
    'nilai_esai', 'esai_dinilai', 'esai_total', 'nilai_total', 'selesai', 'nilai_terbaik', 'percobaan', 'durasi_detik', 'kode']
};

/** Kolom berisi angka (selain ini disimpan sebagai teks agar Sheet tidak mengubahnya jadi tanggal/rumus). */
var KOLOM_ANGKA = {
  urutan: 1, ukuran: 1, pg_benar: 1, pg_dijawab: 1, pg_total: 1, nilai_esai: 1, esai_dinilai: 1, esai_total: 1,
  nilai_total: 1, nilai_terbaik: 1, percobaan: 1, durasi_detik: 1
};

var PENGATURAN_AWAL = {
  nama_aplikasi: NAMA_APLIKASI,
  pengumuman: 'Selamat belajar! Pilih menu di bawah, lalu mulai berlatih.',
  tema: 'biru',
  wajib_kode: 'tidak',
  wajib_persetujuan: 'ya',
  simpan_hasil: 'ya'
};

/* ============================ PINTU MASUK ============================ */

/*
 * Halaman status sengaja berupa teks biasa (ContentService), BUKAN HtmlService.
 * Halaman HtmlService memberi pengunjung akses google.script.run, sehingga orang luar bisa
 * memanggil fungsi perawatan seperti bukaKunci() atau buatSandiAdminBaru(). Jangan diubah.
 */
function doGet() {
  var siap = !!properti_().getProperty('SHEET_ID');
  return ContentService.createTextOutput(NAMA_APLIKASI + ' ' + VERSI + '\n' +
    (siap ? 'Server aktif dan siap dipakai.' : 'Server aktif, tetapi setup() belum dijalankan.') +
    '\nBuka aplikasi lewat alamat GitHub Pages Anda.');
}

function doPost(e) {
  try {
    var isi = (e && e.postData && e.postData.contents) || '';
    if (!isi) throw galat_('PERMINTAAN', 'Permintaan kosong.');
    if (isi.length > MAKS_UNGGAH * 1.5) throw galat_('TERLALU_BESAR', 'Berkas terlalu besar.');
    var req;
    try { req = JSON.parse(isi); } catch (x) { throw galat_('PERMINTAAN', 'Format permintaan tidak dikenali.'); }
    var data = tangani_(String(req.action || ''), req.data || {}, String(req.token || ''));
    return balas_({ ok: true, data: data });
  } catch (err) {
    if (!err.kode) console.error(err && err.stack ? err.stack : err);
    return balas_({
      ok: false,
      code: err.kode || 'SERVER',
      error: err.kode ? err.message : 'Terjadi gangguan di server. Coba lagi sebentar.'
    });
  }
}

function balas_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

var AKSI_PUBLIK = { config: aksiConfig_, join: aksiJoin_, adminLogin: aksiAdminLogin_ };
var AKSI_PESERTA = { catalog: aksiCatalog_, content: aksiContent_, file: aksiFile_, sync: aksiSync_, myResults: aksiMyResults_ };
var AKSI_GURU = { recap: aksiRecap_ };
var AKSI_ADMIN = {
  adminData: aksiAdminData_, menuSave: aksiMenuSave_, menuDelete: aksiMenuDelete_, menuMove: aksiMenuMove_,
  materialSave: aksiMaterialSave_, materialDelete: aksiMaterialDelete_, materialMove: aksiMaterialMove_,
  codeCreate: aksiCodeCreate_, codeToggle: aksiCodeToggle_, codeDelete: aksiCodeDelete_,
  settingsSave: aksiSettingsSave_, changePassword: aksiChangePassword_,
  participantDelete: aksiParticipantDelete_, dataPurge: aksiDataPurge_
};

function tangani_(aksi, data, token) {
  if (!properti_().getProperty('SHEET_ID')) throw galat_('BELUM_SETUP', 'Server belum disiapkan. Jalankan setup() di Apps Script.');
  if (AKSI_PUBLIK.hasOwnProperty(aksi)) return AKSI_PUBLIK[aksi](data);
  if (AKSI_PESERTA.hasOwnProperty(aksi)) return AKSI_PESERTA[aksi](data, sesiPeserta_(token));
  if (AKSI_GURU.hasOwnProperty(aksi)) return AKSI_GURU[aksi](data, sesiGuruAtauAdmin_(token));
  if (AKSI_ADMIN.hasOwnProperty(aksi)) return AKSI_ADMIN[aksi](data, sesiAdmin_(token));
  throw galat_('PERMINTAAN', 'Aksi tidak dikenal.');
}

function galat_(kode, pesan) {
  var e = new Error(pesan);
  e.kode = kode;
  return e;
}

/* ============================ AKSI PUBLIK ============================ */

function aksiConfig_() {
  var s = snapshot_();
  return pengaturanPublik_(s);
}

function pengaturanPublik_(s) {
  var p = s.pengaturan;
  return {
    nama: p.nama_aplikasi, pengumuman: p.pengumuman, tema: p.tema,
    wajibKode: p.wajib_kode === 'ya', wajibPersetujuan: p.wajib_persetujuan === 'ya',
    simpanHasil: p.simpan_hasil === 'ya', versi: s.versi
  };
}

function aksiJoin_(d) {
  var s = snapshot_();
  var nama = bersih_(d.nama, 30);
  var kelas = bersih_(d.kelas, 20);
  if (nama.length < 2) throw galat_('ISIAN', 'Tulis nama panggilanmu, minimal 2 huruf.');
  if (s.pengaturan.wajib_persetujuan === 'ya' && d.setuju !== true) {
    throw galat_('ISIAN', 'Persetujuan orang tua/wali perlu dicentang dulu.');
  }
  var kodeInput = normalKode_(d.kode);
  var kode = null;
  if (kodeInput) kode = periksaKode_(s, kodeInput);
  else if (s.pengaturan.wajib_kode === 'ya') throw galat_('KODE', 'Masukkan kode akses dari guru atau orang tua.');

  var peran = kode ? kode.peran : 'peserta';
  var id = '';
  var lama = String(d.idPeserta || '');
  var sekarang = waktu_();
  var persetujuan = d.setuju === true ? 'ya (' + sekarang + ')' : 'tidak diminta';

  // Data peserta hanya ditulis bila admin mengizinkan penyimpanan.
  if (s.pengaturan.simpan_hasil === 'ya') {
    dengankunci_(function () {
      var sh = lembar_('Peserta');
      var baris = /^P[0-9a-f]{16}$/.test(lama) ? cariBaris_(sh, lama) : 0;
      if (baris) {
        var o = bacaBaris_(sh, 'Peserta', baris);
        if (o.nama.toLowerCase() === nama.toLowerCase()) {
          id = lama;
          o.kelas = kelas; o.kode = kode ? kode.kode : ''; o.terakhir = sekarang; o.persetujuan = persetujuan;
          tulisBaris_(sh, 'Peserta', baris, o);
        }
      }
      if (!id) {
        id = idBaru_('P', 16);
        tambahBaris_(sh, 'Peserta', {
          id_peserta: id, nama: nama, kelas: kelas, kode: kode ? kode.kode : '',
          pertama: sekarang, terakhir: sekarang, persetujuan: persetujuan
        });
      }
    });
  } else {
    id = /^P[0-9a-f]{16}$/.test(lama) ? lama : idBaru_('P', 16);
  }

  var token = buatToken_({ r: 'p', id: id, n: nama, g: kelas, k: kode ? kode.kode : '' }, UMUR_TOKEN_PESERTA);
  return {
    token: token,
    peserta: { id: id, nama: nama, kelas: kelas, peran: peran, label: kode ? kode.label : '' },
    config: pengaturanPublik_(s),
    katalog: katalog_(s, kode)
  };
}

/* Pengaman utama kode adalah keacakannya (31^8, sekitar 850 miliar kemungkinan). */
function periksaKode_(s, kodeInput) {
  var kode = null;
  for (var i = 0; i < s.kode.length; i++) {
    if (normalKode_(s.kode[i].kode) === kodeInput) { kode = s.kode[i]; break; }
  }
  if (kode && kodeBerlaku_(kode)) return kode;
  if (kode) throw galat_('KODE', 'Kode ini sudah tidak berlaku. Minta kode baru ke guru atau orang tua.');
  throw galat_('KODE', 'Kode belum cocok. Periksa lagi huruf dan angkanya, ya.');
}

function kodeBerlaku_(k) {
  if (k.aktif !== 'ya') return false;
  if (k.berlaku_sampai && k.berlaku_sampai < tanggal_()) return false;
  return true;
}

function aksiAdminLogin_(d) {
  var cache = CacheService.getScriptCache();
  var gagal = Number(cache.get('gagal_admin') || 0);
  if (gagal >= 8) throw galat_('TERKUNCI', 'Terlalu banyak sandi salah. Tunggu 15 menit, atau jalankan bukaKunci() di Apps Script.');
  if (!cocokSandi_(String(d.sandi || ''))) {
    cache.put('gagal_admin', String(gagal + 1), 900);
    throw galat_('SANDI', 'Sandi admin salah.');
  }
  cache.remove('gagal_admin');
  return { token: tokenAdmin_() };
}

function tokenAdmin_() {
  return buatToken_({ r: 'a', pv: properti_().getProperty('ADMIN_VERSI') || '1' }, UMUR_TOKEN_ADMIN);
}

/* ============================ AKSI PESERTA =========================== */

/** Memastikan token sah dan kode yang dipakai masih aktif. */
function sesiPeserta_(token) {
  var t = bacaToken_(token);
  if (!t || (t.r !== 'p' && t.r !== 'a')) throw galat_('SESI', 'Sesi sudah berakhir. Silakan masuk lagi.');
  if (t.r === 'a') {
    if (t.pv !== (properti_().getProperty('ADMIN_VERSI') || '1')) throw galat_('SESI', 'Sesi admin berakhir. Masuk lagi.');
    return { admin: true, id: 'admin', nama: 'Admin', kelas: '', kode: { kode: '', peran: 'admin', menu_diizinkan: '*', pantau: '*' }, s: snapshot_() };
  }
  var s = snapshot_();
  var kode = null;
  if (t.k) {
    for (var i = 0; i < s.kode.length; i++) if (s.kode[i].kode === t.k) { kode = s.kode[i]; break; }
    if (!kode || !kodeBerlaku_(kode)) throw galat_('SESI', 'Kode aksesmu sudah tidak berlaku. Silakan masuk lagi.');
  } else if (s.pengaturan.wajib_kode === 'ya') {
    throw galat_('SESI', 'Sekarang perlu kode akses. Silakan masuk lagi.');
  }
  return { admin: false, id: t.id, nama: t.n, kelas: t.g, kode: kode, s: s };
}

function aksiCatalog_(d, sesi) {
  var s = sesi.s;
  var kat = katalog_(s, sesi.kode);
  var peran = sesi.kode ? sesi.kode.peran : 'peserta';
  if (d.tanda && d.tanda === kat.tanda) return { sama: true, config: pengaturanPublik_(s), peran: peran };
  return { katalog: kat, config: pengaturanPublik_(s), peran: peran };
}

/** Daftar menu dan materi yang boleh dilihat pemegang kode ini. */
function katalog_(s, kode) {
  var akses = hitungAkses_(s, kode);
  var menu = [];
  s.menu.forEach(function (m) {
    var a = akses[m.id];
    if (!a || !a.tampil) return;
    menu.push({ id: m.id, induk: m.induk_id, judul: m.judul, ikon: m.ikon, urutan: m.urutan, kunci: !a.buka && !a.wadah });
  });
  var materi = [];
  s.materi.forEach(function (x) {
    var a = akses[x.menu_id];
    if (x.aktif !== 'ya' || !a || !a.tampil || !a.buka) return;
    materi.push(materiPublik_(x));
  });
  menu.sort(urutkan_);
  materi.sort(urutkan_);
  var hasil = { menu: menu, materi: materi };
  hasil.tanda = sidik_(JSON.stringify(hasil)).slice(0, 16);
  return hasil;
}

function materiPublik_(x) {
  return {
    id: x.id, menu: x.menu_id, judul: x.judul, jenis: x.jenis, deskripsi: x.deskripsi, urutan: x.urutan,
    url: x.url, fileId: x.jenis === 'html' ? '' : x.file_id, unduh: x.boleh_unduh === 'ya', tampilan: x.tampilan || 'penuh',
    ukuran: x.ukuran, diubah: x.diubah, publik: x.publik === 'ya'
  };
}

function urutkan_(a, b) {
  return (a.urutan - b.urutan) || String(a.judul).localeCompare(String(b.judul));
}

/**
 * tampil = menu muncul · buka = isinya boleh dibuka · wadah = hanya tempat lewat menuju submenu yang boleh.
 */
function hitungAkses_(s, kode) {
  var peta = {};
  s.menu.forEach(function (m) { peta[m.id] = m; });
  var diizinkan = {};
  var semua = false;
  if (kode) {
    String(kode.menu_diizinkan || '').split(',').forEach(function (x) {
      x = x.trim();
      if (x === '*') semua = true;
      else if (x) diizinkan[x] = true;
    });
  }
  var hasil = {};
  s.menu.forEach(function (m) {
    var jalur = [], c = m, n = 0;
    while (c && n++ < 10) { jalur.push(c); c = c.induk_id ? peta[c.induk_id] : null; }
    var akar = jalur[jalur.length - 1];
    if (akar.induk_id && !peta[akar.induk_id]) { hasil[m.id] = { tampil: false }; return; }
    var aktif = jalur.every(function (x) { return x.aktif === 'ya'; });
    if (!aktif) { hasil[m.id] = { tampil: false }; return; }
    var terkunci = jalur.some(function (x) { return x.perlu_kode === 'ya'; });
    var punya = semua || jalur.some(function (x) { return diizinkan[x.id]; });
    hasil[m.id] = { tampil: true, buka: !terkunci || punya, wadah: false, terkunci: terkunci };
  });
  // Menu terkunci yang punya turunan boleh-dibuka tetap ditampilkan sebagai wadah.
  s.menu.forEach(function (m) {
    var a = hasil[m.id];
    if (!a.tampil || !a.buka || !a.terkunci) return;
    var c = peta[m.induk_id], n = 0;
    while (c && n++ < 10) { if (hasil[c.id].tampil && !hasil[c.id].buka) hasil[c.id].wadah = true; c = peta[c.induk_id]; }
  });
  // Turunan dari menu yang terkunci penuh tidak ditampilkan sama sekali.
  s.menu.forEach(function (m) {
    var c = peta[m.induk_id], n = 0;
    while (c && n++ < 10) {
      if (hasil[c.id].tampil && !hasil[c.id].buka && !hasil[c.id].wadah) { hasil[m.id] = { tampil: false }; break; }
      c = peta[c.induk_id];
    }
  });
  return hasil;
}

function materiBoleh_(sesi, id) {
  var s = sesi.s;
  var x = cariDi_(s.materi, 'id', String(id || ''));
  if (!x) throw galat_('TIDAK_ADA', 'Materi tidak ditemukan. Mungkin sudah dihapus.');
  if (sesi.admin) return x;
  var a = hitungAkses_(s, sesi.kode)[x.menu_id];
  if (x.aktif !== 'ya' || !a || !a.tampil || !a.buka) throw galat_('AKSES', 'Materi ini perlu kode akses.');
  return x;
}

/** Isi file latihan HTML (hanya dikirim setelah akses diperiksa). */
function aksiContent_(d, sesi) {
  var x = materiBoleh_(sesi, d.id);
  if (x.jenis !== 'html') throw galat_('PERMINTAAN', 'Materi ini bukan file latihan.');
  var kunci = 'html_' + x.id + '_' + sidik_(x.diubah + x.file_id).slice(0, 10);
  var html = cacheBesarAmbil_(kunci);
  if (html === null) {
    html = ambilFile_(x.file_id).getBlob().getDataAsString('UTF-8');
    cacheBesarSimpan_(kunci, html, 21600);
  }
  return { id: x.id, diubah: x.diubah, html: html };
}

/** Cadangan unduhan bila berkas tidak bisa dibagikan publik (mis. akun Google Workspace). */
function aksiFile_(d, sesi) {
  var x = materiBoleh_(sesi, d.id);
  if (!x.file_id || x.jenis === 'html') throw galat_('PERMINTAAN', 'Materi ini tidak punya berkas unduhan.');
  var f = ambilFile_(x.file_id);
  var blob = f.getBlob();
  return { nama: f.getName(), mime: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
}

function ambilFile_(id) {
  try {
    var f = DriveApp.getFileById(id);
    if (f.isTrashed()) throw new Error('trashed');
    return f;
  } catch (e) {
    throw galat_('TIDAK_ADA', 'Berkasnya tidak ditemukan di Google Drive. Beri tahu admin.');
  }
}

/** Menyimpan nilai dan riwayat buka materi dalam satu kali kirim. */
function aksiSync_(d, sesi) {
  var s = sesi.s;
  if (sesi.admin || s.pengaturan.simpan_hasil !== 'ya') return { tersimpan: 0, dimatikan: true };
  var hasil = Array.isArray(d.hasil) ? d.hasil.slice(0, 40) : [];
  var log = Array.isArray(d.log) ? d.log.slice(0, 40) : [];
  var akses = hitungAkses_(s, sesi.kode);
  var judul = {};
  s.materi.forEach(function (x) {
    var a = akses[x.menu_id];
    if (a && a.tampil && a.buka) judul[x.id] = x.judul;
  });
  var n = 0;
  if (!hasil.length && !log.length) return { tersimpan: 0 };
  dengankunci_(function () {
    var sekarang = waktu_();
    if (log.length) {
      var rows = [];
      log.forEach(function (l) {
        if (!l || !judul.hasOwnProperty(l.materi)) return;
        rows.push({
          waktu: sekarang, id_peserta: sesi.id, nama: sesi.nama, materi_id: l.materi, judul: judul[l.materi],
          aksi: l.aksi === 'unduh' ? 'unduh' : 'buka'
        });
      });
      tambahBanyak_(lembar_('Aktivitas'), 'Aktivitas', rows);
    }
    if (hasil.length) {
      var sh = lembar_('Hasil');
      hasil.forEach(function (h) {
        if (!h || !judul.hasOwnProperty(h.materi)) return;
        var mapel = bersih_(h.mapel, 60);
        if (!mapel) return;
        var kunci = sesi.id + '|' + h.materi + '|' + mapel;
        var pgTotal = angka_(h.pg_total, 0, 1000), esTotal = angka_(h.esai_total, 0, 1000);
        var o = {
          kunci: kunci, waktu: sekarang, id_peserta: sesi.id, nama: sesi.nama, kelas: sesi.kelas, materi_id: h.materi,
          judul: judul[h.materi], mapel: mapel,
          pg_benar: angka_(h.pg_benar, 0, pgTotal), pg_dijawab: angka_(h.pg_dijawab, 0, pgTotal), pg_total: pgTotal,
          nilai_esai: angka_(h.nilai_esai, 0, esTotal), esai_dinilai: angka_(h.esai_dinilai, 0, 1000), esai_total: esTotal,
          nilai_total: angka_(h.nilai_total, 0, 1000), selesai: h.selesai === true ? 'ya' : 'belum',
          nilai_terbaik: 0, percobaan: 1, durasi_detik: angka_(h.durasi, 0, 86400), kode: sesi.kode ? sesi.kode.kode : ''
        };
        o.nilai_terbaik = o.nilai_total;
        var baris = cariBaris_(sh, kunci);
        if (baris) {
          var lama = bacaBaris_(sh, 'Hasil', baris);
          o.nilai_terbaik = Math.max(o.nilai_total, Number(lama.nilai_terbaik) || 0);
          // Jawaban berkurang = anak menekan "Mulai dari awal" → percobaan baru.
          o.percobaan = (Number(lama.percobaan) || 1) + (o.pg_dijawab < (Number(lama.pg_dijawab) || 0) ? 1 : 0);
          o.durasi_detik = Math.min(864000, (Number(lama.durasi_detik) || 0) + o.durasi_detik);
          tulisBaris_(sh, 'Hasil', baris, o);
        } else {
          tambahBaris_(sh, 'Hasil', o);
        }
        n++;
      });
    }
  });
  return { tersimpan: n };
}

function aksiMyResults_(d, sesi) {
  var rows = bacaSemua_('Hasil').filter(function (r) { return r.id_peserta === sesi.id; });
  return { hasil: rows.map(hasilPublik_) };
}

function hasilPublik_(r) {
  return {
    waktu: r.waktu, idPeserta: r.id_peserta, nama: r.nama, kelas: r.kelas, materi: r.materi_id, judul: r.judul, mapel: r.mapel,
    pgBenar: r.pg_benar, pgDijawab: r.pg_dijawab, pgTotal: r.pg_total, nilaiEsai: r.nilai_esai, esaiDinilai: r.esai_dinilai,
    esaiTotal: r.esai_total, total: r.nilai_total, selesai: r.selesai === 'ya', terbaik: r.nilai_terbaik,
    percobaan: r.percobaan, durasi: r.durasi_detik
  };
}

/* ============================ GURU / ADMIN =========================== */

function sesiGuruAtauAdmin_(token) {
  var sesi = sesiPeserta_(token);
  if (sesi.admin || (sesi.kode && sesi.kode.peran === 'guru')) return sesi;
  throw galat_('AKSES', 'Halaman ini khusus guru atau orang tua.');
}

/** Admin melihat semua. Guru hanya melihat peserta dari kode yang dipantaunya. */
function aksiRecap_(d, sesi) {
  var rows = bacaSemua_('Hasil');
  if (!sesi.admin) {
    var pantau = {}, semua = false;
    String(sesi.kode.pantau || '').split(',').forEach(function (x) {
      x = x.trim();
      if (x === '*') semua = true; else if (x) pantau[x] = true;
    });
    if (!semua) rows = rows.filter(function (r) { return r.kode && pantau[r.kode]; });
  }
  rows.sort(function (a, b) { return String(b.waktu).localeCompare(String(a.waktu)); });
  return {
    total: rows.length,
    hasil: rows.slice(0, 1000).map(hasilPublik_),
    sheetUrl: sesi.admin ? properti_().getProperty('SHEET_URL') : ''
  };
}

function sesiAdmin_(token) {
  var t = bacaToken_(token);
  if (!t || t.r !== 'a' || t.pv !== (properti_().getProperty('ADMIN_VERSI') || '1')) {
    throw galat_('SESI', 'Sesi admin berakhir. Silakan masuk lagi.');
  }
  return { admin: true };
}

function aksiAdminData_() {
  segarkan();
  var s = snapshot_();
  return {
    menu: s.menu.slice().sort(urutkan_),
    materi: s.materi.slice().sort(urutkan_),
    kode: s.kode,
    pengaturan: s.pengaturan,
    jumlahPeserta: Math.max(0, lembar_('Peserta').getLastRow() - 1),
    jumlahHasil: Math.max(0, lembar_('Hasil').getLastRow() - 1),
    sheetUrl: properti_().getProperty('SHEET_URL'),
    folderUrl: properti_().getProperty('FOLDER_URL'),
    versi: VERSI
  };
}

/* ---------- Menu ---------- */

function aksiMenuSave_(d) {
  var judul = bersih_(d.judul, 50);
  if (!judul) throw galat_('ISIAN', 'Nama menu belum diisi.');
  var induk = String(d.induk || '');
  var id = String(d.id || '');
  dengankunci_(function () {
    var sh = lembar_('Menu');
    var semua = bacaSemua_('Menu');
    var peta = {};
    semua.forEach(function (m) { peta[m.id] = m; });
    if (id && !peta[id]) throw galat_('TIDAK_ADA', 'Menu tidak ditemukan.');
    if (induk && !peta[induk]) throw galat_('ISIAN', 'Induk menu tidak ditemukan.');
    // Cegah menu menjadi induk bagi dirinya sendiri, dan batasi 3 tingkat.
    var c = induk, tingkat = 1, n = 0;
    while (c && n++ < 10) {
      if (c === id) throw galat_('ISIAN', 'Menu tidak bisa dimasukkan ke dalam dirinya sendiri.');
      tingkat++;
      c = peta[c] ? peta[c].induk_id : '';
    }
    var kedalamanAnak = function (x, k) {
      var maks = 0;
      semua.forEach(function (m) { if (k < 6 && m.induk_id === x) maks = Math.max(maks, 1 + kedalamanAnak(m.id, k + 1)); });
      return maks;
    };
    if (tingkat + (id ? kedalamanAnak(id, 0) : 0) > 3) throw galat_('ISIAN', 'Menu paling dalam 3 tingkat.');
    var o = id ? peta[id] : { id: idBaru_('M', 8), urutan: 0 };
    var pindah = !id || o.induk_id !== induk;
    if (pindah) {
      o.urutan = 1 + semua.reduce(function (m, x) { return x.induk_id === induk && x.id !== o.id ? Math.max(m, x.urutan) : m; }, 0);
    }
    o.induk_id = induk;
    o.judul = judul;
    o.ikon = bersih_(d.ikon, 8) || '📁';
    o.perlu_kode = d.perluKode ? 'ya' : 'tidak';
    o.aktif = d.aktif === false ? 'tidak' : 'ya';
    if (id) tulisBaris_(sh, 'Menu', cariBaris_(sh, id), o);
    else tambahBaris_(sh, 'Menu', o);
    id = o.id;
  });
  return selesaiUbah_({ id: id });
}

function aksiMenuDelete_(d) {
  var id = String(d.id || '');
  dengankunci_(function () {
    var sh = lembar_('Menu');
    var baris = cariBaris_(sh, id);
    if (!baris) throw galat_('TIDAK_ADA', 'Menu tidak ditemukan.');
    if (bacaSemua_('Menu').some(function (m) { return m.induk_id === id; })) {
      throw galat_('ISIAN', 'Menu ini masih punya submenu. Hapus atau pindahkan submenunya dulu.');
    }
    if (bacaSemua_('Materi').some(function (x) { return x.menu_id === id; })) {
      throw galat_('ISIAN', 'Menu ini masih berisi materi. Hapus atau pindahkan materinya dulu.');
    }
    hapusBaris_(sh, baris);
  });
  return selesaiUbah_({});
}

function aksiMenuMove_(d) {
  return pindahUrutan_('Menu', 'induk_id', String(d.id || ''), d.arah);
}

function aksiMaterialMove_(d) {
  return pindahUrutan_('Materi', 'menu_id', String(d.id || ''), d.arah);
}

function pindahUrutan_(nama, kolomInduk, id, arah) {
  dengankunci_(function () {
    var sh = lembar_(nama);
    var semua = bacaSemua_(nama);
    var diri = cariDi_(semua, 'id', id);
    if (!diri) throw galat_('TIDAK_ADA', 'Data tidak ditemukan.');
    var saudara = semua.filter(function (x) { return x[kolomInduk] === diri[kolomInduk]; }).sort(urutkan_);
    var i = saudara.map(function (x) { return x.id; }).indexOf(id);
    var j = arah === 'naik' ? i - 1 : i + 1;
    if (j < 0 || j >= saudara.length) return;
    var t = saudara[i]; saudara[i] = saudara[j]; saudara[j] = t;
    saudara.forEach(function (x, k) {
      if (x.urutan !== k + 1) { x.urutan = k + 1; tulisBaris_(sh, nama, cariBaris_(sh, x.id), x); }
    });
  });
  return selesaiUbah_({});
}

/* ---------- Materi ---------- */

var JENIS_BERKAS = {
  pdf: ['application/pdf', 'dokumen'],
  doc: ['application/msword', 'dokumen'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'dokumen'],
  xls: ['application/vnd.ms-excel', 'dokumen'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'dokumen'],
  ppt: ['application/vnd.ms-powerpoint', 'dokumen'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'dokumen'],
  txt: ['text/plain', 'dokumen'],
  png: ['image/png', 'gambar'], jpg: ['image/jpeg', 'gambar'], jpeg: ['image/jpeg', 'gambar'],
  webp: ['image/webp', 'gambar'], gif: ['image/gif', 'gambar'],
  mp3: ['audio/mpeg', 'dokumen'], mp4: ['video/mp4', 'video'],
  html: ['text/html', 'html'], htm: ['text/html', 'html']
};

function aksiMaterialSave_(d) {
  var id = String(d.id || '');
  var judul = bersih_(d.judul, 90);
  var menu = String(d.menu || '');
  var sumber = String(d.sumber || '');           // 'berkas' | 'tautan' | 'latihan' | '' (tidak ganti isi)
  if (!judul) throw galat_('ISIAN', 'Judul materi belum diisi.');
  if (!cariDi_(bacaSemua_('Menu'), 'id', menu)) throw galat_('ISIAN', 'Pilih menu tujuan.');
  var lama = id ? cariDi_(bacaSemua_('Materi'), 'id', id) : null;
  if (id && !lama) throw galat_('TIDAK_ADA', 'Materi tidak ditemukan.');
  if (!lama && !sumber) throw galat_('ISIAN', 'Pilih berkas atau isi tautannya.');

  var baru = { file_id: '', url: '', jenis: '', ukuran: 0, publik: 'tidak' };
  if (sumber === 'tautan') {
    var url = String(d.url || '').trim();
    if (!/^https?:\/\/[^\s"'<>`]+\.[^\s"'<>`]+$/i.test(url) || url.length > 1000) {
      throw galat_('ISIAN', 'Tautan harus diawali https:// dan lengkap.');
    }
    baru.url = url;
    baru.jenis = /(youtube\.com|youtu\.be)/i.test(url) ? 'video' : 'tautan';
  } else if (sumber === 'berkas' || sumber === 'latihan') {
    baru = simpanBerkas_(d.berkas, sumber);
  }

  var hapusFile = '';
  try {
    dengankunci_(function () {
      var sh = lembar_('Materi');
      var semua = bacaSemua_('Materi');
      var o = lama ? cariDi_(semua, 'id', id) : { id: idBaru_('D', 10), urutan: 0 };
      if (!o) throw galat_('TIDAK_ADA', 'Materi tidak ditemukan.');
      if (!lama || o.menu_id !== menu) {
        o.urutan = 1 + semua.reduce(function (m, x) { return x.menu_id === menu && x.id !== o.id ? Math.max(m, x.urutan) : m; }, 0);
      }
      o.menu_id = menu;
      o.judul = judul;
      o.deskripsi = bersih_(d.deskripsi, 200);
      o.aktif = d.aktif === false ? 'tidak' : 'ya';
      o.boleh_unduh = d.unduh === false ? 'tidak' : 'ya';
      o.tampilan = ['penuh', 'samping', 'tab'].indexOf(d.tampilan) >= 0 ? d.tampilan : 'penuh';
      if (sumber) {
        if (o.file_id && o.file_id !== baru.file_id) hapusFile = o.file_id;
        o.jenis = baru.jenis; o.url = baru.url; o.file_id = baru.file_id; o.ukuran = baru.ukuran; o.publik = baru.publik;
        o.diubah = waktu_() + '.' + idBaru_('', 4);
      }
      if (lama) tulisBaris_(sh, 'Materi', cariBaris_(sh, o.id), o);
      else tambahBaris_(sh, 'Materi', o);
      id = o.id;
    });
  } catch (e) {
    if (baru.file_id) buangFile_(baru.file_id);
    throw e;
  }
  if (hapusFile) buangFile_(hapusFile);
  return selesaiUbah_({ id: id, publik: baru.publik === 'ya', jenis: baru.jenis });
}

function simpanBerkas_(b, sumber) {
  if (!b || !b.nama || !b.base64) throw galat_('ISIAN', 'Berkas belum dipilih.');
  var nama = String(b.nama).replace(/[\\\/\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  var ext = (nama.split('.').pop() || '').toLowerCase();
  var info = JENIS_BERKAS.hasOwnProperty(ext) ? JENIS_BERKAS[ext] : null;
  if (!info) throw galat_('ISIAN', 'Jenis berkas .' + ext + ' belum didukung.');
  if (sumber === 'latihan' && info[1] !== 'html') throw galat_('ISIAN', 'File latihan harus berakhiran .html');
  if (sumber === 'berkas' && info[1] === 'html') throw galat_('ISIAN', 'File .html diunggah lewat tab "File latihan HTML".');
  var bytes;
  try { bytes = Utilities.base64Decode(String(b.base64)); } catch (e) { throw galat_('ISIAN', 'Berkas rusak saat dikirim. Coba lagi.'); }
  var batas = sumber === 'latihan' ? MAKS_LATIHAN : MAKS_UNGGAH;
  if (!bytes.length) throw galat_('ISIAN', 'Berkas kosong.');
  if (bytes.length > batas) {
    throw galat_('TERLALU_BESAR', 'Berkas lebih dari ' + Math.round(batas / 1048576) + ' MB. Unggah ke Google Drive, lalu tempel tautannya.');
  }
  var file = folder_().createFile(Utilities.newBlob(bytes, info[0], nama));
  var publik = 'tidak';
  // File latihan TIDAK dibagikan: isinya hanya dikirim server setelah kode diperiksa.
  if (sumber === 'berkas') {
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      publik = 'ya';
    } catch (e) {
      console.warn('Tidak bisa membagikan berkas: ' + e);
    }
  }
  return { file_id: file.getId(), url: '', jenis: info[1], ukuran: bytes.length, publik: publik };
}

function buangFile_(id) {
  try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { console.warn('Gagal membuang berkas ' + id + ': ' + e); }
}

function aksiMaterialDelete_(d) {
  var file = '';
  dengankunci_(function () {
    var sh = lembar_('Materi');
    var baris = cariBaris_(sh, String(d.id || ''));
    if (!baris) throw galat_('TIDAK_ADA', 'Materi tidak ditemukan.');
    file = bacaBaris_(sh, 'Materi', baris).file_id;
    hapusBaris_(sh, baris);
  });
  if (file) buangFile_(file);   // masuk Sampah Drive, masih bisa dipulihkan 30 hari
  return selesaiUbah_({});
}

/* ---------- Kode akses ---------- */

function aksiCodeCreate_(d) {
  var label = bersih_(d.label, 40);
  if (!label) throw galat_('ISIAN', 'Beri nama kode, mis. "Kelas 2A".');
  var peran = d.peran === 'guru' ? 'guru' : 'peserta';
  var sampai = String(d.sampai || '');
  if (sampai && !/^\d{4}-\d{2}-\d{2}$/.test(sampai)) throw galat_('ISIAN', 'Tanggal tidak valid.');
  var kode = '';
  dengankunci_(function () {
    var menuAda = {};
    bacaSemua_('Menu').forEach(function (m) { menuAda[m.id] = true; });
    var daftarKode = bacaSemua_('KodeAkses');
    var kodeAda = {};
    daftarKode.forEach(function (k) { kodeAda[k.kode] = true; });
    var menus = (Array.isArray(d.menu) ? d.menu : []).filter(function (x) { return x === '*' || menuAda[x]; });
    var pantau = peran === 'guru' ? (Array.isArray(d.pantau) ? d.pantau : []).filter(function (x) { return x === '*' || kodeAda[x]; }) : [];
    kode = buatKode_();
    while (kodeAda[kode]) kode = buatKode_();
    tambahBaris_(lembar_('KodeAkses'), 'KodeAkses', {
      kode: kode, label: label, peran: peran, menu_diizinkan: menus.join(','), pantau: pantau.join(','),
      berlaku_sampai: sampai, aktif: 'ya', dibuat: waktu_()
    });
  });
  return selesaiUbah_({ kode: kode });
}

function aksiCodeToggle_(d) {
  dengankunci_(function () {
    var sh = lembar_('KodeAkses');
    var baris = cariBaris_(sh, String(d.kode || ''));
    if (!baris) throw galat_('TIDAK_ADA', 'Kode tidak ditemukan.');
    var o = bacaBaris_(sh, 'KodeAkses', baris);
    o.aktif = d.aktif ? 'ya' : 'tidak';
    tulisBaris_(sh, 'KodeAkses', baris, o);
  });
  return selesaiUbah_({});
}

function aksiCodeDelete_(d) {
  dengankunci_(function () {
    var sh = lembar_('KodeAkses');
    var baris = cariBaris_(sh, String(d.kode || ''));
    if (!baris) throw galat_('TIDAK_ADA', 'Kode tidak ditemukan.');
    hapusBaris_(sh, baris);
  });
  return selesaiUbah_({});
}

/* ---------- Pengaturan & data ---------- */

function aksiSettingsSave_(d) {
  var nilai = {
    nama_aplikasi: bersih_(d.nama_aplikasi, 40) || NAMA_APLIKASI,
    pengumuman: bersih_(d.pengumuman, 240),
    tema: ['biru', 'hijau', 'ungu'].indexOf(d.tema) >= 0 ? d.tema : 'biru',
    wajib_kode: d.wajib_kode === 'ya' ? 'ya' : 'tidak',
    wajib_persetujuan: d.wajib_persetujuan === 'tidak' ? 'tidak' : 'ya',
    simpan_hasil: d.simpan_hasil === 'tidak' ? 'tidak' : 'ya'
  };
  dengankunci_(function () {
    var sh = lembar_('Pengaturan');
    Object.keys(nilai).forEach(function (k) {
      var baris = cariBaris_(sh, k);
      if (baris) tulisBaris_(sh, 'Pengaturan', baris, { kunci: k, nilai: nilai[k] });
      else tambahBaris_(sh, 'Pengaturan', { kunci: k, nilai: nilai[k] });
    });
  });
  return selesaiUbah_({});
}

function aksiChangePassword_(d) {
  if (!cocokSandi_(String(d.lama || ''))) throw galat_('ISIAN', 'Sandi lama salah.');
  var baru = String(d.baru || '');
  if (baru.length < 10) throw galat_('ISIAN', 'Sandi baru minimal 10 karakter.');
  simpanSandi_(baru);
  return { token: tokenAdmin_() };   // sesi admin lain otomatis keluar
}

function aksiParticipantDelete_(d) {
  var id = String(d.id || '');
  if (!/^P[0-9a-f]{16}$/.test(id)) throw galat_('ISIAN', 'Peserta tidak dikenali.');
  var n = 0;
  dengankunci_(function () {
    ['Hasil', 'Aktivitas', 'Peserta'].forEach(function (nama) {
      var sh = lembar_(nama);
      var kol = SKEMA[nama].indexOf('id_peserta') + 1;
      var last = sh.getLastRow();
      if (last < 2) return;
      var v = sh.getRange(2, kol, last - 1, 1).getValues();
      for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]) === id) { hapusBaris_(sh, i + 2); n++; }
    });
  });
  return { dihapus: n };
}

function aksiDataPurge_(d) {
  if (d.konfirmasi !== 'HAPUS') throw galat_('ISIAN', 'Ketik HAPUS untuk konfirmasi.');
  dengankunci_(function () {
    ['Hasil', 'Aktivitas', 'Peserta'].forEach(function (nama) {
      var sh = lembar_(nama);
      var last = sh.getLastRow();
      if (last > 1) sh.getRange(2, 1, last - 1, SKEMA[nama].length).clearContent();
    });
  });
  return {};
}

function selesaiUbah_(hasil) {
  segarkan();
  return hasil;
}

/* ============================ LAPISAN DATA =========================== */

function properti_() {
  return PropertiesService.getScriptProperties();
}

var _buku = null;
function buku_() {
  if (!_buku) _buku = SpreadsheetApp.openById(properti_().getProperty('SHEET_ID'));
  return _buku;
}

function lembar_(nama) {
  var sh = buku_().getSheetByName(nama);
  if (!sh) throw galat_('BELUM_SETUP', 'Lembar "' + nama + '" hilang. Jalankan setup() lagi.');
  return sh;
}

function folder_() {
  return DriveApp.getFolderById(properti_().getProperty('FOLDER_ID'));
}

/** Teks yang diawali = + - @ diberi tanda kutip agar tidak pernah dijalankan sebagai rumus. */
function amanSel_(kolom, v) {
  if (KOLOM_ANGKA[kolom]) return Number(v) || 0;
  var s = v === undefined || v === null ? '' : String(v);
  return /^[=+\-@\t\r']/.test(s) ? "'" + s : s;
}

function keBaris_(nama, o) {
  return SKEMA[nama].map(function (k) { return amanSel_(k, o[k]); });
}

function formatBaris_(nama) {
  return SKEMA[nama].map(function (k) { return KOLOM_ANGKA[k] ? '0' : '@'; });
}

function dariBaris_(nama, v) {
  var o = {};
  SKEMA[nama].forEach(function (k, i) {
    var x = v[i];
    if (KOLOM_ANGKA[k]) o[k] = Number(x) || 0;
    else if (x instanceof Date) o[k] = Utilities.formatDate(x, ZONA, k === 'berlaku_sampai' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss');
    else o[k] = x === undefined || x === null ? '' : String(x);
  });
  return o;
}

function bacaSemua_(nama) {
  var sh = lembar_(nama);
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, SKEMA[nama].length).getValues()
    .filter(function (v) { return String(v[0]) !== ''; })
    .map(function (v) { return dariBaris_(nama, v); });
}

function cariBaris_(sh, kunci) {
  var last = sh.getLastRow();
  if (last < 2 || !kunci) return 0;
  var sel = sh.getRange(2, 1, last - 1, 1).createTextFinder(String(kunci)).matchEntireCell(true).matchCase(true).findNext();
  return sel ? sel.getRow() : 0;
}

function bacaBaris_(sh, nama, baris) {
  return dariBaris_(nama, sh.getRange(baris, 1, 1, SKEMA[nama].length).getValues()[0]);
}

function tulisBaris_(sh, nama, baris, o) {
  var r = sh.getRange(baris, 1, 1, SKEMA[nama].length);
  r.setNumberFormats([formatBaris_(nama)]);
  r.setValues([keBaris_(nama, o)]);
}

function tambahBaris_(sh, nama, o) {
  tambahBanyak_(sh, nama, [o]);
}

function tambahBanyak_(sh, nama, daftar) {
  if (!daftar.length) return;
  var mulai = sh.getLastRow() + 1;
  var kurang = mulai + daftar.length - 1 - sh.getMaxRows();
  if (kurang > 0) sh.insertRowsAfter(sh.getMaxRows(), Math.max(kurang, 200));
  var r = sh.getRange(mulai, 1, daftar.length, SKEMA[nama].length);
  var f = formatBaris_(nama);
  r.setNumberFormats(daftar.map(function () { return f; }));
  r.setValues(daftar.map(function (o) { return keBaris_(nama, o); }));
}

/* Sheets menolak menghapus satu-satunya baris di bawah judul, jadi sisakan cadangan. */
function hapusBaris_(sh, baris) {
  if (sh.getMaxRows() <= 2) sh.insertRowsAfter(sh.getMaxRows(), 100);
  sh.deleteRow(baris);
}

function dengankunci_(fn) {
  var kunci = LockService.getScriptLock();
  try { kunci.waitLock(25000); } catch (e) { throw galat_('SIBUK', 'Server sedang ramai. Coba lagi sebentar.'); }
  try {
    var r = fn();
    SpreadsheetApp.flush();
    return r;
  } finally {
    kunci.releaseLock();
  }
}

/** Menu, materi, kode, pengaturan dibaca sekali lalu disimpan di cache agar cepat. */
function snapshot_() {
  var c = cacheBesarAmbil_('snapshot');
  if (c !== null) {
    try { return JSON.parse(c); } catch (e) { /* baca ulang */ }
  }
  var cache = CacheService.getScriptCache();
  var generasi = cache.get('generasi') || '';
  var pengaturan = {};
  Object.keys(PENGATURAN_AWAL).forEach(function (k) { pengaturan[k] = PENGATURAN_AWAL[k]; });
  bacaSemua_('Pengaturan').forEach(function (r) { pengaturan[r.kunci] = r.nilai; });
  var s = {
    pengaturan: pengaturan,
    menu: bacaSemua_('Menu'),
    materi: bacaSemua_('Materi'),
    kode: bacaSemua_('KodeAkses'),
    versi: VERSI
  };
  // Jangan simpan bila admin mengubah data selagi kita membaca.
  if ((cache.get('generasi') || '') === generasi) cacheBesarSimpan_('snapshot', JSON.stringify(s), UMUR_CACHE);
  return s;
}

function segarkan() {
  var c = CacheService.getScriptCache();
  c.put('generasi', Utilities.getUuid(), 21600);
  c.remove('snapshot_n');
}

/* Cache Apps Script maksimal 100 KB per nilai, jadi teks panjang dipotong-potong. */
function cacheBesarSimpan_(kunci, teks, umur) {
  try {
    var UK = 30000, potong = {}, n = Math.max(1, Math.ceil(teks.length / UK));
    var cap = Utilities.getUuid().slice(0, 8);
    for (var i = 0; i < n; i++) potong[kunci + '_' + cap + '_' + i] = teks.substr(i * UK, UK);
    var c = CacheService.getScriptCache();
    c.putAll(potong, umur);
    c.put(kunci + '_n', cap + ':' + n, umur);
  } catch (e) {
    console.warn('Cache dilewati: ' + e);
  }
}

function cacheBesarAmbil_(kunci) {
  var c = CacheService.getScriptCache();
  var info = c.get(kunci + '_n');
  if (!info) return null;
  var p = info.split(':'), n = Number(p[1]), keys = [];
  for (var i = 0; i < n; i++) keys.push(kunci + '_' + p[0] + '_' + i);
  var bagian = c.getAll(keys), hasil = '';
  for (var j = 0; j < n; j++) {
    if (bagian[keys[j]] === undefined || bagian[keys[j]] === null) return null;
    hasil += bagian[keys[j]];
  }
  return hasil;
}

/* ============================ KEAMANAN =============================== */

function rahasia_() {
  var r = properti_().getProperty('RAHASIA');
  if (!r) throw galat_('BELUM_SETUP', 'Jalankan setup() dulu.');
  return r;
}

function ttd_(teks) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(teks, rahasia_(), Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

function sidik_(teks) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, teks, Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

function buatToken_(isi, umurDetik) {
  isi.exp = Math.floor(Date.now() / 1000) + umurDetik;
  var badan = Utilities.base64EncodeWebSafe(JSON.stringify(isi), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return badan + '.' + ttd_(badan);
}

function bacaToken_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 2 || !p[0] || ttd_(p[0]) !== p[1]) return null;
  try {
    var b = p[0];
    while (b.length % 4) b += '=';
    var isi = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString('UTF-8'));
    if (!isi.exp || isi.exp < Date.now() / 1000) return null;
    return isi;
  } catch (e) {
    return null;
  }
}

function acakSandi_(sandi, garam) {
  var h = garam + ':' + sandi;
  for (var i = 0; i < 200; i++) h = sidik_(h + garam);
  return h;
}

function simpanSandi_(sandi) {
  var garam = Utilities.getUuid();
  var p = properti_();
  p.setProperty('ADMIN_HASH', garam + '$' + acakSandi_(sandi, garam));
  p.setProperty('ADMIN_VERSI', String(Number(p.getProperty('ADMIN_VERSI') || 0) + 1));
}

function cocokSandi_(sandi) {
  var s = properti_().getProperty('ADMIN_HASH');
  if (!s || !sandi || sandi.length > 200) return false;
  var p = s.split('$');
  return acakSandi_(sandi, p[0]) === p[1];
}

/** Karakter acak tanpa yang mirip (0/O, 1/I/L). */
function acak_(n) {
  var abjad = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', hasil = '';
  while (hasil.length < n) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid(), Utilities.Charset.UTF_8);
    for (var i = 0; i < bytes.length && hasil.length < n; i++) {
      var b = bytes[i] & 255;
      if (b < abjad.length * 8) hasil += abjad.charAt(b % abjad.length);
    }
  }
  return hasil;
}

function buatKode_() {
  return 'NL-' + acak_(4) + '-' + acak_(4);
}

function idBaru_(awalan, panjang) {
  return awalan + Utilities.getUuid().replace(/-/g, '').slice(0, panjang);
}

function normalKode_(k) {
  return String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
}

function bersih_(v, maks) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, maks);
}

function angka_(v, min, maks) {
  var n = Math.round(Number(v));
  if (!isFinite(n)) n = 0;
  return Math.max(min, Math.min(maks, n));
}

function cariDi_(arr, kolom, nilai) {
  for (var i = 0; i < arr.length; i++) if (arr[i][kolom] === nilai) return arr[i];
  return null;
}

function waktu_() {
  return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH:mm:ss');
}

function tanggal_() {
  return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd');
}

/* ====================== PEMASANGAN & PERAWATAN ======================= */

/** Jalankan sekali dari editor Apps Script. Aman dijalankan ulang: data tidak dihapus. */
function setup() {
  var p = properti_();
  if (!p.getProperty('RAHASIA')) p.setProperty('RAHASIA', Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());

  var buku = null;
  if (p.getProperty('SHEET_ID')) {
    try { buku = SpreadsheetApp.openById(p.getProperty('SHEET_ID')); } catch (e) { buku = null; }
  }
  if (!buku) buku = SpreadsheetApp.create(NAMA_APLIKASI + ' - Database');
  p.setProperty('SHEET_ID', buku.getId());
  p.setProperty('SHEET_URL', buku.getUrl());
  buku.setSpreadsheetTimeZone(ZONA);
  _buku = buku;

  Object.keys(SKEMA).forEach(function (nama) {
    var sh = buku.getSheetByName(nama) || buku.insertSheet(nama);
    var kepala = sh.getRange(1, 1, 1, SKEMA[nama].length);
    kepala.setValues([SKEMA[nama]]);
    kepala.setFontWeight('bold').setBackground('#0b2a6b').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  });
  buku.getSheets().forEach(function (sh) {
    if (!SKEMA[sh.getName()] && sh.getLastRow() === 0 && buku.getSheets().length > 1) buku.deleteSheet(sh);
  });

  var folder = null;
  if (p.getProperty('FOLDER_ID')) {
    try { folder = DriveApp.getFolderById(p.getProperty('FOLDER_ID')); } catch (e) { folder = null; }
  }
  if (!folder) folder = DriveApp.createFolder(NAMA_APLIKASI + ' - Berkas Materi');
  p.setProperty('FOLDER_ID', folder.getId());
  p.setProperty('FOLDER_URL', folder.getUrl());

  if (lembar_('Pengaturan').getLastRow() < 2) {
    tambahBanyak_(lembar_('Pengaturan'), 'Pengaturan', Object.keys(PENGATURAN_AWAL).map(function (k) {
      return { kunci: k, nilai: PENGATURAN_AWAL[k] };
    }));
  }

  var kodeAwal = '';
  if (lembar_('Menu').getLastRow() < 2) {
    var umum = idBaru_('M', 8), kisi = idBaru_('M', 8), asas = idBaru_('M', 8);
    tambahBanyak_(lembar_('Menu'), 'Menu', [
      { id: umum, induk_id: '', judul: 'Materi Umum', ikon: '📚', urutan: 1, perlu_kode: 'tidak', aktif: 'ya' },
      { id: kisi, induk_id: '', judul: 'Kisi-Kisi', ikon: '📝', urutan: 2, perlu_kode: 'ya', aktif: 'ya' },
      { id: asas, induk_id: kisi, judul: 'ASAS 1 · Kelas 2', ikon: '⭐', urutan: 1, perlu_kode: 'tidak', aktif: 'ya' }
    ]);
    kodeAwal = buatKode_();
    tambahBaris_(lembar_('KodeAkses'), 'KodeAkses', {
      kode: kodeAwal, label: 'Kelas 2', peran: 'peserta', menu_diizinkan: kisi, pantau: '', berlaku_sampai: '', aktif: 'ya', dibuat: waktu_()
    });
  }

  var sandiBaru = '';
  if (!p.getProperty('ADMIN_HASH')) {
    sandiBaru = acak_(4) + '-' + acak_(4) + '-' + acak_(4);
    simpanSandi_(sandiBaru);
  }
  SpreadsheetApp.flush();
  segarkan();

  Logger.log('✅ Setup selesai.');
  Logger.log('Spreadsheet : ' + buku.getUrl());
  Logger.log('Folder Drive: ' + folder.getUrl());
  if (sandiBaru) Logger.log('🔑 SANDI ADMIN (catat sekarang, lalu ganti di Pengaturan): ' + sandiBaru);
  else Logger.log('Sandi admin tidak diubah. Lupa? Jalankan buatSandiAdminBaru().');
  if (kodeAwal) Logger.log('🎫 Kode akses Kisi-Kisi (label "Kelas 2"): ' + kodeAwal);
}

function buatSandiAdminBaru() {
  var s = acak_(4) + '-' + acak_(4) + '-' + acak_(4);
  simpanSandi_(s);
  bukaKunci();
  Logger.log('🔑 SANDI ADMIN BARU: ' + s);
}

function bukaKunci() {
  var c = CacheService.getScriptCache();
  c.remove('gagal_admin');
  Logger.log('Kunci percobaan sudah dibuka.');
}

/** Pemeriksaan di akun Google asli: Sheet, Drive, berbagi berkas, cache, kunci, token. */
function ujiSistem() {
  var gagal = 0;
  var cek = function (nama, fn) {
    try {
      var pesan = fn();
      Logger.log('✅ ' + nama + (pesan ? ' — ' + pesan : ''));
    } catch (e) {
      gagal++;
      Logger.log('❌ ' + nama + ' — ' + e.message);
    }
  };
  cek('Setup', function () { if (!properti_().getProperty('SHEET_ID')) throw new Error('jalankan setup() dulu'); });
  cek('Spreadsheet: semua lembar ada', function () { Object.keys(SKEMA).forEach(lembar_); });
  cek('Spreadsheet: tulis dan baca', function () {
    dengankunci_(function () {
      var sh = lembar_('Aktivitas');
      tambahBaris_(sh, 'Aktivitas', { waktu: waktu_(), id_peserta: 'UJI', nama: '=1+1', materi_id: '007', judul: '1/2', aksi: 'buka' });
      var n = sh.getLastRow(), o = bacaBaris_(sh, 'Aktivitas', n);
      hapusBaris_(sh, n);
      if (o.nama !== '=1+1' || o.materi_id !== '007' || o.judul !== '1/2') throw new Error('teks berubah: ' + JSON.stringify(o));
    });
  });
  var berkas = null;
  cek('Drive: buat berkas', function () {
    berkas = folder_().createFile(Utilities.newBlob('<h1>uji é 😀</h1>', 'text/html', 'uji.html'));
    if (berkas.getBlob().getDataAsString('UTF-8').indexOf('é 😀') < 0) throw new Error('huruf khusus rusak');
  });
  cek('Drive: bagikan "siapa saja dengan tautan"', function () {
    try { berkas.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
    catch (e) { return 'DITOLAK akun Anda (' + e.message + '). Unduhan tetap bisa lewat aplikasi, tetapi pratinjau lebih terbatas.'; }
  });
  if (berkas) berkas.setTrashed(true);
  cek('Cache teks panjang', function () {
    var t = new Array(20001).join('ab😀é');
    cacheBesarSimpan_('uji', t, 60);
    if (cacheBesarAmbil_('uji') !== t) throw new Error('cache tidak utuh');
  });
  cek('Token masuk', function () {
    var t = buatToken_({ r: 'x', n: 'Rara é' }, 60), isi = bacaToken_(t);
    if (!isi || isi.n !== 'Rara é' || bacaToken_(t + 'a')) throw new Error('token tidak sah');
  });
  cek('Daftar menu', function () { segarkan(); var s = snapshot_(); return s.menu.length + ' menu, ' + s.materi.length + ' materi, ' + s.kode.length + ' kode'; });
  cek('Alamat web app', function () {
    var u = ScriptApp.getService().getUrl();
    return u ? u : 'belum di-deploy (Deploy → New deployment → Web app)';
  });
  Logger.log(gagal ? '⚠️ ' + gagal + ' pemeriksaan gagal.' : '🎉 Semua pemeriksaan lulus.');
  return gagal;
}
