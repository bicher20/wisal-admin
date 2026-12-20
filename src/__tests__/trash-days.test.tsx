// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App, Button } from 'antd';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// #66 : la durée de la corbeille vient de l'API (réglage trash.retentionDays), jamais « 30 jours » en dur
let days = 12;
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string) => {
      if (path === '/api/admin/content/trash/retention') return { days };
      throw new Error(`appel inattendu ${path}`);
    }),
  };
});
const { trashDuration, useTrashConfirm, useTrashDays } = await import('@/components/content/shared');

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
});
afterEach(cleanup);

function Essai() {
  const confirm = useTrashConfirm();
  const d = useTrashDays();
  return (
    <>
      <span data-testid="impact">{`Conservé pendant ${trashDuration(d)}`}</span>
      <Button onClick={() => confirm('Plateau médical', null, async () => undefined)}>Supprimer</Button>
    </>
  );
}

describe('Durée de la corbeille dans les textes de l’admin', () => {
  it('formulation sans nombre tant que la valeur n’est pas connue', () => {
    expect(trashDuration(undefined)).toBe('la durée réglée');
    expect(trashDuration(45)).toBe('45 jours');
  });

  it('la confirmation et les textes d’impact affichent la valeur réglée', async () => {
    days = 12;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <Essai />
        </App>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Conservé pendant 12 jours')).toBeTruthy();
    fireEvent.click(screen.getByText('Supprimer'));
    expect(await screen.findByText(/restaurable pendant 12 jours depuis la Corbeille/)).toBeTruthy();
    expect(screen.queryByText(/30 jours/)).toBeNull();
  });
});
