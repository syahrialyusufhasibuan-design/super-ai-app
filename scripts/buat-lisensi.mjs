// Buat kode lisensi Pro setelah pembayaran pelanggan diterima.
// Contoh:
//   node scripts/buat-lisensi.mjs --nama "Budi Santoso" --bulan 1
//   node scripts/buat-lisensi.mjs --nama "Budi Santoso" --sampai 2027-12-31
// Set PRO_LICENSE_SECRET di .env (server dan skrip harus memakai rahasia yang sama).
import { createLicenseCode } from '../src/lib/license-server.ts';

function arg(nama) {
  const i = process.argv.indexOf(`--${nama}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  const pref = process.argv.find((a) => a.startsWith(`--${nama}=`));
  return pref ? pref.slice(nama.length + 3) : '';
}

const nama = arg('nama') || arg('email') || arg('sub');
if (!nama) {
  console.error('Pemakaian: node scripts/buat-lisensi.mjs --nama "Nama Pelanggan" [--bulan 1 | --sampai YYYY-MM-DD]');
  process.exit(1);
}
const bulan = Number(arg('bulan') || 1);
const sampai = arg('sampai') || '';

try {
  const { code, payload } = createLicenseCode({ name: nama, months: Number.isFinite(bulan) && bulan > 0 ? bulan : 1, expiresAt: sampai || undefined });
  console.log(`Pelanggan : ${payload.sub}`);
  console.log(`Berlaku   : s.d. ${payload.exp} (23:59 UTC)`);
  console.log(`Kode      : ${code}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
