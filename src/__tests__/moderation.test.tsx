// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, type Appel } from './aide/ecran';

// Modération : photos vues avant décision (A01-11), version lue envoyée (A01-10), lien d'un signalement (A10-6), cession anonyme
const V1 = '2026-12-23T09:00:00.000Z';
const V2 = '2026-12-23T09:05:00.000Z';
const annonce = (over: object = {}) => ({
  id: 'a1', slug: 'local', rubric: 'immo', ownerId: 'o', organizationId: null, status: 'pending_review', transaction: 'rent', category: 'office', title: 'Local à Fès', description: 'Première version',
  city: 'Fès', district: null, price: 9000, priceUnit: 'month', details: {}, contactMode: 'wisal', rejectionReason: null, featuredUntil: null, viewsCount: 0, contactsCount: 0, publishedAt: null, expiresAt: null, updatedAt: V1, createdAt: V1, ...over,
});
const photo = (n: number) => ({ id: `p${n}`, small: `http://media.test/${n}-sm.webp`, large: `http://media.test/${n}-lg.webp` });
let ligne: ReturnType<typeof annonce>;
let fiche: (ReturnType<typeof annonce> & { photoItems: unknown[]; trash?: unknown }) | null;
let decision: (body: Record<string, unknown>) => unknown;
let id: string | null = null;
const appels: Appel[] = [];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(id ? { id } : {}), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  const api = vi.fn(async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    appels.push({ path, method: init?.method ?? (init?.body ? 'POST' : 'GET'), body: init?.body });
    if (path === '/api/admin/moderation/listings') return { items: [ligne] };
    if (path.startsWith('/api/admin/content/listings/')) {
      if (!fiche) throw new real.ApiError(404, 'NOT_FOUND', 'Annonce introuvable.');
      return fiche;
    }
    if (path.endsWith('/decision')) return decision(init!.body!);
    return { items: [] };
  });
  return { ...real, api, apiWithNewFields: (path: string, init: { body: Record<string, unknown> }) => api(path, init) };
});
const { ApiError } = await import('@/lib/api');
const { default: Page } = await import('@/app/(admin)/moderation/annonces/page');

beforeAll(installerNavigateur);
beforeEach(() => {
  ligne = annonce();
  fiche = { ...annonce(), photoItems: [photo(1), photo(2)] };
  decision = () => ({ status: 'published' });
  id = null;
  appels.length = 0;
});
afterEach(cleanup);
const ouvrir = async () => {
  afficher(<Page />);
  fireEvent.click(await screen.findByText('Local à Fès', {}, { timeout: 30_000 }));
};
const decisions = () => appels.filter((a) => a.path.endsWith('/decision')).map((a) => a.body);

describe('fiche de modération', { timeout: 60_000 }, () => {
  it('les photos s’affichent avant la décision, qui porte la version lue (A01-11, A01-10)', async () => {
    await ouvrir();
    await waitFor(() => expect(screen.getAllByRole('img', { name: /Photo \d de l’annonce/ })).toHaveLength(2), { timeout: 20_000 });
    fireEvent.click(screen.getByText('Approuver et publier'));
    await waitFor(() => expect(decisions()).toEqual([{ decision: 'approve', updatedAt: V1 }]));
  });

  it('annonce modifiée entre-temps : nouvelle version affichée, rien n’est décidé, puis décision sur cette version (A01-10)', async () => {
    decision = (b) => {
      if (b.updatedAt !== V2) throw new ApiError(409, 'LISTING_CHANGED', 'L’annonceur a modifié cette annonce depuis son ouverture.');
      return { status: 'published' };
    };
    await ouvrir();
    await screen.findByText('Photos (2)', {}, { timeout: 20_000 });
    fiche = { ...annonce({ updatedAt: V2, description: 'Deuxième version' }), photoItems: [photo(3)] };
    fireEvent.click(screen.getByText('Approuver et publier'));
    expect(await screen.findByText('Deuxième version', {}, { timeout: 20_000 })).toBeTruthy();
    expect(screen.getByText(/vient de modifier cette annonce/)).toBeTruthy();
    fireEvent.click(screen.getByText('Approuver et publier'));
    await waitFor(() => expect(decisions()).toEqual([{ decision: 'approve', updatedAt: V1 }, { decision: 'approve', updatedAt: V2 }]));
  });

  it('photos illisibles : approbation bloquée, nouvel essai proposé', async () => {
    fiche = null;
    await ouvrir();
    expect(await screen.findByText('Photos non chargées', {}, { timeout: 20_000 })).toBeTruthy();
    expect((screen.getByText('Approuver et publier').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('cession : contact direct jamais proposé, rappel d’anonymat sur les photos', async () => {
    ligne = annonce({ rubric: 'transfer' });
    fiche = { ...ligne, photoItems: [photo(1)] };
    await ouvrir();
    expect(await screen.findByText(/le contact passe toujours par l’équipe Wisal/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(screen.queryByText('Via l’équipe Wisal (recommandé)')).toBeNull();
    expect(screen.getByText(/aucune photo ne montre d’enseigne/)).toBeTruthy();
  });
});

describe('lien d’un signalement (A10-6)', { timeout: 60_000 }, () => {
  it('?id=<annonce publiée> : sa fiche s’ouvre, même absente de la file', async () => {
    id = 'a9';
    fiche = { ...annonce({ id: 'a9', status: 'published', description: 'Annonce signalée en ligne' }), photoItems: [] };
    afficher(<Page />);
    expect(await screen.findByText('Annonce signalée en ligne', {}, { timeout: 30_000 })).toBeTruthy();
    expect(appels.map((a) => a.path)).toContain('/api/admin/content/listings/a9');
    expect(screen.queryByText('Approuver et publier')).toBeNull();
  });
  it('annonce supprimée : dit clairement', async () => {
    id = 'a9';
    fiche = null;
    afficher(<Page />);
    expect(await screen.findByText('Annonce supprimée', {}, { timeout: 30_000 })).toBeTruthy();
  });
});
