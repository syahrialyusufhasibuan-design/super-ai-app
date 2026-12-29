// Halaman cadangan situs Tiens. Dipakai rute /api/tiens bila folder tiens-website/
// dan arsip tiens-website.zip tidak ditemukan, misalnya di salinan nexus-100-source
// yang berdiri sendiri. Dengan begitu Studio Website Tiens tetap bisa dibuka dan disunting.
export const NAMA_HALAMAN_CADANGAN = 'index.html';

export const HTML_CADANGAN_TIENS = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TIENS Indonesia | Hidup Sehat, Bisnis Sukses</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #f4f7fb; color: #14213d; }
  main { max-width: 720px; margin: 0 auto; padding: 48px 20px; }
  .kartu { background: #fff; border: 1px solid #d9e2ef; border-radius: 18px; padding: 28px; box-shadow: 0 10px 30px rgba(20, 33, 61, 0.08); }
  h1 { margin: 0 0 8px; font-size: 28px; color: #0b4f9c; }
  .label { display: inline-block; margin-bottom: 16px; padding: 4px 10px; border-radius: 999px; background: #e6f0ff; color: #0b4f9c; font-size: 12px; font-weight: 600; }
  p { line-height: 1.65; }
  code { background: #eef2f8; padding: 2px 6px; border-radius: 5px; font-size: 13px; }
  ol { line-height: 1.8; padding-left: 20px; }
</style>
</head>
<body>
<main>
  <div class="kartu">
    <span class="label">Halaman cadangan</span>
    <h1>TIENS Indonesia</h1>
    <p>Folder <code>tiens-website/</code> dan arsip <code>tiens-website.zip</code> belum tersedia di server ini. Halaman ini adalah halaman cadangan agar Studio Website Tiens tetap bisa dibuka dan disunting.</p>
    <p>Untuk memulihkan situs lengkap:</p>
    <ol>
      <li>Salin <code>tiens-website.zip</code> ke akar proyek, atau salin folder <code>tiens-website/</code> dari mesin lama.</li>
      <li>Jalankan <code>node scripts/siapkan-tiens.mjs</code>.</li>
      <li>Muat ulang Studio Website Tiens.</li>
    </ol>
    <p>Selama situs lengkap belum dipulihkan, perubahan dari penyunting hanya disimpan di peramban.</p>
  </div>
</main>
</body>
</html>
`;
