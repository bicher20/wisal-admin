import { NextResponse, type NextRequest } from 'next/server';
import { buildAdminCsp } from '@/lib/csp';

/**
 * CSP stricte à nonce (une valeur aléatoire par requête) sur toutes les pages du back-office.
 * Les pages sont rendues à la demande (voir app/layout.tsx) : Next.js ajoute le nonce à ses propres scripts.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const local = process.env.NODE_ENV !== 'production' || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(process.env.NEXT_PUBLIC_API_URL ?? '');
  const csp = buildAdminCsp(nonce, { apiUrl: process.env.NEXT_PUBLIC_API_URL, mediaUrl: process.env.NEXT_PUBLIC_MEDIA_URL, tilesUrl: process.env.NEXT_PUBLIC_TILES_URL, dev: local });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|favicon.ico|icon.svg|brand/).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
