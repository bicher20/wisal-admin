import { AntdRegistry } from '@ant-design/nextjs-registry';
import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import localFont from 'next/font/local';
import { Providers } from '@/components/providers';
import './globals.css';
import { BRAND } from '@/lib/brand';

// Inter (texte) et Lexend (titres), auto-hébergées : mêmes polices que le site (refonte du 20/12/2026)
const inter = localFont({
  variable: '--font-inter',
  display: 'swap',
  src: [{ path: '../fonts/inter-latin-wght-normal.woff2', weight: '100 900' }],
});
// Lexend : police du logo Wisal.ma, pour les titres
const lexend = localFont({
  variable: '--font-lexend',
  display: 'swap',
  src: [
    { path: '../fonts/lexend-latin-wght-normal.woff2', weight: '100 900' },
    { path: '../fonts/lexend-latin-ext-wght-normal.woff2', weight: '100 900' },
  ],
});

export const metadata: Metadata = {
  title: { default: 'Wisal.ma — Administration', template: '%s — Admin Wisal.ma' },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: BRAND.cream };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Rendu à la demande : nécessaire pour que Next.js applique le nonce de la CSP (src/proxy.ts) à ses scripts
  await connection();
  return (
    <html lang="fr" className={`${inter.variable} ${lexend.variable}`}>
      <body>
        <AntdRegistry>
          <Providers>{children}</Providers>
        </AntdRegistry>
      </body>
    </html>
  );
}
