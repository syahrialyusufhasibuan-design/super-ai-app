/**
 * Pengubah balasan model jadi kontrak JSON.
 *
 * Model gratis kerap membalas dengan payung kode, kalimat pengantar, atau JSON yang terpotong
 * di tengah karena batas token. File ini menoleransi ketiga bentuk itu — dan hanya itu — supaya
 * modul berbasis kontrak (DocForge, Music Lab) tidak kehilangan jatah kuota hanya karena format.
 */

/** Tutup struktur JSON yang terputus di tengah nilai karena batas token. */
export function balanceJson(t: string): string {
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (const ch of t) {
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') stack.pop();
  }
  let out = t.replace(/,\s*"[^"]*"?\s*:?\s*$/, '').replace(/[,:\s]+$/, '');
  if (inStr) out += '"';
  return out + stack.reverse().join('');
}

/** Coba parse apa adanya, lalu blok kode, lalu versi yang dirapikan strukturnya. */
export function parseContract<T>(raw: string): T | null {
  const strip = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const tries: string[] = [strip];
  const m = strip.match(/\{[\s\S]*\}/);
  if (m) tries.push(m[0]);
  const cut = strip.match(/\{[\s\S]*/)?.[0];
  if (cut) tries.push(balanceJson(cut));
  for (const t of tries) {
    try {
      return JSON.parse(t) as T;
    } catch {
      /* coba variasi berikutnya */
    }
  }
  return null;
}
