'use client';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Blocks,
  Check,
  ChevronsUp,
  Copy,
  Download,
  FlaskConical,
  History,
  Loader2,
  Monitor,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Wand2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { streamChat } from '@/lib/client';
import { takeHandoff } from '@/lib/design-store';
import { auditHtml, auditToPrompt, QualityAudit } from '@/lib/quality-audit';

import {
  appTitle,
  appSpecOrNull,
  clearAppData,
  extractFragment,
  extractHtml,
  lintHtml,
  loadAppData,
  loadApps,
  removeApp,
  repairRegexEscapes,
  saveApp,
  trimHistory,
  withRevision,
  writeAppData,
  type AppProject,
  type AppRevision,
  type AppSeed,
} from '@/lib/apps';
import { makePreviewDoc, openBridge } from '@/lib/app-bridge';
import { downloadPwaZip } from '@/lib/pwa-export';
import { publishPwa, type PublishResult } from '@/lib/publish';
import PublishPanel from './PublishPanel';
import { downloadReport, parseProjectJson, readProjectFile, safeFileName, uniqueProjectId } from '@/lib/file-io';
import { qaToPrompt, runMobileAudit, runQa, summarize, type QaReport } from '@/lib/app-qa';
import { AI_APP_TEMPLATES, TEMPLATES, WEBSITE_TEMPLATES, withTemplate } from '@/lib/templates';
import { READY_TEMPLATES, type ReadyTemplate } from '@/lib/ready-templates';
import { defaultSpec, failedSpecChecks, MAX_SPEC_REPAIRS, normalizeSpec, planSpecRepair, resolveAppSpec, runSpecChecks, SPEC_PROMPT, specToPrompt, type AppSpec, type SpecCheckResult } from '@/lib/app-contract';
import { usePromptSeed } from '@/lib/hooks';
import { useWorkspaceAiAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import { useStudioSendResult } from './SendToServiceBar';
import { useStudioUndo } from '@/lib/studio-undo';
import type { PromptSeed, Settings } from '@/lib/types';

type Turn = { role: 'user' | 'assistant'; content: string };
type Log = { level: string; text: string; at: number };

const WEBSITE_IDEAS = [
  'Landing page produk SaaS: hero, fitur, harga, testimoni, CTA, footer, responsif, mode gelap',
  'Situs portofolio fotografer: galeri masonry, lightbox, about, kontak, SEO dasar',
  'Website UMKM: beranda, produk, pemesanan WhatsApp, peta lokasi, jam buka',
  'Blog sederhana: daftar artikel, halaman baca, pencarian, tag, RSS',
  'Situs sekolah: profil, berita, pengumuman, kalender, kontak',
  'Landing page acara: jadwal, pembicara, tiket, FAQ, lokasi',
  'Website restoran: menu, reservasi, galeri, ulasan, peta',
  'Situs organisasi: visi misi, program, donasi, berita, kontak',
];

const IDEAS = [
  'Chat ala WhatsApp: daftar kontak, gelembung pesan, centang dibaca, balasan otomatis, cari chat, tema gelap',
  'Toko online ala marketplace: katalog produk, keranjang, kupon diskon, ongkir, checkout, riwayat pesanan',
  'Dasbor keuangan pribadi: pemasukan/pengeluaran, saldo, grafik batang canvas, filter bulan, ekspor CSV/JSON',
  'Grup & channel ala Telegram: buat grup, pesan tersemat, reaksi emoji, daftar anggota, cari',
  'Pencatat kunjungan warga: form nama, tujuan, tanggal; tabel riwayat; cari cepat; unduh CSV',
  'Absensi harian pegawai: jam masuk, rekap kehadiran per minggu, grafik batang sederhana',
  'Inventaris kantor: tambah barang, kurangi stok, peringatan stok menipis, simpan otomatis',
  'Penyusun laporan kegiatan: beberapa kegiatan lalu otomatis jadi teks laporan resmi siap salin',
  'Kalkulator iuran bulanan warga dengan tabel daftar pembayar dan rekap bulan ini',
];

const PRO_IDEAS = [
  'Marketplace ala BukaLapak/Shopee: katalog produk, kategori, flash sale, keranjang, kupon, ongkir, checkout, lacak pesanan, chat penjual',
  'Toko online ala Shopee: beranda, pencarian, detail produk, ulasan, keranjang, voucher, riwayat pesanan, dan profil pembeli',
  'Chat AI ala Claude: sidebar percakapan, riwayat lokal, jawaban markdown + blok kode, tema terang/gelap, pintasan keyboard',
  'Platform AI ala Emergen.sh: tulis ide aplikasi, pilih jenis, daftar proyek, pratinjau langsung, dan ekspor HTML',
  'Aplikasi pesan ala WhatsApp: daftar chat, gelembung pesan, centang dibaca, balasan otomatis, cari chat',
  'Dasbor SaaS ala Stripe: pendapatan, pelanggan, faktur, grafik, filter tanggal, ekspor CSV',
];

const UPGRADE_PROMPT =
  'TINGKATKAN aplikasi di atas supaya lebih canggih dan tetap kompatibel dengan data lama: ' +
  '1) mode terang/gelap yang tersimpan di localStorage, 2) ekspor dan impor data JSON, ' +
  '3) grafik ringkas di <canvas> tanpa library, 4) pencarian/filter serta urutan daftar, ' +
  '5) pintasan keyboard untuk aksi utama, 6) validasi masukan dengan pesan di halaman, ' +
  '7) tata letak rapi di lebar 390px, 8) bahasa antarmuka yang ramah: sambutan singkat, pesan kosong dan galat yang menuntun, konfirmasi sebelum menghapus, serta animasi halus yang tidak berlebihan. ' +
  'Pertahankan semua fitur, id elemen, dan kunci penyimpanan yang sudah ada. ' +
  'Tulis ulang SELURUH berkas dalam satu blok ```html tanpa penjelasan.';

const EMPTY_SEED: AppSeed = { ls: {}, ss: {} };
const time = (ts: number) => new Date(ts).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });

export default function AppStudio({
  settings,
  onQuota,
  seed: promptSeed,
  onSeedApplied,
  preset = 'app',
  initialProjectId,
}: {
  settings: Settings;
  onQuota: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  preset?: 'app' | 'website' | 'pro';
  initialProjectId?: string;
}) {
  const judulStudio = preset === 'website' ? 'Studio Website' : preset === 'pro' ? 'Studio Aplikasi Pro' : 'Studio Aplikasi';
  usePromptSeed(promptSeed, (t) => setIdea(t), onSeedApplied);
  const { attachments: lampiran, errors: lampiranErrors } = useWorkspaceAiAttachments();
  const [idea, setIdea] = useState('');
  const [tweak, setTweak] = useState('');
  const [project, setProject] = useState<AppProject | null>(null);
  const [apps, setApps] = useState<AppProject[]>([]);
  const { pushUndo } = useStudioUndo();
  const [stream, setStream] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'preview' | 'qa' | 'code'>('preview');
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [pwaBusy, setPwaBusy] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publish, setPublish] = useState<PublishResult | null>(null);
  const [nonce, setNonce] = useState(0);
  const [logs, setLogs] = useState<Log[]>([]);
  const [data, setData] = useState<AppSeed>(EMPTY_SEED);
  const [qa, setQa] = useState<QaReport | null>(null);
  const [qaBusy, setQaBusy] = useState(false);
  const [qaAuto, setQaAuto] = useState(false);
  const [contract, setContract] = useState<AppSpec | null>(null);
  const [specResults, setSpecResults] = useState<SpecCheckResult[] | null>(null);
  const testSpec = useRef<AppSpec | null>(null);
  const autoRepairSpec = useRef<AppSpec | null>(null);
  const repairState = useRef<{ attempts: number }>({ attempts: 0 });
  const repairExhausted = useRef<boolean>(false);
  const resetAutoRepair = () => {
    autoRepairSpec.current = null;
    repairState.current = { attempts: 0 };
    repairExhausted.current = false;
  };
  const [harness, setHarness] = useState<{ key: string; html: string; seed: AppSeed; stage: 'qa' | 'mobile' } | null>(null);

  useStudioSendResult({
    studio: preset === 'website' ? 'website' : preset === 'pro' ? 'apppro' : 'app',
    title: project?.name || judulStudio,
    brief: idea.slice(0, 4000),
    fileName: `${safeFileName(project?.name || (preset === 'website' ? 'situs' : preset === 'pro' ? 'aplikasi-pro' : 'aplikasi'), preset)}.html`,
    mime: 'text/html',
    content: project?.html ?? '',
  });
  const ctrl = useRef<AbortController | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const probe = useRef<HTMLIFrameElement | null>(null);
  const desktopQa = useRef<QaReport | null>(null);

  useEffect(() => {
    const semuanya = loadApps();
    setApps(semuanya);
    let masuk: AppProject | undefined;
    if (initialProjectId) {
      masuk = semuanya.find((a) => a.id === initialProjectId);
    }
    if (!masuk) masuk = semuanya[0];
    if (masuk) {
      setProject(masuk);
      setContract(appSpecOrNull(masuk));
    }
    // Cetak biru dari Studio Desain menunggu di sini sekali saja.
    const hand = takeHandoff();
    if (hand) {
      setIdea(hand);
      setNote('Cetak biru dari Studio Desain dimuat sebagai prompt. Ubah bila perlu, lalu tekan Bangun.');
    }
  }, [initialProjectId]);

  useEffect(() => () => ctrl.current?.abort(), []);

  // Benih penyimpanan dibaca sekali per muat-frame supaya mengetik tidak memicu reload.
  const frameKey = project ? `${project.id}:${nonce}` : '';
  const seedCache = useRef<{ k: string; v: AppSeed }>({ k: '', v: EMPTY_SEED });
  if (frameKey && seedCache.current.k !== frameKey) seedCache.current = { k: frameKey, v: loadAppData(project?.id || '') };
  const seed = seedCache.current.v;

  useEffect(() => {
    if (!project) return;
    const id = project.id;
    setLogs([]);
    setData(loadAppData(id));
    return openBridge(() => frame.current?.contentWindow ?? null, {
      onLog: (e) => setLogs((l) => [...l.slice(-59), { ...e, at: Date.now() }]),
      onError: (t) => setLogs((l) => [...l.slice(-59), { level: 'error', text: t, at: Date.now() }]),
      onStore: (e) => setData(writeAppData(id, e.store === 'sessionStorage' ? 'ss' : 'ls', e.key, e.value)),
    });
  }, [project?.id, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!harness) return;
    const win = probe.current?.contentWindow ?? null;
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      void (async () => {
        try {
          if (harness.stage === 'qa') {
            const report = await runQa(win);
            let results: SpecCheckResult[] | null = null;
            if (testSpec.current) {
              results = await runSpecChecks(win, testSpec.current, harness.html);
              setSpecResults(results);
            }
            // Kriteria kontrak masuk sebagai langkah uji tersendiri supaya kegagalannya ikut menentukan lulus/tidak.
            const specSteps = results
              ? results.map((r) => ({ name: `Kontrak: ${r.label}`, ok: r.ok, detail: r.detail, kind: 'check' as const }))
              : [];
            desktopQa.current = specSteps.length ? { ...report, steps: [...report.steps, ...specSteps] } : report;
            // Bingkai baru khusus layar HP: dimuat ulang dari awal supaya media query ikut teruji.
            setHarness({ ...harness, key: `${harness.key}-hp`, stage: 'mobile' });
            return;
          }
          const base = desktopQa.current;
          const errors = base ? base.errors : [];
          let steps = base ? [...base.steps] : [];
          try {
            steps = steps.concat(await runMobileAudit(win, harness.html));
          } catch (e) {
            // Audit layout tidak boleh menggagalkan hasil uji utama, tapi kegagalannya harus terlihat.
            steps.push({ name: 'Audit layar HP', ok: false, detail: `Audit layout tidak selesai: ${e instanceof Error ? e.message : String(e)}`, kind: 'info' });
          }
          const verdict = summarize(steps, errors);
          setQa({ ok: verdict.ok, steps, errors, summary: verdict.summary, ts: Date.now() });
          setQaBusy(false);
          setHarness(null);
        } catch (e) {
          // Pengujian tidak boleh meninggalkan tombol terkunci: selalu tutup harness dan laporkan.
          const detail = e instanceof Error ? e.message : String(e);
          setQa({
            ok: false,
            steps: [{ name: 'Mesin uji otomatis', ok: false, detail: `Pengujian tidak selesai: ${detail}`, kind: 'check' }],
            errors: [detail],
            summary: 'Pengujian gagal dijalankan — coba lagi.',
            ts: Date.now(),
          });
          setQaBusy(false);
          setHarness(null);
        }
      })();
    };
    const late = setTimeout(run, 2600);
    const close = openBridge(() => win, {
      onReady: () => {
        clearTimeout(late);
        setTimeout(run, 450);
      },
    });
    return () => {
      done = true;
      clearTimeout(late);
      close();
    };
  }, [harness]);

  const test = (why: 'auto' | 'manual', target = project) => {
    if (!target) return;
    if (why === 'manual') {
      repairState.current = { attempts: 0 };
      repairExhausted.current = false;
    }
    testSpec.current = appSpecOrNull(target);
    setSpecResults(null);
    desktopQa.current = null;
    setQaBusy(true);
    setQaAuto(why === 'auto');
    setHarness({ key: `${Date.now()}`, html: target.html, seed: loadAppData(target.id), stage: 'qa' });
  };

  const ask = async (messages: Turn[], base: AppProject | null, seedHtml = '', revNote = '', spec: AppSpec | null = base ? appSpecOrNull(base) : null) => {
    setBusy(true);
    setError(lampiranErrors.join('\n'));
    setNote('AI sedang menulis aplikasinya — 1-2 menit pada penyedia gratis.');
    setStream('');
    const c = new AbortController();
    ctrl.current = c;
    const tuned = { ...settings, maxTokens: Math.max(settings.maxTokens, base ? 8000 : 6000) };

    const once = (hist: Turn[], before: string, sertakanLampiran: boolean) =>
      new Promise<string>((resolve, reject) => {
        let out = '';
        streamChat(
          { messages: hist, mode: 'builder', settings: tuned, attachments: sertakanLampiran ? lampiran : undefined },
          {
            onDelta: (t) => {
              out += t;
              setStream(before + out);
            },
            onDone: () => resolve(out),
            onError: (msg, retryAfterMs) => {
              if (retryAfterMs) onQuota(retryAfterMs);
              reject(new Error(msg));
            },
          },
          c.signal,
        ).catch(reject);
      });

    let hist = messages;
    const raws: string[] = [];
    let html = seedHtml;
    let stopped = '';
    try {
      // Model gratis memotong jawaban panjang: sambungkan beberapa bagian sampai </html> tercapai.
      let round = 0;
      let tries = 0;
      while (round < 4 && tries < 6) {
        tries++;
        let out: string;
        try {
          out = await once(hist, html, round === 0);
        } catch (e) {
          if (round === 0 || (e as Error)?.name === 'AbortError') throw e;
          // Kegagalan di bagian lanjutan tidak boleh membuang kode yang sudah terkumpul.
          stopped = e instanceof Error ? e.message : 'lanjutan gagal';
          break;
        }
        raws.push(out);
        const append = round > 0 || Boolean(seedHtml);
        const piece = append ? extractFragment(out) : extractHtml(out).html;
        if (!piece) {
          // Balasan pendek tanpa kode (mis. "OK" dari pemeriksaan bug) bukan berkas terpotong:
          // jangan diulang sampai enam kali — hentikan dan biarkan aplikasi lama tetap dipakai.
          const teks = out.replace(/```/g, '').trim();
          if (teks && teks.length < 400 && !/<[a-z!/]/i.test(teks)) break;
          // Penyedia gratis kadang mengirim balasan kosong di tengah berkas — dorong sekali lagi.
          hist = [...hist, { role: 'user', content: `Balasanmu kosong. Lanjutkan berkas TEPAT setelah karakter terakhir ini, tanpa prosa, sampai </html>:\n---\n${html.slice(-400)}\n---` }];
          continue;
        }
        hist = [...hist, { role: 'assistant', content: out }];
        round++;
        if (append) {
          if (html.endsWith(piece.slice(-40))) break;
          // Model kadang menulis ulang seluruh berkas meski diminta melanjutkan — pakai versi barunya.
          html = /<html[\s>]/i.test(piece) && /<html[\s>]/i.test(html) ? piece : `${html}\n${piece}`;
        } else html = piece;
        if (/<\/html\s*>/i.test(html) || html.length > 220_000) break;
        setNote(`Bagian ${round + 1} selesai (${html.length.toLocaleString('id-ID')} karakter) — AI melanjutkan berkasnya…`);
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error ? e.message : 'Gagal membangun aplikasi');
      setBusy(false);
      ctrl.current = null;
      return;
    }

    let repaired = 0;
    if (/\\\\[dswb]/.test(html)) {
      const r = repairRegexEscapes(html);
      if (r.fixed) {
        html = r.html;
        repaired = r.fixed;
      }
    }

    const complete = /<\/html\s*>/i.test(html);
    if (html.length < 160) {
      const plain = raws.join(' ').replace(/```/g, '').trim();
      if (/^(ok|sudah benar|tidak ada masalah|semua benar)/i.test(plain)) setNote('AI menilai kode sudah benar dan tidak mengubah aplikasi.');
      else if (plain && plain.length < 400) setNote(`AI tidak mengirim kode baru, jadi aplikasi tidak diubah. Jawabannya: ${plain.slice(0, 180)}`);
      else setError('Kode yang diterima terlalu pendek untuk jadi aplikasi. Perkecil permintaannya, lalu naikkan "Panjang maksimum" di Pengaturan.');
    } else if (base && !complete && html.length < base.html.length) {
      // Versi baru lebih pendek/terpotong: jangan pernah menimpa, tapi tambal bug yang pasti salah.
      const patch = repairRegexEscapes(base.html);
      const kept = patch.fixed ? { ...base, html: patch.html, history: withRevision(base, patch.html, 'Tambal regex salah escape otomatis') } : base;
      if (patch.fixed) setApps(saveApp(kept));
      setProject(kept);
      setNote(
        `AI gagal menyusun versi baru yang lebih utuh (${html.length.toLocaleString('id-ID')} karakter). ${stopped ? stopped + '. ' : ''}${
          patch.fixed ? `${patch.fixed} regex salah escape ditambal langsung tanpa menunggu AI. ` : ''
        }Aplikasi sebelumnya tetap dipakai, tidak ada yang hilang.`,
      );
      if (patch.fixed) test('auto', kept);
    } else {
      const lastUser = messages.filter((m) => m.role === 'user').slice(-1)[0]?.content || '';
      const intent = lastUser.replace(/\s+/g, ' ').slice(0, 70);
      const proj: AppProject = {
        id: base?.id ?? `${Date.now()}`,
        name: base?.name ?? appTitle(messages.find((m) => m.role === 'user')?.content ?? ''),
        prompt: base?.prompt ?? messages.find((m) => m.role === 'user')?.content ?? '',
        html,
        messages: trimHistory([...messages, ...raws.map((r) => ({ role: 'assistant' as const, content: r }))]),
        updatedAt: Date.now(),
        history: withRevision(base, html, revNote ? `${revNote} — ${intent}` : intent),
        spec: spec ?? undefined,
      };
      setProject(proj);
      setApps(saveApp(proj));
      setView('preview');
      setNonce((n) => n + 1);
      setNote(
        complete
          ? `Aplikasi siap: ${html.length.toLocaleString('id-ID')} karakter${repaired ? ` · ${repaired} regex salah escape diperbaiki otomatis` : ''}. Pratinjau berjalan di kotak kanan.${stopped ? ` (${stopped})` : ''}`
          : `Berkas berhenti di ${html.length.toLocaleString('id-ID')} karakter tanpa </html>. ${stopped ? stopped + '. ' : ''}Tekan "Lanjutkan" untuk menambah bagian berikutnya.`,
      );
      if (complete) test('auto', proj);
    }
    setBusy(false);
    ctrl.current = null;
  };

  // Perbaikan kontrak otomatis: bila uji kontrak gagal, kirim kriteria yang gagal ke model dan ulangi.
  useEffect(() => {
    if (preset !== 'pro') return;
    if (busy || qaBusy) return;
    if (!project || !contract || !specResults) return;
    if (!(project.spec === autoRepairSpec.current && contract === project.spec)) return;
    if (repairExhausted.current) return;
    const plan = planSpecRepair(contract, specResults, repairState.current.attempts, MAX_SPEC_REPAIRS);
    if (!plan) {
      if (failedSpecChecks(specResults).length === 0) {
        repairState.current = { attempts: 0 };
        repairExhausted.current = false;
      } else {
        repairExhausted.current = true;
        setNote(`Kontrak masih gagal setelah ${MAX_SPEC_REPAIRS} perbaikan otomatis. Periksa manual.`);
      }
      return;
    }
    repairState.current = { attempts: plan.attempt };
    setNote(`Perbaikan kontrak otomatis ${plan.attempt}/${plan.max}…`);
    void ask([...project.messages, { role: 'user', content: plan.prompt }], project, '', `Perbaikan kontrak otomatis ${plan.attempt}/${plan.max}`, contract);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, project, contract, specResults, busy, qaBusy]);

  /** Muat template siap pakai tanpa AI: proyek tersimpan, pratinjau berjalan, uji otomatis dimulai. */
  const pakaiTemplateSiap = (tpl: ReadyTemplate) => {
    if (busy) return;
    const baseId = `template-${tpl.id}`;
    const tplSpec = preset === 'pro' ? defaultSpec(tpl.prompt, tpl.name) : null;
    const app: AppProject = {
      id: uniqueProjectId(baseId, apps.some((a) => a.id === baseId)),
      name: tpl.name,
      prompt: tpl.prompt,
      html: tpl.html,
      messages: [{ role: 'user', content: tpl.prompt }],
      updatedAt: Date.now(),
      history: [],
      spec: tplSpec ?? undefined,
    };
    setApps(saveApp(app));
    setProject(app);
    setContract(tplSpec);
    setSpecResults(null);
    resetAutoRepair();
    setIdea(tpl.prompt);
    setPublish(null);
    setQa(null);
    setView('preview');
    setNonce((n) => n + 1);
    setError('');
    setNote(
      `Template "${tpl.name}" dimuat: ${tpl.html.length.toLocaleString('id-ID')} karakter. Pratinjau langsung berjalan; unduh lewat Unduh .html atau Unduh PWA, lalu sunting lewat chat bila perlu.`,
    );
    test('auto', app);
  };

  /** Tahap 1 kontrak-first: minta model menyusun spesifikasi + kriteria penerimaan sebelum HTML. */
  const generateSpec = async (brief: string): Promise<AppSpec> => {
    setBusy(true);
    setError('');
    setNote('Menyusun kontrak aplikasi: ringkasan dan kriteria penerimaan…');
    setStream('');
    const c = new AbortController();
    ctrl.current = c;
    let out = '';
    const tuned = { ...settings, maxTokens: Math.max(settings.maxTokens, 1400) };
    try {
      await new Promise<void>((resolve, reject) => {
        streamChat(
          { messages: [{ role: 'user', content: `${SPEC_PROMPT}\n\nIDE APLIKASI:\n${brief}` }], mode: 'builder', settings: tuned },
          {
            onDelta: (t) => {
              out += t;
            },
            onDone: () => resolve(),
            onError: (msg, retryAfterMs) => {
              if (retryAfterMs) onQuota(retryAfterMs);
              reject(new Error(msg));
            },
          },
          c.signal,
        ).catch(reject);
      });
    } catch (e) {
      setBusy(false);
      ctrl.current = null;
      if ((e as Error)?.name === 'AbortError') {
        setNote('Dihentikan. Kontrak belum jadi, jadi kode belum ditulis.');
      } else {
        setError(e instanceof Error ? e.message : 'Gagal menyusun kontrak aplikasi');
      }
      throw e;
    }
    ctrl.current = null;
    return resolveAppSpec(out, brief);
  };

  const buildWithContract = async (brief: string) => {
    let spec: AppSpec;
    try {
      spec = await generateSpec(brief);
    } catch {
      return;
    }
    setContract(spec);
    setSpecResults(null);
    autoRepairSpec.current = spec;
    repairState.current = { attempts: 0 };
    repairExhausted.current = false;
    setNote('Kontrak aplikasi siap. AI menulis aplikasi sesuai kontrak — 1-2 menit pada penyedia gratis.');
    void ask([{ role: 'user', content: `${specToPrompt(spec)}\n\nIDE APLIKASI:\n${brief}` }], null, '', 'Kontrak aplikasi', spec);
  };

  const build = () => {
    if (!idea.trim()) return setError('Tulis dulu ide aplikasinya.');
    if (preset === 'pro') {
      void buildWithContract(idea.trim());
      return;
    }
    void ask(
      [
        {
          role: 'user',
          content:
            preset === 'website'
              ? `Buat situs web lengkap (multi-halaman, navigasi, formulir kontak, SEO dasar, responsif): ${idea.trim()}`
              : `Buat aplikasi web: ${idea.trim()}`,
        },
      ],
      null,
    );
  };

  const revise = (instruction: string) => {
    if (!project || !instruction.trim()) return setError('Tulis instruksi perbaikannya.');
    repairState.current = { attempts: 0 };
    repairExhausted.current = false;
    void ask([...project.messages, { role: 'user', content: instruction.trim() }], project, '', 'Perubahan lewat chat');
  };

  const review = () => {
    if (!project) return;
    repairState.current = { attempts: 0 };
    repairExhausted.current = false;
    void ask(
      [
        ...project.messages,
        {
          role: 'user',
          content:
            'PERIKSA DIRI sebagai QA senior terhadap kode di atas: regex validasi yang salah, variabel/elemen yang tidak ada, data lama tanpa kolom baru, dan alur yang gagal. ' +
            'Jika ada satu saja masalah, tulis ulang SELURUH berkas html yang sudah diperbaiki dalam satu blok ```html tanpa penjelasan. ' +
            'Jika semuanya sudah benar, balas hanya dengan kata OK.',
        },
      ],
      project,
      '',
      'Pemeriksaan mandiri AI',
    );
  };

  const upgrade = () => revise(UPGRADE_PROMPT);

  const continueApp = () => {
    if (!project) return;
    void ask(
      [
        ...project.messages,
        {
          role: 'user',
          content: `LANJUTKAN KODE. Dokumen terputus tepat pada:\n---\n${project.html.slice(-700)}\n---\nTulis HANYA lanjutan setelah karakter terakhir itu, tanpa mengulang yang sudah ada, tanpa prosa, sampai </html>.`,
        },
      ],
      project,
      project.html,
      'Menyambung berkas terpotong',
    );
  };

  const fixFromQa = () => {
    if (!project || !qa) return;
    repairState.current = { attempts: 0 };
    repairExhausted.current = false;
    void ask([...project.messages, { role: 'user', content: qaToPrompt(qa) }], project, '', 'Perbaikan hasil uji otomatis');
  };

  const restore = (rev: AppRevision) => {
    if (!project) return;
    const next: AppProject = {
      ...project,
      html: rev.html,
      updatedAt: Date.now(),
      history: [{ html: project.html, note: `Sebelum kembali ke versi ${time(rev.ts)}`, ts: Date.now() }, ...(project.history || []).filter((r) => r !== rev)].slice(0, 6),
    };
    setProject(next);
    setApps(saveApp(next));
    setNonce((n) => n + 1);
    setView('preview');
    setNote(`Versi ${time(rev.ts)} dikembalikan (${rev.note}).`);
  };

  const stop = () => {
    ctrl.current?.abort();
    setBusy(false);
    setNote('Dihentikan. Aplikasi sebelumnya masih tersimpan.');
  };

  const download = () => {
    if (!project) return;
    downloadReport(
      `${safeFileName(project.name, 'aplikasi')}.html`,
      project.html,
      'text/html;charset=utf-8',
      (msg) => {
        if (!msg) return;
        setNote(msg.kind === 'ok' ? 'Berkas HTML diserahkan ke browser. Buka langsung lewat file manager — tidak butuh internet.' : msg.text);
        setError(msg.kind === 'err' ? msg.text : '');
      },
      'Berkas aplikasi berhasil diunduh.',
    );
  };

  const downloadPwa = async () => {
    if (!project || pwaBusy) return;
    setPwaBusy(true);
    setError('');
    setNote('');
    try {
      const warnings = await downloadPwaZip({ name: project.name, html: project.html });
      setNote(
        'Paket PWA diunduh: index.html, manifest, service worker, ikon, dan README. Unggah ke hosting HTTPS agar bisa dipasang di Android, iPhone/iPad, Windows, macOS, dan Linux. Tombol Pasang di dalam aplikasi hanya bekerja setelah aplikasi dibuka lewat hosting HTTPS.' +
          (warnings.length ? ` Catatan audit: ${warnings.join(' ')}` : ''),
      );
    } catch (e) {
      setError(e instanceof Error ? `Gagal membuat paket PWA: ${e.message}` : 'Gagal membuat paket PWA.');
    } finally {
      setPwaBusy(false);
    }
  };

  const publishApp = async () => {
    if (!project || publishBusy) return;
    setPublishBusy(true);
    setError('');
    setNote('Menerbitkan paket PWA ke hosting HTTPS…');
    try {
      const res = await publishPwa({
        name: project.name,
        html: project.html,
        token: settings.netlifyToken,
        siteId: project.publish?.siteId,
      });
      setPublish(res);
      const updated: AppProject = { ...project, publish: { siteId: res.siteId, url: res.url, at: Date.now() } };
      setProject(updated);
      setApps(saveApp(updated));
      setNote(
        `Aplikasi sudah tayang di ${res.url} — tautan dan kode QR ada di panel kanan. Tombol Pasang dan pemberitahuan Pembaruan tersedia bekerja dari alamat HTTPS ini.` +
          (res.warnings.length ? ` Catatan audit: ${res.warnings.join(' ')}` : ''),
      );
    } catch (e) {
      setNote('');
      setError(e instanceof Error ? `Gagal menerbitkan PWA: ${e.message}` : 'Gagal menerbitkan PWA.');
    } finally {
      setPublishBusy(false);
    }
  };

  const exportProject = () => {
    if (!project) return;
    downloadReport(
      `${safeFileName(project.name, 'proyek')}.json`,
      JSON.stringify(project, null, 2),
      'application/json',
      (msg) => {
        if (!msg) return;
        setNote(msg.kind === 'ok' ? 'Proyek diekspor sebagai berkas JSON. Simpan di tempat aman agar tidak hilang bila perangkat rusak.' : msg.text);
        setError(msg.kind === 'err' ? msg.text : '');
      },
      'Proyek berhasil diekspor.',
    );
  };

  const importProject = async (file: File) => {
    setError('');
    setNote('');
    try {
      const parsed = parseProjectJson(await readProjectFile(file));
      if (!parsed || typeof parsed !== 'object') throw new Error('Berkas bukan proyek Studio Aplikasi yang sah.');
      const data = parsed as Partial<AppProject>;
      if (typeof data.html !== 'string' || !data.html.trim()) throw new Error('Berkas bukan proyek Studio Aplikasi yang sah.');
      const app: AppProject = {
        id: uniqueProjectId(data.id, apps.some((a) => a.id === data.id)),
        name: typeof data.name === 'string' && data.name.trim() ? data.name : 'Proyek impor',
        prompt: typeof data.prompt === 'string' ? data.prompt : '',
        html: data.html,
        messages: Array.isArray(data.messages) ? data.messages : [],
        updatedAt: Date.now(),
        history: Array.isArray(data.history) ? data.history : [],
        spec: normalizeSpec(data.spec) ?? undefined,
      };
      const next = saveApp(app);
      setApps(next);
      setProject(next[0] || app);
      setContract(appSpecOrNull(app));
      setSpecResults(null);
      resetAutoRepair();
      setNonce((n) => n + 1);
      setNote('Proyek diimpor. Kode dipulihkan; data aplikasi (localStorage) tidak ikut.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengimpor proyek.');
    }
  };

  const wipeData = () => {
    if (!project) return;
    setData(clearAppData(project.id));
    setNonce((n) => n + 1);
    setNote('Data aplikasi dihapus dari perangkat. Pratinjau dimuat ulang dalam keadaan kosong.');
  };

  const html = project?.html ?? '';
  const shown = busy && !html ? stream : html;
  const warnings = html ? lintHtml(html) : [];
  const audit = html ? auditHtml(html) : null;
  const errCount = logs.filter((l) => l.level === 'error').length;
  const revisions = project?.history || [];
  const dataKeys: [string, string][] = Object.entries(data.ls).concat(Object.entries(data.ss).map(([k, v]) => [`(sesi) ${k}`, v] as [string, string]));

  return (
    <section className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-5 lg:flex-row">
      <div className="flex min-h-0 w-full shrink-0 flex-col gap-3 lg:w-[340px]">
        <WorkspaceAttachmentDock inline title="Lampiran Studio Aplikasi" />
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <Blocks className="h-5 w-5 text-teal-400" /> {judulStudio}
          </h2>
          <p className="text-sm text-zinc-400">
            {preset === 'website'
              ? 'Ceritakan situsnya — AI menulis berkasnya (multi-halaman, navigasi, formulir, SEO dasar), mengujinya sendiri, lalu memperbaiki bug yang ia temukan.'
              : preset === 'pro'
                ? 'Buat aplikasi lengkap ala BukaLapak, Shopee, Claude, Emergen.sh, dan lainnya — katalog toko, chat AI, dasbor, atau platform. AI menulis berkasnya, mengujinya, lalu memperbaiki bug-nya sendiri.'
                : 'Ceritakan aplikasinya — AI menulis berkasnya, mengujinya sendiri, lalu memperbaiki bug yang ia temukan.'}
          </p>
        </div>

        <div className="glass rounded-2xl p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-white">Template siap pakai · langsung pratinjau</h3>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-medium text-emerald-300">tanpa AI</span>
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-zinc-500">
            Muat proyek contoh bermutu tinggi. Pratinjau, uji otomatis, unduh HTML/PWA, dan ekspor proyek memakai alur yang sudah ada.
          </p>
          <div className="mt-2 grid gap-2">
            {READY_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => pakaiTemplateSiap(tpl)}
                disabled={busy}
                className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 text-left transition hover:border-emerald-400/40 hover:bg-emerald-500/[0.06] disabled:opacity-40"
              >
                <span className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                  <span>{tpl.name}</span>
                  <span className="rounded-full bg-white/5 px-2 py-0.5 text-[9px] font-medium text-zinc-400">contoh lengkap</span>
                </span>
                <span className="mt-0.5 block text-[10.5px] text-zinc-400">{tpl.blurb}</span>
                <span className="mt-1 block text-[10px] leading-relaxed text-zinc-500">{tpl.highlights.join(' · ')}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="glass rounded-2xl p-3">
          <textarea
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            rows={4}
            placeholder={
              preset === 'website'
                ? 'Contoh: situs landing page produk SaaS dengan hero, fitur, harga, dan CTA'
                : preset === 'pro'
                  ? 'Contoh: marketplace ala Shopee/BukaLapak dengan katalog, keranjang, kupon, dan checkout'
                  : 'Contoh: aplikasi pencatat kunjungan warga dengan tabel riwayat dan tombol unduh CSV'
            }
            className="input resize-none text-sm"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(preset === 'website' ? WEBSITE_IDEAS : preset === 'pro' ? PRO_IDEAS : IDEAS).map((s) => (
              <button key={s} onClick={() => setIdea(s)} className="chip !text-[10px] hover:border-teal-400/50 hover:text-teal-200">
                {s.slice(0, 30)}…
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Templat</span>
            {(preset === 'website' ? WEBSITE_TEMPLATES : [...TEMPLATES.filter((t) => t.kind === 'app'), ...AI_APP_TEMPLATES]).map((t) => (
              <button
                key={t.id}
                onClick={() => setIdea(withTemplate(idea, t))}
                title={t.blurb}
                className="chip !text-[10px] hover:border-emerald-400/50 hover:text-emerald-200"
              >
                + {t.name}
              </button>
            ))}
          </div>
          {busy ? (
            <button onClick={stop} className="btn mt-3 w-full bg-rose-600 font-medium text-white">
              <Loader2 className="h-4 w-4 animate-spin" /> Hentikan
            </button>
          ) : (
            <button onClick={build} className="btn btn-primary mt-3 w-full">
              <Sparkles className="h-4 w-4" /> {preset === 'website' ? 'Bangun situs' : 'Bangun aplikasi'}
            </button>
          )}
        </div>

        {contract && (
          <div className="glass rounded-2xl p-3" data-testid="app-contract">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-white">Kontrak aplikasi</h3>
              <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[9px] font-medium text-teal-300">sebelum kode</span>
            </div>
            <p className="mt-1 text-[11px] font-medium text-zinc-200">{contract.title}</p>
            {contract.summary && <p className="mt-0.5 text-[10.5px] leading-relaxed text-zinc-500">{contract.summary}</p>}
            <ul className="mt-2 space-y-1">
              {contract.checks.map((c, i) => {
                const r = specResults?.[i];
                return (
                  <li
                    key={`${c.type}-${i}`}
                    data-testid="app-contract-check"
                    data-ok={r ? (r.ok ? 'true' : 'false') : 'pending'}
                    className={`flex gap-1.5 text-[11px] ${r ? (r.ok ? 'text-emerald-200' : 'text-rose-200') : 'text-zinc-400'}`}
                  >
                    {r ? (
                      r.ok ? <Check className="mt-0.5 h-3 w-3 shrink-0" /> : <X className="mt-0.5 h-3 w-3 shrink-0" />
                    ) : (
                      <span className="mt-0.5 h-3 w-3 shrink-0 rounded-full border border-white/20" />
                    )}
                    <span>
                      {c.label}
                      {r && !r.ok ? ` — ${r.detail}` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

                {project && (
          <div className="glass rounded-2xl p-3">
            <div className="mb-1 text-xs font-semibold text-white">Perbaiki lewat chat</div>
            <p className="mb-2 truncate text-[11px] text-zinc-500" title={project.name}>
              {project.name}
            </p>
          </div>
        )}
          <input

              value={tweak}
              onChange={(e) => setTweak(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy) {
                  revise(tweak);
                  setTweak('');
                }
              }}
              placeholder="Misal: tambahkan kolom nomor HP dan ubah temanya jadi gelap"
              className="input text-xs"
              disabled={busy}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                onClick={() => {
                  revise(tweak);
                  setTweak('');
                }}
                disabled={busy || !tweak.trim()}
                className="btn btn-primary flex-1 !py-1.5 text-xs disabled:opacity-40"
              >
                <Wand2 className="h-3.5 w-3.5" /> Terapkan
              </button>
              <button onClick={continueApp} disabled={busy} className="btn btn-ghost !py-1.5 text-xs" title="Sambung berkas yang terpotong">
                <ChevronsUp className="h-3.5 w-3.5" /> Lanjutkan
              </button>
              <button onClick={upgrade} disabled={busy} className="btn btn-ghost !py-1.5 text-xs" title="Tambah fitur lanjutan: tema terang/gelap, ekspor-impor JSON, grafik, filter, pintasan keyboard">
                <Zap className="h-3.5 w-3.5" /> Canggihkan
              </button>
              <button onClick={review} disabled={busy} className="btn btn-ghost !py-1.5 text-xs" title="AI memeriksa ulang kodenya sendiri dan memperbaiki bug">
                <ShieldCheck className="h-3.5 w-3.5" /> Periksa bug
              </button>
            </div>

            {revisions.length > 0 && (
              <div className="mt-3 border-t border-white/10 pt-2">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                  <History className="h-3.5 w-3.5" /> Riwayat versi ({revisions.length})
                </div>
                <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                  {revisions.map((r) => (
                    <button key={`${r.ts}-${r.note.slice(0, 8)}`} onClick={() => restore(r)} disabled={busy} className="block w-full rounded-lg px-2 py-1 text-left text-[11px] text-zinc-400 hover:bg-white/5 hover:text-teal-200 disabled:opacity-40" title={r.note}>
                      {time(r.ts)} · {r.note.slice(0, 46)}
                    </button>
                  ))}
                </div>
              </div>
                         )}

         {apps.length > 0 && (

          <div className="glass min-h-0 flex-1 rounded-2xl p-3">
            <div className="mb-2 text-xs font-semibold text-white">Proyek tersimpan ({apps.length})</div>
            <div className="space-y-1">
              {apps.map((a) => (
                <div key={a.id} className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs ${a.id === project?.id ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
                  <button
                    onClick={() => {
                      setProject(a);
                      setContract(appSpecOrNull(a));
                      setSpecResults(null);
                      resetAutoRepair();
                      setPublish(a.publish ? { url: a.publish.url, siteId: a.publish.siteId, warnings: [] } : null);
                      setView('preview');
                      setNonce((n) => n + 1);
                      setNote('');
                      setQa(null);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate">{a.name}</span>
                    <span className="block text-[10px] text-zinc-600">
                      {a.html.length.toLocaleString('id-ID')} karakter · {new Date(a.updatedAt).toLocaleDateString('id-ID')}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      const previousData = loadAppData(a.id);
                      setApps(removeApp(a.id));
                      pushUndo('Proyek dihapus', () => {
                        setApps(saveApp(a));
                        for (const [key, value] of Object.entries(previousData.ls)) writeAppData(a.id, 'ls', key, value);
                        for (const [key, value] of Object.entries(previousData.ss)) writeAppData(a.id, 'ss', key, value);
                      });
                    }}
                    title="Hapus proyek"
                    className="opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && <p className="whitespace-pre-line text-sm text-amber-300">{error}</p>}
        {note && <p className="text-xs text-teal-200">{note}</p>}
      </div>

      <div className="glass flex min-h-[420px] min-w-0 flex-1 flex-col rounded-2xl p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-lg border border-white/10 text-xs">
            {(['preview', 'qa', 'code'] as const).map((v) => (
              <button key={v} data-testid={`app-view-${v}`} onClick={() => setView(v)} className={`px-3 py-1.5 ${view === v ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
                {v === 'preview' ? 'Pratinjau' : v === 'code' ? 'Kode' : `Uji${qa ? (qa.ok ? ' ✓' : ' ✕') : ''}`}
              </button>
            ))}
          </div>
          <div className="flex overflow-hidden rounded-lg border border-white/10 text-xs">
            <button onClick={() => setDevice('desktop')} title="Lebar penuh" className={`px-2.5 py-1.5 ${device === 'desktop' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
              <Monitor className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setDevice('phone')} title="Lebar ponsel" className={`px-2.5 py-1.5 ${device === 'phone' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
              <Smartphone className="h-3.5 w-3.5" />
            </button>
          </div>
          <button onClick={() => setNonce((n) => n + 1)} title="Muat ulang pratinjau" className="btn btn-ghost !px-2 !py-1.5">
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => test('manual')} disabled={!html || qaBusy} title="Isi formulir dan tekan tombolnya secara otomatis" className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40">
            {qaBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />} Uji otomatis
          </button>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() =>
                navigator.clipboard
                  ?.writeText(html)
                  .then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1400);
                  })
                  .catch(() => setError('Browser menolak akses papan klip — salin manual dari tab Kode.'))
              }
              disabled={!html}
              className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />} Salin
            </button>
            <button onClick={download} disabled={!html} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40" title="Satu berkas HTML, bisa dibuka langsung di semua browser">
              <Download className="h-3.5 w-3.5" /> Unduh .html
            </button>
            <button
              onClick={() => void downloadPwa()}
              disabled={!html || pwaBusy}
              className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"
              title="Paket PWA siap pasang di Android, iPhone/iPad, Windows, macOS, dan Linux. Hosting HTTPS diperlukan sebelum tombol Pasang bisa bekerja."
            >
              {pwaBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Unduh PWA
            </button>
            <button
              onClick={() => void publishApp()}
              disabled={!html || publishBusy}
              className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"
              title="Unggah paket PWA ke hosting HTTPS (Netlify), lalu tampilkan tautan dan kode QR. Isi Netlify token di Pengaturan → Publikasi PWA dulu."
            >
              {publishBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />} {publishBusy ? 'Menerbitkan…' : 'Publikasikan'}
            </button>
            <button onClick={exportProject} disabled={!project} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40" title="Simpan proyek sebagai berkas JSON untuk cadangan">
              <Download className="h-3.5 w-3.5" /> Ekspor proyek
            </button>
            <button onClick={() => importRef.current?.click()} className="btn btn-ghost !py-1.5 text-xs" title="Pulihkan proyek dari berkas JSON">
              <Upload className="h-3.5 w-3.5" /> Impor proyek
            </button>
            <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importProject(f); e.target.value = ''; }} />
          </div>
        </div>

        {publish && (
          <div className="mb-2">
            <PublishPanel result={publish} onClose={() => setPublish(null)} />
          </div>
        )}

        {warnings.length > 0 && (
          <ul className="mb-2 space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
            {warnings.map((t) => (
              <li key={t} className="flex gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
                 )}

         {audit && (
           <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
             <div className="flex items-center justify-between gap-2 text-xs font-semibold text-zinc-300">
               <span>Mutu HTML</span>
               <span className={audit.grade === 'A' ? 'bg-emerald-500/20 text-emerald-300' : audit.grade === 'B' ? 'bg-amber-500/20 text-amber-300' : 'bg-rose-500/20 text-rose-300'}>• {audit.grade}</span>
             </div>
             <p className="mt-1 text-[10px] text-zinc-400">Score: {audit.score}/100 · Lulus: {audit.passed}/{audit.total}</p>
             <p className="mt-1 text-[10px] text-zinc-400">Blokir: {audit.blocking.length > 0 ? audit.blocking.join(', ') : 'tidak ada'}</p>
             <button
               onClick={() => project && ask([...project.messages, { role: 'user', content: auditToPrompt(audit) }], project, '', 'Perbaiki HTML berdasarkan hasil audit')}
               className="btn btn-ghost !py-1 text-xs"><Check className="h-3 w-3" /> Perbaiki
             </button>
           </div>
         )}

         {busy && !stream.length && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-teal-400" />
            AI sedang menulis aplikasinya — bisa 1-2 menit pada penyedia gratis.
          </div>

        )}

        {project && (
          <div className={`min-h-[360px] flex-1 justify-center overflow-auto rounded-xl bg-[#05070c] p-2 ${view === 'preview' ? 'flex' : 'hidden'}`}>
            <iframe
              ref={frame}
              key={frameKey}
              title={`Pratinjau ${project.name}`}
              srcDoc={makePreviewDoc(project.html, seed)}
              sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
              className={`h-full rounded-lg border border-white/10 bg-white ${device === 'phone' ? 'w-[390px] shrink-0' : 'w-full'}`}
            />
          </div>
        )}

        {view === 'code' ? (
          <pre className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/10 bg-black/50 p-3 text-[11px] leading-relaxed text-zinc-300">
            {shown || 'Belum ada kode.'}
          </pre>
        ) : view === 'qa' ? (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            <div className={`rounded-xl border p-3 text-xs ${qa == null ? 'border-white/10 text-zinc-400' : qa.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-rose-500/40 bg-rose-500/10 text-rose-200'}`}>
              {qaBusy && qaAuto ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Menguji aplikasi di frame terkunci…
                </span>
              ) : !qa ? (
                'Tekan "Uji otomatis" untuk menjalankan aplikasinya: kolom diisi, tombol simpan ditekan, lalu jumlah baris dibandingkan. Hasilnya menjadi bahan AI memperbaiki bug-nya sendiri.'
              ) : (
                <>
                  <div className="mb-2 flex items-center gap-2 font-semibold">
                    {qa.ok ? <ShieldCheck className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                    {qa.summary}
                    <span className="ml-auto font-normal text-[10px] opacity-70">{time(qa.ts)}</span>
                  </div>
                  <ul className="space-y-1">
                    {qa.steps.map((s, i) => (
                      <li key={`${i}-${s.name}`} className={`flex gap-2 ${s.kind === 'info' ? 'text-zinc-400' : s.ok ? 'text-emerald-200' : 'text-rose-200'}`}>
                        {s.kind === 'info' ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-50" /> : s.ok ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                        <span>
                          <b className="font-semibold">{s.name}.</b> {s.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {!qa.ok && (
                    <button onClick={fixFromQa} disabled={busy} className="btn btn-primary mt-3 !py-1.5 text-xs disabled:opacity-40">
                      <Wrench className="h-3.5 w-3.5" /> Perbaiki otomatis oleh AI
                    </button>
                  )}
                </>
              )}
            </div>

            {dataKeys.length > 0 && (
              <div className="glass rounded-xl p-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
                  Data disimpan aplikasi
                  <button onClick={wipeData} className="ml-auto text-[11px] text-zinc-400 hover:text-rose-300">
                    Hapus data
                  </button>
                </div>
                <div className="space-y-1 text-[11px] text-zinc-400">
                  {dataKeys.slice(0, 12).map(([k, v]) => (
                    <div key={k} className="flex gap-2">
                      <span className="shrink-0 font-mono text-teal-300">{k}</span>
                      <span className="truncate opacity-70" title={v}>
                        {v.length.toLocaleString('id-ID')} karakter · {v.slice(0, 70)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="glass rounded-xl p-3">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
                <Terminal className="h-3.5 w-3.5" /> Konsol pratinjau
                {errCount > 0 && <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-300">{errCount} error</span>}
                {logs.length > 0 && (
                  <button onClick={() => setLogs([])} className="ml-auto text-[11px] text-zinc-400 hover:text-zinc-200">
                    Bersihkan
                  </button>
                )}
              </div>
              {logs.length ? (
                <ul className="max-h-60 space-y-1 overflow-y-auto text-[11px]">
                  {logs
                    .slice()
                    .reverse()
                    .map((l, i) => (
                      <li key={`${l.at}-${i}`} className={`flex gap-2 ${l.level === 'error' ? 'text-rose-300' : l.level === 'warn' ? 'text-amber-300' : 'text-zinc-400'}`}>
                        <span className="shrink-0 opacity-50">{new Date(l.at).toLocaleTimeString('id-ID')}</span>
                        <span className="break-all">{l.text}</span>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="text-[11px] text-zinc-500">Belum ada pesan. console.log dan galat runtime dari aplikasi muncul di sini.</p>
              )}
            </div>
          </div>
        ) : !project ? (
          <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-zinc-500">
            {preset === 'website'
              ? 'Tuliskan ide situs di kiri, lalu tekan Bangun situs. Hasilnya diuji otomatis, diperbaiki sendiri, dan bisa diunduh sebagai satu berkas HTML.'
              : preset === 'pro'
                ? 'Tulis ide aplikasi ala BukaLapak, Shopee, Claude, atau Emergen di kiri, lalu tekan Bangun aplikasi. Hasilnya diuji otomatis, diperbaiki sendiri, dan bisa diunduh sebagai satu berkas HTML.'
                : 'Tuliskan ide aplikasi di kiri, lalu tekan Bangun aplikasi. Hasilnya diuji otomatis, diperbaiki sendiri, dan bisa diunduh sebagai satu berkas HTML.'}
          </div>
        ) : null}
      </div>

      {harness && (
        <iframe
          ref={probe}
          key={harness.key}
          title="Mesin uji otomatis"
          srcDoc={makePreviewDoc(harness.html, harness.seed, true)}
          sandbox="allow-scripts allow-forms allow-modals allow-popups"
          style={{ position: 'fixed', left: -20000, top: 0, width: harness.stage === 'mobile' ? 390 : 1280, height: harness.stage === 'mobile' ? 844 : 900, opacity: 0, pointerEvents: 'none' }}
        />
      )}
    </section>
  );
}
