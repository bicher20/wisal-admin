// @vitest-environment jsdom
import { useQuery } from '@tanstack/react-query';
import { Button } from 'antd';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';

// Chaque écriture donne un retour clair : succès, refus (avec le champ concerné), erreur (A10-12 et suites)
let echec: 'panne' | 'refus' | null = null;
let bilan = { done: 2, failed: 0, results: [] as { ok: boolean; error?: string }[] };
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace() {} }), usePathname: () => '/statistiques' }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
      if (init?.method === 'POST' || init?.body) {
        if (echec === 'panne') throw new real.ApiError(500, 'INTERNAL_ERROR', 'Erreur interne. Réessayez plus tard.');
        if (echec === 'refus') throw new real.ApiError(400, 'VALIDATION_ERROR', 'Données invalides.', [{ path: ['phone'], message: 'Numéro invalide' }]);
        if (path.endsWith('/bulk')) return bilan;
        return { id: 'n1' };
      }
      return { connected: false, reason: 'not_configured', items: [], total: 0 };
    }),
  };
});
const { default: Statistiques } = await import('@/app/(admin)/statistiques/page');
const { useBulk } = await import('@/components/content/shared');
const { inOrder, saved, useAction } = await import('@/lib/hooks');
const { api } = await import('@/lib/api');

beforeAll(installerNavigateur);
beforeEach(() => void (echec = null));
afterEach(cleanup);

describe('retours visuels', { timeout: 90_000 }, () => {
  it.each([
    ['panne' as const, 'Erreur interne. Réessayez plus tard.'],
    [null, 'Chiffres actualisés'],
  ])('Statistiques, « Actualiser » (%s) : %s', async (e, message) => {
    echec = e;
    afficher(<Statistiques />);
    fireEvent.click(await screen.findByText('Actualiser', {}, { timeout: 40_000 }));
    expect(await screen.findByText(message, {}, { timeout: 20_000 })).toBeTruthy();
  });

  it('formulaire refusé : champ nommé, saisie gardée (le formulaire ne se ferme pas)', async () => {
    echec = 'refus';
    const resultats: boolean[] = [];
    function Essai() {
      const save = useAction(() => api('/x', { body: {} }), { success: 'Enregistré' });
      return <Button onClick={async () => void resultats.push(await saved(save.mutateAsync(undefined)))}>Envoyer</Button>;
    }
    afficher(<Essai />);
    fireEvent.click(screen.getByText('Envoyer'));
    expect(await screen.findByText('Données invalides. — phone : Numéro invalide')).toBeTruthy();
    expect(resultats).toEqual([false]);
    echec = null;
    fireEvent.click(screen.getByText('Envoyer'));
    await waitFor(() => expect(resultats).toEqual([false, true]));
  });

  it('enregistrement partiel : l’écran est relu', async () => {
    let lectures = 0;
    function Essai() {
      const q = useQuery({ queryKey: ['partiel'], queryFn: async () => ++lectures });
      const save = useAction(() => inOrder([async () => undefined, async () => { throw new Error('panne'); }]), { invalidate: [['partiel']] });
      return <Button onClick={() => save.mutate(undefined)}>Lecture {q.data}</Button>;
    }
    afficher(<Essai />);
    fireEvent.click(await screen.findByText('Lecture 1'));
    expect(await screen.findByText('Lecture 2')).toBeTruthy();
    expect(screen.getByText(/Enregistrement partiel/)).toBeTruthy();
  });

  it('action groupée : bilan des refus avec la première raison', async () => {
    bilan = { done: 1, failed: 1, results: [{ ok: true }, { ok: false, error: 'Annonce sans photo' }] };
    const fini = vi.fn();
    function Essai() {
      const bulk = useBulk();
      return <Button onClick={() => void bulk({ title: 'Publier ?', okText: 'Oui, publier', path: '/x/bulk', body: () => ({}), onDone: fini })}>Grouper</Button>;
    }
    afficher(<Essai />);
    fireEvent.click(screen.getByText('Grouper'));
    fireEvent.click(await screen.findByText('Oui, publier'));
    expect(await screen.findByText('1 traité(s), 1 refusé(s) : Annonce sans photo')).toBeTruthy();
    expect(fini).toHaveBeenCalledTimes(1);
  });
});
