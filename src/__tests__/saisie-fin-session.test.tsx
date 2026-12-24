// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { installerNavigateur } from './aide/ecran';
import { champ, cliquer, composant, etat, page, pret, saisir, type Doc } from './aide/collegue';

/**
 * Session expirée : l'écran est vidé, la saisie est gardée dans l'onglet et proposée au retour de la même personne. Déconnexion
 * voulue ou autre compte : effacée. Jamais un mot de passe, un code ou un secret.
 */
let fin: () => void = () => undefined;
const chemin = { valeur: '/crm' };
vi.mock('next/navigation', async () => ({ ...(await import('./aide/collegue')).fausseNavigation, usePathname: () => chemin.valeur, useParams: () => ({ id: 'pg1' }) }));
vi.mock('@/lib/navigation', () => ({ hardRedirect: () => undefined }));
vi.mock('@/lib/session-refresh', async (orig) => ({ ...(await orig<typeof import('@/lib/session-refresh')>()), onSessionEnded: (fn: () => void) => ((fin = fn), () => undefined) }));
vi.mock('@/lib/api', async (orig) => (await import('./aide/collegue')).fausseApi(await orig()));
const { Providers } = await import('@/components/providers');
const { useLogout, useMe } = await import('@/lib/session');
beforeAll(() => {
  installerNavigateur();
  Element.prototype.scrollIntoView ??= () => undefined; // absent de jsdom
});
beforeEach(() => {
  Object.assign(etat, { refus: null, donnees: {}, adresse: '', moi: 'u' });
  etat.appels.length = 0;
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(cleanup);

/** Ce que l'admin fait autour de chaque écran : lire « moi », et permettre de sortir. */
function Cadre({ children }: { children: ReactNode }) {
  const me = useMe();
  const sortir = useLogout();
  return me.data ? (
    <>
      <button onClick={() => void sortir()}>Sortir</button>
      {children}
    </>
  ) : null;
}
const montrer = async (url: string, ecran: () => Promise<ReactNode>) => {
  chemin.valeur = url;
  window.history.replaceState(null, '', url);
  render(<Providers><Cadre>{await ecran()}</Cadre></Providers>);
  await screen.findByText('Sortir', {}, { timeout: 40_000 });
};
const expirer = async () => {
  act(() => fin());
  await waitFor(() => expect(document.querySelector('form')).toBeNull());
  cleanup();
};
const gardees = () => Object.keys(sessionStorage).filter((k) => k.startsWith('wisal-admin:saisie:'));
const REPRENDRE = 'Reprendre ma saisie';
const LONG = 'Texte enregistré, assez long pour passer les contrôles de longueur du formulaire de cette fiche.';
const SAISIE = 'Texte tapé juste avant la fin de la session';

type Cas = { url: string; donnees: () => Record<string, unknown>; ecran: () => Promise<ReactNode>; ouvrir?: () => Promise<unknown>; id: string; valeur?: string };
const pageCms = () => ({ id: 'pg1', type: 'page', slug: 'a-propos', locale: 'fr', title: 'À propos', excerpt: 'Résumé', coverKey: null, rubric: null, city: null, blocks: [{ type: 'richtext', html: '<p>Bonjour</p>' }], seo: {}, status: 'draft', version: 1, draft: null, draftUpdatedAt: null, publishedAt: null, publishAt: null, updatedAt: 'v1' });
const pro = () => ({ id: 'p1', slug: 'p', organizationName: 'Atelier', rubrics: ['design'], headline: 'Architecte', description: LONG, services: [], cities: ['Fès'], priceMinMad: null, priceMaxMad: null, priceUnit: null, yearsExperience: null, dentalProjectsCount: null, website: 'https://a.ma', status: 'published', updatedAt: 'v1', members: [], photoItems: [], trash: null, forwards: 0 });
const ville = () => ({ items: [{ id: 'v1', city: 'Fès', feeCents: 3000, active: true }] });
const VILLES = '/api/admin/supply/shipping-cities';
const reglages = () => ({ 'supply.seller': { name: 'V', legalMentions: '', contactEmail: '', contactPhone: '' }, 'supply.shipping': { freeThresholdCents: 0, defaultFeeCents: 100 }, 'supply.checkout': { cod: true, cmi: true, quoteValidityDays: 30 }, 'supply.vat': { defaultRateBp: 2000, shippingRateBp: 2000 } });
const FOURNITURES = () => page(import('@/app/(admin)/supply/reglages/page'));
const CAS: [nom: string, c: Cas][] = [
  ['fiche', { url: '/design-build', donnees: () => ({ '/api/admin/content/pros/p1': pro() }), ecran: () => composant(import('@/components/content/content-pros'), 'ProEditor', { id: 'p1', onChanged: () => undefined }), id: 'headline' }],
  ['réglage', { url: '/supply/reglages', donnees: () => ({ '/api/admin/settings': reglages(), [VILLES]: ville() }), ecran: FOURNITURES, id: 'vendeur_name' }],
  ['fenêtre de modification', { url: '/supply/reglages', donnees: () => ({ '/api/admin/settings': reglages(), [VILLES]: ville() }), ecran: FOURNITURES, ouvrir: () => cliquer('Modifier'), id: 'city' }],
  ['fenêtre de création', { url: '/supply/reglages', donnees: () => ({ '/api/admin/settings': reglages(), [VILLES]: ville() }), ecran: FOURNITURES, ouvrir: () => cliquer('Ajouter une ville'), id: 'city' }],
  ['création d’une annonce', { url: '/transfer', donnees: () => ({}), ecran: () => composant(import('@/components/content/listing-editor'), 'ListingCreate', { rubric: 'transfer', onCreated: () => undefined }), id: 'title' }],
  ['création d’un compte', { url: '/utilisateurs', donnees: () => ({}), ecran: () => composant(import('@/components/accounts/accounts'), 'AccountCreate', { onCreated: () => undefined }), id: 'lastName' }],
  ['création d’une formation', { url: '/academy', donnees: () => ({}), ecran: () => composant(import('@/components/content/content-courses'), 'CourseCreate', { onCreated: () => undefined }), id: 'title' }],
  ['éditeur de pages', { url: '/cms/pages/pg1', donnees: () => ({ '/api/admin/cms/pages/pg1': pageCms() }), ecran: () => page(import('@/app/(admin)/cms/pages/[id]/page')), id: 'title' }],
  ['réponse dans la messagerie', { url: '/chat', donnees: () => ({ '/api/admin/chat': { items: [{ c: { id: 'k1', subject: 'Question', status: 'open', assigneeId: null, leadId: null, staffUnread: 0, lastMessageAt: '2026-12-01T10:00:00Z' }, user: { id: 'x', firstName: 'Lina', lastName: 'K', email: 'l@a.ma', accountType: 'practitioner' } }] }, '/api/admin/chat/k1': { conversation: { id: 'k1', subject: 'Question', status: 'open', assigneeId: null, leadId: null }, messages: [] } }), ecran: () => page(import('@/app/(admin)/chat/page')), ouvrir: () => cliquer('Question'), id: 'reponse' }],
];
const lire = (id: string) => (id === 'reponse' ? screen.getByLabelText<HTMLTextAreaElement>('Réponse') : champ(id));
const attendre = (id: string) => waitFor(() => lire(id), { timeout: 40_000 });
const taper = (id: string, v: string) => (id === 'reponse' ? fireEvent.change(lire(id), { target: { value: v } }) : saisir(id, v));

describe('session expirée, même personne : la saisie est proposée', { timeout: 120_000 }, () => {
  it.each(CAS)('%s', async (_n, c) => {
    const ouvrir = async () => {
      await montrer(c.url, c.ecran);
      await c.ouvrir?.();
      await attendre(c.id);
      await new Promise((r) => setTimeout(r, 200));
    };
    etat.donnees = c.donnees();
    await ouvrir();
    const avant = lire(c.id).value;
    taper(c.id, SAISIE);
    await expirer();
    expect(gardees().length).toBeGreaterThan(0);
    await ouvrir();
    // Proposée, jamais posée d'office
    expect(lire(c.id).value).toBe(avant);
    fireEvent.click(await screen.findByText(REPRENDRE, {}, { timeout: 20_000 }));
    await waitFor(() => expect(lire(c.id).value).toBe(SAISIE), { timeout: 20_000 });
    expect(screen.queryByText(REPRENDRE)).toBeNull();
    expect(gardees()).toEqual([]);
  });
});

describe('quand la saisie ne doit pas rester', { timeout: 120_000 }, () => {
  const fiche = CAS[0]![1];
  const ouvrir = async () => {
    await montrer(fiche.url, fiche.ecran);
    await pret('headline');
  };
  beforeEach(() => void (etat.donnees = fiche.donnees()));

  it('rien tapé : rien n’est gardé', async () => {
    await ouvrir();
    await expirer();
    expect(gardees()).toEqual([]);
  });
  it('déconnexion voulue : effacée', async () => {
    await ouvrir();
    saisir('headline', SAISIE);
    fireEvent.click(screen.getByText('Sortir'));
    await waitFor(() => expect(document.querySelector('form')).toBeNull(), { timeout: 20_000 });
    expect(gardees()).toEqual([]);
  });
  it.each([
    ['déconnexion voulue dans un autre onglet', null, 0],
    ['autre compte dans un autre onglet', 'bob', 0],
    ['session expirée vue d’abord par un autre onglet', 'finie', 1],
  ])('%s', async (_n, newValue, n) => {
    await ouvrir();
    saisir('headline', SAISIE);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'wisal-admin.session.compte', newValue })));
    await waitFor(() => expect(document.querySelector('form')).toBeNull(), { timeout: 20_000 });
    expect(gardees()).toHaveLength(n);
  });
  it('une autre personne se connecte ensuite : ni proposée, ni gardée', async () => {
    await ouvrir();
    saisir('headline', SAISIE);
    await expirer();
    expect(gardees()).toHaveLength(1);
    etat.moi = 'bob';
    await ouvrir();
    expect(screen.queryByText(REPRENDRE)).toBeNull();
    expect(gardees()).toEqual([]);
  });
  it('« Effacer » : la saisie disparaît', async () => {
    await ouvrir();
    saisir('headline', SAISIE);
    await expirer();
    await ouvrir();
    fireEvent.click(await screen.findByText('Effacer', {}, { timeout: 20_000 }));
    await waitFor(() => expect(screen.queryByText(REPRENDRE)).toBeNull());
    expect(gardees()).toEqual([]);
    expect(champ('headline').value).toBe('Architecte');
  });
  it('un collègue a changé la fiche entre-temps : le conflit est nommé, ses autres champs restent', async () => {
    await ouvrir();
    saisir('headline', SAISIE);
    await expirer();
    Object.assign(etat.donnees['/api/admin/content/pros/p1'] as Doc, { headline: 'Accroche du collègue', website: 'https://b.ma' });
    await ouvrir();
    fireEvent.click(await screen.findByText(REPRENDRE, {}, { timeout: 20_000 }));
    expect((await screen.findByTestId('saisie-gardee', {}, { timeout: 20_000 })).textContent).toContain('Accroche du collègue');
    expect([champ('headline').value, champ('website').value]).toEqual([SAISIE, 'https://b.ma']);
  });
  it('fenêtre : valeur changée entre-temps par un collègue, dite avant d’enregistrer', async () => {
    const c = CAS[2]![1];
    etat.donnees = c.donnees();
    await montrer(c.url, c.ecran);
    await c.ouvrir!();
    await attendre('city');
    saisir('city', SAISIE);
    await expirer();
    ((etat.donnees[VILLES] as Doc).items as Doc[])[0]!.city = 'Meknès';
    await montrer(c.url, c.ecran);
    await c.ouvrir!();
    fireEvent.click(await screen.findByText(REPRENDRE, {}, { timeout: 40_000 }));
    expect((await screen.findByText(/a changé entre-temps/, {}, { timeout: 20_000 })).textContent).toContain('Ville');
  });
});

describe('onglet resté sur la connexion (H2)', { timeout: 120_000 }, () => {
  const COMPTE = 'wisal-admin.session.compte';
  const garder = async () => {
    const fiche = CAS[0]![1];
    etat.donnees = fiche.donnees();
    await montrer(fiche.url, fiche.ecran);
    await pret('headline');
    saisir('headline', SAISIE);
    await expirer();
    expect(gardees()).toHaveLength(1);
    etat.moi = '';
  };
  const connexion = () => render(<Providers><p>Connexion</p></Providers>);
  it.each([
    ['déconnexion voulue ailleurs', null, 0],
    ['autre personne connectée ailleurs', 'bob', 0],
    ['même personne connectée ailleurs', 'u', 1],
    ['session finie, encore dite par un autre onglet', 'finie', 1],
  ])('%s', async (_n, newValue, n) => {
    await garder();
    connexion();
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: COMPTE, newValue })));
    expect(gardees()).toHaveLength(n);
  });
  it('déconnexion voulue pendant que la page se chargeait : effacée à l’affichage', async () => {
    await garder();
    localStorage.removeItem(COMPTE);
    connexion();
    expect(gardees()).toEqual([]);
  });
});

describe('seulement ce qui a été tapé (H3)', { timeout: 120_000 }, () => {
  it('ni les membres de la structure, ni leurs e-mails, ni les champs intacts', async () => {
    const fiche = CAS[0]![1];
    etat.donnees = { '/api/admin/content/pros/p1': { ...pro(), members: [{ name: 'Tiers Exemple', email: 'tiers@exemple.test', role: 'owner' }] } };
    await montrer(fiche.url, fiche.ecran);
    await pret('headline');
    saisir('headline', SAISIE);
    await expirer();
    const garde = sessionStorage.getItem(gardees()[0]!)!;
    expect(garde).not.toMatch(/tiers@exemple|Tiers Exemple|a\.ma/);
    const { values, base } = JSON.parse(garde) as { values: Doc; base: Doc };
    expect([values, base]).toEqual([{ headline: SAISIE }, { headline: 'Architecte' }]);
  });
  it('position : ses champs sont gardés ensemble, jamais une seule coordonnée', async () => {
    const { registerCapture, setDraftAccount, storeDrafts } = await import('@/lib/form-drafts');
    setDraftAccount('u');
    window.history.replaceState(null, '', '/x');
    const fini = registerCapture(() => [{ id: 'f', values: { lat: 34, lng: -5, titre: 'A' }, base: { lat: 33, lng: -5, titre: 'A' }, label: 'F', together: [['lat', 'lng']] }]);
    storeDrafts();
    fini();
    expect(JSON.parse(sessionStorage.getItem(gardees()[0]!)!)).toMatchObject({ values: { lat: 34, lng: -5 }, base: { lat: 33, lng: -5 } });
  });
  it('ni nom ni e-mail d’un compte dans l’adresse gardée', async () => {
    const { registerCapture, setDraftAccount, storeDrafts } = await import('@/lib/form-drafts');
    setDraftAccount('u');
    window.history.replaceState(null, '', '/credits?user=x1&email=tiers%40exemple.test&nom=Tiers');
    const fini = registerCapture(() => [{ id: 'credits#x1', values: { note: 'a' }, base: {}, label: 'Crédits' }]);
    storeDrafts();
    fini();
    expect(sessionStorage.getItem(gardees()[0]!)).not.toMatch(/tiers/i);
    expect(sessionStorage.getItem(gardees()[0]!)).toContain('user=x1');
  });
});

describe('après un enregistrement (H4)', { timeout: 120_000 }, () => {
  const taperPuisExpirer = async (c: Cas) => {
    etat.donnees = c.donnees();
    await montrer(c.url, c.ecran);
    await c.ouvrir?.();
    await attendre(c.id);
    await new Promise((r) => setTimeout(r, 200));
    taper(c.id, SAISIE);
    await expirer();
    await montrer(c.url, c.ecran);
    await c.ouvrir?.();
    await screen.findByText(REPRENDRE, {}, { timeout: 40_000 });
  };
  const envoyer = (id: string, texte: RegExp) => fireEvent.click([...(champ(id).closest('.ant-modal') ?? champ(id).closest('form')!).querySelectorAll('button')].find((b) => texte.test(b.textContent ?? ''))!);
  it('fenêtre : offre ignorée, texte retapé puis enregistré, plus rien n’est proposé', async () => {
    await taperPuisExpirer(CAS[2]![1]);
    saisir('city', 'Oujda');
    envoyer('city', /Enregistrer/);
    await waitFor(() => expect(gardees()).toEqual([]), { timeout: 20_000 });
  });
  it('crédits : après l’ajout, « Reprendre ma saisie » disparaît', async () => {
    await taperPuisExpirer({ url: '/credits', donnees: () => ({ '/api/admin/credits/x1': { balance: 1, history: [] } }), ecran: async () => ((etat.adresse = 'user=x1&nom=Compte'), page(import('@/app/(admin)/credits/page'))), id: 'note' });
    saisir('note', 'Virement reçu');
    saisir('amount', '10');
    envoyer('note', /Valider|Ajouter|Enregistrer|Appliquer/);
    await waitFor(() => expect(etat.appels.length).toBeGreaterThan(0), { timeout: 20_000 });
    await waitFor(() => expect(screen.queryByText(REPRENDRE)).toBeNull(), { timeout: 20_000 });
    expect(gardees()).toEqual([]);
  });
  it('refusé par l’API : la saisie reste proposée', async () => {
    await taperPuisExpirer(CAS[2]![1]);
    etat.refus = () => new Error('Panne');
    saisir('city', 'Oujda');
    envoyer('city', /Enregistrer/);
    await waitFor(() => expect(etat.appels.length).toBeGreaterThan(0), { timeout: 20_000 });
    await new Promise((r) => setTimeout(r, 300));
    expect(gardees()).toHaveLength(1);
  });
});

describe('création proposée dans sa liste seulement (H5)', { timeout: 120_000 }, () => {
  it('catégorie de fournitures : pas sous une autre catégorie parente', async () => {
    const CATS = '/api/supply/categories';
    const arbre = { items: [{ id: 'k1', name: 'Soins', slug: 'soins', children: [] }, { id: 'k2', name: 'Prothèse', slug: 'prothese', children: [] }] };
    const ouvrir = async (ligne: string) => {
      etat.donnees = { [CATS]: arbre, '/api/admin/supply/categories': arbre };
      await montrer('/supply/categories', () => page(import('@/app/(admin)/supply/categories/page')));
      const tr = (await screen.findByText(ligne, {}, { timeout: 40_000 })).closest('tr')!;
      fireEvent.click([...tr.querySelectorAll('a, button')].find((b) => /sous-catégorie/i.test(b.textContent ?? ''))!);
      await attendre('name');
      await new Promise((r) => setTimeout(r, 200));
    };
    await ouvrir('Soins');
    saisir('name', SAISIE);
    await expirer();
    await ouvrir('Prothèse');
    expect(screen.queryByText(REPRENDRE)).toBeNull();
    cleanup();
    await ouvrir('Soins');
    expect(await screen.findByText(REPRENDRE)).toBeTruthy();
  });
});

describe('contenu gardé', () => {
  it('jamais un mot de passe, un code à usage unique, un secret ni un fichier ; dates retrouvées', async () => {
    const { freeze, thaw } = await import('@/lib/form-drafts');
    const { dayjs } = await import('@/lib/format');
    const d = dayjs('2027-03-01T09:00:00Z');
    const garde = freeze({ nom: 'A', code: 'NOEL', password: 'x', motDePasse: 'x', nested: { otp: '1', totpCode: '1', apiSecret: 'x', accessToken: 'x', ville: 'Fès' }, fichier: new File(['a'], 'a.pdf'), dates: [d, null] });
    expect(JSON.stringify(garde)).not.toMatch(/"x"|"1"|a\.pdf/);
    expect(garde).toMatchObject({ nom: 'A', code: 'NOEL', nested: { ville: 'Fès' } });
    expect((thaw(JSON.parse(JSON.stringify(garde))) as { dates: (typeof d)[] }).dates[0]!.toISOString()).toBe(d.toISOString());
  });
  it('périmée après une journée : ni proposée ni gardée', async () => {
    const { readDraft, setDraftAccount } = await import('@/lib/form-drafts');
    setDraftAccount('u');
    sessionStorage.setItem('wisal-admin:saisie:u:/x:f', JSON.stringify({ values: { a: 1 }, base: {}, label: 'F', url: '/x', at: Date.now() - 25 * 3600_000 }));
    window.history.replaceState(null, '', '/x');
    expect(readDraft('f')).toBeNull();
    expect(gardees()).toEqual([]);
  });
});
