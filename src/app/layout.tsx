import { AntdRegistry } from '@ant-design/nextjs-registry';
import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import localFont from 'next/font/local';
import { Providers } from '@/components/providers';
import './globals.css';

const figtree = localFont({
  variable: '--font-figtree',
  display: 'swap',
  src: [
    { path: '../fonts/figtree-latin-400-normal.woff2', weight: '400' },
    { path: '../fonts/figtree-latin-500-normal.woff2', weight: '500' },
    { path: '../fonts/figtree-latin-600-normal.woff2', weight: '600' },
    { path: '../fonts/figtree-latin-700-normal.woff2', weight: '700' },
  ],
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
export const viewport: Viewport = { themeColor: '#054a87' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Rendu à la demande : nécessaire pour que Next.js applique le nonce de la CSP (src/proxy.ts) à ses scripts
  await connection();
  return (
    <html lang="fr" className={`${figtree.variable} ${lexend.variable}`}>
      <body>
        <AntdRegistry>
          <Providers>{children}</Providers>
        </AntdRegistry>
      </body>
    </html>
  );
}
