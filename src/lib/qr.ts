/** Kode QR lokal untuk tautan publikasi PWA — tanpa layanan gambar eksternal. */
import qrcode from 'qrcode-generator';

/** SVG kode QR (string) untuk teks apa pun; dipakai langsung atau lewat data URL. */
export function qrSvgMarkup(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

/** Data URL SVG yang aman dipakai sebagai `<img src>` di UI. */
export function qrDataUrl(text: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvgMarkup(text))}`;
}
