// Siapkan HTTPS lokal untuk pengujian PWA dari HP di jaringan yang sama.
// Jalankan: node scripts/setup-local-https.mjs
// Ini hanya untuk pengujian lokal. Sertifikat ini tidak dipercaya sistem secara otomatis.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const httpsDir = path.join(root, '.superai-https');
mkdirSync(httpsDir, { recursive: true });
const certPath = path.join(httpsDir, 'cert.pem');
const keyPath = path.join(httpsDir, 'key.pem');

if (!existsSync(certPath) || !existsSync(keyPath)) {
  console.log('Membuat sertifikat self-signed lokal...');
  try {
    execSync(
      `openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 365 -subj '/CN=localhost' -keyout ${keyPath} -out ${certPath}`,
      { stdio: 'pipe' },
    );
  } catch (error) {
    console.error('Gagal membuat sertifikat:', error.message);
    process.exit(1);
  }
}

const nets = require('os').networkInterfaces();
const localIps = [];
for (const iface of Object.values(nets)) {
  for (const addr of iface) {
    if (addr.family === 'IPv4' && !addr.internal) localIps.push(addr.address);
  }
}

console.log('Folder sertifikat: ' + httpsDir);
console.log('');
console.log('Alamat PC (IPv4 non-lokal):');
for (const ip of localIps) {
  console.log('- ' + ip);
}
console.log('');
console.log('Saran akses dari HP di jaringan yang sama:');
console.log('  https://192.168.100.8:3000');
console.log('');
console.log('Catatan penting:');
console.log('  - HP dan PC harus dalam satu jaringan WiFi/router yang sama.');
console.log('  - HP mungkin menampilkan peringatan sertifikat karena ini self-signed.');
console.log('  - PWA umumnya hanya bisa dipasang lewat HTTPS yang dipercaya.');
console.log('  - Untuk tes pemasangan nyata, publikasi Netlify dari aplikasi lebih mudah.');
console.log('  - Jalankan HTTPS lokal pakai perintah (contoh):');
console.log('      node scripts/serve-local-https.mjs');
