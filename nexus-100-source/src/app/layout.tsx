import type { Metadata, Viewport } from 'next';
import './globals.css';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

export const metadata: Metadata = {
  title: 'SuperAI Studio — AI serba bisa, gratis tanpa API key',
  description:
    'Workspace AI all-in-one: chat, agen kerja, kode, riset web bersumber, pembuatan gambar, video reel, dan suara. Jalankan tanpa biaya dan tanpa kartu kredit.',
  applicationName: 'SuperAI Studio',
  keywords: ['AI gratis', 'tanpa API key', 'chat AI', 'gambar AI', 'video AI', 'TTS', 'STT', 'Indonesia'],
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      { url: '/icon-512.png', type: 'image/png', sizes: '512x512' },
    ],
    apple: '/icon-192.png',
  },
  appleWebApp: { capable: true, title: 'SuperAI Studio', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#4f46e5',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className="antialiased">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
