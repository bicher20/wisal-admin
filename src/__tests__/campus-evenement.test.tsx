// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur, saisirDate, type Appel } from './aide/ecran';

// A03-17 : un champ vidé est effacé, une date incohérente donne un message clair, une API trop ancienne aussi
const initial = { id: 'e1', title: 'Forum dentaire de Rabat', kind: 'fair', description: 'Une journée de rencontres pour les étudiants.', city: 'Rabat', venue: 'Palais', startsAt: '2027-05-12T09:00:00.000Z', endsAt: null, organizer: null, externalUrl: 'https://perime.ma', status: 'published' };
let evenement: typeof initial;
let refus: { code: string; path: string[]; message: string }[] | null = null;
const appels: Appel[] = [];
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), usePathname: () => '/' }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return {
    ...real,
    api: vi.fn(async (path: string, init?: { method?: string; body?: unknown }) => {
      appels.push({ path, method: init?.method ?? 'GET', body: init?.body });
      if (path === '/api/auth/me') return { id: 'u', kind: 'staff', mfaEnabled: true, staffPermissions: ['can_edit_content'] };
      if (path === '/api/admin/campus/events') return { items: [{ ...evenement }] };
      if (init?.method === 'PATCH' && refus) throw new real.ApiError(400, 'VALIDATION_ERROR', 'Données invalides.', refus);
      return { items: [], total: 0 };
    }),
  };
});
const { default: Page } = await import('@/app/(admin)/career/page');

beforeAll(installerNavigateur);
beforeEach(() => {
  appels.length = 0;
  refus = null;
  evenement = { ...initial };
});
afterEach(cleanup);
const ouvrir = async () => {
  afficher(<Page />);
  fireEvent.click(await screen.findByText('Modifier', {}, { timeout: 40_000 }));
  const d = await screen.findByRole('dialog', {}, { timeout: 40_000 });
  await within(d).findByLabelText(/Lien d’inscription/, {}, { timeout: 40_000 });
  return d;
};
const patch = () => appels.find((a) => a.method === 'PATCH')?.body as Record<string, unknown> | undefined;
const viderLeLien = (d: HTMLElement) => {
  fireEvent.change(within(d).getByLabelText(/Lien d’inscription/), { target: { value: '' } });
  fireEvent.click(within(d).getByRole('button', { name: /Enregistrer/ }));
};

describe('événement Campus', { timeout: 120_000 }, () => {
  it('lien vidé : lui seul part, à null', async () => {
    viderLeLien(await ouvrir());
    await waitFor(() => expect(patch()).toBeTruthy(), { timeout: 20_000 });
    expect(patch()).toEqual({ externalUrl: null });
  });

  it('un collègue a changé un autre champ : son travail n’est pas renvoyé en arrière', async () => {
    const d = await ouvrir();
    evenement.venue = 'Faculté';
    viderLeLien(d);
    await waitFor(() => expect(patch()).toEqual({ externalUrl: null }), { timeout: 20_000 });
  });

  it('le même champ changé par un collègue : refus qui le nomme, puis valeur gardée sur confirmation', async () => {
    const d = await ouvrir();
    evenement.externalUrl = 'https://nouveau.ma';
    viderLeLien(d);
    expect(await screen.findByText(/a modifié « Lien d’inscription ou d’information »/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(patch()).toBeUndefined();
    fireEvent.click(within(d).getByRole('button', { name: /Enregistrer/ }));
    await waitFor(() => expect(patch()).toEqual({ externalUrl: null }), { timeout: 20_000 });
  });

  it('conflit puis « Annuler » : la liste est relue et montre la version du collègue (E12)', async () => {
    const d = await ouvrir();
    Object.assign(evenement, { externalUrl: 'https://nouveau.ma', title: 'Titre du collègue' });
    viderLeLien(d);
    await screen.findByText(/a modifié « Lien/, {}, { timeout: 20_000 });
    expect(screen.queryByText('Titre du collègue')).toBeNull();
    fireEvent.click(within(d).getByRole('button', { name: /Annuler/ }));
    expect(await screen.findByText('Titre du collègue', {}, { timeout: 20_000 })).toBeTruthy();
  });

  it('date saisie au format français : le jour et le mois ne sont pas inversés', async () => {
    const d = await ouvrir();
    const debut = await waitFor(() => {
      const el = d.querySelector<HTMLInputElement>('input[id$="startsAt"]');
      if (!el) throw new Error('champ pas encore affiché');
      return el;
    }, { timeout: 40_000 });
    await saisirDate(debut, '05/12/2027 10:00');
    fireEvent.click(within(d).getByRole('button', { name: /Enregistrer/ }));
    await waitFor(() => expect(patch()).toBeTruthy(), { timeout: 20_000 });
    const envoyee = new Date(String(patch()!.startsAt));
    expect([envoyee.getDate(), envoyee.getMonth() + 1, envoyee.getHours()]).toEqual([5, 12, 10]);
  });

  it('API qui refuse encore null : dit que rien n’est enregistré', async () => {
    refus = [{ code: 'invalid_type', path: ['externalUrl'], message: 'Texte attendu' }];
    viderLeLien(await ouvrir());
    expect(await screen.findByText(/ce champ ne peut pas encore être vidé/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(screen.queryByText('Événement enregistré')).toBeNull();
  });
});
