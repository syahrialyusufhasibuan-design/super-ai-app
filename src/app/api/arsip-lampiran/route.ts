import { NextResponse } from 'next/server';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { cariIsiArsip } from '@/lib/arsip-cari';

/** Folder hasil ekstrak empat zip lampiran di akar proyek. */
const ARSIP = [
  { id: 'cdocx', label: 'cdocx' },
  { id: 'Qoder', label: 'Qoder' },
  { id: 'Gameku_Retro_SNES', label: 'Gameku Retro SNES' },
  { id: 'tekken-3-recompiled-2-1', label: 'Tekken 3 Recompiled' },
] as const;

interface BerkasArsip {
  path: string;
  size: number;
}

interface HasilArsip {
  id: string;
  label: string;
  folder: string;
  ada: boolean;
  totalBerkas: number;
  totalByte: number;
  berkas: BerkasArsip[];
}

const LEWATI = new Set(['node_modules', '.git', '.next']);
const BATAS_BERKAS = 5000;

async function kumpulkanBerkas(dir: string, prefix = '', hasil: BerkasArsip[] = []): Promise<BerkasArsip[]> {
  if (hasil.length >= BATAS_BERKAS) return hasil;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return hasil;
  }
  for (const entry of entries) {
    if (hasil.length >= BATAS_BERKAS) break;
    if (LEWATI.has(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await kumpulkanBerkas(full, rel, hasil);
    } else if (entry.isFile()) {
      try {
        const info = await stat(full);
        hasil.push({ path: rel, size: info.size });
      } catch { /* berkas hilang saat dibaca */ }
    }
  }
  return hasil;
}

export async function GET(request: Request) {
  const root = process.cwd();
  const url = new URL(request.url);
  const id = url.searchParams.get('id') ?? url.searchParams.get('folder');
  const q = url.searchParams.get('q') ?? url.searchParams.get('query') ?? url.searchParams.get('kata') ?? url.searchParams.get('cari');
  if (q && q.trim()) {
    const folderCari = id && id.trim() ? id : 'semua';
    try {
      const hasil = await cariIsiArsip(folderCari, q);
      return NextResponse.json(
        { hasil, results: hasil, pencarian: hasil, matches: hasil, items: hasil, total: hasil.length },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    } catch {
      return NextResponse.json({ error: 'Pencarian gagal.' }, { status: 500 });
    }
  }
  const pilihan = id ? ARSIP.filter((item) => item.id === id) : ARSIP;
  if (id && pilihan.length === 0) {
    return NextResponse.json({ error: 'Folder arsip tidak dikenal.' }, { status: 400 });
  }
  const arsip: HasilArsip[] = [];
  for (const item of pilihan) {
    const folder = path.join(root, item.id);
    let ada = false;
    try {
      ada = (await stat(folder)).isDirectory();
    } catch { /* folder belum diekstrak */ }
    const berkas = ada ? await kumpulkanBerkas(folder) : [];
    berkas.sort((a, b) => a.path.localeCompare(b.path));
    arsip.push({
      id: item.id,
      label: item.label,
      folder: item.id,
      ada,
      totalBerkas: berkas.length,
      totalByte: berkas.reduce((n, f) => n + f.size, 0),
      berkas,
    });
  }
  return NextResponse.json({ arsip });
}
