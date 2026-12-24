// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afficher, installerNavigateur } from './aide/ecran';
import { cliquer, envois, etat, page, type Doc } from './aide/collegue';

/** Ce qui se publie est ce que la personne a vu : fiche professionnelle (E16) et revente (E17). */
vi.mock('next/navigation', async () => (await import('./aide/collegue')).fausseNavigation);
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
const { ApiError } = await import('@/lib/api');
beforeAll(installerNavigateur);
beforeEach(() => {
  etat.appels.length = 0;
  Object.assign(etat, { refus: null, ancienne: false, droits: null, donnees: {} });
});
afterEach(cleanup);
const photo = (n: number, caption: string | null = null) => ({ id: `ph${n}`, caption, small: `http://media.test/${n}-sm.webp`, large: `http://media.test/${n}-lg.webp` });
const trouver = (t: string | RegExp) => screen.findByText(t, {}, { timeout: 40_000 });
const bouton = (t: string) => screen.getByText(t).closest('button') as HTMLButtonElement;

describe('fiche professionnelle (E16)', { timeout: 120_000 }, () => {
  const LISTE = '/api/admin/designbuild/profiles';
  const MODERER = '/api/admin/designbuild/profiles/p1/moderate';
  const fiche = (over: Doc = {}) => ({ id: 'p1', slug: 'atelier', organizationName: 'Atelier Atlas', verified: true, rubrics: ['design'], headline: 'Architecte', description: 'Texte lu', cities: ['Fès'], services: [], status: 'pending', rejectionReason: null, submittedAt: null, website: null, yearsExperience: null, dentalProjectsCount: null, updatedAt: 'v1', photos: [photo(1)], ...over });
  const poser = (...items: Doc[]) => void (etat.donnees[LISTE] = { total: items.length, items });
  const ouvrir = async () => {
    etat.droits = ['can_moderate'];
    poser(fiche());
    afficher(await page(import('@/app/(admin)/design-build/page')));
    await cliquer('Atelier Atlas');
    await trouver('Photos (1)');
  };

  it('inchangée : publiée, avec la version affichée', async () => {
    await ouvrir();
    fireEvent.click(bouton('Publier la fiche'));
    await waitFor(() => expect(envois()).toEqual([['POST', MODERER, { decision: 'approve', updatedAt: 'v1' }]]), { timeout: 20_000 });
  });

  it('photo et texte changés depuis l’affichage : rien n’est publié, la nouveauté est montrée, puis décision sur cette version', async () => {
    await ouvrir();
    poser(fiche({ description: 'Texte nouveau', photos: [photo(1), photo(2)], updatedAt: 'v2' }));
    fireEvent.click(bouton('Publier la fiche'));
    expect((await trouver(/Rien n’a été publié/)).textContent).toMatch(/Présentation.*Photos/);
    expect(envois()).toEqual([]);
    expect(screen.getByText('Texte nouveau')).toBeTruthy();
    expect(screen.getByText('Photos (2)')).toBeTruthy();
    expect(screen.getAllByText('Nouvelle')).toHaveLength(1);
    fireEvent.click(bouton('Publier la fiche'));
    await waitFor(() => expect(envois()).toEqual([['POST', MODERER, { decision: 'approve', updatedAt: 'v2' }]]), { timeout: 20_000 });
  });

  it('fiche retirée de la file entre-temps : rien n’est publié, et c’est dit', async () => {
    await ouvrir();
    poser();
    fireEvent.click(bouton('Publier la fiche'));
    expect(await trouver(/n’est plus dans cette file/)).toBeTruthy();
    expect(envois()).toEqual([]);
  });

  it('version refusée par l’API (409 PROFILE_CHANGED) : fiche relue, rien n’est annoncé publié', async () => {
    await ouvrir();
    etat.refus = () => {
      poser(fiche({ headline: 'Accroche nouvelle', updatedAt: 'v2' }));
      return new ApiError(409, 'PROFILE_CHANGED', 'La fiche a changé.');
    };
    fireEvent.click(bouton('Publier la fiche'));
    expect(await trouver('Accroche nouvelle')).toBeTruthy();
    expect(screen.getByText(/Rien n’a été publié/)).toBeTruthy();
    expect(screen.queryByText('Décision enregistrée')).toBeNull();
  });

  it('API d’avant : la décision part sans la version', async () => {
    etat.ancienne = true;
    await ouvrir();
    fireEvent.click(bouton('Publier la fiche'));
    await waitFor(() => expect(envois()).toEqual([['POST', MODERER, { decision: 'approve' }]]), { timeout: 20_000 });
  });
});
