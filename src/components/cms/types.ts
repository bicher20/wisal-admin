import { ApiError } from '@/lib/api';

export type CmsStatus = 'draft' | 'scheduled' | 'published' | 'archived';
export type CmsPageRow = { id: string; type: string; slug: string; title: string; status: CmsStatus; publishAt: string | null; version: number; updatedAt: string };
export type CmsPage = CmsPageRow & {
  excerpt: string | null;
  coverKey: string | null;
  rubric: string | null;
  city: string | null;
  blocks: Record<string, unknown>[];
  seo: { title?: string; description?: string; ogImage?: string; noindex?: boolean; canonical?: string };
  publishedAt: string | null;
  /** Brouillon enregistré (non visible sur le site) : appliqué par « Publier ». */
  draft: Partial<Pick<CmsPage, 'title' | 'slug' | 'excerpt' | 'coverKey' | 'rubric' | 'city' | 'blocks' | 'seo'>> | null;
  draftUpdatedAt: string | null;
  draftUpdatedById: string | null;
};
export const CMS_STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  scheduled: { label: 'Programmée', color: 'processing' },
  published: { label: 'Publiée', color: 'success' },
  archived: { label: 'Archivée', color: 'default' },
};
/** Adresse publique d'une page selon son type, identique aux adresses du site (Media, pages villes, pages légales). */
export function publicPath(p: { type: string; slug: string; locale?: string }) {
  const lang = p.locale && p.locale !== 'fr' ? `/${p.locale}` : '';
  if (p.type === 'article') return `/media/${p.slug}`;
  if (p.type === 'guide') return `/media/guides/${p.slug}`;
  if (p.type === 'faq') return `/faq/${p.slug}`;
  // Page ville : adresse « immo-fes » → /immo/ville/fes
  if (p.type === 'city') {
    const m = /^(immo|transfer|career)-(.+)$/.exec(p.slug);
    return m ? `/${m[1]}/ville/${m[2]}` : `/villes`;
  }
  if (p.type === 'page' && p.slug === 'accueil') return lang || '/';
  return `${lang}/${p.slug}`;
}

/**
 * Dernier contrôle avant l'envoi d'une page : titre et adresse présents, blocs lus à l'écran. Un formulaire pas (ou plus)
 * affiché rend des valeurs vides : les envoyer remplacerait la page par une page blanche.
 */
export function assertComplete(v: { title?: string; slug?: string; blocks?: unknown[] }, page: Pick<CmsPage, 'blocks' | 'draft'>) {
  const had = (page.draft?.blocks ?? page.blocks ?? []).length > 0;
  if (v.title?.trim() && v.slug?.trim() && (v.blocks !== undefined || !had)) return;
  throw new ApiError(0, 'NOT_LOADED', 'Rien n’a été envoyé : le contenu de la page n’est pas affiché. Rechargez la page avant d’enregistrer.');
}
