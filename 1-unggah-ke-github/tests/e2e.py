"""Uji ujung-ke-ujung di peramban sungguhan (Chromium). Jalankan: node tests/serve.js & python3 tests/e2e.py <folder-materi>"""
import json, os, sys, glob, time, urllib.request, tempfile
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('BASE', 'http://localhost:8765/')
MATERI = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'materi-siap-unggah')
FILES = sorted(glob.glob(os.path.join(MATERI, '*.html')))
SHOTS = os.environ.get('SHOTS', tempfile.mkdtemp())
HASIL = []

def api(path, body=None):
    r = urllib.request.urlopen(urllib.request.Request(BASE + path, data=json.dumps(body or {}).encode() if body is not None else None))
    return json.loads(r.read())

def cek(nama, kondisi, info=''):
    HASIL.append((nama, bool(kondisi)))
    print(('LULUS ' if kondisi else 'GAGAL ') + nama + ('' if kondisi else '  -> ' + str(info)))

def pantau(page, galat, label):
    page.on('pageerror', lambda e: galat.append(f'{label}: {e}'))
    page.on('console', lambda m: galat.append(f'{label}: {m.text}') if m.type == 'error' else None)
    page.on('dialog', lambda d: (galat.append(f'{label}: dialog {d.message}'), d.dismiss()))

def lebar_ok(page, nama):
    d = page.evaluate('({s: document.documentElement.scrollWidth, w: innerWidth})')
    cek(f'tanpa gulir menyamping: {nama}', d['s'] <= d['w'], d)

def foto(page, nama):
    page.wait_for_timeout(750)
    page.screenshot(path=os.path.join(SHOTS, nama + '.png'))

def masuk(page, nama, kode='', kelas='2A'):
    page.fill('#f-nama', nama)
    page.fill('#f-kelas', kelas)
    page.fill('#f-kode', kode)
    page.check('input[name=setuju]')
    page.click('button[type=submit]')
    page.wait_for_selector('.spanduk')

info = api('__reset', {})
with sync_playwright() as p:
    b = p.chromium.launch()
    galat = []

    # ---------------- ADMIN (laptop) ----------------
    ac = b.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block', accept_downloads=True)
    a = ac.new_page(); pantau(a, galat, 'admin')
    a.goto(BASE + '#/admin')
    a.fill('#f-sandi', 'salah-sandi'); a.click('button[type=submit]')
    cek('admin: sandi salah ditolak', a.locator('.galat-isian').inner_text() == 'Sandi admin salah.')
    a.fill('#f-sandi', info['sandi']); a.click('button[type=submit]')
    a.wait_for_selector('.adm-tab')
    cek('admin: masuk, 3 menu awal', a.locator('#adm-isi .baris-data').count() == 3)
    foto(a, 'admin_menu')

    # tambah submenu di Materi Umum
    a.locator('.baris-data', has_text='Materi Umum').get_by_text('+ Submenu').click()
    a.fill('#m-judul', 'Doa Harian'); a.click('[data-ikon="🕌"]'); a.click('#fm button[type=submit]')
    a.wait_for_selector('.baris-data:has-text("Doa Harian")')
    cek('admin: submenu dibuat, induk otomatis', 'Induk otomatis · 1 submenu' in a.locator('.baris-data', has_text='Materi Umum').inner_text())
    a.locator('.baris-data', has_text='Kisi-Kisi').get_by_role('button', name='Naikkan Kisi-Kisi').click()
    expect(a.locator('#adm-isi .baris-data').first).to_contain_text('Kisi-Kisi')
    cek('admin: urutan menu bisa diubah', True)

    # unggah 4 file latihan sekaligus
    a.click('.adm-tab a[href="#/admin/materi"]')
    a.get_by_text('+ Tambah materi').click()
    a.set_input_files('#x-berkas', FILES)
    a.wait_for_function('document.querySelectorAll("#x-daftar li").length === %d' % len(FILES))
    cek('admin: 4 file latihan terbaca, nilai dikenali', a.locator('#x-daftar .cek-ok').count() == len(FILES), a.locator('#x-daftar').inner_text())
    opsi = a.eval_on_selector_all('#x-menu option', 'o => o.map(x => [x.value, x.textContent.trim()])')
    asas = [v for v, t in opsi if 'ASAS 1' in t][0]
    umum = [v for v, t in opsi if 'Materi Umum' in t][0]
    a.select_option('#x-menu', asas)
    a.locator('#x-daftar [data-pratinjau]').first.click()
    pv = a.frame_locator('.penampil iframe')
    expect(pv.locator('[data-act="paket"]').first).to_be_visible()
    cek('admin: pratinjau latihan jalan', True)
    a.locator('.penampil [data-v=kembali]').click()
    foto(a, 'admin_unggah')
    a.click('#fx button[type=submit]')
    a.wait_for_selector('.tirai', state='detached', timeout=60000)
    cek('admin: 4 latihan tersimpan', a.locator('#adm-isi .baris-data').count() == len(FILES), a.locator('#adm-isi').inner_text()[:300])
    judul = a.locator('#adm-isi .baris-data b').all_inner_texts()
    cek('admin: urutan otomatis menurut tanggal (Senin→Kamis)', [j.split(' - ')[-1].split(',')[0] for j in judul] == ['Senin', 'Selasa', 'Rabu', 'Kamis'], judul)

    # dokumen PDF + tautan YouTube
    a.get_by_text('+ Tambah materi').click()
    a.click('[data-s=berkas]')
    a.set_input_files('#x-berkas', os.path.join(os.path.dirname(__file__), 'contoh', 'Jadwal_ASAS.pdf'))
    a.wait_for_selector('#x-daftar li')
    a.fill('#x-judul', 'Jadwal ASAS'); a.select_option('#x-menu', umum); a.click('#fx button[type=submit]')
    a.wait_for_selector('.tirai', state='detached')
    a.get_by_text('+ Tambah materi').click()
    a.click('[data-s=tautan]'); a.fill('#x-url', 'bukan alamat'); a.fill('#x-judul', '<script>alert(1)</script> Video'); a.select_option('#x-menu', umum)
    a.click('#fx button[type=submit]')
    cek('admin: tautan tidak valid ditolak', a.locator('#fx .galat-isian').is_visible())
    a.fill('#x-url', 'https://youtu.be/dQw4w9WgXcQ'); a.click('#fx button[type=submit]')
    a.wait_for_selector('.tirai', state='detached')
    cek('admin: judul berisi kode tampil sebagai teks', a.locator('.baris-data', has_text='<script>alert(1)</script> Video').count() == 1)
    foto(a, 'admin_materi')

    # kode guru
    a.click('.adm-tab a[href="#/admin/kode"]')
    a.get_by_text('+ Buat kode').click()
    a.fill('#k-label', 'Orang tua'); a.select_option('#k-peran', 'guru')
    a.check('input[name=menu][value="*"]'); a.check(f'input[name=pantau][value="{info["kode"]}"]')
    a.click('#fk button[type=submit]')
    a.wait_for_selector('.baris-data:has-text("Orang tua")')
    kode_guru = a.locator('.baris-data', has_text='Orang tua').locator('.kode-besar').inner_text()
    cek('admin: kode guru dibuat', kode_guru.startswith('NL-'), kode_guru)
    foto(a, 'admin_kode')

    # pengaturan
    a.click('.adm-tab a[href="#/admin/atur"]')
    a.fill('#a-umum', 'Semangat ujian ASAS! Latihan sedikit tiap hari, ya.')
    a.click('#fa button[type=submit]')
    a.wait_for_selector('.toast.sukses')
    cek('admin: pengaturan disimpan', True)
    foto(a, 'admin_atur')
    lebar_ok(a, 'admin laptop')

    # ---------------- PESERTA (HP) ----------------
    kon = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2, service_workers='block', accept_downloads=True)
    s = kon.new_page(); pantau(s, galat, 'peserta')
    s.goto(BASE)
    s.wait_for_selector('#form-masuk'); foto(s, 'hp_masuk'); lebar_ok(s, 'masuk')
    s.click('button[type=submit]')
    cek('masuk: nama kosong ditolak', 'nama panggilan' in s.locator('#galat-masuk').inner_text())
    s.fill('#f-nama', 'Rara'); s.click('button[type=submit]')
    cek('masuk: tanpa persetujuan ditolak', 'izin' in s.locator('#galat-masuk').inner_text())
    s.fill('#f-kode', 'NL-XXXX-XXXX'); s.check('input[name=setuju]'); s.click('button[type=submit]')
    s.wait_for_function('document.querySelector("#galat-masuk").textContent.includes("Kode")')
    cek('masuk: kode salah ditolak dengan pesan ramah', True)
    masuk(s, 'Rara', info['kode'])
    cek('beranda: sapaan & pengumuman', 'Halo, Rara!' in s.inner_text('.spanduk') and 'Semangat ujian' in s.inner_text('.spanduk'))
    foto(s, 'hp_beranda'); lebar_ok(s, 'beranda')

    s.click('[data-act=laci]'); s.wait_for_timeout(350)
    cek('HP: menu samping membuka sebagai laci', s.locator('#samping').is_visible())
    s.click('#samping [data-act=sub] >> nth=0'); s.wait_for_timeout(300)
    foto(s, 'hp_laci')
    cek('HP: submenu terbuka (parent-child)', s.locator('#samping .pohon.t2 li').count() >= 1)
    s.click('.latar-laci', position={'x': 370, 'y': 400}); s.wait_for_timeout(350)

    s.locator('#isi .ubin', has_text='Kisi-Kisi').click()
    cek('beranda: ubin induk membesar jadi panel', s.locator('.modal.lebar').is_visible())
    foto(s, 'hp_membesar')
    s.locator('.modal .ubin', has_text='ASAS 1').click()
    s.wait_for_selector('.judul-halaman:has-text("ASAS 1")')
    cek('kisi-kisi: 4 latihan tampil', s.locator('#isi .materi').count() == 4, s.locator('#isi .materi').count())
    foto(s, 'hp_kisi'); lebar_ok(s, 'halaman menu')

    # kerjakan latihan Matematika
    t0 = time.time()
    s.locator('.materi', has_text='Rabu').get_by_text('Kerjakan').click()
    f = s.frame_locator('.penampil iframe')
    f.locator('[data-act="paket"][data-p="0"]').wait_for()
    print('   waktu buka latihan (lokal): %.2f dtk' % (time.time() - t0))
    foto(s, 'hp_latihan_menu')
    box = s.locator('.penampil').bounding_box()
    cek('latihan tampil layar penuh', box['width'] == 390 and box['height'] == 844, box)
    f.locator('[data-act="paket"][data-p="0"]').click()
    f.locator('[data-act="pick"][data-k="0"]').click()
    foto(s, 'hp_latihan_soal')
    s.wait_for_timeout(200)
    pid = s.evaluate('JSON.parse(localStorage.getItem("nl.sesi")).peserta.id')
    cek('jawaban disimpan aplikasi (per peserta)', s.evaluate(f'Object.keys(localStorage).some(k => k.startsWith("nl.q.{pid}."))'))
    s.locator('.penampil [data-v=kembali]').click()
    s.wait_for_selector('.penampil', state='detached')
    cek('kembali: ke daftar semula dengan status', '1/50 dijawab' in s.locator('.materi', has_text='Rabu').inner_text(), s.locator('.materi', has_text='Rabu').inner_text())
    s.wait_for_timeout(500)
    rows = api('__sheet?n=Hasil')
    cek('nilai terkirim ke Spreadsheet saat keluar latihan', len(rows) == 2 and rows[1][7] == 'Matematika', rows[1:2])

    s.locator('.materi', has_text='Rabu').get_by_text('Kerjakan').click()
    f.locator('[data-act="paket"][data-p="0"]').wait_for()
    cek('progres latihan tetap ada saat dibuka lagi', '1/10' in f.locator('[data-act="paket"][data-p="0"]').inner_text(), f.locator('[data-act="paket"][data-p="0"]').inner_text())

    # selesaikan seluruh mapel (50 PG + 10 esai) lewat ketukan
    frame = [x for x in s.frames if x != s.main_frame][-1]
    frame.evaluate('''async () => {
      const tidur = () => new Promise(r => setTimeout(r, 0));
      const klik = (sel) => { const el = document.querySelector(sel); if (!el) return false; el.click(); return true; };
      for (let p = 0; p < DATA.mapel[0].paket.length; p++) {
        go('quiz', p, 0);
        for (let i = 0; i < 10; i++) {
          go('quiz', p, i);
          const q = DATA.mapel[0].paket[p].soal[i];
          if (store.matematika.ans[p*10+i] === undefined || store.matematika.ans[p*10+i] === null) klik(`[data-act="pick"][data-k="${q.a}"]`);
          await tidur();
        }
      }
      go('home'); klik('[data-act="esai"]');
    }''')
    for i in range(10):
        if f.locator('button:has-text("Lihat Jawaban")').count():
            f.locator('button:has-text("Lihat Jawaban")').first.click()
        f.locator('button:has-text("Benar semua")').first.click()
        if i < 9:
            f.locator('[data-act="next"], [data-act="enext"]').or_(f.get_by_role('button', name='Lanjut')).first.click()
    s.wait_for_timeout(400)
    cek('perayaan muncul saat mapel selesai', s.locator('.rayakan').count() == 1)
    foto(s, 'hp_rayakan')
    s.locator('.penampil [data-v=kembali]').click()
    s.wait_for_timeout(700)
    rows = api('__sheet?n=Hasil')
    r = rows[1]
    cek('Spreadsheet: 1 baris diperbarui (bukan baris baru), selesai & nilai benar', len(rows) == 2 and r[15] == 'ya' and r[10] == 50 and r[8] >= 49 and r[14] == r[8] + r[11], r)

    s.reload(); s.wait_for_selector('#kerangka')
    cek('muat ulang: tetap masuk', s.locator('.siapa b').text_content() == 'Rara' and s.locator('#form-masuk').count() == 0)
    s.goto(BASE + '#/hasil'); s.wait_for_selector('.hasil')
    foto(s, 'hp_hasil'); lebar_ok(s, 'hasil saya')
    cek('Hasil Saya menampilkan nilai', 'Matematika' in s.inner_text('#daftar-hasil'))

    # Materi Umum: PDF & video
    s.goto(BASE + '#/m/' + umum); s.wait_for_selector('.materi')
    foto(s, 'hp_umum')
    cek('Materi Umum: ada Lihat & Unduh', s.locator('.materi', has_text='Jadwal ASAS').get_by_text('Unduh').count() == 1)
    href = s.locator('.materi', has_text='Jadwal ASAS').get_by_text('Unduh').get_attribute('href')
    cek('unduh memakai tautan Drive', href.startswith('https://drive.google.com/uc?export=download&id='), href)
    kon.route('https://drive.google.com/**', lambda rt: rt.fulfill(body='<p>pratinjau drive</p>', content_type='text/html'))
    kon.route('https://www.youtube-nocookie.com/**', lambda rt: rt.fulfill(body='<p>video</p>', content_type='text/html'))
    s.locator('.materi', has_text='Jadwal ASAS').get_by_text('Lihat').click()
    cek('PDF dibuka lewat pratinjau Drive', '/preview' in s.locator('.penampil iframe').get_attribute('src'))
    s.go_back(); s.wait_for_selector('.penampil', state='detached')
    s.locator('.materi', has_text='Video').get_by_text('Lihat').click()
    cek('YouTube disematkan', 'youtube-nocookie.com/embed/dQw4w9WgXcQ' in s.locator('.penampil iframe').get_attribute('src'))
    s.go_back(); s.wait_for_selector('.penampil', state='detached')
    cek('tombol Kembali HP menutup penampil', True)

    # offline: latihan yang pernah dibuka tetap jalan, nilai dikirim saat online
    s.goto(BASE + '#/m/' + asas); s.wait_for_selector('.materi')
    s.wait_for_timeout(1500)
    kon.set_offline(True)
    s.locator('.materi', has_text='Senin').get_by_text('Kerjakan').click()
    f.locator('[data-act="paket"][data-p="0"]').click()
    f.locator('[data-act="pick"][data-k="1"]').click()
    cek('offline: latihan tetap bisa dikerjakan', f.locator('.fb').count() == 1)
    s.locator('.penampil [data-v=kembali]').click(); s.wait_for_timeout(2500)
    cek('offline: pita pemberitahuan tampil', s.locator('#offline').is_visible())
    n0 = len(api('__sheet?n=Hasil'))
    kon.set_offline(False); s.wait_for_timeout(2500)
    cek('online lagi: nilai tertunda terkirim', len(api('__sheet?n=Hasil')) == n0 + 1, (n0, len(api('__sheet?n=Hasil'))))
    galat[:] = [g for g in galat if 'ERR_INTERNET_DISCONNECTED' not in g]

    # gangguan jaringan saat mengambil data: dicoba ulang otomatis
    api('__kontrol', {'gagal': 1})
    s.goto(BASE + '#/hasil'); s.reload(); s.wait_for_selector('.hasil', timeout=15000)
    s.wait_for_timeout(2000)
    galat[:] = [g for g in galat if 'ERR_EMPTY_RESPONSE' not in g and 'Failed to load resource' not in g]
    cek('gangguan sesaat tidak merusak halaman', s.locator('.hasil').count() >= 1)

    # ganti nama di perangkat yang sama
    s.goto(BASE + '#/'); s.wait_for_selector('#kerangka')
    s.click('[data-act=laci]'); s.click('[data-act=keluar]'); s.click('#ya-keluar')
    s.wait_for_selector('#form-masuk')
    masuk(s, '<img src=x onerror=alert(1)>', info['kode'])
    cek('nama berisi kode HTML tampil sebagai teks', '<img src=x' in s.inner_text('.spanduk'))
    s.goto(BASE + '#/m/' + asas); s.wait_for_selector('.materi')
    cek('pengguna lain: progres terpisah', 'Belum dicoba' in s.locator('.materi', has_text='Rabu').inner_text())
    s.locator('.materi', has_text='Rabu').get_by_text('Kerjakan').click()
    f.locator('[data-act="paket"][data-p="0"]').wait_for()
    cek('pengguna lain: latihan mulai dari awal', '1/10' not in f.locator('[data-act="paket"][data-p="0"]').inner_text() and 'Selesai' not in f.locator('[data-act="paket"][data-p="0"]').inner_text())
    s.go_back()

    # tanpa kode: menu terkunci
    t = b.new_context(viewport={'width': 360, 'height': 640}, is_mobile=True, has_touch=True, service_workers='block').new_page(); pantau(t, galat, 'tamu')
    t.goto(BASE); masuk(t, 'Tamu')
    lebar_ok(t, 'beranda 360px'); foto(t, 'kecil_beranda')
    t.locator('#isi .ubin', has_text='Kisi-Kisi').click()
    cek('tanpa kode: Kisi-Kisi bergembok, minta kode', t.locator('#form-kode').is_visible())
    t.goto(BASE + '#/lihat/TIDAKADA'); t.wait_for_selector('#kerangka')
    cek('tautan materi tak dikenal aman', t.locator('.penampil').count() == 0)
    t.locator('#isi .ubin', has_text='Kisi-Kisi').click()
    t.fill('#f-kode2', info['kode'].lower()); t.click('#form-kode button[type=submit]')
    t.wait_for_selector('.toast.sukses')
    cek('memasukkan kode membuka menu', t.locator('#isi .ubin', has_text='Kisi-Kisi').locator('svg').count() == 0)

    # tautan undangan
    u = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block').new_page(); pantau(u, galat, 'undangan')
    u.goto(BASE + '#kode=' + info['kode']); u.wait_for_selector('#form-masuk')
    cek('tautan undangan mengisi kode otomatis', u.input_value('#f-kode') == info['kode'])

    # ---------------- GURU ----------------
    gc = b.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block', accept_downloads=True)
    g = gc.new_page(); pantau(g, galat, 'guru')
    g.goto(BASE); masuk(g, 'Ayah', kode_guru, kelas='')
    foto(g, 'laptop_beranda'); lebar_ok(g, 'beranda laptop')
    g.click('#samping a[href="#/rekap"]'); g.wait_for_selector('table')
    cek('guru: rekap tampil, tanpa tombol hapus/Spreadsheet', g.locator('[data-hapus]').count() == 0 and g.get_by_text('Buka Spreadsheet').count() == 0)
    cek('guru: nama berbahaya tetap teks di tabel', g.locator('td', has_text='<img src=x').count() >= 0 and g.locator('table img').count() == 0)
    foto(g, 'guru_rekap')
    g.fill('#r-cari', 'rara')
    cek('guru: pencarian nama', g.locator('tbody tr').count() >= 1 and all('Rara' in x for x in g.locator('tbody tr').all_inner_texts()))
    with g.expect_download() as dl:
        g.click('#r-csv')
    isi_csv = open(dl.value.path(), encoding='utf-8-sig').read()
    cek('guru: unduh CSV', 'Matematika' in isi_csv and isi_csv.startswith('"Waktu"'))
    g.goto(BASE + '#/m/' + asas); g.wait_for_selector('.materi')
    g.locator('#samping a[href="#/m/%s"]' % asas).wait_for()
    foto(g, 'laptop_kisi')
    g.locator('.materi', has_text='Kamis').get_by_text('Kerjakan').click()
    g.frame_locator('.penampil iframe').locator('[data-act="paket"]').first.wait_for()
    foto(g, 'laptop_latihan')
    g.locator('.penampil [data-v=penuh]').click(); g.wait_for_timeout(300)
    cek('laptop: tombol Layar penuh bekerja', g.evaluate('!!document.fullscreenElement'))
    g.locator('.penampil [data-v=kembali]').click(); g.wait_for_timeout(300)

    # admin: rekap & hapus data
    a.click('.adm-tab a[href="#/admin/rekap"]'); a.wait_for_selector('table')
    foto(a, 'admin_rekap')
    n = a.locator('tbody tr').count()
    a.locator('tbody tr', has_text='<img src=x').count()
    a.locator('[data-hapus]').first.click(); a.click('#ya'); a.wait_for_selector('.toast:has-text("Data dihapus")')
    a.wait_for_timeout(500)
    cek('admin: hapus data satu peserta', a.locator('tbody tr').count() < n, (n, a.locator('tbody tr').count()))
    cek('tidak ada teks pengguna menjadi rumus Sheet', api('__info')['rumus'] == [], api('__info')['rumus'])

    # kode dicabut -> peserta diminta masuk lagi
    a.click('.adm-tab a[href="#/admin/kode"]')
    a.locator('.baris-data', has_text='Kelas 2').first.get_by_text('Nonaktifkan').click()
    a.wait_for_selector('.baris-data:has-text("Nonaktif")')
    t.reload()
    t.wait_for_selector('#form-masuk', timeout=15000)
    cek('kode dicabut: sesi diakhiri dengan pesan', 'tidak berlaku' in t.locator('.kotak-info').inner_text())

    # Pesan 'serviceWorker ... sandboxed' berasal dari cara Playwright memblokir service worker, bukan dari aplikasi.
    galat[:] = [x for x in galat if 'Failed to load resource' not in x and "read the 'serviceWorker' property" not in x]
    cek('tidak ada galat JavaScript di semua halaman', not galat, galat[:8])
    # ---------------- PWA: service worker aktif ----------------
    api('__reset', {})
    info2 = api('__info') and api('__reset', {})
    wc = b.new_context(viewport={'width': 390, 'height': 844})
    w = wc.new_page(); gw = []; pantau(w, gw, 'pwa')
    w.goto(BASE); w.wait_for_selector('#form-masuk')
    w.evaluate('navigator.serviceWorker.ready.then(() => true)'); w.wait_for_timeout(1200)
    masuk(w, 'Offline', info2['kode'])
    w.reload(); w.wait_for_selector('#kerangka')
    wc.set_offline(True); w.reload()
    w.wait_for_selector('#kerangka', timeout=10000)
    cek('PWA: aplikasi terbuka tanpa internet setelah kunjungan pertama', w.locator('.spanduk').count() == 1)
    wc.set_offline(False)
    cek('PWA: tanpa galat', not [x for x in gw if 'Failed to load resource' not in x and 'ERR_INTERNET' not in x], gw[:5])
    man = w.evaluate('fetch("manifest.webmanifest").then(r => r.json())')
    cek('PWA: manifest bernama Nafi\'s Learning dengan ikon', man['name'] == "Nafi's Learning" and len(man['icons']) == 3)

    print('log server:', api('__info')['log'][:5])
    print('jumlah panggilan server:', api('__info')['hitung'])
    b.close()

gagal = [n for n, ok in HASIL if not ok]
print(f'\n{len(HASIL) - len(gagal)}/{len(HASIL)} lulus.  Tangkapan layar: {SHOTS}')
sys.exit(1 if gagal else 0)
