// @vitest-environment jsdom
import { onlineManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertComplete } from '@/components/cms/types';
import { afficher, installerNavigateur, saisirDate, type Appel } from './aide/ecran';

/**
 * Éditeur de page : deux rédacteurs (A10-7), programmation (A04-1), changement d'adresse (A04-9).
 * Faux serveur avec la règle de l'API : `base` périmée → 409 PAGE_CHANGED ; `ancienne` : API qui ne connaît pas encore `base`.
 */
const T0 = '2026-12-23T09:00:00.000Z';
const nouvelle = () => ({
  id: 'p1', type: 'article', slug: 'mon-article', locale: 'fr', title: 'Titre initial', status: 'draft', publishAt: null as string | null, version: 1, updatedAt: T0, excerpt: '', coverKey: null, rubric: null, city: null,
  blocks: [] as unknown[], seo: {}, publishedAt: null, draft: null as Record<string, unknown> | null, draftUpdatedAt: null as string | null, draftUpdatedById: null as string | null,
});
let page: ReturnType<typeof nouvelle>;
let ancienne = false;
/** Panne : lecture de la page (« lecture ») ou seconde étape d'une action (« suite »). */
let entreDeux: (() => void) | null = null;
let panne: 'lecture' | 'suite' | null = null;
let horloge = 0;
let lectures = 0;
const appels: Appel[] = [];
const dater = () => new Date(Date.parse(T0) + ++horloge * 60_000).toISOString();
/** Un collègue enregistre pendant que la page est ouverte. */
const collegue = (title: string) => Object.assign(page, { draft: { title }, draftUpdatedAt: dater(), draftUpdatedById: 'autre' });

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'p1' }), useRouter: () => ({}), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/cms/block-editor', () => ({ BlockEditor: () => null, cleanBlocks: (b: unknown) => b ?? [] }));
vi.mock('@/components/cms/media-input', () => ({ MediaInput: () => null }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  type Init = { method?: string; body?: Record<string, unknown> };
  const api = vi.fn(async (path: string, init: Init = {}) => {
    const method = init.method ?? (init.body ? 'POST' : 'GET');
    if (method !== 'GET') appels.push({ path: path.replace('/api/admin/cms/pages/p1', ''), method, body: init.body });
    if (method === 'GET' && path === '/api/admin/cms/pages/p1') lectures++;
    if (panne === 'lecture' && method === 'GET' && path === '/api/admin/cms/pages/p1') throw new real.ApiError(503, 'ERROR', 'Panne momentanée.');
    if (panne === 'suite' && /publi/.test(path)) throw new real.ApiError(500, 'ERROR', 'Panne momentanée.');
    if (path === '/api/admin/staff') return { items: [{ id: 'autre', firstName: 'Sara', lastName: 'B', status: 'active' }] };
    const { base, ...data } = init.body ?? {};
    const b = base as { version: number; draftUpdatedAt: string | null } | undefined;
    const verifier = () => {
      if (b && ancienne) throw new real.ApiError(400, 'VALIDATION_ERROR', 'Données invalides.', [{ code: 'unrecognized_keys', path: [], message: 'Champ inconnu' }]);
      if (b && (b.version !== page.version || b.draftUpdatedAt !== page.draftUpdatedAt)) throw new real.ApiError(409, 'PAGE_CHANGED', 'Cette page a été modifiée.', { version: page.version, draftUpdatedAt: page.draftUpdatedAt, draftUpdatedById: page.draftUpdatedById });
    };
    if (path.endsWith('/draft') && method === 'PUT') {
      verifier();
      Object.assign(page, { draft: data, draftUpdatedAt: dater(), draftUpdatedById: 'moi' });
      const reponse = structuredClone(page);
      entreDeux?.();
      return reponse;
    } else if (path.endsWith('/draft') && method === 'DELETE') Object.assign(page, { draft: null, draftUpdatedAt: null, draftUpdatedById: null });
    else if (path.endsWith('/draft/publish')) {
      if (!ancienne) verifier();
      Object.assign(page, page.draft, { status: 'published', version: page.version + 1, draft: null, draftUpdatedAt: null, draftUpdatedById: null });
    } else if (method === 'PATCH') Object.assign(page, data, { version: page.version + 1 });
    else if (path.endsWith('/publication')) {
      if (data.action === 'schedule') Object.assign(page, { status: 'scheduled', publishAt: data.publishAt });
      else page.status = 'draft';
    }
    return structuredClone(page);
  });
  const apiWithNewFields = async (path: string, init: Init, fields: string[], onOldApi?: () => void) => {
    try {
      return await api(path, init);
    } catch (e) {
      if ((e as { code?: string }).code !== 'VALIDATION_ERROR') throw e;
      onOldApi?.();
      return api(path, { ...init, body: Object.fromEntries(Object.entries(init.body!).filter(([k]) => !fields.includes(k))) });
    }
  };
  return { ...real, api, apiWithNewFields };
});
const { default: Editeur } = await import('@/app/(admin)/cms/pages/[id]/page');

beforeAll(installerNavigateur);
beforeEach(() => {
  page = nouvelle();
  ancienne = false;
  panne = null;
  entreDeux = null;
  horloge = 0;
  appels.length = 0;
});
afterEach(cleanup);

const titre = () => screen.getByLabelText('Titre') as HTMLInputElement;
const ouvrir = async () => {
  afficher(<Editeur />);
  await waitFor(() => expect(titre().value).toBe(page.title), { timeout: 40_000 });
};
const taper = (v: string) => fireEvent.change(titre(), { target: { value: v } });
const cliquer = (nom: string) => fireEvent.click(screen.getByRole('button', { name: nom }));
const programmer = async () => {
  await saisirDate(screen.getByPlaceholderText('Date de publication'), '05/12/2099 10:00');
  cliquer('Programmer');
};

describe('deux rédacteurs sur la même page (A10-7)', { timeout: 120_000 }, () => {
  it('l’état lu à l’ouverture part avec l’enregistrement, puis suit chaque écriture', async () => {
    await ouvrir();
    taper('Titre A');
    cliquer('Enregistrer le brouillon');
    await waitFor(() => expect(appels).toHaveLength(1), { timeout: 20_000 });
    expect(appels[0]!.body).toMatchObject({ title: 'Titre A', base: { version: 1, draftUpdatedAt: null } });
    await screen.findByText(/Brouillon non publié/, {}, { timeout: 20_000 });
    taper('Titre B');
    cliquer('Enregistrer le brouillon');
    await waitFor(() => expect(appels).toHaveLength(2), { timeout: 20_000 });
    expect(appels[1]!.body).toMatchObject({ title: 'Titre B', base: { version: 1, draftUpdatedAt: page.draftUpdatedAt === null ? null : '2026-12-23T09:01:00.000Z' } });
    expect(screen.queryByTestId('page-conflict')).toBeNull();
  });

  it('un collègue a enregistré entre-temps : refus, le texte reste à l’écran, puis il est gardé sur demande', async () => {
    await ouvrir();
    taper('Mon texte');
    collegue('Texte de Sara');
    cliquer('Enregistrer le brouillon');
    const alerte = await screen.findByTestId('page-conflict', {}, { timeout: 20_000 });
    expect(alerte.textContent).toContain('Page modifiée pendant votre travail');
    expect(titre().value).toBe('Mon texte');
    expect(page.draft).toEqual({ title: 'Texte de Sara' });
    cliquer('Garder mon texte');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Garder mon texte' })).toHaveLength(2));
    fireEvent.click(screen.getAllByRole('button', { name: 'Garder mon texte' }).at(-1)!);
    await waitFor(() => expect(page.draft).toMatchObject({ title: 'Mon texte' }), { timeout: 20_000 });
    await waitFor(() => expect(screen.queryByTestId('page-conflict')).toBeNull(), { timeout: 20_000 });
  });

  it('dépublier ne fait pas passer le travail du collègue pour déjà lu : l’enregistrement suivant est refusé', async () => {
    page.status = 'published';
    await ouvrir();
    taper('Mon texte');
    collegue('Texte de Sara');
    cliquer('Dépublier');
    await waitFor(() => expect(page.status).toBe('draft'), { timeout: 20_000 });
    await screen.findByText('Non publiée', {}, { timeout: 20_000 });
    cliquer('Enregistrer le brouillon');
    await screen.findByTestId('page-conflict', {}, { timeout: 20_000 });
    expect(page.draft).toEqual({ title: 'Texte de Sara' });
    expect(titre().value).toBe('Mon texte');
  });

  it('ou bien la page est rechargée avec le travail du collègue', async () => {
    await ouvrir();
    taper('Mon texte');
    collegue('Texte de Sara');
    cliquer('Enregistrer le brouillon');
    await screen.findByTestId('page-conflict', {}, { timeout: 20_000 });
    cliquer('Recharger la page');
    fireEvent.click(await screen.findByRole('button', { name: 'Recharger' }));
    await waitFor(() => expect(titre().value).toBe('Texte de Sara'), { timeout: 20_000 });
    expect(screen.queryByTestId('page-conflict')).toBeNull();
  });
});

describe('texte jamais perdu ni remplacé par du vide (E2)', { timeout: 120_000 }, () => {
  it('conflit puis rechargement pendant une panne : le texte et le choix restent à l’écran', async () => {
    await ouvrir();
    taper('Mon texte');
    collegue('Texte de Sara');
    cliquer('Enregistrer le brouillon');
    await screen.findByTestId('page-conflict', {}, { timeout: 20_000 });
    panne = 'lecture';
    cliquer('Recharger la page');
    fireEvent.click(await screen.findByRole('button', { name: 'Recharger' }));
    expect(await screen.findByText(/n’a pas pu être rechargée/, {}, { timeout: 20_000 })).toBeTruthy();
    expect(titre().value).toBe('Mon texte');
    expect(screen.getByTestId('page-conflict')).toBeTruthy();
  });

  it('relecture en échec au retour du réseau : la saisie reste, et c’est elle qui est enregistrée', async () => {
    await ouvrir();
    taper('Mon texte');
    panne = 'lecture';
    const avant = lectures;
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(lectures).toBeGreaterThan(avant), { timeout: 20_000 });
    await new Promise((r) => setTimeout(r, 300));
    expect(titre().value).toBe('Mon texte');
    cliquer('Enregistrer le brouillon');
    await waitFor(() => expect(page.draft).toMatchObject({ title: 'Mon texte', slug: 'mon-article' }), { timeout: 20_000 });
  });

  it('garde d’envoi : formulaire pas affiché, rien ne part', () => {
    const avecBlocs = { blocks: [{ type: 'text' }], draft: null };
    expect(() => assertComplete({}, avecBlocs)).toThrow(/Rien n’a été envoyé/);
    expect(() => assertComplete({ title: 'T', slug: 's' }, avecBlocs)).toThrow(/Rien n’a été envoyé/);
    expect(() => assertComplete({ title: 'T', slug: 's', blocks: [] }, avecBlocs)).not.toThrow(); // blocs retirés exprès
  });

  it('collègue qui enregistre entre les deux étapes de « Publier » : message exact', async () => {
    await ouvrir();
    taper('Mon texte');
    entreDeux = () => collegue('Texte de Sara');
    cliquer('Publier maintenant');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Publier' }).length).toBeGreaterThan(1));
    fireEvent.click(screen.getAllByRole('button', { name: 'Publier' }).at(-1)!);
    expect(await screen.findByText(/^Page non publiée : votre brouillon a été enregistré/, {}, { timeout: 20_000 })).toBeTruthy();
    expect((await screen.findByTestId('page-conflict')).textContent).not.toContain('Rien n’a été enregistré');
    expect(page.status).toBe('draft');
    expect(titre().value).toBe('Mon texte');
  });

  it('brouillon enregistré mais publication en panne : c’est dit', async () => {
    await ouvrir();
    taper('Mon texte');
    panne = 'suite';
    cliquer('Publier maintenant');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Publier' }).length).toBeGreaterThan(1));
    fireEvent.click(screen.getAllByRole('button', { name: 'Publier' }).at(-1)!);
    expect(await screen.findByText('Brouillon enregistré, mais page non publiée : Panne momentanée.', {}, { timeout: 20_000 })).toBeTruthy();
    expect(titre().value).toBe('Mon texte');
  });
});

describe('abandonner un brouillon (E5)', { timeout: 120_000 }, () => {
  const abandonner = async () => {
    cliquer('Abandonner');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Abandonner' })).toHaveLength(2));
    fireEvent.click(screen.getAllByRole('button', { name: 'Abandonner' }).at(-1)!);
  };
  it('brouillon plus récent d’un collègue : prévenu, rien n’est effacé si on renonce', async () => {
    collegue('Premier brouillon');
    afficher(<Editeur />);
    await waitFor(() => expect(titre().value).toBe('Premier brouillon'), { timeout: 40_000 });
    collegue('Travail récent de Sara');
    await abandonner();
    expect((await screen.findAllByText('La page a changé depuis que vous l’avez ouverte', {}, { timeout: 20_000 })).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Annuler' }).at(-1)!);
    expect(await screen.findByText('Rien n’a été changé', {}, { timeout: 20_000 })).toBeTruthy();
    expect(page.draft).toEqual({ title: 'Travail récent de Sara' });
  });
  it('page inchangée : abandonné, avec l’état lu', async () => {
    collegue('Premier brouillon');
    const vu = page.draftUpdatedAt;
    afficher(<Editeur />);
    await waitFor(() => expect(titre().value).toBe('Premier brouillon'), { timeout: 40_000 });
    await abandonner();
    await waitFor(() => expect(page.draft).toBeNull(), { timeout: 20_000 });
    expect(appels.at(-1)).toMatchObject({ method: 'DELETE', body: { base: { version: 1, draftUpdatedAt: vu } } });
  });
});

describe('programmation (A04-1)', { timeout: 120_000 }, () => {
  it('le texte à l’écran est enregistré, puis la page est programmée', async () => {
    await ouvrir();
    taper('Article du 5 décembre');
    await programmer();
    await waitFor(() => expect(page.status).toBe('scheduled'), { timeout: 20_000 });
    expect(appels.map((a) => `${a.method} ${a.path}`)).toEqual(['PUT /draft', 'POST /publication']);
    expect(page.draft).toMatchObject({ title: 'Article du 5 décembre' });
  });

  it('API plus ancienne : le texte est écrit dans la page, car elle ne publie pas le brouillon à l’heure dite', async () => {
    ancienne = true;
    await ouvrir();
    taper('Article du 5 décembre');
    await programmer();
    await waitFor(() => expect(page.status).toBe('scheduled'), { timeout: 20_000 });
    expect(page).toMatchObject({ title: 'Article du 5 décembre', draft: null });
  });

  it('page en ligne : programmation grisée et expliquée', async () => {
    page.status = 'published';
    await ouvrir();
    expect((screen.getByRole('button', { name: 'Programmer' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByPlaceholderText('Date de publication') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/dépubliez-la avant de programmer/)).toBeTruthy();
  });
});

describe('adresse d’une page en ligne (A04-9)', { timeout: 120_000 }, () => {
  it.each([
    ['published', true],
    ['draft', false],
  ])('statut %s : avertissement %s', async (status, attendu) => {
    page.status = status;
    await ouvrir();
    fireEvent.change(screen.getByLabelText('Adresse'), { target: { value: 'nouvelle-adresse' } });
    if (attendu) expect(await screen.findByText(/\/media\/mon-article → \/media\/nouvelle-adresse/, {}, { timeout: 20_000 })).toBeTruthy();
    else {
      await waitFor(() => expect((screen.getByLabelText('Adresse') as HTMLInputElement).value).toBe('nouvelle-adresse'));
      expect(screen.queryByText(/L’adresse de cette page en ligne va changer/)).toBeNull();
    }
  });
});
