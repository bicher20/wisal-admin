// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';

// A10-10 : une illustration générée porte « IA » ; A10-3 : où un média est utilisé (brouillon, historique, publicité)
const media = { id: 'm1', key: 'cms/x', kind: 'image', title: 'Fauteuil', alt: 'Fauteuil dentaire', focalX: 50, focalY: 50, width: 10, height: 10, bytes: 1000, durationS: null, version: 1, createdAt: '2026-12-01T10:00:00Z', small: 'http://media.test/s.webp' };
let usages: object;
let origine: string | null;
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: vi.fn(async (path: string) => {
    if (path === '/api/admin/mediatheque') return { total: 1, items: [{ ...media, origine, usages: 3 }] };
    if (path === '/api/admin/mediatheque/m1') return { ...media, origine, usages };
    return { items: [], total: 0 };
  }),
}));
const { default: Page } = await import('@/app/(admin)/cms/medias/page');
beforeAll(installerNavigateur);
afterEach(cleanup);
const ouvrir = async () => {
  afficher(<Page />);
  fireEvent.click(await screen.findByText('Fauteuil', {}, { timeout: 40_000 }));
  await screen.findByText('Utilisé dans', {}, { timeout: 40_000 });
};

describe('médiathèque', { timeout: 90_000 }, () => {
  it('image générée : étiquette « IA » sur la vignette et la fiche ; usages détaillés', async () => {
    origine = 'ia';
    usages = {
      pages: [{ id: 'p1', type: 'article', slug: 'a', locale: 'fr', title: 'Article', status: 'draft', lieux: ['brouillon', 'version'] }],
      settings: [], publicites: [{ id: 'c1', title: 'Campagne de rentrée' }], count: 2,
    };
    await ouvrir();
    expect(screen.getAllByText('IA').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Brouillon')).toBeTruthy();
    expect(screen.getByText('Ancienne version')).toBeTruthy();
    expect(screen.getByText(/Campagne de rentrée/)).toBeTruthy();
    expect(screen.queryByText('Voir')).toBeNull();
  });
  it('photo envoyée, API sans le détail des endroits : ni « IA », ni erreur', async () => {
    origine = null;
    usages = { pages: [{ id: 'p1', type: 'article', slug: 'a', locale: 'fr', title: 'Article', status: 'published' }], settings: ['seo.home'], count: 2 };
    await ouvrir();
    expect(screen.queryByText('IA')).toBeNull();
    expect(screen.getByText('Voir')).toBeTruthy();
    expect(screen.getByText('Réglages : seo.home')).toBeTruthy();
  });
});
