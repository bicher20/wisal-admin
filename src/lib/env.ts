import { z } from 'zod';

/** Variables publiques validées au démarrage (aucun secret : elles sont visibles dans le navigateur). */
const schema = z.object({
  NEXT_PUBLIC_API_URL: z.url(),
  /** Adresse du site public (liens « voir sur le site »). */
  NEXT_PUBLIC_SITE_URL: z.url().default('http://localhost:3000'),
  /** Adresse publique des médias (aperçu des images du CMS). */
  NEXT_PUBLIC_MEDIA_URL: z.url().default('http://localhost:4000/media'),
  /** Serveur de tuiles de la carte Wisal (PMTiles) ; à défaut, celui annoncé par l'API. */
  NEXT_PUBLIC_TILES_URL: z.url().optional(),
  NEXT_PUBLIC_TILES_STYLE: z.string().optional(),
});

export const env = schema.parse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
  NEXT_PUBLIC_MEDIA_URL: process.env.NEXT_PUBLIC_MEDIA_URL || undefined,
  NEXT_PUBLIC_TILES_URL: process.env.NEXT_PUBLIC_TILES_URL || undefined,
  NEXT_PUBLIC_TILES_STYLE: process.env.NEXT_PUBLIC_TILES_STYLE || undefined,
});

export const mediaPreview = (key?: string | null) => (key ? `${env.NEXT_PUBLIC_MEDIA_URL}/${key}-sm.webp` : undefined);
