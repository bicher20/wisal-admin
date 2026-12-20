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
});
