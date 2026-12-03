/* Server uji lokal: melayani docs/ dan menjalankan Code.gs (dengan Google tiruan) di /exec. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { buatDunia } = require('./mock-google');

const PORT = Number(process.env.PORT || 8765);
const ROOT = path.join(__dirname, '..', 'docs');
const TIPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain' };
let dunia, kontrol;
function reset(opsi = {}) {
  dunia = buatDunia(opsi);
  dunia.gas.setup();
  kontrol = { jeda: Number(opsi.jeda || 0), gagal: 0, hitung: {} };
}
reset();
const info = () => {
  const admin = dunia.panggil('adminLogin', { sandi: dunia.sandiDariLog() });
  const data = dunia.panggil('adminData', {}, admin.data.token).data;
  return { sandi: dunia.sandiDariLog(), kode: data.kode[0].kode, menu: data.menu };
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let body = [];
  req.on('data', (c) => body.push(c));
  req.on('end', () => {
    body = Buffer.concat(body).toString('utf8');
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(o)); };
    if (url.pathname === '/__reset') { reset(body ? JSON.parse(body) : {}); return json(info()); }
    if (url.pathname === '/__kontrol') { Object.assign(kontrol, JSON.parse(body || '{}')); return json(kontrol); }
    if (url.pathname === '/__info') return json({ hitung: kontrol.hitung, rumus: dunia.dunia.rumus, log: dunia.dunia.log.filter((l) => /^(ERROR|WARN)/.test(l)) });
    if (url.pathname === '/__sheet') { const b = [...dunia.dunia.sheets.values()][0]; return json(b.getSheetByName(url.searchParams.get('n')).rows); }
    if (url.pathname === '/exec') {
      let aksi = '?';
      try { aksi = JSON.parse(body).action; } catch (e) {}
      kontrol.hitung[aksi] = (kontrol.hitung[aksi] || 0) + 1;
      if (kontrol.gagal > 0) { kontrol.gagal--; req.socket.destroy(); return; }
      return setTimeout(() => json(dunia.post(body)), kontrol.jeda);
    }
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    if (p === '/config.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return res.end("window.NL_CONFIG={API_URL:'/exec'};"); }
    const f = path.join(ROOT, path.normalize(p));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
    let isi = fs.readFileSync(f);
    const h = { 'content-type': (TIPE[path.extname(f)] || 'application/octet-stream') + (/\.(html|js|css)$/.test(f) ? '; charset=utf-8' : '') };
    if (/\.(html|js|css|webmanifest)$/.test(f) && /gzip/.test(req.headers['accept-encoding'] || '')) { isi = zlib.gzipSync(isi); h['content-encoding'] = 'gzip'; }
    res.writeHead(200, h);
    res.end(isi);
  });
}).listen(PORT, () => console.log('http://localhost:' + PORT));
