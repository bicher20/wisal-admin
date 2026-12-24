// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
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
  const fiche = (over: Doc = {}) => ({ id: 'p1', slug: 'atelier', organizationName: 'Atelier Atlas', verified: true, rubrics: ['design'], headline: 'Architecte', description: 'Texte lu', cities: ['Fès'], services: [], status: 'pending', rejectionReason: null, submittedAt: null, website: null, yearsExperience: null, dentalProjectsCount: null, priceMinMad: 1000, priceMaxMad: 3000, priceUnit: 'm2', updatedAt: 'v1', photos: [photo(1)], ...over });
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

  it('le tarif est montré, et un tarif changé depuis l’affichage arrête la publication (F2)', async () => {
    etat.donnees['/api/pros/meta'] = { designServices: {}, buildTrades: {}, priceUnits: { m2: 'par m²' } };
    await ouvrir();
    expect((await trouver('Tarif')).closest('tr')!.textContent!.replace(/\s/g, ' ')).toMatch(/1 000.*3 000.*par m²/);
    poser(fiche({ priceMinMad: 9000, updatedAt: 'v2' }));
    fireEvent.click(bouton('Publier la fiche'));
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain('Tarif');
    expect(envois()).toEqual([]);
  });

  it('changement que l’écran ne montre pas (date de la fiche seule) : arrêté aussi, et dit (F2)', async () => {
    await ouvrir();
    poser(fiche({ updatedAt: 'v2' }));
    fireEvent.click(bouton('Publier la fiche'));
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain('une information non affichée ici');
    expect(envois()).toEqual([]);
  });

  it('double clic sur « Publier » : une seule décision', async () => {
    await ouvrir();
    const b = bouton('Publier la fiche');
    act(() => {
      b.click();
      b.click();
    });
    await waitFor(() => expect(envois().length).toBeGreaterThan(0), { timeout: 20_000 });
    await new Promise((r) => setTimeout(r, 500));
    expect(envois()).toHaveLength(1);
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

describe('revente d’un praticien (E17)', { timeout: 120_000 }, () => {
  const LISTE = '/api/admin/equip/products';
  const DETAIL = '/api/equip/products/fauteuil';
  const VERIFIER = '/api/admin/equip/resales/r1/verify';
  const ligne = { id: 'r1', slug: 'fauteuil', name: 'Fauteuil', brand: 'Planmeca', model: 'Compact', sku: null, condition: 'used', priceMode: 'shown', price: 25000, sellerType: 'practitioner', sellerName: 'Dr A', status: 'pending_review', photo: null };
  const detail = (over: Doc = {}) => ({ ...ligne, description: 'Très bon état, révisé en 2026.', specs: { 'Année d’achat': '2020' }, warrantyMonths: null, services: ['installation'], breadcrumb: [{ slug: 'soins', name: 'Soins' }, { slug: 'fauteuils', name: 'Fauteuils' }], photos: [photo(1), photo(2)], ...over });
  const ouvrir = async (d: unknown) => {
    etat.donnees = { [LISTE]: { items: [ligne] }, [DETAIL]: d };
    afficher(await page(import('@/app/(admin)/equip/produits/page')));
    await trouver('Examiner');
    expect(screen.queryByText('Vérifier et publier')).toBeNull();
    fireEvent.click(screen.getByText('Examiner'));
  };

  it('un clic dans la liste ouvre la fiche : description, prix, état, caractéristiques et toutes les photos, puis décision', async () => {
    await ouvrir(detail());
    for (const t of ['Très bon état, révisé en 2026.', 'Photos (2)', 'Année d’achat', 'Matériel', 'Soins › Fauteuils', 'Installation']) expect(await trouver(t)).toBeTruthy();
    expect(screen.getAllByRole('img', { name: /de la revente/ })).toHaveLength(2);
    expect(envois()).toEqual([]);
    fireEvent.click(bouton('Vérifier et publier'));
    await waitFor(() => expect(envois()).toEqual([['POST', VERIFIER, { decision: 'approve' }]]), { timeout: 20_000 });
  });

  it('photo ou prix changés depuis l’affichage : rien n’est publié, la nouvelle version est montrée', async () => {
    await ouvrir(detail());
    await trouver('Photos (2)');
    etat.donnees[DETAIL] = detail({ price: 9000, photos: [photo(1), photo(3)] });
    fireEvent.click(bouton('Vérifier et publier'));
    expect((await trouver(/Rien n’a été publié/)).textContent).toMatch(/Prix.*Photos/);
    expect(envois()).toEqual([]);
    expect(screen.getAllByText('Nouvelle')).toHaveLength(1);
  });

  it('catégorie changée depuis l’affichage : rien n’est publié (F3)', async () => {
    await ouvrir(detail());
    await trouver('Photos (2)');
    etat.donnees[DETAIL] = detail({ breadcrumb: [{ slug: 'radio', name: 'Radiologie' }] });
    fireEvent.click(bouton('Vérifier et publier'));
    expect((await trouver(/Rien n’a été publié/)).textContent).toContain('Catégorie');
    expect(envois()).toEqual([]);
  });

  it('revente introuvable pour qui gère le catalogue : dit comme telle, sans parler de droits (F8)', async () => {
    await ouvrir(new ApiError(404, 'NOT_FOUND', 'Produit introuvable.'));
    expect(await trouver('Revente introuvable')).toBeTruthy();
    expect(screen.queryByText(/Votre rôle/)).toBeNull();
    expect(bouton('Vérifier et publier').disabled).toBe(true);
  });

  it('modérateur à qui l’API ne donne pas le détail : ce qui manque est nommé, publication bloquée, refus possible', async () => {
    etat.droits = ['can_moderate'];
    await ouvrir(new ApiError(404, 'NOT_FOUND', 'Produit introuvable.'));
    expect(await trouver('Description, caractéristiques et photos introuvables')).toBeTruthy();
    expect(document.body.textContent).not.toContain('l’API');
    expect(bouton('Vérifier et publier').disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/Motif/), { target: { value: 'Prix manquant' } });
    fireEvent.click(bouton('Refuser'));
    await waitFor(() => expect(envois()).toEqual([['POST', VERIFIER, { decision: 'reject', reason: 'Prix manquant' }]]), { timeout: 20_000 });
  });

  it('introuvable pour un modérateur seul : les deux raisons possibles sont dites, sans en affirmer une (G5)', async () => {
    etat.droits = ['can_moderate'];
    await ouvrir(new ApiError(404, 'NOT_FOUND', 'Produit introuvable.'));
    expect((await trouver(/retirée par son vendeur/)).textContent).toMatch(/ou .*votre rôle/i);
  });

  it('panne : dite comme une panne, nouvel essai proposé, publication bloquée', async () => {
    await ouvrir(new ApiError(503, 'ERROR', 'Panne momentanée.'));
    expect(await trouver('Panne momentanée.')).toBeTruthy();
    expect(bouton('Vérifier et publier').disabled).toBe(true);
    etat.donnees[DETAIL] = detail();
    fireEvent.click(bouton('Réessayer'));
    expect(await trouver('Photos (2)')).toBeTruthy();
  });
});
