// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// API simulée : mesure de l'espace (et nouvelle mesure à la demande) + enregistrement des réglages
const puts: { path: string; body: unknown }[] = [];
let measures = 0;
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
      if (path.startsWith('/api/admin/stockage/usage')) {
        measures++;
        return {
          measuredAt: '2026-12-20T08:00:00Z',
          totals: { public: 3_400_000, private: 320_000, quarantine: 0 },
          folders: [
            { zone: 'public', folder: 'listings', files: 220, bytes: 2_000_000 },
            { zone: 'private', folder: 'career_cv', files: 3, bytes: 90_000 },
          ],
          documents: { count: 4, originalBytes: 2_000_000, storedBytes: 500_000, sharedFiles: 1 },
        };
      }
      if (init?.method === 'PUT') {
        puts.push({ path, body: init.body });
        return {};
      }
      if (path === '/api/admin/settings') return { ...settings, 'trash.retentionDays': 12, 'audit.retentionMonths': 60 }; // relu juste avant l'envoi (E15)
      throw new Error(`appel inattendu ${path}`);
    }),
  };
});
const { StockageTab } = await import('@/components/ops/stockage-tab');

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
});
afterEach(cleanup);

const settings = {
  'storage.images': { quality: 80, thumbQuality: 75, maxPx: 1600 },
  'storage.limits': { imageMb: 10, documentMb: 25, cvMb: 5, labFileMb: 50, videoMb: 80 },
  'storage.documents': { compressPdf: true, pdfImageMaxPx: 2500, pdfJpegQuality: 80, optimizeImages: true, compress3d: true, dedupe: true },
  'storage.retention': { cvApplicationMonths: 0, tempHours: 24, unusedMediaDays: 0 },
};

describe('Paramètres → Stockage', () => {
  it('affiche l’espace par rubrique en français, le gain des documents, et mesure à la demande', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <StockageTab s={settings} />
        </App>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Photos des annonces (Immobilier, Cession, Emploi)')).toBeTruthy();
    expect(screen.getByText('CV des profils candidats')).toBeTruthy();
    expect(screen.getByText(/1 envoi\(s\) identique\(s\) partagé\(s\)/)).toBeTruthy();
    expect(screen.getByText('Gagné sur les documents')).toBeTruthy();
    expect(screen.getAllByText('1.4 Mo').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('stockage-mesurer'));
    await waitFor(() => expect(measures).toBe(2));
    expect(screen.getByText('Candidatures et CV : effacer après (mois sans nouvelle)')).toBeTruthy();
    expect(puts).toHaveLength(0);
  });

  it('corbeille et journal d’audit : valeurs réglées affichées, enregistrement des deux réglages (#65, #66)', async () => {
    puts.length = 0;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <StockageTab s={{ ...settings, 'trash.retentionDays': 12, 'audit.retentionMonths': 60 }} />
        </App>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/effacés, fichiers compris, après 12 jours/)).toBeTruthy();
    const item = screen.getByText('Corbeille : contenus restaurables pendant (jours)').closest('.ant-form-item') as HTMLElement;
    // Champ numérique chargé à la demande par ProForm
    const champ = await waitFor(() => {
      const el = item.querySelector('input');
      if (!el) throw new Error('champ pas encore affiché');
      return el;
    });
    expect(champ.value).toBe('12');
    fireEvent.change(champ, { target: { value: '45' } });
    // Seuls les réglages changés partent (E15) : les deux le sont ici
    fireEvent.change(document.querySelector('input[id$="auditMonths"]')!, { target: { value: '72' } });
    const carte = champ.closest('.ant-card') as HTMLElement;
    fireEvent.click(Array.from(carte.querySelectorAll('button')).find((b) => b.textContent?.replace(/\s/g, '') === 'Enregistrer')!);
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts).toEqual([
      { path: '/api/admin/settings/trash.retentionDays', body: { value: 45 } },
      { path: '/api/admin/settings/audit.retentionMonths', body: { value: 72 } },
    ]);
  });
});
