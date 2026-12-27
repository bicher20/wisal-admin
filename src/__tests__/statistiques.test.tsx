// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { canOpen, filterMenu } from '@/lib/permissions';

// API simulée : réponses de /api/admin/stats/* (connecté ou non selon le test)
let connected = true;
let projets = true;
const calls: { path: string; query?: Record<string, unknown> }[] = [];
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string, init?: { query?: Record<string, unknown> }) => {
      calls.push({ path, query: init?.query });
      if (!connected) return path.endsWith('/search-console') ? { connected: false, reason: 'not_configured', serviceAccount: null } : { connected: false, reason: 'not_configured' };
      if (path.endsWith('/overview'))
        return {
          connected: true,
          period: { from: '2026-12-01', to: '2026-12-07', startAt: 0, endAt: 1, unit: 'day' },
          previous: { from: '2026-11-24', to: '2026-11-30', startAt: 0, endAt: 1, unit: 'day' },
          totals: { visitors: 1240, pageviews: 5310, visits: 1500, bounceRate: 41.2, avgDurationS: 95 },
          previousTotals: { visitors: 1000, pageviews: 5000, visits: 1400, bounceRate: 45, avgDurationS: 80 },
          series: [{ x: '2026-12-01T00:00:00Z', pageviews: 700, visits: 200 }, { x: '2026-12-02T00:00:00Z', pageviews: 820, visits: 230 }],
          previousSeries: [{ x: '2026-11-24T00:00:00Z', pageviews: 600, visits: 180 }],
          realtime: 4,
          breakdowns: { sources: [{ name: 'google.com', value: 610 }], channels: [{ name: 'organicSearch', value: 700 }], devices: [{ name: 'mobile', value: 900 }], browsers: [], os: [], countries: [{ name: 'MA', value: 1100 }], cities: [{ name: 'Casablanca', value: 500 }], pages: [{ name: '/immo', value: 900 }], entries: [], campaigns: [] },
          dashboardUrl: null,
        };
      if (path.endsWith('/funnels'))
        return { connected: true, audience: { connected: true }, period: {}, items: [{ rubrique: 'immo', vues: 400, contacts: 40, leads: 12, conversions: 3, tauxContact: 0.1, tauxLead: 0.03, tauxConversion: 0.25 }], ...(projets ? { projets: { crees: 14, parType: [{ type: 'creation', nombre: 14 }], etapesCommencees: [{ etape: 'local', nombre: 9 }], abandon: { jours: 60, projets: 3, etapes: [{ etape: 'finance', nombre: 2 }] } } } : {}) };
      if (path.endsWith('/events')) return { connected: true, period: {}, previous: null, items: [{ key: 'projet_cree', label: 'Projet de cabinet créé', source: 'server', count: 14, previous: null, disabled: false }] };
      if (path.endsWith('/status')) return { catalog: [{ key: 'projet_cree', description: 'Définition venue de l’API.' }] };
      if (path.endsWith('/search'))
        return { connected: true, period: {}, total: 300, sansResultat: 30, tauxSansResultat: 0.1, termes: [{ name: 'local casablanca', value: 40 }], termesSansResultat: [{ name: 'fauteuil occasion agadir', value: 7 }], parRubrique: [], sansResultatParRubrique: [], filtres: [], seuilTermes: 3 };
      if (path.endsWith('/vitals'))
        return { connected: true, period: {}, samples: 120, metrics: [{ key: 'lcp', p50: 1500, p75: 2100, p95: 3800, note: 'bon', seuils: [2500, 4000] }, { key: 'cls', p50: 0.01, p75: 0.3, p95: 0.5, note: 'mauvais', seuils: [0.1, 0.25] }], pagesLcp: [], devicesLcp: [] };
      throw new Error(`appel inattendu ${path}`);
    }),
  };
});
const { OverviewTab, EventsTab, FunnelsTab, ProjectsTab, SearchTab, VitalsTab, SearchConsoleTab } = await import('@/components/stats/tabs');

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
});
afterEach(cleanup);

const RANGE = { from: '2026-12-01', to: '2026-12-07', compare: 'prev' as const };
const wrap = (el: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App>{el}</App>
    </QueryClientProvider>,
  );

describe('Statistiques — droits', () => {
  it('section réservée à can_view_stats (commercial, modération, super admin)', () => {
    expect(canOpen('/statistiques', new Set(['can_access_admin', 'can_view_stats']))).toBe(true);
    expect(canOpen('/statistiques', new Set(['can_access_admin', 'can_edit_content']))).toBe(false);
    const menu = filterMenu([{ path: '/', name: 'Tableau de bord' }, { path: '/statistiques', name: 'Statistiques' }], new Set(['can_access_admin']));
    expect(menu.map((m) => m.name)).toEqual(['Tableau de bord']);
  });
});

describe('Statistiques — écrans', () => {
  it('vue d’ensemble : chiffres clés, variation, canaux et pays en français, période demandée à l’API', async () => {
    connected = true;
    calls.length = 0;
    wrap(<OverviewTab range={RANGE} />);
    expect(await screen.findByText('1 240')).toBeTruthy();
    expect(screen.getByText(/\+24 %/)).toBeTruthy();
    expect(screen.getByText('Recherche (Google, Bing…)')).toBeTruthy();
    expect(screen.getByText('Maroc')).toBeTruthy();
    expect(screen.getByText('Téléphone')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Pages vues : 2 points/ })).toBeTruthy();
    expect(calls[0]).toMatchObject({ path: '/api/admin/stats/overview', query: RANGE });
  });

  it('entonnoirs, recherche sans résultat et Core Web Vitals (note avec libellé, pas seulement la couleur)', async () => {
    connected = true;
    wrap(
      <>
        <FunnelsTab range={RANGE} />
        <SearchTab range={RANGE} />
        <VitalsTab range={RANGE} />
      </>,
    );
    expect(await screen.findAllByText('Immobilier')).toBeTruthy();
    expect(await screen.findByText('fauteuil occasion agadir')).toBeTruthy();
    expect(await screen.findByText('2,1 s')).toBeTruthy();
    expect(screen.getByText('Bon')).toBeTruthy();
    expect(screen.getByText('Mauvais')).toBeTruthy();
  });

  it('projet de cabinet : créés, étapes et arrêts, avec leur définition ; API d’avant : dit que cela arrive', async () => {
    connected = true;
    projets = true;
    wrap(<ProjectsTab range={RANGE} />);
    expect(await screen.findByText('Création de cabinet : 14')).toBeTruthy();
    expect(screen.getByText('Local')).toBeTruthy();
    expect(screen.getByText('Financement')).toBeTruthy();
    expect(screen.getByText(/plus de 60 jours/)).toBeTruthy();
    cleanup();
    projets = false;
    wrap(<ProjectsTab range={RANGE} />);
    expect(await screen.findByText(/pas encore disponible/)).toBeTruthy();
    projets = true;
  });

  it('évènements : définition de l’API sous chaque nom ; seuil des termes de recherche dit', async () => {
    connected = true;
    wrap(<><EventsTab range={RANGE} /><SearchTab range={RANGE} /></>);
    expect(await screen.findByText('Définition venue de l’API.')).toBeTruthy();
    expect(await screen.findByText(/cherché moins de 3 fois/)).toBeTruthy();
  });

  it('non connecté : état explicite (Umami) et guide Search Console', async () => {
    connected = false;
    wrap(
      <>
        <OverviewTab range={RANGE} />
        <SearchConsoleTab range={RANGE} />
      </>,
    );
    expect(await screen.findByText('Mesure d’audience pas encore branchée')).toBeTruthy();
    expect(await screen.findByText('Google Search Console non connectée')).toBeTruthy();
    expect(screen.getByText('Créer la propriété wisal.ma')).toBeTruthy();
    expect(screen.getByText('Coller la clé dans Dokploy')).toBeTruthy();
  });
});
