'use client';

import { env } from '@/lib/env';

/** Blocs compressés (deflate-raw) puis encodés en base64url pour l'adresse de l'aperçu du site. */
async function encode(value: unknown): Promise<string> {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Ouvre l'aperçu des blocs non enregistrés sur le site (page /apercu, réservée aux rédacteurs connectés).
 * `mobile` : fenêtre de 390 px de large, comme un téléphone.
 */
export async function openPreview(slug: string, blocks: unknown[], mobile = false): Promise<string | null> {
  const d = await encode(blocks);
  if (d.length > 15_000) return 'Page trop longue pour l’aperçu : enregistrez puis utilisez « Voir sur le site ».';
  const url = `${env.NEXT_PUBLIC_SITE_URL}/apercu?page=${encodeURIComponent(slug)}&d=${d}`;
  window.open(url, mobile ? 'wisal-apercu-mobile' : '_blank', mobile ? 'popup,width=390,height=844' : undefined);
  return null;
}
