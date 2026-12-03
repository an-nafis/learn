"""Meniru perilaku jaringan Apps Script: asal berbeda, POST dijawab 302 ke host lain, preflight ditolak."""
import json, sys, threading, uuid, urllib.request, base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8765/'
simpanan, preflight = {}, []
class Gas(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_OPTIONS(self): preflight.append(self.path); self.send_response(405); self.end_headers()
    def do_POST(self):
        body = self.rfile.read(int(self.headers['content-length']))
        k = uuid.uuid4().hex
        simpanan[k] = urllib.request.urlopen(urllib.request.Request(BASE + 'exec', data=body)).read()
        self.send_response(302); self.send_header('Access-Control-Allow-Origin', '*'); self.send_header('Location', f'http://127.0.0.1:8767/echo?k={k}'); self.end_headers()
class Isi(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        data = simpanan.pop(self.path.split('k=')[1])
        self.send_response(200); self.send_header('Access-Control-Allow-Origin', '*'); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)
for port, h in ((8766, Gas), (8767, Isi)):
    threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', port), h).serve_forever, daemon=True).start()

def api(path, body=None):
    return json.loads(urllib.request.urlopen(urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None)).read())
info = api('__reset', {})
gas = lambda a, d, t='': api('exec', {'action': a, 'data': d, 'token': t})
adm = gas('adminLogin', {'sandi': info['sandi']})['data']['token']
asas = [m for m in info['menu'] if m['judul'].startswith('ASAS')][0]['id']
html = open(sys.argv[1], 'rb').read()
gas('materialSave', {'judul': 'Rabu', 'menu': asas, 'sumber': 'latihan', 'berkas': {'nama': 'r.html', 'base64': base64.b64encode(html).decode()}}, adm)
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(service_workers='block', viewport={'width': 390, 'height': 844})
    c.route('**/config.js', lambda r: r.fulfill(body="window.NL_CONFIG={API_URL:'http://127.0.0.1:8766/exec'}", content_type='text/javascript'))
    pg = c.new_page(); gagal = []
    pg.on('console', lambda m: gagal.append(m.text) if 'CORS' in m.text else None)
    pg.goto(BASE); pg.fill('#f-nama', 'Lintas'); pg.fill('#f-kode', info['kode']); pg.check('input[name=setuju]'); pg.click('button[type=submit]'); pg.wait_for_selector('.spanduk')
    pg.goto(BASE + '#/m/' + asas); pg.locator('.materi').get_by_text('Kerjakan').click()
    f = pg.frame_locator('.penampil iframe'); f.locator('[data-act="paket"][data-p="0"]').click(); f.locator('[data-act="pick"][data-k="0"]').click(); pg.wait_for_timeout(300)
    # tutup halaman mendadak: kiriman "keepalive" harus tetap sampai
    pg.evaluate("Object.defineProperty(document,'hidden',{get:()=>true,configurable:true}); document.dispatchEvent(new Event('visibilitychange'))")
    pg.wait_for_timeout(1500)
    rows = api('__sheet?n=Hasil')
    ok = len(rows) == 2 and not preflight and not gagal
    print('LULUS' if ok else 'GAGAL', 'lintas-asal + pengalihan 302: masuk, ambil latihan, simpan nilai; preflight:', len(preflight), 'baris hasil:', len(rows) - 1, gagal[:2])
    b.close()
sys.exit(0 if ok else 1)
