'use strict';
const test = require('node:test');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { buatDunia } = require('./mock-google');

const b64 = (s) => Buffer.from(s).toString('base64');
function siapkan(opsi) {
  const w = buatDunia(opsi);
  w.gas.setup();
  const sandi = w.sandiDariLog();
  const admin = w.panggil('adminLogin', { sandi }).data.token;
  const ad = () => w.panggil('adminData', {}, admin).data;
  const menu = (judul) => ad().menu.find((m) => m.judul === judul);
  const kodeKelas = w.panggil('adminData', {}, admin).data.kode[0].kode;
  return { ...w, sandi, admin, ad, menu, kodeKelas };
}
const gabung = (w, nama, kode, extra) => w.panggil('join', { nama, kode, setuju: true, ...extra });
const unggahLatihan = (w, judul, menuId, isi = '<!doctype html><title>x</title><p>halo é 😀</p>') =>
  w.panggil('materialSave', { judul, menu: menuId, sumber: 'latihan', berkas: { nama: 'a.html', base64: b64(isi) } }, w.admin);

test('sebelum setup memberi pesan jelas', () => {
  const w = buatDunia();
  assert.equal(w.panggil('config').code, 'BELUM_SETUP');
  assert.match(w.gas.doGet().text, /setup\(\)/);
});

test('tidak ada halaman HtmlService (cegah pemanggilan google.script.run oleh orang luar)', () => {
  const kode = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
  assert.equal(/HtmlService\.create/.test(kode), false);
});

test('hapus baris terakhir tetap aman', () => {
  const w = siapkan({ maxRows: 2 });
  assert.equal(w.panggil('codeDelete', { kode: w.kodeKelas }, w.admin).ok, true);
  assert.equal(w.ad().kode.length, 0);
});

test('setup membuat lembar, menu awal, sandi, kode; aman diulang', () => {
  const w = siapkan();
  assert.equal(w.dunia.sheets.size, 1);
  const buku = [...w.dunia.sheets.values()][0];
  assert.deepEqual(buku.getSheets().map((s) => s.getName()).sort(), ['Aktivitas', 'Hasil', 'KodeAkses', 'Materi', 'Menu', 'Pengaturan', 'Peserta']);
  assert.equal(w.ad().menu.length, 3);
  assert.match(w.kodeKelas, /^NL-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  w.gas.setup();
  assert.equal(w.ad().menu.length, 3);
  assert.equal(w.ad().kode.length, 1);
  assert.equal(w.panggil('adminLogin', { sandi: w.sandi }).ok, true, 'sandi tidak berubah');
  assert.equal(w.dunia.sheets.size, 1);
  assert.equal(w.dunia.folders.size, 1);
});

test('ujiSistem lulus', () => {
  const w = siapkan();
  assert.equal(w.gas.ujiSistem(), 0, w.dunia.log.filter((l) => l.includes('❌')).join('\n'));
  assert.deepEqual(w.dunia.rumus, []);
});

test('masuk: validasi nama, persetujuan, kode', () => {
  const w = siapkan();
  assert.equal(gabung(w, 'a').code, 'ISIAN');
  assert.equal(w.panggil('join', { nama: 'Rara' }).code, 'ISIAN', 'persetujuan wajib');
  assert.equal(gabung(w, 'Rara', 'SALAH-123').code, 'KODE');
  const tanpa = gabung(w, 'Rara');
  assert.equal(tanpa.ok, true);
  const kisi = tanpa.data.katalog.menu.find((m) => m.judul === 'Kisi-Kisi');
  assert.equal(kisi.kunci, true, 'menu terkunci tampil bergembok');
  assert.equal(tanpa.data.katalog.menu.some((m) => m.judul === 'ASAS 1 · Kelas 2'), false, 'isi menu terkunci disembunyikan');
  const dengan = gabung(w, 'Rara', ' ' + w.kodeKelas.toLowerCase().replace(/-/g, ' ') + ' ');
  assert.equal(dengan.ok, true, 'kode tidak peka huruf besar/spasi/strip');
  assert.equal(dengan.data.katalog.menu.length, 3);
});

test('wajib kode + kode dinonaktifkan/kedaluwarsa memutus sesi', () => {
  const w = siapkan();
  const t = gabung(w, 'Rara', w.kodeKelas).data.token;
  assert.equal(w.panggil('catalog', {}, t).ok, true);
  w.panggil('codeToggle', { kode: w.kodeKelas, aktif: false }, w.admin);
  assert.equal(w.panggil('catalog', {}, t).code, 'SESI');
  assert.equal(gabung(w, 'Budi', w.kodeKelas).code, 'KODE');
  const lewat = w.panggil('codeCreate', { label: 'Lama', menu: ['*'], sampai: '2020-01-01' }, w.admin).data.kode;
  assert.equal(gabung(w, 'Budi', lewat).code, 'KODE');
  w.panggil('settingsSave', { wajib_kode: 'ya' }, w.admin);
  assert.equal(gabung(w, 'Budi').code, 'KODE');
});

test('isi latihan hanya untuk yang berhak; tidak dibagikan publik di Drive', () => {
  const w = siapkan();
  const asas = w.menu('ASAS 1 · Kelas 2');
  const isi = '<!doctype html><title>Latihan</title>' + 'é😀x'.repeat(100000);
  const r = unggahLatihan(w, 'Senin', asas.id, isi);
  assert.equal(r.ok, true, r.error);
  const berhak = gabung(w, 'Rara', w.kodeKelas).data;
  const m = berhak.katalog.materi.find((x) => x.judul === 'Senin');
  assert.equal(m.jenis, 'html');
  assert.equal(m.fileId, '', 'id berkas latihan tidak dibocorkan');
  assert.equal(w.panggil('content', { id: m.id }, berhak.token).data.html, isi);
  assert.equal(w.panggil('content', { id: m.id }, berhak.token).data.html, isi, 'dari cache bertahap');
  const tamu = gabung(w, 'Tamu').data;
  assert.equal(tamu.katalog.materi.length, 0);
  assert.equal(w.panggil('content', { id: m.id }, tamu.token).code, 'AKSES');
  assert.equal([...w.dunia.files.values()].some((f) => f.shared), false);
  assert.equal(w.panggil('content', { id: m.id }, 'palsu.token').code, 'SESI');
});

test('token tidak bisa dipalsukan atau dinaikkan haknya', () => {
  const w = siapkan();
  const t = gabung(w, 'Rara').data.token;
  const [badan, ttd] = t.split('.');
  const isi = JSON.parse(Buffer.from(badan, 'base64url').toString());
  isi.r = 'a'; isi.pv = '1';
  const palsu = Buffer.from(JSON.stringify(isi)).toString('base64url') + '.' + ttd;
  for (const a of ['adminData', 'catalog', 'recap']) assert.equal(w.panggil(a, {}, palsu).code, 'SESI');
  assert.equal(w.panggil('adminData', {}, t).code, 'SESI');
  assert.equal(w.panggil('recap', {}, t).code, 'AKSES');
  assert.equal(w.panggil('__proto__', {}, t).code, 'PERMINTAAN');
  assert.equal(w.panggil('constructor').code, 'PERMINTAAN');
  assert.equal(w.post('bukan json').code, 'PERMINTAAN');
});

test('menu: 3 tingkat, tanpa lingkaran, urutan, hapus aman', () => {
  const w = siapkan();
  const asas = w.menu('ASAS 1 · Kelas 2'), kisi = w.menu('Kisi-Kisi'), umum = w.menu('Materi Umum');
  const c = w.panggil('menuSave', { judul: 'Matematika', induk: asas.id }, w.admin);
  assert.equal(c.ok, true, c.error);
  assert.equal(w.panggil('menuSave', { judul: 'Dalam', induk: c.data.id }, w.admin).code, 'ISIAN');
  assert.equal(w.panggil('menuSave', { id: kisi.id, judul: 'Kisi-Kisi', induk: asas.id }, w.admin).code, 'ISIAN');
  assert.equal(w.panggil('menuSave', { id: kisi.id, judul: 'Kisi-Kisi', induk: kisi.id }, w.admin).code, 'ISIAN');
  assert.equal(w.panggil('menuSave', { id: kisi.id, judul: 'Kisi-Kisi', induk: umum.id }, w.admin).code, 'ISIAN', 'melebihi 3 tingkat');
  assert.equal(w.panggil('menuDelete', { id: kisi.id }, w.admin).code, 'ISIAN');
  assert.equal(w.panggil('menuMove', { id: kisi.id, arah: 'naik' }, w.admin).ok, true);
  assert.deepEqual(w.ad().menu.filter((m) => !m.induk_id).map((m) => m.judul), ['Kisi-Kisi', 'Materi Umum']);
  w.panggil('menuSave', { id: kisi.id, judul: 'Kisi-Kisi', induk: '', perluKode: true, aktif: false }, w.admin);
  const k = gabung(w, 'Rara', w.kodeKelas).data.katalog;
  assert.deepEqual(k.menu.map((m) => m.judul), ['Materi Umum'], 'menu tersembunyi beserta turunannya');
});

test('akses hanya ke submenu: induk terkunci menjadi wadah', () => {
  const w = siapkan();
  const kisi = w.menu('Kisi-Kisi'), asas = w.menu('ASAS 1 · Kelas 2');
  unggahLatihan(w, 'Di induk', kisi.id);
  unggahLatihan(w, 'Di anak', asas.id);
  const kode = w.panggil('codeCreate', { label: 'Anak saja', menu: [asas.id] }, w.admin).data.kode;
  const k = gabung(w, 'Rara', kode).data.katalog;
  assert.deepEqual(k.materi.map((m) => m.judul), ['Di anak']);
  assert.equal(k.menu.find((m) => m.id === kisi.id).kunci, false);
});

test('materi: unggah dokumen, tautan, validasi, ganti & hapus', () => {
  const w = siapkan();
  const umum = w.menu('Materi Umum');
  const simpan = (o) => w.panggil('materialSave', { menu: umum.id, judul: 'J', ...o }, w.admin);
  const d = simpan({ sumber: 'berkas', berkas: { nama: 'Jadwal.pdf', base64: b64('%PDF-1.4 x') } });
  assert.equal(d.ok, true, d.error);
  assert.equal(d.data.publik, true);
  assert.equal(simpan({ sumber: 'berkas', berkas: { nama: 'x.exe', base64: b64('x') } }).code, 'ISIAN');
  assert.equal(simpan({ sumber: 'berkas', berkas: { nama: 'x.html', base64: b64('x') } }).code, 'ISIAN');
  assert.equal(simpan({ sumber: 'latihan', berkas: { nama: 'x.pdf', base64: b64('x') } }).code, 'ISIAN');
  assert.equal(simpan({ sumber: 'berkas', berkas: { nama: 'x.pdf', base64: '%%%' } }).code, 'ISIAN');
  assert.equal(simpan({ sumber: 'berkas', berkas: { nama: 'besar.pdf', base64: Buffer.alloc(13 * 1048576, 1).toString('base64') } }).code, 'TERLALU_BESAR');
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'https://a b.com', 'ftp://x.com', 'https://x.com/"><script>']) {
    assert.equal(simpan({ sumber: 'tautan', url }).code, 'ISIAN', url);
  }
  const yt = simpan({ sumber: 'tautan', url: 'https://youtu.be/dQw4w9WgXcQ' });
  assert.equal(yt.data.jenis, 'video');
  const lamaFile = w.ad().materi.find((m) => m.id === d.data.id).file_id;
  assert.equal(simpan({ id: d.data.id, judul: 'Baru' }).ok, true, 'ubah judul tanpa unggah ulang');
  assert.equal(w.ad().materi.find((m) => m.id === d.data.id).file_id, lamaFile);
  simpan({ id: d.data.id, sumber: 'berkas', berkas: { nama: 'v2.pdf', base64: b64('v2') } });
  assert.equal(w.dunia.files.get(lamaFile).trashed, true, 'berkas lama masuk sampah');
  const baru = w.ad().materi.find((m) => m.id === d.data.id).file_id;
  assert.equal(w.panggil('materialDelete', { id: d.data.id }, w.admin).ok, true);
  assert.equal(w.dunia.files.get(baru).trashed, true);
  assert.equal(w.panggil('menuDelete', { id: umum.id }, w.admin).code, 'ISIAN', 'masih ada video');
});

test('akun yang menolak berbagi publik: unduhan lewat server', () => {
  const w = siapkan({ tolakBerbagi: true });
  const umum = w.menu('Materi Umum');
  const r = w.panggil('materialSave', { menu: umum.id, judul: 'D', sumber: 'berkas', berkas: { nama: 'a.pdf', base64: b64('isi pdf') } }, w.admin);
  assert.equal(r.data.publik, false);
  const t = gabung(w, 'Rara').data.token;
  const f = w.panggil('file', { id: r.data.id }, t).data;
  assert.equal(Buffer.from(f.base64, 'base64').toString(), 'isi pdf');
  assert.equal(f.mime, 'application/pdf');
});

test('simpan nilai: upsert, terbaik, percobaan, batas angka, anti rumus', () => {
  const w = siapkan();
  const asas = w.menu('ASAS 1 · Kelas 2');
  const id = unggahLatihan(w, 'Rabu', asas.id).data.id;
  const j = gabung(w, '=HYPERLINK("x")', w.kodeKelas, { kelas: '2/3' }).data;
  const h = (o) => ({ materi: id, mapel: 'Matematika', pg_benar: 0, pg_dijawab: 0, pg_total: 50, nilai_esai: 0, esai_dinilai: 0, esai_total: 50, nilai_total: 0, durasi: 10, ...o });
  const kirim = (o) => w.panggil('sync', { hasil: [h(o)], log: [{ materi: id, aksi: 'buka' }] }, j.token);
  assert.equal(kirim({ pg_benar: 8, pg_dijawab: 10, nilai_total: 8 }).data.tersimpan, 1);
  kirim({ pg_benar: 40, pg_dijawab: 50, nilai_total: 40 });
  kirim({ pg_benar: 1, pg_dijawab: 1, nilai_total: 1 }); // diulang dari awal
  let r = w.panggil('myResults', {}, j.token).data.hasil;
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].total, r[0].terbaik, r[0].percobaan, r[0].durasi], [1, 40, 2, 30]);
  assert.equal(r[0].nama, '=HYPERLINK("x")');
  assert.equal(r[0].kelas, '2/3');
  kirim({ pg_benar: 9999, pg_dijawab: -5, nilai_total: 'abc' });
  r = w.panggil('myResults', {}, j.token).data.hasil;
  assert.deepEqual([r[0].pgBenar, r[0].pgDijawab, r[0].total], [50, 0, 0]);
  assert.equal(w.panggil('sync', { hasil: [h({ materi: 'TIDAKADA' })] }, j.token).data.tersimpan, 0);
  assert.deepEqual(w.dunia.rumus, [], 'tidak ada teks pengguna yang menjadi rumus');
  const lain = gabung(w, 'Budi', w.kodeKelas).data.token;
  assert.equal(w.panggil('myResults', {}, lain).data.hasil.length, 0, 'tidak bisa melihat nilai orang lain');
});

test('guru hanya melihat kelas yang dipantau; admin melihat semua', () => {
  const w = siapkan();
  const asas = w.menu('ASAS 1 · Kelas 2'), umum = w.menu('Materi Umum');
  const id = unggahLatihan(w, 'Rabu', asas.id).data.id;
  const idUmum = unggahLatihan(w, 'Umum', umum.id).data.id;
  const kirim = (t, m) => w.panggil('sync', { hasil: [{ materi: m, mapel: 'M', pg_dijawab: 1, pg_total: 50, esai_total: 50 }] }, t);
  kirim(gabung(w, 'Rara', w.kodeKelas).data.token, id);
  kirim(gabung(w, 'Orang lain').data.token, idUmum);
  const guru = w.panggil('codeCreate', { label: 'Guru', peran: 'guru', menu: ['*'], pantau: [w.kodeKelas] }, w.admin).data.kode;
  const guruKosong = w.panggil('codeCreate', { label: 'Guru2', peran: 'guru', menu: ['*'] }, w.admin).data.kode;
  const g = gabung(w, 'Bu Ani', guru).data;
  assert.equal(g.peserta.peran, 'guru');
  const r = w.panggil('recap', {}, g.token).data;
  assert.deepEqual(r.hasil.map((x) => x.nama), ['Rara']);
  assert.equal(r.sheetUrl, '', 'guru tidak diberi alamat Spreadsheet');
  assert.equal(w.panggil('recap', {}, gabung(w, 'Pak B', guruKosong).data.token).data.total, 0);
  assert.equal(w.panggil('recap', {}, w.admin).data.total, 2);
});

test('simpan hasil dimatikan: tidak ada data peserta ditulis', () => {
  const w = siapkan();
  w.panggil('settingsSave', { simpan_hasil: 'tidak' }, w.admin);
  const t = gabung(w, 'Rara', w.kodeKelas).data.token;
  assert.equal(w.panggil('sync', { hasil: [{ materi: 'x', mapel: 'a' }] }, t).data.dimatikan, true);
  assert.equal(w.ad().jumlahPeserta, 0);
});

test('hapus data peserta (satu dan semua)', () => {
  const w = siapkan();
  const asas = w.menu('ASAS 1 · Kelas 2');
  const id = unggahLatihan(w, 'Rabu', asas.id).data.id;
  const buat = (n) => { const j = gabung(w, n, w.kodeKelas).data; w.panggil('sync', { hasil: [{ materi: id, mapel: 'M' }], log: [{ materi: id }] }, j.token); return j; };
  const a = buat('Rara'); buat('Budi');
  assert.equal(w.panggil('participantDelete', { id: a.peserta.id }, w.admin).data.dihapus, 3);
  assert.deepEqual(w.panggil('recap', {}, w.admin).data.hasil.map((x) => x.nama), ['Budi']);
  assert.equal(w.panggil('dataPurge', { konfirmasi: 'ya' }, w.admin).code, 'ISIAN');
  w.panggil('dataPurge', { konfirmasi: 'HAPUS' }, w.admin);
  assert.equal(w.ad().jumlahPeserta + w.ad().jumlahHasil, 0);
  buat('Cici');
  assert.equal(w.ad().jumlahHasil, 1, 'bisa menulis lagi setelah dikosongkan');
});

test('sandi admin: kunci setelah 8 salah, ganti sandi memutus sesi lama', () => {
  const w = siapkan();
  assert.equal(w.panggil('changePassword', { lama: w.sandi, baru: 'pendek' }, w.admin).code, 'ISIAN');
  const r = w.panggil('changePassword', { lama: w.sandi, baru: 'sandi-baru-yang-panjang' }, w.admin);
  assert.equal(r.ok, true);
  assert.equal(w.panggil('adminData', {}, w.admin).code, 'SESI');
  assert.equal(w.panggil('adminData', {}, r.data.token).ok, true);
  for (let i = 0; i < 8; i++) assert.equal(w.panggil('adminLogin', { sandi: 'salah' }).code, 'SANDI');
  assert.equal(w.panggil('adminLogin', { sandi: 'sandi-baru-yang-panjang' }).code, 'TERKUNCI');
  w.gas.bukaKunci();
  assert.equal(w.panggil('adminLogin', { sandi: 'sandi-baru-yang-panjang' }).ok, true);
});

test('token kedaluwarsa ditolak', () => {
  const w = siapkan();
  const t = gabung(w, 'Rara').data.token;
  vm.runInContext('var _kini = Date.now; Date.now = function () { return _kini() + 31 * 86400e3; };', w.gas);
  assert.equal(w.panggil('catalog', {}, t).code, 'SESI');
  vm.runInContext('Date.now = _kini;', w.gas);
  assert.equal(w.panggil('catalog', {}, t).ok, true);
});

test('server sibuk memberi kode SIBUK', () => {
  const w = siapkan();
  w.dunia.kunciSibuk = true;
  assert.equal(gabung(w, 'Rara').code, 'SIBUK');
});

test('katalog dari cache tidak membaca Sheet; perubahan admin langsung terlihat', () => {
  const w = siapkan();
  const t = gabung(w, 'Rara').data.token;
  w.panggil('catalog', {}, t);
  const sebelum = w.dunia.bacaSheet;
  const a = w.panggil('catalog', {}, t);
  assert.equal(w.dunia.bacaSheet, sebelum, 'tidak ada pembacaan Sheet');
  assert.equal(w.panggil('catalog', { tanda: a.data.katalog.tanda }, t).data.sama, true);
  w.panggil('menuSave', { judul: 'Menu Baru' }, w.admin);
  const b = w.panggil('catalog', { tanda: a.data.katalog.tanda }, t).data;
  assert.ok(b.katalog.menu.some((m) => m.judul === 'Menu Baru'));
});

test('banyak peserta: 300 peserta menulis hasil, baris bertambah melewati 1000', () => {
  const w = siapkan({ maxRows: 50 });
  const asas = w.menu('ASAS 1 · Kelas 2');
  const id = unggahLatihan(w, 'Rabu', asas.id).data.id;
  for (let i = 0; i < 300; i++) {
    const j = gabung(w, 'Anak ' + i, w.kodeKelas).data;
    const r = w.panggil('sync', { hasil: [0, 1, 2, 3].map((k) => ({ materi: id, mapel: 'M' + k, pg_dijawab: 1, pg_total: 50 })), log: [{ materi: id }] }, j.token);
    assert.equal(r.data.tersimpan, 4);
  }
  assert.equal(w.ad().jumlahPeserta, 300);
  assert.equal(w.ad().jumlahHasil, 1200);
  assert.equal(w.panggil('recap', {}, w.admin).data.total, 1200);
  assert.equal(w.panggil('recap', {}, w.admin).data.hasil.length, 1000);
});
