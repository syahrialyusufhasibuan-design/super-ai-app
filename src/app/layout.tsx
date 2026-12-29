import type { Metadata, Viewport } from 'next';
import './globals.css';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

export const metadata: Metadata = {
  title: 'SuperAI Studio — AI serba bisa, gratis tanpa API key',
  description:
    'Ruang kerja AI di komputer Anda: menulis dokumen, membuat gambar dan video, membangun aplikasi, serta bertanya ke AI. Jalan tanpa API key wajib.',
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
