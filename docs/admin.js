/* Nafi's Learning — panel admin & rekap nilai. Dimuat hanya saat dibutuhkan. */
(function () {
'use strict';
var N = window.NL;
var h = N.h, q = N.q, qa = N.qa, api = N.api, toast = N.toast, sibuk = N.sibuk;

var D = null;           // data admin dari server
var wadah = null;
var TAB = [['menu', '🗂️ Menu'], ['materi', '📚 Materi'], ['kode', '🎫 Kode Akses'], ['rekap', '📊 Rekap Nilai'], ['atur', '⚙️ Pengaturan']];
var IKON_MENU = ['📚', '📝', '⭐', '📁', '🔢', '🔤', '🌏', '🕌', '🔬', '🎨', '⚽', '🎵', '💻', '📖', '🏫', '🧩', '🎯', '🌱'];

function token() { try { return sessionStorage.getItem('nl.admin') || ''; } catch (e) { return D && D._token || ''; } }
var tokenMemori = '';
function simpanToken(t) { tokenMemori = t; try { if (t) sessionStorage.setItem('nl.admin', t); else sessionStorage.removeItem('nl.admin'); } catch (e) {} }
function tkn() { return tokenMemori || token(); }

function galat(e) {
  if (e && e.code === 'SESI') { simpanToken(''); D = null; tampilLogin(e.error); return; }
  toast((e && e.error) || 'Ada yang tidak beres. Coba lagi.', 'galat');
  if (!e || !e.code) console.error(e);
}

/* =============================== MASUK ============================== */

function tampilLogin(pesan) {
  N.tutupModal();
  wadah.innerHTML = '<main class="masuk"><form class="kartu-masuk naik" id="form-admin">' +
    '<img class="logo" src="assets/logo-480.webp" alt="" width="150" height="150"><h1>Panel Admin</h1>' +
    (pesan ? '<p class="kotak-info" role="alert">' + h(pesan) + '</p>' : '') +
    '<label for="f-sandi">Sandi admin</label><input type="password" id="f-sandi" autocomplete="current-password" required autofocus>' +
    '<p class="galat-isian" role="alert" hidden></p><p></p><button class="tbl besar" type="submit">Masuk</button>' +
    '<p class="kaki-masuk"><a href="#/">← Kembali ke aplikasi</a></p></form></main>';
  var f = q('#form-admin');
  q('#f-sandi').focus();
  f.addEventListener('submit', async function (e) {
    e.preventDefault();
    var g = q('.galat-isian', f), t = q('button', f), sandi = q('#f-sandi').value.trim();
    if (!sandi) return;
    g.hidden = true;
    sibuk(t, true, 'Memeriksa…');
    try {
      var r = await api('adminLogin', { sandi: sandi });
      simpanToken(r.token);
      await muat();
      gambar(tabAktif);
    } catch (err) {
      sibuk(t, false);
      g.textContent = err.error; g.hidden = false;
    }
  });
}

var tabAktif = 'menu';

async function muat() { D = await api('adminData', {}, tkn()); }

async function buka(el, tab) {
  wadah = el;
  tabAktif = TAB.some(function (t) { return t[0] === tab; }) ? tab : 'menu';
  if (!N.apiUrl) { wadah.innerHTML = N.kosong('Server belum disambungkan', 'Isi API_URL di docs/config.js dulu.'); return; }
  if (!tkn()) return tampilLogin();
  if (!D) {
    wadah.innerHTML = '<div class="memuat" style="padding-top:20vh"><span class="putar"></span> Memuat panel admin…</div>';
    try { await muat(); } catch (e) {
      if (e.code === 'SESI') return galat(e);
      wadah.innerHTML = N.kosong('Panel belum bisa dimuat', e.error || '') + '<p class="tengah"><button class="tbl" onclick="location.reload()">Coba lagi</button></p>';
      return;
    }
  }
  gambar(tabAktif);
}

function gambar(tab) {
  tabAktif = tab;
  wadah.innerHTML = '<div class="adm"><header class="adm-atas"><div class="adm-baris">' +
    '<span class="merek"><img src="assets/maskot.webp" width="40" height="40" alt=""><span>' + h(D.pengaturan.nama_aplikasi) + '<small>PANEL ADMIN</small></span></span>' +
    '<a class="tbl-bilah" href="#/">Lihat aplikasi</a><button class="tbl-bilah" id="adm-keluar">Keluar</button></div>' +
    '<nav class="adm-tab" aria-label="Bagian admin">' + TAB.map(function (t) {
      return '<a href="#/admin/' + t[0] + '"' + (t[0] === tab ? ' aria-current="page"' : '') + '>' + t[1] + '</a>';
    }).join('') + '</nav></header><main class="adm-isi" id="adm-isi"></main></div>';
  q('#adm-keluar').onclick = function () { simpanToken(''); D = null; location.hash = '#/'; };
  var isi = q('#adm-isi');
  if (tab === 'menu') halMenu(isi);
  else if (tab === 'materi') halMateri(isi);
  else if (tab === 'kode') halKode(isi);
  else if (tab === 'rekap') rekap(isi, tkn(), true);
  else halAtur(isi);
}

/** Jalankan perubahan, muat ulang data, gambar ulang. */
async function ubah(aksi, data, tombol, pesan) {
  sibuk(tombol, true, 'Menyimpan…');
  try {
    var r = await api(aksi, data, tkn());
    await muat();
    N.sesudahAdmin();
    N.tutupModal();
    var y = window.scrollY;
    gambar(tabAktif);
    window.scrollTo(0, y);
    if (pesan) toast(pesan, 'sukses');
    return r;
  } catch (e) {
    sibuk(tombol, false);
    galat(e);
    return null;
  }
}

function konfirmasi(judul, teks, label, jalan) {
  var el = N.modal('<h2>' + h(judul) + '</h2><p>' + h(teks) + '</p><div class="baris-tombol"><button class="tbl garis-saja" data-tutup>Batal</button><button class="tbl bahaya" id="ya">' + h(label) + '</button></div>', { judul: judul });
  q('#ya', el).onclick = function () { jalan(this); };
}

/* ============================== POHON MENU ========================== */

function urut(a, b) { return (a.urutan - b.urutan) || a.judul.localeCompare(b.judul); }
function anak(id) { return D.menu.filter(function (m) { return m.induk_id === id; }).sort(urut); }
function datar() {
  var out = [];
  (function turun(id, d) {
    if (d > 3) return;
    anak(id).forEach(function (m, i, arr) { out.push({ m: m, d: d, awal: i === 0, akhir: i === arr.length - 1 }); turun(m.id, d + 1); });
  })('', 1);
  return out;
}
function namaMenu(id) {
  var out = [], n = 0, m = D.menu.filter(function (x) { return x.id === id; })[0];
  while (m && n++ < 6) { out.unshift(m.judul); var induk = m.induk_id; m = D.menu.filter(function (x) { return x.id === induk; })[0]; }
  return out.join(' › ') || '(menu terhapus)';
}
function pilihanMenu(terpilih) {
  return datar().map(function (x) {
    return '<option value="' + h(x.m.id) + '"' + (x.m.id === terpilih ? ' selected' : '') + '>' + '   '.repeat(x.d - 1) + h(x.m.ikon + ' ' + x.m.judul) + '</option>';
  }).join('');
}

function halMenu(isi) {
  var baris = datar();
  isi.innerHTML = '<div class="adm-judul"><h1>Menu sebelah kiri</h1><button class="tbl" data-b="baru">+ Tambah menu</button></div>' +
    '<p class="kecil-abu">Menu yang punya submenu otomatis menjadi induk. Paling dalam 3 tingkat. "Perlu kode" mengunci menu beserta semua isinya.</p>' +
    (baris.length ? baris.map(function (x) {
      var m = x.m, nSub = anak(m.id).length, nMat = D.materi.filter(function (t) { return t.menu_id === m.id; }).length;
      return '<div class="baris-data d' + x.d + '" data-id="' + h(m.id) + '"><span class="emo">' + h(m.ikon) + '</span><div class="utama"><b>' + h(m.judul) + '</b>' +
        '<span class="ket">' + [nSub ? 'Induk otomatis · ' + nSub + ' submenu' : '', nMat + ' materi'].filter(Boolean).join(' · ') + '</span> ' +
        (m.perlu_kode === 'ya' ? '<span class="lencana jalan">🔒 Perlu kode</span> ' : '') + (m.aktif !== 'ya' ? '<span class="lencana mati">Tersembunyi</span>' : '') + '</div>' +
        '<div class="aksi"><button data-b="naik" aria-label="Naikkan ' + h(m.judul) + '"' + (x.awal ? ' disabled' : '') + '>↑</button>' +
        '<button data-b="turun" aria-label="Turunkan ' + h(m.judul) + '"' + (x.akhir ? ' disabled' : '') + '>↓</button>' +
        '<button data-b="ubah">✏️ Ubah</button>' + (x.d < 3 ? '<button data-b="sub">+ Submenu</button>' : '') +
        '<button data-b="hapus" class="hapus" aria-label="Hapus ' + h(m.judul) + '">🗑</button></div></div>';
    }).join('') : N.kosong('Belum ada menu', 'Tambahkan menu pertama.'));
  isi.onclick = function (e) {
    var t = e.target.closest('[data-b]');
    if (!t) return;
    var baris = t.closest('[data-id]'), m = baris && D.menu.filter(function (x) { return x.id === baris.dataset.id; })[0];
    var b = t.dataset.b;
    if (b === 'baru') formMenu(null, '');
    else if (b === 'sub') formMenu(null, m.id);
    else if (b === 'ubah') formMenu(m);
    else if (b === 'naik' || b === 'turun') ubah('menuMove', { id: m.id, arah: b }, t);
    else if (b === 'hapus') konfirmasi('Hapus menu?', 'Menu "' + m.judul + '" akan dihapus. Menu yang masih berisi materi atau submenu tidak bisa dihapus.', 'Hapus', function (tb) { ubah('menuDelete', { id: m.id }, tb, 'Menu dihapus.'); });
  };
}

function formMenu(m, indukAwal) {
  var induk = m ? m.induk_id : (indukAwal || '');
  var terlarang = {};
  if (m) (function tandai(id) { terlarang[id] = true; anak(id).forEach(function (a) { tandai(a.id); }); })(m.id);
  var ikonKini = m ? m.ikon : '📁';
  var daftarIkon = IKON_MENU.indexOf(ikonKini) < 0 ? [ikonKini].concat(IKON_MENU) : IKON_MENU;
  var el = N.modal('<h2>' + (m ? 'Ubah menu' : 'Tambah menu') + '</h2><form id="fm">' +
    '<label for="m-judul">Nama menu</label><input id="m-judul" maxlength="50" required autofocus value="' + h(m ? m.judul : '') + '">' +
    '<label for="m-induk">Letak (induk)</label><select id="m-induk"><option value="">— Menu utama —</option>' +
    datar().filter(function (x) { return !terlarang[x.m.id] && x.d < 3; }).map(function (x) {
      return '<option value="' + h(x.m.id) + '"' + (x.m.id === induk ? ' selected' : '') + '>' + h(namaMenu(x.m.id)) + '</option>';
    }).join('') + '</select>' +
    '<label id="l-ikon">Ikon</label><div class="ikon-pilih" role="group" aria-labelledby="l-ikon">' + daftarIkon.map(function (i) {
      return '<button type="button" aria-pressed="' + (i === ikonKini) + '" data-ikon="' + h(i) + '">' + h(i) + '</button>';
    }).join('') + '</div>' +
    '<label for="m-akses">Akses</label><select id="m-akses"><option value="0">Terbuka untuk semua</option><option value="1"' + (m && m.perlu_kode === 'ya' ? ' selected' : '') + '>Perlu kode akses</option></select>' +
    '<label class="centang"><input type="checkbox" id="m-aktif"' + (!m || m.aktif === 'ya' ? ' checked' : '') + '> <span>Tampilkan di aplikasi</span></label>' +
    '<div class="baris-tombol"><button type="button" class="tbl garis-saja" data-tutup>Batal</button><button class="tbl" type="submit">Simpan</button></div></form>', { judul: 'Menu', tetap: true });
  el.addEventListener('click', function (e) {
    var t = e.target.closest('[data-ikon]');
    if (!t) return;
    ikonKini = t.dataset.ikon;
    qa('[data-ikon]', el).forEach(function (b) { b.setAttribute('aria-pressed', b === t); });
  });
  q('#fm', el).onsubmit = function (e) {
    e.preventDefault();
    var judul = q('#m-judul', el).value.trim();
    if (!judul) return toast('Isi nama menu dulu.', 'galat');
    ubah('menuSave', { id: m ? m.id : '', judul: judul, induk: q('#m-induk', el).value, ikon: ikonKini, perluKode: q('#m-akses', el).value === '1', aktif: q('#m-aktif', el).checked }, q('button[type=submit]', el), 'Menu disimpan.');
  };
}

/* ================================ MATERI ============================ */

var saringMenu = '';
var JENIS = { html: '🎯 Latihan HTML', dokumen: '📄 Dokumen', gambar: '🖼️ Gambar', video: '🎬 Video', tautan: '🔗 Tautan' };

function halMateri(isi) {
  var menus = datar().filter(function (x) { return !saringMenu || x.m.id === saringMenu; });
  var blok = menus.map(function (x) {
    var daftar = D.materi.filter(function (t) { return t.menu_id === x.m.id; }).sort(urut);
    if (!daftar.length) return '';
    return '<h2>' + h(x.m.ikon) + ' ' + h(namaMenu(x.m.id)) + '</h2>' + daftar.map(function (t, i) {
      return '<div class="baris-data" data-id="' + h(t.id) + '"><div class="utama"><b>' + h(t.judul) + '</b><span class="ket">' +
        [JENIS[t.jenis] || t.jenis, N.ukuranTeks(t.ukuran), t.url].filter(Boolean).map(h).join(' · ') + '</span> ' +
        (t.aktif !== 'ya' ? '<span class="lencana mati">Tersembunyi</span>' : '') +
        (t.file_id && t.jenis !== 'html' && t.publik !== 'ya' ? '<span class="lencana jalan">Tidak bisa dibagikan publik</span>' : '') + '</div>' +
        '<div class="aksi"><button data-b="naik" aria-label="Naikkan"' + (i === 0 ? ' disabled' : '') + '>↑</button><button data-b="turun" aria-label="Turunkan"' + (i === daftar.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button data-b="ubah">✏️ Ubah</button><button data-b="hapus" class="hapus" aria-label="Hapus ' + h(t.judul) + '">🗑</button></div></div>';
    }).join('');
  }).join('');
  isi.innerHTML = '<div class="adm-judul"><h1>Materi</h1><button class="tbl" data-b="baru">+ Tambah materi</button></div>' +
    '<div class="saring"><div><label for="s-menu">Tampilkan menu</label><select id="s-menu"><option value="">Semua menu</option>' + pilihanMenu(saringMenu) + '</select></div></div>' +
    (blok || N.kosong('Belum ada materi', 'Ketuk "Tambah materi" untuk mengunggah file latihan, dokumen, atau tautan.'));
  q('#s-menu', isi).onchange = function () { saringMenu = this.value; halMateri(isi); };
  isi.onclick = function (e) {
    var t = e.target.closest('[data-b]');
    if (!t) return;
    var baris = t.closest('[data-id]'), m = baris && D.materi.filter(function (x) { return x.id === baris.dataset.id; })[0];
    var b = t.dataset.b;
    if (b === 'baru') formMateri(null);
    else if (b === 'ubah') formMateri(m);
    else if (b === 'naik' || b === 'turun') ubah('materialMove', { id: m.id, arah: b }, t);
    else if (b === 'hapus') konfirmasi('Hapus materi?', '"' + m.judul + '" akan hilang dari aplikasi. Berkasnya dipindah ke Sampah Google Drive (bisa dipulihkan 30 hari).', 'Hapus', function (tb) { ubah('materialDelete', { id: m.id }, tb, 'Materi dihapus.'); });
  };
}

function bacaBase64(file) {
  return new Promise(function (ok, gagal) {
    var r = new FileReader();
    r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
    r.onerror = function () { gagal({ error: 'Berkas tidak bisa dibaca: ' + file.name }); };
    r.readAsDataURL(file);
  });
}

var BULAN = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
function tanggalJudul(t) {
  var m = new RegExp('(\\d{1,2})\\s+(' + BULAN.join('|') + ')\\s+(\\d{4})', 'i').exec(t);
  return m ? Date.UTC(+m[3], BULAN.indexOf(m[2].toLowerCase()), +m[1]) : 0;
}

function judulDari(nama) { return nama.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 90); }

/** Pemeriksaan file latihan sebelum diunggah. */
async function periksaLatihan(file) {
  var teks = await file.text();
  var cek = [];
  if (file.size > 10 * 1048576) cek.push(['gagal', 'Lebih dari 10 MB']);
  if (!/<(!doctype|html|body|script|div)/i.test(teks)) cek.push(['gagal', 'Bukan halaman HTML']);
  if (/<(script|link|img|iframe)[^>]+(src|href)\s*=\s*["'](https?:)?\/\//i.test(teks)) cek.push(['hati', 'Memuat berkas dari internet: perlu koneksi']);
  if (/<(script|link|img)[^>]+(src|href)\s*=\s*["'](?!https?:|data:|#|\/\/|mailto:)[^"']+\.(js|css|png|jpe?g|gif|svg|webp)["']/i.test(teks)) cek.push(['hati', 'Merujuk berkas lain yang tidak ikut terunggah']);
  if (/function finalScore\b/.test(teks) && /\bDATA\b/.test(teks)) cek.push(['ok', 'Format nilai bawaan: nilai per mapel terekap lengkap']);
  else if (/<(input|select|textarea)\b/i.test(teks) || /contenteditable/i.test(teks)) cek.push(['ok', 'Format umum: isian disimpan & dikirim ke lembar Jawaban; nilai dibaca otomatis bila skor tampil di layar']);
  else cek.push(['hati', 'Soal dibuat oleh skrip: isian disimpan saat dikerjakan; nilai terekap bila skor tampil di layar (mis. "Skor: 8/10")']);
  var m = /<title>([^<]{3,120})<\/title>/i.exec(teks);
  var judul = m ? new DOMParser().parseFromString(m[1], 'text/html').documentElement.textContent.trim().slice(0, 90) : judulDari(file.name);
  return { cek: cek, judul: judul, teks: teks, gagal: cek.some(function (c) { return c[0] === 'gagal'; }) };
}

function pratinjau(teks, judul) {
  var lapis = document.createElement('div');
  lapis.className = 'penampil besar';
  lapis.style.zIndex = 60;
  lapis.innerHTML = '<div class="bilah"><button class="tbl-bilah" data-v="kembali">✕ <span>Tutup</span></button><h2>Pratinjau: ' + h(judul) + '</h2></div><div class="badan"></div>';
  var f = document.createElement('iframe');
  f.title = judul;
  f.setAttribute('sandbox', N.SANDBOX);
  f.srcdoc = N.bungkusLatihan(teks, {});
  q('.badan', lapis).appendChild(f);
  q('button', lapis).onclick = function () { lapis.remove(); };
  document.body.appendChild(lapis);
}

function formMateri(m) {
  if (!D.menu.length) return toast('Buat menu dulu di tab Menu.', 'galat');
  var sumber = m ? '' : 'latihan';
  var berkas = [];   // {file, judul, cek, teks, gagal}
  var el = N.modal('<h2>' + (m ? 'Ubah materi' : 'Tambah materi') + '</h2><form id="fx" novalidate>' +
    (m ? '<label class="centang"><input type="checkbox" id="x-ganti"> <span>Ganti isi (berkas atau tautan)</span></label>' : '') +
    '<div id="x-isi"' + (m ? ' hidden' : '') + '><div class="tab-isi" role="group" aria-label="Jenis isi">' +
    '<button type="button" data-s="latihan">🎯<br>File latihan HTML</button><button type="button" data-s="berkas">📄<br>Unggah dokumen</button><button type="button" data-s="tautan">🔗<br>Tempel tautan</button></div>' +
    '<div id="x-sumber"></div></div>' +
    '<div id="x-judul-wadah"><label for="x-judul">Judul</label><input id="x-judul" maxlength="90" value="' + h(m ? m.judul : '') + '"></div>' +
    '<label for="x-menu">Masuk ke menu</label><select id="x-menu">' + pilihanMenu(m ? m.menu_id : saringMenu) + '</select>' +
    '<label for="x-desk">Keterangan <span class="ops">(boleh kosong)</span></label><input id="x-desk" maxlength="200" value="' + h(m ? m.deskripsi : '') + '">' +
    '<label for="x-tampil">Cara membuka</label><select id="x-tampil">' + [['penuh', 'Layar penuh'], ['samping', 'Di bawah bilah menu (menu tetap bisa dibuka)'], ['tab', 'Tab baru']].map(function (o) {
      return '<option value="' + o[0] + '"' + (m && m.tampilan === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('') + '</select>' +
    '<label class="centang"><input type="checkbox" id="x-unduh"' + (!m || m.boleh_unduh === 'ya' ? ' checked' : '') + '> <span>Boleh diunduh <span class="ops">(untuk dokumen)</span></span></label>' +
    '<label class="centang"><input type="checkbox" id="x-aktif"' + (!m || m.aktif === 'ya' ? ' checked' : '') + '> <span>Tampilkan di aplikasi</span></label>' +
    '<p class="galat-isian" role="alert" hidden></p>' +
    '<div class="baris-tombol"><button type="button" class="tbl garis-saja" data-tutup>Batal</button><button class="tbl" type="submit">Simpan</button></div></form>', { judul: 'Materi', tetap: true, lebar: true });

  function gambarSumber() {
    qa('[data-s]', el).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.s === sumber); });
    var w = q('#x-sumber', el);
    if (sumber === 'tautan') {
      w.innerHTML = '<label for="x-url">Alamat tautan</label><input type="url" id="x-url" placeholder="https://…" value="' + h(m ? m.url : '') + '"><p class="kecil-abu">Google Drive/Docs dan YouTube tampil di dalam aplikasi. Untuk Drive, atur berbagi "Siapa saja yang memiliki link".</p>';
    } else if (sumber) {
      var lat = sumber === 'latihan';
      w.innerHTML = '<label class="jatuhkan" id="x-jatuh"><input type="file" id="x-berkas"' + (m ? '' : ' multiple') + ' accept="' + (lat ? '.html,.htm' : '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.gif,.mp3,.mp4') + '">' +
        '📤 Ketuk untuk memilih berkas, atau seret ke sini<br><span class="ops">' + (lat ? 'File .html, maksimal 10 MB' : 'PDF, Word, Excel, PowerPoint, gambar, audio/video. Maksimal 10 MB') + (m ? '' : ' · bisa pilih beberapa sekaligus') + '</span></label>' +
        '<ul class="daftar-berkas" id="x-daftar"></ul>';
      var input = q('#x-berkas', w), zona = q('#x-jatuh', w);
      input.onchange = function () { terima(input.files); };
      zona.ondragover = function (e) { e.preventDefault(); zona.classList.add('di-atas'); };
      zona.ondragleave = function () { zona.classList.remove('di-atas'); };
      zona.ondrop = function (e) { e.preventDefault(); zona.classList.remove('di-atas'); terima(e.dataTransfer.files); };
    } else w.innerHTML = '';
    gambarDaftar();
  }

  async function terima(files) {
    var list = Array.prototype.slice.call(files, 0, m ? 1 : 10);
    var hasil = [];
    for (var i = 0; i < list.length; i++) {
      var f = list[i], item = { file: f, judul: judulDari(f.name), cek: [], gagal: false };
      if (sumber === 'latihan') {
        if (!/\.html?$/i.test(f.name)) { item.cek = [['gagal', 'Bukan file .html']]; item.gagal = true; }
        else Object.assign(item, await periksaLatihan(f));
      } else if (/\.html?$/i.test(f.name)) { item.cek = [['gagal', 'File HTML: pakai tab "File latihan HTML"']]; item.gagal = true; }
      else if (f.size > 10 * 1048576) { item.cek = [['gagal', 'Lebih dari 10 MB: unggah ke Drive lalu tempel tautannya']]; item.gagal = true; }
      hasil.push(item);
    }
    // Beberapa berkas diurutkan menurut tanggal di judul (Senin → Kamis), lalu abjad.
    berkas = hasil.sort(function (a, b) { return tanggalJudul(a.judul) - tanggalJudul(b.judul) || a.judul.localeCompare(b.judul, 'id', { numeric: true }); });
    gambarDaftar();
  }

  function gambarDaftar() {
    var banyak = berkas.length > 1;
    var jw = q('#x-judul-wadah', el);
    jw.hidden = banyak;
    var ul = q('#x-daftar', el);
    if (!ul) return;
    ul.innerHTML = berkas.map(function (b, i) {
      return '<li><span class="nm">' + h(b.file.name) + ' <span class="ops">' + N.ukuranTeks(b.file.size) + '</span></span>' +
        (b.teks && !b.gagal ? '<button type="button" class="tbl garis-saja kecil" data-pratinjau="' + i + '">Pratinjau</button>' : '') +
        '<span style="flex-basis:100%">' + b.cek.map(function (c) { return '<span class="cek-' + c[0] + '">' + (c[0] === 'ok' ? '✔' : c[0] === 'hati' ? '⚠' : '✖') + ' ' + h(c[1]) + '</span>'; }).join(' &nbsp; ') + '</span>' +
        (banyak ? '<input aria-label="Judul untuk ' + h(b.file.name) + '" maxlength="90" data-judul="' + i + '" value="' + h(b.judul) + '">' : '') + '</li>';
    }).join('');
    var j = q('#x-judul', el);
    if (!m && berkas.length === 1 && (!j.value || j.dataset.otomatis === j.value)) { j.value = berkas[0].judul; j.dataset.otomatis = j.value; }
  }

  el.addEventListener('click', function (e) {
    var t = e.target.closest('[data-s]');
    if (t) { sumber = t.dataset.s; berkas = []; gambarSumber(); return; }
    var p = e.target.closest('[data-pratinjau]');
    if (p) pratinjau(berkas[p.dataset.pratinjau].teks, berkas[p.dataset.pratinjau].judul);
  });
  el.addEventListener('input', function (e) {
    if (e.target.dataset.judul !== undefined) berkas[e.target.dataset.judul].judul = e.target.value;
  });
  if (m) {
    q('#x-ganti', el).onchange = function () {
      q('#x-isi', el).hidden = !this.checked;
      sumber = this.checked ? (m.jenis === 'html' ? 'latihan' : m.file_id ? 'berkas' : 'tautan') : '';
      berkas = [];
      gambarSumber();
    };
  }
  gambarSumber();

  q('#fx', el).onsubmit = async function (e) {
    e.preventDefault();
    var g = q('.galat-isian', el), tombol = q('button[type=submit]', el);
    function salah(t) { g.textContent = t; g.hidden = false; }
    g.hidden = true;
    var dasar = {
      id: m ? m.id : '', menu: q('#x-menu', el).value, deskripsi: q('#x-desk', el).value, tampilan: q('#x-tampil', el).value,
      unduh: q('#x-unduh', el).checked, aktif: q('#x-aktif', el).checked, sumber: sumber
    };
    var judul = q('#x-judul', el).value.trim();
    var daftar = [];
    if (sumber === 'tautan') {
      var url = q('#x-url', el).value.trim();
      if (!/^https?:\/\/\S+\.\S+/i.test(url)) return salah('Tempel alamat lengkap yang diawali https://');
      daftar.push({ judul: judul, url: url });
    } else if (sumber) {
      var sah = berkas.filter(function (b) { return !b.gagal; });
      if (!sah.length) return salah('Pilih berkas yang sesuai dulu.');
      daftar = sah.map(function (b) { return { judul: sah.length === 1 && berkas.length === 1 ? judul : b.judul.trim(), file: b.file }; });
    } else daftar.push({ judul: judul });
    if (daftar.some(function (x) { return !x.judul; })) return salah('Judul belum diisi.');

    sibuk(tombol, true, 'Mengunggah…');
    var berhasil = 0, privat = 0;
    try {
      for (var i = 0; i < daftar.length; i++) {
        var x = daftar[i], data = Object.assign({}, dasar, { judul: x.judul });
        if (daftar.length > 1) tombol.innerHTML = '<span class="putar"></span> Mengunggah ' + (i + 1) + ' dari ' + daftar.length + '…';
        if (x.url) data.url = x.url;
        if (x.file) data.berkas = { nama: x.file.name, base64: await bacaBase64(x.file) };
        var r = await api('materialSave', data, tkn());
        berhasil++;
        if (data.sumber === 'berkas' && !r.publik) privat++;
      }
    } catch (err) {
      sibuk(tombol, false);
      if (err.code === 'SESI') return galat(err);
      salah((berhasil ? berhasil + ' berkas sudah tersimpan. ' : '') + (err.code === 'JARINGAN' ? 'Sambungan terputus. Periksa daftar materi sebelum mengulang agar tidak ganda.' : err.error));
      berkas = berkas.filter(function (b) { return !b.gagal; }).slice(berhasil);
      gambarDaftar();
      try { await muat(); } catch (e2) {}
      return;
    }
    try { await muat(); } catch (err2) { return galat(err2); }
    N.sesudahAdmin();
    N.hapusCacheMateri();
    N.tutupModal();
    gambar('materi');
    toast(berhasil > 1 ? berhasil + ' materi tersimpan.' : 'Materi tersimpan.', 'sukses');
    if (privat) toast('Akun Google Anda tidak mengizinkan berbagi publik. Berkas tetap bisa diunduh lewat aplikasi.', 'galat');
  };
}

/* ================================= KODE ============================= */

function alamatAplikasi() { return location.origin + location.pathname; }

function salin(teks) {
  function cadangan() {
    var a = document.createElement('textarea');
    a.value = teks; document.body.appendChild(a); a.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    a.remove();
    toast(ok ? 'Tersalin.' : 'Salin manual: ' + teks, ok ? 'sukses' : '');
  }
  if (navigator.clipboard) navigator.clipboard.writeText(teks).then(function () { toast('Tersalin.', 'sukses'); }, cadangan);
  else cadangan();
}

function namaAkses(csv) {
  var d = String(csv || '').split(',').filter(Boolean);
  if (d.indexOf('*') >= 0) return 'Semua menu';
  return d.map(namaMenu).join(', ') || 'Hanya menu terbuka';
}
function labelKode(k) { var x = D.kode.filter(function (c) { return c.kode === k; })[0]; return x ? x.label : k; }

function halKode(isi) {
  var hariIni = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  isi.innerHTML = '<div class="adm-judul"><h1>Kode akses</h1><button class="tbl" data-b="baru">+ Buat kode</button></div>' +
    '<p class="kecil-abu">Bagikan satu kode untuk satu kelompok (mis. satu kelas). Bila kode bocor, nonaktifkan lalu buat yang baru.</p>' +
    (D.kode.length ? D.kode.map(function (k) {
      var lewat = k.berlaku_sampai && k.berlaku_sampai < hariIni;
      return '<div class="baris-data" data-id="' + h(k.kode) + '"><div class="utama"><b>' + h(k.label) + ' <span class="lencana">' + (k.peran === 'guru' ? 'Guru/Orang tua' : 'Peserta') + '</span> ' +
        (k.aktif !== 'ya' ? '<span class="lencana mati">Nonaktif</span>' : lewat ? '<span class="lencana mati">Kedaluwarsa</span>' : '<span class="lencana selesai">Aktif</span>') + '</b>' +
        '<span class="kode-besar">' + h(k.kode) + '</span><br><span class="ket">Membuka: ' + h(namaAkses(k.menu_diizinkan)) +
        (k.peran === 'guru' ? ' · Memantau: ' + h(k.pantau === '*' ? 'semua peserta' : String(k.pantau || '').split(',').filter(Boolean).map(labelKode).join(', ') || 'belum ada') : '') +
        (k.berlaku_sampai ? ' · Sampai ' + h(k.berlaku_sampai) : '') + '</span></div>' +
        '<div class="aksi"><button data-b="salin">Salin kode</button><button data-b="undang">Salin undangan</button><button data-b="toggle">' + (k.aktif === 'ya' ? 'Nonaktifkan' : 'Aktifkan') + '</button><button data-b="hapus" class="hapus" aria-label="Hapus kode ' + h(k.label) + '">🗑</button></div></div>';
    }).join('') : N.kosong('Belum ada kode', 'Buat kode untuk membuka menu terkunci.'));
  isi.onclick = function (e) {
    var t = e.target.closest('[data-b]');
    if (!t) return;
    var baris = t.closest('[data-id]'), k = baris && D.kode.filter(function (x) { return x.kode === baris.dataset.id; })[0];
    var b = t.dataset.b;
    if (b === 'baru') formKode();
    else if (b === 'salin') salin(k.kode);
    else if (b === 'undang') salin('Ayo belajar di ' + D.pengaturan.nama_aplikasi + '!\n' + alamatAplikasi() + '#kode=' + k.kode + '\nKode akses: ' + k.kode);
    else if (b === 'toggle') ubah('codeToggle', { kode: k.kode, aktif: k.aktif !== 'ya' }, t, 'Status kode diperbarui.');
    else if (b === 'hapus') konfirmasi('Hapus kode?', 'Peserta yang memakai kode "' + k.label + '" akan diminta masuk lagi.', 'Hapus', function (tb) { ubah('codeDelete', { kode: k.kode }, tb, 'Kode dihapus.'); });
  };
}

function formKode() {
  var peserta = D.kode.filter(function (k) { return k.peran !== 'guru'; });
  var el = N.modal('<h2>Buat kode akses</h2><form id="fk">' +
    '<label for="k-label">Nama kelompok</label><input id="k-label" maxlength="40" placeholder="Kelas 2A" required autofocus>' +
    '<label for="k-peran">Peran</label><select id="k-peran"><option value="peserta">Peserta (anak)</option><option value="guru">Guru / orang tua (bisa lihat rekap)</option></select>' +
    '<label id="l-menu">Menu terkunci yang dibuka</label><div class="daftar-centang" role="group" aria-labelledby="l-menu">' +
    '<label class="centang"><input type="checkbox" name="menu" value="*"> <span>Semua menu</span></label>' +
    datar().map(function (x) { return '<label class="centang" style="margin-left:' + (x.d - 1) * 18 + 'px"><input type="checkbox" name="menu" value="' + h(x.m.id) + '"> <span>' + h(x.m.ikon + ' ' + x.m.judul) + '</span></label>'; }).join('') + '</div>' +
    '<div id="k-pantau" hidden><label id="l-pantau">Nilai siapa yang boleh dilihat</label><div class="daftar-centang" role="group" aria-labelledby="l-pantau">' +
    peserta.map(function (k) { return '<label class="centang"><input type="checkbox" name="pantau" value="' + h(k.kode) + '"> <span>Peserta kode "' + h(k.label) + '"</span></label>'; }).join('') +
    '<label class="centang"><input type="checkbox" name="pantau" value="*"> <span>Semua peserta (termasuk dari keluarga/kelas lain)</span></label></div></div>' +
    '<label for="k-sampai">Berlaku sampai <span class="ops">(kosong = tanpa batas)</span></label><input type="date" id="k-sampai">' +
    '<div class="baris-tombol"><button type="button" class="tbl garis-saja" data-tutup>Batal</button><button class="tbl" type="submit">Buat kode</button></div></form>', { judul: 'Buat kode', tetap: true });
  q('#k-peran', el).onchange = function () { q('#k-pantau', el).hidden = this.value !== 'guru'; };
  q('#fk', el).onsubmit = function (e) {
    e.preventDefault();
    var label = q('#k-label', el).value.trim();
    if (!label) return toast('Beri nama kelompok dulu.', 'galat');
    var nilai = function (n) { return qa('input[name=' + n + ']:checked', el).map(function (x) { return x.value; }); };
    ubah('codeCreate', { label: label, peran: q('#k-peran', el).value, menu: nilai('menu'), pantau: nilai('pantau'), sampai: q('#k-sampai', el).value }, q('button[type=submit]', el), 'Kode dibuat.');
  };
}

/* ================================ REKAP ============================= */

function csvSel(v) {
  var s = String(v === undefined || v === null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

async function rekap(isi, tok, admin) {
  isi.innerHTML = '<div class="memuat"><span class="putar"></span> Memuat rekap…</div>';
  var R;
  try { R = await api('recap', {}, tok); }
  catch (e) {
    if (!isi.isConnected) return;
    isi.innerHTML = N.kosong('Rekap belum bisa dimuat', e.error || '');
    if (e.code === 'SESI') { if (admin) galat(e); else N.tanganiGalat(e); }
    return;
  }
  if (!isi.isConnected) return;
  var unik = function (k) { var o = {}; R.hasil.forEach(function (x) { if (x[k]) o[x[k]] = 1; }); return Object.keys(o).sort(); };
  var opsi = function (d) { return d.map(function (v) { return '<option>' + h(v) + '</option>'; }).join(''); };
  isi.innerHTML = '<div class="adm-judul"><h1>📊 Rekap nilai</h1><div class="aksi">' +
    '<button id="r-muat">⟳ Muat ulang</button><button id="r-csv">Unduh CSV</button>' + (R.sheetUrl ? '<a class="tbl kecil" href="' + h(R.sheetUrl) + '" target="_blank" rel="noopener">Buka Spreadsheet</a>' : '') + '</div></div>' +
    '<div class="statistik" id="r-stat"></div>' +
    (R.sheetUrl ? '<p class="kecil-abu">📝 Isian jawaban anak (pilihan, ketikan, dropdown) dari semua jenis file latihan tersimpan di lembar <b>Jawaban</b> pada Spreadsheet.</p>' : '') +
    '<div class="saring"><div><label for="r-cari">Cari nama</label><input type="search" id="r-cari" placeholder="Nama peserta"></div>' +
    '<div><label for="r-mapel">Mata pelajaran</label><select id="r-mapel"><option value="">Semua</option>' + opsi(unik('mapel')) + '</select></div>' +
    '<div><label for="r-materi">Materi</label><select id="r-materi"><option value="">Semua</option>' + opsi(unik('judul')) + '</select></div></div>' +
    '<div id="r-tabel"></div>' + (R.total > R.hasil.length ? '<p class="kecil-abu">Menampilkan ' + R.hasil.length + ' data terbaru dari ' + R.total + '. Semua data ada di Spreadsheet.</p>' : '');
  var tampil = [];
  function saring() {
    var c = q('#r-cari', isi).value.toLowerCase(), mp = q('#r-mapel', isi).value, mt = q('#r-materi', isi).value;
    tampil = R.hasil.filter(function (x) { return (!c || x.nama.toLowerCase().indexOf(c) >= 0) && (!mp || x.mapel === mp) && (!mt || x.judul === mt); });
    var orang = {}; tampil.forEach(function (x) { orang[x.idPeserta] = 1; });
    var selesai = tampil.filter(function (x) { return x.selesai; });
    var rata = selesai.length ? Math.round(selesai.reduce(function (a, x) { return a + x.total; }, 0) / selesai.length) : '–';
    q('#r-stat', isi).innerHTML = '<div><b>' + Object.keys(orang).length + '</b><span>Peserta</span></div><div><b>' + tampil.length + '</b><span>Pengerjaan</span></div><div><b>' + selesai.length + '</b><span>Selesai</span></div><div><b>' + rata + '</b><span>Rata-rata nilai (selesai)</span></div>';
    q('#r-tabel', isi).innerHTML = tampil.length ? '<div class="tabel-wadah" tabindex="0" role="region" aria-label="Tabel nilai"><table><thead><tr><th>Nama</th><th>Kelas</th><th>Mata pelajaran</th><th>PG</th><th>Esai</th><th>Nilai</th><th>Terbaik</th><th>Ke-</th><th>Menit</th><th>Status</th><th>Terakhir</th>' + (admin ? '<th><span class="sr">Aksi</span></th>' : '') + '</tr></thead><tbody>' +
      tampil.slice(0, 300).map(function (x) {
        return '<tr><td><b>' + h(x.nama) + '</b></td><td>' + h(x.kelas) + '</td><td title="' + h(x.judul) + '">' + h(x.mapel) + '</td><td class="num">' + x.pgBenar + '/' + x.pgTotal + '</td><td class="num">' + x.nilaiEsai + '/' + x.esaiTotal + '</td><td class="num"><b>' + x.total + '</b></td><td class="num">' + x.terbaik + '</td><td class="num">' + x.percobaan + '</td><td class="num">' + Math.round(x.durasi / 60) + '</td>' +
          '<td><span class="lencana ' + (x.selesai ? 'selesai">Selesai' : 'jalan">Berjalan') + '</span></td><td>' + h(String(x.waktu).slice(0, 16)) + '</td>' +
          (admin ? '<td class="aksi"><button class="hapus" data-hapus="' + h(x.idPeserta) + '" data-nama="' + h(x.nama) + '" aria-label="Hapus data ' + h(x.nama) + '">🗑</button></td>' : '') + '</tr>';
      }).join('') + '</tbody></table></div>' + (tampil.length > 300 ? '<p class="kecil-abu">Ditampilkan 300 baris pertama. Persempit dengan saringan, atau unduh CSV.</p>' : '')
      : N.kosong('Belum ada data nilai', 'Nilai muncul setelah peserta mengerjakan latihan.');
  }
  q('#r-cari', isi).oninput = saring;
  q('#r-mapel', isi).onchange = saring;
  q('#r-materi', isi).onchange = saring;
  q('#r-muat', isi).onclick = function () { rekap(isi, tok, admin); };
  q('#r-csv', isi).onclick = function () {
    var kolom = [['waktu', 'Waktu'], ['nama', 'Nama'], ['kelas', 'Kelas'], ['judul', 'Materi'], ['mapel', 'Mata pelajaran'], ['pgBenar', 'PG benar'], ['pgTotal', 'PG total'], ['nilaiEsai', 'Esai'], ['esaiTotal', 'Esai maks'], ['total', 'Nilai'], ['terbaik', 'Terbaik'], ['percobaan', 'Percobaan'], ['durasi', 'Durasi (detik)'], ['selesai', 'Selesai']];
    var csv = '﻿' + [kolom.map(function (k) { return csvSel(k[1]); }).join(',')].concat(tampil.map(function (x) { return kolom.map(function (k) { return csvSel(x[k[0]]); }).join(','); })).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'rekap-nilai.csv';
    document.body.appendChild(a); a.click(); a.remove();
  };
  q('#r-tabel', isi).onclick = function (e) {
    var t = e.target.closest('[data-hapus]');
    if (!t) return;
    konfirmasi('Hapus data peserta?', 'Semua nilai dan riwayat "' + t.dataset.nama + '" dihapus permanen dari Spreadsheet.', 'Hapus permanen', async function (tb) {
      sibuk(tb, true, 'Menghapus…');
      try { await api('participantDelete', { id: t.dataset.hapus }, tok); N.tutupModal(); toast('Data dihapus.', 'sukses'); rekap(isi, tok, admin); }
      catch (err) { sibuk(tb, false); galat(err); }
    });
  };
  saring();
}

/* ============================== PENGATURAN ========================== */

function halAtur(isi) {
  var p = D.pengaturan;
  function pilih(id, label, nilai, opsi) {
    return '<label for="' + id + '">' + label + '</label><select id="' + id + '">' + opsi.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === nilai ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
  }
  var ya = [['ya', 'Ya'], ['tidak', 'Tidak']];
  isi.innerHTML = '<div class="adm-judul"><h1>Pengaturan</h1></div>' +
    '<form class="kotak" id="fa"><h2>Aplikasi</h2><label for="a-nama">Nama aplikasi</label><input id="a-nama" maxlength="40" value="' + h(p.nama_aplikasi) + '">' +
    '<label for="a-umum">Pengumuman di Beranda</label><textarea id="a-umum" maxlength="240">' + h(p.pengumuman) + '</textarea>' +
    pilih('a-tema', 'Warna tampilan', p.tema, [['biru', 'Biru (sesuai logo)'], ['hijau', 'Hijau'], ['ungu', 'Ungu']]) +
    pilih('a-wajib', 'Wajib pakai kode untuk masuk', p.wajib_kode, ya) +
    pilih('a-setuju', 'Minta persetujuan orang tua/wali', p.wajib_persetujuan, ya) +
    pilih('a-simpan', 'Simpan nama dan nilai ke Spreadsheet', p.simpan_hasil, ya) +
    '<div class="baris-tombol"><button class="tbl" type="submit">Simpan pengaturan</button></div></form>' +
    '<form class="kotak" id="fs"><h2>Ganti sandi admin</h2><label for="s-lama">Sandi lama</label><input type="password" id="s-lama" autocomplete="current-password" required>' +
    '<label for="s-baru">Sandi baru <span class="ops">(minimal 10 karakter)</span></label><input type="password" id="s-baru" autocomplete="new-password" required>' +
    '<label for="s-ulang">Ulangi sandi baru</label><input type="password" id="s-ulang" autocomplete="new-password" required>' +
    '<div class="baris-tombol"><button class="tbl" type="submit">Ganti sandi</button></div></form>' +
    '<div class="kotak"><h2>Data</h2><p>' + D.jumlahPeserta + ' baris peserta · ' + D.jumlahHasil + ' baris nilai.</p>' +
    '<p><a href="' + h(D.sheetUrl) + '" target="_blank" rel="noopener">Buka Spreadsheet</a> · <a href="' + h(D.folderUrl) + '" target="_blank" rel="noopener">Buka folder Drive</a></p>' +
    '<button class="tbl bahaya" id="a-hapus">Hapus semua data peserta</button><p class="kecil-abu">Versi server ' + h(D.versi) + ' · tampilan ' + h(N.versi) + '</p></div>';
  isi.onclick = null;
  q('#fa', isi).onsubmit = async function (e) {
    e.preventDefault();
    var data = { nama_aplikasi: q('#a-nama').value, pengumuman: q('#a-umum').value, tema: q('#a-tema').value, wajib_kode: q('#a-wajib').value, wajib_persetujuan: q('#a-setuju').value, simpan_hasil: q('#a-simpan').value };
    var r = await ubah('settingsSave', data, q('button', this), 'Pengaturan disimpan.');
    if (r) { try { N.pakaiConfig(await api('config')); } catch (err) {} }
  };
  q('#fs', isi).onsubmit = async function (e) {
    e.preventDefault();
    var baru = q('#s-baru').value, t = q('button', this), form = this;
    if (baru.length < 10) return toast('Sandi baru minimal 10 karakter.', 'galat');
    if (baru !== q('#s-ulang').value) return toast('Ulangan sandi tidak sama.', 'galat');
    sibuk(t, true, 'Menyimpan…');
    try {
      var r = await api('changePassword', { lama: q('#s-lama').value, baru: baru }, tkn());
      simpanToken(r.token);
      form.reset();
      toast('Sandi diganti.', 'sukses');
    } catch (err) { galat(err); }
    sibuk(t, false);
  };
  q('#a-hapus', isi).onclick = function () {
    var el = N.modal('<h2>Hapus semua data peserta?</h2><p>Semua nama, nilai, dan riwayat dihapus permanen. Menu, materi, dan kode tidak berubah.</p>' +
      '<label for="h-ketik">Ketik <b>HAPUS</b> untuk melanjutkan</label><input id="h-ketik" autocomplete="off">' +
      '<div class="baris-tombol"><button class="tbl garis-saja" data-tutup>Batal</button><button class="tbl bahaya" id="ya" disabled>Hapus permanen</button></div>', { judul: 'Hapus data' });
    q('#h-ketik', el).oninput = function () { q('#ya', el).disabled = this.value !== 'HAPUS'; };
    q('#ya', el).onclick = function () { ubah('dataPurge', { konfirmasi: 'HAPUS' }, this, 'Semua data peserta dihapus.'); };
  };
}

window.NLAdmin = { buka: buka, rekap: rekap };
})();
