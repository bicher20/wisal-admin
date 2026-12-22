// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// API simulée : configuration du studio, lancement, suivi (en cours puis proposée), validation et rejet
const posts: { path: string; body: unknown }[] = [];
let detailCalls = 0;
let disponible: boolean | undefined = true;
const generation = (statut: string) => ({
  id: 'g1',
  demandeurId: 'u1',
  fournisseur: 'factice',
  modele: 'factice-1',
  modelePrompt: 'salle-soins@v1',
  prompt: 'Salle de soins dentaire moderne, lumière naturelle',
  parametres: {},
  format: '16:9',
  nbVariantes: 2,
  statut,
  motif: null,
  coutEstime: 0,
  mediaAssetId: null,
  varianteValidee: null,
  createdAt: '2026-12-22T09:00:00Z',
  updatedAt: '2026-12-22T09:00:00Z',
  variantes:
    statut === 'proposee'
      ? [1, 2].map((n) => ({ numero: n, largeur: 1024, hauteur: 576, octets: 40_960, apercu: `/api/admin/visuels/g1/variantes/${n}/apercu` }))
      : [],
});
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
      if (path === '/api/admin/visuels/modeles')
        return {
          modeles: [
            { id: 'salle-soins', libelle: 'Salle de soins', usage: 'Accueil, bandeaux', version: 1 },
            { id: 'accueil', libelle: 'Accueil du cabinet', usage: 'Rubriques', version: 2 },
          ],
          formats: ['16:9', '4:3', '1:1', '9:16'],
          variantesMax: 4,
          fournisseur: 'factice',
          ...(disponible === undefined ? {} : { disponible }),
          budget: { plafond: 20, devise: 'USD', consomme: 5, restant: 15, mois: '2026-12' },
        };
      if (init?.body !== undefined) {
        posts.push({ path, body: init.body });
        if (path === '/api/admin/visuels') return generation('en_attente');
        if (path.endsWith('/valider')) return { generation: { ...generation('validee'), varianteValidee: 1 }, media: { id: 'm1' } };
        return generation('rejetee');
      }
      if (path === '/api/admin/visuels') return { total: 0, items: [] };
      if (path === '/api/admin/visuels/g1') return generation(++detailCalls > 1 ? 'proposee' : 'en_cours');
      throw new Error(`appel inattendu ${path}`);
    }),
  };
});
const { StudioVisuel } = await import('@/components/cms/studio-visuel');

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  // Typography (ellipsis) et Tabs observent leur taille : absent de jsdom
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
});
beforeEach(() => {
  posts.length = 0;
  detailCalls = 0;
  disponible = true;
});
afterEach(cleanup);

const rendre = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App>
        <StudioVisuel />
      </App>
    </QueryClientProvider>,
  );

describe('Médiathèque → Studio visuel', () => {
  it('affiche le budget et l’avertissement, lance une génération, suit le statut puis valide une variante avec texte alternatif obligatoire', async () => {
    rendre();
    expect(await screen.findByTestId('visuels-budget')).toBeTruthy();
    expect(screen.getByTestId('visuels-budget').textContent).toContain('consommés sur 20 USD');
    expect(screen.getByText(/ne jamais l’utiliser pour une annonce, un produit, un avant\/après, un témoignage ou un logo/)).toBeTruthy();
    expect(screen.getByText('Aucune génération pour l’instant.')).toBeTruthy();

    fireEvent.click(screen.getByTestId('visuels-lancer'));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ path: '/api/admin/visuels', body: { modele: 'salle-soins', format: '16:9', variantes: 2 } });

    // Polling : « En cours » puis « À valider » avec les deux variantes côte à côte (aperçus privés servis par l'API)
    expect((await screen.findByTestId('visuels-statut')).textContent).toBe('En cours');
    await waitFor(() => expect(screen.getByTestId('visuels-statut').textContent).toBe('À valider'), { timeout: 5000 });
    const imgs = screen.getAllByRole('img', { name: /Variante \d proposée/ }) as HTMLImageElement[];
    expect(imgs.map((i) => i.src)).toEqual(['http://api.test/api/admin/visuels/g1/variantes/1/apercu', 'http://api.test/api/admin/visuels/g1/variantes/2/apercu']);

    // Validation : refusée sans texte alternatif, envoyée avec
    fireEvent.click(screen.getByTestId('visuels-valider-1'));
    const enregistrer = await screen.findByRole('button', { name: /Enregistrer/ });
    fireEvent.click(enregistrer);
    expect(await screen.findByText('Le texte alternatif est obligatoire.')).toBeTruthy();
    expect(posts).toHaveLength(1);
    // Champ chargé à la demande par ProForm
    const item = screen.getByText('Le texte alternatif est obligatoire.').closest('.ant-form-item') as HTMLElement;
    const champAlt = await waitFor(
      () => {
        const el = item.querySelector('textarea');
        if (!el) throw new Error('champ pas encore affiché');
        return el;
      },
      { timeout: 5000 },
    );
    fireEvent.change(champAlt, { target: { value: 'Salle de soins lumineuse avec fauteuil dentaire' } });
    fireEvent.click(enregistrer);
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toEqual({ path: '/api/admin/visuels/g1/valider', body: { numero: 1, alt: 'Salle de soins lumineuse avec fauteuil dentaire' } });
  }, 15_000);

  it('serveur sans fournisseur utilisable (disponible: false) : message clair, lancement désactivé', async () => {
    disponible = false;
    rendre();
    expect((await screen.findByTestId('visuels-indisponible')).textContent).toContain('Studio visuel indisponible');
    expect(screen.queryByTestId('visuels-factice')).toBeNull();
    expect((screen.getByTestId('visuels-lancer') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('visuels-lancer'));
    expect(posts).toHaveLength(0);
  });

  it('fournisseur factice disponible (développement, recette autorisée) : avertissement « images factices » ; ancienne API sans « disponible » : lancement possible', async () => {
    disponible = undefined;
    rendre();
    expect((await screen.findByTestId('visuels-factice')).textContent).toContain('images factices');
    expect(screen.queryByTestId('visuels-indisponible')).toBeNull();
    expect((screen.getByTestId('visuels-lancer') as HTMLButtonElement).disabled).toBe(false);
  });
});
