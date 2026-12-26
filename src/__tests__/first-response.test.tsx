// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FirstResponseGroup, FirstResponseStats } from '@/lib/types';

// Délai de première réponse (22/12/2026) : chiffres masqués sous 10 demandes, message explicite
const group = (over: Partial<FirstResponseGroup> = {}): FirstResponseGroup => ({
  leads: 0, responded: 0, pending: 0, missed: 0, closedWithoutResponse: 0, withinTarget: 0, rateBase: 0, sufficient: false, medianMinutes: null, p90Minutes: null, withinTargetRate: null, ...over,
});
let stats: FirstResponseStats;
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string) => {
      if (path === '/api/admin/crm/stats') return { total: stats.leads, firstResponse: stats };
      throw new Error(`appel inattendu ${path}`);
    }),
  };
});
const { PartnerResponsesCard, FirstResponseCard, FirstResponseTag, fmtBusinessMinutes } = await import('@/components/crm/first-response');

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
});
afterEach(cleanup);

const base = { targetMinutes: 120, minSample: 10, hours: { days: { '1': [9, 18] as [number, number] }, timeZone: 'Africa/Casablanca' }, byRubric: [], bySource: [] };
const renderCard = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FirstResponseCard />
    </QueryClientProvider>,
  );

describe('Délai de première réponse', () => {
  it('durées en heures ouvrées lisibles', () => {
    expect(fmtBusinessMinutes(null)).toBe('—');
    expect(fmtBusinessMinutes(45)).toBe('45 min');
    expect(fmtBusinessMinutes(120)).toBe('2 h');
    expect(fmtBusinessMinutes(95)).toBe('1 h 35');
    expect(fmtBusinessMinutes(605)).toBe('10 h 05');
  });

  it('pastille : sans réponse, dans l’objectif, hors objectif, API ancienne', () => {
    render(
      <>
        <FirstResponseTag lead={{ firstResponseMinutes: null, firstResponseOnTime: null }} />
        <FirstResponseTag lead={{ firstResponseMinutes: 75, firstResponseOnTime: true }} />
        <FirstResponseTag lead={{ firstResponseMinutes: 200, firstResponseOnTime: false }} />
      </>,
    );
    expect(screen.getByText('Sans réponse')).toBeTruthy();
    expect(screen.getByText('1 h 15')).toBeTruthy();
    expect(screen.getByText('3 h 20')).toBeTruthy();
  });

  it('aucun chiffre sous 10 demandes, avec un message clair', async () => {
    stats = { ...base, ...group({ leads: 6, responded: 4, rateBase: 5, missed: 1, pending: 1, withinTarget: 3 }) };
    renderCard();
    expect((await screen.findByTestId('first-response-insufficient')).textContent).toBe('Pas assez de demandes pour un chiffre fiable : 4 réponses sur la période, 10 au minimum.');
    expect(screen.queryByTestId('first-response-rate')).toBeNull();
    expect(screen.queryByText('%', { exact: false })).toBeNull();
  });

  it('médiane, 90e centile et part sous l’objectif, avec le détail par rubrique', async () => {
    stats = {
      ...base,
      ...group({ leads: 17, responded: 15, missed: 1, closedWithoutResponse: 1, withinTarget: 13, rateBase: 16, sufficient: true, medianMinutes: 50, p90Minutes: 130, withinTargetRate: 81 }),
      byRubric: [
        { rubric: 'finance', ...group({ leads: 14, responded: 12, sufficient: true, medianMinutes: 65, p90Minutes: 145, withinTargetRate: 77 }) },
        { rubric: 'immo', ...group({ leads: 3, responded: 3 }) },
      ],
    };
    renderCard();
    expect((await screen.findByTestId('first-response-rate')).textContent).toBe('81 %');
    expect(screen.getByText('50 min')).toBeTruthy();
    expect(screen.getByText('2 h 10')).toBeTruthy();
    expect(screen.getByText('77 %')).toBeTruthy();
    expect(screen.getByText('1 h 05')).toBeTruthy();
    expect(screen.getByText(/moins de 10 demandes, pas de chiffre affiché/)).toBeTruthy();
  });

  it('réponses des professionnels et partenaires : aucun taux sous le minimum', () => {
    render(<PartnerResponsesCard data={{ minSample: 10, professionals: { sent: 24, viewed: 20, responded: 15, rate: 63, medianHours: 30 }, partners: { sent: 6, responded: 2, rate: null } }} />);
    const t = screen.getByTestId('partner-responses').textContent!;
    expect(t).toMatch(/63 %.*24 transmissions · 20 lues · 15 réponses/);
    expect(t).toMatch(/Autres partenaires—6 envois notés/);
  });
});
