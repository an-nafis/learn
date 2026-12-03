"""Kecepatan di HP murah + jaringan lambat, aksesibilitas (axe-core), dan skenario ekstrem."""
import json, os, glob, sys, time, base64, urllib.request
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE', 'http://localhost:8765/')
AXE = os.environ.get('AXE', '')
MATERI = sys.argv[1]
HASIL = []
def api(path, body=None):
    return json.loads(urllib.request.urlopen(urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None)).read())
def gas(action, data=None, token=''):
    return api('exec', {'action': action, 'data': data or {}, 'token': token})
def cek(n, ok, info=''):
    HASIL.append(ok); print(('LULUS ' if ok else 'GAGAL ') + n + ('' if ok else '  -> ' + str(info)))

def siapkan(**opsi):
    info = api('__reset', opsi)
    adm = gas('adminLogin', {'sandi': info['sandi']})['data']['token']
    asas = [m for m in info['menu'] if m['judul'].startswith('ASAS')][0]['id']
    for f in sorted(glob.glob(MATERI + '/*.html')):
        r = gas('materialSave', {'judul': os.path.basename(f)[:-5].replace('_', ' '), 'menu': asas, 'sumber': 'latihan', 'berkas': {'nama': os.path.basename(f), 'base64': base64.b64encode(open(f, 'rb').read()).decode()}}, adm)
        assert r['ok'], r
    return info, adm, asas

def lambat(ctx, page):
    s = ctx.new_cdp_session(page)
    s.send('Network.enable')
    # sekitar "3G cepat / 4G lemah": 1,6 Mbps turun, latensi 150 ms; CPU 4x lebih lambat
    s.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 150, 'downloadThroughput': 200_000, 'uploadThroughput': 94_000})
    s.send('Emulation.setCPUThrottlingRate', {'rate': 4})

def masuk(pg, nama, kode):
    pg.fill('#f-nama', nama); pg.fill('#f-kode', kode); pg.check('input[name=setuju]'); pg.click('button[type=submit]'); pg.wait_for_selector('.spanduk', timeout=30000)

info, adm, asas = siapkan()
api('__kontrol', {'jeda': 1500})          # meniru jeda Apps Script ~1,5 detik
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 360, 'height': 740}, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); galat = []
    pg.on('pageerror', lambda e: galat.append(str(e)) if "read the 'serviceWorker' property" not in str(e) else None)
    lambat(ctx, pg)
    total = {'n': 0, 'byte': 0}
    cdp = ctx.new_cdp_session(pg); cdp.send('Network.enable')
    cdp.on('Network.loadingFinished', lambda e: total.update(n=total['n'] + 1, byte=total['byte'] + e['encodedDataLength']))
    t = time.time(); pg.goto(BASE); pg.wait_for_selector('#form-masuk'); t1 = time.time() - t
    pg.wait_for_load_state('networkidle')
    print(f'   kunjungan pertama: layar masuk {t1:.1f} dtk, {total["n"]} berkas, {total["byte"]/1024:.0f} KB')
    cek('kunjungan pertama di jaringan lambat < 4 dtk', t1 < 4, t1)
    masuk(pg, 'Rara', info['kode'])
    pg.evaluate('navigator.serviceWorker.ready.then(()=>true)'); pg.wait_for_timeout(2500)
    t = time.time(); pg.reload(); pg.wait_for_selector('.spanduk'); t2 = time.time() - t
    print(f'   buka ulang (sudah masuk): {t2:.2f} dtk')
    cek('buka ulang < 1,5 dtk walau server lambat', t2 < 1.5, t2)
    t = time.time(); pg.goto(BASE + '#/m/' + asas); pg.wait_for_selector('.materi'); t3 = time.time() - t
    cek('pindah menu seketika (< 0,6 dtk)', t3 < 0.6, t3); print(f'   pindah menu: {t3:.2f} dtk')
    # latihan pertama kali (belum sempat diunduh di belakang layar)
    t = time.time(); pg.locator('.materi').first.get_by_text('Kerjakan').click()
    pg.frame_locator('.penampil iframe').locator('[data-act="paket"]').first.wait_for(timeout=30000); t4 = time.time() - t
    print(f'   buka latihan pertama kali: {t4:.1f} dtk (termasuk jeda server 1,5 dtk)')
    pg.go_back(); pg.wait_for_timeout(14000)
    siap = pg.evaluate('caches.open("nl-materi").then(c => c.keys()).then(k => k.length)')
    cek('latihan lain diunduh di belakang layar', siap == 4, siap)
    t = time.time(); pg.locator('.materi').nth(2).get_by_text('Kerjakan').click()
    pg.frame_locator('.penampil iframe').locator('[data-act="paket"]').first.wait_for(); t5 = time.time() - t
    print(f'   buka latihan yang sudah tersimpan: {t5:.2f} dtk')
    cek('latihan tersimpan terbuka < 1,5 dtk (CPU 4x lambat)', t5 < 1.5, t5)
    # ketuk jawaban terasa seketika
    f = pg.frame_locator('.penampil iframe'); f.locator('[data-act="paket"][data-p="0"]').click()
    t = time.time(); f.locator('[data-act="pick"][data-k="0"]').click(); f.locator('.fb').wait_for(); t6 = time.time() - t
    cek('ketukan jawaban ditanggapi < 0,8 dtk', t6 < 0.8, t6)
    pg.go_back(); pg.wait_for_timeout(500)
    cek('tanpa galat saat jaringan lambat', not galat, galat)
    ctx.close()

    # ---------- aksesibilitas ----------
    api('__kontrol', {'jeda': 0})
    if AXE:
        kode_guru = gas('codeCreate', {'label': 'Guru', 'peran': 'guru', 'menu': ['*'], 'pantau': ['*']}, adm)['data']['kode']
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', reduced_motion='reduce')
        pg = ctx.new_page()
        def axe(nama):
            pg.wait_for_timeout(300)
            pg.add_script_tag(path=AXE) if not pg.evaluate('!!window.axe') else None
            v = pg.evaluate('axe.run(document, {iframes:false, runOnly:["wcag2a","wcag2aa"]}).then(r => r.violations.map(v => [v.id, v.impact, v.nodes.slice(0,3).map(n => n.target.join(" ")+" :: "+(n.any[0]?n.any[0].message:"")).join(" | ")]))')
            cek('aksesibilitas ' + nama, not v, json.dumps(v)[:900])
        pg.goto(BASE); pg.wait_for_selector('#form-masuk'); axe('masuk')
        masuk(pg, 'Bu Guru', kode_guru); axe('beranda')
        pg.click('[data-act=laci]'); pg.wait_for_timeout(300); axe('laci menu'); pg.keyboard.press('Escape')
        pg.locator('#isi .ubin', has_text='Kisi-Kisi').click(); axe('panel membesar'); pg.keyboard.press('Escape')
        cek('tombol Esc menutup panel', pg.locator('.tirai').count() == 0)
        pg.goto(BASE + '#/m/' + asas); pg.wait_for_selector('.materi'); axe('daftar materi')
        pg.goto(BASE + '#/rekap'); pg.wait_for_selector('.statistik'); axe('rekap')
        pg.goto(BASE + '#/admin'); pg.wait_for_selector('#form-admin'); axe('login admin')
        pg.fill('#f-sandi', info['sandi']); pg.click('button[type=submit]'); pg.wait_for_selector('.adm-tab'); axe('admin menu')
        pg.get_by_text('+ Tambah menu').click(); axe('admin form menu'); pg.keyboard.press('Escape')
        pg.goto(BASE + '#/admin/materi'); pg.wait_for_selector('#s-menu'); axe('admin materi'); pg.get_by_text('+ Tambah materi').click(); axe('admin form materi'); pg.keyboard.press('Escape')
        pg.goto(BASE + '#/admin/kode'); pg.wait_for_selector('.kode-besar'); axe('admin kode')
        pg.goto(BASE + '#/admin/atur'); pg.wait_for_selector('#fa'); axe('admin pengaturan')
        d = pg.evaluate('({s: document.documentElement.scrollWidth, w: innerWidth})'); cek('admin di HP tanpa gulir menyamping', d['s'] <= d['w'], d)
        ctx.close()

    # ---------- skenario ekstrem ----------
    ctx = b.new_context(viewport={'width': 320, 'height': 568}, service_workers='block')
    pg = ctx.new_page(); galat = []; pg.on('pageerror', lambda e: galat.append(str(e)) if "read the 'serviceWorker' property" not in str(e) else None)
    pg.add_init_script('Storage.prototype.setItem = function(){ throw new DOMException("penuh","QuotaExceededError") }')
    pg.goto(BASE); masuk(pg, 'Namayangsangatpanjangsekaliabcdefgh', info['kode'])
    d = pg.evaluate('({s: document.documentElement.scrollWidth, w: innerWidth})'); cek('layar 320px + nama sangat panjang tidak meluber', d['s'] <= d['w'], d)
    pg.locator('#isi .ubin', has_text='Kisi-Kisi').click(); pg.locator('.modal .ubin').click(); pg.wait_for_selector('.materi')
    pg.locator('.materi').first.get_by_text('Kerjakan').click(); fr = pg.frame_locator('.penampil iframe'); fr.locator('[data-act="paket"][data-p="0"]').click(); fr.locator('[data-act="pick"][data-k="0"]').click()
    cek('penyimpanan perangkat penuh/diblokir: tetap bisa belajar', fr.locator('.fb').count() == 1 and not galat, galat)
    ctx.close()

    # ketuk ganda / bolak-balik cepat
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    pg = ctx.new_page(); galat = []; pg.on('pageerror', lambda e: galat.append(str(e)) if "read the 'serviceWorker' property" not in str(e) else None)
    pg.goto(BASE); api('__kontrol', {'jeda': 800})
    pg.fill('#f-nama', 'Cepat'); pg.fill('#f-kode', info['kode']); pg.check('input[name=setuju]')
    sebelum = len(api('__sheet?n=Peserta'))
    pg.dblclick('button[type=submit]'); pg.keyboard.press('Enter'); pg.wait_for_selector('.spanduk'); pg.wait_for_timeout(1200)
    cek('ketuk ganda tombol masuk hanya membuat 1 peserta', len(api('__sheet?n=Peserta')) == sebelum + 1, len(api('__sheet?n=Peserta')) - sebelum)
    pg.goto(BASE + '#/m/' + asas); pg.wait_for_selector('.materi')
    for i in range(6):
        pg.locator('.materi').nth(i % 4).get_by_text('Kerjakan').click(); pg.wait_for_timeout(60); pg.go_back(); pg.wait_for_timeout(60)
    pg.wait_for_timeout(2500)
    cek('buka-tutup latihan cepat: tidak ada penampil tertinggal / galat', pg.locator('.penampil').count() == 0 and not galat, (pg.locator('.penampil').count(), galat))
    api('__kontrol', {'jeda': 0, 'gagal': 9})
    pg.goto(BASE + '#/'); pg.reload(); pg.wait_for_selector('.spanduk')
    cek('server mati total: aplikasi tetap tampil dari simpanan', pg.locator('#isi .ubin').count() >= 1)
    api('__kontrol', {'gagal': 0})
    ctx.close()
    b.close()
print(f'\n{sum(HASIL)}/{len(HASIL)} lulus')
sys.exit(0 if all(HASIL) else 1)
