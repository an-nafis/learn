# Nafi's Learning 🦉

Aplikasi belajar ringan untuk anak: latihan soal HTML, kisi-kisi, dan materi. Tanpa daftar akun, cukup nama panggilan dan (bila perlu) kode akses.

| Bagian | Isi | Dijalankan di |
|---|---|---|
| `docs/` | Tampilan aplikasi (HTML, CSS, JavaScript tanpa framework) | GitHub Pages |
| `apps-script/` | Server: `Code.gs`, `appsscript.json` | Google Apps Script |
| Data | Spreadsheet (menu, materi, kode, peserta, nilai) | Google Sheet |
| Berkas | File latihan dan dokumen | Google Drive |
| `tests/` | Uji otomatis dengan layanan Google tiruan | Komputer pengembang |

## Pasang
Ikuti **Panduan Pemasangan** (PDF dalam paket). Ringkasnya:
1. Tempel `apps-script/Code.gs` ke proyek Apps Script, jalankan `setup()`, lalu `ujiSistem()`.
2. Deploy sebagai Web app (Execute as: **Me**, Who has access: **Anyone**).
3. Tempel alamat `/exec` ke `docs/config.js`.
4. Aktifkan GitHub Pages: branch `main`, folder `/docs`.

> Jangan unggah file soal atau materi ke repository ini. Unggah lewat Panel Admin agar tersimpan di Drive dan terlindung kode akses.

## Memperbarui
- Server: `Deploy → Manage deployments → Edit → Version: New version → Deploy` (alamat tetap).
- Tampilan: unggah file baru ke GitHub, lalu naikkan `VERSI` di `docs/sw.js`.

## Uji (opsional)
```bash
node --test tests/server.test.js                       # server (Node 18+)
node tests/serve.js &                                   # server uji lokal
python3 tests/e2e.py  /path/ke/folder-file-latihan      # peramban (butuh Playwright)
python3 tests/kualitas.py /path/ke/folder-file-latihan  # kecepatan & aksesibilitas
python3 tests/lintas_asal.py /path/ke/satu-file.html    # permintaan lintas-asal
```
Uji peramban dirancang untuk empat file latihan ASAS (Senin–Kamis).
