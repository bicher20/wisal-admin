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
};
export const CMS_STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Brouillon', color: 'default' },
  scheduled: { label: 'Programmée', color: 'processing' },
  published: { label: 'Publiée', color: 'success' },
  archived: { label: 'Archivée', color: 'default' },
};
/** Adresse publique d'une page selon son type (pages du site). */
export function publicPath(p: { type: string; slug: string }) {
  const base: Record<string, string> = { page: '', article: '/blog', guide: '/guides', faq: '/faq', city: '/villes', legal: '' };
  return `${base[p.type] ?? ''}/${p.slug}`;
}
