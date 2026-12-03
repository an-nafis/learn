/* Tiruan layanan Google Apps Script untuk menguji Code.gs di Node.
 * Meniru perilaku penting: batas 100 KB per nilai cache, awalan tanda kutip pada sel,
 * teks yang tampak seperti angka/tanggal berubah bila selnya bukan format teks. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function buatDunia(opsi = {}) {
  const dunia = { sheets: new Map(), files: new Map(), folders: new Map(), cache: new Map(), props: new Map(), log: [], rumus: [], now: null, kunciDipegang: 0, bacaSheet: 0, tolakBerbagi: !!opsi.tolakBerbagi };
  const signed = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
  const unsigned = (arr) => Buffer.from(arr.map((b) => (b + 256) % 256));

  class Range {
    constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error('Range tidak valid ' + [r, c, nr, nc]); if (r + nr - 1 > sh.maxRows) throw new Error('Range melewati batas baris'); }
    getValues() { dunia.bacaSheet++; const out = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh.get(this.r + i, this.c + j)); out.push(row); } return out; }
    setValues(v) {
      if (v.length !== this.nr || v.some((x) => x.length !== this.nc)) throw new Error('Ukuran data tidak cocok dengan range');
      v.forEach((row, i) => row.forEach((x, j) => {
        const fmt = this.sh.fmt.get((this.r + i) + ':' + (this.c + j));
        let val = x;
        if (typeof x === 'string') {
          if (x.startsWith("'")) val = x.slice(1);
          else if (x.startsWith('=')) { dunia.rumus.push(x); val = '#RUMUS'; }
          else if (fmt !== '@' && /^-?\d+(\.\d+)?$/.test(x)) val = Number(x);
          else if (fmt !== '@' && /^\d{1,4}[\/-]\d{1,2}([\/-]\d{1,4})?$/.test(x)) val = new Date();
          if (val.length > 50000) throw new Error('Isi sel melebihi 50.000 karakter');
        }
        this.sh.set(this.r + i, this.c + j, val);
      }));
      return this;
    }
    setNumberFormats(f) { f.forEach((row, i) => row.forEach((x, j) => this.sh.fmt.set((this.r + i) + ':' + (this.c + j), x))); return this; }
    setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; }
    clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.set(this.r + i, this.c + j, ''); return this; }
    getRow() { return this.r; }
    createTextFinder(text) {
      const self = this;
      return { matchEntireCell() { return this; }, matchCase() { return this; }, findNext() { for (let i = 0; i < self.nr; i++) if (String(self.sh.get(self.r + i, self.c)) === text) return new Range(self.sh, self.r + i, self.c, 1, 1); return null; } };
    }
  }
  class Sheet {
    constructor(name) { this.name = name; this.rows = []; this.maxRows = opsi.maxRows || 1000; this.fmt = new Map(); }
    get(r, c) { const row = this.rows[r - 1]; return row && row[c - 1] !== undefined ? row[c - 1] : ''; }
    set(r, c, v) { while (this.rows.length < r) this.rows.push([]); this.rows[r - 1][c - 1] = v; }
    getName() { return this.name; }
    getLastRow() { for (let i = this.rows.length - 1; i >= 0; i--) if (this.rows[i].some((x) => x !== '' && x !== undefined)) return i + 1; return 0; }
    getMaxRows() { return this.maxRows; }
    insertRowsAfter(_, n) { this.maxRows += n; }
    getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
    deleteRow(r) { this.rows.splice(r - 1, 1); const f = new Map(); for (const [k, v] of this.fmt) { const [a, b] = k.split(':').map(Number); if (a < r) f.set(k, v); else if (a > r) f.set((a - 1) + ':' + b, v); } this.fmt = f; this.maxRows--; }
    setFrozenRows() {}
  }
  class Book {
    constructor(name) { this.id = 'SS' + crypto.randomBytes(6).toString('hex'); this.list = [new Sheet('Sheet1')]; this.name = name; }
    getId() { return this.id; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
    getSheetByName(n) { return this.list.find((s) => s.name === n) || null; }
    insertSheet(n) { const s = new Sheet(n); this.list.push(s); return s; }
    getSheets() { return this.list.slice(); }
    deleteSheet(s) { this.list = this.list.filter((x) => x !== s); }
    setSpreadsheetTimeZone() {}
  }
  const blob = (data, mime, name) => {
    const buf = Buffer.isBuffer(data) ? data : typeof data === 'string' ? Buffer.from(data, 'utf8') : unsigned(data);
    return { buf, getBytes: () => signed(buf), getDataAsString: () => buf.toString('utf8'), getContentType: () => mime || 'application/octet-stream', getName: () => name };
  };
  class File {
    constructor(b) { this.id = 'F' + crypto.randomBytes(8).toString('hex'); this.blob = b; this.trashed = false; this.shared = false; }
    getId() { return this.id; } getBlob() { return this.blob; } getName() { return this.blob.getName(); }
    isTrashed() { return this.trashed; } setTrashed(v) { this.trashed = v; }
    setSharing() { if (dunia.tolakBerbagi) throw new Error('Sharing ditolak kebijakan domain'); this.shared = true; }
  }
  class Folder {
    constructor(name) { this.id = 'D' + crypto.randomBytes(6).toString('hex'); this.name = name; }
    getId() { return this.id; } getUrl() { return 'https://drive.google.com/drive/folders/' + this.id; }
    createFile(b) { const f = new File(b); dunia.files.set(f.id, f); return f; }
  }

  const sandbox = {
    console: { log: (...a) => dunia.log.push(a.join(' ')), warn: (...a) => dunia.log.push('WARN ' + a.join(' ')), error: (...a) => dunia.log.push('ERROR ' + a.join(' ')) },
    Logger: { log: (m) => dunia.log.push(String(m)) },
    SpreadsheetApp: {
      create: (n) => { const b = new Book(n); dunia.sheets.set(b.id, b); return b; },
      openById: (id) => { const b = dunia.sheets.get(id); if (!b) throw new Error('Spreadsheet tidak ada'); return b; },
      flush() {},
    },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'link' }, Permission: { VIEW: 'view' },
      createFolder: (n) => { const f = new Folder(n); dunia.folders.set(f.id, f); return f; },
      getFolderById: (id) => { const f = dunia.folders.get(id); if (!f) throw new Error('Folder tidak ada'); return f; },
      getFileById: (id) => { const f = dunia.files.get(id); if (!f) throw new Error('File tidak ada'); return f; },
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (dunia.props.has(k) ? dunia.props.get(k) : null), setProperty: (k, v) => dunia.props.set(k, String(v)), deleteProperty: (k) => dunia.props.delete(k) }) },
    CacheService: {
      getScriptCache: () => {
        const sekarang = () => dunia.now || Date.now();
        const get = (k) => { const e = dunia.cache.get(k); if (!e) return null; if (e.exp < sekarang()) { dunia.cache.delete(k); return null; } return e.v; };
        const put = (k, v, ttl = 600) => { if (Buffer.byteLength(String(v)) > 100 * 1024) throw new Error('Argument too large: value'); if (k.length > 250) throw new Error('kunci terlalu panjang'); if (ttl > 21600) throw new Error('ttl > 6 jam'); dunia.cache.set(k, { v: String(v), exp: sekarang() + ttl * 1000 }); };
        return { get, put, remove: (k) => dunia.cache.delete(k), getAll: (keys) => { const o = {}; keys.forEach((k) => { const v = get(k); if (v !== null) o[k] = v; }); return o; }, putAll: (o, ttl) => Object.entries(o).forEach(([k, v]) => put(k, v, ttl)) };
      },
    },
    LockService: { getScriptLock: () => ({ waitLock() { if (dunia.kunciSibuk) throw new Error('timeout'); if (dunia.kunciDipegang) throw new Error('kunci bersarang'); dunia.kunciDipegang++; }, releaseLock() { dunia.kunciDipegang--; } }) },
    Utilities: {
      Charset: { UTF_8: 'utf8' }, DigestAlgorithm: { SHA_256: 'sha256' },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, f) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value])); return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second); },
      computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', k).update(v, 'utf8').digest()),
      computeDigest: (_, v) => signed(crypto.createHash('sha256').update(v, 'utf8').digest()),
      base64Encode: (x) => (typeof x === 'string' ? Buffer.from(x, 'utf8') : unsigned(x)).toString('base64'),
      base64EncodeWebSafe: (x) => (typeof x === 'string' ? Buffer.from(x, 'utf8') : unsigned(x)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: (s) => { if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('base64 tidak valid'); return signed(Buffer.from(s, 'base64')); },
      base64DecodeWebSafe: (s) => signed(Buffer.from(s, 'base64url')),
      newBlob: (d, m, n) => blob(d, m, n),
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    HtmlService: { createHtmlOutput: (h) => ({ html: h, setTitle() { return this; }, addMetaTag() { return this; } }) },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TIRUAN/exec' }) },
  };
  vm.createContext(sandbox);
  const kode = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
  vm.runInContext(kode, sandbox, { filename: 'Code.gs' });

  // Setiap permintaan web = eksekusi baru: variabel global (cache objek buku) direset.
  const post = (body) => {
    sandbox._buku = null;
    const out = sandbox.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } });
    return JSON.parse(out.text);
  };
  const panggil = (action, data, token) => post({ action, data, token });
  const sandiDariLog = () => { const m = dunia.log.map((l) => l.match(/SANDI ADMIN[^:]*: (\S+)/)).filter(Boolean).pop(); return m && m[1]; };
  return { dunia, gas: sandbox, post, panggil, sandiDariLog };
}

module.exports = { buatDunia };
