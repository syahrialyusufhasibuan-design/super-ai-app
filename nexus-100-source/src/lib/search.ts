import type { Source } from './types';

// UA desktop terbaru: Brave menyajikan captcha untuk UA Linux/Chrome lama.
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SEARCH_CONCURRENCY = 2;
const SEARCH_QUEUE_MAX = 16;
const SEARCH_QUEUE_WAIT_MS = 10_000;

interface SearchWaiter {
  resolve: (release: () => void) => void;
  reject: (error: SearchQueueError) => void;
  timer?: ReturnType<typeof setTimeout>;
}
const searchQueue: SearchWaiter[] = [];
let searchActive = 0;

export class SearchQueueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SearchQueueError';
  }
}

function grantSearch(): () => void {
  searchActive += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    searchActive -= 1;
    const next = searchQueue.shift();
    if (!next) return;
    if (next.timer) clearTimeout(next.timer);
    next.resolve(grantSearch());
  };
}

function acquireSearch(): Promise<() => void> {
  if (searchActive < SEARCH_CONCURRENCY) return Promise.resolve(grantSearch());
  if (searchQueue.length >= SEARCH_QUEUE_MAX)
    return Promise.reject(new SearchQueueError('Antrean pencarian penuh. Coba lagi sebentar.'));
  return new Promise((resolve, reject) => {
    const waiter: SearchWaiter = { resolve, reject };
    waiter.timer = setTimeout(() => {
      const index = searchQueue.indexOf(waiter);
      if (index < 0) return;
      searchQueue.splice(index, 1);
      reject(new SearchQueueError('Waktu menunggu antrean pencarian habis. Coba lagi sebentar.'));
    }, SEARCH_QUEUE_WAIT_MS);
    searchQueue.push(waiter);
  });
}

async function withSearchPermit<T>(operation: () => Promise<T>): Promise<T> {
  const release = await acquireSearch();
  try {
    return await operation();
  } finally {
    release();
  }
}

export const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&#8217;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();


async function get(url: string, ms = 12000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  let body = '';
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'id,en;q=0.7' }, signal: ctrl.signal });
    if (res.ok) body = await res.text();
  } catch {
    /* dicoba lewat curl di bawah */
  } finally {
    clearTimeout(timer);
  }
  return body;
}

async function brave(query: string, limit: number): Promise<Source[]> {
  const html = await get(`https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`, 9000);
  if (!html) return [];
  const out: Source[] = [];
  for (const block of html.split(/<div class="result-content[^"]*"/).slice(1)) {
    const href = /<a href="(https?:[^"]+)"[^>]*target="_self"/.exec(block)?.[1];
    const title = /<div class="title[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(block)?.[1];
    const snippet = /<div class="content[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(block)?.[1];
    const url = clean(href ?? '');
    if (!url || !/^https?:/i.test(url) || url.includes('brave.com/')) continue;
    out.push({ title: clean(title ?? url).slice(0, 180), url, snippet: clean(snippet ?? '').slice(0, 500) });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Umpan RSS Google Berita — tanpa API key dan tidak kena captcha seperti halaman HTML mesin pencari.
 * Tautannya memang peralihan news.google.com, tetapi tetap dibuka ke artikel aslinya di browser.
 */
async function gnews(query: string, limit: number): Promise<Source[]> {
  const xml = await get(
    `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=id&gl=ID&ceid=ID:id`,
    9000,
  );
  if (!xml) return [];
  const start = xml.indexOf('<item>');
  if (start < 0) return [];
  const out: Source[] = [];
  for (const item of xml.slice(start).split('</item>')) {
    const rawTitle = /<title>([\s\S]*?)<\/title>/.exec(item)?.[1];
    const url = /<link>(https?:[^<]+)<\/link>/.exec(item)?.[1];
    const date = /<pubDate>([^<]+)<\/pubDate>/.exec(item)?.[1];
    if (!rawTitle || !url || !url.startsWith('https://news.google.com/')) continue;
    const parts = clean(rawTitle).split(' - ');
    const publisher = parts.length > 1 ? parts.pop()!.trim() : '';
    const title = parts.join(' - ').trim() || clean(rawTitle);
    const when = (date ?? '').replace(/^\w{3},\s*/, '').replace(/\s\d{2}:\d{2}:\d{2}\s\w+$/, '').trim();
    out.push({
      title: title.slice(0, 180),
      url: url.replace(/&amp;/g, '&'),
      snippet: [publisher && `Sumber: ${publisher}`, when && `Terbit: ${when}`, title].filter(Boolean).join(' · ').slice(0, 500),
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function wikipedia(query: string, limit: number): Promise<Source[]> {
  const json = await get(
    `https://id.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=${limit}&prop=extracts&exintro&explaintext&exchars=700&format=json`,
    8000,
  );
  if (!json) return [];
  try {
    const pages = JSON.parse(json)?.query?.pages ?? {};
    return Object.values<any>(pages)
      .sort((a, b) => a.index - b.index)
      .slice(0, limit)
      .map((p) => ({
        title: p.title,
        url: p.title ? `https://id.wikipedia.org/wiki/${encodeURIComponent(String(p.title).replace(/ /g, '_'))}` : `https://id.wikipedia.org/?curid=${p.pageid}`,
        snippet: String(p.extract ?? '').replace(/\s+/g, ' ').trim().slice(0, 500),
      }))
      .filter((s) => s.snippet.length > 30);
  } catch {
    return [];
  }
}

export interface SearchResult {
  query: string;
  provider: string;
  sources: Source[];
  error?: string;
}

/** Pertanyaan manusia diubah jadi kata kunci pencarian: klausa utama dulu, kata tanya & perintah dibuang. */
export function searchQuery(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').replace(/[?!;:]/g, ' ').trim();
  const STOP =
    /\b(halo|tolong|cari|cari tahu|jelaskan|gambarkan|berapa|apa|apakah|bagaimana|siapa|kapan|mengapa|kenapa|dimana|di mana|saja|sertakan|sumbernya|sumber|informasi|tentang|beritahu|ceritakan|ada|adalah|itu|ini|tersebut|juga|lagi|masih|bisa|dapat|akan|sudah|telah|tidak|belum|yang|dan|atau|ke|dari|untuk|dengan|pada|di|kepada|secara|berdasarkan|please|search|what|whats|how|why|when|where|who|tell|about|source|sources)\b/gi;
  const sanitize = (s: string) =>
    s
      .replace(STOP, ' ')
      .replace(/[^0-9A-Za-zÀ-ÿŐ-ſ\s]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

  const primary = oneLine.split(/\s+(?:dan|serta)\s+/i)[0];
  for (const candidate of [primary, oneLine]) {
    const words = sanitize(candidate)
      .split(' ')
      .filter((w) => w.length > 1)
      .slice(0, 8);
    if (words.length >= 2) return words.join(' ');
  }
  return (sanitize(oneLine) || oneLine).slice(0, 120);
}

/** Kata yang melekat di hampir semua judul (geografi/daftar) — jangan dihitung sebagai bukti relevansi. */
const GENERIC = new Set([
  'kabupaten', 'kecamatan', 'provinsi', 'kota', 'desa', 'daerah', 'wilayah', 'penduduk', 'daftar', 'tahun', 'artikel', 'wikipedia',
]);

const tokens = (q: string) =>
  Array.from(new Set(q.toLowerCase().split(/[^a-z0-9À-ÿŐ-ſ]+/).filter((w) => w.length > 2 && !/^\d{1,2}$/.test(w))));

/**
 * Kecocokan diukur per kata, hanya pada judul + awal cuplikan.
 * Artikel Wikipedia yang panjang sering menyebut "Nias" atau "sosial" sekilas — judul harus ikut cocok.
 */
function match(q: string, s: Source): { value: number; strong: number } {
  const titleWords = new Set(s.title.toLowerCase().split(/[^a-z0-9À-ÿŐ-ſ]+/));
  const headWords = new Set(`${s.title} ${s.snippet.slice(0, 160)}`.toLowerCase().split(/[^a-z0-9À-ÿŐ-ſ]+/));
  let hit = 0;
  let strong = 0;
  for (const t of tokens(q)) {
    if (!headWords.has(t)) continue;
    hit += 1;
    if (GENERIC.has(t)) continue;
    strong += titleWords.has(t) ? 2 : 1;
  }
  return { value: hit + strong * 2, strong };
}

function dedupeKey(s: Source): string {
  const host = /^https?:\/\/([^/]+)/.exec(s.url)?.[1] ?? s.url;
  return `${host.replace(/^www\./, '')}|${s.title.toLowerCase().slice(0, 48)}`;
}

/** Mesin dicoba berurutan di dalam satu permit agar tidak memicu request paralel baru. */
async function searchNow(query: string, limit: number): Promise<SearchResult> {
  const q = searchQuery(query);
  const distinctive = tokens(q).filter((t) => !GENERIC.has(t));
  const engines: { name: string; fn: (q: string, n: number) => Promise<Source[]> }[] = [
    { name: 'brave', fn: brave },
    { name: 'berita', fn: gnews },
    { name: 'wikipedia', fn: wikipedia },
  ];
  const buckets: { name: string; scored: { s: Source; m: { value: number; strong: number } }[] }[] = [];
  for (const e of engines) {
    let scored: { s: Source; m: { value: number; strong: number } }[] = [];
    try {
      scored = (await e.fn(q, Math.max(5, Math.ceil(limit * 0.75))))
        .map((s) => ({ s, m: match(q, s) }))
        .sort((a, b) => b.m.value - a.m.value);
    } catch {
      /* mesin mati/kena throttle — hasil dari mesin lain tetap dipakai */
    }
    buckets.push({ name: e.name, scored });
  }

  /** 2 hasil terbaik tiap mesin bergantian, supaya daftar sumber tidak berasal dari satu kolom saja. */
  const pick = (minStrong: number) => {
    const lists = buckets.map((b) => b.scored.filter((x) => x.m.strong >= minStrong));
    const out: { s: Source; name: string }[] = [];
    const seen = new Set<string>();
    for (let rank = 0; out.length < limit; rank += 1) {
      let added = false;
      for (let i = 0; i < lists.length; i += 1) {
        const item = lists[i][rank];
        if (!item || seen.has(dedupeKey(item.s))) continue;
        seen.add(dedupeKey(item.s));
        out.push({ s: item.s, name: buckets[i].name });
        added = true;
        if (out.length >= limit) break;
      }
      if (!added) break;
    }
    return out;
  };

  // Halaman generik ("Kabupaten X", "Amran Sulaiman") cuma cocok satu kata di badan teks: didahulukan yang benar-benar nyasar.
  const strict = pick(distinctive.length >= 2 ? 2 : 0);
  const picked = strict.length ? strict.slice(0, limit) : [];
  if (picked.length < limit) {
    const seen = new Set(picked.map((x) => dedupeKey(x.s)));
    for (const x of pick(0)) {
      if (picked.length >= limit) break;
      const key = dedupeKey(x.s);
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(x);
    }
  }
  const names = Array.from(new Set(picked.map((x) => x.name)));
  return { query: q, provider: names.join(' + ') || 'none', sources: picked.map((x) => x.s) };
}

export async function webSearch(query: string, limit = 6): Promise<SearchResult> {
  const q = searchQuery(query);
  try {
    return await withSearchPermit(() => searchNow(query, limit));
  } catch (e) {
    if (e instanceof SearchQueueError) return { query: q, provider: 'none', sources: [], error: e.message };
    throw e;
  }
}

/** Tautan RSS Google Berita hanya berpindah lewat JavaScript, jadi isi halamannya tidak bisa dibaca server. */
export const readableLink = (url: string) => !/news\.google\.com\/(rss\/)?articles\//i.test(url);

/** Isi teks sebuah halaman untuk kutipan lebih dalam. Halaman Wikipedia diambil lewat API agar bebas menu navigasi. */
export async function readPage(url: string, maxChars = 4000): Promise<string> {
  if (!readableLink(url)) return '';
  try {
    return await withSearchPermit(() => readPageNow(url, maxChars));
  } catch (e) {
    if (e instanceof SearchQueueError) return '';
    throw e;
  }
}

async function readPageNow(url: string, maxChars: number): Promise<string> {
  const wiki = /^(https?:\/\/[a-z-]+\.wikipedia\.org)\/wiki\/([^#?]+)$/i.exec(url);
  if (wiki) {
    // Judul Wikipedia bisa mengandung persen rusak (%2) dan melempar URIError: jangan matikan pencarian untuk satu tautan.
    let title: string;
    try {
      title = decodeURIComponent(wiki[2].replace(/_/g, ' '));
    } catch {
      title = wiki[2].replace(/_/g, ' ');
    }
    const json = await get(
      `${wiki[1]}/w/api.php?action=query&prop=extracts&explaintext&redirects=1&exchars=${Math.min(8000, maxChars * 3)}&titles=${encodeURIComponent(title)}&format=json`,
      9000,
    );
    try {
      const pages = JSON.parse(json)?.query?.pages ?? {};
      const first: any = Object.values(pages)[0] ?? {};
      const text = String(first?.extract ?? '').replace(/\s+/g, ' ').trim();
      if (text.length > 80) return text.slice(0, maxChars);
    } catch {
      /* jatuh ke pembacaan HTML */
    }
  }
  const html = await get(url, 12000);
  if (!html) return '';
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ');
  return clean(body).slice(0, maxChars);
}
