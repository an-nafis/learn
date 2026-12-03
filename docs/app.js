/* Nafi's Learning — tampilan peserta. Tanpa framework agar ringan. */
(function () {
'use strict';

var CFG = window.NL_CONFIG || {};
var VERSI = '1.0.0';
var $app = document.getElementById('app');

/* ============================ ALAT BANTU ============================ */

function h(v) {
  return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function q(sel, akar) { return (akar || document).querySelector(sel); }
function qa(sel, akar) { return Array.prototype.slice.call((akar || document).querySelectorAll(sel)); }

var simpan = {
  baca: function (k, bawaan) {
    try { var v = localStorage.getItem(k); return v === null ? bawaan : JSON.parse(v); } catch (e) { return bawaan; }
  },
  tulis: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* penuh / diblokir */ } },
  hapus: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
};

var IKON = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  kembali: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  panah: '<path d="M9 6l6 6-6 6"/>',
  penuh: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
  unduh: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  mata: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  main: '<path d="M7 4l13 8-13 8z"/>',
  tutup: '<path d="M6 6l12 12M18 6L6 18"/>',
  rumah: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
  piala: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a4 4 0 0 0 4 4M16 6h4a4 4 0 0 1-4 4M12 13v4M8 21h8M10 17h4"/>',
  grafik: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gembok: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  luar: '<path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>'
};
function ikon(n) {
  return '<svg class="ik" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IKON[n] + '</svg>';
}

function toast(teks, jenis) {
  var el = document.createElement('div');
  el.className = 'toast ' + (jenis || '');
  el.textContent = teks;
  q('#toast').textContent = '';
  q('#toast').appendChild(el);
  setTimeout(function () { el.classList.add('pergi'); }, 3600);
  setTimeout(function () { el.remove(); }, 4100);
}

var modalAktif = null;
function modal(isi, opsi) {
  tutupModal();
  opsi = opsi || {};
  var sebelum = document.activeElement;
  var el = document.createElement('div');
  el.className = 'tirai';
  el.innerHTML = '<div class="modal ' + (opsi.lebar ? 'lebar' : '') + '" role="dialog" aria-modal="true" aria-label="' + h(opsi.judul || 'Dialog') + '">' +
    '<button class="tbl-ikon modal-tutup" data-tutup aria-label="Tutup">' + ikon('tutup') + '</button>' + isi + '</div>';
  document.body.appendChild(el);
  el.addEventListener('click', function (e) {
    if (e.target.closest('[data-tutup]') || (e.target === el && !opsi.tetap)) tutupModal();
  });
  modalAktif = { el: el, sebelum: sebelum };
  var f = q('[autofocus]', el) || q('input:not([type=hidden]),select,textarea,button:not(.modal-tutup)', el);
  if (f) f.focus();
  return el;
}
function tutupModal() {
  if (!modalAktif) return;
  modalAktif.el.remove();
  if (modalAktif.sebelum && modalAktif.sebelum.focus) modalAktif.sebelum.focus();
  modalAktif = null;
}
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') { if (modalAktif) tutupModal(); else tutupLaci(); }
  if (e.key === 'Tab' && modalAktif) {
    var f = qa('a[href],button:not([disabled]),input:not([disabled]),select,textarea', modalAktif.el).filter(function (x) { return x.offsetParent !== null; });
    if (!f.length) return;
    var a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
});

function sibuk(tombol, ya, teks) {
  if (!tombol) return;
  if (ya) {
    tombol.dataset.asli = tombol.innerHTML;
    tombol.disabled = true;
    tombol.innerHTML = '<span class="putar" aria-hidden="true"></span> ' + h(teks || 'Sebentar…');
  } else {
    tombol.disabled = false;
    if (tombol.dataset.asli) tombol.innerHTML = tombol.dataset.asli;
  }
}

/* ================================ API =============================== */

// Aksi yang aman diulang otomatis (tidak menggandakan data).
var BOLEH_ULANG = { config: 1, catalog: 1, content: 1, file: 1, myResults: 1, sync: 1, recap: 1, adminData: 1 };

function tunda(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function api(aksi, data, token, opsi) {
  if (!CFG.API_URL) throw { code: 'BELUM_TERSAMBUNG', error: 'Alamat server belum diisi di config.js.' };
  var badan = JSON.stringify({ action: aksi, data: data || {}, token: token || '' });
  for (var coba = 0; ; coba++) {
    var kendali = new AbortController();
    var jam = setTimeout(function () { kendali.abort(); }, aksi === 'materialSave' ? 180000 : 35000);
    var j = null;
    try {
      var res = await fetch(CFG.API_URL, {
        method: 'POST', body: badan, redirect: 'follow', credentials: 'omit', signal: kendali.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        keepalive: !!(opsi && opsi.keepalive) && badan.length < 60000
      });
      j = await res.json();
    } catch (e) {
      j = null;
    } finally {
      clearTimeout(jam);
    }
    if (j && j.ok) return j.data;
    var bisa = coba < 2 && (j ? j.code === 'SIBUK' : BOLEH_ULANG[aksi]);
    if (!bisa) {
      throw j || { code: 'JARINGAN', error: navigator.onLine === false ? 'Sedang tidak ada internet.' : 'Server belum bisa dihubungi. Coba lagi sebentar.' };
    }
    await tunda(700 * Math.pow(2, coba) + Math.random() * 800);
  }
}

/* =============================== SESI =============================== */

var S = simpan.baca('nl.sesi', null);       // { token, peserta, config, katalog }
var CONF = (S && S.config) || simpan.baca('nl.config', null);
var hanyaMemori = false;

function simpanSesi() {
  if (S) simpan.tulis('nl.sesi', S);
  else simpan.hapus('nl.sesi');
}

function pakaiConfig(c) {
  if (!c) return;
  CONF = c;
  if (S) S.config = c;
  simpan.tulis('nl.config', c);
  document.documentElement.dataset.tema = c.tema || 'biru';
  document.title = c.nama || "Nafi's Learning";
}
function namaApp() { return (CONF && CONF.nama) || "Nafi's Learning"; }

function keluar(pesan) {
  kirimAntrean();
  S = null;
  simpanSesi();
  hapusCacheMateri();
  tutupPenampil();
  tutupModal();
  history.replaceState(null, '', location.pathname + '#/');   // tidak memicu hashchange, pesan tetap tampil
  tampilMasuk(pesan);
}

function tanganiGalat(e) {
  if (e && e.code === 'SESI') { keluar(e.error); return; }
  toast((e && e.error) || 'Ada yang tidak beres. Coba lagi.', 'galat');
  if (!e || !e.code) console.error(e);
}

/* ============================== MASUK =============================== */

function logoBlok(kecil) {
  return '<img class="logo' + (kecil ? ' kecil' : '') + '" src="assets/' + (kecil ? 'logo-192' : 'logo-480') + '.webp" alt="" width="' + (kecil ? 48 : 180) + '" height="' + (kecil ? 48 : 180) + '">';
}

function hiasan() {
  return '<div class="hiasan" aria-hidden="true"><i>⭐</i><i>📚</i><i>✏️</i><i>🎈</i><i>🔢</i><i>🌈</i></div>';
}

function tampilBelumTersambung() {
  $app.innerHTML = '<main class="masuk">' + hiasan() + '<div class="kartu-masuk naik">' + logoBlok() +
    '<h1>Hampir siap!</h1><p>Aplikasi belum disambungkan ke server.</p>' +
    '<p class="kecil-abu">Pemilik aplikasi: buka file <code>docs/config.js</code>, isi <code>API_URL</code> dengan alamat Web App Apps Script yang berakhiran <code>/exec</code>.</p></div></main>';
}

function tampilMasuk(pesan, isian) {
  isian = isian || {};
  var c = CONF || { wajibPersetujuan: true, wajibKode: false, simpanHasil: true };
  var kodeDariTautan = isian.kode || ambilKodeTautan();
  $app.innerHTML = '<main class="masuk">' + hiasan() +
    '<form class="kartu-masuk naik" id="form-masuk" novalidate>' + logoBlok() +
    '<h1 class="sr">' + h(namaApp()) + '</h1>' +
    '<p class="sapa">Halo, teman! Siapa namamu?</p>' +
    (pesan ? '<p class="kotak-info" role="alert">' + h(pesan) + '</p>' : '') +
    '<label for="f-nama">Nama panggilan</label>' +
    '<input id="f-nama" name="nama" maxlength="30" autocomplete="nickname" placeholder="Contoh: Rara" required value="' + h(isian.nama || '') + '">' +
    '<div class="dua">' +
    '<div><label for="f-kelas">Kelas <span class="ops">(opsional)</span></label><input id="f-kelas" name="kelas" maxlength="20" placeholder="2A" autocomplete="off" value="' + h(isian.kelas || '') + '"></div>' +
    '<div><label for="f-kode">Kode akses <span class="ops">' + (c.wajibKode ? '(wajib)' : '(jika punya)') + '</span></label><input id="f-kode" name="kode" maxlength="20" placeholder="NL-XXXX-XXXX" autocapitalize="characters" autocomplete="off" spellcheck="false" value="' + h(kodeDariTautan) + '"></div>' +
    '</div>' +
    (c.wajibPersetujuan !== false
      ? '<label class="centang"><input type="checkbox" name="setuju" ' + (simpan.baca('nl.setuju', false) ? 'checked' : '') + '> <span>Orang tua/wali saya mengizinkan nama' + (c.simpanHasil === false ? '' : ' dan nilai latihan') + ' saya ' + (c.simpanHasil === false ? 'dipakai di aplikasi ini.' : 'disimpan.') + '</span></label>'
      : '') +
    '<p class="galat-isian" id="galat-masuk" role="alert" hidden></p>' +
    '<button class="tbl besar" type="submit">Mulai Belajar 🚀</button>' +
    '<p class="kaki-masuk"><a href="#/admin">Masuk sebagai admin</a></p>' +
    '</form></main>';

  var form = q('#form-masuk');
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = form.elements;
    var data = { nama: f.nama.value.trim(), kelas: f.kelas.value.trim(), kode: f.kode.value.trim(), setuju: f.setuju ? f.setuju.checked : true };
    var galat = q('#galat-masuk');
    function salah(t, el) { galat.textContent = t; galat.hidden = false; if (el) el.focus(); form.classList.remove('goyang'); void form.offsetWidth; form.classList.add('goyang'); }
    galat.hidden = true;
    if (data.nama.length < 2) return salah('Tulis nama panggilanmu, minimal 2 huruf, ya.', f.nama);
    if (f.setuju && !f.setuju.checked) return salah('Minta izin orang tua/wali, lalu beri centang.', f.setuju);
    var ids = simpan.baca('nl.ids', {});
    data.idPeserta = ids[data.nama.toLowerCase()] || '';
    var tombol = q('button[type=submit]', form);
    sibuk(tombol, true, 'Menyiapkan…');
    try {
      var r = await api('join', data);
      ids[data.nama.toLowerCase()] = r.peserta.id;
      simpan.tulis('nl.ids', ids);
      simpan.tulis('nl.setuju', true);
      if (data.kode) simpan.tulis('nl.kode', data.kode); else simpan.hapus('nl.kode');
      S = { token: r.token, peserta: r.peserta, katalog: r.katalog, config: r.config };
      pakaiConfig(r.config);
      simpanSesi();
      history.replaceState(null, '', location.pathname + '#/');
      arahkan();
    } catch (err) {
      sibuk(tombol, false);
      salah(err.error || 'Belum berhasil masuk. Coba lagi.', err.code === 'KODE' ? f.kode : null);
    }
  });

  if (!CONF && CFG.API_URL) {
    api('config').then(function (c2) {
      pakaiConfig(c2);
      if (!S && q('#form-masuk')) {
        var f = q('#form-masuk').elements;
        tampilMasuk(pesan, { nama: f.nama.value, kelas: f.kelas.value, kode: f.kode.value });
      }
    }).catch(function () {});
  }
}

/** Mendukung tautan undangan: .../#kode=NL-XXXX-XXXX */
function ambilKodeTautan() {
  var m = /[#&?]kode=([A-Za-z0-9-]{4,20})/.exec(location.hash + location.search);
  return m ? m[1].toUpperCase() : '';
}

/* ============================== KATALOG ============================= */

function kat() { return (S && S.katalog) || { menu: [], materi: [] }; }
function menuById(id) { return kat().menu.filter(function (m) { return m.id === id; })[0]; }
function materiById(id) { return kat().materi.filter(function (m) { return m.id === id; })[0]; }
function anakMenu(id) { return kat().menu.filter(function (m) { return (m.induk || '') === (id || ''); }); }
function materiMenu(id) { return kat().materi.filter(function (m) { return m.menu === id; }); }
function jalurMenu(id) {
  var out = [], m = menuById(id), n = 0;
  while (m && n++ < 8) { out.unshift(m); m = menuById(m.induk); }
  return out;
}
function hitungIsi(id) {
  var n = materiMenu(id).length;
  anakMenu(id).forEach(function (a) { n += hitungIsi(a.id); });
  return n;
}

var terakhirSegar = 0, sedangSegar = false;
async function segarkanKatalog(paksa) {
  if (!S || sedangSegar || (!paksa && Date.now() - terakhirSegar < 60000)) return;
  sedangSegar = true;
  try {
    var r = await api('catalog', { tanda: kat().tanda || '' }, S.token);
    terakhirSegar = Date.now();
    if (!S) return;
    var confLama = JSON.stringify(CONF);
    pakaiConfig(r.config);
    var berubah = confLama !== JSON.stringify(r.config) || (r.peran && r.peran !== S.peserta.peran);
    if (r.peran) S.peserta.peran = r.peran;
    if (r.katalog) { S.katalog = r.katalog; berubah = true; bersihkanCacheMateri(); }
    simpanSesi();
    var di = rute().nama;
    if (berubah && di !== 'admin' && di !== 'lihat' && !penampil && !modalAktif) gambarHalaman(false);
  } catch (e) {
    if (e.code === 'SESI') tanganiGalat(e);
  } finally {
    sedangSegar = false;
  }
}

/* ============================ KERANGKA ============================== */

var bukaSub = simpan.baca('nl.buka', {});

function pohonMenu(induk, tingkat, aktif) {
  var daftar = anakMenu(induk);
  if (!daftar.length) return '';
  var jejak = jalurMenu(aktif).map(function (m) { return m.id; });
  return '<ul class="pohon t' + tingkat + '">' + daftar.map(function (m) {
    var anak = !m.kunci && anakMenu(m.id).length > 0;
    var terbuka = anak && (bukaSub[m.id] === true || (bukaSub[m.id] !== false && jejak.indexOf(m.id) >= 0));
    return '<li><div class="baris-menu ' + (m.id === aktif ? 'aktif' : '') + '">' +
      (m.kunci
        ? '<button class="tautan-menu" data-act="kunci" data-id="' + h(m.id) + '"><span class="emo">' + h(m.ikon) + '</span><span class="jdl">' + h(m.judul) + '</span><span class="gembok">' + ikon('gembok') + '<span class="sr">terkunci</span></span></button>'
        : '<a class="tautan-menu" href="#/m/' + h(m.id) + '"' + (m.id === aktif ? ' aria-current="page"' : '') + '><span class="emo">' + h(m.ikon) + '</span><span class="jdl">' + h(m.judul) + '</span></a>') +
      (anak ? '<button class="buka-sub" data-act="sub" data-id="' + h(m.id) + '" aria-expanded="' + terbuka + '" aria-label="Submenu ' + h(m.judul) + '">' + ikon('panah') + '</button>' : '') +
      '</div>' + (terbuka ? pohonMenu(m.id, tingkat + 1, aktif) : '') + '</li>';
  }).join('') + '</ul>';
}

function isiSamping(rute, aktif) {
  function tetap(hash, nama, ik, on) {
    return '<a class="baris-menu tautan-menu ' + (on ? 'aktif' : '') + '" href="' + hash + '"' + (on ? ' aria-current="page"' : '') + '><span class="emo">' + ikon(ik) + '</span><span class="jdl">' + nama + '</span></a>';
  }
  return '<a class="merek" href="#/"><img src="assets/maskot.webp" alt="" width="48" height="48"><span>' + h(namaApp()) + '</span></a>' +
    '<nav aria-label="Menu utama">' + tetap('#/', 'Beranda', 'rumah', rute === '') + pohonMenu('', 1, aktif) +
    '<div class="garis"></div>' + tetap('#/hasil', 'Hasil Saya', 'piala', rute === 'hasil') +
    (S.peserta.peran === 'guru' || S.peserta.peran === 'admin' ? tetap('#/rekap', 'Rekap Nilai', 'grafik', rute === 'rekap') : '') +
    '</nav>' +
    '<div class="kaki-samping"><div class="siapa"><span class="huruf">' + h(S.peserta.nama.charAt(0).toUpperCase()) + '</span>' +
    '<span><b>' + h(S.peserta.nama) + '</b><small>' + h([S.peserta.kelas && 'Kelas ' + S.peserta.kelas, S.peserta.label].filter(Boolean).join(' · ') || 'Peserta') + '</small></span></div>' +
    '<button class="tbl-samping" data-act="kode">🔑 Pakai kode</button>' +
    '<button class="tbl-samping" data-act="keluar">👋 Ganti nama</button></div>';
}

function gambarKerangka(rute, aktif) {
  if (!q('#kerangka')) {
    $app.innerHTML = '<div id="kerangka" class="kerangka">' +
      '<a class="lompat" href="#isi" data-act="lompat">Lompat ke isi</a>' +
      '<aside id="samping" class="samping"></aside><div class="latar-laci" data-act="tutup-laci"></div>' +
      '<div class="kolom"><header class="atas"><button class="tbl-ikon" data-act="laci" aria-label="Buka menu" aria-controls="samping">' + ikon('menu') + '</button>' +
      '<a class="merek" href="#/"><img src="assets/maskot.webp" alt="" width="36" height="36"><span id="nama-atas"></span></a></header>' +
      '<div class="pita-offline" id="offline" hidden>📡 Sedang offline. Latihan yang pernah dibuka tetap bisa dikerjakan.</div>' +
      '<main id="isi" tabindex="-1"></main></div></div>';
    statusJaringan();
  }
  q('#samping').innerHTML = isiSamping(rute, aktif);
  q('#nama-atas').textContent = namaApp();
}

function tutupLaci() { var k = q('#kerangka'); if (k) k.classList.remove('laci-buka'); }

function statusJaringan() { var el = q('#offline'); if (el) el.hidden = navigator.onLine !== false; }
window.addEventListener('offline', statusJaringan);
window.addEventListener('online', function () { statusJaringan(); kirimAntrean(); segarkanKatalog(true); });

/* ============================= BERANDA ============================== */

function ubin(m, i) {
  var sub = anakMenu(m.id).length, isi = hitungIsi(m.id);
  var ket = m.kunci ? 'Perlu kode akses' : [isi ? isi + ' materi' : '', sub ? sub + ' submenu' : ''].filter(Boolean).join(' · ') || 'Belum ada isi';
  return '<button class="ubin warna' + (i % 5) + ' naik" style="--i:' + i + '" data-act="' + (m.kunci ? 'kunci' : 'ubin') + '" data-id="' + h(m.id) + '">' +
    '<span class="ubin-ikon">' + h(m.ikon) + '</span><span class="ubin-judul">' + h(m.judul) + '</span>' +
    '<span class="ubin-ket">' + (m.kunci ? ikon('gembok') : '') + h(ket) + '</span></button>';
}

function sapaanWaktu() {
  var j = new Date().getHours();
  return j < 11 ? 'Selamat pagi' : j < 15 ? 'Selamat siang' : j < 19 ? 'Selamat sore' : 'Selamat malam';
}

function halBeranda() {
  var atas = anakMenu('');
  var akhir = materiById(simpan.baca('nl.akhir.' + S.peserta.id, ''));
  return '<section class="spanduk naik"><div><p class="kecil">' + sapaanWaktu() + '</p><h1>Halo, ' + h(S.peserta.nama) + '! 👋</h1>' +
    (CONF && CONF.pengumuman ? '<p>' + h(CONF.pengumuman) + '</p>' : '') + '</div>' +
    '<img src="assets/maskot.webp" alt="" width="150" height="150" class="maskot"></section>' +
    (akhir ? '<section><h2>Lanjutkan belajar</h2><div class="daftar">' + kartuMateri(akhir, 0) + '</div></section>' : '') +
    '<section><h2>Mau belajar apa?</h2>' +
    (atas.length ? '<div class="grid">' + atas.map(ubin).join('') + '</div>' : kosong('Belum ada menu', 'Admin belum menambahkan materi.')) +
    '</section>';
}

function kosong(judul, ket) {
  return '<div class="kosong"><img src="assets/maskot.webp" alt="" width="110" height="110"><b>' + h(judul) + '</b><p>' + h(ket) + '</p></div>';
}

/* "Menu membesar": anak menu dan materinya muncul di panel besar. */
function bukaPanelBesar(m) {
  var anak = anakMenu(m.id), mat = materiMenu(m.id);
  modal('<div class="panel-kepala"><span class="ubin-ikon">' + h(m.ikon) + '</span><h2>' + h(m.judul) + '</h2></div>' +
    (anak.length ? '<div class="grid rapat">' + anak.map(ubin).join('') + '</div>' : '') +
    (mat.length ? '<div class="daftar">' + mat.map(kartuMateri).join('') + '</div>' : '') +
    (!anak.length && !mat.length ? kosong('Masih kosong', 'Materi akan segera ditambahkan.') : ''), { lebar: true, judul: m.judul });
  siapkanLatihan(mat);
}

/* ============================== MATERI ============================== */

var JENIS = {
  html: ['🎯', 'Latihan soal'], dokumen: ['📄', 'Dokumen'], gambar: ['🖼️', 'Gambar'], video: ['🎬', 'Video'], tautan: ['🔗', 'Tautan']
};

function ukuranTeks(n) {
  if (!n) return '';
  return n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}

function nilaiLokal() { return simpan.baca('nl.nilai.' + (S && S.peserta.id), {}); }

function statusMateri(m) {
  if (m.jenis !== 'html') return '';
  var n = nilaiLokal(), daftar = Object.keys(n).filter(function (k) { return k.indexOf(m.id + '|') === 0; }).map(function (k) { return n[k]; })
    .filter(function (x) { return x.pg_dijawab > 0 || x.esai_dinilai > 0; });
  if (!daftar.length) return '<span class="lencana">✨ Belum dicoba</span>';
  return daftar.map(function (x) {
    return '<span class="lencana ' + (x.selesai ? 'selesai' : 'jalan') + '">' + h(x.mapel) + ': ' + (x.selesai ? '⭐ ' + x.nilai_total : x.pg_dijawab + '/' + x.pg_total + ' dijawab') + '</span>';
  }).join('');
}

function urlUnduh(m) {
  return m.fileId && m.publik ? 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(m.fileId) : '';
}

function kartuMateri(m, i) {
  var j = JENIS[m.jenis] || JENIS.tautan;
  var aksi = '<a class="tbl" href="#/lihat/' + h(m.id) + '" data-act="buka" data-id="' + h(m.id) + '">' +
    (m.jenis === 'html' ? ikon('main') + ' Kerjakan' : m.jenis === 'tautan' ? ikon('luar') + ' Buka' : ikon('mata') + ' Lihat') + '</a>';
  if (m.unduh && m.jenis !== 'html' && m.jenis !== 'tautan' && !(m.url && !m.fileId)) {
    aksi += urlUnduh(m)
      ? '<a class="tbl garis-saja" href="' + h(urlUnduh(m)) + '" target="_blank" rel="noopener" data-act="unduh-tautan" data-id="' + h(m.id) + '">' + ikon('unduh') + ' Unduh</a>'
      : '<button class="tbl garis-saja" data-act="unduh" data-id="' + h(m.id) + '">' + ikon('unduh') + ' Unduh</button>';
  }
  return '<article class="materi naik" style="--i:' + (i || 0) + '"><span class="materi-ikon j-' + h(m.jenis) + '">' + j[0] + '</span>' +
    '<div class="materi-teks"><h3>' + h(m.judul) + '</h3>' +
    '<p>' + h([j[1], ukuranTeks(m.ukuran), m.deskripsi].filter(Boolean).join(' · ')) + '</p>' +
    '<div class="lencana-baris">' + statusMateri(m) + '</div></div>' +
    '<div class="materi-aksi">' + aksi + '</div></article>';
}

function halMenu(id) {
  var m = menuById(id);
  if (!m || m.kunci) return kosong('Menu tidak tersedia', m ? 'Menu ini perlu kode akses.' : 'Mungkin sudah dipindahkan atau disembunyikan.') + '<p class="tengah"><a class="tbl" href="#/">Ke Beranda</a></p>';
  var anak = anakMenu(id), mat = materiMenu(id);
  return '<nav class="remah" aria-label="Posisi"><a href="#/">Beranda</a>' + jalurMenu(id).map(function (x) {
    return ' <span aria-hidden="true">›</span> ' + (x.id === id ? '<b>' + h(x.judul) + '</b>' : x.kunci ? '<span>' + h(x.judul) + '</span>' : '<a href="#/m/' + h(x.id) + '">' + h(x.judul) + '</a>');
  }).join('') + '</nav>' +
    '<h1 class="judul-halaman"><span>' + h(m.ikon) + '</span> ' + h(m.judul) + '</h1>' +
    (anak.length ? '<div class="grid">' + anak.map(ubin).join('') + '</div>' : '') +
    (mat.length ? '<div class="daftar">' + mat.map(kartuMateri).join('') + '</div>' : '') +
    (!anak.length && !mat.length ? kosong('Masih kosong', 'Materi akan segera ditambahkan.') : '');
}

/* ========================= CACHE FILE LATIHAN ======================= */

var memoriMateri = {};
function kunciMateri(m) { return 'https://materi.nafi/' + encodeURIComponent(m.id) + '/' + encodeURIComponent(m.diubah); }

async function ambilCache(m) {
  var k = kunciMateri(m);
  if (memoriMateri[k]) return memoriMateri[k];
  try {
    var c = await caches.open('nl-materi'), r = await c.match(k);
    if (r) { memoriMateri[k] = await r.text(); return memoriMateri[k]; }
  } catch (e) {}
  return null;
}

var sedangAmbil = {};
function isiLatihan(m) {
  var k = kunciMateri(m);
  if (sedangAmbil[k]) return sedangAmbil[k];
  sedangAmbil[k] = (async function () {
    var ada = await ambilCache(m);
    if (ada !== null) return ada;
    var r = await api('content', { id: m.id }, tokenAktif());
    memoriMateri[k] = r.html;
    try {
      var c = await caches.open('nl-materi');
      await c.put(k, new Response(r.html, { headers: { 'Content-Type': 'text/html;charset=utf-8' } }));
    } catch (e) {}
    return r.html;
  })();
  sedangAmbil[k].then(function () { delete sedangAmbil[k]; }, function () { delete sedangAmbil[k]; });
  return sedangAmbil[k];
}

/* Unduh lebih dulu di belakang layar supaya saat diketuk langsung terbuka. */
var sudahDisiapkan = {};
function siapkanLatihan(daftar) {
  var net = navigator.connection;
  if (net && (net.saveData || /2g/.test(net.effectiveType || ''))) return;
  var antre = daftar.filter(function (m) { return m.jenis === 'html' && !sudahDisiapkan[kunciMateri(m)]; }).slice(0, 4);
  antre.forEach(function (m) { sudahDisiapkan[kunciMateri(m)] = true; });
  setTimeout(async function () {
    for (var i = 0; i < antre.length; i++) {
      if (!S) return;
      try { await isiLatihan(antre[i]); } catch (e) { return; }
    }
  }, 600);
}

function hapusCacheMateri() {
  memoriMateri = {};
  sudahDisiapkan = {};
  if (window.caches) caches.delete('nl-materi').catch(function () {});
}

async function bersihkanCacheMateri() {
  try {
    var c = await caches.open('nl-materi');
    var sah = {};
    kat().materi.forEach(function (m) { sah[kunciMateri(m)] = true; });
    var ks = await c.keys();
    ks.forEach(function (r) { if (!sah[r.url]) { c.delete(r); delete memoriMateri[r.url]; } });
  } catch (e) {}
}

/* ====================== PENAMPIL (LAYAR PENUH) ====================== */

/* File latihan berjalan di bingkai terkunci: tidak bisa membaca data aplikasi.
 * Karena itu penyimpanan jawabannya "dititipkan" ke aplikasi lewat pesan. */
function titipanSimpan(d) {
  function kirim() { parent.postMessage({ nl: 'store', data: d }, '*'); }
  function buat(data, simpanKeluar) {
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); if (simpanKeluar) kirim(); },
      removeItem: function (k) { delete data[k]; if (simpanKeluar) kirim(); },
      clear: function () { Object.keys(data).forEach(function (k) { delete data[k]; }); if (simpanKeluar) kirim(); },
      key: function (i) { return Object.keys(data)[i] || null; },
      get length() { return Object.keys(data).length; }
    };
  }
  var tetap = buat(d, true), sementara = buat({}, false);
  try {
    Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return tetap; } });
    Object.defineProperty(window, 'sessionStorage', { configurable: true, get: function () { return sementara; } });
  } catch (e) {}
}

/* Membaca nilai dari mesin latihan (DATA, pgStats, esaiStats, finalScore). */
function jembatanNilai() {
  var lama = {}, pernah = {}, pertama = true;
  function cek() {
    var daftar;
    try {
      if (typeof DATA === 'undefined' || typeof finalScore !== 'function') return;
      daftar = DATA.mapel.map(function (mp, i) {
        var a = pgStats(i), b = esaiStats(i), f = finalScore(i);
        return { mapel: String(mp.nama), pg_benar: a.benar, pg_dijawab: a.jawab, pg_total: pgTotal(i), nilai_esai: b.nilai,
          esai_dinilai: b.dinilai, esai_total: b.total * 5, nilai_total: f.total, selesai: !!f.selesai };
      });
    } catch (e) { return; }
    var ubah = [];
    daftar.forEach(function (x) {
      var s = JSON.stringify(x), ada = x.pg_dijawab > 0 || x.esai_dinilai > 0;
      if (lama[x.mapel] !== s && !pertama && (ada || pernah[x.mapel])) ubah.push(x);
      if (ada) pernah[x.mapel] = true;
      lama[x.mapel] = s;
    });
    pertama = false;
    if (ubah.length) parent.postMessage({ nl: 'score', items: ubah }, '*');
  }
  ['click', 'change', 'keyup'].forEach(function (j) { document.addEventListener(j, function () { setTimeout(cek, 60); }, true); });
  cek();
}

function bungkusLatihan(html, data) {
  var awal = '<script>(' + titipanSimpan.toString() + ')(' + JSON.stringify(data || {}).replace(/</g, '\\u003c') + ');<\/script>';
  var akhir = '<script>(' + jembatanNilai.toString() + ')();<\/script>';
  var m = /<head(\s[^>]*)?>/i.exec(html) || /^\s*<!doctype[^>]*>/i.exec(html);
  var posisi = m ? m.index + m[0].length : 0;
  var out = html.slice(0, posisi) + awal + html.slice(posisi);
  var re = /<\/body\s*>/gi, x, tutup = -1;
  while ((x = re.exec(out))) tutup = x.index;
  return tutup >= 0 ? out.slice(0, tutup) + akhir + out.slice(tutup) : out + akhir;
}

var SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads';

var penampil = null;
var dariDalam = false;

function tutupPenampil() {
  if (!penampil) return;
  hitungDurasi();
  if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
  penampil.el.remove();
  penampil = null;
  document.body.classList.remove('terkunci-gulir');
  kirimAntrean();
}

function idYoutube(url) {
  var m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/.exec(url || '');
  return m ? m[1] : '';
}
function sematDrive(url) {
  var m = /^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=)([A-Za-z0-9_-]{10,})/.exec(url || '');
  if (m) return 'https://drive.google.com/file/d/' + m[1] + '/preview';
  m = /^https:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]{10,})/.exec(url || '');
  return m ? 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/preview' : '';
}

function bukaPenampil(m) {
  if (penampil && penampil.id === m.id) return;
  tutupPenampil();
  tutupModal();
  var el = document.createElement('div');
  var bisaPenuh = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  el.className = 'penampil besar' + (m.tampilan === 'samping' ? ' samping-menu' : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', m.judul);
  el.innerHTML = '<div class="bilah"><button class="tbl-bilah" data-v="kembali">' + ikon('kembali') + ' <span>Kembali</span></button>' +
    '<h2>' + h(m.judul) + '</h2>' +
    (bisaPenuh ? '<button class="tbl-bilah" data-v="penuh">' + ikon('penuh') + ' <span>Layar penuh</span></button>' : '') +
    (m.unduh && urlUnduh(m) ? '<a class="tbl-bilah" href="' + h(urlUnduh(m)) + '" target="_blank" rel="noopener">' + ikon('unduh') + ' <span>Unduh</span></a>' : '') +
    '</div><div class="badan"><div class="memuat"><img src="assets/maskot.webp" alt="" width="120" height="120"><p>Sedang menyiapkan…</p></div></div>';
  document.body.appendChild(el);
  document.body.classList.add('terkunci-gulir');
  penampil = { id: m.id, el: el, frame: null, mulai: Date.now(), durasi: 0, judul: m.judul };
  el.addEventListener('click', function (e) {
    var t = e.target.closest('[data-v]');
    if (!t) return;
    if (t.dataset.v === 'kembali') {
      if (dariDalam) history.back(); else location.hash = '#/m/' + m.menu;
    } else if (t.dataset.v === 'penuh') {
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    } else if (t.dataset.v === 'ulang') { penampil = null; el.remove(); bukaPenampil(m); }
    else if (t.dataset.v === 'unduh') unduhBerkas(m, t);
  });
  q('[data-v=kembali]', el).focus();
  simpan.tulis('nl.akhir.' + S.peserta.id, m.id);
  catatAktivitas(m.id, 'buka');
  muatIsi(m, penampil);
}

async function muatIsi(m, p) {
  var badan = q('.badan', p.el);
  function bingkai(attr) {
    var f = document.createElement('iframe');
    f.title = m.judul;
    Object.keys(attr).forEach(function (k) { if (k !== 'srcdoc' && k !== 'src') f.setAttribute(k, attr[k]); });
    f.addEventListener('load', function () { var x = q('.memuat', p.el); if (x) x.remove(); });
    if (attr.srcdoc !== undefined) f.srcdoc = attr.srcdoc; else f.src = attr.src;
    badan.appendChild(f);
    return f;
  }
  function pesanTengah(isi) { badan.innerHTML = '<div class="memuat">' + isi + '</div>'; }
  try {
    if (m.jenis === 'html') {
      var html = await isiLatihan(m);
      if (penampil !== p) return;
      var progres = simpan.baca('nl.q.' + S.peserta.id + '.' + m.id, {});
      p.frame = bingkai({ sandbox: SANDBOX, srcdoc: bungkusLatihan(html, progres) });
      return;
    }
    var yt = idYoutube(m.url);
    if (yt) { bingkai({ src: 'https://www.youtube-nocookie.com/embed/' + yt + '?rel=0', allow: 'fullscreen; encrypted-media; picture-in-picture', allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin' }); return; }
    if (m.url) {
      var semat = sematDrive(m.url);
      if (semat) { bingkai({ src: semat, allow: 'fullscreen', allowfullscreen: '' }); return; }
      pesanTengah('<img src="assets/maskot.webp" alt="" width="120" height="120"><p>Materi ini ada di situs lain.</p><a class="tbl besar" href="' + h(m.url) + '" target="_blank" rel="noopener noreferrer">' + ikon('luar') + ' Buka di tab baru</a><p class="kecil-abu">' + h(m.url.replace(/^https?:\/\//, '').split('/')[0]) + '</p>');
      return;
    }
    if (m.publik && m.fileId) { bingkai({ src: 'https://drive.google.com/file/d/' + encodeURIComponent(m.fileId) + '/preview', allow: 'fullscreen', allowfullscreen: '' }); return; }
    var r = await api('file', { id: m.id }, tokenAktif());
    if (penampil !== p) return;
    var url = URL.createObjectURL(blobDari(r));
    if (/^image\//.test(r.mime)) { badan.innerHTML = '<img class="gambar-penuh" alt="' + h(m.judul) + '" src="' + url + '">'; return; }
    if (r.mime === 'application/pdf' && navigator.pdfViewerEnabled) { bingkai({ src: url }); return; }
    pesanTengah('<p>Berkas ini dibuka setelah diunduh.</p><button class="tbl besar" data-v="unduh">' + ikon('unduh') + ' Unduh</button>');
  } catch (e) {
    if (penampil !== p) return;
    if (e.code === 'SESI') return tanganiGalat(e);
    pesanTengah('<img src="assets/maskot.webp" alt="" width="120" height="120"><p>' + h(e.error || 'Belum bisa dibuka.') + '</p><button class="tbl" data-v="ulang">Coba lagi</button>');
  }
}

function blobDari(r) {
  var bin = atob(r.base64), n = bin.length, a = new Uint8Array(n);
  for (var i = 0; i < n; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: r.mime });
}

async function unduhBerkas(m, tombol) {
  sibuk(tombol, true, 'Mengunduh…');
  try {
    var r = await api('file', { id: m.id }, tokenAktif());
    var url = URL.createObjectURL(blobDari(r));
    var a = document.createElement('a');
    a.href = url; a.download = r.nama;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    catatAktivitas(m.id, 'unduh');
  } catch (e) { tanganiGalat(e); }
  sibuk(tombol, false);
}

function tokenAktif() { return S ? S.token : ''; }

/* ======================== NILAI & SINKRONISASI ====================== */

function hitungDurasi() {
  if (!penampil || !penampil.mulai) return;
  penampil.durasi += Math.min(600, (Date.now() - penampil.mulai) / 1000);   // diam > 10 menit tidak dihitung
  penampil.mulai = document.hidden ? 0 : Date.now();
}

window.addEventListener('message', function (e) {
  if (!penampil || !penampil.frame || e.source !== penampil.frame.contentWindow || !S) return;
  var d = e.data;
  if (!d || typeof d !== 'object') return;
  if (d.nl === 'store' && d.data && typeof d.data === 'object') {
    if (JSON.stringify(d.data).length < 500000) simpan.tulis('nl.q.' + S.peserta.id + '.' + penampil.id, d.data);
  } else if (d.nl === 'score' && Array.isArray(d.items)) {
    terimaNilai(penampil.id, d.items.slice(0, 20));
  }
});

function angka(v) { var n = Math.round(Number(v)); return isFinite(n) && n > 0 ? n : 0; }

function terimaNilai(idMateri, daftar) {
  var pid = S.peserta.id, lokal = nilaiLokal(), antre = bacaAntrean(pid), baruSelesai = null;
  hitungDurasi();
  var durasi = Math.round(penampil.durasi);
  daftar.forEach(function (x, i) {
    if (!x || typeof x.mapel !== 'string') return;
    var k = idMateri + '|' + x.mapel.slice(0, 60);
    var item = {
      materi: idMateri, mapel: x.mapel.slice(0, 60), pg_benar: angka(x.pg_benar), pg_dijawab: angka(x.pg_dijawab), pg_total: angka(x.pg_total),
      nilai_esai: angka(x.nilai_esai), esai_dinilai: angka(x.esai_dinilai), esai_total: angka(x.esai_total),
      nilai_total: angka(x.nilai_total), selesai: x.selesai === true
    };
    if (item.selesai && !(lokal[k] && lokal[k].selesai)) baruSelesai = item;
    lokal[k] = Object.assign({ judul: penampil.judul, waktu: Date.now(), terbaik: Math.max(item.nilai_total, (lokal[k] && lokal[k].terbaik) || 0) }, item);
    var tertunda = antre.hasil[k] ? antre.hasil[k].durasi : 0;
    antre.hasil[k] = Object.assign({ durasi: tertunda + (i === 0 ? durasi : 0) }, item);
  });
  penampil.durasi -= durasi;
  simpan.tulis('nl.nilai.' + pid, lokal);
  simpan.tulis('nl.antre.' + pid, antre);
  jadwalkanKirim();
  if (baruSelesai) rayakan(baruSelesai);
}

function bacaAntrean(pid) { var a = simpan.baca('nl.antre.' + pid, null); return a && a.hasil ? a : { hasil: {}, log: [] }; }

function catatAktivitas(id, aksi) {
  if (!S || S.peserta.peran === 'admin' || (CONF && CONF.simpanHasil === false)) return;
  var a = bacaAntrean(S.peserta.id);
  a.log.push({ materi: id, aksi: aksi });
  a.log = a.log.slice(-40);
  simpan.tulis('nl.antre.' + S.peserta.id, a);
  jadwalkanKirim();
}

var jamKirim = null, sedangKirim = false;
function jadwalkanKirim() {
  if (jamKirim) return;
  jamKirim = setTimeout(function () { jamKirim = null; kirimAntrean(); }, 15000 + Math.random() * 5000);
}

async function kirimAntrean(opsi) {
  if (!S || sedangKirim || S.peserta.peran === 'admin') return;
  var pid = S.peserta.id, token = S.token;
  var a = bacaAntrean(pid), kunci = Object.keys(a.hasil).slice(0, 40), log = a.log.slice(0, 40);
  if (!kunci.length && !log.length) return;
  if (CONF && CONF.simpanHasil === false) { simpan.hapus('nl.antre.' + pid); return; }
  var kiriman = kunci.map(function (k) { return a.hasil[k]; });
  var cap = kiriman.map(function (x) { return JSON.stringify(x); });
  sedangKirim = true;
  clearTimeout(jamKirim); jamKirim = null;
  try {
    await api('sync', { hasil: kiriman, log: log }, token, opsi);
    var b = bacaAntrean(pid);          // jawaban baru selama mengirim tetap disimpan
    kunci.forEach(function (k, i) {
      if (b.hasil[k] && JSON.stringify(b.hasil[k]) === cap[i]) delete b.hasil[k];
    });
    b.log = b.log.slice(log.length);
    if (Object.keys(b.hasil).length || b.log.length) { simpan.tulis('nl.antre.' + pid, b); jadwalkanKirim(); }
    else simpan.hapus('nl.antre.' + pid);
  } catch (e) {
    if (e.code !== 'SESI') jadwalkanKirim();     // dicoba lagi nanti
  } finally {
    sedangKirim = false;
  }
}

document.addEventListener('visibilitychange', function () {
  if (document.hidden) { hitungDurasi(); kirimAntrean({ keepalive: true }); }
  else { if (penampil) penampil.mulai = Date.now(); segarkanKatalog(); }
});

function rayakan(x) {
  var el = document.createElement('div');
  el.className = 'rayakan';
  var warna = ['#ffc21a', '#2b8cff', '#ff6b6b', '#2ecc71', '#a66bff'];
  var keping = '';
  for (var i = 0; i < 70; i++) {
    keping += '<i style="left:' + Math.random() * 100 + '%;background:' + warna[i % 5] + ';animation-delay:' + (Math.random() * 0.8).toFixed(2) + 's;animation-duration:' + (2 + Math.random() * 1.6).toFixed(2) + 's;transform:rotate(' + Math.round(Math.random() * 360) + 'deg)"></i>';
  }
  el.innerHTML = keping + '<div class="piala" role="status"><span>🏆</span><b>Hore! ' + h(x.mapel) + ' selesai</b><small>Nilaimu ' + x.nilai_total + '</small></div>';
  document.body.appendChild(el);
  setTimeout(function () { el.remove(); }, 4200);
}

/* ============================ HASIL SAYA ============================ */

function barisHasil(x, i) {
  var maks = (x.pgTotal || 0) + (x.esaiTotal || 0) || 100;
  var persen = Math.min(100, Math.round(x.total / maks * 100));
  return '<article class="hasil naik" style="--i:' + i + '"><div class="hasil-atas"><div><h3>' + h(x.mapel) + '</h3><p>' + h(x.judul) + '</p></div>' +
    '<div class="angka">' + x.total + '<small>/' + maks + '</small></div></div>' +
    '<div class="batang"><i style="width:' + persen + '%"></i></div>' +
    '<p class="rinci">Pilihan ganda ' + x.pgBenar + '/' + x.pgTotal + ' · Esai ' + x.nilaiEsai + '/' + x.esaiTotal +
    (x.terbaik > x.total ? ' · Terbaik ' + x.terbaik : '') + (x.selesai ? ' · ✅ Selesai' : ' · ⏳ Belum selesai') + '</p></article>';
}

function hasilLokal() {
  var n = nilaiLokal();
  return Object.keys(n).map(function (k) {
    var x = n[k];
    return { materi: x.materi, mapel: x.mapel, judul: x.judul, pgBenar: x.pg_benar, pgDijawab: x.pg_dijawab, pgTotal: x.pg_total, nilaiEsai: x.nilai_esai,
      esaiTotal: x.esai_total, esaiDinilai: x.esai_dinilai, total: x.nilai_total, terbaik: x.terbaik || x.nilai_total, selesai: x.selesai };
  });
}

function daftarHasil(dariServer) {
  var peta = {};
  (dariServer || []).forEach(function (x) { peta[x.materi + '|' + x.mapel] = x; });
  hasilLokal().forEach(function (x) {                // perangkat ini bisa lebih baru dari server
    var k = x.materi + '|' + x.mapel;
    if (peta[k]) x.terbaik = Math.max(x.terbaik, peta[k].terbaik);
    peta[k] = x;
  });
  var daftar = Object.keys(peta).map(function (k) { return peta[k]; }).filter(function (x) { return x.pgDijawab > 0 || x.esaiDinilai > 0 || x.terbaik > 0; });
  if (!daftar.length) return kosong('Belum ada nilai', 'Kerjakan satu latihan, nilaimu muncul di sini.');
  return '<div class="grid-hasil">' + daftar.map(barisHasil).join('') + '</div>';
}

function halHasil() {
  setTimeout(async function () {
    try {
      var r = await api('myResults', {}, tokenAktif());
      var el = q('#daftar-hasil');
      if (el && S) el.innerHTML = daftarHasil(r.hasil);
    } catch (e) { if (e.code === 'SESI') tanganiGalat(e); }
  }, 0);
  return '<h1 class="judul-halaman"><span>🏆</span> Hasil Saya</h1><div id="daftar-hasil">' + daftarHasil([]) + '</div>';
}

/* ================================ RUTE ============================== */

var adminDimuat = null;
function muatAdmin() {
  if (window.NLAdmin) return Promise.resolve(window.NLAdmin);
  if (adminDimuat) return adminDimuat;
  adminDimuat = new Promise(function (ok, gagal) {
    var s = document.createElement('script');
    s.src = 'admin.js';
    s.onload = function () { ok(window.NLAdmin); };
    s.onerror = function () { adminDimuat = null; s.remove(); gagal({ error: 'Halaman admin belum bisa dimuat. Periksa internet.' }); };
    document.body.appendChild(s);
  });
  return adminDimuat;
}

function rute() {
  var p = (location.hash || '#/').replace(/^#\/?/, '').split('/');
  return { nama: p[0] || '', arg: p[1] || '' };
}

function gambarHalaman(gulirAtas) {
  var r = rute();
  var aktif = r.nama === 'm' ? r.arg : '';
  if (r.nama === 'lihat') { var mm = materiById(r.arg); aktif = mm ? mm.menu : ''; }
  var nama = r.nama === 'hasil' || r.nama === 'rekap' || r.nama === 'm' ? r.nama : '';
  if (r.nama === 'lihat') nama = 'm';
  gambarKerangka(nama, aktif);
  var isi = q('#isi');
  if (nama === 'rekap') {
    isi.innerHTML = '<div class="memuat"><span class="putar"></span> Memuat rekap…</div>';
    muatAdmin().then(function (A) { if (rute().nama === 'rekap') A.rekap(isi, tokenAktif(), false); }).catch(tanganiGalat);
  } else if (nama === 'm') {
    isi.innerHTML = halMenu(aktif);
    siapkanLatihan(materiMenu(aktif));
  } else if (nama === 'hasil') {
    isi.innerHTML = halHasil();
  } else {
    isi.innerHTML = halBeranda();
  }
  if (gulirAtas !== false) window.scrollTo(0, 0);
  else qa('.naik', isi).forEach(function (el) { el.classList.remove('naik'); });
}

function arahkan() {
  tutupModal();
  tutupLaci();
  var r = rute();
  if (r.nama === 'admin') {
    tutupPenampil();
    muatAdmin().then(function (A) { if (rute().nama === 'admin') A.buka($app, rute().arg); }).catch(function (e) {
      tanganiGalat(e); location.hash = '#/';
    });
    return;
  }
  if (!CFG.API_URL) return tampilBelumTersambung();
  if (!S) { tutupPenampil(); return tampilMasuk(); }
  if (r.nama === 'lihat') {
    var m = materiById(r.arg);
    if (!m) { toast('Materi tidak ditemukan.', 'galat'); location.replace('#/'); return; }
    if (!q('#kerangka')) gambarHalaman();
    bukaPenampil(m);
    return;
  }
  var undangan = ambilKodeTautan();
  if (undangan) {
    history.replaceState(null, '', location.pathname + '#/');
    gambarHalaman();
    dialogKode('Kode undangan', undangan);
    return;
  }
  var tadi = !!penampil;
  tutupPenampil();
  gambarHalaman(!tadi);     // kembali dari latihan: posisi gulir dipertahankan
  segarkanKatalog();
}

window.addEventListener('hashchange', function (e) {
  dariDalam = !!e.oldURL && e.oldURL.indexOf('#/lihat/') < 0;
  arahkan();
});

/* ============================== KETUKAN ============================= */

function dialogKode(judul, isiAwal) {
  var el = modal('<h2>🔑 ' + h(judul || 'Pakai kode akses') + '</h2><p>Masukkan kode dari guru atau orang tua.</p>' +
    '<form id="form-kode"><label for="f-kode2">Kode akses</label><input id="f-kode2" maxlength="20" placeholder="NL-XXXX-XXXX" autocapitalize="characters" autocomplete="off" spellcheck="false" autofocus required value="' + h(isiAwal || '') + '">' +
    '<p class="galat-isian" role="alert" hidden></p><button class="tbl besar" type="submit">Buka</button></form>', { judul: 'Kode akses' });
  q('#form-kode', el).addEventListener('submit', async function (e) {
    e.preventDefault();
    var kode = q('#f-kode2', el).value.trim(), g = q('.galat-isian', el), t = q('button[type=submit]', el);
    if (!kode) return;
    g.hidden = true;
    sibuk(t, true, 'Memeriksa…');
    try {
      await kirimAntrean();
      var r = await api('join', { nama: S.peserta.nama, kelas: S.peserta.kelas, kode: kode, setuju: true, idPeserta: S.peserta.id });
      S = { token: r.token, peserta: r.peserta, katalog: r.katalog, config: r.config };
      pakaiConfig(r.config);
      simpanSesi();
      tutupModal();
      toast('Kode diterima. Menu baru sudah terbuka! 🎉', 'sukses');
      gambarHalaman();
    } catch (err) {
      sibuk(t, false);
      g.textContent = err.error; g.hidden = false;
    }
  });
}

document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-act]');
  if (!t) {
    if (e.target.closest('#samping a')) tutupLaci();
    return;
  }
  var a = t.dataset.act, id = t.dataset.id;
  if (a === 'laci') { q('#kerangka').classList.add('laci-buka'); var f = q('#samping a'); if (f) f.focus(); }
  else if (a === 'tutup-laci') tutupLaci();
  else if (a === 'lompat') { e.preventDefault(); q('#isi').focus(); }
  else if (a === 'sub') {
    bukaSub[id] = t.getAttribute('aria-expanded') !== 'true';
    simpan.tulis('nl.buka', bukaSub);
    var r = rute();
    q('#samping').innerHTML = isiSamping(r.nama, r.nama === 'm' ? r.arg : '');
    var lagi = q('#samping [data-act=sub][data-id="' + id + '"]');
    if (lagi) lagi.focus();
  } else if (a === 'ubin') {
    var m = menuById(id);
    if (!m) return;
    if (anakMenu(id).length) bukaPanelBesar(m); else location.hash = '#/m/' + id;
  } else if (a === 'kunci') { tutupLaci(); dialogKode((menuById(id) || {}).judul); }
  else if (a === 'kode') { tutupLaci(); dialogKode(); }
  else if (a === 'keluar') {
    tutupLaci();
    var el = modal('<h2>👋 Ganti nama?</h2><p>Nilai yang sudah tersimpan tidak hilang. Masuk lagi dengan nama yang sama di perangkat ini untuk melanjutkan.</p>' +
      '<div class="baris-tombol"><button class="tbl garis-saja" data-tutup>Batal</button><button class="tbl" id="ya-keluar">Ya, ganti</button></div>', { judul: 'Ganti nama' });
    q('#ya-keluar', el).addEventListener('click', async function () {
      sibuk(this, true);
      await kirimAntrean();
      keluar();
    });
  } else if (a === 'buka') {
    var mat = materiById(id);
    if (mat && mat.tampilan === 'tab') {
      e.preventDefault();
      window.open(location.pathname + '#/lihat/' + id, '_blank', 'noopener');
    } else if (mat && location.hash === '#/lihat/' + id) { e.preventDefault(); arahkan(); }
  } else if (a === 'unduh') { var md = materiById(id); if (md) unduhBerkas(md, t); }
  else if (a === 'unduh-tautan') catatAktivitas(id, 'unduh');
});

/* ================================ MULAI ============================= */

window.NL = {
  api: api, h: h, q: q, qa: qa, toast: toast, modal: modal, tutupModal: tutupModal, sibuk: sibuk, ikon: ikon, simpan: simpan,
  kosong: kosong, ukuranTeks: ukuranTeks, SANDBOX: SANDBOX, bungkusLatihan: bungkusLatihan, pakaiConfig: pakaiConfig,
  tanganiGalat: tanganiGalat, hapusCacheMateri: hapusCacheMateri, versi: VERSI, apiUrl: CFG.API_URL,
  sesudahAdmin: function () { terakhirSegar = 0; }
};

pakaiConfig(CONF);
arahkan();
if (S) { segarkanKatalog(true); kirimAntrean(); }

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
}
})();
